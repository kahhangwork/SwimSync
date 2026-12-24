
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(56);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('d15a0000-0000-0000-0000-000000000001','cd-school','Coach Disable School','SWIM-CDSA'),
  ('d15b0000-0000-0000-0000-000000000001','cd-solo','Coach Disable Solo','SWIM-CDSB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','d15a0000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','cd-owner@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Owner Odele","role":"tenant_admin","tenant_id":"d15a0000-0000-0000-0000-000000000001","is_coach":true}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','d15a0000-0000-0000-0000-0000000000a2',
   'authenticated','authenticated','cd-coadmin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Coadmin Chris","role":"tenant_admin","tenant_id":"d15a0000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','d15a0000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','cd-target@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Target Tara","role":"coach","tenant_id":"d15a0000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','d15a0000-0000-0000-0000-0000000000c2',
   'authenticated','authenticated','cd-replacement@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Replacement Rae","role":"coach","tenant_id":"d15a0000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','d15a0000-0000-0000-0000-0000000000d1',
   'authenticated','authenticated','cd-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','d15b0000-0000-0000-0000-0000000000b1',
   'authenticated','authenticated','cd-solo-owner@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Solo Sam","role":"tenant_admin","tenant_id":"d15b0000-0000-0000-0000-000000000001","is_coach":true}', app_now(), app_now(), '', '', '', '');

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
SELECT 'd15a0000-0000-0000-0000-000000000011', c.id, 'Target Lane', 'saturday','09:00','10:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 40,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = 'd15a0000-0000-0000-0000-0000000000c1';
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'd15a0000-0000-0000-0000-000000000012', c.id, 'Replacement Lane', 'saturday','11:00','12:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 40,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = 'd15a0000-0000-0000-0000-0000000000c2';
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, is_active, deactivated_at, category_id)
SELECT 'd15a0000-0000-0000-0000-000000000013', c.id, 'Retired Lane', 'saturday','13:00','14:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 40, FALSE, app_now(),
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = 'd15a0000-0000-0000-0000-0000000000c1';

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('d15a0000-0000-0000-0000-000000000021','Target Kid','assigned','d15a0000-0000-0000-0000-000000000001'),
  ('d15a0000-0000-0000-0000-000000000022','Replacement Kid','assigned','d15a0000-0000-0000-0000-000000000001');
INSERT INTO student_class_enrolments (student_id, class_id, is_active) VALUES
  ('d15a0000-0000-0000-0000-000000000021','d15a0000-0000-0000-0000-000000000011', TRUE),
  ('d15a0000-0000-0000-0000-000000000022','d15a0000-0000-0000-0000-000000000012', TRUE);

INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
SELECT c.id, 30.00, 60, '2026-01-01', 'main'   FROM coaches c WHERE c.profile_id='d15a0000-0000-0000-0000-0000000000c1';
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
SELECT c.id, 10.00, 60, '2026-01-01', 'shadow' FROM coaches c WHERE c.profile_id='d15a0000-0000-0000-0000-0000000000c1';
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
SELECT c.id, 25.00, 60, '2026-01-01', 'main'   FROM coaches c WHERE c.profile_id='d15a0000-0000-0000-0000-0000000000c2';

INSERT INTO lesson_sessions (id, class_id, session_date, status) VALUES
  ('d15a0000-0000-0000-0000-000000000031','d15a0000-0000-0000-0000-000000000011','2026-07-04','completed'),
  ('d15a0000-0000-0000-0000-000000000032','d15a0000-0000-0000-0000-000000000011','2026-08-01','completed'),
  ('d15a0000-0000-0000-0000-000000000033','d15a0000-0000-0000-0000-000000000012','2026-08-08','completed'),
  ('d15a0000-0000-0000-0000-000000000034','d15a0000-0000-0000-0000-000000000012',
   '2026-09-15'::date + (((12 - EXTRACT(DOW FROM '2026-09-15'::date)::int) % 7) + 1),'scheduled');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
SELECT ls.id,'d15a0000-0000-0000-0000-000000000021','present','d15a0000-0000-0000-0000-0000000000c1'
  FROM lesson_sessions ls WHERE ls.id IN
    ('d15a0000-0000-0000-0000-000000000031','d15a0000-0000-0000-0000-000000000032');

INSERT INTO class_shadow_coaches (tenant_id, class_id, coach_id, effective_from, assigned_by)
SELECT 'd15a0000-0000-0000-0000-000000000001','d15a0000-0000-0000-0000-000000000012', c.id, '2026-08-01',
       'd15a0000-0000-0000-0000-0000000000a1'
  FROM coaches c WHERE c.profile_id='d15a0000-0000-0000-0000-0000000000c1';
INSERT INTO session_coaches (tenant_id, lesson_session_id, coach_id, assigned_by)
SELECT 'd15a0000-0000-0000-0000-000000000001', ls.id, c.id, 'd15a0000-0000-0000-0000-0000000000a1'
  FROM lesson_sessions ls, coaches c
 WHERE ls.id IN ('d15a0000-0000-0000-0000-000000000033','d15a0000-0000-0000-0000-000000000034')
   AND c.profile_id='d15a0000-0000-0000-0000-0000000000c1';

CREATE TEMP TABLE _c AS SELECT
  (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000a1') AS oa,
  (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1') AS t,
  (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c2') AS r,
  (SELECT id FROM coaches WHERE profile_id='d15b0000-0000-0000-0000-0000000000b1') AS b;
GRANT SELECT ON _c TO authenticated;


SELECT is(
  (SELECT COUNT(*) FROM profiles WHERE id IN
    ('d15a0000-0000-0000-0000-0000000000a1','d15a0000-0000-0000-0000-0000000000a2',
     'd15a0000-0000-0000-0000-0000000000c1','d15a0000-0000-0000-0000-0000000000c2',
     'd15a0000-0000-0000-0000-0000000000d1','d15b0000-0000-0000-0000-0000000000b1'))::int,
  6, 'control: handle_new_user built all six fixture profiles');

SELECT is(
  (SELECT COUNT(*) FROM coaches WHERE profile_id IN
    ('d15a0000-0000-0000-0000-0000000000a1','d15b0000-0000-0000-0000-0000000000b1'))::int,
  2, 'control: both owners hold coach EXTENSION ROWS (admin-who-coaches is real)');

SELECT is(
  (SELECT owner_profile_id FROM tenants WHERE id = 'd15b0000-0000-0000-0000-000000000001'),
  'd15b0000-0000-0000-0000-0000000000b1'::uuid,
  'control: B''s sole admin owns B (the sole-owner-coach guard has a real subject)');

GRANT EXECUTE ON FUNCTION set_class_terms(uuid, text, day_of_week, time, time, text, numeric, uuid, date, boolean, text, uuid) TO authenticated;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"d15a0000-0000-0000-0000-0000000000c1","role":"authenticated"}';

SELECT isnt((SELECT current_coach_id()), NULL,
  'control: before the disable the target RESOLVES as a coach');

SELECT is((SELECT COUNT(*)::int FROM classes WHERE id='d15a0000-0000-0000-0000-000000000011'),
  1, 'control: the target reads their own class');

SELECT ok(coach_is_main_on_session('d15a0000-0000-0000-0000-000000000033'),
  'control: the substitute override makes the target MAIN on the past lesson (⚠ RISK 8 subject)');


SELECT throws_ok(
  $$ SELECT disable_coach((SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c2')) $$,
  'P0001', 'not permitted to manage coaches for this business',
  'a coach cannot disable another coach');

SET LOCAL "request.jwt.claims" TO '{"sub":"d15a0000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT disable_coach((SELECT t FROM _c)) $$,
  'P0001', 'not permitted to manage coaches for this business',
  'a parent is refused');

SET LOCAL "request.jwt.claims" TO '{"sub":"d15b0000-0000-0000-0000-0000000000b1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT disable_coach((SELECT t FROM _c)) $$,
  'P0001', 'not permitted to manage coaches for this business',
  'an admin of ANOTHER business is refused');

SELECT throws_ok(
  $$ SELECT reactivate_coach((SELECT t FROM _c)) $$,
  'P0001', 'not permitted to manage coaches for this business',
  'reactivate_coach carries the same gate');

SET LOCAL "request.jwt.claims" TO '{"sub":"d15a0000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT disable_coach('00000000-0000-0000-0000-00000000dead') $$,
  'P0001', 'no such coach',
  'an unknown coach id is refused');


SELECT throws_ok(
  $$ SELECT disable_coach((SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')) $$,
  'P0001',
  'this coach still teaches: Target Lane. Choose a replacement coach — the classes are handed over and the coach disabled in one step.',
  'active classes with no replacement: refused, naming ONLY the active class');

SELECT throws_ok(
  $$ SELECT disable_coach(
       (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1'),
       (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')) $$,
  'P0001', 'a coach cannot be their own replacement',
  'a coach cannot be their own replacement');

SELECT throws_ok(
  $$ SELECT disable_coach((SELECT t FROM _c), (SELECT b FROM _c)) $$,
  'P0001', 'the replacement must be an active coach of this business',
  'a coach of another business is refused as replacement');


SET LOCAL "request.jwt.claims" TO '{"sub":"d15b0000-0000-0000-0000-0000000000b1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT disable_coach((SELECT id FROM coaches WHERE profile_id='d15b0000-0000-0000-0000-0000000000b1')) $$,
  'P0001',
  'this is the owner''s coach account and the business''s only active coach — hire another coach before disabling it',
  'the owner''s coach row is refused while it is the business''s ONLY active coach');

RESET ROLE;
INSERT INTO billing_periods (tenant_id, billing_month, invoices_issued)
VALUES ('d15a0000-0000-0000-0000-000000000001','2026-07', 1);

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"d15a0000-0000-0000-0000-0000000000a2","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT disable_coach(
       (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1'),
       (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c2')) $$,
  '⚠ RISK 7a — the disable succeeds with the PREVIOUS month sealed (arrears state), run by a co-admin');

SELECT isnt(
  (SELECT disabled_at FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1'),
  NULL, 'the target is disabled');

SELECT is(
  (SELECT c.coach_id FROM classes c WHERE c.id='d15a0000-0000-0000-0000-000000000011'),
  (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c2'),
  'the active class now belongs to the replacement');

SELECT is(
  (SELECT COUNT(*)::int FROM class_rates r
    WHERE r.class_id='d15a0000-0000-0000-0000-000000000011'
      AND r.effective_from = '2026-09-15'::date
      AND r.price_per_lesson = 40
      AND r.paid_coach_id = (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c2')),
  1, 'the handover wrote the effective-dated class_rates row (wage history preserved)');

SELECT is(
  (SELECT c.coach_id FROM classes c WHERE c.id='d15a0000-0000-0000-0000-000000000013'),
  (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1'),
  'the retired class still names the disabled coach — history, not a live roster');

SELECT is(
  (SELECT COUNT(*)::int FROM class_shadow_coaches s
    WHERE s.coach_id=(SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')
      AND s.class_id='d15a0000-0000-0000-0000-000000000012'
      AND s.effective_to = '2026-09-15'::date
      AND s.ended_by = 'd15a0000-0000-0000-0000-0000000000a2'),
  1, 'the shadow assignment is end-dated today by the disabling admin, and KEPT');

SELECT is(
  (SELECT COUNT(*)::int FROM session_coaches
    WHERE lesson_session_id='d15a0000-0000-0000-0000-000000000034'),
  0, 'the future substitute override is deleted');

SELECT is(
  (SELECT COUNT(*)::int FROM session_coaches
    WHERE lesson_session_id='d15a0000-0000-0000-0000-000000000033'
      AND coach_id=(SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')),
  1, 'the past substitute override still names the disabled coach');

SELECT is(
  (SELECT COUNT(*)::int FROM audit_log
    WHERE action='coach_disabled'
      AND entity_type='Coach'
      AND entity_id=(SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')
      AND tenant_id='d15a0000-0000-0000-0000-000000000001'),
  1, 'one coach_disabled audit row, tenant-stamped by the Coach arm');

SELECT is(
  (SELECT (new_value->>'replacement_coach_id')::uuid = (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c2')
      AND new_value->'classes_reassigned' @> '["d15a0000-0000-0000-0000-000000000011"]'
     FROM audit_log WHERE action='coach_disabled'
    ORDER BY created_at DESC LIMIT 1),
  TRUE, 'the audit row records the replacement and the reassigned class');

SELECT lives_ok(
  $$ SELECT disable_coach((SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')) $$,
  're-running the disable succeeds as a no-op');

SELECT is(
  (SELECT COUNT(*)::int FROM audit_log WHERE action='coach_disabled')::int,
  1, 'the idempotent re-run wrote no second audit row');

SET LOCAL "request.jwt.claims" TO '{"sub":"d15a0000-0000-0000-0000-0000000000c1","role":"authenticated"}';

SELECT is((SELECT current_coach_id()), NULL,
  'current_coach_id() is NULL for a disabled coach');

SELECT is((SELECT COUNT(*)::int FROM classes), 0,
  'a disabled coach reads ZERO classes');

SELECT is((SELECT COUNT(*)::int FROM lesson_sessions), 0,
  'a disabled coach reads ZERO lessons');

SELECT throws_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     VALUES ('d15a0000-0000-0000-0000-000000000033','d15a0000-0000-0000-0000-000000000022',
             'present','d15a0000-0000-0000-0000-0000000000c1') $$,
  '42501', NULL,
  'a disabled coach cannot write attendance, even on their old override lesson');

SELECT is((SELECT COUNT(*)::int FROM coaches
            WHERE tenant_id='d15a0000-0000-0000-0000-000000000001'),
  3, 'EXPECTED residue (⚠ RISK 5): a disabled coach still passes current_tenant_id()-scoped reads — token-lifetime, the ban enforces');

SELECT throws_ok(
  $$ SELECT reactivate_coach((SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')) $$,
  'P0001', 'not permitted to manage coaches for this business',
  'a disabled coach cannot reactivate themselves');


SELECT throws_ok(
  $$ UPDATE coaches SET disabled_at = NULL
      WHERE profile_id = 'd15a0000-0000-0000-0000-0000000000c1' $$,
  'P0001',
  'coaches.profile_id / tenant_id / disabled_at cannot be changed directly — use disable_coach()/reactivate_coach() (20260813000200)',
  'THE LOAD-BEARING CASE: a disabled coach cannot clear their own disabled_at');

SET LOCAL "request.jwt.claims" TO '{"sub":"d15a0000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT throws_ok(
  $$ UPDATE coaches SET disabled_at = NULL
      WHERE profile_id = 'd15a0000-0000-0000-0000-0000000000c1' $$,
  'P0001',
  'coaches.profile_id / tenant_id / disabled_at cannot be changed directly — use disable_coach()/reactivate_coach() (20260813000200)',
  'an admin cannot clear disabled_at by direct UPDATE either');


SET LOCAL "request.jwt.claims" TO '{"sub":"d15a0000-0000-0000-0000-0000000000c2","role":"authenticated"}';
SELECT ok(NOT coach_is_main_on_session('d15a0000-0000-0000-0000-000000000033'),
  '⚠ RISK 8: the replacement is NOT main on the disabled coach''s override lesson');

SELECT throws_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     VALUES ('d15a0000-0000-0000-0000-000000000033','d15a0000-0000-0000-0000-000000000022',
             'present','d15a0000-0000-0000-0000-0000000000c2') $$,
  '42501', NULL,
  '⚠ RISK 8: the replacement cannot mark that lesson');

SET LOCAL "request.jwt.claims" TO '{"sub":"d15a0000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT lives_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     VALUES ('d15a0000-0000-0000-0000-000000000033','d15a0000-0000-0000-0000-000000000022',
             'present','d15a0000-0000-0000-0000-0000000000a2') $$,
  '⚠ RISK 8: the admin CAN mark the override lesson');

SELECT is(
  (SELECT COUNT(*)::int
     FROM lesson_sessions ls
     JOIN classes c ON c.id = ls.class_id
     JOIN student_class_enrolments e ON e.class_id = ls.class_id AND e.is_active
    WHERE c.tenant_id = 'd15a0000-0000-0000-0000-000000000001'
      AND ls.session_date BETWEEN '2026-08-01' AND '2026-09-15'::date
      AND NOT EXISTS (SELECT 1 FROM attendance a
                       WHERE a.lesson_session_id = ls.id AND a.student_id = e.student_id)),
  0, '⚠ RISK 8: once the admin marks, August holds no unmarked (student, lesson) pair');


SELECT lives_ok(
  $$ SELECT COUNT(*) FROM generate_coach_payouts('d15a0000-0000-0000-0000-000000000001','2026-07') $$,
  'July payroll runs with a disabled coach on the books');

SELECT is(
  (SELECT gross_amount FROM coach_payouts
    WHERE tenant_id='d15a0000-0000-0000-0000-000000000001'
      AND coach_id=(SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')
      AND period_month='2026-07'),
  30.00::numeric(10,2),
  'the disabled coach''s taught July lesson still produces their payout (60 min at 30)');


SELECT lives_ok(
  $$ SELECT disable_coach((SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000a1')) $$,
  'the owner''s COACH half can be disabled while another active coach exists');

SET LOCAL "request.jwt.claims" TO '{"sub":"d15a0000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT is((SELECT current_coach_id()), NULL,
  'the owner''s coach identity is gone');

SELECT is((SELECT COUNT(*)::int FROM billing_periods
            WHERE tenant_id='d15a0000-0000-0000-0000-000000000001'),
  1, 'the owner still reads admin-only tables — admin authority survives the coach disable');

SELECT lives_ok(
  $$ SELECT reactivate_coach((SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000a1')) $$,
  'and their admin half can reactivate their own coach half');

SET LOCAL "request.jwt.claims" TO '{"sub":"d15a0000-0000-0000-0000-0000000000a2","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT disable_coach(
       (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c2'),
       (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')) $$,
  'P0001', 'the replacement must be an active coach of this business',
  'a DISABLED coach is refused as a replacement');

SELECT lives_ok(
  $$ SELECT reactivate_coach((SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')) $$,
  'reactivation takes no refusals beyond the gate');

SELECT ok(
  (SELECT disabled_at IS NULL FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')
  AND (SELECT coach_id FROM classes WHERE id='d15a0000-0000-0000-0000-000000000011')
      = (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c2'),
  'the coach is back and the class was NOT handed back — returning it is a deliberate admin act');


SELECT lives_ok(
  $$ SELECT set_class_terms('d15a0000-0000-0000-0000-000000000011','Target Lane','saturday','09:00','10:00','Pool',40,
       (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1'), NULL, FALSE, NULL) $$,
  'state rebuild: the class is handed back to the reactivated coach');

SELECT lives_ok(
  $$ SELECT assign_class_shadow('d15a0000-0000-0000-0000-000000000012',
       (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')) $$,
  'state rebuild: the coach shadows the replacement''s class again');

RESET ROLE;
INSERT INTO coach_payouts (tenant_id, coach_id, period_month, gross_amount, status, paid_at)
SELECT 'd15a0000-0000-0000-0000-000000000001', c.id, to_char('2026-09-15'::date,'YYYY-MM'), 25.00, 'paid', app_now()
  FROM coaches c WHERE c.profile_id='d15a0000-0000-0000-0000-0000000000c2';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"d15a0000-0000-0000-0000-0000000000a2","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT disable_coach(
       (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1'),
       (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c2')) $$,
  'P0001',
  format('cannot change terms from %s — a coach payout for %s or later has already '
         'been paid. The correction will surface as an adjustment instead.',
         '2026-09-15'::date, to_char('2026-09-15'::date,'YYYY-MM')),
  '⚠ RISK 7b: a PAID current-month payout aborts the disable, surfacing set_class_terms''s own message');

SELECT ok(
  (SELECT disabled_at IS NULL FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')
  AND (SELECT coach_id FROM classes WHERE id='d15a0000-0000-0000-0000-000000000011')
      = (SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')
  AND (SELECT COUNT(*) FROM class_shadow_coaches s
        WHERE s.coach_id=(SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')
          AND s.class_id='d15a0000-0000-0000-0000-000000000012'
          AND s.effective_to IS NULL) = 1
  AND (SELECT COUNT(*) FROM audit_log WHERE action='coach_disabled'
        AND entity_id=(SELECT id FROM coaches WHERE profile_id='d15a0000-0000-0000-0000-0000000000c1')) = 1,
  '⚠ RISK 7b: the abort is ATOMIC — coach NOT disabled, class NOT moved, shadow NOT ended, no audit row');

RESET ROLE;

SELECT is(
  (SELECT COUNT(*)::int FROM profiles p
     JOIN parents pa ON pa.profile_id = p.id
    WHERE p.tenant_id IS NOT NULL
      AND p.role IN ('tenant_admin','coach')),
  0, 'staff-shape invariant: no profile holds BOTH a parents row and a staff tenant_id (chunk 3''s bulk ban leans on this)');

SELECT is(
  (SELECT bool_or(has_function_privilege('anon', p.oid, 'EXECUTE'))
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('disable_coach','reactivate_coach')),
  FALSE, 'anon holds EXECUTE on neither new function');

SELECT ok(
  (SELECT oa IS NOT NULL AND t IS NOT NULL AND r IS NOT NULL AND b IS NOT NULL FROM _c),
  'control: every captured probe id is real');

SELECT * FROM finish();
ROLLBACK;
