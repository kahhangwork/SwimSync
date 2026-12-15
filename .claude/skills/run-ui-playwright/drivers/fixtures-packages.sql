
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  'c9000000-0000-0000-7000-000000000001',
  'authenticated', 'authenticated', 'parent-pkg@swimsync.test',
  crypt('password123', gen_salt('bf')),
  NOW(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Paula Package","role":"parent"}',
  NOW(), NOW(), '', '', '', ''  -- clock-real: auth.users stamps are real time
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '70000000-0000-0000-0000-000000000001'
FROM parents p WHERE p.profile_id = 'c9000000-0000-0000-7000-000000000001'
ON CONFLICT (parent_id, tenant_id) DO NOTHING;

INSERT INTO students (id, full_name, date_of_birth, assignment_status, is_active, tenant_id)
VALUES ('c5000000-0000-0000-7000-000000000001', 'Pablo Package', '2018-03-03',
        'assigned', true, '70000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'c5000000-0000-0000-7000-000000000001'
FROM parents p WHERE p.profile_id = 'c9000000-0000-0000-7000-000000000001'
ON CONFLICT (parent_id, student_id) DO NOTHING;

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT 'c5000000-0000-0000-7000-000000000001', c.id, app_now() - interval '60 days', true
FROM classes c WHERE c.title = 'Saturday Beginners'
  AND NOT EXISTS (SELECT 1 FROM student_class_enrolments e
                   WHERE e.student_id = 'c5000000-0000-0000-7000-000000000001'
                     AND e.class_id = c.id AND e.is_active);

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('cc100000-0000-0000-0000-000000000001',
        '70000000-0000-0000-0000-000000000001', 'Group')
ON CONFLICT (id) DO NOTHING;
UPDATE classes SET category_id = 'cc100000-0000-0000-0000-000000000001'
 WHERE title = 'Saturday Beginners';

INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count,
                              rate_per_lesson, validity_months) VALUES
  ('dd100000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001',
   '10 Group Lessons', 'cc100000-0000-0000-0000-000000000001', 10, 25.00, 12),
  ('dd100000-0000-0000-0000-000000000002', '70000000-0000-0000-0000-000000000001',
   '5 Lesson Starter',  'cc100000-0000-0000-0000-000000000001',  5, 30.00, 6)
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, confirmed_at)
SELECT 'ee100000-0000-0000-0000-000000000001',
       '70000000-0000-0000-0000-000000000001', p.id,
       'dd100000-0000-0000-0000-000000000001', 'active', app_now() - interval '30 days'
FROM parents p WHERE p.profile_id = 'c9000000-0000-0000-7000-000000000001'
  AND NOT EXISTS (SELECT 1 FROM parent_packages pp
                   WHERE pp.id = 'ee100000-0000-0000-0000-000000000001');

WITH t AS (
  SELECT app_today() AS today,
         date_trunc('month', (app_now() AT TIME ZONE 'Asia/Singapore'))::date - 1 AS last_day_prev
), r AS (
  SELECT today - ((EXTRACT(DOW FROM today)::int + 1) % 7) AS recent_sat,
         last_day_prev - ((EXTRACT(DOW FROM last_day_prev)::int + 1) % 7) AS l
    FROM t
), sat AS (
  SELECT (SELECT c FROM unnest(ARRAY[recent_sat - 7, recent_sat - 14, recent_sat - 21]) c
           WHERE c NOT IN (l - 7, l) ORDER BY c DESC LIMIT 1) AS d
    FROM r
), sess AS (
  INSERT INTO lesson_sessions (class_id, session_date, status)
  SELECT c.id, sat.d, 'completed'
  FROM classes c, sat WHERE c.title = 'Saturday Beginners'
  ON CONFLICT (class_id, session_date) DO NOTHING
  RETURNING id
)
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
SELECT sess.id, 'c5000000-0000-0000-7000-000000000001', 'present', pr.id
FROM sess, profiles pr WHERE pr.email = 'coach@swimsync.test';

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('cc100000-0000-0000-0000-000000000002',
        '70000000-0000-0000-0000-000000000001', 'Pkg Private')
ON CONFLICT (id) DO NOTHING;

INSERT INTO locations (id, tenant_id, name) VALUES
  ('c1100000-0000-0000-0000-0000000010c1','70000000-0000-0000-0000-000000000001','Pkg Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT 'c1100000-0000-0000-0000-000000000001', co.id, 'Pkg Private Tue',
       'tuesday', '17:00', '17:30', 'c1100000-0000-0000-0000-0000000010c1', 70.00,
       'cc100000-0000-0000-0000-000000000002'
FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
WHERE pr.email = 'coach@swimsync.test'
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, date_of_birth, assignment_status, is_active, tenant_id)
VALUES ('c5000000-0000-0000-7000-000000000002', 'Pia Package', '2020-04-04',
        'assigned', true, '70000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'c5000000-0000-0000-7000-000000000002'
FROM parents p WHERE p.profile_id = 'c9000000-0000-0000-7000-000000000001'
ON CONFLICT (parent_id, student_id) DO NOTHING;

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT 'c5000000-0000-0000-7000-000000000002',
       'c1100000-0000-0000-0000-000000000001', app_now() - interval '30 days', true
 WHERE NOT EXISTS (SELECT 1 FROM student_class_enrolments e
                    WHERE e.student_id = 'c5000000-0000-0000-7000-000000000002'
                      AND e.class_id = 'c1100000-0000-0000-0000-000000000001' AND e.is_active);
