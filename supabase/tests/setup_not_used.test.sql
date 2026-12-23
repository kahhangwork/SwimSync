BEGIN;
SELECT set_config('swimsync.now', '2026-12-23 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(20);
SELECT is(app_today(), '2026-12-23'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('99999999-0000-0000-0000-0000000000f0', 'tap-setup-a', 'TAP Setup A', 'SWIM-STA1'),
  ('99999999-0000-0000-0000-0000000000f1', 'tap-setup-b', 'TAP Setup B', 'SWIM-STB1');
SELECT is((SELECT setup_not_used FROM tenants WHERE id = '99999999-0000-0000-0000-0000000000f0'), '{}'::text[], 'a school starts with every step in use');

SELECT throws_ok($$ UPDATE tenants SET setup_not_used = ARRAY['paynow'] WHERE id = '99999999-0000-0000-0000-0000000000f0' $$, '23514', 'new row for relation "tenants" violates check constraint "tenants_setup_not_used_optional_steps"', 'a required step can never be marked not used');
SELECT throws_ok($$ UPDATE tenants SET setup_not_used = ARRAY['packages', NULL] WHERE id = '99999999-0000-0000-0000-0000000000f0' $$, '23514', 'new row for relation "tenants" violates check constraint "tenants_setup_not_used_optional_steps"', 'an empty step name is refused');
SELECT throws_ok($$ UPDATE tenants SET setup_not_used = ARRAY['packages','packages','packages','packages','packages'] WHERE id = '99999999-0000-0000-0000-0000000000f0' $$, '23514', 'new row for relation "tenants" violates check constraint "tenants_setup_not_used_optional_steps"', 'the list never holds more than the four optional steps');
SELECT throws_ok($$ UPDATE tenants SET setup_not_used = ARRAY[['packages','levels']] WHERE id = '99999999-0000-0000-0000-0000000000f0' $$, '23514', 'new row for relation "tenants" violates check constraint "tenants_setup_not_used_optional_steps"', 'a list inside a list is refused');

SELECT is((SELECT COALESCE(string_agg(p.proname, ', ' ORDER BY p.proname), '') FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.prosrc LIKE '%setup_not_used%'), 'guard_tenant_columns', 'no billing, package or other function reads the choice');
SELECT is((SELECT count(*) FROM pg_views WHERE schemaname = 'public' AND definition LIKE '%setup_not_used%'), 0::bigint, 'no view reads it');

CREATE OR REPLACE FUNCTION pg_temp.mkuser(p_id UUID, p_email TEXT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
    updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated',
    p_email, crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', p_meta,
    app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;

SELECT pg_temp.mkuser('f0000000-0000-0000-0000-0000000000a1', 'tap-setup-owner@test.local',
  '{"full_name":"Setup Owner","role":"tenant_admin","tenant_id":"99999999-0000-0000-0000-0000000000f0"}');
SELECT pg_temp.mkuser('f0000000-0000-0000-0000-0000000000a2', 'tap-setup-other@test.local',
  '{"full_name":"Setup Other","role":"tenant_admin","tenant_id":"99999999-0000-0000-0000-0000000000f1"}');
SELECT pg_temp.mkuser('f0000000-0000-0000-0000-0000000000b1', 'tap-setup-parent@test.local', '{"full_name":"Setup Parent","role":"parent"}');
SELECT pg_temp.mkuser('f0000000-0000-0000-0000-0000000000c1', 'tap-setup-coach@test.local',
  '{"full_name":"Setup Coach","role":"coach","tenant_id":"99999999-0000-0000-0000-0000000000f0"}');
INSERT INTO parent_tenants (parent_id, tenant_id, is_active)
  SELECT id, '99999999-0000-0000-0000-0000000000f0', true FROM parents WHERE profile_id = 'f0000000-0000-0000-0000-0000000000b1';

SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
SELECT create_role('T Setup Desk', jsonb_build_object('operations','edit','profile','view','admins','none','pricing','none',
  'billing','none','packages','edit','wages','none','accounting','none'));
SELECT pg_temp.mkuser('f0000000-0000-0000-0000-0000000000a3', 'tap-setup-desk@test.local',
  jsonb_build_object('full_name','Setup Desk','role','tenant_admin','tenant_id','99999999-0000-0000-0000-0000000000f0',
    'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = '99999999-0000-0000-0000-0000000000f0' AND name = 'T Setup Desk')));
SELECT create_role('T Setup Profile', jsonb_build_object('operations','view','profile','edit','admins','none','pricing','none',
  'billing','none','packages','none','wages','none','accounting','none'));
SELECT pg_temp.mkuser('f0000000-0000-0000-0000-0000000000a4', 'tap-setup-profile@test.local',
  jsonb_build_object('full_name','Setup Profile','role','tenant_admin','tenant_id','99999999-0000-0000-0000-0000000000f0',
    'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = '99999999-0000-0000-0000-0000000000f0' AND name = 'T Setup Profile')));

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
SELECT lives_ok($$ UPDATE tenants SET setup_not_used = ARRAY['trialPrices'] WHERE id = '99999999-0000-0000-0000-0000000000f0' $$, 'a role that may edit only the business profile can mark a step not used');
SELECT is((SELECT setup_not_used FROM tenants WHERE id = '99999999-0000-0000-0000-0000000000f0'), ARRAY['trialPrices'], 'and it is saved');
SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
SELECT lives_ok($$ UPDATE tenants SET setup_not_used = ARRAY['packages'] WHERE id = '99999999-0000-0000-0000-0000000000f0' $$, 'the owner can mark a step not used');
SELECT is((SELECT setup_not_used FROM tenants WHERE id = '99999999-0000-0000-0000-0000000000f0'), ARRAY['packages'], 'and reads it back');
SELECT throws_ok($$ UPDATE tenants SET setup_not_used = ARRAY['classes'] WHERE id = '99999999-0000-0000-0000-0000000000f0' $$, '23514', 'new row for relation "tenants" violates check constraint "tenants_setup_not_used_optional_steps"', 'the owner cannot skip a required step either');

SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
SELECT is((SELECT setup_not_used FROM tenants WHERE id = '99999999-0000-0000-0000-0000000000f0'), ARRAY['packages'], 'front desk sees the choice');
SELECT throws_ok($$ UPDATE tenants SET setup_not_used = '{}' WHERE id = '99999999-0000-0000-0000-0000000000f0' $$, '42501', 'your role cannot change profile settings (tenants.setup_not_used)', 'front desk cannot change it');

SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
UPDATE tenants SET setup_not_used = '{}' WHERE id = '99999999-0000-0000-0000-0000000000f0';
SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
UPDATE tenants SET setup_not_used = '{}' WHERE id = '99999999-0000-0000-0000-0000000000f0';
SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
UPDATE tenants SET setup_not_used = '{}' WHERE id = '99999999-0000-0000-0000-0000000000f0';
SELECT lives_ok($$ UPDATE tenants SET setup_not_used = ARRAY['levels','joinCode'] WHERE id = '99999999-0000-0000-0000-0000000000f1' $$, 'another school sets its own');
RESET ROLE;
SELECT is((SELECT setup_not_used FROM tenants WHERE id = '99999999-0000-0000-0000-0000000000f0'), ARRAY['packages'], 'a parent, a coach and another school changed nothing');
SELECT is((SELECT setup_not_used FROM tenants WHERE id = '99999999-0000-0000-0000-0000000000f1'), ARRAY['levels','joinCode'], 'each school keeps its own list');
SELECT is((SELECT count(*) FROM parent_tenants WHERE tenant_id = '99999999-0000-0000-0000-0000000000f0'), 1::bigint, 'the parent above really belongs to the school');
SELECT ok(NOT has_table_privilege('anon', 'public.tenants', 'UPDATE'), 'a visitor cannot write to a school');

SELECT * FROM finish();
ROLLBACK;
