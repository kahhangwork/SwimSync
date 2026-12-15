
\set ON_ERROR_STOP on

CREATE TEMP TABLE g AS
WITH t AS (SELECT app_today() AS today)
SELECT
  today,
  (today - ((EXTRACT(DOW FROM today)::int + 1) % 7)) AS last_sat
FROM t;

CREATE TEMP TABLE d AS
SELECT
  today,
  (last_sat - 21)  AS d_past,
  (last_sat - 70)  AS d_reopen,
  (last_sat - 140) AS d_closed,
  CASE WHEN EXTRACT(DOW FROM today - 2) = 6 THEN today - 3 ELSE today - 2 END
    AS d_wrongday,
  CASE WHEN EXTRACT(DOW FROM today + 3) = 6 THEN today + 4 ELSE today + 3 END
    AS d_extra,
  CASE WHEN EXTRACT(DOW FROM today + 1) = 6 THEN today + 2 ELSE today + 1 END
    AS d_firstlesson,
  CASE WHEN EXTRACT(DOW FROM today - 1) = 6 THEN today - 2 ELSE today - 1 END
    AS d_lastlesson
FROM g;

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token,
  email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  'd0000000-0000-0000-0000-0000000000aa',
  'authenticated','authenticated','parent-guard@swimsync.test',
  crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Guard Parent","role":"parent"}',
  NOW(), NOW(), '', '', '', ''  -- clock-real: auth.users stamps are real time
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, assignment_status, tenant_id)
SELECT 'd0000000-0000-0000-7000-0000000000b1', 'Ana Guard', 'assigned', c.tenant_id
  FROM classes c WHERE c.title = 'Saturday Beginners'
ON CONFLICT (id) DO NOTHING;
INSERT INTO students (id, full_name, assignment_status, tenant_id)
SELECT 'd0000000-0000-0000-0000-0000000000b2', 'Late Joiner', 'assigned', c.tenant_id
  FROM classes c WHERE c.title = 'Saturday Beginners'
ON CONFLICT (id) DO NOTHING;

INSERT INTO locations (id, tenant_id, name) VALUES
  ('d0000000-0000-0000-0000-0000000010c1','70000000-0000-0000-0000-000000000001','Guard Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, coach_id, tenant_id, title, day_of_week,
                     start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'd0000000-0000-0000-7000-0000000000e1',
       co.id, co.tenant_id, 'Guard Newbies',
       lower(to_char(d.d_firstlesson, 'FMDay'))::day_of_week,
       '09:00', '10:00', 'd0000000-0000-0000-0000-0000000010c1', 40,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = co.tenant_id
           AND lower(trim(cc.name)) = 'default group')
  FROM coaches co
  JOIN profiles pr ON pr.id = co.profile_id, d
 WHERE pr.email = 'coach@swimsync.test'
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, assignment_status, tenant_id)
SELECT 'd0000000-0000-0000-0000-0000000000b3', 'Newjoiner Guard', 'assigned', c.tenant_id
  FROM classes c WHERE c.id = 'd0000000-0000-0000-7000-0000000000e1'
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, coach_id, tenant_id, title, day_of_week,
                     start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'd0000000-0000-0000-0000-0000000000e2',
       co.id, co.tenant_id, 'Guard Waiting',
       lower(to_char(d.d_lastlesson, 'FMDay'))::day_of_week,
       '11:00', '12:00', 'd0000000-0000-0000-0000-0000000010c1', 40,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = co.tenant_id
           AND lower(trim(cc.name)) = 'default group')
  FROM coaches co
  JOIN profiles pr ON pr.id = co.profile_id, d
 WHERE pr.email = 'coach@swimsync.test'
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, assignment_status, tenant_id)
SELECT 'd0000000-0000-0000-0000-0000000000b4', 'Waiting Guard', 'assigned', c.tenant_id
  FROM classes c WHERE c.id = 'd0000000-0000-0000-0000-0000000000e2'
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, s.id
  FROM parents p, students s
 WHERE p.profile_id = 'd0000000-0000-0000-0000-0000000000aa'
   AND s.id IN ('d0000000-0000-0000-7000-0000000000b1',
                'd0000000-0000-0000-0000-0000000000b2',
                'd0000000-0000-0000-0000-0000000000b3',
                'd0000000-0000-0000-0000-0000000000b4')
ON CONFLICT (parent_id, student_id) DO NOTHING;

INSERT INTO parent_tenants (parent_id, tenant_id, is_active)
SELECT p.id, c.tenant_id, TRUE
  FROM parents p, classes c
 WHERE p.profile_id = 'd0000000-0000-0000-0000-0000000000aa'
   AND c.title = 'Saturday Beginners'
ON CONFLICT DO NOTHING;

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT 'd0000000-0000-0000-7000-0000000000b1', c.id, (d.d_reopen - 30)::timestamptz, TRUE
  FROM classes c, d WHERE c.title = 'Saturday Beginners'
   AND NOT EXISTS (SELECT 1 FROM student_class_enrolments e
                    WHERE e.student_id = 'd0000000-0000-0000-7000-0000000000b1'
                      AND e.class_id = c.id AND e.is_active);
INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT 'd0000000-0000-0000-0000-0000000000b2', c.id, (d.today - 3)::timestamptz, TRUE
  FROM classes c, d WHERE c.title = 'Saturday Beginners'
   AND NOT EXISTS (SELECT 1 FROM student_class_enrolments e
                    WHERE e.student_id = 'd0000000-0000-0000-0000-0000000000b2'
                      AND e.class_id = c.id AND e.is_active);

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT 'd0000000-0000-0000-0000-0000000000b3',
       'd0000000-0000-0000-7000-0000000000e1', d.today::timestamptz, TRUE
  FROM d
 WHERE NOT EXISTS (SELECT 1 FROM student_class_enrolments e
                    WHERE e.student_id = 'd0000000-0000-0000-0000-0000000000b3'
                      AND e.class_id = 'd0000000-0000-0000-7000-0000000000e1' AND e.is_active);

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT 'd0000000-0000-0000-0000-0000000000b4',
       'd0000000-0000-0000-0000-0000000000e2', (d.today - 30)::timestamptz, TRUE
  FROM d
 WHERE NOT EXISTS (SELECT 1 FROM student_class_enrolments e
                    WHERE e.student_id = 'd0000000-0000-0000-0000-0000000000b4'
                      AND e.class_id = 'd0000000-0000-0000-0000-0000000000e2' AND e.is_active);

INSERT INTO billing_periods (tenant_id, billing_month, invoices_issued, notes)
SELECT c.tenant_id,
       to_char(d.today - INTERVAL '4 months', 'YYYY-MM'),
       0,
       'fixtures-attendance-guard: seals a month so the floor reaches back'
  FROM classes c, d
 WHERE c.title = 'Saturday Beginners'
ON CONFLICT DO NOTHING;

INSERT INTO lesson_sessions (id, class_id, session_date)
SELECT 'd0000000-0000-0000-7000-0000000000c1', c.id, d.d_closed
  FROM classes c, d WHERE c.title = 'Saturday Beginners'
ON CONFLICT (id) DO NOTHING;

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('d0000000-0000-0000-7000-0000000000c1',
        'd0000000-0000-0000-7000-0000000000b1',
        'present', 'c0000000-0000-0000-0000-000000000001')
ON CONFLICT (lesson_session_id, student_id) DO NOTHING;

SELECT
  (SELECT id FROM classes WHERE title = 'Saturday Beginners') AS class_id,
  today, d_past, d_reopen, d_closed, d_wrongday, d_extra,
  session_window_start()                                      AS calendar_floor,
  markable_floor((SELECT tenant_id FROM classes
                   WHERE title = 'Saturday Beginners'))       AS business_floor,
  'd0000000-0000-0000-7000-0000000000e1'                      AS new_class_id,
  d_firstlesson,
  lower(to_char(d_firstlesson, 'FMDay'))                      AS new_class_dow,
  lower(to_char(d_lastlesson,  'FMDay'))                      AS waiting_class_dow
FROM d;
