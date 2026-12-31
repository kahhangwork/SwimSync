#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FILE="$ROOT/scripts/billing-freeze.txt"
BASE="${FREEZE_BASE-origin/main}"

[[ -f "$FILE" ]] || { echo "✓ billing freeze: none (scripts/billing-freeze.txt absent)"; exit 0; }
patterns="$(grep -vE '^[[:space:]]*$' "$ROOT/scripts/lib/billing-paths.txt" | paste -sd'|' -)" || {
  echo "✗ billing-paths.txt missing, empty or unreadable" >&2
  exit 2
}
RX="^($patterns)"
start="$(grep -vE '^\s*(#|$)' "$FILE" | head -1 | tr -d '[:space:]')"
[[ "$start" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo "✗ scripts/billing-freeze.txt: want one YYYY-MM-DD line, got '$start'" >&2; exit 2; }
[[ "$(TZ=Asia/Singapore date +%z)" == "+0800" ]] || { echo "✗ TZ=Asia/Singapore is not +0800 here — install tzdata" >&2; exit 2; }
today="$(TZ=Asia/Singapore date +%F)"
git -C "$ROOT" rev-parse --verify --quiet "$BASE^{commit}" >/dev/null || { echo "✗ unknown base: $BASE" >&2; exit 2; }

if [[ "$today" < "$start" ]]; then
  echo "✓ billing freeze: starts $start (SGT), today $today — billing-path pushes still allowed"
  exit 0
fi
changed="$(git -C "$ROOT" diff --no-renames --name-only -z "$BASE" HEAD -- |
  perl -0ne 'chomp; s/\n/\\n/g; print "$_\n"')" || {
  echo "✗ cannot compare billing paths against $BASE" >&2
  exit 2
}
hits="$(LC_ALL=C grep -E "$RX" <<<"$changed")" || [[ $? == 1 ]] || exit 2
if [[ -z "$hits" ]]; then
  echo "✓ billing freeze in force since $start — this push touches no billing path"
  exit 0
fi
echo "✗ billing freeze in force since $start (SGT): this push touches the billing path:"
sed 's/^/    /' <<<"$hits"
echo "  A revert needs owner approval and must still pass the freeze check."
echo "  Only the owner may delete scripts/billing-freeze.txt after all S1 checks pass."
echo "  See INVOICE_RUNBOOK.md for December 2026 generation, verified WhatsApp delivery,"
echo "  reconciliation of exceptions and 'After generating'. Keep automatic invoice email off."
exit 1
