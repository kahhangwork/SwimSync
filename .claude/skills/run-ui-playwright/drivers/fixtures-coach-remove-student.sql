
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('b4000000-0000-0000-0000-000000000001','coach-remove','CoachRm Swim','SWIM-CRMV')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES ('00000000-0000-0000-0000-000000000000','b4000000-0000-0000-0000-0000000000a1',
  'authenticated','authenticated','coach-remove-coach@swimsync.test',
  crypt('password123', gen_salt('bf')), now(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"CoachRm Coach","role":"coach","tenant_id":"b4000000-0000-0000-0000-000000000001"}',
  now(), now(), '','','',''),  -- clock-real: auth.users stamps are real time
 ('00000000-0000-0000-0000-000000000000','b4000000-0000-0000-0000-0000000000a2',
  'authenticated','authenticated','coach-remove-owner@swimsync.test',
  crypt('password123', gen_salt('bf')), now(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"CoachRm Owner","role":"tenant_admin","tenant_id":"b4000000-0000-0000-0000-000000000001"}',
  now(), now(), '','','','')  -- clock-real: auth.users stamps are real time
ON CONFLICT (id) DO NOTHING;

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('b4000000-0000-0000-0000-00000000cc01','b4000000-0000-0000-0000-000000000001','CoachRm Group')
ON CONFLICT (id) DO NOTHING;

INSERT INTO locations (id, tenant_id, name)
VALUES ('b4000000-0000-0000-0000-0000000010c1','b4000000-0000-0000-0000-000000000001','CoachRm Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id, is_active)
SELECT v.id, 'b4000000-0000-0000-0000-000000000001', co.id, v.title,
       v.dow::day_of_week, '09:00'::time, '10:00'::time,
       'b4000000-0000-0000-0000-0000000010c1', 30.00,
       'b4000000-0000-0000-0000-00000000cc01', TRUE
  FROM (VALUES
    ('b4000000-0000-0000-0000-0000000000c1'::uuid,'CoachRm Monday','monday'),
    ('b4000000-0000-0000-0000-0000000000c2'::uuid,'CoachRm Wednesday','wednesday')
  ) AS v(id, title, dow)
  JOIN coaches co ON co.profile_id = 'b4000000-0000-0000-0000-0000000000a1'
ON CONFLICT (id) DO NOTHING;

INSERT INTO tenant_levels (id, tenant_id, label, sort_order, note)
VALUES ('b4000000-0000-0000-0000-0000000001e1','b4000000-0000-0000-0000-000000000001',
        'CoachRm Level',1,'CoachRm water confidence')
ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, sort_order = EXCLUDED.sort_order,
                               note = EXCLUDED.note;

INSERT INTO tenant_level_skills (id, level_id, label, sort_order)
VALUES
  ('b4000000-0000-0000-0000-0000000005a2','b4000000-0000-0000-0000-0000000001e1','CoachRm Float',2),
  ('b4000000-0000-0000-0000-0000000005a1','b4000000-0000-0000-0000-0000000001e1','CoachRm Blow bubbles',1)
ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, sort_order = EXCLUDED.sort_order;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active, level_id)
VALUES
  ('b4000000-0000-0000-0000-0000000000d1','CoachRm Leaver','b4000000-0000-0000-0000-000000000001','assigned',TRUE,NULL),
  ('b4000000-0000-0000-0000-0000000000d2','CoachRm Stayer','b4000000-0000-0000-0000-000000000001','assigned',TRUE,'b4000000-0000-0000-0000-0000000001e1')
ON CONFLICT (id) DO UPDATE SET assignment_status = EXCLUDED.assignment_status,
                               is_active = EXCLUDED.is_active,
                               level_id = EXCLUDED.level_id;

DELETE FROM student_class_enrolments
 WHERE student_id IN ('b4000000-0000-0000-0000-0000000000d1','b4000000-0000-0000-0000-0000000000d2');
DELETE FROM audit_log
 WHERE tenant_id = 'b4000000-0000-0000-0000-000000000001'
   AND entity_id IN ('b4000000-0000-0000-0000-0000000000d1','b4000000-0000-0000-0000-0000000000d2');

INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES
  ('b4000000-0000-0000-0000-0000000000d1','b4000000-0000-0000-0000-0000000000c1',TRUE),
  ('b4000000-0000-0000-0000-0000000000d1','b4000000-0000-0000-0000-0000000000c2',TRUE),
  ('b4000000-0000-0000-0000-0000000000d2','b4000000-0000-0000-0000-0000000000c1',TRUE);

DO $$
DECLARE v_coach int; v_admin int; v_leaver int; v_monday int;
BEGIN
  SELECT count(*) INTO v_coach FROM coaches
   WHERE profile_id = 'b4000000-0000-0000-0000-0000000000a1';
  SELECT count(*) INTO v_admin FROM profiles
   WHERE id = 'b4000000-0000-0000-0000-0000000000a1' AND role <> 'coach';
  SELECT count(*) INTO v_leaver FROM student_class_enrolments
   WHERE student_id = 'b4000000-0000-0000-0000-0000000000d1' AND is_active;
  SELECT count(*) INTO v_monday FROM student_class_enrolments
   WHERE class_id = 'b4000000-0000-0000-0000-0000000000c1' AND is_active;
  IF v_coach <> 1 OR v_admin <> 0 OR v_leaver <> 2 OR v_monday <> 2 THEN
    RAISE EXCEPTION 'fixture: expected coach 1 / non-coach role 0 / Leaver enrolments 2 / Monday roster 2, got % / % / % / %',
      v_coach, v_admin, v_leaver, v_monday;
  END IF;
END $$;

COMMIT;
