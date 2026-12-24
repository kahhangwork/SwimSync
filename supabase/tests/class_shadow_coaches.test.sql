
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(53);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE TEMP TABLE td AS
SELECT
  '2026-07-01'::date AS j_start,
  '2026-07-04'::date AS j1,
  '2026-07-11'::date AS j2,
  '2026-08-01'::date AS x1,
  '2026-08-08'::date AS x2,
  '2026-08-10'::date AS x_end,
  '2026-08-11'::date AS x_next,
  '2026-06-06'::date AS pre,
  '2026-07'::text    AS j_ym,
  '2026-08'::text    AS x_ym,
  '2026-09'::text    AS p1_ym,
  '2026-10'::text    AS p2_ym;
GRANT SELECT ON td TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code, rain_pays_coach)
VALUES ('a1111111-0000-0000-0000-000000000001','shadowco','Shadow Swim','SWIM-SHDW', FALSE);

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-000000000001','authenticated','authenticated','s-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"S Admin","role":"tenant_admin","tenant_id":"a1111111-0000-0000-0000-000000000001"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-000000000002','authenticated','authenticated','s-coachA@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"Coach A","role":"coach","tenant_id":"a1111111-0000-0000-0000-000000000001"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-000000000003','authenticated','authenticated','s-coachS@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"Coach S","role":"coach","tenant_id":"a1111111-0000-0000-0000-000000000001"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-000000000004','authenticated','authenticated','s-coachN@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"Coach N","role":"coach","tenant_id":"a1111111-0000-0000-0000-000000000001"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-000000000005','authenticated','authenticated','s-coachP@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"Coach P","role":"coach","tenant_id":"a1111111-0000-0000-0000-000000000001"}', app_now(), app_now(), '','','','');

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE NOT EXISTS (SELECT 1 FROM class_categories c
                    WHERE c.tenant_id = t.id AND lower(trim(c.name)) = 'default group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'a3000000-0000-0000-0000-000000000001', c.id, 'Shadow Lane', 'saturday','09:00','10:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 40,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = 'a2000000-0000-0000-0000-000000000002';

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'a3000000-0000-0000-0000-000000000002', c.id, 'Quiet Lane', 'saturday','11:00','12:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 40,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = 'a2000000-0000-0000-0000-000000000002';

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('a4000000-0000-0000-0000-000000000001','Shadow Kid','assigned','a1111111-0000-0000-0000-000000000001'),
  ('a4000000-0000-0000-0000-000000000002','Shadow Trial','assigned','a1111111-0000-0000-0000-000000000001'),
  ('a4000000-0000-0000-0000-000000000003','Shadow Makeup','assigned','a1111111-0000-0000-0000-000000000001');

INSERT INTO student_class_enrolments (student_id, class_id, is_active) VALUES
  ('a4000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000001', TRUE),
  ('a4000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000002', TRUE);

INSERT INTO trial_bookings (student_id, class_id, session_date, tenant_id, category_id, booked_by)
SELECT 'a4000000-0000-0000-0000-000000000002','a3000000-0000-0000-0000-000000000001',(SELECT x2 FROM td),
       'a1111111-0000-0000-0000-000000000001', cl.category_id, 'a2000000-0000-0000-0000-000000000001'
  FROM classes cl WHERE cl.id='a3000000-0000-0000-0000-000000000001';
INSERT INTO makeup_bookings (student_id, class_id, session_date, tenant_id, category_id, home_class_id, booked_by)
SELECT 'a4000000-0000-0000-0000-000000000003','a3000000-0000-0000-0000-000000000001',(SELECT x2 FROM td),
       'a1111111-0000-0000-0000-000000000001', cl.category_id, 'a3000000-0000-0000-0000-000000000002',
       'a2000000-0000-0000-0000-000000000001'
  FROM classes cl WHERE cl.id='a3000000-0000-0000-0000-000000000001';

INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
SELECT c.id, 30.00, 60, '2026-01-01', 'main'   FROM coaches c WHERE c.profile_id='a2000000-0000-0000-0000-000000000002';
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
SELECT c.id, 25.00, 60, '2026-01-01', 'main'   FROM coaches c WHERE c.profile_id='a2000000-0000-0000-0000-000000000003';
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
SELECT c.id, 10.00, 60, '2026-01-01', 'shadow' FROM coaches c WHERE c.profile_id='a2000000-0000-0000-0000-000000000003';
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
SELECT c.id, 20.00, 60, '2026-01-01', 'main'   FROM coaches c WHERE c.profile_id='a2000000-0000-0000-0000-000000000004';

INSERT INTO lesson_sessions (id, class_id, session_date, status) VALUES
  ('a5000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000001',(SELECT x1 FROM td),'completed'),
  ('a5000000-0000-0000-0000-000000000002','a3000000-0000-0000-0000-000000000001',(SELECT x2 FROM td),'completed'),
  ('a5000000-0000-0000-0000-000000000003','a3000000-0000-0000-0000-000000000002',(SELECT x2 FROM td),'completed'),
  ('a5000000-0000-0000-0000-000000000004','a3000000-0000-0000-0000-000000000001',(SELECT j1 FROM td),'completed'),
  ('a5000000-0000-0000-0000-000000000005','a3000000-0000-0000-0000-000000000001',(SELECT j2 FROM td),'completed');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
SELECT ls.id,'a4000000-0000-0000-0000-000000000001','present','a2000000-0000-0000-0000-000000000002'
  FROM lesson_sessions ls WHERE ls.id IN (
    'a5000000-0000-0000-0000-000000000001','a5000000-0000-0000-0000-000000000002',
    'a5000000-0000-0000-0000-000000000003','a5000000-0000-0000-0000-000000000004',
    'a5000000-0000-0000-0000-000000000005');


GRANT EXECUTE ON FUNCTION set_class_terms(uuid, text, day_of_week, time, time, text, numeric, uuid, date, boolean, text, uuid) TO authenticated;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT assign_class_shadow('a3000000-0000-0000-0000-000000000001',
       (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003'),
       (SELECT j_start FROM td)) $$,
  'a shadow can be assigned to a CLASS, backdated into an unsealed month');

SELECT throws_ok(
  $$ SELECT assign_class_shadow('a3000000-0000-0000-0000-000000000001',
       (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000002'),
       (SELECT j_start FROM td)) $$,
  NULL, 'that coach already teaches this class — they cannot also shadow it',
  'CASE 9 — the class''s OWN coach cannot be given a shadow assignment on it');

RESET ROLE;
CREATE TEMP TABLE _foreign_coach AS
  SELECT id FROM coaches WHERE profile_id='c0000000-0000-0000-0000-000000000001';
GRANT SELECT ON _foreign_coach TO authenticated;
SELECT isnt((SELECT id FROM _foreign_coach), NULL,
  'the cross-tenant probe has a REAL foreign coach id — not a null that passes for free');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_like(
  $$ SELECT assign_class_shadow('a3000000-0000-0000-0000-000000000001',
       (SELECT id FROM _foreign_coach), (SELECT j_start FROM td)) $$,
  '%belongs to a different business than this class',
  'a coach of ANOTHER business cannot be made a shadow of this class');

SELECT throws_ok(
  $$ SELECT assign_class_shadow('a3000000-0000-0000-0000-000000000001',
       (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003'),
       (SELECT j_start FROM td)) $$,
  NULL, NULL,
  'the same coach cannot hold TWO active assignments on one class');


SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000003","role":"authenticated"}';

SELECT ok(coach_is_active_class_shadow('a3000000-0000-0000-0000-000000000001'),
  'the shadow is active on the class today');

SELECT is((SELECT count(*)::INT FROM classes WHERE id='a3000000-0000-0000-0000-000000000001'),
  1, 'the shadow can read the CLASS row — without it there is no week card at all');

SELECT is((SELECT count(*)::INT FROM lesson_sessions
            WHERE class_id='a3000000-0000-0000-0000-000000000001'),
  4, 'the shadow sees EVERY lesson of the class (all four), not just one');

SELECT is((SELECT count(*)::INT FROM students
            WHERE id IN ('a4000000-0000-0000-0000-000000000001',
                         'a4000000-0000-0000-0000-000000000002',
                         'a4000000-0000-0000-0000-000000000003')),
  3, 'CASE 6 — the shadow sees the enrolled child AND the trial guest AND the make-up guest');

SELECT is((SELECT count(*)::INT FROM trial_bookings WHERE class_id='a3000000-0000-0000-0000-000000000001'),
  1, 'CASE 6 — and the trial BOOKING itself');
SELECT is((SELECT count(*)::INT FROM makeup_bookings WHERE class_id='a3000000-0000-0000-0000-000000000001'),
  1, 'CASE 6 — and the make-up BOOKING itself');

SELECT ok(NOT coach_is_main_on_session('a5000000-0000-0000-0000-000000000002'),
  'CASE 5 — a shadow is not the main coach of a lesson they shadow');

SELECT throws_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     VALUES ('a5000000-0000-0000-0000-000000000002','a4000000-0000-0000-0000-000000000002',
             'present','a2000000-0000-0000-0000-000000000003') $$,
  NULL, NULL,
  'CASE 5 — and canNOT write attendance');

SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT ok(coach_is_main_on_session('a5000000-0000-0000-0000-000000000002'),
  'CASE 5 — the class''s own coach still IS the main coach on a shadowed lesson');
SELECT lives_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     VALUES ('a5000000-0000-0000-0000-000000000002','a4000000-0000-0000-0000-000000000002',
             'present','a2000000-0000-0000-0000-000000000002') $$,
  'CASE 5 — and their write is untouched by the shadow assignment');


RESET ROLE;

SELECT is((SELECT amount FROM session_pay_amount('a5000000-0000-0000-0000-000000000002',
    (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003'))),
  10.00::NUMERIC, 'CASE 1 — the shadow is paid their SHADOW rate (10), not their main rate (25)');

SELECT is(coach_attribution_kind('a5000000-0000-0000-0000-000000000002',
    (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003')),
  'shadow', 'and the attribution kind says WHY, so the rate choice never re-derives it');

SELECT is((SELECT amount FROM session_pay_amount('a5000000-0000-0000-0000-000000000002',
    (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000002'))),
  30.00::NUMERIC, 'the class''s own coach is still paid their own rate on a shadowed lesson');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT set_session_main_coach('a5000000-0000-0000-0000-000000000001',
  (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003'));
RESET ROLE;

SELECT is(coach_attribution_kind('a5000000-0000-0000-0000-000000000001',
    (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003')),
  'substitute', 'CASE 16 — SUBSTITUTE BEATS SHADOW when one coach satisfies both arms');

SELECT is((SELECT amount FROM session_pay_amount('a5000000-0000-0000-0000-000000000001',
    (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003'))),
  25.00::NUMERIC, 'CASE 16 — and they are paid the SUBSTITUTE rate (25), not the shadow rate (10)');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}';
DELETE FROM session_coaches WHERE lesson_session_id='a5000000-0000-0000-0000-000000000001';
RESET ROLE;

INSERT INTO session_coach_absences (lesson_session_id, coach_id, tenant_id, marked_by)
SELECT 'a5000000-0000-0000-0000-000000000002', c.id,
       '00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-000000000002'
  FROM coaches c WHERE c.profile_id='a2000000-0000-0000-0000-000000000003';

SELECT is((SELECT amount FROM session_pay_amount('a5000000-0000-0000-0000-000000000002',
    (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003'))),
  NULL, 'CASE 2 — an absence row suppresses the shadow''s pay for THAT lesson');

SELECT is((SELECT amount FROM session_pay_amount('a5000000-0000-0000-0000-000000000001',
    (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003'))),
  10.00::NUMERIC, 'CASE 2 — and NOT for the other lesson of the same class');

SELECT is((SELECT amount FROM session_pay_amount('a5000000-0000-0000-0000-000000000002',
    (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000002'))),
  30.00::NUMERIC, 'CASE 2 — and NOT the main coach''s pay for the same lesson');

SELECT is((SELECT tenant_id FROM session_coach_absences
            WHERE lesson_session_id='a5000000-0000-0000-0000-000000000002'),
  'a1111111-0000-0000-0000-000000000001'::UUID,
  'the absence row''s tenant is STAMPED, not taken from the caller');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT end_class_shadow('a3000000-0000-0000-0000-000000000001',
  (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003'), (SELECT x_end FROM td));
RESET ROLE;

SELECT is((SELECT amount FROM session_pay_amount('a5000000-0000-0000-0000-000000000001',
    (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003'))),
  10.00::NUMERIC,
  'CASE 3 — ENDING the assignment does NOT change pay for a lesson inside its range');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000003","role":"authenticated"}';
SELECT ok(NOT coach_is_active_class_shadow('a3000000-0000-0000-0000-000000000001'),
  'CASE 7 — an ENDED shadow is no longer active today');
SELECT is((SELECT count(*)::INT FROM classes WHERE id='a3000000-0000-0000-0000-000000000001'),
  0, 'CASE 7 — and can no longer see the class at all');
SELECT is((SELECT count(*)::INT FROM lesson_sessions
            WHERE class_id='a3000000-0000-0000-0000-000000000001'),
  0, 'CASE 7 — nor any of its lessons');

RESET ROLE;
SELECT ok(coach_shadowed_class_on('a3000000-0000-0000-0000-000000000001',(SELECT x1 FROM td),
    (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003')),
  'RISK 11 — pay still answers YES for a date inside the ended range');
SELECT ok(NOT coach_shadowed_class_on('a3000000-0000-0000-0000-000000000001',(SELECT x_next FROM td),
    (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003')),
  'RISK 11 — and NO for a date after it, on the same record');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT lives_ok(
  $$ SELECT set_class_terms('a3000000-0000-0000-0000-000000000001','Shadow Lane','saturday',
       '09:00','10:00','Pool', 40,
       (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003')) $$,
  'CASE 10 — the handover is ACCEPTED once the shadow assignment has ended');

SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000003","role":"authenticated"}';
SELECT is((SELECT count(*)::INT FROM classes WHERE id='a3000000-0000-0000-0000-000000000001'),
  1, 'CASE 8 — an ex-shadow who is now the class''s coach sees it again');

SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT set_class_terms('a3000000-0000-0000-0000-000000000001','Shadow Lane','saturday',
  '09:00','10:00','Pool', 40,
  (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000002'));

SELECT assign_class_shadow('a3000000-0000-0000-0000-000000000001',
  (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003'), (SELECT x_next FROM td));

SELECT throws_ok(
  $$ SELECT set_class_terms('a3000000-0000-0000-0000-000000000001','Shadow Lane','saturday',
       '09:00','10:00','Pool', 40,
       (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000003')) $$,
  NULL, NULL,
  'CASE 10 — a handover ONTO an ACTIVE shadow is refused');

SELECT lives_ok(
  $$ SELECT set_class_terms('a3000000-0000-0000-0000-000000000001','Renamed Lane','saturday',
       '09:00','10:00','Pool', 40,
       (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000002')) $$,
  'CASE 10b — RENAMING a class that HAS an active shadow still succeeds');

SELECT assign_class_shadow('a3000000-0000-0000-0000-000000000002',
  (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000004'), (SELECT x1 FROM td));

SELECT throws_ok(
  $$ SELECT * FROM generate_coach_payouts('a1111111-0000-0000-0000-000000000001',(SELECT x_ym FROM td)) $$,
  NULL,
  'a shadow coach has no shadow rate in force — refusing to run payroll rather than pay the wrong rate: Coach N on Quiet Lane, '
    || (SELECT x2 FROM td)::text,
  'CASE 11 — payroll REFUSES when an assigned shadow has no shadow rate in force');

SELECT end_class_shadow('a3000000-0000-0000-0000-000000000002',
  (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000004'), (SELECT x1 FROM td));



RESET ROLE;
INSERT INTO session_coach_absences (lesson_session_id, coach_id, tenant_id, marked_by)
SELECT 'a5000000-0000-0000-0000-000000000004', c.id,
       '00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-000000000002'
  FROM coaches c WHERE c.profile_id='a2000000-0000-0000-0000-000000000003';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}';
CREATE TEMP TABLE _jul AS
  SELECT * FROM generate_coach_payouts('a1111111-0000-0000-0000-000000000001',(SELECT j_ym FROM td));

SELECT is((SELECT gross FROM _jul WHERE coach_name='Coach S'), 10.00::NUMERIC,
  'CASE 4 — backdating into an UNSEALED month pays the shadow for the lesson '
  'they attended, and only that one');

RESET ROLE;
UPDATE coach_payouts SET status='paid', paid_at=app_now()
 WHERE tenant_id='a1111111-0000-0000-0000-000000000001' AND period_month=(SELECT j_ym FROM td);

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT is(
  (SELECT count(*)::int FROM coaches c WHERE c.profile_id='a2000000-0000-0000-0000-000000000005')
  || '/' || (SELECT count(*) FROM coach_payouts cp JOIN coaches c ON c.id = cp.coach_id
              WHERE c.profile_id='a2000000-0000-0000-0000-000000000005'),
  '1/0', 'CASE 13 precondition — Coach P is a coach with no payout row in any month (§7.144)');
SELECT throws_like(
  $$ SELECT assign_class_shadow('a3000000-0000-0000-0000-000000000002',
       (SELECT id FROM coaches WHERE profile_id='a2000000-0000-0000-0000-000000000005'),
       (SELECT j_start FROM td)) $$,
  '%a coach payout for % or later has already been paid%',
  'CASE 13 — backdating into a month sealed for ANOTHER coach is refused');

RESET ROLE;
SELECT throws_ok(
  $$ DELETE FROM session_coach_absences
      WHERE lesson_session_id='a5000000-0000-0000-0000-000000000004' $$,
  NULL, NULL,
  'CASE 15 — an absence REMOVED after the month is paid is refused by the seal');

SELECT throws_ok(
  $$ INSERT INTO session_coach_absences (lesson_session_id, coach_id, tenant_id, marked_by)
     SELECT 'a5000000-0000-0000-0000-000000000005', c.id,
            '00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-000000000002'
       FROM coaches c WHERE c.profile_id='a2000000-0000-0000-0000-000000000003' $$,
  NULL, NULL,
  'CASE 14 — an absence WRITTEN into a paid month is refused by the same seal');

SELECT throws_like(
  $$ INSERT INTO class_shadow_coaches (tenant_id, class_id, coach_id, effective_from)
     SELECT 'a1111111-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000002', c.id,
            (SELECT j_start FROM td)
       FROM coaches c WHERE c.profile_id='a2000000-0000-0000-0000-000000000004' $$,
  '%Wages for that month are settled%',
  'CASE 13b — a DIRECT shadow INSERT into a paid month is refused by the table trigger, not only the RPC (§7.143)');

SELECT throws_like(
  $$ DELETE FROM class_shadow_coaches
      WHERE tenant_id='a1111111-0000-0000-0000-000000000001'
        AND effective_from <= (SELECT j_start FROM td) $$,
  '%Wages for that month are settled%',
  'CASE 13c — a DIRECT shadow DELETE reaching into a paid month is refused by the table trigger (§7.143)');


RESET ROLE;
ALTER TABLE session_coach_absences DISABLE TRIGGER trg_session_absence_seal;
DELETE FROM session_coach_absences
 WHERE lesson_session_id = 'a5000000-0000-0000-0000-000000000004';
ALTER TABLE session_coach_absences ENABLE TRIGGER trg_session_absence_seal;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000001","role":"authenticated"}';
CREATE TEMP TABLE _sep AS
  SELECT * FROM generate_coach_payouts('a1111111-0000-0000-0000-000000000001',(SELECT p1_ym FROM td));

SELECT is((SELECT gross FROM _sep WHERE coach_name='Coach S'), 10.00::NUMERIC,
  'ADJUSTMENTS B — a shadow newly owed for a SETTLED month is paid, exactly once');

SELECT generate_coach_payouts('a1111111-0000-0000-0000-000000000001',(SELECT p1_ym FROM td));
SELECT generate_coach_payouts('a1111111-0000-0000-0000-000000000001',(SELECT p2_ym FROM td));
RESET ROLE;
SELECT is(
  (SELECT COALESCE(SUM(i.amount),0) FROM coach_payout_items i
     JOIN coach_payouts pay ON pay.id = i.payout_id
     JOIN coaches co ON co.id = pay.coach_id
    WHERE i.lesson_session_id = 'a5000000-0000-0000-0000-000000000004'
      AND co.profile_id = 'a2000000-0000-0000-0000-000000000003'),
  10.00::NUMERIC,
  'CARRIED ONCE — across a re-run and a later period it totals 10, not 20 or 30');


SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a2000000-0000-0000-0000-000000000002","role":"authenticated"}';

SELECT is(
  (SELECT count(*)::INT FROM session_shadow_coaches(
     'a3000000-0000-0000-0000-000000000001', (SELECT x1 FROM td))),
  1,
  'the lesson''s MAIN coach can read who shadows it');

SELECT is(
  (SELECT count(*)::INT FROM class_shadow_coaches
    WHERE class_id = 'a3000000-0000-0000-0000-000000000001'),
  0,
  '…while a direct table read returns NOTHING for them — which is why the RPC exists');

SELECT is(
  (SELECT count(*)::INT FROM session_shadow_coaches(
     'a3000000-0000-0000-0000-000000000001', (SELECT pre FROM td))),
  0,
  'and a date BEFORE the assignment began lists nobody — the range is the lesson''s');

RESET ROLE;


RESET ROLE;

SELECT ok(has_function_privilege('authenticated',
    'public.assign_session_coach(uuid,date,uuid)', 'EXECUTE'),
  'CASE 12 — the NEW 3-arg assign_session_coach is granted to authenticated');

SELECT is(
  (SELECT count(*)::INT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='assign_session_coach'),
  1, 'CASE 12 — exactly ONE assign_session_coach row: the shim is DROPPED (20260812000300)');

SELECT ok(
  bool_and(has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  'CASE 12 — every new gate this wave adds is EXECUTE-able by authenticated')
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public'
   AND p.proname IN ('coach_is_active_class_shadow','coach_shadowed_class_on',
                     'coach_attribution_kind',
                     'assign_class_shadow','end_class_shadow',
                     'session_shadow_coaches');

SELECT ok(
  NOT bool_or(has_function_privilege('anon', p.oid, 'EXECUTE')),
  'CASE 12 — and anon holds EXECUTE on NONE of them (§7.82, §7.85)')
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public'
   AND p.proname IN ('coach_is_active_class_shadow','coach_shadowed_class_on',
                     'coach_rate_on','coach_attribution_kind','assign_class_shadow',
                     'end_class_shadow','assign_session_coach','assert_payout_month_open',
                     'session_shadow_coaches');

SELECT ok(NOT has_function_privilege('authenticated',
    'public.assert_payout_month_open(uuid,date,text)', 'EXECUTE'),
  'CASE 12 — the internal seal helper is deliberately granted to NOBODY');

SELECT * FROM finish();
ROLLBACK;
