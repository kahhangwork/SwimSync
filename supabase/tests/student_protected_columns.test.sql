
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(25);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('5c100000-0000-0000-0000-000000000001','prot-a','PROT A','SWIM-PRTA');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id::uuid, 'authenticated','authenticated', v.email,
       crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', v.meta::jsonb, app_now(), app_now(), '', '', '', ''
  FROM (VALUES
   ('5c200000-0000-0000-0000-0000000000a1','prot-admin@test.local','{"full_name":"PROT Admin","role":"tenant_admin","tenant_id":"5c100000-0000-0000-0000-000000000001"}'),
   ('5c200000-0000-0000-0000-0000000000c1','prot-coach@test.local','{"full_name":"PROT Coach","role":"coach","tenant_id":"5c100000-0000-0000-0000-000000000001"}'),
   ('5c200000-0000-0000-0000-0000000000d1','prot-parent@test.local','{"full_name":"PROT Parent","role":"parent"}'),
   ('5c200000-0000-0000-0000-0000000000f1','prot-platform@test.local','{"full_name":"PROT Platform","role":"parent"}')) v(id, email, meta);
UPDATE profiles SET role = 'platform_admin', tenant_id = NULL WHERE id = '5c200000-0000-0000-0000-0000000000f1';
INSERT INTO tenant_levels (id, tenant_id, label, sort_order) VALUES
  ('5c300000-0000-0000-0000-000000000001','5c100000-0000-0000-0000-000000000001','One', 1),
  ('5c300000-0000-0000-0000-000000000002','5c100000-0000-0000-0000-000000000001','Two', 2);
INSERT INTO students (id, full_name, date_of_birth, gender, notes, tenant_id, created_by) VALUES
  ('5c500000-0000-0000-0000-000000000001','PROT Kid','2018-01-01','female','old note','5c100000-0000-0000-0000-000000000001','5c200000-0000-0000-0000-0000000000c1');
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, '5c100000-0000-0000-0000-000000000001' FROM parents WHERE profile_id = '5c200000-0000-0000-0000-0000000000d1';
INSERT INTO parent_students (parent_id, student_id) SELECT id, '5c500000-0000-0000-0000-000000000001' FROM parents WHERE profile_id = '5c200000-0000-0000-0000-0000000000d1';

CREATE FUNCTION pg_temp.try(p_set text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  EXECUTE format('UPDATE public.students SET %s WHERE id = %L', p_set, '5c500000-0000-0000-0000-000000000001');
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RETURN 'no row'; END IF;
  RETURN 'saved';
EXCEPTION WHEN check_violation THEN RETURN SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.try(text) TO authenticated;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"5c200000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT is(pg_temp.try($$full_name='PROT Kid', date_of_birth='2018-01-01', gender='female', notes='new note'$$), 'saved', 'a parent''s own edit saves, unchanged fields included');
SELECT is(pg_temp.try($$full_name='PROT Kid Two', date_of_birth='2018-02-02', gender='male'$$), 'saved', 'a parent can still change the name, birthday and gender');
SELECT is(pg_temp.try($$level_id='5c300000-0000-0000-0000-000000000001'$$), 'Only the school can change a child''s level or contact details.', 'a parent cannot change the level');
SELECT is(pg_temp.try($$notes='x', level_id='5c300000-0000-0000-0000-000000000001'$$), 'Only the school can change a child''s level or contact details.', 'nor hide it beside an allowed change');
SELECT is(pg_temp.try($$provisional_contact_name='x'$$), 'Only the school can change a child''s level or contact details.', 'a parent cannot change the school''s contact details');
SELECT is(pg_temp.try($$is_active=false$$), 'This part of a child''s record can''t be changed directly.', 'a parent cannot set the child inactive');
SELECT is(pg_temp.try($$assignment_status='assigned'$$), 'This part of a child''s record can''t be changed directly.', 'a parent cannot change the class status');
SELECT is(pg_temp.try($$inactivated_at='2026-01-01'$$), 'This part of a child''s record can''t be changed directly.', 'nor the date they left');

SET LOCAL "request.jwt.claims" TO '{"sub":"5c200000-0000-0000-0000-0000000000c1","role":"authenticated"}';
SELECT is(pg_temp.try($$notes='coach note'$$), 'saved', 'a coach who added the child can reach the record, so the refusals below are the guard''s');
SELECT is(pg_temp.try($$level_id='5c300000-0000-0000-0000-000000000001'$$), 'Only the school can change a child''s level or contact details.', 'that coach cannot change the level');
SELECT is(pg_temp.try($$is_active=false$$), 'This part of a child''s record can''t be changed directly.', 'nor set the child inactive');

SET LOCAL "request.jwt.claims" TO '{"sub":"5c200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT is(pg_temp.try($$level_id='5c300000-0000-0000-0000-000000000001'$$), 'saved', 'an admin can change the level');
SELECT is(pg_temp.try($$provisional_contact_name='Aunt', provisional_contact_phone=NULL, provisional_contact_email=NULL$$), 'saved', 'an admin can change the contact details, unchanged ones included');
SELECT is(pg_temp.try($$is_active=false$$), 'This part of a child''s record can''t be changed directly.', 'an admin cannot set a child inactive directly either');
SELECT lives_ok($$ SELECT set_students_active(ARRAY['5c500000-0000-0000-0000-000000000001'::uuid], false) $$, 'the proper function still sets the child inactive');
SELECT lives_ok($$ SELECT set_students_active(ARRAY['5c500000-0000-0000-0000-000000000001'::uuid], true) $$, 'and active again');
SELECT lives_ok($$ SELECT rename_student('5c500000-0000-0000-0000-000000000001', 'PROT Renamed') $$, 'renaming still works');
SELECT lives_ok($$ DELETE FROM tenant_levels WHERE id = '5c300000-0000-0000-0000-000000000001' $$, 'deleting the level the child is on still works');
RESET ROLE;
SELECT is((SELECT level_id FROM students WHERE id = '5c500000-0000-0000-0000-000000000001'), NULL, 'and leaves the child with no level');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"5c200000-0000-0000-0000-0000000000f1","role":"authenticated"}';
SELECT is(pg_temp.try($$level_id='5c300000-0000-0000-0000-000000000002'$$), 'saved', 'the platform admin can change a level');
SELECT is(pg_temp.try($$provisional_contact_name='Uncle'$$), 'saved', 'and the contact details');
RESET ROLE;
SELECT is(pg_temp.try($$is_active=false, inactivated_at=app_now()$$), 'saved', 'the backend itself is not held back');

ALTER TABLE students ADD COLUMN zz_new text;
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.try($$zz_new='x'$$), 'This part of a child''s record can''t be changed directly.', 'a column nobody has classified is refused');
RESET ROLE;
SELECT is((SELECT prosecdef FROM pg_proc WHERE oid = 'public.guard_student_columns'::regproc), false, 'the guard runs as the caller, or it would refuse nobody');

SELECT * FROM finish();
ROLLBACK;
