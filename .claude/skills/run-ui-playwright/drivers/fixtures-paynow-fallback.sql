
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES
  ('00000000-0000-0000-0000-000000000000',
   'b1000000-0000-0000-0000-0000000000f1',
   'authenticated', 'authenticated', 'parent-pnfb@swimsync.test',
   crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Pat Fallback","role":"parent"}',
   NOW(), NOW(), '', '', '', ''),  -- clock-real: auth.users stamps are real time
  ('00000000-0000-0000-0000-000000000000',
   'b1000000-0000-0000-0000-0000000000f2',
   'authenticated', 'authenticated', 'coach-pnfb@swimsync.test',
   crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Pnfb Coach","role":"coach","tenant_id":"70000000-0000-0000-0000-000000000001"}',
   NOW(), NOW(), '', '', '', '')  -- clock-real: auth.users stamps are real time
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '70000000-0000-0000-0000-000000000001'
FROM parents p WHERE p.profile_id = 'b1000000-0000-0000-0000-0000000000f1'
ON CONFLICT (parent_id, tenant_id) DO NOTHING;

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('cf000000-0000-0000-0000-0000000000f1',
        '70000000-0000-0000-0000-000000000001', 'PnFb Group')
ON CONFLICT (id) DO NOTHING;

INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count,
                              rate_per_lesson, validity_months)
VALUES ('df000000-0000-0000-0000-0000000000f1',
        '70000000-0000-0000-0000-000000000001',
        'PnFb 4 Lesson Pack', 'cf000000-0000-0000-0000-0000000000f1',
        4, 45.00, 6)
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status)
SELECT 'ef000000-0000-0000-0000-0000000000f1',
       '70000000-0000-0000-0000-000000000001', p.id,
       'df000000-0000-0000-0000-0000000000f1', 'pending'
FROM parents p WHERE p.profile_id = 'b1000000-0000-0000-0000-0000000000f1'
  AND NOT EXISTS (SELECT 1 FROM parent_packages pp
                   WHERE pp.id = 'ef000000-0000-0000-0000-0000000000f1');
