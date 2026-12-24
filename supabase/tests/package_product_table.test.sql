BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(33);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('16500000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;

CREATE FUNCTION pg_temp.q(patch jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{
    "search":"","searchField":"name","filters":{},
    "sort":{"key":"lesson_count","dir":"desc"},"offset":0,"limit":1000
  }'::jsonb || patch
$$;

CREATE FUNCTION pg_temp.ids(page jsonb) RETURNS uuid[] LANGUAGE sql IMMUTABLE AS $$
  SELECT array_agg((item ->> 'id')::uuid ORDER BY pos)
  FROM jsonb_array_elements(page -> 'rows') WITH ORDINALITY AS r(item, pos)
$$;

CREATE FUNCTION pg_temp.query_state(patch jsonb, col text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.package_product_table(pg_temp.q(patch), col);
  RETURN '00000';
EXCEPTION WHEN invalid_parameter_value THEN
  RETURN SQLSTATE;
END
$$;

CREATE FUNCTION pg_temp.denied(n integer, persona text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user(n);
  RETURN NEXT throws_ok('SELECT public.package_product_table(pg_temp.q())',
    '42501', NULL, persona || ' cannot read products or counts');
  RETURN NEXT throws_ok($sql$SELECT public.package_product_table(pg_temp.q(), 'name')$sql$,
    '42501', NULL, persona || ' cannot enumerate packages');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.ids(jsonb), pg_temp.denied(integer,text), pg_temp.query_state(jsonb,text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-products-a', 'TAP Products A', 'SWIM-NA16'),
  (pg_temp.sid(2), 'tap-products-b', 'TAP Products B', 'SWIM-NB16');

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.sid(n),
  'authenticated', 'authenticated', 'tap-products-' || n || '@test.local',
  'x', app_now(), '{"provider":"email"}',
  jsonb_strip_nulls(jsonb_build_object(
    'full_name', label, 'role', kind, 'tenant_id', pg_temp.sid(business)
  )), app_now(), app_now(), '', '', '', ''
FROM (VALUES
  (10, 'Owner A', 'tenant_admin', 1),
  (11, 'Owner B', 'tenant_admin', 2),
  (12, 'Coach A', 'coach', 1),
  (13, 'Coach B', 'coach', 2),
  (14, 'Family Alpha', 'parent', NULL),
  (15, 'Platform Only', 'platform_admin', NULL)
) AS u(n, label, kind, business);

SELECT pg_temp.as_user(11);
SELECT create_role(label, jsonb_build_object(
  'operations', ops, 'billing', 'none', 'profile', 'none', 'admins', 'none',
  'pricing', 'none', 'packages', packages, 'wages', 'none', 'accounting', 'none'
))
FROM (VALUES
  ('Products Ops', 'edit', 'none'),
  ('Products View', 'view', 'view'),
  ('Products Edit', 'view', 'edit')
) AS r(label, ops, packages);

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.sid(n),
  'authenticated', 'authenticated', 'tap-products-' || n || '@test.local',
  'x', app_now(), '{"provider":"email"}',
  jsonb_build_object('full_name', label, 'role', 'tenant_admin',
    'tenant_id', pg_temp.sid(2), 'admin_role_id', r.id),
  app_now(), app_now(), '', '', '', ''
FROM (VALUES (16, 'Products Ops'), (17, 'Products View'), (18, 'Products Edit')) AS u(n, label)
JOIN tenant_roles r ON r.tenant_id = pg_temp.sid(2) AND r.name = u.label;
SELECT set_config('request.jwt.claims', '{}', true);

INSERT INTO class_categories (id, tenant_id, name) VALUES (pg_temp.sid(20), pg_temp.sid(1), 'Pool');

INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson,
  validity_weeks, single_child, is_active)
SELECT pg_temp.sid(1000+n), pg_temp.sid(CASE WHEN n=1003 THEN 2 ELSE 1 END),
  CASE WHEN n=1002 THEN 'Z %_,' WHEN n IN (1,2) THEN 'Twin' ELSE 'Pack ' || n END,
  CASE WHEN n IN (1,2) THEN pg_temp.sid(20) END, 10,
  CASE WHEN n=2 THEN 2.50 ELSE 10 END, 12, n=2, n<>1002
FROM generate_series(1,1003) s(n) ORDER BY n DESC;
ANALYZE package_products;

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT id, pg_temp.sid(1) FROM parents WHERE profile_id=pg_temp.sid(14);
INSERT INTO parent_packages (tenant_id, parent_id, product_id)
SELECT pg_temp.sid(1), id, pg_temp.sid(1001) FROM parents WHERE profile_id=pg_temp.sid(14);
UPDATE parent_packages SET status='cancelled' WHERE product_id=pg_temp.sid(1001);
INSERT INTO parent_packages (tenant_id, parent_id, product_id)
SELECT pg_temp.sid(1), id, pg_temp.sid(1001) FROM parents WHERE profile_id=pg_temp.sid(14);

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
CREATE TEMP TABLE pages AS
SELECT n, public.package_product_table(pg_temp.q(jsonb_build_object('offset',n))) AS page
FROM (VALUES (0),(1000)) s(n);

SELECT is(pg_temp.ids(page), ARRAY(SELECT pg_temp.sid(i) FROM generate_series(1001,2000) s(i) ORDER BY i),
  'ties break by ascending product ID through 1000') FROM pages WHERE n=0;
SELECT is(pg_temp.ids(page), ARRAY[pg_temp.sid(2001),pg_temp.sid(2002)],
  'last two ties include retired product by default') FROM pages WHERE n=1000;
SELECT ok(bool_and(page @> jsonb_build_object('total',1002,'scopeTotal',1002,'offset',n)),
  'rows and counts exclude other business') FROM pages;
SELECT ok(page#>'{rows,0}' @> jsonb_build_object('holder_count',1,'category_id',pg_temp.sid(20),
  'category_name','Pool','single_child',false,'is_active',true),
  'pending counts, cancelled does not') FROM pages WHERE n=0;
SELECT is(pg_temp.ids(package_product_table(pg_temp.q('{"search":"%_,"}'))),
  ARRAY[pg_temp.sid(2002)], 'literal search finds the retired product beyond 1000');
SELECT ok(package_product_table(pg_temp.q('{"offset":1000}'),'',false)
  @> '{"total":1001,"rows":[{"is_active":true}]}','active scope excludes retired');
SELECT ok(package_product_table(pg_temp.q('{"search":"%_,"}'),'name',false)
  @> '{"total":0,"rows":[]}', 'retired choices excluded too');
SELECT ok(package_product_table(pg_temp.q('{"offset":1000}'),'name')
  @> '{"total":1002,"offset":1000}', 'name choices beyond 1000');
SELECT is(pg_temp.ids(package_product_table(pg_temp.q('{"limit":2,"sort":{"key":"price","dir":"asc"}}'))),
  ARRAY[pg_temp.sid(1002),pg_temp.sid(1001)],'price sorts numerically');
SELECT is(pg_temp.ids(package_product_table(pg_temp.q(
  '{"filters":{"price":["25"],"rate_per_lesson":["2.5"],"validity_weeks":["12"]}}'))),
  ARRAY[pg_temp.sid(1002)],'numeric filters use unformatted values');
SELECT is(pg_temp.ids(package_product_table(pg_temp.q(
  '{"filters":{"category_name":[null],"kind":["single","shared"],"holder_count":["0"]},"limit":1}'))),
  ARRAY[pg_temp.sid(1003)], 'all classes combines with either kind and no holders');
SELECT is(pg_temp.ids(package_product_table(pg_temp.q(jsonb_build_object('filters',jsonb_build_object(
  'name',jsonb_build_array(pg_temp.sid(1002)), 'category_name',jsonb_build_array(pg_temp.sid(20))))))),
  ARRAY[pg_temp.sid(1002)], 'namesakes selected by ID');
SELECT ok(package_product_table(pg_temp.q('{"filters":{"kind":["single"],"lesson_count":["10"]}}'),'kind')
  @> '{"total":2,"rows":[{"value":"single"},{"value":"shared"}]}','choices omit own selection');

SELECT is(pg_temp.query_state(patch::jsonb,col),'22023',label) FROM (VALUES
  ('{"tenant_id":"other"}','','scope injection rejected'),
  ('{"filters":{"other":["a"]}}','','unknown filter rejected'),
  ('{}','other','unknown choice rejected')
) bad(patch,col,label);

SELECT is(package_product_table(pg_temp.q('{"search":"Twin"}'),'name')->'rows',
  jsonb_build_array(
    jsonb_build_object('value',pg_temp.sid(1001),'label','Twin · Pool · S$100.00 · Shared across siblings'),
    jsonb_build_object('value',pg_temp.sid(1002),'label','Twin · Pool · S$25.00 · One child only')),
  'namesakes show total price and sharing terms in product ID order');
UPDATE package_products SET is_active=false WHERE id=pg_temp.sid(1002);
SELECT is(package_product_table(pg_temp.q('{"search":"Twin"}'),'name')#>>'{rows,1,label}',
  'Twin · Pool · S$25.00 · One child only · Retired','retired namesake remains identifiable');

SELECT pg_temp.as_user(11);
SELECT is(pg_temp.ids(package_product_table(pg_temp.q())),ARRAY[pg_temp.sid(2003)],'other owner sees own product');
SELECT ok(package_product_table(pg_temp.q(),'name') @> '{"total":1,"rows":[{"label":"Pack 1003"}]}',
  'other owner sees only own choices');
SELECT pg_temp.denied(14,'Parent');
SELECT pg_temp.denied(12,'Coach');
SELECT pg_temp.denied(15,'Platform only');
SELECT pg_temp.denied(16,'Operations without Packages');
SELECT pg_temp.as_user(17);
SELECT is(pg_temp.ids(package_product_table(pg_temp.q())),ARRAY[pg_temp.sid(2003)],'Packages View');
SELECT pg_temp.as_user(18);
SELECT is(pg_temp.ids(package_product_table(pg_temp.q())),ARRAY[pg_temp.sid(2003)],'Packages Edit');
SELECT pg_temp.as_user(11);
SELECT deactivate_admin(pg_temp.sid(18));
SELECT pg_temp.denied(18,'Revoked Packages Edit');

SELECT * FROM finish();
ROLLBACK;
