BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(14);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('aba11111-0000-0000-0000-000000000001','single-parent','Single Parent Test','SWIM-SPTA');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','aba00000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','single-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Single Admin","role":"tenant_admin","tenant_id":"aba11111-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','aba00000-0000-0000-0000-0000000000d1',
   'authenticated','authenticated','single-first@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"First Parent","role":"parent"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','aba00000-0000-0000-0000-0000000000d2',
   'authenticated','authenticated','single-second@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Second Parent","role":"parent"}', app_now(), app_now(), '', '', '', '');

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT id, 'aba11111-0000-0000-0000-000000000001' FROM parents
WHERE profile_id IN ('aba00000-0000-0000-0000-0000000000d1','aba00000-0000-0000-0000-0000000000d2');

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active) VALUES
  ('aba99999-0000-0000-0000-000000000001','First Child','aba11111-0000-0000-0000-000000000001','unassigned', TRUE),
  ('aba99999-0000-0000-0000-000000000002','Sibling','aba11111-0000-0000-0000-000000000001','unassigned', TRUE),
  ('aba99999-0000-0000-0000-000000000003','Other Child','aba11111-0000-0000-0000-000000000001','unassigned', TRUE),
  ('aba99999-0000-0000-0000-000000000004','Invited Child','aba11111-0000-0000-0000-000000000001','unassigned', TRUE);

SELECT is((SELECT count(*) FROM students s
  WHERE s.tenant_id = 'aba11111-0000-0000-0000-000000000001'
    AND NOT EXISTS (SELECT FROM parent_students ps WHERE ps.student_id = s.id)),
  4::bigint, 'children can be registered without a parent account');

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, s.id FROM parents p CROSS JOIN students s
WHERE p.profile_id = 'aba00000-0000-0000-0000-0000000000d1'
  AND s.id IN ('aba99999-0000-0000-0000-000000000001','aba99999-0000-0000-0000-000000000002');

SELECT is((SELECT count(*) FROM parent_students ps JOIN parents p ON p.id = ps.parent_id
  WHERE p.profile_id = 'aba00000-0000-0000-0000-0000000000d1'),
  2::bigint, 'one parent can link both siblings');

INSERT INTO parent_students (parent_id, student_id)
SELECT id, 'aba99999-0000-0000-0000-000000000003' FROM parents
WHERE profile_id = 'aba00000-0000-0000-0000-0000000000d2';

SELECT throws_ok(
  $$ INSERT INTO parent_students (parent_id, student_id)
     SELECT id, 'aba99999-0000-0000-0000-000000000001' FROM parents
     WHERE profile_id = 'aba00000-0000-0000-0000-0000000000d2' $$,
  '23505', 'duplicate key value violates unique constraint "parent_students_one_parent_per_child"',
  'inserting a second parent for a child fails');

SELECT throws_ok(
  $$ UPDATE parent_students SET student_id = 'aba99999-0000-0000-0000-000000000002'
     WHERE student_id = 'aba99999-0000-0000-0000-000000000003' $$,
  '23505', 'duplicate key value violates unique constraint "parent_students_one_parent_per_child"',
  'moving a different parent link onto a claimed sibling fails');

DELETE FROM parent_students WHERE student_id = 'aba99999-0000-0000-0000-000000000001';
INSERT INTO parent_students (parent_id, student_id)
SELECT id, 'aba99999-0000-0000-0000-000000000001' FROM parents
WHERE profile_id = 'aba00000-0000-0000-0000-0000000000d2';

SELECT is((SELECT p.profile_id FROM parent_students ps JOIN parents p ON p.id = ps.parent_id
  WHERE ps.student_id = 'aba99999-0000-0000-0000-000000000001'),
  'aba00000-0000-0000-0000-0000000000d2'::uuid, 'a different parent can link after unlinking');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"aba00000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT link_invited_parent('aba00000-0000-0000-0000-0000000000d1','aba99999-0000-0000-0000-000000000004') $$,
  'an admin can invite the first parent');
SELECT lives_ok(
  $$ SELECT link_invited_parent('aba00000-0000-0000-0000-0000000000d1','aba99999-0000-0000-0000-000000000004') $$,
  'repeating the same invitation succeeds');
SELECT throws_ok(
  $$ SELECT link_invited_parent('aba00000-0000-0000-0000-0000000000d2','aba99999-0000-0000-0000-000000000004') $$,
  'P0001', 'that child is already linked to a different parent account',
  'an admin cannot invite another parent for a claimed child');
RESET ROLE;

SELECT is((SELECT p.profile_id FROM parent_students ps JOIN parents p ON p.id = ps.parent_id
  WHERE ps.student_id = 'aba99999-0000-0000-0000-000000000004'),
  'aba00000-0000-0000-0000-0000000000d1'::uuid, 'the repeated invitation creates exactly one link to the first parent');

SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT * FROM merge_students('aba99999-0000-0000-0000-000000000001',
                                  'aba99999-0000-0000-0000-000000000004') $$,
  'P0001', 'These students are linked to different parent accounts. Review their family details before merging.',
  'a merge cannot combine the two different parent accounts');
SELECT lives_ok(
  $$ SELECT * FROM merge_students('aba99999-0000-0000-0000-000000000002',
                                  'aba99999-0000-0000-0000-000000000004') $$,
  'an admin can merge students linked to the same parent');
RESET ROLE;

SELECT is((SELECT p.profile_id FROM parent_students ps JOIN parents p ON p.id = ps.parent_id
  WHERE ps.student_id = 'aba99999-0000-0000-0000-000000000002'),
  'aba00000-0000-0000-0000-0000000000d1'::uuid, 'the survivor retains exactly one link to the shared parent');
SELECT is((SELECT count(*) FROM students WHERE id = 'aba99999-0000-0000-0000-000000000004'),
  0::bigint, 'the same-parent merge removes the duplicate student');

SELECT * FROM finish();
ROLLBACK;
