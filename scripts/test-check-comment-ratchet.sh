#!/usr/bin/env bash
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
S="$(mktemp -d)" && [[ -d "$S" ]] || { echo "✗ no temporary directory, so nothing was tested" >&2; exit 2; }
trap 'rm -rf "$S"' EXIT
unset GIT_DIR GIT_WORK_TREE GIT_PREFIX
export GIT_INDEX_FILE="$S/index"
pass=0; fail=0
F=scripts/lib/ratchet-canary.mjs
try() {
  local want="$2" body="$3" r got blob
  git -C "$ROOT" read-tree HEAD || exit 2
  blob="$(printf '%s\n' "$body" | git -C "$ROOT" hash-object -w --stdin)" || exit 2
  git -C "$ROOT" update-index --add --cacheinfo "100644,$blob,$F" || exit 2
  (cd "$ROOT" && RATCHET_BASE=HEAD bash scripts/check-comment-ratchet.sh --staged) >"$S/out" 2>&1; r=$?
  case $r in 0) got=allow ;; 1) got=REFUSE ;; *) got="ERR$r" ;; esac
  if [[ "$got" == "$want" ]]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL $1: want $want got $got"; cat "$S/out"; fi
}
M='sleep''-ok: canary'
try 'a staged file with no marker' allow 'export const a = 1;'
try 'a staged file with a new opt-out marker' REFUSE "export const a = 1; // $M"
try 'a staged file with a prose comment' REFUSE 'export const a = 1; // adds one'
if grep -Fq 'check-comment-ratchet.sh" --staged' "$ROOT/.githooks/pre-commit"; then pass=$((pass+1)); else fail=$((fail+1)); echo 'FAIL the pre-commit hook does not run the ratchet'; fi
echo "comment ratchet (staged): $pass passed, $fail failed"
[[ $fail == 0 ]]
