
INSERT INTO tenant_levels (id, tenant_id, label, sort_order)
VALUES ('c5000000-0000-0000-0000-000000000010'::uuid,
        '70000000-0000-0000-0000-000000000001', 'ClsRoster Otter', 10)
ON CONFLICT (id) DO NOTHING;

INSERT INTO locations (id, tenant_id, name) VALUES
  ('c5000000-0000-0000-0000-0000000010c1','70000000-0000-0000-0000-000000000001','ClsRoster Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id,
                     is_active)
SELECT 'c5000000-0000-0000-0000-0000000000C1'::uuid,
       '70000000-0000-0000-0000-000000000001',
       co.id,
       'ClsRoster Class',
       lower(to_char(app_today(), 'FMday'))::day_of_week,
       '09:00', '10:00', 'c5000000-0000-0000-0000-0000000010c1', 30.00,
       '7c000000-0000-0000-0000-000000000002',
       TRUE
  FROM coaches co
 WHERE co.profile_id = 'c0000000-0000-0000-0000-000000000001'
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active,
                      level_id, provisional_contact_phone)
VALUES
  ('c5000000-0000-0000-0000-0000000000A1'::uuid,'ClsRoster Anna',
   '70000000-0000-0000-0000-000000000001','assigned',   TRUE,
   'c5000000-0000-0000-0000-000000000010'::uuid,'+6592220001'),
  ('c5000000-0000-0000-0000-0000000000B1'::uuid,'ClsRoster Ben',
   '70000000-0000-0000-0000-000000000001','assigned',   TRUE, NULL,'+6592220002'),
  ('c5000000-0000-0000-0000-0000000000C2'::uuid,'ClsRoster Chloe',
   '70000000-0000-0000-0000-000000000001','unassigned', TRUE, NULL,'+6592220003'),
  ('c5000000-0000-0000-0000-0000000000D1'::uuid,'ClsRoster Dev',
   '70000000-0000-0000-0000-000000000001','unassigned', TRUE, NULL,'+6592220004'),
  ('c5000000-0000-0000-0000-0000000000E1'::uuid,'ClsRoster Eve',
   '70000000-0000-0000-0000-000000000001','unassigned', TRUE, NULL,'+6592220005'),
  ('c5000000-0000-0000-0000-0000000000F1'::uuid,'ClsRoster Finn',
   '70000000-0000-0000-0000-000000000001','unassigned', TRUE, NULL,'+6592220006')
ON CONFLICT (id) DO NOTHING;

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at,
                                      is_active, unenrolled_at)
SELECT v.student_id, v.class_id, v.enrolled_at, v.is_active, v.unenrolled_at
  FROM (VALUES
    ('c5000000-0000-0000-0000-0000000000A1'::uuid,
     'c5000000-0000-0000-0000-0000000000C1'::uuid,
     '2026-05-04 12:00:00+08'::timestamptz, TRUE,  NULL::timestamptz),
    ('c5000000-0000-0000-0000-0000000000B1'::uuid,
     'c5000000-0000-0000-0000-0000000000C1'::uuid,
     '2026-06-01 12:00:00+08'::timestamptz, TRUE,  NULL::timestamptz),
    ('c5000000-0000-0000-0000-0000000000C2'::uuid,
     'c5000000-0000-0000-0000-0000000000C1'::uuid,
     '2026-04-01 12:00:00+08'::timestamptz, FALSE,
     '2026-06-20 12:00:00+08'::timestamptz)
  ) AS v(student_id, class_id, enrolled_at, is_active, unenrolled_at)
 WHERE NOT EXISTS (
   SELECT 1 FROM student_class_enrolments e
    WHERE e.student_id = v.student_id AND e.class_id = v.class_id
 );

INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date,
                            category_id, booked_by, cancelled_at, cancelled_by)
SELECT '70000000-0000-0000-0000-000000000001', v.student_id, v.class_id,
       v.session_date, '7c000000-0000-0000-0000-000000000002',
       'c0000000-0000-0000-0000-000000000001', v.cancelled_at, v.cancelled_by
  FROM (VALUES
    ('c5000000-0000-0000-0000-0000000000D1'::uuid,
     'c5000000-0000-0000-0000-0000000000C1'::uuid,
     app_today() + 7,
     NULL::timestamptz, NULL::uuid),
    ('c5000000-0000-0000-0000-0000000000E1'::uuid,
     'c5000000-0000-0000-0000-0000000000C1'::uuid,
     app_today() - 7,
     NULL::timestamptz, NULL::uuid),
    ('c5000000-0000-0000-0000-0000000000F1'::uuid,
     'c5000000-0000-0000-0000-0000000000C1'::uuid,
     app_today() + 7,
     now(), 'c0000000-0000-0000-0000-000000000001'::uuid)  -- clock-real: trial_bookings.cancelled_at is a real stamp (cancel_trial_booking writes NOW())
  ) AS v(student_id, class_id, session_date, cancelled_at, cancelled_by)
 WHERE NOT EXISTS (
   SELECT 1 FROM trial_bookings tb
    WHERE tb.student_id = v.student_id AND tb.class_id = v.class_id
 );

SELECT s.full_name,
       e.is_active                       AS enrolment_active,
       tb.session_date,
       (tb.cancelled_at IS NOT NULL)     AS booking_cancelled,
       CASE WHEN tb.session_date >= app_today()
            THEN 'UPCOMING' ELSE 'PAST' END AS when_
  FROM students s
  LEFT JOIN student_class_enrolments e
         ON e.student_id = s.id
        AND e.class_id = 'c5000000-0000-0000-0000-0000000000C1'::uuid
  LEFT JOIN trial_bookings tb
         ON tb.student_id = s.id
        AND tb.class_id = 'c5000000-0000-0000-0000-0000000000C1'::uuid
 WHERE s.full_name LIKE 'ClsRoster %'
 ORDER BY s.full_name;
