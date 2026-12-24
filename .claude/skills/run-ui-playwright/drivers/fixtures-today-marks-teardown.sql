\set ON_ERROR_STOP on
BEGIN;

DELETE FROM attendance        WHERE lesson_session_id IN
  (SELECT id FROM lesson_sessions WHERE class_id::text LIKE '9a000000-%');
DELETE FROM audit_log         WHERE tenant_id = '9a000000-0000-0000-0000-000000000001'
  OR entity_id::text LIKE '9a000000-%'
  OR entity_id IN (SELECT id FROM lesson_sessions WHERE class_id::text LIKE '9a000000-%');
DELETE FROM absence_notices   WHERE tenant_id = '9a000000-0000-0000-0000-000000000001';
DELETE FROM lesson_sessions   WHERE class_id::text LIKE '9a000000-%';
DELETE FROM trial_bookings    WHERE tenant_id = '9a000000-0000-0000-0000-000000000001';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE '9a000000-%';
DELETE FROM students          WHERE tenant_id = '9a000000-0000-0000-0000-000000000001';
DELETE FROM class_rates       WHERE class_id::text LIKE '9a000000-%';
DELETE FROM classes           WHERE tenant_id = '9a000000-0000-0000-0000-000000000001';
DELETE FROM locations         WHERE tenant_id = '9a000000-0000-0000-0000-000000000001';
DELETE FROM class_categories  WHERE tenant_id = '9a000000-0000-0000-0000-000000000001';
DELETE FROM skill_grade_levels WHERE tenant_id = '9a000000-0000-0000-0000-000000000001';
DELETE FROM coaches           WHERE profile_id IN
  ('9a000000-0000-0000-0000-0000000000a1','9a000000-0000-0000-0000-0000000000a2');
DELETE FROM profiles          WHERE id IN
  ('9a000000-0000-0000-0000-0000000000a1','9a000000-0000-0000-0000-0000000000a2');
DELETE FROM auth.users        WHERE id IN
  ('9a000000-0000-0000-0000-0000000000a1','9a000000-0000-0000-0000-0000000000a2');
DELETE FROM tenants           WHERE id = '9a000000-0000-0000-0000-000000000001';

COMMIT;

SELECT (SELECT count(*) FROM tenants  WHERE id = '9a000000-0000-0000-0000-000000000001') AS tenant,
       (SELECT count(*) FROM students WHERE id::text LIKE '9a000000-%')                   AS students,
       (SELECT count(*) FROM lesson_sessions WHERE class_id::text LIKE '9a000000-%')      AS sessions,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE '9a000000-%')                 AS users;
