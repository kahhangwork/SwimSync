
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(44);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE TEMP TABLE td AS
SELECT
  '2026-08-01'::date AS x,
  '2026-07-04'::date AS j,
  '2026-08-05'::date AS wed,
  '2026-07'::text    AS j_ym,
  '2026-08'::text    AS x_ym,
  '2026-09'::text    AS p1_ym,
  '2026-10'::text    AS p2_ym;
GRANT SELECT ON td TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code, rain_pays_coach)
VALUES ('99999999-0000-0000-0000-000000000001','roster','Roster Swim','SWIM-ROST', FALSE);

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','71000000-0000-0000-0000-000000000001','authenticated','authenticated','r-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"R Admin","role":"tenant_admin","tenant_id":"99999999-0000-0000-0000-000000000001"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','71000000-0000-0000-0000-000000000002','authenticated','authenticated','r-coachA@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"Coach A","role":"coach","tenant_id":"99999999-0000-0000-0000-000000000001"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','71000000-0000-0000-0000-000000000003','authenticated','authenticated','r-coachB@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"Coach B","role":"coach","tenant_id":"99999999-0000-0000-0000-000000000001"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','71000000-0000-0000-0000-000000000004','authenticated','authenticated','r-coachT@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"Coach T","role":"coach","tenant_id":"99999999-0000-0000-0000-000000000001"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','71000000-0000-0000-0000-000000000005','authenticated','authenticated','r-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"R Parent","role":"parent"}', app_now(), app_now(), '','','','');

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
SELECT '67000000-0000-0000-0000-000000000001', c.id, 'Cover Lane', 'saturday','10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 40,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = '71000000-0000-0000-0000-000000000002';

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '67000000-0000-0000-0000-000000000002', c.id, 'Plain Lane', 'saturday','12:00','13:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 40,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = '71000000-0000-0000-0000-000000000002';

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('56000000-0000-0000-0000-000000000001','Roster Kid','assigned','99999999-0000-0000-0000-000000000001'),
  ('56000000-0000-0000-0000-000000000002','Trial Guest','assigned','99999999-0000-0000-0000-000000000001'),
  ('56000000-0000-0000-0000-000000000003','Makeup Guest','assigned','99999999-0000-0000-0000-000000000001');
INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES ('56000000-0000-0000-0000-000000000001','67000000-0000-0000-0000-000000000001', TRUE);
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id,'56000000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id='71000000-0000-0000-0000-000000000005';

INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
SELECT c.id, 30.00, 60, '2026-01-01', 'main' FROM coaches c WHERE c.profile_id='71000000-0000-0000-0000-000000000002';
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
SELECT c.id, 50.00, 60, '2026-01-01', 'main' FROM coaches c WHERE c.profile_id='71000000-0000-0000-0000-000000000003';
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
SELECT c.id, 10.00, 60, '2026-01-01', 'shadow' FROM coaches c WHERE c.profile_id='71000000-0000-0000-0000-000000000004';


SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"71000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT assign_session_coach('67000000-0000-0000-0000-000000000001',(SELECT x FROM td),
       (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000003')) $$,
  'assigning a cover CREATES the lesson_sessions row the roster needs');

SELECT is(
  (SELECT count(*)::INT FROM lesson_sessions
    WHERE class_id='67000000-0000-0000-0000-000000000001' AND session_date=(SELECT x FROM td)),
  1, 'exactly one lesson_sessions row exists after the first assignment');

SELECT lives_ok(
  $$ SELECT assign_session_coach('67000000-0000-0000-0000-000000000001',(SELECT x FROM td),
       (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000003')) $$,
  'assigning the same cover twice does not raise');

SELECT is(
  (SELECT count(*)::INT FROM lesson_sessions
    WHERE class_id='67000000-0000-0000-0000-000000000001' AND session_date=(SELECT x FROM td)),
  1, 'resolve-or-create is IDEMPOTENT — still one session row, not two');

SELECT is(
  (SELECT count(*)::INT FROM session_coaches sc
     JOIN lesson_sessions ls ON ls.id=sc.lesson_session_id
    WHERE ls.session_date=(SELECT x FROM td)),
  1, 'and exactly one SUBSTITUTE row, enforced by one_substitute_per_session');

SELECT lives_ok(
  $$ SELECT set_session_main_coach(
       (SELECT id FROM lesson_sessions WHERE class_id='67000000-0000-0000-0000-000000000001' AND session_date=(SELECT x FROM td)),
       (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000004')) $$,
  'changing who the main coach is does not raise 23505');

SELECT is(
  (SELECT p.full_name FROM session_coaches sc
     JOIN coaches c ON c.id=sc.coach_id JOIN profiles p ON p.id=c.profile_id
     JOIN lesson_sessions ls ON ls.id=sc.lesson_session_id
    WHERE ls.session_date=(SELECT x FROM td)),
  'Coach T', 'the swap actually replaced the main rather than keeping the old one');

SELECT set_session_main_coach(
  (SELECT id FROM lesson_sessions WHERE class_id='67000000-0000-0000-0000-000000000001' AND session_date=(SELECT x FROM td)),
  (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000003'));
SELECT assign_class_shadow('67000000-0000-0000-0000-000000000001',
  (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000004'), '2026-01-01');

SELECT throws_ok(
  $$ SELECT assign_session_coach('67000000-0000-0000-0000-000000000001',(SELECT wed FROM td),
       (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000003')) $$,
  NULL, NULL,
  'a date the class does not run on is REFUSED, not silently created');

RESET ROLE;
CREATE TEMP TABLE _foreign AS
  SELECT id FROM coaches WHERE profile_id='c0000000-0000-0000-0000-000000000001';
GRANT SELECT ON _foreign TO authenticated;
SELECT isnt((SELECT id FROM _foreign), NULL,
  'the cross-tenant probe has a REAL foreign coach id — not a null that would pass for free');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"71000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_like(
  $$ SELECT assign_session_coach('67000000-0000-0000-0000-000000000001',(SELECT x FROM td),
       (SELECT id FROM _foreign)) $$,
  '%belongs to a different business than this lesson',
  'a coach of ANOTHER business cannot be rostered onto this lesson');

SELECT throws_ok(
  $$ SELECT assign_session_coach('67000000-0000-0000-0000-000000000001',(SELECT x FROM td),
       (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000002')) $$,
  NULL, NULL,
  'the class''s own paid coach is REFUSED as a substitute — a cover names a different coach');


RESET ROLE;
INSERT INTO trial_bookings (student_id, class_id, session_date, tenant_id, category_id, booked_by)
SELECT '56000000-0000-0000-0000-000000000002','67000000-0000-0000-0000-000000000001',(SELECT x FROM td),
       '99999999-0000-0000-0000-000000000001', cl.category_id, '71000000-0000-0000-0000-000000000001'
  FROM classes cl WHERE cl.id='67000000-0000-0000-0000-000000000001';
INSERT INTO makeup_bookings (student_id, class_id, session_date, tenant_id, category_id, home_class_id, booked_by)
SELECT '56000000-0000-0000-0000-000000000003','67000000-0000-0000-0000-000000000001',(SELECT x FROM td),
       '99999999-0000-0000-0000-000000000001', cl.category_id, '67000000-0000-0000-0000-000000000001',
       '71000000-0000-0000-0000-000000000001'
  FROM classes cl WHERE cl.id='67000000-0000-0000-0000-000000000001';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"71000000-0000-0000-0000-000000000003","role":"authenticated"}';

SELECT is((SELECT count(*)::INT FROM classes WHERE id='67000000-0000-0000-0000-000000000001'),
  1, 'RISK 1 — the substitute can read the CLASS row (no class row, no week card at all)');

SELECT is((SELECT count(*)::INT FROM lesson_sessions WHERE session_date=(SELECT x FROM td)),
  1, 'the substitute can read the covered SESSION');

SELECT is((SELECT count(*)::INT FROM student_class_enrolments WHERE class_id='67000000-0000-0000-0000-000000000001'),
  1, 'RISK 1 — the substitute can read the ENROLMENT roster');

SELECT is((SELECT count(*)::INT FROM students WHERE id='56000000-0000-0000-0000-000000000001'),
  1, 'the substitute can read the enrolled CHILD');

SELECT is((SELECT count(*)::INT FROM trial_bookings WHERE class_id='67000000-0000-0000-0000-000000000001'),
  1, 'RISK 4 — the substitute can see the TRIAL guest');

SELECT is((SELECT count(*)::INT FROM makeup_bookings WHERE class_id='67000000-0000-0000-0000-000000000001'),
  1, 'RISK 4 — the substitute can see the MAKE-UP guest');

SELECT is((SELECT count(*)::INT FROM students
            WHERE id IN ('56000000-0000-0000-0000-000000000002','56000000-0000-0000-0000-000000000003')),
  2, 'RISK 4 — and both guest CHILDREN, or they cannot be marked and the month never closes');

SELECT lives_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     SELECT ls.id,'56000000-0000-0000-0000-000000000001','present','71000000-0000-0000-0000-000000000003'
       FROM lesson_sessions ls
      WHERE ls.class_id='67000000-0000-0000-0000-000000000001' AND ls.session_date=(SELECT x FROM td) $$,
  'the substitute can WRITE attendance on the lesson they are covering');


SELECT ok(NOT coach_serves_student('56000000-0000-0000-0000-000000000001'),
  'RISK 7 — coach_serves_student() stays FALSE for a substitute (its body is NOT edited by this wave)');

SELECT ok(coach_rostered_with_student('56000000-0000-0000-0000-000000000001'),
  'the substitute reaches the child through the SEPARATE roster function instead');

SELECT throws_ok(
  $$ SELECT set_students_active(ARRAY['56000000-0000-0000-0000-000000000001']::uuid[], FALSE) $$,
  NULL, NULL,
  'RISK 7 — and set_students_active() still REFUSES the substitute');


SET LOCAL "request.jwt.claims" TO '{"sub":"71000000-0000-0000-0000-000000000004","role":"authenticated"}';

SELECT is((SELECT count(*)::INT FROM lesson_sessions WHERE session_date=(SELECT x FROM td)),
  1, 'a shadow coach can READ the lesson they are shadowing');

SELECT ok(NOT coach_is_main_on_session(
    (SELECT id FROM lesson_sessions WHERE class_id='67000000-0000-0000-0000-000000000001' AND session_date=(SELECT x FROM td))),
  'a shadow is not the main coach');

SELECT throws_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     SELECT ls.id,'56000000-0000-0000-0000-000000000002','present','71000000-0000-0000-0000-000000000004'
       FROM lesson_sessions ls
      WHERE ls.class_id='67000000-0000-0000-0000-000000000001' AND ls.session_date=(SELECT x FROM td) $$,
  NULL, NULL,
  'a shadow canNOT write attendance — the main coach stays unambiguous for marking');


SET LOCAL "request.jwt.claims" TO '{"sub":"71000000-0000-0000-0000-000000000002","role":"authenticated"}';

SELECT ok(NOT coach_is_main_on_session(
    (SELECT id FROM lesson_sessions WHERE class_id='67000000-0000-0000-0000-000000000001' AND session_date=(SELECT x FROM td))),
  'the class''s own coach is not main on a lesson someone else covered');

SELECT throws_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     SELECT ls.id,'56000000-0000-0000-0000-000000000003','present','71000000-0000-0000-0000-000000000002'
       FROM lesson_sessions ls
      WHERE ls.class_id='67000000-0000-0000-0000-000000000001' AND ls.session_date=(SELECT x FROM td) $$,
  NULL, NULL,
  'THE NARROWING — and so canNOT write attendance on it either');


SET LOCAL "request.jwt.claims" TO '{"sub":"71000000-0000-0000-0000-000000000005","role":"authenticated"}';
SELECT cmp_ok((SELECT count(*)::INT FROM lesson_sessions), '>', 0,
  'RISK 8 — a PARENT can still read lesson_sessions, so the new gate is granted to authenticated');


RESET ROLE;

SELECT is((SELECT amount FROM session_pay_amount(
    (SELECT id FROM lesson_sessions WHERE class_id='67000000-0000-0000-0000-000000000001' AND session_date=(SELECT x FROM td)),
    (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000002'))),
  NULL, 'the REPLACED coach is owed nothing for a lesson they did not teach');

SELECT is((SELECT amount FROM session_pay_amount(
    (SELECT id FROM lesson_sessions WHERE class_id='67000000-0000-0000-0000-000000000001' AND session_date=(SELECT x FROM td)),
    (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000003'))),
  50.00::NUMERIC, 'RISK 2 — the substitute is paid THEIR OWN rate (50), not the class''s terms (30)');

SELECT is((SELECT amount FROM session_pay_amount(
    (SELECT id FROM lesson_sessions WHERE class_id='67000000-0000-0000-0000-000000000001' AND session_date=(SELECT x FROM td)),
    (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000004'))),
  10.00::NUMERIC, 'RISK 2 — the shadow is paid their own rate (10); three different answers prove the coach argument is read');

SELECT is((SELECT amount FROM session_pay_amount(
    (SELECT id FROM lesson_sessions WHERE class_id='67000000-0000-0000-0000-000000000001' AND session_date=(SELECT x FROM td)))),
  50.00::NUMERIC, '§7.123 — the one-argument form still exists and delegates to the roster main');

INSERT INTO lesson_sessions (id, class_id, session_date, status)
VALUES ('45000000-0000-0000-0000-000000000009','67000000-0000-0000-0000-000000000002',(SELECT x FROM td),'completed');
INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES ('56000000-0000-0000-0000-000000000001','67000000-0000-0000-0000-000000000002', TRUE);
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('45000000-0000-0000-0000-000000000009','56000000-0000-0000-0000-000000000001','present','71000000-0000-0000-0000-000000000002');
SELECT is((SELECT amount FROM session_pay_amount('45000000-0000-0000-0000-000000000009',
    (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000002'))),
  30.00::NUMERIC, 'THE ABSENCE RULE — a lesson with no roster row still pays the class''s own coach');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"71000000-0000-0000-0000-000000000001","role":"authenticated"}';

CREATE TEMP TABLE _x_month AS
  SELECT * FROM generate_coach_payouts('99999999-0000-0000-0000-000000000001',(SELECT x_ym FROM td));

SELECT is((SELECT gross FROM _x_month WHERE coach_name='Coach B'), 50.00::NUMERIC,
  'payroll pays the substitute for the lesson they covered');
SELECT is((SELECT gross FROM _x_month WHERE coach_name='Coach T'), 10.00::NUMERIC,
  'payroll pays the shadow at their own rate — one lesson, TWO payout rows');
SELECT is((SELECT gross FROM _x_month WHERE coach_name='Coach A'), 30.00::NUMERIC,
  'and pays the class''s own coach ONLY for the lesson nobody covered');


RESET ROLE;
INSERT INTO lesson_sessions (id, class_id, session_date, status)
VALUES ('45000000-0000-0000-0000-000000000001','67000000-0000-0000-0000-000000000001',(SELECT j FROM td),'completed');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('45000000-0000-0000-0000-000000000001','56000000-0000-0000-0000-000000000001','present','71000000-0000-0000-0000-000000000002');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"71000000-0000-0000-0000-000000000001","role":"authenticated"}';
CREATE TEMP TABLE _j_month AS
  SELECT * FROM generate_coach_payouts('99999999-0000-0000-0000-000000000001',(SELECT j_ym FROM td));
SELECT is((SELECT gross FROM _j_month WHERE coach_name='Coach A'), 30.00::NUMERIC,
  'the settled month pays Coach A, who taught it — no roster row exists yet');

RESET ROLE;
UPDATE coach_payouts SET status='paid', paid_at=app_now()
 WHERE period_month=(SELECT j_ym FROM td) AND tenant_id='99999999-0000-0000-0000-000000000001';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"71000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT set_session_main_coach('45000000-0000-0000-0000-000000000001',
  (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000003'));

CREATE TEMP TABLE _p1_month AS
  SELECT * FROM generate_coach_payouts('99999999-0000-0000-0000-000000000001',(SELECT p1_ym FROM td));
SELECT is((SELECT gross FROM _p1_month WHERE coach_name='Coach A'), -30.00::NUMERIC,
  'the replaced coach is CLAWED BACK on the next payout');
SELECT is((SELECT gross FROM _p1_month WHERE coach_name='Coach B'), 50.00::NUMERIC,
  'RISK 3 — and the substitute is PAID for a period they had no payout in at all');

SELECT generate_coach_payouts('99999999-0000-0000-0000-000000000001',(SELECT p1_ym FROM td));
SELECT generate_coach_payouts('99999999-0000-0000-0000-000000000001',(SELECT p1_ym FROM td));
SELECT generate_coach_payouts('99999999-0000-0000-0000-000000000001',(SELECT p2_ym FROM td));

RESET ROLE;
SELECT is(
  (SELECT COALESCE(SUM(i.amount),0) FROM coach_payout_items i
     JOIN coach_payouts p ON p.id=i.payout_id
     JOIN coaches c ON c.id=p.coach_id
    WHERE i.lesson_session_id='45000000-0000-0000-0000-000000000001'
      AND c.profile_id='71000000-0000-0000-0000-000000000002'),
  0.00::NUMERIC,
  'CARRIED ONCE — across three re-runs and a later period, the replaced coach nets to exactly 0');

SELECT is(
  (SELECT COALESCE(SUM(i.amount),0) FROM coach_payout_items i
     JOIN coach_payouts p ON p.id=i.payout_id
     JOIN coaches c ON c.id=p.coach_id
    WHERE i.lesson_session_id='45000000-0000-0000-0000-000000000001'
      AND c.profile_id='71000000-0000-0000-0000-000000000003'),
  50.00::NUMERIC,
  'CARRIED ONCE — and the substitute is paid 50 exactly once, not 100 or 150');

RESET ROLE;
INSERT INTO class_rates (class_id, price_per_lesson, paid_coach_id, effective_from)
SELECT '67000000-0000-0000-0000-000000000002', 40, c.id, '2026-09-01'
  FROM coaches c WHERE c.profile_id='71000000-0000-0000-0000-000000000003';
UPDATE classes SET coach_id = (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000003')
 WHERE id='67000000-0000-0000-0000-000000000002';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"71000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_like(
  $$ SELECT assign_session_coach('67000000-0000-0000-0000-000000000002',(SELECT x FROM td),
       (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000002')) $$,
  '%already teaches this lesson%',
  'after a handover, the coach PAID on a past lesson is its no-op, not today''s classes.coach_id (§7.197)');
SELECT lives_ok(
  $$ SELECT assign_session_coach('67000000-0000-0000-0000-000000000002',(SELECT x FROM td),
       (SELECT id FROM coaches WHERE profile_id='71000000-0000-0000-0000-000000000003')) $$,
  'after a handover, the NEW class coach can substitute on a lesson the old coach was paid for (§7.197)');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
