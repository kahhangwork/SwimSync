
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(21);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('55555555-0000-0000-0000-000000000001','prov-a','PROV Existing','SWIM-PRVA');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','55000000-0000-0000-0000-0000000000f1',
   'authenticated','authenticated','prov-platform@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"PROV Platform","role":"platform_admin"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','55000000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','prov-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"PROV Admin","role":"tenant_admin","tenant_id":"55555555-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','55000000-0000-0000-0000-0000000000a2',
   'authenticated','authenticated','prov-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"PROV Coach","role":"coach","tenant_id":"55555555-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','55000000-0000-0000-0000-0000000000a3',
   'authenticated','authenticated','prov-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"PROV Parent","role":"parent"}', app_now(), app_now(), '', '', '', '');

CREATE TEMP TABLE prov_baseline AS SELECT COUNT(*)::INT AS n FROM tenants;

SET LOCAL ROLE authenticated;

SET LOCAL "request.jwt.claims" TO '{"sub":"55000000-0000-0000-0000-0000000000a3","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM provision_tenant('Parent Made This') $$,
  'only the platform admin may create a business',
  'a PARENT cannot provision a tenant');

SET LOCAL "request.jwt.claims" TO '{"sub":"55000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM provision_tenant('Coach Made This') $$,
  'only the platform admin may create a business',
  'a COACH cannot provision a tenant');

SET LOCAL "request.jwt.claims" TO '{"sub":"55000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM provision_tenant('Admin Made This') $$,
  'only the platform admin may create a business',
  'a TENANT ADMIN cannot provision a tenant — not even a second one of their own');

RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM provision_tenant('Anon Made This') $$,
  NULL,
  'ANON cannot provision a tenant');
RESET ROLE;

SELECT is(
  (SELECT COUNT(*)::INT FROM tenants),
  (SELECT n FROM prov_baseline),
  'after FOUR refusals, tenants has not grown — the gate refuses BEFORE writing');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"55000000-0000-0000-0000-0000000000f1","role":"authenticated"}';

CREATE TEMP TABLE prov_result AS
  SELECT * FROM provision_tenant('Dolphin Swim Academy');

SELECT is((SELECT COUNT(*)::INT FROM prov_result), 1,
  'the platform admin gets exactly one row back');

SELECT ok((SELECT tenant_id FROM prov_result) IS NOT NULL,
  'it returns the new tenant id');

SELECT is((SELECT slug FROM prov_result), 'dolphin-swim-academy',
  'the slug is derived from the display name');

SELECT ok((SELECT join_code FROM prov_result) ~ '^SWIM-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$',
  'the join code matches the SWIM-XXXX shape, using the unambiguous alphabet');

SELECT is(
  (SELECT display_name FROM tenants WHERE id = (SELECT tenant_id FROM prov_result)),
  'Dolphin Swim Academy',
  'the tenant row exists with the given name');

SELECT is(
  (SELECT admin_status FROM platform_tenant_overview()
     WHERE tenant_id = (SELECT tenant_id FROM prov_result)),
  'none',
  'a freshly provisioned tenant reports admin_status = none — it is joinable but unmanned');


CREATE TEMP TABLE prov_dupe AS
  SELECT * FROM provision_tenant('Dolphin Swim Academy');
SELECT is((SELECT slug FROM prov_dupe), 'dolphin-swim-academy-2',
  'a duplicate name gets a suffixed slug rather than failing on UNIQUE');

CREATE TEMP TABLE prov_cjk AS
  SELECT * FROM provision_tenant('游泳學校');
SELECT ok((SELECT slug FROM prov_cjk) <> '',
  'a non-ASCII business name still yields a non-empty slug');
SELECT ok((SELECT slug FROM prov_cjk) LIKE 'tenant-%',
  'it falls back to a generated slug rather than violating NOT NULL');
SELECT is(
  (SELECT display_name FROM tenants WHERE id = (SELECT tenant_id FROM prov_cjk)),
  '游泳學校',
  'the DISPLAY name keeps its original script — only the inert slug is anglicised');

SELECT is(
  (SELECT slug FROM provision_tenant('  Marcus''s  Swim & Splash!!  ')),
  'marcus-s-swim-splash',
  'punctuation and repeated spaces collapse to single hyphens, trimmed at both ends');

SELECT throws_ok(
  $$ SELECT * FROM provision_tenant('   ') $$,
  'a business needs a name',
  'a blank name is refused');

SELECT is(
  (SELECT COUNT(DISTINCT join_code)::INT FROM tenants),
  (SELECT COUNT(*)::INT FROM tenants),
  'every tenant has a distinct join code');

SELECT ok(
  NOT has_function_privilege('anon', 'public.provision_tenant(text)', 'EXECUTE'),
  'anon holds no EXECUTE on provision_tenant');
SELECT ok(
  NOT has_function_privilege('service_role', 'public.provision_tenant(text)', 'EXECUTE'),
  'service_role holds no EXECUTE — the route must call it as the signed-in user');

SELECT * FROM finish();
ROLLBACK;
