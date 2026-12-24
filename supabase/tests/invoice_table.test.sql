BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(54);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('16300000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;

CREATE FUNCTION pg_temp.q(patch jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{
    "search":"","searchField":"parent","filters":{},
    "sort":{"key":"billing_month","dir":"desc"},"offset":0,"limit":1000
  }'::jsonb || patch
$$;

CREATE FUNCTION pg_temp.ids(page jsonb) RETURNS uuid[] LANGUAGE sql IMMUTABLE AS $$
  SELECT array_agg((item ->> 'id')::uuid ORDER BY pos)
  FROM jsonb_array_elements(page -> 'rows') WITH ORDINALITY AS r(item, pos)
$$;

CREATE FUNCTION pg_temp.query_state(patch jsonb, col text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.invoice_table(pg_temp.q(patch), col);
  RETURN '00000';
EXCEPTION WHEN invalid_parameter_value THEN
  RETURN SQLSTATE;
END
$$;

CREATE FUNCTION pg_temp.denied(n integer, persona text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user(n);
  RETURN NEXT throws_ok('SELECT public.invoice_table(pg_temp.q())',
    '42501', 'insufficient_privilege', persona || ' cannot read invoices or counts');
  RETURN NEXT throws_ok($sql$SELECT public.invoice_table(pg_temp.q(), 'parent_name')$sql$,
    '42501', 'insufficient_privilege', persona || ' cannot enumerate parents');
  RETURN NEXT throws_ok('SELECT * FROM admin_tables.billing_invoice_lines()',
    '42501', 'insufficient_privilege', persona || ' cannot read invoice lines directly');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.ids(jsonb), pg_temp.denied(integer,text), pg_temp.query_state(jsonb,text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-invoices-a', 'TAP Invoices A', 'SWIM-IA16'),
  (pg_temp.sid(2), 'tap-invoices-b', 'TAP Invoices B', 'SWIM-IB16');

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.sid(n),
  'authenticated', 'authenticated', 'tap-invoices-' || n || '@test.local',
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
  (19, 'Family Alpha', 'parent', NULL),
  (15, 'Platform Only', 'platform_admin', NULL)
) AS u(n, label, kind, business);

SELECT pg_temp.as_user(11);
SELECT create_role(label, jsonb_build_object(
  'operations', ops, 'billing', billing, 'profile', 'none', 'admins', 'none',
  'pricing', 'none', 'packages', 'none', 'wages', 'none', 'accounting', 'none'
))
FROM (VALUES
  ('Invoices Ops', 'edit', 'none'),
  ('Invoices View', 'view', 'view'),
  ('Invoices Edit', 'view', 'edit')
) AS r(label, ops, billing);

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.sid(n),
  'authenticated', 'authenticated', 'tap-invoices-' || n || '@test.local',
  'x', app_now(), '{"provider":"email"}',
  jsonb_build_object('full_name', label, 'role', 'tenant_admin',
    'tenant_id', pg_temp.sid(2), 'admin_role_id', r.id),
  app_now(), app_now(), '', '', '', ''
FROM (VALUES (16, 'Invoices Ops'), (17, 'Invoices View'), (18, 'Invoices Edit')) AS u(n, label)
JOIN tenant_roles r ON r.tenant_id = pg_temp.sid(2) AND r.name = u.label;
SELECT set_config('request.jwt.claims', '{}', true);

INSERT INTO class_categories (tenant_id, name)
SELECT pg_temp.sid(n), 'Invoices category' FROM generate_series(1,2) AS s(n);

INSERT INTO locations (tenant_id, name)
SELECT pg_temp.sid(n), 'Invoices pool' FROM generate_series(1,2) AS s(n);

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.sid(20+n), co.id, 'Invoices class', 'saturday', '10:00', '11:00', l.id, 10, cc.id
FROM generate_series(1,2) AS s(n)
JOIN coaches co ON co.profile_id = pg_temp.sid(11+n)
JOIN locations l ON l.tenant_id = co.tenant_id AND l.name = 'Invoices pool'
JOIN class_categories cc ON cc.tenant_id = co.tenant_id AND cc.name = 'Invoices category';

INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id)
SELECT pg_temp.sid(30+n), 'Current Kid', 'assigned', TRUE, pg_temp.sid(n)
FROM generate_series(1,2) AS s(n);

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, pg_temp.sid(n) FROM parents p CROSS JOIN generate_series(1,2) AS s(n)
WHERE p.profile_id = pg_temp.sid(14);

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, pg_temp.sid(30+n) FROM parents p CROSS JOIN generate_series(1,2) AS s(n)
WHERE p.profile_id = pg_temp.sid(14);

INSERT INTO student_class_enrolments (student_id, class_id, is_active)
SELECT pg_temp.sid(30+n), pg_temp.sid(20+n), TRUE FROM generate_series(1,2) AS s(n);

INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id)
SELECT pg_temp.sid(n), label, 'assigned', TRUE, pg_temp.sid(1)
FROM (VALUES (33, 'Renamed Kid'), (34, 'Sibling'), (35, 'Other Kid')) AS u(n,label);

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT id, pg_temp.sid(1) FROM parents WHERE profile_id = pg_temp.sid(19);
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, pg_temp.sid(n) FROM (VALUES (33,14),(34,14),(35,19)) AS u(n,family)
JOIN parents p ON p.profile_id = pg_temp.sid(family);
INSERT INTO student_class_enrolments (student_id, class_id, is_active)
SELECT pg_temp.sid(n), pg_temp.sid(21), TRUE FROM generate_series(33,35) AS u(n);

CREATE TEMP TABLE families AS
SELECT id, profile_id FROM parents WHERE profile_id IN (pg_temp.sid(14),pg_temp.sid(19));
GRANT SELECT ON families TO authenticated;

INSERT INTO invoices (tenant_id, id, parent_id, billing_month, gross_amount, credit_applied, net_amount,
  status, generated_at, due_date, paid_claimed_at)
SELECT pg_temp.sid(CASE WHEN n = 1003 THEN 2 ELSE 1 END), pg_temp.sid(1000+n), f.id,
  CASE WHEN n = 1003 THEN '2026-08' ELSE to_char(date '2026-09-01' - n * interval '1 month', 'YYYY-MM') END,
  gross, credit, gross-credit,
  CASE WHEN n BETWEEN 4 AND 1002 THEN 'paid' ELSE 'outstanding' END::invoice_status,
  '2026-09-01 10:00+08', CASE WHEN n IN (1,2) THEN date '2026-09-14' ELSE date '2026-09-15' END,
  CASE WHEN n = 2 THEN app_now() END
FROM generate_series(1,1003) AS u(n)
CROSS JOIN LATERAL (SELECT CASE n WHEN 1 THEN 30 WHEN 2 THEN 2.5 ELSE 10 END AS gross,
  CASE n WHEN 1 THEN 5 ELSE 0 END AS credit) AS money
JOIN families f ON f.profile_id = pg_temp.sid(CASE WHEN n = 3 THEN 19 ELSE 14 END)
ORDER BY n DESC;

INSERT INTO lesson_sessions (id, class_id, session_date, status)
VALUES (pg_temp.sid(41),pg_temp.sid(21),'2026-08-01','completed'),
       (pg_temp.sid(42),pg_temp.sid(21),'2026-07-04','completed'),
       (pg_temp.sid(43),pg_temp.sid(22),'2026-08-08','completed');

INSERT INTO invoice_items (id, invoice_id, student_id, student_name, lesson_session_id, attendance_status, amount, class_title, session_date)
VALUES (pg_temp.sid(51),pg_temp.sid(2003),pg_temp.sid(32),'Tenant B Kid',pg_temp.sid(43),'present',10,'Invoices class','2026-08-08');

INSERT INTO invoice_items (invoice_id, student_id, student_name, lesson_session_id, attendance_status, amount, class_title, session_date)
SELECT pg_temp.sid(inv),pg_temp.sid(student),snapshot,pg_temp.sid(lesson),'present',amount,'Invoices class',day::date
FROM (VALUES
  (1001,31,'Historic Kid',41,10,'2026-08-01'),
  (1001,33,'Historic Kid',41,10,'2026-08-01'),
  (1001,34,NULL,41,10,'2026-08-01'),
  (1002,33,'Historic Kid',42,2.5,'2026-07-04')
) AS lines(inv,student,snapshot,lesson,amount,day);

ANALYZE invoices;

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT results_eq(
  $$SELECT invoice_id, student_id, student_name, session_date
    FROM admin_tables.billing_invoice_lines() WHERE id IS NOT NULL ORDER BY invoice_id, student_id$$,
  $$VALUES
    (pg_temp.sid(1001), pg_temp.sid(31), 'Historic Kid'::text, date '2026-08-01'),
    (pg_temp.sid(1001), pg_temp.sid(33), 'Historic Kid', date '2026-08-01'),
    (pg_temp.sid(1001), pg_temp.sid(34), NULL, date '2026-08-01'),
    (pg_temp.sid(1002), pg_temp.sid(33), 'Historic Kid', date '2026-07-04')$$,
  'owner reads every tenant A line with its student snapshot and session date');
SELECT change_invoice_due_date(pg_temp.sid(1003), '2026-09-30', 'Extension');

CREATE TEMP TABLE pages AS
SELECT start_at, public.invoice_table(pg_temp.q(jsonb_build_object('offset',start_at))) AS page
FROM (VALUES (0),(1000)) AS offsets(start_at);

SELECT is((SELECT pg_temp.ids(page) FROM pages WHERE start_at = 0),
  ARRAY(SELECT pg_temp.sid(n) FROM generate_series(1001,2000) AS s(n) ORDER BY n),
  'newest thousand months in order');
SELECT is((SELECT pg_temp.ids(page) FROM pages WHERE start_at = 1000),
  ARRAY[pg_temp.sid(2001),pg_temp.sid(2002)], 'remaining months across the cap');
SELECT ok(bool_and(page @> jsonb_build_object('total',1002,'scopeTotal',1002,'offset',start_at)),
  'both pages report exact authorised counts and offset') FROM pages;
SELECT ok(bool_and(jsonb_typeof(page->'revision') = 'string' AND length(page->>'revision') > 0)
  AND count(DISTINCT page->>'revision') = 1, 'revision is stable across pages') FROM pages;
SELECT ok(bool_and(page->'summary' = '{
  "total":{"amount":37.50,"invoices":3},"overdue":{"amount":25,"invoices":1},
  "claimed":{"amount":2.50,"invoices":1}}'::jsonb), 'net summaries exclude paid and count overdue claims only as claimed') FROM pages;
SELECT ok(page #> '{rows,2,invoice_due_date_changes}' @> '[{"old_due_date":"2026-09-15",
  "new_due_date":"2026-09-30","reason":"Extension","profiles":{"full_name":"Owner A"}}]'
  AND page #> '{rows,2,invoice_due_date_changes,0}' ? 'changed_at',
  'due history includes reason, dates and actor') FROM pages WHERE start_at = 0;

CREATE TEMP TABLE matches AS
SELECT public.invoice_table(pg_temp.q('{"searchField":"student","search":"historic","filters":{"status":["Overdue"]}}')) AS page;
SELECT is(pg_temp.ids(page), ARRAY[pg_temp.sid(1001)], 'two matching names return one overdue invoice') FROM matches;
SELECT ok(page @> '{"total":1,"scopeTotal":1002,"summary":{
  "total":{"amount":27.5,"invoices":2},"overdue":{"amount":25,"invoices":1},
  "claimed":{"amount":2.5,"invoices":1}}}', 'summary follows search before status filtering') FROM matches;
SELECT ok(row_data @> '{"billing_month":"2026-08","gross_amount":30,"credit_applied":5,"net_amount":25,
  "status":"outstanding","due_date":"2026-09-14","is_overdue":true,"parents":{"profiles":{"full_name":"Family Alpha"}}}'
  AND row_data #> '{parents,profiles}' ? 'phone'
  AND row_data ?& ARRAY['package_applied','balance_adjustment','reference_number','public_token','reminded_at','paid_claimed_at'], 'action, parent and money fields survive search')
FROM (SELECT page #> '{rows,0}' AS row_data FROM matches) AS result;
SELECT ok(jsonb_array_length(items) = 3 AND items @> jsonb_build_array(
  jsonb_build_object('student_id',pg_temp.sid(31),'student_name','Historic Kid','students',jsonb_build_object('full_name','Current Kid')),
  jsonb_build_object('student_id',pg_temp.sid(33),'student_name','Historic Kid','students',jsonb_build_object('full_name','Renamed Kid')),
  jsonb_build_object('student_id',pg_temp.sid(34),'student_name',NULL,'students',jsonb_build_object('full_name','Sibling'))
), 'all siblings including both namesakes and the unmatched legacy line survive hydration')
FROM (SELECT page #> '{rows,0,invoice_items}' AS items FROM matches) AS result;
SELECT is(pg_temp.ids(public.invoice_table(pg_temp.q('{"searchField":"student","search":"sibling"}'))),
  ARRAY[pg_temp.sid(1001)], 'legacy line is searchable by current name');
SELECT is(pg_temp.ids(public.invoice_table(pg_temp.q('{"searchField":"student","search":"renamed"}'))),
  NULL::uuid[], 'current name does not replace a snapshot');
SELECT is(pg_temp.ids(public.invoice_table(pg_temp.q('{"search":"alpha","filters":{"status":["Claimed"]}}'))),
  ARRAY[pg_temp.sid(1002)], 'parent search finds the claimed tag despite past due date');
SELECT is(pg_temp.ids(public.invoice_table(pg_temp.q('{"filters":{"status":["Outstanding"]}}'))),
  ARRAY[pg_temp.sid(1003)], 'outstanding tag excludes overdue and claimed');
SELECT is(pg_temp.ids(public.invoice_table(pg_temp.q(
  '{"filters":{"status":["Outstanding","Overdue","Claimed"]}}'))),
  ARRAY[pg_temp.sid(1001),pg_temp.sid(1002),pg_temp.sid(1003)], 'all three open tags exclude paid invoices');
SELECT is(pg_temp.ids(public.invoice_table(pg_temp.q('{"sort":{"key":"net_amount","dir":"asc"},"limit":3}'))),
  ARRAY[pg_temp.sid(1002),pg_temp.sid(1003),pg_temp.sid(1004)], 'decimal net sorts numerically with ascending IDs for ties');
SELECT is(pg_temp.ids(public.invoice_table(pg_temp.q(jsonb_build_object('filters',
  jsonb_build_object('student_names',jsonb_build_array(pg_temp.sid(31))))))),
  ARRAY[pg_temp.sid(1001)], 'student ID excludes another invoice for the namesake');
SELECT is(pg_temp.ids(public.invoice_table(pg_temp.q(jsonb_build_object('filters',
  jsonb_build_object('parent_name',jsonb_build_array(id)))))),
  ARRAY[pg_temp.sid(1003)], 'parent ID distinguishes same-name families') FROM families WHERE profile_id = pg_temp.sid(19);
SELECT is(ARRAY(SELECT (choice->>'value')::uuid
  FROM jsonb_array_elements(public.invoice_table(pg_temp.q(), 'parent_name')->'rows') AS c(choice)
  WHERE choice->>'label' LIKE 'Family Alpha%' ORDER BY 1),
  ARRAY(SELECT id FROM families ORDER BY id), 'parent choices retain distinct IDs');
SELECT is(ARRAY(SELECT (choice->>'value')::uuid
  FROM jsonb_array_elements(public.invoice_table(pg_temp.q('{"filters":{"status":["Overdue"]}}'), 'student_names')->'rows') AS c(choice)
  WHERE choice->>'label' LIKE 'Historic Kid%' ORDER BY 1),
  ARRAY[pg_temp.sid(31),pg_temp.sid(33)], 'namesake student choices retain distinct IDs');
SELECT ok(public.invoice_table(pg_temp.q('{"searchField":"student","search":"historic","filters":{"status":["Paid"]}}'),'status')
  @> '{"total":2,"rows":[{"value":"Claimed","label":"Claimed"},{"value":"Overdue","label":"Overdue"}]}',
  'status choices omit own filter but respect search');
SELECT ok(public.invoice_table(pg_temp.q('{"search":"%_"}'))
  @> '{"scopeTotal":1002,"total":0,"summary":{"total":{"amount":0,"invoices":0}}}', 'literal wildcard search with zero totals');

RESET ROLE;
UPDATE invoices SET reminded_at = app_now() WHERE id = pg_temp.sid(2002);
SET LOCAL ROLE authenticated;
SELECT isnt(public.invoice_table(pg_temp.q())->>'revision', page->>'revision',
  'an edit outside page one invalidates export') FROM pages WHERE start_at = 0;

SELECT is(pg_temp.query_state(patch::jsonb, col), '22023', label)
FROM (VALUES
  ('{"tenant_id":"foreign"}', '', 'caller cannot set tenant'),
  ('{"filters":{"unknown":["x"]}}', '', 'unknown filter rejected'),
  ('{"sort":{"key":"public_token","dir":"asc"}}', '', 'unsortable key rejected'),
  ('{"limit":1001}', '', 'oversized page rejected'),
  ('{}', 'unknown', 'unknown choice rejected')
) AS bad(patch, col, label);

SELECT pg_temp.as_user(11);
SELECT is(pg_temp.ids(public.invoice_table(pg_temp.q())), ARRAY[pg_temp.sid(2003)],
  'other owner sees only own invoice for the same parent');
SELECT ok(public.invoice_table(pg_temp.q(), 'parent_name')
  @> '{"total":1,"rows":[{"label":"Family Alpha"}]}', 'other owner sees only one family choice');

SELECT pg_temp.denied(14, 'Parent');
SELECT pg_temp.denied(12, 'Coach');
SELECT pg_temp.denied(15, 'Platform admin');
SELECT pg_temp.denied(16, 'Operations Edit without Billing');

SELECT pg_temp.as_user(17);
SELECT is(ARRAY(SELECT id FROM admin_tables.billing_invoice_lines()), ARRAY[pg_temp.sid(51)],
  'tenant B Billing View reads only its own line for a shared parent');
SELECT is(pg_temp.ids(public.invoice_table(pg_temp.q())), ARRAY[pg_temp.sid(2003)],
  'Billing View reads only the invoice in its own tenant');
SELECT is(public.invoice_table(pg_temp.q()) #> '{rows,0,invoice_items}',
  jsonb_build_array(jsonb_build_object('student_id',pg_temp.sid(32),'student_name','Tenant B Kid',
    'students',jsonb_build_object('full_name','Current Kid'))), 'Billing View hydrates only tenant B student details');
SELECT pg_temp.as_user(18);
SELECT is(ARRAY(SELECT id FROM admin_tables.billing_invoice_lines()), ARRAY[pg_temp.sid(51)],
  'tenant B Billing Edit reads only its own line for a shared parent');
SELECT is(pg_temp.ids(public.invoice_table(pg_temp.q())), ARRAY[pg_temp.sid(2003)],
  'Billing Edit reads only the invoice in its own tenant');
SELECT is(public.invoice_table(pg_temp.q()) #> '{rows,0,invoice_items}',
  jsonb_build_array(jsonb_build_object('student_id',pg_temp.sid(32),'student_name','Tenant B Kid',
    'students',jsonb_build_object('full_name','Current Kid'))), 'Billing Edit hydrates only tenant B student details');

SELECT pg_temp.as_user(11);
SELECT deactivate_admin(pg_temp.sid(18));
SELECT pg_temp.as_user(18);
SELECT ok(NOT is_tenant_admin(pg_temp.sid(2)), 'Billing Edit admin is now inactive');
SELECT pg_temp.denied(18, 'Revoked Billing Edit admin');

SELECT * FROM finish();
ROLLBACK;
