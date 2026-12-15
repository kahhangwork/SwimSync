
BEGIN;

DELETE FROM student_class_enrolments
 WHERE student_id IN ('5d000000-0000-0000-7000-000000000001',
                      '5d000000-0000-0000-7000-000000000002');

DELETE FROM parent_students
 WHERE student_id IN ('5d000000-0000-0000-7000-000000000001',
                      '5d000000-0000-0000-7000-000000000002');

DELETE FROM students
 WHERE id IN ('5d000000-0000-0000-7000-000000000001',
              '5d000000-0000-0000-7000-000000000002');

DELETE FROM audit_log WHERE actor_id = 'a0000000-0000-0000-0000-00000000dddd';

DELETE FROM auth.users WHERE id = 'a0000000-0000-0000-0000-00000000dddd';

COMMIT;

SELECT
  (SELECT count(*) FROM students
    WHERE id IN ('5d000000-0000-0000-7000-000000000001',
                 '5d000000-0000-0000-7000-000000000002'))                  AS students,
  (SELECT count(*) FROM auth.users
    WHERE id = 'a0000000-0000-0000-0000-00000000dddd')                     AS parent,
  (SELECT count(*) FROM audit_log
    WHERE actor_id = 'a0000000-0000-0000-0000-00000000dddd')               AS audit_rows,
  (SELECT count(*) FROM profiles
    WHERE id = 'a0000000-0000-0000-0000-000000000001')                     AS seed_admin_intact;
