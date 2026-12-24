BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 00:30+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(57);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('16920000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;

CREATE FUNCTION pg_temp.q(patch jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{
    "search":"","searchField":"all",
    "filters":{},
    "sort":{"key":"sort_order","dir":"asc"},"offset":0,"limit":1000
  }'::jsonb || patch
$$;

CREATE FUNCTION pg_temp.denied(persona text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  RETURN NEXT throws_ok(
    'SELECT public.location_table(pg_temp.q())',
    '42501', 'insufficient_privilege', persona || ' cannot read pages or counts');
  RETURN NEXT throws_ok(
    'SELECT public.location_table(pg_temp.q(), ''name'')',
    '42501', 'insufficient_privilege', persona || ' cannot enumerate name');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.denied(text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-locations-a', 'TAP Locations A', 'SWIM-PA16'),
  (pg_temp.sid(2), 'tap-locations-b', 'TAP Locations B', 'SWIM-PB16');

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
    'authenticated', 'authenticated', 'tap-locations-' || n || '@test.local',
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
SELECT pg_temp.make_user(12, 'Twin', 'coach', 1);
SELECT pg_temp.make_user(13, 'Twin', 'parent');
SELECT pg_temp.make_user(16, 'Platform Only', 'platform_admin');

SELECT pg_temp.as_user(10);
SELECT create_role(label, jsonb_build_object(
  'operations', ops, 'packages', packages, 'profile', 'none', 'admins', 'none',
  'pricing', 'none', 'billing', 'none', 'wages', 'none', 'accounting', 'none'
))
FROM (VALUES
  ('Locations None', 'none', 'none'),
  ('Locations View', 'view', 'none'),
  ('Locations Edit', 'edit', 'none')
) AS r(label, ops, packages);

SELECT pg_temp.make_user(17, 'None A', 'tenant_admin', 1, 'Locations None');
SELECT pg_temp.make_user(18, 'View A', 'tenant_admin', 1, 'Locations View');
SELECT pg_temp.make_user(19, 'Edit A', 'tenant_admin', 1, 'Locations Edit');

SELECT set_config('request.jwt.claims', '{}', true);

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT ok(location_table(pg_temp.q()) @> '{"rows":[],"total":0,"scopeTotal":0,"summary":{"nextOrder":1}}',
  'empty catalogue starts at one');

RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO parent_tenants (parent_id,tenant_id)
SELECT id,pg_temp.sid(1) FROM parents WHERE profile_id=pg_temp.sid(13);

INSERT INTO locations (id,tenant_id,name,sort_order,address,notes,archived_at) VALUES
  (pg_temp.sid(40),pg_temp.sid(1),'Reef %_,',2,'Zoo Street','Gate 2',NULL),
  (pg_temp.sid(41),pg_temp.sid(1),'Bay 10',10,NULL,'West',NULL),
  (pg_temp.sid(42),pg_temp.sid(1),'Bay 2',10,'Alpha x,',NULL,NULL),
  (pg_temp.sid(43),pg_temp.sid(1),'Archived',99,'Hidden','Hidden',app_now());
INSERT INTO locations (id,tenant_id,name,sort_order,address)
SELECT pg_temp.sid(k),pg_temp.sid(2),'Bulk '||(k-1000),90,'Same'
FROM generate_series(2001,1001,-1) k;
ANALYZE locations;

INSERT INTO class_categories (id,tenant_id,name,default_capacity) VALUES
  (pg_temp.sid(21),pg_temp.sid(1),'TAP Group',15);
INSERT INTO classes (id,tenant_id,coach_id,title,day_of_week,start_time,end_time,
  location_id,price_per_lesson,category_id,capacity,is_active,deactivated_at)
SELECT pg_temp.sid(k),c.tenant_id,c.id,'Lane '||k,'monday','09:00','10:00',
  pg_temp.sid(CASE WHEN k<63 THEN 40 ELSE 41 END),50,pg_temp.sid(21),12,
  k<>62,CASE WHEN k=62 THEN app_now() END
FROM coaches c CROSS JOIN generate_series(60,72) k WHERE c.profile_id=pg_temp.sid(12);

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT is(location_table(pg_temp.q('{"search":"gAtE"}'))->'rows',
  jsonb_build_array(jsonb_build_object(
    'id',pg_temp.sid(40),'name','Reef %_,','sort_order',2,'address','Zoo Street',
    'notes','Gate 2','active_class_count',2,'retired_class_count',1)),
  'notes search returns one location with separate active and retired counts');
SELECT ok(location_table(pg_temp.q('{"search":"%_,"}')) @>
  '{"total":1,"scopeTotal":3,"summary":{"nextOrder":11},"rows":[{"name":"Reef %_,"}]}',
  'literal name search keeps the unfiltered next order');
SELECT ok(location_table(pg_temp.q('{"search":"aLPhA"}')) @>
  '{"total":1,"rows":[{"name":"Bay 2","active_class_count":0,"retired_class_count":0}]}',
  'address search includes locations without classes');
SELECT is(location_table(pg_temp.q('{"search":"Bulk"}'))->>'total','0','foreign locations hidden');
SELECT is(location_table(pg_temp.q('{"search":"Archived"}'))->>'total','0','archived locations hidden');
SELECT is(location_table(pg_temp.q('{"search":"Hidden"}'),'notes')->>'total','0','archived choices hidden');

RESET ROLE;
SELECT ok(location_table(pg_temp.q()) @> '{"total":3,"scopeTotal":3,"summary":{"nextOrder":11}}',
  'owner claims scope counts and next order even when the caller bypasses RLS');
SELECT ok(location_table(pg_temp.q('{"search":"Bulk"}'),'name') @> '{"total":0,"rows":[]}',
  'owner claims exclude foreign choices even when the caller bypasses RLS');
SET LOCAL ROLE authenticated;

CREATE TEMP TABLE choices AS
SELECT * FROM (VALUES
  ('sort_order','2',40),('name',pg_temp.sid(40)::text,40),
  ('address','Zoo Street',40),('address',NULL,41),
  ('notes','West',41),('notes',NULL,42),('active_class_count','2',40)
) v(col,val,k);
SELECT ok(location_table(pg_temp.q(),col)->'rows' @> jsonb_build_array(jsonb_build_object('value',val)),
  col||' offers value '||coalesce(val,'blank')) FROM choices;
SELECT is(jsonb_path_query_array(location_table(pg_temp.q(jsonb_build_object('filters',
  jsonb_build_object(col,jsonb_build_array(val))))),'$.rows[*].id'),jsonb_build_array(pg_temp.sid(k)),
  col||' value '||coalesce(val,'blank')||' selects one location')
FROM choices;
SELECT ok(location_table(pg_temp.q('{"filters":{"sort_order":["10"],"active_class_count":["2","10"]}}')) @>
  '{"total":1,"scopeTotal":3,"summary":{"nextOrder":11},"rows":[{"active_class_count":10}]}',
  'OR within counts and AND across order preserve the global summary');
SELECT ok(location_table(pg_temp.q('{"filters":{"sort_order":["10"],"active_class_count":["2"]}}'),'active_class_count')
  @> '{"total":2,"rows":[{"value":"10"},{"value":"0"}]}','choices ignore only their own filter');
SELECT is(jsonb_path_query_array(location_table(pg_temp.q(jsonb_build_object('sort',
  jsonb_build_object('key',col,'dir',direction)))),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(a),pg_temp.sid(b),pg_temp.sid(c)),col||' '||direction)
FROM (VALUES
  ('sort_order','asc',40,42,41),('sort_order','desc',42,41,40),
  ('name','asc',42,41,40),('name','desc',40,41,42),
  ('address','asc',42,40,41),('address','desc',40,42,41),
  ('notes','asc',40,41,42),('notes','desc',41,40,42),
  ('active_class_count','asc',42,40,41),('active_class_count','desc',41,40,42)
) v(col,direction,a,b,c);
SELECT throws_ok($$SELECT location_table(pg_temp.q('{"tenant_id":"other"}'))$$,'22023','invalid_parameter_value','no tenant override');
SELECT throws_ok($$SELECT location_table(pg_temp.q(),'email')$$,'22023','invalid_parameter_value','unknown choice rejected');

SELECT pg_temp.as_user(11);
CREATE TEMP TABLE pages AS
SELECT n,location_table(pg_temp.q(jsonb_build_object('offset',n))) AS page FROM (VALUES (0),(1000)) v(n);
SELECT ok(bool_and(page @> jsonb_build_object('total',1001,'scopeTotal',1001,'offset',n)
  AND page @> '{"summary":{"nextOrder":91}}'
  AND jsonb_array_length(page->'rows')=least(1000,1001-n)), 'second tenant page ranges and summary') FROM pages;
SELECT is((SELECT array_agg((item->>'id')::uuid ORDER BY n,pos)
  FROM pages,jsonb_array_elements(page->'rows') WITH ORDINALITY AS r(item,pos)),
  ARRAY(SELECT pg_temp.sid(k) FROM generate_series(1001,2001) k ORDER BY k),
  'tied order follows natural name across both pages');
SELECT ok(location_table(pg_temp.q('{"offset":1000}'),'name') @>
  '{"total":1001,"offset":1000,"rows":[{"label":"Bulk 1001"}]}','location choices include the last page');
SELECT is(jsonb_path_query_array(location_table(pg_temp.q(
  '{"sort":{"key":"address","dir":"desc"},"limit":2}')),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(1001),pg_temp.sid(1002)),'equal addresses use ascending ID');

SELECT pg_temp.as_user(18);
SELECT ok(location_table(pg_temp.q()) @> '{"total":3,"rows":[{"active_class_count":2,"retired_class_count":1},
  {"active_class_count":10,"retired_class_count":0}]}','Operations View sees counts');
SELECT is(location_table(pg_temp.q(),'name')->>'total','3','Operations View sees local choices');
SELECT pg_temp.as_user(19);
SELECT is(location_table(pg_temp.q())->>'total','3','Operations Edit sees local locations');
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
SELECT pg_temp.as_user(16);
SELECT suspend_tenant(pg_temp.sid(1));
SELECT pg_temp.as_user(10);
SELECT pg_temp.denied('Suspended tenant owner');
SELECT * FROM finish();
ROLLBACK;
