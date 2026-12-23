
\set ON_ERROR_STOP on
BEGIN;

DELETE FROM audit_log              WHERE tenant_id = 'b4000000-0000-0000-0000-000000000001'
                                      OR actor_id IN ('b4000000-0000-0000-0000-0000000000a1','b4000000-0000-0000-0000-0000000000a2');
DELETE FROM attendance             WHERE student_id::text LIKE 'b4000000-%';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE 'b4000000-%';
DELETE FROM lesson_sessions        WHERE class_id::text LIKE 'b4000000-%';
DELETE FROM student_skill_progress WHERE tenant_id = 'b4000000-0000-0000-0000-000000000001';
DELETE FROM students               WHERE tenant_id = 'b4000000-0000-0000-0000-000000000001';
DELETE FROM tenant_level_skills    WHERE level_id::text LIKE 'b4000000-%';
DELETE FROM tenant_levels          WHERE tenant_id = 'b4000000-0000-0000-0000-000000000001';
DELETE FROM skill_grade_levels     WHERE tenant_id = 'b4000000-0000-0000-0000-000000000001';
DELETE FROM class_rates            WHERE class_id::text LIKE 'b4000000-%';
DELETE FROM classes                WHERE tenant_id = 'b4000000-0000-0000-0000-000000000001';
DELETE FROM locations              WHERE tenant_id = 'b4000000-0000-0000-0000-000000000001';
DELETE FROM class_categories       WHERE tenant_id = 'b4000000-0000-0000-0000-000000000001';
DELETE FROM coaches                WHERE profile_id IN ('b4000000-0000-0000-0000-0000000000a1','b4000000-0000-0000-0000-0000000000a2');
DELETE FROM profiles               WHERE id IN ('b4000000-0000-0000-0000-0000000000a1','b4000000-0000-0000-0000-0000000000a2');
DELETE FROM auth.users             WHERE id IN ('b4000000-0000-0000-0000-0000000000a1','b4000000-0000-0000-0000-0000000000a2');
DELETE FROM tenants                WHERE id = 'b4000000-0000-0000-0000-000000000001';

COMMIT;

SELECT (SELECT count(*) FROM tenants  WHERE id = 'b4000000-0000-0000-0000-000000000001') AS tenant,
       (SELECT count(*) FROM students WHERE id::text LIKE 'b4000000-%')                   AS students,
       (SELECT count(*) FROM auth.users WHERE id IN ('b4000000-0000-0000-0000-0000000000a1','b4000000-0000-0000-0000-0000000000a2')) AS coach;
