
\set ON_ERROR_STOP on
BEGIN;

DELETE FROM package_refunds        WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
DELETE FROM billing_periods        WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
DELETE FROM parent_packages        WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
UPDATE tenants SET default_package_product_id = NULL, owner_profile_id = NULL
 WHERE id = 'c8000000-0000-0000-0000-000000000001';
UPDATE class_categories SET default_product_id = NULL
 WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
DELETE FROM package_products       WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
DELETE FROM parent_students        WHERE student_id::text LIKE 'c8000000-%';
DELETE FROM students               WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
DELETE FROM parent_tenant_balances WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
DELETE FROM parent_tenants         WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
DELETE FROM audit_log              WHERE entity_id::text LIKE 'c8000000-%';
DELETE FROM audit_log              WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
DELETE FROM class_categories       WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
DELETE FROM skill_grade_levels     WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
DELETE FROM parents                WHERE profile_id::text LIKE 'c8000000-%';
DELETE FROM profiles               WHERE id::text LIKE 'c8000000-%';
DELETE FROM auth.users             WHERE id::text LIKE 'c8000000-%';
DELETE FROM tenants                WHERE id = 'c8000000-0000-0000-0000-000000000001';

COMMIT;

SELECT (SELECT count(*) FROM tenants    WHERE id = 'c8000000-0000-0000-0000-000000000001') AS tenant,
       (SELECT count(*) FROM students   WHERE id::text LIKE 'c8000000-%')                   AS students,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE 'c8000000-%')                   AS users;
