
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(41);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code, rain_pays_coach)
VALUES ('88888888-0000-0000-0000-000000000001','wages','Wages Swim','SWIM-WAGE', FALSE);

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','77000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','wage-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Wage Admin","role":"tenant_admin","tenant_id":"88888888-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','77000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','wage-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Wage Coach","role":"coach","tenant_id":"88888888-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','77000000-0000-0000-0000-000000000003',
   'authenticated','authenticated','wage-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Wage Parent","role":"parent"}', app_now(), app_now(), '', '', '', '');

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM class_categories c
    WHERE c.tenant_id = t.id AND lower(trim(c.name)) = 'default group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '66000000-0000-0000-0000-000000000001', c.id, 'Long Lane', 'saturday','10:00','11:30',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 40,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id
           AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = '77000000-0000-0000-0000-000000000002';

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('55000000-0000-0000-0000-000000000001','Wage Kid','assigned','88888888-0000-0000-0000-000000000001');
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '55000000-0000-0000-0000-000000000001' FROM parents p WHERE p.profile_id='77000000-0000-0000-0000-000000000003';
INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES ('55000000-0000-0000-0000-000000000001','66000000-0000-0000-0000-000000000001', TRUE);

INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from)
SELECT c.id, 30.00, 60, '2026-01-01' FROM coaches c WHERE c.profile_id='77000000-0000-0000-0000-000000000002';

INSERT INTO lesson_sessions (id, class_id, session_date, status) VALUES
  ('44000000-0000-0000-0000-00000000000a','66000000-0000-0000-0000-000000000001','2026-03-07','completed'),
  ('44000000-0000-0000-0000-00000000000b','66000000-0000-0000-0000-000000000001','2026-03-14','completed'),
  ('44000000-0000-0000-0000-00000000000c','66000000-0000-0000-0000-000000000001','2026-03-21','completed'),
  ('44000000-0000-0000-0000-00000000000d','66000000-0000-0000-0000-000000000001','2026-03-28','completed');

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('44000000-0000-0000-0000-00000000000a','55000000-0000-0000-0000-000000000001','present','77000000-0000-0000-0000-000000000002'),
  ('44000000-0000-0000-0000-00000000000b','55000000-0000-0000-0000-000000000001','absent','77000000-0000-0000-0000-000000000002'),
  ('44000000-0000-0000-0000-00000000000c','55000000-0000-0000-0000-000000000001','cancelled_rain','77000000-0000-0000-0000-000000000002'),
  ('44000000-0000-0000-0000-00000000000d','55000000-0000-0000-0000-000000000001','cancelled_coach','77000000-0000-0000-0000-000000000002');

SELECT ok(session_pays_coach('44000000-0000-0000-0000-00000000000a'),
          'a student attended -> pays');
SELECT ok(NOT session_pays_coach('44000000-0000-0000-0000-00000000000b'),
          'everyone absent -> does NOT pay (the lesson ran on paper, nobody came)');
SELECT ok(NOT session_pays_coach('44000000-0000-0000-0000-00000000000c'),
          'rained off, tenant does not pay for rain -> does NOT pay');
SELECT ok(NOT session_pays_coach('44000000-0000-0000-0000-00000000000d'),
          'cancelled by the coach -> never pays');

UPDATE tenants SET rain_pays_coach = TRUE WHERE id='88888888-0000-0000-0000-000000000001';
SELECT ok(NOT session_pays_coach('44000000-0000-0000-0000-00000000000c'),
          'rain pay turned on today -> a March lesson still does NOT pay');
SELECT set_config('request.jwt.claims', '{"sub":"77000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
SELECT set_rain_pay('88888888-0000-0000-0000-000000000001', TRUE, '2026-03-01', FALSE);
SELECT ok(session_pays_coach('44000000-0000-0000-0000-00000000000c'),
          'rained off, tenant DOES pay for rain from March -> pays');

INSERT INTO session_pay_overrides (lesson_session_id, pays_coach)
VALUES ('44000000-0000-0000-0000-00000000000d', TRUE);
SELECT ok(NOT session_pays_coach('44000000-0000-0000-0000-00000000000d'),
          'a coach-cancelled lesson stays unpaid even with an override set');

INSERT INTO session_pay_overrides (lesson_session_id, pays_coach)
VALUES ('44000000-0000-0000-0000-00000000000b', TRUE);
SELECT ok(session_pays_coach('44000000-0000-0000-0000-00000000000b'),
          'an admin override can pay an otherwise-unpaid session');
DELETE FROM session_pay_overrides WHERE lesson_session_id='44000000-0000-0000-0000-00000000000b';

SELECT is((SELECT amount FROM session_pay_amount('44000000-0000-0000-0000-00000000000a')),
          45.00, '90 min at $30/60min = $45.00, pro-rata not rounded up to $60');
SELECT is((SELECT basis FROM session_pay_amount('44000000-0000-0000-0000-00000000000a')),
          'duration', 'basis records HOW the amount was derived');

INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from)
SELECT c.id, 60.00, 60, '2026-06-01' FROM coaches c WHERE c.profile_id='77000000-0000-0000-0000-000000000002';

SELECT is((SELECT amount FROM session_pay_amount('44000000-0000-0000-0000-00000000000a')),
          45.00, 'a June raise does NOT reprice a March lesson');

INSERT INTO lesson_sessions (id, class_id, session_date, status)
VALUES ('44000000-0000-0000-0000-00000000000e','66000000-0000-0000-0000-000000000001','2026-07-04','completed');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('44000000-0000-0000-0000-00000000000e','55000000-0000-0000-0000-000000000001','present','77000000-0000-0000-0000-000000000002');
SELECT is((SELECT amount FROM session_pay_amount('44000000-0000-0000-0000-00000000000e')),
          90.00, 'a July lesson uses the NEW rate: 90 min at $60/60min');

INSERT INTO class_rate_overrides (class_id, flat_amount, effective_from)
VALUES ('66000000-0000-0000-0000-000000000001', 25.00, '2026-01-01');
SELECT is((SELECT amount FROM session_pay_amount('44000000-0000-0000-0000-00000000000a')),
          25.00, 'a class flat rate replaces the duration calculation entirely');
SELECT is((SELECT basis FROM session_pay_amount('44000000-0000-0000-0000-00000000000a')),
          'flat', 'and says so in the basis');
DELETE FROM class_rate_overrides WHERE class_id='66000000-0000-0000-0000-000000000001';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"77000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT is(
  (SELECT gross FROM generate_coach_payouts('88888888-0000-0000-0000-000000000001','2026-03')),
  90.00,
  'March pays for the attended lesson AND the rained-off one (rain now paid): 45 + 45'
);

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"77000000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT is((SELECT COUNT(*) FROM coach_payouts)::int, 1,
          'a coach sees their own payout');

SELECT is((SELECT COUNT(*) FROM coach_rates)::int, 0,
          'a coach cannot read rate rows at all');

RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"77000000-0000-0000-0000-000000000001","role":"authenticated"}';

RESET ROLE;
UPDATE attendance SET status = 'present'
 WHERE lesson_session_id = '44000000-0000-0000-0000-00000000000b';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"77000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT is(
  (SELECT gross FROM generate_coach_payouts('88888888-0000-0000-0000-000000000001','2026-03')),
  135.00,
  'a DRAFT payout absorbs a late correction on re-run: 45 x 3'
);

SELECT lives_ok(
  $$ SELECT mark_payout_paid((SELECT id FROM coach_payouts WHERE period_month='2026-03')) $$,
  'the admin can mark a payout paid'
);
SELECT is((SELECT status::text FROM coach_payouts WHERE period_month='2026-03'), 'paid',
          'and it is frozen');

RESET ROLE;
UPDATE attendance SET status = 'absent'
 WHERE lesson_session_id = '44000000-0000-0000-0000-00000000000b';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"77000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT * FROM generate_coach_payouts('88888888-0000-0000-0000-000000000001','2026-04');

SELECT is((SELECT gross_amount FROM coach_payouts WHERE period_month='2026-03'), 135.00,
          'the PAID period is untouched by a later correction — it matches the bank');

SELECT is(
  (SELECT amount FROM coach_payout_items i
     JOIN coach_payouts p ON p.id = i.payout_id
    WHERE p.period_month='2026-04' AND i.is_adjustment),
  -45.00,
  'the difference carries forward as an adjustment on the next payout'
);

RESET ROLE;
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from)
SELECT c.id, 90.00, 60, '2026-10-01' FROM coaches c WHERE c.profile_id='77000000-0000-0000-0000-000000000002';

INSERT INTO lesson_sessions (id, class_id, session_date, status)
VALUES ('44000000-0000-0000-0000-00000000000f','66000000-0000-0000-0000-000000000001','2026-11-07','completed');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('44000000-0000-0000-0000-00000000000f','55000000-0000-0000-0000-000000000001','present','77000000-0000-0000-0000-000000000002');

SELECT is((SELECT amount FROM session_pay_amount('44000000-0000-0000-0000-00000000000a')),
          45.00, 'after a THIRD raise, the March lesson still prices at the Jan rate');
SELECT is((SELECT amount FROM session_pay_amount('44000000-0000-0000-0000-00000000000e')),
          90.00, 'and the July lesson still prices at the June rate, not October''s');
SELECT is((SELECT amount FROM session_pay_amount('44000000-0000-0000-0000-00000000000f')),
          135.00, 'only a November lesson gets the October rate');

RESET ROLE;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','77000000-0000-0000-0000-000000000004',
   'authenticated','authenticated','wage-coach-b@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Wage Coach B","role":"coach","tenant_id":"88888888-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', '');

INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from)
SELECT c.id, 20.00, 60, '2026-01-01' FROM coaches c WHERE c.profile_id='77000000-0000-0000-0000-000000000004';

INSERT INTO class_rates (class_id, price_per_lesson, paid_coach_id, effective_from)
SELECT '66000000-0000-0000-0000-000000000001', 40.00, c.id, '2026-12-15'
  FROM coaches c WHERE c.profile_id='77000000-0000-0000-0000-000000000004';
UPDATE classes SET coach_id = (SELECT id FROM coaches WHERE profile_id='77000000-0000-0000-0000-000000000004')
 WHERE id='66000000-0000-0000-0000-000000000001';

INSERT INTO lesson_sessions (id, class_id, session_date, status) VALUES
  ('44000000-0000-0000-0000-0000000000b1','66000000-0000-0000-0000-000000000001','2026-12-05','completed'),
  ('44000000-0000-0000-0000-0000000000b2','66000000-0000-0000-0000-000000000001','2026-12-19','completed');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('44000000-0000-0000-0000-0000000000b1','55000000-0000-0000-0000-000000000001','present','77000000-0000-0000-0000-000000000002'),
  ('44000000-0000-0000-0000-0000000000b2','55000000-0000-0000-0000-000000000001','present','77000000-0000-0000-0000-000000000002');

SELECT is((SELECT amount FROM session_pay_amount('44000000-0000-0000-0000-0000000000b1')),
          135.00, 'a lesson BEFORE the handover still pays the ORIGINAL coach''s rate');
SELECT is((SELECT amount FROM session_pay_amount('44000000-0000-0000-0000-0000000000b2')),
          30.00, 'a lesson AFTER the handover pays the NEW coach''s rate');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"77000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT * FROM generate_coach_payouts('88888888-0000-0000-0000-000000000001','2026-12');

SELECT is(
  (SELECT COALESCE(SUM(i.amount),0) FROM coach_payout_items i
     JOIN coach_payouts p ON p.id=i.payout_id JOIN coaches c ON c.id=p.coach_id
    WHERE p.period_month='2026-12' AND NOT i.is_adjustment
      AND c.profile_id='77000000-0000-0000-0000-000000000002'),
  135.00,
  'the OUTGOING coach is still paid for the lesson they taught before handing over'
);
SELECT is(
  (SELECT COALESCE(SUM(i.amount),0) FROM coach_payout_items i
     JOIN coach_payouts p ON p.id=i.payout_id JOIN coaches c ON c.id=p.coach_id
    WHERE p.period_month='2026-12' AND NOT i.is_adjustment
      AND c.profile_id='77000000-0000-0000-0000-000000000004'),
  30.00,
  'the INCOMING coach is paid only for lessons from the handover date onward'
);

SELECT lives_ok(
  $$ SELECT mark_payout_paid((SELECT p.id FROM coach_payouts p JOIN coaches c ON c.id=p.coach_id
       WHERE p.period_month='2026-12' AND c.profile_id='77000000-0000-0000-0000-000000000002')) $$,
  'the outgoing coach''s December payout can be marked paid'
);

RESET ROLE;
INSERT INTO class_rates (class_id, price_per_lesson, paid_coach_id, effective_from)
SELECT '66000000-0000-0000-0000-000000000001', 40.00, c.id, '2027-01-05'
  FROM coaches c WHERE c.profile_id='77000000-0000-0000-0000-000000000002';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"77000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT * FROM generate_coach_payouts('88888888-0000-0000-0000-000000000001','2027-01');

SELECT is(
  (SELECT COALESCE(SUM(i.amount),0) FROM coach_payout_items i
     JOIN coach_payouts p ON p.id=i.payout_id JOIN coaches c ON c.id=p.coach_id
    WHERE p.period_month='2026-12' AND NOT i.is_adjustment
      AND c.profile_id='77000000-0000-0000-0000-000000000002'),
  135.00,
  'the FROZEN December payout is unchanged after a later handover'
);
SELECT is(
  (SELECT p.status FROM coach_payouts p JOIN coaches c ON c.id=p.coach_id
    WHERE p.period_month='2026-12' AND c.profile_id='77000000-0000-0000-0000-000000000002')::TEXT,
  'paid',
  'and is still frozen'
);
SELECT is(
  (SELECT COUNT(*)::INT FROM coach_payout_items i JOIN coach_payouts p ON p.id=i.payout_id
    WHERE p.period_month='2027-01' AND i.is_adjustment
      AND i.lesson_session_id IN ('44000000-0000-0000-0000-0000000000b1',
                                  '44000000-0000-0000-0000-0000000000b2')),
  0,
  'a handover generates ZERO adjustments — attribution is not an amount change'
);

RESET ROLE;
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, tenant_id, category_id)
SELECT '66000000-0000-0000-0000-000000000009', c.id, 'Rateless', 'sunday','10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 40,
       '88888888-0000-0000-0000-000000000001',
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id
           AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id='77000000-0000-0000-0000-000000000002';
INSERT INTO lesson_sessions (id, class_id, session_date, status)
VALUES ('44000000-0000-0000-0000-0000000000c1','66000000-0000-0000-0000-000000000009','2027-02-07','completed');
DELETE FROM class_rates WHERE class_id='66000000-0000-0000-0000-000000000009';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"77000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM generate_coach_payouts('88888888-0000-0000-0000-000000000001','2027-02') $$,
  NULL,
  NULL,
  'payroll refuses outright rather than silently dropping a lesson with no terms'
);


SELECT is(
  (SELECT COUNT(*)::INT FROM coach_payout_items i
     JOIN coach_payouts p ON p.id = i.payout_id
     JOIN coaches c ON c.id = p.coach_id
    WHERE c.profile_id='77000000-0000-0000-0000-000000000002'
      AND i.is_adjustment AND i.lesson_session_id='44000000-0000-0000-0000-00000000000b'),
  1,
  'the March correction is carried on exactly ONE payout, not re-emitted on every later one'
);

SELECT is(
  (SELECT COALESCE(SUM(i.amount),0) FROM coach_payout_items i
     JOIN coach_payouts p ON p.id = i.payout_id
     JOIN coaches c ON c.id = p.coach_id
    WHERE c.profile_id='77000000-0000-0000-0000-000000000002'
      AND i.is_adjustment AND i.lesson_session_id='44000000-0000-0000-0000-00000000000b'),
  -45.00,
  'and the total carried equals the correction exactly — once, not N times'
);

RESET ROLE;
UPDATE attendance SET status='present'
 WHERE lesson_session_id='44000000-0000-0000-0000-00000000000b';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"77000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT * FROM generate_coach_payouts('88888888-0000-0000-0000-000000000001','2027-03');

SELECT is(
  (SELECT COALESCE(SUM(i.amount),0) FROM coach_payout_items i
     JOIN coach_payouts p ON p.id = i.payout_id
     JOIN coaches c ON c.id = p.coach_id
    WHERE c.profile_id='77000000-0000-0000-0000-000000000002'
      AND i.is_adjustment AND i.lesson_session_id='44000000-0000-0000-0000-00000000000b'),
  0.00,
  'a SECOND correction restoring the lesson nets the carried adjustments back to zero'
);

RESET ROLE;
SELECT set_config('wages.coach_b', (SELECT id::text FROM coaches WHERE profile_id='77000000-0000-0000-0000-000000000004'), true);
SELECT ok((SELECT COUNT(*) FROM coach_payouts WHERE coach_id = current_setting('wages.coach_b')::uuid) > 0,
          'fixture: the colleague has a payout of their own');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"77000000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT is((SELECT COUNT(*) FROM coach_payouts WHERE coach_id = current_setting('wages.coach_b')::uuid)::int, 0,
          'a coach cannot see a colleague''s payout');
SELECT ok((SELECT COUNT(*) FROM coach_payouts
            WHERE coach_id = (SELECT id FROM coaches WHERE profile_id = '77000000-0000-0000-0000-000000000002')) > 0,
          'while still seeing their own payouts');

SELECT * FROM finish();
ROLLBACK;
