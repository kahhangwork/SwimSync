\set ON_ERROR_STOP on
BEGIN;

DELETE FROM credit_notes             WHERE tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM package_applications     WHERE parent_package_id::text LIKE 'ac900000-%';
DELETE FROM invoice_items            WHERE invoice_id::text LIKE 'ac900000-%';
DELETE FROM invoices                 WHERE tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM parent_packages          WHERE tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM package_products         WHERE tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM parent_tenant_balances   WHERE tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM parent_tenants           WHERE tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM lesson_sessions          WHERE class_id::text LIKE 'ac900000-%';
DELETE FROM student_skill_progress   WHERE tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE 'ac900000-%';
DELETE FROM parent_students          WHERE student_id::text LIKE 'ac900000-%';
DELETE FROM audit_log                WHERE entity_id::text LIKE 'ac900000-%' OR actor_id::text LIKE 'ac900000-%'
                                        OR tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM students                 WHERE tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM tenant_level_skills      WHERE level_id::text LIKE 'ac900000-%';
DELETE FROM tenant_levels            WHERE tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM skill_grade_levels       WHERE tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM class_rates              WHERE class_id::text LIKE 'ac900000-%';
DELETE FROM classes                  WHERE tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM locations                WHERE tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM class_categories         WHERE tenant_id = 'ac900000-0000-0000-0000-000000000001';
DELETE FROM coaches                  WHERE profile_id::text LIKE 'ac900000-%';
DELETE FROM parents                  WHERE profile_id::text LIKE 'ac900000-%';
DELETE FROM profiles                 WHERE id::text LIKE 'ac900000-%';
DELETE FROM auth.users               WHERE id::text LIKE 'ac900000-%';
DELETE FROM tenants                  WHERE id = 'ac900000-0000-0000-0000-000000000001';

COMMIT;

SELECT (SELECT count(*) FROM tenants    WHERE id::text LIKE 'ac900000-%') AS tenant,
       (SELECT count(*) FROM students   WHERE id::text LIKE 'ac900000-%') AS students,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE 'ac900000-%') AS users;
