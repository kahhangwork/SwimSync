BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 00:30+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(43);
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
    'SELECT public.unassigned_table(pg_temp.q())',
    '42501', 'insufficient_privilege', persona || ' cannot read pages or counts');
  RETURN NEXT throws_ok(
    'SELECT public.unassigned_table(pg_temp.q(), ''full_name'')',
    '42501', 'insufficient_privilege', persona || ' cannot enumerate names');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.denied(text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-waiting-a', 'TAP Waiting A', 'SWIM-FA16'),
  (pg_temp.sid(2), 'tap-waiting-b', 'TAP Waiting B', 'SWIM-FB16');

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
    'authenticated', 'authenticated', 'tap-waiting-' || n || '@test.local',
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
SELECT pg_temp.make_user(13, 'Twin', 'parent');
SELECT pg_temp.make_user(14, 'Twin', 'parent');
SELECT pg_temp.make_user(15, 'Second', 'parent');
SELECT pg_temp.make_user(16, 'Platform Only', 'platform_admin');

SELECT pg_temp.as_user(10);
SELECT create_role(label, jsonb_build_object(
  'operations', ops, 'packages', packages, 'profile', 'none', 'admins', 'none',
  'pricing', 'none', 'billing', 'none', 'wages', 'none', 'accounting', 'none'
))
FROM (VALUES
  ('Waiting None', 'none', 'none'),
  ('Waiting View', 'view', 'none'),
  ('Waiting Edit', 'edit', 'none'),
  ('Waiting Packages', 'view', 'view')
) AS r(label, ops, packages);

SELECT pg_temp.make_user(17, 'None A', 'tenant_admin', 1, 'Waiting None');
SELECT pg_temp.make_user(18, 'View A', 'tenant_admin', 1, 'Waiting View');
SELECT pg_temp.make_user(19, 'Edit A', 'tenant_admin', 1, 'Waiting Edit');
SELECT pg_temp.make_user(20, 'Packages A', 'tenant_admin', 1, 'Waiting Packages');

SELECT set_config('request.jwt.claims', '{}', true);

INSERT INTO students (id,tenant_id,full_name,assignment_status,is_active,inactivated_at)
SELECT pg_temp.sid(n),pg_temp.sid(1),label,
  CASE WHEN n=34 THEN 'assigned' ELSE 'unassigned' END::assignment_status,
  n<>35,CASE WHEN n=35 THEN app_now() END
FROM (VALUES
  (30,'Alpha %_,'),(31,'Beta'),(32,'Beta'),(33,'Delta x,'),
  (34,'Assigned'),(35,'Inactive'),(36,'Same day'),(37,'Future')
) v(n,label);

INSERT INTO students (id,tenant_id,full_name,assignment_status)
SELECT pg_temp.sid(n),pg_temp.sid(2),'Bulk','unassigned' FROM generate_series(2001,1001,-1) n;

CREATE TEMP TABLE families AS
SELECT n,p.id FROM generate_series(13,15) n JOIN parents p ON p.profile_id=pg_temp.sid(n);
GRANT SELECT ON families TO authenticated;
INSERT INTO parent_tenants (parent_id,tenant_id)
SELECT id,pg_temp.sid(1) FROM families;
INSERT INTO parent_tenants (parent_id,tenant_id)
SELECT id,pg_temp.sid(2) FROM families WHERE n=13;
INSERT INTO parent_students (parent_id,student_id)
SELECT id,pg_temp.sid(child) FROM families
JOIN (VALUES (13,30),(14,31),(15,32),(13,1001)) v(person,child) ON n=person;

INSERT INTO class_categories (tenant_id, name) VALUES (pg_temp.sid(1), 'TAP Group');
INSERT INTO locations (tenant_id, name) VALUES (pg_temp.sid(1), 'TAP Pool');
INSERT INTO classes (
  id, tenant_id, coach_id, title, day_of_week, start_time, end_time,
  location_id, price_per_lesson, category_id
)
SELECT pg_temp.sid(k), c.tenant_id, c.id, 'Lane ' || k, weekday::day_of_week, '09:00', '10:00',
  l.id, 30, cc.id
FROM coaches c CROSS JOIN (VALUES (40,'tuesday'),(43,'monday')) v(k,weekday)
JOIN locations l ON l.tenant_id = c.tenant_id AND l.name = 'TAP Pool'
JOIN class_categories cc ON cc.tenant_id = c.tenant_id AND cc.name = 'TAP Group'
WHERE c.profile_id = pg_temp.sid(12);


INSERT INTO trial_bookings (student_id,class_id,session_date,tenant_id,category_id,booked_by,cancelled_at,cancelled_by)
SELECT pg_temp.sid(n),c.id,app_today()+days,pg_temp.sid(1),c.category_id,pg_temp.sid(10),
  CASE WHEN n=31 THEN app_now() END,CASE WHEN n=31 THEN pg_temp.sid(10) END
FROM classes c CROSS JOIN (VALUES (31,7),(32,-1),(36,0),(37,7)) v(n,days)
WHERE c.id=pg_temp.sid(CASE WHEN days=-1 THEN 43 ELSE 40 END);

INSERT INTO package_products (
  id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks
)
VALUES (pg_temp.sid(41), pg_temp.sid(1), 'Alpha Eight', NULL, 8, 30, 12);

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id)
SELECT pg_temp.sid(42), pg_temp.sid(1), id, pg_temp.sid(41)
FROM parents WHERE profile_id = pg_temp.sid(13);

ANALYZE students;

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
UPDATE parent_packages SET status = 'active' WHERE id = pg_temp.sid(42);

SELECT is(jsonb_path_query_array(unassigned_table(pg_temp.q()),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(30),pg_temp.sid(31),pg_temp.sid(32),pg_temp.sid(33)),
  'active unassigned includes cancelled and yesterday trials but excludes today and future trials');
SELECT ok(unassigned_table(pg_temp.q('{"search":"%_,"}')) @>
  '{"total":1,"scopeTotal":4,"summary":{"canSeePayment":true},"rows":[{"full_name":"Alpha %_,"}]}',
  'literal punctuation and scope before search');
SELECT ok(unassigned_table(pg_temp.q('{"search":"TWIN","limit":1}')) @>
  '{"total":2,"scopeTotal":4,"rows":[{"full_name":"Alpha %_,"}]}',
  'both namesake parents match before paging');
SELECT is(unassigned_table(pg_temp.q('{"search":"Bulk"}'))->>'total','0','foreign names absent from search');
SELECT is(unassigned_table(pg_temp.q('{"search":"Bulk"}'),'full_name')->>'total','0','foreign choices absent');
SELECT is((SELECT count(DISTINCT item->>'label')::int FROM jsonb_array_elements(
  unassigned_table(pg_temp.q('{"search":"Beta"}'),'full_name')->'rows') item),2,
  'student choices distinguish namesakes');
SELECT is((SELECT count(DISTINCT item->>'label')::int FROM jsonb_array_elements(
  unassigned_table(pg_temp.q('{"search":"Twin"}'),'parent_name')->'rows') item
  WHERE item->>'value' IN (SELECT id::text FROM families WHERE n IN (13,14))),2,
  'parent choices distinguish namesakes');
SELECT is((SELECT array_agg(f.n ORDER BY f.n) FROM jsonb_array_elements(
  unassigned_table(pg_temp.q('{"search":"Twin"}'),'parent_name')->'rows') item
  JOIN families f ON item->>'value'=f.id::text
  JOIN profiles pr ON pr.id=pg_temp.sid(f.n)
  WHERE f.n IN (13,14) AND pr.email<>'' AND strpos(item->>'label',pr.email)>0),
  ARRAY[13,14],'each namesake parent choice includes its own profile email');
SELECT is(jsonb_path_query_array(unassigned_table(pg_temp.q(jsonb_build_object('filters',
  jsonb_build_object('full_name',jsonb_build_array(pg_temp.sid(32)))))),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(32)),'student ID selects one namesake');
CREATE TEMP TABLE filtered AS
SELECT unassigned_table(pg_temp.q(jsonb_build_object('filters',jsonb_build_object(
  'parent_name',jsonb_build_array((SELECT id FROM families WHERE n=13),(SELECT id FROM families WHERE n=14)),
  'payment',jsonb_build_array('ad_hoc'))))) AS page;
SELECT ok(page @> '{"total":1,"scopeTotal":4}' AND page#>>'{rows,0,id}'=pg_temp.sid(31)::text
  AND page#>>'{rows,0,parent_name}'='Twin',
  'OR parent IDs and AND payment select only the ad hoc child of the two Twins') FROM filtered;
SELECT ok(unassigned_table(pg_temp.q('{"filters":{"payment":[null],"parent_name":[null]}}')) @>
  '{"total":1,"rows":[{"parent_name":"—","coverage":null}]}','blank parent and payment select unclaimed child');
SELECT ok(unassigned_table(pg_temp.q(),'payment') @>
  '{"rows":[{"value":"package"},{"value":"ad_hoc"},{"value":null}]}','payment choices include blanks');
SELECT is(jsonb_path_query_array(unassigned_table(pg_temp.q(jsonb_build_object(
    'filters',jsonb_build_object('full_name',jsonb_build_array(pg_temp.sid(30),pg_temp.sid(32),pg_temp.sid(33))),
    'sort',jsonb_build_object('key',col,'dir',direction)))),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(first_id),pg_temp.sid(second_id),pg_temp.sid(33)),
  col || ' ' || direction || ' sorts by label with blanks last')
FROM (VALUES
  ('parent_name','asc',32,30),('parent_name','desc',30,32),
  ('payment','asc',32,30),('payment','desc',30,32)
) v(col,direction,first_id,second_id);
SELECT throws_ok($$SELECT unassigned_table(pg_temp.q('{"tenant_id":"other"}'))$$,'22023','invalid_parameter_value','no scope override');
SELECT throws_ok($$SELECT unassigned_table(pg_temp.q(),'email')$$,'22023','invalid_parameter_value','unknown column rejected');

SELECT pg_temp.as_user(11);
CREATE TEMP TABLE pages AS SELECT n,unassigned_table(pg_temp.q(jsonb_build_object('offset',n))) AS page
FROM (VALUES (0),(1000)) v(n);
SELECT ok(bool_and(page @> jsonb_build_object('total',1001,'scopeTotal',1001,'offset',n)
  AND jsonb_array_length(page->'rows')=least(1000,1001-n)),
  'second tenant ranges and counts exclude first tenant') FROM pages;
SELECT is((SELECT array_agg((item->>'id')::uuid ORDER BY n,pos)
  FROM pages,jsonb_array_elements(page->'rows') WITH ORDINALITY AS r(item,pos)),
  ARRAY(SELECT pg_temp.sid(k) FROM generate_series(1001,2001) k ORDER BY k),
  'exact tied IDs in order across pages');
SELECT is((SELECT page#>>'{rows,0,coverage,coverage}' FROM pages WHERE n=0),'ad_hoc',
  'shared parent does not bring first tenant package');
SELECT ok(unassigned_table(pg_temp.q('{"offset":1000}'),'full_name') @> '{"total":1001,"offset":1000}',
  'choices include tied names beyond the first thousand');

SELECT pg_temp.as_user(18);
SELECT ok(unassigned_table(pg_temp.q('{"search":"Alpha"}')) @>
  '{"total":1,"summary":{"canSeePayment":false},"rows":[{"coverage":null}]}',
  'Operations View sees covered student without balance');
SELECT throws_ok($$SELECT unassigned_table(pg_temp.q(),'payment')$$,'42501','insufficient_privilege','payment choices denied');
SELECT throws_ok($$SELECT unassigned_table(pg_temp.q('{"filters":{"payment":["package"]}}'))$$,
  '42501','insufficient_privilege','payment filters denied');
SELECT throws_ok($$SELECT unassigned_table(pg_temp.q('{"sort":{"key":"payment","dir":"asc"}}'))$$,
  '42501','insufficient_privilege','payment sort denied');
SELECT pg_temp.as_user(19);
SELECT is(unassigned_table(pg_temp.q())->>'total','4','Operations Edit sees local unassigned students');
SELECT pg_temp.as_user(20);
SELECT ok(unassigned_table(pg_temp.q('{"filters":{"payment":["package","mixed"]}}')) @>
  '{"total":1,"rows":[{"full_name":"Alpha %_,","coverage":{"coverage":"package","lessonsRemaining":8}}]}',
  'Packages View sees the covered student and balance');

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
INSERT INTO parent_students (parent_id,student_id)
SELECT id,pg_temp.sid(33) FROM families WHERE n=13;
INSERT INTO package_products (id,tenant_id,name,lesson_count,rate_per_lesson,validity_weeks)
VALUES (pg_temp.sid(51),pg_temp.sid(1),'Short Eight',8,30,4);
INSERT INTO parent_packages (id,tenant_id,parent_id,product_id)
SELECT pg_temp.sid(52),pg_temp.sid(1),id,pg_temp.sid(51) FROM families WHERE n=13;
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
UPDATE parent_packages SET status='active' WHERE id=pg_temp.sid(52);
RESET ROLE;
UPDATE parent_packages SET value_remaining=0 WHERE id=pg_temp.sid(52);
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(20);
SELECT is((SELECT array_agg(lessons_remaining::int ORDER BY student_id)
  FROM student_package_coverage() WHERE student_id IN (pg_temp.sid(30),pg_temp.sid(33))),
  ARRAY[8,8],'each sibling has one family balance of 8 lessons');
SELECT ok(page->>'total'='2'
  AND jsonb_path_query_array(page,'$.rows[*].id')=jsonb_build_array(pg_temp.sid(30),pg_temp.sid(33))
  AND jsonb_path_query_array(page,'$.rows[*].coverage.coverage')='["package","package"]'::jsonb
  AND jsonb_path_query_array(page,'$.rows[*].coverage.lessonsRemaining')='[8,8]'::jsonb,
  'siblings share the available lessons when the shorter package is exhausted')
FROM (SELECT unassigned_table(pg_temp.q('{"filters":{"payment":["package"]}}')) AS page) result;
RESET ROLE;
UPDATE parent_packages SET value_remaining=60 WHERE id=pg_temp.sid(52);
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(20);
SELECT is((SELECT array_agg(lessons_remaining::int ORDER BY student_id)
  FROM student_package_coverage() WHERE student_id IN (pg_temp.sid(30),pg_temp.sid(33))),
  ARRAY[10,10],'each sibling has one family balance of 10 lessons');
SELECT ok(page->>'total'='2'
  AND jsonb_path_query_array(page,'$.rows[*].id')=jsonb_build_array(pg_temp.sid(30),pg_temp.sid(33))
  AND jsonb_path_query_array(page,'$.rows[*].coverage.coverage')='["package","package"]'::jsonb
  AND jsonb_path_query_array(page,'$.rows[*].coverage.lessonsRemaining')='[10,10]'::jsonb,
  'siblings each appear once with the combined balance of both packages')
FROM (SELECT unassigned_table(pg_temp.q('{"filters":{"payment":["package"]}}')) AS page) result;
SELECT * FROM finish();
ROLLBACK;
