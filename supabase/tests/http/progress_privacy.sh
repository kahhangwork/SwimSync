#!/usr/bin/env bash
set -euo pipefail

ENV="$(supabase status -o env 2>/dev/null)"
val() { printf '%s\n' "$ENV" | grep "^$1=" | cut -d'"' -f2; }
API="$(val API_URL)"; ANON="$(val ANON_KEY)"
DB_CONTAINER="$(docker ps --format '{{.Names}}' | grep -xm1 'supabase_db_SwimSync' || true)"
[ -n "$API" ] && [ -n "$ANON" ] && [ -n "$DB_CONTAINER" ] || { echo "progress_privacy: no running local stack"; exit 1; }
sql() { docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -At -q -v ON_ERROR_STOP=1 -c "$1"; }

T=5f100000-0000-0000-0000-000000000001
U=5f200000-0000-0000-0000-0000000000
KID=5f500000-0000-0000-0000-000000000001
NEW=5f700000-0000-0000-0000-00000000000
WORK="$(mktemp -d)"
clean() {
  sql "BEGIN; DELETE FROM student_class_enrolments WHERE student_id = '$KID'; DELETE FROM students WHERE id = '$KID';
DELETE FROM audit_log WHERE tenant_id = '$T'; DELETE FROM parent_tenants WHERE tenant_id = '$T'; DELETE FROM classes WHERE tenant_id = '$T';
UPDATE tenants SET owner_profile_id = NULL WHERE id = '$T'; DELETE FROM coaches WHERE tenant_id = '$T';
DELETE FROM parents WHERE profile_id = '${U}03'; DELETE FROM profiles WHERE id IN ('${U}01', '${U}02', '${U}03');
DELETE FROM auth.users WHERE id IN ('${U}01', '${U}02', '${U}03'); DELETE FROM tenants WHERE id = '$T'; COMMIT;" >"$WORK/clean" 2>&1 && return
  echo "not ok - the test data could not be removed: $(cat "$WORK/clean")"
  return 1
}
trap 'clean || true; rm -rf "$WORK"' EXIT

FAIL=0
expect() { if [ "$2" = "$3" ]; then echo "ok - $1"; else echo "not ok - $1 (wanted '$3', got '$2')"; FAIL=1; fi; }

clean
sql "INSERT INTO tenants (id, slug, display_name, join_code) VALUES ('$T', 'progress-http', 'Progress HTTP', 'SWIM-PRGH');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', ('$U' || v.id)::uuid, 'authenticated', 'authenticated', 'progress-' || v.role || '@test.local', crypt('password123', gen_salt('bf')), now(), '{\"provider\":\"email\",\"providers\":[\"email\"]}',
       jsonb_build_object('full_name', 'Progress ' || v.role, 'role', v.role) || CASE WHEN v.role = 'parent' THEN '{}'::jsonb ELSE jsonb_build_object('tenant_id', '$T') END, now(), now(), '', '', '', ''
  FROM (VALUES ('01', 'tenant_admin'), ('02', 'coach'), ('03', 'parent')) v(id, role);
UPDATE tenants SET owner_profile_id = '${U}01' WHERE id = '$T';
INSERT INTO class_categories (id, tenant_id, name) VALUES ('5fc00000-0000-0000-0000-000000000001', '$T', 'Group');
INSERT INTO locations (id, tenant_id, name) VALUES ('5fd00000-0000-0000-0000-000000000001', '$T', 'Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '5fe00000-0000-0000-0000-000000000001', id, 'Progress Class', 'monday', '16:00', '17:00', '5fd00000-0000-0000-0000-000000000001', 40, '5fc00000-0000-0000-0000-000000000001' FROM coaches WHERE profile_id = '${U}02';
INSERT INTO students (id, full_name, tenant_id) VALUES ('$KID', 'Progress Kid', '$T');
INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at) VALUES ('$KID', '5fe00000-0000-0000-0000-000000000001', now() - interval '60 days');
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, '$T' FROM parents WHERE profile_id = '${U}03';
INSERT INTO parent_students (parent_id, student_id) SELECT id, '$KID' FROM parents WHERE profile_id = '${U}03';"

token() {
  curl -s -X POST "$API/auth/v1/token?grant_type=password" -H "apikey: $ANON" -H 'Content-Type: application/json' \
    -d "{\"email\":\"progress-$1@test.local\",\"password\":\"password123\"}" | sed -E 's/.*"access_token":"([^"]+)".*/\1/'
}
ADMIN="$(token tenant_admin)"; COACH="$(token coach)"; PARENT="$(token parent)"
for t in "$ADMIN" "$COACH" "$PARENT"; do [ "${#t}" -gt 100 ] || { echo "progress_privacy: a test login failed"; exit 1; }; done
rpc() { curl -s -X POST "$API/rest/v1/rpc/$2" -H "apikey: $ANON" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' -d "$3"; }
get() { curl -s -o "$WORK/reply" -w '%{http_code}' "$API/rest/v1/$2" -H "apikey: $ANON" -H "Authorization: Bearer $1"; }

for n in 1 2 3 4 5; do
  rpc "$COACH" write_progress_update "{\"p_save_key\":\"${NEW}1\",\"p_student_id\":\"$KID\",\"p_words\":\"SECRETDRAFT one\"}" >"$WORK/tap$n" &
done
wait
expect "five taps at once are all answered as saved" "$(cat "$WORK"/tap? | grep -o '"update_status":"waiting"' | wc -l | tr -d ' ')" 5
expect "…and save one update" "$(sql "SELECT count(*) FROM progress_updates WHERE student_id = '$KID';")" 1
id_of() { sql "SELECT md5('$KID' || '${U}02' || '${NEW}$1')::uuid;"; }
for n in 2 3; do rpc "$COACH" write_progress_update "{\"p_save_key\":\"${NEW}$n\",\"p_student_id\":\"$KID\",\"p_words\":\"SECRETDRAFT $n\"}" >/dev/null; done

for n in 1 2 3 4; do
  rpc "$ADMIN" share_progress_update "{\"p_update_id\":\"$(id_of 1)\",\"p_version\":1,\"p_words\":\"Kick is strong\"}" >"$WORK/share$n" &
done
wait
expect "of four shares at once one is taken" "$(grep -lx 2 "$WORK"/share? | wc -l | tr -d ' ')" 1
expect "…and three are told it changed" "$(grep -l '"code":"PU001"' "$WORK"/share? | wc -l | tr -d ' ')" 3
rpc "$ADMIN" dont_share_progress_update "{\"p_update_id\":\"$(id_of 2)\",\"p_version\":1}" >/dev/null

TIMELINE="$(rpc "$PARENT" student_timeline "{\"p_student_id\":\"$KID\"}")"
expect "the parent reads the shared words" "$(grep -c 'Kick is strong' <<<"$TIMELINE")" 1
expect "…and one entry only" "$(grep -o '"entry_key"' <<<"$TIMELINE" | wc -l | tr -d ' ')" 1
expect "…with none of the coach's own words" "$(grep -c SECRETDRAFT <<<"$TIMELINE" || true)" 0
expect "the admin does see the coach's own words" "$(rpc "$ADMIN" student_timeline "{\"p_student_id\":\"$KID\"}" | grep SECRETDRAFT >/dev/null && echo yes)" yes

for table in progress_updates progress_update_versions progress_update_views progress_spread_dates; do
  expect "the parent cannot read $table" "$(get "$PARENT" "$table?select=*") $(grep -c '"42501"' "$WORK/reply")" "403 1"
  code="$(get "$PARENT" "students?select=id,$table(*)&id=eq.$KID")"
  expect "…or reach $table through students" "$([[ "$code" == 4* ]] && ! grep -q SECRETDRAFT "$WORK/reply" && echo refused)" refused
done
expect "the parent does see the child itself" "$(get "$PARENT" "students?select=id&id=eq.$KID") $(grep -c "$KID" "$WORK/reply")" "200 1"
expect "the edit history is empty for the parent" "$(rpc "$PARENT" progress_update_history "{\"p_update_id\":\"$(id_of 1)\"}")" "[]"
expect "the review queue is empty for the parent" "$(rpc "$PARENT" progress_review_queue '{}')" "[]"
expect "someone signed out is refused the timeline" "$(rpc "$ANON" student_timeline "{\"p_student_id\":\"$KID\"}" | grep -c '"42501"')" 1

OTHER=70000000-0000-0000-0000-000000000001
docker exec -i -e PGAPPNAME=progress_move "$DB_CONTAINER" psql -U postgres -d postgres -At -q -v ON_ERROR_STOP=1 >"$WORK/move" 2>&1 <<SQL &
BEGIN;
UPDATE students SET tenant_id = '$OTHER' WHERE id = '$KID';
SELECT pg_sleep(1.5) \\g /dev/null
COMMIT;
SQL
MOVE=$!
MOVING=no
for _ in $(seq 50); do [ "$(sql "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'progress_move' AND wait_event = 'PgSleep');")" = t ] && { MOVING=yes; break; }; sleep 0.1; done
expect "the school move is still open when the coach writes" "$MOVING" yes
RACED="$(rpc "$COACH" write_progress_update "{\"p_save_key\":\"${NEW}4\",\"p_student_id\":\"$KID\",\"p_words\":\"SECRETDRAFT 4\"}")"
wait "$MOVE" || { echo "not ok - the school move failed: $(cat "$WORK/move")"; FAIL=1; }
expect "an update written while the child changes school is refused" "$(grep -c '"42501"' <<<"$RACED")" 1
expect "…and nothing reaches the new school" "$(sql "SELECT count(*) FROM progress_updates WHERE tenant_id = '$OTHER' AND student_id = '$KID';")" 0
sql "UPDATE students SET tenant_id = '$T' WHERE id = '$KID';"

clean || FAIL=1
exit "$FAIL"
