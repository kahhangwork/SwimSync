
\set ON_ERROR_STOP on
BEGIN;

DELETE FROM student_class_enrolments WHERE class_id::text LIKE 'a10c0000-%';
DELETE FROM lesson_sessions        WHERE class_id::text LIKE 'a10c0000-%';
DELETE FROM students               WHERE id::text LIKE 'a10c0000-%';
DELETE FROM class_rates            WHERE class_id::text LIKE 'a10c0000-%';
DELETE FROM classes                WHERE id::text LIKE 'a10c0000-%';
DELETE FROM locations              WHERE id::text LIKE 'a10c0000-%';
DELETE FROM trial_rates            WHERE tenant_id = 'a10c0000-0000-0000-0000-000000000001';
DELETE FROM tenant_level_skills    WHERE level_id::text LIKE 'a10c0000-%';
DELETE FROM tenant_levels          WHERE tenant_id = 'a10c0000-0000-0000-0000-000000000001';
DELETE FROM class_categories       WHERE tenant_id = 'a10c0000-0000-0000-0000-000000000001';
UPDATE tenants SET owner_profile_id = NULL WHERE id = 'a10c0000-0000-0000-0000-000000000001';
DELETE FROM parent_tenant_balances WHERE tenant_id = 'a10c0000-0000-0000-0000-000000000001';
DELETE FROM parent_tenants         WHERE tenant_id = 'a10c0000-0000-0000-0000-000000000001';
DELETE FROM audit_log              WHERE entity_id::text LIKE 'a10c0000-%';
DELETE FROM audit_log              WHERE tenant_id = 'a10c0000-0000-0000-0000-000000000001';
DELETE FROM skill_grade_levels     WHERE tenant_id = 'a10c0000-0000-0000-0000-000000000001';
DELETE FROM coaches                WHERE profile_id::text LIKE 'a10c0000-%';
DELETE FROM parents                WHERE profile_id::text LIKE 'a10c0000-%';
DELETE FROM profiles               WHERE id::text LIKE 'a10c0000-%';
DELETE FROM auth.users             WHERE id::text LIKE 'a10c0000-%';
DELETE FROM tenants                WHERE id = 'a10c0000-0000-0000-0000-000000000001';

COMMIT;

SELECT (SELECT count(*) FROM tenants    WHERE id = 'a10c0000-0000-0000-0000-000000000001') AS tenant,
       (SELECT count(*) FROM classes    WHERE id::text LIKE 'a10c0000-%')                   AS classes,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE 'a10c0000-%')                   AS users;
