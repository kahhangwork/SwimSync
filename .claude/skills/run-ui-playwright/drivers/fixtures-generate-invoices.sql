BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code, paynow_mobile)
VALUES ('9e1a0000-0000-0000-0000-000000000001', 'generate-driver', 'Generate Driver Swim', 'SWIM-GENR', '91234567')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','9e1a0000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','generate-driver-admin@swimsync.test',
   crypt('password123', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Generate Driver Admin","role":"tenant_admin","is_coach":true,"tenant_id":"9e1a0000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','9e1a0000-0000-0000-0000-0000000000b1',
   'authenticated','authenticated','generate-driver-parent@swimsync.test',
   crypt('password123', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Generate Driver Parent","role":"parent"}',
   app_now(), app_now(), '','','','')
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '9e1a0000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id = '9e1a0000-0000-0000-0000-0000000000b1'
ON CONFLICT DO NOTHING;

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('9e1a0000-0000-0000-0000-0000000000c0', '9e1a0000-0000-0000-0000-000000000001', 'Generate Group')
ON CONFLICT (id) DO NOTHING;
INSERT INTO locations (id, tenant_id, name)
VALUES ('9e1a0000-0000-0000-0000-0000000010c1', '9e1a0000-0000-0000-0000-000000000001', 'Generate Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, coach_id, tenant_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT '9e1a0000-0000-0000-0000-0000000000c1', co.id, '9e1a0000-0000-0000-0000-000000000001',
       'Generate Driver Class', 'saturday', '10:00', '11:00',
       '9e1a0000-0000-0000-0000-0000000010c1', 40.00, '9e1a0000-0000-0000-0000-0000000000c0'
  FROM coaches co WHERE co.profile_id = '9e1a0000-0000-0000-0000-0000000000a1'
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('9e1a0000-0000-0000-0000-0000000000d1', 'Generate Ana', 'assigned', '9e1a0000-0000-0000-0000-000000000001'),
  ('9e1a0000-0000-0000-0000-0000000000d2', 'Generate Ben', 'assigned', '9e1a0000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, s.id
  FROM parents p
  JOIN students s ON s.tenant_id = '9e1a0000-0000-0000-0000-000000000001'
 WHERE p.profile_id = '9e1a0000-0000-0000-0000-0000000000b1'
ON CONFLICT DO NOTHING;

DO $$
DECLARE
  v_class UUID := '9e1a0000-0000-0000-0000-0000000000c1';
  v_end   DATE := (date_trunc('month', app_today()) - INTERVAL '1 day')::date;
  v_last  DATE;
BEGIN
  v_last := v_end - ((EXTRACT(DOW FROM v_end)::int + 1) % 7);

  INSERT INTO student_class_enrolments (id, student_id, class_id, enrolled_at)
  SELECT x.id::uuid, x.sid::uuid, v_class, (v_last - 7)::timestamp AT TIME ZONE 'Asia/Singapore'
    FROM (VALUES ('9e1a0000-0000-0000-0000-0000000000e1', '9e1a0000-0000-0000-0000-0000000000d1'),
                 ('9e1a0000-0000-0000-0000-0000000000e2', '9e1a0000-0000-0000-0000-0000000000d2')) AS x(id, sid)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO lesson_sessions (id, class_id, session_date)
  VALUES ('9e1a0000-0000-0000-0000-0000000000f1', v_class, v_last - 7)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
  SELECT '9e1a0000-0000-0000-0000-0000000000f1', s.id, 'present', '9e1a0000-0000-0000-0000-0000000000a1'
    FROM students s WHERE s.tenant_id = '9e1a0000-0000-0000-0000-000000000001'
  ON CONFLICT DO NOTHING;
END $$;

COMMIT;
