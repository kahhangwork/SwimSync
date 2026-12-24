BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 00:30+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(59);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('16900000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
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
    'SELECT public.coach_table(pg_temp.q())',
    '42501', 'insufficient_privilege', persona || ' cannot read pages or counts');
  RETURN NEXT throws_ok(
    'SELECT public.coach_table(pg_temp.q(), ''full_name'')',
    '42501', 'insufficient_privilege', persona || ' cannot enumerate names');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.denied(text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-coaches-a', 'TAP Coaches A', 'SWIM-CA17'),
  (pg_temp.sid(2), 'tap-coaches-b', 'TAP Coaches B', 'SWIM-CB17');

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
    'authenticated', 'authenticated', 'tap-coaches-' || n || '@test.local',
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
SELECT pg_temp.make_user(14, 'Twin', 'coach', 1);
SELECT pg_temp.make_user(20, 'Dormant', 'coach', 1);
SELECT pg_temp.make_user(n, 'Foreign', 'coach', 2) FROM generate_series(1001,2001) n;
SELECT pg_temp.make_user(16, 'Platform Only', 'platform_admin');
ANALYZE profiles, coaches;

SELECT pg_temp.as_user(10);
SELECT create_role(label, jsonb_build_object(
  'operations', ops, 'packages', packages, 'profile', 'none', 'admins', 'none',
  'pricing', 'none', 'billing', 'none', 'wages', 'none', 'accounting', 'none'
))
FROM (VALUES
  ('Coaches None', 'none', 'none'),
  ('Coaches View', 'view', 'none'),
  ('Coaches Edit', 'edit', 'none')
) AS r(label, ops, packages);

SELECT pg_temp.make_user(17, 'None A', 'tenant_admin', 1, 'Coaches None');
SELECT pg_temp.make_user(18, 'View A', 'tenant_admin', 1, 'Coaches View');
SELECT pg_temp.make_user(19, 'Edit A', 'tenant_admin', 1, 'Coaches Edit');

SELECT set_config('request.jwt.claims', '{}', true);

UPDATE profiles SET phone=CASE WHEN id=pg_temp.sid(12) THEN '+6591112222' ELSE '+6581113333' END
WHERE id IN (pg_temp.sid(12),pg_temp.sid(14));

CREATE TEMP TABLE instructors AS
SELECT n,c.id FROM generate_series(1,2001) n JOIN coaches c ON c.profile_id=pg_temp.sid(n);
GRANT SELECT ON instructors TO authenticated;

INSERT INTO class_categories (id,tenant_id,name,default_capacity) VALUES
  (pg_temp.sid(21),pg_temp.sid(1),'TAP Group',15),
  (pg_temp.sid(22),pg_temp.sid(2),'TAP Group',15);
INSERT INTO locations (id,tenant_id,name) VALUES
  (pg_temp.sid(31),pg_temp.sid(1),'West'),
  (pg_temp.sid(32),pg_temp.sid(2),'East');

INSERT INTO classes (id,tenant_id,coach_id,title,day_of_week,start_time,end_time,
  location_id,price_per_lesson,category_id,capacity,is_active,deactivated_at)
SELECT pg_temp.sid(k),pg_temp.sid(business),i.id,label,weekday::day_of_week,'09:00','10:00',
  pg_temp.sid(30+business),20,pg_temp.sid(20+business),12,k<>43,CASE WHEN k=43 THEN app_now() END
FROM (VALUES
  (40,1,12,'Lane','tuesday'),
  (41,1,14,'Lane','monday'),
  (42,1,12,'Wave %_,','sunday'),
  (43,1,20,'Retired','friday'),
  (44,2,1001,'Foreign class','wednesday')
) v(k,business,person,label,weekday) JOIN instructors i ON i.n=person;

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT disable_coach((SELECT id FROM instructors WHERE n=20));

SELECT ok(coach_table(pg_temp.q()) @> '{"total":3,"scopeTotal":3}',
  'includes disabled and classless coaches once each');
SELECT ok(coach_table(pg_temp.q('{"search":"%_,"}')) @>
  '{"total":1,"scopeTotal":3,"rows":[{"full_name":"Twin","email":"tap-coaches-12@test.local",
    "phone":"+6591112222","disabled_at":null,"class_titles":["Lane","Wave %_,"]}]}',
  'literal punctuation in one class finds the coach with all active titles');
SELECT is(coach_table(pg_temp.q(jsonb_build_object('search',term)))->>'total',expected,
  'search for '||term)
FROM (VALUES ('tWiN','2'),('COACHES-14@','1'),('81113333','1'),('Retired','0'),('Foreign','0')) v(term,expected);
SELECT is(coach_table(pg_temp.q('{"search":"_"}'))->>'total','1','underscore is literal');
SELECT is(coach_table(pg_temp.q('{"search":"%"}'))->>'total','1','percent is literal');
SELECT ok(coach_table(pg_temp.q(jsonb_build_object('search',term))) @>
  '{"total":1,"rows":[{"phone":"+6591112222"}]}','formatted phone search for '||term)
FROM (VALUES ('9111 2222'),('+65 9111 2222')) v(term);
SELECT ok(coach_table(pg_temp.q(),col)->'rows' @> '[{"value":null}]',col||' has a blank choice')
FROM (VALUES ('phone'),('classes')) v(col);
SELECT is(coach_table(pg_temp.q(),'classes')->>'total','4',
  'three local active classes and a blank choice');
SELECT is((SELECT count(DISTINCT item->>'label')::int FROM jsonb_array_elements(
  coach_table(pg_temp.q('{"search":"Lane"}'),col)->'rows') item WHERE item->>'value' IN (a,b)),
  2,col||' choices distinguish namesakes')
FROM (VALUES
  ('full_name',(SELECT id::text FROM instructors WHERE n=12),(SELECT id::text FROM instructors WHERE n=14)),
  ('classes',pg_temp.sid(40)::text,pg_temp.sid(41)::text)
) v(col,a,b);
CREATE TEMP TABLE choices AS
SELECT col,val FROM (VALUES
  ('full_name',(SELECT id::text FROM instructors WHERE n=12)),
  ('email','tap-coaches-12@test.local'),('phone','+6591112222'),('classes',pg_temp.sid(40)::text)
) v(col,val);
SELECT ok(coach_table(pg_temp.q(),col)->'rows' @> jsonb_build_array(jsonb_build_object('value',val)),
  col||' choice has the filter value') FROM choices;
SELECT ok(coach_table(pg_temp.q(jsonb_build_object('filters',jsonb_build_object(col,jsonb_build_array(val)))))
  @> jsonb_build_object('total',1,'rows',jsonb_build_array(jsonb_build_object(
    'id',(SELECT id FROM instructors WHERE n=12),'profile_id',pg_temp.sid(12),
    'class_titles',jsonb_build_array('Lane','Wave %_,')))),col||' selects the fully hydrated coach')
FROM choices;
SELECT ok(coach_table(pg_temp.q('{"filters":{"phone":[null],"classes":[null],"status":["disabled"]}}'))
  @> '{"total":1,"rows":[{"full_name":"Dormant","phone":null,"class_titles":[]}]}',
  'disabled coach has only a retired class and blank contact number');
SELECT isnt(coach_table(pg_temp.q('{"search":"Dormant"}'))#>>'{rows,0,disabled_at}',
  NULL,'disabled timestamp retained');
SELECT ok(coach_table(pg_temp.q('{"filters":{"phone":[null,"+6581113333"],"status":["active"]}}'))
  @> '{"total":1,"scopeTotal":3,"rows":[{"phone":"+6581113333"}]}',
  'OR within phones and AND across status');
SELECT throws_ok($$SELECT coach_table(pg_temp.q('{"tenant_id":"other"}'))$$,'22023','invalid_parameter_value','no tenant override');
SELECT throws_ok($$SELECT coach_table(pg_temp.q(),'profile_id')$$,'22023','invalid_parameter_value','unknown choice rejected');

RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);
UPDATE profiles SET full_name='Amy' WHERE id=pg_temp.sid(14);
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT is(jsonb_path_query_array(coach_table(pg_temp.q(jsonb_build_object('sort',
  jsonb_build_object('key',col,'dir',direction)))),'$.rows[*].profile_id'),
  jsonb_build_array(pg_temp.sid(a),pg_temp.sid(b),pg_temp.sid(c)),col||' '||direction)
FROM (VALUES
  ('full_name','asc',14,20,12),('full_name','desc',12,20,14),
  ('email','asc',12,14,20),('email','desc',20,14,12),
  ('phone','asc',14,12,20),('phone','desc',12,14,20),
  ('classes','asc',20,14,12),('classes','desc',12,14,20)
) v(col,direction,a,b,c);
SELECT is(coach_table(pg_temp.q(jsonb_build_object('sort',jsonb_build_object('key','status','dir',direction))))
  #>> ARRAY['rows',pos,'profile_id'],pg_temp.sid(20)::text,'disabled position for status '||direction)
FROM (VALUES ('asc','2'),('desc','0')) v(direction,pos);

SELECT pg_temp.as_user(11);
CREATE TEMP TABLE pages AS
SELECT n,coach_table(pg_temp.q(jsonb_build_object('offset',n))) AS page FROM (VALUES (0),(1000)) v(n);
SELECT ok(bool_and(page @> jsonb_build_object('total',1001,'scopeTotal',1001,'offset',n)
  AND jsonb_array_length(page->'rows')=least(1000,1001-n)), 'second tenant page ranges and totals') FROM pages;
SELECT is((SELECT array_agg((item->>'id')::uuid ORDER BY n,pos)
  FROM pages,jsonb_array_elements(page->'rows') WITH ORDINALITY AS r(item,pos)),
  ARRAY(SELECT id FROM instructors WHERE n>=1001 ORDER BY id),'exact tied coach IDs across pages');
SELECT ok(coach_table(pg_temp.q('{"offset":1000}'),'full_name') @> '{"total":1001,"offset":1000}'
  AND jsonb_array_length(coach_table(pg_temp.q('{"offset":1000}'),'full_name')->'rows')=1,
  'coach choices include the last namesake');

SELECT pg_temp.as_user(18);
SELECT is(coach_table(pg_temp.q())->>'total','3','Operations View sees local coaches');
SELECT is(coach_table(pg_temp.q('{"search":"Twin"}'))#>>'{rows,0,email}',
  'tap-coaches-12@test.local','Operations View sees Twin’s email');
SELECT is(coach_table(pg_temp.q(),'full_name')->>'total','3','Operations View sees local choices');
SELECT pg_temp.as_user(19);
SELECT is(coach_table(pg_temp.q())->>'total','3','Operations Edit sees local coaches');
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

RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO locations (id,tenant_id,name) VALUES (pg_temp.sid(33),pg_temp.sid(1),'North');
INSERT INTO classes (id,tenant_id,coach_id,title,day_of_week,start_time,end_time,
  location_id,price_per_lesson,category_id)
SELECT pg_temp.sid(45),pg_temp.sid(1),id,'Lane','monday','09:00','10:00',
  pg_temp.sid(33),20,pg_temp.sid(21) FROM instructors WHERE n=12;
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT ok((SELECT item->>'label' LIKE '%Lane%' AND strpos(item->>'label',pool)>0
    AND strpos(item->>'label',item->>'value')=0
  FROM jsonb_array_elements(coach_table(pg_temp.q(),'classes')->'rows') item
  WHERE item->>'value'=pg_temp.sid(k)::text),
  'Monday Lane choice identifies '||pool||' without exposing a UUID')
FROM (VALUES (41,'West'),(45,'North')) v(k,pool);
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
