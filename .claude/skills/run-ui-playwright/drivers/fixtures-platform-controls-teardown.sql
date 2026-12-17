
\set ON_ERROR_STOP on
BEGIN;

DELETE FROM audit_log
 WHERE entity_id::text LIKE 'd5000000-%'
    OR tenant_id IN ('d5000000-0000-0000-0000-000000000001','d5000000-0000-0000-0000-000000000002');

DELETE FROM parent_tenant_balances b USING parents p
 WHERE b.parent_id = p.id AND p.profile_id::text LIKE 'd5000000-%';
DELETE FROM parent_tenant_balances
 WHERE tenant_id IN ('d5000000-0000-0000-0000-000000000001','d5000000-0000-0000-0000-000000000002');
DELETE FROM parent_tenants pt USING parents p
 WHERE pt.parent_id = p.id AND p.profile_id::text LIKE 'd5000000-%';
DELETE FROM parent_tenants
 WHERE tenant_id IN ('d5000000-0000-0000-0000-000000000001','d5000000-0000-0000-0000-000000000002');
DELETE FROM parent_students       WHERE student_id::text LIKE 'd5000000-%';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE 'd5000000-%';
DELETE FROM classes               WHERE id = 'd5000000-0000-0000-0000-0000000000c1';
DELETE FROM class_categories      WHERE id = 'd5000000-0000-0000-0000-00000000cc01';
DELETE FROM locations             WHERE id = 'd5000000-0000-0000-0000-0000000010c1';
DELETE FROM students              WHERE id::text LIKE 'd5000000-%';
DELETE FROM coach_rates           WHERE id = 'd5000000-0000-0000-0000-0000000007a4';
DELETE FROM skill_grade_levels
 WHERE tenant_id IN ('d5000000-0000-0000-0000-000000000001','d5000000-0000-0000-0000-000000000002');
UPDATE tenants SET owner_profile_id = NULL
 WHERE id IN ('d5000000-0000-0000-0000-000000000001','d5000000-0000-0000-0000-000000000002');
DELETE FROM coaches               WHERE profile_id::text LIKE 'd5000000-%';
DELETE FROM parents               WHERE profile_id::text LIKE 'd5000000-%';
DELETE FROM profiles              WHERE id::text LIKE 'd5000000-%';
DELETE FROM auth.users            WHERE id::text LIKE 'd5000000-%';
DELETE FROM tenants
 WHERE id IN ('d5000000-0000-0000-0000-000000000001','d5000000-0000-0000-0000-000000000002');

COMMIT;

SELECT (SELECT count(*) FROM tenants  WHERE id::text LIKE 'd5000000-%')   AS tenants,
       (SELECT count(*) FROM students WHERE id::text LIKE 'd5000000-%')   AS students,
       (SELECT count(*) FROM profiles WHERE id::text LIKE 'd5000000-%')   AS profiles,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE 'd5000000-%') AS users,
       (SELECT count(*) FROM profiles WHERE email = 'superadmin@swimsync.test') AS seed_platform_admin;
