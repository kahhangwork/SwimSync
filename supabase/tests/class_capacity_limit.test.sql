
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(30);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('ca900000-0000-0000-0000-000000000001','caplim','Capacity Limit','SWIM-CAP1');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','cb900000-0000-0000-0000-000000000001',
   'authenticated','authenticated','cap-admin@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Cap Admin","role":"tenant_admin","is_coach":true,"tenant_id":"ca900000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','cb900000-0000-0000-0000-000000000002',
   'authenticated','authenticated','cap-coach@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Cap Coach","role":"coach","tenant_id":"ca900000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','','');

INSERT INTO class_categories (id, tenant_id, name, default_capacity) VALUES
  ('ce900000-0000-0000-0000-000000000001','ca900000-0000-0000-0000-000000000001','Group', 2),
  ('ce900000-0000-0000-0000-000000000002','ca900000-0000-0000-0000-000000000001','Uncapped', NULL);

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id, capacity)
SELECT x.id, co.id, x.title,
       (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-09-19'::date)::int+1]::day_of_week,
       x.st::time, x.et::time, (SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 50.00, x.cat, x.cap
FROM coaches co JOIN profiles pr ON pr.id=co.profile_id
CROSS JOIN (VALUES
  ('cf900000-0000-0000-0000-000000000001'::uuid,'K','10:00','11:00','ce900000-0000-0000-0000-000000000001'::uuid, 3::smallint),
  ('cf900000-0000-0000-0000-000000000002'::uuid,'L','11:00','12:00','ce900000-0000-0000-0000-000000000001'::uuid, NULL::smallint),
  ('cf900000-0000-0000-0000-000000000003'::uuid,'U','12:00','13:00','ce900000-0000-0000-0000-000000000002'::uuid, NULL::smallint),
  ('cf900000-0000-0000-0000-000000000004'::uuid,'H','13:00','14:00','ce900000-0000-0000-0000-000000000001'::uuid, 10::smallint),
  ('cf900000-0000-0000-0000-000000000005'::uuid,'M','14:00','15:00','ce900000-0000-0000-0000-000000000001'::uuid, 3::smallint),
  ('cf900000-0000-0000-0000-000000000006'::uuid,'E','15:00','16:00','ce900000-0000-0000-0000-000000000001'::uuid, 3::smallint),
  ('cf900000-0000-0000-0000-000000000007'::uuid,'J','16:00','17:00','ce900000-0000-0000-0000-000000000001'::uuid, 3::smallint),
  ('cf900000-0000-0000-0000-000000000008'::uuid,'P','17:00','18:00','ce900000-0000-0000-0000-000000000001'::uuid, 2::smallint),
  ('cf900000-0000-0000-0000-000000000009'::uuid,'L2','18:00','19:00','ce900000-0000-0000-0000-000000000001'::uuid, 2::smallint)
  ) AS x(id,title,st,et,cat,cap)
WHERE pr.email='cap-coach@test.local';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, created_by)
SELECT ('55900000-0000-0000-0000-0000000000'||n)::uuid, 'Kid '||n, '2016-01-01', 'assigned',
       'ca900000-0000-0000-0000-000000000001','cb900000-0000-0000-0000-000000000001'
FROM (VALUES ('01'),('02'),('03'),('04'),('05'),('06'),('07'),('08'),('09'),
             ('0a'),('0b'),('0c'),('0d'),
             ('10'),('11'),('12'),('13'),
             ('20'),('21'),('22'),('23'),
             ('30'),('31'),('32'),('33'),('34'),
             ('40'),('41'),('42'),('43'),('50')) AS s(n);

INSERT INTO student_class_enrolments (student_id, class_id, is_active) VALUES
  ('55900000-0000-0000-0000-00000000000a','cf900000-0000-0000-0000-000000000004', true),
  ('55900000-0000-0000-0000-00000000000b','cf900000-0000-0000-0000-000000000004', true),
  ('55900000-0000-0000-0000-00000000000c','cf900000-0000-0000-0000-000000000004', true),
  ('55900000-0000-0000-0000-000000000042','cf900000-0000-0000-0000-000000000004', true),
  ('55900000-0000-0000-0000-000000000043','cf900000-0000-0000-0000-000000000004', true);

SELECT lives_ok(format($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at) VALUES
    ('55900000-0000-0000-0000-000000000001','cf900000-0000-0000-0000-000000000001', true, app_now()),
    ('55900000-0000-0000-0000-000000000002','cf900000-0000-0000-0000-000000000001', true, app_now()),
    ('55900000-0000-0000-0000-000000000003','cf900000-0000-0000-0000-000000000001', true, %L)
$$, ('2026-09-26'::date)::timestamptz), '1: three enrolments fill K (cap 3)');
SELECT throws_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active)
  VALUES ('55900000-0000-0000-0000-000000000004','cf900000-0000-0000-0000-000000000001', true) $$,
  'P0001', 'K is full (3 of 3) — free a place or raise the class''s maximum first',
  '2: the 4th enrolment into K is refused (3 of 3)');

SELECT lives_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active) VALUES
    ('55900000-0000-0000-0000-000000000005','cf900000-0000-0000-0000-000000000002', true),
    ('55900000-0000-0000-0000-000000000006','cf900000-0000-0000-0000-000000000002', true) $$,
  '3a: two enrolments fill L (inherits default 2)');
SELECT throws_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active)
  VALUES ('55900000-0000-0000-0000-000000000007','cf900000-0000-0000-0000-000000000002', true) $$,
  'P0001', 'L is full (2 of 2) — free a place or raise the class''s maximum first',
  '3b: the 3rd enrolment into L is refused — the category default applies');

SELECT lives_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active) VALUES
    ('55900000-0000-0000-0000-000000000001','cf900000-0000-0000-0000-000000000003', true),
    ('55900000-0000-0000-0000-000000000002','cf900000-0000-0000-0000-000000000003', true),
    ('55900000-0000-0000-0000-000000000003','cf900000-0000-0000-0000-000000000003', true),
    ('55900000-0000-0000-0000-000000000004','cf900000-0000-0000-0000-000000000003', true) $$,
  '4: four enrolments into U all live — NULL cap = unlimited');

SELECT lives_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at, unenrolled_at)
  VALUES ('55900000-0000-0000-0000-000000000008','cf900000-0000-0000-0000-000000000001', false, app_now(), app_now()) $$,
  '5: a closed enrolment into a full K lives — no seat taken');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"cb900000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT close_student_enrolment('55900000-0000-0000-0000-000000000001', false,
                               'cf900000-0000-0000-0000-000000000001');
RESET ROLE;
SELECT lives_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
  VALUES ('55900000-0000-0000-0000-000000000009','cf900000-0000-0000-0000-000000000001', true, app_now()) $$,
  '6: after closing one, a new enrolment into K lives — the seat freed');

SELECT throws_ok($$
  UPDATE student_class_enrolments SET is_active = true
   WHERE student_id='55900000-0000-0000-0000-000000000008'
     AND class_id='cf900000-0000-0000-0000-000000000001' $$,
  'P0001', 'K is full (3 of 3) — free a place or raise the class''s maximum first',
  '7: reactivating a closed enrolment into a full K is refused (UPDATE arm)');

SELECT throws_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active)
  VALUES ('55900000-0000-0000-0000-000000000002','cf900000-0000-0000-0000-000000000001', true) $$,
  '23505', NULL, '8: a duplicate active enrolment is refused by the unique index (not "full")');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"cb900000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT throws_ok(format($$ SELECT book_makeup('cf900000-0000-0000-0000-000000000001',%L,
                                       '55900000-0000-0000-0000-00000000000a') $$, '2026-10-03'::date),
  'P0001', NULL, '9: a make-up into K on a fully-covered date is refused (3 of 3)');
SELECT lives_ok(format($$ SELECT book_makeup('cf900000-0000-0000-0000-000000000001',%L,
                                      '55900000-0000-0000-0000-00000000000a') $$, '2026-09-19'::date),
  '10: a make-up into K on a date before a child''s span start lives (2 of 3, span not is_active)');

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
  VALUES ('55900000-0000-0000-0000-000000000050','cf900000-0000-0000-0000-000000000009', true, app_now());
SELECT book_makeup('cf900000-0000-0000-0000-000000000009', '2026-09-19'::date,'55900000-0000-0000-0000-00000000000b');
SELECT throws_ok(format($$ SELECT book_makeup('cf900000-0000-0000-0000-000000000009',%L,
                                       '55900000-0000-0000-0000-00000000000c') $$, '2026-09-19'::date),
  'P0001', NULL, '11: a 2nd make-up guest into L2 (1 enrolled + 1 guest) is refused (2 of 2)');

SELECT cancel_makeup_booking((SELECT id FROM makeup_bookings
   WHERE student_id='55900000-0000-0000-0000-00000000000b'
     AND class_id='cf900000-0000-0000-0000-000000000009'
     AND session_date='2026-09-19'::date AND cancelled_at IS NULL));
SELECT lives_ok(format($$ SELECT book_makeup('cf900000-0000-0000-0000-000000000009',%L,
                                      '55900000-0000-0000-0000-00000000000c') $$, '2026-09-19'::date),
  '12: after cancelling a guest, rebooking L2 lives — the seat freed');

SELECT throws_ok(format($$ SELECT book_makeup('cf900000-0000-0000-0000-000000000001',%L,
                                       '55900000-0000-0000-0000-00000000000a') $$, '2026-09-19'::date),
  'P0001', 'that child is already booked into that lesson',
  '13: a duplicate booking into a full lesson hears "already booked", not "full"');

SELECT throws_ok(format($$ SELECT book_trial('cf900000-0000-0000-0000-000000000009',%L,
                                      '55900000-0000-0000-0000-00000000000d') $$, '2026-09-19'::date),
  'P0001', NULL, '14: a trial into a full L2 is refused (2 of 2)');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"cb900000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT throws_ok(format($$ SELECT book_makeup('cf900000-0000-0000-0000-000000000003',%L,
                                       '55900000-0000-0000-0000-00000000000a') $$, '2026-09-19'::date),
  'P0001', 'only this business''s admin may book a make-up',
  '15a: a coach cannot book a make-up');
SELECT throws_ok(format($$ SELECT book_trial('cf900000-0000-0000-0000-000000000003',%L,
                                      '55900000-0000-0000-0000-00000000000d') $$, '2026-09-19'::date),
  'P0001', 'only this business''s admin may book a trial',
  '15b: a coach cannot book a trial');
SELECT throws_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active)
  VALUES ('55900000-0000-0000-0000-000000000007','cf900000-0000-0000-0000-000000000003', true) $$,
  '42501', NULL, '15c: a coach cannot INSERT an enrolment directly (RLS, admin-only)');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"cb900000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT throws_ok($$ SELECT add_unclaimed_student('cf900000-0000-0000-0000-000000000001','New Kid C','ongoing', p_gender => 'female') $$,
  'not permitted to add a student to this class',
  '16a: the class''s own coach is refused at the AUTH gate — the coach arm is closed, capacity never reached');
SET LOCAL "request.jwt.claims" TO '{"sub":"cb900000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_ok($$ SELECT add_unclaimed_student('cf900000-0000-0000-0000-000000000001','New Kid A','ongoing', p_gender => 'female') $$,
  'P0001', NULL, '16b: the admin cannot enrol into a full K (is full)');
RESET ROLE;

SELECT throws_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active) VALUES
    ('55900000-0000-0000-0000-000000000010','cf900000-0000-0000-0000-000000000005', true),
    ('55900000-0000-0000-0000-000000000011','cf900000-0000-0000-0000-000000000005', true),
    ('55900000-0000-0000-0000-000000000012','cf900000-0000-0000-0000-000000000005', true),
    ('55900000-0000-0000-0000-000000000013','cf900000-0000-0000-0000-000000000005', true) $$,
  'P0001', 'M is full (3 of 3) — free a place or raise the class''s maximum first',
  '17a: a single 4-row insert into a cap-3 class is refused (same-statement counting)');
SELECT lives_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active) VALUES
    ('55900000-0000-0000-0000-000000000010','cf900000-0000-0000-0000-000000000005', true),
    ('55900000-0000-0000-0000-000000000011','cf900000-0000-0000-0000-000000000005', true),
    ('55900000-0000-0000-0000-000000000012','cf900000-0000-0000-0000-000000000005', true) $$,
  '17b: a single statement of exactly 3 rows lives');

INSERT INTO student_class_enrolments (student_id, class_id, is_active) VALUES
  ('55900000-0000-0000-0000-000000000020','cf900000-0000-0000-0000-000000000006', true),
  ('55900000-0000-0000-0000-000000000021','cf900000-0000-0000-0000-000000000006', true),
  ('55900000-0000-0000-0000-000000000022','cf900000-0000-0000-0000-000000000006', true);
SELECT lives_ok($$ UPDATE classes SET capacity = 2 WHERE id='cf900000-0000-0000-0000-000000000006' $$,
  '18a: lowering E''s maximum below its roster is allowed (no trigger on capacity)');
SELECT throws_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active)
  VALUES ('55900000-0000-0000-0000-000000000023','cf900000-0000-0000-0000-000000000006', true) $$,
  'P0001', 'E is full (3 of 2) — free a place or raise the class''s maximum first',
  '18b: a new enrolment into the over-full E is refused (3 of 2)');
UPDATE classes SET capacity = 5 WHERE id='cf900000-0000-0000-0000-000000000006';
SELECT lives_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active)
  VALUES ('55900000-0000-0000-0000-000000000023','cf900000-0000-0000-0000-000000000006', true) $$,
  '18c: after raising E''s maximum, the enrolment lives — the always-available exit');

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at) VALUES
  ('55900000-0000-0000-0000-000000000030','cf900000-0000-0000-0000-000000000007', true, app_now() - INTERVAL '30 days'),
  ('55900000-0000-0000-0000-000000000031','cf900000-0000-0000-0000-000000000007', true, app_now() - INTERVAL '30 days'),
  ('55900000-0000-0000-0000-000000000032','cf900000-0000-0000-0000-000000000007', true, app_now() - INTERVAL '30 days');
UPDATE student_class_enrolments SET is_active = false, unenrolled_at = ('2026-09-19'::date)::timestamptz
  WHERE student_id='55900000-0000-0000-0000-000000000032' AND class_id='cf900000-0000-0000-0000-000000000007';
SELECT lives_ok(format($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
  VALUES ('55900000-0000-0000-0000-000000000033','cf900000-0000-0000-0000-000000000007', true, %L) $$, ('2026-09-26'::date)::timestamptz),
  '19a: with one closed, a new enrolment lives — the roster sees 2 active');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"cb900000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_ok(format($$ SELECT book_makeup('cf900000-0000-0000-0000-000000000007',%L,
                                       '55900000-0000-0000-0000-00000000000a') $$, '2026-09-19'::date),
  'P0001', NULL, '19b: a make-up on today+4 is refused (3 of 3) — the closed child still covers by span, JD does not');
RESET ROLE;

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
  VALUES ('55900000-0000-0000-0000-000000000040','cf900000-0000-0000-0000-000000000008', true, app_now());
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"cb900000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT book_makeup('cf900000-0000-0000-0000-000000000008', '2026-09-19'::date,'55900000-0000-0000-0000-000000000042');
RESET ROLE;
SELECT lives_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
  VALUES ('55900000-0000-0000-0000-000000000041','cf900000-0000-0000-0000-000000000008', true, app_now()) $$,
  '20a: a 2nd permanent enrolment into P lives — a future guest does not take a roster seat');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"cb900000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_ok(format($$ SELECT book_makeup('cf900000-0000-0000-0000-000000000008',%L,
                                       '55900000-0000-0000-0000-000000000043') $$, '2026-09-19'::date),
  'P0001', NULL, '20b: a further guest into P on today+4 is refused (3 of 2) — 2 roster spans + 1 guest');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
