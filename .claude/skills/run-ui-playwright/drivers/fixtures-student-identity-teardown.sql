
BEGIN;

DELETE FROM attendance
 WHERE student_id IN ('5e000000-0000-0000-0000-000000000001',
                      '5e000000-0000-0000-0000-000000000002',
                      '5e000000-0000-0000-0000-000000000003',
                      '5e000000-0000-0000-0000-000000000004');

DELETE FROM student_class_enrolments
 WHERE student_id IN ('5e000000-0000-0000-0000-000000000001',
                      '5e000000-0000-0000-0000-000000000002',
                      '5e000000-0000-0000-0000-000000000003',
                      '5e000000-0000-0000-0000-000000000004');

DELETE FROM parent_students
 WHERE student_id IN ('5e000000-0000-0000-0000-000000000001',
                      '5e000000-0000-0000-0000-000000000002',
                      '5e000000-0000-0000-0000-000000000003',
                      '5e000000-0000-0000-0000-000000000004');

DELETE FROM students
 WHERE id IN ('5e000000-0000-0000-0000-000000000001',
              '5e000000-0000-0000-0000-000000000002',
              '5e000000-0000-0000-0000-000000000003',
              '5e000000-0000-0000-0000-000000000004');

DELETE FROM audit_log WHERE actor_id = 'a0000000-0000-0000-0000-00000000ade1';

DELETE FROM auth.users WHERE id = 'a0000000-0000-0000-0000-00000000ade1';

COMMIT;

SELECT
  (SELECT count(*) FROM students WHERE id::text LIKE '5e000000-%')      AS identity_students,
  (SELECT count(*) FROM auth.users
    WHERE id = 'a0000000-0000-0000-0000-00000000ade1')                  AS identity_parent,
  (SELECT count(*) FROM audit_log
    WHERE actor_id = 'a0000000-0000-0000-0000-00000000ade1')            AS audit_rows,
  (SELECT count(*) FROM profiles
    WHERE id = 'a0000000-0000-0000-0000-000000000001')                  AS seed_admin_intact;
