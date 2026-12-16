
DELETE FROM student_skill_progress
 WHERE student_id IN (
   SELECT id FROM students WHERE full_name LIKE 'Assess %'
 );

DELETE FROM student_skill_progress
 WHERE skill_id IN (
   '12100000-0000-0000-0000-000000000001'::uuid,
   '12100000-0000-0000-0000-000000000002'::uuid,
   '12100000-0000-0000-0000-000000000003'::uuid,
   '12100000-0000-0000-0000-000000000004'::uuid
 );

DELETE FROM student_class_enrolments
 WHERE student_id IN (
   SELECT id FROM students WHERE full_name LIKE 'Assess %'
 );

DELETE FROM students WHERE full_name LIKE 'Assess %';

DELETE FROM tenant_level_skills
 WHERE level_id IN (
   '12000000-0000-0000-0000-000000000003'::uuid,
   '12000000-0000-0000-0000-000000000001'::uuid,
   '12000000-0000-0000-0000-000000000002'::uuid
 );

DELETE FROM tenant_levels
 WHERE id IN (
   '12000000-0000-0000-0000-000000000003'::uuid,
   '12000000-0000-0000-0000-000000000001'::uuid,
   '12000000-0000-0000-0000-000000000002'::uuid
 );

SELECT (SELECT count(*) FROM tenant_levels WHERE label LIKE 'Assess %')          AS levels,
       (SELECT count(*) FROM tenant_level_skills WHERE label LIKE 'Assess %')    AS skills,
       (SELECT count(*) FROM students WHERE full_name LIKE 'Assess %')           AS students,
       (SELECT count(*) FROM student_skill_progress p
          JOIN students s ON s.id = p.student_id
         WHERE s.full_name LIKE 'Assess %')                                      AS progress;
