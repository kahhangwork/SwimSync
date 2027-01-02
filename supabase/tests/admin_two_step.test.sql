BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(71);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');
DELETE FROM private.two_step_required;

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('18000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES (pg_temp.sid(1), 'tap-two-step', 'TAP Two Step', 'SWIM-TW18');

CREATE TEMP TABLE people (n integer PRIMARY KEY, label text, kind text);
INSERT INTO people VALUES (10, 'platform admin', 'platform_admin'), (11, 'owner', 'tenant_admin'), (12, 'admin', 'tenant_admin'),
  (13, 'admin who coaches', 'tenant_admin'), (20, 'coach', 'coach'), (30, 'parent', 'parent'), (31, 'parent of a member', 'parent');

CREATE FUNCTION pg_temp.make_user(n integer, role_id uuid DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  SELECT '00000000-0000-0000-0000-000000000000', pg_temp.sid(p.n), 'authenticated', 'authenticated',
    'tap-two-step-' || p.n || '@test.local', 'x', app_now(), '{"provider":"email"}',
    jsonb_strip_nulls(jsonb_build_object('full_name', p.label, 'role', p.kind, 'admin_role_id', role_id,
      'tenant_id', CASE WHEN p.kind IN ('tenant_admin', 'coach') THEN pg_temp.sid(1) END)),
    app_now(), app_now(), '', '', '', ''
  FROM people p WHERE p.n = make_user.n
$$;
SELECT pg_temp.make_user(n) FROM people WHERE n NOT IN (12, 13) ORDER BY n;
SELECT pg_temp.make_user(12, r.id), pg_temp.make_user(13, r.id)
  FROM tenant_roles r WHERE r.tenant_id = pg_temp.sid(1) AND r.standard_key IS NOT NULL
   AND EXISTS (SELECT 1 FROM tenant_role_permissions x WHERE x.role_id = r.id AND x.area = 'operations' AND x.level = 'edit')
 ORDER BY r.name LIMIT 1;

SET LOCAL session_replication_role = replica;
INSERT INTO coaches (id, profile_id, tenant_id) VALUES (gen_random_uuid(), pg_temp.sid(13), pg_temp.sid(1));
INSERT INTO students (id, tenant_id, full_name, assignment_status, is_active, created_by) VALUES
  (pg_temp.sid(101), pg_temp.sid(1), 'Added by the admin', 'assigned', true, pg_temp.sid(12)),
  (pg_temp.sid(102), pg_temp.sid(1), 'Added by nobody', 'assigned', true, NULL),
  (pg_temp.sid(103), pg_temp.sid(1), 'Added by a parent', 'assigned', true, pg_temp.sid(30));
INSERT INTO parent_students (parent_id, student_id) SELECT id, pg_temp.sid(102) FROM parents WHERE profile_id = pg_temp.sid(30);
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, pg_temp.sid(1) FROM parents WHERE profile_id IN (pg_temp.sid(30), pg_temp.sid(31));
SET LOCAL session_replication_role = origin;

SELECT is((SELECT count(*)::int FROM profiles WHERE id IN (SELECT pg_temp.sid(n) FROM people)), 7, 'control: all seven people exist');
SELECT is((SELECT owner_profile_id FROM tenants WHERE id = pg_temp.sid(1)), pg_temp.sid(11), 'control: the owner owns the school');

CREATE FUNCTION pg_temp.authenticator(n integer, copies integer, state auth.factor_status DEFAULT 'verified') RETURNS void LANGUAGE sql AS $$
  DELETE FROM auth.mfa_factors WHERE user_id = pg_temp.sid(n);
  INSERT INTO auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  SELECT gen_random_uuid(), pg_temp.sid(n), 'phone ' || i, 'totp', state, app_now(), app_now() FROM generate_series(1, copies) i;
$$;

CREATE FUNCTION pg_temp.sign_in(n integer, token text, stored text DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM auth.sessions WHERE id = pg_temp.sid(500 + n);
  IF COALESCE(stored, token) <> 'gone' THEN
    INSERT INTO auth.sessions (id, user_id, created_at, updated_at, aal)
    VALUES (pg_temp.sid(500 + n), pg_temp.sid(n), app_now(), app_now(), COALESCE(stored, token)::auth.aal_level);
  END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated',
    'aal', token, 'session_id', pg_temp.sid(500 + n))::text, true);
END $$;

CREATE FUNCTION pg_temp.reach() RETURNS text LANGUAGE plpgsql AS $$
DECLARE found text; changed int;
BEGIN
  UPDATE students SET notes = NULL WHERE id = pg_temp.sid(101);
  SET LOCAL ROLE authenticated;
  IF is_platform_admin() THEN
    UPDATE students SET notes = 'blind write' WHERE id = '18000000-0000-0000-0000-000000000101';
  ELSE
    UPDATE students SET notes = 'blind write';
  END IF;
  RESET ROLE;
  SELECT count(*) INTO changed FROM students WHERE id = pg_temp.sid(101) AND notes = 'blind write';
  SET LOCAL ROLE authenticated;
  SELECT concat_ws(' ', two_step_status(),
    CASE WHEN is_platform_admin() THEN 'platform' END,
    CASE WHEN is_tenant_admin('18000000-0000-0000-0000-000000000001') THEN 'admin' END,
    CASE WHEN has_admin_area('18000000-0000-0000-0000-000000000001', 'operations', 'edit') THEN 'operations' END,
    CASE WHEN current_tenant_id() IS NOT NULL THEN 'school' END,
    'people=' || (SELECT count(*) FROM profiles WHERE id::text LIKE '18000000-%' AND id <> auth.uid()),
    'families=' || (SELECT count(*) FROM parents p WHERE p.profile_id::text LIKE '18000000-%'),
    'members=' || (SELECT count(*) FROM parent_tenants WHERE tenant_id = '18000000-0000-0000-0000-000000000001'),
    'children=' || (SELECT count(*) FROM students WHERE id::text LIKE '18000000-%'),
    'edits=' || changed) INTO found;
  RESET ROLE;
  RETURN found;
END $$;

CREATE FUNCTION pg_temp.can_reset(target integer, approver text DEFAULT 'The owner') RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM platform_reset_two_step(('18000000-0000-0000-0000-' || lpad(target::text, 12, '0'))::uuid, approver);
  RESET ROLE;
  RETURN 'done';
EXCEPTION WHEN OTHERS THEN
  RESET ROLE;
  RETURN SQLERRM;
END $$;

CREATE TEMP TABLE full_reach AS SELECT * FROM (VALUES
  (10, 'platform people=6 families=2 members=2 children=3 edits=1'),
  (11, 'admin operations school people=5 families=2 members=2 children=3 edits=1'),
  (12, 'admin operations school people=5 families=2 members=2 children=3 edits=1'),
  (13, 'admin operations school people=5 families=2 members=2 children=3 edits=1')) v(n, what);
CREATE FUNCTION pg_temp.whole(n integer) RETURNS text LANGUAGE sql AS $$ SELECT what FROM full_reach f WHERE f.n = whole.n $$;
\set nothing '''people=0 families=0 members=0 children=0 edits=0'''

SELECT pg_temp.sign_in(10, 'aal1');
SELECT is(pg_temp.reach(), 'ok ' || pg_temp.whole(10), 'off, no authenticator: a platform admin works as before');
SELECT pg_temp.sign_in(11, 'aal1');
SELECT is(pg_temp.reach(), 'ok ' || pg_temp.whole(11), 'off, no authenticator: an owner works as before');
SELECT pg_temp.sign_in(12, 'aal1');
SELECT is(pg_temp.reach(), 'ok ' || pg_temp.whole(12), 'off, no authenticator: an admin works as before');
SELECT pg_temp.sign_in(12, 'aal1', 'gone');
SELECT is(pg_temp.reach(), 'signed_out ' || :nothing, 'off, no authenticator: a token from a sign-in that was ended is refused');
SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.sid(12), 'role', 'authenticated')::text, true);
SELECT is(pg_temp.reach(), 'ok ' || pg_temp.whole(12), 'off, no authenticator: a caller that names no sign-in works as before');
SELECT pg_temp.authenticator(12, 1, 'unverified'), pg_temp.authenticator(11, 1);
SELECT pg_temp.sign_in(12, 'aal1');
SELECT is(pg_temp.reach(), 'ok ' || pg_temp.whole(12), 'off, setup not finished: an admin is not locked out, whatever anyone else has set up');

SELECT pg_temp.sign_in(30, 'aal1');
SELECT is(pg_temp.reach(), 'ok people=4 families=1 members=1 children=2 edits=0', 'control: what a parent of this school can reach');
SELECT pg_temp.sign_in(20, 'aal1');
SELECT is(pg_temp.reach(), 'ok school people=4 families=1 members=2 children=0 edits=0', 'control: what any coach of this school can reach');

SELECT pg_temp.authenticator(10, 2), pg_temp.authenticator(11, 2), pg_temp.authenticator(12, 1), pg_temp.authenticator(13, 1),
  pg_temp.authenticator(20, 1), pg_temp.authenticator(30, 1);

CREATE TEMP TABLE modes (turned_on boolean, label text);
INSERT INTO modes VALUES (false, 'off, has an authenticator'), (true, 'on');
CREATE TEMP TABLE got (turned_on boolean, n integer, how text, what text);
DO $$
DECLARE m record; p record;
BEGIN
  FOR m IN SELECT * FROM modes ORDER BY turned_on LOOP
    DELETE FROM private.two_step_required;
    IF m.turned_on THEN INSERT INTO private.two_step_required VALUES (true); END IF;
    FOR p IN SELECT * FROM people WHERE kind IN ('platform_admin', 'tenant_admin') LOOP
      PERFORM pg_temp.sign_in(p.n, 'aal1');
      INSERT INTO got VALUES (m.turned_on, p.n, 'password', pg_temp.reach());
      PERFORM pg_temp.sign_in(p.n, 'aal2');
      INSERT INTO got VALUES (m.turned_on, p.n, 'code', pg_temp.reach());
      PERFORM pg_temp.sign_in(p.n, 'aal2', 'gone');
      INSERT INTO got VALUES (m.turned_on, p.n, 'signed out', pg_temp.reach());
      PERFORM pg_temp.sign_in(p.n, 'aal2', 'aal1');
      INSERT INTO got VALUES (m.turned_on, p.n, 'authenticator removed', pg_temp.reach());
      PERFORM pg_temp.sign_in(p.n, 'aal1', 'aal2');
      INSERT INTO got VALUES (m.turned_on, p.n, 'token from before the code', pg_temp.reach());
    END LOOP;
  END LOOP;
END $$;

SELECT is(g.what, CASE
    WHEN g.how = 'code' THEN 'ok ' || pg_temp.whole(g.n)
    ELSE CASE WHEN g.how = 'signed out' THEN 'signed_out ' ELSE 'needs_code ' END
      || CASE WHEN g.n = 13 THEN 'school people=4 families=1 members=2 children=0 edits=0' ELSE :nothing END END,
  m.label || ', ' || g.how || ': ' || p.label)
FROM got g JOIN people p USING (n) JOIN modes m USING (turned_on) ORDER BY g.turned_on, g.n, g.how;

SELECT pg_temp.authenticator(n, 0) FROM people;
SELECT pg_temp.sign_in(11, 'aal1');
SELECT is(pg_temp.reach(), 'needs_setup ' || :nothing, 'on, no authenticator: an owner must set one up');
SELECT pg_temp.authenticator(11, 1, 'unverified');
SELECT is(pg_temp.reach(), 'needs_setup ' || :nothing, 'on, setup not finished: still must set one up');
SELECT pg_temp.authenticator(11, 1), pg_temp.authenticator(12, 1), pg_temp.sign_in(11, 'aal2');
SELECT is(pg_temp.reach(), 'needs_backup ' || pg_temp.whole(11), 'on, one authenticator: an owner is asked for a backup');
SELECT pg_temp.sign_in(12, 'aal2');
SELECT is(pg_temp.reach(), 'ok ' || pg_temp.whole(12), 'on, one authenticator: any other admin is not');
SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.sid(12), 'role', 'authenticated', 'aal', 'aal2',
  'session_id', pg_temp.sid(511))::text, true);
SELECT is(pg_temp.reach(), 'signed_out ' || :nothing, 'on: another person''s sign-in does not count');
SELECT pg_temp.sign_in(30, 'aal1');
SELECT is(pg_temp.reach(), 'ok people=4 families=1 members=1 children=2 edits=0', 'on: a parent is never asked and keeps their child');
SELECT pg_temp.sign_in(20, 'aal1');
SELECT is(pg_temp.reach(), 'ok school people=4 families=1 members=2 children=0 edits=0', 'on: a coach is never asked');

SELECT pg_temp.authenticator(10, 2), pg_temp.sign_in(10, 'aal1');
SELECT is(pg_temp.can_reset(12), 'Enter the code from your own authenticator app first.', 'reset: refused on a password alone');
DELETE FROM private.two_step_required;
SELECT pg_temp.authenticator(10, 0);
SELECT is(pg_temp.can_reset(12), 'Enter the code from your own authenticator app first.', 'reset: refused on a password alone even while the switch is off');
INSERT INTO private.two_step_required VALUES (true);
SELECT pg_temp.sign_in(11, 'aal2');
SELECT is(pg_temp.can_reset(12), 'Enter the code from your own authenticator app first.', 'reset: a school owner cannot');
SELECT pg_temp.authenticator(10, 2), pg_temp.sign_in(10, 'aal2');
SELECT is(pg_temp.can_reset(12, E' \t\n'), 'Enter who approved this.', 'reset: needs an approver');
SELECT is(pg_temp.can_reset(20), 'That person is not a school admin.', 'reset: only for school admins');
SELECT is(pg_temp.can_reset(13), 'That admin has no authenticator to remove.', 'reset: says so when there is nothing to remove');
SELECT is((SELECT count(*)::int FROM audit_log WHERE action = 'two_step_reset' AND entity_id = pg_temp.sid(12)), 0, 'reset: a refusal records nothing');
SELECT is(pg_temp.can_reset(12), 'done', 'reset: a platform admin with a code can');
SELECT is((SELECT count(*)::int FROM auth.mfa_factors WHERE user_id = pg_temp.sid(12)) + (SELECT count(*)::int FROM auth.sessions WHERE user_id = pg_temp.sid(12)),
  0, 'reset: the authenticator and every sign-in are gone');
SELECT is((SELECT concat_ws('|', actor_id, tenant_id, entity_id, new_value->>'approved_by') FROM audit_log WHERE action = 'two_step_reset' AND entity_id = pg_temp.sid(12)),
  concat_ws('|', pg_temp.sid(10), pg_temp.sid(1), pg_temp.sid(12), 'The owner'), 'reset: records who did it, for whom and who approved it');
SELECT is((SELECT count(*)::int FROM auth.mfa_factors WHERE user_id = pg_temp.sid(11)), 1, 'reset: nobody else is touched');

SELECT pg_temp.authenticator(13, 1), pg_temp.sign_in(11, 'aal2');
SET LOCAL ROLE authenticated;
SELECT remove_admin_role('18000000-0000-0000-0000-000000000013');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM auth.mfa_factors WHERE user_id = pg_temp.sid(13)), 0,
  'an admin who goes back to coaching loses the authenticator, which would block a new password in the app');

SELECT is((SELECT string_agg(r || ' ' || p, ', ') FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r,
    unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p WHERE has_table_privilege(r, 'private.two_step_required', p)),
  NULL, 'nobody but the database owner can read or move the switch');

SELECT * FROM finish();
ROLLBACK;
