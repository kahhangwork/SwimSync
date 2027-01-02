\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('d9200000-0000-0000-0000-000000000001', 'two-step', 'TwoStep Swim', 'SWIM-TWOS')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id::uuid, 'authenticated', 'authenticated', v.email,
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}', v.meta::jsonb,
  app_now(), app_now(), '', '', '', ''
FROM (VALUES
  ('d9200000-0000-0000-0000-0000000000a1', 'two-step-owner@swimsync.test',
   '{"full_name":"TwoStep Owner","role":"tenant_admin","tenant_id":"d9200000-0000-0000-0000-000000000001"}'),
  ('d9200000-0000-0000-0000-0000000000a2', 'two-step-platform@swimsync.test',
   '{"full_name":"TwoStep Platform","role":"platform_admin"}')) v(id, email, meta)
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', 'd9200000-0000-0000-0000-0000000000a3', 'authenticated', 'authenticated',
  'two-step-admin@swimsync.test', crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  jsonb_build_object('full_name', 'TwoStep Admin', 'role', 'tenant_admin',
    'tenant_id', r.tenant_id, 'admin_role_id', r.id),
  app_now(), app_now(), '', '', '', ''
FROM tenant_roles r
WHERE r.tenant_id = 'd9200000-0000-0000-0000-000000000001' AND r.standard_key IS NOT NULL
  AND (SELECT count(*) FROM tenant_role_permissions p WHERE p.role_id = r.id AND p.level = 'edit'
        AND p.area IN ('operations', 'billing', 'profile', 'admins')) = 4
ORDER BY r.name LIMIT 1
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, tenant_id, full_name, gender, assignment_status, is_active)
VALUES ('d9200000-0000-0000-0000-000000000101', 'd9200000-0000-0000-0000-000000000001', 'TwoStep Child', 'female', 'unassigned', true)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF (SELECT count(*) FROM profiles WHERE id::text LIKE 'd9200000-%' AND role IN ('tenant_admin', 'platform_admin')) <> 3
     OR EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id::text LIKE 'd9200000-%')
     OR EXISTS (SELECT 1 FROM private.two_step_required) THEN
    RAISE EXCEPTION 'fixtures-two-step: needs three admins, no authenticators and the switch off';
  END IF;
END $$;

COMMIT;
