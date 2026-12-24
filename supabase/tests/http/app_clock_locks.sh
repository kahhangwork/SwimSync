#!/usr/bin/env bash
set -euo pipefail

DB_CONTAINER="$(docker ps --format '{{.Names}}' | grep -xm1 'supabase_db_SwimSync' || true)"
[ -n "$DB_CONTAINER" ] || { echo "app_clock_locks: no running local stack"; exit 1; }
"$(cd "$(dirname "$0")/../../.." && pwd)/scripts/clock-unpin.sh" --check || exit 2

as_authenticator() {
  docker exec -i -e PGPASSWORD=postgres "$DB_CONTAINER" \
    psql -h 127.0.0.1 -U authenticator -d postgres -At -q -v ON_ERROR_STOP=1 -c "$1"
}

FAIL=0
pass() { echo "ok - $1"; }
fail() { echo "not ok - $1"; FAIL=1; }

PIN="SELECT set_config('swimsync.now', '2001-01-01 00:00+08', false)"
WITHIN="SELECT abs(extract(epoch FROM app_now() - now())) < 60"

who="$(as_authenticator "SELECT session_user")" || { echo "not ok - cannot log in as authenticator"; exit 1; }
[ "$who" = authenticator ] && pass "logged in as authenticator" \
  || { echo "not ok - session_user is '$who', not authenticator"; exit 1; }

got="$(printf '%s\n' "$PIN;" "SET ROLE service_role;" "$WITHIN;" | docker exec -i -e PGPASSWORD=postgres "$DB_CONTAINER" \
  psql -h 127.0.0.1 -U authenticator -d postgres -At -q -v ON_ERROR_STOP=1 | tail -1)" || got="psql error"
[ "$got" = t ] && pass "authenticator as service_role: a 2001 pin is ignored — app_now() is within a minute of now()" \
  || fail "authenticator as service_role: app_now() followed the pin (got '$got')"

got="$(printf '%s\n' "$PIN;" "SET ROLE authenticated;" "$WITHIN;" | docker exec -i -e PGPASSWORD=postgres "$DB_CONTAINER" \
  psql -h 127.0.0.1 -U authenticator -d postgres -At -q -v ON_ERROR_STOP=1 | tail -1)" || got="psql error"
[ "$got" = t ] && pass "authenticator as authenticated: the pin is ignored" \
  || fail "authenticator as authenticated: app_now() followed the pin (got '$got')"

got="$(printf '%s\n' "$PIN;" "SET ROLE authenticated;" \
  "SELECT today_sg() = (now() AT TIME ZONE 'Asia/Singapore')::date;" | docker exec -i -e PGPASSWORD=postgres "$DB_CONTAINER" \
  psql -h 127.0.0.1 -U authenticator -d postgres -At -q -v ON_ERROR_STOP=1 | tail -1)" || got="psql error"
[ "$got" = t ] && pass "authenticator as authenticated: today_sg() is today, not the pin" \
  || fail "authenticator as authenticated: today_sg() followed the pin (got '$got')"

as_postgres() {
  docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -At -q -v ON_ERROR_STOP=1 -c "$1"
}
restore() {
  as_postgres "DELETE FROM private.clock_api_pin_enabled" >/dev/null 2>&1 || true
  as_postgres "INSERT INTO private.clock_override_enabled VALUES (true) ON CONFLICT DO NOTHING" >/dev/null 2>&1 || true
}
trap restore EXIT INT TERM

API_PIN="SELECT set_config('swimsync.now', '2001-01-01 00:00+08', false)"
as_postgres "INSERT INTO private.clock_api_pin_enabled VALUES (true) ON CONFLICT DO NOTHING" >/dev/null

got="$(printf '%s\n' "$API_PIN;" "SET ROLE authenticated;" "SELECT app_now() = '2001-01-01 00:00+08'::timestamptz;" \
  | docker exec -i -e PGPASSWORD=postgres "$DB_CONTAINER" \
  psql -h 127.0.0.1 -U authenticator -d postgres -At -q -v ON_ERROR_STOP=1 | tail -1)" || got="psql error"
[ "$got" = t ] && pass "API row present: authenticator as authenticated follows the pin" \
  || fail "API row present: app_now() ignored the pin (got '$got')"

got="$(printf '%s\n' "SET ROLE authenticated;" "$WITHIN;" | docker exec -i -e PGPASSWORD=postgres "$DB_CONTAINER" \
  psql -h 127.0.0.1 -U authenticator -d postgres -At -q -v ON_ERROR_STOP=1 | tail -1)" || got="psql error"
[ "$got" = t ] && pass "API row present, no pin: app_now() is within a minute of now()" \
  || fail "API row present, no pin: app_now() is not the real clock (got '$got')"

as_postgres "DELETE FROM private.clock_override_enabled" >/dev/null
got="$(printf '%s\n' "$API_PIN;" "SET ROLE authenticated;" "SELECT app_now();" | docker exec -i -e PGPASSWORD=postgres "$DB_CONTAINER" \
  psql -h 127.0.0.1 -U authenticator -d postgres -At -q -v ON_ERROR_STOP=1 2>&1)" || true
case "$got" in
  *"clock override is disabled"*) pass "API row without the lock-1 row: a pin RAISEs" ;;
  *) fail "API row without the lock-1 row: expected the lock-1 RAISE (got '$got')" ;;
esac

restore
trap - EXIT INT TERM
left="$(as_postgres "SELECT count(*) FROM private.clock_api_pin_enabled")"
[ "$left" = 0 ] && pass "no API-pin row left behind" || fail "an API-pin row was left behind ($left)"

exit $FAIL
