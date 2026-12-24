BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(43);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('16200000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;

CREATE FUNCTION pg_temp.q(patch jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{
    "search":"","searchField":"parent","filters":{},
    "sort":{"key":"created_at","dir":"desc"},"offset":0,"limit":1000
  }'::jsonb || patch
$$;

CREATE FUNCTION pg_temp.ids(page jsonb) RETURNS uuid[] LANGUAGE sql IMMUTABLE AS $$
  SELECT array_agg((item ->> 'id')::uuid ORDER BY pos)
  FROM jsonb_array_elements(page -> 'rows') WITH ORDINALITY AS r(item, pos)
$$;

CREATE FUNCTION pg_temp.query_state(patch jsonb, col text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.credit_note_table(pg_temp.q(patch), col);
  RETURN '00000';
EXCEPTION WHEN invalid_parameter_value THEN
  RETURN SQLSTATE;
END
$$;

CREATE FUNCTION pg_temp.denied(n integer, persona text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user(n);
  RETURN NEXT throws_ok('SELECT public.credit_note_table(pg_temp.q())',
    '42501', NULL, persona || ' cannot read notes or counts');
  RETURN NEXT throws_ok($sql$SELECT public.credit_note_table(pg_temp.q(), 'parent_name')$sql$,
    '42501', NULL, persona || ' cannot enumerate parents');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.ids(jsonb), pg_temp.denied(integer,text), pg_temp.query_state(jsonb,text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-notes-a', 'TAP Notes A', 'SWIM-NA16'),
  (pg_temp.sid(2), 'tap-notes-b', 'TAP Notes B', 'SWIM-NB16');

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.sid(n),
  'authenticated', 'authenticated', 'tap-notes-' || n || '@test.local',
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
  'operations', ops, 'billing', billing, 'profile', 'none', 'admins', 'none',
  'pricing', 'none', 'packages', 'none', 'wages', 'none', 'accounting', 'none'
))
FROM (VALUES
  ('Notes Ops', 'edit', 'none'),
  ('Notes View', 'view', 'view'),
  ('Notes Edit', 'view', 'edit')
) AS r(label, ops, billing);

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.sid(n),
  'authenticated', 'authenticated', 'tap-notes-' || n || '@test.local',
  'x', app_now(), '{"provider":"email"}',
  jsonb_build_object('full_name', label, 'role', 'tenant_admin',
    'tenant_id', pg_temp.sid(2), 'admin_role_id', r.id),
  app_now(), app_now(), '', '', '', ''
FROM (VALUES (16, 'Notes Ops'), (17, 'Notes View'), (18, 'Notes Edit')) AS u(n, label)
JOIN tenant_roles r ON r.tenant_id = pg_temp.sid(2) AND r.name = u.label;
SELECT set_config('request.jwt.claims', '{}', true);

INSERT INTO class_categories (tenant_id, name)
SELECT pg_temp.sid(n), 'Notes category' FROM generate_series(1,2) AS s(n);

INSERT INTO locations (tenant_id, name)
SELECT pg_temp.sid(n), 'Notes pool' FROM generate_series(1,2) AS s(n);

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.sid(20+n), co.id, 'Notes class', 'saturday', '10:00', '11:00', l.id, 10, cc.id
FROM generate_series(1,2) AS s(n)
JOIN coaches co ON co.profile_id = pg_temp.sid(11+n)
JOIN locations l ON l.tenant_id = co.tenant_id AND l.name = 'Notes pool'
JOIN class_categories cc ON cc.tenant_id = co.tenant_id AND cc.name = 'Notes category';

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

INSERT INTO invoices (tenant_id, id, parent_id, billing_month, gross_amount, credit_applied, net_amount, status)
SELECT pg_temp.sid(n), pg_temp.sid(40+n), p.id, '2026-08', 10020, 0, 10020, 'outstanding'
FROM parents p CROSS JOIN generate_series(1,2) AS s(n)
WHERE p.profile_id = pg_temp.sid(14);

CREATE TEMP VIEW notes_seed AS
SELECT n, CASE WHEN n = 1003 THEN 2 ELSE 1 END AS business,
  CASE WHEN n IN (1, 2) THEN 2.50 ELSE 10 END AS amount
FROM generate_series(1,1003) AS s(n);

INSERT INTO lesson_sessions (id, class_id, session_date, status)
SELECT pg_temp.sid(2000+n), pg_temp.sid(20+business), date '2026-08-31' - n, 'completed'
FROM notes_seed;

INSERT INTO invoice_items (id, invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
SELECT pg_temp.sid(4000+n), pg_temp.sid(40+business), pg_temp.sid(30+business),
  pg_temp.sid(2000+n), 'present', amount, 'Notes class', date '2026-08-31' - n
FROM notes_seed;

INSERT INTO credit_notes (id, reference_number, parent_id, student_id, student_name, invoice_id,
  invoice_item_id, lesson_session_id, amount, original_status, corrected_status, status, tenant_id,
  applied_to_invoice_id, applied_at, issued_at, reason)
SELECT pg_temp.sid(6000+n),
  CASE n WHEN 1 THEN $ref$CN-%_,"\()$ref$ WHEN 2 THEN $ref$CN-xyz,"\()$ref$ ELSE 'CN-' || n END,
  p.id, pg_temp.sid(30+business), CASE WHEN n = 1 THEN 'Historic Kid' END, pg_temp.sid(40+business),
  pg_temp.sid(4000+n), pg_temp.sid(2000+n), amount, 'present', 'absent',
  CASE n WHEN 2 THEN 'applied' ELSE 'available' END, pg_temp.sid(business),
  CASE WHEN n = 2 THEN pg_temp.sid(41) END, CASE WHEN n = 2 THEN app_now() END,
  CASE WHEN n = 1 THEN '2026-09-14 23:59+08' ELSE '2026-09-15 00:01+08' END::timestamptz,
  CASE WHEN n = 1 THEN 'Correction' END
FROM notes_seed CROSS JOIN parents p WHERE p.profile_id = pg_temp.sid(14)
ORDER BY n DESC;

ANALYZE lesson_sessions, invoice_items, credit_notes;

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);

CREATE TEMP TABLE pages AS
SELECT start_at, public.credit_note_table(pg_temp.q(jsonb_build_object('offset', start_at))) AS page
FROM (VALUES (0), (1000)) AS offsets(start_at);

SELECT is((SELECT pg_temp.ids(page) FROM pages WHERE start_at = 0),
  ARRAY(SELECT pg_temp.sid(n) FROM generate_series(6002,7001) AS s(n) ORDER BY n),
  'descending date preserves ascending IDs through the first 1000 ties');
SELECT is((SELECT pg_temp.ids(page) FROM pages WHERE start_at = 1000),
  ARRAY[pg_temp.sid(7002), pg_temp.sid(6001)], 'final tied ID then prior SGT date');
SELECT ok(bool_and(page @> jsonb_build_object('total',1002,'scopeTotal',1002,'offset',start_at)),
  'both pages report exact authorised counts and offset') FROM pages;
SELECT ok(bool_and(jsonb_typeof(page->'revision') = 'string' AND length(page->>'revision') > 0)
  AND count(DISTINCT page->>'revision') = 1, 'revision is stable across pages') FROM pages;

SELECT is(page #> '{rows,1}', jsonb_build_object(
  'id',pg_temp.sid(6001),'reference_number',$ref$CN-%_,"\()$ref$,'student_id',pg_temp.sid(31),
  'student_name','Historic Kid','parent_name','Family Alpha','amount',2.50,'reason','Correction',
  'linked_invoice_id',NULL,'created_at','2026-09-14','status','available','email_sent_at',NULL,
  'email_state','UNSENT','tenant_id',pg_temp.sid(1),'applied_to_invoice_id',NULL,'has_applications',false
), 'row includes original student snapshot, action fields and SGT day') FROM pages WHERE start_at = 1000;
SELECT ok(page #> '{rows,0}' @> jsonb_build_object('student_name','Current Kid',
  'linked_invoice_id',pg_temp.sid(41),'applied_to_invoice_id',pg_temp.sid(41),'created_at','2026-09-15'),
  'missing snapshot uses current student and applied note links its invoice') FROM pages WHERE start_at = 0;

SELECT is(pg_temp.ids(public.credit_note_table(pg_temp.q(
  '{"sort":{"key":"amount","dir":"asc"},"limit":3}'))),
  ARRAY[pg_temp.sid(6001),pg_temp.sid(6002),pg_temp.sid(6003)], 'numeric amounts precede double digits');
SELECT is(pg_temp.ids(public.credit_note_table(pg_temp.q(
  '{"sort":{"key":"status","dir":"asc"},"limit":2}'))),
  ARRAY[pg_temp.sid(6002),pg_temp.sid(6001)], 'Applied sorts before Available');
SELECT is(pg_temp.ids(public.credit_note_table(pg_temp.q(jsonb_build_object(
  'searchField','reference','search',$ref$%_,"\()$ref$)))),
  ARRAY[pg_temp.sid(6001)], 'literal punctuation never acts as a wildcard');
SELECT ok(public.credit_note_table(pg_temp.q('{"searchField":"student","search":"historic"}'))
  @> '{"total":1,"scopeTotal":1002}', 'student snapshot search preserves global total');
SELECT ok(page @> '{"total":1001,"scopeTotal":1002}', 'parent search with Singapore date includes early morning')
FROM public.credit_note_table(pg_temp.q('{"search":"alpha","filters":{"created_at":["2026-09-15"]}}')) AS p(page);
SELECT is(pg_temp.ids(public.credit_note_table(pg_temp.q(
  '{"filters":{"amount":["2.50"],"status":["Available","Applied"],"reason":[null]}}'))),
  ARRAY[pg_temp.sid(6002)], 'intersect decimal and blank filters with either status');
SELECT is(pg_temp.ids(public.credit_note_table(pg_temp.q(
  '{"filters":{"status":["Applied"]}}'))), ARRAY[pg_temp.sid(6002)], 'status uses displayed label');
SELECT ok(public.credit_note_table(pg_temp.q(
  '{"filters":{"status":["Applied"],"amount":["10.00"]}}'), 'status')
  @> '{"total":1,"rows":[{"value":"Available","label":"Available"}]}',
  'choices omit own selection while retaining other filters');
SELECT ok(public.credit_note_table(pg_temp.q('{"offset":1000}'), 'reference_number')
  @> '{"total":1002,"offset":1000}', 'reference choices page beyond 1000');
SELECT ok(public.credit_note_table(pg_temp.q('{"search":"nonexistent"}'))
  @> '{"total":0,"scopeTotal":1002,"rows":[]}', 'empty search keeps authorised count');

RESET ROLE;
UPDATE credit_notes SET reason = 'Revised' WHERE id = pg_temp.sid(6001);
SET LOCAL ROLE authenticated;
SELECT isnt(public.credit_note_table(pg_temp.q())->>'revision', page->>'revision',
  'an edit outside page one invalidates its export revision') FROM pages WHERE start_at = 0;

RESET ROLE;
UPDATE credit_notes SET issued_at = '2026-09-15 09:30+08' WHERE id = pg_temp.sid(7002);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.ids(public.credit_note_table(pg_temp.q('{"limit":3}'))),
  ARRAY[pg_temp.sid(7002),pg_temp.sid(6002),pg_temp.sid(6003)],
  'descending SGT date puts the latest issue time first then breaks ties by ascending ID');
SELECT is(pg_temp.ids(public.credit_note_table(pg_temp.q(
  '{"sort":{"key":"created_at","dir":"asc"},"limit":3}'))),
  ARRAY[pg_temp.sid(6001),pg_temp.sid(7002),pg_temp.sid(6002)],
  'ascending SGT date puts the prior day first and keeps newest first within each day');

SELECT is(pg_temp.query_state(patch::jsonb, col), '22023', label)
FROM (VALUES
  ('{"tenant_id":"foreign"}', '', 'caller cannot set tenant'),
  ('{"filters":{"unknown":["x"]}}', '', 'unknown filter rejected'),
  ('{"sort":{"key":"email_state","dir":"asc"}}', '', 'unsortable key rejected'),
  ('{"limit":1001}', '', 'oversized page rejected'),
  ('{}', 'unknown', 'unknown choice rejected')
) AS bad(patch, col, label);

SELECT pg_temp.as_user(11);
SELECT is(pg_temp.ids(public.credit_note_table(pg_temp.q())), ARRAY[pg_temp.sid(7003)],
  'other owner sees only own note for the same parent');

SELECT ok(public.credit_note_table(pg_temp.q(), 'parent_name')
  @> '{"total":1,"rows":[{"label":"Family Alpha"}]}', 'owner can enumerate authorised parents');

SELECT pg_temp.denied(14, 'Parent');
SELECT pg_temp.denied(12, 'Coach');
SELECT pg_temp.denied(15, 'Platform admin');
SELECT pg_temp.denied(16, 'Operations Edit without Billing');

SELECT pg_temp.as_user(17);
SELECT is(pg_temp.ids(public.credit_note_table(pg_temp.q())), ARRAY[pg_temp.sid(7003)],
  'Billing View reads only the note in its own tenant');
SELECT pg_temp.as_user(18);
SELECT is(pg_temp.ids(public.credit_note_table(pg_temp.q())), ARRAY[pg_temp.sid(7003)],
  'Billing Edit reads only the note in its own tenant');

SELECT pg_temp.as_user(11);
SELECT deactivate_admin(pg_temp.sid(18));
SELECT pg_temp.as_user(18);
SELECT ok(NOT is_tenant_admin(pg_temp.sid(2)), 'Billing Edit admin is now inactive');
SELECT pg_temp.denied(18, 'Revoked Billing Edit admin');

RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO credit_applications (credit_note_id, invoice_id, amount, applied_at)
VALUES (pg_temp.sid(7003), pg_temp.sid(42), 5, app_now());

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(11);
SELECT is(public.credit_note_table(pg_temp.q()) #> '{rows,0,has_applications}',
  'true'::jsonb, 'a partial draw on an available note counts as a live application');

RESET ROLE;
UPDATE credit_applications SET reversed_at = app_now(), reversed_by = pg_temp.sid(11)
WHERE credit_note_id = pg_temp.sid(7003);

SET LOCAL ROLE authenticated;
SELECT is(public.credit_note_table(pg_temp.q()) #> '{rows,0,has_applications}',
  'false'::jsonb, 'a reversed draw no longer counts as a live application');

RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES ('00000000-0000-0000-0000-000000000000', pg_temp.sid(19), 'authenticated', 'authenticated',
  'tap-notes-19@test.local', 'x', app_now(), '{"provider":"email"}',
  '{"full_name":"Family Alpha","role":"parent"}', app_now(), app_now(), '', '', '', '');

INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id)
VALUES (pg_temp.sid(33), 'Second Kid', 'assigned', TRUE, pg_temp.sid(2));
INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT id, pg_temp.sid(2) FROM parents WHERE profile_id = pg_temp.sid(19);
INSERT INTO parent_students (parent_id, student_id)
SELECT id, pg_temp.sid(33) FROM parents WHERE profile_id = pg_temp.sid(19);
INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES (pg_temp.sid(33), pg_temp.sid(22), TRUE);
INSERT INTO lesson_sessions (id, class_id, session_date, status)
VALUES (pg_temp.sid(3004), pg_temp.sid(22), '2026-08-29', 'completed');
INSERT INTO invoices (tenant_id, id, parent_id, billing_month, gross_amount, credit_applied, net_amount, status)
SELECT pg_temp.sid(2), pg_temp.sid(43), id, '2026-08', 10, 0, 10, 'outstanding'
FROM parents WHERE profile_id = pg_temp.sid(19);
INSERT INTO invoice_items (id, invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
VALUES (pg_temp.sid(5004), pg_temp.sid(43), pg_temp.sid(33), pg_temp.sid(3004), 'present', 10, 'Notes class', '2026-08-29');
INSERT INTO credit_notes (id, reference_number, parent_id, student_id, invoice_id, invoice_item_id,
  lesson_session_id, amount, original_status, corrected_status, status, tenant_id, issued_at)
SELECT pg_temp.sid(7004), 'CN-1004', id, pg_temp.sid(33), pg_temp.sid(43), pg_temp.sid(5004),
  pg_temp.sid(3004), 10, 'present', 'absent', 'available', pg_temp.sid(2), app_now()
FROM parents WHERE profile_id = pg_temp.sid(19);

CREATE TEMP TABLE families AS
SELECT id FROM parents WHERE profile_id IN (pg_temp.sid(14), pg_temp.sid(19));
GRANT SELECT ON families TO authenticated;
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(11);
SELECT is(
  ARRAY(SELECT (choice->>'value')::uuid
        FROM jsonb_array_elements(public.credit_note_table(pg_temp.q(), 'parent_name')->'rows') AS c(choice)
        WHERE choice->>'label' LIKE 'Family Alpha%' ORDER BY 1),
  ARRAY(SELECT id FROM families ORDER BY id),
  'two parents named Family Alpha remain separate choices with their own parent IDs');

SELECT * FROM finish();
ROLLBACK;
