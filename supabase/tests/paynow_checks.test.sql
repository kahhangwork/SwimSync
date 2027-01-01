BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(65);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code, paynow_mobile) VALUES
  ('99999999-0000-0000-0000-0000000000e0', 'tap-pnc', 'TAP PayNow', 'SWIM-PN01', '91112222'),
  ('99999999-0000-0000-0000-0000000000e9', 'tap-pnc2', 'TAP Other', 'SWIM-PN02', NULL);

CREATE OR REPLACE FUNCTION pg_temp.mkuser(p_id UUID, p_email TEXT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
    updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated',
    p_email, crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', p_meta,
    app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;

SELECT pg_temp.mkuser('ce000000-0000-0000-0000-0000000000a1', 'tap-pn-owner@test.local',
  '{"full_name":"PN Owner","role":"tenant_admin","tenant_id":"99999999-0000-0000-0000-0000000000e0"}');
SELECT pg_temp.mkuser('ce000000-0000-0000-0000-0000000000a9', 'tap-pn-other@test.local',
  '{"full_name":"PN Other","role":"tenant_admin","tenant_id":"99999999-0000-0000-0000-0000000000e9"}');
SELECT pg_temp.mkuser('ce000000-0000-0000-0000-0000000000b1', 'tap-pn-parent@test.local',
  '{"full_name":"PN Parent","role":"parent"}');
SELECT pg_temp.mkuser('ce000000-0000-0000-0000-0000000000f1', 'tap-pn-platform@test.local',
  '{"full_name":"PN Platform","role":"parent"}');
UPDATE profiles SET role = 'platform_admin' WHERE id = 'ce000000-0000-0000-0000-0000000000f1';
INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT id, '99999999-0000-0000-0000-0000000000e0' FROM parents WHERE profile_id = 'ce000000-0000-0000-0000-0000000000b1';

SELECT set_config('request.jwt.claims', '{"sub":"ce000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
CREATE OR REPLACE FUNCTION pg_temp.grid(p_ops TEXT, p_billing TEXT) RETURNS JSONB AS $$
  SELECT jsonb_build_object('operations',p_ops,'profile','none','admins','none','pricing','none',
    'billing',p_billing,'packages','none','wages','none','accounting','none') $$ LANGUAGE sql;
SELECT create_role('PN Ops', pg_temp.grid('edit', 'none'));
SELECT create_role('PN View', pg_temp.grid('view', 'view'));
SELECT create_role('PN Edit', pg_temp.grid('view', 'edit'));
CREATE OR REPLACE FUNCTION pg_temp.coadmin(p_id UUID, p_role TEXT) RETURNS VOID AS $$
  SELECT pg_temp.mkuser(p_id, 'tap-' || lower(replace(p_role, ' ', '')) || '@test.local',
    jsonb_build_object('role','tenant_admin','tenant_id','99999999-0000-0000-0000-0000000000e0',
      'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = '99999999-0000-0000-0000-0000000000e0' AND name = p_role))) $$ LANGUAGE sql;
SELECT pg_temp.coadmin('ce000000-0000-0000-0000-0000000000d1', 'PN Ops');
SELECT pg_temp.coadmin('ce000000-0000-0000-0000-0000000000d2', 'PN View');
SELECT pg_temp.coadmin('ce000000-0000-0000-0000-0000000000d3', 'PN Edit');

CREATE OR REPLACE FUNCTION pg_temp.as_user(p_id TEXT) RETURNS VOID AS $$
BEGIN
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
END $$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.save(p_kind TEXT, p_value TEXT) RETURNS TEXT AS $$
  SELECT save_paynow_number('99999999-0000-0000-0000-0000000000e0', p_kind, p_value) $$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.in_use() RETURNS TEXT AS $$
  SELECT coalesce(paynow_uen, '-') || '/' || coalesce(paynow_mobile, '-') FROM tenants
   WHERE id = '99999999-0000-0000-0000-0000000000e0' $$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.shut_out(p_id TEXT, p_who TEXT) RETURNS SETOF TEXT AS $$
BEGIN
  PERFORM pg_temp.as_user(p_id);
  RETURN NEXT is((SELECT count(*)::int FROM paynow_checks WHERE tenant_id = '99999999-0000-0000-0000-0000000000e0'), 0, p_who || ': reads no waiting number');
  RETURN NEXT throws_ok($q$ SELECT pg_temp.save('mobile', '81234567') $q$, '42501', 'your role cannot change PayNow numbers', p_who || ': cannot save');
  RETURN NEXT throws_ok($q$ SELECT confirm_paynow_number('99999999-0000-0000-0000-0000000000e0', 'mobile', '65812345') $q$, '42501', 'your role cannot change PayNow numbers', p_who || ': cannot confirm');
  RETURN NEXT throws_ok($q$ SELECT discard_paynow_number('99999999-0000-0000-0000-0000000000e0', 'mobile', '65812345') $q$, '42501', 'your role cannot change PayNow numbers', p_who || ': cannot discard');
END $$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION pg_temp.as_user(text), pg_temp.save(text, text), pg_temp.in_use(), pg_temp.shut_out(text, text) TO authenticated;

SELECT pg_temp.as_user('ce000000-0000-0000-0000-0000000000d3');

SELECT is(pg_temp.save(k, typed), stored, format('%s %L is stored as %s', k, typed, stored))
  FROM (VALUES
    ('mobile', '81234567', '81234567'), ('mobile', ' 8123 4567 ', '81234567'),
    ('mobile', '+65 8123 4567', '81234567'), ('mobile', '006581234567', '81234567'),
    ('mobile', '6581234567', '81234567'), ('mobile', '65812345', '65812345'),
    ('uen', '52912345A', '52912345A'), ('uen', '200312345A', '200312345A'),
    ('uen', 'T08LL1234A', 'T08LL1234A'), ('uen', 'S99SS1234A', 'S99SS1234A'),
    ('uen', 'R00CC1234A', 'R00CC1234A'), ('uen', ' t08ll 1234a ', 'T08LL1234A'),
    ('uen', '52912345a', '52912345A'), ('uen', '52912345Aa12', '52912345Aa12'),
    ('uen', 't08ll1234aB7c', 'T08LL1234AB7c')
  ) v(k, typed, stored);

SELECT throws_ok(format('SELECT save_paynow_number(%L, %L, %L)', '99999999-0000-0000-0000-0000000000e0', k, typed),
  '23514', refusal, format('%s %L is refused', k, typed))
  FROM (VALUES
    ('mobile', '9123456', 'A PayNow mobile number has 8 digits.'), ('mobile', '912345678', 'A PayNow mobile number has 8 digits.'),
    ('mobile', '9123456A', 'A PayNow mobile number has 8 digits.'), ('mobile', '', 'A PayNow mobile number has 8 digits.'),
    ('uen', '5291234A', 'That isn''t a UEN. Check it against your ACRA or bank papers.'),
    ('uen', '529123456', 'That isn''t a UEN. Check it against your ACRA or bank papers.'),
    ('uen', '300312345A', 'That isn''t a UEN. Check it against your ACRA or bank papers.'),
    ('uen', 'A08LL1234A', 'That isn''t a UEN. Check it against your ACRA or bank papers.'),
    ('uen', 'T08L11234A', 'That isn''t a UEN. Check it against your ACRA or bank papers.'),
    ('uen', '52912345Aa1', 'That isn''t a UEN. Check it against your ACRA or bank papers.'),
    ('uen', '91234567', 'That isn''t a UEN. Check it against your ACRA or bank papers.'),
    ('uen', NULL, 'That isn''t a UEN. Check it against your ACRA or bank papers.'),
    ('fax', '91234567', 'unknown PayNow number type')
  ) v(k, typed, refusal);

SELECT is(pg_temp.in_use(), '-/91112222', 'saving never changes the number bills use');
SELECT throws_ok($$ SELECT pg_temp.save('mobile', '9111 2222') $$, '23505', 'This number is already in use.', 'the number in use has nothing to check');

SELECT is((SELECT string_agg(kind || value, ',' ORDER BY kind) FROM paynow_checks WHERE tenant_id = '99999999-0000-0000-0000-0000000000e0'), 'mobile65812345,uenT08LL1234AB7c', 'BILLING EDIT: reads both waiting numbers');
SELECT pg_temp.as_user('ce000000-0000-0000-0000-0000000000d2');
SELECT is((SELECT count(*)::int FROM paynow_checks WHERE tenant_id = '99999999-0000-0000-0000-0000000000e0'), 2, 'BILLING VIEW: reads both waiting numbers');
SELECT throws_ok($$ SELECT pg_temp.save('mobile', '81234567') $$, '42501', 'your role cannot change PayNow numbers', 'BILLING VIEW: cannot save');
SELECT throws_ok($$ SELECT confirm_paynow_number('99999999-0000-0000-0000-0000000000e0', 'mobile', '65812345') $$, '42501', 'your role cannot change PayNow numbers', 'BILLING VIEW: cannot confirm');
SELECT throws_ok($$ SELECT discard_paynow_number('99999999-0000-0000-0000-0000000000e0', 'mobile', '65812345') $$, '42501', 'your role cannot change PayNow numbers', 'BILLING VIEW: cannot discard');

SELECT pg_temp.shut_out('ce000000-0000-0000-0000-0000000000d1', 'OPS');
SELECT pg_temp.shut_out('ce000000-0000-0000-0000-0000000000a9', 'ANOTHER SCHOOL');
SELECT pg_temp.as_user('ce000000-0000-0000-0000-0000000000b1');
SELECT is((SELECT paynow_mobile FROM tenants WHERE id = '99999999-0000-0000-0000-0000000000e0'), '91112222', 'PARENT: reads the number in use, so this parent belongs to the school');
SELECT pg_temp.shut_out('ce000000-0000-0000-0000-0000000000b1', 'PARENT');

SELECT pg_temp.as_user('ce000000-0000-0000-0000-0000000000d3');
SELECT pg_temp.save('mobile', '81234567');
SELECT throws_ok($$ SELECT confirm_paynow_number('99999999-0000-0000-0000-0000000000e0', 'mobile', '65812345') $$,
  'P0002', 'This number has changed since you tested it. Reload this page and test the new one.', 'a number tested before a newer save cannot be confirmed');
SELECT is(pg_temp.in_use(), '-/91112222', '…and bills keep the old number');
SELECT lives_ok($$ SELECT confirm_paynow_number('99999999-0000-0000-0000-0000000000e0', 'mobile', '81234567') $$, 'the tested number is confirmed');
SELECT is(pg_temp.in_use(), '-/81234567', '…and only that number changes');
SELECT throws_ok($$ SELECT discard_paynow_number('99999999-0000-0000-0000-0000000000e0', 'uen', '52912345A') $$, 'P0002', 'This number has changed since this page loaded, so nothing was discarded.', 'discarding an older number leaves a newer one waiting');
SELECT lives_ok($$ SELECT discard_paynow_number('99999999-0000-0000-0000-0000000000e0', 'uen', 'T08LL1234AB7c') $$, 'a waiting UEN is discarded');
SELECT is(pg_temp.in_use() || (SELECT count(*) FROM paynow_checks WHERE tenant_id = '99999999-0000-0000-0000-0000000000e0'), '-/812345670', '…bills are unchanged and nothing waits');

SELECT throws_ok($$ UPDATE tenants SET paynow_uen = 'T08LL1234A' WHERE id = '99999999-0000-0000-0000-0000000000e0' $$,
  '42501', 'PayNow numbers are now checked before use. Reload this page to change one.', 'BILLING EDIT: cannot write a number straight onto bills');
SELECT pg_temp.as_user('ce000000-0000-0000-0000-0000000000f1');
SELECT throws_ok($$ UPDATE tenants SET paynow_mobile = '91234567' WHERE id = '99999999-0000-0000-0000-0000000000e0' $$,
  '42501', 'PayNow numbers are now checked before use. Reload this page to change one.', 'PLATFORM ADMIN: cannot either');
SELECT pg_temp.as_user('ce000000-0000-0000-0000-0000000000d3');
SELECT lives_ok($$ UPDATE tenants SET paynow_mobile = NULL WHERE id = '99999999-0000-0000-0000-0000000000e0' $$, 'BILLING EDIT: can remove a number');
SELECT is(pg_temp.in_use(), '-/-', '…and it is gone');

SELECT is((SELECT count(*)::int FROM audit_log WHERE tenant_id = '99999999-0000-0000-0000-0000000000e0' AND action = 'paynow_confirmed'), 1, 'BILLING: history shows the change');
SELECT pg_temp.as_user('ce000000-0000-0000-0000-0000000000d1');
SELECT is((SELECT count(*)::int FROM audit_log WHERE tenant_id = '99999999-0000-0000-0000-0000000000e0' AND action = 'paynow_confirmed'), 0, 'OPS: history hides it');

RESET ROLE;
SELECT is((SELECT actor_id::text || (old_value->>'paynow_mobile') || (new_value->>'paynow_mobile') FROM audit_log
            WHERE tenant_id = '99999999-0000-0000-0000-0000000000e0' AND action = 'paynow_confirmed'),
  'ce000000-0000-0000-0000-0000000000d39111222281234567', 'the record says who confirmed, which kind of number, and its old and new values');
SELECT throws_ok($$ UPDATE tenants SET paynow_mobile = '912345678' WHERE id = '99999999-0000-0000-0000-0000000000e0' $$, '23514', 'new row for relation "tenants" violates check constraint "tenants_paynow_mobile_format"', 'the table itself refuses a 9-digit mobile');
SELECT throws_ok($$ UPDATE tenants SET paynow_uen = '' WHERE id = '99999999-0000-0000-0000-0000000000e0' $$, '23514', 'new row for relation "tenants" violates check constraint "tenants_paynow_uen_format"', 'the table itself refuses a blank UEN');

SELECT * FROM finish();
ROLLBACK;
