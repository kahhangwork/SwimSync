#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
DB_CONTAINER="supabase_db_$(awk -F'"' '/^project_id/ {print $2; exit}' "$ROOT/supabase/config.toml")"
docker inspect "$DB_CONTAINER" >/dev/null 2>&1 || { echo "missed_lesson_race: $DB_CONTAINER is not running"; exit 1; }
"$ROOT/scripts/clock-unpin.sh" --check || exit 2

run() { docker exec -i -e PGAPPNAME="$1" "$DB_CONTAINER" psql -X -U postgres -d "${TEST_DATABASE:-postgres}" -At -q -v ON_ERROR_STOP=1 -v VERBOSITY=verbose; }
sql() { printf '%s\n' "$1" | run race_check; }

T=ab5eace2-0000-0000-0000-0000000000a0
U=ab5eace2-0000-0000-0000-0000000000

OUT="$(mktemp -d)"
clean() {
  sql "BEGIN; DELETE FROM absence_charge_terms WHERE tenant_id = '$T'; DELETE FROM package_applications WHERE parent_package_id = '${U}61';
DELETE FROM credit_notes WHERE tenant_id = '$T'; DELETE FROM invoices WHERE tenant_id = '$T'; DELETE FROM attendance WHERE student_id = '${U}41'; DELETE FROM absence_notices WHERE student_id = '${U}41'; DELETE FROM tenant_public_holidays WHERE tenant_id = '$T'; DELETE FROM lesson_sessions WHERE class_id IN ('${U}31', '${U}32'); DELETE FROM parent_packages WHERE tenant_id = '$T'; DELETE FROM package_products WHERE tenant_id = '$T';
DELETE FROM parent_students WHERE student_id = '${U}41'; DELETE FROM student_class_enrolments WHERE student_id = '${U}41';
DELETE FROM classes WHERE id IN ('${U}31', '${U}32'); DELETE FROM parent_tenant_balances WHERE tenant_id = '$T';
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
  for _ in $(seq 15); do
    [ "$(sql "$1")" = t ] && return 0
    sleep 0.1
  done
  return 1
}

race() {
  printf '%s\n' "BEGIN;" "$1" "RESET ROLE;" "SELECT pg_sleep(3) \\g /dev/null" "COMMIT;" | run race_first >"$OUT/first" 2>&1 &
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

mark() { echo "INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES ('${U}$1', '${U}41', '$2', '${U}02') ON CONFLICT (lesson_session_id, student_id) DO UPDATE SET status = EXCLUDED.status;"; }
reset_marks() { sql "DELETE FROM credit_notes WHERE tenant_id = '$T'; DELETE FROM invoices WHERE tenant_id = '$T'; DELETE FROM absence_notices WHERE student_id = '${U}41'; DELETE FROM attendance WHERE student_id = '${U}41'; DELETE FROM package_applications WHERE parent_package_id = '${U}61'; DELETE FROM private.returned_lessons WHERE parent_package_id = '${U}61'; UPDATE parent_packages SET value_remaining = 30 WHERE id = '${U}61';"; }
STATE="SELECT (SELECT string_agg(CASE WHEN d.lesson_session_id = '${U}51' THEN 'early:' ELSE 'late:' END || d.reason, ',' ORDER BY d.starts_at) FROM absence_decisions d WHERE d.student_id = '${U}41')
|| ' / ' || (SELECT string_agg(CASE WHEN lesson_session_id = '${U}51' THEN 'early' ELSE 'late' END, ',') FROM package_applications WHERE parent_package_id = '${U}61' AND reversed_at IS NULL)
|| ' / ' || (SELECT value_remaining::int FROM parent_packages WHERE id = '${U}61')"
AS_OWNER="SELECT set_config('request.jwt.claims', '{\"sub\":\"${U}01\",\"role\":\"authenticated\"}', false) \\g /dev/null
SET ROLE authenticated;"

clean
sql "INSERT INTO tenants (id, slug, display_name, join_code) VALUES ('$T', 'miss-race', 'Miss Race', 'SWIM-MSR1');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', ('${U}0' || n)::uuid, 'authenticated', 'authenticated', 'miss-race-' || n || '@test.local', '', app_now(),
  '{\"provider\":\"email\"}', m::jsonb, app_now(), app_now(), '', '', '', ''
  FROM (VALUES (1, '{\"full_name\":\"Race Owner\",\"role\":\"tenant_admin\",\"tenant_id\":\"$T\"}'),
               (2, '{\"full_name\":\"Race Coach\",\"role\":\"coach\",\"tenant_id\":\"$T\"}'),
               (3, '{\"full_name\":\"Race Parent\",\"role\":\"parent\"}')) v(n, m);
UPDATE tenants SET owner_profile_id = '${U}01' WHERE id = '$T';
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, '$T' FROM parents WHERE profile_id = '${U}03';
INSERT INTO class_categories (id, tenant_id, name) VALUES ('${U}21', '$T', 'Race Group');
INSERT INTO locations (id, tenant_id, name) VALUES ('${U}22', '$T', 'Race Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT v.id::uuid, c.id, v.t, trim(to_char(app_today(), 'day'))::day_of_week, v.s::time, v.e::time, '${U}22', 35, '${U}21'
  FROM coaches c, (VALUES ('${U}31', 'Early', '09:00', '10:00'), ('${U}32', 'Late', '11:00', '12:00')) v(id, t, s, e) WHERE c.profile_id = '${U}02';
INSERT INTO students (id, tenant_id, full_name, assignment_status) VALUES ('${U}41', '$T', 'Race Kid', 'assigned');
INSERT INTO parent_students (parent_id, student_id) SELECT id, '${U}41' FROM parents WHERE profile_id = '${U}03';
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES ('${U}50', '${U}31', app_today() - 14), ('${U}51', '${U}31', app_today() - 7), ('${U}52', '${U}32', app_today() - 7);
INSERT INTO absence_charge_terms (tenant_id, enabled, notice_hours, changed_at, changed_by) VALUES ('$T', true, 4, app_now() - interval '30 days', '${U}01');
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry) VALUES ('${U}62', '$T', 'Race One', '${U}21', 1, 30, 20, true);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date, confirmed_at)
SELECT '${U}61', '$T', id, '${U}62', 'active', app_today() - 14, app_now() - interval '14 days' FROM parents WHERE profile_id = '${U}03';"

race "$(mark 52 absent)" "$(mark 51 present)"
expect "a second save for the school waits for the first" "$WAITED" yes
expect "…and the earlier lesson takes the last package lesson, whichever was saved first" "$(sql "$STATE")" "late:package_ended / early / 0"

reset_marks
race "$(mark 51 present)" "$(mark 52 absent)"
expect "saved the other way round, the second save waits" "$WAITED" yes
expect "…and the result is the same" "$(sql "$STATE")" "late:package_ended / early / 0"

reset_marks
sql "$(mark 50 present)"
race "$(mark 51 present)" "$(mark 52 absent)"
expect "a miss saved while the child's first lesson after the package is being saved waits for it" "$WAITED" yes
expect "…and is charged, because that lesson was paid ad-hoc" "$(sql "SELECT reason FROM absence_decisions WHERE student_id = '${U}41'")" charged_adhoc

reset_marks
sql "$(mark 51 absent)"
UNDO="$AS_OWNER
SELECT undo_absence_charge('${U}51', '${U}41', 'Family emergency') \\g /dev/null"
race "$UNDO" "$UNDO"
expect "two admins undoing one charge: the second waits" "$WAITED" yes
matches "…then is told it is no longer charged" "$SECOND" "AB002"
expect "…and the lesson went back once" "$(sql "SELECT value_remaining::int || '/' || (SELECT count(*) FROM package_applications WHERE parent_package_id = '${U}61' AND reversed_at IS NULL) FROM parent_packages WHERE id = '${U}61'")" 30/0

reset_marks
sql "$(mark 50 absent)"
printf '%s\n' "$AS_OWNER" "SELECT undo_absence_charge('${U}50', '${U}41', 'Family emergency') \\g /dev/null" | run race_undo
race "$(mark 52 absent)" "$(mark 51 present)"
expect "after an undo, two later lessons marked at once: the second waits" "$WAITED" yes
expect "…and the lesson that went back is used once, by the earlier one" "$(sql "$STATE")" "late:undone,late:package_ended / early / 0"

reset_marks
sql "INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at) VALUES ('${U}41', '${U}31', app_now() - interval '30 days');
$(mark 50 cancelled_rain)
$(mark 51 present)"
sql "INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES ('$T', app_today() - 7, 'Closed');"
printf '%s\n' "$AS_OWNER" "SELECT mark_day_holiday('$T', app_today() - 7) \\g /dev/null" | run race_void
expect "voiding the day gives the package its lesson back" "$(sql "SELECT status || '/' || (SELECT value_remaining::int FROM parent_packages WHERE id = '${U}61') FROM attendance WHERE lesson_session_id = '${U}51'")" holiday/30
race "$(mark 50 cancelled_rain)
SELECT pg_sleep(1) \\g /dev/null
$(mark 50 present)" "$AS_OWNER
SELECT restore_day_holiday('$T', app_today() - 7) \\g /dev/null"
expect "Restore waits for a save on another day that uses the same package" "$WAITED" yes
expect "…neither one fails" "$SECOND" ""
expect "…and the last package lesson is used once" "$(sql "SELECT value_remaining::int || '/' || (SELECT count(*) FROM package_applications WHERE parent_package_id = '${U}61' AND reversed_at IS NULL) FROM parent_packages WHERE id = '${U}61'")" 0/1

reset_marks
NOTICE="$AS_OWNER
SELECT record_absence_notice('${U}41', '${U}31', app_today() - 7) \\g /dev/null"
race "$(mark 51 absent)" "$NOTICE"
expect "a message sent while the child is being marked waits for the mark" "$WAITED" yes
matches "…then is refused, so no charge is decided without it" "$SECOND" "attendance is already saved for this lesson"

reset_marks
race "$NOTICE" "$(mark 51 absent)"
expect "a mark saved while a message is being recorded waits for the message" "$WAITED" yes
expect "…and both are kept" "$(sql "SELECT count(*) || '/' || (SELECT status FROM attendance WHERE lesson_session_id = '${U}51') FROM absence_notices WHERE student_id = '${U}41'")" 1/absent

reset_marks
sql "INSERT INTO lesson_sessions (id, class_id, session_date) VALUES ('${U}52', '${U}32', app_today() - 7) ON CONFLICT DO NOTHING;
$(mark 50 present)
$(mark 51 present)
$(mark 52 absent)"
expect "a miss after the package ran out and a paid lesson is billed" "$(sql "SELECT reason FROM absence_decisions WHERE student_id = '${U}41'")" charged_adhoc
BILL="SELECT create_invoice_with_items((SELECT id FROM parents WHERE profile_id = '${U}03'), '$T', to_char(app_today() - 7, 'YYYY-MM'),
  jsonb_build_array(jsonb_build_object('student_id', '${U}41', 'lesson_session_id', '${U}51', 'attendance_status', 'present', 'amount', 35, 'class_title', 'Race', 'session_date', app_today() - 7, 'student_name', 'Race Kid'),
    jsonb_build_object('student_id', '${U}41', 'lesson_session_id', '${U}52', 'attendance_status', 'absent', 'amount', 35, 'class_title', 'Late', 'session_date', app_today() - 7, 'student_name', 'Race Kid'))) \g /dev/null"
BILLED="SELECT (SELECT reason FROM absence_decisions WHERE lesson_session_id = '${U}52') || ' / ' || (SELECT string_agg(amount::text, ',') FROM invoice_items WHERE lesson_session_id = '${U}52')
|| ' / ' || (SELECT COALESCE(string_agg(status || ' ' || amount, ','), 'no credit') FROM credit_notes WHERE lesson_session_id = '${U}52')"
race "$BILL" "$(mark 51 cancelled_rain)"
expect "a save during Generate waits for the invoice" "$WAITED" yes
expect "…and leaves the miss it billed alone" "$(sql "$BILLED")" "charged_adhoc / 35.00 / no credit"

reset_marks
sql "$(mark 50 present)
$(mark 51 present)
$(mark 52 absent)"
race "$BILL" "$AS_OWNER
SELECT record_absence_message('${U}41', '${U}32', app_today() - 7, (app_today() - 7)::timestamp AT TIME ZONE 'Asia/Singapore', 'Told by phone') \g /dev/null"
expect "a message recorded during Generate waits for the invoice" "$WAITED" yes
expect "…and gives the money back as credit" "$(sql "$BILLED")" "notice_in_time / 35.00 / available 35.00"

reset_marks
sql "$(mark 52 absent)"
race "INSERT INTO invoices (parent_id, tenant_id, billing_month, gross_amount, net_amount) SELECT id, '$T', to_char(app_today() - 7, 'YYYY-MM'), 35, 35 FROM parents WHERE profile_id = '${U}03';
SELECT pg_sleep(1.5) \g /dev/null
SELECT 1 FROM attendance WHERE lesson_session_id = '${U}52' FOR SHARE \g /dev/null" "$AS_OWNER
UPDATE attendance SET status = 'cancelled_rain' WHERE lesson_session_id = '${U}52';"
expect "a mark changed while an invoice is half written waits" "$WAITED" yes
expect "…and neither one fails" "$SECOND/$(sql "SELECT status FROM attendance WHERE lesson_session_id = '${U}52'")" "/cancelled_rain"

SEEN="$(sql "SELECT max(id) FROM absence_charge_terms WHERE tenant_id = '$T'")"
race "$AS_OWNER
SELECT set_absence_charging('$T', true, 6, $SEEN) \\g /dev/null" "$AS_OWNER
SELECT set_absence_charging('$T', false, 4, $SEEN) \\g /dev/null"
expect "two admins changing the setting: the second waits" "$WAITED" yes
matches "…then is told the page is out of date" "$SECOND" "AB001"
expect "…and the first change stands" "$(sql "SELECT enabled || '/' || notice_hours FROM absence_charge_terms WHERE tenant_id = '$T' ORDER BY id DESC LIMIT 1")" true/6

clean || FAIL=1
exit "$FAIL"
