
BEGIN;

DELETE FROM student_claims
 WHERE id = 'ac200000-0000-0000-0000-00000000c1a1';
DELETE FROM parent_students
 WHERE student_id IN ('ac200000-0000-0000-0000-0000000000d1',
                      'ac200000-0000-0000-0000-0000000000d2');
DELETE FROM students
 WHERE id IN ('ac200000-0000-0000-0000-0000000000d1',
              'ac200000-0000-0000-0000-0000000000d2');

DELETE FROM audit_log WHERE actor_id IN
  (SELECT id FROM auth.users
    WHERE id = 'ac200000-0000-0000-0000-0000000000b1'
       OR email = 'app-home-register@swimsync.test');
DELETE FROM parent_tenants WHERE parent_id IN
  (SELECT p.id FROM parents p JOIN auth.users u ON u.id = p.profile_id
    WHERE u.id = 'ac200000-0000-0000-0000-0000000000b1'
       OR u.email = 'app-home-register@swimsync.test');
DELETE FROM parents WHERE profile_id IN
  (SELECT id FROM auth.users
    WHERE id = 'ac200000-0000-0000-0000-0000000000b1'
       OR email = 'app-home-register@swimsync.test');
DELETE FROM profiles WHERE id IN
  (SELECT id FROM auth.users
    WHERE id = 'ac200000-0000-0000-0000-0000000000b1'
       OR email = 'app-home-register@swimsync.test');
DELETE FROM auth.users
 WHERE id = 'ac200000-0000-0000-0000-0000000000b1'
    OR email = 'app-home-register@swimsync.test';

COMMIT;

SELECT
  (SELECT count(*) FROM auth.users WHERE email LIKE 'app-home-%@swimsync.test') AS fixture_users_left,
  (SELECT count(*) FROM student_claims WHERE id = 'ac200000-0000-0000-0000-00000000c1a1') AS claims_left,
  (SELECT count(*) FROM tenants WHERE id = '70000000-0000-0000-0000-000000000001') AS seed_tenant_kept;
