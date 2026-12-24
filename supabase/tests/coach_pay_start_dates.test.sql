BEGIN;
SELECT set_config('swimsync.now', '2026-12-20 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(78);
SELECT is(app_today(), '2026-12-20'::date, 'clock pinned');

CREATE FUNCTION pg_temp.u(p_n INT) RETURNS UUID AS $$ SELECT ('c9000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.k(p_n INT) RETURNS UUID AS $$ SELECT id FROM public.coaches WHERE profile_id = pg_temp.u(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.mkuser(p_n INT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', pg_temp.u(p_n), 'authenticated', 'authenticated', 'tap-paydates-' || p_n || '@test.local',
    'x', app_now(), '{"provider":"email"}', p_meta, app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.as_user(p_n INT) RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text, true) $$ LANGUAGE sql;

INSERT INTO tenants (id, slug, display_name, join_code, rain_pays_coach) VALUES
  (pg_temp.u(1), 'tap-paydates', 'TAP Pay Dates', 'SWIM-PDT1', TRUE), (pg_temp.u(2), 'tap-paydates-b', 'TAP Pay Dates B', 'SWIM-PDT2', FALSE);
SELECT pg_temp.mkuser(11, jsonb_build_object('full_name', 'Owner', 'role', 'tenant_admin', 'tenant_id', pg_temp.u(1)));
SELECT pg_temp.mkuser(19, jsonb_build_object('full_name', 'Other Owner', 'role', 'tenant_admin', 'tenant_id', pg_temp.u(2)));
SELECT pg_temp.mkuser(n, jsonb_build_object('full_name', 'Coach ' || n, 'role', 'coach', 'tenant_id', pg_temp.u(1))) FROM unnest(ARRAY[21, 22]) n;
UPDATE tenants SET owner_profile_id = pg_temp.u(11) WHERE id = pg_temp.u(1);
UPDATE tenants SET owner_profile_id = pg_temp.u(19) WHERE id = pg_temp.u(2);
SELECT pg_temp.as_user(11);
CREATE FUNCTION pg_temp.grid(p_ops TEXT, p_wages TEXT) RETURNS JSONB AS $$
  SELECT jsonb_build_object('operations', p_ops, 'profile', 'none', 'admins', 'none', 'pricing', 'none',
    'billing', 'none', 'packages', 'none', 'wages', p_wages, 'accounting', 'none') $$ LANGUAGE sql;
SELECT create_role('P Ops', pg_temp.grid('edit', 'none'));
SELECT create_role('P Wages', pg_temp.grid('view', 'edit'));
SELECT pg_temp.mkuser(n, jsonb_build_object('full_name', nm, 'role', 'tenant_admin', 'tenant_id', pg_temp.u(1),
  'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = pg_temp.u(1) AND name = nm)))
  FROM (VALUES (12, 'P Ops'), (13, 'P Wages')) v(n, nm);

INSERT INTO class_categories (tenant_id, name) VALUES (pg_temp.u(1), 'Dates Group');
INSERT INTO locations (tenant_id, name) VALUES (pg_temp.u(1), 'Dates Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.u(n), pg_temp.k(c), 'Dates ' || n, 'saturday', s::time, e::time, (SELECT id FROM locations WHERE name = 'Dates Pool'), 40,
       (SELECT id FROM class_categories WHERE name = 'Dates Group')
  FROM (VALUES (101, 21, '09:00', '10:00'), (102, 22, '11:00', '12:00'), (103, 21, '14:00', '15:00')) v(n, c, s, e);
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from) SELECT pg_temp.k(n), 60, 60, '2026-01-01' FROM unnest(ARRAY[21, 22]) n;
INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES (pg_temp.u(301), 'Dates Kid', 'assigned', pg_temp.u(1));
INSERT INTO lesson_sessions (id, class_id, session_date) SELECT pg_temp.u(n), pg_temp.u(c), d::date
  FROM (VALUES (401, 101, '2026-12-05'), (402, 101, '2026-12-12'), (403, 101, '2026-12-26'),
               (411, 102, '2026-12-05'), (412, 102, '2026-12-12'), (413, 102, '2026-12-19'),
               (421, 103, '2026-11-07'), (422, 103, '2026-11-14'), (423, 103, '2026-11-21')) v(n, c, d);
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) SELECT pg_temp.u(n), pg_temp.u(301), s::attendance_status, pg_temp.u(21)
  FROM (VALUES (401, 'present'), (402, 'present'), (411, 'cancelled_rain'), (412, 'cancelled_rain'), (413, 'present'), (421, 'present'), (422, 'absent')) v(n, s);

CREATE FUNCTION pg_temp.lengths(p_n INT) RETURNS TEXT AS $$
  SELECT string_agg(effective_from || ' ' || minutes, ', ' ORDER BY effective_from) FROM public.class_lengths WHERE class_id = pg_temp.u(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.rain(p_n INT) RETURNS TEXT AS $$
  SELECT string_agg(effective_from || ' ' || pays_coach, ', ' ORDER BY effective_from) FROM public.rain_pay_settings WHERE tenant_id = pg_temp.u(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.pay(p_n INT) RETURNS NUMERIC AS $$ SELECT amount FROM public.session_pay_amount(pg_temp.u(p_n)) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.times(p_n INT) RETURNS TEXT AS $$
  SELECT to_char(start_time, 'HH24:MI') || '-' || to_char(end_time, 'HH24:MI') FROM public.lesson_sessions WHERE id = pg_temp.u(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.payouts() RETURNS TEXT AS $$
  SELECT string_agg(right(p.full_name, 2) || ' ' || cp.period_month || ' ' || cp.status || ' ' || cp.gross_amount, ', ' ORDER BY cp.period_month, p.full_name)
    FROM public.coach_payouts cp JOIN public.coaches c ON c.id = cp.coach_id JOIN public.profiles p ON p.id = c.profile_id
   WHERE cp.tenant_id = pg_temp.u(1) $$ LANGUAGE sql STABLE SECURITY DEFINER;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;

SELECT is(pg_temp.lengths(101), '2000-01-01 60', 'a new class starts with its length on record');
SELECT is(pg_temp.rain(1) || ' / ' || pg_temp.rain(2), '2000-01-01 true / 2000-01-01 false', 'a new business starts with its rain setting on record');
SELECT is((SELECT count(*)::int FROM classes c WHERE NOT EXISTS (SELECT 1 FROM class_lengths l WHERE l.class_id = c.id AND l.effective_from = '2000-01-01')
             ), 0, 'every class already here has one too');
SELECT is((SELECT count(*)::int FROM tenants t WHERE NOT EXISTS (SELECT 1 FROM rain_pay_settings r WHERE r.tenant_id = t.id AND r.effective_from = '2000-01-01')
             ), 0, 'and every business');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(12);
SELECT lives_ok($$ UPDATE classes SET start_time = '09:30', end_time = '10:30' WHERE id = pg_temp.u(101) $$, 'an old tab moves the class without changing its length');
SELECT is(pg_temp.lengths(101), '2000-01-01 60', 'which starts no new length');
SELECT is(pg_temp.times(402) || ' ' || pg_temp.times(403), '09:00-10:00 09:30-10:30', 'a lesson already on record for a later date moves with it, a past one does not');
UPDATE classes SET end_time = '10:20' WHERE id = pg_temp.u(101);
SELECT is(pg_temp.times(403), '09:30-10:20', 'and a new length counts from the new start');
UPDATE classes SET start_time = '09:00', end_time = '10:00' WHERE id = pg_temp.u(101);
SELECT lives_ok($$ UPDATE classes SET start_time = '09:00', end_time = '09:45' WHERE id = pg_temp.u(101) $$, 'an old tab shortens the class');
SELECT is(pg_temp.lengths(101), '2000-01-01 60, 2026-12-20 45', 'the new length starts today');
SELECT is(pg_temp.pay(402), 60.00, 'last week''s lesson still pays for the hour it lasted');
SELECT is(pg_temp.pay(403), 45.00, 'next week''s pays for 45 minutes');
SELECT is(pg_temp.times(402) || ' ' || pg_temp.times(403), '09:00-10:00 09:00-09:45', 'and each lesson shows its own times');
RESET ROLE;
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES (pg_temp.u(404), pg_temp.u(101), '2026-11-28'), (pg_temp.u(405), pg_temp.u(101), '2027-01-02');
INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time) SELECT pg_temp.u(406), id, '2026-11-21', start_time, end_time FROM classes WHERE id = pg_temp.u(101);
SELECT is(pg_temp.times(404) || ' ' || pg_temp.times(405) || ' ' || pg_temp.times(406), '09:00-10:00 09:00-09:45 09:00-10:00',
  'a lesson added later takes the length in force on its own date, also when the class''s times are copied in');
UPDATE lesson_sessions SET end_time = '13:00' WHERE id = pg_temp.u(402);
SELECT is(pg_temp.pay(402), 60.00, 'a coach may write a lesson''s times, so those never decide the pay');
UPDATE lesson_sessions SET end_time = '10:00' WHERE id = pg_temp.u(402);
SET LOCAL ROLE authenticated;

SELECT pg_temp.as_user(11);
SELECT is((SELECT count(*)::int FROM generate_coach_payouts(pg_temp.u(1), '2026-12')), 2, 'December pay is worked out, not paid');
SELECT pg_temp.as_user(12);
SELECT is(set_class_length(pg_temp.u(101), 30, '2026-12-12', 60), '2026-12-19'::date, 'a past length is fixed up to the next change');
SELECT is(pg_temp.lengths(101), '2000-01-01 60, 2026-12-12 30, 2026-12-20 45', 'the change that starts today stays');
SELECT is(pg_temp.times(401) || ' ' || pg_temp.times(402) || ' ' || pg_temp.times(403), '09:00-10:00 09:00-09:30 09:00-09:45', 'only the lessons in between move');
SELECT is((SELECT end_time FROM classes WHERE id = pg_temp.u(101)), '09:45'::time, 'and the class keeps today''s times');
RESET ROLE;
SELECT is((SELECT string_agg(coach_id::text, ',') FROM coach_payouts WHERE tenant_id = pg_temp.u(1)), pg_temp.k(22)::text,
  'pay worked out from those lessons is cleared, so it is worked out again; the other coach''s stays');
SET LOCAL ROLE authenticated;
SELECT is(set_class_length(pg_temp.u(101), 50, '2026-12-20', 45), NULL, 'a length from today has nothing to stop at');
SELECT is((SELECT end_time FROM classes WHERE id = pg_temp.u(101)), '09:50'::time, 'and the class shows it');
SELECT is(pg_temp.lengths(101), '2000-01-01 60, 2026-12-12 30, 2026-12-20 50', 'in one row for today');
SELECT is(set_class_length(pg_temp.u(101), 50, '2026-12-20', 50), NULL, 'saving the same length again changes nothing');
SELECT throws_ok($$ SELECT set_class_length(pg_temp.u(101), 40, '2026-12-20', 45) $$, 'P0001',
  'someone has changed how long this class lasts since you opened it: it is now 50 minutes on 20 Dec 2026. Check it and try again', 'a stale screen is refused');
SELECT throws_ok($$ SELECT set_class_length(pg_temp.u(101), 40, '2026-12-21', 50) $$, 'P0001',
  'a new length can start today or earlier, not in the future', 'tomorrow is refused');
SELECT throws_ok($$ SELECT set_class_length(pg_temp.u(101), 0, '2026-12-20', 50) $$, 'P0001', 'a class must last at least 1 minute', 'no length is refused');
SELECT throws_ok($$ SELECT set_class_length(pg_temp.u(101), 900, '2026-12-20', 50) $$, 'P0001', 'a class must end before midnight', 'a class past midnight is refused');
SELECT pg_temp.as_user(13);
SELECT throws_ok($$ SELECT set_class_length(pg_temp.u(101), 40, '2026-12-20', 50) $$, '42501',
  'your role cannot change how long this class lasts', 'a role that cannot edit classes is refused');
SELECT pg_temp.as_user(19);
SELECT throws_ok($$ SELECT set_class_length(pg_temp.u(101), 40, '2026-12-20', 50) $$, '42501',
  'your role cannot change how long this class lasts', 'and so is another school''s owner');
SELECT is((SELECT count(*)::int FROM class_lengths WHERE class_id = pg_temp.u(101)), 0, 'who reads none of its lengths');

SELECT pg_temp.as_user(12);
SELECT is((SELECT count(*)::int FROM rain_pay_settings), 0, 'a role without Wages reads no rain setting');
SELECT throws_ok($$ SELECT set_rain_pay(pg_temp.u(1), FALSE, '2026-12-20', TRUE) $$, '42501', 'your role cannot change pay for rain', 'nor changes it');
SELECT pg_temp.as_user(19);
SELECT throws_ok($$ SELECT set_rain_pay(pg_temp.u(1), FALSE, '2026-12-20', TRUE) $$, '42501', 'your role cannot change pay for rain', 'nor does another school''s owner');
SELECT pg_temp.as_user(13);
SELECT lives_ok($$ UPDATE tenants SET rain_pays_coach = FALSE WHERE id = pg_temp.u(1) $$, 'an old tab turns rain pay off');
SELECT is(pg_temp.rain(1), '2000-01-01 true, 2026-12-20 false', 'it stops from today');
SELECT ok(session_pays_coach(pg_temp.u(412)), 'last week''s rained-off lesson still pays');
SELECT is(set_rain_pay(pg_temp.u(1), FALSE, '2026-12-12', TRUE), '2026-12-19'::date, 'the start is moved back to 12 Dec');
SELECT ok(session_pays_coach(pg_temp.u(411)) AND NOT session_pays_coach(pg_temp.u(412)), 'the lesson before that day pays, the one on it does not');
SELECT is(set_rain_pay(pg_temp.u(1), TRUE, '2026-12-20', FALSE), NULL, 'rain pay is turned back on from today');
SELECT is((SELECT rain_pays_coach FROM tenants WHERE id = pg_temp.u(1)), TRUE, 'and the setting shows it');
SELECT throws_ok($$ SELECT set_rain_pay(pg_temp.u(1), FALSE, '2026-12-20', FALSE) $$, 'P0001',
  'someone has changed pay for rain since you opened it. Check it and try again', 'a stale screen is refused');
SELECT throws_ok($$ SELECT set_rain_pay(pg_temp.u(1), FALSE, '2026-12-21', TRUE) $$, 'P0001',
  'a change to rain pay can start today or earlier, not in the future', 'tomorrow is refused');
SELECT is(pg_temp.payouts(), NULL, 'pay worked out for a month the change reaches is cleared');

SELECT is((SELECT count(*)::int FROM generate_coach_payouts(pg_temp.u(1), '2026-11')), 2, 'November pay is worked out');
RESET ROLE;
UPDATE coach_payouts SET status = 'paid' WHERE tenant_id = pg_temp.u(1);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.payouts(), '21 2026-11 paid 60.00, 22 2026-11 paid 0.00', 'and paid: one lesson marked present');
RESET ROLE;
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES (pg_temp.u(423), pg_temp.u(301), 'present', pg_temp.u(21));
UPDATE attendance SET status = 'present' WHERE lesson_session_id = pg_temp.u(422);
SET LOCAL ROLE authenticated;
SELECT ok((SELECT count(*) FROM generate_coach_payouts(pg_temp.u(1), '2026-12')) = 2 AND (SELECT count(*) FROM generate_coach_payouts(pg_temp.u(1), '2026-12')) = 2,
  'December is worked out twice');
SELECT results_eq($$ SELECT i.session_date, i.amount, i.is_adjustment, i.original_period::text FROM coach_payout_items i JOIN coach_payouts cp ON cp.id = i.payout_id
    WHERE cp.period_month = '2026-12' AND cp.coach_id = pg_temp.k(21) AND i.session_date < '2026-12-01' ORDER BY 1 $$,
  $$ VALUES ('2026-11-14'::date, 60.00, TRUE, '2026-11'), ('2026-11-21'::date, 60.00, TRUE, '2026-11') $$,
  'the class''s own coach is paid once for a lesson changed to Present, and for one first marked, after Mark paid');
SELECT is(pg_temp.payouts(), '21 2026-11 paid 60.00, 22 2026-11 paid 0.00, 21 2026-12 draft 210.00, 22 2026-12 draft 120.00',
  'and the paid month stays as it was paid');
RESET ROLE;
UPDATE coach_payouts SET status = 'paid' WHERE tenant_id = pg_temp.u(1) AND period_month = '2026-12' AND coach_id = pg_temp.k(21);
SET LOCAL ROLE authenticated;
SELECT is((SELECT gross FROM generate_coach_payouts(pg_temp.u(1), '2027-01') WHERE coach_id = pg_temp.k(21)), 0.00, 'the month after does not pay them again');
SELECT pg_temp.as_user(12);
SELECT throws_ok($$ SELECT set_class_length(pg_temp.u(101), 40, '2026-12-20', 50) $$, 'P0001',
  'coach pay is settled up to Dec 2026, so a new length can only start from 01 Jan 2027 or later', 'a settled month keeps its length');
SELECT pg_temp.as_user(13);
SELECT throws_ok($$ SELECT set_rain_pay(pg_temp.u(1), FALSE, '2026-12-20', TRUE) $$, 'P0001',
  'coach pay is settled up to Dec 2026, so a change to rain pay can only start from 01 Jan 2027 or later', 'and its rain setting');
SELECT lives_ok($$ UPDATE tenants SET rain_pays_coach = FALSE WHERE id = pg_temp.u(1) $$, 'an old tab still saves the rain setting');
SELECT is(pg_temp.rain(1), '2000-01-01 true, 2026-12-12 false, 2026-12-20 true, 2027-01-01 false', 'which starts after the settled month');
SELECT pg_temp.as_user(12);
SELECT lives_ok($$ UPDATE classes SET end_time = '09:40' WHERE id = pg_temp.u(101) $$, 'an old tab still saves the length');
SELECT is(pg_temp.lengths(101), '2000-01-01 60, 2026-12-12 30, 2026-12-20 50, 2027-01-01 40', 'which starts after the settled month too');
SELECT is(pg_temp.times(403) || ' ' || pg_temp.times(405), '09:00-09:50 09:00-09:40', 'so a December lesson keeps its times and a January one takes the new');
SELECT throws_ok($$ UPDATE classes SET start_time = '23:15', end_time = '23:55' WHERE id = pg_temp.u(101) $$, 'P0001', 'a class must end before midnight',
  'a start that suits January''s 40 minutes but takes December''s 50 past midnight is refused');
SELECT is(pg_temp.times(403) || ' ' || pg_temp.times(405), '09:00-09:50 09:00-09:40', 'and no lesson moves');
SELECT lives_ok($$ UPDATE classes SET start_time = '23:05', end_time = '23:45' WHERE id = pg_temp.u(101) $$, 'one that fits both is allowed');
SELECT is(pg_temp.times(403) || ' ' || pg_temp.times(405), '23:05-23:55 23:05-23:45', 'and each lesson keeps its own length');
UPDATE classes SET start_time = '09:00', end_time = '09:40' WHERE id = pg_temp.u(101);
SELECT lives_ok($$ UPDATE classes SET end_time = '09:50' WHERE id = pg_temp.u(101) $$, 'and changes its mind');
SELECT is(pg_temp.lengths(101), '2000-01-01 60, 2026-12-12 30, 2026-12-20 50, 2027-01-01 50', 'back to the length December has');

RESET ROLE;
INSERT INTO coach_payouts (tenant_id, coach_id, period_month, status) SELECT pg_temp.u(1), pg_temp.k(n), '2026-08', 'paid' FROM unnest(ARRAY[21, 22]) n;
SELECT is((SELECT count(*)::int FROM coach_payouts WHERE tenant_id = pg_temp.u(1) AND period_month = '2026-08' AND xmax::text = '0'), 2, 'fixture: nobody holds August''s pay');
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(11);
SELECT is((SELECT count(*)::int FROM generate_coach_payouts(pg_temp.u(1), '2026-08')), 2, 'payroll runs on a paid month');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM coach_payouts WHERE tenant_id = pg_temp.u(1) AND period_month = '2026-08' AND xmax::text <> '0'), 2,
  'and holds every payout of the month while it runs, so Mark paid waits for it');
SELECT is((SELECT count(*)::int FROM pg_locks WHERE pid = pg_backend_pid() AND locktype = 'advisory') > 0, TRUE, 'two payroll runs of one school take turns');

SELECT results_eq($$ SELECT action, old_value, new_value FROM audit_log WHERE tenant_id = pg_temp.u(1) AND new_value->>'effective_from' = '2026-12-12' ORDER BY action $$,
  $$ VALUES ('class_length_changed', '{"minutes":60}'::jsonb, '{"minutes":30,"effective_from":"2026-12-12","effective_to":"2026-12-19"}'::jsonb),
            ('rain_pay_changed', '{"rain_pays_coach":true}', '{"rain_pays_coach":false,"effective_from":"2026-12-12","effective_to":"2026-12-19"}') $$,
  'Change history keeps who changed what, and from when');

CREATE FUNCTION pg_temp.next_payroll(p_month TEXT) RETURNS TEXT AS $$
BEGIN
  PERFORM pg_temp.as_user(11);
  PERFORM public.generate_coach_payouts(pg_temp.u(1), p_month);
  UPDATE public.coach_payouts SET status = 'paid' WHERE tenant_id = pg_temp.u(1) AND period_month = p_month;
  RETURN (SELECT string_agg(coach || ' ' || paid, ', ' ORDER BY coach) FROM (
    SELECT right(p.full_name, 2) AS coach, sum(i.amount) AS paid
      FROM public.coach_payout_items i JOIN public.coach_payouts cp ON cp.id = i.payout_id
      JOIN public.coaches c ON c.id = cp.coach_id JOIN public.profiles p ON p.id = c.profile_id
     WHERE i.lesson_session_id = pg_temp.u(423) GROUP BY 1) x);
END $$ LANGUAGE plpgsql;
UPDATE coach_payouts SET status = 'paid' WHERE tenant_id = pg_temp.u(1);
SELECT pg_temp.as_user(11);
SELECT assign_session_coach(pg_temp.u(103), '2026-11-21', pg_temp.k(22));
SELECT is(pg_temp.next_payroll('2027-02'), '21 0.00, 22 60.00', 'a late lesson then given to a substitute is taken back from the usual coach and paid to the substitute');
DELETE FROM session_coaches WHERE lesson_session_id = pg_temp.u(423);
SELECT is(pg_temp.next_payroll('2027-03'), '21 60.00, 22 0.00', 'with the substitute removed, it is taken back from them too');
SELECT assign_session_coach(pg_temp.u(103), '2026-11-21', pg_temp.k(22));
SELECT is(pg_temp.next_payroll('2027-04'), '21 0.00, 22 60.00', 'and once more');
UPDATE attendance SET status = 'absent' WHERE lesson_session_id = pg_temp.u(423);
SELECT is(pg_temp.next_payroll('2027-05'), '21 0.00, 22 0.00', 'marked Absent, nobody keeps pay for it');
SELECT is(pg_temp.next_payroll('2027-06'), '21 0.00, 22 0.00', 'and nothing more is carried');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(12);
SELECT throws_ok($$ UPDATE classes SET start_time = '10:00', end_time = '09:00' WHERE id = pg_temp.u(102) $$, 'P0001',
  'a class must end after it starts', 'an old tab cannot save a class that ends before it starts');
SELECT throws_ok($$ UPDATE classes SET end_time = start_time WHERE id = pg_temp.u(102) $$, 'P0001', 'a class must end after it starts', 'nor one of no length');
RESET ROLE;
SELECT throws_ok($$ INSERT INTO class_lengths (class_id, minutes, effective_from) VALUES (pg_temp.u(102), 0, '2026-01-01') $$, '23514',
  'new row for relation "class_lengths" violates check constraint "class_lengths_minutes_check"', 'and no such length can be stored');

SELECT * FROM finish();
ROLLBACK;
