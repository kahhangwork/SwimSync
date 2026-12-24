BEGIN;
SELECT set_config('swimsync.now', '2026-12-20 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(28);
SELECT is(app_today(), '2026-12-20'::date, 'clock pinned');

CREATE FUNCTION pg_temp.u(p_n INT) RETURNS UUID AS $$ SELECT ('5e000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.k(p_n INT) RETURNS UUID AS $$ SELECT id FROM public.coaches WHERE profile_id = pg_temp.u(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.as_owner() RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(11), 'role', 'authenticated')::text, true) $$ LANGUAGE sql;
INSERT INTO tenants (id, slug, display_name, join_code) VALUES (pg_temp.u(1), 'tap-stale', 'TAP Stale', 'SWIM-STL1');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.u(n), 'authenticated', 'authenticated', 'tap-stale-' || n || '@test.local', 'x', app_now(), '{"provider":"email"}',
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

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;
SELECT pg_temp.as_owner();
SET LOCAL ROLE authenticated;

SELECT is(set_class_price(pg_temp.u(101), 50, '2026-12-15', 40, 'infinity'), NULL, 'a price saved from a screen that showed no later change');
SELECT throws_ok($$ SELECT set_class_price(pg_temp.u(101), 45, '2026-12-05', 40, 'infinity') $$, 'P0001',
  'someone has changed this price since you opened it. Check it and try again', 'a later price the screen did not show stops the save');
SELECT is(set_class_price(pg_temp.u(101), 45, '2026-12-05', 40, '2026-12-14'), '2026-12-14'::date, 'with the end date shown, it saves');
SELECT is(set_class_price(pg_temp.u(101), 40, '2026-12-05', 45), '2026-12-14'::date, 'an old tab without the end date works as before');
SELECT is(set_class_price(pg_temp.u(101), 40, '2026-12-15', 50), NULL, 'the later price goes back to S$40');
SELECT throws_ok($$ SELECT set_class_price(pg_temp.u(101), 45, '2026-12-05', 40, '2026-12-14') $$, 'P0001',
  'someone has changed this price since you opened it. Check it and try again', 'so a change is not carried past the end date shown');

SELECT is(set_class_coach(pg_temp.u(101), pg_temp.k(22), '2026-12-15', pg_temp.k(21), 'infinity'), NULL, 'a coach takes over');
SELECT throws_ok($$ SELECT set_class_coach(pg_temp.u(101), pg_temp.k(23), '2026-12-05', pg_temp.k(21), 'infinity') $$, 'P0001',
  'someone has changed this class''s coach since you opened it. Check it and try again', 'a later handover the screen did not show stops the save');
SELECT is(set_class_coach(pg_temp.u(101), pg_temp.k(23), '2026-12-05', pg_temp.k(21), '2026-12-14'), '2026-12-14'::date, 'with the end date shown, it saves');
SELECT is(set_class_coach(pg_temp.u(101), pg_temp.k(21), '2026-12-05', pg_temp.k(23)), '2026-12-14'::date, 'and without one, as before');

SELECT is(set_class_length(pg_temp.u(101), 45, '2026-12-15', 60, 'infinity'), NULL, 'a new length');
SELECT throws_ok($$ SELECT set_class_length(pg_temp.u(101), 30, '2026-12-05', 60, 'infinity') $$, 'P0001',
  'someone has changed how long this class lasts since you opened it. Check it and try again', 'a later length the screen did not show stops the save');
SELECT is(set_class_length(pg_temp.u(101), 30, '2026-12-05', 60, '2026-12-14'), '2026-12-14'::date, 'with the end date shown, it saves');

SELECT is(set_rain_pay(pg_temp.u(1), TRUE, '2026-12-15', FALSE, 'infinity'), NULL, 'rain pay is turned on');
SELECT throws_ok($$ SELECT set_rain_pay(pg_temp.u(1), TRUE, '2026-12-05', FALSE, 'infinity') $$, 'P0001',
  'someone has changed pay for rain since you opened it. Check it and try again', 'a later change the screen did not show stops the save');
SELECT is(set_rain_pay(pg_temp.u(1), TRUE, '2026-12-05', FALSE, '2026-12-14'), '2026-12-14'::date, 'with the end date shown, it saves');

SELECT is((SELECT gross FROM generate_coach_payouts(pg_temp.u(1), '2026-11') WHERE coach_id = pg_temp.k(21)), 120.00, 'November pay is S$120.00');
CREATE TEMP TABLE pay AS SELECT id, coach_id FROM coach_payouts WHERE period_month = '2026-11';
RESET ROLE;
UPDATE attendance SET status = 'absent' WHERE lesson_session_id = pg_temp.u(402);
SET LOCAL ROLE authenticated;
SELECT is((SELECT gross FROM generate_coach_payouts(pg_temp.u(1), '2026-11') WHERE coach_id = pg_temp.k(21)), 60.00, 'and S$60.00 when worked out again');
SELECT throws_ok($$ SELECT mark_payout_paid((SELECT id FROM pay WHERE coach_id = pg_temp.k(21)), 120.00) $$, 'P0001',
  'The pay was calculated again. Check the new amount.', 'a screen still showing S$120.00 cannot mark it paid');
SELECT is((SELECT status::text FROM coach_payouts WHERE id = (SELECT id FROM pay WHERE coach_id = pg_temp.k(21))), 'draft', 'so it stays a draft');
SELECT lives_ok($$ SELECT mark_payout_paid((SELECT id FROM pay WHERE coach_id = pg_temp.k(21)), 60) $$, 'the amount shown marks it paid');
SELECT lives_ok($$ SELECT mark_payout_paid((SELECT id FROM pay WHERE coach_id = pg_temp.k(21)), 120) $$, 'pressing it again changes nothing, as before');
SELECT lives_ok($$ SELECT mark_payout_paid((SELECT id FROM pay WHERE coach_id = pg_temp.k(22))) $$, 'an old tab without the amount works as before');
SELECT is((SELECT string_agg(DISTINCT status::text || ' ' || gross_amount, ', ') FROM coach_payouts WHERE coach_id IN (pg_temp.k(21), pg_temp.k(22))), 'paid 0.00, paid 60.00', 'both are paid, at the amounts worked out');
SELECT throws_ok($$ SELECT mark_payout_paid('5e000000-0000-0000-0000-00000000dead', 1) $$, 'P0001', 'payout not found', 'pay that was cleared is not marked');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM pg_proc WHERE pronamespace = 'public'::regnamespace
            AND proname IN ('set_class_price', 'set_class_coach', 'set_class_length', 'set_rain_pay', 'mark_payout_paid')
            AND has_function_privilege('authenticated', oid, 'EXECUTE') AND NOT has_function_privilege('anon', oid, 'EXECUTE')), 5,
  'one version of each, for signed-in people only');
SELECT is((SELECT gross_amount FROM coach_payouts WHERE id = (SELECT id FROM pay WHERE coach_id = pg_temp.k(21))), 60.00, 'the paid amount stands');

SELECT * FROM finish();
ROLLBACK;
