#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
DB_CONTAINER="supabase_db_$(awk -F'"' '/^project_id/ {print $2; exit}' "$ROOT/supabase/config.toml")"
docker inspect "$DB_CONTAINER" >/dev/null 2>&1 || { echo "notice_payment_race: $DB_CONTAINER is not running"; exit 1; }
"$ROOT/scripts/clock-unpin.sh" --check || exit 2

run() { docker exec -i -e PGAPPNAME="$1" "$DB_CONTAINER" psql -U postgres -d postgres -At -q -v ON_ERROR_STOP=1; }
sql() { printf '%s\n' "$1" | run race_check; }

T=ab5eace0-0000-0000-0000-0000000000a0
U=ab5eace0-0000-0000-0000-0000000000
AS_ADMIN="SELECT set_config('request.jwt.claims', '{\"sub\":\"${U}01\",\"role\":\"authenticated\"}', false) \\g /dev/null
SET ROLE authenticated;"

OUT="$(mktemp -d)"
clean() {
  sql "BEGIN; DELETE FROM payment_not_received WHERE tenant_id = '$T'; DELETE FROM payment_records WHERE invoice_id = '${U}51';
DELETE FROM invoices WHERE tenant_id = '$T';
DELETE FROM parent_packages WHERE tenant_id = '$T'; DELETE FROM package_products WHERE tenant_id = '$T'; DELETE FROM absence_notices WHERE tenant_id = '$T';
DELETE FROM attendance WHERE lesson_session_id = '${U}41'; DELETE FROM lesson_sessions WHERE id = '${U}41';
DELETE FROM student_class_enrolments WHERE class_id = '${U}31'; DELETE FROM classes WHERE id = '${U}31';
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
sql "INSERT INTO tenants (id, slug, display_name, join_code) VALUES ('$T', 'notice-race', 'Notice Race', 'SWIM-NRC1');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', ('${U}0' || n)::uuid, 'authenticated', 'authenticated', 'notice-race-' || n || '@test.local', '', app_now(),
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
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, '$T' FROM parents WHERE profile_id = '${U}03';
INSERT INTO parent_students (parent_id, student_id) SELECT id, '${U}32' FROM parents WHERE profile_id = '${U}03';
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_months, validity_weeks)
VALUES ('${U}61', '$T', 'Race Pack', '${U}21', 10, 35, 4, 16);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, offered_by, offered_at)
SELECT '${U}62', '$T', id, '${U}61', '${U}01', app_now() FROM parents WHERE profile_id = '${U}03';
UPDATE parent_packages SET paid_claimed_at = '2026-12-01 09:00+08' WHERE id = '${U}62';
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, offered_by, offered_at)
SELECT '${U}63', '$T', id, '${U}61', '${U}01', app_now() FROM parents WHERE profile_id = '${U}03';
UPDATE parent_packages SET paid_claimed_at = '2026-12-01 09:00+08' WHERE id = '${U}63';
INSERT INTO student_class_enrolments (student_id, class_id) VALUES ('${U}32', '${U}31');
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES ('${U}41', '${U}31', app_today());
INSERT INTO invoices (id, tenant_id, parent_id, billing_month, gross_amount, net_amount, paid_claimed_at)
SELECT '${U}51', '$T', id, '2026-11', 30, 30, '2026-12-01 09:00+08' FROM parents WHERE profile_id = '${U}03';"

MARK="INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES ('${U}41', '${U}32', 'present', '${U}02');"
RECORD="$AS_ADMIN
SELECT record_absence_notice('${U}32', '${U}31', app_today()) \\g /dev/null"
CONFIRM="$AS_ADMIN
SELECT confirm_invoice_paid('${U}51') \\g /dev/null"
LOST="$AS_ADMIN
SELECT mark_invoice_not_received('${U}51', '2026-12-01 09:00+08') \\g /dev/null"

race "$MARK" "$RECORD"
expect "a notice waits for attendance already being saved" "$WAITED" yes
matches "…then is refused, because the child is marked" "$SECOND" "attendance is already saved for this lesson"
expect "…and nothing is recorded" "$(sql "SELECT count(*) FROM absence_notices WHERE tenant_id = '$T'")" 0

sql "DELETE FROM attendance WHERE lesson_session_id = '${U}41'; UPDATE lesson_sessions SET start_time = '23:59:59' WHERE id = '${U}41';"
AS_PARENT="${AS_ADMIN/${U}01/${U}03}"
race "SELECT 1 FROM students WHERE id = '${U}32' FOR UPDATE \\g /dev/null
UPDATE lesson_sessions SET start_time = '00:00' WHERE id = '${U}41';" "$AS_PARENT
SELECT record_absence_notice('${U}32', '${U}31', app_today()) \\g /dev/null"
expect "a parent's notice waits while the child's record is in use" "$WAITED" yes
matches "…then uses the lesson's new start time" "$SECOND" "this lesson has already started"

printf '%s\n' "$RECORD" | run race_check
WITHDRAW="$AS_ADMIN
SELECT withdraw_absence_notice((SELECT id FROM absence_notices WHERE student_id = '${U}32')) \\g /dev/null"
race "$MARK" "$WITHDRAW"
expect "taking a notice back waits for attendance already being saved" "$WAITED" yes
matches "…then is refused, because the child is marked" "$SECOND" "attendance is already saved for this lesson"
expect "…and the notice stands" "$(sql "SELECT count(*) FROM absence_notices WHERE tenant_id = '$T' AND withdrawn_at IS NULL")" 1

sql "DELETE FROM attendance WHERE lesson_session_id = '${U}41'; DELETE FROM absence_notices WHERE tenant_id = '$T';"
MARK_SEEN_NONE="$AS_ADMIN
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by, screen_saw)
VALUES ('${U}41', '${U}32', 'present', '${U}01', '{\"notice\": null, \"status\": null}');"
race "$RECORD" "$MARK_SEEN_NONE"
expect "a mark waits for a notice already being recorded" "$WAITED" yes
matches "…then is refused, because the screen had not seen the notice" "$SECOND" "The school was just told that Race Kid can't come"
expect "…and nothing is marked" "$(sql "SELECT count(*) FROM attendance WHERE lesson_session_id = '${U}41'")" 0

sql "DELETE FROM absence_notices WHERE tenant_id = '$T';"
race "$MARK" "${MARK_SEEN_NONE%;} ON CONFLICT (lesson_session_id, student_id) DO UPDATE SET status = EXCLUDED.status, screen_saw = EXCLUDED.screen_saw;"
expect "a second save waits for one already being made" "$WAITED" yes
expect "…and the same mark twice is saved, not refused" "$SECOND" ""
sql "DELETE FROM attendance WHERE lesson_session_id = '${U}41';"
race "$MARK" "$(sed "s/'present'/'absent'/" <<<"${MARK_SEEN_NONE%;}") ON CONFLICT (lesson_session_id, student_id) DO UPDATE SET status = EXCLUDED.status, screen_saw = EXCLUDED.screen_saw;"
matches "…but a different mark is refused, and says who made the first" "$SECOND" "Race Coach changed the mark for Race Kid"
expect "…so the first mark stands" "$(sql "SELECT status FROM attendance WHERE lesson_session_id = '${U}41'")" present
sql "DELETE FROM attendance WHERE lesson_session_id = '${U}41';"

race "$CONFIRM" "$LOST"
expect "Not received waits for a payment already being confirmed" "$WAITED" yes
matches "…then is refused, because the invoice is paid" "$SECOND" "this invoice is already paid"
expect "…and the invoice stays paid" "$(sql "SELECT status || '/' || (not_received_at IS NULL) FROM invoices WHERE id = '${U}51'")" paid/true

LOST_PACKAGE="$AS_ADMIN
SELECT mark_package_not_received('${U}62', '2026-12-01 09:00+08') \\g /dev/null"
race "$LOST_PACKAGE" "${LOST_PACKAGE/${U}62/${U}63}"
expect "a second offer waits while the first is marked not received" "$WAITED" yes
matches "…then is refused, because the family could pay twice" "$SECOND" "another package is also waiting"
expect "…so one offer is open" "$(sql "SELECT count(*) FROM parent_packages WHERE tenant_id = '$T' AND status = 'pending' AND paid_claimed_at IS NULL")" 1

clean || FAIL=1
exit "$FAIL"
