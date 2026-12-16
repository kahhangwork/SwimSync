
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(9);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('ca000000-0000-0000-0000-000000000001','hol-a','Holiday A','SWIM-HOLA'),
  ('ca000000-0000-0000-0000-000000000002','hol-b','Holiday B','SWIM-HOLB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','cd000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','hol-admin-a@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Hol Admin A","role":"tenant_admin","tenant_id":"ca000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','cd000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','hol-admin-b@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Hol Admin B","role":"tenant_admin","tenant_id":"ca000000-0000-0000-0000-000000000002"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','ce000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','hol-parent-a@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Hol Parent A","role":"parent"}',
   app_now(), app_now(), '','','','');

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'ca000000-0000-0000-0000-000000000001'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'hol-parent-a@test.local';

SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE relname='tenant_public_holidays'),
  true, 'RLS is enabled on tenant_public_holidays');

SELECT is(
  (SELECT count(*)::int FROM information_schema.role_table_grants
    WHERE table_name='tenant_public_holidays' AND grantee='authenticated'
      AND privilege_type IN ('SELECT','INSERT','UPDATE','DELETE')),
  4, 'authenticated has SELECT/INSERT/UPDATE/DELETE');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"cd000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT lives_ok($$
  INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name)
  VALUES ('ca000000-0000-0000-0000-000000000001','2026-02-17','Chinese New Year')
$$, 'admin A adds a holiday to their own business');

SELECT throws_ok($$
  INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name)
  VALUES ('ca000000-0000-0000-0000-000000000001','2026-02-17','CNY dup')
$$, '23505', NULL, 'a second holiday on the same date is refused');

SELECT throws_ok($$
  INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name)
  VALUES ('ca000000-0000-0000-0000-000000000002','2026-05-01','Labour Day')
$$, '42501', NULL, 'admin A cannot add a holiday to another business');

SET LOCAL "request.jwt.claims" TO '{"sub":"ce000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(
  (SELECT count(*)::int FROM tenant_public_holidays
    WHERE tenant_id='ca000000-0000-0000-0000-000000000001'),
  1, 'a parent of the business sees its holidays');

SET LOCAL "request.jwt.claims" TO '{"sub":"cd000000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT is(
  (SELECT count(*)::int FROM tenant_public_holidays
    WHERE tenant_id='ca000000-0000-0000-0000-000000000001'),
  0, 'another business''s admin sees none of tenant A''s holidays');

DELETE FROM tenant_public_holidays WHERE tenant_id='ca000000-0000-0000-0000-000000000001';
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM tenant_public_holidays
    WHERE tenant_id='ca000000-0000-0000-0000-000000000001'),
  1, 'another business''s admin deletes none of tenant A''s holidays');

SELECT * FROM finish();
ROLLBACK;
