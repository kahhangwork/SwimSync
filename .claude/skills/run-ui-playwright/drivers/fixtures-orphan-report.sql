
INSERT INTO tenants (id, slug, display_name, join_code, created_at) VALUES
  ('ab000000-0000-0000-7000-000000000001','orphanrpt','OrphanRpt Business','SWIM-ORPH', now())  -- clock-real: tenants.created_at is a real stamp (column default now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES
  ('00000000-0000-0000-0000-000000000000',
   'ab100000-0000-0000-0000-0000000000a1',
   'authenticated', 'authenticated', 'orphan-admin@swimsync.test',
   crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"OrphanRpt Admin","role":"tenant_admin","tenant_id":"ab000000-0000-0000-7000-000000000001"}',
   NOW(), NOW(), '', '', '', ''),  -- clock-real: auth.users stamps are real time
  ('00000000-0000-0000-0000-000000000000',
   'ab100000-0000-0000-0000-0000000000c1',
   'authenticated', 'authenticated', 'orphan-coach@swimsync.test',
   crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"OrphanRpt Coach","role":"coach","tenant_id":"ab000000-0000-0000-7000-000000000001"}',
   NOW(), NOW(), '', '', '', '')  -- clock-real: auth.users stamps are real time
ON CONFLICT (id) DO NOTHING;

INSERT INTO class_categories (tenant_id, name)
SELECT 'ab000000-0000-0000-7000-000000000001', 'Default Group'
 WHERE NOT EXISTS (
   SELECT 1 FROM class_categories
    WHERE tenant_id = 'ab000000-0000-0000-7000-000000000001'
      AND lower(trim(name)) = 'default group');

INSERT INTO locations (id, tenant_id, name) VALUES
  ('ab000000-1111-0000-0000-0000000010c1','ab000000-0000-0000-7000-000000000001','OrphanRpt Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id)
SELECT
  'ab000000-1111-0000-0000-000000000001',
  'ab000000-0000-0000-7000-000000000001',
  (SELECT c.id FROM coaches c
    WHERE c.profile_id = 'ab100000-0000-0000-0000-0000000000c1'),
  'OrphanRpt Lane',
  (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
    )[EXTRACT(DOW FROM (date_trunc('month', (app_now() AT TIME ZONE 'Asia/Singapore'))
       - INTERVAL '1 month' + INTERVAL '7 days'))::int + 1]::day_of_week,
  '16:00', '17:00', 'ab000000-1111-0000-0000-0000000010c1', 30,
  (SELECT id FROM class_categories
    WHERE tenant_id = 'ab000000-0000-0000-7000-000000000001'
      AND lower(trim(name)) = 'default group')
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, tenant_id) VALUES
  ('ab500000-0000-0000-0000-000000000001','OrphanRpt Two Lessons','ab000000-0000-0000-7000-000000000001'),
  ('ab500000-0000-0000-0000-000000000002','OrphanRpt One Lesson','ab000000-0000-0000-7000-000000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO billing_periods (billing_month, tenant_id, invoices_issued)
SELECT to_char((app_now() AT TIME ZONE 'Asia/Singapore') - INTERVAL '1 month', 'YYYY-MM'),
       'ab000000-0000-0000-7000-000000000001', 0
ON CONFLICT (tenant_id, billing_month) DO NOTHING;

INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time)
SELECT v.id, 'ab000000-1111-0000-0000-000000000001', v.d, '16:00', '17:00'
FROM (VALUES
  ('ab400000-0000-0000-0000-00000000000b'::uuid,
   (date_trunc('month', (app_now() AT TIME ZONE 'Asia/Singapore'))
      - INTERVAL '1 month' + INTERVAL '7 days')::date),
  ('ab400000-0000-0000-0000-00000000000c'::uuid,
   (date_trunc('month', (app_now() AT TIME ZONE 'Asia/Singapore'))
      - INTERVAL '1 month' + INTERVAL '14 days')::date)
) AS v(id, d)
ON CONFLICT (id) DO NOTHING;

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('ab400000-0000-0000-0000-00000000000b','ab500000-0000-0000-0000-000000000001','present','ab100000-0000-0000-0000-0000000000c1'),
  ('ab400000-0000-0000-0000-00000000000c','ab500000-0000-0000-0000-000000000001','present','ab100000-0000-0000-0000-0000000000c1'),
  ('ab400000-0000-0000-0000-00000000000b','ab500000-0000-0000-0000-000000000002','present','ab100000-0000-0000-0000-0000000000c1')
ON CONFLICT (lesson_session_id, student_id) DO NOTHING;
