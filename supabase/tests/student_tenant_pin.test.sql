
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(7);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('8c000000-0000-0000-0000-000000000001','pin-home','Pin Home Swim','SWIM-PINH'),
  ('8c000000-0000-0000-0000-000000000002','pin-rival','Pin Rival Swim','SWIM-PINR');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','7c000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','pin-parent@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}', '{"full_name":"Pin Parent","role":"parent"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','7c000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','pin-admin@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Pin Admin","role":"tenant_admin","tenant_id":"8c000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','7c000000-0000-0000-0000-000000000003',
   'authenticated','authenticated','pin-platform@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}', '{"full_name":"Pin Platform","role":"platform_admin"}',
   app_now(), app_now(), '','','','');

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, is_active)
VALUES ('5c000000-0000-0000-0000-000000000001','Pinned Child','2018-05-05',
        'unassigned','8c000000-0000-0000-0000-000000000001', TRUE);

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '5c000000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id='7c000000-0000-0000-0000-000000000001';

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '8c000000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id='7c000000-0000-0000-0000-000000000001';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"7c000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT throws_ok($$
  UPDATE students SET tenant_id = '8c000000-0000-0000-0000-000000000002'
   WHERE id = '5c000000-0000-0000-0000-000000000001'
$$, '23514', NULL,
  'a parent CANNOT move their own child into another business');

SELECT is(
  (SELECT tenant_id FROM students WHERE id='5c000000-0000-0000-0000-000000000001'),
  '8c000000-0000-0000-0000-000000000001'::uuid,
  'the child is still at their original business');

SELECT throws_ok($$
  UPDATE students SET created_by = '7c000000-0000-0000-0000-000000000001'
   WHERE id = '5c000000-0000-0000-0000-000000000001'
$$, '23514', NULL,
  'a parent cannot rewrite created_by, which feeds the row''s own access rule');

SELECT lives_ok($$
  UPDATE students SET full_name = 'Pinned Child Renamed', notes = 'ok'
   WHERE id = '5c000000-0000-0000-0000-000000000001'
$$, 'a parent CAN still edit their child''s ordinary fields');

SET LOCAL "request.jwt.claims" TO '{"sub":"7c000000-0000-0000-0000-000000000002","role":"authenticated"}';

SELECT throws_ok($$
  UPDATE students SET tenant_id = '8c000000-0000-0000-0000-000000000002'
   WHERE id = '5c000000-0000-0000-0000-000000000001'
$$, '23514', NULL,
  'a tenant admin cannot push a child into another business either');

SET LOCAL "request.jwt.claims" TO '{"sub":"7c000000-0000-0000-0000-000000000003","role":"authenticated"}';
SELECT lives_ok($$
  SELECT reassign_student_tenant(
    '5c000000-0000-0000-0000-000000000001',
    '8c000000-0000-0000-0000-000000000002',
    jsonb_build_object('from_tenant_id','8c000000-0000-0000-0000-000000000001','enrolment_ids',NULL,'credit',NULL,'stranded_credit',NULL))
$$, 'the platform admin''s reassign RPC still moves a student');

SELECT * FROM finish();
ROLLBACK;
