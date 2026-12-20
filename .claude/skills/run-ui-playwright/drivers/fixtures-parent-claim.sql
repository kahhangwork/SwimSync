
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  'c1a00000-0000-0000-0000-00000000d001',
  'authenticated', 'authenticated', 'claimparent@swimsync.test',
  crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Claim Parent","role":"parent"}',
  NOW(), NOW(), '', '', '', ''  -- clock-real: auth.users stamps are real time
) ON CONFLICT (id) DO NOTHING;

UPDATE profiles SET phone = '+6591234567'
 WHERE id = 'c1a00000-0000-0000-0000-00000000d001';

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '70000000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id = 'c1a00000-0000-0000-0000-00000000d001'
ON CONFLICT ON CONSTRAINT parent_tenants_parent_id_tenant_id_key DO NOTHING;

INSERT INTO students (
  id, full_name, date_of_birth, tenant_id, assignment_status, is_active,
  provisional_contact_name, provisional_contact_phone
) VALUES (
  'c1a00000-0000-0000-0000-00000000e001',
  'Ethan Tan Wei Ming', NULL,
  '70000000-0000-0000-0000-000000000001', 'unassigned', TRUE,
  'Claim Parent', '+6591234567'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO lesson_sessions (id, class_id, session_date)
SELECT 'c1a00000-0000-0000-0000-00000000f001',
       c.id,
       app_today()
         - ((EXTRACT(DOW FROM app_today())::int + 1) % 7)
  FROM classes c
 WHERE c.title = 'Saturday Beginners'
   AND c.tenant_id = '70000000-0000-0000-0000-000000000001'
ON CONFLICT (id) DO NOTHING;

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('c1a00000-0000-0000-0000-00000000f001',
        'c1a00000-0000-0000-0000-00000000e001',
        'trial_free', 'c0000000-0000-0000-0000-000000000001')
ON CONFLICT (lesson_session_id, student_id) DO NOTHING;

SELECT 'fixture ready: Ethan Tan Wei Ming is unclaimed with 1 lesson marked' AS status;
