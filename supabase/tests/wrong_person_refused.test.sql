BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(179);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('99999999-0000-0000-0000-0000000000f0', 'tap-wp-a', 'TAP Wrong Person A', 'SWIM-WP01'),
  ('99999999-0000-0000-0000-0000000000f9', 'tap-wp-b', 'TAP Wrong Person B', 'SWIM-WP02');

CREATE FUNCTION pg_temp.mkuser(p_id UUID, p_name TEXT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
    updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated',
    'tap-wp-' || p_name || '@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
    p_meta || jsonb_build_object('full_name', 'WP ' || p_name), app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;

SELECT pg_temp.mkuser('f0000000-0000-0000-0000-0000000000a1', 'owner',
  '{"role":"tenant_admin","tenant_id":"99999999-0000-0000-0000-0000000000f0"}');
SELECT pg_temp.mkuser('f0000000-0000-0000-0000-0000000000a9', 'other-school',
  '{"role":"tenant_admin","tenant_id":"99999999-0000-0000-0000-0000000000f9"}');
SELECT pg_temp.mkuser('f0000000-0000-0000-0000-0000000000c1', 'coach',
  '{"role":"coach","tenant_id":"99999999-0000-0000-0000-0000000000f0"}');
SELECT pg_temp.mkuser('f0000000-0000-0000-0000-0000000000c2', 'coach-two',
  '{"role":"coach","tenant_id":"99999999-0000-0000-0000-0000000000f0"}');
SELECT pg_temp.mkuser('f0000000-0000-0000-0000-0000000000b1', 'parent', '{"role":"parent"}');

SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
SELECT create_role('WP Viewer', '{"operations":"view","profile":"none","admins":"none","pricing":"none","billing":"view","packages":"view","wages":"none","accounting":"none"}');
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.mkuser('f0000000-0000-0000-0000-0000000000d1', 'viewer',
  jsonb_build_object('role', 'tenant_admin', 'tenant_id', '99999999-0000-0000-0000-0000000000f0',
    'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = '99999999-0000-0000-0000-0000000000f0' AND name = 'WP Viewer')));

CREATE FUNCTION pg_temp.coach(p_profile UUID) RETURNS UUID AS $$ SELECT id FROM coaches WHERE profile_id = p_profile $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.parent() RETURNS UUID AS $$ SELECT id FROM parents WHERE profile_id = 'f0000000-0000-0000-0000-0000000000b1' $$ LANGUAGE sql;

INSERT INTO class_categories (id, tenant_id, name) VALUES ('f0600000-0000-0000-0000-000000000001', '99999999-0000-0000-0000-0000000000f0', 'WP Group');
INSERT INTO locations (id, tenant_id, name) VALUES ('f0700000-0000-0000-0000-000000000001', '99999999-0000-0000-0000-0000000000f0', 'WP Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id) VALUES
  ('f0100000-0000-0000-0000-000000000001', pg_temp.coach('f0000000-0000-0000-0000-0000000000c1'), 'WP Tuesday', 'tuesday', '10:00', '11:00', 'f0700000-0000-0000-0000-000000000001', 30, 'f0600000-0000-0000-0000-000000000001'),
  ('f0100000-0000-0000-0000-000000000002', pg_temp.coach('f0000000-0000-0000-0000-0000000000c1'), 'WP Friday', 'friday', '10:00', '11:00', 'f0700000-0000-0000-0000-000000000001', 30, 'f0600000-0000-0000-0000-000000000001');
INSERT INTO students (id, full_name, gender, assignment_status, tenant_id) VALUES
  ('f0200000-0000-0000-0000-000000000001', 'WP Kid', 'female', 'assigned', '99999999-0000-0000-0000-0000000000f0'),
  ('f0200000-0000-0000-0000-000000000002', 'WP New Kid', 'male', 'unassigned', '99999999-0000-0000-0000-0000000000f0');
INSERT INTO parent_students (parent_id, student_id) VALUES (pg_temp.parent(), 'f0200000-0000-0000-0000-000000000001');
INSERT INTO parent_tenants (id, parent_id, tenant_id) VALUES ('f0800000-0000-0000-0000-000000000001', pg_temp.parent(), '99999999-0000-0000-0000-0000000000f0')
  ON CONFLICT (parent_id, tenant_id) DO UPDATE SET id = EXCLUDED.id;
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
VALUES ('f0200000-0000-0000-0000-000000000001', 'f0100000-0000-0000-0000-000000000001', TRUE, '2026-09-01');
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES ('f0300000-0000-0000-0000-000000000001', 'f0100000-0000-0000-0000-000000000001', '2026-09-08');
INSERT INTO invoices (id, tenant_id, parent_id, billing_month, gross_amount, net_amount, status)
VALUES ('f0400000-0000-0000-0000-000000000001', '99999999-0000-0000-0000-0000000000f0', pg_temp.parent(), '2026-08', 30, 30, 'outstanding');
INSERT INTO coach_payouts (id, tenant_id, coach_id, period_month, gross_amount)
VALUES ('f0400000-0000-0000-0000-000000000002', '99999999-0000-0000-0000-0000000000f0', pg_temp.coach('f0000000-0000-0000-0000-0000000000c1'), '2026-08', 100);
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks)
VALUES ('f0500000-0000-0000-0000-000000000001', '99999999-0000-0000-0000-0000000000f0', 'WP Five', 'f0600000-0000-0000-0000-000000000001', 5, 20, 10);
INSERT INTO parent_packages (id, parent_id, product_id, status, confirmed_at)
VALUES ('f0500000-0000-0000-0000-000000000002', pg_temp.parent(), 'f0500000-0000-0000-0000-000000000001', 'active', app_now());
INSERT INTO package_refunds (id, tenant_id, parent_package_id, amount, refunded_on, recorded_by)
VALUES ('f0500000-0000-0000-0000-000000000003', '99999999-0000-0000-0000-0000000000f0', 'f0500000-0000-0000-0000-000000000002', 10, '2026-09-14', 'f0000000-0000-0000-0000-0000000000a1');
INSERT INTO referral_rewards (id, tenant_id, parent_id, kind, status)
VALUES ('f0500000-0000-0000-0000-000000000004', '99999999-0000-0000-0000-0000000000f0', pg_temp.parent(), 'manual', 'available');
INSERT INTO trial_bookings (id, tenant_id, class_id, category_id, student_id, session_date, booked_by)
VALUES ('f0900000-0000-0000-0000-000000000001', '99999999-0000-0000-0000-0000000000f0', 'f0100000-0000-0000-0000-000000000002', 'f0600000-0000-0000-0000-000000000001', 'f0200000-0000-0000-0000-000000000002', '2026-09-18', 'f0000000-0000-0000-0000-0000000000a1');
INSERT INTO makeup_bookings (id, tenant_id, class_id, category_id, home_class_id, student_id, session_date, booked_by)
VALUES ('f0900000-0000-0000-0000-000000000002', '99999999-0000-0000-0000-0000000000f0', 'f0100000-0000-0000-0000-000000000002', 'f0600000-0000-0000-0000-000000000001', 'f0100000-0000-0000-0000-000000000001', 'f0200000-0000-0000-0000-000000000001', '2026-09-18', 'f0000000-0000-0000-0000-0000000000a1');
INSERT INTO student_claims (id, tenant_id, parent_id, student_id, claimed_name, certainty, match_reason)
VALUES ('f0900000-0000-0000-0000-000000000003', '99999999-0000-0000-0000-0000000000f0', pg_temp.parent(), 'f0200000-0000-0000-0000-000000000002', 'WP New Kid', 'unsure', 'same name');
INSERT INTO student_settlements (id, tenant_id, student_id, settled_through, kind, amount, recorded_by)
VALUES ('f0900000-0000-0000-0000-000000000004', '99999999-0000-0000-0000-0000000000f0', 'f0200000-0000-0000-0000-000000000001', '2026-08-01', 'paid_outside', 30, 'f0000000-0000-0000-0000-0000000000a1');

CREATE TEMP TABLE wp_coach AS SELECT pg_temp.coach('f0000000-0000-0000-0000-0000000000c2') AS id;
CREATE TEMP TABLE wp_parent AS SELECT pg_temp.parent() AS id;
CREATE TEMP TABLE wp_role AS SELECT id FROM tenant_roles WHERE tenant_id = '99999999-0000-0000-0000-0000000000f0' AND name = 'WP Viewer';
CREATE TEMP TABLE wp_calls (fn TEXT, args TEXT, refusal TEXT, other_school TEXT);
INSERT INTO wp_calls VALUES
  ('confirm_invoice_paid', $q$'f0400000-0000-0000-0000-000000000001'$q$, $q$not allowed to confirm this invoice$q$, $q$not allowed to confirm this invoice$q$),
  ('generate_coach_payouts', $q$'99999999-0000-0000-0000-0000000000f0', '2026-09'$q$, $q$not permitted to run payroll for this business$q$, $q$not permitted to run payroll for this business$q$),
  ('mark_payout_paid', $q$'f0400000-0000-0000-0000-000000000002'$q$, $q$not permitted to mark this payout paid$q$, $q$not permitted to mark this payout paid$q$),
  ('write_off_parent_balance', $q$(SELECT id FROM wp_parent), '99999999-0000-0000-0000-0000000000f0', 'x'$q$, $q$only this business's admin may write off a balance$q$, $q$only this business's admin may write off a balance$q$),
  ('reverse_package_refund', $q$'f0500000-0000-0000-0000-000000000003'$q$, $q$Your role cannot reverse refunds for this business.$q$, $q$Your role cannot reverse refunds for this business.$q$),
  ('extend_package_to', $q$'f0500000-0000-0000-0000-000000000002', '2026-11-24', '2026-12-01', 'x'$q$, $q$Not authorized to extend this package.$q$, $q$Not authorized to extend this package.$q$),
  ('preview_package_price', $q$(SELECT id FROM wp_parent), 'f0500000-0000-0000-0000-000000000001'$q$, $q$Not authorized to preview a package price for this business.$q$, $q$Not authorized to preview a package price for this business.$q$),
  ('void_referral_reward', $q$'f0500000-0000-0000-0000-000000000004', 'x'$q$, $q$Not authorized to void this reward.$q$, $q$Not authorized to void this reward.$q$),
  ('set_referral_code_disabled', $q$'f0800000-0000-0000-0000-000000000001', true$q$, $q$Not authorized.$q$, $q$Not authorized.$q$),
  ('set_class_terms', $q$'f0100000-0000-0000-0000-000000000001', 'WP Renamed', 'tuesday', '10:00', '11:00', 'WP Pool', 30, (SELECT id FROM wp_coach)$q$, $q$not permitted to edit this class$q$, $q$not permitted to edit this class$q$),
  ('cancel_lesson', $q$'f0100000-0000-0000-0000-000000000001', '2026-09-22', 'x'$q$, $q$only this business's admin may cancel a lesson$q$, $q$only this business's admin may cancel a lesson$q$),
  ('restore_lesson', $q$'f0100000-0000-0000-0000-000000000001', '2026-09-22'$q$, $q$only this business's admin may restore a lesson$q$, $q$only this business's admin may restore a lesson$q$),
  ('mark_day_holiday', $q$'99999999-0000-0000-0000-0000000000f0', '2026-09-22'$q$, $q$Not authorized to void a day for this business.$q$, $q$Not authorized to void a day for this business.$q$),
  ('unmark_day_holiday', $q$'99999999-0000-0000-0000-0000000000f0', '2026-09-22'$q$, $q$Not authorized to un-void a day for this business.$q$, $q$Not authorized to un-void a day for this business.$q$),
  ('book_trial', $q$'f0100000-0000-0000-0000-000000000001', '2026-09-22', 'f0200000-0000-0000-0000-000000000002'$q$, $q$only this business's admin may book a trial$q$, $q$only this business's admin may book a trial$q$),
  ('cancel_trial_booking', $q$'f0900000-0000-0000-0000-000000000001'$q$, $q$only this business's admin may cancel a trial$q$, $q$only this business's admin may cancel a trial$q$),
  ('cancel_makeup_booking', $q$'f0900000-0000-0000-0000-000000000002'$q$, $q$only this business's admin may cancel a make-up$q$, $q$only this business's admin may cancel a make-up$q$),
  ('add_unclaimed_student', $q$'f0100000-0000-0000-0000-000000000001', 'WP Trial Kid', 'trial', '2026-09-22', p_gender => 'female'$q$, $q$only this business's admin may book a trial$q$, $q$only this business's admin may book a trial$q$),
  ('approve_student_claim', $q$'f0900000-0000-0000-0000-000000000003'$q$, $q$only this business's admin may decide a claim$q$, $q$only this business's admin may decide a claim$q$),
  ('decline_student_claim', $q$'f0900000-0000-0000-0000-000000000003'$q$, $q$only this business's admin may decide a claim$q$, $q$only this business's admin may decide a claim$q$),
  ('undo_student_claim', $q$'f0900000-0000-0000-0000-000000000003'$q$, $q$only this business's admin may undo a claim$q$, $q$only this business's admin may undo a claim$q$),
  ('close_student_enrolment', $q$'f0200000-0000-0000-0000-000000000001', false, 'f0100000-0000-0000-0000-000000000001'$q$, $q$not permitted to change this student's enrolment$q$, $q$not permitted to change this student's enrolment$q$),
  ('set_students_active', $q$ARRAY['f0200000-0000-0000-0000-000000000001'::uuid], false$q$, $q$not permitted to change this student$q$, $q$not permitted to change this student$q$),
  ('set_parent_tenant_active', $q$(SELECT id FROM wp_parent), '99999999-0000-0000-0000-0000000000f0', false, NULL$q$, $q$not permitted to change this family$q$, $q$not permitted to change this family$q$),
  ('assign_session_coach', $q$'f0100000-0000-0000-0000-000000000001', '2026-09-08', (SELECT id FROM wp_coach)$q$, $q$not permitted to assign coaches for this business$q$, $q$not permitted to assign coaches for this business$q$),
  ('set_session_main_coach', $q$'f0300000-0000-0000-0000-000000000001', (SELECT id FROM wp_coach)$q$, $q$not permitted to assign coaches for this business$q$, $q$not permitted to assign coaches for this business$q$),
  ('assign_class_shadow', $q$'f0100000-0000-0000-0000-000000000001', (SELECT id FROM wp_coach), '2026-09-15'$q$, $q$not permitted to assign coaches for this business$q$, $q$not permitted to assign coaches for this business$q$),
  ('end_class_shadow', $q$'f0100000-0000-0000-0000-000000000001', (SELECT id FROM wp_coach), '2026-09-15'$q$, $q$not permitted to assign coaches for this business$q$, $q$not permitted to assign coaches for this business$q$),
  ('reassign_student_tenant', $q$'f0200000-0000-0000-0000-000000000001', '99999999-0000-0000-0000-0000000000f9'$q$, $q$only the platform admin may move a student between businesses$q$, $q$only the platform admin may move a student between businesses$q$),
  ('remove_admin_role', $q$'f0000000-0000-0000-0000-0000000000d1'$q$, $q$only the business owner may manage admin accounts$q$, $q$not an admin of your business$q$),
  ('reactivate_admin', $q$'f0000000-0000-0000-0000-0000000000d1'$q$, $q$only the business owner may manage admin accounts$q$, $q$not an admin of your business$q$),
  ('prepare_admin_delete', $q$'f0000000-0000-0000-0000-0000000000d1'$q$, $q$only the business owner may manage admin accounts$q$, $q$not an admin of your business$q$),
  ('delete_role', $q$(SELECT id FROM wp_role)$q$, $q$only the business owner may delete roles$q$, $q$no such role in your business$q$),
  ('rename_role', $q$(SELECT id FROM wp_role), 'x'$q$, $q$only the business owner may rename roles$q$, $q$no such role in your business$q$);
GRANT SELECT ON wp_coach, wp_parent, wp_role, wp_calls TO authenticated;

GRANT EXECUTE ON FUNCTION set_class_terms(uuid, text, day_of_week, time, time, text, numeric, uuid, date, boolean, text, uuid) TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
SELECT throws_ok(format('SELECT %s(%s)', fn, args), NULL, refusal, 'the child''s own school is refused: ' || fn) FROM wp_calls WHERE fn = 'reassign_student_tenant';
SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000a9","role":"authenticated"}', true);
SELECT throws_ok(format('SELECT %s(%s)', fn, args), NULL, other_school, 'another school''s admin is refused: ' || fn) FROM wp_calls;
SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
SELECT throws_ok(format('SELECT %s(%s)', fn, args), NULL, refusal, 'a view-only admin is refused: ' || fn) FROM wp_calls
 WHERE fn <> 'preview_package_price';
SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000c2","role":"authenticated"}', true);
SELECT throws_ok(format('SELECT %s(%s)', fn, args), NULL, refusal, 'a coach is refused: ' || fn) FROM wp_calls;
SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
SELECT throws_ok(format('SELECT %s(%s)', fn, args), NULL, refusal, 'the class''s own coach is refused: ' || fn) FROM wp_calls;
SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
SELECT throws_ok(format('SELECT %s(%s)', fn, args), NULL, refusal, 'a parent is refused: ' || fn) FROM wp_calls;

SELECT is((SELECT count(*)::int FROM invoices), 1, 'the parent sees their own invoice');
UPDATE invoices SET status = 'paid', net_amount = 0.01;
SELECT throws_ok($$ INSERT INTO trial_bookings (tenant_id, class_id, category_id, student_id, session_date, booked_by)
  VALUES ('99999999-0000-0000-0000-0000000000f0', 'f0100000-0000-0000-0000-000000000002', 'f0600000-0000-0000-0000-000000000001', 'f0200000-0000-0000-0000-000000000001', '2026-09-25', 'f0000000-0000-0000-0000-0000000000b1') $$,
  '42501', 'new row violates row-level security policy for table "trial_bookings"', 'a parent cannot write a trial booking');
SELECT throws_ok($$ INSERT INTO makeup_bookings (tenant_id, class_id, category_id, home_class_id, student_id, session_date, booked_by)
  VALUES ('99999999-0000-0000-0000-0000000000f0', 'f0100000-0000-0000-0000-000000000002', 'f0600000-0000-0000-0000-000000000001', 'f0100000-0000-0000-0000-000000000001', 'f0200000-0000-0000-0000-000000000001', '2026-09-25', 'f0000000-0000-0000-0000-0000000000b1') $$,
  '42501', 'new row violates row-level security policy for table "makeup_bookings"', 'a parent cannot write a make-up booking');

SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
SELECT is((SELECT id FROM parent_packages), 'f0500000-0000-0000-0000-000000000002'::uuid, 'a view-only admin sees the package');
SELECT is((SELECT id FROM student_settlements), 'f0900000-0000-0000-0000-000000000004'::uuid, 'a view-only admin sees the settlement');
UPDATE student_settlements SET amount = 0.01;
WITH changed AS (UPDATE parent_packages SET offered_at = app_now() RETURNING 1)
SELECT is((SELECT count(*)::int FROM changed), 0, 'a view-only admin cannot change a package');
RESET ROLE;
SELECT is((SELECT status::text || ' ' || net_amount FROM invoices WHERE id = 'f0400000-0000-0000-0000-000000000001'), 'outstanding 30.00', 'a parent cannot change their own invoice');
SELECT is((SELECT amount FROM student_settlements WHERE id = 'f0900000-0000-0000-0000-000000000004'), 30.00, 'a view-only admin cannot change a settlement');

SELECT * FROM finish();
ROLLBACK;
