#!/usr/bin/env bash

set -euo pipefail
cd "$(cd "$(dirname "$0")/.." && pwd)"

GETTER='\.get(Hours|Minutes|Day|Date|Month|FullYear)\(\)'
MONTH_LENGTH='new Date\([^(),]+,[^(),]+, *0\)\.getDate\(\)'

scan() { sed -E "s/$MONTH_LENGTH//g" | grep -nE "$GETTER" || true; }

for probe in 'if (now.getHours() < 8) return' 'new Date().getMonth() + 1' 'const d = new Date(x).getDay();'; do
  [[ -n "$(scan <<<"$probe")" ]] || { echo "✗ check-clock-getters self-test: missed '$probe'" >&2; exit 2; }
done
for probe in 'new Date(y, m, 0).getDate()' 'd.getUTCDay()' 'nowMinutesInSg()'; do
  [[ -z "$(scan <<<"$probe")" ]] || { echo "✗ check-clock-getters self-test: flagged safe '$probe'" >&2; exit 2; }
done

n=0 hits=""
while IFS= read -r -d '' f; do
  n=$((n + 1))
  found="$(scan <"$f")"
  [[ -z "$found" ]] || hits+="$(awk -v f="$f" '{ print "    " f ":" $0 }' <<<"$found")"$'\n'
done < <(git ls-files -z -- 'SwimChapterApp/*.ts' 'SwimChapterApp/*.tsx' 'SwimChapterAdmin/*.ts' 'SwimChapterAdmin/*.tsx' \
  'supabase/functions/*.ts' ':!*.test.ts' ':!*.test.tsx' ':!supabase/functions/*/test/*')
((n >= 500)) || { echo "✗ scanned only $n files — the check is broken" >&2; exit 2; }

if [[ -n "$hits" ]]; then
  echo "✗ a device-clock or UTC getter decides a date or time (§7.7, §7.12):"
  printf '%s' "$hits"
  echo "  Time of day: nowMinutesInSg(). Today: todayInSg(). Weekday: dayOfWeekOf(). Engine month: generate-invoices/dates.ts."
  exit 1
fi
echo "✓ no local-clock getter in $n app and edge-function files"
