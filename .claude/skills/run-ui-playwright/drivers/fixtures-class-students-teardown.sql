
DELETE FROM trial_bookings
 WHERE class_id = 'c5000000-0000-0000-0000-0000000000C1';

DELETE FROM student_class_enrolments
 WHERE class_id = 'c5000000-0000-0000-0000-0000000000C1';

DELETE FROM class_rates
 WHERE class_id = 'c5000000-0000-0000-0000-0000000000C1';

DELETE FROM classes
 WHERE id = 'c5000000-0000-0000-0000-0000000000C1';

DELETE FROM locations
 WHERE id = 'c5000000-0000-0000-0000-0000000010c1';

DELETE FROM students
 WHERE full_name LIKE 'ClsRoster %';

DELETE FROM tenant_levels
 WHERE id = 'c5000000-0000-0000-0000-000000000010';

SELECT (SELECT count(*) FROM students WHERE full_name LIKE 'ClsRoster %') AS students,
       (SELECT count(*) FROM classes WHERE id = 'c5000000-0000-0000-0000-0000000000C1') AS classes,
       (SELECT count(*) FROM tenant_levels WHERE id = 'c5000000-0000-0000-0000-000000000010') AS levels;
