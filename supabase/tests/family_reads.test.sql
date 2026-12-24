BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(27);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('17050000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;
CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;
CREATE FUNCTION pg_temp.prices() RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(right(class_id::text, 2) || '=' || price_per_lesson, ' ' ORDER BY class_id), 'none') FROM my_class_prices()
$$;
CREATE FUNCTION pg_temp.coaches() RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(right(lesson_session_id::text, 2) || '=' || coach_name, ' ' ORDER BY lesson_session_id), 'none')
    FROM my_lesson_coaches(ARRAY(SELECT pg_temp.sid(n) FROM generate_series(60, 69) n))
$$;
CREATE FUNCTION pg_temp.gets_none(n integer, who text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user(n);
  RETURN NEXT is(pg_temp.coaches(), 'none', who || ' gets no coach names here');
  RETURN NEXT is(pg_temp.prices(), 'none', who || ' gets no prices here');
END
$$;
GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer), pg_temp.prices(), pg_temp.coaches(),
  pg_temp.gets_none(integer, text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-family-a', 'TAP Family A', 'SWIM-FA17'),
  (pg_temp.sid(2), 'tap-family-b', 'TAP Family B', 'SWIM-FB17');

CREATE FUNCTION pg_temp.make_user(n integer, label text, kind text, business integer DEFAULT NULL, role_key text DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', pg_temp.sid(n), 'authenticated', 'authenticated',
    'tap-family-' || n || '@test.local', 'x', app_now(), '{"provider":"email"}',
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
SELECT pg_temp.make_user(20, 'Parent One', 'parent');
SELECT pg_temp.make_user(21, 'Parent Two', 'parent');

INSERT INTO class_categories (id, tenant_id, name) VALUES (pg_temp.sid(30), pg_temp.sid(1), 'TAP Family Group');
INSERT INTO locations (id, tenant_id, name) VALUES (pg_temp.sid(31), pg_temp.sid(1), 'TAP Family Pool');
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

INSERT INTO class_rates (class_id, price_per_lesson, paid_coach_id, effective_from)
VALUES (pg_temp.sid(40), 40, (SELECT id FROM coaches WHERE profile_id = pg_temp.sid(13)), '2026-09-01');
UPDATE classes SET coach_id = (SELECT id FROM coaches WHERE profile_id = pg_temp.sid(13)) WHERE id = pg_temp.sid(40);
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES
  (pg_temp.sid(60), pg_temp.sid(40), '2026-08-29'), (pg_temp.sid(61), pg_temp.sid(40), '2026-09-05'),
  (pg_temp.sid(62), pg_temp.sid(40), '2026-09-12'), (pg_temp.sid(63), pg_temp.sid(44), '2026-09-12'),
  (pg_temp.sid(64), pg_temp.sid(40), '2026-08-22');
INSERT INTO session_coaches (lesson_session_id, coach_id, tenant_id, assigned_by)
VALUES (pg_temp.sid(62), (SELECT id FROM coaches WHERE profile_id = pg_temp.sid(14)), pg_temp.sid(1), pg_temp.sid(10));
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
SELECT pg_temp.sid(lesson), pg_temp.sid(child), 'present', pg_temp.sid(10)
  FROM (VALUES (60, 50), (61, 50), (62, 50), (62, 51), (63, 51), (64, 51)) v(lesson, child);

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(20);
SELECT is(pg_temp.coaches(), '60=First Coach 61=Later Coach 62=Substitute',
  'a parent is told who taught each lesson: the coach of that date, or the substitute');
SELECT is(pg_temp.prices(), '40=40.00 41=41.00 42=42.00 43=43.00',
  'and the price of each class their child is in, was in, or visits');
SELECT pg_temp.as_user(21);
SELECT is(pg_temp.coaches(), '62=Substitute 63=First Coach 64=First Coach', 'another family is told about their own lessons only');
SELECT is(pg_temp.prices(), '40=40.00 44=44.00', 'and their own classes only');
SELECT pg_temp.gets_none(n, who)
FROM (VALUES (10, 'the owner'), (11, 'another school''s owner'), (12, 'a coach'), (16, 'the platform admin'), (18, 'Front desk')) v(n, who);

SELECT pg_temp.as_user(20);
SELECT is((SELECT count(*)::int FROM my_lesson_coaches(NULL)), 0, 'no lessons asked for, none returned');
SELECT set_config('swimsync.now', '2026-09-11 10:00+08', true);
SELECT is(pg_temp.coaches(), '60=First Coach 61=Later Coach', 'a lesson still to come has no name yet');
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);

RESET ROLE;
SELECT pg_temp.as_user(16);
SAVEPOINT moved;
SELECT reassign_student_tenant(pg_temp.sid(50), pg_temp.sid(2), jsonb_build_object('from_tenant_id', pg_temp.sid(1),
  'enrolment_ids', NULL, 'credit', NULL, 'stranded_credit', NULL));
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(20);
SELECT is(pg_temp.coaches(), '60=First Coach 61=Later Coach 62=Substitute', 'a child who moved school keeps their old lessons');
RESET ROLE;
SELECT pg_temp.as_user(16);
SELECT suspend_tenant(pg_temp.sid(1));
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(20);
SELECT is(pg_temp.coaches(), 'none', 'but no names once the old school is suspended');
SELECT is(pg_temp.prices(), 'none', 'and no prices from it');
RESET ROLE;
ROLLBACK TO moved;
SELECT pg_temp.as_user(16);
SELECT suspend_tenant(pg_temp.sid(1));
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(20);
SELECT is(pg_temp.coaches(), 'none', 'a suspended school gives no names');
SELECT is(pg_temp.prices(), 'none', 'and no prices');

RESET ROLE;
SELECT is((SELECT string_agg(array_to_string(proargnames, ','), ' | ' ORDER BY proname) FROM pg_proc
            WHERE proname IN ('my_class_prices', 'my_lesson_coaches') AND pronamespace = 'public'::regnamespace),
  'class_id,price_per_lesson | p_session_ids,lesson_session_id,coach_name', 'each function returns two columns and nothing about pay');
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{}', true);
SELECT throws_ok('SELECT * FROM public.my_class_prices()', '42501', 'permission denied for function my_class_prices', 'signed out: no prices');
SELECT throws_ok('SELECT * FROM public.my_lesson_coaches(NULL)', '42501', 'permission denied for function my_lesson_coaches', 'signed out: no names');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM attendance WHERE lesson_session_id = pg_temp.sid(62)), 2, 'fixture: two families shared one lesson');
SELECT is((SELECT count(*)::int FROM session_coaches WHERE lesson_session_id = pg_temp.sid(62)), 1, 'fixture: one lesson had a substitute');
SELECT * FROM finish();
ROLLBACK;
