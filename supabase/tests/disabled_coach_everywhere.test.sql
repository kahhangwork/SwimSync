BEGIN;
SELECT set_config('swimsync.now', '2026-12-20 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(39);
SELECT is(app_today(), '2026-12-20'::date, 'clock pinned');

CREATE FUNCTION pg_temp.u(p_n INT) RETURNS UUID AS $$ SELECT ('60000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.k(p_n INT) RETURNS UUID AS $$ SELECT id FROM public.coaches WHERE profile_id = pg_temp.u(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.as_owner() RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(11), 'role', 'authenticated')::text, true) $$ LANGUAGE sql;
INSERT INTO tenants (id, slug, display_name, join_code) VALUES (pg_temp.u(1), 'tap-disall', 'TAP Disabled Everywhere', 'SWIM-DIS1');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.u(n), 'authenticated', 'authenticated', 'tap-disall-' || n || '@test.local', 'x', app_now(), '{"provider":"email"}',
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
CREATE FUNCTION pg_temp.hand_over(p_class INT, p_n INT) RETURNS VOID AS $$
  SELECT set_class_terms(id, title, day_of_week, start_time, end_time, NULL, price_per_lesson, pg_temp.k(p_n), NULL, FALSE, NULL, location_id)
    FROM classes WHERE id = pg_temp.u(p_class) $$ LANGUAGE sql;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;
UPDATE coaches SET disabled_at = '2026-12-08 23:30+08' WHERE id = pg_temp.k(24);
INSERT INTO class_rates (class_id, price_per_lesson, paid_coach_id, effective_from) SELECT pg_temp.u(103), 40, pg_temp.k(n), d::date FROM (VALUES (23, '2026-12-09'), (22, '2026-12-15')) v(n, d);
UPDATE classes SET coach_id = pg_temp.k(22) WHERE id = pg_temp.u(103);
SELECT pg_temp.as_owner();
SET LOCAL ROLE authenticated;

SELECT throws_ok($$ INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
  SELECT pg_temp.u(110), pg_temp.k(24), 'New 110', 'monday', '08:00', '09:00', location_id, 40, category_id FROM classes WHERE id = pg_temp.u(101) $$, 'P0001',
  'that coach''s account is disabled, so they cannot be given a class. Choose another coach', 'a form opened before the coach was disabled cannot create their class');
SELECT lives_ok($$ INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
  SELECT pg_temp.u(111), pg_temp.k(23), 'New 111', 'monday', '08:00', '09:00', location_id, 40, category_id FROM classes WHERE id = pg_temp.u(101) $$, 'an active coach''s class is created');
SELECT throws_ok($$ UPDATE classes SET coach_id = pg_temp.k(24) WHERE id = pg_temp.u(111) $$, 'P0001', 'that coach''s account is disabled, so they cannot be given a class. Choose another coach', 'a class cannot be moved to them directly');
SELECT throws_ok($$ SELECT pg_temp.hand_over(111, 24) $$, 'P0001', 'that coach''s account is disabled, so they cannot be given a class. Choose another coach', 'nor from an old tab');
RESET ROLE;
UPDATE coaches SET disabled_at = '2026-12-18 09:00+08' WHERE id = pg_temp.k(23);
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ UPDATE classes SET title = 'Renamed', coach_id = coach_id WHERE id = pg_temp.u(111) $$, 'a class that still has a disabled coach can be renamed');
SELECT is((SELECT title FROM classes WHERE id = pg_temp.u(111)), 'Renamed', 'and is');
RESET ROLE;
UPDATE coaches SET disabled_at = NULL WHERE id = pg_temp.k(23);
SET LOCAL ROLE authenticated;

SELECT throws_ok($$ INSERT INTO session_coaches (tenant_id, lesson_session_id, coach_id) VALUES (pg_temp.u(1), pg_temp.u(404), pg_temp.k(24)) $$, 'P0001', 'that coach''s account was disabled on 08 Dec 2026, so they cannot cover a lesson after that day', 'a direct insert cannot book them for a later lesson');
SELECT lives_ok($$ INSERT INTO session_coaches (tenant_id, lesson_session_id, coach_id) VALUES (pg_temp.u(1), pg_temp.u(404), pg_temp.k(22)) $$, 'an active coach can be');
SELECT throws_ok($$ UPDATE session_coaches SET coach_id = pg_temp.k(24) WHERE lesson_session_id = pg_temp.u(404) $$, 'P0001', 'that coach''s account was disabled on 08 Dec 2026, so they cannot cover a lesson after that day', 'a direct update cannot swap them in');
SELECT lives_ok($$ INSERT INTO session_coaches (tenant_id, lesson_session_id, coach_id) VALUES (pg_temp.u(1), pg_temp.u(403), pg_temp.k(24)) $$, 'a lesson before they were disabled can be corrected');
SELECT throws_ok($$ UPDATE session_coaches SET lesson_session_id = pg_temp.u(404) WHERE lesson_session_id = pg_temp.u(403) $$, 'P0001', 'that coach''s account was disabled on 08 Dec 2026, so they cannot cover a lesson after that day', 'but not moved past that day');
SELECT throws_ok($$ SELECT set_session_main_coach(pg_temp.u(404), pg_temp.k(24)) $$, 'P0001', 'that coach''s account was disabled on 08 Dec 2026, so they cannot cover a lesson after that day', 'the screen''s own function is refused as before');
DELETE FROM session_coaches WHERE lesson_session_id IN (pg_temp.u(403), pg_temp.u(404));

SELECT throws_ok($$ SELECT set_class_coach(pg_temp.u(103), pg_temp.k(24), '2026-12-09', pg_temp.k(23)) $$, 'P0001',
  'that coach''s account was disabled on 08 Dec 2026, so they cannot teach this class after that day', 'days wholly after they were disabled are refused');
SELECT is(set_class_coach(pg_temp.u(103), pg_temp.k(24), '2026-12-05', pg_temp.k(21)), '2026-12-08'::date, 'days up to that one are allowed');
SELECT is(set_class_coach(pg_temp.u(103), pg_temp.k(21), '2026-12-05', pg_temp.k(24)), '2026-12-08'::date, 'and go back');
SELECT lives_ok($$ SELECT set_class_coach(pg_temp.u(103), pg_temp.k(21), '2026-12-09', pg_temp.k(23)) $$, 'now one coach until 14 December');
SELECT throws_ok($$ SELECT set_class_coach(pg_temp.u(103), pg_temp.k(24), '2026-12-05', pg_temp.k(21)) $$, 'P0001',
  'that coach''s account was disabled on 08 Dec 2026, so they cannot teach this class after that day', 'days that run past it are refused');

SELECT assign_class_shadow(pg_temp.u(101), pg_temp.k(22), '2026-12-01') IS NOT NULL AS shadows_101;
SELECT assign_class_shadow(pg_temp.u(102), pg_temp.k(22), '2026-12-20') IS NOT NULL AS shadows_102;
SELECT throws_ok($$ SELECT disable_coach(pg_temp.k(21), pg_temp.k(22)) $$, 'P0001',
  'that coach is currently shadowing this class — end their shadow assignment first, then hand the class over. Their past shadow pay is kept either way.', 'a replacement who still shadows is refused');
SELECT end_class_shadow(pg_temp.u(n), pg_temp.k(22)) FROM unnest(ARRAY[101, 102]) n;
SELECT is(pg_temp.shadowing(101, 22), '2026-12-01 to 2026-12-20', 'their shadowing ends today');
SELECT throws_ok($$ SELECT set_class_terms(id, title, day_of_week, start_time, end_time, NULL, price_per_lesson, pg_temp.k(22), '2026-12-19', FALSE, NULL, location_id)
    FROM classes WHERE id = pg_temp.u(101) $$, 'P0001',
  'that coach shadows this class on or after 19 Dec 2026. End their shadowing before that date first', 'an old tab cannot make them main coach from a day they only shadowed');
SELECT is((SELECT count(*)::int FROM generate_coach_payouts(pg_temp.u(1), '2026-12') WHERE status = 'draft'), 4, 'December pay is a draft for all four');
CREATE TEMP TABLE before AS SELECT id, coach_id FROM coach_payouts WHERE period_month = '2026-12';
SELECT lives_ok($$ SELECT disable_coach(pg_temp.k(21), pg_temp.k(22)) $$, 'but the guide''s steps work on one day');
SELECT is((SELECT string_agg(DISTINCT coach_id::text, ',') FROM classes WHERE id IN (pg_temp.u(101), pg_temp.u(102))), pg_temp.k(22)::text, 'the replacement has the classes');
SELECT is(pg_temp.shadowing(101, 22) || ', ' || pg_temp.shadowing(102, 22), '2026-12-01 to 2026-12-20, 2026-12-20 to 2026-12-20', 'and today''s shadowing stays on record');
SELECT is((SELECT string_agg(p.full_name, ', ' ORDER BY p.full_name) FROM coach_payouts cp JOIN coaches k ON k.id = cp.coach_id JOIN profiles p ON p.id = k.profile_id WHERE cp.period_month = '2026-12'),
  'Coach 23, Coach 24', 'the drafts of the old and new coach are cleared, and the others stay');
SELECT throws_ok($$ SELECT mark_payout_paid((SELECT id FROM before WHERE coach_id = pg_temp.k(21))) $$, 'P0001', 'payout not found', 'so the old amount cannot be marked paid');
RESET ROLE;
SELECT throws_ok($$ SELECT set_class_terms(id, title, day_of_week, start_time, end_time, NULL, price_per_lesson, pg_temp.k(22), '2026-12-10', FALSE, NULL, location_id)
    FROM classes WHERE id = pg_temp.u(101) $$, 'P0001',
  'that coach shadows this class on or after 10 Dec 2026. End their shadowing before that date first', 'nor can their first day as main coach move back into days they shadowed');
INSERT INTO lesson_sessions (id, class_id, session_date, off_schedule_reason) VALUES (pg_temp.u(421), pg_temp.u(102), '2026-12-20', 'extra');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES (pg_temp.u(421), pg_temp.u(301), 'present', pg_temp.u(11));
INSERT INTO session_coaches (tenant_id, lesson_session_id, coach_id) VALUES (pg_temp.u(1), pg_temp.u(421), pg_temp.k(23));
INSERT INTO lesson_sessions (id, class_id, session_date, off_schedule_reason) VALUES (pg_temp.u(420), pg_temp.u(101), '2026-12-20', 'extra');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES (pg_temp.u(420), pg_temp.u(301), 'present', pg_temp.u(11));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM generate_coach_payouts(pg_temp.u(1), '2026-12') WHERE coach_id = pg_temp.k(22)), 1, 'December pay is worked out');
RESET ROLE;
SELECT is((SELECT string_agg((p.coach_id = pg_temp.k(22))::text || ' ' || i.amount, ', ') FROM coach_payout_items i JOIN coach_payouts p ON p.id = i.payout_id WHERE i.lesson_session_id = pg_temp.u(420)),
  'true 60.00', 'today pays the replacement once, as main coach');
SELECT is((SELECT string_agg(pr.full_name || ' ' || i.amount, ', ' ORDER BY pr.full_name) FROM coach_payout_items i JOIN coach_payouts p ON p.id = i.payout_id JOIN coaches k ON k.id = p.coach_id JOIN profiles pr ON pr.id = k.profile_id
            WHERE i.lesson_session_id = pg_temp.u(421)), 'Coach 22 20.00, Coach 23 60.00', 'and their shadow pay when a substitute teaches today');

UPDATE classes SET is_active = FALSE, deactivated_at = app_now() WHERE id = pg_temp.u(111);
UPDATE coaches SET disabled_at = '2026-12-20 09:00+08' WHERE id = pg_temp.k(23);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT reactivate_class(pg_temp.u(111)) $$, 'P0001',
  'its coach is disabled. Press More actions, then Edit, and change the coach. Then press Restore again', 'a retired class whose coach is disabled is not restored');
SELECT throws_ok($$ UPDATE classes SET is_active = TRUE, deactivated_at = NULL WHERE id = pg_temp.u(111) $$, 'P0001',
  'its coach is disabled. Press More actions, then Edit, and change the coach. Then press Restore again', 'nor by a direct update');
SELECT lives_ok($$ UPDATE classes SET title = 'Still retired', is_active = FALSE WHERE id = pg_temp.u(111) $$, 'it can still be edited');
SELECT lives_ok($$ SELECT set_class_coach(pg_temp.u(111), pg_temp.k(22), '2026-12-20', pg_temp.k(23), 'infinity') $$, 'its coach can be changed while it is retired');
SELECT lives_ok($$ SELECT reactivate_class(pg_temp.u(111)) $$, 'and then it is restored');
SELECT is((SELECT is_active FROM classes WHERE id = pg_temp.u(111)), TRUE, 'and running again');

SELECT assign_session_coach(pg_temp.u(101), '2026-12-05', pg_temp.k(24)) IS NOT NULL AS covers_5_dec;
RESET ROLE;
SELECT throws_ok($$ UPDATE lesson_sessions SET session_date = '2026-12-12' WHERE id = pg_temp.u(403) $$, 'P0001',
  'that coach''s account was disabled on 08 Dec 2026, so they cannot cover a lesson after that day', 'a lesson cannot move past the day its substitute was disabled');
SELECT lives_ok($$ UPDATE lesson_sessions SET session_date = '2026-12-08' WHERE id = pg_temp.u(403) $$, 'but can move up to that day');

SELECT * FROM finish();
ROLLBACK;
