#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
DB_CONTAINER="supabase_db_$(awk -F'"' '/^project_id/ {print $2; exit}' "$ROOT/supabase/config.toml")"
docker inspect "$DB_CONTAINER" >/dev/null 2>&1 || { echo "student_history_race: $DB_CONTAINER is not running"; exit 1; }

run() { docker exec -i -e PGAPPNAME="$1" "$DB_CONTAINER" psql -U postgres -d postgres -At -q -v ON_ERROR_STOP=1; }
sql() { printf '%s\n' "$1" | run level_race_check; }

SCHOOL=70000000-0000-0000-0000-000000000001
OLD=5e300000-0000-0000-0000-000000000001
NEW=5e300000-0000-0000-0000-000000000002
KID=5e500000-0000-0000-0000-000000000001
KEPT=5e500000-0000-0000-0000-000000000002
DUP=5e500000-0000-0000-0000-000000000003
SKILL_1=5e400000-0000-0000-0000-000000000001
SKILL_2=5e400000-0000-0000-0000-000000000002
ADMIN=5e200000-0000-0000-0000-0000000000a1

OUT="$(mktemp -d)"
clean() {
  sql "DELETE FROM students WHERE id IN ('$KID', '$KEPT', '$DUP');
DELETE FROM audit_log WHERE entity_id IN ('$KID', '$KEPT', '$DUP', '$ADMIN') OR actor_id = '$ADMIN';
DELETE FROM tenant_level_skills WHERE id IN ('$SKILL_1', '$SKILL_2');
DELETE FROM tenant_levels WHERE id IN ('$OLD', '$NEW');
DELETE FROM auth.users WHERE id = '$ADMIN';"
}
trap 'clean || true; rm -rf "$OUT"' EXIT

FAIL=0
expect() { if [ "$2" = "$3" ]; then echo "ok - $1"; else echo "not ok - $1 (wanted '$3', got '$2')"; FAIL=1; fi; }
until_true() {
  for _ in $(seq 100); do
    [ "$(sql "$1")" = t ] && return 0
    sleep 0.1
  done
  return 1
}

clean
sql "INSERT INTO tenant_levels (id, tenant_id, label, sort_order) VALUES ('$OLD', '$SCHOOL', 'Race Old', 901), ('$NEW', '$SCHOOL', 'Race New', 902);
INSERT INTO students (id, full_name, tenant_id, level_id) VALUES ('$KID', 'Level Race Kid', '$SCHOOL', '$OLD');"

printf '%s\n' "BEGIN;" "UPDATE students SET level_id = '$NEW' WHERE id = '$KID';" "SELECT pg_sleep(3) \\g /dev/null" "COMMIT;" | run level_race_move >"$OUT/move" 2>&1 &
MOVE=$!
until_true "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'level_race_move' AND wait_event = 'PgSleep')" \
  || { echo "not ok - the move never started: $(cat "$OUT/move")"; FAIL=1; }
printf '%s\n' "DELETE FROM tenant_levels WHERE id = '$OLD';" | run level_race_delete >"$OUT/delete" 2>&1 &
DELETE=$!
WAITED=no
if until_true "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'level_race_delete' AND wait_event_type = 'Lock')"; then WAITED=yes; fi
wait "$MOVE" || { echo "not ok - the move failed: $(cat "$OUT/move")"; FAIL=1; }
wait "$DELETE" || { echo "not ok - the deletion failed: $(cat "$OUT/delete")"; FAIL=1; }

expect "deleting a level waits for a child being moved off it" "$WAITED" yes
expect "…the child stays on the new level" "$(sql "SELECT level_id = '$NEW' FROM students WHERE id = '$KID';")" t
expect "…and the history says only that they moved" \
  "$(sql "SELECT string_agg(source || ' ' || from_label || ' to ' || COALESCE(to_label, 'none'), ', ' ORDER BY id) FROM student_level_history WHERE student_id = '$KID';")" \
  "changed Race Old to Race New"

race_merge() {
  local graded="$1" who="$2"
  clean
  sql "INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES ('00000000-0000-0000-0000-000000000000', '$ADMIN', 'authenticated', 'authenticated', 'history-race@test.local', crypt('x', gen_salt('bf')), now(), '{\"provider\":\"email\"}', '{\"full_name\":\"History Race\",\"role\":\"tenant_admin\",\"tenant_id\":\"$SCHOOL\"}', now(), now(), '', '', '', '');
INSERT INTO tenant_levels (id, tenant_id, label, sort_order) VALUES ('$OLD', '$SCHOOL', 'Race Old', 901);
INSERT INTO tenant_level_skills (id, level_id, label, sort_order) VALUES ('$SKILL_1', '$OLD', 'Race Skill 1', 1), ('$SKILL_2', '$OLD', 'Race Skill 2', 2);
INSERT INTO students (id, full_name, tenant_id) VALUES ('$KEPT', 'Race Kept', '$SCHOOL'), ('$DUP', 'Race Duplicate', '$SCHOOL');"
  sql "INSERT INTO student_skill_progress (id, tenant_id, student_id, skill_id, grade_level_id)
SELECT v.id::uuid, '$SCHOOL', v.child::uuid, v.skill::uuid, (SELECT id FROM skill_grade_levels WHERE tenant_id = '$SCHOOL' ORDER BY rank LIMIT 1)
  FROM (VALUES ('5e600000-0000-0000-0000-000000000009', '$KEPT', '$SKILL_1'), ('5e600000-0000-0000-0000-000000000001', '$KEPT', '$SKILL_2'),
               ('5e600000-0000-0000-0000-000000000008', '$DUP', '$SKILL_1'), ('5e600000-0000-0000-0000-000000000002', '$DUP', '$SKILL_2')) v(id, child, skill);"
  printf '%s\n' "CREATE FUNCTION pg_temp.top_grade(p_wait float) RETURNS uuid LANGUAGE plpgsql VOLATILE AS 'BEGIN PERFORM pg_sleep(p_wait) WHERE p_wait > 0; RETURN (SELECT id FROM public.skill_grade_levels WHERE tenant_id = ''$SCHOOL'' ORDER BY rank DESC LIMIT 1); END';" \
    "INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
SELECT '$SCHOOL', '$graded', v.skill::uuid, pg_temp.top_grade(v.wait) FROM (VALUES ('$SKILL_1', 0), ('$SKILL_2', 3)) v(skill, wait)
ON CONFLICT (student_id, skill_id) DO UPDATE SET grade_level_id = EXCLUDED.grade_level_id;" | run history_race_grade >"$OUT/grade" 2>&1 &
  local grade=$!
  until_true "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'history_race_grade' AND wait_event = 'PgSleep')" \
    || { echo "not ok - the grade never started: $(cat "$OUT/grade")"; FAIL=1; }
  printf '%s\n' "SELECT set_config('request.jwt.claims', '{\"sub\":\"$ADMIN\",\"role\":\"authenticated\"}', false) \\g /dev/null" "SET ROLE authenticated;" \
    "SELECT count(*) FROM merge_students('$KEPT', '$DUP');" | run history_race_merge >"$OUT/merge" 2>&1 &
  local merge=$! waited=no
  if until_true "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'history_race_merge' AND wait_event_type = 'Lock')"; then waited=yes; fi
  local grade_ok=saved merge_ok=saved
  wait "$grade" || grade_ok="$(cat "$OUT/grade")"
  wait "$merge" || merge_ok="$(cat "$OUT/merge")"
  expect "a merge waits for two grades being saved on $who" "$waited" yes
  expect "…the grades save" "$grade_ok" saved
  expect "…the merge saves" "$merge_ok" saved
  expect "…and the newest history rows are the grades the child has" \
    "$(sql "SELECT count(*) FROM student_skill_progress p WHERE p.student_id = '$KEPT' AND p.grade_level_id IS NOT DISTINCT FROM (SELECT h.to_grade_id FROM student_grade_history h WHERE h.student_id = p.student_id AND h.skill_id = p.skill_id ORDER BY h.id DESC LIMIT 1);")" 2
}
race_merge "$DUP" "the duplicate"
race_merge "$KEPT" "the kept child"

clean || FAIL=1
exit "$FAIL"
