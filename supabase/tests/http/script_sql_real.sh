#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
CLOCK_STATE="${CLOCK_STATE:-$ROOT/.claude/skills/run-ui-playwright/drivers/clockState.mjs}"
UNPIN="${UNPIN:-$ROOT/scripts/clock-unpin.sh}"
PIN="2026-10-01T07:59:00Z"

DB_CONTAINER="$(docker ps --format '{{.Names}}' | grep -xm1 'supabase_db_SwimSync' || true)"
[[ -n $DB_CONTAINER ]] || { echo "✗ script_sql_real: no running local stack" >&2; exit 1; }
"$ROOT/scripts/clock-unpin.sh" --check || exit 2

as_postgres() { docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -Atq -c "$1"; }
fail=0
check() { if [[ $2 == ok ]]; then echo "  ok    $1"; else echo "  ✗     $1 — $2" >&2; fail=1; fi; }

trap '"$ROOT/scripts/clock-unpin.sh" > /dev/null 2>&1 || true' EXIT

docker exec -i "$DB_CONTAINER" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q \
  -c "ALTER DATABASE postgres SET swimsync.now = '$PIN'"
as_postgres "INSERT INTO private.clock_api_pin_enabled VALUES (true) ON CONFLICT DO NOTHING" > /dev/null

state_sql="$(node --input-type=module -e "const m = await import(process.argv[1]); console.log(m.CLOCK_STATE_SQL)" "$CLOCK_STATE")"
rows_sql="$(node --input-type=module -e "const m = await import(process.argv[1]); console.log(m.API_ROWS_SQL)" "$CLOCK_STATE")"
IFS='|' read -r setting epoch has_table <<< "$(as_postgres "$state_sql")"
pin_epoch="$(as_postgres "SELECT extract(epoch FROM timestamptz '$PIN')")"
check "lib.mjs clock state: the pin is the database default" "$([[ -n $setting ]] && echo ok || echo "setting empty")"
check "lib.mjs clock state: app_now() is the pin" "$([[ $epoch == "$pin_epoch" ]] && echo ok || echo "epoch $epoch, pin $pin_epoch")"
check "lib.mjs clock state: the API-row table reads as psql's 't'" "$([[ $has_table == t ]] && echo ok || echo "got '$has_table'")"
check "lib.mjs clock state: one API row" "$([[ "$(as_postgres "$rows_sql")" == 1 ]] && echo ok || echo "not 1")"

if out="$("$UNPIN" 2>&1)"; then
  check "clock-unpin.sh: every SQL string runs on real Postgres and unpins" \
    "$([[ $out == *"rpc/app_now on the real clock"* ]] && echo ok || echo "the API check did not run: $out")"
else
  check "clock-unpin.sh: every SQL string runs on real Postgres and unpins" "exit non-zero: $out"
fi
check "clock-unpin.sh --check: the stack is unpinned" "$("$ROOT/scripts/clock-unpin.sh" --check > /dev/null 2>&1 && echo ok || echo "still pinned")"

((fail == 0)) || { echo "✗ a script's SQL was never right on real Postgres (§7.358)" >&2; exit 1; }
echo "✓ script SQL runs on real Postgres: lib.mjs clock state, clock-unpin.sh"
