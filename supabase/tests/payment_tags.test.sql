BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(41);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('17100000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-tags-a', 'TAP tags A', 'SWIM-T17A'),
  (pg_temp.sid(2), 'tap-tags-b', 'TAP tags B', 'SWIM-T17B');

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
    'authenticated', 'authenticated', 'tap-tags-' || n || '@test.local',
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

CREATE FUNCTION pg_temp.tags(VARIADIC kids integer[]) RETURNS text LANGUAGE sql SECURITY DEFINER AS $$
  SELECT string_agg(k || ':' || coalesce((SELECT t.payment_tag FROM public.student_payment_tags t
    WHERE t.student_id = pg_temp.sid(k)), 'none'), ' ' ORDER BY k) FROM unnest(kids) k
$$;
CREATE FUNCTION pg_temp.logged(act text) RETURNS integer LANGUAGE sql SECURITY DEFINER AS $$
  SELECT count(*)::int FROM public.audit_log WHERE action = act AND tenant_id = pg_temp.sid(1)
$$;
CREATE FUNCTION pg_temp.refused(who integer, stmt text, message text, what text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user(who);
  RETURN NEXT throws_ok(stmt, '42501', message, what);
END
$$;
GRANT EXECUTE ON FUNCTION pg_temp.refused(integer, text, text, text), pg_temp.sid(integer), pg_temp.as_user(integer), pg_temp.tags(integer[]), pg_temp.logged(text) TO authenticated;

SET LOCAL ROLE authenticated;
SELECT pg_temp.refused(u, format('SELECT set_student_payment_tag(%L, ''package'')', pg_temp.sid(30)),
  'Only an admin who can change Billing can change how a family usually pays.', who || ' cannot change a tag')
FROM (VALUES (11, 'another school''s owner'), (12, 'a coach'), (13, 'the child''s own parent'), (18, 'Billing view'),
  (19, 'Packages edit without Billing'), (21, 'front desk')) v(u, who);
SELECT is(pg_temp.tags(30), '30:none', 'six refusals wrote nothing');

SELECT pg_temp.as_user(17);
SELECT lives_ok(format('SELECT set_student_payment_tag(%L, ''package'')', pg_temp.sid(30)), 'Billing edit without Packages can');
SELECT is(pg_temp.tags(30), '30:package', 'and the tag is saved');
SELECT is(pg_temp.logged('payment_tag_changed'), 1, 'with one change-history row');
SELECT set_student_payment_tag(pg_temp.sid(30), 'package');
SELECT is(pg_temp.logged('payment_tag_changed'), 1, 'choosing the same tag again records nothing');
SELECT throws_ok(format('SELECT set_student_payment_tag(%L, %L)', pg_temp.sid(30), t), '23514', 'Choose Monthly or Package.', 'refuses ' || coalesce(t, 'no tag'))
FROM (VALUES ('mixed'), (NULL)) v(t);

SELECT pg_temp.as_user(10);
SELECT throws_ok(stmt, '42501', 'permission denied for table student_payment_tags', 'an owner cannot write the table directly: ' || left(stmt, 6)) FROM (VALUES
  (format('INSERT INTO student_payment_tags (tenant_id, student_id, payment_tag) VALUES (%L, %L, ''monthly'')', pg_temp.sid(1), pg_temp.sid(31))),
  ('UPDATE student_payment_tags SET payment_tag = ''monthly'''), ('DELETE FROM student_payment_tags')) v(stmt);

SELECT rename_student(pg_temp.sid(30), 'Group Kid Renamed');
CREATE TEMP TABLE seen (who integer, tag integer, history integer, other integer);
CREATE FUNCTION pg_temp.look(who integer) RETURNS void LANGUAGE sql AS $$
  SELECT pg_temp.as_user(who);
  INSERT INTO seen SELECT who, (SELECT count(*) FROM student_payment_tags WHERE student_id = pg_temp.sid(30)),
    count(*) FILTER (WHERE action LIKE 'payment_tag%'), count(*) FILTER (WHERE action NOT LIKE 'payment_tag%')
  FROM audit_log WHERE entity_id = pg_temp.sid(30)
$$;
SELECT pg_temp.look(n) FROM (VALUES (10), (11), (12), (13), (18), (19), (21)) v(n);
SELECT is((SELECT string_agg(who || ':' || tag, ' ' ORDER BY who) FROM seen), '10:1 11:0 12:0 13:0 18:1 19:1 21:0',
  'the tag is read with Billing or Packages, and by nobody else');
SELECT is((SELECT string_agg(who || ':' || history, ' ' ORDER BY who) FROM seen), '10:1 11:0 12:0 13:0 18:1 19:1 21:0',
  'change history does not give front desk the tag');
SELECT ok((SELECT s.other = o.other AND s.other > 0 FROM seen s, seen o WHERE s.who = 21 AND o.who = 10),
  'front desk still reads every other change');

SELECT pg_temp.as_user(17);
SELECT set_student_payment_tag(pg_temp.sid(30), 'monthly');
SELECT pg_temp.as_user(13);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id)
SELECT pg_temp.sid(60), pg_temp.sid(1), id, pg_temp.sid(41) FROM fam WHERE n = 13;
SELECT is(pg_temp.tags(30, 31, 32, 33), '30:monthly 31:none 32:none 33:none', 'asking for a package changes no tag');
SELECT pg_temp.as_user(19);
UPDATE parent_packages SET status = 'active' WHERE id = pg_temp.sid(60);
SELECT is(pg_temp.tags(30, 31, 32, 33), '30:package 31:none 32:package 33:none',
  'payment confirmed by Packages only: the covered child and the one with no class, not a sibling in another class type or another school');
SELECT is((SELECT count(*)::int FROM fam WHERE pg_temp.logged('payment_tag_changed') = 4), 4, 'each change is in change history');

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status)
SELECT pg_temp.sid(61), pg_temp.sid(1), id, pg_temp.sid(43), 'active' FROM fam WHERE n = 13;
SELECT is(pg_temp.tags(30, 31, 32, 33), '30:package 31:none 32:package 33:none', 'a second purchase that covers everyone changes nothing');

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, student_id)
SELECT pg_temp.sid(62), pg_temp.sid(1), id, pg_temp.sid(42), 'active', pg_temp.sid(34) FROM fam WHERE n = 14;
SELECT is(pg_temp.tags(34, 35), '34:package 35:none', 'direct sale of a one-child package changes that child only');
UPDATE parent_packages SET status = 'cancelled' WHERE id = pg_temp.sid(62);
SELECT is(pg_temp.tags(34, 35), '34:package 35:none', 'cancelling changes nothing');
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, student_id)
SELECT pg_temp.sid(63), pg_temp.sid(1), id, pg_temp.sid(42), 'active', pg_temp.sid(35) FROM fam WHERE n = 14;
SELECT is(pg_temp.tags(34, 35), '34:package 35:none', 'a cancelled package still counts as the first');

SELECT record_carried_over_package((SELECT id FROM fam WHERE n = 15), pg_temp.sid(42), '2026-09-01', 5, pg_temp.sid(36));
SELECT is(pg_temp.tags(36, 37), '36:package 37:none', 'a package carried over changes that child only');

SELECT pg_temp.as_user(16);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id) SELECT pg_temp.sid(64), pg_temp.sid(1), id, pg_temp.sid(43) FROM fam WHERE n = 16;
UPDATE parent_packages SET status = 'cancelled' WHERE id = pg_temp.sid(64);
RESET ROLE;
ALTER TABLE student_payment_tags ADD CONSTRAINT zz_forced_failure CHECK (payment_tag <> 'package') NOT VALID;
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(19);
SAVEPOINT failing;
SELECT lives_ok(format('INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status) VALUES (%L, %L, %L, %L, ''active'')',
  pg_temp.sid(65), pg_temp.sid(1), (SELECT id FROM fam WHERE n = 16), pg_temp.sid(43)), 'a tag that cannot be saved does not stop the sale');
SELECT is((SELECT status || ' ' || value_remaining FROM parent_packages WHERE id = pg_temp.sid(65)), 'active 150.00', 'the package is active and full');
SELECT is(pg_temp.tags(38), '38:none', 'the forced failure did stop the tag');
SELECT is(pg_temp.logged('payment_tag_failed'), 1, 'and the failure is recorded');
ROLLBACK TO failing;
RESET ROLE;
ALTER TABLE student_payment_tags DROP CONSTRAINT zz_forced_failure;
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(19);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status)
SELECT pg_temp.sid(65), pg_temp.sid(1), id, pg_temp.sid(43), 'active' FROM fam WHERE n = 16;
SELECT is(pg_temp.tags(38), '38:package', 'a request cancelled before payment does not count as the first');
RESET ROLE;

INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time)
VALUES (pg_temp.sid(70), pg_temp.sid(53), '2026-09-15', '10:00', '11:00');
CREATE FUNCTION pg_temp.drawn_with(tag text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE answer text;
BEGIN
  UPDATE public.student_payment_tags SET payment_tag = tag WHERE student_id = pg_temp.sid(30);
  IF NOT FOUND THEN RAISE EXCEPTION 'fixture: no tag to set'; END IF;
  INSERT INTO public.attendance (lesson_session_id, student_id, status, marked_by)
  VALUES (pg_temp.sid(70), pg_temp.sid(30), 'present', pg_temp.sid(12));
  SELECT string_agg(a.parent_package_id || ' ' || a.amount || ' ' || p.value_remaining, ',' ORDER BY a.id) INTO answer
  FROM public.package_applications a JOIN public.parent_packages p ON p.id = a.parent_package_id WHERE a.student_id = pg_temp.sid(30);
  RAISE EXCEPTION USING ERRCODE = 'ZZ999', MESSAGE = coalesce(answer, 'nothing drawn');
EXCEPTION WHEN SQLSTATE 'ZZ999' THEN RETURN SQLERRM;
END
$$;
SELECT is(pg_temp.drawn_with('package'), pg_temp.sid(60) || ' 30.00 270.00', 'a marked lesson draws the package');
SELECT is(pg_temp.drawn_with('monthly'), pg_temp.drawn_with('package'), 'the same lesson draws the same with either tag');

SELECT is((SELECT string_agg(n.nspname || '.' || p.proname, ' ' ORDER BY n.nspname, p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname IN ('public', 'admin_tables', 'private') AND p.prosrc ~* 'payment_tag'),
  'private.lock_student_merge private.write_payment_tag public.overview_table public.payment_tag_on_activation public.payment_tag_on_school_move public.set_student_payment_tag public.student_columns public.student_table_choices',
  'no function that draws or bills reads the tag: a new reader is added here only if it changes no money');

INSERT INTO students (id, tenant_id, full_name, assignment_status) VALUES
  (pg_temp.sid(80), pg_temp.sid(1), 'Twice Monthly', 'unassigned'), (pg_temp.sid(81), pg_temp.sid(1), 'Twice Package', 'unassigned'),
  (pg_temp.sid(82), pg_temp.sid(1), 'Again Package', 'unassigned'), (pg_temp.sid(83), pg_temp.sid(1), 'Again Monthly', 'unassigned');
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT set_student_payment_tag(pg_temp.sid(n), 'package') FROM (VALUES (81), (82)) v(n);
SELECT lives_ok(format('SELECT * FROM merge_students(%L, %L)', pg_temp.sid(80), pg_temp.sid(81)), 'merging still works with a tagged duplicate');
SELECT lives_ok(format('SELECT * FROM merge_students(%L, %L)', pg_temp.sid(82), pg_temp.sid(83)), 'and with a tagged survivor');
SELECT is(pg_temp.tags(80, 81, 82, 83), '80:none 81:none 82:package 83:none', 'the surviving child keeps its own tag');

RESET ROLE;
UPDATE students SET tenant_id = pg_temp.sid(2) WHERE id = pg_temp.sid(82);
SELECT is((SELECT count(*)::int FROM student_payment_tags WHERE student_id = pg_temp.sid(82)), 0, 'a child who moves to another school leaves the tag behind');
UPDATE students SET tenant_id = pg_temp.sid(1) WHERE id = pg_temp.sid(82);
SELECT is(pg_temp.tags(82), '82:none', 'and starts as Monthly on coming back');

SELECT * FROM finish();
ROLLBACK;
