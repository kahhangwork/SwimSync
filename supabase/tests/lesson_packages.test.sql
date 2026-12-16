
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(32);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');


INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('aa000000-0000-0000-0000-000000000001','pkg-a','Packages Swim A','SWIM-PKGA'),
  ('aa000000-0000-0000-0000-000000000002','pkg-b','Packages Swim B','SWIM-PKGB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','ad000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','pkg-admin-a@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Pkg Admin A","role":"tenant_admin","is_coach":true,"tenant_id":"aa000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','ad000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','pkg-admin-b@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Pkg Admin B","role":"tenant_admin","tenant_id":"aa000000-0000-0000-0000-000000000002"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','ab000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','pkg-parent-1@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Pkg Parent One","role":"parent"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','ab000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','pkg-parent-2@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Pkg Parent Two","role":"parent"}',
   app_now(), app_now(), '','','','');

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'aa000000-0000-0000-0000-000000000001'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'pkg-parent-1@test.local';

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('cc000000-0000-0000-0000-000000000001','aa000000-0000-0000-0000-000000000001','Group'),
  ('cc000000-0000-0000-0000-000000000002','aa000000-0000-0000-0000-000000000002','Group');

INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count,
                              rate_per_lesson, validity_months) VALUES
  ('dd000000-0000-0000-0000-000000000001','aa000000-0000-0000-0000-000000000001',
   '10 Group Lessons','cc000000-0000-0000-0000-000000000001',10,40.00,12),
  ('dd000000-0000-0000-0000-000000000003','aa000000-0000-0000-0000-000000000001',
   '10 Group Lessons (batch 2)','cc000000-0000-0000-0000-000000000001',10,40.00,12),
  ('dd000000-0000-0000-0000-000000000002','aa000000-0000-0000-0000-000000000002',
   'B''s Package','cc000000-0000-0000-0000-000000000002',10,35.00,12);

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM class_categories c
    WHERE c.tenant_id = t.id AND lower(trim(c.name)) = 'default group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT 'ee000000-0000-0000-0000-000000000001', co.id, 'Group Sat', 'saturday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 50.00, 'cc000000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
WHERE pr.email = 'pkg-admin-a@test.local';

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT 'ee000000-0000-0000-0000-000000000002', co.id, 'Other Cat Sun', 'sunday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 50.00,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = co.tenant_id
           AND lower(trim(cc.name)) = 'default group')
FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
WHERE pr.email = 'pkg-admin-a@test.local';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, created_by)
VALUES ('55000000-0000-0000-0000-000000000001','Pkg Kid','2018-05-05','assigned',
        'aa000000-0000-0000-0000-000000000001','ab000000-0000-0000-0000-000000000001');
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '55000000-0000-0000-0000-000000000001'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'pkg-parent-1@test.local';

SELECT is(
  (SELECT count(*)::int FROM pg_class
    WHERE relname IN ('class_categories','package_products','parent_packages','package_applications')
      AND relnamespace = 'public'::regnamespace AND NOT relrowsecurity),
  0, 'all four package tables have ROW LEVEL SECURITY enabled');

SELECT throws_ok($$
  INSERT INTO package_products (tenant_id, name, lesson_count, rate_per_lesson, validity_months)
  VALUES ('aa000000-0000-0000-0000-000000000001','Free forever',10,0,12)
$$, '23514', NULL, 'a $0-rate product is refused by the DB (an infinite package)');

SELECT throws_ok($$
  INSERT INTO package_products (tenant_id, name, lesson_count, rate_per_lesson, validity_months)
  VALUES ('aa000000-0000-0000-0000-000000000001','Zero lessons',0,40,12)
$$, '23514', NULL, 'a 0-lesson product is refused');

SELECT throws_ok($$
  UPDATE package_products SET rate_per_lesson = 1.00
  WHERE id = 'dd000000-0000-0000-0000-000000000001'
$$, '23514', NULL, 'product money terms are immutable — a price change is a new product');

SELECT lives_ok($$
  UPDATE package_products SET name = '10 Group Lessons (renamed)'
  WHERE id = 'dd000000-0000-0000-0000-000000000001'
$$, 'product name stays editable');

SELECT throws_ok($$
  UPDATE classes SET category_id = 'cc000000-0000-0000-0000-000000000002'
  WHERE id = 'ee000000-0000-0000-0000-000000000001'
$$, '23514', NULL, 'a class cannot take ANOTHER business''s category');


CREATE TEMP TABLE pkg_test_ids AS
SELECT
  (SELECT p.id FROM parents p JOIN profiles pr ON pr.id = p.profile_id
    WHERE pr.email = 'pkg-parent-1@test.local') AS parent1,
  (SELECT p.id FROM parents p JOIN profiles pr ON pr.id = p.profile_id
    WHERE pr.email = 'pkg-parent-2@test.local') AS parent2;
GRANT SELECT ON pkg_test_ids TO authenticated;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ab000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT lives_ok($$
  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status,
                               rate_per_lesson, total_value, value_remaining)
  SELECT 'ff000000-0000-0000-0000-000000000001',
         'aa000000-0000-0000-0000-000000000001', p.id,
         'dd000000-0000-0000-0000-000000000001', 'active', 0.01, 0.01, 0.01
  FROM parents p JOIN profiles pr ON pr.id = p.profile_id
  WHERE pr.email = 'pkg-parent-1@test.local'
  RETURNING id
$$, 'a parent can request a package and read the row straight back (§7.1)');

SELECT is(
  (SELECT status FROM parent_packages WHERE id = 'ff000000-0000-0000-0000-000000000001'),
  'pending', 'the request is PENDING no matter what the insert claimed');

SELECT is(
  (SELECT value_remaining FROM parent_packages WHERE id = 'ff000000-0000-0000-0000-000000000001'),
  400.00::numeric, 'terms are snapshotted from the PRODUCT (10 × $40), not from the client');

SELECT throws_ok($$
  INSERT INTO parent_packages (tenant_id, parent_id, product_id)
  SELECT 'aa000000-0000-0000-0000-000000000001', parent2,
         'dd000000-0000-0000-0000-000000000001'
  FROM pkg_test_ids
$$, '42501', 'new row violates row-level security policy for table "parent_packages"', 'a parent cannot request a package FOR ANOTHER PARENT');

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id)
SELECT 'ff000000-0000-0000-0000-000000000002',
       'aa000000-0000-0000-0000-000000000001', p.id,
       'dd000000-0000-0000-0000-000000000003'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'pkg-parent-1@test.local';

SELECT is((SELECT count(*)::int FROM parent_packages), 2,
  'a parent sees exactly their own packages');

SELECT throws_ok($$
  UPDATE parent_packages SET status = 'active'
  WHERE id = 'ff000000-0000-0000-0000-000000000001'
$$, '23514', NULL, 'a parent cannot CONFIRM their own request — that is the admin''s proof-of-payment step');

SELECT lives_ok($$
  UPDATE parent_packages SET status = 'cancelled'
  WHERE id = 'ff000000-0000-0000-0000-000000000002'
$$, 'a parent can withdraw their own pending request');

SELECT is(
  (SELECT status FROM parent_packages WHERE id = 'ff000000-0000-0000-0000-000000000002'),
  'cancelled', 'the withdrawn request is cancelled, not deleted — history survives');

SET LOCAL "request.jwt.claims" TO '{"sub":"ad000000-0000-0000-0000-000000000002","role":"authenticated"}';

SELECT is(
  (SELECT count(*)::int FROM package_products
    WHERE tenant_id = 'aa000000-0000-0000-0000-000000000001'),
  0, 'tenant B''s admin sees NONE of tenant A''s products');

SET LOCAL "request.jwt.claims" TO '{"sub":"ad000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT lives_ok($$
  UPDATE parent_packages SET status = 'active'
  WHERE id = 'ff000000-0000-0000-0000-000000000001'
$$, 'the business''s admin confirms the request');

SELECT is(
  (SELECT expires_on FROM parent_packages WHERE id = 'ff000000-0000-0000-0000-000000000001'),
  ('2026-09-15'::date + 52 * 7),
  'expiry = start date (SGT confirmation) + validity_weeks*7');

SELECT throws_ok($$
  UPDATE parent_packages SET value_remaining = 999.00
  WHERE id = 'ff000000-0000-0000-0000-000000000001'
$$, '23514', NULL, 'even the admin cannot edit a balance — billing moves money, people do not');

SELECT throws_ok($$
  UPDATE parent_packages SET status = 'pending'
  WHERE id = 'ff000000-0000-0000-0000-000000000001'
$$, '23514', NULL, 'active cannot go back to pending');

SELECT lives_ok($$
  UPDATE package_products SET is_active = FALSE
  WHERE id = 'dd000000-0000-0000-0000-000000000001'
$$, 'the admin retires the product');

SELECT throws_ok($$
  INSERT INTO parent_packages (tenant_id, parent_id, product_id)
  SELECT 'aa000000-0000-0000-0000-000000000001', pp.parent_id, 'dd000000-0000-0000-0000-000000000001'
  FROM parent_packages pp WHERE pp.id = 'ff000000-0000-0000-0000-000000000001'
$$, '23514', NULL, 'a retired product cannot be bought');

SELECT lives_ok($$
  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status)
  SELECT 'ff000000-0000-0000-0000-000000000003',
         'aa000000-0000-0000-0000-000000000001', pp.parent_id,
         'dd000000-0000-0000-0000-000000000003', 'active'
  FROM parent_packages pp WHERE pp.id = 'ff000000-0000-0000-0000-000000000001'
$$, 'the admin records a direct sale as active immediately');

SELECT is(
  (SELECT (status = 'active' AND expires_on IS NOT NULL AND confirmed_at IS NOT NULL)
     FROM parent_packages WHERE id = 'ff000000-0000-0000-0000-000000000003'),
  TRUE, 'a direct sale is confirmed and dated on creation');

RESET ROLE;

INSERT INTO lesson_sessions (id, class_id, session_date) VALUES
  ('66000000-0000-0000-0000-000000000001','ee000000-0000-0000-0000-000000000001',
   '2026-09-15'::date),
  ('66000000-0000-0000-0000-000000000002','ee000000-0000-0000-0000-000000000002',
   '2026-09-15'::date);
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('66000000-0000-0000-0000-000000000001','55000000-0000-0000-0000-000000000001',
   'present','ad000000-0000-0000-0000-000000000001'),
  ('66000000-0000-0000-0000-000000000002','55000000-0000-0000-0000-000000000001',
   'present','ad000000-0000-0000-0000-000000000001');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ad000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT is(
  (SELECT value_remaining FROM parent_packages
    WHERE id = 'ff000000-0000-0000-0000-000000000001'),
  360.00::numeric,
  'the STORED balance moved at marking — one locked-rate draw ($40, not the class''s $50)');

SELECT is(
  (SELECT live_value_remaining FROM package_live_balances()
    WHERE parent_package_id = 'ff000000-0000-0000-0000-000000000001'),
  360.00::numeric,
  'the LIVE balance IS the stored one — nothing is left to simulate');

SELECT is(
  (SELECT live_lessons_remaining FROM package_live_balances()
    WHERE parent_package_id = 'ff000000-0000-0000-0000-000000000001'),
  9, 'the derived counter reads 9 of 10');

SELECT is(
  (SELECT live_value_remaining FROM package_live_balances()
    WHERE parent_package_id = 'ff000000-0000-0000-0000-000000000003'),
  400.00::numeric,
  'FIFO: the second package is untouched while the first can pay, and the '
  'uncategorized class''s lesson drew from NEITHER (out of scope bills ad-hoc)');

SET LOCAL "request.jwt.claims" TO '{"sub":"ab000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT is(
  (SELECT count(*)::int FROM package_live_balances()), 2,
  'SECURITY INVOKER: a parent computes over exactly their own active packages');

RESET ROLE;

SELECT throws_ok($$
  UPDATE parent_packages SET value_remaining = -1
  WHERE id = 'ff000000-0000-0000-0000-000000000003'
$$, '23514', NULL, 'the floor at zero is a constraint, not engine etiquette');

SELECT throws_ok($$
  UPDATE parent_packages SET value_remaining = 999999
  WHERE id = 'ff000000-0000-0000-0000-000000000003'
$$, '23514', NULL, 'a restore cannot overfill past the package''s total value');

SELECT is(
  (SELECT COALESCE(string_agg(c.column_name, ', ' ORDER BY c.column_name), '')
     FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = 'parent_packages'
      AND NOT EXISTS (
        SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
         WHERE t.tgrelid = 'public.parent_packages'::regclass AND NOT t.tgisinternal
           AND t.tgtype & 2 = 2 AND t.tgtype & 16 = 16
           AND p.prosrc ~ ('\m' || c.column_name || '\M'))),
  '',
  'every parent_packages column is named by a BEFORE UPDATE guard — a parent can write any column it is not (§7.157: pin it in enforce_parent_package_lifecycle)');

SELECT * FROM finish();
ROLLBACK;
