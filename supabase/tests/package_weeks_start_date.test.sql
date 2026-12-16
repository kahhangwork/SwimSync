
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(16);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');


INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('bb000000-0000-0000-0000-000000000001','pkgw','Weeks Swim','SWIM-WEEK');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','bd000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','pkgw-admin@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Weeks Admin","role":"tenant_admin","is_coach":true,"tenant_id":"bb000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','be000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','pkgw-parent@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Weeks Parent","role":"parent"}',
   app_now(), app_now(), '','','','');

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'bb000000-0000-0000-0000-000000000001'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'pkgw-parent@test.local';

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('bc000000-0000-0000-0000-000000000001','bb000000-0000-0000-0000-000000000001','Group');

INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count,
                              rate_per_lesson, validity_weeks) VALUES
  ('bd100000-0000-0000-0000-000000000001','bb000000-0000-0000-0000-000000000001',
   '10 Group (weeks)','bc000000-0000-0000-0000-000000000001',10,40.00,10);

INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count,
                              rate_per_lesson, validity_months) VALUES
  ('bd100000-0000-0000-0000-000000000002','bb000000-0000-0000-0000-000000000001',
   '10 Group (months)','bc000000-0000-0000-0000-000000000001',10,40.00,3);

SELECT is(
  (SELECT validity_months FROM package_products WHERE id='bd100000-0000-0000-0000-000000000001'),
  2, 'weeks-only product: validity_months derived (round(10*12/52)=2)');
SELECT is(
  (SELECT validity_weeks FROM package_products WHERE id='bd100000-0000-0000-0000-000000000002'),
  13, 'months-only product: validity_weeks derived (round(3*52/12)=13)');

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date)
SELECT 'bf000000-0000-0000-0000-000000000001','bb000000-0000-0000-0000-000000000001',
       p.id,'bd100000-0000-0000-0000-000000000001','active','2026-09-01'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'pkgw-parent@test.local';

SELECT is(
  (SELECT start_date FROM parent_packages WHERE id='bf000000-0000-0000-0000-000000000001'),
  DATE '2026-09-01', 'active sale keeps the supplied start_date');
SELECT is(
  (SELECT validity_weeks FROM parent_packages WHERE id='bf000000-0000-0000-0000-000000000001'),
  10, 'validity_weeks snapshotted from the product');
SELECT is(
  (SELECT expires_on FROM parent_packages WHERE id='bf000000-0000-0000-0000-000000000001'),
  DATE '2026-11-10', 'expires_on = start_date + validity_weeks*7 (2026-09-01 + 70d)');

SELECT is(
  suggest_package_start(
    (SELECT p.id FROM parents p JOIN profiles pr ON pr.id=p.profile_id
      WHERE pr.email='pkgw-parent@test.local'),
    'bd100000-0000-0000-0000-000000000001'),
  DATE '2026-11-11', 'suggested start = current coverage expiry + 1 day');

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date)
SELECT 'bf000000-0000-0000-0000-000000000002','bb000000-0000-0000-0000-000000000001',
       p.id,'bd100000-0000-0000-0000-000000000001','pending','2026-12-01'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'pkgw-parent@test.local';

CREATE TEMP TABLE pkgw_ids AS
SELECT (SELECT p.id FROM parents p JOIN profiles pr ON pr.id=p.profile_id
         WHERE pr.email='pkgw-parent@test.local') AS parent1;

SELECT throws_ok($$
  UPDATE package_products SET validity_weeks = 20
   WHERE id='bd100000-0000-0000-0000-000000000001'
$$, '23514', NULL, 'a product''s validity_weeks cannot be edited');

SELECT throws_ok($$
  UPDATE parent_packages SET start_date = NULL
   WHERE id='bf000000-0000-0000-0000-000000000001'
$$, '23514', NULL, 'an active package with NULL start_date is impossible');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"be000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT throws_ok($$
  UPDATE parent_packages SET manual_extension_days = 365
   WHERE id='bf000000-0000-0000-0000-000000000001'
$$, '23514', NULL, 'parent cannot set manual_extension_days');
SELECT throws_ok($$
  UPDATE parent_packages SET holiday_extension_days = 9
   WHERE id='bf000000-0000-0000-0000-000000000001'
$$, '23514', NULL, 'parent cannot set holiday_extension_days');
SELECT throws_ok($$
  UPDATE parent_packages SET validity_weeks = 99
   WHERE id='bf000000-0000-0000-0000-000000000001'
$$, '23514', NULL, 'parent cannot edit the validity_weeks snapshot');
SELECT throws_ok($$
  UPDATE parent_packages SET start_date = '2027-01-01'
   WHERE id='bf000000-0000-0000-0000-000000000001'
$$, '23514', NULL, 'parent cannot move start_date on an active package');

SELECT throws_ok($$
  UPDATE parent_packages SET start_date = '2027-02-01'
   WHERE id='bf000000-0000-0000-0000-000000000002'
$$, '23514', NULL, 'parent cannot set start_date on a pending package');

RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bd000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT throws_ok($$
  UPDATE parent_packages SET start_date = '2027-01-01'
   WHERE id='bf000000-0000-0000-0000-000000000001'
$$, '23514', NULL, 'admin cannot move start_date on an active package');
SELECT lives_ok($$
  UPDATE parent_packages SET start_date = '2026-12-15'
   WHERE id='bf000000-0000-0000-0000-000000000002'
$$, 'admin may adjust start_date while the package is still pending');

RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
