\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('a7f10000-0000-0000-7000-000000000001','progress-flow','Tideway Swim','SWIM-PRFL')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id::uuid, 'authenticated', 'authenticated', v.email,
       crypt('password123', gen_salt('bf')), app_now(), '{"provider":"email","providers":["email"]}',
       v.meta::jsonb, app_now(), app_now(), '', '', '', ''
  FROM (VALUES
   ('a7f10000-0000-0000-0000-0000000000a1','progress-flow-owner@swimsync.test',
    '{"full_name":"Olive Tideway","role":"tenant_admin","is_coach":true,"tenant_id":"a7f10000-0000-0000-7000-000000000001"}'),
   ('a7f10000-0000-0000-0000-0000000000a2','progress-flow-coach@swimsync.test',
    '{"full_name":"Finn Tideway","role":"coach","tenant_id":"a7f10000-0000-0000-7000-000000000001"}'),
   ('a7f10000-0000-0000-0000-0000000000b1','progress-flow-parent@swimsync.test',
    '{"full_name":"Petra Flow","role":"parent"}')
  ) AS v(id, email, meta)
ON CONFLICT (id) DO NOTHING;

UPDATE tenants SET owner_profile_id = 'a7f10000-0000-0000-0000-0000000000a1'
 WHERE id = 'a7f10000-0000-0000-7000-000000000001'
   AND owner_profile_id IS DISTINCT FROM 'a7f10000-0000-0000-0000-0000000000a1';

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('a7f10000-0000-0000-0000-00000000cc01','a7f10000-0000-0000-7000-000000000001','Tideway Group')
ON CONFLICT (id) DO NOTHING;
INSERT INTO locations (id, tenant_id, name)
VALUES ('a7f10000-0000-0000-0000-0000000010c1','a7f10000-0000-0000-7000-000000000001','Tideway Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id, is_active)
SELECT v.id::uuid, 'a7f10000-0000-0000-7000-000000000001', co.id, v.title,
       lower(trim(to_char(app_today() + v.ahead, 'FMDay')))::day_of_week, '16:00', '16:45',
       'a7f10000-0000-0000-0000-0000000010c1', 30.00, 'a7f10000-0000-0000-0000-00000000cc01', TRUE
  FROM (VALUES
    ('a7f10000-0000-0000-0000-0000000000c1','Minnows','a7f10000-0000-0000-0000-0000000000a2', 1),
    ('a7f10000-0000-0000-0000-0000000000c2','Marlins','a7f10000-0000-0000-0000-0000000000a1', 2)
  ) AS v(id, title, coach, ahead)
  JOIN coaches co ON co.profile_id = v.coach::uuid
ON CONFLICT (id) DO UPDATE SET day_of_week = EXCLUDED.day_of_week, is_active = TRUE;

INSERT INTO students (id, full_name, date_of_birth, tenant_id, assignment_status, is_active)
VALUES ('a7f10000-0000-0000-0000-0000000000d1','Mia Flow','2019-05-14','a7f10000-0000-0000-7000-000000000001','assigned',TRUE),
       ('a7f10000-0000-0000-0000-0000000000d2','Leo Flow','2017-09-02','a7f10000-0000-0000-7000-000000000001','assigned',TRUE)
ON CONFLICT (id) DO UPDATE SET is_active = TRUE, assignment_status = 'assigned';

DELETE FROM progress_updates WHERE tenant_id = 'a7f10000-0000-0000-7000-000000000001';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE 'a7f10000-%';
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
VALUES ('a7f10000-0000-0000-0000-0000000000d1','a7f10000-0000-0000-0000-0000000000c1', TRUE, app_now()),
       ('a7f10000-0000-0000-0000-0000000000d2','a7f10000-0000-0000-0000-0000000000c2', TRUE, app_now());

INSERT INTO parent_tenants (parent_id, tenant_id, is_active)
SELECT p.id, 'a7f10000-0000-0000-7000-000000000001', TRUE
  FROM parents p WHERE p.profile_id = 'a7f10000-0000-0000-0000-0000000000b1'
ON CONFLICT (parent_id, tenant_id) DO NOTHING;
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, s.id FROM parents p, students s
 WHERE p.profile_id = 'a7f10000-0000-0000-0000-0000000000b1' AND s.id::text LIKE 'a7f10000-%'
   AND NOT EXISTS (SELECT 1 FROM parent_students ps WHERE ps.parent_id = p.id AND ps.student_id = s.id);

DO $$
DECLARE
  v_got text;
BEGIN
  SELECT (SELECT count(*) FROM classes WHERE id::text LIKE 'a7f10000-%')
      || '|' || (SELECT count(*) FROM parent_students WHERE student_id::text LIKE 'a7f10000-%')
      || '|' || (SELECT count(*) FROM progress_updates WHERE student_id::text LIKE 'a7f10000-%')
      || '|' || (SELECT string_agg(role::text, ',' ORDER BY id) FROM profiles WHERE id::text LIKE 'a7f10000-%')
    INTO v_got;
  IF v_got IS DISTINCT FROM '2|2|0|tenant_admin,coach,parent' THEN
    RAISE EXCEPTION 'fixture: got %', v_got;
  END IF;
END $$;

COMMIT;
