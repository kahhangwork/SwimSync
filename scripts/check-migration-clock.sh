#!/usr/bin/env bash

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

CUTOFF=20261006000500
EXEMPT=(
  "supabase/migrations/20261009000100_sept_date_labels.sql:722"
  "supabase/migrations/20261009000100_sept_date_labels.sql:726"
  "supabase/migrations/20261009000100_sept_date_labels.sql:1332"
)

TOKENS_RE="(^|[^a-z0-9_])now[[:space:]]*\([[:space:]]*\)|(^|[^a-z0-9_])current_date([^a-z0-9_]|$)|(^|[^a-z0-9_])current_timestamp([^a-z0-9_]|$)|(^|[^a-z0-9_])current_time([^a-z0-9_]|$)|(^|[^a-z0-9_])localtimestamp([^a-z0-9_]|$)|(^|[^a-z0-9_])clock_timestamp([^a-z0-9_]|$)|(^|[^a-z0-9_])statement_timestamp([^a-z0-9_]|$)|(^|[^a-z0-9_])transaction_timestamp([^a-z0-9_]|$)|'now'|'today'"
MARK_RE='-- clock: stamp|-- clock-real:[[:space:]]*[^[:space:]]'
UTCDATE_RE='(_at|app_now[[:space:]]*\([[:space:]]*\))[[:space:]]*\)?[[:space:]]*::[[:space:]]*date([^a-z0-9_]|$)'
UTCDATE_MARK_RE='-- sg-date-ok:[[:space:]]*[^[:space:]]'
for probe in "c.deactivated_at::date > p_date" "(x.created_at)::date" "app_now()::date" "paid_at :: DATE"; do
  grep -qiE -- "$UTCDATE_RE" <<< "$probe" \
    || { echo "✗ check-migration-clock self-test: missed '$probe'" >&2; exit 2; }
done
for probe in "(x AT TIME ZONE 'Asia/Singapore')::date" "app_today()" "p_at::daterange" "session_date::date"; do
  if grep -qiE -- "$UTCDATE_RE" <<< "$probe"; then
    echo "✗ check-migration-clock self-test: false hit on '$probe'" >&2; exit 2
  fi
done

for probe in "now()" "NOW ( )" "current_date" "Current_Timestamp" "CURRENT_TIME" "localtimestamp" \
             "clock_timestamp()" "statement_timestamp()" "transaction_timestamp()" "'now'" "'TODAY'"; do
  grep -qiE -- "$TOKENS_RE" <<< "x := $probe;" \
    || { echo "✗ check-migration-clock self-test: missed '$probe'" >&2; exit 2; }
done
for probe in "app_now()" "app_today()" "snow()" "current_dates" "updated_at"; do
  if grep -qiE -- "$TOKENS_RE" <<< "x := $probe;"; then
    echo "✗ check-migration-clock self-test: false hit on '$probe'" >&2; exit 2
  fi
done

DEFAULT_SCAN=1
if (($# > 0)); then
  DEFAULT_SCAN=0
  FILES=("$@")
else
  FILES=("$ROOT"/supabase/migrations/*.sql)
fi

T=0; N=0; hits=""; dhits=""
for f in "${FILES[@]}"; do
  [[ -f "$f" ]] || { echo "✗ no such file: $f" >&2; exit 2; }
  T=$((T + 1))
  ts=$(basename "$f"); ts=${ts%%_*}
  [[ "$ts" =~ ^[0-9]{14}$ ]] || { echo "✗ migration name has no 14-digit timestamp: $f" >&2; exit 2; }
  ((10#$ts > 10#$CUTOFF)) || continue
  N=$((N + 1))
  while IFS= read -r m; do
    rel="${f#"$ROOT"/}:${m%%:*}"
    for x in "${EXEMPT[@]}"; do [[ "$rel" == "$x" ]] && continue 2; done
    hits+="    ${f#"$ROOT"/}:${m%%:*}: $(sed -E 's/^[0-9]+://; s/^[[:space:]]+//' <<< "$m" | cut -c1-100)"$'\n'
  done < <(grep -vnE -- "$MARK_RE" "$f" | sed -E 's/--.*$//' | grep -iE -- "^[0-9]+:.*($TOKENS_RE)" || true)
  while IFS= read -r m; do
    dhits+="    ${f#"$ROOT"/}:${m%%:*}: $(sed -E 's/^[0-9]+://; s/^[[:space:]]+//' <<< "$m" | cut -c1-100)"$'\n'
  done < <(grep -vnE -- "$UTCDATE_MARK_RE" "$f" | sed -E 's/--.*$//' | grep -iE -- "^[0-9]+:.*$UTCDATE_RE" || true)
done

echo "scanned $T migrations, $N newer than $CUTOFF"

if ((DEFAULT_SCAN)) && ((T < 100)); then
  echo "✗ scanned too little (need ≥100 migrations) — the check is broken" >&2
  exit 2
fi

if [[ -n "$dhits" ]]; then
  echo "✗ a timestamptz cast to ::date in a migration newer than $CUTOFF — the UTC date (§7.195):"
  printf '%s' "$dhits"
  cat <<'MSG'
Take the Singapore date: (x AT TIME ZONE 'Asia/Singapore')::date, or app_today() for today.
Then check the comparison's inclusivity (> or >=) against the engine's boundary.
If the column is already a date, end the line with   -- sg-date-ok: <why>
MSG
fi
if [[ -n "$hits" ]]; then
  echo "✗ raw clock read(s) in a migration newer than $CUTOFF:"
  printf '%s' "$hits"
  cat <<'MSG'

A date DECISION reads app_now() / app_today() (Wave 7), so pgTAP can pin it.
If the line is a pure audit stamp, end it with      -- clock: stamp
If it is a security/delivery window (real time),    -- clock-real: <why>
MSG
  exit 1
fi

[[ -z "$dhits" ]] || exit 1
echo "✓ no new migration reads a raw clock or casts a timestamptz to ::date"
