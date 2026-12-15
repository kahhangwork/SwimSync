
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES
  ('00000000-0000-0000-0000-000000000000',
   'ad100000-0000-0000-0000-00000000a001',
   'authenticated', 'authenticated', 'adminpure@swimsync.test',
   crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Pure Co-admin","role":"tenant_admin","tenant_id":"70000000-0000-0000-0000-000000000001"}',
   NOW(), NOW(), '', '', '', ''),  -- clock-real: auth.users stamps are real time
  ('00000000-0000-0000-0000-000000000000',
   'ad100000-0000-0000-0000-00000000a002',
   'authenticated', 'authenticated', 'admincoach@swimsync.test',
   crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Coaching Co-admin","role":"tenant_admin","tenant_id":"70000000-0000-0000-0000-000000000001","is_coach":true}',
   NOW(), NOW(), '', '', '', ''),  -- clock-real: auth.users stamps are real time
  ('00000000-0000-0000-0000-000000000000',
   'ad100000-0000-0000-0000-00000000a003',
   'authenticated', 'authenticated', 'admindelete@swimsync.test',
   crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Deletable Admin","role":"tenant_admin","tenant_id":"70000000-0000-0000-0000-000000000001"}',
   NOW(), NOW(), '', '', '', ''),  -- clock-real: auth.users stamps are real time
  ('00000000-0000-0000-0000-000000000000',
   'ad100000-0000-0000-0000-00000000a004',
   'authenticated', 'authenticated', 'gatecoach@swimsync.test',
   crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Gate Coach","role":"coach","tenant_id":"70000000-0000-0000-0000-000000000001"}',
   NOW(), NOW(), '', '', '', ''),  -- clock-real: auth.users stamps are real time
  ('00000000-0000-0000-0000-000000000000',
   'ad100000-0000-0000-0000-00000000a005',
   'authenticated', 'authenticated', 'adminhistory@swimsync.test',
   crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Historic Admin","role":"tenant_admin","tenant_id":"70000000-0000-0000-0000-000000000001"}',
   NOW(), NOW(), '', '', '', '')  -- clock-real: auth.users stamps are real time
ON CONFLICT (id) DO NOTHING;

INSERT INTO audit_log (id, actor_id, action, entity_type, entity_id)
VALUES ('ad100000-0000-0000-0000-00000000ac01',
        'ad100000-0000-0000-0000-00000000a005',
        'driver_seed_history', 'Profile',
        'ad100000-0000-0000-0000-00000000a005')
ON CONFLICT (id) DO NOTHING;
