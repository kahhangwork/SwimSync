
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(25);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('44444444-0000-0000-0000-000000000001','pov-a','POV A School','SWIM-POVA'),
  ('44444444-0000-0000-0000-000000000002','pov-b','POV B Private','SWIM-POVB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','44000000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','pov-adminA@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"POV Admin A","role":"tenant_admin","tenant_id":"44444444-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','44000000-0000-0000-0000-0000000000a2',
   'authenticated','authenticated','pov-coachA@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"POV Coach A","role":"coach","tenant_id":"44444444-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','44000000-0000-0000-0000-0000000000b2',
   'authenticated','authenticated','pov-coachB@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"POV Coach B","role":"coach","tenant_id":"44444444-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','44000000-0000-0000-0000-0000000000a3',
   'authenticated','authenticated','pov-parentA@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"POV Parent A","role":"parent"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','44000000-0000-0000-0000-0000000000d9',
   'authenticated','authenticated','pov-stranded@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"POV Stranded","role":"parent"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','44000000-0000-0000-0000-0000000000f1',
   'authenticated','authenticated','pov-platform@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"POV Platform","role":"platform_admin"}', app_now(), app_now(), '', '', '', '');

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

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '44000000-0000-0000-0000-00000000a5c1', c.id, 'POV Class A', 'saturday','10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 25,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id
           AND lower(trim(cc.name)) = 'default group')
FROM coaches c WHERE c.profile_id = '44000000-0000-0000-0000-0000000000a2';

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '44000000-0000-0000-0000-00000000a5c2', c.id, 'POV Class B', 'sunday','10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 30,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id
           AND lower(trim(cc.name)) = 'default group')
FROM coaches c WHERE c.profile_id = '44000000-0000-0000-0000-0000000000b2';

INSERT INTO students (id, tenant_id, full_name, date_of_birth, gender, created_by)
VALUES ('44000000-0000-0000-0000-00000000a5a1','44444444-0000-0000-0000-000000000001',
        'POV Kid A','2018-05-05','male','44000000-0000-0000-0000-0000000000a3');

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '44000000-0000-0000-0000-00000000a5a1' FROM parents p
WHERE p.profile_id = '44000000-0000-0000-0000-0000000000a3';

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '44444444-0000-0000-0000-000000000001' FROM parents p
WHERE p.profile_id = '44000000-0000-0000-0000-0000000000a3';

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
VALUES ('44000000-0000-0000-0000-00000000a5a1','44000000-0000-0000-0000-00000000a5c1', TRUE, app_now() - INTERVAL '60 days');

INSERT INTO lesson_sessions (id, class_id, session_date, status)
VALUES ('44000000-0000-0000-0000-00000000a5e1','44000000-0000-0000-0000-00000000a5c1',
        '2026-09-01'::date, 'completed');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('44000000-0000-0000-0000-00000000a5e1','44000000-0000-0000-0000-00000000a5a1',
        'present','44000000-0000-0000-0000-0000000000a2');

INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from)
SELECT c.id, 30, 60, '2000-01-01' FROM coaches c
WHERE c.profile_id = '44000000-0000-0000-0000-0000000000a2';

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('44444444-0000-0000-0000-000000000003','pov-c','POV C Solo','SWIM-POVC');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES ('00000000-0000-0000-0000-000000000000','44000000-0000-0000-0000-0000000000c9',
  'authenticated','authenticated','pov-solo@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
  '{"full_name":"POV Solo","role":"tenant_admin","tenant_id":"44444444-0000-0000-0000-000000000003"}', app_now(), app_now(), '', '', '', '');
INSERT INTO coaches (profile_id, tenant_id)
VALUES ('44000000-0000-0000-0000-0000000000c9','44444444-0000-0000-0000-000000000003');

SET LOCAL ROLE authenticated;

SET LOCAL "request.jwt.claims" TO '{"sub":"44000000-0000-0000-0000-0000000000a3","role":"authenticated"}';
SELECT is((SELECT COUNT(*)::INT FROM platform_tenant_overview()), 0,
  'a parent gets ZERO rows from platform_tenant_overview');
SELECT is((SELECT COUNT(*)::INT FROM platform_stranded_parents()), 0,
  'a parent gets ZERO rows from platform_stranded_parents');

SET LOCAL "request.jwt.claims" TO '{"sub":"44000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT is((SELECT COUNT(*)::INT FROM platform_tenant_overview()), 0,
  'a coach gets ZERO rows');

SET LOCAL "request.jwt.claims" TO '{"sub":"44000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT is((SELECT COUNT(*)::INT FROM platform_tenant_overview()), 0,
  'a TENANT ADMIN gets zero rows — including their own tenant');
SELECT is((SELECT COUNT(*)::INT FROM platform_stranded_parents()), 0,
  'a tenant admin gets zero stranded parents');

SET LOCAL "request.jwt.claims" TO '{"sub":"44000000-0000-0000-0000-0000000000f1","role":"authenticated"}';
SELECT ok((SELECT COUNT(*) FROM platform_tenant_overview()) >= 2,
  'the platform admin sees at least both seeded tenants');

SELECT is(
  (SELECT active_students FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000001'), 1,
  'tenant A reports its own single student');
SELECT is(
  (SELECT active_students FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000002'), 0,
  'tenant B reports ZERO students — not A''s');
SELECT is(
  (SELECT active_classes FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000002'), 1,
  'tenant B reports its own class');
SELECT is(
  (SELECT coaches FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000001'), 1,
  'tenant A reports one coach, not both tenants'' coaches');

SELECT is(
  (SELECT last_attendance_date FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000002'), NULL::date,
  'a tenant that has never marked attendance reports NULL, not a date');
SELECT isnt(
  (SELECT last_attendance_date FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000001'), NULL::date,
  'a tenant WITH attendance reports a real date (so the NULL above means something)');

SELECT is(
  (SELECT sessions_this_month FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000001'), 1,
  'tenant A reports its one session this month');
SELECT is(
  (SELECT sessions_fully_marked FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000001'), 1,
  'that session counts as fully marked — its only active enrolment has a row');
SELECT is(
  (SELECT sessions_this_month FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000002'), 0,
  'tenant B reports no sessions — its lessons were never recorded');

SELECT is(
  (SELECT staff_without_rate FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000001'), 0,
  'tenant A''s coach has a rate, so nothing is flagged');
SELECT is(
  (SELECT staff_without_rate FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000002'), 1,
  'tenant B''s STAFF coach has none — payroll would silently pay them nothing');

SELECT is(
  (SELECT staff_without_rate FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000003'), 0,
  'A PRIVATE COACH WITH NO RATE IS NOT FLAGGED — that state is correct (§7.13)');
SELECT is(
  (SELECT coaches FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000003'), 1,
  'they are still counted as a coach — only the RATE warning is suppressed');

SELECT is(
  (SELECT shape FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000003'), 'private coach',
  'one coach who is also the admin reads as a private coach');
SELECT is(
  (SELECT shape FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000002'), 'school',
  'a coach who is NOT the admin reads as a school, whatever tenants.kind says');

SELECT is(
  (SELECT last_month_billing FROM platform_tenant_overview()
     WHERE tenant_id = '44444444-0000-0000-0000-000000000001'), 'never run',
  'a month never generated reads "never run", not "open"');

SELECT ok(
  EXISTS (SELECT 1 FROM platform_stranded_parents()
            WHERE email = 'pov-stranded@test.local'),
  'a parent with no business at all is surfaced');
SELECT ok(
  NOT EXISTS (SELECT 1 FROM platform_stranded_parents()
                WHERE email = 'pov-parentA@test.local'),
  'a parent who HAS joined a business is not listed as stranded');

SELECT * FROM finish();
ROLLBACK;
