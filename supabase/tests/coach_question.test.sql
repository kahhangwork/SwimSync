BEGIN;
SELECT set_config('swimsync.now', '2027-01-20 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(51);
SELECT is(app_today(), '2027-01-20'::date, 'clock pinned');

CREATE FUNCTION pg_temp.u(p_n INT) RETURNS UUID AS $$ SELECT ('ce000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.k(p_n INT) RETURNS UUID AS $$ SELECT id FROM public.coaches WHERE profile_id = pg_temp.u(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.mkuser(p_n INT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', pg_temp.u(p_n), 'authenticated', 'authenticated', 'tap-presence-' || p_n || '@test.local',
    'x', app_now(), '{"provider":"email"}', p_meta, app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.as_user(p_n INT) RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text, true) $$ LANGUAGE sql;

INSERT INTO tenants (id, slug, display_name, join_code, rain_pays_coach) VALUES
  (pg_temp.u(1), 'tap-presence', 'TAP Presence', 'SWIM-PRS1', TRUE), (pg_temp.u(2), 'tap-presence-b', 'TAP Presence B', 'SWIM-PRS2', TRUE);
SELECT pg_temp.mkuser(11, jsonb_build_object('full_name', 'Owner', 'role', 'tenant_admin', 'tenant_id', pg_temp.u(1)));
SELECT pg_temp.mkuser(19, jsonb_build_object('full_name', 'Other Owner', 'role', 'tenant_admin', 'tenant_id', pg_temp.u(2)));
SELECT pg_temp.mkuser(n, jsonb_build_object('full_name', 'Coach ' || n, 'role', 'coach', 'tenant_id', pg_temp.u(1))) FROM unnest(ARRAY[21, 22]) n;
UPDATE tenants SET owner_profile_id = pg_temp.u(11) WHERE id = pg_temp.u(1);
UPDATE tenants SET owner_profile_id = pg_temp.u(19) WHERE id = pg_temp.u(2);
SELECT pg_temp.as_user(11);
CREATE FUNCTION pg_temp.grid(p_wages TEXT) RETURNS JSONB AS $$
  SELECT jsonb_build_object('operations', 'edit', 'profile', 'none', 'admins', 'none', 'pricing', 'none',
    'billing', 'none', 'packages', 'none', 'wages', p_wages, 'accounting', 'none') $$ LANGUAGE sql;
SELECT create_role('Q None', pg_temp.grid('none'));
SELECT create_role('Q View', pg_temp.grid('view'));
SELECT create_role('Q Edit', pg_temp.grid('edit'));
SELECT pg_temp.mkuser(n, jsonb_build_object('full_name', nm, 'role', 'tenant_admin', 'tenant_id', pg_temp.u(1),
  'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = pg_temp.u(1) AND name = nm)))
  FROM (VALUES (12, 'Q None'), (13, 'Q View'), (14, 'Q Edit')) v(n, nm);

INSERT INTO class_categories (tenant_id, name) VALUES (pg_temp.u(1), 'Presence Group');
INSERT INTO locations (tenant_id, name) VALUES (pg_temp.u(1), 'Presence Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.u(n), pg_temp.k(c), 'Presence ' || n, 'saturday', s::time, e::time, (SELECT id FROM locations WHERE name = 'Presence Pool'), 40,
       (SELECT id FROM class_categories WHERE name = 'Presence Group')
  FROM (VALUES (101, 21, '09:00', '10:00'), (102, 22, '11:00', '12:00')) v(n, c, s, e);
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from) SELECT pg_temp.k(n), 60, 60, '2026-01-01' FROM unnest(ARRAY[21, 22]) n;
INSERT INTO students (id, full_name, assignment_status, tenant_id) SELECT pg_temp.u(n), 'Presence Kid ' || n, 'assigned', pg_temp.u(1) FROM unnest(ARRAY[301, 302]) n;
INSERT INTO lesson_sessions (id, class_id, session_date) SELECT pg_temp.u(n), pg_temp.u(c), d::date
  FROM (VALUES (401, 101, '2026-12-26'), (402, 101, '2027-01-02'), (403, 101, '2027-01-09'), (404, 101, '2027-01-16'),
               (411, 102, '2027-01-02'), (412, 102, '2027-01-09'), (413, 102, '2027-01-16')) v(n, c, d);
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) SELECT pg_temp.u(n), pg_temp.u(k), s::attendance_status, pg_temp.u(21)
  FROM (VALUES (401, 301, 'cancelled_rain'), (402, 301, 'cancelled_rain'), (403, 301, 'absent'), (404, 301, 'absent'), (404, 302, 'present'),
               (411, 301, 'cancelled_coach'), (412, 301, 'absent'), (412, 302, 'cancelled_coach'), (413, 301, 'absent')) v(n, k, s);
INSERT INTO session_coaches (tenant_id, lesson_session_id, coach_id, assigned_by) VALUES (pg_temp.u(1), pg_temp.u(413), pg_temp.k(21), pg_temp.u(11));

CREATE FUNCTION pg_temp.n(p_id UUID) RETURNS TEXT AS $$ SELECT ltrim(right(p_id::text, 12), '0') $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.mine() RETURNS TEXT AS $$ SELECT string_agg(pg_temp.n(session_id) || CASE WHEN rained THEN ' rain' ELSE '' END, ', ') FROM public.my_presence_questions() $$ LANGUAGE sql STABLE;
CREATE FUNCTION pg_temp.month(p_month TEXT) RETURNS TEXT AS $$
  SELECT string_agg(pg_temp.n(session_id) || ' ' || right(coach_name, 2) || ' ' || COALESCE(was_there::text, '?'), ', ') FROM public.month_presence_questions(pg_temp.u(1), p_month) $$ LANGUAGE sql STABLE;
CREATE FUNCTION pg_temp.pays() RETURNS TEXT AS $$
  SELECT string_agg(pg_temp.n(id), ' ' ORDER BY id) FROM public.lesson_sessions WHERE class_id IN (pg_temp.u(101), pg_temp.u(102)) AND public.session_pays_coach(id) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.payout(p_n INT) RETURNS UUID AS $$ SELECT id FROM public.coach_payouts WHERE coach_id = pg_temp.k(p_n) AND period_month = '2027-01' $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.gross(p_n INT) RETURNS NUMERIC AS $$ SELECT gross_amount FROM public.coach_payouts WHERE id = pg_temp.payout(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.log() RETURNS TEXT AS $$
  SELECT string_agg(COALESCE(old_value ->> 'was_there', '-') || '>' || (new_value ->> 'was_there'), ' ' ORDER BY (old_value IS NOT NULL), new_value ->> 'was_there')
    FROM public.audit_log WHERE action = 'coach_presence_answered' AND tenant_id = pg_temp.u(1) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.seen(p_n INT) RETURNS TEXT AS $$
BEGIN
  PERFORM pg_temp.as_user(p_n);
  RETURN (SELECT count(*) FROM public.audit_log WHERE action = 'coach_presence_answered') || '/'
      || (public.history_table('{"search":"coach was there","searchField":"all","sort":{"key":"created_at","dir":"desc"},"filters":{},"offset":0,"limit":100}'::jsonb) ->> 'total');
END $$ LANGUAGE plpgsql;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;

SELECT is((SELECT value #>> '{}' FROM app_settings WHERE key = 'coach_question_from'), '2027-01-01', 'coaches are asked about lessons from 1 January 2027');
DELETE FROM app_settings WHERE key = 'coach_question_from';
SELECT is(pg_temp.pays(), '401 402 404', 'switched off, rain and absences pay as they always did');
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(21);
SELECT is(pg_temp.mine(), NULL, 'and nobody is asked');
SELECT throws_ok($$ SELECT answer_lesson_presence(pg_temp.u(402), TRUE) $$, 'LP001', 'this lesson does not need an answer any more. Reload the page', 'nor can anyone answer');
SELECT pg_temp.as_user(11);
SELECT is(pg_temp.month('2027-01'), NULL, 'and the pay page lists nothing');
RESET ROLE;

INSERT INTO app_settings (key, value) VALUES ('coach_question_from', to_jsonb('2027-01-01'::date));
SELECT is(pg_temp.pays(), '401 404', 'from the start date an unanswered lesson waits; an earlier rained-out one still pays');
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(13);
SELECT is(pg_temp.month('2027-01'), '402 21 ?, 403 21 ?, 412 22 ?, 413 21 ?', 'Wages view reads who still has to answer');
SELECT pg_temp.as_user(21);
SELECT is(pg_temp.mine(), '402 rain, 403, 413', 'a coach is asked about their own lessons and the one they covered');
SELECT pg_temp.as_user(22);
SELECT is(pg_temp.mine(), '412', 'not one that was covered, nor one the coach cancelled');
SELECT throws_ok($$ SELECT answer_lesson_presence(pg_temp.u(402), TRUE) $$, '42501', 'you cannot answer for this lesson', 'another coach cannot answer');
SELECT throws_ok($$ SELECT answer_lesson_presence(pg_temp.u(413), TRUE) $$, '42501', 'you cannot answer for this lesson', 'nor the coach who was covered');
SELECT throws_ok($$ SELECT * FROM month_presence_questions(pg_temp.u(1), '2027-01') $$, '42501', 'you cannot see coach pay', 'a coach cannot read everyone''s');
SELECT pg_temp.as_user(19);
SELECT throws_ok($$ SELECT answer_lesson_presence(pg_temp.u(402), TRUE) $$, '42501', 'you cannot answer for this lesson', 'another school''s owner cannot answer');
SELECT throws_ok($$ SELECT * FROM month_presence_questions(pg_temp.u(1), '2027-01') $$, '42501', 'you cannot see coach pay', 'nor read');
SELECT pg_temp.as_user(12);
SELECT throws_ok($$ SELECT answer_lesson_presence(pg_temp.u(402), TRUE) $$, '42501', 'you cannot answer for this lesson', 'an admin without Wages cannot answer');
SELECT throws_ok($$ SELECT * FROM month_presence_questions(pg_temp.u(1), '2027-01') $$, '42501', 'you cannot see coach pay', 'nor read');
SELECT pg_temp.as_user(13);
SELECT throws_ok($$ SELECT answer_lesson_presence(pg_temp.u(402), TRUE) $$, '42501', 'you cannot answer for this lesson', 'Wages view cannot answer');
SELECT throws_ok($$ SELECT * FROM lesson_presence $$, '42501', 'permission denied for table lesson_presence', 'the answers are read through the page only');

SELECT pg_temp.as_user(21);
SELECT throws_ok($$ SELECT answer_lesson_presence(pg_temp.u(402), NULL) $$, '23514', 'choose Yes or No', 'no answer is not an answer');
SELECT throws_ok($$ SELECT answer_lesson_presence(pg_temp.u(404), TRUE) $$, 'LP001', 'this lesson does not need an answer any more. Reload the page', 'a lesson a child came to is not asked about');
SELECT lives_ok($$ SELECT answer_lesson_presence(pg_temp.u(402), TRUE) $$, 'the coach was there in the rain');
SELECT is(pg_temp.mine(), '403, 413', 'which takes that question away');
SELECT lives_ok($$ SELECT answer_lesson_presence(pg_temp.u(402), TRUE) $$, 'pressing Yes again is fine');
SELECT throws_ok($$ SELECT answer_lesson_presence(pg_temp.u(402), FALSE) $$, 'LP002', 'this lesson is already answered. Ask the school to change it', 'but only the school can change it');
SELECT is(pg_temp.pays(), '401 402 404', 'Yes pays');

SELECT pg_temp.as_user(14);
SELECT is((SELECT count(*)::int FROM generate_coach_payouts(pg_temp.u(1), '2027-01')), 2, 'pay is worked out');
SELECT is(pg_temp.gross(21), 120.00, 'for the lesson taught and the one answered');
SELECT throws_ok($$ SELECT mark_payout_paid(pg_temp.payout(21), 120) $$, 'LP003', 'Say if the coach was there for 2 lessons first', 'it cannot be paid while lessons wait');
SELECT throws_ok($$ SELECT mark_payout_paid(pg_temp.payout(22), 0) $$, 'LP003', 'Say if the coach was there for 1 lesson first', 'nor can the other coach''s, for their own lesson only');
SELECT lives_ok($$ SELECT answer_lesson_presence(pg_temp.u(403), FALSE), answer_lesson_presence(pg_temp.u(413), FALSE) $$, 'the office answers No for both');
SELECT is(pg_temp.pays(), '401 402 404', 'No does not pay');
SELECT lives_ok($$ SELECT answer_lesson_presence(pg_temp.u(413), TRUE) $$, 'and may change its mind');
SELECT is(pg_temp.pays(), '401 402 404 413', 'which pays the coach who covered');
SELECT is(pg_temp.month('2027-01'), '412 22 ?, 402 21 true, 403 21 false, 413 21 true', 'the lesson still waiting is listed first');
SELECT is(pg_temp.log(), '->false ->false ->true false>true', 'each answer and change is in the history, a repeat is not');
RESET ROLE;
UPDATE coach_payouts SET generated_at = '2026-01-01' WHERE id = pg_temp.payout(21);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT mark_payout_paid(pg_temp.payout(21), 120) $$, 'LP004', 'An answer about a lesson changed after this pay was calculated. Calculate payroll again.', 'pay worked out before an answer changed cannot be paid');
RESET ROLE;
UPDATE lesson_presence SET answered_at = '2026-01-01';
SET LOCAL ROLE authenticated;
SELECT is((SELECT gross FROM generate_coach_payouts(pg_temp.u(1), '2027-01') WHERE coach_id = pg_temp.k(21)), 180.00, 'calculating again adds the lesson');
RESET ROLE;
SAVEPOINT earlier;
INSERT INTO lesson_presence (lesson_session_id, tenant_id, coach_id, was_there, answered_by, answered_at) VALUES (pg_temp.u(412), pg_temp.u(1), pg_temp.k(22), TRUE, pg_temp.u(11), '2099-01-01');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT mark_payout_paid(pg_temp.payout(21), 180) $$, 'a new answer about another coach''s lesson does not stop this coach''s pay');
RESET ROLE;
ROLLBACK TO earlier;
UPDATE app_settings SET value = to_jsonb('2026-12-01'::date) WHERE key = 'coach_question_from';
INSERT INTO lesson_presence (lesson_session_id, tenant_id, coach_id, was_there, answered_by) VALUES (pg_temp.u(401), pg_temp.u(1), pg_temp.k(21), TRUE, pg_temp.u(11));
UPDATE coach_payouts SET generated_at = '2026-01-02' WHERE id = pg_temp.payout(21);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT mark_payout_paid(pg_temp.payout(21), 180) $$, 'LP004', 'An answer about a lesson changed after this pay was calculated. Calculate payroll again.', 'an answer changed for an earlier month stops it too, because this pay corrects that month');
RESET ROLE;
ROLLBACK TO earlier;
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT mark_payout_paid(pg_temp.payout(21), 180) $$, 'and then it can be paid, though the other coach has not answered');
SELECT is((SELECT string_agg(pg_temp.seen(n), ' ' ORDER BY n) FROM unnest(ARRAY[11, 12, 13]) n), '4/4 0/0 4/4', 'only someone who may see coach pay sees the answers in the history');
RESET ROLE;

SAVEPOINT early;
SELECT set_config('swimsync.now', '2027-01-09 08:59+08', true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(22);
SELECT is(pg_temp.mine(), NULL, 'a lesson rained out ahead of time is not asked about before it starts');
SELECT throws_ok($$ SELECT answer_lesson_presence(pg_temp.u(412), TRUE) $$, 'LP005', 'this lesson has not started yet', 'nor can it be answered');
SELECT pg_temp.as_user(14);
SELECT is(pg_temp.month('2027-01'), '402 21 true', 'nor listed for the office');
SELECT lives_ok($$ SELECT mark_payout_paid(pg_temp.payout(22), 0) $$, 'nor does it hold up paying the coach');
SELECT pg_temp.as_user(22);
SELECT set_config('swimsync.now', '2027-01-09 11:00+08', true);
SELECT is(pg_temp.mine(), '412', 'it is asked from the start time');
RESET ROLE;
ROLLBACK TO early;

SAVEPOINT cover;
SELECT set_config('request.jwt.claims', '', true);
INSERT INTO session_coaches (tenant_id, lesson_session_id, coach_id, assigned_by) VALUES (pg_temp.u(1), pg_temp.u(402), pg_temp.k(22), pg_temp.u(11));
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(22);
SELECT is(pg_temp.mine(), '402 rain, 412', 'a coach who turns out to have covered is asked, whatever the first coach said');
RESET ROLE;
SELECT ok(NOT session_pays_coach(pg_temp.u(402)), 'and the first coach''s Yes does not pay them');
ROLLBACK TO cover;

INSERT INTO session_pay_overrides (lesson_session_id, pays_coach, set_by) VALUES (pg_temp.u(412), TRUE, pg_temp.u(11));
SELECT ok(session_pays_coach(pg_temp.u(412)), 'a lesson the office already decided pays without an answer');
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(22);
SELECT is(pg_temp.mine(), NULL, 'and is not asked about');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
