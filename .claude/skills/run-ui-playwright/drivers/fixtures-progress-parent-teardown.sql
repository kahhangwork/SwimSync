\set ON_ERROR_STOP on
BEGIN;

DELETE FROM audit_log
 WHERE tenant_id IN ('ae500000-0000-0000-7000-000000000001','ae500000-0000-0000-7000-000000000002')
    OR entity_id IN (SELECT id FROM students WHERE id::text LIKE 'ae500000-%')
    OR actor_id::text LIKE 'ae500000-%';
DELETE FROM progress_updates         WHERE student_id::text LIKE 'ae500000-%';
DELETE FROM invoices                 WHERE tenant_id = 'ae500000-0000-0000-7000-000000000001';
DELETE FROM attendance
 WHERE lesson_session_id IN (SELECT id FROM lesson_sessions WHERE class_id = 'ae500000-0000-0000-0000-0000000000c1');
DELETE FROM lesson_sessions          WHERE class_id = 'ae500000-0000-0000-0000-0000000000c1';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE 'ae500000-%';
DELETE FROM student_skill_progress   WHERE student_id::text LIKE 'ae500000-%';
DELETE FROM student_grade_history    WHERE student_id::text LIKE 'ae500000-%';
DELETE FROM student_level_history    WHERE student_id::text LIKE 'ae500000-%';
DELETE FROM parent_students          WHERE student_id::text LIKE 'ae500000-%';
DELETE FROM parent_tenant_balances   WHERE tenant_id::text LIKE 'ae500000-%';
DELETE FROM parent_tenants           WHERE tenant_id::text LIKE 'ae500000-%';
DELETE FROM students                 WHERE id::text LIKE 'ae500000-%';
DELETE FROM class_rates              WHERE class_id = 'ae500000-0000-0000-0000-0000000000c1';
DELETE FROM classes                  WHERE id = 'ae500000-0000-0000-0000-0000000000c1';
DELETE FROM tenant_level_skills      WHERE level_id::text LIKE 'ae500000-%';
DELETE FROM tenant_levels            WHERE tenant_id::text LIKE 'ae500000-%';
DELETE FROM skill_grade_levels       WHERE tenant_id::text LIKE 'ae500000-%';
DELETE FROM locations                WHERE tenant_id::text LIKE 'ae500000-%';
DELETE FROM class_categories         WHERE tenant_id::text LIKE 'ae500000-%';
UPDATE tenants SET owner_profile_id = NULL WHERE id = 'ae500000-0000-0000-7000-000000000001';
DELETE FROM coaches    WHERE profile_id::text LIKE 'ae500000-%';
DELETE FROM parents    WHERE profile_id::text LIKE 'ae500000-%';
DELETE FROM profiles   WHERE id::text LIKE 'ae500000-%';
DELETE FROM auth.users WHERE id::text LIKE 'ae500000-%';
DELETE FROM tenants    WHERE id::text LIKE 'ae500000-%';

COMMIT;

SELECT (SELECT count(*) FROM tenants WHERE id::text LIKE 'ae500000-%') AS tenants,
       (SELECT count(*) FROM students WHERE id::text LIKE 'ae500000-%') AS students,
       (SELECT count(*) FROM progress_updates WHERE tenant_id::text LIKE 'ae500000-%') AS updates,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE 'ae500000-%') AS users,
       (SELECT count(*) FROM tenants WHERE id = '70000000-0000-0000-0000-000000000001') AS seed_tenant;
