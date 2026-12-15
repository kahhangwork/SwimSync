
\set ON_ERROR_STOP on

CREATE TEMP TABLE ss AS
WITH t AS (SELECT app_today() AS today)
SELECT
  today,
  (today - 7) AS d_prev,
  (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
  )[EXTRACT(DOW FROM today)::int + 1]::day_of_week AS today_dow
FROM t;

INSERT INTO locations (id, tenant_id, name) VALUES
  ('e1000000-0000-0000-0000-0000000010c1','70000000-0000-0000-0000-000000000001','Stale Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (
  id, coach_id, title, day_of_week, start_time, end_time,
  location_id, price_per_lesson, category_id, tenant_id, is_active
)
SELECT
  'e1000000-0000-0000-7000-0000000000c1',
  co.id, 'Stale Screen Club', ss.today_dow, '08:45', '09:30',
  'e1000000-0000-0000-0000-0000000010c1', 30.00,
  '7c000000-0000-0000-0000-000000000002',
  '70000000-0000-0000-0000-000000000001', true
FROM coaches co, ss
WHERE co.profile_id = 'c0000000-0000-0000-0000-000000000001'
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (
  id, coach_id, title, day_of_week, start_time, end_time,
  location_id, price_per_lesson, category_id, tenant_id, is_active
)
SELECT
  'e1000000-0000-0000-0000-0000000000c2',
  co.id, 'Stale Screen Second', ss.today_dow, '09:30', '10:15',
  'e1000000-0000-0000-0000-0000000010c1', 30.00,
  '7c000000-0000-0000-0000-000000000002',
  '70000000-0000-0000-0000-000000000001', true
FROM coaches co, ss
WHERE co.profile_id = 'c0000000-0000-0000-0000-000000000001'
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id)
VALUES
  ('e1000000-0000-0000-0000-00000000a001', 'Stale One', 'assigned', true,
   '70000000-0000-0000-0000-000000000001'),
  ('e1000000-0000-0000-0000-00000000a002', 'Stale Two', 'assigned', true,
   '70000000-0000-0000-0000-000000000001'),
  ('e1000000-0000-0000-0000-00000000b001', 'Second One', 'assigned', true,
   '70000000-0000-0000-0000-000000000001'),
  ('e1000000-0000-0000-0000-00000000b002', 'Second Two', 'assigned', true,
   '70000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT s.id, s.class_id, (ss.today - s.days_ago)::timestamptz, true
FROM (VALUES
  ('e1000000-0000-0000-0000-00000000a001'::uuid, 'e1000000-0000-0000-7000-0000000000c1'::uuid, 8),
  ('e1000000-0000-0000-0000-00000000a002'::uuid, 'e1000000-0000-0000-7000-0000000000c1'::uuid, 8),
  ('e1000000-0000-0000-0000-00000000b001'::uuid, 'e1000000-0000-0000-0000-0000000000c2'::uuid, 3),
  ('e1000000-0000-0000-0000-00000000b002'::uuid, 'e1000000-0000-0000-0000-0000000000c2'::uuid, 3)
) AS s(id, class_id, days_ago), ss
WHERE NOT EXISTS (SELECT 1 FROM student_class_enrolments e
                   WHERE e.student_id = s.id AND e.class_id = s.class_id AND e.is_active);

INSERT INTO lesson_sessions (id, class_id, session_date, status)
SELECT 'e1000000-0000-0000-7000-0000000000d1',
       'e1000000-0000-0000-0000-0000000000c2', ss.today, 'scheduled'
FROM ss
ON CONFLICT (id) DO NOTHING;

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('e1000000-0000-0000-7000-0000000000d1',
        'e1000000-0000-0000-0000-00000000b001', 'present',
        'c0000000-0000-0000-0000-000000000001')
ON CONFLICT (lesson_session_id, student_id) DO NOTHING;


SELECT today AS today, d_prev AS last_weeks_lesson, today_dow AS weekday FROM ss;
