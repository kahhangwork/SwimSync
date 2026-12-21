
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('b3000000-0000-0000-0000-000000000001','lesson-guests','LGuest Swim','SWIM-LGST')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
 ('00000000-0000-0000-0000-000000000000','b3000000-0000-0000-0000-0000000000a1',
  'authenticated','authenticated','lesson-guests-owner@swimsync.test',
  crypt('password123', gen_salt('bf')), now(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"LGuest Owner","role":"tenant_admin","is_coach":true,"tenant_id":"b3000000-0000-0000-0000-000000000001"}',
  now(), now(), '','','',''),  -- clock-real: auth.users stamps are real time
 ('00000000-0000-0000-0000-000000000000','b3000000-0000-0000-0000-0000000000a2',
  'authenticated','authenticated','lesson-guests-sub@swimsync.test',
  crypt('password123', gen_salt('bf')), now(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"LGuest Sub","role":"coach","tenant_id":"b3000000-0000-0000-0000-000000000001"}',
  now(), now(), '','','','')  -- clock-real: auth.users stamps are real time
ON CONFLICT (id) DO NOTHING;

UPDATE tenants SET owner_profile_id = 'b3000000-0000-0000-0000-0000000000a1'
 WHERE id = 'b3000000-0000-0000-0000-000000000001'
   AND owner_profile_id IS DISTINCT FROM 'b3000000-0000-0000-0000-0000000000a1';

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('b3000000-0000-0000-0000-00000000cc01','b3000000-0000-0000-0000-000000000001','LGuest Group')
ON CONFLICT (id) DO NOTHING;

INSERT INTO locations (id, tenant_id, name)
VALUES ('b3000000-0000-0000-0000-0000000010c1','b3000000-0000-0000-0000-000000000001','LGuest Pool')
ON CONFLICT (id) DO NOTHING;

DELETE FROM session_coaches  WHERE lesson_session_id IN
  (SELECT id FROM lesson_sessions WHERE class_id::text LIKE 'b3000000-%');
DELETE FROM attendance       WHERE lesson_session_id IN
  (SELECT id FROM lesson_sessions WHERE class_id::text LIKE 'b3000000-%');
DELETE FROM lesson_sessions  WHERE class_id::text LIKE 'b3000000-%';
DELETE FROM trial_bookings   WHERE tenant_id = 'b3000000-0000-0000-0000-000000000001';
DELETE FROM makeup_bookings  WHERE tenant_id = 'b3000000-0000-0000-0000-000000000001';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE 'b3000000-%';

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id, capacity, is_active)
SELECT v.id, 'b3000000-0000-0000-0000-000000000001', co.id, v.title,
       lower(trim(to_char(app_today(), 'FMDay')))::day_of_week,
       v.st::time, v.et::time, 'b3000000-0000-0000-0000-0000000010c1', 30.00,
       'b3000000-0000-0000-0000-00000000cc01', v.cap, TRUE
  FROM (VALUES
    ('b3000000-0000-0000-0000-0000000000c1'::uuid,'LGuest Host', '10:00','11:00',6),
    ('b3000000-0000-0000-0000-0000000000c2'::uuid,'LGuest Early','07:00','08:00',NULL),
    ('b3000000-0000-0000-0000-0000000000c3'::uuid,'LGuest Late', '13:00','14:00',NULL),
    ('b3000000-0000-0000-0000-0000000000c4'::uuid,'LGuest Full', '15:00','16:00',1),
    ('b3000000-0000-0000-0000-0000000000c5'::uuid,'LGuest Parked','17:00','18:00',NULL)
  ) AS v(id, title, st, et, cap)
  JOIN coaches co ON co.profile_id = 'b3000000-0000-0000-0000-0000000000a1'
ON CONFLICT (id) DO UPDATE SET day_of_week = EXCLUDED.day_of_week,
                               capacity = EXCLUDED.capacity, is_active = TRUE;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active)
VALUES
  ('b3000000-0000-0000-0000-0000000000d1','LGuest Trialkid','b3000000-0000-0000-0000-000000000001','unassigned',TRUE),
  ('b3000000-0000-0000-0000-0000000000d2','LGuest Pasttrial','b3000000-0000-0000-0000-000000000001','unassigned',TRUE),
  ('b3000000-0000-0000-0000-0000000000d3','LGuest Twohome','b3000000-0000-0000-0000-000000000001','assigned',TRUE),
  ('b3000000-0000-0000-0000-0000000000d4','LGuest Amy','b3000000-0000-0000-0000-000000000001','assigned',TRUE),
  ('b3000000-0000-0000-0000-0000000000d5','LGuest Ben','b3000000-0000-0000-0000-000000000001','assigned',TRUE),
  ('b3000000-0000-0000-0000-0000000000d6','LGuest Fullkid','b3000000-0000-0000-0000-000000000001','assigned',TRUE)
ON CONFLICT (id) DO UPDATE SET is_active = TRUE, assignment_status = EXCLUDED.assignment_status;

INSERT INTO student_class_enrolments (id, student_id, class_id, is_active, enrolled_at)
SELECT CASE v.cid
         WHEN 'b3000000-0000-0000-0000-0000000000c2' THEN 'b3000000-0000-0000-0000-0000000000e2'::uuid
         WHEN 'b3000000-0000-0000-0000-0000000000c3' THEN 'b3000000-0000-0000-0000-0000000000e1'::uuid
         ELSE gen_random_uuid()
       END, v.sid, v.cid, TRUE, app_now() - interval '30 days'
  FROM (VALUES
    ('b3000000-0000-0000-0000-0000000000d3'::uuid,'b3000000-0000-0000-0000-0000000000c2'::uuid),
    ('b3000000-0000-0000-0000-0000000000d3'::uuid,'b3000000-0000-0000-0000-0000000000c3'::uuid),
    ('b3000000-0000-0000-0000-0000000000d4'::uuid,'b3000000-0000-0000-0000-0000000000c1'::uuid),
    ('b3000000-0000-0000-0000-0000000000d5'::uuid,'b3000000-0000-0000-0000-0000000000c1'::uuid),
    ('b3000000-0000-0000-0000-0000000000d6'::uuid,'b3000000-0000-0000-0000-0000000000c4'::uuid)
  ) AS v(sid, cid);

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at, unenrolled_at)
SELECT v.sid, 'b3000000-0000-0000-0000-0000000000c5'::uuid, FALSE,
       app_now() - interval '90 days', app_now() - interval '80 days'
  FROM (VALUES
    ('b3000000-0000-0000-0000-0000000000d1'::uuid),
    ('b3000000-0000-0000-0000-0000000000d2'::uuid)
  ) AS v(sid);

INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by)
VALUES ('b3000000-0000-0000-0000-000000000001', 'b3000000-0000-0000-0000-0000000000d2',
        'b3000000-0000-0000-0000-0000000000c1', app_today() - 7,
        'b3000000-0000-0000-0000-00000000cc01', 'b3000000-0000-0000-0000-0000000000a1');

DO $$
DECLARE v_classes int; v_active int; v_trials int; v_homes int; v_coaches int; v_rates int;
BEGIN
  SELECT count(*) INTO v_classes FROM classes
   WHERE tenant_id = 'b3000000-0000-0000-0000-000000000001'
     AND day_of_week::text = lower(trim(to_char(app_today(), 'FMDay')));
  SELECT count(*) INTO v_active FROM student_class_enrolments
   WHERE student_id::text LIKE 'b3000000-%' AND is_active;
  SELECT count(*) INTO v_trials FROM trial_bookings
   WHERE tenant_id = 'b3000000-0000-0000-0000-000000000001' AND cancelled_at IS NULL;
  SELECT count(*) INTO v_homes FROM student_class_enrolments
   WHERE student_id = 'b3000000-0000-0000-0000-0000000000d3' AND is_active;
  SELECT count(*) INTO v_coaches FROM coaches
   WHERE profile_id IN ('b3000000-0000-0000-0000-0000000000a1','b3000000-0000-0000-0000-0000000000a2');
  SELECT count(*) INTO v_rates FROM class_rates r JOIN coaches co ON co.id = r.paid_coach_id
   WHERE r.class_id = 'b3000000-0000-0000-0000-0000000000c1'
     AND co.profile_id = 'b3000000-0000-0000-0000-0000000000a1';
  IF v_classes <> 5 OR v_active <> 5 OR v_trials <> 1 OR v_homes <> 2 OR v_coaches <> 2 OR v_rates < 1 THEN
    RAISE EXCEPTION 'fixture: expected classes-on-today 5 / active enrolments 5 / live trials 1 / Twohome homes 2 / coaches 2 / owner-paid Host rate >=1, got % / % / % / % / % / %',
      v_classes, v_active, v_trials, v_homes, v_coaches, v_rates;
  END IF;
END $$;

COMMIT;
