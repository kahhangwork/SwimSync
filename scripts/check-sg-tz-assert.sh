#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
USES_RE='TZ=Asia/Singapore[[:space:]]+date'
ASSERTS_RE='TZ=Asia/Singapore[[:space:]]+date[[:space:]]+\+%z.*\+0800'

offending() {
  local f="$1" body
  body="$(grep -vE '^[[:space:]]*#' "$f" || true)"
  grep -qE -- "$USES_RE" <<< "$body" || return 1
  grep -qE -- "$ASSERTS_RE" <<< "$body" && return 1
  return 0
}

canary="$(mktemp)"; trap 'rm -f "$canary"' EXIT
printf '%s\n' 'today="$(TZ=Asia/Singapore date +%F)"' > "$canary"
offending "$canary" || { echo "✗ check-sg-tz-assert canary: an unasserted use was not caught" >&2; exit 2; }
printf '%s\n' '[[ "$(TZ=Asia/Singapore date +%z)" == "+0800" ]] || exit 2' >> "$canary"
! offending "$canary" || { echo "✗ check-sg-tz-assert canary: an asserted use was refused" >&2; exit 2; }

if (($# > 0)); then FILES=("$@"); else
  FILES=()
  while IFS= read -r f; do FILES+=("$ROOT/$f"); done < <(git -C "$ROOT" ls-files -- '*.sh')
fi
((${#FILES[@]} >= 20 || $# > 0)) || { echo "✗ check-sg-tz-assert: scanned too few shell files" >&2; exit 2; }

hits=""
for f in "${FILES[@]}"; do
  if offending "$f"; then hits+="    ${f#"$ROOT"/}"$'\n'; fi
done
echo "scanned ${#FILES[@]} shell files"
if [[ -n "$hits" ]]; then
  echo "✗ TZ=Asia/Singapore date with no +0800 assertion (§7.310):"
  printf '%s' "$hits"
  cat <<'MSG'
Without tzdata, TZ=Asia/Singapore silently means UTC: a date up to 8 hours (on the 1st, a month) wrong.
Add, before the first use:
  [[ "$(TZ=Asia/Singapore date +%z)" == "+0800" ]] || { echo "✗ TZ=Asia/Singapore is not +0800 here — install tzdata" >&2; exit 2; }
MSG
  exit 1
fi
echo "✓ every SGT shell date asserts +0800"
