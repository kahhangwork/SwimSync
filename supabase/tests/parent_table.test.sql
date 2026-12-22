BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(31);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('16800000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;

CREATE FUNCTION pg_temp.q(patch jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{
    "search":"","searchField":"all",
    "filters":{},
    "sort":{"key":"full_name","dir":"asc"},"offset":0,"limit":1000
  }'::jsonb || patch
$$;

CREATE FUNCTION pg_temp.denied(persona text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  RETURN NEXT throws_ok(
    'SELECT public.parent_table(pg_temp.q())',
    '42501', 'insufficient_privilege', persona || ' cannot read pages or counts');
  RETURN NEXT throws_ok(
    'SELECT public.parent_table(pg_temp.q(), ''full_name'')',
    '42501', 'insufficient_privilege', persona || ' cannot enumerate names');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.denied(text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-families-a', 'TAP Families A', 'SWIM-FA16'),
  (pg_temp.sid(2), 'tap-families-b', 'TAP Families B', 'SWIM-FB16');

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
    'authenticated', 'authenticated', 'tap-families-' || n || '@test.local',
    'x', app_now(), '{"provider":"email"}',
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
SELECT pg_temp.make_user(13, 'Twin %_,', 'parent');
SELECT pg_temp.make_user(14, 'Twin %_,', 'parent');
SELECT pg_temp.make_user(15, 'Dormant', 'parent');
SELECT pg_temp.make_user(16, 'Platform Only', 'platform_admin');

SELECT pg_temp.as_user(10);
SELECT create_role(label, jsonb_build_object(
  'operations', ops, 'packages', packages, 'profile', 'none', 'admins', 'none',
  'pricing', 'none', 'billing', 'none', 'wages', 'none', 'accounting', 'none'
))
FROM (VALUES
  ('Families None', 'none', 'none'),
  ('Families View', 'view', 'none'),
  ('Families Edit', 'edit', 'none'),
  ('Families Packages', 'view', 'view')
) AS r(label, ops, packages);

SELECT pg_temp.make_user(17, 'None A', 'tenant_admin', 1, 'Families None');
SELECT pg_temp.make_user(18, 'View A', 'tenant_admin', 1, 'Families View');
SELECT pg_temp.make_user(19, 'Edit A', 'tenant_admin', 1, 'Families Edit');
SELECT pg_temp.make_user(20, 'Packages A', 'tenant_admin', 1, 'Families Packages');

SELECT set_config('request.jwt.claims', '{}', true);
SELECT pg_temp.make_user(n, 'Bulk', 'parent') FROM generate_series(1001,2001) n;
CREATE TEMP TABLE families AS
SELECT n,p.id FROM generate_series(1001,2001) n JOIN parents p ON p.profile_id=pg_temp.sid(n)
UNION ALL SELECT n,p.id FROM generate_series(13,15) n JOIN parents p ON p.profile_id=pg_temp.sid(n);
GRANT SELECT ON families TO authenticated;

INSERT INTO parent_tenants (parent_id,tenant_id)
SELECT id,pg_temp.sid(CASE WHEN n<1000 THEN 1 ELSE 2 END) FROM families ORDER BY id DESC;
INSERT INTO parent_tenants (parent_id,tenant_id)
SELECT id,pg_temp.sid(2) FROM families WHERE n=13;
UPDATE parent_tenants SET is_active=false,inactivated_at=app_now()
WHERE tenant_id=pg_temp.sid(1) AND parent_id=(SELECT id FROM families WHERE n=15);

INSERT INTO students (id,tenant_id,full_name,assignment_status,is_active,inactivated_at) VALUES
  (pg_temp.sid(30),pg_temp.sid(1),'A','assigned',true,NULL),
  (pg_temp.sid(31),pg_temp.sid(1),'B','assigned',false,app_now()),
  (pg_temp.sid(32),pg_temp.sid(2),'C','assigned',true,NULL);
INSERT INTO parent_students (parent_id,student_id)
SELECT id,pg_temp.sid(k) FROM families CROSS JOIN generate_series(30,32) k WHERE n=13;
INSERT INTO package_products (id,tenant_id,name,lesson_count,rate_per_lesson,validity_weeks)
VALUES (pg_temp.sid(41),pg_temp.sid(1),'Eight',8,30,12);
INSERT INTO parent_packages (id,tenant_id,parent_id,product_id)
SELECT pg_temp.sid(42),pg_temp.sid(1),id,pg_temp.sid(41) FROM families WHERE n=13;

ANALYZE parents, profiles, parent_tenants;

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
UPDATE parent_packages SET status='active' WHERE id=pg_temp.sid(42);
SELECT ok(parent_table(pg_temp.q()) @> '{"total":3,"scopeTotal":3,"summary":{"canSeePayment":true}}',
  'includes inactive by default but excludes foreign families');
SELECT ok(parent_table(pg_temp.q('{"search":"%_,"}')) @> '{"total":2,"scopeTotal":3}', 'literal name search before paging');
SELECT ok(parent_table(pg_temp.q('{"search":"FAMILIES-13@"}'),'',false) @> '{"total":1,"scopeTotal":2}',
  'active scope counted before email search');
SELECT ok(parent_table(pg_temp.q('{"filters":{"is_active":["inactive"],"children":[null]}}'))
  @> '{"total":1,"rows":[{"full_name":"Dormant"}]}','childless inactive family');
SELECT ok(parent_table(pg_temp.q('{"filters":{"payment":["8"],"children":["1:2"]}}'))
  @> '{"total":1,"rows":[{"lessons_remaining":8,"children":[{"full_name":"A"},{"full_name":"B"}]}]}',
  'payment combines with local children including inactive');
SELECT is(parent_table(pg_temp.q('{"filters":{"payment":["ad_hoc"]}}'))->>'total','2','only families without coverage');
SELECT is((SELECT count(DISTINCT item->>'label')::int FROM jsonb_array_elements(
  parent_table(pg_temp.q('{"search":"Twin"}'),'full_name')->'rows') item),2,'identical names have distinct labels');
SELECT is(parent_table(pg_temp.q(jsonb_build_object('filters',jsonb_build_object('full_name',
  jsonb_build_array((SELECT id FROM families WHERE n=14))))))#>>'{rows,0,email}',
  'tap-families-14@test.local','select one namesake by parent ID');
SELECT throws_ok($$SELECT parent_table(pg_temp.q('{"tenant_id":"other"}'))$$,'22023','invalid_parameter_value','no scope override');

SELECT pg_temp.as_user(11);
CREATE TEMP TABLE pages AS SELECT n,parent_table(pg_temp.q(jsonb_build_object('offset',n))) AS page
FROM (VALUES (0),(1000)) v(n);
SELECT ok(bool_and(page @> jsonb_build_object('total',1002,'scopeTotal',1002,'offset',n)),
  'second tenant counts exclude first tenant') FROM pages;
SELECT is((SELECT array_agg((item->>'id')::uuid ORDER BY n,pos)
  FROM pages,jsonb_array_elements(page->'rows') WITH ORDINALITY AS r(item,pos)),
  ARRAY(SELECT id FROM families WHERE n>=1001 ORDER BY id) || ARRAY(SELECT id FROM families WHERE n=13),
  'exact tie order across pages includes shared family last');
SELECT is((SELECT page#>'{rows,1,children}' FROM pages WHERE n=1000),
  jsonb_build_array(jsonb_build_object('id',pg_temp.sid(32),'full_name','C','is_active',true)),
  'same parent sees only second business child here');
SELECT ok(parent_table(pg_temp.q('{"search":"Twin"}')) @> '{"total":1,"rows":[{"lessons_remaining":null}]}',
  'shared parent does not bring the other business balance');
SELECT ok(parent_table(pg_temp.q('{"offset":1000}'),'full_name') @> '{"total":1002,"offset":1000}',
  'choices include every tied family beyond the first thousand');

SELECT pg_temp.as_user(18);
SELECT ok(parent_table(pg_temp.q('{"search":"families-13@"}'))
  @> '{"total":1,"summary":{"canSeePayment":false},"rows":[{"lessons_remaining":null}]}',
  'Operations View sees the covered family without its balance');
SELECT throws_ok($$SELECT parent_table(pg_temp.q(),'payment')$$,'42501','insufficient_privilege','payment choices denied');
SELECT throws_ok($$SELECT parent_table(pg_temp.q('{"filters":{"payment":["8"]}}'))$$,'42501','insufficient_privilege','payment filters denied');
SELECT throws_ok($$SELECT parent_table(pg_temp.q('{"sort":{"key":"payment","dir":"asc"}}'))$$,'42501','insufficient_privilege','payment sort denied');
SELECT pg_temp.as_user(19);
SELECT is(parent_table(pg_temp.q())->>'total','3','Operations Edit sees all local families');
SELECT pg_temp.as_user(20);
SELECT ok(parent_table(pg_temp.q(),'payment') @> '{"rows":[{"value":"8"}]}','Packages View sees the same balance');

SELECT pg_temp.as_user(12);
SELECT pg_temp.denied('Coach');
SELECT pg_temp.as_user(13);
SELECT pg_temp.denied('Parent');
SELECT pg_temp.as_user(16);
SELECT pg_temp.denied('Platform only');
SELECT pg_temp.as_user(17);
SELECT pg_temp.denied('Operations None');
SELECT pg_temp.as_user(10);
SELECT deactivate_admin(pg_temp.sid(18));
SELECT pg_temp.as_user(18);
SELECT pg_temp.denied('Revoked viewer');
SELECT * FROM finish();
ROLLBACK;
