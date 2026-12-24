
BEGIN;

DELETE FROM student_claims
 WHERE student_id = 'c1a00000-0000-0000-0000-00000000e001'
    OR parent_id IN (SELECT id FROM parents
                      WHERE profile_id = 'c1a00000-0000-0000-0000-00000000d001');

CREATE TEMP TABLE _claim_students ON COMMIT DROP AS
SELECT 'c1a00000-0000-0000-0000-00000000e001'::uuid AS id
UNION
SELECT 'c1a00000-0000-0000-0000-00000000e002'::uuid
UNION
SELECT ps.student_id
  FROM parent_students ps
  JOIN parents p ON p.id = ps.parent_id
 WHERE p.profile_id = 'c1a00000-0000-0000-0000-00000000d001';

DELETE FROM attendance
 WHERE student_id IN (SELECT id FROM _claim_students);

DELETE FROM lesson_sessions
 WHERE id = 'c1a00000-0000-0000-0000-00000000f001';

DELETE FROM student_class_enrolments
 WHERE student_id IN (SELECT id FROM _claim_students);
DELETE FROM parent_students
 WHERE student_id IN (SELECT id FROM _claim_students);
DELETE FROM students
 WHERE id IN (SELECT id FROM _claim_students);

DELETE FROM audit_log WHERE actor_id = 'c1a00000-0000-0000-0000-00000000d001';
DELETE FROM auth.users WHERE id = 'c1a00000-0000-0000-0000-00000000d001';

COMMIT;


SELECT
  (SELECT count(*) FROM students
    WHERE id = 'c1a00000-0000-0000-0000-00000000e001')            AS ethan,
  (SELECT count(*) FROM lesson_sessions
    WHERE id = 'c1a00000-0000-0000-0000-00000000f001')            AS session,
  (SELECT count(*) FROM auth.users
    WHERE id = 'c1a00000-0000-0000-0000-00000000d001')            AS claim_parent,
  (SELECT count(*) FROM student_claims sc
    WHERE sc.student_id = 'c1a00000-0000-0000-0000-00000000e001') AS claims;
