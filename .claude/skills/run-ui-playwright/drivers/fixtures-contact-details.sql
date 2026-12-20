
\set tenant '''70000000-0000-0000-0000-000000000001'''

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  'cd000000-0000-0000-0000-0000000000a1',
  'authenticated', 'authenticated', 'cdparenta@swimsync.test',
  crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Priya Raman","role":"parent"}',
  NOW(), NOW(), '', '', '', ''  -- clock-real: auth.users stamps are real time
) ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  'cd000000-0000-0000-0000-0000000000b1',
  'authenticated', 'authenticated', 'cdparentb@swimsync.test',
  crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Marcus Chen","role":"parent"}',
  NOW(), NOW(), '', '', '', ''  -- clock-real: auth.users stamps are real time
) ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  'cd000000-0000-0000-0000-0000000000c1',
  'authenticated', 'authenticated', 'cdparentc@swimsync.test',
  crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Devi Raman","role":"parent"}',
  NOW(), NOW(), '', '', '', ''  -- clock-real: auth.users stamps are real time
) ON CONFLICT (id) DO NOTHING;

UPDATE profiles SET full_name = 'Devi Raman', phone = '+6582223333'
 WHERE id = 'cd000000-0000-0000-0000-0000000000c1';

UPDATE profiles SET full_name = 'Priya Raman', phone = '+6581234567'
 WHERE id = 'cd000000-0000-0000-0000-0000000000a1';
UPDATE profiles SET full_name = 'Marcus Chen', phone = '+6598765432'
 WHERE id = 'cd000000-0000-0000-0000-0000000000b1';

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, :tenant FROM parents p
 WHERE p.profile_id IN ('cd000000-0000-0000-0000-0000000000a1',
                        'cd000000-0000-0000-0000-0000000000b1')
ON CONFLICT ON CONSTRAINT parent_tenants_parent_id_tenant_id_key DO NOTHING;

INSERT INTO students (id, full_name, date_of_birth, tenant_id, assignment_status, is_active)
VALUES
  ('cd000000-0000-0000-0000-000000000011', 'Wanda Unclaimed',   '2017-03-04', :tenant, 'unassigned', TRUE),
  ('cd000000-0000-0000-0000-000000000022', 'Xavier Claimedkid', '2016-05-06', :tenant, 'assigned',   TRUE),
  ('cd000000-0000-0000-0000-000000000033', 'Yolanda Noclass',   '2018-07-08', :tenant, 'unassigned', TRUE),
  ('cd000000-0000-0000-0000-000000000044', 'Zane Pendingclaim', '2015-09-10', :tenant, 'unassigned', TRUE)
ON CONFLICT (id) DO NOTHING;

SELECT private.seed_legacy_phone('public.students','cd000000-0000-0000-0000-000000000011','964');
UPDATE students SET
  provisional_contact_name  = 'Old Contact Name',
  provisional_contact_email = 'old@example.com'
 WHERE id = 'cd000000-0000-0000-0000-000000000011';

UPDATE students SET
  provisional_contact_name  = 'Locked Contact',
  provisional_contact_phone = '+6591110000',
  provisional_contact_email = 'locked@example.com'
 WHERE id = 'cd000000-0000-0000-0000-000000000044';

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'cd000000-0000-0000-0000-000000000022'
  FROM parents p WHERE p.profile_id = 'cd000000-0000-0000-0000-0000000000a1'
ON CONFLICT DO NOTHING;

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'cd000000-0000-0000-0000-000000000033'
  FROM parents p WHERE p.profile_id = 'cd000000-0000-0000-0000-0000000000b1'
ON CONFLICT DO NOTHING;

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'cd000000-0000-0000-0000-000000000022'
  FROM parents p WHERE p.profile_id = 'cd000000-0000-0000-0000-0000000000c1'
ON CONFLICT DO NOTHING;

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, :tenant FROM parents p
 WHERE p.profile_id = 'cd000000-0000-0000-0000-0000000000c1'
ON CONFLICT ON CONSTRAINT parent_tenants_parent_id_tenant_id_key DO NOTHING;

INSERT INTO student_class_enrolments (student_id, class_id)
SELECT 'cd000000-0000-0000-0000-000000000022', c.id
  FROM classes c
 WHERE c.title = 'Saturday Beginners' AND c.tenant_id = :tenant
ON CONFLICT DO NOTHING;

DELETE FROM student_claims WHERE student_id = 'cd000000-0000-0000-0000-000000000044';

INSERT INTO student_claims (
  tenant_id, student_id, parent_id, claimed_name, claimed_dob,
  certainty, match_reason, status
)
SELECT :tenant, 'cd000000-0000-0000-0000-000000000044', p.id,
       'Zane Pendingclaim', '2015-09-10', 'confirmed', 'phone', 'pending'
  FROM parents p WHERE p.profile_id = 'cd000000-0000-0000-0000-0000000000b1';

SELECT 'fixture ready: Wanda (editable, phone 964) · Xavier (claimed+enrolled) · Yolanda (claimed, no class, own parent) · Zane (pending claim)' AS status;
