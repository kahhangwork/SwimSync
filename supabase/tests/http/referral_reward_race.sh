#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
DB_CONTAINER="supabase_db_$(awk -F'"' '/^project_id/ {print $2; exit}' "$ROOT/supabase/config.toml")"
docker inspect "$DB_CONTAINER" >/dev/null 2>&1 || { echo "referral_reward_race: $DB_CONTAINER is not running"; exit 1; }
"$ROOT/scripts/clock-unpin.sh" --check || exit 2

run() { docker exec -i -e PGAPPNAME="$1" "$DB_CONTAINER" psql -X -U postgres -d "${TEST_DATABASE:-postgres}" -At -q -v ON_ERROR_STOP=1 -v VERBOSITY=verbose; }
sql() { printf '%s\n' "$1" | run race_check; }

T=ab5eace4-0000-0000-0000-0000000000a0
U=ab5eace4-0000-0000-0000-0000000000

OUT="$(mktemp -d)"
clean() {
  sql "BEGIN; UPDATE referral_rewards SET status = 'void', used_invoice_id = NULL WHERE tenant_id = '$T'; DELETE FROM invoices WHERE tenant_id = '$T';
UPDATE parent_packages SET referral_reward_id = NULL WHERE tenant_id = '$T'; UPDATE referral_rewards SET reserved_package_id = NULL WHERE tenant_id = '$T';
DELETE FROM parent_packages WHERE tenant_id = '$T'; DELETE FROM referral_rewards WHERE tenant_id = '$T'; DELETE FROM package_products WHERE tenant_id = '$T';
DELETE FROM attendance WHERE student_id = '${U}41'; DELETE FROM lesson_sessions WHERE class_id = '${U}31'; DELETE FROM classes WHERE tenant_id = '$T';
DELETE FROM parent_students WHERE student_id = '${U}41'; DELETE FROM parent_tenant_balances WHERE tenant_id = '$T'; DELETE FROM students WHERE tenant_id = '$T';
DELETE FROM audit_log WHERE tenant_id = '$T'; DELETE FROM parent_tenants WHERE tenant_id = '$T'; DELETE FROM coaches WHERE tenant_id = '$T';
DELETE FROM parents WHERE profile_id = '${U}03'; DELETE FROM profiles WHERE id IN ('${U}02', '${U}03');
DELETE FROM auth.users WHERE id IN ('${U}02', '${U}03'); DELETE FROM tenants WHERE id = '$T'; COMMIT;" >"$OUT/clean" 2>&1 && return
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

P="(SELECT id FROM parents WHERE profile_id = '${U}03')"
bill() { echo "SELECT create_invoice_with_items($P, '$T', '$1', '[{\"student_id\":\"${U}41\",\"lesson_session_id\":\"${U}$2\",\"attendance_status\":\"present\",\"amount\":40,\"class_title\":\"Race Class\",\"session_date\":\"$1-03\",\"student_name\":\"Race Kid\"}]'::jsonb) \\g /dev/null"; }
order() { echo "INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status) VALUES ('${U}71', '$T', $P, '${U}61', 'pending');"; }
again() { sql "UPDATE referral_rewards SET status = 'void', used_invoice_id = NULL WHERE tenant_id = '$T'; DELETE FROM invoices WHERE tenant_id = '$T'; UPDATE parent_packages SET referral_reward_id = NULL WHERE tenant_id = '$T';
UPDATE referral_rewards SET reserved_package_id = NULL WHERE tenant_id = '$T'; DELETE FROM parent_packages WHERE tenant_id = '$T'; UPDATE referral_rewards SET status = 'available', used_at = NULL WHERE tenant_id = '$T';"; }
STATE="SELECT (SELECT COALESCE(string_agg(billing_month || ' ' || referral_discount, ', ' ORDER BY billing_month), 'none') FROM invoices WHERE tenant_id = '$T')
|| ' / ' || (SELECT COALESCE(max(discount_amount)::text, 'none') FROM parent_packages WHERE tenant_id = '$T') || ' / ' || (SELECT status FROM referral_rewards WHERE tenant_id = '$T')"

clean || exit 1
sql "INSERT INTO tenants (id, slug, display_name, join_code, referral_enabled, referral_discount_type, referral_discount_value, referral_invoice_enabled, referral_invoice_discount_type, referral_invoice_discount_value)
VALUES ('$T', 'reward-race', 'Reward Race', 'SWIM-RWR1', true, 'amount', 10, true, 'amount', 10);
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', ('${U}0' || n)::uuid, 'authenticated', 'authenticated', 'reward-race-' || n || '@test.local', '', app_now(),
  '{\"provider\":\"email\"}', m::jsonb, app_now(), app_now(), '', '', '', ''
  FROM (VALUES (2, '{\"full_name\":\"Race Coach\",\"role\":\"coach\",\"tenant_id\":\"$T\"}'), (3, '{\"full_name\":\"Race Parent\",\"role\":\"parent\"}')) v(n, m);
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, '$T' FROM parents WHERE profile_id = '${U}03';
INSERT INTO class_categories (id, tenant_id, name) VALUES ('${U}21', '$T', 'Race Group');
INSERT INTO locations (id, tenant_id, name) VALUES ('${U}22', '$T', 'Race Pool');
INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '${U}31', '$T', id, 'Race Class', 'tuesday', '09:00', '09:45', '${U}22', 40, '${U}21' FROM coaches WHERE profile_id = '${U}02';
INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id) VALUES ('${U}41', 'Race Kid', 'assigned', true, '$T');
INSERT INTO parent_students (parent_id, student_id) SELECT id, '${U}41' FROM parents WHERE profile_id = '${U}03';
INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time, off_schedule_reason)
VALUES ('${U}51', '${U}31', '2026-10-06', '09:00', '09:45', 'Extra'), ('${U}52', '${U}31', '2026-11-03', '09:00', '09:45', 'Extra');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES ('${U}51', '${U}41', 'present', '${U}02'), ('${U}52', '${U}41', 'present', '${U}02');
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry) VALUES ('${U}61', '$T', 'Race Pack', '${U}21', 5, 30, 20, false);
INSERT INTO referral_rewards (id, tenant_id, parent_id, kind, earned_at) SELECT '${U}81', '$T', id, 'manual', '2026-09-01' FROM parents WHERE profile_id = '${U}03';"

race "$(bill 2026-10 51)" "$(order)"
expect "an invoice takes the reward while the family orders a package: only the invoice gets it" "$(sql "$STATE")" "2026-10 10.00 / 0.00 / used"

again
race "$(order)" "$(bill 2026-10 51)"
expect "the other way round: only the package gets it" "$(sql "$STATE")" "2026-10 0.00 / 10.00 / reserved"

again
race "$(bill 2026-10 51)" "$(bill 2026-11 52)"
expect "two months billed at once: one reward, one discount" "$(sql "$STATE")" "2026-10 10.00, 2026-11 0.00 / none / used"

clean || FAIL=1
exit "$FAIL"
