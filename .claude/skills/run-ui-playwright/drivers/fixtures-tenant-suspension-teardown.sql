
\set ON_ERROR_STOP on

UPDATE tenants SET suspended_at = NULL
 WHERE id = 'e6aa0000-0000-0000-0000-000000000001';

CREATE TEMP TABLE tsx_sessions AS
SELECT ls.id FROM lesson_sessions ls
 WHERE ls.class_id IN ('e6aa0000-0000-0000-0000-0000000000aa',
                       'e6aa0000-0000-0000-0000-0000000000ab');

DELETE FROM attendance             WHERE lesson_session_id IN (SELECT id FROM tsx_sessions);
DELETE FROM session_coach_absences WHERE lesson_session_id IN (SELECT id FROM tsx_sessions);
DELETE FROM session_coaches        WHERE lesson_session_id IN (SELECT id FROM tsx_sessions);
DELETE FROM lesson_sessions        WHERE id IN (SELECT id FROM tsx_sessions);

DELETE FROM class_shadow_coaches
 WHERE class_id IN ('e6aa0000-0000-0000-0000-0000000000aa',
                    'e6aa0000-0000-0000-0000-0000000000ab');
DELETE FROM trial_bookings  WHERE class_id IN ('e6aa0000-0000-0000-0000-0000000000aa',
                                               'e6aa0000-0000-0000-0000-0000000000ab');
DELETE FROM makeup_bookings WHERE class_id IN ('e6aa0000-0000-0000-0000-0000000000aa',
                                               'e6aa0000-0000-0000-0000-0000000000ab');
DELETE FROM student_class_enrolments
 WHERE class_id IN ('e6aa0000-0000-0000-0000-0000000000aa',
                    'e6aa0000-0000-0000-0000-0000000000ab');

DELETE FROM audit_log
 WHERE entity_id IN ('e6aa0000-0000-0000-0000-000000000001',
                     'e6aa0000-0000-0000-0000-0000000000aa',
                     'e6aa0000-0000-0000-0000-0000000000ab',
                     'e6aa0000-0000-0000-0000-0000000000e1',
                     'e6aa0000-0000-0000-0000-0000000000e2')
    OR entity_id IN (SELECT id FROM coaches
                      WHERE profile_id IN ('e6aa0000-0000-0000-0000-000000000002',
                     'e6aa0000-0000-0000-0000-000000000004',
                     'e6aa0000-0000-0000-0000-000000000006'))
    OR actor_id  IN ('e6aa0000-0000-0000-0000-000000000001',
                     'e6aa0000-0000-0000-0000-000000000002',
                     'e6aa0000-0000-0000-0000-000000000003',
                     'e6aa0000-0000-0000-0000-000000000004',
                     'e6aa0000-0000-0000-0000-000000000005',
                     'e6aa0000-0000-0000-0000-000000000006')
    OR tenant_id = 'e6aa0000-0000-0000-0000-000000000001';

DELETE FROM parent_students WHERE student_id IN ('e6aa0000-0000-0000-0000-0000000000e1',
                                                 'e6aa0000-0000-0000-0000-0000000000e2');
DELETE FROM students WHERE id IN ('e6aa0000-0000-0000-0000-0000000000e1',
                                  'e6aa0000-0000-0000-0000-0000000000e2');

DELETE FROM classes WHERE id IN ('e6aa0000-0000-0000-0000-0000000000aa',
                                 'e6aa0000-0000-0000-0000-0000000000ab');

DELETE FROM locations WHERE id IN ('e6aa0000-0000-0000-0000-0000000010c1',
                                   'e6aa0000-0000-0000-0000-0000000010c2');

DELETE FROM parent_tenants WHERE parent_id IN (
  SELECT id FROM parents WHERE profile_id = 'e6aa0000-0000-0000-0000-000000000003');
DELETE FROM parent_tenant_balances WHERE parent_id IN (
  SELECT id FROM parents WHERE profile_id = 'e6aa0000-0000-0000-0000-000000000003');
DELETE FROM coach_rates WHERE coach_id IN (
  SELECT id FROM coaches WHERE profile_id IN ('e6aa0000-0000-0000-0000-000000000002',
                     'e6aa0000-0000-0000-0000-000000000004',
                     'e6aa0000-0000-0000-0000-000000000006'));
DELETE FROM coaches WHERE profile_id IN ('e6aa0000-0000-0000-0000-000000000002',
                     'e6aa0000-0000-0000-0000-000000000004',
                     'e6aa0000-0000-0000-0000-000000000006');
DELETE FROM parents WHERE profile_id = 'e6aa0000-0000-0000-0000-000000000003';
DELETE FROM auth.users WHERE id IN ('e6aa0000-0000-0000-0000-000000000001',
                                    'e6aa0000-0000-0000-0000-000000000002',
                                    'e6aa0000-0000-0000-0000-000000000003',
                                    'e6aa0000-0000-0000-0000-000000000004',
                                    'e6aa0000-0000-0000-0000-000000000005',
                                    'e6aa0000-0000-0000-0000-000000000006');
DELETE FROM profiles WHERE id IN ('e6aa0000-0000-0000-0000-000000000001',
                                  'e6aa0000-0000-0000-0000-000000000002',
                                  'e6aa0000-0000-0000-0000-000000000003',
                                  'e6aa0000-0000-0000-0000-000000000004',
                                  'e6aa0000-0000-0000-0000-000000000005',
                                  'e6aa0000-0000-0000-0000-000000000006');

DELETE FROM class_categories WHERE id = 'e6aa0000-0000-0000-0000-00000000cc01';
DELETE FROM tenants WHERE id = 'e6aa0000-0000-0000-0000-000000000001';

SELECT
  (SELECT count(*) FROM tenants
    WHERE id = 'e6aa0000-0000-0000-0000-000000000001')             AS tenant_left,
  (SELECT count(*) FROM auth.users
    WHERE id::text LIKE 'e6aa0000-%')                              AS users_left,
  (SELECT count(*) FROM students
    WHERE id::text LIKE 'e6aa0000-%')                              AS students_left,
  (SELECT count(*) FROM classes
    WHERE id::text LIKE 'e6aa0000-%')                              AS classes_left,
  (SELECT count(*) FROM tenants
    WHERE id = '70000000-0000-0000-0000-000000000001'
      AND suspended_at IS NULL)                                    AS seed_tenant_operating,
  (SELECT count(*) FROM profiles
    WHERE id = 'a0000000-0000-0000-0000-000000000001')             AS platform_admin_survived;
