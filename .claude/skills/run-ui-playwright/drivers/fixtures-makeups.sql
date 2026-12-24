
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000','7e000000-0000-0000-0000-0000000000d1',
  'authenticated','authenticated','makeupvis-parent@swimsync.test',
  crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Makeupvis Parent","role":"parent"}',
  NOW(), NOW(), '', '', '', ''  -- clock-real: auth.users stamps are real time
) ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '70000000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id = '7e000000-0000-0000-0000-0000000000d1'
ON CONFLICT ON CONSTRAINT parent_tenants_parent_id_tenant_id_key DO NOTHING;

INSERT INTO locations (id, tenant_id, name) VALUES
  ('7e0c1a55-0000-0000-0000-0000000010c1','70000000-0000-0000-0000-000000000001','Makeup Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (
  id, coach_id, title, day_of_week, start_time, end_time,
  location_id, price_per_lesson, category_id
)
SELECT v.id, co.id, v.title, v.dow::day_of_week, v.t1::time, v.t2::time,
       '7e0c1a55-0000-0000-0000-0000000010c1', v.price, '7c000000-0000-0000-0000-000000000002'
FROM coaches co,
     (VALUES
       ('7e0c1a55-0000-0000-0000-000000000001'::uuid, 'Makeup Home Sunday',
        'sunday',   '09:00', '10:00', 20.00),
       ('7e0c1a55-0000-0000-0000-000000000002'::uuid, 'Makeup Host Saturday',
        'saturday', '23:00', '23:45', 25.00)
     ) AS v(id, title, dow, t1, t2, price)
WHERE co.profile_id = 'c0000000-0000-0000-0000-000000000001'
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active)
VALUES ('7e099999-0000-0000-0000-000000000001','Makeupvis Kid',
        '70000000-0000-0000-0000-000000000001','assigned', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '7e099999-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id = '7e000000-0000-0000-0000-0000000000d1'
ON CONFLICT (parent_id, student_id) DO NOTHING;

INSERT INTO student_class_enrolments (student_id, class_id, is_active)
SELECT '7e099999-0000-0000-0000-000000000001',
       '7e0c1a55-0000-0000-0000-000000000001', TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM student_class_enrolments
   WHERE student_id = '7e099999-0000-0000-0000-000000000001' AND is_active
);

INSERT INTO lesson_sessions (class_id, session_date, off_schedule_reason)
VALUES ('7e0c1a55-0000-0000-0000-000000000002',
        app_today(),
        'driver: make-up marking today')
ON CONFLICT (class_id, session_date) DO NOTHING;

SELECT
  (SELECT count(*) FROM students
    WHERE id = '7e099999-0000-0000-0000-000000000001')                    AS kid,
  (SELECT count(*) FROM classes
    WHERE id::text LIKE '7e0c1a55-%')                                     AS fixture_classes,
  (SELECT count(*) FROM student_class_enrolments
    WHERE student_id = '7e099999-0000-0000-0000-000000000001'
      AND is_active)                                                      AS enrolment;
