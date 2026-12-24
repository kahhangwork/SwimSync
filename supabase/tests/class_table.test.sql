BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 00:30+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(75);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('16890000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;

CREATE FUNCTION pg_temp.q(patch jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{
    "search":"","searchField":"all",
    "filters":{},
    "sort":{"key":"title","dir":"asc"},"offset":0,"limit":1000
  }'::jsonb || patch
$$;

CREATE FUNCTION pg_temp.denied(persona text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  RETURN NEXT throws_ok(
    'SELECT public.class_table(pg_temp.q())',
    '42501', 'insufficient_privilege', persona || ' cannot read pages or counts');
  RETURN NEXT throws_ok(
    'SELECT public.class_table(pg_temp.q(), ''title'')',
    '42501', 'insufficient_privilege', persona || ' cannot enumerate names');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.denied(text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-classes-a', 'TAP Classes A', 'SWIM-CA16'),
  (pg_temp.sid(2), 'tap-classes-b', 'TAP Classes B', 'SWIM-CB16');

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
    'authenticated', 'authenticated', 'tap-classes-' || n || '@test.local',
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
SELECT pg_temp.make_user(15, 'Foreign', 'coach', 2);
SELECT pg_temp.make_user(16, 'Platform Only', 'platform_admin');

SELECT pg_temp.as_user(10);
SELECT create_role(label, jsonb_build_object(
  'operations', ops, 'packages', packages, 'profile', 'none', 'admins', 'none',
  'pricing', pricing, 'billing', 'none', 'wages', 'none', 'accounting', 'none'
))
FROM (VALUES
  ('Classes None', 'none', 'none', 'none'),
  ('Classes View', 'view', 'none', 'none'),
  ('Classes Edit', 'edit', 'none', 'none'),
  ('Classes Price', 'view', 'none', 'view')
) AS r(label, ops, packages, pricing);

SELECT pg_temp.make_user(17, 'None A', 'tenant_admin', 1, 'Classes None');
SELECT pg_temp.make_user(18, 'View A', 'tenant_admin', 1, 'Classes View');
SELECT pg_temp.make_user(19, 'Edit A', 'tenant_admin', 1, 'Classes Edit');
SELECT pg_temp.make_user(20, 'Price A', 'tenant_admin', 1, 'Classes Price');

SELECT set_config('request.jwt.claims', '{}', true);

INSERT INTO class_categories (id,tenant_id,name,default_capacity) VALUES
  (pg_temp.sid(21),pg_temp.sid(1),'TAP Group',15),
  (pg_temp.sid(22),pg_temp.sid(2),'TAP Group',15);
INSERT INTO locations (id,tenant_id,name) VALUES
  (pg_temp.sid(31),pg_temp.sid(1),'West'),
  (pg_temp.sid(32),pg_temp.sid(1),'East'),
  (pg_temp.sid(33),pg_temp.sid(2),'Foreign Pool');

CREATE TEMP TABLE instructors AS
SELECT n,c.id,c.tenant_id FROM (VALUES (12),(14),(15)) v(n)
JOIN coaches c ON c.profile_id=pg_temp.sid(n);
GRANT SELECT ON instructors TO authenticated;

INSERT INTO classes (id,tenant_id,coach_id,title,day_of_week,start_time,end_time,
  location_id,price_per_lesson,category_id,capacity,is_active,deactivated_at)
SELECT pg_temp.sid(k),i.tenant_id,i.id,label,weekday::day_of_week,t::time,t::time+interval '1 hour',
  pg_temp.sid(pool),price,pg_temp.sid(21),12,k<>43,CASE WHEN k=43 THEN app_now() END
FROM (VALUES
  (40,12,'Lane','tuesday','09:00',31,9),
  (41,14,'Lane','monday','11:00',32,100),
  (42,12,'Wave %_,','sunday','08:00',31,20),
  (43,14,'Wave x,','friday','12:00',32,10)
) v(k,person,label,weekday,t,pool,price) JOIN instructors i ON i.n=person;

INSERT INTO classes (id,tenant_id,coach_id,title,day_of_week,start_time,end_time,
  location_id,price_per_lesson,category_id)
SELECT pg_temp.sid(k),i.tenant_id,i.id,'Bulk','monday','09:00','10:00',
  pg_temp.sid(33),50,pg_temp.sid(22)
FROM instructors i CROSS JOIN generate_series(2001,1001,-1) k WHERE i.n=15;

INSERT INTO students (id,tenant_id,full_name,assignment_status)
SELECT pg_temp.sid(n),pg_temp.sid(1),'Child '||n,
  (CASE WHEN n<63 THEN 'assigned' ELSE 'unassigned' END)::assignment_status
FROM generate_series(50,66) n;
INSERT INTO student_class_enrolments (student_id,class_id,is_active,unenrolled_at)
SELECT pg_temp.sid(n),pg_temp.sid(CASE WHEN n<52 OR n=62 THEN 40 ELSE 41 END),
  n<>62,CASE WHEN n=62 THEN app_now() END
FROM generate_series(50,62) n;
INSERT INTO trial_bookings (student_id,class_id,session_date,tenant_id,category_id,booked_by,cancelled_at,cancelled_by)
SELECT pg_temp.sid(n),pg_temp.sid(k),app_today()+days,pg_temp.sid(1),pg_temp.sid(21),pg_temp.sid(10),
  CASE WHEN n=66 THEN app_now() END,CASE WHEN n=66 THEN pg_temp.sid(10) END
FROM (VALUES (63,41,-1),(64,40,0),(65,40,7),(66,40,7)) v(n,k,days);

ANALYZE classes;

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT ok(class_table(pg_temp.q()) @>
  '{"total":3,"scopeTotal":3,"summary":{"active":3,"retired":1},
    "rows":[{"title":"Lane","coach_name":"Twin","day_of_week":"tuesday","start_time":"09:00:00",
      "end_time":"10:00:00","location_name":"West","price_per_lesson":9,"capacity":12,
      "category_default_capacity":15,"student_count":2,"trial_count":2,"is_active":true,"deactivated_at":null},
      {"day_of_week":"monday","student_count":10,"trial_count":0}]}',
  'active enrolments and upcoming uncancelled trials include today in Singapore without join duplication');
SELECT ok(class_table(pg_temp.q('{"search":"%_,"}'),'',true) @>
  '{"total":1,"scopeTotal":4,"summary":{"active":3,"retired":1},"rows":[{"title":"Wave %_,"}]}',
  'punctuation is literal even with the retired wildcard match in scope');
SELECT ok(class_table(pg_temp.q('{"search":"x,"}'),'',true) @>
  '{"total":1,"rows":[{"title":"Wave x,","is_active":false}]}','retired rows available on request');
SELECT is(class_table(pg_temp.q(),'title')->>'total','3','choices exclude retired by default');
SELECT is(class_table(pg_temp.q(),'title',true)->>'total','4','choices include retired on request');
SELECT is(class_table(pg_temp.q('{"search":"tWiN"}'))->>'total','3','coach search includes both namesakes');
SELECT is(class_table(pg_temp.q('{"search":"West"}'))->>'total','0','location outside search fields');
SELECT is(class_table(pg_temp.q('{"search":"Bulk"}'))->>'total','0','foreign classes absent');
SELECT is(class_table(pg_temp.q('{"search":"Foreign"}'),'coach_name')->>'total','0','foreign coaches absent');
SELECT is((SELECT count(DISTINCT item->>'label')::int FROM jsonb_array_elements(
  class_table(pg_temp.q('{"search":"Lane"}'),col)->'rows') item),2,col||' choices distinguish namesakes')
FROM (VALUES ('title'),('coach_name')) v(col);
CREATE TEMP TABLE choices AS
SELECT col,val FROM (VALUES ('title',pg_temp.sid(41)::text),('coach_name',(SELECT id::text FROM instructors WHERE n=14)),
  ('location_name',pg_temp.sid(32)::text),('day_of_week','monday'),('start_time','11:00:00/12:00:00'),
  ('price_per_lesson','100.00'),('student_count','10')) v(col,val);
SELECT ok(class_table(pg_temp.q(),col)->'rows' @> jsonb_build_array(jsonb_build_object('value',val)),
  col||' returns the filter value') FROM choices;
SELECT is(jsonb_path_query_array(class_table(pg_temp.q(jsonb_build_object('filters',
  jsonb_build_object(col,jsonb_build_array(val))))),'$.rows[*].id'),jsonb_build_array(pg_temp.sid(41)),
  col||' choice selects one class')
FROM choices;
SELECT ok(class_table(pg_temp.q('{"filters":{"day_of_week":["monday","tuesday"],"student_count":["2"]}}')) @>
  '{"total":1,"scopeTotal":3,"summary":{"active":3,"retired":1},"rows":[{"day_of_week":"tuesday"}]}',
  'OR weekdays and AND student count retain global summary');
SELECT is(jsonb_path_query_array(class_table(pg_temp.q(jsonb_build_object('sort',
  jsonb_build_object('key',col,'dir',direction)))),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(a),pg_temp.sid(b),pg_temp.sid(c)),col||' '||direction)
FROM (VALUES
  ('title','asc',40,41,42),('title','desc',42,40,41),
  ('day_of_week','asc',41,40,42),('day_of_week','desc',42,40,41),
  ('price_per_lesson','asc',40,42,41),('price_per_lesson','desc',41,42,40),
  ('student_count','asc',42,40,41),('student_count','desc',41,40,42),
  ('start_time','asc',42,40,41),('start_time','desc',41,40,42),
  ('location_name','asc',41,40,42),('location_name','desc',40,42,41)
) v(col,direction,a,b,c);
RESET ROLE;
UPDATE profiles SET full_name='Coach' WHERE id=pg_temp.sid(14);
SET LOCAL ROLE authenticated;
SELECT is(jsonb_path_query_array(class_table(pg_temp.q(jsonb_build_object('sort',
  jsonb_build_object('key','coach_name','dir',direction)))),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(a),pg_temp.sid(b),pg_temp.sid(c)),'coach_name '||direction)
FROM (VALUES ('asc',41,40,42),('desc',40,42,41)) v(direction,a,b,c);
RESET ROLE;
UPDATE profiles SET full_name='Twin' WHERE id=pg_temp.sid(14);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT class_table(pg_temp.q('{"tenant_id":"other"}'))$$,'22023','invalid_parameter_value','no tenant override');
SELECT throws_ok($$SELECT class_table(pg_temp.q(),'email')$$,'22023','invalid_parameter_value','unknown choice rejected');

SELECT pg_temp.as_user(11);
CREATE TEMP TABLE pages AS
SELECT n,class_table(pg_temp.q(jsonb_build_object('offset',n))) AS page FROM (VALUES (0),(1000)) v(n);
SELECT ok(bool_and(page @> jsonb_build_object('total',1001,'scopeTotal',1001,'offset',n)
  AND page @> '{"summary":{"active":1001,"retired":0}}'
  AND jsonb_array_length(page->'rows')=least(1000,1001-n)), 'second tenant page ranges and summary') FROM pages;
SELECT is((SELECT array_agg((item->>'id')::uuid ORDER BY n,pos)
  FROM pages,jsonb_array_elements(page->'rows') WITH ORDINALITY AS r(item,pos)),
  ARRAY(SELECT pg_temp.sid(k) FROM generate_series(1001,2001) k ORDER BY k),
  'exact tied class IDs across pages');
SELECT ok(class_table(pg_temp.q('{"offset":1000}'),'title') @> '{"total":1001,"offset":1000}'
  AND jsonb_array_length(class_table(pg_temp.q('{"offset":1000}'),'title')->'rows')=1,
  'class choices include the last namesake');

SELECT pg_temp.as_user(18);
SELECT is(class_table(pg_temp.q())->>'total','3','Operations View sees local classes');
SELECT ok(class_table(pg_temp.q())->'rows' @> jsonb_build_array(
  jsonb_build_object('id',pg_temp.sid(k),'student_count',enrolled)),
  'Operations View sees enrolment count for class '||k)
FROM (VALUES (40,2),(41,10)) v(k,enrolled);
SELECT is(class_table(pg_temp.q(),'coach_name')->>'total','2','Operations View sees local coaches');
SELECT pg_temp.as_user(19);
SELECT is(class_table(pg_temp.q())->>'total','3','Operations Edit sees local classes');
SELECT is(jsonb_path_query_array(class_table(pg_temp.q()),'$.rows[*].price_per_lesson'),'[null,null,null]'::jsonb,
  'a role without Pricing gets no class price');
SELECT is((SELECT count(*)::int FROM admin_tables.class_prices()),0,'nor from the price list behind the table');
SELECT throws_ok(format('SELECT class_table(pg_temp.q(%L),%L)',patch,col),
  '22023','invalid_parameter_value','a role without Pricing cannot '||what||' by class price')
FROM (VALUES ('{}','price_per_lesson','list choices'),('{"sort":{"key":"price_per_lesson","dir":"asc"}}','','sort'),
  ('{"filters":{"price_per_lesson":["9.00"]}}','','filter')) v(patch,col,what);
SELECT pg_temp.as_user(20);
SELECT is((SELECT count(*)::int FROM admin_tables.class_prices()),4,'Pricing View reads this business''s prices only');
SELECT ok(class_table(pg_temp.q())->'rows' @> '[{"title":"Lane","price_per_lesson":9}]','Pricing View sees the class price');
SELECT is(class_table(pg_temp.q('{"filters":{"price_per_lesson":["100.00"]}}'))->>'total','1','Pricing View filters by the class price');
SELECT is(class_table(pg_temp.q(),'price_per_lesson')->>'total','3','Pricing View lists price choices');
SELECT is(jsonb_path_query_array(class_table(pg_temp.q('{"sort":{"key":"price_per_lesson","dir":"desc"}}')),'$.rows[0].id'),
  jsonb_build_array(pg_temp.sid(41)),'Pricing View sorts by the class price');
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
INSERT INTO classes (id,tenant_id,coach_id,title,day_of_week,start_time,end_time,
  location_id,price_per_lesson,category_id)
SELECT pg_temp.sid(k),i.tenant_id,i.id,'Early','monday','09:00','10:00',
  pg_temp.sid(31),20,pg_temp.sid(21)
FROM (VALUES (45,12),(44,14)) v(k,person) JOIN instructors i ON i.n=person;
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT is(jsonb_path_query_array(class_table(pg_temp.q(jsonb_build_object('sort',
  jsonb_build_object('key',col,'dir',direction)))),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(a),pg_temp.sid(b),pg_temp.sid(c),pg_temp.sid(d),pg_temp.sid(e)),
  col||' '||direction||' keeps secondary schedule order and tied IDs ascending')
FROM (VALUES
  ('day_of_week','asc',44,45,41,40,42),('day_of_week','desc',42,40,44,45,41),
  ('start_time','asc',42,44,45,40,41),('start_time','desc',41,44,45,40,42)
) v(col,direction,a,b,c,d,e);
SELECT * FROM finish();
ROLLBACK;
