
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(28);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('0e000000-0000-0000-0000-000000000001','ot-school','Owner Transfer School','SWIM-OTRA'),
  ('0f000000-0000-0000-0000-000000000001','ot-other','Owner Transfer Other','SWIM-OTRB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','0e000000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','ot-owner@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Owner Wanda","role":"tenant_admin","tenant_id":"0e000000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','0e000000-0000-0000-0000-0000000000a2',
   'authenticated','authenticated','ot-coadmin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Coadmin Casey","role":"tenant_admin","tenant_id":"0e000000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','0e000000-0000-0000-0000-0000000000a3',
   'authenticated','authenticated','ot-disabled@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Disabled Dana","role":"tenant_admin","tenant_id":"0e000000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','0e000000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','ot-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Coach Cal","role":"coach","tenant_id":"0e000000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','0e000000-0000-0000-0000-0000000000d1',
   'authenticated','authenticated','ot-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','0f000000-0000-0000-0000-0000000000b1',
   'authenticated','authenticated','ot-other-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Other Ollie","role":"tenant_admin","tenant_id":"0f000000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','0e000000-0000-0000-0000-0000000000e1',
   'authenticated','authenticated','ot-platform@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Platform Pat","role":"platform_admin"}', app_now(), app_now(), '', '', '', '');

UPDATE profiles SET admin_disabled_at = app_now()
 WHERE id = '0e000000-0000-0000-0000-0000000000a3';


SELECT is(
  (SELECT COUNT(*) FROM profiles WHERE id IN
    ('0e000000-0000-0000-0000-0000000000a1','0e000000-0000-0000-0000-0000000000e1'))::int,
  2, 'control: handle_new_user built the fixture profiles');

SELECT is(
  (SELECT owner_profile_id FROM tenants WHERE id = '0e000000-0000-0000-0000-000000000001'),
  '0e000000-0000-0000-0000-0000000000a1'::uuid,
  'control: the first tenant_admin claimed ownership of A');

SELECT is(
  (SELECT owner_profile_id FROM tenants WHERE id = '0f000000-0000-0000-0000-000000000001'),
  '0f000000-0000-0000-0000-0000000000b1'::uuid,
  'control: B is owned by its own first admin');


SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"0e000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT platform_reassign_owner('0e000000-0000-0000-0000-000000000001',
                                    '0e000000-0000-0000-0000-0000000000a2') $$,
  'P0001', 'only the platform admin may reassign a business''s owner',
  'the tenant OWNER is refused — owner transfer is platform-admin only');

SELECT is(
  (SELECT COUNT(*) FROM platform_tenant_admins('0e000000-0000-0000-0000-000000000001'))::int,
  0, 'platform_tenant_admins returns 0 rows to a tenant owner');

SET LOCAL "request.jwt.claims" TO '{"sub":"0e000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT platform_reassign_owner('0e000000-0000-0000-0000-000000000001',
                                    '0e000000-0000-0000-0000-0000000000a2') $$,
  'P0001', 'only the platform admin may reassign a business''s owner',
  'a co-admin cannot make themselves owner');

SET LOCAL "request.jwt.claims" TO '{"sub":"0e000000-0000-0000-0000-0000000000c1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT platform_reassign_owner('0e000000-0000-0000-0000-000000000001',
                                    '0e000000-0000-0000-0000-0000000000a2') $$,
  'P0001', 'only the platform admin may reassign a business''s owner',
  'a coach is refused');

SET LOCAL "request.jwt.claims" TO '{"sub":"0e000000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT platform_reassign_owner('0e000000-0000-0000-0000-000000000001',
                                    '0e000000-0000-0000-0000-0000000000a2') $$,
  'P0001', 'only the platform admin may reassign a business''s owner',
  'a parent is refused');

SET LOCAL "request.jwt.claims" TO '{"sub":"0e000000-0000-0000-0000-0000000000e1","role":"authenticated"}';

SELECT is(
  (SELECT COUNT(*) FROM platform_tenant_admins('0e000000-0000-0000-0000-000000000001'))::int,
  3, 'the platform admin sees all three admin accounts of A');

SELECT is(
  (SELECT array_agg(profile_id ORDER BY profile_id)
     FROM platform_tenant_admins('0e000000-0000-0000-0000-000000000001')
    WHERE is_owner),
  ARRAY['0e000000-0000-0000-0000-0000000000a1']::uuid[],
  'is_owner is true for exactly the current owner');

SELECT is(
  (SELECT array_agg(profile_id ORDER BY profile_id)
     FROM platform_tenant_admins('0e000000-0000-0000-0000-000000000001')
    WHERE is_disabled),
  ARRAY['0e000000-0000-0000-0000-0000000000a3']::uuid[],
  'is_disabled is true for exactly the deactivated co-admin');

SELECT lives_ok(
  $$ SELECT platform_reassign_owner('0e000000-0000-0000-0000-000000000001',
                                    '0e000000-0000-0000-0000-0000000000a2') $$,
  'the platform admin can reassign ownership to a live co-admin');

SELECT is(
  (SELECT owner_profile_id FROM tenants WHERE id = '0e000000-0000-0000-0000-000000000001'),
  '0e000000-0000-0000-0000-0000000000a2'::uuid,
  'owner_profile_id now names the co-admin');

SELECT is(
  (SELECT COUNT(*) FROM audit_log
    WHERE action = 'owner_reassigned'
      AND entity_type = 'Tenant'
      AND entity_id = '0e000000-0000-0000-0000-000000000001'
      AND tenant_id = '0e000000-0000-0000-0000-000000000001')::int,
  1, 'one owner_reassigned audit row, tenant-stamped by the Tenant arm');

SELECT is(
  (SELECT (old_value->>'owner_profile_id') || '→' || (new_value->>'owner_profile_id')
     FROM audit_log WHERE action = 'owner_reassigned'
    ORDER BY created_at DESC LIMIT 1),
  '0e000000-0000-0000-0000-0000000000a1→0e000000-0000-0000-0000-0000000000a2',
  'the audit row names the old and new owner');

SELECT lives_ok(
  $$ SELECT platform_reassign_owner('0e000000-0000-0000-0000-000000000001',
                                    '0e000000-0000-0000-0000-0000000000a2') $$,
  're-running the transfer to the same owner succeeds as a no-op');

SELECT is(
  (SELECT COUNT(*) FROM audit_log WHERE action = 'owner_reassigned')::int,
  1, 'the idempotent re-run wrote no second audit row');


SELECT throws_ok(
  $$ SELECT platform_reassign_owner('0e000000-0000-0000-0000-000000000001',
                                    '0f000000-0000-0000-0000-0000000000b1') $$,
  'P0001', 'the new owner must be an admin of that business',
  'a cross-tenant admin is refused as target');

SELECT throws_ok(
  $$ SELECT platform_reassign_owner('0e000000-0000-0000-0000-000000000001',
                                    '0e000000-0000-0000-0000-0000000000a3') $$,
  'P0001', 'that admin is deactivated — reactivate them before making them owner',
  'a deactivated co-admin is refused as target');

SELECT throws_ok(
  $$ SELECT platform_reassign_owner('0e000000-0000-0000-0000-000000000001',
                                    '0e000000-0000-0000-0000-0000000000d1') $$,
  'P0001', 'the new owner must be an admin of that business',
  'a non-admin profile is refused as target');

SELECT throws_ok(
  $$ SELECT platform_reassign_owner('00000000-0000-0000-0000-00000000dead',
                                    '0e000000-0000-0000-0000-0000000000a2') $$,
  'P0001', 'no such business',
  'an unknown tenant is refused');

RESET ROLE;
UPDATE tenants SET owner_profile_id = NULL
 WHERE id = '0e000000-0000-0000-0000-000000000001';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"0e000000-0000-0000-0000-0000000000e1","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT platform_reassign_owner('0e000000-0000-0000-0000-000000000001',
                                    '0e000000-0000-0000-0000-0000000000a2') $$,
  'a lost owner (NULL column) is recoverable by the platform admin');

SELECT is(
  (SELECT admin_email FROM platform_tenant_overview()
    WHERE tenant_id = '0e000000-0000-0000-0000-000000000001'),
  'ot-coadmin@test.local',
  'platform_tenant_overview reports the new owner''s email');


SELECT is(
  (SELECT bool_or(has_function_privilege('anon', p.oid, 'EXECUTE'))
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('platform_reassign_owner','platform_tenant_admins')),
  FALSE, 'anon holds EXECUTE on neither new function');


SET LOCAL "request.jwt.claims" TO '{"sub":"0e000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT is(
  (SELECT COUNT(*) FROM platform_tenant_admins('0e000000-0000-0000-0000-000000000001'))::int,
  0, 'platform_tenant_admins returns 0 rows to a co-admin');

SET LOCAL "request.jwt.claims" TO '{"sub":"0e000000-0000-0000-0000-0000000000c1","role":"authenticated"}';
SELECT is(
  (SELECT COUNT(*) FROM platform_tenant_admins('0e000000-0000-0000-0000-000000000001'))::int,
  0, 'platform_tenant_admins returns 0 rows to a coach');

SET LOCAL "request.jwt.claims" TO '{"sub":"0e000000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT is(
  (SELECT COUNT(*) FROM platform_tenant_admins('0e000000-0000-0000-0000-000000000001'))::int,
  0, 'platform_tenant_admins returns 0 rows to a parent');

SELECT * FROM finish();
ROLLBACK;
