
\set ON_ERROR_STOP on

CREATE TEMP TABLE rc_sessions AS
SELECT ls.id
  FROM lesson_sessions ls
 WHERE ls.class_id IN ('c7000000-0000-0000-0000-00000000000a',
                       'c7000000-0000-0000-0000-00000000000b');

DELETE FROM attendance             WHERE lesson_session_id IN (SELECT id FROM rc_sessions);
DELETE FROM session_coach_absences WHERE lesson_session_id IN (SELECT id FROM rc_sessions);
DELETE FROM session_coaches        WHERE lesson_session_id IN (SELECT id FROM rc_sessions);
DELETE FROM lesson_sessions        WHERE id IN (SELECT id FROM rc_sessions);

DELETE FROM class_shadow_coaches
 WHERE class_id IN ('c7000000-0000-0000-0000-00000000000a',
                    'c7000000-0000-0000-0000-00000000000b');

DELETE FROM trial_bookings  WHERE class_id IN ('c7000000-0000-0000-0000-00000000000a',
                                               'c7000000-0000-0000-0000-00000000000b');
DELETE FROM makeup_bookings WHERE class_id IN ('c7000000-0000-0000-0000-00000000000a',
                                               'c7000000-0000-0000-0000-00000000000b');
DELETE FROM student_class_enrolments
 WHERE class_id IN ('c7000000-0000-0000-0000-00000000000a',
                    'c7000000-0000-0000-0000-00000000000b');

DELETE FROM audit_log
 WHERE entity_id IN ('c7000000-0000-0000-0000-00000000000e',
                     'c7000000-0000-0000-0000-00000000000f',
                     'c7000000-0000-0000-0000-000000000010')
    OR actor_id  IN ('c7000000-0000-0000-0000-000000000001',
                     'c7000000-0000-0000-0000-000000000002');
DELETE FROM parent_students WHERE student_id IN ('c7000000-0000-0000-0000-00000000000e',
                                                 'c7000000-0000-0000-0000-00000000000f',
                                                 'c7000000-0000-0000-0000-000000000010');
DELETE FROM students WHERE id IN ('c7000000-0000-0000-0000-00000000000e',
                                  'c7000000-0000-0000-0000-00000000000f',
                                  'c7000000-0000-0000-0000-000000000010');

DELETE FROM classes WHERE id IN ('c7000000-0000-0000-0000-00000000000a',
                                 'c7000000-0000-0000-0000-00000000000b');

DELETE FROM locations WHERE id IN ('c7000000-0000-0000-0000-0000000010c1');

DELETE FROM coach_payout_items WHERE payout_id IN (
  SELECT p.id FROM coach_payouts p JOIN coaches c ON c.id = p.coach_id
   WHERE c.profile_id IN ('c7000000-0000-0000-0000-000000000001',
                          'c7000000-0000-0000-0000-000000000002'));
DELETE FROM coach_payouts WHERE coach_id IN (
  SELECT id FROM coaches WHERE profile_id IN ('c7000000-0000-0000-0000-000000000001',
                                              'c7000000-0000-0000-0000-000000000002'));
DELETE FROM coach_rates WHERE coach_id IN (
  SELECT id FROM coaches WHERE profile_id IN ('c7000000-0000-0000-0000-000000000001',
                                              'c7000000-0000-0000-0000-000000000002'));
DELETE FROM coaches WHERE profile_id IN ('c7000000-0000-0000-0000-000000000001',
                                         'c7000000-0000-0000-0000-000000000002');
DELETE FROM auth.users WHERE id IN ('c7000000-0000-0000-0000-000000000001',
                                    'c7000000-0000-0000-0000-000000000002');
DELETE FROM profiles WHERE id IN ('c7000000-0000-0000-0000-000000000001',
                                  'c7000000-0000-0000-0000-000000000002');

SELECT
  (SELECT count(*) FROM classes
    WHERE id IN ('c7000000-0000-0000-0000-00000000000a',
                 'c7000000-0000-0000-0000-00000000000b'))                    AS classes_left,
  (SELECT count(*) FROM lesson_sessions
    WHERE class_id IN ('c7000000-0000-0000-0000-00000000000a',
                       'c7000000-0000-0000-0000-00000000000b'))              AS sessions_left,
  (SELECT count(*) FROM session_coaches sc
     JOIN lesson_sessions ls ON ls.id = sc.lesson_session_id
    WHERE ls.class_id IN ('c7000000-0000-0000-0000-00000000000a',
                          'c7000000-0000-0000-0000-00000000000b'))           AS roster_rows_left,
  (SELECT count(*) FROM class_shadow_coaches
    WHERE class_id IN ('c7000000-0000-0000-0000-00000000000a',
                       'c7000000-0000-0000-0000-00000000000b'))              AS shadow_rows_left,
  (SELECT count(*) FROM students
    WHERE id::text LIKE 'c7000000-%')                                        AS students_left,
  (SELECT count(*) FROM coaches
    WHERE profile_id::text LIKE 'c7000000-%')                                AS coaches_left,
  (SELECT count(*) FROM auth.users
    WHERE id::text LIKE 'c7000000-%')                                        AS users_left,
  (SELECT count(*) FROM profiles
    WHERE id = 'c0000000-0000-0000-0000-000000000001')                       AS seed_coach_survived;
