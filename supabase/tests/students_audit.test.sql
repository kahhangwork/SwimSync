
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(12);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('adb00000-0000-0000-0000-000000000001','aud-students','AUDIT Students Swim','SWIM-AUDS');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','adb00000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','aud-admin@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Audit Admin","role":"tenant_admin","tenant_id":"adb00000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','adb00000-0000-0000-0000-0000000000b1',
   'authenticated','authenticated','aud-parent@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}', '{"full_name":"Audit Parent","role":"parent"}',
   app_now(), app_now(), '','','','');

INSERT INTO tenant_levels (id, tenant_id, label, sort_order)
VALUES ('adb00000-0000-0000-0000-0000000000e1','adb00000-0000-0000-0000-000000000001','Seahorse',1);

INSERT INTO students (id, tenant_id, full_name, date_of_birth,
                      provisional_contact_phone)
VALUES ('adb00000-0000-0000-0000-0000000000d1','adb00000-0000-0000-0000-000000000001',
        'Audit Child','2017-03-03','+6591110000');

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'adb00000-0000-0000-0000-0000000000d1'
  FROM parents p WHERE p.profile_id='adb00000-0000-0000-0000-0000000000b1';

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'adb00000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id='adb00000-0000-0000-0000-0000000000b1';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"adb00000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT lives_ok($$
  UPDATE students SET level_id = 'adb00000-0000-0000-0000-0000000000e1'
   WHERE id = 'adb00000-0000-0000-0000-0000000000d1'
$$, 'the admin CAN still set a level — the trigger does not refuse the edit');

RESET ROLE;


SELECT is(
  (SELECT actor_id FROM audit_log
    WHERE entity_type = 'Student' AND action = 'student_updated'
      AND entity_id = 'adb00000-0000-0000-0000-0000000000d1'
      AND new_value ->> 'level_id' = 'adb00000-0000-0000-0000-0000000000e1'),
  'adb00000-0000-0000-0000-0000000000a1'::uuid,
  'the level change is recorded against the admin who made it');

SELECT ok(
  (SELECT old_value ->> 'level_id' IS NULL
     FROM audit_log
    WHERE entity_id = 'adb00000-0000-0000-0000-0000000000d1'
      AND new_value ->> 'level_id' = 'adb00000-0000-0000-0000-0000000000e1'),
  'the row carries the level BEFORE and AFTER, not merely that something changed');

SELECT is(
  (SELECT tenant_id FROM audit_log
    WHERE entity_id = 'adb00000-0000-0000-0000-0000000000d1'
      AND new_value ->> 'level_id' = 'adb00000-0000-0000-0000-0000000000e1'),
  'adb00000-0000-0000-0000-000000000001'::uuid,
  'the audit row is stamped with the student''s own business');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"adb00000-0000-0000-0000-0000000000a1","role":"authenticated"}';

UPDATE students SET provisional_contact_phone = '+6598887777'
 WHERE id = 'adb00000-0000-0000-0000-0000000000d1';

RESET ROLE;

SELECT is(
  (SELECT old_value ->> 'provisional_contact_phone' FROM audit_log
    WHERE entity_id = 'adb00000-0000-0000-0000-0000000000d1'
      AND new_value ->> 'provisional_contact_phone' = '+6598887777'),
  '+6591110000',
  'the trail answers "what was the number before" — the dispute it exists for');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"adb00000-0000-0000-0000-0000000000a1","role":"authenticated"}';

UPDATE students SET provisional_contact_phone = '+6598887777'
 WHERE id = 'adb00000-0000-0000-0000-0000000000d1';

RESET ROLE;

SELECT is(
  (SELECT count(*) FROM audit_log
    WHERE entity_id = 'adb00000-0000-0000-0000-0000000000d1' AND action = 'student_updated'),
  2::bigint,
  'an UPDATE that changes nothing records nothing');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"adb00000-0000-0000-0000-0000000000b1","role":"authenticated"}';

SELECT lives_ok($$
  UPDATE students SET full_name = 'Audit Child Renamed'
   WHERE id = 'adb00000-0000-0000-0000-0000000000d1'
$$, 'a parent CAN still edit their own child — the trigger does not refuse it');

RESET ROLE;

SELECT is(
  (SELECT actor_id FROM audit_log
    WHERE entity_id = 'adb00000-0000-0000-0000-0000000000d1'
      AND new_value ->> 'full_name' = 'Audit Child Renamed'),
  'adb00000-0000-0000-0000-0000000000b1'::uuid,
  'the parent''s own edit is recorded against the parent');

SET LOCAL "request.jwt.claims" TO '{}';

SELECT lives_ok($$
  UPDATE students SET notes = 'set by a migration'
   WHERE id = 'adb00000-0000-0000-0000-0000000000d1'
$$, 'a backend UPDATE with no JWT actor still succeeds (the migration path)');

SET LOCAL ROLE service_role;

SELECT lives_ok($$
  UPDATE students SET notes = 'set by an edge function'
   WHERE id = 'adb00000-0000-0000-0000-0000000000d1'
$$, 'a service_role UPDATE with no JWT actor still succeeds (the engine path)');

RESET ROLE;

SELECT is(
  (SELECT count(*) FROM audit_log
    WHERE entity_id = 'adb00000-0000-0000-0000-0000000000d1' AND action = 'student_updated'),
  3::bigint,
  'the two actorless backend writes recorded nothing, leaving the parent''s edit as the third');

SELECT * FROM finish();
ROLLBACK;
