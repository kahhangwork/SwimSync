BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(64);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('16400000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;

CREATE FUNCTION pg_temp.q(patch jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{
    "search":"","searchField":"student","filters":{},
    "sort":{"key":"session_date","dir":"desc"},"offset":0,"limit":1000
  }'::jsonb || patch
$$;

CREATE FUNCTION pg_temp.ids(page jsonb) RETURNS uuid[] LANGUAGE sql IMMUTABLE AS $$
  SELECT array_agg((item ->> 'id')::uuid ORDER BY pos)
  FROM jsonb_array_elements(page -> 'rows') WITH ORDINALITY AS r(item, pos)
$$;

CREATE FUNCTION pg_temp.query_state(patch jsonb, col text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.attendance_table(pg_temp.q(patch), col);
  RETURN '00000';
EXCEPTION WHEN invalid_parameter_value THEN
  RETURN SQLSTATE;
END
$$;

CREATE FUNCTION pg_temp.denied(n integer, persona text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user(n);
  RETURN NEXT throws_ok('SELECT * FROM admin_tables.operations_marks()',
    '42501', 'insufficient_privilege', persona || ' cannot read marks directly');
  RETURN NEXT throws_ok('SELECT public.attendance_table(pg_temp.q())',
    '42501', 'insufficient_privilege', persona || ' cannot read attendance or counts');
  RETURN NEXT throws_ok($sql$SELECT public.attendance_table(pg_temp.q(), 'coach_name')$sql$,
    '42501', 'insufficient_privilege', persona || ' cannot enumerate coaches');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.ids(jsonb), pg_temp.denied(integer,text), pg_temp.query_state(jsonb,text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-attendance-a', 'TAP Attendance A', 'SWIM-IA16'),
  (pg_temp.sid(2), 'tap-attendance-b', 'TAP Attendance B', 'SWIM-IB16');

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.sid(n),
  'authenticated', 'authenticated', 'tap-attendance-' || n || '@test.local',
  'x', app_now(), '{"provider":"email"}',
  jsonb_strip_nulls(jsonb_build_object(
    'full_name', label, 'role', kind, 'tenant_id', pg_temp.sid(business)
  )), app_now(), app_now(), '', '', '', ''
FROM (VALUES
  (10, 'Owner A', 'tenant_admin', 1),
  (11, 'Owner B', 'tenant_admin', 2),
  (12, 'Coach A', 'coach', 1),
  (20, 'Zed Cover', 'coach', 1),
  (21, 'Able Shadow', 'coach', 1),
  (22, 'Away Shadow', 'coach', 1),
  (13, 'Coach B', 'coach', 2),
  (14, 'Family Alpha', 'parent', NULL),
  (19, 'Family Alpha', 'parent', NULL),
  (15, 'Platform Only', 'platform_admin', NULL)
) AS u(n, label, kind, business);

SELECT pg_temp.as_user(10);
SELECT create_role(label, jsonb_build_object(
  'operations', ops, 'billing', billing, 'profile', 'none', 'admins', 'none',
  'pricing', 'none', 'packages', 'none', 'wages', 'none', 'accounting', 'none'
))
FROM (VALUES
  ('Attendance None', 'none', 'none'),
  ('Attendance View', 'view', 'none'),
  ('Attendance Edit', 'edit', 'none')
) AS r(label, ops, billing);

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.sid(n),
  'authenticated', 'authenticated', 'tap-attendance-' || n || '@test.local',
  'x', app_now(), '{"provider":"email"}',
  jsonb_build_object('full_name', label, 'role', 'tenant_admin',
    'tenant_id', pg_temp.sid(1), 'admin_role_id', r.id),
  app_now(), app_now(), '', '', '', ''
FROM (VALUES (16, 'Attendance None'), (17, 'Attendance View'), (18, 'Attendance Edit')) AS u(n, label)
JOIN tenant_roles r ON r.tenant_id = pg_temp.sid(1) AND r.name = u.label;
SELECT set_config('request.jwt.claims', '{}', true);

INSERT INTO class_categories (tenant_id, name)
SELECT pg_temp.sid(n), 'Attendance category' FROM generate_series(1,2) AS s(n);

INSERT INTO locations (tenant_id, name)
SELECT pg_temp.sid(n), 'Attendance pool' FROM generate_series(1,2) AS s(n);

CREATE TEMP TABLE staff AS
SELECT n, c.id FROM (VALUES (12),(13),(20),(21),(22)) AS u(n)
JOIN coaches c ON c.profile_id = pg_temp.sid(n);
GRANT SELECT ON staff TO authenticated;

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.sid(n), c.id, title, 'saturday', starts::time, starts::time + interval '1 hour', l.id, 30, cc.id
FROM (VALUES (41,12,'Lane 10','09:00'), (42,12,'Lane 2','10:00'),
  (43,13,'Lane 10','09:00'), (44,12,'Bulk','11:00')) AS u(n,coach,title,starts)
JOIN coaches c ON c.profile_id = pg_temp.sid(coach)
JOIN locations l ON l.tenant_id = c.tenant_id AND l.name = 'Attendance pool'
JOIN class_categories cc ON cc.tenant_id = c.tenant_id AND cc.name = 'Attendance category';

INSERT INTO students (id, full_name, assignment_status, tenant_id)
SELECT pg_temp.sid(n), 'Twin %_,(A)', 'assigned', pg_temp.sid(business)
FROM (VALUES (31,1),(32,1),(33,2)) AS u(n,business);

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, pg_temp.sid(business)
FROM (VALUES (14,1),(19,1),(14,2)) AS u(person,business)
JOIN parents p ON p.profile_id = pg_temp.sid(person);

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, pg_temp.sid(child)
FROM (VALUES (14,31),(19,32),(14,33)) AS u(person,child)
JOIN parents p ON p.profile_id = pg_temp.sid(person);

INSERT INTO students (id, full_name, assignment_status, tenant_id)
SELECT pg_temp.sid(n), 'Bulk ' || n, 'assigned', pg_temp.sid(1)
FROM generate_series(1001,2001) AS u(n);

INSERT INTO student_class_enrolments (student_id, class_id, is_active)
SELECT pg_temp.sid(n), pg_temp.sid(44), true FROM generate_series(1001,2001) AS u(n)
UNION ALL
SELECT pg_temp.sid(n), pg_temp.sid(n+10), true FROM generate_series(31,33) AS u(n);

INSERT INTO lesson_sessions (id, class_id, session_date, status)
VALUES
  (pg_temp.sid(51),pg_temp.sid(41),'2026-08-01','completed'),
  (pg_temp.sid(52),pg_temp.sid(42),'2026-08-01','completed'),
  (pg_temp.sid(53),pg_temp.sid(43),'2026-08-01','completed'),
  (pg_temp.sid(54),pg_temp.sid(44),'2026-08-15','completed'),
  (pg_temp.sid(55),pg_temp.sid(41),'2026-08-08','completed');

INSERT INTO attendance (id, lesson_session_id, student_id, status, marked_by)
SELECT pg_temp.sid(n+2000), pg_temp.sid(54), pg_temp.sid(n), 'present', pg_temp.sid(12)
FROM generate_series(1001,2001) AS u(n) ORDER BY n DESC;

INSERT INTO attendance (id, lesson_session_id, student_id, status, marked_by)
VALUES
  (pg_temp.sid(61),pg_temp.sid(51),pg_temp.sid(31),'absent',pg_temp.sid(12)),
  (pg_temp.sid(62),pg_temp.sid(52),pg_temp.sid(32),'present',pg_temp.sid(12)),
  (pg_temp.sid(63),pg_temp.sid(53),pg_temp.sid(33),'present',pg_temp.sid(13)),
  (pg_temp.sid(64),pg_temp.sid(55),pg_temp.sid(31),'holiday',pg_temp.sid(12));

ANALYZE students, student_class_enrolments, attendance;

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT assign_class_shadow(pg_temp.sid(41), id, '2026-08-01') FROM staff WHERE n IN (21,22);
SELECT set_session_main_coach(pg_temp.sid(51), id) FROM staff WHERE n = 20;
RESET ROLE;
INSERT INTO session_coach_absences (lesson_session_id, coach_id, tenant_id, marked_by)
SELECT pg_temp.sid(51), id, pg_temp.sid(1), pg_temp.sid(10) FROM staff WHERE n = 22;

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(11);
SELECT is(pg_temp.ids(public.attendance_table(pg_temp.q())), ARRAY[pg_temp.sid(63)],
  'tenant B sees its matching mark alone');
SELECT ok(public.attendance_table(pg_temp.q(), 'student_name') @>
  jsonb_build_object('total',1,'rows',jsonb_build_array(jsonb_build_object('value',pg_temp.sid(33)))),
  'tenant B can select only its own namesake');

SELECT pg_temp.denied(14, 'Parent linked to both tenants');
SELECT pg_temp.denied(12, 'Teaching coach');
SELECT pg_temp.denied(15, 'Platform only');
SELECT pg_temp.denied(16, 'Operations None');

SELECT pg_temp.as_user(17);
SELECT ok(has_admin_area(pg_temp.sid(1),'operations','view')
  AND NOT has_admin_area(pg_temp.sid(1),'operations','edit'), 'Operations View only');

CREATE TEMP TABLE pages AS
SELECT start_at, public.attendance_table(pg_temp.q(jsonb_build_object('offset',start_at))) AS page
FROM (VALUES (0),(1000)) AS offsets(start_at);

SELECT is(pg_temp.ids(page), ARRAY(SELECT pg_temp.sid(n) FROM generate_series(3001,4000) AS u(n) ORDER BY n),
  'first thousand tied dates ordered by student then mark ID') FROM pages WHERE start_at = 0;
SELECT is(pg_temp.ids(page), ARRAY[pg_temp.sid(4001),pg_temp.sid(64),pg_temp.sid(61),pg_temp.sid(62)],
  'second page finishes the tie and returns all older local marks once') FROM pages WHERE start_at = 1000;
SELECT ok(bool_and(page @> jsonb_build_object('total',1004,'scopeTotal',1004,'offset',start_at)),
  'exact authorised counts on both pages') FROM pages;
SELECT ok(bool_and(length(page->>'revision') > 0) AND count(DISTINCT page->>'revision') = 1,
  'one export revision across pages') FROM pages;

SELECT is(page #> '{rows,2}', jsonb_build_object(
  'id',pg_temp.sid(61),'lesson_session_id',pg_temp.sid(51),'session_date','2026-08-01',
  'student_id',pg_temp.sid(31),'student_name','Twin %_,(A)','status','absent',
  'class_id',pg_temp.sid(41),'class_title','Lane 10','is_cover',true,
  'main_coach_id',(SELECT id FROM staff WHERE n=20),'coach_name','Zed Cover',
  'shadow_coach_ids',jsonb_build_array((SELECT id FROM staff WHERE n=21)),
  'shadow_coach_names',jsonb_build_array('Able Shadow')),
  'cover replaces regular coach and absent shadow is omitted') FROM pages WHERE start_at = 1000;
SELECT ok(page #> '{rows,3}' @> '{"coach_name":"Coach A","is_cover":false,"shadow_coach_ids":[],"shadow_coach_names":[]}',
  'ordinary lesson has regular coach and empty shadow lists') FROM pages WHERE start_at = 1000;

SELECT is(pg_temp.ids(public.attendance_table(pg_temp.q(), '', '2026-08-01','2026-08-08')),
  ARRAY[pg_temp.sid(64),pg_temp.sid(61),pg_temp.sid(62)], 'both date boundaries inclusive');
SELECT is(public.attendance_table(pg_temp.q(), '', '2026-08-08')->'total',
  '1002'::jsonb, 'open-ended lower bound');
SELECT is(public.attendance_table(pg_temp.q(), 'student_name', NULL, '2026-08-08')->'total',
  '2'::jsonb, 'upper bound limits choices and repeated marks deduplicate');
SELECT is(pg_temp.ids(public.attendance_table(pg_temp.q(jsonb_build_object('searchField',field,'search',term)))),
  ARRAY(SELECT pg_temp.sid(i) FROM unnest(expected) AS u(i)), label)
FROM (VALUES
  ('student','%_',ARRAY[64,61,62],'wildcards are literal'),
  ('student',',(a)',ARRAY[64,61,62],'punctuation and case'),
  ('class','lane 10',ARRAY[64,61],'class search'),
  ('coach','cover',ARRAY[61],'cover search'),
  ('coach','able',ARRAY[64,61],'present shadow search'),
  ('coach','away',ARRAY[64],'shadow absence applies only to the marked session')
) AS v(field,term,expected,label);

SELECT is(pg_temp.ids(public.attendance_table(pg_temp.q(jsonb_build_object(
  'search','Twin','sort',jsonb_build_object('key',col,'dir',direction))))),
  ARRAY(SELECT pg_temp.sid(i) FROM unnest(expected) AS u(i)), 'sort by ' || col)
FROM (VALUES
  ('session_date','asc',ARRAY[61,62,64]),
  ('student_name','desc',ARRAY[61,62,64]),
  ('class_title','asc',ARRAY[62,61,64]),
  ('coach_name','asc',ARRAY[62,64,61]),
  ('status','asc',ARRAY[61,62,64])
) AS v(col,direction,expected);

SELECT is(pg_temp.ids(public.attendance_table(pg_temp.q(jsonb_build_object('filters',
  jsonb_build_object(col,jsonb_build_array(val)))))),
  ARRAY(SELECT pg_temp.sid(i) FROM unnest(expected) AS u(i)), 'filter by ' || col)
FROM (VALUES
  ('student_name',pg_temp.sid(31)::text,ARRAY[64,61]),
  ('class_title',pg_temp.sid(42)::text,ARRAY[62]),
  ('coach_name',(SELECT id::text FROM staff WHERE n=20),ARRAY[61]),
  ('coach_name',(SELECT id::text FROM staff WHERE n=22),ARRAY[64]),
  ('session_date','2026-08-01',ARRAY[61,62]),
  ('status','holiday',ARRAY[64])
) AS v(col,val,expected);

SELECT is(pg_temp.ids(public.attendance_table(pg_temp.q(
  '{"filters":{"status":["present","absent"],"session_date":["2026-08-01"]}}'))),
  ARRAY[pg_temp.sid(61),pg_temp.sid(62)], 'OR within columns and AND between them');
SELECT ok(public.attendance_table(pg_temp.q(jsonb_build_object('filters',
  jsonb_build_object('student_name',jsonb_build_array(pg_temp.sid(33)))))) @> '{"total":0,"rows":[]}',
  'foreign student ID cannot select a local namesake');

SELECT is(jsonb_path_query_array(public.attendance_table(pg_temp.q('{"offset":1000}'),'student_name'),'$.rows[*].value'),
  jsonb_build_array(pg_temp.sid(2001),pg_temp.sid(31),pg_temp.sid(32)), 'choices beyond cap retain both namesake IDs');
SELECT ok(public.attendance_table(pg_temp.q('{"search":"Twin","filters":{"status":["present"]}}'),'status')
  @> '{"total":3,"rows":[{"value":"holiday","label":"Public Holiday"},{"value":"absent","label":"Absent"}]}',
  'status choices ignore own filter and carry display labels');
SELECT ok(public.attendance_table(pg_temp.q('{"search":"Twin"}'),'coach_name','2026-08-01','2026-08-01')
  @> '{"total":3,"rows":[{"label":"Coach A"},{"label":"Able Shadow"},{"label":"Zed Cover"}]}',
  'date-scoped choices include cover and present shadows only');

SELECT is(pg_temp.query_state(patch::jsonb, col), '22023', label)
FROM (VALUES
  ('{"tenant_id":"foreign"}', '', 'caller cannot set tenant'),
  ('{"filters":{"tenant_id":["x"]}}', 'coach_name', 'scope filter rejected for choices'),
  ('{"sort":{"key":"marked_by","dir":"asc"}}', '', 'unknown sort rejected'),
  ('{"searchField":"parent"}', '', 'unknown search rejected'),
  ('{"limit":1001}', '', 'oversized page rejected'),
  ('{}', 'unknown', 'unknown choice rejected')
) AS bad(patch, col, label);

SELECT is((SELECT count(*) FROM admin_tables.operations_marks()),1004::bigint,'direct marks scoped to business');
RESET ROLE;
UPDATE students SET full_name='Aaron' WHERE id=pg_temp.sid(32);
UPDATE classes SET title='Lane 10' WHERE id=pg_temp.sid(42);
SET LOCAL ROLE authenticated;
SELECT isnt(public.attendance_table(pg_temp.q())->>'revision',page->>'revision',
  'an edit beyond page one invalidates an export') FROM pages WHERE start_at=0;
SELECT is(pg_temp.ids(public.attendance_table(pg_temp.q(),'','2026-08-01','2026-08-01')),
  ARRAY[pg_temp.sid(62),pg_temp.sid(61)],'same-day marks use student name before mark ID');
SELECT ok(public.attendance_table(pg_temp.q(),'class_title','2026-08-01','2026-08-01')
  @> '{"rows":[{"label":"Lane 10 · Saturday 09:00"},{"label":"Lane 10 · Saturday 10:00"}]}',
  'same-title classes show their schedules');

SELECT pg_temp.as_user(18);
SELECT ok(has_admin_area(pg_temp.sid(1),'operations','edit')
  AND public.attendance_table(pg_temp.q())->'total' = '1004'::jsonb, 'Operations Edit sees every local mark');
SELECT pg_temp.as_user(10);
SELECT deactivate_admin(pg_temp.sid(18));
SELECT pg_temp.denied(18, 'Revoked admin');

SELECT pg_temp.as_user(15);
SELECT suspend_tenant(pg_temp.sid(1));
SELECT pg_temp.denied(10, 'Suspended tenant owner');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
