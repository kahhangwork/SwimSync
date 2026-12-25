BEGIN;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','ac880000-0000-0000-0000-0000000000b1',
   'authenticated','authenticated','privacy-family@swimsync.test',
   crypt('password123', gen_salt('bf')), '2026-01-05 10:00+08', '{"provider":"email"}',
   '{"full_name":"Privacy Family","role":"parent"}',
   '2026-01-05 10:00+08', '2026-01-05 10:00+08', '','','','')
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '70000000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id = 'ac880000-0000-0000-0000-0000000000b1'
ON CONFLICT DO NOTHING;

DELETE FROM private.privacy_records WHERE profile_id = 'ac880000-0000-0000-0000-0000000000b1';
INSERT INTO private.privacy_records (profile_id, kind, version)
VALUES ('ac880000-0000-0000-0000-0000000000b1', 'joined_before', private.privacy_version());

DELETE FROM auth.users WHERE email IN
  ('privacy-new@swimsync.test', 'privacy-old-site@swimsync.test', 'privacy-invited@swimsync.test');

COMMIT;
