
CREATE TEMP VIEW fixture_dates AS
WITH d AS (
  SELECT (date_trunc('month', app_today())::date - 1)
           AS last_day_prev_month
)
SELECT (
  d.last_day_prev_month
    - ((EXTRACT(DOW FROM d.last_day_prev_month)::int + 1) % 7)
) AS missing_sat
FROM d;

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  'b0000000-0000-0000-7000-000000000001',
  'authenticated', 'authenticated', 'parent@swimsync.test',
  crypt('password123', gen_salt('bf')),
  NOW(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Test Parent","role":"parent"}',
  NOW(), NOW(), '', '', '', ''  -- clock-real: auth.users stamps are real time
)
ON CONFLICT (id) DO NOTHING;

WITH p AS (
  SELECT id FROM parents WHERE profile_id = 'b0000000-0000-0000-7000-000000000001'
), s AS (
  INSERT INTO students (full_name, assignment_status, is_active, tenant_id)
  SELECT v.full_name, 'assigned', true, '70000000-0000-0000-0000-000000000001'
    FROM (VALUES ('Ana Tan'), ('Ben Tan')) AS v(full_name)
   WHERE NOT EXISTS (SELECT 1 FROM students st
                       JOIN parent_students ps ON ps.student_id = st.id
                       JOIN parents pa ON pa.id = ps.parent_id
                      WHERE pa.profile_id = 'b0000000-0000-0000-7000-000000000001'
                        AND st.full_name = v.full_name)
  RETURNING id
)
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, s.id FROM p CROSS JOIN s;

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT st.id, c.id,
       ((SELECT missing_sat FROM fixture_dates) - 10)::timestamptz, true
FROM students st
JOIN parent_students ps ON ps.student_id = st.id
JOIN parents pa        ON pa.id = ps.parent_id
CROSS JOIN classes c
WHERE c.title = 'Saturday Beginners'
  AND pa.profile_id = 'b0000000-0000-0000-7000-000000000001'
  AND st.full_name IN ('Ana Tan', 'Ben Tan')
  AND NOT EXISTS (SELECT 1 FROM student_class_enrolments e
                   WHERE e.student_id = st.id AND e.class_id = c.id AND e.is_active);

WITH sess AS (
  INSERT INTO lesson_sessions (class_id, session_date, status)
  SELECT c.id, (SELECT missing_sat FROM fixture_dates) - 7, 'completed'
    FROM classes c WHERE c.title = 'Saturday Beginners'
  ON CONFLICT (class_id, session_date) DO NOTHING
  RETURNING id
)
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by, marked_at)
SELECT sess.id, st.id, 'present', 'c0000000-0000-0000-0000-000000000001', NOW()  -- clock-real: attendance.marked_at is a real audit stamp (its column default is now())
FROM sess
CROSS JOIN students st
JOIN parent_students ps ON ps.student_id = st.id
JOIN parents pa        ON pa.id = ps.parent_id
WHERE pa.profile_id = 'b0000000-0000-0000-7000-000000000001'
  AND st.full_name IN ('Ana Tan', 'Ben Tan');


WITH p AS (
  SELECT id FROM parents WHERE profile_id = 'b0000000-0000-0000-7000-000000000001'
), s AS (
  INSERT INTO students (full_name, assignment_status, is_active, tenant_id)
  SELECT v.full_name, 'unassigned', true, '70000000-0000-0000-0000-000000000001'
    FROM (VALUES ('Julia Tan')) AS v(full_name)
   WHERE NOT EXISTS (SELECT 1 FROM students st
                       JOIN parent_students ps ON ps.student_id = st.id
                       JOIN parents pa ON pa.id = ps.parent_id
                      WHERE pa.profile_id = 'b0000000-0000-0000-7000-000000000001'
                        AND st.full_name = v.full_name)
  RETURNING id
)
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, s.id FROM p CROSS JOIN s;

SELECT session_date, (SELECT count(*) FROM attendance a WHERE a.lesson_session_id = ls.id) AS marked
FROM lesson_sessions ls ORDER BY session_date;
