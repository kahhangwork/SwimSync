
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(38);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('ac000000-0000-0000-0000-000000000001','acl','Advance Cancel','SWIM-ACL1');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','ac100000-0000-0000-0000-000000000001',
   'authenticated','authenticated','acl-admin@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"ACL Admin","role":"tenant_admin","is_coach":true,"tenant_id":"ac000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','ac200000-0000-0000-0000-000000000002',
   'authenticated','authenticated','acl-stranger@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}','{"full_name":"ACL Stranger","role":"parent"}',
   app_now(), app_now(), '','','','');

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('ac300000-0000-0000-0000-000000000001','ac000000-0000-0000-0000-000000000001','G');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT x.id, co.id, x.title, x.dow::day_of_week, '00:00', '00:01', (SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 50.00,
       'ac300000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
CROSS JOIN (VALUES
  ('ac400000-0000-0000-0000-000000000001'::uuid, 'Class A',
   (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-09-15'::date)::int + 1]),
  ('ac400000-0000-0000-0000-000000000002'::uuid, 'Class B',
   (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-09-16'::date)::int + 1])
) AS x(id, title, dow)
WHERE pr.email = 'acl-admin@test.local';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, created_by) VALUES
  ('ac500000-0000-0000-0000-000000000001','ACL Kid','2018-05-05','assigned',
   'ac000000-0000-0000-0000-000000000001','ac100000-0000-0000-0000-000000000001'),
  ('ac500000-0000-0000-0000-000000000002','ACL Guest','2019-06-06','unassigned',
   'ac000000-0000-0000-0000-000000000001','ac100000-0000-0000-0000-000000000001');

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
VALUES ('ac500000-0000-0000-0000-000000000001','ac400000-0000-0000-0000-000000000001', true, '2026-09-08'::date);

INSERT INTO trial_bookings (id, tenant_id, student_id, class_id, session_date, category_id, booked_by)
VALUES ('ac600000-0000-0000-0000-000000000001','ac000000-0000-0000-0000-000000000001',
        'ac500000-0000-0000-0000-000000000002','ac400000-0000-0000-0000-000000000001',
        '2026-09-22'::date, 'ac300000-0000-0000-0000-000000000001','ac100000-0000-0000-0000-000000000001');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ac200000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT throws_like(
  $$ SELECT cancel_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-22'::date, 'rain') $$,
  '%admin may cancel%', '1. a stranger cannot cancel a lesson');

SET LOCAL "request.jwt.claims" TO '{"sub":"ac100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_like(
  $$ SELECT cancel_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-08'::date, 'rain') $$,
  '%has not happened yet%', '2. RISK 2: a PAST lesson cannot be advance-cancelled');
SELECT throws_like(
  $$ SELECT cancel_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-15'::date, 'rain') $$,
  '%has not happened yet%', '3. RISK 2: TODAY cannot be advance-cancelled (the coach''s mark is that path)');
SELECT throws_like(
  $$ SELECT cancel_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-22'::date, '  ') $$,
  '%reason is required%', '4. a reason is required');
SELECT throws_like(
  $$ SELECT cancel_lesson('ac400000-0000-0000-0000-000000000002', '2026-09-22'::date, 'rain') $$,
  '%runs on%', '5. a day the class does not meet has nothing to cancel');

SELECT throws_like(
  $$ SELECT cancel_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-22'::date, 'rain') $$,
  '%guests booked: ACL Guest (trial)%', '6. RISK 3: a date holding a live trial guest is refused, naming the child');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM lesson_sessions WHERE class_id = 'ac400000-0000-0000-0000-000000000001'),
  0, '7. …and every refusal above wrote NO session row');

UPDATE trial_bookings SET cancelled_at = app_now(), cancelled_by = 'ac100000-0000-0000-0000-000000000001'
 WHERE id = 'ac600000-0000-0000-0000-000000000001';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ac100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT isnt(cancel_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-22'::date, ' rain forecast '),
  NULL, '8. the admin cancels a future lesson');
SELECT is(
  (SELECT cancel_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-22'::date, 'again')),
  (SELECT id FROM lesson_sessions WHERE class_id = 'ac400000-0000-0000-0000-000000000001' AND session_date = '2026-09-22'::date),
  '9. cancelling twice is idempotent — same session id, no error');
RESET ROLE;
SELECT is(
  (SELECT status::text || ':' || (cancelled_at IS NOT NULL)::text || ':' || cancellation_reason || ':'
          || (cancelled_by = 'ac100000-0000-0000-0000-000000000001')::text
     FROM lesson_sessions WHERE class_id = 'ac400000-0000-0000-0000-000000000001' AND session_date = '2026-09-22'::date),
  'cancelled:true:rain forecast:true',
  '10. the row carries status=cancelled, cancelled_at, the trimmed reason (first call''s) and the actor');
SELECT is((SELECT count(*)::int FROM audit_log WHERE action = 'lesson_cancelled'
             AND entity_id = (SELECT id FROM lesson_sessions WHERE class_id = 'ac400000-0000-0000-0000-000000000001' AND session_date = '2026-09-22'::date)),
  1, '11. exactly one lesson_cancelled audit row (the idempotent repeat wrote none)');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ac100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_like(
  $$ SELECT book_trial('ac400000-0000-0000-0000-000000000001', '2026-09-22'::date, 'ac500000-0000-0000-0000-000000000002') $$,
  '%has been cancelled%', '12. RISK 3: book_trial refuses a cancelled (class, date)');
SELECT throws_like(
  $$ SELECT schedule_extra_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-22'::date, 'cover') $$,
  '%was cancelled%', '13. RISK 3: schedule_extra_lesson refuses to schedule over a cancellation');

SELECT throws_like(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     SELECT id, 'ac500000-0000-0000-0000-000000000001', 'present', 'ac100000-0000-0000-0000-000000000001'
       FROM lesson_sessions WHERE class_id = 'ac400000-0000-0000-0000-000000000001' AND session_date = '2026-09-22'::date $$,
  '%cancelled by your business%', '14. RISK 4: a raw INSERT on a cancelled session is refused, and the message says WHY (not "not happened yet")');

SELECT throws_like(
  $$ UPDATE lesson_sessions SET cancelled_at = NULL, cancelled_by = NULL, cancellation_reason = NULL, status = 'scheduled'
      WHERE class_id = 'ac400000-0000-0000-0000-000000000001' AND session_date = '2026-09-22'::date $$,
  '%cancelled or restored by your business%', '15. a client (even the admin, raw) cannot clear the cancel columns');
SELECT throws_like(
  $$ INSERT INTO lesson_sessions (class_id, session_date, status, cancelled_at, cancellation_reason)
     VALUES ('ac400000-0000-0000-0000-000000000001', '2026-10-06'::date, 'cancelled', app_now(), 'self-service') $$,
  '%cancelled or restored by your business%', '16. a client cannot self-authorise a cancellation on INSERT');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
            WHERE ls.class_id = 'ac400000-0000-0000-0000-000000000001'),
  0, '17. …and none of those refusals wrote an attendance row');

SELECT throws_ok(
  $$ UPDATE lesson_sessions SET status = 'scheduled'
      WHERE class_id = 'ac400000-0000-0000-0000-000000000001' AND session_date = '2026-09-22'::date $$,
  '23514', NULL, '18. status cannot drift from cancelled_at — the CHECK refuses even a superuser');
UPDATE lesson_sessions SET session_date = '2026-09-08'::date
 WHERE class_id = 'ac400000-0000-0000-0000-000000000001' AND session_date = '2026-09-22'::date;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ac100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_like(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     SELECT id, 'ac500000-0000-0000-0000-000000000001', 'present', 'ac100000-0000-0000-0000-000000000001'
       FROM lesson_sessions WHERE class_id = 'ac400000-0000-0000-0000-000000000001' AND session_date = '2026-09-08'::date $$,
  '%cancelled by your business%', '19. RISK 4: a PAST cancelled session (stale screen / deep link / raw POST) still refuses a new mark');

RESET ROLE;
SELECT is(class_unmarked_lesson_dates('ac400000-0000-0000-0000-000000000001'),
  ARRAY['2026-09-15'::date]::date[], '20. class_unmarked_lesson_dates skips the cancelled date (today remains)');
SELECT is(tenant_unmarked_lesson_count('ac000000-0000-0000-0000-000000000001'),
  (SELECT CASE WHEN c.end_time <= (app_now() AT TIME ZONE 'Asia/Singapore')::time THEN 1 ELSE 0 END
     FROM classes c WHERE c.id = 'ac400000-0000-0000-0000-000000000001'),
  '21. tenant_unmarked_lesson_count skips the cancelled date (today counts once it has ended)');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ac200000-0000-0000-0000-000000000002","role":"authenticated"}';
SELECT throws_like(
  $$ SELECT restore_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-08'::date) $$,
  '%admin may restore%', '22. a stranger cannot restore a lesson');
SET LOCAL "request.jwt.claims" TO '{"sub":"ac100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_like(
  $$ SELECT restore_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-22'::date) $$,
  '%no cancelled lesson%', '23. restoring a date that is not cancelled is refused');
RESET ROLE;
INSERT INTO billing_periods (tenant_id, billing_month, invoices_issued)
VALUES ('ac000000-0000-0000-0000-000000000001', to_char('2026-09-08'::date, 'YYYY-MM'), 0);
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ac100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_like(
  $$ SELECT restore_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-08'::date) $$,
  '%already been billed%', '24. RISK 2: restoring INTO a sealed month is refused (§11.6)');
RESET ROLE;
DELETE FROM billing_periods WHERE tenant_id = 'ac000000-0000-0000-0000-000000000001';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ac100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT isnt(restore_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-08'::date),
  NULL, '25. the admin restores the cancelled lesson');
RESET ROLE;
SELECT is(class_unmarked_lesson_dates('ac400000-0000-0000-0000-000000000001'),
  ARRAY['2026-09-08'::date, '2026-09-15'::date]::date[], '26. …and it is owed a mark again');
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$ INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
     SELECT id, 'ac500000-0000-0000-0000-000000000001', 'present', 'ac100000-0000-0000-0000-000000000001'
       FROM lesson_sessions WHERE class_id = 'ac400000-0000-0000-0000-000000000001' AND session_date = '2026-09-08'::date $$,
  '27. …and can be marked again (the trigger no longer refuses)');
RESET ROLE;
SELECT is(
  (SELECT status::text || ':' || (cancelled_at IS NULL)::text || ':' || (cancellation_reason IS NULL)::text || ':' || (cancelled_by IS NULL)::text
     FROM lesson_sessions WHERE class_id = 'ac400000-0000-0000-0000-000000000001' AND session_date = '2026-09-08'::date),
  'scheduled:true:true:true', '28. the restored row is a plain scheduled session');
SELECT is((SELECT count(*)::int FROM audit_log WHERE action = 'lesson_restored'), 1, '29. one lesson_restored audit row');

UPDATE lesson_sessions SET session_date = '2026-09-22'::date
 WHERE class_id = 'ac400000-0000-0000-0000-000000000001' AND session_date = '2026-09-08'::date;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ac100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_like(
  $$ SELECT cancel_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-22'::date, 'rain') $$,
  '%already been recorded%', '30. RISK 2: a session with attendance rows (a lesson that RAN) cannot be cancelled');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ac100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT isnt(cancel_lesson('ac400000-0000-0000-0000-000000000001', '2026-09-29'::date, 'pool closed'),
  NULL, '31. a second future lesson is cancelled');
RESET ROLE;
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name)
VALUES ('ac000000-0000-0000-0000-000000000001', '2026-09-29'::date, 'ACL Holiday');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ac100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT is(mark_day_holiday('ac000000-0000-0000-0000-000000000001', '2026-09-29'::date),
  0, '32. mark_day_holiday voids nothing on a cancelled lesson (old body: 1 — the kid)');
SELECT is(unmark_day_holiday('ac000000-0000-0000-0000-000000000001', '2026-09-29'::date),
  0, '33-pre. unmark removes no holiday rows');
RESET ROLE;
SELECT is(
  (SELECT (cancelled_at IS NOT NULL)::text FROM lesson_sessions
     WHERE class_id = 'ac400000-0000-0000-0000-000000000001' AND session_date = '2026-09-29'::date),
  'true', '33. …and unmark_day_holiday did NOT delete the cancelled session (old body deleted it)');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ac100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT isnt(cancel_lesson('ac400000-0000-0000-0000-000000000002', '2026-09-23'::date, 'rain'),
  NULL, '35-pre. Class B''s next lesson is cancelled');
RESET ROLE;
UPDATE classes SET is_active = false, deactivated_at = app_now() WHERE id = 'ac400000-0000-0000-0000-000000000002';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ac100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_like(
  $$ SELECT restore_lesson('ac400000-0000-0000-0000-000000000002', '2026-09-23'::date) $$,
  '%no longer running%', '35. restoring a lesson of a RETIRED class is refused (reactivate the class first)');
RESET ROLE;

SELECT ok(
  has_function_privilege('authenticated', 'public.cancel_lesson(uuid,date,text)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.restore_lesson(uuid,date)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.cancel_lesson(uuid,date,text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.restore_lesson(uuid,date)', 'EXECUTE'),
  '34. both RPCs: EXECUTE for authenticated, none for anon (§7.87, plan RISK 7)');

SELECT * FROM finish();
ROLLBACK;
