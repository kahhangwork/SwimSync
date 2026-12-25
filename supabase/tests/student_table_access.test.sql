BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(103);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('16000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;

CREATE FUNCTION pg_temp.q(patch jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{
    "search":"","searchField":"student","statusFilter":"Active",
    "lowOnly":false,"unclaimedOnly":false,"filters":{},
    "sort":{"key":"full_name","dir":"asc"},"offset":0,"limit":50
  }'::jsonb || patch
$$;

CREATE FUNCTION pg_temp.denied(persona text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  RETURN NEXT throws_ok(
    'SELECT public.student_table_page(pg_temp.q())',
    '42501', 'insufficient_privilege', persona || ' cannot read pages or counts');
  RETURN NEXT throws_ok(
    'SELECT public.student_table_choices(pg_temp.q(), ''full_name'')',
    '42501', 'insufficient_privilege', persona || ' cannot enumerate names');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.denied(text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-students-a', 'TAP Students A', 'SWIM-TA16'),
  (pg_temp.sid(2), 'tap-students-b', 'TAP Students B', 'SWIM-TB16');

CREATE FUNCTION pg_temp.make_user(n integer, label text, kind text,
  business integer DEFAULT NULL, role_name text DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  )
  VALUES (
    '00000000-0000-0000-0000-000000000000', pg_temp.sid(n),
    'authenticated', 'authenticated', 'tap-students-' || n || '@test.local',
    crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
    jsonb_strip_nulls(jsonb_build_object(
      'full_name', label, 'role', kind, 'tenant_id', pg_temp.sid(business),
      'admin_role_id', (SELECT id FROM tenant_roles
        WHERE tenant_id = pg_temp.sid(business) AND name = role_name)
    )), app_now(), app_now(), '', '', '', ''
  )
$$;

SELECT pg_temp.make_user(10, 'Owner A', 'tenant_admin', 1);
SELECT pg_temp.make_user(11, 'Owner B', 'tenant_admin', 2);
SELECT pg_temp.make_user(12, 'Coach A', 'coach', 1);
SELECT pg_temp.make_user(13, 'Family Alpha', 'parent');
SELECT pg_temp.make_user(14, 'Family Beta', 'parent');
SELECT pg_temp.make_user(15, 'Family Gamma', 'parent');
SELECT pg_temp.make_user(16, 'Platform Only', 'platform_admin');

SELECT pg_temp.as_user(10);
SELECT create_role(label, jsonb_build_object(
  'operations', ops, 'packages', packages, 'profile', 'none', 'admins', 'none',
  'pricing', 'none', 'billing', 'none', 'wages', 'none', 'accounting', 'none'
))
FROM (VALUES
  ('Students None', 'none', 'none'),
  ('Students View', 'view', 'none'),
  ('Students Edit', 'edit', 'none'),
  ('Students Packages', 'view', 'view')
) AS r(label, ops, packages);

SELECT pg_temp.make_user(17, 'None A', 'tenant_admin', 1, 'Students None');
SELECT pg_temp.make_user(18, 'View A', 'tenant_admin', 1, 'Students View');
SELECT pg_temp.make_user(19, 'Edit A', 'tenant_admin', 1, 'Students Edit');
SELECT pg_temp.make_user(20, 'Packages A', 'tenant_admin', 1, 'Students Packages');

INSERT INTO students (id, tenant_id, full_name, assignment_status, is_active, inactivated_at)
VALUES
  (pg_temp.sid(30), pg_temp.sid(1), 'Alpha', 'assigned', true, NULL),
  (pg_temp.sid(31), pg_temp.sid(1), 'Beta', 'unassigned', true, NULL),
  (pg_temp.sid(32), pg_temp.sid(1), 'Gamma', 'unassigned', true, NULL),
  (pg_temp.sid(33), pg_temp.sid(1), 'Dormant', 'unassigned', false, app_now()),
  (pg_temp.sid(34), pg_temp.sid(2), 'Alpha', 'unassigned', true, NULL);

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, pg_temp.sid(v.business)
FROM (VALUES (13, 1), (14, 1), (15, 2)) AS v(person, business)
JOIN parents p ON p.profile_id = pg_temp.sid(v.person);

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, pg_temp.sid(v.child)
FROM (VALUES (13, 30), (14, 31), (15, 34)) AS v(person, child)
JOIN parents p ON p.profile_id = pg_temp.sid(v.person);

INSERT INTO class_categories (tenant_id, name) VALUES (pg_temp.sid(1), 'TAP Group');
INSERT INTO locations (tenant_id, name) VALUES (pg_temp.sid(1), 'TAP Pool');
INSERT INTO classes (
  id, coach_id, title, day_of_week, start_time, end_time,
  location_id, price_per_lesson, category_id
)
SELECT pg_temp.sid(40), c.id, 'Alpha Lane', 'monday', '09:00', '10:00',
  l.id, 30, cc.id
FROM coaches c
JOIN locations l ON l.tenant_id = c.tenant_id AND l.name = 'TAP Pool'
JOIN class_categories cc ON cc.tenant_id = c.tenant_id AND cc.name = 'TAP Group'
WHERE c.profile_id = pg_temp.sid(12);

INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES (pg_temp.sid(30), pg_temp.sid(40), true);

INSERT INTO package_products (
  id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_months
)
VALUES (pg_temp.sid(41), pg_temp.sid(1), 'Alpha Eight', NULL, 8, 30, 12);

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id)
SELECT pg_temp.sid(42), pg_temp.sid(1), id, pg_temp.sid(41)
FROM parents WHERE profile_id = pg_temp.sid(13);

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
UPDATE parent_packages SET status = 'active' WHERE id = pg_temp.sid(42);

SELECT is(
  (SELECT lessons_remaining::int FROM student_package_coverage() WHERE student_id = pg_temp.sid(30)),
  8, 'owner sees an active eight-lesson package before testing redaction');
SELECT is(public.student_table_page(pg_temp.q()) #>> '{rows,0,coverage,packageName}',
  'Alpha Eight', 'Packages Edit sees the package name');

SELECT pg_temp.as_user(11);
SELECT is(public.student_table_page(pg_temp.q()) - 'rows',
  '{"total":1,"offset":0,"totals":{"active":1,"inactive":0,"all":1},"unclaimedCount":0,"missedCount":0}'::jsonb,
  'tenant B counts exclude tenant A families and unclaimed students');
SELECT is(public.student_table_page(pg_temp.q()) #>> '{rows,0,id}',
  pg_temp.sid(34)::text, 'tenant B sees its own Alpha');
SELECT is(public.student_table_choices(pg_temp.q(), 'full_name'),
  jsonb_build_object('total', 1, 'offset', 0, 'rows', jsonb_build_array(
    jsonb_build_object('value', pg_temp.sid(34), 'label', 'Alpha'))),
  'tenant B can select only its own Alpha');

SELECT pg_temp.as_user(13);
SELECT is((SELECT array_agg(id ORDER BY id) FROM students
    WHERE id IN (pg_temp.sid(30), pg_temp.sid(31), pg_temp.sid(34))),
  ARRAY[pg_temp.sid(30)], 'parent sees their child but neither other family through RLS');
SELECT * FROM pg_temp.denied('parent with a visible child');

SELECT pg_temp.as_user(12);
SELECT ok(current_coach_id() IS NOT NULL AND NOT is_tenant_admin(pg_temp.sid(1)),
  'coach has a coach identity without admin authority');
SELECT is((SELECT count(*) FROM students WHERE id = pg_temp.sid(30)),
  1::bigint, 'coach sees the assigned student through RLS');
SELECT * FROM pg_temp.denied('non-admin coach');

SELECT pg_temp.as_user(16);
SELECT * FROM pg_temp.denied('platform-only admin');

SELECT pg_temp.as_user(17);
SELECT ok(NOT has_admin_area(pg_temp.sid(1), 'packages', 'view')
  AND NOT has_admin_area(pg_temp.sid(1), 'operations', 'view'),
  'No Operations or Packages permissions');
SELECT * FROM pg_temp.denied('Operations None');

SELECT pg_temp.as_user(18);
SELECT ok(has_admin_area(pg_temp.sid(1), 'operations', 'view')
  AND NOT has_admin_area(pg_temp.sid(1), 'operations', 'edit')
  AND NOT has_admin_area(pg_temp.sid(1), 'packages', 'view'),
  'Operations View has neither Operations Edit nor Packages View');
SELECT is(public.student_table_page(pg_temp.q()) - 'rows',
  '{"total":3,"offset":0,"totals":{"active":3,"inactive":1,"all":4},"unclaimedCount":1,"missedCount":0}'::jsonb,
  'Operations View gets exact active, inactive and unclaimed counts');
SELECT is(jsonb_path_query_array(public.student_table_page(pg_temp.q()), '$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(30), pg_temp.sid(31), pg_temp.sid(32)),
  'both local families and the unclaimed student appear once without the foreign namesake');
SELECT is(jsonb_path_query_array(public.student_table_page(pg_temp.q()), '$.rows[*].coverage'),
  '[null,null,null]'::jsonb, 'every coverage field is present and redacted');
SELECT ok(public.student_table_page(pg_temp.q()) #> '{rows,0}' @>
    jsonb_build_object(
      'id', pg_temp.sid(30), 'full_name', 'Alpha', 'parent_name', 'Family Alpha',
      'assignment_status', 'assigned', 'is_active', true, 'coach_name', 'Coach A',
      'lessons', 0, 'postalCodes', '[]'::jsonb, 'classes', jsonb_build_array(
        jsonb_build_object('id', pg_temp.sid(40), 'title', 'Alpha Lane',
          'day', 'monday', 'coach_name', 'Coach A'))),
  'Operations View keeps the student, family and class mapping');
SELECT is(public.student_table_page(pg_temp.q('{"limit":1,"offset":2}')) #> '{rows,0}',
  jsonb_build_object(
    'id', pg_temp.sid(32), 'full_name', 'Gamma', 'date_of_birth', NULL,
    'gender', NULL, 'level_id', NULL, 'level_label', NULL,
    'assignment_status', 'unassigned', 'is_active', true, 'inactivated_at', NULL,
    'parent_id', NULL, 'parent_name', '—', 'classes', '[]'::jsonb,
    'class_sort_key', NULL, 'coach_name', NULL, 'lessons', 0,
    'postalCodes', '[]'::jsonb, 'coverage', NULL, 'paymentTag', NULL, 'missedInARow', NULL),
  'missing embeds yield a complete mapped row');
SELECT is(public.student_table_page(pg_temp.q('{"limit":1,"offset":3}')),
  '{"rows":[],"total":3,"offset":3,"totals":{"active":3,"inactive":1,"all":4},"unclaimedCount":1,"missedCount":0}'::jsonb,
  'empty page preserves the requested offset and authorised counts');
SELECT is(public.student_table_choices(pg_temp.q('{"limit":1,"offset":1}'), 'full_name'),
  jsonb_build_object('total', 3, 'offset', 1, 'rows', jsonb_build_array(
    jsonb_build_object('value', pg_temp.sid(31), 'label', 'Beta'))),
  'choice paging counts both families and the unclaimed student');
SELECT is(public.student_table_page(pg_temp.q('{"searchField":"parent","search":"Family Gamma"}')) -> 'total',
  '0'::jsonb, 'foreign parent cannot be found by search');
SELECT is(public.student_table_choices(pg_temp.q('{"searchField":"parent","search":"Family Gamma"}'), 'full_name'),
  '{"rows":[],"total":0,"offset":0}'::jsonb, 'foreign parent cannot influence choices');
SELECT is(public.student_table_page(pg_temp.q(jsonb_build_object('filters',
    jsonb_build_object('full_name', jsonb_build_array(pg_temp.sid(34)))))) -> 'rows',
  '[]'::jsonb, 'foreign student ID cannot select a namesake');

SELECT throws_ok(format(call_sql, pg_temp.q(patch)),
  '42501', 'insufficient_privilege', 'Packages None refuses ' || target || ' request ' || patch::text)
FROM (VALUES
  ('{"lowOnly":true}'::jsonb),
  ('{"filters":{"package":[null]}}'),
  ('{"filters":{"left":["8"]}}'),
  ('{"filters":{"expires":[null]}}')
) AS v(patch)
CROSS JOIN (VALUES
  ('page', 'SELECT public.student_table_page(%L::jsonb)'),
  ('choice', 'SELECT public.student_table_choices(%L::jsonb, ''full_name'')')
) AS calls(target, call_sql);

SELECT throws_ok(format('SELECT public.student_table_choices(pg_temp.q(), %L)', col),
  '42501', 'insufficient_privilege', 'Packages None cannot enumerate ' || col)
FROM (VALUES ('package'), ('left'), ('expires')) AS v(col);

SELECT pg_temp.as_user(19);
SELECT ok(has_admin_area(pg_temp.sid(1), 'operations', 'edit')
  AND NOT has_admin_area(pg_temp.sid(1), 'packages', 'view'),
  'Operations Edit has no Packages permission');
SELECT is(public.student_table_page(pg_temp.q()) #> '{rows,0,coverage}',
  'null'::jsonb, 'Operations Edit alone keeps package coverage redacted');
SELECT is(public.student_table_choices(pg_temp.q(), 'full_name') -> 'total',
  '3'::jsonb, 'Operations Edit can enumerate authorised student names');
SELECT throws_ok(
  $$ SELECT public.student_table_page(pg_temp.q('{"lowOnly":true}')) $$,
  '42501', 'insufficient_privilege', 'Operations Edit alone cannot query low balances');
SELECT throws_ok(
  $$ SELECT public.student_table_choices(pg_temp.q(), 'left') $$,
  '42501', 'insufficient_privilege', 'Operations Edit alone cannot enumerate balances');

SELECT pg_temp.as_user(20);
SELECT ok(has_admin_area(pg_temp.sid(1), 'packages', 'view')
  AND NOT has_admin_area(pg_temp.sid(1), 'packages', 'edit'),
  'Packages View is sufficient without Packages Edit');
SELECT ok(public.student_table_page(pg_temp.q()) #> '{rows,0,coverage}' @>
    jsonb_build_object('coverage', 'package', 'lessonsRemaining', 8,
      'packageName', 'Alpha Eight', 'tenantId', pg_temp.sid(1)),
  'Packages View gets mapped coverage for the enrolled student');
SELECT is(jsonb_path_query_array(
    public.student_table_page(pg_temp.q('{"filters":{"left":["8"]}}')), '$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(30)), 'balance filter selects only the covered student');
SELECT ok(public.student_table_choices(pg_temp.q(), 'left') -> 'rows' @> '[{"value":"8"}]'::jsonb,
  'Packages View can enumerate the visible balance');
SELECT lives_ok(
  $$ SELECT public.student_table_page(pg_temp.q('{"lowOnly":true}')) $$,
  'Packages View permits low balance filtering');

SELECT throws_ok(format(call_sql, q),
  '22023', 'invalid_parameter_value', target || ' rejects invalid query ' || q::text)
FROM (VALUES
  (pg_temp.q(jsonb_build_object('tenant_id', pg_temp.sid(2)))),
  (pg_temp.q(jsonb_build_object('tenantId', pg_temp.sid(2)))),
  (pg_temp.q('{"filters":{"tenant_id":[null]}}')),
  (pg_temp.q('{"sort":{"key":"full_name","dir":"asc","scope":"all"}}')),
  (pg_temp.q('{"sort":{"key":"package","dir":"asc"}}')),
  (pg_temp.q('{"sort":{"key":"age","dir":"sideways"}}')),
  (pg_temp.q('{"searchField":"email"}')),
  (pg_temp.q('{"statusFilter":"Unknown"}')),
  (pg_temp.q('{"lowOnly":"false"}')),
  (pg_temp.q('{"unclaimedOnly":null}')),
  (pg_temp.q('{"filters":{"age":[8]}}')),
  (pg_temp.q('{"filters":{"gender":"F"}}')),
  (pg_temp.q('{"offset":-1}')),
  (pg_temp.q('{"offset":1,"limit":2}')),
  (pg_temp.q('{"limit":0}')),
  (pg_temp.q('{"limit":1001}')),
  (pg_temp.q('{"limit":1.5}')),
  (pg_temp.q() - 'search'),
  ('[]'::jsonb)
) AS v(q)
CROSS JOIN (VALUES
  ('page', 'SELECT public.student_table_page(%L::jsonb)'),
  ('choice', 'SELECT public.student_table_choices(%L::jsonb, ''full_name'')')
) AS calls(target, call_sql);

SELECT throws_ok(
  $$ SELECT public.student_table_choices(pg_temp.q(), 'tenant_id') $$,
  '22023', 'invalid_parameter_value', 'unknown choice column is rejected');

RESET ROLE;
SELECT pg_temp.as_user(10);
SELECT pg_temp.make_user(21, 'Family Delta', 'parent');
INSERT INTO students (id, tenant_id, full_name, assignment_status, is_active)
VALUES (pg_temp.sid(35), pg_temp.sid(1), 'Delta', 'assigned', true);
INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT id, pg_temp.sid(1) FROM parents WHERE profile_id = pg_temp.sid(21);
INSERT INTO parent_students (parent_id, student_id)
SELECT id, pg_temp.sid(35) FROM parents WHERE profile_id = pg_temp.sid(21);
INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES (pg_temp.sid(35), pg_temp.sid(40), true);
INSERT INTO package_products (
  id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_months
)
SELECT pg_temp.sid(43), pg_temp.sid(1), 'Beta Six', id, 6, 30, 12
FROM class_categories WHERE tenant_id = pg_temp.sid(1) AND name = 'TAP Group';
UPDATE package_products SET name = 'Renamed Eight' WHERE id = pg_temp.sid(41);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id)
SELECT pg_temp.sid(v.purchase), pg_temp.sid(1), p.id, pg_temp.sid(v.product)
FROM (VALUES (44, 21, 41), (45, 14, 43)) AS v(purchase, person, product)
JOIN parents p ON p.profile_id = pg_temp.sid(v.person);

SET LOCAL ROLE authenticated;
UPDATE parent_packages SET status = 'active' WHERE id IN (pg_temp.sid(44), pg_temp.sid(45));
SELECT pg_temp.as_user(20);
SELECT is(public.student_table_choices(pg_temp.q('{"statusFilter":"Assigned"}'), 'package'),
  jsonb_build_object('total', 1, 'offset', 0, 'rows', jsonb_build_array(
    jsonb_build_object('value', pg_temp.sid(41), 'label', 'Alpha Eight / Renamed Eight'))),
  'purchases before and after a rename share one product choice with both names');
SELECT is(jsonb_path_query_array(public.student_table_page(pg_temp.q(jsonb_build_object(
    'filters', jsonb_build_object('package', jsonb_build_array(pg_temp.sid(41)))))),
    '$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(30), pg_temp.sid(35)),
  'selecting the product matches students from both families');
SELECT ok(public.student_table_page(pg_temp.q('{"search":"Beta"}')) #> '{rows,0}' @>
  jsonb_build_object('id', pg_temp.sid(31), 'coverage',
    '{"coverage":"package","packageId":null,"lessonsRemaining":6}'::jsonb),
  'Beta has family coverage without an allocated purchase');
SELECT is(public.student_table_choices(pg_temp.q('{"search":"Beta"}'), 'package'),
  '{"total":1,"offset":0,"rows":[{"value":"unallocated","label":"Package"}]}'::jsonb,
  'family coverage without an allocated purchase has a distinct package choice');
SELECT is(jsonb_path_query_array(public.student_table_page(
    pg_temp.q('{"filters":{"package":["unallocated"]}}')), '$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(31)), 'unallocated selects Beta alone');
SELECT is(public.student_table_page(
    pg_temp.q('{"search":"Beta","filters":{"package":["ad_hoc"]}}')) -> 'total',
  '0'::jsonb, 'ad hoc excludes Beta despite the missing purchase ID');

RESET ROLE;
SELECT pg_temp.as_user(10);
INSERT INTO classes (
  id, coach_id, title, day_of_week, start_time, end_time,
  location_id, price_per_lesson, category_id
)
SELECT pg_temp.sid(46), coach_id, title, 'friday', start_time, end_time,
  location_id, price_per_lesson, category_id
FROM classes WHERE id = pg_temp.sid(40);
INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES (pg_temp.sid(30), pg_temp.sid(46), true);

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(20);
SELECT is(public.student_table_choices(
    pg_temp.q('{"search":"Alpha","limit":1,"offset":0}'), 'class_sort_key'),
  jsonb_build_object('total', 2, 'offset', 0, 'rows', jsonb_build_array(
    jsonb_build_object('value', pg_temp.sid(40), 'label', 'Alpha Lane · Monday 9:00 AM'))),
  'first Alpha Lane choice follows class ID even though Friday sorts before Monday');
SELECT is(public.student_table_choices(
    pg_temp.q('{"search":"Alpha","limit":1,"offset":1}'), 'class_sort_key'),
  jsonb_build_object('total', 2, 'offset', 1, 'rows', jsonb_build_array(
    jsonb_build_object('value', pg_temp.sid(46), 'label', 'Alpha Lane · Friday 9:00 AM'))),
  'second Alpha Lane choice displays Friday without changing the class order');

SELECT pg_temp.as_user(10);
SELECT deactivate_admin(pg_temp.sid(20));
SELECT pg_temp.as_user(20);
SELECT ok(NOT is_tenant_admin(pg_temp.sid(1)), 'previously authorised admin is now inactive');
SELECT * FROM pg_temp.denied('revoked admin');

SELECT pg_temp.as_user(16);
SELECT suspend_tenant(pg_temp.sid(1));
SELECT pg_temp.as_user(10);
SELECT * FROM pg_temp.denied('suspended tenant owner');

SELECT pg_temp.as_user(11);
SELECT is(public.student_table_page(pg_temp.q()) #>> '{rows,0,id}',
  pg_temp.sid(34)::text, 'suspension leaves tenant B accessible');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
