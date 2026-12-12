-- pgTAP: a class's weekday locks once it has a lesson recorded
-- (20261212000200, BACKLOG Wave 10 #12).
--
-- day_of_week is not effective-dated: expected lesson dates are projected from
-- the CURRENT weekday across the whole open window, so Sun → Sat on a class
-- with marked Sundays makes every open-window Saturday "expected and unmarked"
-- (month blocked, no override) and assert_class_runs_on then refuses edits to
-- the real Sunday marks. The guard is a trigger on classes, so set_class_terms
-- and a bare PostgREST UPDATE both inherit it. It binds app requests (a JWT
-- subject); operator SQL and driver fixtures (no JWT) are untouched.

BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(10);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('88888888-0000-0000-0000-000000000012','wkday','Weekday Swim','SWIM-WKDY');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','79100000-0000-0000-0000-000000000001',
   'authenticated','authenticated','wk-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Terms Admin","role":"tenant_admin","tenant_id":"88888888-0000-0000-0000-000000000012"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','79100000-0000-0000-0000-000000000002',
   'authenticated','authenticated','wk-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Terms Coach","role":"coach","tenant_id":"88888888-0000-0000-0000-000000000012"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','79100000-0000-0000-0000-000000000003',
   'authenticated','authenticated','wk-coach-b@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Terms Coach B","role":"coach","tenant_id":"88888888-0000-0000-0000-000000000012"}', app_now(), app_now(), '', '', '', '');

-- A coach at a DIFFERENT business, for the cross-tenant check.
INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('88888888-0000-0000-0000-000000000013','wkother','WkOther Swim','SWIM-WKOT');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','79100000-0000-0000-0000-000000000004',
   'authenticated','authenticated','wk-other-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Other Coach","role":"coach","tenant_id":"88888888-0000-0000-0000-000000000013"}', app_now(), app_now(), '', '', '', '');

-- classes.category_id is NOT NULL (20260725000400). A test creates its own
-- tenants inside this transaction, so they have none of the categories the
-- migration backfilled onto pre-existing ones — give every tenant a Default
-- Group to hang classes off. Idempotent, and deliberately tenant-agnostic so
-- this block is identical in every fixture.
INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM class_categories c
    WHERE c.tenant_id = t.id AND lower(trim(c.name)) = 'default group');

-- classes.location_id is NOT NULL since the location contract migration
-- (20260824000200). Give every tenant one location to hang classes off,
-- tenant-agnostic and idempotent (mirrors the Default Group category block).
INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, tenant_id, category_id)
SELECT '67100000-0000-0000-0000-000000000001', c.id, 'Weekday Test', 'monday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 30, '88888888-0000-0000-0000-000000000012',
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id
           AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id='79100000-0000-0000-0000-000000000002';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79100000-0000-0000-0000-000000000001","role":"authenticated"}';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79100000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 2. Before any lesson: a typo fix on the weekday still works.
SELECT lives_ok($$ SELECT set_class_terms('67100000-0000-0000-0000-000000000001','Weekday Test','tuesday','10:00','11:00','Pool', 30, (SELECT id FROM coaches WHERE profile_id='79100000-0000-0000-0000-000000000002')) $$,
  'with no lesson recorded, the weekday can still be corrected');
SELECT is((SELECT day_of_week::text FROM classes WHERE id = '67100000-0000-0000-0000-000000000001'), 'tuesday',
  'and the change landed');

-- A lesson is recorded on the Tuesday.
RESET ROLE;
INSERT INTO lesson_sessions (class_id, session_date, start_time, end_time, status)
VALUES ('67100000-0000-0000-0000-000000000001', DATE '2026-09-15', '10:00', '11:00', 'completed');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79100000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 4. Through the admin RPC: refused, with the way out named.
SELECT throws_like($$ SELECT set_class_terms('67100000-0000-0000-0000-000000000001','Weekday Test','saturday','10:00','11:00','Pool', 30, (SELECT id FROM coaches WHERE profile_id='79100000-0000-0000-0000-000000000002')) $$,
  '%create a new class%',
  'once a lesson is recorded, set_class_terms cannot move the weekday');
-- 5. Through a bare PostgREST UPDATE: refused too (classes_write allows it).
SELECT throws_like($$ UPDATE classes SET day_of_week = 'saturday' WHERE id = '67100000-0000-0000-0000-000000000001' $$,
  '%create a new class%',
  'a direct UPDATE of day_of_week is refused as well');
SELECT is((SELECT day_of_week::text FROM classes WHERE id = '67100000-0000-0000-0000-000000000001'), 'tuesday',
  'the weekday did not move');

-- 7. The time and the price stay editable — billing never reads the time.
SELECT lives_ok($$ SELECT set_class_terms('67100000-0000-0000-0000-000000000001','Weekday Test','tuesday','11:00','12:00','Pool', 35, (SELECT id FROM coaches WHERE profile_id='79100000-0000-0000-0000-000000000002')) $$,
  'a time and price edit on the same weekday is still allowed');

-- 8. Operator SQL (no JWT subject) is not an app edit — fixtures rely on it.
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT lives_ok($$ UPDATE classes SET day_of_week = 'wednesday' WHERE id = '67100000-0000-0000-0000-000000000001' $$,
  'SQL with no signed-in user (operator, driver fixture) is not blocked');

-- 9. A cancelled lesson is still a recorded lesson.
UPDATE lesson_sessions SET status = 'cancelled', cancelled_at = app_now(), cancellation_reason = 'Pool closed', session_date = DATE '2026-09-16' WHERE class_id = '67100000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_like($$ SELECT set_class_terms('67100000-0000-0000-0000-000000000001','Weekday Test','thursday','10:00','11:00','Pool', 30, (SELECT id FROM coaches WHERE profile_id='79100000-0000-0000-0000-000000000002')) $$,
  '%create a new class%',
  'a class whose only lesson was cancelled is locked too');

-- 10. The trigger sees every lesson, not only the ones the caller can SELECT
-- (20261212000300, SECURITY DEFINER). Today anyone with classes_write also
-- passes sessions_select, so this is simulated: a RESTRICTIVE policy, created
-- and rolled back inside this transaction, hides every lesson from
-- `authenticated`. Under an invoker-rights trigger the EXISTS then finds
-- nothing and the weekday moves.
RESET ROLE;
CREATE POLICY _hide_all_sessions ON lesson_sessions AS RESTRICTIVE
  FOR SELECT TO authenticated USING (false);
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_like($$ UPDATE classes SET day_of_week = 'friday' WHERE id = '67100000-0000-0000-0000-000000000001' $$,
  '%create a new class%',
  'the lock holds even when the caller cannot see the class''s lessons');

SELECT * FROM finish();
ROLLBACK;
