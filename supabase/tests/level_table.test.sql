BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 00:30+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(58);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('16910000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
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
    'SELECT public.level_table(pg_temp.q())',
    '42501', 'insufficient_privilege', persona || ' cannot read pages or counts');
  RETURN NEXT throws_ok(
    'SELECT public.level_table(pg_temp.q(), ''skills'')',
    '42501', 'insufficient_privilege', persona || ' cannot enumerate skills');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.denied(text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-levels-a', 'TAP Levels A', 'SWIM-LA16'),
  (pg_temp.sid(2), 'tap-levels-b', 'TAP Levels B', 'SWIM-LB16');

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
    'authenticated', 'authenticated', 'tap-levels-' || n || '@test.local',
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
  ('Levels None', 'none', 'none'),
  ('Levels View', 'view', 'none'),
  ('Levels Edit', 'edit', 'none')
) AS r(label, ops, packages);

SELECT pg_temp.make_user(17, 'None A', 'tenant_admin', 1, 'Levels None');
SELECT pg_temp.make_user(18, 'View A', 'tenant_admin', 1, 'Levels View');
SELECT pg_temp.make_user(19, 'Edit A', 'tenant_admin', 1, 'Levels Edit');

SELECT set_config('request.jwt.claims', '{}', true);

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT ok(level_table(pg_temp.q()) @> '{"rows":[],"total":0,"scopeTotal":0,"summary":{"nextOrder":1}}',
  'empty catalogue starts at one');

RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO tenant_levels (id,tenant_id,label,sort_order,note) VALUES
  (pg_temp.sid(40),pg_temp.sid(1),'Reef %_,',2,'Zoo'),
  (pg_temp.sid(41),pg_temp.sid(1),'Zeta',10,NULL),
  (pg_temp.sid(42),pg_temp.sid(1),'Bay x,',10,'Alpha');
INSERT INTO tenant_levels (id,tenant_id,label,sort_order)
SELECT pg_temp.sid(k),pg_temp.sid(2),
  CASE k WHEN 1001 THEN 'A Level 2' WHEN 1002 THEN 'a Level 10' ELSE 'Bulk '||k END,90
FROM generate_series(2001,1001,-1) k;
ANALYZE tenant_levels;

INSERT INTO tenant_level_skills (id,level_id,label,sort_order) VALUES
  (pg_temp.sid(50),pg_temp.sid(40),'Kick',2),
  (pg_temp.sid(51),pg_temp.sid(40),'Dive',2),
  (pg_temp.sid(52),pg_temp.sid(40),'Roll',1),
  (pg_temp.sid(53),pg_temp.sid(41),'Kick',1),
  (pg_temp.sid(55),pg_temp.sid(40),'Kick 2',2),
  (pg_temp.sid(56),pg_temp.sid(40),'Kick 10',2),
  (pg_temp.sid(54),pg_temp.sid(1001),'Foreign',1);
INSERT INTO students (id,tenant_id,full_name,assignment_status,level_id,is_active,inactivated_at)
SELECT pg_temp.sid(n),pg_temp.sid(1),'Child '||n,'unassigned',
  pg_temp.sid(CASE WHEN n<63 THEN 40 ELSE 41 END),n<>62,CASE WHEN n=62 THEN app_now() END
FROM generate_series(60,72) n;

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT is(level_table(pg_temp.q('{"search":"dIvE"}'))->'rows',
  jsonb_build_array(jsonb_build_object(
    'id',pg_temp.sid(40),'label','Reef %_,','sort_order',2,'note','Zoo',
    'student_count',2,'inactive_count',1,'skills',jsonb_build_array(
      jsonb_build_object('id',pg_temp.sid(52),'label','Roll','sort_order',1),
      jsonb_build_object('id',pg_temp.sid(51),'label','Dive','sort_order',2),
      jsonb_build_object('id',pg_temp.sid(50),'label','Kick','sort_order',2),
      jsonb_build_object('id',pg_temp.sid(56),'label','Kick 10','sort_order',2),
      jsonb_build_object('id',pg_temp.sid(55),'label','Kick 2','sort_order',2)))),
  'one matching skill keeps all skills in lexical order and distinct active and inactive students');
SELECT ok(level_table(pg_temp.q('{"search":"%_,"}')) @>
  '{"total":1,"scopeTotal":3,"summary":{"nextOrder":11},"rows":[{"label":"Reef %_,"}]}',
  'literal punctuation in level search keeps the global next order');
SELECT ok(level_table(pg_temp.q('{"search":"aLPhA"}')) @>
  '{"total":1,"rows":[{"label":"Bay x,","student_count":0,"inactive_count":0,"skills":[]}]}',
  'note search includes levels without children or skills');
SELECT is(level_table(pg_temp.q('{"search":"Bulk"}'))->>'total','0','foreign levels hidden');
SELECT is(level_table(pg_temp.q('{"search":"Foreign"}'),'skills')->>'total','0','foreign skills hidden');

RESET ROLE;
SELECT ok(level_table(pg_temp.q()) @> '{"total":3,"scopeTotal":3,"summary":{"nextOrder":11}}',
  'owner claims scope counts and next order even when the caller bypasses RLS');
SELECT ok(level_table(pg_temp.q('{"search":"Foreign"}'),'skills') @> '{"total":0,"rows":[]}',
  'owner claims exclude foreign skill choices even when the caller bypasses RLS');
SET LOCAL ROLE authenticated;

CREATE TEMP TABLE choices AS
SELECT * FROM (VALUES
  ('sort_order','2',40),('label',pg_temp.sid(40)::text,40),('note','Zoo',40),
  ('skills',pg_temp.sid(50)::text,40),('student_count','2',40),
  ('skills',pg_temp.sid(53)::text,41),('note',NULL,41),('skills',NULL,42)
) v(col,val,k);
SELECT ok(level_table(pg_temp.q(),col)->'rows' @> jsonb_build_array(jsonb_build_object('value',val)),
  col||' offers value '||coalesce(val,'blank')) FROM choices;
SELECT is(jsonb_path_query_array(level_table(pg_temp.q(jsonb_build_object('filters',
  jsonb_build_object(col,jsonb_build_array(val))))),'$.rows[*].id'),jsonb_build_array(pg_temp.sid(k)),
  col||' value '||coalesce(val,'blank')||' selects one level')
FROM choices;
SELECT is((SELECT count(DISTINCT item->>'label')::int FROM jsonb_array_elements(
  level_table(pg_temp.q(),'skills')->'rows') item
  WHERE item->>'value' IN (pg_temp.sid(50)::text,pg_temp.sid(53)::text)
    AND item->>'label' LIKE 'Kick%'),2,
  'skill namesakes have distinct display labels');
SELECT ok(level_table(pg_temp.q('{"filters":{"sort_order":["10"],"student_count":["2","10"]}}')) @>
  '{"total":1,"scopeTotal":3,"summary":{"nextOrder":11},"rows":[{"student_count":10}]}',
  'OR within counts and AND across order preserve the global summary');
SELECT ok(level_table(pg_temp.q('{"filters":{"sort_order":["10"],"student_count":["2"]}}'),'student_count')
  @> '{"total":2,"rows":[{"value":"10"},{"value":"0"}]}','choices ignore only their own filter');
SELECT is(jsonb_path_query_array(level_table(pg_temp.q(jsonb_build_object('sort',
  jsonb_build_object('key',col,'dir',direction)))),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(a),pg_temp.sid(b),pg_temp.sid(c)),col||' '||direction)
FROM (VALUES
  ('sort_order','asc',40,42,41),('sort_order','desc',42,41,40),
  ('label','asc',42,40,41),('label','desc',41,40,42),
  ('note','asc',42,40,41),('note','desc',40,42,41),
  ('skills','asc',42,41,40),('skills','desc',40,41,42),
  ('student_count','asc',42,40,41),('student_count','desc',41,40,42)
) v(col,direction,a,b,c);
SELECT throws_ok($$SELECT level_table(pg_temp.q('{"tenant_id":"other"}'))$$,'22023','invalid_parameter_value','no tenant override');
SELECT throws_ok($$SELECT level_table(pg_temp.q(),'email')$$,'22023','invalid_parameter_value','unknown choice rejected');

SELECT pg_temp.as_user(11);
CREATE TEMP TABLE pages AS
SELECT n,level_table(pg_temp.q(jsonb_build_object('offset',n))) AS page FROM (VALUES (0),(1000)) v(n);
SELECT ok(bool_and(page @> jsonb_build_object('total',1001,'scopeTotal',1001,'offset',n)
  AND page @> '{"summary":{"nextOrder":91}}'
  AND jsonb_array_length(page->'rows')=least(1000,1001-n)), 'second tenant page ranges and summary') FROM pages;
SELECT is((SELECT array_agg((item->>'id')::uuid ORDER BY n,pos)
  FROM pages,jsonb_array_elements(page->'rows') WITH ORDINALITY AS r(item,pos)),
  ARRAY[pg_temp.sid(1002),pg_temp.sid(1001)] ||
    ARRAY(SELECT pg_temp.sid(k) FROM generate_series(1003,2001) k ORDER BY k),
  'tied levels follow Assessment lexical order with Level 10 before Level 2 across pages');
SELECT ok(level_table(pg_temp.q('{"offset":1000}'),'label') @>
  '{"total":1001,"offset":1000,"rows":[{"label":"Bulk 2001"}]}','level choices include the last page');

SELECT pg_temp.as_user(18);
SELECT ok(level_table(pg_temp.q()) @> '{"total":3,"rows":[{"student_count":2,"inactive_count":1,
  "skills":[{"label":"Dive"}]},{"student_count":10,"inactive_count":0}]}','Operations View sees counts and skills');
SELECT is(level_table(pg_temp.q(),'label')->>'total','3','Operations View sees local choices');
SELECT pg_temp.as_user(19);
SELECT is(level_table(pg_temp.q())->>'total','3','Operations Edit sees local levels');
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
