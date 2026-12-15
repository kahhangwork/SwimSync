
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT '7e000000-0000-0000-0000-00000000aa01', co.id, 'Template Class',
       lower(trim(to_char(app_today(), 'FMDay')))::day_of_week, '09:00', '10:00',
       '71000000-0000-0000-0000-000000000001', 25.00, '7c000000-0000-0000-0000-000000000002'
FROM coaches co
WHERE co.profile_id = 'c0000000-0000-0000-0000-000000000001'
ON CONFLICT (id) DO NOTHING;

INSERT INTO lesson_sessions (id, class_id, session_date)
VALUES ('7e000000-0000-0000-0000-00000000aa02', '7e000000-0000-0000-0000-00000000aa01', app_today() - 7)
ON CONFLICT (id) DO NOTHING;
