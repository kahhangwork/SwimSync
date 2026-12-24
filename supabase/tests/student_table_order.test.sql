BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 00:30+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(21);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('16000000-0000-0000-0000-000000000001', 'tap-student-order', 'TAP Student Order', 'SWIM-ORDR');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES ('00000000-0000-0000-0000-000000000000', '16000000-0000-0000-0000-000000000002',
  'authenticated', 'authenticated', 'student-order@test.local', 'x', app_now(),
  '{}', '{"full_name":"TAP Order Admin"}', app_now(), app_now(), '', '', '', '');

UPDATE profiles SET role = 'tenant_admin', tenant_id = '16000000-0000-0000-0000-000000000001'
WHERE id = '16000000-0000-0000-0000-000000000002';

UPDATE tenants SET owner_profile_id = '16000000-0000-0000-0000-000000000002'
WHERE id = '16000000-0000-0000-0000-000000000001';

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid
LANGUAGE sql IMMUTABLE AS $$
  SELECT ('16000000-0000-0000-0001-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.student_query(overrides jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT '{
    "search":"Lane",
    "searchField":"student",
    "statusFilter":"Active",
    "lowOnly":false,
    "unclaimedOnly":false,
    "filters":{},
    "sort":{"key":"full_name","dir":"asc"},
    "offset":0,
    "limit":1000
  }'::jsonb || overrides
$$;

CREATE FUNCTION pg_temp.row_ids(page jsonb) RETURNS uuid[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT array_agg((item ->> 'id')::uuid ORDER BY pos)
  FROM jsonb_array_elements(page -> 'rows') WITH ORDINALITY AS r(item, pos)
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.student_query(jsonb),
  pg_temp.row_ids(jsonb) TO authenticated;

INSERT INTO students (id, tenant_id, full_name)
SELECT pg_temp.sid(n), '16000000-0000-0000-0000-000000000001',
  'Lane ' || CASE n WHEN 5 THEN 4 WHEN 1001 THEN 1000 ELSE n END
FROM generate_series(1004, 1, -1) AS s(n);
ANALYZE students;

INSERT INTO students (id, tenant_id, full_name, date_of_birth, gender) VALUES
  (pg_temp.sid(1101), '16000000-0000-0000-0000-000000000001', 'Age A', '2016-09-15', 'female'),
  (pg_temp.sid(1102), '16000000-0000-0000-0000-000000000001', 'Age B', '2024-09-15', 'male'),
  (pg_temp.sid(1103), '16000000-0000-0000-0000-000000000001', 'Age C', NULL, 'female'),
  (pg_temp.sid(1104), '16000000-0000-0000-0000-000000000001', 'Age D', '2016-09-16', 'female'),
  (pg_temp.sid(1105), '16000000-0000-0000-0000-000000000001', 'Age E', '2024-08-01', 'female'),
  (pg_temp.sid(1106), '16000000-0000-0000-0000-000000000001', 'Age F', NULL, 'male'),
  (pg_temp.sid(1201), '16000000-0000-0000-0000-000000000001', $name$Probe %_,"\()$name$, NULL, NULL),
  (pg_temp.sid(1202), '16000000-0000-0000-0000-000000000001', $name$Probe xyz,"\()$name$, NULL, NULL);

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"16000000-0000-0000-0000-000000000002","role":"authenticated"}';

WITH pages AS MATERIALIZED (
  SELECT direction, start_at, public.student_table_page(pg_temp.student_query(
    jsonb_build_object('sort', jsonb_build_object('key', 'full_name', 'dir', direction),
                       'offset', start_at))) AS page
  FROM (VALUES ('asc'), ('desc')) AS d(direction)
  CROSS JOIN (VALUES (0), (1000)) AS o(start_at)
)
SELECT is(
  jsonb_build_object('ids', pg_temp.row_ids(page), 'total', page -> 'total',
                     'offset', page -> 'offset', 'totals', page -> 'totals',
                     'unclaimedCount', page -> 'unclaimedCount'),
  jsonb_build_object('ids', ARRAY(
    SELECT pg_temp.sid(n)
    FROM generate_series(1, 1004) AS s(n)
    ORDER BY (CASE direction WHEN 'asc' THEN 1 ELSE -1 END) *
             (CASE n WHEN 5 THEN 4 WHEN 1001 THEN 1000 ELSE n END), n
    LIMIT 1000 OFFSET start_at
  ), 'total', 1004, 'offset', start_at,
     'totals', '{"active":1012,"inactive":0,"all":1012}'::jsonb, 'unclaimedCount', 1004),
  format('natural name order %s at offset %s keeps ID ties ascending and exact counts', direction, start_at)
)
FROM pages ORDER BY direction, start_at;

SELECT is(
  pg_temp.row_ids(public.student_table_page(pg_temp.student_query(
    '{"search":"Age","sort":{"key":"age","dir":"asc"}}'))),
  ARRAY[pg_temp.sid(1102), pg_temp.sid(1105), pg_temp.sid(1104),
        pg_temp.sid(1101), pg_temp.sid(1103), pg_temp.sid(1106)],
  'ascending age compares 2 before 9 before 10 with blanks last'
);

SELECT is(
  pg_temp.row_ids(public.student_table_page(pg_temp.student_query(
    '{"search":"Age","sort":{"key":"age","dir":"desc"}}'))),
  ARRAY[pg_temp.sid(1101), pg_temp.sid(1104), pg_temp.sid(1102),
        pg_temp.sid(1105), pg_temp.sid(1103), pg_temp.sid(1106)],
  'descending age keeps equal ages and blanks in ascending ID order'
);

WITH result AS MATERIALIZED (
  SELECT public.student_table_page(pg_temp.student_query(
    '{"search":"Age","filters":{"age":["2","10"],"gender":["female"],"level_label":[]}}')) AS page
)
SELECT is(
  jsonb_build_array(pg_temp.row_ids(page), page -> 'total', page -> 'unclaimedCount'),
  jsonb_build_array(ARRAY[pg_temp.sid(1101), pg_temp.sid(1105)], 2, 6),
  'birthday in Singapore, OR within age, AND across gender, empty selection ignored'
) FROM result;

SELECT is(
  pg_temp.row_ids(public.student_table_page(pg_temp.student_query(
    '{"search":"Age","filters":{"age":[null],"gender":["male"]}}'))),
  ARRAY[pg_temp.sid(1106)],
  'null choice matches only blank age within gender'
);

SELECT is(
  pg_temp.row_ids(public.student_table_page(pg_temp.student_query(
    jsonb_build_object('search', $search$%_,"\()$search$)))),
  ARRAY[pg_temp.sid(1201)],
  'wildcards, comma, double quote, backslash and parentheses are literal search characters'
);

SELECT is(
  public.student_table_page(pg_temp.student_query('{"offset":2000}')),
  '{"rows":[],"total":1004,"offset":2000,"totals":{"active":1012,"inactive":0,"all":1012},"unclaimedCount":1004,"missedCount":0}'::jsonb,
  'empty page retains requested offset, exact search count and global totals'
);

WITH result AS MATERIALIZED (
  SELECT public.student_table_choices(pg_temp.student_query(jsonb_build_object(
    'offset', 1000, 'filters', jsonb_build_object('full_name', jsonb_build_array(pg_temp.sid(1))))),
    'full_name') AS page
)
SELECT is(
  jsonb_build_array(page -> 'total', page -> 'offset', jsonb_array_length(page -> 'rows'),
                    page #>> '{rows,2,value}', page #>> '{rows,3,value}'),
  jsonb_build_array(1004, 1000, 4, pg_temp.sid(1003), pg_temp.sid(1004)),
  'student choices ignore their own selection, retain namesakes and reach beyond 1000'
) FROM result;

WITH result AS MATERIALIZED (
  SELECT public.student_table_choices(pg_temp.student_query('{"search":"Lane 4"}'), 'full_name') AS page
)
SELECT is(
  (SELECT count(DISTINCT item ->> 'label')::integer
   FROM jsonb_array_elements(page -> 'rows') AS r(item)
   WHERE item ->> 'value' IN (pg_temp.sid(4)::text, pg_temp.sid(5)::text)),
  2, 'namesake choices use distinct labels'
) FROM result;

WITH choices AS MATERIALIZED (
  SELECT gender, expected, public.student_table_choices(pg_temp.student_query(
    jsonb_build_object('search', 'Age', 'filters', jsonb_build_object(
      'age', jsonb_build_array('10'), 'gender', jsonb_build_array(gender)))), 'age') AS page
  FROM (VALUES ('female', '[4,0,["10","2","9",null]]'::jsonb),
               ('male', '[2,0,["2",null]]'::jsonb)) AS cases(gender, expected)
)
SELECT is(
  jsonb_build_array(page -> 'total', page -> 'offset',
    (SELECT jsonb_agg(item -> 'value' ORDER BY item ->> 'value' NULLS LAST)
     FROM jsonb_array_elements(page -> 'rows') AS r(item))),
  expected, format('age choices ignore age selection and retain %s filter', gender)
) FROM choices ORDER BY gender;

SELECT throws_ok(
  $$SELECT public.student_table_page(pg_temp.student_query('{"offset":1}'))$$,
  '22023', 'invalid_parameter_value', 'reject misaligned offset'
);

SELECT throws_ok(
  $$SELECT public.student_table_page(pg_temp.student_query('{"limit":1001}'))$$,
  '22023', 'invalid_parameter_value', 'reject oversized page'
);

SELECT throws_ok(
  $$SELECT public.student_table_page(pg_temp.student_query('{"sort":{"key":"postal","dir":"asc"}}'))$$,
  '22023', 'invalid_parameter_value', 'reject filter-only sort key'
);

SELECT throws_ok(
  $$SELECT public.student_table_choices(pg_temp.student_query(), 'tenant_id')$$,
  '22023', 'invalid_parameter_value', 'reject unknown choice column'
);

RESET ROLE;
INSERT INTO students (id, tenant_id, full_name) VALUES
  (pg_temp.sid(1306), '16000000-0000-0000-0000-000000000001', 'Alpha'),
  (pg_temp.sid(1305), '16000000-0000-0000-0000-000000000001', 'Zulu'),
  (pg_temp.sid(1304), '16000000-0000-0000-0000-000000000001', E'\t'),
  (pg_temp.sid(1303), '16000000-0000-0000-0000-000000000001', '  –  '),
  (pg_temp.sid(1302), '16000000-0000-0000-0000-000000000001', chr(160)),
  (pg_temp.sid(1301), '16000000-0000-0000-0000-000000000001', '  —  ');

SET LOCAL ROLE authenticated;
WITH cases(direction, first_id, second_id) AS (
  VALUES ('asc', 1306, 1305), ('desc', 1305, 1306)
)
SELECT is(
  pg_temp.row_ids(public.student_table_page(pg_temp.student_query(jsonb_build_object(
    'search', '',
    'sort', jsonb_build_object('key', 'full_name', 'dir', direction),
    'filters', jsonb_build_object('full_name',
      (SELECT jsonb_agg(pg_temp.sid(n) ORDER BY n DESC) FROM generate_series(1301, 1306) AS s(n)))
  )))),
  ARRAY[pg_temp.sid(first_id), pg_temp.sid(second_id), pg_temp.sid(1301),
        pg_temp.sid(1302), pg_temp.sid(1303), pg_temp.sid(1304)],
  format('%s names place padded dashes, NBSP and tab last in ascending ID order', direction)
) FROM cases ORDER BY direction;

RESET ROLE;
SET CONSTRAINTS ALL IMMEDIATE;
SELECT * FROM finish();
ROLLBACK;
