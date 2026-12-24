\set ON_ERROR_STOP on
BEGIN;

DELETE FROM audit_log
 WHERE tenant_id = 'a7f10000-0000-0000-7000-000000000001'
    OR entity_id IN (SELECT id FROM students WHERE id::text LIKE 'a7f10000-%')
    OR actor_id::text LIKE 'a7f10000-%';
DELETE FROM progress_updates         WHERE tenant_id = 'a7f10000-0000-0000-7000-000000000001';
DELETE FROM progress_spread_dates    WHERE tenant_id = 'a7f10000-0000-0000-7000-000000000001';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE 'a7f10000-%';
DELETE FROM student_level_history    WHERE student_id::text LIKE 'a7f10000-%';
DELETE FROM parent_students          WHERE student_id::text LIKE 'a7f10000-%';
DELETE FROM parent_tenant_balances   WHERE tenant_id = 'a7f10000-0000-0000-7000-000000000001';
DELETE FROM parent_tenants           WHERE tenant_id = 'a7f10000-0000-0000-7000-000000000001';
DELETE FROM students                 WHERE id::text LIKE 'a7f10000-%';
DELETE FROM class_rates              WHERE class_id::text LIKE 'a7f10000-%';
DELETE FROM classes                  WHERE id::text LIKE 'a7f10000-%';
DELETE FROM skill_grade_levels       WHERE tenant_id = 'a7f10000-0000-0000-7000-000000000001';
DELETE FROM locations                WHERE tenant_id = 'a7f10000-0000-0000-7000-000000000001';
DELETE FROM class_categories         WHERE tenant_id = 'a7f10000-0000-0000-7000-000000000001';
UPDATE tenants SET owner_profile_id = NULL WHERE id = 'a7f10000-0000-0000-7000-000000000001';
DELETE FROM coaches    WHERE profile_id::text LIKE 'a7f10000-%';
DELETE FROM parents    WHERE profile_id::text LIKE 'a7f10000-%';
DELETE FROM profiles   WHERE id::text LIKE 'a7f10000-%';
DELETE FROM auth.users WHERE id::text LIKE 'a7f10000-%';
DELETE FROM tenants    WHERE id = 'a7f10000-0000-0000-7000-000000000001';

COMMIT;

SELECT (SELECT count(*) FROM tenants WHERE id::text LIKE 'a7f10000-%') AS tenants,
       (SELECT count(*) FROM students WHERE id::text LIKE 'a7f10000-%') AS students,
       (SELECT count(*) FROM progress_updates WHERE tenant_id::text LIKE 'a7f10000-%') AS updates,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE 'a7f10000-%') AS users;
