
BEGIN;

DELETE FROM attendance a
 USING lesson_sessions ls
 WHERE a.lesson_session_id = ls.id
   AND ls.class_id = (SELECT id FROM classes WHERE title = 'Saturday Beginners');

DELETE FROM lesson_sessions
 WHERE class_id = (SELECT id FROM classes WHERE title = 'Saturday Beginners');

DELETE FROM attendance a
 USING lesson_sessions ls
 WHERE a.lesson_session_id = ls.id
   AND ls.class_id IN ('d0000000-0000-0000-7000-0000000000e1',
                       'd0000000-0000-0000-0000-0000000000e2');
DELETE FROM lesson_sessions
 WHERE class_id IN ('d0000000-0000-0000-7000-0000000000e1',
                    'd0000000-0000-0000-0000-0000000000e2');

DELETE FROM student_class_enrolments
 WHERE student_id IN ('d0000000-0000-0000-7000-0000000000b1',
                      'd0000000-0000-0000-0000-0000000000b2',
                      'd0000000-0000-0000-0000-0000000000b3',
                      'd0000000-0000-0000-0000-0000000000b4');
DELETE FROM parent_students
 WHERE student_id IN ('d0000000-0000-0000-7000-0000000000b1',
                      'd0000000-0000-0000-0000-0000000000b2',
                      'd0000000-0000-0000-0000-0000000000b3',
                      'd0000000-0000-0000-0000-0000000000b4');
DELETE FROM students
 WHERE id IN ('d0000000-0000-0000-7000-0000000000b1',
              'd0000000-0000-0000-0000-0000000000b2',
              'd0000000-0000-0000-0000-0000000000b3',
              'd0000000-0000-0000-0000-0000000000b4');

DELETE FROM class_rates WHERE class_id IN ('d0000000-0000-0000-7000-0000000000e1',
                                           'd0000000-0000-0000-0000-0000000000e2');
DELETE FROM classes     WHERE id       IN ('d0000000-0000-0000-7000-0000000000e1',
                                           'd0000000-0000-0000-0000-0000000000e2');
DELETE FROM locations   WHERE id       IN ('d0000000-0000-0000-0000-0000000010c1');

DELETE FROM audit_log WHERE actor_id = 'd0000000-0000-0000-0000-0000000000aa';

DELETE FROM auth.users WHERE id = 'd0000000-0000-0000-0000-0000000000aa';

DELETE FROM billing_periods
 WHERE notes = 'fixtures-attendance-guard: seals a month so the floor reaches back';

COMMIT;

SELECT
  (SELECT count(*) FROM students
    WHERE full_name IN ('Ana Guard', 'Late Joiner',
                        'Newjoiner Guard', 'Waiting Guard'))          AS guard_students,
  (SELECT count(*) FROM auth.users
    WHERE email = 'parent-guard@swimsync.test')                   AS guard_parent,
  (SELECT count(*) FROM lesson_sessions
    WHERE off_schedule_reason IS NOT NULL)                        AS extra_lessons,
  (SELECT count(*) FROM classes
    WHERE id IN ('d0000000-0000-0000-7000-0000000000e1',
                 'd0000000-0000-0000-0000-0000000000e2'))             AS guard_classes,
  (SELECT count(*) FROM billing_periods
    WHERE notes = 'fixtures-attendance-guard: seals a month so the floor reaches back')
                                                                  AS guard_seals;
