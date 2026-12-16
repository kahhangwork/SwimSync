
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(7);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE TEMP TABLE _t AS SELECT
  '2026-09-15'::date AS d,
  lower(trim(to_char('2026-09-15'::date, 'FMDay')))::day_of_week AS dow;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('da000000-0000-0000-0000-0000000000a1','hg','Holiday Guard','SWIM-HGD');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','db000000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','hg-admin@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"HG Admin","role":"tenant_admin","is_coach":true,"tenant_id":"da000000-0000-0000-0000-0000000000a1"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','db000000-0000-0000-0000-0000000000a2',
   'authenticated','authenticated','hg-coach@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"HG Coach","role":"coach","is_coach":true,"tenant_id":"da000000-0000-0000-0000-0000000000a1"}',
   app_now(), app_now(), '','','','');

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('de000000-0000-0000-0000-0000000000a1','da000000-0000-0000-0000-0000000000a1','G');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT 'df000000-0000-0000-0000-0000000000a1', co.id, 'C', (SELECT dow FROM _t),
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 50.00, 'de000000-0000-0000-0000-0000000000a1'
FROM coaches co JOIN profiles pr ON pr.id=co.profile_id WHERE pr.email='hg-coach@test.local';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, created_by)
VALUES ('55000000-0000-0000-0000-0000000000a1','HG Kid','2018-05-05','assigned',
        'da000000-0000-0000-0000-0000000000a1','db000000-0000-0000-0000-0000000000a1');
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
SELECT '55000000-0000-0000-0000-0000000000a1','df000000-0000-0000-0000-0000000000a1', true, (SELECT d FROM _t);

INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time)
SELECT '12000000-0000-0000-0000-0000000000a1','df000000-0000-0000-0000-0000000000a1',(SELECT d FROM _t),'10:00','11:00';

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('12000000-0000-0000-0000-0000000000a1','55000000-0000-0000-0000-0000000000a1','present',
        'db000000-0000-0000-0000-0000000000a2');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"db000000-0000-0000-0000-0000000000a2","role":"authenticated"}';

SELECT throws_ok($$
  UPDATE attendance SET status='holiday'
  WHERE lesson_session_id='12000000-0000-0000-0000-0000000000a1'
    AND student_id='55000000-0000-0000-0000-0000000000a1' $$,
  '42501', NULL, 'a coach cannot SET a holiday');

SET LOCAL "request.jwt.claims" TO '{"sub":"db000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT lives_ok($$
  UPDATE attendance SET status='holiday'
  WHERE lesson_session_id='12000000-0000-0000-0000-0000000000a1'
    AND student_id='55000000-0000-0000-0000-0000000000a1' $$,
  'a tenant admin CAN set a holiday');

SELECT is((SELECT status::text FROM attendance
            WHERE lesson_session_id='12000000-0000-0000-0000-0000000000a1'
              AND student_id='55000000-0000-0000-0000-0000000000a1'),
  'holiday', 'the row is now holiday');

SET LOCAL "request.jwt.claims" TO '{"sub":"db000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT throws_ok($$
  UPDATE attendance SET status='present'
  WHERE lesson_session_id='12000000-0000-0000-0000-0000000000a1'
    AND student_id='55000000-0000-0000-0000-0000000000a1' $$,
  '42501', NULL, 'a coach cannot CLEAR a holiday (would re-bill the class)');
SELECT throws_ok($$
  DELETE FROM attendance
  WHERE lesson_session_id='12000000-0000-0000-0000-0000000000a1'
    AND student_id='55000000-0000-0000-0000-0000000000a1' $$,
  '42501', NULL, 'a coach cannot DELETE a holiday row');

SET LOCAL "request.jwt.claims" TO '{"sub":"db000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT lives_ok($$
  UPDATE attendance SET status='present'
  WHERE lesson_session_id='12000000-0000-0000-0000-0000000000a1'
    AND student_id='55000000-0000-0000-0000-0000000000a1' $$,
  'a tenant admin CAN clear a holiday');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
