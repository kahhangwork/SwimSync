#!/usr/bin/env bash
set -uo pipefail

usage() {
  cat <<'USAGE'
Usage: scripts/mutate.sh <file> <old> <new> --want <failing test name> -- <test command…>
Exit:  0 KILLED (the test went red, naming --want) · 1 SURVIVED · 2 refused or broken
USAGE
  exit 2
}

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
(($# >= 6)) || usage
file="$1" old="$2" new="$3"; shift 3
[[ "${1:-}" == --want ]] || usage
want="$2"; shift 2
[[ "${1:-}" == -- ]] || usage
shift
cmd=("$@")

[[ -f "$file" ]] || { echo "✗ no such file: $file" >&2; exit 2; }
git ls-files --error-unmatch -- "$file" >/dev/null 2>&1 || { echo "✗ $file is not tracked — the harness restores from HEAD, so it mutates tracked files only" >&2; exit 2; }
git diff --quiet HEAD -- "$file" || { echo "✗ $file differs from HEAD — commit or stash it first; the restore would discard it (§7.311)" >&2; exit 2; }

port=""
case "$file" in
  SwimChapterAdmin/*) port=3000 ;;
  SwimChapterApp/*) port=8081 ;;
esac
if [[ -n "$port" ]] && lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "✗ a dev server is listening on :$port — it would hot-reload the mutant into the running app; stop it first (§7.321)" >&2
  exit 2
fi

restore() { git show "HEAD:$file" > "$file"; }
trap restore EXIT

python3 -I - "$file" "$old" "$new" <<'PY' || exit 2
import sys
path, old, new = sys.argv[1:4]
src = open(path).read()
n = src.count(old)
if n != 1:
    sys.exit(f"✗ the mutation's <old> text occurs {n} times in {path} — it must occur exactly once")
open(path, "w").write(src.replace(old, new))
PY

deno=0
for i in "${!cmd[@]}"; do
  if [[ "${cmd[$i]}" == deno && "${cmd[$((i + 1))]:-}" == test ]]; then
    deno=1
    cmd=("${cmd[@]:0:$((i + 2))}" --no-check "${cmd[@]:$((i + 2))}")
    break
  fi
done

out="$("${cmd[@]}" 2>&1)"; rc=$?

if ((deno)) && ! grep -Eq '[0-9]+ passed \| [0-9]+ failed' <<<"$out"; then
  printf '%s\n' "$out" | tail -15 >&2
  echo "✗ deno printed no 'N passed | M failed' summary — no test ran (a type error or an import failure), so this is not a verdict (§7.329)" >&2
  exit 2
fi

if grep -Fq '(uncaught error)' <<<"$out"; then
  printf '%s\n' "$out" | tail -15 >&2
  echo "✗ a test file failed to load (uncaught error) — the mutant broke an import, so no test judged it (§7.329)" >&2
  exit 2
fi

named=0
while IFS= read -r line; do
  [[ "$line" == *"$want"* ]] && [[ "$line" =~ (✕|×|=\>|not\ ok|Failed\ test|FAIL|failed) ]] && named=1
done <<<"$(sed $'s/\x1b\\[[0-9;]*m//g' <<<"$out")"

if ((rc != 0)) && ((named)); then
  echo "KILLED: the mutant turned '$want' red (exit $rc)"
  exit 0
fi
printf '%s\n' "$out" | tail -15
if ((rc != 0)); then
  echo "SURVIVED: the command failed (exit $rc) but never named '$want' — it went red for another reason"
else
  echo "SURVIVED: every test passed with the mutant in place"
fi
exit 1
