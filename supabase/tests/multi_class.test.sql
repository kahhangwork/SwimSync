
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(21);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');


INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('ea000000-0000-0000-0000-00000000000a','mc-a','Multi Class Swim','SWIM-MCLA');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','ed000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','mc-admin@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"MC Admin","role":"tenant_admin","tenant_id":"ea000000-0000-0000-0000-00000000000a"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','ed000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','mc-coach-x@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"MC Coach X","role":"coach","tenant_id":"ea000000-0000-0000-0000-00000000000a"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','ed000000-0000-0000-0000-000000000003',
   'authenticated','authenticated','mc-coach-y@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"MC Coach Y","role":"coach","tenant_id":"ea000000-0000-0000-0000-00000000000a"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','ed000000-0000-0000-0000-000000000004',
   'authenticated','authenticated','mc-parent@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"MC Parent","role":"parent"}',
   app_now(), app_now(), '','','','');

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'ea000000-0000-0000-0000-00000000000a'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'mc-parent@test.local';

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('ec000000-0000-0000-0000-000000000001','ea000000-0000-0000-0000-00000000000a','MC Group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id, is_active)
SELECT 'ef000000-0000-0000-0000-000000000001', co.id, 'MC Sat', 'saturday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 40.00, 'ec000000-0000-0000-0000-000000000001', TRUE
FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
WHERE pr.email = 'mc-coach-x@test.local';

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id, is_active)
SELECT 'ef000000-0000-0000-0000-000000000002', co.id, 'MC Sun', 'sunday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 40.00, 'ec000000-0000-0000-0000-000000000001', TRUE
FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
WHERE pr.email = 'mc-coach-x@test.local';

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id, is_active)
SELECT 'ef000000-0000-0000-0000-000000000003', co.id, 'MC Wed', 'wednesday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 40.00, 'ec000000-0000-0000-0000-000000000001', TRUE
FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
WHERE pr.email = 'mc-coach-y@test.local';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, created_by) VALUES
  ('e5000000-0000-0000-0000-000000000001','MC Kid Two','2016-01-01','assigned',
   'ea000000-0000-0000-0000-00000000000a','ed000000-0000-0000-0000-000000000001'),
  ('e5000000-0000-0000-0000-000000000002','MC Kid One','2016-02-02','assigned',
   'ea000000-0000-0000-0000-00000000000a','ed000000-0000-0000-0000-000000000001');

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, s.sid FROM (VALUES
  ('e5000000-0000-0000-0000-000000000001'::uuid),
  ('e5000000-0000-0000-0000-000000000002'::uuid)) AS s(sid),
  parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'mc-parent@test.local';

INSERT INTO student_class_enrolments (student_id, class_id) VALUES
  ('e5000000-0000-0000-0000-000000000001','ef000000-0000-0000-0000-000000000001'),
  ('e5000000-0000-0000-0000-000000000001','ef000000-0000-0000-0000-000000000002'),
  ('e5000000-0000-0000-0000-000000000002','ef000000-0000-0000-0000-000000000001');

SELECT throws_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id)
  VALUES ('e5000000-0000-0000-0000-000000000002','ef000000-0000-0000-0000-000000000001')
$$, '23505', NULL, 're-enrolling a child in their own class hits the unique index, not the schedule clash (§7.126)');



SELECT throws_ok($$
  UPDATE classes SET day_of_week = 'saturday'
   WHERE id = 'ef000000-0000-0000-0000-000000000002'
$$, 'P0001', NULL, 'moving a class onto a time an enrolled child already has is refused');

SELECT lives_ok($$
  UPDATE classes SET title = 'MC Sun renamed'
   WHERE id = 'ef000000-0000-0000-0000-000000000002'
$$, 'a non-schedule edit to the same class is untouched by the clash trigger');



SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ed000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT throws_ok($$
  SELECT book_makeup('ef000000-0000-0000-0000-000000000003',
                     '2026-09-23'::date,
                     'e5000000-0000-0000-0000-000000000001', NULL)
$$, 'P0001', NULL,
   'a child in two classes must have their home class named');

SELECT throws_ok($$
  SELECT book_makeup('ef000000-0000-0000-0000-000000000003',
                     '2026-09-23'::date,
                     'e5000000-0000-0000-0000-000000000001',
                     'ef000000-0000-0000-0000-000000000003')
$$, 'P0001', NULL,
   'the named home class must be one the child is actually in');

SELECT throws_ok($$
  SELECT book_makeup('ef000000-0000-0000-0000-000000000002',
                     '2026-09-27'::date,
                     'e5000000-0000-0000-0000-000000000001',
                     'ef000000-0000-0000-0000-000000000001')
$$, 'P0001', NULL,
   '⚠ a make-up cannot be booked into ANY class the child is already in');

SELECT lives_ok($$
  SELECT book_makeup('ef000000-0000-0000-0000-000000000003',
                     '2026-09-23'::date,
                     'e5000000-0000-0000-0000-000000000001',
                     'ef000000-0000-0000-0000-000000000001')
$$, 'a make-up into a class the child is NOT in, with the home class named, works');

SELECT is(
  (SELECT home_class_id FROM makeup_bookings
    WHERE student_id = 'e5000000-0000-0000-0000-000000000001'
      AND cancelled_at IS NULL),
  'ef000000-0000-0000-0000-000000000001'::uuid,
  '⚠ the booking snapshots the NAMED home class — it prices the invoice line');

SELECT lives_ok($$
  SELECT book_makeup('ef000000-0000-0000-0000-000000000003',
                     '2026-09-23'::date,
                     'e5000000-0000-0000-0000-000000000002', NULL)
$$, 'a child with ONE class still needs no home-class argument');

RESET ROLE;



SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ed000000-0000-0000-0000-000000000003","role":"authenticated"}';

RESET ROLE;
INSERT INTO student_class_enrolments (student_id, class_id)
VALUES ('e5000000-0000-0000-0000-000000000001','ef000000-0000-0000-0000-000000000003');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ed000000-0000-0000-0000-000000000003","role":"authenticated"}';
SELECT throws_ok($$
  SELECT close_student_enrolment('e5000000-0000-0000-0000-000000000001', FALSE,
                                 'ef000000-0000-0000-0000-000000000001')
$$, 'P0001', NULL,
   '⚠ a coach who teaches the child CANNOT close their enrolment in another coach''s class');

SELECT throws_ok($$
  SELECT close_student_enrolment('e5000000-0000-0000-0000-000000000001', FALSE,
                                 'ef000000-0000-0000-0000-000000000003')
$$, 'P0001', 'not permitted to change this student''s enrolment',
   'a coach CANNOT close an enrolment in their own class either');

SELECT throws_ok($$
  SELECT close_student_enrolment('e5000000-0000-0000-0000-000000000001', TRUE, NULL)
$$, 'P0001', 'not permitted to change this student',
   'and CANNOT set the child inactive, which would close every class');

RESET ROLE;
INSERT INTO coaches (profile_id, tenant_id)
VALUES ('ed000000-0000-0000-0000-000000000001','ea000000-0000-0000-0000-00000000000a');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id, is_active)
SELECT 'ef000000-0000-0000-0000-000000000004', co.id, 'MC Owner Fri', 'friday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 40.00, 'ec000000-0000-0000-0000-000000000001', TRUE
FROM coaches co WHERE co.profile_id = 'ed000000-0000-0000-0000-000000000001';
INSERT INTO student_class_enrolments (student_id, class_id)
VALUES ('e5000000-0000-0000-0000-000000000001','ef000000-0000-0000-0000-000000000004');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ed000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT lives_ok($$
  SELECT close_student_enrolment('e5000000-0000-0000-0000-000000000001', FALSE,
                                 'ef000000-0000-0000-0000-000000000004')
$$, 'a private coach who runs the school still can, in the class they teach');
SELECT lives_ok($$
  SELECT close_student_enrolment('e5000000-0000-0000-0000-000000000001', FALSE,
                                 'ef000000-0000-0000-0000-000000000003')
$$, 'an admin CAN close an enrolment in a coach''s class');

SELECT throws_ok($$
  SELECT close_student_enrolment('e5000000-0000-0000-0000-000000000001', FALSE, NULL)
$$, 'P0001', 'name the class to remove them from — a child may be in more than one',
   'close_student_enrolment refuses a NULL class — no "all of them"');

RESET ROLE;

SELECT is(
  (SELECT count(*)::int FROM student_class_enrolments
    WHERE student_id = 'e5000000-0000-0000-0000-000000000001' AND is_active),
  2, 'closing one class leaves the child''s other enrolments alone');

SELECT is(
  (SELECT assignment_status::text FROM students
    WHERE id = 'e5000000-0000-0000-0000-000000000001'),
  'assigned',
  'a child dropped from one of several classes is still ASSIGNED');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ed000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT lives_ok($$
  SELECT close_student_enrolment('e5000000-0000-0000-0000-000000000001', FALSE,
                                 'ef000000-0000-0000-0000-000000000001')
$$, 'the admin closes the second-to-last class');

SELECT lives_ok($$
  SELECT close_student_enrolment('e5000000-0000-0000-0000-000000000001', FALSE,
                                 'ef000000-0000-0000-0000-000000000002')
$$, 'the admin closes the last class');

RESET ROLE;

SELECT is(
  (SELECT assignment_status::text FROM students
    WHERE id = 'e5000000-0000-0000-0000-000000000001'),
  'unassigned',
  'only when the LAST class goes does the child become unassigned');

SELECT * FROM finish();
ROLLBACK;
