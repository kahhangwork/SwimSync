
BEGIN;

DELETE FROM makeup_bookings WHERE id = 'a6000000-0000-0000-0000-0000000000a8'::uuid;
DELETE FROM trial_bookings  WHERE id = 'a6000000-0000-0000-0000-0000000000a9'::uuid;

DELETE FROM coach_payouts WHERE id = 'a6000000-0000-0000-0000-0000000000fb'::uuid;

DELETE FROM credit_notes  WHERE id = 'a6000000-0000-0000-0000-0000000000fa'::uuid;
DELETE FROM invoice_items WHERE id = 'a6000000-0000-0000-0000-0000000000f2'::uuid;
DELETE FROM invoices      WHERE id = 'a6000000-0000-0000-0000-0000000000f1'::uuid;

DELETE FROM attendance      WHERE id = 'a6000000-0000-0000-0000-0000000000e2'::uuid;
DELETE FROM lesson_sessions WHERE id = 'a6000000-0000-0000-0000-0000000000e1'::uuid;

DELETE FROM parent_packages  WHERE id = 'a6000000-0000-0000-0000-0000000000d2'::uuid;
DELETE FROM package_products WHERE id = 'a6000000-0000-0000-0000-0000000000d1'::uuid;

DELETE FROM student_class_enrolments
 WHERE student_id IN ('a6000000-0000-0000-7000-0000000000a1'::uuid,
                      'a6000000-0000-0000-0000-0000000000a2'::uuid,
              'a6000000-0000-0000-0000-0000000000a3'::uuid);
DELETE FROM parent_students
 WHERE student_id IN ('a6000000-0000-0000-7000-0000000000a1'::uuid,
                      'a6000000-0000-0000-0000-0000000000a2'::uuid,
              'a6000000-0000-0000-0000-0000000000a3'::uuid);
DELETE FROM students
 WHERE id IN ('a6000000-0000-0000-7000-0000000000a1'::uuid,
              'a6000000-0000-0000-0000-0000000000a2'::uuid,
              'a6000000-0000-0000-0000-0000000000a3'::uuid);

DELETE FROM tenant_level_skills
 WHERE level_id IN ('a6000000-0000-0000-0000-0000000000c1'::uuid,
                    'a6000000-0000-0000-0000-0000000000c2'::uuid);
DELETE FROM tenant_levels
 WHERE id IN ('a6000000-0000-0000-0000-0000000000c1'::uuid,
              'a6000000-0000-0000-0000-0000000000c2'::uuid);

DELETE FROM class_rates WHERE class_id IN ('a6000000-0000-0000-0000-0000000000c0'::uuid, 'a6000000-0000-0000-0000-0000000000c9'::uuid);
DELETE FROM classes     WHERE id       IN ('a6000000-0000-0000-0000-0000000000c0'::uuid, 'a6000000-0000-0000-0000-0000000000c9'::uuid);
DELETE FROM locations   WHERE id       = 'a6000000-0000-0000-0000-0000000010c1'::uuid;

DELETE FROM parent_tenants
 WHERE parent_id IN (SELECT id FROM parents
                      WHERE profile_id = 'a6000000-0000-0000-0000-0000000000b1'::uuid);
DELETE FROM auth.users WHERE id = 'a6000000-0000-0000-0000-0000000000b1'::uuid;

COMMIT;

SELECT (SELECT count(*) FROM students         WHERE full_name LIKE 'AdmGeo %') AS students,
       (SELECT count(*) FROM tenant_levels    WHERE label     LIKE 'AdmGeo %') AS levels,
       (SELECT count(*) FROM package_products WHERE name      LIKE 'AdmGeo %') AS products,
       (SELECT count(*) FROM parent_packages  WHERE name      LIKE 'AdmGeo %') AS packages,
       (SELECT count(*) FROM invoices         WHERE id = 'a6000000-0000-0000-0000-0000000000f1'::uuid) AS invoices,
       (SELECT count(*) FROM credit_notes     WHERE id = 'a6000000-0000-0000-0000-0000000000fa'::uuid) AS credit_notes,
       (SELECT count(*) FROM attendance       WHERE id = 'a6000000-0000-0000-0000-0000000000e2'::uuid) AS attendance,
       (SELECT count(*) FROM profiles         WHERE id = 'a6000000-0000-0000-0000-0000000000b1'::uuid) AS parent_profile,
       (SELECT count(*) FROM coach_payouts    WHERE id = 'a6000000-0000-0000-0000-0000000000fb'::uuid) AS coach_payouts,
       (SELECT count(*) FROM classes          WHERE title = 'Saturday Beginners') AS seed_class,
       (SELECT count(*) FROM coaches)                                             AS seed_coach;
