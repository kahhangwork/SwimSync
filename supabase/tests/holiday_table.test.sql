BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 00:30+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(44);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('16930000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;

CREATE FUNCTION pg_temp.q(patch jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{
    "search":"","searchField":"all",
    "filters":{},
    "sort":{"key":"holiday_date","dir":"asc"},"offset":0,"limit":1000
  }'::jsonb || patch
$$;

CREATE FUNCTION pg_temp.denied(persona text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  RETURN NEXT throws_ok(
    'SELECT public.holiday_table(pg_temp.q())',
    '42501', 'insufficient_privilege', persona || ' cannot read pages or counts');
  RETURN NEXT throws_ok(
    'SELECT public.holiday_table(pg_temp.q(), ''name'')',
    '42501', 'insufficient_privilege', persona || ' cannot enumerate name');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.denied(text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-holidays-a', 'TAP Holidays A', 'SWIM-PA16'),
  (pg_temp.sid(2), 'tap-holidays-b', 'TAP Holidays B', 'SWIM-PB16');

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
    'authenticated', 'authenticated', 'tap-holidays-' || n || '@test.local',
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
  ('Holidays None', 'none', 'none'),
  ('Holidays View', 'view', 'none'),
  ('Holidays Edit', 'edit', 'none')
) AS r(label, ops, packages);

SELECT pg_temp.make_user(17, 'None A', 'tenant_admin', 1, 'Holidays None');
SELECT pg_temp.make_user(18, 'View A', 'tenant_admin', 1, 'Holidays View');
SELECT pg_temp.make_user(19, 'Edit A', 'tenant_admin', 1, 'Holidays Edit');

SELECT set_config('request.jwt.claims', '{}', true);

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);

SELECT is(holiday_table(pg_temp.q())->>'total','0','empty calendar');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO parent_tenants (parent_id,tenant_id)
SELECT id,pg_temp.sid(1) FROM parents WHERE profile_id=pg_temp.sid(13);
INSERT INTO tenant_public_holidays(id,tenant_id,holiday_date,name) VALUES
  (pg_temp.sid(40),pg_temp.sid(1),'2026-03-02','Day 10 %_,'),
  (pg_temp.sid(41),pg_temp.sid(1),'2026-03-09','Day 2'),
  (pg_temp.sid(42),pg_temp.sid(1),'2026-03-16','Day 2');
INSERT INTO tenant_public_holidays(id,tenant_id,holiday_date,name)
SELECT pg_temp.sid(k),pg_temp.sid(2),date '2026-03-02'+(k-1001),'Bulk '||(k-1000)
FROM generate_series(2001,1001,-1) k;
ANALYZE tenant_public_holidays;
INSERT INTO locations(id,tenant_id,name) VALUES (pg_temp.sid(22),pg_temp.sid(1),'Pool');
INSERT INTO class_categories(id,tenant_id,name,default_capacity) VALUES (pg_temp.sid(21),pg_temp.sid(1),'Group',15);
INSERT INTO classes(id,tenant_id,coach_id,title,day_of_week,start_time,end_time,location_id,price_per_lesson,category_id,capacity)
SELECT pg_temp.sid(23),tenant_id,id,'Lane','monday','09:00','10:00',pg_temp.sid(22),50,pg_temp.sid(21),12
FROM coaches WHERE profile_id=pg_temp.sid(12);
INSERT INTO students(id,full_name,date_of_birth,assignment_status,tenant_id,created_by)
VALUES (pg_temp.sid(24),'TAP Child','2017-04-04','assigned',pg_temp.sid(1),pg_temp.sid(10));
INSERT INTO parent_students(parent_id,student_id)
SELECT id,pg_temp.sid(24) FROM parents WHERE profile_id=pg_temp.sid(13);
INSERT INTO student_class_enrolments(student_id,class_id,is_active,enrolled_at)
VALUES (pg_temp.sid(24),pg_temp.sid(23),true,'2026-03-01');
INSERT INTO lesson_sessions(id,class_id,session_date,start_time,end_time)
VALUES (pg_temp.sid(25),pg_temp.sid(23),'2026-03-02','09:00','10:00');
INSERT INTO attendance(lesson_session_id,student_id,status,marked_by)
VALUES (pg_temp.sid(25),pg_temp.sid(24),'holiday',pg_temp.sid(10));
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT ok(holiday_table(pg_temp.q('{"search":"%_,"}')) @>
 '{"total":1,"scopeTotal":3,"rows":[{"name":"Day 10 %_,","void_count":1}]}','literal name and void count');
SELECT is(holiday_table(pg_temp.q('{"search":"2026-03-09"}'))->>'total','1','date search');
SELECT is(holiday_table(pg_temp.q('{"search":"bulk"}'))->>'total','0','foreign rows hidden');
SELECT is(holiday_table(pg_temp.q('{"search":"bulk"}'),'name')->>'total','0','foreign choices hidden');
SELECT is(holiday_table(pg_temp.q('{"search":"dAy 2"}'),'name')->>'total','2','namesakes separate');
CREATE TEMP TABLE choices AS SELECT * FROM (VALUES
 ('holiday_date','2026-03-02',40),('name',pg_temp.sid(41)::text,41),('void_count','1',40)
) v(col,val,k);
SELECT ok(holiday_table(pg_temp.q(),col)->'rows' @> jsonb_build_array(jsonb_build_object('value',val)),
  col||' offers value '||coalesce(val,'blank')) FROM choices;
SELECT is(jsonb_path_query_array(holiday_table(pg_temp.q(jsonb_build_object('filters',
  jsonb_build_object(col,jsonb_build_array(val))))),'$.rows[*].id'),jsonb_build_array(pg_temp.sid(k)),
  col||' value '||coalesce(val,'blank')||' selects one holiday')
FROM choices;

SELECT is(holiday_table(pg_temp.q('{"filters":{"holiday_date":["2026-03-02","2026-03-09"],"void_count":["0"]}}'))->>'total','1','AND across OR within');
SELECT is(holiday_table(pg_temp.q('{"filters":{"holiday_date":["2026-03-02"],"void_count":["0"]}}'),'void_count')->>'total','1','ignore own filter');
SELECT is(jsonb_path_query_array(holiday_table(pg_temp.q(jsonb_build_object('sort',
  jsonb_build_object('key',col,'dir',direction)))),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(a),pg_temp.sid(b),pg_temp.sid(c)),col||' '||direction)
FROM (VALUES
  ('holiday_date','asc',40,41,42),('holiday_date','desc',42,41,40),
  ('name','asc',41,42,40),('name','desc',40,41,42),
  ('void_count','asc',41,42,40),('void_count','desc',40,41,42)
) v(col,direction,a,b,c);
SELECT throws_ok($$SELECT holiday_table(pg_temp.q('{"tenant_id":"other"}'))$$,'22023','invalid_parameter_value','no tenant override');
SELECT throws_ok($$SELECT holiday_table(pg_temp.q(),'email')$$,'22023','invalid_parameter_value','unknown choice rejected');

SELECT pg_temp.as_user(11);
RESET ROLE;
SELECT is(holiday_table(pg_temp.q())->>'scopeTotal','1001','owner claims scope the calendar even without RLS');
SELECT is(holiday_table(pg_temp.q('{"search":"Day 2"}'),'name')->>'total','0','foreign names hidden even without RLS');
SELECT ok(holiday_table(pg_temp.q('{"search":"2026-03-02"}')) @>
  '{"total":1,"rows":[{"name":"Bulk 1","void_count":0}]}','foreign attendance excluded on the same date even without RLS');
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE pages AS
SELECT n,holiday_table(pg_temp.q(jsonb_build_object('offset',n))) AS page FROM (VALUES (0),(1000)) v(n);
SELECT ok(bool_and(page @> jsonb_build_object('total',1001,'scopeTotal',1001,'offset',n)
  AND NOT jsonb_path_exists(page,'$.rows[*] ? (@.void_count != 0)')
  AND jsonb_array_length(page->'rows')=least(1000,1001-n)), 'second tenant page ranges and summary') FROM pages;
SELECT is((SELECT array_agg((item->>'id')::uuid ORDER BY n,pos)
  FROM pages,jsonb_array_elements(page->'rows') WITH ORDINALITY AS r(item,pos)),
  ARRAY(SELECT pg_temp.sid(k) FROM generate_series(1001,2001) k ORDER BY k),
  'date order across both pages');
SELECT ok(holiday_table(pg_temp.q('{"offset":1000}'),'name') @>
  '{"total":1001,"offset":1000,"rows":[{"label":"Bulk 1001"}]}','holiday choices include the last page');

SELECT pg_temp.as_user(18);
SELECT ok(holiday_table(pg_temp.q()) @> '{"total":3,"rows":[{"void_count":1}]}','Operations View sees counts');
SELECT is(holiday_table(pg_temp.q(),'name')->>'total','3','Operations View sees local choices');
SELECT pg_temp.as_user(19);
SELECT is(holiday_table(pg_temp.q())->>'total','3','Operations Edit sees local holidays');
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
