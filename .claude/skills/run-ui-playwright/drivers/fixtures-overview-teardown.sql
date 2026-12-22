
\set ON_ERROR_STOP on
BEGIN;

DELETE FROM invoices WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
DELETE FROM billing_periods WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
DELETE FROM parent_packages WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
DELETE FROM student_payment_tags WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
UPDATE tenants SET default_package_product_id = NULL, owner_profile_id = NULL WHERE id = 'c9800000-0000-0000-0000-000000000001';
UPDATE profiles SET admin_role_id = NULL WHERE id::text LIKE 'c9800000-%';
DELETE FROM package_products WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
DELETE FROM parent_students WHERE student_id::text LIKE 'c9800000-%';
DELETE FROM students WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
DELETE FROM parent_tenant_balances WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
DELETE FROM parent_tenants WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
DELETE FROM audit_log WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001' OR entity_id::text LIKE 'c9800000-%';
DELETE FROM parents WHERE profile_id::text LIKE 'c9800000-%';
DELETE FROM profiles WHERE id::text LIKE 'c9800000-%';
DELETE FROM auth.users WHERE id::text LIKE 'c9800000-%';
DELETE FROM tenant_role_permissions WHERE role_id = 'c9800000-0000-0000-0000-0000000000e1';
DELETE FROM tenant_roles WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
DELETE FROM class_categories WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
DELETE FROM skill_grade_levels WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
DELETE FROM tenants WHERE id = 'c9800000-0000-0000-0000-000000000001';

COMMIT;

SELECT (SELECT count(*) FROM tenants WHERE id = 'c9800000-0000-0000-0000-000000000001') AS tenant,
       (SELECT count(*) FROM students WHERE id::text LIKE 'c9800000-%') AS students,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE 'c9800000-%') AS users;
