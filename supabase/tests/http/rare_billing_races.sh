#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
DB_CONTAINER="supabase_db_$(awk -F'"' '/^project_id/ {print $2; exit}' "$ROOT/supabase/config.toml")"
docker inspect "$DB_CONTAINER" >/dev/null 2>&1 || { echo "rare_billing_races: $DB_CONTAINER is not running"; exit 1; }
"$ROOT/scripts/clock-unpin.sh" --check || exit 2

run() { docker exec -i -e PGAPPNAME="$1" "$DB_CONTAINER" psql -X -U postgres -d "${TEST_DATABASE:-postgres}" -At -q -v ON_ERROR_STOP=1; }
sql() { printf '%s\n' "$1" | run race_check; }

T=ab5eace8-0000-0000-0000-0000000000a0
U=ab5eace8-0000-0000-0000-0000000000

OUT="$(mktemp -d)"
clean() {
  sql "BEGIN; DELETE FROM invoices WHERE tenant_id = '$T'; DELETE FROM attendance WHERE lesson_session_id = '${U}51'; DELETE FROM parent_tenant_balances WHERE tenant_id = '$T';
DELETE FROM session_coaches WHERE tenant_id = '$T'; DELETE FROM class_shadow_coaches WHERE tenant_id = '$T'; DELETE FROM lesson_sessions WHERE class_id = '${U}31';
DELETE FROM classes WHERE id = '${U}31'; DELETE FROM parent_students WHERE student_id = '${U}41'; DELETE FROM students WHERE tenant_id = '$T';
DELETE FROM audit_log WHERE tenant_id = '$T'; DELETE FROM parent_tenants WHERE tenant_id = '$T'; UPDATE tenants SET owner_profile_id = NULL WHERE id = '$T';
DELETE FROM coaches WHERE tenant_id = '$T'; DELETE FROM parents WHERE profile_id = '${U}05'; DELETE FROM audit_log WHERE actor_id = '${U}01';
DELETE FROM profiles WHERE id::text LIKE '${U}0_'; DELETE FROM auth.users WHERE id::text LIKE '${U}0_'; DELETE FROM tenants WHERE id = '$T'; COMMIT;" >"$OUT/clean" 2>&1 && return
  echo "not ok - the test data could not be removed: $(cat "$OUT/clean")"
  return 1
}
trap 'clean || true; rm -rf "$OUT"' EXIT

FAIL=0
expect() { if [ "$2" = "$3" ]; then echo "ok - $1"; else echo "not ok - $1 (wanted '$3', got '$2')"; FAIL=1; fi; }

until_true() {
  for _ in $(seq 15); do
    [ "$(sql "$1")" = t ] && return 0
    sleep 0.1
  done
  return 1
}

race() {
  printf '%s\n' "BEGIN;" "$1" "SELECT pg_sleep(2) \\g /dev/null" "${3:-}" "COMMIT;" | run race_first >"$OUT/first" 2>&1 &
  local pid1=$!
  until_true "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'race_first' AND wait_event = 'PgSleep')" \
    || { echo "not ok - the first session never got going: $(cat "$OUT/first")"; FAIL=1; }
  printf '%s\n' "BEGIN;" "$2" "COMMIT;" | run race_second >"$OUT/second" 2>&1 &
  local pid2=$!
  QUEUED=no
  if until_true "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'race_second' AND wait_event = 'advisory')"; then QUEUED=yes; fi
  FIRST=saved; wait "$pid1" || FIRST="refused: $(cat "$OUT/first")"
  SECOND=saved; wait "$pid2" || SECOND=refused
}

clean || exit 1
sql "BEGIN;
INSERT INTO tenants (id, slug, display_name, join_code) VALUES ('$T', 'rare-race', 'Rare Race', 'SWIM-RARE');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', ('${U}0' || n)::uuid, 'authenticated', 'authenticated', 'rare-race-' || n || '@test.local', 'x', now(), '{\"provider\":\"email\"}',
  jsonb_strip_nulls(jsonb_build_object('full_name', 'Rare ' || n, 'role', r, 'tenant_id', CASE WHEN r <> 'parent' THEN '$T' END)), now(), now(), '', '', '', ''
  FROM (VALUES (1, 'tenant_admin'), (2, 'coach'), (3, 'coach'), (4, 'coach'), (5, 'parent')) v(n, r);
UPDATE tenants SET owner_profile_id = '${U}01' WHERE id = '$T';
INSERT INTO class_categories (tenant_id, name) VALUES ('$T', 'Rare');
INSERT INTO locations (tenant_id, name) VALUES ('$T', 'Rare Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '${U}31', (SELECT id FROM coaches WHERE profile_id = '${U}02'), 'Rare', 'saturday', '09:00', '10:00', (SELECT id FROM locations WHERE tenant_id = '$T'), 40, (SELECT id FROM class_categories WHERE tenant_id = '$T');
INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES ('${U}41', 'Rare Kid', 'assigned', '$T');
INSERT INTO parent_students (parent_id, student_id) SELECT id, '${U}41' FROM parents WHERE profile_id = '${U}05';
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES ('${U}51', '${U}31', app_today() - 7);
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES ('${U}51', '${U}41', 'present', '${U}02');
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES ('$T', app_today() - 5, 'Closed');
INSERT INTO class_shadow_coaches (tenant_id, class_id, coach_id, effective_from) SELECT '$T', '${U}31', id, app_today() FROM coaches WHERE profile_id = '${U}04';
UPDATE coaches SET disabled_at = now() - interval '3 days' WHERE profile_id = '${U}03';
COMMIT;" >/dev/null

coach() { printf "(SELECT id FROM coaches WHERE profile_id = '%s0%s')" "$U" "$1"; }
AS="SELECT set_config('request.jwt.claims', '{\"sub\":\"${U}01\",\"role\":\"authenticated\"}', true) \\g /dev/null"
RESTORE="$(printf '%s\n' "$AS" "SELECT restore_day_holiday('$T', app_today() - 5) \\g /dev/null")"
INVOICE="SELECT create_invoice_with_items((SELECT id FROM parents WHERE profile_id = '${U}05'), '$T', to_char(app_today() - 7, 'YYYY-MM'),
  jsonb_build_array(jsonb_build_object('student_id', '${U}41', 'lesson_session_id', '${U}51', 'attendance_status', 'present', 'amount', 40,
    'class_title', 'Rare', 'session_date', app_today() - 7, 'student_name', 'Rare Kid'))) \\g /dev/null"

race "$INVOICE" "$RESTORE"
expect "restoring a day queues behind an invoice being written" "$QUEUED/$FIRST/$SECOND" yes/saved/saved
sql "DELETE FROM invoices WHERE tenant_id = '$T';"
race "$RESTORE" "$INVOICE"
expect "an invoice queues behind a day being restored" "$QUEUED/$FIRST/$SECOND" yes/saved/saved

COVER="$(printf '%s\n' "$AS" "SELECT set_session_main_coach('${U}51', $(coach 3)) \\g /dev/null")"
MOVE="UPDATE lesson_sessions SET session_date = app_today() - 1 WHERE id = '${U}51';"
LATE_COVER="SELECT count(*) FROM session_coaches sc JOIN lesson_sessions ls ON ls.id = sc.lesson_session_id WHERE sc.tenant_id = '$T' AND ls.session_date > app_today() - 3"
race "$COVER" "$MOVE"
expect "a lesson being given a disabled coach cannot also move past their last day" "$FIRST/$SECOND/$(sql "$LATE_COVER")" saved/refused/0
sql "DELETE FROM session_coaches WHERE tenant_id = '$T'; UPDATE lesson_sessions SET session_date = app_today() - 7 WHERE id = '${U}51';"
race "$MOVE" "$COVER"
expect "nor the other way round" "$FIRST/$SECOND/$(sql "$LATE_COVER")" saved/refused/0

race "SELECT 1 FROM coaches WHERE id = $(coach 4) FOR NO KEY UPDATE \\g /dev/null" \
  "UPDATE class_shadow_coaches SET effective_from = effective_from - 1 WHERE tenant_id = '$T';" \
  "$(printf '%s\n' "$AS" "SELECT disable_coach($(coach 4)) \\g /dev/null")"
expect "changing when a shadow started never stops that coach being disabled" "$FIRST/$SECOND/$(sql "SELECT disabled_at IS NOT NULL FROM coaches WHERE id = $(coach 4)")" saved/refused/t

clean || FAIL=1
exit "$FAIL"
