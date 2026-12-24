
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(34);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

SELECT ok(
  (SELECT relrowsecurity FROM pg_class
    WHERE relname = 'skill_grade_levels' AND relnamespace = 'public'::regnamespace),
  'skill_grade_levels has ROW LEVEL SECURITY enabled');
SELECT ok(
  (SELECT relrowsecurity FROM pg_class
    WHERE relname = 'student_skill_progress' AND relnamespace = 'public'::regnamespace),
  'student_skill_progress has ROW LEVEL SECURITY enabled');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('a1000000-0000-0000-0000-000000000001','skp-a','Skill Progress A','SWIM-SKPA'),
  ('a1000000-0000-0000-0000-000000000002','skp-b','Skill Progress B','SWIM-SKPB');

SELECT is(
  (SELECT count(*)::int FROM skill_grade_levels
    WHERE tenant_id = 'a1000000-0000-0000-0000-000000000001'),
  3, 'a tenant created after this migration is seeded with 3 default grade levels');
SELECT is(
  (SELECT string_agg(label, ' | ' ORDER BY rank) FROM skill_grade_levels
    WHERE tenant_id = 'a1000000-0000-0000-0000-000000000001'),
  'Developing | Competent | Mastered',
  'the default scale is Developing / Competent / Mastered, low rank first');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','skp-admin-a@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"SKP Admin A","role":"tenant_admin","tenant_id":"a1000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-0000000000a2',
   'authenticated','authenticated','skp-coach-a@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"SKP Coach A","role":"coach","tenant_id":"a1000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-0000000000a3',
   'authenticated','authenticated','skp-coach-a2@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"SKP Coach A2","role":"coach","tenant_id":"a1000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-0000000000a4',
   'authenticated','authenticated','skp-parent-a@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"SKP Parent A","role":"parent"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-0000000000b1',
   'authenticated','authenticated','skp-admin-b@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"SKP Admin B","role":"tenant_admin","tenant_id":"a1000000-0000-0000-0000-000000000002"}',
   app_now(), app_now(), '','','','');

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'a1000000-0000-0000-0000-000000000001'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'skp-parent-a@test.local';

INSERT INTO tenant_levels (id, tenant_id, label, sort_order) VALUES
  ('a3000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001','A Level 1', 1),
  ('a3000000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000001','A Level 2', 2),
  ('a3000000-0000-0000-0000-000000000009','a1000000-0000-0000-0000-000000000002','B Level 1', 1);

INSERT INTO tenant_level_skills (id, level_id, label, sort_order) VALUES
  ('a4000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000001','A Skill One', 1),
  ('a4000000-0000-0000-0000-000000000002','a3000000-0000-0000-0000-000000000001','A Skill Two', 2),
  ('a4000000-0000-0000-0000-000000000009','a3000000-0000-0000-0000-000000000009','B Skill One', 1);

INSERT INTO skill_grade_levels (id, tenant_id, rank, label) VALUES
  ('a8000000-0000-0000-0000-000000000009','a1000000-0000-0000-0000-000000000002', 5, 'B Extra Grade');

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('a5000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001','SKP Group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id, is_active)
SELECT 'a6000000-0000-0000-0000-000000000001', co.id, 'SKP C1', 'saturday','10:00','11:00',
       (SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'),
       40.00, 'a5000000-0000-0000-0000-000000000001', TRUE
FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
WHERE pr.email = 'skp-coach-a@test.local';

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id, is_active)
SELECT 'a6000000-0000-0000-0000-000000000002', co.id, 'SKP C2', 'sunday','10:00','11:00',
       (SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'),
       40.00, 'a5000000-0000-0000-0000-000000000001', TRUE
FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
WHERE pr.email = 'skp-coach-a2@test.local';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, level_id, created_by) VALUES
  ('a7000000-0000-0000-0000-000000000001','SKP Kid','2018-01-01','assigned',
   'a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000001',
   'a2000000-0000-0000-0000-0000000000a1');

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, level_id, created_by) VALUES
  ('a7000000-0000-0000-0000-000000000002','SKP Kid Two','2018-06-01','assigned',
   'a1000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000001',
   'a2000000-0000-0000-0000-0000000000a1');

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'a7000000-0000-0000-0000-000000000001'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'skp-parent-a@test.local';

INSERT INTO student_class_enrolments (student_id, class_id) VALUES
  ('a7000000-0000-0000-0000-000000000001','a6000000-0000-0000-0000-000000000001');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT lives_ok($$
  INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
  VALUES ('a1000000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-000000000001',
          'a4000000-0000-0000-0000-000000000001',
          (SELECT id FROM skill_grade_levels
            WHERE tenant_id='a1000000-0000-0000-0000-000000000001' AND rank=1))
$$, 'an admin of the business can grade a skill');

SELECT is(
  (SELECT count(*)::int FROM student_skill_progress
    WHERE student_id='a7000000-0000-0000-0000-000000000001'),
  1, 'one graded row exists after the first grade');

SELECT is(
  (SELECT graded_by FROM student_skill_progress
    WHERE student_id='a7000000-0000-0000-0000-000000000001'
      AND skill_id='a4000000-0000-0000-0000-000000000001'),
  'a2000000-0000-0000-0000-0000000000a1'::uuid,
  'graded_by is stamped to the grading admin');

SELECT lives_ok($$
  INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
  VALUES ('a1000000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-000000000001',
          'a4000000-0000-0000-0000-000000000001',
          (SELECT id FROM skill_grade_levels
            WHERE tenant_id='a1000000-0000-0000-0000-000000000001' AND rank=3))
  ON CONFLICT (student_id, skill_id)
  DO UPDATE SET grade_level_id = EXCLUDED.grade_level_id
$$, 're-grading the same (student, skill) upserts');

SELECT is(
  (SELECT count(*)::int FROM student_skill_progress
    WHERE student_id='a7000000-0000-0000-0000-000000000001'
      AND skill_id='a4000000-0000-0000-0000-000000000001'),
  1, 'a re-grade REPLACES, never adds a second row (1c)');

SELECT is(
  (SELECT g.rank FROM student_skill_progress sp
     JOIN skill_grade_levels g ON g.id = sp.grade_level_id
    WHERE sp.student_id='a7000000-0000-0000-0000-000000000001'
      AND sp.skill_id='a4000000-0000-0000-0000-000000000001'),
  3, 'the re-grade updated the grade to the new rank');

SELECT throws_ok($$
  INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
  VALUES ('a1000000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-000000000001',
          'a4000000-0000-0000-0000-000000000002',
          'a8000000-0000-0000-0000-000000000009')
$$, '23514', NULL,
  'a grade level from ANOTHER business is refused (1a)');

SELECT throws_ok($$
  INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
  VALUES ('a1000000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-000000000001',
          'a4000000-0000-0000-0000-000000000009',
          (SELECT id FROM skill_grade_levels
            WHERE tenant_id='a1000000-0000-0000-0000-000000000001' AND rank=1))
$$, '23514', NULL,
  'a skill from ANOTHER business is refused (1a)');

SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT throws_ok($$
  INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
  VALUES ('a1000000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-000000000001',
          'a4000000-0000-0000-0000-000000000002',
          (SELECT id FROM skill_grade_levels
            WHERE tenant_id='a1000000-0000-0000-0000-000000000001' AND rank=1))
$$, '42501', NULL,
  'the coach who SERVES the child can no longer grade them (20260829000100)');

SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-0000000000a3","role":"authenticated"}';
SELECT throws_ok($$
  INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
  VALUES ('a1000000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-000000000001',
          'a4000000-0000-0000-0000-000000000002',
          (SELECT id FROM skill_grade_levels
            WHERE tenant_id='a1000000-0000-0000-0000-000000000001' AND rank=1))
$$, '42501', NULL,
  'a coach who does not serve the child cannot grade them');

SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-0000000000a4","role":"authenticated"}';
SELECT throws_ok($$
  INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
  VALUES ('a1000000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-000000000001',
          'a4000000-0000-0000-0000-000000000002',
          (SELECT id FROM skill_grade_levels
            WHERE tenant_id='a1000000-0000-0000-0000-000000000001' AND rank=1))
$$, '42501', NULL,
  'a parent cannot write progress');

SELECT is(
  (SELECT count(*)::int FROM student_skill_progress
    WHERE student_id='a7000000-0000-0000-0000-000000000001'),
  1, 'but the parent CAN read their own child''s progress');

SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT throws_ok($$
  DELETE FROM tenant_level_skills WHERE id = 'a4000000-0000-0000-0000-000000000001'
$$, '23503', NULL,
  'a skill a child has been graded on cannot be deleted (1b)');

SELECT throws_ok($$
  DELETE FROM tenant_levels WHERE id = 'a3000000-0000-0000-0000-000000000001'
$$, '23503', NULL,
  'a level whose skill a child has been graded on cannot be deleted (1b)');

SELECT throws_ok($$
  DELETE FROM skill_grade_levels
   WHERE tenant_id='a1000000-0000-0000-0000-000000000001' AND rank=3
$$, '23503', NULL,
  'a grade level a child holds cannot be deleted (1b)');

SELECT lives_ok($$
  DELETE FROM tenant_level_skills WHERE id = 'a4000000-0000-0000-0000-000000000002'
$$, 'an unused skill still deletes');

SELECT lives_ok($$
  UPDATE skill_grade_levels SET label = 'Achieved'
   WHERE tenant_id='a1000000-0000-0000-0000-000000000001' AND rank=3
$$, 'a grade label can be renamed freely');

RESET ROLE;
UPDATE students SET level_id = 'a3000000-0000-0000-0000-000000000002'
 WHERE id = 'a7000000-0000-0000-0000-000000000001';

SELECT is(
  (SELECT count(*)::int FROM student_skill_progress
    WHERE student_id='a7000000-0000-0000-0000-000000000001'),
  1, 'changing the child''s level does not delete their earned records');

SELECT ok(
  (SELECT sp.grade_level_id = (
      SELECT id FROM skill_grade_levels
       WHERE tenant_id='a1000000-0000-0000-0000-000000000001'
       ORDER BY rank DESC LIMIT 1)
     FROM student_skill_progress sp
    WHERE sp.student_id='a7000000-0000-0000-0000-000000000001'
      AND sp.skill_id='a4000000-0000-0000-0000-000000000001'),
  'a skill graded at the current top rank reads as done');

INSERT INTO skill_grade_levels (tenant_id, rank, label)
VALUES ('a1000000-0000-0000-0000-000000000001', 4, 'Expert');

SELECT ok(
  (SELECT sp.grade_level_id <> (
      SELECT id FROM skill_grade_levels
       WHERE tenant_id='a1000000-0000-0000-0000-000000000001'
       ORDER BY rank DESC LIMIT 1)
     FROM student_skill_progress sp
    WHERE sp.student_id='a7000000-0000-0000-0000-000000000001'
      AND sp.skill_id='a4000000-0000-0000-0000-000000000001'),
  'adding a higher grade re-opens the skill — "done" is computed, never stored');

RESET ROLE;

ALTER TABLE student_skill_progress DISABLE TRIGGER trg_skill_progress_tenant;
UPDATE student_skill_progress
   SET graded_at = app_now() - interval '90 days',
       graded_by = 'a2000000-0000-0000-0000-0000000000a2'
 WHERE student_id = 'a7000000-0000-0000-0000-000000000001'
   AND skill_id   = 'a4000000-0000-0000-0000-000000000001';
ALTER TABLE student_skill_progress ENABLE TRIGGER trg_skill_progress_tenant;

SELECT ok(
  (SELECT graded_at < app_now() - interval '89 days' FROM student_skill_progress
    WHERE student_id='a7000000-0000-0000-0000-000000000001'
      AND skill_id='a4000000-0000-0000-0000-000000000001'),
  'the DISABLE TRIGGER fixture really did plant a 90-day-old graded_at');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT lives_ok($$
  INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
  SELECT tenant_id, student_id, skill_id, grade_level_id
    FROM student_skill_progress
   WHERE student_id='a7000000-0000-0000-0000-000000000001'
     AND skill_id  ='a4000000-0000-0000-0000-000000000001'
  ON CONFLICT (student_id, skill_id)
  DO UPDATE SET grade_level_id = EXCLUDED.grade_level_id
$$, 're-confirming an unchanged grade is accepted');

SELECT ok(
  (SELECT graded_at > app_now() - interval '1 day' FROM student_skill_progress
    WHERE student_id='a7000000-0000-0000-0000-000000000001'
      AND skill_id='a4000000-0000-0000-0000-000000000001'),
  're-confirming an UNCHANGED grade advances graded_at (20260829000100)');

SELECT is(
  (SELECT graded_by FROM student_skill_progress
    WHERE student_id='a7000000-0000-0000-0000-000000000001'
      AND skill_id='a4000000-0000-0000-0000-000000000001'),
  'a2000000-0000-0000-0000-0000000000a1'::uuid,
  're-confirming re-attributes graded_by to the confirming admin');

RESET ROLE;

ALTER TABLE student_skill_progress DISABLE TRIGGER trg_skill_progress_tenant;
UPDATE student_skill_progress
   SET graded_at = app_now() - interval '90 days',
       graded_by = 'a2000000-0000-0000-0000-0000000000a2'
 WHERE student_id = 'a7000000-0000-0000-0000-000000000001'
   AND skill_id   = 'a4000000-0000-0000-0000-000000000001';
ALTER TABLE student_skill_progress ENABLE TRIGGER trg_skill_progress_tenant;

UPDATE student_skill_progress
   SET student_id = 'a7000000-0000-0000-0000-000000000002'
 WHERE student_id = 'a7000000-0000-0000-0000-000000000001'
   AND skill_id   = 'a4000000-0000-0000-0000-000000000001';

SELECT ok(
  (SELECT graded_at < app_now() - interval '89 days' FROM student_skill_progress
    WHERE student_id='a7000000-0000-0000-0000-000000000002'
      AND skill_id='a4000000-0000-0000-0000-000000000001'),
  'a bare student_id repoint PRESERVES graded_at (merge_students'' contract)');

SELECT is(
  (SELECT graded_by FROM student_skill_progress
    WHERE student_id='a7000000-0000-0000-0000-000000000002'
      AND skill_id='a4000000-0000-0000-0000-000000000001'),
  'a2000000-0000-0000-0000-0000000000a2'::uuid,
  'a bare student_id repoint PRESERVES the original grader');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-0000000000a9',
   'authenticated','authenticated','skp-past-grader@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}', '{"full_name":"SKP Past Grader","role":"parent"}', app_now(), app_now(), '','','','');

ALTER TABLE student_skill_progress DISABLE TRIGGER trg_skill_progress_tenant;
UPDATE student_skill_progress SET graded_by = 'a2000000-0000-0000-0000-0000000000a9'
 WHERE student_id = 'a7000000-0000-0000-0000-000000000002'
   AND skill_id   = 'a4000000-0000-0000-0000-000000000001';
ALTER TABLE student_skill_progress ENABLE TRIGGER trg_skill_progress_tenant;

CREATE TEMP TABLE grade_before_login_deleted AS
SELECT * FROM student_skill_progress
 WHERE student_id = 'a7000000-0000-0000-0000-000000000002'
   AND skill_id   = 'a4000000-0000-0000-0000-000000000001';

SET LOCAL request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT lives_ok(
  $$ DELETE FROM auth.users WHERE id = 'a2000000-0000-0000-0000-0000000000a9' $$,
  'a coach''s login can be deleted');

SELECT is(
  (SELECT p.graded_at FROM student_skill_progress p JOIN grade_before_login_deleted b USING (id)),
  (SELECT graded_at FROM grade_before_login_deleted),
  'deleting the grader''s login keeps the date of the grade');

SELECT is(
  (SELECT p.graded_by FROM student_skill_progress p JOIN grade_before_login_deleted b USING (id)),
  NULL,
  'deleting the grader''s login does not name whoever deleted it as the grader');

SELECT * FROM finish();
ROLLBACK;
