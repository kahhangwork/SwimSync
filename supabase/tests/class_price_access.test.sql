BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(94);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('17080000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;
CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;
CREATE FUNCTION pg_temp.tried(q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE answer text;
BEGIN
  EXECUTE q INTO answer;
  RETURN coalesce(answer, 'nothing');
EXCEPTION WHEN insufficient_privilege THEN RETURN 'refused';
  WHEN OTHERS THEN RETURN SQLSTATE;
END
$$;
CREATE FUNCTION pg_temp.history() RETURNS jsonb LANGUAGE sql AS $$
  SELECT history_table('{"search":"","searchField":"all","filters":{},"sort":{"key":"created_at","dir":"desc"},"offset":0,"limit":100}', '', 'Class')
$$;
CREATE FUNCTION pg_temp.classes() RETURNS jsonb LANGUAGE sql AS $$
  SELECT class_table('{"search":"Class 40","searchField":"all","filters":{},"sort":{"key":"title","dir":"asc"},"offset":0,"limit":100}')
$$;
GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer), pg_temp.tried(text), pg_temp.history(), pg_temp.classes() TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-access-a', 'TAP Access A', 'SWIM-AA18'),
  (pg_temp.sid(2), 'tap-access-b', 'TAP Access B', 'SWIM-AB18');

CREATE FUNCTION pg_temp.make_user(n integer, label text, kind text, business integer DEFAULT NULL, role_key text DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', pg_temp.sid(n), 'authenticated', 'authenticated',
    'tap-access-' || n || '@test.local', 'x', app_now(), '{"provider":"email"}',
    jsonb_strip_nulls(jsonb_build_object('full_name', label, 'role', kind, 'tenant_id', pg_temp.sid(business),
      'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = pg_temp.sid(business) AND standard_key = role_key))),
    app_now(), app_now(), '', '', '', '')
$$;
SELECT pg_temp.make_user(10, 'Owner A', 'tenant_admin', 1);
SELECT pg_temp.make_user(11, 'Owner B', 'tenant_admin', 2);
SELECT pg_temp.make_user(12, 'First Coach', 'coach', 1);
SELECT pg_temp.make_user(13, 'Later Coach', 'coach', 1);
SELECT pg_temp.make_user(14, 'Substitute', 'coach', 1);
SELECT pg_temp.make_user(16, 'Platform Only', 'platform_admin');
SELECT pg_temp.make_user(18, 'Desk', 'tenant_admin', 1, 'front_desk');
SELECT pg_temp.make_user(17, 'Assistant', 'tenant_admin', 1, 'operations_assistant');
SELECT pg_temp.make_user(19, 'Price Setter', 'tenant_admin', 1);
SELECT pg_temp.make_user(22, 'Biller', 'tenant_admin', 1);
SELECT pg_temp.make_user(20, 'Parent One', 'parent');
SELECT pg_temp.make_user(21, 'Parent Two', 'parent');

INSERT INTO class_categories (id, tenant_id, name) VALUES (pg_temp.sid(30), pg_temp.sid(1), 'TAP Access Group');
INSERT INTO locations (id, tenant_id, name) VALUES (pg_temp.sid(31), pg_temp.sid(1), 'TAP Access Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.sid(n), (SELECT id FROM coaches WHERE profile_id = pg_temp.sid(12)), 'Class ' || n, 'saturday',
       make_time(n - 32, 0, 0), make_time(n - 31, 0, 0), pg_temp.sid(31), n, pg_temp.sid(30)
  FROM generate_series(40, 44) n;
INSERT INTO students (id, tenant_id, full_name, assignment_status) VALUES
  (pg_temp.sid(50), pg_temp.sid(1), 'Child One', 'assigned'), (pg_temp.sid(51), pg_temp.sid(1), 'Child Two', 'assigned');
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, pg_temp.sid(v.child) FROM (VALUES (20, 50), (21, 51)) v(parent, child) JOIN parents p ON p.profile_id = pg_temp.sid(v.parent);
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at, unenrolled_at) VALUES
  (pg_temp.sid(50), pg_temp.sid(40), true, '2026-08-01 12:00+08', NULL),
  (pg_temp.sid(50), pg_temp.sid(41), false, '2026-07-01 12:00+08', '2026-08-01 12:00+08'),
  (pg_temp.sid(51), pg_temp.sid(40), true, '2026-08-01 12:00+08', NULL),
  (pg_temp.sid(51), pg_temp.sid(44), true, '2026-08-01 12:00+08', NULL);
INSERT INTO trial_bookings (student_id, class_id, session_date, tenant_id, category_id, booked_by)
VALUES (pg_temp.sid(50), pg_temp.sid(42), '2026-09-19', pg_temp.sid(1), pg_temp.sid(30), pg_temp.sid(10));
INSERT INTO makeup_bookings (student_id, class_id, home_class_id, session_date, tenant_id, category_id, booked_by)
VALUES (pg_temp.sid(50), pg_temp.sid(43), pg_temp.sid(40), '2026-09-26', pg_temp.sid(1), pg_temp.sid(30), pg_temp.sid(10));

INSERT INTO tenant_roles (id, tenant_id, name) VALUES (pg_temp.sid(90), pg_temp.sid(1), 'Prices');
INSERT INTO tenant_role_permissions (role_id, area, level) VALUES (pg_temp.sid(90), 'operations', 'edit'), (pg_temp.sid(90), 'pricing', 'edit');
UPDATE profiles SET admin_role_id = pg_temp.sid(90) WHERE id = pg_temp.sid(19);
INSERT INTO tenant_roles (id, tenant_id, name) VALUES (pg_temp.sid(91), pg_temp.sid(1), 'Bills');
INSERT INTO tenant_role_permissions (role_id, area, level) VALUES (pg_temp.sid(91), 'operations', 'view'), (pg_temp.sid(91), 'billing', 'view');
UPDATE profiles SET admin_role_id = pg_temp.sid(91) WHERE id = pg_temp.sid(22);
INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
SELECT id, pg_temp.sid(1), 40 FROM parents WHERE profile_id = pg_temp.sid(20);
INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value, created_at)
VALUES (pg_temp.sid(1), pg_temp.sid(10), 'credit_note_voided', 'credit_note', pg_temp.sid(95), '{"amount":40}', app_now()),
  (pg_temp.sid(1), pg_temp.sid(10), 'parent_debit_written_off', 'ParentTenant', pg_temp.sid(96), '{"debit_balance":40}', app_now());

SELECT is((SELECT string_agg(a.attname, ', ' ORDER BY a.attnum) FROM pg_attribute a
            WHERE a.attrelid = 'public.classes'::regclass AND a.attnum > 0 AND NOT a.attisdropped
              AND NOT has_column_privilege('authenticated', a.attrelid, a.attnum, cmd)), 'price_per_lesson',
  'a signed-in login may ' || cmd || ' every column of a class but its price — a new column needs its own GRANT, or a reason to be on this list')
FROM (VALUES ('SELECT'), ('UPDATE')) v(cmd);
SELECT ok(has_column_privilege('service_role', 'public.classes', 'price_per_lesson', 'SELECT'), 'billing still reads the price');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(19);
SELECT lives_ok($$ SELECT set_class_price(pg_temp.sid(40), 55, '2026-09-15', 40) $$, 'a role that sets prices sets one');
SELECT pg_temp.as_user(10);
SELECT is(pg_temp.tried($$ WITH made AS (INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id, is_active)
  VALUES (pg_temp.sid(45), (SELECT id FROM coaches WHERE profile_id = pg_temp.sid(12)), 'New', 'monday', '09:00', '10:00', pg_temp.sid(31), 33, pg_temp.sid(30), true)
  RETURNING id) SELECT right(id::text, 2) FROM made $$), '45', 'the owner creates a class with a price');
SELECT is((SELECT price_per_lesson FROM class_rates WHERE class_id = pg_temp.sid(45)), 33.00, 'and its price is on the price list');
SELECT lives_ok($$ SELECT deactivate_class(pg_temp.sid(45)) $$, 'the owner retires a class');
SELECT lives_ok($$ SELECT set_class_coach(pg_temp.sid(41), (SELECT id FROM coaches WHERE profile_id = pg_temp.sid(13)), '2026-09-15', (SELECT id FROM coaches WHERE profile_id = pg_temp.sid(12))) $$,
  'and gives a class another coach');


CREATE TEMP TABLE people (n integer, who text, titles text, table_price text, history text, log text, rates text);
INSERT INTO people VALUES
  (10, 'the owner', '6', '55.00', 'price', '3', 'some'), (18, 'Front desk', '6', '55.00', 'price', '3', 'some'),
  (19, 'a role that sets prices', '6', '55.00', 'price', '3', 'some'), (17, 'an assistant without Pricing', '6', 'nothing', 'no price', '1', 'none'),
  (12, 'the coach', '5', 'refused', 'refused', '0', 'none'), (20, 'a parent', '4', 'refused', 'refused', '0', 'none'),
  (21, 'another parent', '2', 'refused', 'refused', '0', 'none'), (11, 'another school''s owner', '0', 'nothing', 'nothing', '0', 'none'),
  (16, 'the platform admin', '6', 'refused', 'refused', '3', 'some');
GRANT SELECT ON people TO authenticated;
CREATE FUNCTION pg_temp.sees(p people) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user(p.n);
  RETURN NEXT is(pg_temp.tried('SELECT price_per_lesson FROM classes LIMIT 1') || ' ' || pg_temp.tried('SELECT classes::text FROM classes LIMIT 1')
    || ' ' || pg_temp.tried('SELECT count(*) FROM classes WHERE price_per_lesson = 55') || ' ' || pg_temp.tried('UPDATE classes SET price_per_lesson = 55 WHERE id = pg_temp.sid(40)'),
    'refused refused refused refused', p.who || ' cannot read, search or write the price on the class');
  RETURN NEXT is(pg_temp.tried('SELECT count(title) FROM classes WHERE tenant_id = pg_temp.sid(1)'), p.titles, p.who || ' reads the same classes as before');
  RETURN NEXT is(pg_temp.tried('SELECT pg_temp.classes()#>>''{rows,0,price_per_lesson}'''), p.table_price, p.who || ': the Classes page');
  RETURN NEXT is(pg_temp.tried('SELECT CASE WHEN h->>''total'' = ''0'' THEN ''nothing'' WHEN h->>''total'' <> ''3'' THEN h->>''total'' WHEN h::text ~ ''price_per_lesson'' THEN ''price'' ELSE ''no price'' END FROM pg_temp.history() h'),
    p.history, p.who || ': the Change history page');
  RETURN NEXT is(pg_temp.tried('SELECT count(*) FROM audit_log WHERE tenant_id = pg_temp.sid(1) AND entity_type = ''Class'''), p.log, p.who || ': the changes read directly');
  RETURN NEXT is(pg_temp.tried('SELECT CASE WHEN count(*) > 0 THEN ''some'' ELSE ''none'' END FROM class_rates WHERE class_id = pg_temp.sid(40)'), p.rates, p.who || ': the price list');
  RETURN NEXT is(pg_temp.tried('INSERT INTO class_rates (class_id, price_per_lesson, paid_coach_id, effective_from) SELECT id, 1, coach_id, ''2026-09-14'' FROM classes WHERE id = pg_temp.sid(40)')
    || ' ' || pg_temp.tried('UPDATE class_rates SET price_per_lesson = 1') || ' ' || pg_temp.tried('DELETE FROM class_rates')
    || ' ' || pg_temp.tried('SELECT set_class_terms(pg_temp.sid(40), ''x'', ''saturday'', ''08:00'', ''09:00'', NULL, 1, (SELECT id FROM coaches LIMIT 1))'),
    'refused refused refused refused', p.who || ' cannot write the price list around set_class_price');
END
$$;
GRANT EXECUTE ON FUNCTION pg_temp.sees(people) TO authenticated;
SELECT pg_temp.sees(p) FROM people p;

CREATE FUNCTION pg_temp.credit(n integer) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user(n);
  SELECT pg_temp.tried('SELECT count(*) FROM parent_tenant_balances WHERE tenant_id = pg_temp.sid(1)') || ' '
    || pg_temp.tried('SELECT count(*) FROM audit_log WHERE action IN (''credit_note_voided'', ''parent_debit_written_off'')') || ' '
    || pg_temp.tried('SELECT history_table(''{"search":"credit_note_voided","searchField":"all","filters":{},"sort":{"key":"created_at","dir":"desc"},"offset":0,"limit":100}'')->>''total''')
$$;
GRANT EXECUTE ON FUNCTION pg_temp.credit(integer) TO authenticated;
SELECT is(pg_temp.credit(n), sees, who || ': a family''s credit, a voided credit note and a written-off charge, and that note in Change history')
FROM (VALUES (10, 'the owner', '1 2 1'), (22, 'a role that sees bills', '1 2 1'), (18, 'Front desk', '0 0 0'), (17, 'an assistant', '0 0 0'),
  (19, 'a role that sets prices', '0 0 0'), (12, 'the coach', '0 0 refused'), (20, 'the parent', '1 0 refused'), (21, 'another parent', '0 0 refused'),
  (11, 'another school''s owner', '0 0 0'), (16, 'the platform admin', '1 2 refused')) v(n, who, sees);

RESET ROLE;
UPDATE parent_tenant_balances SET credit_balance = 0, debit_balance = 40 WHERE tenant_id = pg_temp.sid(1);
INSERT INTO parent_tenants (parent_id, tenant_id, is_active) SELECT id, pg_temp.sid(1), true FROM parents WHERE profile_id = pg_temp.sid(20)
ON CONFLICT (parent_id, tenant_id) DO UPDATE SET is_active = true;
SELECT set_config('tap.parent', (SELECT id::text FROM parents WHERE profile_id = pg_temp.sid(20)), true);
CREATE FUNCTION pg_temp.leaves(n integer, who text, message text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user(n);
  RETURN NEXT throws_ok('SELECT set_parent_tenant_active(current_setting(''tap.parent'')::uuid, pg_temp.sid(1), false)', 'OFB01', message, who);
END
$$;
GRANT EXECUTE ON FUNCTION pg_temp.leaves(integer, text, text) TO authenticated;
SET LOCAL ROLE authenticated;
SELECT pg_temp.leaves(n, who, 'this family has an unbilled charge' || amount || 'owing; write it off or settle it before offboarding')
FROM (VALUES (10, 'the owner is told what a leaving family owes', ' of 40.00 '), (16, 'and so is the platform admin', ' of 40.00 '),
  (17, 'an assistant is told that they owe, not how much', ' '), (18, 'and so is Front desk', ' ')) v(n, who, amount);

SELECT pg_temp.as_user(18);
SELECT throws_ok('SELECT * FROM lesson_family_reviews(pg_temp.sid(1))','42501','Financial access required.',
  'Front desk cannot read the finance review list');
SELECT is(pg_get_function_result('public.lesson_family_reviews(uuid)'::regprocedure),
 'TABLE(student_id uuid, student_name text, lesson_session_id uuid, lesson_day date, parent_id uuid, parent_name text)',
 'family reviews return only identities and dates, never class prices');
SELECT pg_temp.as_user(17);
SELECT is(pg_temp.tried($$ WITH saved AS (UPDATE classes SET title = 'Class 40 b', capacity = 9 WHERE id = pg_temp.sid(40) RETURNING id) SELECT count(*) FROM saved $$), '1',
  'an assistant without Pricing saves the class form');
SELECT is(pg_temp.tried($$ WITH made AS (INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
  VALUES (pg_temp.sid(46), (SELECT id FROM coaches WHERE profile_id = pg_temp.sid(12)), 'Unpriced', 'monday', '11:00', '12:00', pg_temp.sid(31), 0, pg_temp.sid(30))
  RETURNING id) SELECT count(*) FROM made $$), '1', 'and creates a class with no price yet');
SELECT pg_temp.as_user(20);
SELECT is((SELECT string_agg(price_per_lesson::text, ' ' ORDER BY class_id) FROM my_class_prices()), '55.00 41.00 42.00 43.00', 'a parent''s Home still has its prices');
SELECT pg_temp.as_user(10);
SELECT lives_ok($$ SELECT disable_coach((SELECT id FROM coaches WHERE profile_id = pg_temp.sid(12)), (SELECT id FROM coaches WHERE profile_id = pg_temp.sid(13))) $$,
  'disabling a coach still hands over the classes');
SELECT is((SELECT price_per_lesson || ' ' || (paid_coach_id = (SELECT id FROM coaches WHERE profile_id = pg_temp.sid(13))) FROM class_rates
            WHERE class_id = pg_temp.sid(40) ORDER BY effective_from DESC LIMIT 1), '55.00 true', 'at the same price');

RESET ROLE;
SELECT is((SELECT string_agg(DISTINCT p.proname, ', ' ORDER BY p.proname) FROM pg_proc p
            WHERE p.pronamespace IN ('public'::regnamespace, 'admin_tables'::regnamespace) AND p.prosecdef
              AND has_function_privilege('authenticated', p.oid, 'EXECUTE') AND p.prorettype <> 'trigger'::regtype
              AND (p.prosrc ~ '\m(price_per_lesson|class_rates|class_rate_on)\M'
                OR ((p.prosrc ~ '\mclasses\M' OR pg_get_function_result(p.oid) ~ '\mclasses\M')
                  AND p.prorettype <> ALL (ARRAY['void', 'uuid', 'boolean', 'date', 'integer', 'bigint', 'smallint']::regtype[])))),
  'assign_session_coach, class_changes, class_coach_terms, class_prices, coach_attribution_kind, coach_progress_list, disable_coach, enrolment_start_bounds, family_lesson_estimates, '
  'find_student_candidates, generate_coach_payouts, holiday_class_choices, holiday_recovery_cases, lesson_family_reviews, missed_lesson_costs, month_presence_questions, my_class_prices, my_holiday_lessons, my_lesson_coaches, my_lesson_funding, my_presence_questions, operations_marks, package_month_funding, package_usage, '
  'platform_tenant_overview, repeated_misses, restore_day_holiday, review_lesson_change, school_coverage_gaps, session_shadow_coaches, set_class_coach, set_class_price, set_enrolment_start, unbilled_sealed_lessons',
  'every signed-in function that touches the class price, or reads classes and returns more than an id, a flag, a date or a count, is on this list — before adding one, prove it gives no price to a role without Pricing');
SELECT * FROM finish();
ROLLBACK;
