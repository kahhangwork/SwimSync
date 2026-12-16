
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(13);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE TEMP TABLE rg AS
SELECT
  '2026-08-01'::date AS d_floor,
  '2026-08-08'::date AS d_past,
  '2026-09-22'::date AS d_future;
GRANT SELECT ON rg TO PUBLIC;

INSERT INTO tenants (id, slug, display_name, join_code, created_at) VALUES
  ('7b777777-0000-0000-0000-000000000001','rgx','RGX Business','SWIM-RGXA', app_now());

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','7b100000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','rgx-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"RGX Admin","role":"tenant_admin","tenant_id":"7b777777-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','7b100000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','rgx-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"RGX Coach","role":"coach","tenant_id":"7b777777-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', '');

INSERT INTO class_categories (tenant_id, name)
SELECT '7b777777-0000-0000-0000-000000000001', 'Default Group'
 WHERE NOT EXISTS (
   SELECT 1 FROM class_categories c
    WHERE c.tenant_id = '7b777777-0000-0000-0000-000000000001'
      AND lower(trim(c.name)) = 'default group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id)
SELECT
  ids.id, '7b777777-0000-0000-0000-000000000001',
  (SELECT id FROM coaches WHERE profile_id='7b100000-0000-0000-0000-0000000000c1'),
  ids.title,
  (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
    )[EXTRACT(DOW FROM rg.d_past)::int + 1]::day_of_week,
  '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = '7b777777-0000-0000-0000-000000000001' AND lower(trim(l.name)) = 'default location'), 30,
  (SELECT id FROM class_categories
    WHERE tenant_id='7b777777-0000-0000-0000-000000000001'
      AND lower(trim(name))='default group')
FROM rg, (VALUES
  ('7b777777-1111-0000-0000-00000000000e'::UUID,'RGX Clean Class'),
  ('7b777777-1111-0000-0000-000000000001'::UUID,'RGX Enrolled Class'),
  ('7b777777-1111-0000-0000-000000000004'::UUID,'RGX Booked Class')
) AS ids(id, title);

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('7b500000-0000-0000-0000-000000000001','RGX Enrolled Kid','assigned','7b777777-0000-0000-0000-000000000001'),
  ('7b500000-0000-0000-0000-000000000004','RGX Trial Kid','unassigned','7b777777-0000-0000-0000-000000000001');

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, unenrolled_at, is_active)
SELECT '7b500000-0000-0000-0000-000000000001','7b777777-1111-0000-0000-000000000001',
       (d_past - 60)::TIMESTAMPTZ, NULL::TIMESTAMPTZ, TRUE FROM rg;

INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by)
SELECT '7b777777-0000-0000-0000-000000000001','7b500000-0000-0000-0000-000000000004',
       '7b777777-1111-0000-0000-000000000004', d_future,
       (SELECT id FROM class_categories
         WHERE tenant_id='7b777777-0000-0000-0000-000000000001'
           AND lower(trim(name))='default group'),
       '7b100000-0000-0000-0000-0000000000a1'
FROM rg;

CREATE TEMP TABLE rg_baseline AS
  SELECT (SELECT COUNT(*)::INT FROM classes
           WHERE tenant_id = '7b777777-0000-0000-0000-000000000001'
             AND is_active = FALSE) AS inactive;
GRANT SELECT ON rg_baseline TO PUBLIC;


SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"7b100000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT throws_ok(
  $$ UPDATE classes SET is_active = false, deactivated_at = app_now()
      WHERE id = '7b777777-1111-0000-0000-000000000001' $$,
  'P0001',
  NULL,
  'a raw UPDATE with the date cannot retire a class that still has children on its roster');

SELECT ok(
  (SELECT is_active FROM classes WHERE id='7b777777-1111-0000-0000-000000000001'),
  'and the class stayed active — a BEFORE trigger that raises wrote nothing');

SELECT throws_ok(
  $$ UPDATE classes SET is_active = false, deactivated_at = app_now()
      WHERE id = '7b777777-1111-0000-0000-000000000004' $$,
  'P0001',
  NULL,
  'a raw UPDATE cannot retire a class holding a future guest booking either');

SELECT ok(
  (SELECT is_active FROM classes WHERE id='7b777777-1111-0000-0000-000000000004'),
  'and it stayed active too');

SELECT lives_ok(
  $$ UPDATE classes SET title = 'RGX Enrolled Class (renamed)'
      WHERE id = '7b777777-1111-0000-0000-000000000001' $$,
  'renaming an obstructed but still-active class is fine — the guard is retirement-only');

SELECT lives_ok(
  $$ UPDATE classes SET is_active = false, deactivated_at = app_now()
      WHERE id = '7b777777-1111-0000-0000-00000000000e' $$,
  'a raw retire of an EMPTY class succeeds — the guard blocks unsafe retires, not all of them');

SELECT ok(
  (SELECT NOT is_active AND deactivated_at IS NOT NULL
     FROM classes WHERE id='7b777777-1111-0000-0000-00000000000e'),
  'and it is inactive WITH a date, satisfying the CHECK');

RESET ROLE;
CREATE TEMP TABLE rg_stamp AS
  SELECT deactivated_at AS at FROM classes WHERE id='7b777777-1111-0000-0000-00000000000e';
GRANT SELECT ON rg_stamp TO PUBLIC;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"7b100000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT throws_ok(
  $$ UPDATE classes SET deactivated_at = app_now() + interval '1 day'
      WHERE id = '7b777777-1111-0000-0000-00000000000e' $$,
  'P0001',
  NULL,
  'a raw UPDATE cannot move the retirement date of an already-retired class');

SELECT is(
  (SELECT deactivated_at FROM classes WHERE id='7b777777-1111-0000-0000-00000000000e'),
  (SELECT at FROM rg_stamp),
  'and the date did not move — the engine''s expectation window is unchanged');

SELECT lives_ok(
  $$ UPDATE classes SET is_active = true, deactivated_at = NULL
      WHERE id = '7b777777-1111-0000-0000-00000000000e' $$,
  'a raw reactivation is not blocked — the guard is one-directional (true->false only)');

RESET ROLE;
SET LOCAL "request.jwt.claims" TO '';
SELECT lives_ok(
  $$ UPDATE classes SET is_active = false, deactivated_at = app_now()
      WHERE id = '7b777777-1111-0000-0000-000000000001' $$,
  'a no-user (superuser/service_role) context is exempt — auth.uid() is the trust boundary');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"7b100000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT lives_ok(
  $$ UPDATE classes SET is_active = true, deactivated_at = NULL
      WHERE id = '7b777777-1111-0000-0000-000000000001' $$,
  'reactivating an obstructed inactive class is not blocked — the exit stays open');

SELECT * FROM finish();
ROLLBACK;
