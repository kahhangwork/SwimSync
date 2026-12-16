
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(32);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE TEMP TABLE w AS
SELECT
  '2026-09-12'::date AS d_in,
  '2026-04-25'::date AS d_old,
  '2026-09-19'::date AS d_future,
  '2026-09-13'::date AS d_wrongday,
  '2026-08-01'::date AS d_floor;
GRANT SELECT ON w TO PUBLIC;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('77777777-0000-0000-0000-000000000001','win-a','WINDOW Business A','SWIM-WINA'),
  ('77777777-0000-0000-0000-000000000002','win-b','WINDOW Business B','SWIM-WINB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','77100000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','win-admin-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"WINDOW Admin A","role":"tenant_admin","tenant_id":"77777777-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','77100000-0000-0000-0000-0000000000a2',
   'authenticated','authenticated','win-admin-b@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"WINDOW Admin B","role":"tenant_admin","tenant_id":"77777777-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','77100000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','win-coach-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"WINDOW Coach A","role":"coach","tenant_id":"77777777-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','77100000-0000-0000-0000-0000000000d1',
   'authenticated','authenticated','win-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"WINDOW Parent","role":"parent"}', app_now(), app_now(), '', '', '', '');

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

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id)
SELECT
  '77777777-1111-0000-0000-000000000001','77777777-0000-0000-0000-000000000001',
  (SELECT id FROM coaches WHERE profile_id='77100000-0000-0000-0000-0000000000c1'),
  'WINDOW Class A',
  (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
    )[EXTRACT(DOW FROM w.d_in)::int + 1]::day_of_week,
  '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = '77777777-0000-0000-0000-000000000001' AND lower(trim(l.name)) = 'default location'), 30,
  (SELECT id FROM class_categories
    WHERE tenant_id='77777777-0000-0000-0000-000000000001'
      AND lower(trim(name))='default group')
FROM w;

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('77500000-0000-0000-0000-000000000001','Window Kid','assigned','77777777-0000-0000-0000-000000000001'),
  ('77500000-0000-0000-0000-000000000002','Window Kid Two','assigned','77777777-0000-0000-0000-000000000001');
INSERT INTO student_class_enrolments (student_id, class_id, is_active) VALUES
  ('77500000-0000-0000-0000-000000000001','77777777-1111-0000-0000-000000000001', TRUE),
  ('77500000-0000-0000-0000-000000000002','77777777-1111-0000-0000-000000000001', TRUE);

INSERT INTO lesson_sessions (id, class_id, session_date)
SELECT '77400000-0000-0000-0000-00000000000a','77777777-1111-0000-0000-000000000001', w.d_old FROM w;
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('77400000-0000-0000-0000-00000000000a','77500000-0000-0000-0000-000000000001',
   'present','77100000-0000-0000-0000-0000000000c1');

CREATE TEMP TABLE win_baseline AS
  SELECT (SELECT COUNT(*)::INT FROM lesson_sessions
           WHERE class_id = '77777777-1111-0000-0000-000000000001') AS sessions;
GRANT SELECT ON win_baseline TO PUBLIC;



SELECT is(
  (SELECT session_window_start()),
  (SELECT d_floor FROM w),
  'session_window_start() is the 1st of last month in Singapore time');

SELECT ok(
  (SELECT session_window_start() < today_sg()),
  'the floor is strictly before today — a window that has collapsed would let nothing through');



SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"77100000-0000-0000-0000-0000000000c1","role":"authenticated"}';

SELECT throws_ok(
  $$ INSERT INTO lesson_sessions (class_id, session_date)
     SELECT '77777777-1111-0000-0000-000000000001', d_wrongday FROM w $$,
  'P0001',
  NULL,
  'a coach cannot create a session on a day the class does not run');

SELECT throws_ok(
  $$ INSERT INTO lesson_sessions (class_id, session_date)
     SELECT '77777777-1111-0000-0000-000000000001', d_old FROM w $$,
  'P0001',
  NULL,
  'a coach cannot create a session below the window floor');

SELECT throws_ok(
  $$ INSERT INTO lesson_sessions (class_id, session_date)
     SELECT '77777777-1111-0000-0000-000000000001', d_future FROM w $$,
  'P0001',
  NULL,
  'a coach cannot create a session for a lesson that has not happened yet');

SELECT is(
  (SELECT COUNT(*)::INT FROM lesson_sessions
    WHERE class_id = '77777777-1111-0000-0000-000000000001'),
  (SELECT sessions FROM win_baseline),
  'lesson_sessions did not grow across the three refusals');

SELECT lives_ok(
  $$ INSERT INTO lesson_sessions (id, class_id, session_date)
     SELECT '77400000-0000-0000-0000-00000000000b','77777777-1111-0000-0000-000000000001', d_in FROM w $$,
  'a coach CAN create a session on a real lesson date inside the window');



SELECT throws_ok(
  $$ INSERT INTO lesson_sessions (class_id, session_date, off_schedule_reason)
     SELECT '77777777-1111-0000-0000-000000000001', d_wrongday, 'I say so' FROM w $$,
  'P0001',
  NULL,
  'a coach cannot self-authorise an off-schedule lesson by supplying a reason');

SELECT throws_ok(
  $$ UPDATE lesson_sessions SET off_schedule_reason = 'retrofitted'
      WHERE id = '77400000-0000-0000-0000-00000000000b' $$,
  'P0001',
  NULL,
  'a coach cannot add a reason to an existing session');

SELECT is(
  (SELECT off_schedule_reason FROM lesson_sessions WHERE id='77400000-0000-0000-0000-00000000000b'),
  NULL,
  'and the column is still NULL — the refusal did not half-write');



RESET ROLE;
SET LOCAL ROLE service_role;
SELECT lives_ok(
  $$ INSERT INTO lesson_sessions (id, class_id, session_date)
     SELECT '77400000-0000-0000-0000-00000000000c','77777777-1111-0000-0000-000000000001', d_old - 7 FROM w $$,
  'service_role is exempt — the billing engine and fixtures construct the past the rule is about');

RESET ROLE;
SELECT lives_ok(
  $$ INSERT INTO lesson_sessions (id, class_id, session_date)
     SELECT '77400000-0000-0000-0000-00000000000d','77777777-1111-0000-0000-000000000001', d_old - 14 FROM w $$,
  'postgres is exempt — otherwise every pgTAP fixture would have to date itself against the wall clock (§7.33)');



SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"77100000-0000-0000-0000-0000000000c1","role":"authenticated"}';

SELECT throws_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     VALUES ('77400000-0000-0000-0000-00000000000a','77500000-0000-0000-0000-000000000002',
             'present','77100000-0000-0000-0000-0000000000c1') $$,
  'P0001',
  NULL,
  'a NEW attendance row on an out-of-window lesson is refused');

SELECT lives_ok(
  $$ UPDATE attendance SET status = 'absent'
      WHERE lesson_session_id = '77400000-0000-0000-0000-00000000000a'
        AND student_id = '77500000-0000-0000-0000-000000000001' $$,
  'an UPDATE of an existing row on an out-of-window lesson still works (credit-note flow)');

SELECT lives_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     VALUES ('77400000-0000-0000-0000-00000000000a','77500000-0000-0000-0000-000000000001',
             'present','77100000-0000-0000-0000-0000000000c1')
     ON CONFLICT (lesson_session_id, student_id)
     DO UPDATE SET status = EXCLUDED.status $$,
  'an ON CONFLICT DO UPDATE over an existing row is a correction, not a new charge');

SELECT throws_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     VALUES ('77400000-0000-0000-0000-00000000000a','77500000-0000-0000-0000-000000000001',
             'absent','77100000-0000-0000-0000-0000000000c1'),
            ('77400000-0000-0000-0000-00000000000a','77500000-0000-0000-0000-000000000002',
             'present','77100000-0000-0000-0000-0000000000c1')
     ON CONFLICT (lesson_session_id, student_id)
     DO UPDATE SET status = EXCLUDED.status $$,
  'P0001',
  NULL,
  'a mixed upsert (one existing, one new) on an out-of-window lesson is refused');

SELECT is(
  (SELECT status::TEXT FROM attendance
    WHERE lesson_session_id='77400000-0000-0000-0000-00000000000a'
      AND student_id='77500000-0000-0000-0000-000000000001'),
  'present',
  'and the existing row is UNCHANGED — the refusal rolled the whole statement back');



SELECT lives_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     VALUES ('77400000-0000-0000-0000-00000000000b','77500000-0000-0000-0000-000000000001',
             'present','77100000-0000-0000-0000-0000000000c1') $$,
  'a coach CAN mark a lesson inside the window');

SELECT is(
  (SELECT COUNT(*)::INT FROM attendance
    WHERE lesson_session_id='77400000-0000-0000-0000-00000000000a'),
  1,
  'the out-of-window lesson still has exactly the one row it started with');



SET LOCAL "request.jwt.claims" TO '{"sub":"77100000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT schedule_extra_lesson('77777777-1111-0000-0000-000000000001',
       (SELECT d_wrongday FROM w), 'parent says so') $$,
  'only this business''s admin may schedule an extra lesson',
  'a PARENT cannot schedule an extra lesson');

SET LOCAL "request.jwt.claims" TO '{"sub":"77100000-0000-0000-0000-0000000000c1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT schedule_extra_lesson('77777777-1111-0000-0000-000000000001',
       (SELECT d_wrongday FROM w), 'coach says so') $$,
  'only this business''s admin may schedule an extra lesson',
  'a COACH cannot schedule an extra lesson — arranging is the admin''s job');

SET LOCAL "request.jwt.claims" TO '{"sub":"77100000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT schedule_extra_lesson('77777777-1111-0000-0000-000000000001',
       (SELECT d_wrongday FROM w), 'other business') $$,
  'only this business''s admin may schedule an extra lesson',
  'the admin of ANOTHER business cannot schedule into this one''s class');

SELECT is(
  (SELECT COUNT(*)::INT FROM lesson_sessions
    WHERE class_id='77777777-1111-0000-0000-000000000001'
      AND session_date = (SELECT d_wrongday FROM w)),
  0,
  'and none of those three refusals created a session');

SET LOCAL "request.jwt.claims" TO '{"sub":"77100000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT schedule_extra_lesson('77777777-1111-0000-0000-000000000001',
       (SELECT d_wrongday FROM w), '   ') $$,
  'a reason is required — it is what tells the coach why this lesson exists',
  'a blank reason is refused — an unexplained lesson on the roster is a puzzle for the coach');

SELECT throws_ok(
  $$ SELECT schedule_extra_lesson('77777777-1111-0000-0000-000000000001',
       (SELECT d_old FROM w), 'too late') $$,
  'P0001',
  NULL,
  'the admin cannot add a lesson into a month that has already been billed');

SELECT lives_ok(
  $$ SELECT schedule_extra_lesson('77777777-1111-0000-0000-000000000001',
       (SELECT d_wrongday FROM w), 'Makeup for the public holiday') $$,
  'the admin CAN schedule a lesson on a day the class does not normally run');

SELECT lives_ok(
  $$ SELECT schedule_extra_lesson('77777777-1111-0000-0000-000000000001',
       (SELECT d_future FROM w), 'Makeup, arranged ahead') $$,
  'the admin CAN schedule a FUTURE lesson — a makeup is arranged, like a trial booking');



SELECT lives_ok(
  $$ SELECT schedule_extra_lesson('77777777-1111-0000-0000-000000000001',
       (SELECT d_wrongday FROM w), 'Makeup for the public holiday') $$,
  'scheduling the same extra lesson twice is a no-op, not an error');

SELECT is(
  (SELECT COUNT(*)::INT FROM lesson_sessions
    WHERE class_id='77777777-1111-0000-0000-000000000001'
      AND session_date = (SELECT d_wrongday FROM w)),
  1,
  'and there is exactly ONE session for that date — a duplicate would double-bill the whole class (§7.7)');



SELECT is(
  (SELECT off_schedule_reason FROM lesson_sessions
    WHERE class_id='77777777-1111-0000-0000-000000000001'
      AND session_date = (SELECT d_wrongday FROM w)),
  'Makeup for the public holiday',
  'the reason is recorded on the session, so the coach is told why it exists');

SET LOCAL "request.jwt.claims" TO '{"sub":"77100000-0000-0000-0000-0000000000c1","role":"authenticated"}';
SELECT lives_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     SELECT ls.id, '77500000-0000-0000-0000-000000000001','present','77100000-0000-0000-0000-0000000000c1'
       FROM lesson_sessions ls, w
      WHERE ls.class_id='77777777-1111-0000-0000-000000000001'
        AND ls.session_date = w.d_wrongday $$,
  'the COACH can mark the admin''s off-schedule lesson — the weekday rule does not bind attendance');

SELECT * FROM finish();
ROLLBACK;
