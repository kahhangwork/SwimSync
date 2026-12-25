BEGIN;
SELECT set_config('swimsync.now', '2027-01-05 08:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(61);
SELECT is(app_today(), '2027-01-05'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code, created_at, referral_enabled, referral_discount_type, referral_discount_value, referral_reward_expiry_days)
VALUES ('e7000000-0000-0000-0000-0000000000a0', 'ri-t', 'RI T', 'SWIM-RITT', app_now() - INTERVAL '200 days', true, 'amount', 20, 90);
CREATE FUNCTION pg_temp.mkuser(p_id uuid, p_email text, p_meta jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email, crypt('x', gen_salt('bf')), app_now(),
    '{"provider":"email"}', p_meta, app_now(), app_now(), '', '', '', '') $$;
SELECT pg_temp.mkuser(('e7100000-0000-0000-0000-0000000000' || k)::uuid, 'ri-' || k || '@test.local',
  jsonb_build_object('full_name', 'RI ' || k, 'role', 'tenant_admin', 'tenant_id', 'e7000000-0000-0000-0000-0000000000a0')) FROM unnest(ARRAY['a1', 'b1', 'b2', 'b3']) k;
SELECT pg_temp.mkuser('e7100000-0000-0000-0000-0000000000c1', 'ri-coach@test.local', '{"full_name":"RI Coach","role":"coach","tenant_id":"e7000000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser(('e7100000-0000-0000-0000-0000000000d' || n)::uuid, 'ri-parent' || n || '@test.local', jsonb_build_object('full_name', 'RI Parent ' || n, 'role', 'parent')) FROM generate_series(1, 3) n;
UPDATE tenants SET owner_profile_id = 'e7100000-0000-0000-0000-0000000000a1' WHERE id = 'e7000000-0000-0000-0000-0000000000a0';
INSERT INTO tenant_roles (id, tenant_id, name) VALUES
  ('e7200000-0000-0000-0000-000000000001', 'e7000000-0000-0000-0000-0000000000a0', 'RI Billing'),
  ('e7200000-0000-0000-0000-000000000002', 'e7000000-0000-0000-0000-0000000000a0', 'RI Packages'),
  ('e7200000-0000-0000-0000-000000000003', 'e7000000-0000-0000-0000-0000000000a0', 'RI Both');
INSERT INTO tenant_role_permissions (role_id, area, level) VALUES
  ('e7200000-0000-0000-0000-000000000001', 'billing', 'edit'), ('e7200000-0000-0000-0000-000000000002', 'packages', 'edit'),
  ('e7200000-0000-0000-0000-000000000003', 'billing', 'edit'), ('e7200000-0000-0000-0000-000000000003', 'packages', 'edit')
  ON CONFLICT (role_id, area) DO UPDATE SET level = EXCLUDED.level;
UPDATE profiles SET admin_role_id = ('e7200000-0000-0000-0000-00000000000' || right(id::text, 1))::uuid WHERE id::text LIKE 'e7100000-0000-0000-0000-0000000000b%';

CREATE TEMP TABLE ids (k text PRIMARY KEY, v uuid);
GRANT SELECT ON ids TO PUBLIC;
INSERT INTO ids SELECT 'P' || n, p.id FROM generate_series(1, 3) n JOIN profiles pr ON pr.email = 'ri-parent' || n || '@test.local' JOIN parents p ON p.profile_id = pr.id;
INSERT INTO ids SELECT 'coach', id FROM coaches WHERE profile_id = 'e7100000-0000-0000-0000-0000000000c1';
INSERT INTO ids VALUES ('kid', 'e7300000-0000-0000-0000-000000000001'), ('class', 'e7500000-0000-0000-0000-000000000001'), ('cat', 'e7400000-0000-0000-0000-000000000001'),
  ('friend', 'e7600000-0000-0000-0000-000000000001'), ('referral', 'e7600000-0000-0000-0000-000000000002');
CREATE FUNCTION pg_temp.id(p_k text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT v FROM ids WHERE k = p_k $$;
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT pg_temp.id('P' || n), 'e7000000-0000-0000-0000-0000000000a0' FROM generate_series(1, 3) n;
INSERT INTO class_categories (id, tenant_id, name) VALUES (pg_temp.id('cat'), 'e7000000-0000-0000-0000-0000000000a0', 'RI Group');
INSERT INTO locations (id, tenant_id, name) VALUES ('e7800000-0000-0000-0000-000000000001', 'e7000000-0000-0000-0000-0000000000a0', 'RI Pool');
INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
VALUES (pg_temp.id('class'), 'e7000000-0000-0000-0000-0000000000a0', pg_temp.id('coach'), 'RI Class', 'tuesday', '09:00', '09:45', 'e7800000-0000-0000-0000-000000000001', 35, pg_temp.id('cat'));
INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id) VALUES (pg_temp.id('kid'), 'RI Kid', 'assigned', true, 'e7000000-0000-0000-0000-0000000000a0');
INSERT INTO parent_students (parent_id, student_id) VALUES (pg_temp.id('P1'), pg_temp.id('kid'));
INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active) VALUES (pg_temp.id('kid'), pg_temp.id('class'), '2026-10-01 12:00+08', true);
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry)
VALUES ('e7900000-0000-0000-0000-000000000001', 'e7000000-0000-0000-0000-0000000000a0', 'RI Pack', pg_temp.id('cat'), 5, 30, 20, false);
INSERT INTO referrals (id, tenant_id, referrer_parent_id, referee_parent_id, code_used) VALUES (pg_temp.id('referral'), 'e7000000-0000-0000-0000-0000000000a0', pg_temp.id('P2'), pg_temp.id('P1'), 'REF-RI');
INSERT INTO referral_rewards (id, tenant_id, parent_id, kind, referral_id, earned_at)
VALUES (pg_temp.id('friend'), 'e7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), 'referee_first', pg_temp.id('referral'), '2026-10-01 12:00+08');

CREATE FUNCTION pg_temp.setting(p_type text, p_value numeric, p_on boolean DEFAULT true) RETURNS void LANGUAGE sql AS $$
  UPDATE tenants SET referral_invoice_enabled = p_on, referral_invoice_discount_type = p_type, referral_invoice_discount_value = p_value WHERE id = 'e7000000-0000-0000-0000-0000000000a0' $$;
CREATE FUNCTION pg_temp.bill(p_month text, p_lines text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_items jsonb := '[]'; l text; v_s uuid; d date; r record;
BEGIN
  FOR l IN SELECT unnest(string_to_array(p_lines, ' ')) LOOP
    d := (p_month || '-' || lpad((jsonb_array_length(v_items) * 7 + 1)::text, 2, '0'))::date;
    INSERT INTO lesson_sessions (class_id, session_date, start_time, end_time, off_schedule_reason) VALUES (pg_temp.id('class'), d, '09:00', '09:45', 'Extra lesson') RETURNING id INTO v_s;
    INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES (v_s, pg_temp.id('kid'), split_part(l, ':', 1)::attendance_status, 'e7100000-0000-0000-0000-0000000000c1');
    v_items := v_items || jsonb_build_object('student_id', pg_temp.id('kid'), 'lesson_session_id', v_s, 'attendance_status', split_part(l, ':', 1), 'amount', split_part(l, ':', 2)::numeric,
      'class_title', 'RI Class', 'session_date', d, 'student_name', 'RI Kid');
  END LOOP;
  SELECT * INTO r FROM create_invoice_with_items(pg_temp.id('P1'), 'e7000000-0000-0000-0000-0000000000a0', p_month, v_items);
  RETURN format('off %s credit %s debt %s pay %s', r.referral_discount, r.credit_applied, r.balance_adjustment, r.net_amount);
END $$;
CREATE FUNCTION pg_temp.inv(p_month text) RETURNS uuid LANGUAGE sql AS $$
  SELECT id FROM invoices WHERE tenant_id = 'e7000000-0000-0000-0000-0000000000a0' AND billing_month = p_month $$;
CREATE FUNCTION pg_temp.shares(p_month text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(referral_discount::text, ' ' ORDER BY session_date) || ' = ' || sum(referral_discount) FROM invoice_items WHERE invoice_id = pg_temp.inv(p_month) $$;
CREATE FUNCTION pg_temp.reward(p_id uuid DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
  SELECT status || COALESCE(' on ' || (SELECT billing_month FROM invoices WHERE id = used_invoice_id), '') FROM referral_rewards WHERE id = COALESCE(p_id, pg_temp.id('friend')) $$;
CREATE FUNCTION pg_temp.extra(p_n int, p_kind text, p_earned timestamptz, p_expires timestamptz DEFAULT NULL) RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO referral_rewards (id, tenant_id, parent_id, kind, earned_at, expires_at, referral_id)
  VALUES (('e7600000-0000-0000-0000-00000000001' || p_n)::uuid, 'e7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), p_kind, p_earned, p_expires,
          CASE WHEN p_kind <> 'manual' THEN pg_temp.id('referral') END) RETURNING id $$;
CREATE FUNCTION pg_temp.credits() RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE((SELECT string_agg(amount || ' ' || status, ', ' ORDER BY reference_number) FROM credit_notes WHERE parent_id = pg_temp.id('P1')), 'none') || ' / ' ||
         COALESCE((SELECT credit_balance FROM parent_tenant_balances WHERE parent_id = pg_temp.id('P1') AND tenant_id = 'e7000000-0000-0000-0000-0000000000a0'), 0) $$;
CREATE FUNCTION pg_temp.remark(p_month text, p_day int, p_status text) RETURNS void LANGUAGE sql AS $$
  UPDATE attendance SET status = p_status::attendance_status WHERE student_id = pg_temp.id('kid')
     AND lesson_session_id = (SELECT id FROM lesson_sessions WHERE class_id = pg_temp.id('class') AND session_date = (p_month || '-' || lpad(p_day::text, 2, '0'))::date) $$;
CREATE FUNCTION pg_temp.try(p_uid text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', 'e7100000-0000-0000-0000-0000000000' || p_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE p_sql;
    v := 'ok';
  EXCEPTION WHEN OTHERS THEN
    v := SQLSTATE;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v;
END $$;
CREATE FUNCTION pg_temp.confirm(p_month text) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.try('b1', format('SELECT confirm_invoice_paid(%L)', pg_temp.inv(p_month))) $$;
CREATE FUNCTION pg_temp.earned() RETURNS text LANGUAGE sql AS $$
  SELECT (SELECT status || COALESCE(' by ' || (SELECT billing_month FROM invoices WHERE id = converted_invoice_id), '') || COALESCE(' ' || void_reason, '') FROM referrals WHERE id = pg_temp.id('referral'))
         || ', rewards ' || (SELECT count(*) FROM referral_rewards WHERE parent_id = pg_temp.id('P2')) $$;
SAVEPOINT clean;

SELECT pg_temp.setting('amount', 50, false);
SELECT is(pg_temp.bill('2026-12', 'present:40 present:40 present:40') || ', ' || pg_temp.reward(), 'off 0.00 credit 0.00 debt 0.00 pay 120.00, available', 'switched off, the invoice is full price and the reward is kept');
SELECT is(pg_temp.confirm('2026-12') || ', ' || pg_temp.earned(), 'ok, pending, rewards 0', 'and paying it earns the referrer nothing');
ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 50);
UPDATE tenants SET referral_enabled = false WHERE id = 'e7000000-0000-0000-0000-0000000000a0';
SELECT is(pg_temp.bill('2026-12', 'present:40 present:40') || ', ' || pg_temp.reward(), 'off 0.00 credit 0.00 debt 0.00 pay 80.00, available', 'the whole programme off switches this off too');

ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 50);
SELECT is(pg_temp.bill('2026-12', 'present:40 present:40 present:40'), 'off 50.00 credit 0.00 debt 0.00 pay 70.00', 'S$50 comes off');
SELECT is(pg_temp.shares('2026-12'), '16.67 16.66 16.67 = 50.00', 'the shares add up to the cent');
SELECT is(pg_temp.reward(), 'used on 2026-12', 'the reward says which invoice used it');
SELECT is(pg_temp.bill('2026-11', 'present:40'), 'off 0.00 credit 0.00 debt 0.00 pay 40.00', 'a second invoice gets nothing: one discount in total');
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status) VALUES ('e7700000-0000-0000-0000-000000000001', 'e7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), 'e7900000-0000-0000-0000-000000000001', 'pending');
SELECT is((SELECT discount_amount FROM parent_packages WHERE id = 'e7700000-0000-0000-0000-000000000001'), 0.00, 'nor does a package bought later');

ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 120);
SELECT is(pg_temp.bill('2026-12', 'present:40 present:40 present:40') || ', ' || pg_temp.shares('2026-12'), 'off 120.00 credit 0.00 debt 0.00 pay 0.00, 40.00 40.00 40.00 = 120.00', 'exactly the invoice: nothing to pay');
ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 500);
SELECT is(pg_temp.bill('2026-12', 'present:40 present:35.55') || ', ' || pg_temp.shares('2026-12'), 'off 75.55 credit 0.00 debt 0.00 pay 0.00, 40.00 35.55 = 75.55', 'bigger than the invoice: S$0, and the rest is lost');
SELECT is((SELECT status::text FROM invoices WHERE id = pg_temp.inv('2026-12')) || ', ' || pg_temp.reward() || ', ' || pg_temp.earned(), 'paid, used on 2026-12, pending, rewards 0', 'a S$0 invoice earns the referrer nothing');
UPDATE invoices SET status = 'outstanding', paid_at = NULL WHERE id = pg_temp.inv('2026-12');
SELECT is(pg_temp.confirm('2026-12') || ', ' || pg_temp.earned(), 'ok, pending, rewards 0', 'even when the school confirms it by hand');
SELECT pg_temp.remark('2026-12', 1, 'cancelled_rain');
SELECT is(pg_temp.credits(), 'none / 0', 'a lesson the family paid nothing for gives no credit');
SELECT is(pg_temp.bill('2026-11', 'present:40') || ', ' || pg_temp.confirm('2026-11') || ', ' || pg_temp.earned(), 'off 0.00 credit 0.00 debt 0.00 pay 40.00, ok, converted by 2026-11, rewards 1', 'the first real payment earns it');

ROLLBACK TO clean;
SELECT pg_temp.setting('percent', 33.33);
SELECT is(pg_temp.bill('2026-12', 'present:35 present:35 present:35') || ', ' || pg_temp.shares('2026-12'), 'off 35.00 credit 0.00 debt 0.00 pay 70.00, 11.67 11.66 11.67 = 35.00', 'a percentage is of the lessons attended');
ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 0.02);
SELECT is(pg_temp.bill('2026-12', 'present:0.01 present:0.01 present:40') || ', ' || pg_temp.shares('2026-12'), 'off 0.02 credit 0.00 debt 0.00 pay 40.00, 0.00 0.00 0.02 = 0.02', 'no share is ever more than its lesson');

ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 50);
INSERT INTO absence_charge_terms (tenant_id, enabled, notice_hours, changed_at, changed_by) VALUES ('e7000000-0000-0000-0000-0000000000a0', true, 4, '2026-10-01 08:00+08', 'e7100000-0000-0000-0000-0000000000a1');
SAVEPOINT charging;
SELECT is(pg_temp.bill('2026-12', 'present:40 trial_paid:25 absent:40') || ', ' || pg_temp.shares('2026-12'), 'off 40.00 credit 0.00 debt 0.00 pay 65.00, 40.00 0.00 0.00 = 40.00', 'a paid trial and a charged miss stay full price');
SELECT pg_temp.remark('2026-12', 15, 'cancelled_rain');
SELECT is(pg_temp.credits(), '40.00 available / 40.00', 'a charged miss gives back its full price');
SELECT pg_temp.remark('2026-12', 1, 'absent');
SELECT is(pg_temp.credits() || ', ' || pg_temp.reward(), '40.00 available / 40.00, used on 2026-12', 'an attended lesson corrected to a charged miss moves no money');
ROLLBACK TO charging;
SELECT is(pg_temp.bill('2026-12', 'trial_paid:25 absent:40') || ', ' || pg_temp.reward(), 'off 0.00 credit 0.00 debt 0.00 pay 65.00, available', 'an invoice with no attended lesson leaves the discount for later');
SELECT is(pg_temp.confirm('2026-12') || ', ' || pg_temp.earned(), 'ok, pending, rewards 0', 'and paying it earns nothing');
SELECT is(pg_temp.bill('2027-01', 'present:60'), 'off 50.00 credit 0.00 debt 0.00 pay 10.00', 'the next invoice gets the discount');

ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 50);
SELECT pg_temp.bill('2026-12', 'present:40 present:40 present:40') IS NULL;
SELECT pg_temp.remark('2026-12', 1, 'cancelled_rain');
SELECT is(pg_temp.credits(), '23.33 available / 23.33', 'a credit gives back what the family paid for that lesson');
SELECT pg_temp.remark('2026-12', 1, 'present');
SELECT is(pg_temp.credits(), '23.33 reversed / 0.00', 'and taking it back takes back the same amount');
SELECT pg_temp.remark('2026-12', 1, 'cancelled_rain'), pg_temp.remark('2026-12', 8, 'cancelled_rain'), pg_temp.remark('2026-12', 15, 'cancelled_rain');
SELECT is(pg_temp.credits(), '23.33 available, 23.34 available, 23.33 available / 70.00', 'crediting every lesson gives back exactly what was paid');
SELECT is(pg_temp.bill('2027-01', 'present:90'), 'off 0.00 credit 70.00 debt 0.00 pay 20.00', 'which comes off the next invoice');

ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 50);
SELECT set_config('test.setup', pg_temp.bill('2026-10', 'present:90'), true) IS NULL;
UPDATE invoices SET referral_discount = 0 WHERE id = pg_temp.inv('2026-10');
UPDATE invoice_items SET referral_discount = 0 WHERE invoice_id = pg_temp.inv('2026-10');
UPDATE referral_rewards SET status = 'available', used_invoice_id = NULL WHERE id = pg_temp.id('friend');
SELECT pg_temp.remark('2026-10', 1, 'cancelled_rain');
INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance, debit_balance) VALUES (pg_temp.id('P1'), 'e7000000-0000-0000-0000-0000000000a0', 90, 10)
ON CONFLICT (parent_id, tenant_id) DO UPDATE SET credit_balance = 90, debit_balance = 10;
SELECT is(pg_temp.bill('2026-12', 'present:40 present:40 present:40'),
  'off 50.00 credit 80.00 debt 10.00 pay 0.00', 'the discount comes off first');
SELECT is((SELECT credit_balance FROM parent_tenant_balances WHERE parent_id = pg_temp.id('P1') AND tenant_id = 'e7000000-0000-0000-0000-0000000000a0'), 10.00, 'so no credit is wasted');

ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 10);
SELECT pg_temp.extra(1, 'manual', '2026-09-01 08:00+08');
SELECT is(pg_temp.bill('2026-11', 'present:40') || ', ' || pg_temp.reward('e7600000-0000-0000-0000-000000000011') || ', ' || pg_temp.reward(), 'off 10.00 credit 0.00 debt 0.00 pay 30.00, used on 2026-11, available', 'one reward an invoice, the oldest first');
SELECT is(pg_temp.bill('2026-12', 'present:40') || ', ' || pg_temp.reward(), 'off 10.00 credit 0.00 debt 0.00 pay 30.00, used on 2026-12', 'then the next one');

ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 10);
UPDATE referral_rewards SET status = 'void' WHERE id = pg_temp.id('friend');
SELECT pg_temp.extra(1, 'referrer', '2026-09-01 08:00+08');
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date, confirmed_at, carried_over_start, carried_over_lessons)
VALUES ('e7700000-0000-0000-0000-000000000002', 'e7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), 'e7900000-0000-0000-0000-000000000001', 'active', '2026-12-31', '2026-12-31 12:00+08', '2026-12-31', 2);
SAVEPOINT packed;
SELECT is(pg_temp.bill('2026-12', 'present:40') || ', ' || pg_temp.reward('e7600000-0000-0000-0000-000000000011'), 'off 0.00 credit 0.00 debt 0.00 pay 40.00, available', 'a referrer with package lessons left keeps theirs for the next package');
ROLLBACK TO packed;
UPDATE referral_rewards SET status = 'available' WHERE id = pg_temp.id('friend');
SELECT is(pg_temp.bill('2026-12', 'present:40') || ', ' || pg_temp.reward(), 'off 10.00 credit 0.00 debt 0.00 pay 30.00, used on 2026-12', 'a friend''s own discount does not wait');
ROLLBACK TO packed;
UPDATE parent_packages SET value_remaining = 0 WHERE id = 'e7700000-0000-0000-0000-000000000002';
SELECT is(pg_temp.bill('2026-12', 'present:40'), 'off 10.00 credit 0.00 debt 0.00 pay 30.00', 'a used up package holds nothing back');
ROLLBACK TO packed;
SELECT set_config('swimsync.now', '2027-09-05 08:00+08', true);
SELECT is(pg_temp.bill('2027-08', 'present:40'), 'off 10.00 credit 0.00 debt 0.00 pay 30.00', 'nor does one that has ended');

ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 10);
UPDATE tenants SET referral_discount_value = 5 WHERE id = 'e7000000-0000-0000-0000-0000000000a0';
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status) VALUES ('e7700000-0000-0000-0000-000000000003', 'e7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), 'e7900000-0000-0000-0000-000000000001', 'pending');
SELECT is(pg_temp.reward() || ', ' || pg_temp.bill('2026-12', 'present:40'), 'reserved, off 0.00 credit 0.00 debt 0.00 pay 40.00', 'a reward held by an unpaid package order stays with it');
UPDATE referral_rewards SET expires_at = '2027-06-01 08:00+08' WHERE id = pg_temp.id('friend');
SELECT is(pg_temp.bill('2026-11', 'present:40') || ', ' || pg_temp.reward(), 'off 0.00 credit 0.00 debt 0.00 pay 40.00, reserved', 'with or without an end date');

ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 10);
UPDATE referral_rewards SET status = 'void' WHERE id = pg_temp.id('friend');
SELECT pg_temp.extra(1, 'manual', '2026-09-01 08:00+08', '2026-12-30 23:59+08');
SAVEPOINT ends;
SELECT is(pg_temp.bill('2026-12', 'present:40'), 'off 0.00 credit 0.00 debt 0.00 pay 40.00', 'a reward that ended before the last day of the month does not count');
ROLLBACK TO ends;
UPDATE referral_rewards SET expires_at = '2026-12-31 10:00+08' WHERE id = 'e7600000-0000-0000-0000-000000000011';
SELECT is(pg_temp.bill('2026-12', 'present:40'), 'off 10.00 credit 0.00 debt 0.00 pay 30.00', 'one that was valid that day does, however late the invoice is made');
ROLLBACK TO ends;
UPDATE referral_rewards SET expires_at = '2027-01-02 10:00+08', status = 'expired' WHERE id = 'e7600000-0000-0000-0000-000000000011';
SELECT is(pg_temp.bill('2026-12', 'present:40'), 'off 10.00 credit 0.00 debt 0.00 pay 30.00', 'even if a cancelled order has since recorded it as ended');
SELECT is(pg_temp.bill('2027-01', 'present:40'), 'off 0.00 credit 0.00 debt 0.00 pay 40.00', 'and only once');
ROLLBACK TO ends;
UPDATE referral_rewards SET expires_at = NULL, earned_at = '2027-01-01 00:00+08' WHERE id = 'e7600000-0000-0000-0000-000000000011';
SELECT is(pg_temp.bill('2026-12', 'present:40'), 'off 0.00 credit 0.00 debt 0.00 pay 40.00', 'one earned after the month waits for the next invoice');
UPDATE referral_rewards SET earned_at = '2026-12-31 23:59+08' WHERE id = 'e7600000-0000-0000-0000-000000000011';
SELECT is(pg_temp.bill('2026-11', 'present:40') || ' / ' || pg_temp.bill('2027-01', 'present:40'), 'off 0.00 credit 0.00 debt 0.00 pay 40.00 / off 10.00 credit 0.00 debt 0.00 pay 30.00', 'which it then comes off');

ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 10);
SELECT pg_temp.bill('2026-12', 'present:40'), pg_temp.bill('2026-11', 'present:40') IS NULL;
UPDATE invoices SET paid_claimed_at = app_now() WHERE id = pg_temp.inv('2026-12');
SELECT is(pg_temp.earned(), 'pending, rewards 0', '"I''ve paid" earns nothing');
SELECT is(pg_temp.confirm('2026-12') || ', ' || pg_temp.earned(), 'ok, converted by 2026-12, rewards 1', 'the school confirming it does, with Billing edit only');
SELECT is((SELECT kind || ' ' || status || ' ' || (expires_at AT TIME ZONE 'Asia/Singapore')::date FROM referral_rewards WHERE parent_id = pg_temp.id('P2')), 'referrer available 2027-04-05', 'with the school''s usual end date');
SELECT is(pg_temp.confirm('2026-11') || ', ' || pg_temp.earned(), 'ok, converted by 2026-12, rewards 1', 'a second payment earns nothing more');
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date) VALUES ('e7700000-0000-0000-0000-000000000004', 'e7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), 'e7900000-0000-0000-0000-000000000001', 'active', '2027-01-05');
SELECT is(pg_temp.earned(), 'converted by 2026-12, rewards 1', 'nor does a package');
ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 10);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date) VALUES ('e7700000-0000-0000-0000-000000000004', 'e7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), 'e7900000-0000-0000-0000-000000000001', 'active', '2027-01-05');
SELECT is(pg_temp.earned() || ' ' || (SELECT converted_package_id = 'e7700000-0000-0000-0000-000000000004' FROM referrals WHERE id = pg_temp.id('referral')), 'converted, rewards 1 true', 'a package first still earns as it always did');
ROLLBACK TO clean;
UPDATE tenants SET referral_discount_type = 'percent', referral_discount_value = 100 WHERE id = 'e7000000-0000-0000-0000-0000000000a0';
SAVEPOINT free_pack;
SELECT pg_temp.setting('amount', 10);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date) VALUES ('e7700000-0000-0000-0000-000000000004', 'e7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), 'e7900000-0000-0000-0000-000000000001', 'active', '2027-01-05');
SELECT is((SELECT amount_payable FROM parent_packages WHERE id = 'e7700000-0000-0000-0000-000000000004') || ' ' || pg_temp.earned(), '0.00 pending, rewards 0', 'a package that cost nothing is not a first payment');
ROLLBACK TO free_pack;
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date) VALUES ('e7700000-0000-0000-0000-000000000004', 'e7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), 'e7900000-0000-0000-0000-000000000001', 'active', '2027-01-05');
SELECT is(pg_temp.earned(), 'converted, rewards 1', 'a school without invoice discounts keeps the rule it had');
ROLLBACK TO clean;
SELECT pg_temp.setting('amount', 10);
UPDATE parents SET postal_code = '123456' WHERE id IN (pg_temp.id('P1'), pg_temp.id('P2'));
SELECT pg_temp.bill('2026-12', 'present:40') IS NULL;
SELECT is(pg_temp.confirm('2026-12') || ', ' || pg_temp.earned(), 'ok, void same_household, rewards 0', 'two parents of one household earn nothing');

ROLLBACK TO clean;
SELECT is(ARRAY(SELECT pg_temp.try(who, $q$UPDATE tenants SET referral_invoice_enabled = true, referral_invoice_discount_type = 'amount', referral_invoice_discount_value = 10 WHERE id = 'e7000000-0000-0000-0000-0000000000a0'$q$)
  FROM unnest(ARRAY['b1', 'b2', 'b3', 'a1']) WITH ORDINALITY x(who, n) ORDER BY n), ARRAY['42501', '42501', 'ok', 'ok'], 'the setting needs both Billing edit and Packages edit');
SELECT is((SELECT referral_invoice_enabled FROM tenants WHERE id = 'e7000000-0000-0000-0000-0000000000a0'), true, 'and is then on');
SELECT is(ARRAY(SELECT pg_temp.try(who, format('UPDATE tenants SET %s WHERE id = %L', change, 'e7000000-0000-0000-0000-0000000000a0'))
  FROM unnest(ARRAY['b1', 'b2']) who, unnest(ARRAY['referral_invoice_enabled = false', 'referral_invoice_discount_type = ''percent''', 'referral_invoice_discount_value = 11']) change),
  array_fill('42501'::text, ARRAY[6]), 'for each part of it');
SELECT throws_ok($q$SELECT pg_temp.setting(NULL, NULL)$q$, '23514', 'new row for relation "tenants" violates check constraint "tenants_referral_invoice_enabled_check"', 'it cannot be on without an amount');
SELECT throws_ok($q$SELECT pg_temp.setting('percent', 101)$q$, '23514', 'new row for relation "tenants" violates check constraint "tenants_referral_invoice_value_check"', 'nor more than 100%');
SELECT pg_temp.bill('2026-12', 'present:40 present:40') IS NULL;
SELECT is(pg_temp.try('a1', format('UPDATE invoices SET referral_discount = 0 WHERE id = %L', pg_temp.inv('2026-12'))), '23514', 'nobody edits the discount on an invoice');
SELECT is(pg_temp.try('a1', format('SELECT discount_invoice(%L)', pg_temp.inv('2026-12'))), '42501', 'nor runs it again');
SELECT is((SELECT actor_id || ' ' || (old_value->>'enabled') || ' ' || (new_value->>'enabled') || ' ' || (new_value->>'value') FROM audit_log WHERE action = 'referral_invoice_discount_changed' AND actor_id = 'e7100000-0000-0000-0000-0000000000b3'), 'e7100000-0000-0000-0000-0000000000b3 false true 10.00', 'Change history shows who switched it on');
INSERT INTO billing_periods (tenant_id, billing_month) VALUES ('e7000000-0000-0000-0000-0000000000a0', '2026-12');
SELECT set_config('request.jwt.claims', '{"sub":"e7100000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
SELECT is((SELECT revenue_gross || ' - ' || revenue_referral_discount || ' = ' || revenue_invoiced FROM accounting_summary('e7000000-0000-0000-0000-0000000000a0', '2026-12')), '80.00 - 10.00 = 70.00', 'Accounting adds up');
SELECT * FROM finish();
ROLLBACK;
