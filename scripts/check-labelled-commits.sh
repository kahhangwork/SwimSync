#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BASE="${LABELLED_BASE:-origin/main}"
if [[ -n "${GITHUB_ACTIONS:-}" ]]; then echo "✓ labelled-commit proofs run in CI's runtime-identity job"; exit 0; fi
rc=0 n=0
while read -r sha subject; do
  case "$subject" in
    types\(*) n=$((n + 1)); "$ROOT/scripts/check-runtime-identical.sh" "$sha~1" "$sha" || rc=1 ;;
    comments\(*) n=$((n + 1)); "$ROOT/scripts/check-runtime-identical.sh" --comments "$sha~1" "$sha" || rc=1 ;;
  esac
done < <(git -C "$ROOT" log --no-merges --format='%H %s' "$BASE..HEAD")
echo "checked $n types(…)/comments(…) commit(s) in $BASE..HEAD"
exit $rc
