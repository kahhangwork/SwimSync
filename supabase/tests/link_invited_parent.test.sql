BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(7);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('11e11111-0000-0000-0000-000000000001','linkinv-a','LINKINV Business A','SWIM-LKIA'),
  ('11e11111-0000-0000-0000-000000000002','linkinv-b','LINKINV Business B','SWIM-LKIB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','11e00000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','linkinv-admin-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"LINKINV Admin A","role":"tenant_admin","tenant_id":"11e11111-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','11e00000-0000-0000-0000-0000000000a2',
   'authenticated','authenticated','linkinv-admin-b@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"LINKINV Admin B","role":"tenant_admin","tenant_id":"11e11111-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','11e00000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','linkinv-coach-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"LINKINV Coach A","role":"coach","tenant_id":"11e11111-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','11e00000-0000-0000-0000-0000000000d1',
   'authenticated','authenticated','linkinv-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"LINKINV Parent","role":"parent"}', app_now(), app_now(), '', '', '', '');

INSERT INTO students (id, full_name, date_of_birth, tenant_id, assignment_status, is_active) VALUES
  ('11e99999-0000-0000-0000-000000000001','LINKINV Kid', DATE '2019-02-02','11e11111-0000-0000-0000-000000000001','unassigned', TRUE);

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT link_invited_parent('11e00000-0000-0000-0000-0000000000d1','11e99999-0000-0000-0000-000000000001') $$,
  '42501', 'permission denied for function link_invited_parent', 'anon has no EXECUTE on link_invited_parent');
RESET ROLE;

SET LOCAL ROLE authenticated;

SET LOCAL "request.jwt.claims" TO '{"sub":"11e00000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT link_invited_parent('11e00000-0000-0000-0000-0000000000d1','11e99999-0000-0000-0000-000000000001') $$,
  'only this business''s admin may link a parent to this child',
  'a parent cannot link themselves to a child');

SET LOCAL "request.jwt.claims" TO '{"sub":"11e00000-0000-0000-0000-0000000000c1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT link_invited_parent('11e00000-0000-0000-0000-0000000000d1','11e99999-0000-0000-0000-000000000001') $$,
  'only this business''s admin may link a parent to this child',
  'a coach of the business cannot link a parent');

SET LOCAL "request.jwt.claims" TO '{"sub":"11e00000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT link_invited_parent('11e00000-0000-0000-0000-0000000000d1','11e99999-0000-0000-0000-000000000001') $$,
  'only this business''s admin may link a parent to this child',
  'another business''s admin cannot link a parent to this child');

SET LOCAL "request.jwt.claims" TO '{"sub":"11e00000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT lives_ok(
  $$ SELECT link_invited_parent('11e00000-0000-0000-0000-0000000000d1','11e99999-0000-0000-0000-000000000001') $$,
  'this business''s admin links the invited parent');

RESET ROLE;
SELECT is(
  (SELECT count(*)::INT FROM parent_students ps JOIN parents p ON p.id = ps.parent_id
    WHERE p.profile_id = '11e00000-0000-0000-0000-0000000000d1'
      AND ps.student_id = '11e99999-0000-0000-0000-000000000001'),
  1, 'only the admin''s call wrote the link');

SELECT * FROM finish();
ROLLBACK;
