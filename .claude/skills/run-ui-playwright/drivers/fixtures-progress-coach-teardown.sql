\set ON_ERROR_STOP on
BEGIN;

DELETE FROM attendance WHERE lesson_session_id IN
  (SELECT id FROM lesson_sessions WHERE class_id::text LIKE '17000000-%');
DELETE FROM audit_log WHERE tenant_id = '17000000-0000-0000-0000-000000000001'
  OR entity_id::text LIKE '17000000-%'
  OR entity_id IN (SELECT id FROM lesson_sessions WHERE class_id::text LIKE '17000000-%');
DELETE FROM lesson_sessions WHERE class_id::text LIKE '17000000-%';
DELETE FROM progress_updates WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM progress_spread_dates WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM student_skill_progress WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM student_grade_history WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM student_level_history WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM class_shadow_coaches WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE '17000000-%';
DELETE FROM students WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM class_rates WHERE class_id::text LIKE '17000000-%';
DELETE FROM classes WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM tenant_level_skills WHERE level_id::text LIKE '17000000-%';
DELETE FROM tenant_levels WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM locations WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM class_categories WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM skill_grade_levels WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM coaches WHERE profile_id IN ('17000000-0000-0000-0000-0000000000a1','17000000-0000-0000-0000-0000000000a2');
DELETE FROM profiles WHERE id IN ('17000000-0000-0000-0000-0000000000a1','17000000-0000-0000-0000-0000000000a2');
DELETE FROM auth.users WHERE id IN ('17000000-0000-0000-0000-0000000000a1','17000000-0000-0000-0000-0000000000a2');
DELETE FROM tenants WHERE id = '17000000-0000-0000-0000-000000000001';

COMMIT;

SELECT (SELECT count(*) FROM tenants WHERE id = '17000000-0000-0000-0000-000000000001') AS tenant,
       (SELECT count(*) FROM students WHERE id::text LIKE '17000000-%')                  AS students,
       (SELECT count(*) FROM progress_updates WHERE student_id::text LIKE '17000000-%')  AS updates,
       (SELECT count(*) FROM lesson_sessions WHERE class_id::text LIKE '17000000-%')     AS sessions,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE '17000000-%')                AS users;
