import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile
import time

from report import canonical, compare, require

WORKFLOW = "compare-billing.yml"
MAIN = "refs/remotes/origin/main"
REMOTE = ["refs/heads/main", "refs/tags/swimsync-live", "refs/tags/swimsync-live^{}"]
REMOTE_TIMEOUT = 30
INDIRECT = re.compile(
    r"/(?:students\.rpc|readTableRows|tableQuery|scheduleWeek|timeOfDay)\.ts$"
    r"|/(?:add-child|students|unassigned|disable-coach|reactivate-coach|suspend-tenant|unsuspend-tenant)/"
    r"|(?:claim|transfer|enrol|booking|assignment)", re.I)


def run(*args, **options):
    return subprocess.check_output(args, text=True, **options).strip()


def git(*args, **options):
    return run("git", *args, **options)


def billing_paths(base, head):
    paths = subprocess.check_output(["git", "diff", "--no-renames", "--name-only", "-z",
                                     base, head, "--"], text=True).split("\0")
    patterns = [line for line in Path("scripts/lib/billing-paths.txt").read_text().splitlines()
                if line.strip() and not line.lstrip().startswith("#")]
    require(patterns, "Missing billing scope")
    direct = re.compile("|".join(patterns))
    return [p for p in paths if direct.match(p) or
            (p.startswith(("SwimSyncApp/", "SwimSyncAdmin/")) and p.endswith((".ts", ".tsx"))
             and ".test." not in p and INDIRECT.search(p))]


def remote_state():
    lines = git("ls-remote", "origin", *REMOTE, timeout=REMOTE_TIMEOUT).splitlines()
    refs = dict(reversed(line.split()) for line in lines)
    require(all(name in refs for name in REMOTE), "Missing remote main or the annotated live tag")
    return [refs[name] for name in REMOTE]


def revisions(remote=None):
    head = git("rev-parse", "HEAD")
    main, _, live = remote or remote_state()
    require(main == git("rev-parse", MAIN), "Fetch origin and reassess the release")
    git("merge-base", "--is-ancestor", live, main)
    return dict(head=head, live=live, main=main)


def dispatch(head):
    branch = git("symbolic-ref", "--short", "HEAD")
    require(branch != "main" and not branch.startswith("prototype/"), "Use a published release branch")
    remote = git("ls-remote", "--refs", "origin", "refs/heads/" + branch)
    require(remote == head + "\trefs/heads/" + branch, "Publish the reviewed candidate branch first")
    token = secrets.token_hex(12)
    run("gh", "workflow", "run", WORKFLOW, "--ref", branch, "-f", "request=" + token)
    for _ in range(20):
        runs = json.loads(run("gh", "run", "list", "--workflow", WORKFLOW, "--branch", branch,
                              "--event", "workflow_dispatch", "--json", "databaseId,headSha,displayTitle"))
        for item in runs:
            if item["displayTitle"] == "Billing comparison " + token and item["headSha"] == head:
                return str(item["databaseId"])
        time.sleep(3)
    raise ValueError(f"Could not identify the run for {token}. Check GitHub before retrying.")


def collect(run_id, refs):
    require(run_id.isdigit(), "Expected a numeric GitHub run ID")
    print("Backend comparison within each mode. Test UI changes, new financial fields and mode switches separately.")
    if not git("diff", "--name-only", refs["live"], refs["head"], "--", "supabase"):
        print("No Supabase files changed. This control run cannot verify app-only changes.")
    print("Billing comparison run", run_id, "— resume with scripts/compare-billing.sh --run", run_id, flush=True)
    subprocess.run(["scripts/watch-run.sh", run_id, "--deadline", "45"], check=True)
    job = json.loads(run("gh", "api", "repos/{owner}/{repo}/actions/runs/" + run_id))
    require(job["head_sha"] == refs["head"] and job["conclusion"] in ("success", "failure") and
            job["path"] == ".github/workflows/" + WORKFLOW and job["event"] in ("push", "workflow_dispatch"),
            "Comparison run failed or belongs to another workflow or revision")
    with tempfile.TemporaryDirectory() as folder:
        run("gh", "run", "download", run_id, "--pattern", "billing-*", "--dir", folder)
        changes = compare(folder, refs["live"], refs["head"])
    if changes:
        jobs = json.loads(run("gh", "api", "repos/{owner}/{repo}/actions/runs/" + run_id + "/jobs"))["jobs"]
        failures = [(j["name"], step["name"]) for j in jobs for step in j["steps"] if step["conclusion"] == "failure"]
        require(job["conclusion"] == "failure" and failures == [("compare", "Financial differences require approval")],
                "Run did not finish with a reviewable difference")
    else:
        require(job["conclusion"] == "success", "Comparison did not complete")
    proof = dict(**refs, run=run_id, differences=len(changes), started=job["created_at"], attempt=job["run_attempt"])
    proof["digest"] = hashlib.sha256(canonical([proof, changes]).encode()).hexdigest()
    return proof


def fresh(proof):
    from datetime import datetime
    age = time.time() - datetime.fromisoformat(proof["started"].replace("Z", "+00:00")).timestamp()
    require(0 <= age < 86400, "Run a fresh comparison for this release")


def validate(proof, refs):
    fresh(proof)
    require(all(proof[key] == value for key, value in refs.items()), "Comparison is stale")
    require(proof["run"].isdigit() and re.fullmatch("[a-f0-9]{64}", proof["digest"]), "Invalid evidence")
    require(proof["differences"] == 0 or
            (proof["differences"] > 0 and proof.get("approved") == proof["digest"]),
            "Review the differences and obtain explicit approval")


def is_billing(record, refs, candidate):
    if billing_paths(refs["live"], candidate) or billing_paths(MAIN, candidate):
        return True
    if not record.is_file():
        return False
    proof = json.loads(record.read_text())
    if proof["live"] != refs["live"] or proof["head"] == proof["live"]:
        return False
    try:
        git("merge-base", "--is-ancestor", proof["head"], candidate)
        return True
    except subprocess.CalledProcessError as error:
        require(error.returncode == 1, "Could not relate the comparison to this release")
        return False


def evidence(record, refs, candidate):
    require(record.is_file(), "Missing billing comparison. Run scripts/compare-billing.sh")
    require(not git("status", "--porcelain"), "Billing release needs a clean tree")
    git("merge-base", "--is-ancestor", refs["main"], candidate)
    require(candidate == refs["head"], "Billing release must be the checked-out revision")
    text = record.read_text()
    proof = json.loads(text)
    require("run" in proof, "Finish the billing comparison")
    validate(proof, refs)
    return proof, hashlib.sha256(text.encode()).hexdigest()


def main():
    require(os.getenv("SWIMSYNC_UNATTENDED") != "1", "Billing comparisons require an attended session")
    parser = argparse.ArgumentParser()
    choice = parser.add_mutually_exclusive_group()
    choice.add_argument("--run", help="collect a comparison run on this exact commit")
    choice.add_argument("--approve", help="record explicit user approval for the displayed difference digest")
    choice.add_argument("--gate", help="check a deploy candidate SHA")
    choice.add_argument("--recheck", nargs=5, metavar=("SHA", "MAIN", "TAG", "LIVE", "EVIDENCE"),
                        help="check a marked SHA again before a production command")
    parser.add_argument("--billing", action="store_true", help="with --gate, require a comparison classed by hand")
    parser.add_argument("--mark", type=Path, help="with --gate, write the deploy mark to this absolute path")
    args = parser.parse_args()
    if (args.billing or args.mark) and not args.gate:
        parser.error("--billing and --mark need --gate")
    started = int(time.time())
    os.chdir(git("rev-parse", "--show-toplevel"))
    record = Path(git("rev-parse", "--absolute-git-dir")) / "swimsync-billing-comparison.json"
    remote = remote_state()
    if args.recheck:
        candidate, *marked, digest = args.recheck
        require(remote == marked, "Remote main or the live release changed after marking")
    refs = revisions(remote)
    require(not git("status", "--porcelain", "--", "supabase", "scripts"), "Commit supabase/ and scripts/ before deployment")
    if args.recheck:
        same = not is_billing(record, refs, candidate) if digest == "none" else evidence(record, refs, candidate)[1] == digest
        require(same, "Comparison changed. Mark the release again")
        return 0
    if args.gate:
        digest = "none"
        if args.billing or is_billing(record, refs, args.gate):
            proof, digest = evidence(record, refs, args.gate)
            proof.pop("approved", None)
            require(collect(proof["run"], refs) == proof, "Comparison changed. Review it again.")
            require(revisions() == refs, "Release changed during verification")
            fresh(proof)
            print("Verified billing comparison", proof["run"], proof["digest"])
        else:
            print("No automatic billing path matched. Confirm indirect effects under deploy Step 2c.")
        if args.mark:
            args.mark.write_text(" ".join([args.gate, str(started), *remote, digest]) + "\n")
        return 0
    require(not git("status", "--porcelain"), "Commit and review the clean candidate first")
    git("merge-base", "--is-ancestor", refs["main"], refs["head"])
    if args.approve:
        proof = json.loads(record.read_text())
        require(proof["differences"] > 0 and proof["digest"] == args.approve, "No matching differences")
        proof.pop("approved", None)
        require(collect(proof["run"], refs) == proof, "Comparison changed. Review it again.")
        proof["approved"] = args.approve
    else:
        record.with_name("swimsync-deploy-ok").unlink(missing_ok=True)
        record.write_text(canonical(refs) + "\n")
        proof = collect(args.run or dispatch(refs["head"]), refs)
    fresh(proof)
    require(revisions() == refs, "Release changed during comparison")
    record.write_text(canonical(proof) + "\n")
    if proof["differences"] and not args.approve:
        print("STOP. Review every difference with the user. Report digest:", proof["digest"])
        return 1
    validate(proof, refs)
    print("Billing comparison accepted for", refs["head"])
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print("Billing comparison blocked:", error, file=sys.stderr)
        sys.exit(2)
