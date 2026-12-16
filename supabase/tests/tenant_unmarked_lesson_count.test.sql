
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(14);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('ba000000-0000-0000-0000-000000000001','ulc','Unmarked LC','SWIM-ULC1'),
  ('ba000000-0000-0000-0000-000000000002','ulc2','Unmarked LC 2','SWIM-ULC2');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','bb000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','ulc-admin@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}','{"full_name":"ULC Admin","role":"tenant_admin","is_coach":true,"tenant_id":"ba000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','bb000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','ulc-coach@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}','{"full_name":"ULC Coach","role":"coach","tenant_id":"ba000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','bb000000-0000-0000-0000-000000000003',
   'authenticated','authenticated','ulc-plat@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}','{"full_name":"ULC Plat","role":"platform_admin"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','bb000000-0000-0000-0000-000000000004',
   'authenticated','authenticated','ulc-stranger@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}','{"full_name":"ULC Stranger","role":"parent"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','bb000000-0000-0000-0000-000000000005',
   'authenticated','authenticated','ulc-admin2@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}','{"full_name":"ULC Admin2","role":"tenant_admin","tenant_id":"ba000000-0000-0000-0000-000000000002"}',
   app_now(), app_now(), '','','','');

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('be000000-0000-0000-0000-000000000001','ba000000-0000-0000-0000-000000000001','G');

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, created_by)
SELECT ('55b00000-0000-0000-0000-0000000000'||n)::uuid, 'ULC '||n, '2016-01-01','assigned',
       'ba000000-0000-0000-0000-000000000001','bb000000-0000-0000-0000-000000000001'
FROM (VALUES ('01'),('02'),('03'),('04'),('05'),('06'),('07'),('08'),('09'),('10')) s(n);


INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'bf000000-0000-0000-0000-000000000001', co.id,'C1',
       (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-09-01'::date)::int+1]::day_of_week,
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'),50.00,'be000000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id=co.profile_id WHERE pr.email='ulc-coach@test.local';
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at, unenrolled_at)
VALUES ('55b00000-0000-0000-0000-000000000001','bf000000-0000-0000-0000-000000000001', false, ('2026-09-01'::date)::timestamptz, ('2026-09-01'::date)::timestamptz);
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(tenant_unmarked_lesson_count('ba000000-0000-0000-0000-000000000001'), 1,
  '1: a past lesson nobody touched counts (unmarked)');
RESET ROLE;

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'bf000000-0000-0000-0000-000000000002', co.id,'C2',
       (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-09-01'::date)::int+1]::day_of_week,
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'),50.00,'be000000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id=co.profile_id WHERE pr.email='ulc-coach@test.local';
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at, unenrolled_at) VALUES
  ('55b00000-0000-0000-0000-000000000002','bf000000-0000-0000-0000-000000000002', false, ('2026-09-01'::date)::timestamptz, ('2026-09-01'::date)::timestamptz),
  ('55b00000-0000-0000-0000-000000000003','bf000000-0000-0000-0000-000000000002', false, ('2026-09-01'::date)::timestamptz, ('2026-09-01'::date)::timestamptz);
INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time)
VALUES ('e5b00000-0000-0000-0000-000000000002','bf000000-0000-0000-0000-000000000002', '2026-09-01'::date,'10:00','11:00');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('e5b00000-0000-0000-0000-000000000002','55b00000-0000-0000-0000-000000000002','present','bb000000-0000-0000-0000-000000000001');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(tenant_unmarked_lesson_count('ba000000-0000-0000-0000-000000000001'), 2,
  '2: a partial lesson (1 of 2 marked) counts');
RESET ROLE;

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'bf000000-0000-0000-0000-000000000003', co.id,'C3',
       (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-09-01'::date)::int+1]::day_of_week,
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'),50.00,'be000000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id=co.profile_id WHERE pr.email='ulc-coach@test.local';
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at, unenrolled_at)
VALUES ('55b00000-0000-0000-0000-000000000004','bf000000-0000-0000-0000-000000000003', false, ('2026-09-01'::date)::timestamptz, ('2026-09-01'::date)::timestamptz);
INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time)
VALUES ('e5b00000-0000-0000-0000-000000000003','bf000000-0000-0000-0000-000000000003', '2026-09-01'::date,'10:00','11:00');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('e5b00000-0000-0000-0000-000000000003','55b00000-0000-0000-0000-000000000004','present','bb000000-0000-0000-0000-000000000001');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(tenant_unmarked_lesson_count('ba000000-0000-0000-0000-000000000001'), 2,
  '3: a fully-marked lesson does not count');
RESET ROLE;

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'bf000000-0000-0000-0000-000000000004', co.id,'C4',
       (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-09-01'::date)::int+1]::day_of_week,
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'),50.00,'be000000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id=co.profile_id WHERE pr.email='ulc-coach@test.local';
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at, unenrolled_at)
VALUES ('55b00000-0000-0000-0000-000000000005','bf000000-0000-0000-0000-000000000004', false, ('2026-09-01'::date)::timestamptz, ('2026-09-01'::date)::timestamptz);
INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time)
VALUES ('e5b00000-0000-0000-0000-000000000004','bf000000-0000-0000-0000-000000000004', '2026-09-01'::date,'10:00','11:00');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('e5b00000-0000-0000-0000-000000000004','55b00000-0000-0000-0000-000000000005','holiday','bb000000-0000-0000-0000-000000000001');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(tenant_unmarked_lesson_count('ba000000-0000-0000-0000-000000000001'), 2,
  '4: a fully-voided (holiday) lesson does not count');
RESET ROLE;

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'bf000000-0000-0000-0000-000000000005', co.id,'C5',
       (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-09-01'::date)::int+1]::day_of_week,
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'),50.00,'be000000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id=co.profile_id WHERE pr.email='ulc-coach@test.local';
INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by)
VALUES ('ba000000-0000-0000-0000-000000000001','55b00000-0000-0000-0000-000000000006','bf000000-0000-0000-0000-000000000005', '2026-09-01'::date,'be000000-0000-0000-0000-000000000001','bb000000-0000-0000-0000-000000000001');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(tenant_unmarked_lesson_count('ba000000-0000-0000-0000-000000000001'), 3,
  '5: a guest-only lesson (trial, no enrolments) counts');
RESET ROLE;

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'bf000000-0000-0000-0000-000000000006', co.id,'C6',
       (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-09-15'::date)::int+1]::day_of_week,
       '10:00','23:59',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'),50.00,'be000000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id=co.profile_id WHERE pr.email='ulc-coach@test.local';
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at, unenrolled_at)
VALUES ('55b00000-0000-0000-0000-000000000007','bf000000-0000-0000-0000-000000000006', true, '2026-09-15'::date::timestamptz, '2026-09-15'::date::timestamptz);
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(tenant_unmarked_lesson_count('ba000000-0000-0000-0000-000000000001'), 3,
  '6: today''s lesson (end 23:59, not ended) is upcoming, not counted');
RESET ROLE;

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'bf000000-0000-0000-0000-000000000007', co.id,'C7',
       (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-06-12'::date)::int+1]::day_of_week,
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'),50.00,'be000000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id=co.profile_id WHERE pr.email='ulc-coach@test.local';
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at, unenrolled_at)
VALUES ('55b00000-0000-0000-0000-000000000008','bf000000-0000-0000-0000-000000000007', false, ('2026-06-12'::date)::timestamptz, ('2026-06-12'::date)::timestamptz);
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(tenant_unmarked_lesson_count('ba000000-0000-0000-0000-000000000001'), 3,
  '7: a lesson before the markable floor does not count');
RESET ROLE;

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'bf000000-0000-0000-0000-000000000008', co.id,'C8',
       (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-09-01'::date)::int+1]::day_of_week,
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'),50.00,'be000000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id=co.profile_id WHERE pr.email='ulc-coach@test.local';
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at, unenrolled_at)
VALUES ('55b00000-0000-0000-0000-000000000009','bf000000-0000-0000-0000-000000000008', false, ('2026-09-01'::date)::timestamptz, ('2026-09-01'::date)::timestamptz);
SET LOCAL "request.jwt.claims" TO '';
UPDATE classes SET is_active=false, deactivated_at=('2026-08-29'::date)::timestamptz
  WHERE id='bf000000-0000-0000-0000-000000000008';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(tenant_unmarked_lesson_count('ba000000-0000-0000-0000-000000000001'), 3,
  '8: a retired class''s pattern date after retirement (no session) is skipped');
RESET ROLE;

INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time)
VALUES ('e5b00000-0000-0000-0000-000000000008','bf000000-0000-0000-0000-000000000008', '2026-09-01'::date,'10:00','11:00');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(tenant_unmarked_lesson_count('ba000000-0000-0000-0000-000000000001'), 4,
  '9: a retired class''s post-retirement date WITH a session row counts');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000004","role":"authenticated"}';
SELECT throws_ok($$ SELECT tenant_unmarked_lesson_count('ba000000-0000-0000-0000-000000000001') $$,
  '42501', NULL, '10: a stranger is refused');
SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000005","role":"authenticated"}';
SELECT throws_ok($$ SELECT tenant_unmarked_lesson_count('ba000000-0000-0000-0000-000000000001') $$,
  '42501', NULL, '11: another tenant''s admin is refused');
SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT throws_ok($$ SELECT tenant_unmarked_lesson_count('ba000000-0000-0000-0000-000000000001') $$,
  '42501', NULL, '12: a coach (not tenant admin) is refused');
SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000003","role":"authenticated"}';
SELECT is(tenant_unmarked_lesson_count('ba000000-0000-0000-0000-000000000001'), 4,
  '13: a platform admin is allowed and sees the same count');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
