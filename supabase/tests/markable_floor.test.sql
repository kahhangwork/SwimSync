
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(19);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE TEMP TABLE f AS
SELECT
  '2026-08-01'::date AS d_cal,
  '2026-06'::text    AS m_seal_a,
  '2026-07-01'::date AS d_floor_a,
  '2026-07-15'::date AS d_reopen,
  '2026-07-16'::date AS d_extra,
  '2026-05-06'::date AS d_below,
  '2026-08'::text    AS m_seal_d,
  '2026-03-15'::date AS d_created_b;
GRANT SELECT ON f TO PUBLIC;


INSERT INTO tenants (id, slug, display_name, join_code, created_at) VALUES
  ('78777777-0000-0000-0000-00000000000a','floor-a','FLOOR Business A','SWIM-FLRA', app_now()),
  ('78777777-0000-0000-0000-00000000000b','floor-b','FLOOR Business B','SWIM-FLRB',
     (SELECT d_created_b FROM f)),
  ('78777777-0000-0000-0000-00000000000c','floor-c','FLOOR Business C','SWIM-FLRC', app_now()),
  ('78777777-0000-0000-0000-00000000000d','floor-d','FLOOR Business D','SWIM-FLRD', app_now());

INSERT INTO billing_periods (tenant_id, billing_month)
SELECT '78777777-0000-0000-0000-00000000000a', m_seal_a FROM f;
INSERT INTO billing_periods (tenant_id, billing_month)
SELECT '78777777-0000-0000-0000-00000000000d', m_seal_d FROM f;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','78100000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','floor-admin-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"FLOOR Admin A","role":"tenant_admin","tenant_id":"78777777-0000-0000-0000-00000000000a"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','78100000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','floor-coach-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"FLOOR Coach A","role":"coach","tenant_id":"78777777-0000-0000-0000-00000000000a"}', app_now(), app_now(), '', '', '', '');

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE t.id = '78777777-0000-0000-0000-00000000000a'
   AND NOT EXISTS (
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
  ids.id, '78777777-0000-0000-0000-00000000000a',
  (SELECT id FROM coaches WHERE profile_id='78100000-0000-0000-0000-0000000000c1'),
  ids.title,
  (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
    )[EXTRACT(DOW FROM f.d_reopen)::int + 1]::day_of_week,
  '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = '78777777-0000-0000-0000-00000000000a' AND lower(trim(l.name)) = 'default location'), 30,
  (SELECT id FROM class_categories
    WHERE tenant_id='78777777-0000-0000-0000-00000000000a'
      AND lower(trim(name))='default group')
FROM f, (VALUES
  ('78777777-1111-0000-0000-00000000000a'::UUID,'FLOOR Home Class'),
  ('78777777-1111-0000-0000-00000000000b'::UUID,'FLOOR Host Class')
) AS ids(id, title);

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('78500000-0000-0000-0000-000000000001','Floor Kid','assigned','78777777-0000-0000-0000-00000000000a'),
  ('78500000-0000-0000-0000-000000000002','Floor Makeup Kid','assigned','78777777-0000-0000-0000-00000000000a'),
  ('78500000-0000-0000-0000-000000000003','Floor Trial Kid','unassigned','78777777-0000-0000-0000-00000000000a');

INSERT INTO student_class_enrolments (student_id, class_id, is_active) VALUES
  ('78500000-0000-0000-0000-000000000001','78777777-1111-0000-0000-00000000000a', TRUE),
  ('78500000-0000-0000-0000-000000000002','78777777-1111-0000-0000-00000000000a', TRUE);

CREATE TEMP TABLE f_baseline AS
  SELECT (SELECT COUNT(*)::INT FROM lesson_sessions
           WHERE class_id IN ('78777777-1111-0000-0000-00000000000a',
                              '78777777-1111-0000-0000-00000000000b')) AS sessions;
GRANT SELECT ON f_baseline TO PUBLIC;



SELECT is(
  (SELECT markable_floor('78777777-0000-0000-0000-00000000000a')),
  (SELECT d_floor_a FROM f),
  'a business that sealed 3 months ago may mark back to the month AFTER that seal');

SELECT ok(
  (SELECT markable_floor('78777777-0000-0000-0000-00000000000a') < '2026-08-01'::date),
  'and that floor is EARLIER than the calendar rule — this is the deadlock fix');



SELECT is(
  (SELECT markable_floor('78777777-0000-0000-0000-00000000000b')),
  (SELECT d_created_b FROM f),
  'a business that has NEVER billed may mark back to the day it was created');

SELECT is(
  (SELECT markable_floor('78777777-0000-0000-0000-00000000000c')),
  (SELECT '2026-08-01'::date),
  'a business created today keeps the calendar floor — LEAST, not the fallback');

SELECT isnt(
  (SELECT markable_floor('78777777-0000-0000-0000-00000000000c')),
  (SELECT d_floor_a FROM f),
  'one business''s seal does not move another business''s floor');

SELECT is(
  (SELECT markable_floor('78777777-0000-0000-0000-00000000000d')),
  (SELECT '2026-08-01'::date),
  'a seal for LAST month leaves the floor exactly where it was — no behaviour change');



SELECT is(
  (SELECT markable_floor(NULL)),
  (SELECT '2026-08-01'::date),
  'markable_floor(NULL) is the calendar floor — fails open, not closed');



SELECT is(
  (SELECT COUNT(*)::INT FROM tenants t
    WHERE markable_floor(t.id) > '2026-08-01'::date),
  0,
  'NO tenant gets a floor later than the calendar rule — the window can only ever widen');



SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"78100000-0000-0000-0000-0000000000c1","role":"authenticated"}';

SELECT lives_ok(
  $$ INSERT INTO lesson_sessions (id, class_id, session_date)
     SELECT '78400000-0000-0000-0000-00000000000a','78777777-1111-0000-0000-00000000000a', d_reopen FROM f $$,
  'a coach CAN create a session below the calendar floor when the month is not sealed');

SELECT lives_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     VALUES ('78400000-0000-0000-0000-00000000000a','78500000-0000-0000-0000-000000000001',
             'present','78100000-0000-0000-0000-0000000000c1') $$,
  'a coach CAN mark attendance on that reopened lesson');

SELECT throws_ok(
  $$ INSERT INTO lesson_sessions (class_id, session_date)
     SELECT '78777777-1111-0000-0000-00000000000a', d_below FROM f $$,
  'P0001',
  NULL,
  'a coach still cannot create a session below the business''s own floor');

SELECT is(
  (SELECT COUNT(*)::INT FROM lesson_sessions
    WHERE class_id IN ('78777777-1111-0000-0000-00000000000a',
                       '78777777-1111-0000-0000-00000000000b')),
  (SELECT sessions + 1 FROM f_baseline),
  'exactly the one accepted session was written — the refusal wrote nothing');



SET LOCAL "request.jwt.claims" TO '{"sub":"78100000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT book_trial('78777777-1111-0000-0000-00000000000a',
                       (SELECT d_below FROM f),
                       '78500000-0000-0000-0000-000000000003') $$,
  'P0001',
  NULL,
  'book_trial now refuses a booking below the floor — it had no floor at all before');

SELECT lives_ok(
  $$ SELECT book_trial('78777777-1111-0000-0000-00000000000a',
                       (SELECT d_reopen FROM f),
                       '78500000-0000-0000-0000-000000000003') $$,
  'book_trial still accepts a booking above the floor');

SELECT throws_ok(
  $$ SELECT schedule_extra_lesson('78777777-1111-0000-0000-00000000000a',
                                  (SELECT d_below FROM f), 'pool closed') $$,
  'P0001',
  NULL,
  'schedule_extra_lesson refuses a date below the floor');

SELECT lives_ok(
  $$ SELECT schedule_extra_lesson('78777777-1111-0000-0000-00000000000a',
                                  (SELECT d_extra FROM f), 'pool closed') $$,
  'schedule_extra_lesson accepts a reopened date the calendar rule would have refused');

SELECT throws_ok(
  $$ SELECT book_makeup('78777777-1111-0000-0000-00000000000b',
                        (SELECT d_below FROM f),
                        '78500000-0000-0000-0000-000000000002') $$,
  'P0001',
  NULL,
  'book_makeup refuses a booking below the floor');

SELECT lives_ok(
  $$ SELECT book_makeup('78777777-1111-0000-0000-00000000000b',
                        (SELECT d_reopen FROM f),
                        '78500000-0000-0000-0000-000000000002') $$,
  'book_makeup accepts a reopened date the calendar rule would have refused');


SELECT * FROM finish();
ROLLBACK;
