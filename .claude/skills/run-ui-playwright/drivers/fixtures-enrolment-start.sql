
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000','e5e50000-0000-0000-0000-0000000000c1',
  'authenticated','authenticated','es-coach-ana@swimsync.test',
  crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"ES Coach Ana","role":"coach","tenant_id":"70000000-0000-0000-0000-000000000001"}',
  NOW(), NOW(), '', '', '', ''  -- clock-real: auth.users stamps are real time
) ON CONFLICT (id) DO NOTHING;

INSERT INTO locations (id, tenant_id, name) VALUES
  ('e5e50000-0000-0000-0000-0000000010c1','70000000-0000-0000-0000-000000000001','ES Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (
  id, coach_id, title, day_of_week, start_time, end_time,
  location_id, price_per_lesson, category_id, capacity, colour
)
SELECT 'e5e50000-0000-0000-0000-000000000001', co.id, 'ES Squad',
       lower(trim(to_char(app_today(), 'FMDay')))::day_of_week,
       '06:00'::time, '06:45'::time, 'e5e50000-0000-0000-0000-0000000010c1', 30.00,
       '7c000000-0000-0000-0000-000000000002', 6, 'sky'
  FROM coaches co
 WHERE co.profile_id = 'e5e50000-0000-0000-0000-0000000000c1'
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active) VALUES
  ('e5e50000-0000-0000-0000-00000000d001','ES Dana','70000000-0000-0000-0000-000000000001','unassigned',TRUE)
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  t  uuid := '70000000-0000-0000-0000-000000000001';
  d2 date := app_today() - 14;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM classes WHERE id = 'e5e50000-0000-0000-0000-000000000001') THEN
    RAISE EXCEPTION 'fixtures-enrolment-start: the class did not load';
  END IF;
  IF EXISTS (SELECT 1 FROM student_class_enrolments WHERE student_id = 'e5e50000-0000-0000-0000-00000000d001') THEN
    RAISE EXCEPTION 'fixtures-enrolment-start: ES Dana already has an enrolment — run the teardown first';
  END IF;
  IF d2 < markable_floor(t) THEN
    RAISE EXCEPTION 'fixtures-enrolment-start: D2 % is below the marking floor %', d2, markable_floor(t);
  END IF;
END $$;
