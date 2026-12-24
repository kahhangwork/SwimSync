BEGIN;
SELECT set_config('swimsync.now', '2026-12-20 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(63);
SELECT is(app_today(), '2026-12-20'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('5c000000-0000-0000-0000-0000000000a0', 'tap-split', 'TAP Split', 'SWIM-SPL1'),
  ('5c000000-0000-0000-0000-0000000000b0', 'tap-split-b', 'TAP Split B', 'SWIM-SPL2');
CREATE FUNCTION pg_temp.u(p_n INT) RETURNS UUID AS $$ SELECT ('5c000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.mkuser(p_n INT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', pg_temp.u(p_n), 'authenticated', 'authenticated', 'tap-split-' || p_n || '@test.local',
    crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', p_meta, app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;
SELECT pg_temp.mkuser(1, '{"full_name":"Owner","role":"tenant_admin","tenant_id":"5c000000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser(9, '{"full_name":"Other Owner","role":"tenant_admin","tenant_id":"5c000000-0000-0000-0000-0000000000b0"}');
SELECT pg_temp.mkuser(n, jsonb_build_object('full_name', 'Coach ' || n, 'role', 'coach', 'tenant_id', '5c000000-0000-0000-0000-0000000000a0'))
  FROM unnest(ARRAY[11, 12, 13]) n;
SELECT pg_temp.mkuser(19, '{"full_name":"Other Coach","role":"coach","tenant_id":"5c000000-0000-0000-0000-0000000000b0"}');
SELECT pg_temp.mkuser(21, '{"full_name":"Parent","role":"parent"}');
UPDATE tenants SET owner_profile_id = pg_temp.u(1) WHERE id = '5c000000-0000-0000-0000-0000000000a0';

SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(1), 'role', 'authenticated')::text, true);
CREATE FUNCTION pg_temp.grid(p_ops TEXT, p_price TEXT) RETURNS JSONB AS $$
  SELECT jsonb_build_object('operations',p_ops,'profile','none','admins','none','pricing',p_price,
    'billing','none','packages','none','wages','none','accounting','none') $$ LANGUAGE sql;
SELECT create_role('S Pricing', pg_temp.grid('view', 'edit'));
SELECT create_role('S Ops', pg_temp.grid('edit', 'none'));
SELECT pg_temp.mkuser(2, jsonb_build_object('full_name', 'Pricing', 'role', 'tenant_admin', 'tenant_id', '5c000000-0000-0000-0000-0000000000a0',
  'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = '5c000000-0000-0000-0000-0000000000a0' AND name = 'S Pricing')));
SELECT pg_temp.mkuser(3, jsonb_build_object('full_name', 'Ops', 'role', 'tenant_admin', 'tenant_id', '5c000000-0000-0000-0000-0000000000a0',
  'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = '5c000000-0000-0000-0000-0000000000a0' AND name = 'S Ops')));
SELECT pg_temp.mkuser(4, jsonb_build_object('full_name', 'Desk', 'role', 'tenant_admin', 'tenant_id', '5c000000-0000-0000-0000-0000000000a0',
  'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = '5c000000-0000-0000-0000-0000000000a0' AND standard_key = 'front_desk')));

INSERT INTO class_categories (tenant_id, name) VALUES ('5c000000-0000-0000-0000-0000000000a0', 'Split Group');
INSERT INTO locations (tenant_id, name) VALUES ('5c000000-0000-0000-0000-0000000000a0', 'Split Pool');
CREATE FUNCTION pg_temp.k(p_n INT) RETURNS UUID AS $$ SELECT id FROM public.coaches WHERE profile_id = pg_temp.u(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.u(n), pg_temp.k(11), 'Split ' || n, 'saturday', '10:00', '11:00',
       (SELECT id FROM locations WHERE name = 'Split Pool'), p, (SELECT id FROM class_categories WHERE name = 'Split Group')
  FROM (VALUES (101, 0), (102, 30), (103, 30), (104, 0)) v(n, p);

CREATE FUNCTION pg_temp.as_user(p_n INT) RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text, true) $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.line(p_n INT) RETURNS TEXT AS $$
  SELECT string_agg(to_char(r.effective_from, 'MM-DD') || ' ' || r.price_per_lesson || ' ' || right(p.full_name, 2), ', ' ORDER BY r.effective_from)
    FROM public.class_rates r JOIN public.coaches c ON c.id = r.paid_coach_id JOIN public.profiles p ON p.id = c.profile_id
   WHERE r.class_id = pg_temp.u(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION pg_temp.u(INT), pg_temp.k(INT), pg_temp.as_user(INT), pg_temp.line(INT) TO authenticated;

INSERT INTO billing_periods (tenant_id, billing_month, invoices_issued) VALUES ('5c000000-0000-0000-0000-0000000000a0', '2026-11', 1);
SET LOCAL ROLE authenticated;

SELECT pg_temp.as_user(3);
SELECT is(set_class_coach(pg_temp.u(101), pg_temp.k(12), '2026-12-10', pg_temp.k(11)), NULL, 'a coach takes over from 10 Dec, with no later change to stop at');
SELECT is(pg_temp.line(101), '01-01 0.00 11, 12-10 0.00 12', 'the price is not touched by a coach change');
SELECT is((SELECT coach_id FROM classes WHERE id = pg_temp.u(101)), pg_temp.k(12), 'the class now shows its new coach');

RESET ROLE;
INSERT INTO coach_payouts (tenant_id, coach_id, period_month, status) VALUES ('5c000000-0000-0000-0000-0000000000a0', pg_temp.k(13), '2026-12', 'paid');
SET LOCAL ROLE authenticated;

SELECT pg_temp.as_user(2);
SELECT is(set_class_price(pg_temp.u(101), 30, '2026-12-05', 0), NULL,
  'a forgotten S$0 price is set although December pay is settled and the class changed coach');
SELECT is(pg_temp.line(101), '01-01 0.00 11, 12-05 30.00 11, 12-10 30.00 12',
  'both coaches'' lessons take the price, and each keeps their own lessons');
SELECT is((SELECT price_per_lesson FROM admin_tables.class_prices() WHERE class_id = pg_temp.u(101)), 30.00, 'the class shows the new price');
SELECT is(set_class_price(pg_temp.u(101), 40, '2026-12-20', 30), NULL, 'a price rise from today');
SELECT is(set_class_price(pg_temp.u(101), 35, '2026-12-05', 30), '2026-12-19'::date, 'fixing an earlier price stops the day before the next price change');
SELECT is(pg_temp.line(101), '01-01 0.00 11, 12-05 35.00 11, 12-10 35.00 12, 12-20 40.00 12', 'the price set from 20 Dec stays');
SELECT is(set_class_price(pg_temp.u(101), 35, '2026-12-05', 35), '2026-12-19'::date, 'saving the same price again changes nothing');
SELECT is(pg_temp.line(101), '01-01 0.00 11, 12-05 35.00 11, 12-10 35.00 12, 12-20 40.00 12', 'and adds no row');

SELECT throws_ok($$ SELECT set_class_price(pg_temp.u(101), 50, '2026-12-05', 0) $$, 'P0001',
  'someone has changed this price since you opened it: it is now S$35.00 on 05 Dec 2026. Check it and try again', 'a stale screen cannot overwrite another admin''s price');
SELECT throws_ok($$ SELECT set_class_price(pg_temp.u(102), 50, '2026-11-30', 30) $$, 'P0001',
  'invoices are closed up to Nov 2026, so a price can only start from 01 Dec 2026 or later', 'a closed month keeps its price');
SELECT lives_ok($$ SELECT set_class_price(pg_temp.u(102), 50, '2026-12-01', 30) $$, 'the first open day is allowed');
SELECT is(pg_temp.line(102), '01-01 30.00 11, 12-01 50.00 11', 'and the closed month is unchanged');
RESET ROLE;
INSERT INTO students (id, tenant_id, full_name) VALUES (pg_temp.u(301), '5c000000-0000-0000-0000-0000000000a0', 'Split Kid');
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES
  (pg_temp.u(401), pg_temp.u(103), '2026-12-05'), (pg_temp.u(402), pg_temp.u(104), '2026-12-05'), (pg_temp.u(403), pg_temp.u(103), '2026-12-12');
INSERT INTO invoices (id, tenant_id, parent_id, billing_month, gross_amount, net_amount)
SELECT pg_temp.u(501), '5c000000-0000-0000-0000-0000000000a0', p.id, '2026-12', 30, 30 FROM parents p WHERE p.profile_id = pg_temp.u(21);
INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
VALUES (pg_temp.u(501), pg_temp.u(301), pg_temp.u(401), 'present', 30, 'Split 103', '2026-12-05'),
       (pg_temp.u(501), pg_temp.u(301), pg_temp.u(402), 'present', 0, 'Split 104', '2026-12-05');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT set_class_price(pg_temp.u(103), 60, '2026-12-05', 30) $$, 'P0001',
  'lessons up to 05 Dec 2026 are already on invoices at S$30.00, so a new price can only start from 06 Dec 2026 or later',
  'one family''s invoice fixes the price of that lesson for every family');
SELECT lives_ok($$ SELECT set_class_price(pg_temp.u(103), 60, '2026-12-06', 30) $$, 'the day after the last invoiced lesson is allowed');
SELECT lives_ok($$ SELECT set_class_price(pg_temp.u(104), 30, '2026-12-05', 0) $$, 'a lesson invoiced at S$0 does not stop its class getting a price');
SELECT lives_ok($$ SELECT set_class_price(pg_temp.u(103), 70, '2026-12-08', 60) $$, 'a later price');
RESET ROLE;
INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
VALUES (pg_temp.u(501), pg_temp.u(301), pg_temp.u(403), 'present', 60, 'Split 103', '2026-12-12');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT set_class_price(pg_temp.u(104), 32, '2026-12-05', 30) $$, 'nor stop that price being corrected, since nobody was billed S$30');
SELECT lives_ok($$ SELECT set_class_price(pg_temp.u(104), 30, '2026-12-05', 32) $$, 'or put back');
SELECT lives_ok($$ SELECT set_class_price(pg_temp.u(104), 35, '2026-12-10', 30) $$, 'a class with no invoiced lesson since then');
RESET ROLE;
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES (pg_temp.u(404), pg_temp.u(102), '2026-12-19');
ALTER TABLE makeup_bookings DISABLE TRIGGER USER;
INSERT INTO makeup_bookings (tenant_id, student_id, class_id, session_date, home_class_id, category_id, booked_by)
SELECT tenant_id, pg_temp.u(301), id, '2026-12-19', pg_temp.u(104), category_id, pg_temp.u(1) FROM classes WHERE id = pg_temp.u(102);
ALTER TABLE makeup_bookings ENABLE TRIGGER USER;
INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
VALUES (pg_temp.u(501), pg_temp.u(301), pg_temp.u(404), 'present', 35, 'Split 102', '2026-12-19');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT set_class_price(pg_temp.u(104), 40, '2026-12-19', 35) $$, 'P0001',
  'lessons up to 19 Dec 2026 are already on invoices at S$35.00, so a new price can only start from 20 Dec 2026 or later',
  'a make-up in another class is billed at the home class''s price, so it counts');
RESET ROLE;
SAVEPOINT joined;
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at) VALUES (pg_temp.u(301), pg_temp.u(102), true, '2026-12-19 23:00+08');
UPDATE invoice_items SET amount = 50 WHERE lesson_session_id = pg_temp.u(404);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT set_class_price(pg_temp.u(102), 55, '2026-12-19', 50) $$, 'P0001',
  'lessons up to 19 Dec 2026 are already on invoices at S$50.00, so a new price can only start from 20 Dec 2026 or later',
  'a make-up child who joined the visited class by that day was billed at its price, so it counts there');
SELECT lives_ok($$ SELECT set_class_price(pg_temp.u(104), 40, '2026-12-19', 35) $$, 'and no longer at the home class');
RESET ROLE;
ROLLBACK TO joined;
UPDATE invoice_items SET amount = 50 WHERE lesson_session_id = pg_temp.u(404);
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at) VALUES (pg_temp.u(301), pg_temp.u(102), true, '2026-12-20 00:30+08');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT set_class_price(pg_temp.u(102), 55, '2026-12-19', 50) $$, 'joining the day after leaves the guest at the home price');
RESET ROLE;
ROLLBACK TO joined;
UPDATE invoice_items SET amount = 50, attendance_status = 'trial_paid' WHERE lesson_session_id = pg_temp.u(404);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT set_class_price(pg_temp.u(102), 55, '2026-12-19', 50) $$, 'P0001',
  'lessons up to 19 Dec 2026 are already on invoices at S$50.00, so a new price can only start from 20 Dec 2026 or later',
  'a paid trial is never billed at a home class''s price');
RESET ROLE;
ROLLBACK TO joined;
SET LOCAL ROLE authenticated;
SELECT is(set_class_price(pg_temp.u(103), 65, '2026-12-06', 60), '2026-12-07'::date, 'a lesson billed after the next price change does not lock the days before it');
SELECT throws_ok($$ SELECT set_class_price(pg_temp.u(102), 60, '2026-12-21', 50) $$, 'P0001',
  'a price can start today or earlier, not in the future', 'tomorrow is refused');
SELECT throws_ok(format('SELECT set_class_price(pg_temp.u(102), %L, %L, 50)', p, '2026-12-05'), 'P0001',
  'a class price must be more than S$0, in dollars and cents', 'refused as a price: ' || coalesce(p, 'nothing'))
  FROM unnest(ARRAY['0', '-1', '30.555', 'NaN', NULL]) WITH ORDINALITY t(p, o) ORDER BY o;
SELECT throws_ok($$ SELECT set_class_coach(pg_temp.u(102), pg_temp.k(12), '2026-12-05', pg_temp.k(11)) $$, '42501',
  'your role cannot change this class''s coach', 'Pricing access alone cannot move a coach');

SELECT pg_temp.as_user(3);
SELECT throws_ok($$ SELECT set_class_price(pg_temp.u(102), 60, '2026-12-05', 50) $$, '42501',
  'your role cannot set this class''s price', 'Operations access alone cannot set a price');
SELECT throws_ok($$ SELECT set_class_coach(pg_temp.u(102), pg_temp.k(12), '2026-12-05', pg_temp.k(11)) $$, 'P0001',
  'coach pay is settled up to Dec 2026, so a new coach can only start from 01 Jan 2027 or later', 'a settled pay month keeps its coach');

RESET ROLE;
UPDATE coach_payouts SET period_month = '2026-10' WHERE tenant_id = '5c000000-0000-0000-0000-0000000000a0';
INSERT INTO class_shadow_coaches (class_id, coach_id, effective_from, effective_to)
VALUES (pg_temp.u(102), pg_temp.k(13), '2026-12-01', '2026-12-08');
UPDATE coaches SET disabled_at = app_now() WHERE id = pg_temp.k(12);
SET LOCAL ROLE authenticated;
RESET ROLE;
INSERT INTO coach_payouts (tenant_id, coach_id, period_month, status) VALUES
  ('5c000000-0000-0000-0000-0000000000a0', pg_temp.k(11), '2026-12', 'draft'),
  ('5c000000-0000-0000-0000-0000000000a0', pg_temp.k(13), '2026-11', 'draft'),
  ('5c000000-0000-0000-0000-0000000000a0', pg_temp.k(12), '2026-12', 'draft');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT set_class_coach(pg_temp.u(103), pg_temp.k(13), '2026-11-14', pg_temp.k(11)) $$,
  'a closed invoice month does not lock the coach, because invoices do not name one');
RESET ROLE;
SELECT is((SELECT string_agg(right(p.full_name, 2) || ' ' || cp.period_month || ' ' || cp.status, ', ' ORDER BY cp.period_month)
             FROM coach_payouts cp JOIN coaches c ON c.id = cp.coach_id JOIN profiles p ON p.id = c.profile_id
            WHERE cp.tenant_id = '5c000000-0000-0000-0000-0000000000a0'),
  '13 2026-10 paid, 12 2026-12 draft', 'pay worked out for either coach but not paid is cleared, so it must be calculated again; paid pay and other coaches stay');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT set_class_coach(pg_temp.u(102), pg_temp.k(12), '2026-12-05', pg_temp.k(11)) $$, 'P0001',
  'that coach''s account is disabled, so they cannot take over the class', 'a disabled coach cannot take a class over');
SELECT throws_ok($$ SELECT set_class_coach(pg_temp.u(102), pg_temp.k(13), '2026-12-05', pg_temp.k(11)) $$, 'P0001',
  'that coach shadows this class on or after 05 Dec 2026. End their shadowing before that date first', 'nobody is main coach and shadow on one day');
SELECT lives_ok($$ SELECT set_class_coach(pg_temp.u(102), pg_temp.k(13), '2026-12-09', pg_temp.k(11)) $$, 'the day after their shadowing ends is fine');
SELECT throws_ok($$ SELECT set_class_coach(pg_temp.u(102), pg_temp.k(12), '2026-12-21', pg_temp.k(13)) $$, 'P0001',
  'a coach can start today or earlier, not in the future', 'a handover cannot be dated tomorrow');
RESET ROLE;
INSERT INTO class_shadow_coaches (class_id, coach_id, effective_from, effective_to) VALUES (pg_temp.u(102), pg_temp.k(12), '2026-12-15', '2026-12-20');
SET LOCAL ROLE authenticated;
SELECT is(set_class_coach(pg_temp.u(102), pg_temp.k(12), '2026-12-02', pg_temp.k(11)), '2026-12-08'::date,
  'a disabled coach, now a shadow from later on, can be named for past lessons up to the next change of coach');
SELECT is(pg_temp.line(102), '01-01 30.00 11, 12-01 50.00 11, 12-02 50.00 12, 12-09 50.00 13', 'and prices stay as they were');
SELECT is((SELECT coach_id FROM classes WHERE id = pg_temp.u(102)), pg_temp.k(13), 'a past change leaves today''s coach in place');
SELECT throws_ok($$ SELECT set_class_coach(pg_temp.u(102), pg_temp.k(11), '2026-12-10', pg_temp.k(11)) $$, 'P0001',
  'someone has changed this class''s coach since you opened it. Check it and try again', 'a stale screen cannot undo another admin''s handover');
SELECT throws_ok($$ SELECT set_class_coach(pg_temp.u(102), pg_temp.k(19), '2026-12-10', pg_temp.k(13)) $$, 'P0001',
  'that coach does not belong to this business', 'another school''s coach is refused');

RESET ROLE;
INSERT INTO coach_payouts (tenant_id, coach_id, period_month, status)
SELECT '5c000000-0000-0000-0000-0000000000a0', pg_temp.k(11), m, 'draft' FROM unnest(ARRAY['2026-11', '2026-12']) m ON CONFLICT DO NOTHING;
SET LOCAL ROLE authenticated;
SELECT is(set_class_coach(pg_temp.u(103), pg_temp.k(13), '2026-11-01', pg_temp.k(11)), '2026-11-13'::date, 'an earlier handover stops at the next one');
RESET ROLE;
SELECT is((SELECT string_agg(period_month, ', ') FROM coach_payouts WHERE coach_id = pg_temp.k(11)), '2026-12', 'and clears only the months it changed');
SET LOCAL ROLE authenticated;

RESET ROLE;
UPDATE classes SET coach_id = pg_temp.k(11) WHERE id = pg_temp.u(103);
SET LOCAL ROLE authenticated;
SELECT is(set_class_coach(pg_temp.u(103), pg_temp.k(13), '2026-12-20', pg_temp.k(13)), NULL, 'saving the coach already in force');
SELECT is((SELECT coach_id FROM classes WHERE id = pg_temp.u(103)), pg_temp.k(13), 'puts right a class that showed someone else');
SELECT is(history_table('{"search":"","searchField":"all","filters":{},"sort":{"key":"created_at","dir":"asc"},"offset":0,"limit":100}')::text ~ 'class_price_changed', TRUE,
  'Change history lists a price change for someone without Pricing');
SELECT is(history_table('{"search":"","searchField":"all","filters":{},"sort":{"key":"created_at","dir":"asc"},"offset":0,"limit":100}')::text ~ 'price_per_lesson', FALSE,
  'but not the price');
SELECT pg_temp.as_user(21);
SELECT throws_ok($$ SELECT set_class_price(pg_temp.u(103), 1, '2026-12-20', 70) $$, '42501',
  'your role cannot set this class''s price', 'a parent can set no price');
SELECT pg_temp.as_user(9);
SELECT throws_ok($$ SELECT set_class_price(pg_temp.u(102), 60, '2026-12-10', 50) $$, '42501',
  'your role cannot set this class''s price', 'another school''s owner cannot set the price');
SELECT throws_ok($$ SELECT set_class_coach(pg_temp.u(102), pg_temp.k(19), '2026-12-10', pg_temp.k(13)) $$, '42501',
  'your role cannot change this class''s coach', 'nor the coach');

RESET ROLE;
UPDATE profiles SET role = 'platform_admin', tenant_id = NULL WHERE id = pg_temp.u(9);
SET LOCAL ROLE authenticated;
SELECT is(is_platform_admin(), TRUE, 'fixture: a platform admin');
SELECT lives_ok($$ SELECT set_class_price(pg_temp.u(103), 75, '2026-12-20', 70) $$, 'who can set a price');
SELECT lives_ok($$ SELECT set_class_coach(pg_temp.u(103), pg_temp.k(11), '2026-12-20', pg_temp.k(13)) $$, 'and a coach');
RESET ROLE;
SELECT results_eq($$ SELECT action, old_value, new_value - 'effective_from' - 'effective_to' FROM audit_log
    WHERE entity_id = pg_temp.u(101) ORDER BY action, (new_value->>'price_per_lesson')::numeric $$,
  $$ VALUES ('class_coach_changed', jsonb_build_object('coach_id', pg_temp.k(11)), jsonb_build_object('coach_id', pg_temp.k(12))),
            ('class_price_changed', '{"price_per_lesson":0.00}', '{"price_per_lesson":30}'),
            ('class_price_changed', '{"price_per_lesson":30.00}', '{"price_per_lesson":35}'),
            ('class_price_changed', '{"price_per_lesson":30.00}', '{"price_per_lesson":40}') $$,
  'Change history keeps each change as one before and after, a price and a coach never in one row');
SELECT is(has_function_privilege('anon', 'set_class_price(uuid,numeric,date,numeric,date)', 'EXECUTE')
       OR has_function_privilege('anon', 'set_class_coach(uuid,uuid,date,uuid,date)', 'EXECUTE'), FALSE, 'nobody signed out can call either');

SELECT * FROM finish();
ROLLBACK;
