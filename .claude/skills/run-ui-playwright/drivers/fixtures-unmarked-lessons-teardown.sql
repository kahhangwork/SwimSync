
BEGIN;

CREATE TEMP TABLE _um_students ON COMMIT DROP AS
SELECT ps.student_id AS id
  FROM parent_students ps
  JOIN parents p ON p.id = ps.parent_id
 WHERE p.profile_id = 'b0000000-0000-0000-7000-000000000001';

CREATE TEMP TABLE _um_sessions ON COMMIT DROP AS
SELECT DISTINCT lesson_session_id AS id
  FROM attendance
 WHERE student_id IN (SELECT id FROM _um_students)
UNION
SELECT ls.id
  FROM lesson_sessions ls
  JOIN classes c ON c.id = ls.class_id
 WHERE c.title = 'Saturday Beginners'
   AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id = ls.id);

DELETE FROM attendance WHERE student_id IN (SELECT id FROM _um_students);

DELETE FROM lesson_sessions ls
 WHERE ls.id IN (SELECT id FROM _um_sessions)
   AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id = ls.id);

DELETE FROM student_class_enrolments WHERE student_id IN (SELECT id FROM _um_students);
DELETE FROM parent_students          WHERE student_id IN (SELECT id FROM _um_students);
DELETE FROM students                 WHERE id         IN (SELECT id FROM _um_students);

DELETE FROM audit_log WHERE actor_id = 'b0000000-0000-0000-7000-000000000001';
DELETE FROM auth.users WHERE id = 'b0000000-0000-0000-7000-000000000001';

COMMIT;

SELECT
  (SELECT count(*) FROM students WHERE full_name IN ('Ana Tan', 'Ben Tan'))  AS um_students,
  (SELECT count(*) FROM auth.users
    WHERE id = 'b0000000-0000-0000-7000-000000000001')                       AS um_parent,
  (SELECT count(*) FROM audit_log
    WHERE actor_id = 'b0000000-0000-0000-7000-000000000001')                 AS audit_rows,
  (SELECT count(*) FROM student_class_enrolments e JOIN classes c ON c.id = e.class_id
    WHERE c.title = 'Saturday Beginners')                                    AS other_enrolments;
