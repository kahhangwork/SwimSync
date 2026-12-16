
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(29);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');


INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('ba000000-0000-0000-0000-000000000001','cov-a','Coverage Swim A','SWIM-CVGA'),
  ('ba000000-0000-0000-0000-000000000002','cov-b','Coverage Swim B','SWIM-CVGB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','bd000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','cov-admin-a@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Cov Admin A","role":"tenant_admin","is_coach":true,"tenant_id":"ba000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','bd000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','cov-coach@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Cov Coach","role":"coach","tenant_id":"ba000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','bb000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','cov-parent-1@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Cov Parent One","role":"parent"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','bb000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','cov-parent-2@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Cov Parent Two","role":"parent"}',
   app_now(), app_now(), '','','','');

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'ba000000-0000-0000-0000-000000000001'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email IN ('cov-parent-1@test.local','cov-parent-2@test.local');

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('bc000000-0000-0000-0000-000000000001','ba000000-0000-0000-0000-000000000001','Cov Group'),
  ('bc000000-0000-0000-0000-000000000002','ba000000-0000-0000-0000-000000000002','Cov B Group'),
  ('bc000000-0000-0000-0000-000000000003','ba000000-0000-0000-0000-000000000001','Cov Private');

INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count,
                              rate_per_lesson, validity_months) VALUES
  ('be000000-0000-0000-0000-000000000001','ba000000-0000-0000-0000-000000000001',
   '10 Private Lessons','bc000000-0000-0000-0000-000000000003',10,60.00,12),
  ('be000000-0000-0000-0000-000000000002','ba000000-0000-0000-0000-000000000001',
   '8 Any-Class Lessons',NULL,8,45.00,12),
  ('be000000-0000-0000-0000-000000000003','ba000000-0000-0000-0000-000000000002',
   'B 10 Lessons','bc000000-0000-0000-0000-000000000002',10,30.00,12);

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT 'bf000000-0000-0000-0000-000000000001', co.id, 'Cov Group Sat', 'saturday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 50.00, 'bc000000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
WHERE pr.email = 'cov-admin-a@test.local';

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT 'bf000000-0000-0000-0000-000000000002', co.id, 'Cov Private Sun', 'sunday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 70.00, 'bc000000-0000-0000-0000-000000000003'
FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
WHERE pr.email = 'cov-admin-a@test.local';

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT 'bf000000-0000-0000-0000-000000000003', co.id, 'Cov Group Wed', 'wednesday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 50.00, 'bc000000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
WHERE pr.email = 'cov-admin-a@test.local';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, created_by) VALUES
  ('b5000000-0000-0000-0000-000000000001','Cov Kid G','2018-01-01','assigned',
   'ba000000-0000-0000-0000-000000000001','bb000000-0000-0000-0000-000000000001'),
  ('b5000000-0000-0000-0000-000000000002','Cov Kid P','2018-02-02','assigned',
   'ba000000-0000-0000-0000-000000000001','bb000000-0000-0000-0000-000000000001'),
  ('b5000000-0000-0000-0000-000000000003','Cov Kid M','2018-03-03','assigned',
   'ba000000-0000-0000-0000-000000000001','bb000000-0000-0000-0000-000000000001'),
  ('b5000000-0000-0000-0000-000000000004','Cov Kid U','2018-04-04','unassigned',
   'ba000000-0000-0000-0000-000000000001','bb000000-0000-0000-0000-000000000001'),
  ('b5000000-0000-0000-0000-000000000005','Cov Kid N','2018-05-05','assigned',
   'ba000000-0000-0000-0000-000000000001','bb000000-0000-0000-0000-000000000002'),
  ('b5000000-0000-0000-0000-000000000006','Cov Kid Unclaimed','2018-06-06','unassigned',
   'ba000000-0000-0000-0000-000000000001','bd000000-0000-0000-0000-000000000001'),
  ('b5000000-0000-0000-0000-000000000007','Cov Kid X','2018-07-07','assigned',
   'ba000000-0000-0000-0000-000000000001','bb000000-0000-0000-0000-000000000001'),
  ('b5000000-0000-0000-0000-000000000008','Cov Kid Y','2018-08-08','assigned',
   'ba000000-0000-0000-0000-000000000001','bb000000-0000-0000-0000-000000000001');

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, s.sid FROM (VALUES
  ('b5000000-0000-0000-0000-000000000001'::uuid),
  ('b5000000-0000-0000-0000-000000000002'::uuid),
  ('b5000000-0000-0000-0000-000000000003'::uuid),
  ('b5000000-0000-0000-0000-000000000004'::uuid),
  ('b5000000-0000-0000-0000-000000000007'::uuid),
  ('b5000000-0000-0000-0000-000000000008'::uuid)) AS s(sid),
  parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'cov-parent-1@test.local';

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'b5000000-0000-0000-0000-000000000005'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'cov-parent-2@test.local';

INSERT INTO student_class_enrolments (student_id, class_id) VALUES
  ('b5000000-0000-0000-0000-000000000001','bf000000-0000-0000-0000-000000000001'),
  ('b5000000-0000-0000-0000-000000000002','bf000000-0000-0000-0000-000000000002'),
  ('b5000000-0000-0000-0000-000000000003','bf000000-0000-0000-0000-000000000001'),
  ('b5000000-0000-0000-0000-000000000005','bf000000-0000-0000-0000-000000000001'),
  ('b5000000-0000-0000-0000-000000000007','bf000000-0000-0000-0000-000000000001'),
  ('b5000000-0000-0000-0000-000000000007','bf000000-0000-0000-0000-000000000002'),
  ('b5000000-0000-0000-0000-000000000008','bf000000-0000-0000-0000-000000000001'),
  ('b5000000-0000-0000-0000-000000000008','bf000000-0000-0000-0000-000000000003');
INSERT INTO student_class_enrolments (student_id, class_id, is_active, unenrolled_at) VALUES
  ('b5000000-0000-0000-0000-000000000003','bf000000-0000-0000-0000-000000000002', FALSE, app_now());

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id)
SELECT 'b7000000-0000-0000-0000-000000000001',
       'ba000000-0000-0000-0000-000000000001', p.id,
       'be000000-0000-0000-0000-000000000001'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'cov-parent-1@test.local';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bd000000-0000-0000-0000-000000000001","role":"authenticated"}';
UPDATE parent_packages SET status = 'active'
 WHERE id = 'b7000000-0000-0000-0000-000000000001';
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bd000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT is(
  (SELECT c.coverage FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000001'),
  'ad_hoc',
  '⚠ a Group-only child of a Private-package family is AD HOC, not "10 left"');

SELECT is(
  (SELECT c.coverage || ':' || c.lessons_remaining::text FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000002'),
  'package:10',
  'the Private-class child is covered, 10 lessons left');

SELECT ok(
  NOT (SELECT c.low FROM student_package_coverage() c
        WHERE c.student_id = 'b5000000-0000-0000-0000-000000000002'),
  '10 lessons left is NOT low at the default threshold of 2');

UPDATE tenants SET low_package_lessons = 20
 WHERE id = 'ba000000-0000-0000-0000-000000000001';
SELECT ok(
  (SELECT c.low FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000002'),
  '…and IS low once the business raises its own threshold to 20 — the flag is '
  'per-tenant, not a constant SwimSync picks');

UPDATE tenants SET low_package_lessons = DEFAULT
 WHERE id = 'ba000000-0000-0000-0000-000000000001';

SELECT is(
  (SELECT c.coverage FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000003'),
  'ad_hoc',
  'an INACTIVE enrolment in a covered class does not cover — only the class '
  'the child attends NOW counts');

SELECT is(
  (SELECT c.coverage FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000007'),
  'mixed',
  'a child in a covered category AND an uncovered one reads ''mixed''');

SELECT is(
  (SELECT c.coverage FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000008'),
  'ad_hoc',
  'two classes in the SAME category is one category — ad_hoc, never ''mixed''');

SELECT is(
  (SELECT c.coverage || ':' || c.lessons_remaining::text FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000004'),
  'package:10',
  'a child with NO enrolments falls back to "family holds a package here"');

SELECT is(
  (SELECT c.coverage FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000005'),
  'ad_hoc',
  'a family with no package at all is ad hoc (lessons_remaining NULL)');

SELECT is(
  (SELECT c.lessons_remaining FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000005'),
  NULL,
  'ad hoc carries NULL, not 0 — "no pool" is not "an empty pool"');

SELECT is(
  (SELECT count(*)::int FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000006'),
  0, 'an unclaimed child returns NO row — no family, no payment method');

RESET ROLE;
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id)
SELECT 'b7000000-0000-0000-0000-000000000002',
       'ba000000-0000-0000-0000-000000000001', p.id,
       'be000000-0000-0000-0000-000000000002'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'cov-parent-2@test.local';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bd000000-0000-0000-0000-000000000001","role":"authenticated"}';
UPDATE parent_packages SET status = 'active'
 WHERE id = 'b7000000-0000-0000-0000-000000000002';

SELECT is(
  (SELECT c.coverage || ':' || c.lessons_remaining::text FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000005'),
  'package:8',
  'a NULL-category package covers every class — the control child flips to package:8');

RESET ROLE;
UPDATE parent_packages SET value_remaining = 0
 WHERE id = 'b7000000-0000-0000-0000-000000000002';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bd000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(
  (SELECT c.coverage || ':' || c.lessons_remaining::text FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000005'),
  'package:0',
  '⚠ an EXHAUSTED active package is "Package · 0 left", never "Ad-hoc" — '
  'coverage is category + date, not the engine''s affordability rule');

RESET ROLE;
UPDATE parent_packages
   SET expires_on = '2026-09-14'::date
 WHERE id = 'b7000000-0000-0000-0000-000000000002';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bd000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(
  (SELECT c.coverage FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000005'),
  'ad_hoc',
  'a date-expired package (status still active) does NOT cover — filtered in SQL, '
  'not left to each caller');

RESET ROLE;
UPDATE parent_packages
   SET start_date = '2026-10-15'::date,
       expires_on = '2027-01-13'::date
 WHERE id = 'b7000000-0000-0000-0000-000000000002';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bd000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(
  (SELECT c.coverage FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000005'),
  'ad_hoc',
  'a future-start package does not cover until its start date arrives');

SELECT is(
  (SELECT c.lessons_remaining FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000002'),
  (SELECT c.lessons_remaining FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000004'),
  'siblings read the SAME family pool — the count is shared, not per child');

SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(
  (SELECT c.coverage || ':' || c.lessons_remaining::text FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000002'),
  'package:10',
  '⚠ RLS PARITY: the parent-role verdict for their covered child matches the admin''s');

SELECT is(
  (SELECT c.coverage FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000001'),
  'ad_hoc',
  '⚠ RLS PARITY: the parent-role verdict for the Group-only child matches too');

SELECT is(
  (SELECT count(*)::int FROM student_package_coverage() c),
  6, 'a parent sees exactly their own six children — nobody else''s');

SET LOCAL "request.jwt.claims" TO '{"sub":"bb000000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT is(
  (SELECT count(*)::int FROM student_package_coverage() c),
  1, 'parent 2 sees exactly one child');

SET LOCAL "request.jwt.claims" TO '{"sub":"bd000000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT is(
  (SELECT count(*)::int FROM student_package_coverage() c
    WHERE c.coverage <> 'ad_hoc'),
  0, '⚠ a coach caller gets NO package verdict — family money stays invisible');

SELECT is(
  (SELECT count(*)::int FROM student_package_coverage() c
    WHERE c.lessons_remaining IS NOT NULL),
  0, '…and no lesson counts either');

RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM student_package_coverage() $$,
  '42501', NULL, 'anon has no EXECUTE on student_package_coverage (§7.39)');
RESET ROLE;

SELECT is(
  (SELECT count(*)::int FROM pg_proc
    WHERE proname = 'student_package_coverage'
      AND prosrc ~* 'live_value_remaining\s*>=\s*rate_per_lesson'),
  0, 'the coverage predicate contains NO affordability comparison');

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id)
SELECT 'b7000000-0000-0000-0000-000000000003',
       'ba000000-0000-0000-0000-000000000001', p.id,
       'be000000-0000-0000-0000-000000000002'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'cov-parent-1@test.local';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"bd000000-0000-0000-0000-000000000001","role":"authenticated"}';
UPDATE parent_packages SET status = 'active'
 WHERE id = 'b7000000-0000-0000-0000-000000000003';

SELECT is(
  (SELECT c.coverage || ':' || c.lessons_remaining::text FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000002'),
  'package:18',
  'two live packages that both cover a child read as ONE family sum (10 Private + 8 any-class), never the larger one (§7.161)');

SELECT is(
  (SELECT c.coverage || ':' || c.lessons_remaining::text FROM student_package_coverage() c
    WHERE c.student_id = 'b5000000-0000-0000-0000-000000000001'),
  'package:8',
  'the Group-only sibling sums only the package that covers Group — the Private one never joins its count (§7.161)');
RESET ROLE;

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'ba000000-0000-0000-0000-000000000002'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'cov-parent-1@test.local';
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count,
                              rate_per_lesson, validity_months) VALUES
  ('be000000-0000-0000-0000-000000000004','ba000000-0000-0000-0000-000000000002',
   'B Any-Class Short',NULL,4,30.00,1);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id)
SELECT 'b7000000-0000-0000-0000-000000000004',
       'ba000000-0000-0000-0000-000000000002', p.id,
       'be000000-0000-0000-0000-000000000004'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email = 'cov-parent-1@test.local';
UPDATE parent_packages SET status = 'active'
 WHERE id = 'b7000000-0000-0000-0000-000000000004';

SELECT is(
  (SELECT status::text FROM parent_packages WHERE id = 'b7000000-0000-0000-0000-000000000004'),
  'active',
  'fixture: the family also holds a live, sooner-expiring any-class package in ANOTHER business');

SELECT is(
  (SELECT pp.tenant_id FROM parent_packages pp
    WHERE pp.id = holiday_covering_package('b5000000-0000-0000-0000-000000000002', app_today(),
                    'bc000000-0000-0000-0000-000000000003', 'ba000000-0000-0000-0000-000000000001')),
  'ba000000-0000-0000-0000-000000000001'::uuid,
  'the holiday/cancel resolver never returns another business''s package for this business''s lesson (§7.190)');

SELECT * FROM finish();
ROLLBACK;
