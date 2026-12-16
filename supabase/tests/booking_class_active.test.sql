
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(15);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE TEMP TABLE bca AS
SELECT
  '2026-09-22'::date AS d_future,
  '2026-09-29'::date AS d_future2;
GRANT SELECT ON bca TO PUBLIC;

INSERT INTO tenants (id, slug, display_name, join_code, created_at) VALUES
  ('7a777777-0000-0000-0000-000000000001','bca','BCA Business','SWIM-BCAA', app_now());

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','7a100000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','bca-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"BCA Admin","role":"tenant_admin","tenant_id":"7a777777-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','7a100000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','bca-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"BCA Coach","role":"coach","tenant_id":"7a777777-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', '');

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE t.id = '7a777777-0000-0000-0000-000000000001'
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
  ids.id, '7a777777-0000-0000-0000-000000000001',
  (SELECT id FROM coaches WHERE profile_id='7a100000-0000-0000-0000-0000000000c1'),
  ids.title,
  (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
    )[EXTRACT(DOW FROM bca.d_future)::int + 1]::day_of_week,
  '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = '7a777777-0000-0000-0000-000000000001' AND lower(trim(l.name)) = 'default location'), 30,
  (SELECT id FROM class_categories
    WHERE tenant_id='7a777777-0000-0000-0000-000000000001'
      AND lower(trim(name))='default group')
FROM bca, (VALUES
  ('7a777777-1111-0000-0000-000000000001'::UUID,'BCA Trial Target Class'),
  ('7a777777-1111-0000-0000-000000000002'::UUID,'BCA Extra Lesson Class'),
  ('7a777777-1111-0000-0000-000000000003'::UUID,'BCA Constraint Class')
) AS ids(id, title);

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('7a500000-0000-0000-0000-000000000001','BCA Trial Kid','unassigned','7a777777-0000-0000-0000-000000000001');

CREATE TEMP TABLE bca_baseline AS
  SELECT (SELECT COUNT(*)::INT FROM trial_bookings
           WHERE tenant_id = '7a777777-0000-0000-0000-000000000001')  AS trials,
         (SELECT COUNT(*)::INT FROM lesson_sessions
           WHERE class_id  = '7a777777-1111-0000-0000-000000000002')  AS extras;
GRANT SELECT ON bca_baseline TO PUBLIC;


SELECT ok(
  (SELECT d_future FROM bca) >= markable_floor('7a777777-0000-0000-0000-000000000001'),
  'the subject date is ABOVE the markable floor — so the floor refusal can never be what fires');

SELECT is(
  (SELECT day_of_week::text FROM classes WHERE id='7a777777-1111-0000-0000-000000000001'),
  (SELECT (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
            )[EXTRACT(DOW FROM d_future)::int + 1] FROM bca),
  'the subject date IS the class''s weekday — so the weekday refusal can never be what fires');


SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"7a100000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT deactivate_class('7a777777-1111-0000-0000-000000000001');
     SELECT deactivate_class('7a777777-1111-0000-0000-000000000002'); $$,
  'the two empty subjects retire through deactivate_class() — the fixture uses the product path, not a raw UPDATE');


SELECT throws_ok(
  $$ SELECT book_trial('7a777777-1111-0000-0000-000000000001',
                       (SELECT d_future FROM bca),
                       '7a500000-0000-0000-0000-000000000001') $$,
  'P0001',
  'BCA Trial Target Class is no longer running',
  'book_trial() refuses a RETIRED host class — a guest booked there is unmarkable AND blocking');

SELECT is(
  (SELECT COUNT(*)::INT FROM trial_bookings
    WHERE tenant_id = '7a777777-0000-0000-0000-000000000001'),
  (SELECT trials FROM bca_baseline),
  'and wrote nothing — a gate that raises after writing is not a gate');

SELECT lives_ok(
  $$ SELECT reactivate_class('7a777777-1111-0000-0000-000000000001');
     SELECT book_trial('7a777777-1111-0000-0000-000000000001',
                       (SELECT d_future2 FROM bca),
                       '7a500000-0000-0000-0000-000000000001'); $$,
  'the same call one week later succeeds once the class is running again — so is_active was the only thing refusing');


SELECT throws_ok(
  $$ SELECT schedule_extra_lesson('7a777777-1111-0000-0000-000000000002',
                                  (SELECT d_future FROM bca),
                                  'pool closed, moved') $$,
  'P0001',
  'BCA Extra Lesson Class is no longer running',
  'schedule_extra_lesson() refuses a RETIRED class — otherwise it creates a blocking lesson no coach screen renders');

SELECT is(
  (SELECT COUNT(*)::INT FROM lesson_sessions
    WHERE class_id = '7a777777-1111-0000-0000-000000000002'),
  (SELECT extras FROM bca_baseline),
  'and wrote no lesson_session');

SELECT lives_ok(
  $$ SELECT reactivate_class('7a777777-1111-0000-0000-000000000002');
     SELECT schedule_extra_lesson('7a777777-1111-0000-0000-000000000002',
                                  (SELECT d_future FROM bca),
                                  'pool closed, moved'); $$,
  'the SAME call succeeds once the class is running again — so is_active was the only thing refusing');


SELECT throws_ok(
  $$ UPDATE classes SET is_active = false
      WHERE id = '7a777777-1111-0000-0000-000000000003' $$,
  '23514',
  NULL,
  'a raw UPDATE with NO date is refused by the CHECK constraint (the retirement refusals themselves are pinned in class_retirement_guard.test.sql)');

SELECT ok(
  (SELECT is_active FROM classes WHERE id='7a777777-1111-0000-0000-000000000003'),
  'and the class is untouched');

SELECT lives_ok(
  $$ SELECT deactivate_class('7a777777-1111-0000-0000-000000000003') $$,
  'deactivate_class() still retires it — the constraint bounds the SHAPE, it does not forbid retiring');

SELECT ok(
  (SELECT NOT is_active AND deactivated_at IS NOT NULL
     FROM classes WHERE id='7a777777-1111-0000-0000-000000000003'),
  'and the row satisfies the constraint: inactive WITH a date');

SELECT lives_ok(
  $$ SELECT reactivate_class('7a777777-1111-0000-0000-000000000003') $$,
  'reactivate_class() is still the exit — it clears is_active and deactivated_at together');


SELECT * FROM finish();
ROLLBACK;
