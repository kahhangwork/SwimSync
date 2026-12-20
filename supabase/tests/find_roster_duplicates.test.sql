
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(23);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('d0b11111-0000-0000-0000-000000000001','dup-a','DUP Business A','SWIM-DUPA'),
  ('d0b11111-0000-0000-0000-000000000002','dup-b','DUP Business B','SWIM-DUPB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','d0a00000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','dup-admin-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"DUP Admin A","role":"tenant_admin","tenant_id":"d0b11111-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','d0a00000-0000-0000-0000-0000000000a2',
   'authenticated','authenticated','dup-admin-b@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"DUP Admin B","role":"tenant_admin","tenant_id":"d0b11111-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','d0a00000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','dup-coach-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"DUP Coach A","role":"coach","tenant_id":"d0b11111-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','d0a00000-0000-0000-0000-0000000000d1',
   'authenticated','authenticated','dup-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"DUP Parent P","role":"parent"}', app_now(), app_now(), '', '', '', '');

UPDATE profiles SET phone = '+6593334444' WHERE email = 'dup-parent@test.local';

INSERT INTO students (id, full_name, date_of_birth, tenant_id, assignment_status, is_active,
                      provisional_contact_phone) VALUES
  ('d0999999-0000-0000-0000-000000000001','Alpha One',      NULL,             'd0b11111-0000-0000-0000-000000000001','unassigned', TRUE,  '+6591112222'),
  ('d0999999-0000-0000-0000-000000000002','Anya Gundecha',  NULL,             'd0b11111-0000-0000-0000-000000000001','unassigned', TRUE,  NULL),
  ('d0999999-0000-0000-0000-000000000003','Anya',           NULL,             'd0b11111-0000-0000-0000-000000000001','unassigned', TRUE,  NULL),
  ('d0999999-0000-0000-0000-000000000004','Ethan Tan',      DATE '2020-01-01','d0b11111-0000-0000-0000-000000000001','unassigned', TRUE,  NULL),
  ('d0999999-0000-0000-0000-000000000005','Return Kid',     NULL,             'd0b11111-0000-0000-0000-000000000001','unassigned', FALSE, NULL),
  ('d0999999-0000-0000-0000-000000000006','Zzz Nobody',     NULL,             'd0b11111-0000-0000-0000-000000000001','unassigned', TRUE,  NULL),
  ('d0999999-0000-0000-0000-00000000000b','Cross Child',    NULL,             'd0b11111-0000-0000-0000-000000000002','unassigned', TRUE,  NULL);

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, s.id
  FROM parents p JOIN profiles pr ON pr.id = p.profile_id
  CROSS JOIN (VALUES
    ('d0999999-0000-0000-0000-000000000002'::uuid),
    ('d0999999-0000-0000-0000-00000000000b'::uuid)) AS s(id)
 WHERE pr.email = 'dup-parent@test.local';

UPDATE parents SET postal_code='520123' WHERE profile_id='d0a00000-0000-0000-0000-0000000000d1';

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM find_roster_duplicates('d0b11111-0000-0000-0000-000000000001','Anya') $$,
  '42501', NULL, 'anon has no EXECUTE on find_roster_duplicates');
RESET ROLE;

SET LOCAL ROLE authenticated;

SET LOCAL "request.jwt.claims" TO '{"sub":"d0a00000-0000-0000-0000-0000000000c1","role":"authenticated"}';
SELECT throws_ok($$SELECT student_columns('d0b11111-0000-0000-0000-000000000001')$$,'42501','Access denied','coach cannot load admin choices');
SELECT is_empty($$SELECT * FROM student_postcodes('d0b11111-0000-0000-0000-000000000001',ARRAY['d0999999-0000-0000-0000-000000000002']::uuid[])$$,'coach cannot use Students postcodes');
SELECT throws_ok(
  $$ SELECT * FROM find_roster_duplicates('d0b11111-0000-0000-0000-000000000001','Anya') $$,
  'not an admin of this business',
  'a COACH caller is refused — do not wire this into the coach path');

SET LOCAL "request.jwt.claims" TO '{"sub":"d0a00000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT throws_ok($$SELECT student_columns('d0b11111-0000-0000-0000-000000000001',ARRAY['age'])$$,'42501','Access denied','no cross-business save');
SELECT is_empty($$SELECT * FROM student_postcodes('d0b11111-0000-0000-0000-000000000001',ARRAY['d0999999-0000-0000-0000-000000000002']::uuid[])$$,'other admin cannot request A');
SELECT throws_ok(
  $$ SELECT * FROM find_roster_duplicates('d0b11111-0000-0000-0000-000000000001','Anya') $$,
  'not an admin of this business',
  'another business''s admin cannot probe this business''s roster');

SET LOCAL "request.jwt.claims" TO '{"sub":"d0a00000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT is(student_columns('d0b11111-0000-0000-0000-000000000001'),ARRAY['postal'],'only postal hidden initially');
SELECT is(student_columns('d0b11111-0000-0000-0000-000000000001',ARRAY['age']),ARRAY['age'],'save columns');
SELECT is(student_columns('d0b11111-0000-0000-0000-000000000001'),ARRAY['age'],'reload saved columns');
SELECT results_eq($$SELECT * FROM student_postcodes('d0b11111-0000-0000-0000-000000000001',ARRAY['d0999999-0000-0000-0000-000000000002','d0999999-0000-0000-0000-00000000000b']::uuid[])$$,$$VALUES ('d0999999-0000-0000-0000-000000000002'::uuid,ARRAY['520123'])$$,'shared parent returns only in-scope students');

SELECT is(
  (SELECT reason FROM find_roster_duplicates(
     'd0b11111-0000-0000-0000-000000000001','Someone Else','91112222')
    WHERE student_id = 'd0999999-0000-0000-0000-000000000001'),
  'phone', 'a matching child provisional_contact_phone fires reason=phone');

SELECT is(
  (SELECT reason FROM find_roster_duplicates(
     'd0b11111-0000-0000-0000-000000000001','Someone Else','93334444')
    WHERE student_id = 'd0999999-0000-0000-0000-000000000002'),
  'phone', 'a claiming parent''s account phone fires reason=phone');

SELECT is(
  (SELECT count(*)::INT FROM find_roster_duplicates(
     'd0b11111-0000-0000-0000-000000000001','Someone Else','93334444')
    WHERE student_id = 'd0999999-0000-0000-0000-00000000000b'),
  0, 'a two-tenant parent''s OTHER-business child is not leaked across the tenant');

SELECT is(
  (SELECT reason FROM find_roster_duplicates(
     'd0b11111-0000-0000-0000-000000000001','Anya')
    WHERE student_id = 'd0999999-0000-0000-0000-000000000003'),
  'name', 'a name match with no phone fires reason=name');

SELECT is(
  (SELECT parent_name FROM find_roster_duplicates(
     'd0b11111-0000-0000-0000-000000000001','Anya')
    WHERE student_id = 'd0999999-0000-0000-0000-000000000002'),
  'DUP Parent P', 'a claimed match is returned with the claiming parent''s name');

SELECT is(
  (SELECT is_active FROM find_roster_duplicates(
     'd0b11111-0000-0000-0000-000000000001','Return Kid')
    WHERE student_id = 'd0999999-0000-0000-0000-000000000005'),
  FALSE, 'an inactive returning-family record is still flagged (is_active=false)');

SELECT is(
  (SELECT count(*)::INT FROM find_roster_duplicates(
     'd0b11111-0000-0000-0000-000000000001','Ethan Tan', NULL, DATE '2019-02-02')
    WHERE student_id = 'd0999999-0000-0000-0000-000000000004'),
  0, 'a name match with a conflicting DOB is disqualified');

SELECT is(
  (SELECT reason FROM find_roster_duplicates(
     'd0b11111-0000-0000-0000-000000000001','Ethan Tan')
    WHERE student_id = 'd0999999-0000-0000-0000-000000000004'),
  'name', 'the same name with no DOB given still matches (isolates the DOB clause)');

SELECT is(
  (SELECT reason FROM find_roster_duplicates(
     'd0b11111-0000-0000-0000-000000000001','Anya','91112222') LIMIT 1),
  'phone', 'phone matches sort before name matches');

SELECT is(
  (SELECT count(*)::INT FROM find_roster_duplicates(
     'd0b11111-0000-0000-0000-000000000001','Anya','91112222')
    WHERE student_id = 'd0999999-0000-0000-0000-000000000006'),
  0, 'a child matching neither name nor phone is never returned');

SELECT is(
  (SELECT parent_name FROM find_roster_duplicates(
     'd0b11111-0000-0000-0000-000000000001','Anya')
    WHERE student_id = 'd0999999-0000-0000-0000-000000000003'),
  NULL, 'an unclaimed match has a NULL parent_name');

SELECT * FROM finish();
ROLLBACK;
