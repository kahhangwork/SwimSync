#!/usr/bin/env bash
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
[[ ! -e "$ROOT/.git/swimsync-candidate" ]] || { echo "Isolated candidate: shared stack forbidden" >&2; exit 2; }
DRIVERS=.claude/skills/run-ui-playwright/drivers

usage() {
  echo "usage: scripts/run-change-drivers.sh [<base>] (default origin/main)"
  echo "Optional local diagnostics. Resets the shared database once per suggested driver."
  echo "Exit 3 means the unattended limit skipped execution."
  echo "Preview with scripts/drivers-for-change.sh. Full sweeps require explicit approval."
}
refuse() { echo "✗ $1" >&2; exit 2; }

BASE=origin/main
for arg in "$@"; do
  case "$arg" in
    -h|--help) usage; exit 0 ;;
    --offline) ;;
    -*) usage >&2; exit 2 ;;
    *) BASE="$arg" ;;
  esac
done

[[ -z "$(git status --porcelain)" ]] || refuse "uncommitted changes: the result is recorded against HEAD's tree, so commit first"
COMMON="$(cd "$(git rev-parse --git-common-dir)" && pwd)"
FROM="$(git merge-base "$BASE" HEAD)"
TREE="$(git rev-parse 'HEAD^{tree}')"

PICKED=0
NOTES="$(mktemp)"
trap 'rm -f "$NOTES"' EXIT
NAMES="$(scripts/drivers-for-change.sh "$BASE" 2>"$NOTES")" || PICKED=$?
cat "$NOTES" >&2
if [[ "$PICKED" == 3 && "${SWIMSYNC_UNATTENDED:-}" == 1 ]]; then
  echo "SKIPPED overnight limit exceeded, no drivers executed. Record pending coverage."
  exit 3
fi
[[ "$PICKED" == 0 ]] || exit 2
[[ -n "$NAMES" ]] || { echo "No drivers executed."; exit 0; }
all=("$DRIVERS"/verify-*.mjs)
count="$(wc -l <<<"$NAMES")"
(( count < ${#all[@]} )) || refuse "Selection covers the full sweep. Use the full runner only on the user's word."
mkdir -p "$COMMON/swimsync-drivers"
PART="$(mktemp "$COMMON/swimsync-drivers/$TREE.XXXXXX")"
trap 'rm -f "$PART" "$NOTES"' EXIT
printf 'base\t%s\ntree\t%s\n' "$FROM" "$TREE" >"$PART"
cat "$NOTES" >>"$PART"

WTS="$(git worktree list --porcelain | grep -c '^worktree ' || true)"
if [[ "$WTS" != 1 ]]; then
  [[ "${SWIMSYNC_UNATTENDED:-}" == 1 && "$WTS" == 2 && "$ROOT" == */.claude/worktrees/overnight-* ]] \
    || refuse "another worktree exists, and this resets the database it shares"
fi
PIDS=()
for url in "${ADMIN_URL:-http://localhost:3000}" "${EXPO_URL:-http://localhost:8081}"; do
  port="${url##*:}"; port="${port%%/*}"
  pid="$(lsof -nP -tiTCP:"$port" -sTCP:LISTEN | head -1 || true)"
  [[ -n "$pid" ]] || refuse "nothing listens on :$port — start both dev servers"
  cwd="$(lsof -a -p "$pid" -d cwd -Fn | sed -n 's/^n//p')"
  [[ "$cwd" == "$ROOT"/* ]] || refuse "the server on :$port runs from $cwd, not this checkout"
  PIDS+=("$pid")
done
node scripts/lib/bundle-proof.mjs "$FROM" "${PIDS[@]}" || exit 2

RUNS="$(mktemp -d)"
echo "⚠ this resets the shared local database, once per driver"
failed=()
while IFS= read -r name <&3; do
  if RUN_DIR="$RUNS/$name" "$DRIVERS/run-all-drivers.sh" --only "$name"; then
    score="$("$DRIVERS/check-driver-floors.sh" --score "$RUNS/$name/$name.log")"
    floor="$(awk -F'\t' -v n="$name" '$1 == n { print $2 }' "$DRIVERS/driver-check-floors.tsv")"
    printf '%s\t%s\tPASS\n' "$name" "$score" >>"$PART"
    echo "  $name: $score, floor ${floor:-none} · screenshots: $RUNS/$name/shots-$name"
  else
    failed+=("$name")
  fi
done 3<<<"$NAMES"
if ((${#failed[@]})); then
  echo "✗ failed: ${failed[*]} — nothing recorded · logs: $RUNS" >&2
  exit 1
fi

[[ "$(git rev-parse 'HEAD^{tree}')" == "$TREE" && -z "$(git status --porcelain)" ]] || refuse "the checkout changed during the run, so nothing is recorded"
printf 'SELECTED PASS\n' >>"$PART"
mv "$PART" "$PART.complete"
echo "Report: $PART.complete"
echo "✓ selected diagnostics for tree ${TREE:0:8}: $(grep -c $'\tPASS$' "$PART.complete" || true) driver(s) passed"
echo "  A visit is not an assertion (§7.236): open the changed screen's screenshot before you say it works."
