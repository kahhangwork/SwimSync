\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('9a000000-0000-0000-0000-000000000001','today-marks','TodayMarks Swim','SWIM-TMRK')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
 ('00000000-0000-0000-0000-000000000000','9a000000-0000-0000-0000-0000000000a1',
  'authenticated','authenticated','today-marks-coach@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"TodayMarks Coach","role":"coach","tenant_id":"9a000000-0000-0000-0000-000000000001"}',
  app_now(), app_now(), '','','',''),
 ('00000000-0000-0000-0000-000000000000','9a000000-0000-0000-0000-0000000000a2',
  'authenticated','authenticated','today-marks-owner@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"TodayMarks Owner","role":"tenant_admin","tenant_id":"9a000000-0000-0000-0000-000000000001"}',
  app_now(), app_now(), '','','','')
ON CONFLICT (id) DO NOTHING;

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('9a000000-0000-0000-0000-00000000cc01','9a000000-0000-0000-0000-000000000001','TodayMarks Group')
ON CONFLICT (id) DO NOTHING;

INSERT INTO locations (id, tenant_id, name)
VALUES ('9a000000-0000-0000-0000-0000000010c1','9a000000-0000-0000-0000-000000000001','TodayMarks Pool')
ON CONFLICT (id) DO NOTHING;

DELETE FROM audit_log WHERE tenant_id = '9a000000-0000-0000-0000-000000000001';
DELETE FROM absence_notices WHERE tenant_id = '9a000000-0000-0000-0000-000000000001';
DELETE FROM attendance WHERE lesson_session_id IN
  (SELECT id FROM lesson_sessions WHERE class_id::text LIKE '9a000000-%');
DELETE FROM lesson_sessions WHERE class_id::text LIKE '9a000000-%';
DELETE FROM trial_bookings WHERE tenant_id = '9a000000-0000-0000-0000-000000000001';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE '9a000000-%';

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id, is_active)
SELECT v.id, '9a000000-0000-0000-0000-000000000001', co.id, v.title,
       lower(trim(to_char(app_today(), 'FMDay')))::day_of_week,
       v.st::time, v.et::time, '9a000000-0000-0000-0000-0000000010c1', 30.00,
       '9a000000-0000-0000-0000-00000000cc01', TRUE
  FROM (VALUES
    ('9a000000-0000-0000-0000-0000000000c6'::uuid,'TodayMarks Dawn',   '06:00','06:45'),
    ('9a000000-0000-0000-0000-0000000000c1'::uuid,'TodayMarks First',  '07:00','07:45'),
    ('9a000000-0000-0000-0000-0000000000c5'::uuid,'TodayMarks Drizzle','07:50','07:55'),
    ('9a000000-0000-0000-0000-0000000000c2'::uuid,'TodayMarks Rainy',  '08:00','08:45'),
    ('9a000000-0000-0000-0000-0000000000c3'::uuid,'TodayMarks Later',  '10:00','10:45'),
    ('9a000000-0000-0000-0000-0000000000c4'::uuid,'TodayMarks Admins', '09:00','09:45')
  ) AS v(id, title, st, et)
  JOIN coaches co ON co.profile_id = '9a000000-0000-0000-0000-0000000000a1'
ON CONFLICT (id) DO UPDATE SET day_of_week = EXCLUDED.day_of_week, start_time = EXCLUDED.start_time,
                               end_time = EXCLUDED.end_time, is_active = TRUE;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active)
VALUES
  ('9a000000-0000-0000-0000-0000000000d1','Ann TodayMarks','9a000000-0000-0000-0000-000000000001','assigned',TRUE),
  ('9a000000-0000-0000-0000-0000000000d2','Bea TodayMarks','9a000000-0000-0000-0000-000000000001','assigned',TRUE),
  ('9a000000-0000-0000-0000-0000000000d3','Tia TodayMarks','9a000000-0000-0000-0000-000000000001','unassigned',TRUE),
  ('9a000000-0000-0000-0000-0000000000d4','Rae TodayMarks','9a000000-0000-0000-0000-000000000001','assigned',TRUE),
  ('9a000000-0000-0000-0000-0000000000d5','Roy TodayMarks','9a000000-0000-0000-0000-000000000001','assigned',TRUE),
  ('9a000000-0000-0000-0000-0000000000d6','Lia TodayMarks','9a000000-0000-0000-0000-000000000001','assigned',TRUE),
  ('9a000000-0000-0000-0000-0000000000d7','Lee TodayMarks','9a000000-0000-0000-0000-000000000001','assigned',TRUE),
  ('9a000000-0000-0000-0000-0000000000d8','Ada TodayMarks','9a000000-0000-0000-0000-000000000001','assigned',TRUE),
  ('9a000000-0000-0000-0000-0000000000d9','Abe TodayMarks','9a000000-0000-0000-0000-000000000001','assigned',TRUE),
  ('9a000000-0000-0000-0000-0000000000da','Dot TodayMarks','9a000000-0000-0000-0000-000000000001','assigned',TRUE),
  ('9a000000-0000-0000-0000-0000000000db','Eve TodayMarks','9a000000-0000-0000-0000-000000000001','assigned',TRUE)
ON CONFLICT (id) DO UPDATE SET is_active = TRUE, assignment_status = EXCLUDED.assignment_status;

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
SELECT v.sid, v.cid, TRUE, app_now()
  FROM (VALUES
    ('9a000000-0000-0000-0000-0000000000d1'::uuid,'9a000000-0000-0000-0000-0000000000c1'::uuid),
    ('9a000000-0000-0000-0000-0000000000d2'::uuid,'9a000000-0000-0000-0000-0000000000c1'::uuid),
    ('9a000000-0000-0000-0000-0000000000d4'::uuid,'9a000000-0000-0000-0000-0000000000c2'::uuid),
    ('9a000000-0000-0000-0000-0000000000d5'::uuid,'9a000000-0000-0000-0000-0000000000c2'::uuid),
    ('9a000000-0000-0000-0000-0000000000d6'::uuid,'9a000000-0000-0000-0000-0000000000c3'::uuid),
    ('9a000000-0000-0000-0000-0000000000d7'::uuid,'9a000000-0000-0000-0000-0000000000c3'::uuid),
    ('9a000000-0000-0000-0000-0000000000d8'::uuid,'9a000000-0000-0000-0000-0000000000c4'::uuid),
    ('9a000000-0000-0000-0000-0000000000d9'::uuid,'9a000000-0000-0000-0000-0000000000c4'::uuid),
    ('9a000000-0000-0000-0000-0000000000da'::uuid,'9a000000-0000-0000-0000-0000000000c5'::uuid),
    ('9a000000-0000-0000-0000-0000000000db'::uuid,'9a000000-0000-0000-0000-0000000000c6'::uuid)
  ) AS v(sid, cid);

INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by)
VALUES ('9a000000-0000-0000-0000-000000000001', '9a000000-0000-0000-0000-0000000000d3',
        '9a000000-0000-0000-0000-0000000000c1', app_today(),
        '9a000000-0000-0000-0000-00000000cc01', '9a000000-0000-0000-0000-0000000000a2');

DO $$
DECLARE v_classes int; v_homes int; v_trials int; v_sessions int; v_coaches int;
BEGIN
  SELECT count(*) INTO v_classes FROM classes c JOIN coaches co ON co.id = c.coach_id
   WHERE c.tenant_id = '9a000000-0000-0000-0000-000000000001'
     AND co.profile_id = '9a000000-0000-0000-0000-0000000000a1'
     AND c.day_of_week::text = lower(trim(to_char(app_today(), 'FMDay')));
  SELECT count(*) INTO v_homes FROM student_class_enrolments
   WHERE student_id::text LIKE '9a000000-%' AND is_active;
  SELECT count(*) INTO v_trials FROM trial_bookings
   WHERE tenant_id = '9a000000-0000-0000-0000-000000000001'
     AND session_date = app_today() AND cancelled_at IS NULL;
  SELECT count(*) INTO v_sessions FROM lesson_sessions WHERE class_id::text LIKE '9a000000-%';
  SELECT count(*) INTO v_coaches FROM profiles
   WHERE (id, role::text) IN (('9a000000-0000-0000-0000-0000000000a1','coach'),
                              ('9a000000-0000-0000-0000-0000000000a2','tenant_admin'));
  IF v_classes <> 6 OR v_homes <> 10 OR v_trials <> 1 OR v_sessions <> 0 OR v_coaches <> 2 THEN
    RAISE EXCEPTION 'fixture: expected classes today 6 / homes 10 / trials today 1 / lessons 0 / coach and owner 2, got % / % / % / % / %',
      v_classes, v_homes, v_trials, v_sessions, v_coaches;
  END IF;
END $$;

COMMIT;
