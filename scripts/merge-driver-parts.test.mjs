import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { allDrivers, mergeParts } from "./merge-driver-parts.mjs";
import { MACHINES, MAX_PICK, partsFor, pick } from "./lib/driver-pick.mjs";

const RUNNER = join(dirname(fileURLToPath(import.meta.url)), "../.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh");
const list = (...args) => execFileSync("bash", [RUNNER, ...args, "--list"], { encoding: "utf8" }).trim().split("\n");
const HEAD = "Real clock\n\n| driver | result | score | secs |\n|---|---|---|---|\n";

function run(parts, expected) {
  const root = mkdtempSync(join(tmpdir(), "driver-parts-"));
  for (const [part, files] of Object.entries(parts)) {
    mkdirSync(join(root, "parts", part), { recursive: true });
    for (const [f, body] of Object.entries(files)) writeFileSync(join(root, "parts", part, f), body);
  }
  const outDir = join(root, "out");
  const got = mergeParts({ partsDir: join(root, "parts"), outDir, expected });
  return { ...got, outDir, summary: readFileSync(join(outDir, "summary.md"), "utf8") };
}
const pass = (...names) => HEAD + names.map((n) => `| ${n} | PASS | 3/3 | 9 |\n`).join("");

test("the nightly's five parts cover every driver exactly once", () => {
  const all = [1, 2, 3, 4, 5].flatMap((i) => list("--shard", `${i}/5`));
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual([...all].sort(), allDrivers());
  assert.deepEqual(list().sort(), allDrivers());
});

const YML = readFileSync(join(dirname(RUNNER), "../../../../.github/workflows/ui-drivers.yml"), "utf8");
const PICK = join(dirname(fileURLToPath(import.meta.url)), "lib/driver-pick.mjs");
const cli = (...args) => spawnSync("node", [PICK, ...args], { encoding: "utf8" });

test("the workflow splits into as many parts as the plan says, and the runner is told how many", () => {
  assert.match(YML, /part: \$\{\{ fromJSON\(needs\.plan\.outputs\.parts\) \}\}/);
  assert.match(YML, /SHARD: \$\{\{ matrix\.part \}\}\/\$\{\{ strategy\.job-total \}\}/);
  assert.match(YML, /args=\(--shard "\$SHARD"\); if \[ -n "\$ONLY" \]; then args\+=\(--only "\$ONLY"\); fi/);
  assert.equal(cli("--parts", "").stdout, "parts=[1,2,3,4,5]\n");
});

test("chosen runs each get a slot, and only a full run on main touches the nightly's issue", () => {
  assert.match(YML, /^run-name: "\$\{\{ inputs\.only && format\('UI drivers \[\{0\}\] \{1\}', inputs\.tag, inputs\.only\) \|\| 'UI drivers \(nightly\)' \}\}"$/m);
  assert.match(YML, /group: ui-drivers-\$\{\{ inputs\.only && github\.run_id \|\| github\.ref \}\}/);
  assert.match(YML, /if: always\(\) && github\.event\.inputs\.only == '' && github\.ref == 'refs\/heads\/main'/);
});

test("a chosen list is cleaned up, sized and refused when it is wrong", () => {
  assert.deepEqual(pick("levels, app-auth levels\nroles"), ["app-auth", "levels", "roles"]);
  assert.deepEqual([1, 3, 5, 15].map((n) => partsFor(n).length), [1, 3, 5, MACHINES]);
  const all = allDrivers();
  assert.equal(pick(all.slice(0, MAX_PICK).join(",")).length, MAX_PICK);
  assert.throws(() => pick(all.slice(0, MAX_PICK + 1).join(",")), /16 tests chosen, and 15 is the most/);
  assert.throws(() => pick("levels,nope,../x"), /no such browser test: \.\.\/x, nope/);
  for (const blank of ["", " , ", undefined]) assert.throws(() => pick(blank), /no browser test was named/);
  assert.equal(cli("--parts", "levels,roles").stdout, "parts=[1,2]\n");
  for (const bad of [["--parts", "nope"], ["--parts", " , "], [""], []]) assert.equal(cli(...bad).status, 2, bad.join(" "));
});

test("a chosen list is covered exactly once across its machines", () => {
  const names = allDrivers().slice(3, 11);
  const n = partsFor(names.length).length;
  const got = Array.from({ length: n }, (_, i) => list("--only", names.join(","), "--shard", `${i + 1}/${n}`));
  assert.ok(got.every((part) => part.length > 0));
  assert.deepEqual(got.flat().sort(), names);
  for (const raw of ["roles, levels", "levels,,roles", " ,levels\n roles, "]) {
    assert.deepEqual(list("--only", raw), ["levels", "roles"], raw);
    assert.deepEqual(pick(raw), ["levels", "roles"], raw);
  }
});

test("the runner refuses a bad part, an unknown name in a list, and a blank list", () => {
  for (const args of [["--shard", "6/5"], ["--shard", "0/5"], ["--shard", "x"], ["--only", "levels,nope"], ["--only", ""], ["--only", " , "], ["--only"]])
    assert.equal(spawnSync("bash", [RUNNER, ...args, "--list"]).status, 2, args.join(" "));
});

test("the runner itself holds the 15-test cap, so a list can never be a full sweep", () => {
  const all = allDrivers();
  assert.equal(list("--only", all.slice(0, MAX_PICK).join(",")).length, MAX_PICK);
  assert.deepEqual(list("--only", `${"levels,".repeat(15)}roles`), ["levels", "roles"]);
  for (const n of [MAX_PICK + 1, all.length]) assert.equal(spawnSync("bash", [RUNNER, "--only", all.slice(0, n).join(","), "--list"]).status, 2, String(n));
});

test("a merged chosen run is red when one of its tests never ran", () => {
  const root = mkdtempSync(join(tmpdir(), "driver-parts-"));
  mkdirSync(join(root, "parts/p"), { recursive: true });
  const merge = (only) => spawnSync("node", [join(dirname(PICK), "../merge-driver-parts.mjs"), join(root, "parts"), join(root, "out"), "--only", only], { encoding: "utf8" });
  writeFileSync(join(root, "parts/p/summary.md"), pass("levels"));
  assert.equal(merge("levels").status, 0);
  const short = merge("levels,roles");
  assert.equal(short.status, 1);
  assert.match(short.stdout, /1 of 2 driver\(s\) never ran/);
  assert.notEqual(merge("levels,nope").status, 0);
});

test("two green parts are green, sorted, with logs and notes kept", () => {
  const r = run({
    "p-1": { "summary.md": `${pass("b")}\n⚠ b: raise the floor\n`, "functions.log": "one", "b.log": "B" },
    "p-2": { "summary.md": pass("a"), "functions.log": "two", "a.log": "A" },
  }, ["a", "b"]);
  assert.equal(r.ok, true);
  assert.ok(r.summary.indexOf("| a |") < r.summary.indexOf("| b |"));
  assert.match(r.summary, /⚠ b: raise the floor/);
  assert.match(readFileSync(join(r.outDir, "functions.log"), "utf8"), /p-1[^]*one[^]*p-2[^]*two/);
  assert.ok(existsSync(join(r.outDir, "a.log")) && existsSync(join(r.outDir, "b.log")));
});

test("a failed driver, a missing part and a part with no summary are red", () => {
  for (const result of ["FAIL", "FAIL (check total: 2 of 3)", "TIMEOUT", "ABORT (auth)"]) {
    const bad = run({ p: { "summary.md": `${HEAD}| a | ${result} | 2/3 | 9 |\n` } }, ["a"]);
    assert.equal(bad.ok, false, result);
    assert.deepEqual(bad.failed, ["a"]);
  }
  const gone = run({ p: { "summary.md": pass("a") } }, ["a", "b"]);
  assert.equal(gone.ok, false);
  assert.match(gone.summary, /\| b \| NOT RUN \|/);
  assert.match(gone.summary, /1 of 2 driver\(s\) never ran/);
  assert.equal(run({ p: { "functions.log": "x" } }, ["a"]).ok, false);
  assert.equal(run({}, ["a"]).ok, false);
});

test("a driver reported twice, an unknown driver and an empty expectation are red", () => {
  assert.equal(run({ p: { "summary.md": pass("a") }, q: { "summary.md": pass("a") } }, ["a"]).ok, false);
  assert.equal(run({ p: { "summary.md": pass("a", "z") } }, ["a"]).ok, false);
  assert.equal(run({ p: { "summary.md": HEAD } }, []).ok, false);
});

function sandbox({ branch = "feat/x", gh = "", pushFails = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), "browser-tests-"));
  const bin = join(root, "bin");
  const repo = join(root, "repo");
  const drivers = join(repo, ".claude/skills/run-ui-playwright/drivers");
  mkdirSync(bin);
  mkdirSync(join(repo, "scripts/lib"), { recursive: true });
  mkdirSync(drivers, { recursive: true });
  const here = dirname(fileURLToPath(import.meta.url));
  for (const f of ["browser-tests.sh", "watch-run.sh", "lib/driver-pick.mjs"]) copyFileSync(join(here, f), join(repo, "scripts", f));
  const exe = (path, body) => (writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`), chmodSync(path, 0o755));
  for (const n of ["levels", "roles"]) writeFileSync(join(drivers, `verify-${n}.mjs`), "");
  exe(join(drivers, "run-all-drivers.sh"), 'echo "MAC $*"; echo x >> "$LOG.mac"; sleep "${MAC_SECS:-0}"; exit "${MAC_RC:-0}"');
  const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, LOG: join(root, "log"), WATCH_POLL: "0", FIND_POLL: "0", SWIMSYNC_UNATTENDED: "" };
  for (const k of Object.keys(env)) if (k.startsWith("GIT_")) delete env[k];
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd: repo, env, encoding: "utf8" }).trim();
  execFileSync("git", ["init", "-q", "--bare", join(root, "origin.git")], { env });
  git("init", "-q", "-b", branch);
  git("remote", "add", "origin", pushFails ? join(root, "missing.git") : join(root, "origin.git"));
  git("add", ".");
  git("commit", "-qm", "base");
  exe(join(bin, "git"), `[[ -n "\${GIT_FAILS:-}" && "$*" == "$GIT_FAILS" ]] && exit 128; exec "${execFileSync("which", ["git"], { encoding: "utf8" }).trim()}" "$@"`);
  exe(join(bin, "pgrep"), '[[ -n "${BUSY:-}" && "$BUSY" =~ $2 ]] && { echo 4242; exit 0; }; exit 1');
  exe(join(bin, "lsof"), '[[ "${SERVER_CWD:-}" != none ]] || exit 1; if [[ "$*" == *"-d cwd"* ]]; then echo "n${SERVER_CWD:-$(pwd -P)/SwimChapterAdmin}"; else echo 77; fi');
  exe(join(bin, "gh"), `echo "$*" >> "$LOG"
sha="\${FAKE_SHA:-$(git rev-parse HEAD)}"
case "$1 $2" in
  "workflow run") ${gh || ":"}; for a in "$@"; do [[ "$a" == tag=* ]] && echo "\${a#tag=}" > "$LOG.tag"; done ;;
  "run list") [[ -n "\${LOST:-}" ]] && { echo "[]"; exit 0; }; printf '[{"databaseId":7,"displayTitle":"UI drivers [x] levels","headSha":"other"},{"databaseId":8,"displayTitle":"UI drivers [other] roles","headSha":"%s"},{"databaseId":9,"displayTitle":"UI drivers [%s] levels","headSha":"%s"}]' "$sha" "$(cat "$LOG.tag")" "$sha" ;;
  "run view") if [[ "$*" == *workflowName* ]]; then echo "completed|\${VERDICT:-success}|UI|abc"; else echo "\${VERDICT:-success}"; fi ;;
  "run download") [[ -n "\${NO_FILES:-}" ]] && exit 1; for ((i = 1; i <= $#; i++)); do [[ "\${!i}" == -D ]] && { j=$((i + 1)); mkdir -p "\${!j}"; echo "| levels | PASS |" > "\${!j}/summary.md"; }; done ;;
esac
exit 0`);
  const go = (args, extra = {}) => {
    const r = spawnSync("bash", ["scripts/browser-tests.sh", ...args], { cwd: repo, env: { ...env, ...extra }, encoding: "utf8" });
    return { rc: r.status, out: r.stdout + r.stderr };
  };
  const calls = () => (existsSync(env.LOG) ? readFileSync(env.LOG, "utf8") : "");
  const pushed = () => execFileSync("git", ["ls-remote", "--heads", join(root, "origin.git")], { env, encoding: "utf8" });
  return { go, git, calls, pushed, repo, env };
}

test("the switch: GitHub until told otherwise, kept for the repo, overridden for one run", () => {
  const s = sandbox();
  assert.match(s.go(["--default"]).out, /^github/);
  assert.equal(s.go(["--default", "mac"]).rc, 0);
  assert.match(s.go(["--default"]).out, /^mac/);
  assert.match(s.go(["levels", "roles"]).out, /MAC --only levels,roles/);
  assert.equal(s.calls(), "");
  assert.match(s.go(["--on", "github", "levels"]).out, /GitHub/);
  assert.match(s.calls(), /workflow run ui-drivers\.yml --ref feat\/x -f only=levels -f tag=/);
  for (const args of [["--default", "cloud"], ["levels", "--default"], ["--default", "mac", "levels"], ["--on", "mac", "--default"]]) assert.equal(s.go(args).rc, 2, args.join(" "));
  s.git("config", "swimsync.browserTests", "typo");
  assert.equal(s.go(["levels"]).rc, 2);
  const broken = sandbox();
  for (const on of ["config --get swimsync.browserTests", "status --porcelain"]) assert.equal(broken.go(["levels"], { GIT_FAILS: on }).rc, 2, on);
  assert.equal(broken.pushed() + broken.calls(), "");
});

test("a GitHub run pushes its own branch, waits, and reports the real verdict", () => {
  const s = sandbox();
  const ok = s.go(["levels"]);
  assert.equal(ok.rc, 0, ok.out);
  assert.match(ok.out, /\| levels \| PASS \|/);
  assert.match(s.pushed(), /refs\/heads\/feat\/x/);
  assert.match(ok.out, /1 commit\(s\) become public:\n *[0-9a-f]+ base/);
  assert.doesNotMatch(s.go(["levels"]).out, /become public/);
  assert.match(s.calls(), /run download 9 /);
  assert.equal(s.go(["levels"], { VERDICT: "failure" }).rc, 1);
  assert.equal(s.go(["levels"], { VERDICT: "cancelled" }).rc, 1);
  const lost = s.go(["levels"], { NO_FILES: "1" });
  assert.equal(lost.rc, 3);
  assert.doesNotMatch(lost.out, /✓ passed/);
});

test("it refuses main, prototype branches, uncommitted work, bad names and overnight pushes", () => {
  for (const branch of ["main", "prototype/a"]) {
    const s = sandbox({ branch });
    assert.equal(s.go(["levels"]).rc, 2, branch);
    assert.equal(s.pushed() + s.calls(), "", branch);
  }
  const s = sandbox();
  for (const args of [["nope"], [], ["--on", "cloud", "levels"], ["--on"], ["--wat", "levels"]]) assert.equal(s.go(args).rc, 2, args.join(" "));
  assert.equal(s.go(["levels"], { SWIMSYNC_UNATTENDED: "1" }).rc, 2);
  writeFileSync(join(s.repo, "new.txt"), "x");
  assert.equal(s.go(["levels"]).rc, 2);
  assert.equal(s.pushed() + s.calls(), "");
});

test("when GitHub cannot answer it says so, and never moves to the Mac", () => {
  const cases = [
    [sandbox({ pushFails: true }), {}],
    [sandbox({ gh: "echo 'HTTP 503' >&2; exit 1" }), {}],
    [sandbox(), { LOST: "1", FIND_TRIES: "2" }],
    [sandbox(), { FAKE_SHA: "0123456789", FIND_TRIES: "2" }],
  ];
  for (const [s, env] of cases) {
    const r = s.go(["levels"], env);
    assert.equal(r.rc, 3, r.out);
    assert.doesNotMatch(r.out, /MAC --only/);
    assert.match(r.out, /--on mac/);
  }
});

test("a Mac run waits its turn: it refuses while another run holds the database", () => {
  const s = sandbox();
  for (const other of ["node ./verify-roles.mjs", "supabase test db", "deno test --allow-net", "supabase db reset", "bash scripts/db-reset.sh"]) assert.equal(s.go(["--on", "mac", "levels"], { BUSY: other }).rc, 2, other);
  const busy = s.go(["--on", "mac", "levels"], { BUSY: "bash ./run-all-drivers.sh --only roles" });
  assert.equal(busy.rc, 2);
  assert.match(busy.out, /4242/);
  assert.doesNotMatch(s.go(["--on", "mac", "levels"]).out, /uncommitted/);
  writeFileSync(join(s.repo, "edit.txt"), "x");
  assert.match(s.go(["--on", "mac", "levels"]).out, /uncommitted changes.*proves nothing about the commit/);
  assert.doesNotMatch(busy.out, /MAC --only/);
  assert.equal(s.go(["--on", "mac", "levels"], { MAC_RC: "4" }).rc, 4);
  assert.equal(s.go(["--on", "mac", "levels"]).rc, 0);
});

test("two Mac runs started together: only one runs, and the lock goes with it", () => {
  const s = sandbox();
  const both = spawnSync("bash", ["-c", 'for i in 1 2 3 4; do scripts/browser-tests.sh --on mac levels >/dev/null 2>&1 & done; rc=0; for p in $(jobs -p); do wait "$p" || rc=$((rc + 1)); done; echo "$rc"'],
    { cwd: s.repo, env: { ...s.env, MAC_SECS: "2" }, encoding: "utf8" });
  assert.equal(both.stdout.trim(), "3");
  assert.equal(readFileSync(`${s.env.LOG}.mac`, "utf8"), "x\n");
  assert.equal(s.go(["--on", "mac", "levels"]).rc, 0);
});

test("a Mac run refuses while the overnight loop has the machine, and refuses another checkout's servers", () => {
  const s = sandbox();
  const wrong = s.go(["--on", "mac", "levels"], { SERVER_CWD: "/somewhere/else/SwimChapterAdmin" });
  assert.equal(wrong.rc, 2);
  assert.match(wrong.out, /\/somewhere\/else/);
  assert.equal(s.go(["--on", "mac", "levels"], { SERVER_CWD: "none" }).rc, 2);
  assert.equal(s.go(["--on", "mac", "levels"], { SERVER_CWD: `${realpathSync(s.repo)}/.claude/worktrees/other/SwimChapterApp` }).rc, 2);
  assert.equal(s.go(["--on", "mac", "levels"], { SERVER_CWD: `${realpathSync(s.repo)}/SwimChapterAdmin` }).rc, 0);
  assert.equal(s.go(["--on", "mac", "levels"], { ADMIN_URL: "http://another-host:3000" }).rc, 2);
  assert.doesNotMatch(s.go(["--on", "mac", "levels"]).out, /other worktree/);
  s.git("worktree", "add", "-q", join(s.repo, "../sibling"), "-b", "sibling");
  const shared = s.go(["--on", "mac", "levels"]);
  assert.equal(shared.rc, 2);
  assert.match(shared.out, /1 other worktree\(s\) share the database this resets.*--my-turn/);
  assert.equal(s.go(["--on", "mac", "--my-turn", "levels"]).rc, 0);
  s.git("worktree", "add", "-q", join(s.repo, "../overnight-1"), "-b", "night");
  const night = s.go(["--on", "mac", "--my-turn", "levels"]);
  assert.equal(night.rc, 2);
  assert.match(night.out, /overnight/);
});

test("the nightly's page record is learned from the nightly, never from a branch's run", () => {
  assert.match(readFileSync(join(dirname(PICK), "driver-visits.mjs"), "utf8"), /"--workflow=ui-drivers\.yml", "--event=schedule"/);
});
