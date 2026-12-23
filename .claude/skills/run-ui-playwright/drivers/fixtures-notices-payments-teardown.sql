\set ON_ERROR_STOP on
BEGIN;

DELETE FROM payment_not_received   WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM payment_records        WHERE invoice_id IN (SELECT id FROM invoices WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001');
DELETE FROM invoices               WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM parent_packages        WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM package_products       WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM absence_notices        WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM attendance             WHERE lesson_session_id IN (SELECT id FROM lesson_sessions WHERE class_id::text LIKE 'b5010000-%');
DELETE FROM lesson_sessions        WHERE class_id::text LIKE 'b5010000-%';
DELETE FROM student_class_enrolments WHERE class_id::text LIKE 'b5010000-%';
DELETE FROM parent_students        WHERE student_id::text LIKE 'b5010000-%';
DELETE FROM parent_tenant_balances WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM parent_tenants         WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM audit_log              WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM students               WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM class_rates            WHERE class_id::text LIKE 'b5010000-%';
DELETE FROM classes                WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM locations              WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM class_categories       WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM skill_grade_levels     WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM coach_rates            WHERE coach_id IN (SELECT id FROM coaches WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001');
UPDATE tenants SET owner_profile_id = NULL WHERE id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM coaches                WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM parents                WHERE profile_id::text LIKE 'b5010000-%';
DELETE FROM profiles               WHERE id::text LIKE 'b5010000-%';
DELETE FROM auth.users             WHERE id::text LIKE 'b5010000-%';
DELETE FROM tenants                WHERE id = 'b5010000-0000-0000-0000-000000000001';

COMMIT;
