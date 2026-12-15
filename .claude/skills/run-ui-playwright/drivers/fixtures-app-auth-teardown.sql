
BEGIN;

DELETE FROM student_class_enrolments
 WHERE student_id = 'ac100000-0000-0000-0000-0000000000d1';
DELETE FROM parent_students
 WHERE student_id = 'ac100000-0000-0000-0000-0000000000d1';
DELETE FROM students
 WHERE id = 'ac100000-0000-0000-0000-0000000000d1';

DELETE FROM audit_log WHERE actor_id IN
  (SELECT id FROM auth.users
    WHERE id = 'ac100000-0000-0000-0000-0000000000b1'
       OR email = 'app-auth-invite@swimsync.test');
DELETE FROM parent_tenants WHERE parent_id IN
  (SELECT p.id FROM parents p JOIN auth.users u ON u.id = p.profile_id
    WHERE u.id = 'ac100000-0000-0000-0000-0000000000b1'
       OR u.email = 'app-auth-invite@swimsync.test');
DELETE FROM parents WHERE profile_id IN
  (SELECT id FROM auth.users
    WHERE id = 'ac100000-0000-0000-0000-0000000000b1'
       OR email = 'app-auth-invite@swimsync.test');
DELETE FROM profiles WHERE id IN
  (SELECT id FROM auth.users
    WHERE id = 'ac100000-0000-0000-0000-0000000000b1'
       OR email = 'app-auth-invite@swimsync.test');
DELETE FROM auth.users
 WHERE id = 'ac100000-0000-0000-0000-0000000000b1'
    OR email = 'app-auth-invite@swimsync.test';

COMMIT;

SELECT
  (SELECT count(*) FROM auth.users WHERE email LIKE 'app-auth-%@swimsync.test') AS fixture_users_left,
  (SELECT count(*) FROM students WHERE id = 'ac100000-0000-0000-0000-0000000000d1') AS students_left,
  (SELECT count(*) FROM auth.users WHERE email = 'coach@swimsync.test') AS seed_coach_kept;
