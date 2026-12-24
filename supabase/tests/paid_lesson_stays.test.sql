BEGIN;
SELECT set_config('swimsync.now', '2026-12-20 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(19);
SELECT is(app_today(), '2026-12-20'::date, 'clock pinned');

CREATE FUNCTION pg_temp.u(p_n INT) RETURNS UUID AS $$ SELECT ('5f000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.k(p_n INT) RETURNS UUID AS $$ SELECT id FROM public.coaches WHERE profile_id = pg_temp.u(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.as_owner() RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(11), 'role', 'authenticated')::text, true) $$ LANGUAGE sql;
INSERT INTO tenants (id, slug, display_name, join_code) VALUES (pg_temp.u(1), 'tap-paidles', 'TAP Paid Lesson', 'SWIM-PDL1');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.u(n), 'authenticated', 'authenticated', 'tap-paidles-' || n || '@test.local', 'x', app_now(), '{"provider":"email"}',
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

CREATE FUNCTION pg_temp.as_coach() RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(21), 'role', 'authenticated')::text, true) $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.pay(p_month TEXT) RETURNS UUID AS $$
  SELECT id FROM public.coach_payouts WHERE coach_id = pg_temp.k(21) AND period_month = p_month $$ LANGUAGE sql STABLE SECURITY DEFINER;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;
SELECT pg_temp.as_owner();
SET LOCAL ROLE authenticated;

SELECT is((SELECT gross FROM generate_coach_payouts(pg_temp.u(1), '2026-11') WHERE coach_id = pg_temp.k(21)), 120.00, 'November pay is two lessons');
SELECT pg_temp.as_coach();
DELETE FROM attendance WHERE lesson_session_id = pg_temp.u(402);
SELECT lives_ok($$ DELETE FROM lesson_sessions WHERE id = pg_temp.u(402) $$, 'a coach can delete a lesson while its pay is a draft');
SELECT pg_temp.as_owner();
SELECT throws_ok($$ SELECT mark_payout_paid(pg_temp.pay('2026-11'), 120) $$, 'P0001', 'A lesson in this pay was deleted. Calculate payroll again.',
  'but a screen still showing the old pay cannot mark it paid');
SELECT throws_ok($$ SELECT mark_payout_paid(pg_temp.pay('2026-11')) $$, 'P0001', 'A lesson in this pay was deleted. Calculate payroll again.', 'nor can an old tab');
SELECT is((SELECT gross FROM generate_coach_payouts(pg_temp.u(1), '2026-11') WHERE coach_id = pg_temp.k(21)), 60.00, 'calculated again, it is one lesson');
SELECT lives_ok($$ SELECT mark_payout_paid(pg_temp.pay('2026-11'), 60) $$, 'and is marked paid');

SELECT pg_temp.as_coach();
DELETE FROM attendance WHERE lesson_session_id = pg_temp.u(401);
SELECT throws_ok($$ UPDATE lesson_sessions SET session_date = '2026-12-12' WHERE id = pg_temp.u(401) $$, 'P0001',
  'the lesson on 14 Nov 2026 is in coach pay already marked as paid, so it can''t be moved', 'a paid lesson cannot move to another day');
SELECT throws_ok($$ UPDATE lesson_sessions SET class_id = pg_temp.u(102) WHERE id = pg_temp.u(401) $$, 'P0001',
  'the lesson on 14 Nov 2026 is in coach pay already marked as paid, so it can''t be moved', 'nor to another class');
SELECT lives_ok($$ UPDATE lesson_sessions SET status = 'completed' WHERE id = pg_temp.u(401) $$, 'its other details still save');
SELECT throws_ok($$ DELETE FROM lesson_sessions WHERE id = pg_temp.u(401) $$, 'P0001',
  'the lesson on 14 Nov 2026 is in coach pay already marked as paid, so it can''t be deleted', 'nor can it be deleted, even with its marks gone');
DELETE FROM attendance WHERE lesson_session_id = pg_temp.u(403);
SELECT lives_ok($$ DELETE FROM lesson_sessions WHERE id = pg_temp.u(403) $$, 'a lesson with no pay line deletes as before');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM lesson_sessions WHERE id = pg_temp.u(403)), 0, 'and is gone');

SELECT pg_temp.as_owner();
SET LOCAL ROLE authenticated;
SELECT is((SELECT gross FROM generate_coach_payouts(pg_temp.u(1), '2026-12') WHERE coach_id = pg_temp.k(21)), 0.00,
  'the paid lesson that lost its marks is taken back once, against the lesson of 19 Dec');
RESET ROLE;
SELECT is((SELECT string_agg(i.amount::text, ', ' ORDER BY i.amount) FROM coach_payout_items i WHERE i.payout_id = pg_temp.pay('2026-12')), '-60.00, 60.00', 'as two lines');
SELECT is((SELECT count(*)::int FROM lesson_sessions WHERE id IN (pg_temp.u(401), pg_temp.u(404))), 2, 'both lessons stand');

INSERT INTO lesson_sessions (id, class_id, session_date) VALUES (pg_temp.u(411), pg_temp.u(102), '2026-11-14');
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES (pg_temp.u(1), '2026-11-14', 'Old holiday');
SELECT pg_temp.as_owner();
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  (pg_temp.u(401), pg_temp.u(301), 'holiday', pg_temp.u(11)), (pg_temp.u(411), pg_temp.u(301), 'holiday', pg_temp.u(11));
SELECT is((SELECT count(*)::int FROM private.mark_before_holiday m JOIN attendance a ON a.id = m.attendance_id WHERE a.lesson_session_id IN (pg_temp.u(401), pg_temp.u(411))), 0,
  'an old voided day has no saved marks');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT restore_day_holiday(pg_temp.u(1), '2026-11-14') $$, 'a day with a paid lesson can be restored');
RESET ROLE;
SELECT is((SELECT string_agg(id::text, ', ') FROM lesson_sessions WHERE id IN (pg_temp.u(401), pg_temp.u(411))), pg_temp.u(401)::text, 'the paid lesson stays, and the empty unpaid one goes');

SELECT * FROM finish();
ROLLBACK;
