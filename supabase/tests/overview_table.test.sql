BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(45);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('17200000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-overview-a', 'TAP overview A', 'SWIM-O17A'),
  (pg_temp.sid(2), 'tap-overview-b', 'TAP overview B', 'SWIM-O17B');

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
    'authenticated', 'authenticated', 'tap-overview-' || n || '@test.local',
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
SELECT pg_temp.make_user(13, 'Parent P', 'parent');
SELECT pg_temp.make_user(14, 'Parent Q', 'parent');
SELECT pg_temp.make_user(15, 'Parent R', 'parent');
SELECT pg_temp.make_user(16, 'Parent S', 'parent');

SELECT pg_temp.as_user(10);
SELECT create_role(label, jsonb_build_object(
  'operations', ops, 'billing', billing, 'packages', packages, 'profile', 'none', 'admins', 'none',
  'pricing', 'none', 'wages', 'none', 'accounting', 'none'
))
FROM (VALUES
  ('Tag billing edit', 'view', 'edit', 'none'),
  ('Tag billing view', 'view', 'view', 'none'),
  ('Tag packages', 'view', 'none', 'edit'),
  ('Tag both', 'view', 'view', 'view'),
  ('Tag front desk', 'edit', 'none', 'none')
) AS r(label, ops, billing, packages);
SELECT pg_temp.make_user(17, 'Billing Edit', 'tenant_admin', 1, 'Tag billing edit');
SELECT pg_temp.make_user(18, 'Billing View', 'tenant_admin', 1, 'Tag billing view');
SELECT pg_temp.make_user(19, 'Packages Only', 'tenant_admin', 1, 'Tag packages');
SELECT pg_temp.make_user(20, 'Both View', 'tenant_admin', 1, 'Tag both');
SELECT pg_temp.make_user(21, 'Desk', 'tenant_admin', 1, 'Tag front desk');
SELECT set_config('request.jwt.claims', '{}', true);

CREATE TEMP TABLE fam AS SELECT n, p.id FROM generate_series(13,16) n JOIN parents p ON p.profile_id = pg_temp.sid(n);
GRANT SELECT ON fam TO authenticated;
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, pg_temp.sid(1) FROM fam;
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, pg_temp.sid(2) FROM fam WHERE n = 13;

INSERT INTO class_categories (id, tenant_id, name) VALUES
  (pg_temp.sid(50), pg_temp.sid(1), 'Tag group'), (pg_temp.sid(51), pg_temp.sid(1), 'Tag private');
INSERT INTO locations (id, tenant_id, name) VALUES (pg_temp.sid(52), pg_temp.sid(1), 'Tag pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.sid(v.n), c.id, v.title, 'tuesday', v.starts, v.ends, pg_temp.sid(52), 40, pg_temp.sid(v.cat)
FROM (VALUES (53, 'Tag Group', '10:00'::time, '11:00'::time, 50), (54, 'Tag Private', '12:00'::time, '13:00'::time, 51))
  v(n, title, starts, ends, cat) JOIN coaches c ON c.profile_id = pg_temp.sid(12);

INSERT INTO students (id, tenant_id, full_name, assignment_status) VALUES
  (pg_temp.sid(30), pg_temp.sid(1), 'Group Kid', 'assigned'),
  (pg_temp.sid(31), pg_temp.sid(1), 'Private Kid', 'assigned'),
  (pg_temp.sid(32), pg_temp.sid(1), 'Waiting Kid', 'unassigned'),
  (pg_temp.sid(33), pg_temp.sid(2), 'Other School Kid', 'unassigned'),
  (pg_temp.sid(34), pg_temp.sid(1), 'Single Kid', 'unassigned'),
  (pg_temp.sid(35), pg_temp.sid(1), 'Single Sibling', 'unassigned'),
  (pg_temp.sid(36), pg_temp.sid(1), 'Carried Kid', 'unassigned'),
  (pg_temp.sid(37), pg_temp.sid(1), 'Carried Sibling', 'unassigned'),
  (pg_temp.sid(38), pg_temp.sid(1), 'Fourth Kid', 'unassigned');
INSERT INTO parent_students (parent_id, student_id)
SELECT f.id, pg_temp.sid(v.kid) FROM (VALUES (13,30),(13,31),(13,32),(13,33),(14,34),(14,35),(15,36),(15,37),(16,38))
  v(n, kid) JOIN fam f USING (n);
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at) VALUES
  (pg_temp.sid(30), pg_temp.sid(53), true, '2026-08-01'), (pg_temp.sid(31), pg_temp.sid(54), true, '2026-08-01');

INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, single_child) VALUES
  (pg_temp.sid(41), pg_temp.sid(1), 'Group Ten', pg_temp.sid(50), 10, 30, 12, false),
  (pg_temp.sid(42), pg_temp.sid(1), 'Just One Child', NULL, 8, 30, 12, true),
  (pg_temp.sid(43), pg_temp.sid(1), 'Any Class', NULL, 5, 30, 12, false);

CREATE FUNCTION pg_temp.q(patch jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{"search":"","searchField":"all","filters":{},"sort":{"key":"parent_name","dir":"asc"},"offset":0,"limit":1000}'::jsonb || patch
$$;
CREATE FUNCTION pg_temp.inv(patch jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_temp.q('{"searchField":"parent"}'::jsonb || patch)
$$;
CREATE FUNCTION pg_temp.kids(page jsonb) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT string_agg(k->>'full_name', ', ' ORDER BY k->>'full_name') FROM jsonb_array_elements(page->'rows') r, jsonb_array_elements(r->'children') k
$$;
CREATE FUNCTION pg_temp.refused(who integer, stmt text, what text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user(who);
  RETURN NEXT throws_ok(stmt, '42501', 'insufficient_privilege', what);
END
$$;
GRANT EXECUTE ON FUNCTION pg_temp.refused(integer, text, text), pg_temp.sid(integer), pg_temp.as_user(integer), pg_temp.q(jsonb), pg_temp.inv(jsonb), pg_temp.kids(jsonb) TO authenticated;

INSERT INTO invoices (parent_id, tenant_id, billing_month, gross_amount, package_applied, credit_applied, balance_adjustment, net_amount, status)
SELECT f.id, pg_temp.sid(v.school), v.month, v.gross, v.pack, v.credit, v.adjust, v.net, v.state::invoice_status
FROM (VALUES
  (13, 1, '2026-07', 200.00, 0, 0, 0, 200.00, 'outstanding'),
  (13, 1, '2026-08', 160.00, 60, 25.50, 10, 84.50, 'outstanding'),
  (14, 1, '2026-08', 90.00, 0, 0, 0, 90.00, 'paid'),
  (14, 1, '2026-07', 70.00, 0, 0, 0, 70.00, 'paid'),
  (15, 1, '2026-08', 40.00, 0, 40, 0, 0, 'outstanding'),
  (16, 1, '2026-08', 33.30, 0, 0, 0, 33.30, 'outstanding'),
  (13, 2, '2026-09', 999.00, 0, 0, 0, 999.00, 'outstanding')
) v(n, school, month, gross, pack, credit, adjust, net, state) JOIN fam f USING (n);
INSERT INTO invoices (parent_id, tenant_id, billing_month, gross_amount, net_amount, status)
SELECT id, pg_temp.sid(1), '2026-09', 5, 5, 'paid' FROM fam WHERE n = 13;
INSERT INTO billing_periods (tenant_id, billing_month, completed_at) VALUES
  (pg_temp.sid(1), '2026-07', app_now()), (pg_temp.sid(1), '2026-08', app_now()), (pg_temp.sid(2), '2026-09', app_now());
INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance, debit_balance)
SELECT id, pg_temp.sid(1), CASE n WHEN 14 THEN 12.50 ELSE 0 END, CASE n WHEN 15 THEN 8 ELSE 0 END FROM fam WHERE n IN (14, 15)
ON CONFLICT (parent_id, tenant_id) DO UPDATE SET credit_balance = excluded.credit_balance, debit_balance = excluded.debit_balance;
UPDATE students SET is_active = false, inactivated_at = app_now() WHERE id = pg_temp.sid(38);
UPDATE parent_tenants SET is_active = false, inactivated_at = app_now()
WHERE tenant_id = pg_temp.sid(1) AND parent_id = (SELECT id FROM fam WHERE n = 16);
SELECT is((SELECT count(*)::int FROM parent_tenants WHERE NOT is_active AND tenant_id = pg_temp.sid(1)), 1, 'fixture: one family has left still owing');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(19);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status)
SELECT pg_temp.sid(60), pg_temp.sid(1), id, pg_temp.sid(41), 'active' FROM fam WHERE n = 13;
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, student_id, start_date)
SELECT pg_temp.sid(62), pg_temp.sid(1), id, pg_temp.sid(42), 'active', pg_temp.sid(34), '2026-09-20' FROM fam WHERE n = 14;

SELECT pg_temp.as_user(10);
SELECT is(overview_table(pg_temp.q())#>'{summary,owed}', invoice_table(pg_temp.inv())#>'{summary,total,amount}',
  'what everyone owes equals Total outstanding on Monthly invoices');
SELECT is(overview_table(pg_temp.q())#>>'{summary,owed}', '317.80', 'credits, package money and earlier charges are in it; paid and other schools are not');
SELECT is((SELECT sum((r->>'owed')::numeric) FROM jsonb_array_elements(overview_table(pg_temp.q())->'rows') r), 317.80, 'and the rows add up to it');
SELECT is(overview_table(pg_temp.q())#>'{summary,overdue}', invoice_table(pg_temp.inv())#>'{summary,overdue,amount}', 'overdue agrees too');
SELECT is((SELECT string_agg(concat_ws(' ', r->>'parent_name', r->>'owed', r->>'credit', r->>'charge', coalesce(r->>'lessons_left', '-'), jsonb_array_length(r->'children')), ' | ')
  FROM jsonb_array_elements(overview_table(pg_temp.q())->'rows') r),
  'Parent P 284.50 0.00 0.00 10 3 | Parent Q 0.00 12.50 0.00 8 2 | Parent R 0.00 0.00 8.00 - 2 | Parent S 33.30 0.00 0.00 - 0',
  'one row per family: owes, credit waiting, charge waiting, lessons left, children');
SELECT is((SELECT string_agg(concat_ws(' ', k->>'full_name', k->>'tag', k->>'coverage', k->>'starts_on', k->>'mismatch'), ' | ' ORDER BY k->>'full_name')
  FROM jsonb_array_elements(overview_table(pg_temp.q())->'rows') r, jsonb_array_elements(r->'children') k),
  'Carried Kid monthly ad_hoc false | Carried Sibling monthly ad_hoc false | Group Kid package package false | Private Kid monthly ad_hoc false | '
  || 'Single Kid package ad_hoc 2026-09-20 false | Single Sibling monthly ad_hoc false | Waiting Kid package package false',
  'each child has a tag and the automatic label; a bought package waiting for its start date is not a mismatch');
SELECT is((SELECT string_agg(k || ' ' || (c->>'label'), ', ' ORDER BY k, c->>'label') FROM (VALUES ('owed'), ('credit')) v(k),
  jsonb_array_elements(overview_table(pg_temp.q(), k)->'rows') c),
  'credit S$0.00, credit S$12.50, owed S$0.00, owed S$284.50, owed S$33.30', 'nothing owed is one choice, with or without an invoice or a balance row');
SELECT is(overview_table(pg_temp.q('{"filters":{"owed":["0.00"]}}'))->>'total', '2', 'and it finds both families');
SELECT is(overview_table(pg_temp.q(), '', 'mismatch')->>'total', '0', 'nothing mismatches yet');

SELECT set_student_payment_tag(pg_temp.sid(30), 'monthly');
SELECT set_student_payment_tag(pg_temp.sid(31), 'package');
SELECT is(pg_temp.kids(overview_table(pg_temp.q(), '', 'mismatch')), 'Group Kid, Private Kid', 'Monthly with a package, and Package without one, both mismatch');
SELECT is(pg_temp.kids(overview_table(pg_temp.q(), '', 'monthly')), 'Carried Kid, Carried Sibling, Group Kid, Single Sibling', 'Monthly students');
SELECT is(pg_temp.kids(overview_table(pg_temp.q(), '', 'package')), 'Private Kid, Single Kid, Waiting Kid', 'Package students');
SELECT ok(overview_table(pg_temp.q(), '', 'package') @> '{"summary":{"owed":317.80,"monthly":4,"package":3,"mismatch":2,"unlinked":0,"canSeePackages":true}}',
  'a filter never changes the totals');
SELECT is(overview_table(pg_temp.q('{"search":"single sib"}'))#>>'{rows,0,parent_name}', 'Parent Q', 'search finds a family by a child');
SELECT is((SELECT string_agg((r->>'owed')::numeric(8,2)::text, ' ') FROM jsonb_array_elements(overview_table(pg_temp.q('{"sort":{"key":"owed","dir":"desc"}}'))->'rows') r),
  '284.50 33.30 0.00 0.00', 'sorts by what is owed, as numbers');

SELECT pg_temp.as_user(18);
SELECT is(overview_table(pg_temp.q())#>>'{summary,owed}', '317.80', 'Billing alone sees the same total');
SELECT is((SELECT count(*)::int FROM jsonb_array_elements(overview_table(pg_temp.q())->'rows') r, jsonb_array_elements(r->'children') k
  WHERE k->>'tag' IS NULL OR k->>'coverage' IS NOT NULL OR k->>'lessons_left' IS NOT NULL OR k->>'starts_on' IS NOT NULL
     OR k->>'mismatch' IS NOT NULL OR r->>'lessons_left' IS NOT NULL), 0, 'Billing alone gets the tag and nothing else about packages');
SELECT is(overview_table(pg_temp.q())->'summary'->>'mismatch', NULL, 'not even the count');
SELECT throws_ok(stmt, '42501', 'insufficient_privilege', 'Billing alone is refused ' || what) FROM (VALUES
  ('SELECT overview_table(pg_temp.q(), '''', ''mismatch'')', 'Doesn''t match'),
  ('SELECT overview_table(pg_temp.q(), ''lessons_left'')', 'lessons-left choices'),
  ('SELECT overview_table(pg_temp.q(''{"filters":{"lessons_left":["8"]}}''))', 'a lessons-left filter'),
  ('SELECT overview_table(pg_temp.q(''{"sort":{"key":"lessons_left","dir":"asc"}}''))', 'a lessons-left sort')) v(stmt, what);
SELECT pg_temp.as_user(20);
SELECT is(overview_table(pg_temp.q(), '', 'mismatch')#>>'{summary,mismatch}', '2', 'Billing and Packages view sees Doesn''t match');
SELECT throws_ok('SELECT overview_table(pg_temp.q(), '''', ''everyone'')', '22023', 'invalid_parameter_value', 'an unknown filter is refused');

SELECT pg_temp.as_user(18);
SELECT is((SELECT concat_ws(' ', billing_month, collected, billed) FROM last_month_collected()), '2026-08 90.00 207.80', 'last billed month: collected of billed, this school only, not a month billing has not closed');
SELECT pg_temp.refused(u, stmt, who || ' cannot read ' || what)
FROM (VALUES (12, 'a coach'), (13, 'a parent'), (19, 'Packages alone'), (21, 'front desk')) v(u, who),
  (VALUES ('SELECT overview_table(pg_temp.q())', 'Overview'), ('SELECT * FROM last_month_collected()', 'the money collected')) w(stmt, what);
SELECT pg_temp.as_user(11);
SELECT is(overview_table(pg_temp.q())#>>'{summary,owed}', '999.00', 'another school sees its own total');
SELECT is(pg_temp.kids(overview_table(pg_temp.q())), 'Other School Kid', 'and only its own child of a shared family');

SELECT pg_temp.as_user(20);
SELECT is(student_table_page(pg_temp.q('{"searchField":"student","statusFilter":"Active","lowOnly":false,"unclaimedOnly":false,"sort":{"key":"payment_tag","dir":"desc"},"limit":1,"filters":{"payment_tag":["package"]}}'))->>'total',
  '3', 'Students filters and sorts by the tag');
SELECT ok(student_table_page(pg_temp.q('{"search":"Private Kid","searchField":"student","statusFilter":"Active","lowOnly":false,"unclaimedOnly":false,"sort":{"key":"full_name","dir":"asc"}}'))
  @> '{"rows":[{"paymentTag":"package"}]}', 'and shows it');
SELECT is((SELECT string_agg(c->>'label', ',') FROM jsonb_array_elements(student_table_choices(pg_temp.q('{"searchField":"student","statusFilter":"Active","lowOnly":false,"unclaimedOnly":false,"sort":{"key":"full_name","dir":"asc"}}'), 'payment_tag')->'rows') c),
  'Monthly,Package', 'with two choices');
SELECT pg_temp.as_user(18);
SELECT throws_ok(stmt, '42501', 'insufficient_privilege', 'without Packages, Students refuses the tag as ' || what) FROM (VALUES
  ('SELECT student_table_choices(pg_temp.q(''{"searchField":"student","statusFilter":"All","lowOnly":false,"unclaimedOnly":false,"sort":{"key":"full_name","dir":"asc"}}''), ''payment_tag'')', 'choices'),
  ('SELECT student_table_page(pg_temp.q(''{"searchField":"student","statusFilter":"All","lowOnly":false,"unclaimedOnly":false,"sort":{"key":"payment_tag","dir":"asc"}}''))', 'a sort'),
  ('SELECT student_table_page(pg_temp.q(''{"searchField":"student","statusFilter":"All","lowOnly":false,"unclaimedOnly":false,"sort":{"key":"full_name","dir":"asc"},"filters":{"payment_tag":["package"]}}''))', 'a filter')) v(stmt, what);
SELECT pg_temp.as_user(10);
SELECT is(student_columns(pg_temp.sid(1), ARRAY['age','gender','dob','postal','parent','level','package','left','expires','status','class','coach','payment_tag']),
  ARRAY['age','gender','dob','postal','parent','level','package','left','expires','status','class','coach','payment_tag'], 'every column can be hidden, the tag included');
SELECT is(student_columns(pg_temp.sid(1), ARRAY['postal','age']), ARRAY['postal','age'], 'a choice saved before the tag existed still works');

SELECT * FROM finish();
ROLLBACK;
