
BEGIN;

CREATE TEMP TABLE _pkg_sessions ON COMMIT DROP AS
SELECT DISTINCT lesson_session_id AS id
  FROM attendance
 WHERE student_id = 'c5000000-0000-0000-7000-000000000001';

DELETE FROM attendance
 WHERE student_id = 'c5000000-0000-0000-7000-000000000001';

DELETE FROM lesson_sessions ls
 WHERE ls.id IN (SELECT id FROM _pkg_sessions)
   AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id = ls.id);

DELETE FROM parent_packages
 WHERE id = 'ee100000-0000-0000-0000-000000000001';
DELETE FROM parent_packages
 WHERE product_id IN ('dd100000-0000-0000-0000-000000000001',
                      'dd100000-0000-0000-0000-000000000002');
DELETE FROM package_products
 WHERE id IN ('dd100000-0000-0000-0000-000000000001',
              'dd100000-0000-0000-0000-000000000002');

UPDATE classes c
   SET category_id = (
        SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id
           AND lower(trim(cc.name)) = 'default group'
         ORDER BY cc.id
         LIMIT 1)
 WHERE c.category_id = 'cc100000-0000-0000-0000-000000000001';

DELETE FROM class_categories
 WHERE id = 'cc100000-0000-0000-0000-000000000001';

DELETE FROM student_class_enrolments
 WHERE student_id IN ('c5000000-0000-0000-7000-000000000001',
                      'c5000000-0000-0000-7000-000000000002');
DELETE FROM parent_students
 WHERE student_id IN ('c5000000-0000-0000-7000-000000000001',
                      'c5000000-0000-0000-7000-000000000002');
DELETE FROM students
 WHERE id IN ('c5000000-0000-0000-7000-000000000001',
              'c5000000-0000-0000-7000-000000000002');

DELETE FROM lesson_sessions
 WHERE class_id = 'c1100000-0000-0000-0000-000000000001';
DELETE FROM classes
 WHERE id = 'c1100000-0000-0000-0000-000000000001';
DELETE FROM locations
 WHERE id = 'c1100000-0000-0000-0000-0000000010c1';
DELETE FROM class_categories
 WHERE id = 'cc100000-0000-0000-0000-000000000002';

DELETE FROM audit_log WHERE actor_id = 'c9000000-0000-0000-7000-000000000001';
DELETE FROM auth.users WHERE id = 'c9000000-0000-0000-7000-000000000001';

COMMIT;

SELECT
  (SELECT count(*) FROM students
    WHERE id::text LIKE 'c5000000-%')                                 AS pkg_students,
  (SELECT count(*) FROM package_products
    WHERE id::text LIKE 'dd100000-%')                                 AS products,
  (SELECT count(*) FROM class_categories
    WHERE id::text LIKE 'cc100000-%')                                 AS categories,
  (SELECT count(*) FROM auth.users
    WHERE id = 'c9000000-0000-0000-7000-000000000001')                AS pkg_parent,
  (SELECT count(*) FROM classes
    WHERE title = 'Saturday Beginners' AND category_id IS NOT NULL)   AS seed_class_categorised;
