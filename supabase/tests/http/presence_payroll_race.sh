#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
DB_CONTAINER="supabase_db_$(awk -F'"' '/^project_id/ {print $2; exit}' "$ROOT/supabase/config.toml")"
docker inspect "$DB_CONTAINER" >/dev/null 2>&1 || { echo "presence_payroll_race: $DB_CONTAINER is not running"; exit 1; }
"$ROOT/scripts/clock-unpin.sh" --check || exit 2

run() { docker exec -i -e PGAPPNAME="$1" "$DB_CONTAINER" psql -X -U postgres -d "${TEST_DATABASE:-postgres}" -At -q -v ON_ERROR_STOP=1 -v VERBOSITY=verbose; }
sql() { printf '%s\n' "$1" | run race_check; }

T=ab5eace3-0000-0000-0000-0000000000a0
U=ab5eace3-0000-0000-0000-0000000000

OUT="$(mktemp -d)"
BEFORE=
clean() {
  sql "BEGIN; DELETE FROM coach_payouts WHERE tenant_id = '$T'; DELETE FROM attendance WHERE student_id = '${U}41'; DELETE FROM lesson_sessions WHERE class_id = '${U}31';
DELETE FROM classes WHERE id = '${U}31'; DELETE FROM students WHERE tenant_id = '$T'; DELETE FROM audit_log WHERE tenant_id = '$T';
UPDATE tenants SET owner_profile_id = NULL WHERE id = '$T'; DELETE FROM coach_rates WHERE coach_id IN (SELECT id FROM coaches WHERE tenant_id = '$T'); DELETE FROM coaches WHERE tenant_id = '$T';
DELETE FROM profiles WHERE id IN ('${U}01', '${U}02'); DELETE FROM auth.users WHERE id IN ('${U}01', '${U}02'); DELETE FROM tenants WHERE id = '$T';
${BEFORE:+UPDATE app_settings SET value = '$BEFORE' WHERE key = 'coach_question_from';} COMMIT;" >"$OUT/clean" 2>&1 && return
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

clean || exit 1
BEFORE="$(sql "SELECT value FROM app_settings WHERE key = 'coach_question_from'")"
[ -n "$BEFORE" ] || { echo "presence_payroll_race: coach_question_from is not set here"; exit 1; }
sql "UPDATE app_settings SET value = '\"2026-01-01\"' WHERE key = 'coach_question_from';"
sql "BEGIN;
INSERT INTO tenants (id, slug, display_name, join_code, rain_pays_coach) VALUES ('$T', 'presence-race', 'Presence Race', 'SWIM-PRRC', FALSE);
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', ('${U}0' || n)::uuid, 'authenticated', 'authenticated', 'presence-race-' || n || '@test.local', 'x', now(), '{\"provider\":\"email\"}',
  jsonb_build_object('full_name', 'Race ' || n, 'role', r, 'tenant_id', '$T'), now(), now(), '', '', '', '' FROM (VALUES (1, 'tenant_admin'), (2, 'coach')) v(n, r);
UPDATE tenants SET owner_profile_id = '${U}01' WHERE id = '$T';
INSERT INTO class_categories (tenant_id, name) VALUES ('$T', 'Race');
INSERT INTO locations (tenant_id, name) VALUES ('$T', 'Race Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '${U}31', (SELECT id FROM coaches WHERE tenant_id = '$T'), 'Race', 'saturday', '09:00', '10:00', (SELECT id FROM locations WHERE tenant_id = '$T'), 40, (SELECT id FROM class_categories WHERE tenant_id = '$T');
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from) SELECT id, 60, 60, '2026-01-01' FROM coaches WHERE tenant_id = '$T';
INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES ('${U}41', 'Race Kid', 'assigned', '$T');
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES ('${U}51', '${U}31', '2026-08-01');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES ('${U}51', '${U}41', 'absent', '${U}02');
COMMIT;" >/dev/null

AS="SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims', '{\"sub\":\"${U}01\",\"role\":\"authenticated\"}', true) \\g /dev/null"
answer() { printf '%s\n' "$AS" "SELECT answer_lesson_presence('${U}51', $1) \\g /dev/null"; }
PAY="$(printf '%s\n' "BEGIN;" "$AS" "SELECT gross FROM generate_coach_payouts('$T', '2026-08');" "COMMIT;")"

printf '%s\n' "BEGIN;" "$(answer FALSE)" "COMMIT;" | run race_check
race "$(answer TRUE)" "$PAY"
expect "calculating pay waits for an answer being saved" "$WAITED" yes
expect "and then pays for it" "$SECOND" 60.00

race "$(answer FALSE)" "$(printf '%s\n' "BEGIN;" "$AS" "SELECT mark_payout_paid((SELECT id FROM coach_payouts WHERE tenant_id = '$T'), 60);" "COMMIT;")"
expect "marking pay as paid waits for an answer being saved" "$WAITED" yes
matches "and is then refused, because the answer changed" "$SECOND" "LP004"

clean || FAIL=1
exit "$FAIL"
