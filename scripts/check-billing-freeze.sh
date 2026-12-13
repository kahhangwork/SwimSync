#!/usr/bin/env bash
# Usage: FREEZE_BASE=<rev> scripts/check-billing-freeze.sh   (default base origin/main; exit 0 ok · 1 frozen · 2 broken)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FILE="$ROOT/scripts/billing-freeze.txt"
BASE="${FREEZE_BASE:-origin/main}"
RX='^(supabase/functions/(generate-invoices|_shared|public-invoice|credit-note-emails)/|supabase/migrations/|supabase/config\.toml$|SwimSyncAdmin/app/api/(generate-invoices|resend-invoice-email)/|SwimSyncAdmin/app/\(admin\)/(invoices|credit-notes|packages|lessons|attendance)/|SwimSyncAdmin/lib/(billingMonths|invoiceTag|packageCoverage)\.ts$|SwimSyncApp/app/invoice/|SwimSyncApp/features/(mark-attendance|billing|invoice-detail)/|Swim(SyncApp|SyncAdmin)/lib/(attendance(Completeness|Payload|SaveError|Window)|creditNoteEmail|markableFloor|lessonDates)\.ts$|Swim(SyncApp|SyncAdmin)/package-lock\.json$)'

[[ -f "$FILE" ]] || { echo "✓ billing freeze: none (scripts/billing-freeze.txt absent)"; exit 0; }
start="$(grep -vE '^\s*(#|$)' "$FILE" | head -1 | tr -d '[:space:]')"
[[ "$start" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo "✗ scripts/billing-freeze.txt: want one YYYY-MM-DD line, got '$start'" >&2; exit 2; }
[[ "$(TZ=Asia/Singapore date +%z)" == "+0800" ]] || { echo "✗ TZ=Asia/Singapore is not +0800 here — install tzdata" >&2; exit 2; }
today="$(TZ=Asia/Singapore date +%F)"
git -C "$ROOT" rev-parse --verify --quiet "$BASE^{commit}" >/dev/null || { echo "✗ unknown base: $BASE" >&2; exit 2; }

if [[ "$today" < "$start" ]]; then
  echo "✓ billing freeze: starts $start (SGT), today $today — billing-path pushes still allowed"
  exit 0
fi
hits="$(git -C "$ROOT" diff --name-only "$BASE" HEAD | grep -E "$RX" || true)"
if [[ -z "$hits" ]]; then
  echo "✓ billing freeze in force since $start — this push touches no billing path"
  exit 0
fi
echo "✗ billing freeze in force since $start (SGT): this push touches the billing path:"
sed 's/^/    /' <<<"$hits"
echo "  Only a revert the user said yes to may ship. The user deletes scripts/billing-freeze.txt once the"
echo "  December run is generated, emailed and INVOICE_RUNBOOK 'After generating' is ticked (COMMENT_PURGE_PLAN S1)."
exit 1
