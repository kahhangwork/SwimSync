#!/usr/bin/env bash
# Run every `run:` step of CI's `repo-invariants` job locally, read from ci.yml
# itself — so a step added to CI is run here with no second list to update.
#
#   scripts/check-repo-invariants.sh            # exit 0 = every step passed
#
# WHY (§7.411, hit twice in two days): CI runs these only AFTER the push, and a
# push to main is already the app deploy — so a red here means `main` sits red
# with the apps live, and a second push to fix it. /deploy Step 0 runs this on
# EVERY push, whatever the deploy class (app-only and driver-only included).
#
# G6 (check-db-any.sh) compares against $G6_BASE; CI uses the push's `before`
# sha. Locally that is origin/main — what this push will fast-forward from.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
export G6_BASE="${G6_BASE:-origin/main}" FREEZE_BASE="${FREEZE_BASE:-origin/main}" RATCHET_BASE="${RATCHET_BASE:-origin/main}"

# Extract the job's steps without a YAML library (none is installed): the block
# from `  repo-invariants:` to the next 2-space job key; a `run: X` is one step,
# a `run: |` is the more-indented lines under it.
steps_file="$(mktemp)"
trap 'rm -f "$steps_file"' EXIT
python3 - "$steps_file" <<'PY'
import re, sys
lines = open(".github/workflows/ci.yml").read().splitlines()
start = next(i for i, l in enumerate(lines) if l == "  repo-invariants:")
end = next((i for i in range(start + 1, len(lines)) if re.match(r"^  [A-Za-z0-9_-]+:\s*$", lines[i])), len(lines))
job, steps, i = lines[start:end], [], 0
while i < len(job):
    m = re.match(r"^(\s*)(?:- )?run:\s*(.*)$", job[i])
    if m:
        indent, cmd = len(m.group(1)), m.group(2).strip()
        if cmd in ("|", ">"):
            block, i = [], i + 1
            while i < len(job) and (job[i].strip() == "" or len(job[i]) - len(job[i].lstrip()) > indent):
                block.append(job[i].strip()); i += 1
            steps.append("\n".join(b for b in block if b))
            continue
        steps.append(cmd)
    i += 1
if not steps:
    sys.exit("found no run: steps in repo-invariants — has ci.yml changed shape?")
with open(sys.argv[1], "w") as f:
    f.write("\0".join(steps))
PY
[[ -s "$steps_file" ]] || { echo "✗ could not read repo-invariants from ci.yml" >&2; exit 2; }

fail=0 n=0
while IFS= read -r -d '' step || [[ -n "$step" ]]; do
  n=$((n + 1))
  label="$(head -1 <<<"$step")"
  if out="$(bash -c "set -eo pipefail; $step" 2>&1)"; then
    echo "  ok    $label"
  else
    echo "  FAIL  $label"
    sed 's/^/        /' <<<"$out" | tail -15
    fail=1
  fi
done <"$steps_file"

if ((fail)); then echo "✗ repo-invariants: a step failed — fix it before pushing to main (§7.411)"; exit 1; fi
echo "✓ repo-invariants: all $n steps passed"
