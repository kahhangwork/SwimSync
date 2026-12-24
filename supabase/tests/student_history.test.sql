
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(61);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('5b100000-0000-0000-0000-000000000001','hist-a','HIST A','SWIM-HSTA'),
  ('5b100000-0000-0000-0000-000000000002','hist-b','HIST B','SWIM-HSTB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id::uuid, 'authenticated','authenticated', v.email,
       crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', v.meta::jsonb, app_now(), app_now(), '', '', '', ''
  FROM (VALUES
   ('5b200000-0000-0000-0000-0000000000a1','hist-admin@test.local','{"full_name":"HIST Admin","role":"tenant_admin","tenant_id":"5b100000-0000-0000-0000-000000000001"}'),
   ('5b200000-0000-0000-0000-0000000000a2','hist-admin2@test.local','{"full_name":"HIST Second","role":"tenant_admin","tenant_id":"5b100000-0000-0000-0000-000000000001"}'),
   ('5b200000-0000-0000-0000-0000000000a3','hist-leaver@test.local','{"full_name":"HIST Leaver","role":"tenant_admin","tenant_id":"5b100000-0000-0000-0000-000000000001"}'),
   ('5b200000-0000-0000-0000-0000000000f1','hist-platform@test.local','{"full_name":"HIST Platform","role":"parent"}')) v(id, email, meta);
UPDATE profiles SET role = 'platform_admin', tenant_id = NULL WHERE id = '5b200000-0000-0000-0000-0000000000f1';

INSERT INTO tenant_levels (id, tenant_id, label, sort_order) VALUES
  ('5b300000-0000-0000-0000-000000000001','5b100000-0000-0000-0000-000000000001','Seahorse', 1),
  ('5b300000-0000-0000-0000-000000000002','5b100000-0000-0000-0000-000000000001','Dolphin', 2),
  ('5b300000-0000-0000-0000-000000000003','5b100000-0000-0000-0000-000000000001','Doomed', 3);
INSERT INTO tenant_level_skills (id, level_id, label, sort_order)
SELECT ('5b400000-0000-0000-0000-00000000000' || n)::uuid, '5b300000-0000-0000-0000-000000000001', 'Skill ' || n, n
  FROM generate_series(1, 5) n;
INSERT INTO skill_grade_levels (id, tenant_id, rank, label) VALUES
  ('5b800000-0000-0000-0000-000000000009','5b100000-0000-0000-0000-000000000001', 9, 'Unused');

INSERT INTO students (id, full_name, date_of_birth, gender, tenant_id, created_by)
SELECT ('5b500000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'HIST Kid ' || n, '2018-01-01', 'female',
       '5b100000-0000-0000-0000-000000000001', '5b200000-0000-0000-0000-0000000000a1'
  FROM generate_series(1, 15) n;

CREATE FUNCTION pg_temp.kid(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('5b500000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
CREATE FUNCTION pg_temp.skill(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('5b400000-0000-0000-0000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.lvl(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('5b300000-0000-0000-0000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.grade(p_rank int) RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT id FROM public.skill_grade_levels WHERE tenant_id = '5b100000-0000-0000-0000-000000000001' AND rank = p_rank $$;
CREATE FUNCTION pg_temp.stroke(p_kid int, p_skills int[], p_rank int) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
  SELECT '5b100000-0000-0000-0000-000000000001', pg_temp.kid(p_kid), pg_temp.skill(n), pg_temp.grade(p_rank) FROM unnest(p_skills) n
  ON CONFLICT (student_id, skill_id) DO UPDATE SET grade_level_id = EXCLUDED.grade_level_id $$;
CREATE FUNCTION pg_temp.grades_of(p_kid int) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT COALESCE(string_agg(skill_label || ': ' || COALESCE(from_label, 'none') || ' to ' || COALESCE(to_label, 'none'), ', ' ORDER BY id), '')
    FROM public.student_grade_history WHERE student_id = pg_temp.kid(p_kid) $$;
CREATE FUNCTION pg_temp.levels_of(p_kid int) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT COALESCE(string_agg(source || ' ' || COALESCE(from_label, 'none') || ' to ' || COALESCE(to_label, 'none'), ', ' ORDER BY id), '')
    FROM public.student_level_history WHERE student_id = pg_temp.kid(p_kid) $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;

SELECT is(
  (SELECT string_agg(c.relname || ':' || r.r || ':' || x.cmd, ', ')
     FROM pg_class c, (VALUES ('anon'),('authenticated'),('service_role')) r(r),
          (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER')) x(cmd)
    WHERE c.oid IN ('student_grade_history'::regclass, 'student_level_history'::regclass) AND has_table_privilege(r.r, c.oid, x.cmd)),
  NULL, 'no client role holds any privilege on either history table');
SELECT is(
  (SELECT count(*)::int FROM pg_class WHERE oid IN ('student_grade_history'::regclass, 'student_level_history'::regclass) AND relrowsecurity),
  2, 'both history tables have row level security on');
SELECT is(
  (SELECT string_agg(DISTINCT confrelid::regclass::text, ', ' ORDER BY confrelid::regclass::text) FROM pg_constraint
    WHERE contype = 'f' AND conrelid IN ('student_grade_history'::regclass, 'student_level_history'::regclass)),
  'profiles, students, tenants', 'history links to no level, skill or grade, so it can never stop one being deleted');
SELECT is(
  (SELECT count(*)::int FROM pg_publication_tables WHERE tablename IN ('student_grade_history', 'student_level_history')),
  0, 'neither history table is published to realtime');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"5b200000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT throws_ok($$ SELECT * FROM student_grade_history $$, '42501', 'permission denied for table student_grade_history', 'an admin cannot read the grade history table directly');
SELECT throws_ok($$ SELECT * FROM student_level_history $$, '42501', 'permission denied for table student_level_history', 'an admin cannot read the level history table directly');

SELECT lives_ok($$ SELECT pg_temp.stroke(1, ARRAY[1,2,3,4,5], 1) $$, 'five grades save in one stroke');
SELECT is(pg_temp.grades_of(1),
  'Skill 1: none to Developing, Skill 2: none to Developing, Skill 3: none to Developing, Skill 4: none to Developing, Skill 5: none to Developing',
  'the stroke is kept as five first grades');
SELECT lives_ok($$ SELECT pg_temp.stroke(2, ARRAY[1], 1) $$, 'a first grade saves');
SELECT lives_ok($$ SELECT pg_temp.stroke(2, ARRAY[1], 3) $$, 'a second grade over it saves');
SELECT lives_ok($$ SELECT pg_temp.stroke(2, ARRAY[1], 3) $$, 'the same grade again saves');
SELECT lives_ok($$ DELETE FROM student_skill_progress WHERE student_id = pg_temp.kid(2) $$, 'clearing a grade saves');
SELECT is(pg_temp.grades_of(2),
  'Skill 1: none to Developing, Skill 1: Developing to Mastered, Skill 1: Mastered to Mastered, Skill 1: Mastered to none',
  'every grade is kept in order, a confirmed one and a removed one included');
RESET ROLE;
SELECT is(
  (SELECT string_agg(DISTINCT h.source || ' ' || p.full_name || ' ' || (h.changed_at = app_now())::text || ' ' || h.level_label, ', ')
     FROM student_grade_history h JOIN profiles p ON p.id = h.changed_by WHERE h.student_id = pg_temp.kid(2)),
  'graded HIST Admin true Seahorse', 'each row says who, when and which level');

SET LOCAL ROLE authenticated;
SELECT lives_ok($$ UPDATE students SET level_id = pg_temp.lvl(1) WHERE id = pg_temp.kid(3) $$, 'an admin places a child');
SELECT lives_ok($$ UPDATE students SET level_id = pg_temp.lvl(2) WHERE id = pg_temp.kid(3) $$, 'an admin moves the child up');
SELECT lives_ok($$ UPDATE students SET level_id = pg_temp.lvl(2) WHERE id = pg_temp.kid(3) $$, 'saving the same level is allowed');
SELECT lives_ok($$ UPDATE tenant_levels SET label = 'Renamed' WHERE id = pg_temp.lvl(1) $$, 'a level can be renamed');
SELECT is(pg_temp.levels_of(3), 'changed none to Seahorse, changed Seahorse to Dolphin',
  'two level changes are kept, the same level again adds nothing, and a rename does not rewrite the past');

SELECT lives_ok($$ SELECT rename_student(pg_temp.kid(4), 'HIST Renamed') $$, 'a child can be renamed');
SELECT lives_ok($$ SELECT set_students_active(ARRAY[pg_temp.kid(4)], false) $$, 'a child can be set inactive');
SELECT is(pg_temp.levels_of(4) || pg_temp.grades_of(4), '', 'neither of those is a level or grade change');

SELECT lives_ok($$ UPDATE students SET level_id = pg_temp.lvl(3) WHERE id = pg_temp.kid(5) $$, 'a child is on a level about to be deleted');
SELECT lives_ok($$ UPDATE tenant_levels SET label = 'Doomed Renamed' WHERE id = pg_temp.lvl(3) $$, 'that level is renamed first');
SELECT lives_ok($$ DELETE FROM tenant_levels WHERE id = pg_temp.lvl(3) $$, 'a level with a child on it can still be deleted');
SELECT is((SELECT level_id FROM students WHERE id = pg_temp.kid(5)), NULL, 'the child is left with no level');
SELECT is(pg_temp.levels_of(5), 'changed none to Doomed, level_deleted Doomed Renamed to none', 'the deletion is kept once, as a deletion, with the name the level had that day');
SELECT lives_ok($$ DELETE FROM skill_grade_levels WHERE id = '5b800000-0000-0000-0000-000000000009' $$, 'an unused grade step can still be deleted');
RESET ROLE;

SELECT pg_temp.stroke(6, ARRAY[1], 2);
UPDATE students SET level_id = pg_temp.lvl(2) WHERE id = pg_temp.kid(6);
SELECT lives_ok($$ DELETE FROM students WHERE id = pg_temp.kid(6) $$, 'a graded child with a level can still be deleted');
SELECT is(pg_temp.grades_of(6) || pg_temp.levels_of(6), '', 'their history goes with them');

UPDATE students SET level_id = pg_temp.lvl(2) WHERE id = pg_temp.kid(1);
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"5b200000-0000-0000-0000-0000000000f1","role":"authenticated"}';
SELECT lives_ok($$ SELECT reassign_student_tenant(pg_temp.kid(1), '5b100000-0000-0000-0000-000000000002',
  '{"from_tenant_id":"5b100000-0000-0000-0000-000000000001","enrolment_ids":[],"credit":0,"stranded_credit":0}') $$,
  'the platform admin moves a child to another school');
RESET ROLE;
SELECT is(pg_temp.levels_of(1), 'changed none to Dolphin, school_move Dolphin to none', 'the move is kept as a move');
SELECT is((SELECT count(*)::int FROM student_grade_history WHERE student_id = pg_temp.kid(1)), 5, 'and adds no grade row');
SELECT is(
  (SELECT count(*)::int FROM student_level_history WHERE tenant_id = '5b100000-0000-0000-0000-000000000002')
  + (SELECT count(*)::int FROM student_grade_history WHERE tenant_id = '5b100000-0000-0000-0000-000000000002'),
  0, 'the new school holds none of the old school''s history');

SELECT pg_temp.stroke(7, ARRAY[1], 1), pg_temp.stroke(8, ARRAY[1], 3), pg_temp.stroke(8, ARRAY[2], 2);
UPDATE students SET level_id = pg_temp.lvl(1) WHERE id = pg_temp.kid(7);
UPDATE students SET level_id = pg_temp.lvl(2) WHERE id = pg_temp.kid(8);
CREATE TEMP TABLE before_merge AS
SELECT (SELECT count(*)::int FROM student_grade_history) AS grades, (SELECT count(*)::int FROM student_level_history) AS levels;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"5b200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT lives_ok($$ SELECT * FROM merge_students(pg_temp.kid(7), pg_temp.kid(8)) $$, 'two children who both have history can be merged');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM student_grade_history WHERE source <> 'merge'), (SELECT grades FROM before_merge),
  'the merge keeps every grade row and adds no assessment');
SELECT is(pg_temp.grades_of(7), 'Skill 1: none to Developing, Skill 1: none to Mastered, Skill 2: none to Competent, Skill 1: Mastered to Developing',
  'the kept child holds both sets, and the history comes back to the grade they really have');
SELECT is((SELECT source FROM student_grade_history WHERE student_id = pg_temp.kid(7) ORDER BY id DESC LIMIT 1), 'merge', 'that last row is marked as the merge''s');
SELECT is(pg_temp.levels_of(7), 'changed none to Renamed, duplicate none to Dolphin, merge Dolphin to Renamed',
  'a merge row brings the history back to the level the kept child is on');
SELECT is((SELECT level_id FROM students WHERE id = pg_temp.kid(7)), pg_temp.lvl(1), 'and that is their real level');

UPDATE students SET level_id = pg_temp.lvl(2) WHERE id = pg_temp.kid(10);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT * FROM merge_students(pg_temp.kid(9), pg_temp.kid(10)) $$, 'a child with no level can absorb one who has a level');
RESET ROLE;
SELECT is(pg_temp.levels_of(9), 'changed none to Dolphin, merge none to Dolphin', 'the level the merge fills in is marked as the merge''s, not as a promotion');
SELECT pg_temp.stroke(7, ARRAY[3], 1);
SELECT is(pg_temp.grades_of(7), 'Skill 1: none to Developing, Skill 1: none to Mastered, Skill 2: none to Competent, Skill 1: Mastered to Developing, Skill 3: none to Developing',
  'grading is recorded again straight after a merge');

SELECT pg_temp.stroke(15, ARRAY[1], 3), pg_temp.stroke(14, ARRAY[1], 1);
DELETE FROM student_skill_progress WHERE student_id = pg_temp.kid(14);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT * FROM merge_students(pg_temp.kid(14), pg_temp.kid(15)) $$, 'a child whose grade was cleared can absorb one who has a grade');
RESET ROLE;
SELECT is((SELECT string_agg(source || ' ' || COALESCE(to_label, 'none'), ', ' ORDER BY id) FROM student_grade_history WHERE student_id = pg_temp.kid(14)),
  'graded Mastered, graded Developing, graded none, merge Mastered', 'the grade the merge brings in is marked as the merge''s, not as an assessment');

SELECT pg_temp.stroke(11, ARRAY[1], 1);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ UPDATE student_skill_progress SET student_id = pg_temp.kid(12), grade_level_id = pg_temp.grade(3) WHERE student_id = pg_temp.kid(11) $$,
  'an admin can move a grade to another child and change it');
SELECT is(pg_temp.grades_of(11), 'Skill 1: none to Developing, Skill 1: Developing to none', 'the first child''s history shows it went');
SELECT is(pg_temp.grades_of(12), 'Skill 1: none to Mastered', 'the other child''s history shows the grade they got');
SELECT lives_ok($$ UPDATE student_skill_progress SET skill_id = pg_temp.skill(2) WHERE student_id = pg_temp.kid(12) $$, 'a grade can be moved to another skill');
SELECT is(pg_temp.grades_of(12), 'Skill 1: none to Mastered, Skill 1: Mastered to none, Skill 2: none to Mastered', 'both skills show it');
RESET ROLE;

SET LOCAL "request.jwt.claims" TO '{"sub":"5b200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
SELECT pg_temp.stroke(13, ARRAY[1], 2);
SET LOCAL "request.jwt.claims" TO '{}';
SELECT lives_ok($$ DELETE FROM auth.users WHERE id = '5b200000-0000-0000-0000-0000000000a3' $$, 'someone who graded can be deleted');
SELECT is(pg_temp.grades_of(13), 'Skill 1: none to Competent', 'which adds no assessment');
SELECT is((SELECT changed_by FROM student_grade_history WHERE student_id = pg_temp.kid(13)), NULL, 'and the row they made stays, without their name');

SET LOCAL "request.jwt.claims" TO '{"sub":"5b2fffff-0000-0000-0000-000000000000","role":"authenticated"}';
SELECT lives_ok($$ UPDATE students SET level_id = pg_temp.lvl(2) WHERE id = pg_temp.kid(4) $$, 'a login with no profile never stops a level save');
SELECT lives_ok($$ DELETE FROM student_skill_progress WHERE student_id = pg_temp.kid(14) $$, 'or a grade being cleared');
SELECT is((SELECT changed_by FROM student_level_history WHERE student_id = pg_temp.kid(4) ORDER BY id DESC LIMIT 1), NULL, 'who is left empty');

SELECT is(
  (SELECT count(*)::int FROM students s
    LEFT JOIN LATERAL (SELECT h.to_level_id FROM student_level_history h WHERE h.student_id = s.id ORDER BY h.id DESC LIMIT 1) newest ON true
   WHERE s.id::text LIKE '5b500000%' AND s.level_id IS DISTINCT FROM newest.to_level_id),
  0, 'every child''s newest row is the level they are on');

SELECT is(
  (SELECT count(*)::int FROM student_skill_progress p
    WHERE p.student_id::text LIKE '5b500000%'
      AND p.grade_level_id IS DISTINCT FROM (SELECT h.to_grade_id FROM student_grade_history h
                                              WHERE h.student_id = p.student_id AND h.skill_id = p.skill_id ORDER BY h.id DESC LIMIT 1)),
  0, 'every grade''s newest row is the grade the child has');

UPDATE tenants SET owner_profile_id = '5b200000-0000-0000-0000-0000000000a1' WHERE id = '5b100000-0000-0000-0000-000000000001';
SET LOCAL "request.jwt.claims" TO '{"sub":"5b200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT pg_temp.stroke(13, ARRAY[2], 1);
SET LOCAL "request.jwt.claims" TO '{"sub":"5b200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
DELETE FROM student_skill_progress WHERE student_id = pg_temp.kid(13) AND skill_id = pg_temp.skill(2);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT prepare_admin_delete('5b200000-0000-0000-0000-0000000000a2') $$, 'P0001',
  'this admin has recorded activity (student_grade_history.changed_by) — deactivate them instead of deleting',
  'an admin who ever graded a child is deactivated, never deleted');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM student_grade_history WHERE changed_by = '5b200000-0000-0000-0000-0000000000a2'), 1, 'so who graded stays known');

SELECT * FROM finish();
ROLLBACK;
