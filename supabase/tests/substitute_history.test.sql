BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(10);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.i(p_kind text, n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT (p_kind || '000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;
INSERT INTO tenants (id, slug, display_name, join_code) VALUES (pg_temp.i('c0', 1), 'subh', 'Sub History', 'SWIM-SUBH');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.i('c1', n), 'authenticated', 'authenticated',
       'subh-' || n || '@test.local', 'x', app_now(), '{"provider":"email"}',
       jsonb_build_object('full_name', 'SH ' || n, 'role', kind, 'tenant_id', pg_temp.i('c0', 1)),
       app_now(), app_now(), '', '', '', ''
  FROM (VALUES (1, 'tenant_admin'), (2, 'coach'), (3, 'coach'), (4, 'coach')) v(n, kind);
UPDATE tenants SET owner_profile_id = pg_temp.i('c1', 1) WHERE id = pg_temp.i('c0', 1);
CREATE FUNCTION pg_temp.coach(n integer) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT id FROM public.coaches WHERE profile_id = pg_temp.i('c1', n)
$$;
INSERT INTO class_categories (id, tenant_id, name) VALUES (pg_temp.i('c2', 1), pg_temp.i('c0', 1), 'SH Group');
INSERT INTO locations (id, tenant_id, name) VALUES (pg_temp.i('c3', 1), pg_temp.i('c0', 1), 'SH Pool');
INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
VALUES (pg_temp.i('c4', 1), pg_temp.i('c0', 1), pg_temp.coach(2), 'SH Class', 'tuesday', '10:00', '11:00',
        pg_temp.i('c3', 1), 50.00, pg_temp.i('c2', 1));

CREATE FUNCTION pg_temp.rows() RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_array(action, old_value->>'coach_id', new_value->>'coach_id') ORDER BY action), '[]')
    FROM public.audit_log WHERE action LIKE 'substitute_%' AND tenant_id = pg_temp.i('c0', 1)
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.i('c1', 1), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT assign_session_coach(pg_temp.i('c4', 1), '2026-09-22', pg_temp.coach(3));
SELECT is(pg_temp.rows(), jsonb_build_array(jsonb_build_array('substitute_assigned', NULL, pg_temp.coach(3))), 'assigning a substitute is listed');
SELECT is((SELECT new_value - 'coach_id' FROM audit_log WHERE action = 'substitute_assigned' AND tenant_id = pg_temp.i('c0', 1)),
  jsonb_build_object('class_id', pg_temp.i('c4', 1), 'class_title', 'SH Class', 'session_date', '2026-09-22'), 'with the class and the date');
CREATE TEMP TABLE first_row AS SELECT id FROM session_coaches;

SELECT assign_session_coach(pg_temp.i('c4', 1), '2026-09-22', pg_temp.coach(3));
SELECT is(jsonb_array_length(pg_temp.rows()), 1, 'saving the same substitute again adds nothing');

SELECT assign_session_coach(pg_temp.i('c4', 1), '2026-09-22', pg_temp.coach(4));
SELECT is(pg_temp.rows()->1, jsonb_build_array('substitute_changed', pg_temp.coach(3), pg_temp.coach(4)), 'swapping one for another is one row');
SELECT is((history_table('{"search":"SH Class","searchField":"all","filters":{},"sort":{"key":"created_at","dir":"desc"},"offset":0,"limit":50}',
  '', 'lesson_session')->>'total')::int, 2, 'and a swap is found by its class, like an assignment');
DELETE FROM session_coaches WHERE id IN (SELECT id FROM first_row);
SELECT is((SELECT coach_id FROM session_coaches WHERE tenant_id = pg_temp.i('c0', 1)), pg_temp.coach(4), 'a stale screen cannot remove the new substitute');

DELETE FROM session_coaches WHERE tenant_id = pg_temp.i('c0', 1);
SELECT is(pg_temp.rows()->2, jsonb_build_array('substitute_removed', pg_temp.coach(4), NULL), 'removing the substitute is listed');
SELECT is((history_table('{"search":"substitute","searchField":"all","filters":{},"sort":{"key":"created_at","dir":"desc"},"offset":0,"limit":50}',
  '', 'lesson_session')->>'total')::int, 3, 'all three show in Change history and are found by search');

SELECT assign_session_coach(pg_temp.i('c4', 1), '2026-09-22', pg_temp.coach(3));
RESET ROLE;
DELETE FROM lesson_sessions WHERE class_id = pg_temp.i('c4', 1);
SELECT is(jsonb_array_length(pg_temp.rows()), 4, 'deleting the lesson itself adds no removal');

SELECT * FROM finish();
ROLLBACK;
