#!/usr/bin/env bash
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
[[ ! -e "$ROOT/.git/swimsync-candidate" ]] || { echo "Isolated candidate: shared stack forbidden" >&2; exit 2; }
DRIVERS=.claude/skills/run-ui-playwright/drivers

usage() {
  echo "usage: scripts/run-change-drivers.sh [--offline | --batch-picks=<directory>] [<base>]   (base: origin/main)"
  echo "Runs the UI drivers scripts/drivers-for-change.sh names for HEAD, and records a full pass against HEAD's tree."
  echo "It RESETS the shared local database before every driver."
  echo "exit: 0 all passed, none needed, or over the cap (recorded: the nightly checks it) · 1 a driver failed · 2 refused to start"
}
refuse() { echo "✗ $1" >&2; exit 2; }

PICK=() BASE=origin/main BATCH=""
for arg in "$@"; do
  case "$arg" in
    -h|--help) usage; exit 0 ;;
    --batch-picks=*) BATCH="${arg#*=}"; [[ -n "$BATCH" ]] || refuse "Missing picks directory" ;;
    --offline) PICK+=(--offline) ;;
    -*) usage >&2; exit 2 ;;
    *) BASE="$arg" ;;
  esac
done

[[ -z "$(git status --porcelain)" ]] || refuse "uncommitted changes: the result is recorded against HEAD's tree, so commit first"
COMMON="$(cd "$(git rev-parse --git-common-dir)" && pwd)"
FROM="$(git merge-base "$BASE" HEAD)"
TREE="$(git rev-parse 'HEAD^{tree}')"

PICKED=0
NIGHT="$(mktemp)" PART=""
trap 'rm -f "$NIGHT" ${PART:+"$PART"}' EXIT
NAMES="$(NIGHTLY_OUT="$NIGHT" scripts/drivers-for-change.sh ${PICK[@]+"${PICK[@]}"} "$BASE")" || PICKED=$?
[[ $PICKED == 0 || $PICKED == 3 ]] || exit 2
if [[ -n "$BATCH" ]]; then
  [[ "$PICKED" == 0 && ${#PICK[@]} == 0 && -s "$NIGHT" && -z "${SWIMSYNC_UNATTENDED:-}" ]] || refuse "Need an attended, online, under-cap selection"
  union="$(node scripts/check-batch-drivers.mjs "$FROM" union "$BATCH")" || refuse "Batch selection failed"
  NAMES="$(jq -er --arg tree "$TREE" --arg nightly "$(cat "$NIGHT")" --arg names "$NAMES" '
    select(.tree == $tree and .nightly == $nightly and (.selected | join("\n")) == $names) | .all[]
  ' <<<"$union")" || refuse "Batch selection changed"
fi
mkdir -p "$COMMON/swimsync-drivers"
EVIDENCE="$COMMON/swimsync-drivers/$TREE"
PART="$(mktemp)"
rm -f "$EVIDENCE"
printf 'base\t%s\n' "$FROM" >"$PART"
if [[ ${#PICK[@]} -gt 0 ]]; then printf 'offline\tthe last nightly was not read\n' >>"$PART"
elif [[ -s "$NIGHT" ]]; then printf 'nightly\t%s\n' "$(cat "$NIGHT")" >>"$PART"
else printf 'nightly\tnone\n' >>"$PART"; fi
if [[ $PICKED == 3 ]]; then printf 'over-cap\tnightly\n' >>"$PART"; fi

if [[ -n "$NAMES" ]]; then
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
fi

[[ "$(git rev-parse 'HEAD^{tree}')" == "$TREE" && -z "$(git status --porcelain)" ]] || refuse "the checkout changed during the run, so nothing is recorded"
printf 'COMPLETE\n' >>"$PART"
cp "$PART" "$EVIDENCE"
echo "✓ recorded for tree ${TREE:0:8}: $(grep -c $'\tPASS$' "$PART" || true) driver(s) passed"
if [[ $PICKED == 3 ]]; then echo "  over the cap: the next nightly checks this change (user, 2026-12-18)"; fi
echo "  A visit is not an assertion (§7.236): open the changed screen's screenshot before you say it works."
