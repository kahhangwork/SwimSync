
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(41);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('ca000000-0000-0000-0000-000000000001','coadmin-school','Coadmin Test School','SWIM-CADM'),
  ('cb000000-0000-0000-0000-000000000001','coadmin-other','Coadmin Other School','SWIM-CADX');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','ca000000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','coadmin-owner@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Owner Olivia","role":"tenant_admin","tenant_id":"ca000000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','ca000000-0000-0000-0000-0000000000a2',
   'authenticated','authenticated','coadmin-pure@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Pure Percy","role":"tenant_admin","tenant_id":"ca000000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','ca000000-0000-0000-0000-0000000000a3',
   'authenticated','authenticated','coadmin-coachadmin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Coachadmin Cora","role":"tenant_admin","tenant_id":"ca000000-0000-0000-0000-000000000001","is_coach":true}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','cb000000-0000-0000-0000-0000000000b1',
   'authenticated','authenticated','coadmin-other-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Other Otto","role":"tenant_admin","tenant_id":"cb000000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','ca000000-0000-0000-0000-0000000000d1',
   'authenticated','authenticated','coadmin-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','ca000000-0000-0000-0000-0000000000e1',
   'authenticated','authenticated','coadmin-platform@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Platform Pat","role":"platform_admin"}', app_now(), app_now(), '', '', '', '');


SELECT is(
  (SELECT COUNT(*) FROM profiles WHERE id = 'ca000000-0000-0000-0000-0000000000a1')::int,
  1, 'control: handle_new_user built the owner profile');

SELECT is(
  (SELECT COUNT(*) FROM parents WHERE profile_id = 'ca000000-0000-0000-0000-0000000000d1')::int,
  1, 'a plain parent signup (empty metadata) still creates the parents row');

SELECT is(
  (SELECT owner_profile_id FROM tenants WHERE id = 'ca000000-0000-0000-0000-000000000001'),
  'ca000000-0000-0000-0000-0000000000a1'::uuid,
  'the first tenant_admin is the owner; later co-admins did not steal it');

SELECT is(
  (SELECT owner_profile_id FROM tenants WHERE id = 'cb000000-0000-0000-0000-000000000001'),
  'cb000000-0000-0000-0000-0000000000b1'::uuid,
  'each tenant''s own first admin owns it');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca000000-0000-0000-0000-0000000000a2","role":"authenticated"}';

WITH attempted AS (
  UPDATE tenants SET display_name = 'Coadmin Test School'
   WHERE id = 'ca000000-0000-0000-0000-000000000001'
  RETURNING 1
)
SELECT is((SELECT COUNT(*) FROM attempted)::int, 1,
          'control: an ACTIVE co-admin can perform admin writes');

SELECT throws_ok(
  $$ UPDATE profiles SET role = 'platform_admin'
      WHERE id = 'ca000000-0000-0000-0000-0000000000a2' $$,
  'P0001', NULL,
  'a co-admin cannot change any profile''s role (their own included)');

UPDATE profiles SET admin_disabled_at = app_now()
 WHERE id = 'ca000000-0000-0000-0000-0000000000a3';
SELECT is(
  (SELECT count(*)::int FROM profiles
    WHERE id = 'ca000000-0000-0000-0000-0000000000a3' AND admin_disabled_at IS NOT NULL),
  0, 'admin_disabled_at is not client-writable');

SELECT throws_ok(
  $$ UPDATE tenants SET owner_profile_id = 'ca000000-0000-0000-0000-0000000000a2'
      WHERE id = 'ca000000-0000-0000-0000-000000000001' $$,
  'P0001', NULL,
  'owner_profile_id is not client-writable');

WITH attempted AS (
  UPDATE profiles SET full_name = 'Percy Renamed'
   WHERE id = 'ca000000-0000-0000-0000-0000000000a2'
  RETURNING 1
)
SELECT is((SELECT COUNT(*) FROM attempted)::int, 1,
          'a profile''s ordinary columns (full_name) remain editable');

SELECT throws_ok(
  $$ SELECT deactivate_admin('ca000000-0000-0000-0000-0000000000a3') $$,
  'P0001', NULL,
  'a non-owner admin cannot deactivate anyone');

SET LOCAL "request.jwt.claims" TO '{"sub":"ca000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT deactivate_admin('ca000000-0000-0000-0000-0000000000a1') $$,
  'P0001', NULL, 'the owner cannot be deactivated');

SELECT throws_ok(
  $$ SELECT deactivate_admin('cb000000-0000-0000-0000-0000000000b1') $$,
  'P0001', NULL, 'cross-tenant deactivation is refused');

SELECT lives_ok(
  $$ SELECT deactivate_admin('ca000000-0000-0000-0000-0000000000a2') $$,
  'the owner deactivates the pure co-admin');

SELECT lives_ok(
  $$ SELECT deactivate_admin('ca000000-0000-0000-0000-0000000000a2') $$,
  'deactivating an already-deactivated admin succeeds as a no-op');

SELECT ok(
  (SELECT admin_disabled_at IS NOT NULL FROM profiles
    WHERE id = 'ca000000-0000-0000-0000-0000000000a2'),
  'admin_disabled_at is set');

SET LOCAL "request.jwt.claims" TO '{"sub":"ca000000-0000-0000-0000-0000000000a2","role":"authenticated"}';

SELECT ok(NOT is_tenant_admin('ca000000-0000-0000-0000-000000000001'),
          'is_tenant_admin() is false while deactivated');

WITH attempted AS (
  UPDATE tenants SET display_name = 'HIJACKED'
   WHERE id = 'ca000000-0000-0000-0000-000000000001'
  RETURNING 1
)
SELECT is((SELECT COUNT(*) FROM attempted)::int, 0,
          'a deactivated admin''s admin writes hit 0 rows');

SELECT is(
  (SELECT COUNT(*) FROM tenants WHERE id = 'ca000000-0000-0000-0000-000000000001')::int,
  1, 'membership reads persist for a deactivated admin — deliberate, see header');

SELECT is(
  (SELECT COUNT(*) FROM audit_log
    WHERE tenant_id = 'ca000000-0000-0000-0000-000000000001')::int,
  0, 'audit_log (is_tenant_admin-gated) is unreadable while deactivated');

SET LOCAL "request.jwt.claims" TO '{"sub":"ca000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT deactivate_admin('ca000000-0000-0000-0000-0000000000a3') $$,
  'the owner deactivates the coach-admin');

SET LOCAL "request.jwt.claims" TO '{"sub":"ca000000-0000-0000-0000-0000000000a3","role":"authenticated"}';

SELECT ok(current_coach_id() IS NOT NULL,
          'a deactivated coach-admin keeps their coach identity');

SELECT ok(NOT is_tenant_admin('ca000000-0000-0000-0000-000000000001'),
          'a deactivated coach-admin holds no admin authority');

SET LOCAL "request.jwt.claims" TO '{"sub":"ca000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT reactivate_admin('ca000000-0000-0000-0000-0000000000a2') $$,
  'the owner reactivates the pure co-admin');

SELECT ok(
  (SELECT admin_disabled_at IS NULL FROM profiles
    WHERE id = 'ca000000-0000-0000-0000-0000000000a2'),
  'reactivation clears admin_disabled_at');

SELECT throws_ok(
  $$ SELECT prepare_admin_delete('ca000000-0000-0000-0000-0000000000a3') $$,
  'P0001', NULL,
  'prepare_admin_delete refuses an admin who is also a coach');

SELECT lives_ok(
  $$ SELECT remove_admin_role('ca000000-0000-0000-0000-0000000000a3') $$,
  'remove_admin_role demotes the coach-admin');

SELECT ok(
  (SELECT role = 'coach' FROM profiles WHERE id = 'ca000000-0000-0000-0000-0000000000a3')
  AND EXISTS (SELECT 1 FROM coaches WHERE profile_id = 'ca000000-0000-0000-0000-0000000000a3'),
  'the demoted admin is a coach with their coaches row intact');

SELECT throws_ok(
  $$ SELECT remove_admin_role('ca000000-0000-0000-0000-0000000000a2') $$,
  'P0001', NULL,
  'remove_admin_role refuses a pure admin — that account is deleted, not demoted');

RESET ROLE;
INSERT INTO students (id, full_name, date_of_birth, tenant_id, created_by) VALUES
  ('ca000000-0000-0000-0000-00000000c001','Reference Child','2019-01-01',
   'ca000000-0000-0000-0000-000000000001','ca000000-0000-0000-0000-0000000000a2');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT prepare_admin_delete('ca000000-0000-0000-0000-0000000000a2') $$,
  'P0001', NULL,
  'an admin with recorded activity (students.created_by) cannot be deleted');

RESET ROLE;
DELETE FROM students WHERE id = 'ca000000-0000-0000-0000-00000000c001';
INSERT INTO audit_log (actor_id, action, entity_type, entity_id)
VALUES ('ca000000-0000-0000-0000-0000000000a2', 'seed_for_refusal_test', 'Profile',
        'ca000000-0000-0000-0000-0000000000a3');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT prepare_admin_delete('ca000000-0000-0000-0000-0000000000a2') $$,
  'P0001',
  'this admin has history recorded against their account and cannot be deleted — deactivate them instead. That revokes their access immediately, and keeps the record of what they did.',
  'an admin with audit history cannot be deleted — the trail refuses it');

RESET ROLE;

SELECT is(
  (SELECT COUNT(*) FROM audit_log
    WHERE actor_id = 'ca000000-0000-0000-0000-0000000000a2')::int,
  1, 'the refused admin''s audit rows are still there');

SELECT is(
  (SELECT COUNT(*) FROM profile_reference_columns()
    WHERE ref_table = 'public.audit_log'::regclass AND ref_column = 'actor_id')::int,
  1, 'profile_reference_columns() now sees audit_log.actor_id');

DELETE FROM audit_log WHERE actor_id = 'ca000000-0000-0000-0000-0000000000a2';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT prepare_admin_delete('ca000000-0000-0000-0000-0000000000a2') $$,
  'an admin with no history at all can still be prepared for deletion');

RESET ROLE;

SELECT is(
  (SELECT COUNT(*) FROM audit_log
    WHERE action = 'admin_deleted'
      AND entity_id = 'ca000000-0000-0000-0000-0000000000a2'
      AND actor_id  = 'ca000000-0000-0000-0000-0000000000a1'
      AND tenant_id = 'ca000000-0000-0000-0000-000000000001')::int,
  1, 'the admin_deleted audit row exists, owner-attributed, tenant-stamped');

SELECT is(
  (SELECT COUNT(*) FROM profiles WHERE id = 'ca000000-0000-0000-0000-0000000000a2')::int,
  1, 'prepare_admin_delete leaves the profile for the auth-user cascade');

SET LOCAL ROLE anon;

SELECT throws_ok(
  $$ SELECT deactivate_admin('ca000000-0000-0000-0000-0000000000a2') $$,
  '42501', NULL, 'anon cannot execute deactivate_admin');
SELECT throws_ok(
  $$ SELECT reactivate_admin('ca000000-0000-0000-0000-0000000000a2') $$,
  '42501', NULL, 'anon cannot execute reactivate_admin');
SELECT throws_ok(
  $$ SELECT remove_admin_role('ca000000-0000-0000-0000-0000000000a2') $$,
  '42501', NULL, 'anon cannot execute remove_admin_role');
SELECT throws_ok(
  $$ SELECT prepare_admin_delete('ca000000-0000-0000-0000-0000000000a2') $$,
  '42501', NULL, 'anon cannot execute prepare_admin_delete');

RESET ROLE;

UPDATE tenants SET owner_profile_id = 'ca000000-0000-0000-0000-0000000000a3'
 WHERE id = 'ca000000-0000-0000-0000-000000000001';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca000000-0000-0000-0000-0000000000e1","role":"authenticated"}';

SELECT is(
  (SELECT admin_email FROM platform_tenant_overview()
    WHERE tenant_id = 'ca000000-0000-0000-0000-000000000001'),
  'coadmin-coachadmin@test.local',
  'platform_tenant_overview reports the owner column, not the oldest admin');

SELECT * FROM finish();
ROLLBACK;
