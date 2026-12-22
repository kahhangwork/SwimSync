BEGIN;
SELECT set_config('swimsync.now', '2026-12-22 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(24);
SELECT is(app_today(), '2026-12-22'::date, 'clock pinned');

SELECT is((SELECT file_size_limit FROM storage.buckets WHERE id = 'tenant-logos'), 1048576::bigint, 'the folder refuses files over 1 MB');
SELECT is((SELECT allowed_mime_types FROM storage.buckets WHERE id = 'tenant-logos'), ARRAY['image/png', 'image/jpeg'], 'the folder takes only PNG and JPG');
SELECT ok((SELECT public FROM storage.buckets WHERE id = 'tenant-logos'), 'emails can show a logo');

SELECT is((SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND coalesce(qual, '') || coalesce(with_check, '') LIKE '%tenant-logos%'),
  4::bigint, 'four policies speak of the folder');
SELECT is((SELECT array_agg(DISTINCT roles::text || regexp_replace(rule, '\s+', ' ', 'g')) FROM pg_policies, unnest(ARRAY[qual, with_check]) rule
            WHERE schemaname = 'storage' AND policyname LIKE 'tenant_logos_%' AND rule IS NOT NULL),
  ARRAY['{authenticated}((bucket_id = ''tenant-logos''::text) AND (EXISTS ( SELECT 1 FROM tenants t WHERE ((objects.name = ((t.id)::text || ''/logo''::text)) AND has_admin_area(t.id, ''profile''::admin_area, ''edit''::admin_level)))))'],
  'every one of them asks for the same thing: signed in, the school''s own file, profile edit');
SELECT is((SELECT count(*) FROM pg_policies WHERE policyname LIKE 'tenant_logos_%' AND cmd = 'UPDATE' AND qual = with_check), 1::bigint,
  'replacing checks the file before and after');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('99999999-0000-0000-0000-0000000000e0', 'tap-logo-a', 'TAP Logo A', 'SWIM-LGA1'),
  ('99999999-0000-0000-0000-0000000000e1', 'tap-logo-b', 'TAP Logo B', 'SWIM-LGB1');

CREATE OR REPLACE FUNCTION pg_temp.mkuser(p_id UUID, p_email TEXT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
    updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated',
    p_email, crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', p_meta,
    app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;

SELECT pg_temp.mkuser('e0000000-0000-0000-0000-0000000000a1', 'tap-logo-owner@test.local',
  '{"full_name":"Logo Owner","role":"tenant_admin","tenant_id":"99999999-0000-0000-0000-0000000000e0"}');
SELECT pg_temp.mkuser('e0000000-0000-0000-0000-0000000000a2', 'tap-logo-other@test.local',
  '{"full_name":"Logo Other","role":"tenant_admin","tenant_id":"99999999-0000-0000-0000-0000000000e1"}');
SELECT pg_temp.mkuser('e0000000-0000-0000-0000-0000000000b1', 'tap-logo-parent@test.local',
  '{"full_name":"Logo Parent","role":"parent"}');

SELECT set_config('request.jwt.claims', '{"sub":"e0000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
CREATE OR REPLACE FUNCTION pg_temp.grid(p_ops TEXT, p_profile TEXT) RETURNS JSONB AS $$
  SELECT jsonb_build_object('operations',p_ops,'profile',p_profile,'admins','none','pricing','none',
    'billing','none','packages','none','wages','none','accounting','none') $$ LANGUAGE sql;
SELECT create_role('T Desk',  pg_temp.grid('edit', 'none'));
SELECT create_role('T ProfV', pg_temp.grid('view', 'view'));
SELECT create_role('T ProfE', pg_temp.grid('view', 'edit'));

CREATE OR REPLACE FUNCTION pg_temp.coadmin(p_id UUID, p_role TEXT) RETURNS VOID AS $$
  SELECT pg_temp.mkuser(p_id, 'tap-logo-' || lower(replace(p_role, ' ', '')) || '@test.local',
    jsonb_build_object('role','tenant_admin','tenant_id','99999999-0000-0000-0000-0000000000e0',
      'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = '99999999-0000-0000-0000-0000000000e0' AND name = p_role))) $$ LANGUAGE sql;
SELECT pg_temp.coadmin('e0000000-0000-0000-0000-0000000000d1', 'T Desk');
SELECT pg_temp.coadmin('e0000000-0000-0000-0000-0000000000d2', 'T ProfV');
SELECT pg_temp.coadmin('e0000000-0000-0000-0000-0000000000d3', 'T ProfE');

CREATE OR REPLACE FUNCTION pg_temp.act_as(p_id UUID) RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true) $$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.put(p_name TEXT) RETURNS TEXT AS $$
  SELECT format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'tenant-logos', p_name) $$ LANGUAGE sql;

GRANT EXECUTE ON FUNCTION pg_temp.act_as(UUID), pg_temp.put(TEXT) TO authenticated, anon;
SET LOCAL ROLE authenticated;

SELECT pg_temp.act_as('e0000000-0000-0000-0000-0000000000d1');
SELECT throws_ok(pg_temp.put('99999999-0000-0000-0000-0000000000e0/logo'), '42501', 'new row violates row-level security policy for table "objects"', 'front desk cannot add a logo');
SELECT pg_temp.act_as('e0000000-0000-0000-0000-0000000000d2');
SELECT throws_ok(pg_temp.put('99999999-0000-0000-0000-0000000000e0/logo'), '42501', 'new row violates row-level security policy for table "objects"', 'a role that only views the profile cannot add a logo');
SELECT pg_temp.act_as('e0000000-0000-0000-0000-0000000000b1');
SELECT throws_ok(pg_temp.put('99999999-0000-0000-0000-0000000000e0/logo'), '42501', 'new row violates row-level security policy for table "objects"', 'a parent cannot add a logo');

SELECT pg_temp.act_as('e0000000-0000-0000-0000-0000000000d3');
SELECT throws_ok(pg_temp.put('99999999-0000-0000-0000-0000000000e1/logo'), '42501', 'new row violates row-level security policy for table "objects"', 'a profile editor cannot use another school''s folder');
SELECT throws_ok(pg_temp.put('99999999-0000-0000-0000-0000000000e0/other'), '42501', 'new row violates row-level security policy for table "objects"', 'only one file per school');
SELECT throws_ok(pg_temp.put('logo'), '42501', 'new row violates row-level security policy for table "objects"', 'a file outside any folder is refused, not an error');
SELECT lives_ok(pg_temp.put('99999999-0000-0000-0000-0000000000e0/logo'), 'a profile editor adds their school''s logo');
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id = 'tenant-logos'), 1::bigint, 'and can read it back, which replacing needs');

UPDATE storage.objects SET metadata = '{"by":"editor"}' WHERE bucket_id = 'tenant-logos';
SELECT is((SELECT metadata->>'by' FROM storage.objects WHERE bucket_id = 'tenant-logos'), 'editor', 'and can replace it');
SELECT throws_ok($$UPDATE storage.objects SET name = '99999999-0000-0000-0000-0000000000e1/logo' WHERE bucket_id = 'tenant-logos'$$,
  '42501', 'new row violates row-level security policy for table "objects"', 'and cannot move it into another school''s folder');

SELECT pg_temp.act_as('e0000000-0000-0000-0000-0000000000a2');
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id = 'tenant-logos'), 0::bigint, 'another school does not list it');
UPDATE storage.objects SET metadata = '{"by":"other"}' WHERE bucket_id = 'tenant-logos';
SELECT set_config('storage.allow_delete_query', 'true', true);
DELETE FROM storage.objects WHERE bucket_id = 'tenant-logos';

SELECT pg_temp.act_as('e0000000-0000-0000-0000-0000000000d1');
UPDATE storage.objects SET metadata = '{"by":"desk"}' WHERE bucket_id = 'tenant-logos';
DELETE FROM storage.objects WHERE bucket_id = 'tenant-logos';

SELECT pg_temp.act_as('e0000000-0000-0000-0000-0000000000d2');
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id = 'tenant-logos'), 0::bigint, 'a role that only views the profile cannot reach the file');
UPDATE storage.objects SET metadata = '{"by":"viewer"}' WHERE bucket_id = 'tenant-logos';
DELETE FROM storage.objects WHERE bucket_id = 'tenant-logos';

SELECT pg_temp.act_as('e0000000-0000-0000-0000-0000000000a1');
SELECT is((SELECT metadata->>'by' FROM storage.objects WHERE bucket_id = 'tenant-logos'), 'editor', 'another school, front desk and a viewer can neither replace nor remove it');
UPDATE tenants SET logo_url = 'https://logo.test/l' WHERE id = '99999999-0000-0000-0000-0000000000e0';
SELECT is((SELECT logo_url FROM tenants WHERE id = '99999999-0000-0000-0000-0000000000e0'), 'https://logo.test/l', 'the owner saves the logo address');
DELETE FROM storage.objects WHERE bucket_id = 'tenant-logos';
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id = 'tenant-logos'), 0::bigint, 'the owner removes the logo');

SELECT pg_temp.act_as('e0000000-0000-0000-0000-0000000000d1');
SELECT throws_ok($$UPDATE tenants SET logo_url = 'https://evil.test/l' WHERE id = '99999999-0000-0000-0000-0000000000e0'$$,
  '42501', 'your role cannot change profile settings (tenants.logo_url)', 'front desk cannot point the logo somewhere else');

RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok(pg_temp.put('99999999-0000-0000-0000-0000000000e0/logo'), '42501', 'new row violates row-level security policy for table "objects"', 'nobody signed out can add a logo');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
