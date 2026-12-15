
BEGIN;

DELETE FROM trial_bookings
 WHERE student_id IN ('7d099999-0000-0000-0000-000000000001',
                      '7d099999-0000-0000-0000-000000000002',
                      '7d099999-0000-0000-0000-000000000003',
                      '7d099999-0000-0000-0000-000000000004');

DELETE FROM attendance
 WHERE student_id IN ('7d099999-0000-0000-0000-000000000001',
                      '7d099999-0000-0000-0000-000000000002',
                      '7d099999-0000-0000-0000-000000000003',
                      '7d099999-0000-0000-0000-000000000004');

DELETE FROM student_class_enrolments
 WHERE student_id IN ('7d099999-0000-0000-0000-000000000001',
                      '7d099999-0000-0000-0000-000000000002',
                      '7d099999-0000-0000-0000-000000000003',
                      '7d099999-0000-0000-0000-000000000004');

DELETE FROM parent_students
 WHERE student_id IN ('7d099999-0000-0000-0000-000000000001',
                      '7d099999-0000-0000-0000-000000000002',
                      '7d099999-0000-0000-0000-000000000003',
                      '7d099999-0000-0000-0000-000000000004');

DELETE FROM students
 WHERE id IN ('7d099999-0000-0000-0000-000000000001',
              '7d099999-0000-0000-0000-000000000002',
              '7d099999-0000-0000-0000-000000000003',
              '7d099999-0000-0000-0000-000000000004');

DELETE FROM trial_bookings
 WHERE booked_by = '7d000000-0000-0000-0000-0000000000d1';

DELETE FROM audit_log WHERE actor_id = '7d000000-0000-0000-0000-0000000000d1';
DELETE FROM auth.users WHERE id = '7d000000-0000-0000-0000-0000000000d1';

COMMIT;

SELECT
  (SELECT count(*) FROM students WHERE id::text LIKE '7d099999-%')       AS trial_students,
  (SELECT count(*) FROM trial_bookings
    WHERE student_id::text LIKE '7d099999-%')                            AS bookings,
  (SELECT count(*) FROM auth.users
    WHERE id = '7d000000-0000-0000-0000-0000000000d1')                   AS trial_parent,
  (SELECT count(*) FROM profiles
    WHERE id = 'c0000000-0000-0000-0000-000000000001')                   AS seed_coach_intact;
