
INSERT INTO locations (id, tenant_id, name) VALUES
  ('c9000000-0000-0000-0000-0000000010c1','70000000-0000-0000-0000-000000000001','ClsRetire Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id)
SELECT
  ids.id,
  '70000000-0000-0000-0000-000000000001',
  (SELECT c.id FROM coaches c
     JOIN profiles p ON p.id = c.profile_id
    WHERE p.email = 'coach@swimsync.test'),
  ids.title,
  'wednesday', '16:00', '17:00', 'c9000000-0000-0000-0000-0000000010c1', 30,
  (SELECT id FROM class_categories
    WHERE tenant_id = '70000000-0000-0000-0000-000000000001'
    ORDER BY name LIMIT 1)
FROM (VALUES
  ('c9000000-0000-0000-0000-0000000000e1'::uuid, 'ClsRetire Empty Class'),
  ('c9000000-0000-0000-0000-0000000000e2'::uuid, 'ClsRetire Enrolled Class'),
  ('c9000000-0000-0000-0000-0000000000e3'::uuid, 'ClsRetire Booked Class')
) AS ids(id, title)
ON CONFLICT (id) DO UPDATE
  SET is_active = TRUE, deactivated_at = NULL;

INSERT INTO students (id, full_name, assignment_status, tenant_id)
VALUES ('c9500000-0000-0000-0000-000000000001'::uuid,
        'ClsRetire Mia', 'assigned', '70000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO student_class_enrolments (id, student_id, class_id, is_active)
VALUES ('c9600000-0000-0000-0000-000000000001'::uuid,
        'c9500000-0000-0000-0000-000000000001',
        'c9000000-0000-0000-0000-0000000000e2', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, assignment_status, tenant_id)
VALUES ('c9500000-0000-0000-0000-000000000002'::uuid,
        'ClsRetire Noah', 'unassigned', '70000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO trial_bookings (id, tenant_id, student_id, class_id, session_date,
                            category_id, booked_by)
SELECT
  'c9700000-0000-0000-0000-000000000001'::uuid,
  '70000000-0000-0000-0000-000000000001',
  'c9500000-0000-0000-0000-000000000002',
  'c9000000-0000-0000-0000-0000000000e3',
  (app_today() + 7),
  (SELECT category_id FROM classes WHERE id = 'c9000000-0000-0000-0000-0000000000e3'),
  (SELECT id FROM profiles WHERE email = 'coach@swimsync.test')
ON CONFLICT (id) DO NOTHING;
