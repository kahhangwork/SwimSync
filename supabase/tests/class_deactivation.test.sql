
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(31);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE TEMP TABLE cd AS
SELECT
  '2026-08-01'::date AS d_floor,
  '2026-08-08'::date AS d_past,
  '2026-05-23'::date AS d_ancient,
  '2026-09-22'::date AS d_future;
GRANT SELECT ON cd TO PUBLIC;

INSERT INTO tenants (id, slug, display_name, join_code, created_at) VALUES
  ('79777777-0000-0000-0000-000000000001','cdx','CDX Business','SWIM-CDXA', app_now()),
  ('79777777-0000-0000-0000-000000000002','cdy','CDY Other Business','SWIM-CDYA', app_now());

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','79100000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','cdx-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"CDX Admin","role":"tenant_admin","tenant_id":"79777777-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','79100000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','cdx-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"CDX Coach","role":"coach","tenant_id":"79777777-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','79100000-0000-0000-0000-0000000000b1',
   'authenticated','authenticated','cdx-outsider@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"CDX Outsider","role":"tenant_admin","tenant_id":"79777777-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', '');

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE t.id = '79777777-0000-0000-0000-000000000001'
   AND NOT EXISTS (
     SELECT 1 FROM class_categories c
      WHERE c.tenant_id = t.id AND lower(trim(c.name)) = 'default group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id)
SELECT
  ids.id, '79777777-0000-0000-0000-000000000001',
  (SELECT id FROM coaches WHERE profile_id='79100000-0000-0000-0000-0000000000c1'),
  ids.title,
  (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
    )[EXTRACT(DOW FROM cd.d_past)::int + 1]::day_of_week,
  '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = '79777777-0000-0000-0000-000000000001' AND lower(trim(l.name)) = 'default location'), 30,
  (SELECT id FROM class_categories
    WHERE tenant_id='79777777-0000-0000-0000-000000000001'
      AND lower(trim(name))='default group')
FROM cd, (VALUES
  ('79777777-1111-0000-0000-00000000000e'::UUID,'CDX Empty Class'),
  ('79777777-1111-0000-0000-000000000001'::UUID,'CDX Enrolled Class'),
  ('79777777-1111-0000-0000-000000000002'::UUID,'CDX Recently Left Class'),
  ('79777777-1111-0000-0000-000000000003'::UUID,'CDX Long Gone Class'),
  ('79777777-1111-0000-0000-000000000004'::UUID,'CDX Booked Class'),
  ('79777777-1111-0000-0000-000000000005'::UUID,'CDX Makeup Host Class'),
  ('79777777-1111-0000-0000-000000000006'::UUID,'CDX Stale Booking Class')
) AS ids(id, title);

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('79500000-0000-0000-0000-000000000001','CDX Enrolled Kid','assigned','79777777-0000-0000-0000-000000000001'),
  ('79500000-0000-0000-0000-000000000002','CDX Recently Left Kid','unassigned','79777777-0000-0000-0000-000000000001'),
  ('79500000-0000-0000-0000-000000000003','CDX Long Gone Kid','unassigned','79777777-0000-0000-0000-000000000001'),
  ('79500000-0000-0000-0000-000000000004','CDX Trial Kid','unassigned','79777777-0000-0000-0000-000000000001'),
  ('79500000-0000-0000-0000-000000000005','CDX Makeup Kid','assigned','79777777-0000-0000-0000-000000000001'),
  ('79500000-0000-0000-0000-000000000006','CDX Stale Kid','unassigned','79777777-0000-0000-0000-000000000001');

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, unenrolled_at, is_active)
SELECT '79500000-0000-0000-0000-000000000001'::UUID,'79777777-1111-0000-0000-000000000001'::UUID,
       d_ancient::TIMESTAMPTZ, NULL::TIMESTAMPTZ, TRUE FROM cd
UNION ALL
SELECT '79500000-0000-0000-0000-000000000002'::UUID,'79777777-1111-0000-0000-000000000002'::UUID,
       d_past::TIMESTAMPTZ, d_past::TIMESTAMPTZ, FALSE FROM cd
UNION ALL
SELECT '79500000-0000-0000-0000-000000000003'::UUID,'79777777-1111-0000-0000-000000000003'::UUID,
       (d_ancient - 7)::TIMESTAMPTZ, d_ancient::TIMESTAMPTZ, FALSE FROM cd
UNION ALL
SELECT '79500000-0000-0000-0000-000000000005'::UUID,'79777777-1111-0000-0000-000000000001'::UUID,
       d_ancient::TIMESTAMPTZ, NULL::TIMESTAMPTZ, TRUE FROM cd;

INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by)
SELECT '79777777-0000-0000-0000-000000000001'::UUID,'79500000-0000-0000-0000-000000000004'::UUID,
       '79777777-1111-0000-0000-000000000004'::UUID, d_future,
       (SELECT id FROM class_categories
         WHERE tenant_id='79777777-0000-0000-0000-000000000001'
           AND lower(trim(name))='default group'),
       '79100000-0000-0000-0000-0000000000a1'::UUID
FROM cd
UNION ALL
SELECT '79777777-0000-0000-0000-000000000001'::UUID,'79500000-0000-0000-0000-000000000006'::UUID,
       '79777777-1111-0000-0000-000000000006'::UUID, d_past,
       (SELECT id FROM class_categories
         WHERE tenant_id='79777777-0000-0000-0000-000000000001'
           AND lower(trim(name))='default group'),
       '79100000-0000-0000-0000-0000000000a1'::UUID
FROM cd;

INSERT INTO makeup_bookings (tenant_id, student_id, class_id, session_date,
                             category_id, home_class_id, booked_by)
SELECT '79777777-0000-0000-0000-000000000001','79500000-0000-0000-0000-000000000005',
       '79777777-1111-0000-0000-000000000005', d_future,
       (SELECT id FROM class_categories
         WHERE tenant_id='79777777-0000-0000-0000-000000000001'
           AND lower(trim(name))='default group'),
       '79777777-1111-0000-0000-000000000001',
       '79100000-0000-0000-0000-0000000000a1'
FROM cd;

INSERT INTO lesson_sessions (id, class_id, session_date)
SELECT '79400000-0000-0000-0000-000000000002','79777777-1111-0000-0000-000000000002', d_past FROM cd;
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('79400000-0000-0000-0000-000000000002','79500000-0000-0000-0000-000000000002',
        'present','79100000-0000-0000-0000-0000000000c1');

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id)
SELECT ids.id, '79777777-0000-0000-0000-000000000001',
  (SELECT id FROM coaches WHERE profile_id='79100000-0000-0000-0000-0000000000c1'),
  ids.title, ids.dow::day_of_week, '10:00','11:00',
  (SELECT l.id FROM locations l WHERE l.tenant_id = '79777777-0000-0000-0000-000000000001' AND lower(trim(l.name)) = 'default location'), 30,
  (SELECT id FROM class_categories
    WHERE tenant_id='79777777-0000-0000-0000-000000000001'
      AND lower(trim(name))='default group')
FROM (VALUES
  ('79777777-1111-0000-0000-000000000007'::UUID,'CDX Left Today Class','tuesday'),
  ('79777777-1111-0000-0000-000000000008'::UUID,'CDX Leaving Tomorrow Class','saturday'),
  ('79777777-1111-0000-0000-000000000009'::UUID,'CDX Left Unmarked Class','saturday'),
  ('79777777-1111-0000-0000-00000000000a'::UUID,'CDX Left Today Unmarked Class','tuesday'),
  ('79777777-1111-0000-0000-00000000000b'::UUID,'CDX Still Flagged Class','saturday'),
  ('79777777-1111-0000-0000-00000000000c'::UUID,'CDX Extra Lesson Class','saturday')
) AS ids(id, title, dow);

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('79500000-0000-0000-0000-000000000007','CDX Left Today Kid','unassigned','79777777-0000-0000-0000-000000000001'),
  ('79500000-0000-0000-0000-000000000008','CDX Leaving Tomorrow Kid','unassigned','79777777-0000-0000-0000-000000000001'),
  ('79500000-0000-0000-0000-000000000009','CDX Left Unmarked Kid','unassigned','79777777-0000-0000-0000-000000000001'),
  ('79500000-0000-0000-0000-00000000000a','CDX Left Today Unmarked Kid','unassigned','79777777-0000-0000-0000-000000000001'),
  ('79500000-0000-0000-0000-00000000000b','CDX Still Flagged Kid','assigned','79777777-0000-0000-0000-000000000001'),
  ('79500000-0000-0000-0000-00000000000c','CDX Extra Lesson Kid','unassigned','79777777-0000-0000-0000-000000000001');

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, unenrolled_at, is_active) VALUES
  ('79500000-0000-0000-0000-000000000007','79777777-1111-0000-0000-000000000007',
   '2026-09-15 08:00+08','2026-09-15 09:30+08', FALSE),  -- date-literal-ok: today under the pin (D2 boundary)
  ('79500000-0000-0000-0000-000000000008','79777777-1111-0000-0000-000000000008',
   '2026-09-14 08:00+08','2026-09-16 07:30+08', FALSE),  -- date-literal-ok: tomorrow SGT = today UTC; tells an SGT cast from a UTC one
  ('79500000-0000-0000-0000-000000000009','79777777-1111-0000-0000-000000000009',
   '2026-08-08 00:00+08','2026-08-08 00:00+08', FALSE),  -- date-literal-ok: d_past, inside the window
  ('79500000-0000-0000-0000-00000000000a','79777777-1111-0000-0000-00000000000a',
   '2026-09-15 08:00+08','2026-09-15 09:30+08', FALSE),  -- date-literal-ok: today under the pin
  ('79500000-0000-0000-0000-00000000000b','79777777-1111-0000-0000-00000000000b',
   '2026-08-08 00:00+08','2026-08-08 00:00+08', TRUE),   -- date-literal-ok: d_past; flag deliberately inconsistent (D6)
  ('79500000-0000-0000-0000-00000000000c','79777777-1111-0000-0000-00000000000c',
   '2026-08-12 00:00+08','2026-08-12 00:00+08', FALSE);  -- date-literal-ok: Wed 12 Aug, the extra lesson's date

INSERT INTO lesson_sessions (id, class_id, session_date, off_schedule_reason) VALUES
  ('79400000-0000-0000-0000-000000000007','79777777-1111-0000-0000-000000000007','2026-09-15', NULL),  -- date-literal-ok: today
  ('79400000-0000-0000-0000-00000000000b','79777777-1111-0000-0000-00000000000b','2026-08-08', NULL),  -- date-literal-ok: d_past
  ('79400000-0000-0000-0000-00000000000c','79777777-1111-0000-0000-00000000000c','2026-08-12', 'Pool closed Saturday');  -- date-literal-ok: the extra lesson
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('79400000-0000-0000-0000-000000000007','79500000-0000-0000-0000-000000000007','absent','79100000-0000-0000-0000-0000000000c1'),
  ('79400000-0000-0000-0000-00000000000b','79500000-0000-0000-0000-00000000000b','present','79100000-0000-0000-0000-0000000000c1');

CREATE TEMP TABLE cd_baseline AS
  SELECT (SELECT COUNT(*)::INT FROM classes
           WHERE tenant_id = '79777777-0000-0000-0000-000000000001'
             AND is_active = FALSE) AS inactive;
GRANT SELECT ON cd_baseline TO PUBLIC;


SELECT is(
  (SELECT markable_floor('79777777-0000-0000-0000-000000000001')),
  (SELECT d_floor FROM cd),
  'the fixture business floors at the 1st of last month — the window everything below assumes');


SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79100000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-00000000000e') $$,
  'an EMPTY class is deactivated — decided, not fallen through (§7.17)');

SELECT ok(
  (SELECT NOT is_active AND deactivated_at IS NOT NULL
     FROM classes WHERE id='79777777-1111-0000-0000-00000000000e'),
  'and it records WHEN — the engine needs a date, not a boolean');


SELECT throws_ok(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-000000000001') $$,
  'P0001',
  NULL,
  'a class with a child still enrolled is REFUSED');

SELECT ok(
  (SELECT is_active FROM classes WHERE id='79777777-1111-0000-0000-000000000001'),
  'and it stayed active — a gate that raises after writing is not a gate');


SELECT lives_ok(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-000000000002') $$,
  'a child who has LEFT (inside the window, every lesson marked) no longer blocks it');

SELECT ok(
  (SELECT NOT is_active AND deactivated_at IS NOT NULL
     FROM classes WHERE id='79777777-1111-0000-0000-000000000002'),
  '  … and it really retired');

SELECT lives_ok(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-000000000007') $$,
  'a child who left TODAY counts as left — same-day retire (D2)');

SELECT throws_like(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-000000000008') $$,
  '%still has children on its roster%',
  'a leave date of TOMORROW (SGT) still refuses — the span, not the flag, and not the UTC date (§7.66, §7.7)');

SELECT throws_like(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-000000000009') $$,
  '%lessons still waiting to be marked%08 Aug 2026%',
  'a child who LEFT but has an unmarked lesson in the window is refused by refusal 3, naming the date');

SELECT throws_like(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-00000000000a') $$,
  '%lessons still waiting to be marked%15 Sept 2026%',
  'a child who left TODAY with today''s lesson unmarked is refused by refusal 3');

SELECT throws_like(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-00000000000b') $$,
  '%still has children on its roster%',
  'an enrolment still FLAGGED active refuses even with a past leave date (D6)');

SELECT throws_like(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-00000000000c') $$,
  '%lessons still waiting to be marked%12 Aug 2026%',
  'a departed child''s unmarked EXTRA lesson (off-weekday) is refused by refusal 3');

SELECT lives_ok(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-000000000003') $$,
  'a child who left BEFORE the floor does not block it — the refusal is dated, not blanket');


SELECT throws_ok(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-000000000004') $$,
  'P0001',
  NULL,
  'a future TRIAL booking blocks it — the guest is expected there and nowhere else');

SELECT throws_ok(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-000000000005') $$,
  'P0001',
  NULL,
  'a future MAKE-UP booking blocks it too — both tables, not just trials');

RESET ROLE;
UPDATE trial_bookings
   SET cancelled_at = app_now(), cancelled_by = '79100000-0000-0000-0000-0000000000a1'
 WHERE class_id = '79777777-1111-0000-0000-000000000004';
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-000000000004') $$,
  'cancel the booking and it retires — a cancelled booking expects nobody');


SELECT throws_ok(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-000000000006') $$,
  'P0001',
  NULL,
  'a PAST lesson nobody marked blocks it — the case refusals 1 and 2 cannot reach');

RESET ROLE;
SELECT is(
  (SELECT class_unmarked_lesson_dates('79777777-1111-0000-0000-000000000006')),
  ARRAY[(SELECT d_past FROM cd)],
  'and it names the date, so the error can tell the admin what to go and mark');
SET LOCAL ROLE authenticated;

RESET ROLE;
INSERT INTO lesson_sessions (id, class_id, session_date)
SELECT '79400000-0000-0000-0000-000000000001','79777777-1111-0000-0000-000000000006', d_past FROM cd;
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('79400000-0000-0000-0000-000000000001','79500000-0000-0000-0000-000000000006',
        'present','79100000-0000-0000-0000-0000000000c1');
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-000000000006') $$,
  'mark the lesson and it retires — the refusal has a way out');


RESET ROLE;

SELECT ok(
  (SELECT array_length(class_unmarked_lesson_dates('79777777-1111-0000-0000-000000000001'), 1) > 0),
  'the ENROLMENT arm names dates — an open enrolment with nothing recorded is unmarked');

INSERT INTO makeup_bookings (tenant_id, student_id, class_id, session_date,
                             category_id, home_class_id, booked_by)
SELECT '79777777-0000-0000-0000-000000000001','79500000-0000-0000-0000-000000000005',
       '79777777-1111-0000-0000-000000000005', d_past,
       (SELECT id FROM class_categories
         WHERE tenant_id='79777777-0000-0000-0000-000000000001'
           AND lower(trim(name))='default group'),
       '79777777-1111-0000-0000-000000000001',
       '79100000-0000-0000-0000-0000000000a1'
FROM cd;

SELECT is(
  (SELECT class_unmarked_lesson_dates('79777777-1111-0000-0000-000000000005')),
  ARRAY[(SELECT d_past FROM cd)],
  'the MAKE-UP arm names the date — a past guest lesson nobody marked');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79100000-0000-0000-0000-0000000000a1","role":"authenticated"}';


SELECT lives_ok(
  $$ SELECT reactivate_class('79777777-1111-0000-0000-000000000006') $$,
  'reactivate takes no refusals, even on the class that was hardest to retire');

SELECT ok(
  (SELECT is_active AND deactivated_at IS NULL
     FROM classes WHERE id='79777777-1111-0000-0000-000000000006'),
  'and it clears the date — a live class is not "retired on some day"');

SELECT lives_ok(
  $$ SELECT reactivate_class('79777777-1111-0000-0000-000000000006') $$,
  'reactivating an active class is a no-op, not an error');


RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
UPDATE classes SET deactivated_at = deactivated_at - INTERVAL '2 days'
 WHERE id = '79777777-1111-0000-0000-00000000000e';
CREATE TEMP TABLE cd_stamp AS
  SELECT deactivated_at AS at FROM classes WHERE id='79777777-1111-0000-0000-00000000000e';
GRANT SELECT ON cd_stamp TO PUBLIC;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79100000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-00000000000e') $$,
  'deactivating an already-inactive class is a no-op, not an error');

SELECT is(
  (SELECT deactivated_at FROM classes WHERE id='79777777-1111-0000-0000-00000000000e'),
  (SELECT at FROM cd_stamp),
  'and the second press did NOT move the date the engine bills against');


SET LOCAL "request.jwt.claims" TO '{"sub":"79100000-0000-0000-0000-0000000000b1","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT deactivate_class('79777777-1111-0000-0000-00000000000e') $$,
  'P0001',
  NULL,
  'an admin of a DIFFERENT business is refused — tenant-scoped, not role-scoped');

SELECT throws_ok(
  $$ SELECT reactivate_class('79777777-1111-0000-0000-00000000000e') $$,
  'P0001',
  NULL,
  'and reactivate is tenant-scoped too — its ONLY barrier, since it has no refusals');


RESET ROLE;
SELECT is(
  (SELECT COUNT(*)::INT FROM classes
    WHERE tenant_id = '79777777-0000-0000-0000-000000000001' AND is_active = FALSE),
  (SELECT inactive + 5 FROM cd_baseline),
  'exactly the five intended classes are retired — every refusal wrote nothing');

SELECT * FROM finish();
ROLLBACK;
