BEGIN;
SELECT set_config('swimsync.now', '2026-12-30 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(24);
SELECT is(app_today(), '2026-12-30'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('b8800000-0000-0000-0000-000000000001', 'tap-privacy', 'TAP Privacy', 'SWIM-PRIV');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id::uuid, 'authenticated', 'authenticated', v.email, crypt('x', gen_salt('bf')),
       app_now(), '{"provider":"email"}', v.meta::jsonb, app_now(), app_now(), '', '', '', ''
  FROM (VALUES
    ('b8810000-0000-0000-0000-000000000001', 'tap-privacy-parent@test.local', '{"full_name":"P","role":"parent","privacy_accepted":true}'),
    ('b8810000-0000-0000-0000-000000000002', 'tap-privacy-other@test.local', '{"full_name":"O","role":"parent"}'),
    ('b8810000-0000-0000-0000-000000000003', 'tap-privacy-coach@test.local', '{"full_name":"C","role":"coach","tenant_id":"b8800000-0000-0000-0000-000000000001"}'),
    ('b8810000-0000-0000-0000-000000000004', 'tap-privacy-admin@test.local', '{"full_name":"A","role":"tenant_admin","tenant_id":"b8800000-0000-0000-0000-000000000001"}')
  ) v(id, email, meta);

CREATE FUNCTION pg_temp.be(p_who text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', 'b8810000-0000-0000-0000-00000000000' || p_who, 'role', 'authenticated')::text, true);
  SELECT set_config('role', 'authenticated', true);
$$;
CREATE FUNCTION pg_temp.only(p_kinds text[], p_version date) RETURNS void LANGUAGE sql AS $$
  DELETE FROM private.privacy_records WHERE profile_id = 'b8810000-0000-0000-0000-000000000001';
  INSERT INTO private.privacy_records (profile_id, kind, version)
  SELECT 'b8810000-0000-0000-0000-000000000001', k, p_version FROM unnest(p_kinds) k;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.be(text) TO authenticated;

SELECT is((SELECT string_agg(kind, ',') FROM private.privacy_records WHERE profile_id = 'b8810000-0000-0000-0000-000000000001'),
  'made_by_hand', 'an account made by hand is marked so, whatever its sign-up details say');
SELECT is((SELECT count(*) FROM private.privacy_records WHERE profile_id IN ('b8810000-0000-0000-0000-000000000003', 'b8810000-0000-0000-0000-000000000004')),
  0::bigint, 'a coach and an admin get no record');

SELECT pg_temp.be('1');
SELECT is(my_privacy_step(), 'none', 'an account made by hand is not asked');
SELECT pg_temp.be('3');
SELECT is(my_privacy_step(), 'none', 'a coach is never asked');
SELECT throws_ok('SELECT record_my_privacy(true)', '42501', 'only a parent can do this', 'a coach cannot accept');
SELECT pg_temp.be('4');
SELECT is(my_privacy_step(), 'none', 'an admin is never asked');
RESET ROLE;

SELECT pg_temp.only('{}', private.privacy_version());
SELECT pg_temp.be('1');
SELECT is(my_privacy_step(), 'must_accept', 'a parent whose record was never saved is asked');
SELECT record_my_privacy(false);
SELECT is(my_privacy_step(), 'must_accept', 'and closing a note does not let that parent past either');
RESET ROLE;

SELECT pg_temp.only('{must_accept}', private.privacy_version());
SELECT pg_temp.be('1');
SELECT is(my_privacy_step(), 'must_accept', 'a new parent who has not accepted is asked');
SELECT lives_ok('SELECT record_my_privacy(false)', 'closing a note is saved');
SELECT is(my_privacy_step(), 'must_accept', 'closing a note does not count as accepting');
SELECT lives_ok('SELECT record_my_privacy(true)', 'accepting is saved');
SELECT is(my_privacy_step(), 'none', 'a parent who accepted is not asked again');
SELECT lives_ok('SELECT record_my_privacy(true)', 'accepting twice is harmless');
RESET ROLE;
SELECT is((SELECT count(*) FROM private.privacy_records WHERE profile_id = 'b8810000-0000-0000-0000-000000000002' AND kind = 'accepted'),
  0::bigint, 'one parent cannot accept for another');

SELECT pg_temp.only('{joined_before}', private.privacy_version());
SELECT pg_temp.be('1');
SELECT is(my_privacy_step(), 'note', 'a family from before the policy sees the note and is not stopped');
SELECT lives_ok('SELECT record_my_privacy(false)', 'OK on the note is saved');
SELECT is(my_privacy_step(), 'none', 'the note does not come back');
RESET ROLE;

SELECT pg_temp.only('{must_accept,accepted}', private.privacy_version() - 1);
SELECT pg_temp.be('1');
SELECT is(my_privacy_step(), 'note', 'someone who accepted an older policy sees the note and is not stopped');
SELECT throws_ok('SELECT record_my_privacy(NULL)', 'P0001', 'say whether the policy was accepted or only shown', 'an answer is needed');
SELECT throws_ok('SELECT 1 FROM private.privacy_records', '42501', 'permission denied for schema private', 'a parent cannot read the records');
RESET ROLE;

SELECT ok(NOT has_function_privilege('anon', 'public.my_privacy_step()', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.record_my_privacy(boolean)', 'EXECUTE')
      AND NOT has_function_privilege('service_role', 'public.record_my_privacy(boolean)', 'EXECUTE'),
  'only someone signed in can call them');

DELETE FROM auth.users WHERE id = 'b8810000-0000-0000-0000-000000000001';
SELECT is((SELECT count(*) FROM private.privacy_records WHERE profile_id = 'b8810000-0000-0000-0000-000000000001'),
  0::bigint, 'the records go when the account goes');

SELECT * FROM finish();
ROLLBACK;
