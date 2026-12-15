
BEGIN;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','ac100000-0000-0000-0000-0000000000b1',
   'authenticated','authenticated','app-auth-parent@swimsync.test',
   crypt('password123', gen_salt('bf')), now(), '{"provider":"email"}',  -- clock-real: auth.users stamps are real time
   '{"full_name":"App Auth Parent","role":"parent"}',
   now(), now(), '','','','')  -- clock-real: auth.users stamps are real time
ON CONFLICT (id) DO NOTHING;

UPDATE auth.users SET encrypted_password = crypt('password123', gen_salt('bf')),
                      recovery_sent_at = NULL
 WHERE id = 'ac100000-0000-0000-0000-0000000000b1';

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '70000000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id = 'ac100000-0000-0000-0000-0000000000b1'
ON CONFLICT DO NOTHING;

INSERT INTO students (id, full_name, date_of_birth, assignment_status, is_active, tenant_id)
VALUES ('ac100000-0000-0000-0000-0000000000d1','Auth Driver Kid','2018-05-05',
        'assigned', TRUE, '70000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'ac100000-0000-0000-0000-0000000000d1'
  FROM parents p WHERE p.profile_id = 'ac100000-0000-0000-0000-0000000000b1'
ON CONFLICT DO NOTHING;

DO $$
DECLARE v_class UUID;
BEGIN
  SELECT c.id INTO v_class
    FROM classes c JOIN coaches co ON co.id = c.coach_id
    JOIN profiles pr ON pr.id = co.profile_id
   WHERE c.title = 'Saturday Beginners' AND pr.email = 'coach@swimsync.test';
  IF v_class IS NULL THEN
    RAISE EXCEPTION 'seed class "Saturday Beginners" (coach@swimsync.test) is missing — is the database seeded?';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM student_class_enrolments
                  WHERE student_id = 'ac100000-0000-0000-0000-0000000000d1' AND is_active) THEN
    INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
    VALUES ('ac100000-0000-0000-0000-0000000000d1', v_class, app_now() - interval '30 days', TRUE);
  END IF;
END $$;

DELETE FROM audit_log WHERE actor_id IN
  (SELECT id FROM auth.users WHERE email = 'app-auth-invite@swimsync.test');
DELETE FROM parent_tenants WHERE parent_id IN
  (SELECT p.id FROM parents p JOIN auth.users u ON u.id = p.profile_id
    WHERE u.email = 'app-auth-invite@swimsync.test');
DELETE FROM parents WHERE profile_id IN
  (SELECT id FROM auth.users WHERE email = 'app-auth-invite@swimsync.test');
DELETE FROM profiles WHERE id IN
  (SELECT id FROM auth.users WHERE email = 'app-auth-invite@swimsync.test');
DELETE FROM auth.users WHERE email = 'app-auth-invite@swimsync.test';

COMMIT;
