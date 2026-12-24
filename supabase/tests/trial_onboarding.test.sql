
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(39);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE TEMP TABLE td AS
SELECT
  '2026-08-01'::date AS sat1,
  '2026-08-08'::date AS sat2,
  '2026-08-15'::date AS sat3,
  '2026-08-04'::date AS tue;
GRANT SELECT ON td TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('66666666-0000-0000-0000-000000000001','trial-a','TRIAL Business A','SWIM-TRLA'),
  ('66666666-0000-0000-0000-000000000002','trial-b','TRIAL Business B','SWIM-TRLB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','66000000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','trial-admin-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"TRIAL Admin A","role":"tenant_admin","tenant_id":"66666666-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','66000000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','trial-coach-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"TRIAL Coach A","role":"coach","tenant_id":"66666666-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','66000000-0000-0000-0000-0000000000c2',
   'authenticated','authenticated','trial-coach-b@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"TRIAL Coach B","role":"coach","tenant_id":"66666666-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','66000000-0000-0000-0000-0000000000d1',
   'authenticated','authenticated','trial-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"TRIAL Parent","role":"parent"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','66000000-0000-0000-0000-0000000000d2',
   'authenticated','authenticated','trial-parent2@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"TRIAL Parent Two","role":"parent"}', app_now(), app_now(), '', '', '', '');

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM class_categories c
    WHERE c.tenant_id = t.id AND lower(trim(c.name)) = 'default group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
VALUES
  ('66666666-1111-0000-0000-000000000001','66666666-0000-0000-0000-000000000001',
   (SELECT id FROM coaches WHERE profile_id='66000000-0000-0000-0000-0000000000c1'),
   'TRIAL Class A','saturday','10:00','11:00',
   (SELECT l.id FROM locations l WHERE l.tenant_id='66666666-0000-0000-0000-000000000001' AND lower(trim(l.name))='default location'), 30,
   (SELECT id FROM class_categories WHERE tenant_id='66666666-0000-0000-0000-000000000001' AND lower(trim(name))='default group')),
  ('66666666-1111-0000-0000-000000000002','66666666-0000-0000-0000-000000000002',
   (SELECT id FROM coaches WHERE profile_id='66000000-0000-0000-0000-0000000000c2'),
   'TRIAL Class B','saturday','10:00','11:00',
   (SELECT l.id FROM locations l WHERE l.tenant_id='66666666-0000-0000-0000-000000000002' AND lower(trim(l.name))='default location'), 30,
   (SELECT id FROM class_categories WHERE tenant_id='66666666-0000-0000-0000-000000000002' AND lower(trim(name))='default group'));

CREATE TEMP TABLE trial_baseline AS SELECT COUNT(*)::INT AS n FROM students;

SET LOCAL ROLE authenticated;

SET LOCAL "request.jwt.claims" TO '{"sub":"66000000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT add_unclaimed_student('66666666-1111-0000-0000-000000000001','Parent Made This','ongoing', p_gender => 'female') $$,
  'not permitted to add a student to this class',
  'a PARENT cannot add an unclaimed student');

SET LOCAL "request.jwt.claims" TO '{"sub":"66000000-0000-0000-0000-0000000000c2","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT add_unclaimed_student('66666666-1111-0000-0000-000000000001','Cross Tenant Kid','ongoing', p_gender => 'female') $$,
  'not permitted to add a student to this class',
  'a coach of ANOTHER business cannot add to this class');

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT add_unclaimed_student('66666666-1111-0000-0000-000000000001','Anon Kid','ongoing', p_gender => 'female') $$,
  '42501', NULL, 'anon has no EXECUTE on add_unclaimed_student');
RESET ROLE;

SELECT is(
  (SELECT COUNT(*)::INT FROM students), (SELECT n FROM trial_baseline),
  'after THREE refusals, students has not grown');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"66000000-0000-0000-0000-0000000000c1","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT add_unclaimed_student('66666666-1111-0000-0000-000000000001','Coach Ongoing','ongoing', p_gender => 'female') $$,
  'not permitted to add a student to this class',
  'the class''s own coach can NO LONGER add an ONGOING student — admin-only now');

SELECT throws_ok(
  $$ SELECT add_unclaimed_student('66666666-1111-0000-0000-000000000001','Coach Trial','trial',(SELECT sat1 FROM td), p_gender => 'female') $$,
  'only this business''s admin may book a trial',
  'a COACH cannot book a trial');

SET LOCAL "request.jwt.claims" TO '{"sub":"66000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT add_unclaimed_student('66666666-1111-0000-0000-000000000001','Ongoing Kid','ongoing', p_gender => 'female') $$,
  'the ADMIN adds an ONGOING unclaimed student — the coach arm is gone');
SELECT is((SELECT tenant_id FROM students WHERE full_name='Ongoing Kid'),
  '66666666-0000-0000-0000-000000000001'::uuid,
  'pinned to the CLASS''s tenant — §7.42, nothing downstream would catch a wrong one');
SELECT is((SELECT created_by FROM students WHERE full_name='Ongoing Kid'),
  '66000000-0000-0000-0000-0000000000a1'::uuid,
  'created_by is the calling ADMIN, not the coach and not postgres');
SELECT is((SELECT COUNT(*)::INT FROM parent_students ps JOIN students s ON s.id=ps.student_id
            WHERE s.full_name='Ongoing Kid'), 0,
  'an unclaimed student has no parent link — that absence IS the definition');
SELECT is((SELECT e.is_active FROM student_class_enrolments e JOIN students s ON s.id=e.student_id
            WHERE s.full_name='Ongoing Kid'), TRUE,
  'an ONGOING student keeps an OPEN enrolment and so blocks the gate normally');


SELECT lives_ok(
  $$ SELECT add_unclaimed_student('66666666-1111-0000-0000-000000000001','Trial Kid','trial',(SELECT sat1 FROM td), p_gender => 'female') $$,
  'the ADMIN can create a child and book their trial');

SELECT is((SELECT COUNT(*)::INT FROM student_class_enrolments e JOIN students s ON s.id=e.student_id
            WHERE s.full_name='Trial Kid'), 0,
  'a trial creates NO enrolment — it is a visit, not a standing arrangement');
SELECT is((SELECT COUNT(*)::INT FROM attendance a JOIN students s ON s.id=a.student_id
            WHERE s.full_name='Trial Kid'), 0,
  'a trial writes NO attendance — the coach marks it on the day');
SELECT is((SELECT COUNT(*)::INT FROM lesson_sessions
            WHERE class_id='66666666-1111-0000-0000-000000000001'), 0,
  'and NO lesson_sessions row — add_unclaimed_student is no longer its second writer (§7.43 retired)');
SELECT is((SELECT assignment_status::text FROM students WHERE full_name='Trial Kid'),
  'unassigned', 'a trial child is UNASSIGNED — being expected once is not placement');

SELECT is(
  (SELECT b.category_id FROM trial_bookings b JOIN students s ON s.id=b.student_id
    WHERE s.full_name='Trial Kid'),
  (SELECT id FROM class_categories WHERE tenant_id='66666666-0000-0000-0000-000000000001'
     AND lower(trim(name))='default group'),
  'the booking SNAPSHOTS the class''s category');

SELECT throws_like(
  $$ SELECT book_trial('66666666-1111-0000-0000-000000000001',(SELECT tue FROM td),
       (SELECT id FROM students WHERE full_name='Trial Kid')) $$,
  '%runs on a saturday%tuesday%',
  'a Tuesday cannot be booked into a Saturday class');

SELECT lives_ok(
  $$ SELECT cancel_trial_booking((SELECT b.id FROM trial_bookings b
       JOIN students s ON s.id=b.student_id WHERE s.full_name='Trial Kid')) $$,
  'the admin can cancel a booking');
SELECT lives_ok(
  $$ SELECT book_trial('66666666-1111-0000-0000-000000000001',(SELECT sat1 FROM td),
       (SELECT id FROM students WHERE full_name='Trial Kid')) $$,
  'and the same slot can be RE-BOOKED — the unique index is partial');

SELECT throws_ok(
  $$ SELECT book_trial('66666666-1111-0000-0000-000000000001',(SELECT sat1 FROM td),
       (SELECT id FROM students WHERE full_name='Trial Kid')) $$,
  '23505', NULL, 'two live bookings for the same slot are refused');

SELECT throws_like(
  $$ SELECT book_trial('66666666-1111-0000-0000-000000000001',(SELECT sat2 FROM td),
       (SELECT id FROM students WHERE full_name='Ongoing Kid')) $$,
  '%already enrolled%',
  'a child with an ACTIVE enrolment cannot be booked for a trial');

UPDATE student_class_enrolments SET is_active = FALSE, unenrolled_at = app_now()
 WHERE student_id = (SELECT id FROM students WHERE full_name='Ongoing Kid');
SELECT lives_ok(
  $$ SELECT book_trial('66666666-1111-0000-0000-000000000001',(SELECT sat2 FROM td),
       (SELECT id FROM students WHERE full_name='Ongoing Kid')) $$,
  'a CLOSED enrolment does NOT block — a returning family can trial');

RESET ROLE;
INSERT INTO students (id, full_name, tenant_id)
VALUES ('66666666-2222-0000-0000-000000000001','B Kid','66666666-0000-0000-0000-000000000002');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"66000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT throws_like(
  $$ SELECT book_trial('66666666-1111-0000-0000-000000000001',(SELECT sat3 FROM td),
       '66666666-2222-0000-0000-000000000001') $$,
  '%another business%',
  'a child of ANOTHER business cannot be booked into this class');


SELECT is(
  (SELECT COUNT(*)::INT FROM pg_policies
    WHERE tablename='trial_rates' AND cmd IN ('UPDATE','DELETE')),
  0, 'trial_rates has no UPDATE or DELETE policy — effective-dated, insert-only');

SELECT lives_ok(
  $$ INSERT INTO trial_rates (tenant_id, category_id, rate, effective_from, created_by)
     VALUES ('66666666-0000-0000-0000-000000000001',
             (SELECT id FROM class_categories WHERE tenant_id='66666666-0000-0000-0000-000000000001'
                AND lower(trim(name))='default group'),
             25.00, '2026-01-01', '66000000-0000-0000-0000-0000000000a1') $$,
  'the owning admin can set a trial rate');

SELECT throws_like(
  $$ INSERT INTO trial_rates (tenant_id, category_id, rate, effective_from, created_by)
     VALUES ('66666666-0000-0000-0000-000000000001',
             (SELECT id FROM class_categories WHERE tenant_id='66666666-0000-0000-0000-000000000002'
                AND lower(trim(name))='default group'),
             25.00, '2026-01-01', '66000000-0000-0000-0000-0000000000a1') $$,
  '%another business%',
  'a rate scoped to ANOTHER business''s category is refused');

SELECT throws_ok(
  $$ INSERT INTO trial_rates (tenant_id, category_id, rate, effective_from, created_by)
     VALUES ('66666666-0000-0000-0000-000000000001',
             (SELECT id FROM class_categories WHERE tenant_id='66666666-0000-0000-0000-000000000001'
                AND lower(trim(name))='default group'),
             0, '2026-01-01', '66000000-0000-0000-0000-0000000000a1') $$,
  '23514', NULL, 'a $0 trial rate is refused by the DB');

INSERT INTO trial_rates (tenant_id, category_id, rate, effective_from, created_by)
VALUES ('66666666-0000-0000-0000-000000000001',
        (SELECT id FROM class_categories WHERE tenant_id='66666666-0000-0000-0000-000000000001'
           AND lower(trim(name))='default group'),
        40.00, '2026-06-01', '66000000-0000-0000-0000-0000000000a1');
SELECT is(
  trial_rate_on((SELECT id FROM class_categories WHERE tenant_id='66666666-0000-0000-0000-000000000001'
                   AND lower(trim(name))='default group'), '2026-03-01'::date),
  25.00::numeric, 'a lesson BEFORE the raise keeps the old rate');
SELECT is(
  trial_rate_on((SELECT id FROM class_categories WHERE tenant_id='66666666-0000-0000-0000-000000000001'
                   AND lower(trim(name))='default group'), '2026-08-01'::date),
  40.00::numeric, 'a lesson after it gets the new one');

SELECT is(
  trial_rate_on((SELECT id FROM class_categories WHERE tenant_id='66666666-0000-0000-0000-000000000001'
                   AND lower(trim(name))='default private'), '2026-08-01'::date),
  NULL::numeric, 'an unpriced category returns NULL, not 0');

SELECT throws_ok(
  $$ DELETE FROM class_categories WHERE tenant_id='66666666-0000-0000-0000-000000000001'
       AND lower(trim(name))='default group' $$,
  '23503', NULL,
  'a category with trial rates cannot be deleted (ON DELETE RESTRICT)');

SELECT is(
  (SELECT confdeltype FROM pg_constraint WHERE conname = 'classes_category_id_fkey'),
  'r'::"char",
  'classes.category_id is ON DELETE RESTRICT — a category with classes cannot be deleted');


SET LOCAL "request.jwt.claims" TO '{"sub":"66000000-0000-0000-0000-0000000000c1","role":"authenticated"}';
SELECT throws_ok(
  $$ INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by)
     VALUES ('66666666-0000-0000-0000-000000000001',
             (SELECT id FROM students WHERE full_name='Trial Kid'),
             '2026-08-01','paid_outside',30,'66000000-0000-0000-0000-0000000000c1') $$,
  '42501', NULL, 'a COACH cannot record a settlement');

SET LOCAL "request.jwt.claims" TO '{"sub":"66000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT lives_ok(
  $$ INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by)
     VALUES ('66666666-0000-0000-0000-000000000001',
             (SELECT id FROM students WHERE full_name='Trial Kid'),
             '2026-08-01','paid_outside',30,'66000000-0000-0000-0000-0000000000a1') $$,
  'the owning business admin CAN record a settlement');

RESET ROLE;
INSERT INTO students (id, full_name, tenant_id, assignment_status)
VALUES ('66000000-0000-0000-0000-00000000b0b1', 'Kid at B', '66666666-0000-0000-0000-000000000002', 'unassigned');
SET ROLE authenticated;
SELECT throws_ok(
  $$ INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by)
     VALUES ('66666666-0000-0000-0000-000000000001', '66000000-0000-0000-0000-00000000b0b1',
             '2026-08-01','paid_outside',30,'66000000-0000-0000-0000-0000000000a1') $$,
  '23514', 'that child has never been at this school', 'an admin cannot settle lessons of a child at another school');
SELECT throws_ok(
  $$ UPDATE student_settlements SET student_id = '66000000-0000-0000-0000-00000000b0b1'
      WHERE tenant_id = '66666666-0000-0000-0000-000000000001' $$,
  '23514', 'that child has never been at this school', 'nor point an existing settlement at one');

RESET ROLE;
ALTER TABLE students DISABLE TRIGGER USER;
UPDATE students SET tenant_id = '66666666-0000-0000-0000-000000000002' WHERE full_name = 'Trial Kid';
INSERT INTO lesson_sessions (id, class_id, session_date, status)
SELECT '66000000-0000-0000-0000-00000000e0e1', c.id, '2026-09-05', 'completed' FROM classes c
 WHERE c.tenant_id = '66666666-0000-0000-0000-000000000001' LIMIT 1;
ALTER TABLE attendance DISABLE TRIGGER USER;
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
SELECT '66000000-0000-0000-0000-00000000e0e1', id, 'present', '66000000-0000-0000-0000-0000000000a1' FROM students WHERE full_name = 'Trial Kid';
ALTER TABLE attendance ENABLE TRIGGER USER;
ALTER TABLE students ENABLE TRIGGER USER;
SET ROLE authenticated;
SELECT lives_ok(
  $$ INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by)
     SELECT '66666666-0000-0000-0000-000000000001', a.student_id, '2026-08-15', 'paid_outside', 30, '66000000-0000-0000-0000-0000000000a1'
       FROM (SELECT '66666666-0000-0000-0000-000000000001'::uuid) x, LATERAL (SELECT student_id FROM student_settlements WHERE tenant_id = x.uuid LIMIT 1) a $$,
  'a school can still settle the lessons it taught a child who has moved to another school');

ROLLBACK;
