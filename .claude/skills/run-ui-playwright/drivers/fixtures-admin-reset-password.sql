
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('d6000000-0000-0000-0000-000000000001','admin-reset','AdmReset Swim','SWIM-ARST')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES ('00000000-0000-0000-0000-000000000000','d6000000-0000-0000-0000-0000000000a1',
  'authenticated','authenticated','admin-reset-owner@swimsync.test',
  crypt('password123', gen_salt('bf')), now(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"AdmReset Owner","role":"tenant_admin","tenant_id":"d6000000-0000-0000-0000-000000000001"}',
  now(), now(), '','','','')  -- clock-real: auth.users stamps are real time
ON CONFLICT (id) DO UPDATE
   SET encrypted_password = crypt('password123', gen_salt('bf')),
       recovery_token     = '',
       updated_at         = now();  -- clock-real: auth.users stamps are real time

UPDATE tenants SET owner_profile_id = 'd6000000-0000-0000-0000-0000000000a1'
 WHERE id = 'd6000000-0000-0000-0000-000000000001'
   AND owner_profile_id IS DISTINCT FROM 'd6000000-0000-0000-0000-0000000000a1';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM auth.users u JOIN profiles p ON p.id = u.id
     WHERE u.id = 'd6000000-0000-0000-0000-0000000000a1'
       AND u.encrypted_password = crypt('password123', u.encrypted_password)
       AND p.role = 'tenant_admin'
       AND p.tenant_id = 'd6000000-0000-0000-0000-000000000001'
  ) THEN
    RAISE EXCEPTION 'fixtures-admin-reset-password: admin-reset-owner is not a tenant_admin holding password123';
  END IF;
END $$;

COMMIT;
