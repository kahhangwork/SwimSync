
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(9);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

SELECT has_column('public','parents','address',     'parents.address exists');
SELECT has_column('public','parents','postal_code', 'parents.postal_code exists');

SELECT col_type_is('public','parents','postal_code','text',
  'postal_code is TEXT — an integer would eat the leading zero');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','7f000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','addr-one@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}', '{"full_name":"Addr One","role":"parent"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','7f000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','addr-two@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}', '{"full_name":"Addr Two","role":"parent"}', app_now(), app_now(), '','','','');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"7f000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT lives_ok($$
  UPDATE parents SET address = 'Blk 1 Test Ave', postal_code = '018956'
   WHERE profile_id = '7f000000-0000-0000-0000-000000000001'
$$, 'a parent can set their own address');

SELECT is(
  (SELECT postal_code FROM parents WHERE profile_id='7f000000-0000-0000-0000-000000000001'),
  '018956',
  'the leading zero survives the round trip');

SELECT throws_ok($$
  UPDATE parents SET postal_code = '12345'
   WHERE profile_id = '7f000000-0000-0000-0000-000000000001'
$$, '23514', NULL,
  'a malformed postal code is rejected');

UPDATE parents SET address = 'Someone Else''s House'
 WHERE profile_id = '7f000000-0000-0000-0000-000000000002';

SELECT is(
  (SELECT address FROM parents WHERE profile_id='7f000000-0000-0000-0000-000000000002'),
  NULL,
  'a parent cannot write ANOTHER family''s address');

SELECT throws_ok($$
  UPDATE parents SET profile_id = '7f000000-0000-0000-0000-000000000002'
   WHERE profile_id = '7f000000-0000-0000-0000-000000000001'
$$, '23514', NULL,
  'a parent cannot reassign their record to another profile');

SELECT * FROM finish();
ROLLBACK;
