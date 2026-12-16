
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(10);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('1f000000-0000-0000-0000-000000000001','forgery-school','Forgery Test School','SWIM-FORG');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','2f000000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','forg-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Forgery Admin","role":"tenant_admin","tenant_id":"1f000000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','2f000000-0000-0000-0000-0000000000d1',
   'authenticated','authenticated','forg-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Real Parent","role":"parent"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','2f000000-0000-0000-0000-0000000000e1',
   'authenticated','authenticated','forg-stranger@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Mallory Stranger","role":"parent"}', app_now(), app_now(), '', '', '', '');

INSERT INTO students (id, full_name, date_of_birth, tenant_id) VALUES
  ('4f000000-0000-0000-0000-000000000001','Victim Child','2018-05-05','1f000000-0000-0000-0000-000000000001');
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '4f000000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id = '2f000000-0000-0000-0000-0000000000d1';
INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '1f000000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id = '2f000000-0000-0000-0000-0000000000d1';


SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"2f000000-0000-0000-0000-0000000000e1","role":"authenticated"}';

SELECT ok(
  current_parent_id() IS NOT NULL
  AND (SELECT COUNT(*) FROM public.students) = 0,
  'control: the stranger is a real parent session, and sees no child');

SELECT throws_ok(
  $$ INSERT INTO parent_tenants (parent_id, tenant_id)
     VALUES (current_parent_id(), '1f000000-0000-0000-0000-000000000001') $$,
  '42501', NULL,
  'a parent cannot insert their own membership of an arbitrary business');

SELECT is(
  (SELECT COUNT(*) FROM tenants WHERE id='1f000000-0000-0000-0000-000000000001')::int,
  0,
  'the business — and its join_code — stays invisible to a non-member');

SELECT throws_ok(
  $$ INSERT INTO parent_students (parent_id, student_id)
     VALUES (current_parent_id(), '4f000000-0000-0000-0000-000000000001') $$,
  '42501', NULL,
  'a parent cannot attach themselves to a child that is not theirs');

SELECT is(
  (SELECT COUNT(*) FROM parent_students WHERE parent_id = current_parent_id())::int,
  0,
  'no family link exists for the stranger by any route');

WITH attempted AS (
  UPDATE students SET full_name = 'TAMPERED BY STRANGER', is_active = FALSE
   WHERE id = '4f000000-0000-0000-0000-000000000001'
  RETURNING 1
)
SELECT is((SELECT COUNT(*) FROM attempted)::int, 0,
          'the stranger cannot modify a child they do not own');


SELECT is(
  (SELECT display_name FROM join_tenant_by_code('SWIM-FORG')),
  'Forgery Test School',
  'the join code still links a parent and names the business');

SELECT is(
  (SELECT COUNT(*) FROM students)::int, 0,
  'joining the business does not expose another family''s child');

SELECT lives_ok(
  $$ SELECT add_child_or_claim(
       '1f000000-0000-0000-0000-000000000001'::uuid,
       'Mallory Junior', '2019-07-07'::date, 'female', NULL,
       'create_anyway'::add_child_mode, NULL) $$,
  'a parent can still add their own child');

SELECT * FROM finish();
ROLLBACK;
