BEGIN;
SELECT set_config('swimsync.now', '2026-12-23 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(17);
SELECT is(app_today(), '2026-12-23'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('c0c0c0c0-0000-0000-0000-0000000000a0', 'tap-contact-a', 'TAP Contact A', 'SWIM-CNA1'),
  ('c0c0c0c0-0000-0000-0000-0000000000b0', 'tap-contact-b', 'TAP Contact B', 'SWIM-CNB1');
CREATE FUNCTION pg_temp.u(p_n INT) RETURNS UUID AS $$ SELECT ('c0c0c0c0-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.mkuser(p_n INT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', pg_temp.u(p_n), 'authenticated', 'authenticated', 'tap-contact-' || p_n || '@test.local',
    crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', p_meta, app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.as_user(p_n INT) RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text, true) $$ LANGUAGE sql;
SELECT pg_temp.mkuser(1, '{"full_name":"Owner","role":"tenant_admin","tenant_id":"c0c0c0c0-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser(9, '{"full_name":"Other Owner","role":"tenant_admin","tenant_id":"c0c0c0c0-0000-0000-0000-0000000000b0"}');
SELECT pg_temp.mkuser(11, '{"full_name":"Coach","role":"coach","tenant_id":"c0c0c0c0-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser(21, '{"full_name":"Parent","role":"parent"}');
SELECT pg_temp.mkuser(22, '{"full_name":"Stranger","role":"parent"}');
UPDATE tenants SET owner_profile_id = pg_temp.u(1) WHERE id = 'c0c0c0c0-0000-0000-0000-0000000000a0';
UPDATE tenants SET owner_profile_id = pg_temp.u(9) WHERE id = 'c0c0c0c0-0000-0000-0000-0000000000b0';
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, 'c0c0c0c0-0000-0000-0000-0000000000a0' FROM parents WHERE profile_id = pg_temp.u(21);
SELECT pg_temp.as_user(1);
SELECT create_role('C ' || r, jsonb_build_object('operations','edit','admins','none','pricing','none','billing','edit','packages','edit','wages','none','accounting','none','profile',r))
  FROM unnest(ARRAY['edit','view']) r;
SELECT pg_temp.mkuser(n, jsonb_build_object('full_name', 'Admin ' || n, 'role', 'tenant_admin', 'tenant_id', 'c0c0c0c0-0000-0000-0000-0000000000a0',
  'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = 'c0c0c0c0-0000-0000-0000-0000000000a0' AND name = r)))
  FROM (VALUES (2, 'C edit'), (3, 'C view')) v(n, r);
CREATE FUNCTION pg_temp.phone() RETURNS TEXT AS $$ SELECT contact_phone FROM public.tenants WHERE id = 'c0c0c0c0-0000-0000-0000-0000000000a0' $$ LANGUAGE sql STABLE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION pg_temp.u(INT), pg_temp.as_user(INT), pg_temp.phone() TO authenticated;

SELECT is(pg_temp.phone(), NULL, 'a school starts with no number, so the app hides the button');
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(2);
SELECT lives_ok($$ UPDATE tenants SET contact_phone = '+6591234567' WHERE id = 'c0c0c0c0-0000-0000-0000-0000000000a0' $$, 'an admin with Profile edit sets it');
SELECT is(pg_temp.phone(), '+6591234567', 'and it is saved');
SELECT throws_ok(format('UPDATE tenants SET contact_phone = %L WHERE id = %L', p, 'c0c0c0c0-0000-0000-0000-0000000000a0'), '23514', 'new row for relation "tenants" violates check constraint "tenants_contact_phone_shape"', 'refused as a phone number: ' || p)
  FROM unnest(ARRAY['91234567', '+6521234567', '+65 9123 4567', '']) p;

SELECT pg_temp.as_user(3);
SELECT throws_ok($$ UPDATE tenants SET contact_phone = '+6598765432' WHERE id = 'c0c0c0c0-0000-0000-0000-0000000000a0' $$, '42501',
  'your role cannot change profile settings (tenants.contact_phone)', 'an admin who can only view the profile is refused');
SELECT pg_temp.as_user(9);
UPDATE tenants SET contact_phone = '+6598765432' WHERE id = 'c0c0c0c0-0000-0000-0000-0000000000a0';
SELECT is(pg_temp.phone(), '+6591234567', 'another school''s owner changes nothing');
SELECT pg_temp.as_user(11);
UPDATE tenants SET contact_phone = '+6598765432' WHERE id = 'c0c0c0c0-0000-0000-0000-0000000000a0';
SELECT is(pg_temp.phone(), '+6591234567', 'a coach changes nothing');
SELECT pg_temp.as_user(21);
UPDATE tenants SET contact_phone = '+6598765432' WHERE id = 'c0c0c0c0-0000-0000-0000-0000000000a0';
SELECT is(pg_temp.phone(), '+6591234567', 'a parent changes nothing');

SELECT results_eq($$ SELECT contact_phone FROM tenants $$, $$ VALUES ('+6591234567') $$, 'a parent reads their own school''s number and no other school');
SELECT pg_temp.as_user(22);
SELECT is((SELECT count(*) FROM tenants WHERE id IN ('c0c0c0c0-0000-0000-0000-0000000000a0', 'c0c0c0c0-0000-0000-0000-0000000000b0')), 0::bigint, 'a parent of no school still reads no school');
SELECT pg_temp.as_user(9);
SELECT is((SELECT count(*) FROM tenants WHERE id = 'c0c0c0c0-0000-0000-0000-0000000000a0'), 0::bigint, 'another school''s owner still cannot read this school');
SELECT pg_temp.as_user(2);
SELECT lives_ok($$ UPDATE tenants SET contact_phone = NULL WHERE id = 'c0c0c0c0-0000-0000-0000-0000000000a0' $$, 'the number can be removed again');
RESET ROLE;
SELECT ok(NOT has_table_privilege('anon', 'public.tenants', 'SELECT'), 'nobody signed out can read it');

SELECT * FROM finish();
ROLLBACK;
