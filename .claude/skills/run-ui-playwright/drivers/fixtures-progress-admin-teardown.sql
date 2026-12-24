\set ON_ERROR_STOP on
BEGIN;

UPDATE tenants SET owner_profile_id = NULL WHERE id = 'e6a10000-0000-0000-0000-000000000001';
UPDATE profiles SET admin_role_id = NULL WHERE id::text LIKE 'e6a10000-%';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE 'e6a10000-%';
DELETE FROM students                 WHERE tenant_id = 'e6a10000-0000-0000-0000-000000000001';
DELETE FROM classes                  WHERE tenant_id = 'e6a10000-0000-0000-0000-000000000001';
DELETE FROM tenant_level_skills      WHERE level_id::text LIKE 'e6a10000-%';
DELETE FROM tenant_levels            WHERE tenant_id = 'e6a10000-0000-0000-0000-000000000001';
DELETE FROM skill_grade_levels       WHERE tenant_id = 'e6a10000-0000-0000-0000-000000000001';
DELETE FROM locations                WHERE tenant_id = 'e6a10000-0000-0000-0000-000000000001';
DELETE FROM class_categories         WHERE tenant_id = 'e6a10000-0000-0000-0000-000000000001';
DELETE FROM audit_log
 WHERE tenant_id = 'e6a10000-0000-0000-0000-000000000001' OR entity_id::text LIKE 'e6a10000-%' OR actor_id::text LIKE 'e6a10000-%';
DELETE FROM coaches                  WHERE profile_id::text LIKE 'e6a10000-%';
DELETE FROM profiles                 WHERE id::text LIKE 'e6a10000-%';
DELETE FROM auth.users               WHERE id::text LIKE 'e6a10000-%';
DELETE FROM tenant_role_permissions  WHERE role_id = 'e6a10000-0000-0000-0000-0000000000e1';
DELETE FROM tenant_roles             WHERE tenant_id = 'e6a10000-0000-0000-0000-000000000001';
DELETE FROM tenants                  WHERE id = 'e6a10000-0000-0000-0000-000000000001';

COMMIT;

SELECT (SELECT count(*) FROM tenants WHERE id = 'e6a10000-0000-0000-0000-000000000001')                 AS tenant,
       (SELECT count(*) FROM students WHERE id::text LIKE 'e6a10000-%')                                 AS students,
       (SELECT count(*) FROM progress_updates WHERE id::text LIKE 'e6a10000-%')                         AS updates,
       (SELECT count(*) FROM student_level_history WHERE tenant_id = 'e6a10000-0000-0000-0000-000000000001') AS levels,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE 'e6a10000-%')                               AS users,
       (SELECT count(*) FROM tenants WHERE id = '70000000-0000-0000-0000-000000000001')                 AS seed_tenant;
