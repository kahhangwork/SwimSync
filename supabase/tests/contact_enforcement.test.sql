BEGIN;
SELECT set_config('swimsync.now', '2026-12-20 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(17);
SELECT is(app_today(), '2026-12-20'::date, 'clock pinned');

INSERT INTO auth.users(id,email,raw_user_meta_data)
VALUES('7fea0000-0000-0000-0000-000000000001','contract@example.test','{"role":"parent","full_name":"Contract Parent"}');
INSERT INTO students(id,tenant_id,full_name,gender,provisional_contact_phone)
VALUES('7fea0000-0000-0000-0000-000000000002','70000000-0000-0000-0000-000000000001','Contract Student','female','+6591234567');

SELECT throws_ok($$INSERT INTO students(tenant_id,full_name,gender,provisional_contact_phone)
  VALUES('70000000-0000-0000-0000-000000000001','Invalid New','male','91234567')$$,
  '23514','Please refresh and enter a valid international phone number.','new local phone refused');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"7fea0000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT lives_ok($$UPDATE profiles SET phone='+6591234567' WHERE id=auth.uid()$$,'owner saves canonical phone');
SELECT is((SELECT phone FROM profiles WHERE id=auth.uid()),'+6591234567','owner write reached a row');
SELECT throws_ok($$UPDATE profiles SET phone='91234567',full_name='Stale edit' WHERE id=auth.uid()$$,
  '23514','Please refresh and enter a valid international phone number.','stale profile payload refused');
SELECT is((SELECT full_name||phone FROM profiles WHERE id=auth.uid()),'Contract Parent+6591234567','no partial changes');
SELECT lives_ok($$UPDATE profiles SET phone='+61491234567',full_name='Retried' WHERE id=auth.uid()$$,'canonical retry accepted');
SELECT is((SELECT full_name||phone FROM profiles WHERE id=auth.uid()),'Retried+61491234567','retry persisted');
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT throws_ok($$UPDATE profiles SET phone='+6518001234567' WHERE id='7fea0000-0000-0000-0000-000000000001'$$,
  '23514','Please refresh and enter a valid international phone number.','staff writer rejects SG service number');
SELECT throws_ok($$UPDATE students SET provisional_contact_phone='964' WHERE id='7fea0000-0000-0000-0000-000000000002'$$,
  '23514','Please refresh and enter a valid international phone number.','service writer cannot store malformed provisional phone');
RESET ROLE;
SELECT throws_ok($$INSERT INTO students(id,tenant_id,full_name,gender,provisional_contact_phone)
  VALUES('7fea0000-0000-0000-0000-000000000002','70000000-0000-0000-0000-000000000001','Contract Student','female','91112222')
  ON CONFLICT(id) DO UPDATE SET provisional_contact_phone=excluded.provisional_contact_phone$$,
  '23514','Please refresh and enter a valid international phone number.','invalid upsert rejected');
SELECT is((SELECT provisional_contact_phone FROM students WHERE id='7fea0000-0000-0000-0000-000000000002'),'+6591234567','original provisional number retained');
SELECT ok(NOT EXISTS(SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')
  AND has_function_privilege(oid,'private.require_contact_number()','EXECUTE')),'no direct trigger function access');
SELECT is((SELECT count(*) FROM pg_trigger WHERE tgfoid='private.require_contact_number()'::regprocedure
  AND tgenabled='O' AND tgrelid IN ('students'::regclass,'profiles'::regclass)),2::bigint,'both triggers enabled');
SELECT is((SELECT count(*) FROM auth.users WHERE email='contract@example.test'),1::bigint,'retry uses one account');
SELECT ok(NOT EXISTS(SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')
  AND has_function_privilege(oid,'private.seed_legacy_phone(regclass,uuid,text)','EXECUTE')),'fixture setup is inaccessible to API roles');
SET CONSTRAINTS ALL IMMEDIATE;
SELECT private.seed_legacy_phone('public.profiles','7fea0000-0000-0000-0000-000000000001','964');
SELECT ok((SELECT bool_and(tgenabled='O') FROM pg_trigger WHERE tgfoid='private.require_contact_number()'::regprocedure),
  'enforcement remains active');
SELECT * FROM finish();
ROLLBACK;
