#!/usr/bin/env bash

set -euo pipefail
cd "$(dirname "$0")"

keep() { grep -vE '^[^:]+:[0-9]+:[[:space:]]*(//|\*|/\*)' | grep -v 'date-label-ok:' || true; }

sql_hits=$(grep -nE "to_char\(.*'[^']*(Mon|Dy|Day)[^']*'" -- *.mjs | keep)
node_hits=$(grep -nE "toLocale(Date|Time)?String\(|Intl\.DateTimeFormat\(|to(Date|UTC)String\(" -- *.mjs \
  | grep -v '^lib\.mjs:' | grep -v '"en-CA"' | keep)

if [[ -n "$sql_hits$node_hits" ]]; then
  [[ -n "$sql_hits" ]] && { echo "✗ driver(s) build a month/weekday label in SQL:"; echo "$sql_hits" | sed 's/^/    /'; }
  [[ -n "$node_hits" ]] && { echo "✗ driver(s) build a month/weekday label outside lib.mjs:"; echo "$node_hits" | sed 's/^/    /'; }
  cat <<'MSG'

Read the ISO date from the database and label it with lib.mjs — the app's own
formatter (en-SG, so September is "Sept", not "Sep"):
  import { sgLabel, sgMonthLabel } from "./lib.mjs";
  const label = sgLabel(sql(`SELECT session_date::text FROM …`));     // "Sat, 26 Sept"
  const dayMon = sgLabel(iso, { day: "numeric", month: "short" });     // "26 Sept"
  const month = sgMonthLabel("2026-09");                               // "Sept 2026"
MSG
  exit 1
fi

month_re=$(grep -nE "/[^/*]*\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b[^/]*/[gimsuy]*\.(test|exec)\(|\.(match|search)\(/[^/]*\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b" -- verify-*.mjs | keep || true)
picker=""
while IFS=: read -r f n line; do
  [[ -z "$f" ]] && continue
  m="$(grep -oE '20[0-9]{2}-[01][0-9]' <<<"$line" | head -1)"
  grep -qE "'${m}-[0-3][0-9]'" "$f" || picker+="$f:$n:$line"$'\n'
done < <(grep -nE "type=[\\\"']?month[^)]*\)\.fill\([\"'\`]20[0-9]{2}-[01][0-9][\"'\`]|fill\([\"'\`][^\"'\`]*type=[\\\"']?month[^,]*,[[:space:]]*[\"'\`]20[0-9]{2}-[01][0-9][\"'\`]" -- verify-*.mjs | keep || true)

if [[ -n "$month_re$picker" ]]; then
  [[ -n "$month_re" ]] && { echo "✗ a driver matches a month NAME it did not compute (§7.225):"; echo "$month_re" | sed 's/^/    /'; }
  [[ -n "$picker" ]] && { echo "✗ a driver fills a month picker with a month its fixture computes from today (§7.234):"; printf '%s' "$picker" | sed 's/^/    /'; }
  cat <<'MSG'

A fixture dated from today moves; a month the driver typed does not. Ask the
database for the date the fixture wrote, then label it with lib.mjs:
  const iso = sql(`SELECT session_date::text FROM … WHERE id = '<fixture id>'`);
  new RegExp(sgLabel(iso, { day: "numeric", month: "short" }))      // not /\d+ Aug/
  await page.fill('input[type="month"]', iso.slice(0, 7));          // not "2026-07"
A month the driver seeds itself (its own INSERT of 'YYYY-MM-DD') may be typed.
MSG
  exit 1
fi

echo "✓ no driver builds a date label outside lib.mjs (sgLabel / sgMonthLabel), types a month name, or fills a computed month"
