
DELETE FROM student_claims
 WHERE student_id::text LIKE 'cd000000-%';

DELETE FROM student_class_enrolments
 WHERE student_id::text LIKE 'cd000000-%';

DELETE FROM parent_students
 WHERE student_id::text LIKE 'cd000000-%';

DELETE FROM students
 WHERE id::text LIKE 'cd000000-%';

DELETE FROM student_class_enrolments
 WHERE student_id IN (SELECT id FROM students WHERE full_name = 'Quentin Newkid');
DELETE FROM students WHERE full_name = 'Quentin Newkid';

DELETE FROM parent_tenants
 WHERE parent_id IN (
   SELECT id FROM parents WHERE profile_id::text LIKE 'cd000000-%'
 );

DELETE FROM parents
 WHERE profile_id::text LIKE 'cd000000-%';

DELETE FROM profiles
 WHERE id::text LIKE 'cd000000-%';

DELETE FROM auth.users
 WHERE id::text LIKE 'cd000000-%';

SELECT (SELECT count(*) FROM students   WHERE id::text LIKE 'cd000000-%')         AS students,
       (SELECT count(*) FROM students   WHERE full_name = 'Quentin Newkid')       AS driver_leftovers,
       (SELECT count(*) FROM parents    WHERE profile_id::text LIKE 'cd000000-%') AS parents,
       (SELECT count(*) FROM profiles   WHERE id::text LIKE 'cd000000-%')         AS profiles,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE 'cd000000-%')         AS auth_users;
