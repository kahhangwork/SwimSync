\set ON_ERROR_STOP on
BEGIN;

DELETE FROM coach_payouts      WHERE tenant_id = '9b000000-0000-0000-0000-000000000001';
DELETE FROM lesson_presence    WHERE tenant_id = '9b000000-0000-0000-0000-000000000001';
DELETE FROM attendance         WHERE lesson_session_id::text LIKE '9b000000-%';
DELETE FROM audit_log          WHERE tenant_id = '9b000000-0000-0000-0000-000000000001'
  OR entity_id::text LIKE '9b000000-%';
DELETE FROM lesson_sessions    WHERE class_id::text LIKE '9b000000-%';
DELETE FROM students           WHERE tenant_id = '9b000000-0000-0000-0000-000000000001';
DELETE FROM class_rates        WHERE class_id::text LIKE '9b000000-%';
DELETE FROM classes            WHERE tenant_id = '9b000000-0000-0000-0000-000000000001';
DELETE FROM locations          WHERE tenant_id = '9b000000-0000-0000-0000-000000000001';
DELETE FROM class_categories   WHERE tenant_id = '9b000000-0000-0000-0000-000000000001';
DELETE FROM skill_grade_levels WHERE tenant_id = '9b000000-0000-0000-0000-000000000001';
UPDATE tenants SET owner_profile_id = NULL WHERE id = '9b000000-0000-0000-0000-000000000001';
DELETE FROM coaches            WHERE profile_id::text LIKE '9b000000-%';
DELETE FROM profiles           WHERE id::text LIKE '9b000000-%';
DELETE FROM auth.users         WHERE id::text LIKE '9b000000-%';
DELETE FROM tenants            WHERE id = '9b000000-0000-0000-0000-000000000001';

COMMIT;

SELECT (SELECT count(*) FROM tenants  WHERE id = '9b000000-0000-0000-0000-000000000001') AS tenant,
       (SELECT count(*) FROM students WHERE id::text LIKE '9b000000-%')                   AS students,
       (SELECT count(*) FROM lesson_sessions WHERE class_id::text LIKE '9b000000-%')      AS sessions,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE '9b000000-%')                 AS users;
