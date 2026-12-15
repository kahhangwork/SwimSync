
\set ON_ERROR_STOP on
BEGIN;

DELETE FROM session_coaches   WHERE lesson_session_id IN
  (SELECT id FROM lesson_sessions WHERE class_id::text LIKE 'b3000000-%');
DELETE FROM session_coach_absences WHERE lesson_session_id IN
  (SELECT id FROM lesson_sessions WHERE class_id::text LIKE 'b3000000-%');
DELETE FROM attendance        WHERE lesson_session_id IN
  (SELECT id FROM lesson_sessions WHERE class_id::text LIKE 'b3000000-%');
DELETE FROM audit_log         WHERE entity_id IN
  (SELECT id FROM lesson_sessions WHERE class_id::text LIKE 'b3000000-%');
DELETE FROM audit_log         WHERE entity_id::text LIKE 'b3000000-%';
DELETE FROM audit_log         WHERE tenant_id = 'b3000000-0000-0000-0000-000000000001';
DELETE FROM lesson_sessions   WHERE class_id::text LIKE 'b3000000-%';
DELETE FROM trial_bookings    WHERE tenant_id = 'b3000000-0000-0000-0000-000000000001';
DELETE FROM makeup_bookings   WHERE tenant_id = 'b3000000-0000-0000-0000-000000000001';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE 'b3000000-%';
DELETE FROM students          WHERE tenant_id = 'b3000000-0000-0000-0000-000000000001';
DELETE FROM class_rates       WHERE class_id::text LIKE 'b3000000-%';
DELETE FROM classes           WHERE tenant_id = 'b3000000-0000-0000-0000-000000000001';
DELETE FROM locations         WHERE tenant_id = 'b3000000-0000-0000-0000-000000000001';
DELETE FROM class_categories  WHERE tenant_id = 'b3000000-0000-0000-0000-000000000001';
UPDATE tenants SET owner_profile_id = NULL WHERE id = 'b3000000-0000-0000-0000-000000000001';
DELETE FROM coaches           WHERE profile_id IN
  ('b3000000-0000-0000-0000-0000000000a1','b3000000-0000-0000-0000-0000000000a2');
DELETE FROM profiles          WHERE id IN
  ('b3000000-0000-0000-0000-0000000000a1','b3000000-0000-0000-0000-0000000000a2');
DELETE FROM auth.users        WHERE id IN
  ('b3000000-0000-0000-0000-0000000000a1','b3000000-0000-0000-0000-0000000000a2');
DELETE FROM tenants           WHERE id = 'b3000000-0000-0000-0000-000000000001';

COMMIT;

SELECT (SELECT count(*) FROM tenants  WHERE id = 'b3000000-0000-0000-0000-000000000001') AS tenant,
       (SELECT count(*) FROM students WHERE id::text LIKE 'b3000000-%')                   AS students,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE 'b3000000-%')                 AS users;
