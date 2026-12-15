
INSERT INTO locations (id, tenant_id, name) VALUES
  ('c6000000-0000-0000-0000-0000000010c1','70000000-0000-0000-0000-000000000001','MultiCls Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id,
                     is_active)
SELECT v.id, '70000000-0000-0000-0000-000000000001', co.id, v.title,
       v.dow::day_of_week, v.st::time, v.et::time, 'c6000000-0000-0000-0000-0000000010c1', 40.00,
       '7c000000-0000-0000-0000-000000000002', TRUE
  FROM (VALUES
    ('c6000000-0000-0000-0000-00000000000a'::uuid,'MultiCls Monday','monday','17:00','18:00'),
    ('c6000000-0000-0000-0000-00000000000b'::uuid,'MultiCls Wednesday','wednesday','17:00','18:00'),
    ('c6000000-0000-0000-0000-00000000000c'::uuid,'MultiCls Clash','monday','17:30','18:30')
  ) AS v(id, title, dow, st, et)
 CROSS JOIN coaches co
 WHERE co.profile_id = 'c0000000-0000-0000-0000-000000000001'
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  'c6000000-0000-0000-0000-00000000000d',
  'authenticated', 'authenticated', 'multicls-parent@swimsync.test',
  crypt('password123', gen_salt('bf')),
  NOW(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"MultiCls Parent","role":"parent"}',
  NOW(), NOW(), '', '', '', ''  -- clock-real: auth.users stamps are real time
) ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '70000000-0000-0000-0000-000000000001'
  FROM parents p
 WHERE p.profile_id = 'c6000000-0000-0000-0000-00000000000d'
ON CONFLICT DO NOTHING;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active)
VALUES
  ('c6000000-0000-0000-0000-00000000000e'::uuid,'MultiCls Amelia',
   '70000000-0000-0000-0000-000000000001','assigned', TRUE),
  ('c6000000-0000-0000-0000-00000000000f'::uuid,'MultiCls Ben',
   '70000000-0000-0000-0000-000000000001','assigned', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, v.sid
  FROM (VALUES
    ('c6000000-0000-0000-0000-00000000000e'::uuid),
    ('c6000000-0000-0000-0000-00000000000f'::uuid)
  ) AS v(sid)
 CROSS JOIN parents p
 WHERE p.profile_id = 'c6000000-0000-0000-0000-00000000000d'
ON CONFLICT DO NOTHING;

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT v.student_id, v.class_id, v.enrolled_at, TRUE
  FROM (VALUES
    ('c6000000-0000-0000-0000-00000000000e'::uuid,
     'c6000000-0000-0000-0000-00000000000a'::uuid,
     '2026-05-04 12:00:00+08'::timestamptz),
    ('c6000000-0000-0000-0000-00000000000e'::uuid,
     'c6000000-0000-0000-0000-00000000000b'::uuid,
     '2026-05-06 12:00:00+08'::timestamptz),
    ('c6000000-0000-0000-0000-00000000000f'::uuid,
     'c6000000-0000-0000-0000-00000000000a'::uuid,
     '2026-05-04 12:00:00+08'::timestamptz)
  ) AS v(student_id, class_id, enrolled_at)
 WHERE NOT EXISTS (
   SELECT 1 FROM student_class_enrolments e
    WHERE e.student_id = v.student_id AND e.class_id = v.class_id
 );

SELECT s.full_name, count(*) AS active_classes
  FROM student_class_enrolments e
  JOIN students s ON s.id = e.student_id
 WHERE e.is_active AND s.full_name LIKE 'MultiCls %'
 GROUP BY s.full_name ORDER BY 1;
