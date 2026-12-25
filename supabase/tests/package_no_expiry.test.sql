
BEGIN;
SELECT set_config('swimsync.now', '2026-12-22 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(48);
SELECT is(app_today(), '2026-12-22'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('9e000000-0000-0000-0000-000000000001','nx','No Expiry','SWIM-NXPY');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','9e100000-0000-0000-0000-000000000001',
   'authenticated','authenticated','nx-admin@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"NX Admin","role":"tenant_admin","tenant_id":"9e000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','9e100000-0000-0000-0000-000000000002',
   'authenticated','authenticated','nx-parent@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}','{"full_name":"NX Parent","role":"parent"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','9e100000-0000-0000-0000-000000000003',
   'authenticated','authenticated','nx-platform@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}','{"full_name":"NX Platform","role":"parent"}',
   app_now(), app_now(), '','','','');
UPDATE profiles SET role = 'platform_admin' WHERE id = '9e100000-0000-0000-0000-000000000003';

CREATE TEMP TABLE nx AS
SELECT p.id AS parent FROM parents p WHERE p.profile_id = '9e100000-0000-0000-0000-000000000002';
GRANT SELECT ON nx TO PUBLIC;
INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT parent, '9e000000-0000-0000-0000-000000000001' FROM nx;

INSERT INTO absence_charge_terms (tenant_id, enabled, notice_hours, changed_by) VALUES ('9e000000-0000-0000-0000-000000000001', true, 4, '9e100000-0000-0000-0000-000000000001');
INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson, validity_weeks, no_expiry) VALUES
  ('9e200000-0000-0000-0000-000000000001','9e000000-0000-0000-0000-000000000001','Dated',10,30.00,10,false),
  ('9e200000-0000-0000-0000-000000000002','9e000000-0000-0000-0000-000000000001','Undated',10,30.00,10,true);

SELECT is((SELECT array_agg(no_expiry ORDER BY id) FROM package_products
            WHERE tenant_id = '9e000000-0000-0000-0000-000000000001'),
  ARRAY[false, true], 'PRECONDITION: one dated and one undated product');

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date, no_expiry)
SELECT '9e300000-0000-0000-0000-000000000001','9e000000-0000-0000-0000-000000000001',
       parent,'9e200000-0000-0000-0000-000000000001','active','2026-12-01',true FROM nx;
SELECT is((SELECT no_expiry::text || '/' || expires_on FROM parent_packages
            WHERE id = '9e300000-0000-0000-0000-000000000001'),
  'false/2027-02-09', 'a sale of a dated product keeps its end date even when the request says otherwise');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"9e100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT ok(has_admin_area('9e000000-0000-0000-0000-000000000001','packages','edit'),
  'PRECONDITION: the admin may edit packages');
SELECT lives_ok($$
  INSERT INTO package_products (tenant_id, name, lesson_count, rate_per_lesson, validity_weeks, no_expiry)
  VALUES ('9e000000-0000-0000-0000-000000000001','Mine open',5,30.00,5,true)
$$, 'an admin can offer a product without an end date');
SELECT lives_ok($$
  INSERT INTO package_products (tenant_id, name, lesson_count, rate_per_lesson, validity_weeks)
  VALUES ('9e000000-0000-0000-0000-000000000001','Mine',5,30.00,5)
$$, 'the same product with an end date is accepted');
SELECT throws_ok($$
  UPDATE package_products SET no_expiry = true WHERE id = '9e200000-0000-0000-0000-000000000001'
$$, '23514', 'A package product''s terms cannot be edited. Retire it (is_active = false) and create a new one.',
  'an admin cannot turn it on for an existing product');
SELECT throws_ok($$
  INSERT INTO parent_packages (tenant_id, parent_id, product_id, status, no_expiry)
  SELECT '9e000000-0000-0000-0000-000000000001', parent, '9e200000-0000-0000-0000-000000000001','active',true FROM nx
$$, '23514', 'Whether a package has an end date is part of what the business sells, not set on the sale.',
  'an admin cannot set it on a sale');
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = true WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'A package''s end date is removed or restored by the system, not edited directly.',
  'an admin cannot set it on a held package');

SET LOCAL "request.jwt.claims" TO '{"sub":"9e100000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM parent_packages WHERE id = '9e300000-0000-0000-0000-000000000001'), 1,
  'PRECONDITION: the parent can see the package');
SELECT throws_ok($$
  INSERT INTO parent_packages (tenant_id, parent_id, product_id, no_expiry)
  SELECT '9e000000-0000-0000-0000-000000000001', parent, '9e200000-0000-0000-0000-000000000001', true FROM nx
$$, '23514', 'Whether a package has an end date is part of what the business sells, not set on the sale.',
  'a parent cannot set it on a request');
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = true WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'A package''s end date is removed or restored by the system, not edited directly.',
  'a parent cannot set it on a held package');
SELECT lives_ok($$
  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id)
  SELECT '9e300000-0000-0000-0000-000000000002','9e000000-0000-0000-0000-000000000001', parent,
         '9e200000-0000-0000-0000-000000000002' FROM nx
$$, 'a parent requests the undated product without naming the setting');

SET LOCAL "request.jwt.claims" TO '{"sub":"9e100000-0000-0000-0000-000000000003","role":"authenticated"}';
SELECT ok(is_platform_admin(), 'PRECONDITION: signed in as the platform admin');
SELECT lives_ok($$
  INSERT INTO package_products (tenant_id, name, lesson_count, rate_per_lesson, validity_weeks, no_expiry)
  VALUES ('9e000000-0000-0000-0000-000000000001','Platform',5,30.00,5,true)
$$, 'a platform admin can offer one too');
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = true WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'A package''s end date is removed or restored by the system, not edited directly.',
  'a platform admin cannot set it on a held package');
RESET ROLE;

SELECT is((SELECT status || '/' || no_expiry FROM parent_packages WHERE id = '9e300000-0000-0000-0000-000000000002'),
  'pending/true', 'the request copied the setting from its product');
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = false WHERE id = '9e300000-0000-0000-0000-000000000002'
$$, '23514', 'Only an active package can have its end date removed or restored.', 'a pending package cannot change it');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"9e100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT lives_ok($$
  UPDATE parent_packages SET status = 'active', start_date = '2026-12-20'
   WHERE id = '9e300000-0000-0000-0000-000000000002'
$$, 'the admin confirms the undated request');
RESET ROLE;
SELECT is((SELECT status || '/' || start_date || '/' || coalesce(expires_on::text,'none') || '/' || validity_weeks
             FROM parent_packages WHERE id = '9e300000-0000-0000-0000-000000000002'),
  'active/2026-12-20/none/10', 'it is active with a start, no end date and its placeholder weeks');
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = false WHERE id = '9e300000-0000-0000-0000-000000000002'
$$, '23514', 'This package was sold without an end date, so there is none to restore.',
  'placeholder weeks never become an end date');
SELECT throws_ok($$
  UPDATE parent_packages SET expires_on = '2027-01-01' WHERE id = '9e300000-0000-0000-0000-000000000002'
$$, '23514', 'new row for relation "parent_packages" violates check constraint "parent_packages_active_dates"',
  'an active undated package cannot hold an end date');

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date)
SELECT '9e300000-0000-0000-0000-000000000003','9e000000-0000-0000-0000-000000000001', parent,
       '9e200000-0000-0000-0000-000000000002','active','2026-12-22' FROM nx;
SELECT is((SELECT no_expiry::text || '/' || coalesce(expires_on::text,'none') FROM parent_packages
            WHERE id = '9e300000-0000-0000-0000-000000000003'),
  'true/none', 'a direct sale of the undated product has no end date');
SELECT throws_ok($$
  UPDATE parent_packages SET expires_on = NULL WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'new row for relation "parent_packages" violates check constraint "parent_packages_active_dates"',
  'an active dated package cannot lose its end date without the setting');

UPDATE parent_packages SET holiday_extension_days = 7, cancel_extension_days = 3, manual_extension_days = 14,
       expires_on = '2027-03-05' WHERE id = '9e300000-0000-0000-0000-000000000001';
CREATE TEMP TABLE before_removal AS
SELECT to_jsonb(pp) AS row FROM parent_packages pp WHERE id = '9e300000-0000-0000-0000-000000000001';
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = true, manual_extension_days = 21
   WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'Removing or restoring an end date changes nothing else on the package.',
  'removing an end date cannot change the extension days with it');
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = true, holiday_extension_days = 0 WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'Removing or restoring an end date changes nothing else on the package.', 'nor the holiday days');
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = true, cancel_extension_days = 0 WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'Removing or restoring an end date changes nothing else on the package.', 'nor the cancelled lesson days');
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = true, start_date = '2026-12-02' WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'Removing or restoring an end date changes nothing else on the package.', 'nor the start date');
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = true, status = 'cancelled' WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'Only an active package can have its end date removed or restored.', 'nor cancel it');
SELECT lives_ok($$
  UPDATE parent_packages SET no_expiry = true WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, 'the system removes an end date');
SELECT is((SELECT to_jsonb(pp) - 'no_expiry' - 'expires_on' FROM parent_packages pp
            WHERE id = '9e300000-0000-0000-0000-000000000001'),
  (SELECT row - 'no_expiry' - 'expires_on' FROM before_removal),
  'removing it keeps the weeks, extension days and everything else');
SELECT is((SELECT no_expiry::text || '/' || coalesce(expires_on::text,'none') FROM parent_packages
            WHERE id = '9e300000-0000-0000-0000-000000000001'),
  'true/none', 'the package now has no end date');
SELECT throws_ok($$
  UPDATE parent_packages SET manual_extension_days = 21 WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'A package without an end date cannot be extended.', 'its manual days cannot change while it has no end date');
SELECT throws_ok($$
  UPDATE parent_packages SET holiday_extension_days = 14 WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'A package without an end date cannot be extended.', 'nor its holiday days');
SELECT throws_ok($$
  UPDATE parent_packages SET cancel_extension_days = 0 WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'A package without an end date cannot be extended.', 'nor its cancelled lesson days');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"9e100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = false WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'A package''s end date is removed or restored by the system, not edited directly.',
  'an admin cannot restore it directly');
SET LOCAL "request.jwt.claims" TO '{"sub":"9e100000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = false WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'A package''s end date is removed or restored by the system, not edited directly.',
  'nor can the parent');
RESET ROLE;
SELECT lives_ok($$
  UPDATE parent_packages SET no_expiry = false WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, 'the system restores it');
SELECT is((SELECT to_jsonb(pp) FROM parent_packages pp WHERE id = '9e300000-0000-0000-0000-000000000001'),
  (SELECT row FROM before_removal), 'restoring returns the exact package, end date included');

UPDATE parent_packages SET expires_on = '2027-03-06' WHERE id = '9e300000-0000-0000-0000-000000000001';
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = true WHERE id = '9e300000-0000-0000-0000-000000000001'
$$, '23514', 'This package''s end date does not match its terms, so it could not be restored later.',
  'an end date that could not be restored exactly is not removed');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"9e100000-0000-0000-0000-000000000001","role":"authenticated"}';
CREATE TEMP TABLE carried AS
SELECT record_carried_over_package((SELECT parent FROM nx), '9e200000-0000-0000-0000-000000000001', '2026-11-01', 4) AS id;
RESET ROLE;
SELECT is((SELECT count(*)::int FROM parent_packages WHERE id = (SELECT id FROM carried) AND carried_over_start = '2026-11-01'), 1,
  'the admin brings in a package bought earlier');
SELECT is((SELECT start_date || '/' || expires_on FROM parent_packages WHERE id = (SELECT id FROM carried)),
  '2026-12-22/2027-01-10', 'PRECONDITION: its end date counts from the original start');
UPDATE parent_packages SET no_expiry = true WHERE id = (SELECT id FROM carried);
SELECT is((SELECT expires_on FROM parent_packages WHERE id = (SELECT id FROM carried)), NULL::date,
  'its end date can be removed');
UPDATE parent_packages SET no_expiry = false WHERE id = (SELECT id FROM carried);
SELECT is((SELECT expires_on FROM parent_packages WHERE id = (SELECT id FROM carried)), '2027-01-10'::date,
  'and restored from the original start, not the day it was brought in');

SET LOCAL ROLE authenticated;
SELECT lives_ok($$
  UPDATE parent_packages SET status = 'cancelled' WHERE id = '9e300000-0000-0000-0000-000000000003'
$$, 'the admin cancels an undated package');
RESET ROLE;
SELECT is((SELECT status || '/' || no_expiry FROM parent_packages WHERE id = '9e300000-0000-0000-0000-000000000003'),
  'cancelled/true', 'it stays recorded as undated');
SELECT throws_ok($$
  UPDATE parent_packages SET expires_on = '2027-01-01' WHERE id = '9e300000-0000-0000-0000-000000000003'
$$, '23514', 'new row for relation "parent_packages" violates check constraint "parent_packages_active_dates"',
  'and cannot gain an end date afterwards');
SELECT throws_ok($$
  UPDATE parent_packages SET no_expiry = false WHERE id = '9e300000-0000-0000-0000-000000000003'
$$, '23514', 'Only an active package can have its end date removed or restored.', 'a cancelled package cannot change it');

SELECT * FROM finish();
ROLLBACK;
