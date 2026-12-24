BEGIN;
SELECT set_config('swimsync.now', '2026-12-20 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(35);
SELECT is(app_today(), '2026-12-20'::date, 'clock pinned');

CREATE FUNCTION pg_temp.u(p_n INT) RETURNS UUID AS $$ SELECT ('5d000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.k(p_n INT) RETURNS UUID AS $$ SELECT id FROM public.coaches WHERE profile_id = pg_temp.u(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.as_owner() RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(11), 'role', 'authenticated')::text, true) $$ LANGUAGE sql;
INSERT INTO tenants (id, slug, display_name, join_code) VALUES (pg_temp.u(1), 'tap-shadow-end', 'TAP Shadow End', 'SWIM-SHE1');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.u(n), 'authenticated', 'authenticated', 'tap-shadow-end-' || n || '@test.local', 'x', app_now(), '{"provider":"email"}',
  jsonb_build_object('full_name', nm, 'role', r, 'tenant_id', pg_temp.u(1)), app_now(), app_now(), '', '', '', ''
  FROM (VALUES (11, 'Owner', 'tenant_admin'), (21, 'Coach 21', 'coach'), (22, 'Coach 22', 'coach'), (23, 'Coach 23', 'coach'), (24, 'Coach 24', 'coach')) v(n, nm, r);
UPDATE tenants SET owner_profile_id = pg_temp.u(11) WHERE id = pg_temp.u(1);
INSERT INTO class_categories (tenant_id, name) VALUES (pg_temp.u(1), 'Group');
INSERT INTO locations (tenant_id, name) VALUES (pg_temp.u(1), 'Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.u(n), pg_temp.k(21), 'Class ' || n, 'saturday', '10:00', '11:00', (SELECT id FROM locations WHERE tenant_id = pg_temp.u(1)), 40,
       (SELECT id FROM class_categories WHERE tenant_id = pg_temp.u(1)) FROM unnest(ARRAY[101, 102, 103]) n;
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role) SELECT pg_temp.k(n), a, 60, '2026-01-01', r::coach_rate_role
  FROM unnest(ARRAY[21, 22, 23, 24]) n, (VALUES (60, 'main'), (20, 'shadow')) v(a, r);
INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES (pg_temp.u(301), 'Kid', 'assigned', pg_temp.u(1));
INSERT INTO lesson_sessions (id, class_id, session_date) SELECT pg_temp.u(n), pg_temp.u(c), d::date
  FROM (VALUES (401, 101, '2026-11-14'), (402, 101, '2026-11-28'), (403, 101, '2026-12-05'), (404, 101, '2026-12-19')) v(n, c, d);
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) SELECT pg_temp.u(n), pg_temp.u(301), 'present', pg_temp.u(21) FROM generate_series(401, 404) n;

CREATE FUNCTION pg_temp.shadowing(p_class INT, p_n INT) RETURNS TEXT AS $$
  SELECT string_agg(effective_from || ' to ' || COALESCE(effective_to::text, 'open'), ', ' ORDER BY effective_from) FROM public.class_shadow_coaches
   WHERE class_id = pg_temp.u(p_class) AND coach_id = pg_temp.k(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;
SELECT pg_temp.as_owner();
SET LOCAL ROLE authenticated;

SELECT lives_ok(format('SELECT assign_class_shadow(pg_temp.u(%s), pg_temp.k(23), %L)', c, '2026-10-10'), 'coach 23 shadows class ' || c || ' from October') FROM unnest(ARRAY[101, 102, 103]) c;
SELECT is((SELECT count(*)::int FROM generate_coach_payouts(pg_temp.u(1), '2026-11')), 4, 'November pay is worked out');
RESET ROLE;
UPDATE coach_payouts SET status = 'paid' WHERE tenant_id = pg_temp.u(1);
SET LOCAL ROLE authenticated;

SELECT throws_ok($$ SELECT end_class_shadow(pg_temp.u(101), pg_temp.k(23), '2026-11-29') $$, 'P0001',
  'coach pay is settled up to Nov 2026, so this shadowing can only end on 30 Nov 2026 or later', 'an end inside the paid month is refused');
SELECT throws_ok($$ UPDATE class_shadow_coaches SET effective_to = '2026-11-20' WHERE class_id = pg_temp.u(101) $$, 'P0001',
  'coach pay is settled up to Nov 2026, so this shadowing can only end on 30 Nov 2026 or later', 'also when written straight to the table');
SELECT lives_ok($$ SELECT end_class_shadow(pg_temp.u(101), pg_temp.k(23), '2026-12-10') $$, 'a coach who began in a paid month can be ended in an unpaid one');
SELECT is(pg_temp.shadowing(101, 23), '2026-10-10 to 2026-12-10', 'on the day asked for');
SELECT lives_ok($$ SELECT end_class_shadow(pg_temp.u(102), pg_temp.k(23), '2026-11-30') $$, 'and on the last day of the paid month, which changes nothing in it');
SELECT is((SELECT gross FROM generate_coach_payouts(pg_temp.u(1), '2026-12') WHERE coach_id = pg_temp.k(23)), 20.00,
  'December pays the one lesson before the end, and takes nothing back from November');
SELECT throws_ok($$ UPDATE class_shadow_coaches SET effective_from = '2026-10-17' WHERE class_id = pg_temp.u(101) $$, 'P0001',
  'cannot change a shadow assignment for 2026-10-10 — a coach payout for 2026-10 or later has already been paid. Wages for that month are settled.', 'a start in a paid month still cannot move');
SELECT throws_ok($$ UPDATE class_shadow_coaches SET effective_from = '2026-10-17', effective_to = '2026-12-12' WHERE class_id = pg_temp.u(101) $$, 'P0001',
  'cannot change a shadow assignment for 2026-10-10 — a coach payout for 2026-10 or later has already been paid. Wages for that month are settled.', 'nor together with the end');
SELECT throws_ok($$ DELETE FROM class_shadow_coaches WHERE class_id = pg_temp.u(101) $$, 'P0001',
  'cannot change a shadow assignment for 2026-10-10 — a coach payout for 2026-10 or later has already been paid. Wages for that month are settled.', 'nor can it be deleted');
RESET ROLE;
ALTER TABLE class_shadow_coaches DISABLE TRIGGER trg_class_shadow_guard;
UPDATE class_shadow_coaches SET effective_to = '2026-11-14' WHERE class_id = pg_temp.u(102);
ALTER TABLE class_shadow_coaches ENABLE TRIGGER trg_class_shadow_guard;
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ UPDATE class_shadow_coaches SET effective_to = NULL WHERE class_id = pg_temp.u(102) $$, 'P0001',
  'coach pay is settled up to Nov 2026, so this shadowing can only end on 30 Nov 2026 or later', 'an end inside a paid month cannot be undone either');

RESET ROLE;
UPDATE coach_payouts SET status = 'paid' WHERE tenant_id = pg_temp.u(1);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT end_class_shadow(pg_temp.u(103), pg_temp.k(23), '2026-12-19') $$, 'P0001',
  'coach pay is settled up to Dec 2026, so this shadowing can only end on 20 Dec 2026 or later', 'with December paid, yesterday is refused');
SELECT lives_ok($$ SELECT disable_coach(pg_temp.k(23)) $$, 'but disabling the coach works');
SELECT is(pg_temp.shadowing(103, 23), '2026-10-10 to 2026-12-20', 'and ends their shadowing today');
SELECT is((SELECT count(*)::int FROM coach_payouts WHERE tenant_id = pg_temp.u(1) AND status = 'paid' AND coach_id = pg_temp.k(23)), 2, 'the paid months stay paid');
SELECT is((SELECT gross FROM generate_coach_payouts(pg_temp.u(1), '2027-01') WHERE coach_id = pg_temp.k(23)), 0.00, 'and nothing is taken back');
RESET ROLE;
DELETE FROM coach_payouts WHERE tenant_id = pg_temp.u(1);
SET LOCAL ROLE authenticated;

SELECT lives_ok($$ SELECT set_class_coach(pg_temp.u(102), pg_temp.k(22), '2026-12-10', pg_temp.k(21)) $$, 'class 102 goes from coach 21 to coach 22');
SELECT throws_ok($$ SELECT assign_class_shadow(pg_temp.u(102), pg_temp.k(21), '2026-12-05') $$, 'P0001',
  'that coach taught this class until 09 Dec 2026, so they can only shadow it from 10 Dec 2026 or later', 'its past coach cannot shadow the days they taught it');
SELECT lives_ok($$ SELECT assign_class_shadow(pg_temp.u(102), pg_temp.k(21), '2026-12-10') $$, 'but can from the day after');
SELECT throws_ok($$ SELECT assign_class_shadow(pg_temp.u(102), pg_temp.k(22), '2026-12-05') $$, 'P0001',
  'that coach already teaches this class — they cannot also shadow it', 'its coach of today cannot shadow it');
SELECT throws_ok($$ UPDATE class_shadow_coaches SET effective_from = '2026-12-09' WHERE class_id = pg_temp.u(102) AND coach_id = pg_temp.k(21) $$, 'P0001',
  'that coach taught this class until 09 Dec 2026, so they can only shadow it from 10 Dec 2026 or later', 'nor can a start be moved onto a day they taught');

SELECT throws_ok($$ SELECT assign_class_shadow(pg_temp.u(101), pg_temp.k(23), '2026-12-21') $$, 'P0001',
  'a shadow assignment cannot start in the future (got 2026-12-21)', 'a future start is refused as before');
RESET ROLE;
UPDATE coaches SET disabled_at = '2026-12-08 23:30+08' WHERE id = pg_temp.k(24);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT assign_class_shadow(pg_temp.u(101), pg_temp.k(24), '2026-12-09') $$, 'P0001',
  'that coach''s account was disabled on 08 Dec 2026, so they cannot shadow a class after that day', 'a disabled coach cannot start shadowing after that day');
SELECT lives_ok($$ SELECT assign_class_shadow(pg_temp.u(101), pg_temp.k(24), '2026-12-01') $$, 'shadowing before it can still be put on record');
SELECT is(pg_temp.shadowing(101, 24), '2026-12-01 to 2026-12-08', 'and ends the day they were disabled');
SELECT throws_ok($$ UPDATE class_shadow_coaches SET effective_to = NULL WHERE coach_id = pg_temp.k(24) $$, 'P0001',
  'that coach''s account was disabled on 08 Dec 2026, so they cannot shadow a class after that day', 'and cannot be reopened');
SELECT throws_ok($$ SELECT assign_session_coach(pg_temp.u(101), '2026-12-19', pg_temp.k(24)) $$, 'P0001',
  'that coach''s account was disabled on 08 Dec 2026, so they cannot cover a lesson after that day', 'a disabled coach cannot cover a later lesson');
SELECT throws_ok($$ SELECT set_session_main_coach(pg_temp.u(404), pg_temp.k(24)) $$, 'P0001',
  'that coach''s account was disabled on 08 Dec 2026, so they cannot cover a lesson after that day', 'by either way in');
SELECT lives_ok($$ SELECT assign_session_coach(pg_temp.u(101), '2026-12-05', pg_temp.k(24)) $$, 'a lesson they covered before can still be corrected');
SELECT lives_ok($$ SELECT assign_session_coach(pg_temp.u(101), '2026-12-19', pg_temp.k(22)) $$, 'and an active coach covers any lesson');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM session_coaches WHERE coach_id = pg_temp.k(24)), 1, 'one cover is on record for the disabled coach');

SELECT * FROM finish();
ROLLBACK;
