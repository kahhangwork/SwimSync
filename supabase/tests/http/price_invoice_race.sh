#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
DB_CONTAINER="supabase_db_$(awk -F'"' '/^project_id/ {print $2; exit}' "$ROOT/supabase/config.toml")"
docker inspect "$DB_CONTAINER" >/dev/null 2>&1 || { echo "price_invoice_race: $DB_CONTAINER is not running"; exit 1; }
"$ROOT/scripts/clock-unpin.sh" --check || exit 2

run() { docker exec -i -e PGAPPNAME="$1" "$DB_CONTAINER" psql -U postgres -d postgres -At -q -v ON_ERROR_STOP=1; }
sql() { printf '%s\n' "$1" | run race_check; }

T=ab5eace1-0000-0000-0000-0000000000a0
U=ab5eace1-0000-0000-0000-0000000000

OUT="$(mktemp -d)"
clean() {
  sql "BEGIN; DELETE FROM invoices WHERE tenant_id = '$T'; DELETE FROM parent_tenant_balances WHERE tenant_id = '$T';
DELETE FROM attendance WHERE lesson_session_id = '${U}41'; DELETE FROM lesson_sessions WHERE class_id = '${U}31'; DELETE FROM classes WHERE id = '${U}31';
DELETE FROM parent_students WHERE student_id IN (SELECT id FROM students WHERE tenant_id = '$T');
DELETE FROM students WHERE tenant_id = '$T'; DELETE FROM audit_log WHERE tenant_id = '$T'; DELETE FROM parent_tenants WHERE tenant_id = '$T';
UPDATE tenants SET owner_profile_id = NULL WHERE id = '$T'; DELETE FROM coaches WHERE tenant_id = '$T';
DELETE FROM parents WHERE profile_id = '${U}03'; DELETE FROM profiles WHERE id IN ('${U}01', '${U}02', '${U}03');
DELETE FROM auth.users WHERE id IN ('${U}01', '${U}02', '${U}03'); DELETE FROM tenants WHERE id = '$T'; COMMIT;" >"$OUT/clean" 2>&1 && return
  echo "not ok - the test data could not be removed: $(cat "$OUT/clean")"
  return 1
}
trap 'clean || true; rm -rf "$OUT"' EXIT

FAIL=0
expect() { if [ "$2" = "$3" ]; then echo "ok - $1"; else echo "not ok - $1 (wanted '$3', got '$2')"; FAIL=1; fi; }
matches() { if [[ "$2" == *"$3"* ]]; then echo "ok - $1"; else echo "not ok - $1 (wanted '$3', got '$2')"; FAIL=1; fi; }

until_true() {
  for _ in $(seq 30); do
    [ "$(sql "$1")" = t ] && return 0
    sleep 0.1
  done
  return 1
}

race() {
  printf '%s\n' "BEGIN;" "$1" "RESET ROLE;" "SELECT pg_sleep(5) \\g /dev/null" "COMMIT;" | run race_first >"$OUT/first" 2>&1 &
  local pid1=$!
  until_true "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'race_first' AND wait_event = 'PgSleep')" \
    || { echo "not ok - the first session never finished its write: $(cat "$OUT/first")"; FAIL=1; }
  printf '%s\n' "$2" | run race_second >"$OUT/second" 2>&1 &
  local pid2=$!
  WAITED=no
  if until_true "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'race_second' AND wait_event_type = 'Lock')"; then WAITED=yes; fi
  wait "$pid1" || { echo "not ok - the first session failed: $(cat "$OUT/first")"; FAIL=1; }
  wait "$pid2" || true
  SECOND="$(cat "$OUT/second")"
}

clean
sql "INSERT INTO tenants (id, slug, display_name, join_code) VALUES ('$T', 'price-race', 'Price Race', 'SWIM-PRC1');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', ('${U}0' || n)::uuid, 'authenticated', 'authenticated', 'price-race-' || n || '@test.local', '', app_now(),
  '{\"provider\":\"email\"}', m::jsonb, app_now(), app_now(), '', '', '', ''
  FROM (VALUES (1, '{\"full_name\":\"Race Owner\",\"role\":\"tenant_admin\",\"tenant_id\":\"$T\"}'),
               (2, '{\"full_name\":\"Race Coach\",\"role\":\"coach\",\"tenant_id\":\"$T\"}'),
               (3, '{\"full_name\":\"Race Parent\",\"role\":\"parent\"}')) v(n, m);
UPDATE tenants SET owner_profile_id = '${U}01' WHERE id = '$T';
INSERT INTO class_categories (id, tenant_id, name) VALUES ('${U}21', '$T', 'Race Group');
INSERT INTO locations (id, tenant_id, name) VALUES ('${U}22', '$T', 'Race Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '${U}31', id, 'Race Class', trim(to_char(app_today(), 'day'))::day_of_week, '10:00', '11:00', '${U}22', 30, '${U}21' FROM coaches WHERE profile_id = '${U}02';
INSERT INTO students (id, tenant_id, full_name, assignment_status) VALUES ('${U}32', '$T', 'Race Kid', 'assigned');
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES ('${U}41', '${U}31', app_today() - 7);
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES ('${U}41', '${U}32', 'present', '${U}02');"

PRICE="SELECT set_config('request.jwt.claims', '{\"sub\":\"${U}01\",\"role\":\"authenticated\"}', false) \\g /dev/null
SET ROLE authenticated;
SELECT set_class_price('${U}31', 45, app_today() - 7, 30) \\g /dev/null"
INVOICE="SET ROLE service_role;
SELECT create_invoice_with_items((SELECT id FROM parents WHERE profile_id = '${U}03'), '$T', to_char(app_today() - 7, 'YYYY-MM'),
  jsonb_build_array(jsonb_build_object('student_id', '${U}32', 'lesson_session_id', '${U}41', 'attendance_status', 'present', 'amount', 30,
    'class_title', 'Race Class', 'session_date', app_today() - 7, 'student_name', 'Race Kid', 'price_class_id', '${U}31'))) \\g /dev/null"
INVOICES="SELECT count(*) FROM invoices WHERE tenant_id = '$T'"
CLASS_PRICE="SELECT price_per_lesson FROM class_rate_on('${U}31', app_today() - 7)"

race "$PRICE" "$INVOICE"
expect "an invoice waits for a price already being saved" "$WAITED" yes
matches "…then is refused, because it was worked out at the old price" "$SECOND" "a class price changed"
expect "…and no invoice is written" "$(sql "$INVOICES")" 0
expect "…and the new price stands" "$(sql "$CLASS_PRICE")" 45.00

sql "DELETE FROM invoices WHERE tenant_id = '$T'; DELETE FROM class_rates WHERE class_id = '${U}31' AND effective_from > '2000-01-01';"
race "$INVOICE" "$PRICE"
expect "a price waits for an invoice already being written" "$WAITED" yes
matches "…then is refused, because the lesson is on that invoice" "$SECOND" "are already on invoices"
expect "…and the invoice stands" "$(sql "$INVOICES")" 1
expect "…at the price the class still has" "$(sql "$CLASS_PRICE")" 30.00

clean || FAIL=1
exit "$FAIL"
