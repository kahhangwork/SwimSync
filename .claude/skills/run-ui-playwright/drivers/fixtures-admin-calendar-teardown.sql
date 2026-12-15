
BEGIN;

CREATE TEMP TABLE cal_sessions AS
  SELECT id FROM lesson_sessions
   WHERE class_id IN ('ca1c1a55-0000-0000-0000-000000000001',
                      'ca1c1a55-0000-0000-0000-000000000002');

DELETE FROM credit_applications WHERE credit_note_id IN
  (SELECT id FROM credit_notes WHERE lesson_session_id IN (SELECT id FROM cal_sessions));
DELETE FROM credit_notes    WHERE lesson_session_id IN (SELECT id FROM cal_sessions);
DELETE FROM invoice_items   WHERE lesson_session_id IN (SELECT id FROM cal_sessions)
                               OR invoice_id = 'ca100000-0000-0000-0000-0000000000e1';
DELETE FROM invoices        WHERE id = 'ca100000-0000-0000-0000-0000000000e1';

DELETE FROM attendance             WHERE lesson_session_id IN (SELECT id FROM cal_sessions);
DELETE FROM session_coach_absences WHERE lesson_session_id IN (SELECT id FROM cal_sessions);
DELETE FROM session_coaches        WHERE lesson_session_id IN (SELECT id FROM cal_sessions);
DELETE FROM audit_log
 WHERE entity_type = 'lesson_session' AND entity_id IN (SELECT id FROM cal_sessions);
DELETE FROM lesson_sessions        WHERE id IN (SELECT id FROM cal_sessions);

DELETE FROM makeup_bookings WHERE class_id IN ('ca1c1a55-0000-0000-0000-000000000001',
                                               'ca1c1a55-0000-0000-0000-000000000002')
                               OR home_class_id IN ('ca1c1a55-0000-0000-0000-000000000001',
                                                    'ca1c1a55-0000-0000-0000-000000000002');
DELETE FROM trial_bookings  WHERE class_id IN ('ca1c1a55-0000-0000-0000-000000000001',
                                               'ca1c1a55-0000-0000-0000-000000000002');
DELETE FROM class_shadow_coaches WHERE class_id IN ('ca1c1a55-0000-0000-0000-000000000001',
                                                    'ca1c1a55-0000-0000-0000-000000000002');

DELETE FROM student_class_enrolments
 WHERE student_id IN ('ca199999-0000-0000-0000-000000000001',
                      'ca199999-0000-0000-0000-000000000002',
                      'ca199999-0000-0000-0000-000000000003',
                      'ca199999-0000-0000-0000-000000000004');
DELETE FROM parent_students
 WHERE student_id IN ('ca199999-0000-0000-0000-000000000001',
                      'ca199999-0000-0000-0000-000000000002',
                      'ca199999-0000-0000-0000-000000000003',
                      'ca199999-0000-0000-0000-000000000004');
DELETE FROM students
 WHERE id IN ('ca199999-0000-0000-0000-000000000001',
              'ca199999-0000-0000-0000-000000000002',
              'ca199999-0000-0000-0000-000000000003',
              'ca199999-0000-0000-0000-000000000004');

DELETE FROM class_rates WHERE class_id IN ('ca1c1a55-0000-0000-0000-000000000001',
                                           'ca1c1a55-0000-0000-0000-000000000002');
DELETE FROM classes WHERE id IN ('ca1c1a55-0000-0000-0000-000000000001',
                                 'ca1c1a55-0000-0000-0000-000000000002');

DELETE FROM locations WHERE id IN ('ca1c1a55-0000-0000-0000-0000000010c1');

DELETE FROM parent_tenants WHERE parent_id IN (SELECT id FROM parents WHERE profile_id = 'ca100000-0000-0000-0000-0000000000d1');
DELETE FROM parents        WHERE profile_id = 'ca100000-0000-0000-0000-0000000000d1';
DELETE FROM auth.users     WHERE id = 'ca100000-0000-0000-0000-0000000000d1';
DELETE FROM profiles       WHERE id = 'ca100000-0000-0000-0000-0000000000d1';

DELETE FROM coach_rates WHERE coach_id IN (
  SELECT id FROM coaches WHERE profile_id = 'ca100000-0000-0000-0000-0000000000c2');
DELETE FROM coaches WHERE profile_id = 'ca100000-0000-0000-0000-0000000000c2';
DELETE FROM auth.users WHERE id = 'ca100000-0000-0000-0000-0000000000c2';
DELETE FROM profiles   WHERE id = 'ca100000-0000-0000-0000-0000000000c2';

SELECT
  (SELECT count(*) FROM classes WHERE id::text LIKE 'ca1c1a55-%')                   AS classes_left,
  (SELECT count(*) FROM lesson_sessions WHERE class_id::text LIKE 'ca1c1a55-%')     AS sessions_left,
  (SELECT count(*) FROM students WHERE id::text LIKE 'ca199999-%')                  AS kids_left,
  (SELECT count(*) FROM coaches WHERE profile_id = 'ca100000-0000-0000-0000-0000000000c2') AS sub_left,
  (SELECT count(*) FROM coaches WHERE profile_id = 'c0000000-0000-0000-0000-000000000001') AS seed_coach;

COMMIT;
