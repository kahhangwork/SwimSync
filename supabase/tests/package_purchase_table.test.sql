BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(53);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('16600000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;

CREATE FUNCTION pg_temp.q(patch jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{
    "search":"","searchField":"all","filters":{},
    "sort":{"key":"parent_name","dir":"desc"},"offset":0,"limit":1000
  }'::jsonb || patch
$$;

CREATE FUNCTION pg_temp.ids(page jsonb) RETURNS uuid[] LANGUAGE sql IMMUTABLE AS $$
  SELECT array_agg((item ->> 'id')::uuid ORDER BY pos)
  FROM jsonb_array_elements(page -> 'rows') WITH ORDINALITY AS r(item, pos)
$$;

CREATE FUNCTION pg_temp.query_state(patch jsonb, col text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.package_purchase_table(pg_temp.q(patch), 'held', col);
  RETURN '00000';
EXCEPTION WHEN invalid_parameter_value THEN
  RETURN SQLSTATE;
END
$$;

CREATE FUNCTION pg_temp.denied(n integer, persona text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user(n);
  RETURN NEXT throws_ok('SELECT public.package_purchase_table(pg_temp.q(),''pending'')',
    '42501', 'insufficient_privilege', persona || ' cannot read purchases or counts');
  RETURN NEXT throws_ok($sql$SELECT public.package_purchase_table(pg_temp.q(), 'held', 'name')$sql$,
    '42501', 'insufficient_privilege', persona || ' cannot enumerate packages');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.ids(jsonb), pg_temp.denied(integer,text), pg_temp.query_state(jsonb,text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-purchases-a', 'TAP Purchases A', 'SWIM-PA16'),
  (pg_temp.sid(2), 'tap-purchases-b', 'TAP Purchases B', 'SWIM-PB16');

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.sid(n),
  'authenticated', 'authenticated', 'tap-purchases-' || n || '@test.local',
  'x', app_now(), '{"provider":"email"}',
  jsonb_strip_nulls(jsonb_build_object(
    'full_name', label, 'role', kind, 'tenant_id', pg_temp.sid(business)
  )), app_now(), app_now(), '', '', '', ''
FROM (VALUES
  (10, 'Owner A', 'tenant_admin', 1),
  (11, 'Owner B', 'tenant_admin', 2),
  (12, 'Coach A', 'coach', 1),
  (13, 'Coach B', 'coach', 2),
  (14, 'Family Alpha', 'parent', NULL),
  (19, 'Family Beta', 'parent', NULL),
  (15, 'Platform Only', 'platform_admin', NULL)
) AS u(n, label, kind, business);

SELECT pg_temp.as_user(11);
SELECT create_role(label, jsonb_build_object(
  'operations', ops, 'billing', 'none', 'profile', 'none', 'admins', 'none',
  'pricing', 'none', 'packages', packages, 'wages', 'none', 'accounting', 'none'
))
FROM (VALUES
  ('Products Ops', 'edit', 'none'),
  ('Products View', 'view', 'view'),
  ('Products Edit', 'view', 'edit')
) AS r(label, ops, packages);

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.sid(n),
  'authenticated', 'authenticated', 'tap-purchases-' || n || '@test.local',
  'x', app_now(), '{"provider":"email"}',
  jsonb_build_object('full_name', label, 'role', 'tenant_admin',
    'tenant_id', pg_temp.sid(2), 'admin_role_id', r.id),
  app_now(), app_now(), '', '', '', ''
FROM (VALUES (16, 'Products Ops'), (17, 'Products View'), (18, 'Products Edit')) AS u(n, label)
JOIN tenant_roles r ON r.tenant_id = pg_temp.sid(2) AND r.name = u.label;
SELECT set_config('request.jwt.claims', '{}', true);

INSERT INTO students (id, full_name, assignment_status, tenant_id)
SELECT pg_temp.sid(n), 'Twin', 'assigned', pg_temp.sid(business)
FROM (VALUES (31,1),(32,1),(33,2)) AS u(n,business);

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, pg_temp.sid(business)
FROM (VALUES (14,1),(19,2),(14,2)) AS u(person,business)
JOIN parents p ON p.profile_id = pg_temp.sid(person);

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, pg_temp.sid(child)
FROM (VALUES (14,31),(14,32),(14,33)) AS u(person,child)
JOIN parents p ON p.profile_id = pg_temp.sid(person);

INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson, validity_weeks)
SELECT pg_temp.sid(n), pg_temp.sid(business), label, 10, 10, 12
FROM (VALUES (40,1,'Pack'),(41,1,'Pack %_,'),(42,2,'Pack')) AS u(n,business,label);

DO $$
DECLARE
  family uuid := (SELECT id FROM parents WHERE profile_id=pg_temp.sid(14));
BEGIN
  FOR n IN REVERSE 2001..1001 LOOP
    INSERT INTO parent_packages (id, tenant_id, parent_id, product_id)
    VALUES (pg_temp.sid(n), pg_temp.sid(1), family, pg_temp.sid(CASE WHEN n=2001 THEN 41 ELSE 40 END));
    UPDATE parent_packages SET status='cancelled' WHERE id=pg_temp.sid(n);
  END LOOP;
END
$$;

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id)
SELECT pg_temp.sid(50), pg_temp.sid(2), id, pg_temp.sid(42) FROM parents WHERE profile_id=pg_temp.sid(19);

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT set_config('swimsync.now', '2026-09-15 09:00+08', true);
SELECT create_package_offer((SELECT id FROM parents WHERE profile_id=pg_temp.sid(14)), pg_temp.sid(40), app_today());
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
SELECT pg_temp.as_user(14);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id)
SELECT pg_temp.sid(51), pg_temp.sid(1), id, pg_temp.sid(41) FROM parents WHERE profile_id=pg_temp.sid(14);
SELECT pg_temp.as_user(10);

CREATE TEMP TABLE pages AS
SELECT n, package_purchase_table(pg_temp.q(jsonb_build_object('offset',n)), 'held') AS page
FROM (VALUES (0),(1000)) s(n);
SELECT is(pg_temp.ids(page), ARRAY(SELECT pg_temp.sid(i) FROM generate_series(1001,2000) s(i) ORDER BY i),
  'same parent ties use ascending purchase ID') FROM pages WHERE n=0;
SELECT is(pg_temp.ids(page), ARRAY[pg_temp.sid(2001)],'final held tie past 1000') FROM pages WHERE n=1000;
SELECT ok(bool_and(page @> jsonb_build_object('total',1001,'scopeTotal',1001,'offset',n)),
  'held excludes pending and superseded') FROM pages;
SELECT is(pg_temp.ids(package_purchase_table(pg_temp.q('{"search":"%_,"}'),'held')),
  ARRAY[pg_temp.sid(2001)], 'literal search finds last held purchase');
SELECT is(pg_temp.ids(package_purchase_table(pg_temp.q(jsonb_build_object('search',page#>>'{rows,0,reference_number}')),'held')),
  ARRAY[pg_temp.sid(2001)],'reference search reaches last held row') FROM pages WHERE n=1000;
SELECT ok(package_purchase_table(pg_temp.q('{"offset":1000}'),'held','reference_number')
  @> '{"total":1001,"offset":1000}', 'reference choices cover every matching purchase');

SELECT is(pg_temp.ids(package_purchase_table(pg_temp.q('{"search":"alpha"}'),'pending')),ARRAY[pg_temp.sid(51)],
  'parent search returns only pending request by default');
SELECT ok(package_purchase_table(pg_temp.q(),'pending','',true)
  @> jsonb_build_object('total',2,'summary',jsonb_build_object('pending',1,'superseded',1),
    'rows',jsonb_build_array(jsonb_build_object('status','cancelled','superseded_by',pg_temp.sid(51)))),
  'superseded is opt-in and never adds to pending count');
SELECT ok(package_purchase_table(pg_temp.q(),'pending','children')
  @> jsonb_build_object('total',2,'rows',jsonb_build_array(jsonb_build_object('value',pg_temp.sid(31)),
    jsonb_build_object('value',pg_temp.sid(32)))), 'student choices separate namesakes and exclude other business');
SELECT is(pg_temp.ids(package_purchase_table(pg_temp.q(jsonb_build_object('filters',jsonb_build_object(
  'children',jsonb_build_array(pg_temp.sid(31)), 'name',jsonb_build_array(pg_temp.sid(40),pg_temp.sid(41)),
  'total_value',jsonb_build_array('100')))),'pending')),ARRAY[pg_temp.sid(51)],
  'student, price and either product combine');
SELECT ok(package_purchase_table(pg_temp.q('{"filters":{"total_value":["99"]}}'),'pending')
  @> '{"total":0,"scopeTotal":1,"rows":[]}', 'empty filter results preserve pending scope');
SELECT ok(package_purchase_table(pg_temp.q(),'pending','name') @> '{"total":1,"rows":[{"label":"Pack %_,"}]}',
  'hidden superseded package excluded from choices');

SELECT is(pg_temp.query_state(patch::jsonb,col),'22023',label) FROM (VALUES
  ('{"tenant_id":"other"}','','scope injection rejected'),
  ('{"filters":{"other":["a"]}}','','unknown filter rejected'),
  ('{}','other','unknown choice rejected')
) bad(patch,col,label);
SELECT throws_ok($sql$SELECT package_purchase_table(pg_temp.q(),'other')$sql$,'22023','invalid_parameter_value','invalid panel rejected');

SELECT pg_temp.as_user(11);
SELECT is(pg_temp.ids(package_purchase_table(pg_temp.q(),'pending')),ARRAY[pg_temp.sid(50)],'other tenant pending');
SELECT ok(package_purchase_table(pg_temp.q(),'held','name') @> '{"total":0,"rows":[]}', 'other tenant has no held choices');
SELECT pg_temp.denied(14,'Parent');
SELECT pg_temp.denied(12,'Coach');
SELECT pg_temp.denied(15,'Platform only');
SELECT pg_temp.denied(16,'Operations without Packages');
SELECT pg_temp.as_user(17);
SELECT is(pg_temp.ids(package_purchase_table(pg_temp.q(),'pending')),ARRAY[pg_temp.sid(50)],'Packages View');
SELECT pg_temp.as_user(18);
SELECT is(pg_temp.ids(package_purchase_table(pg_temp.q(),'pending')),ARRAY[pg_temp.sid(50)],'Packages Edit');
SELECT pg_temp.as_user(11);
SELECT deactivate_admin(pg_temp.sid(18));
SELECT pg_temp.denied(18,'Revoked Packages Edit');

RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);
UPDATE tenants SET referral_enabled=true,referral_discount_type='percent',referral_discount_value=10
WHERE id=pg_temp.sid(2);
INSERT INTO referral_rewards (tenant_id,parent_id,kind,status)
SELECT pg_temp.sid(2),id,'manual','available' FROM parents WHERE profile_id=pg_temp.sid(14);
INSERT INTO package_products (id,tenant_id,name,lesson_count,rate_per_lesson,validity_weeks,single_child)
VALUES (pg_temp.sid(43),pg_temp.sid(2),'Solo',10,10,12,true);
UPDATE tenant_role_permissions SET level='none'
WHERE role_id=(SELECT admin_role_id FROM profiles WHERE id=pg_temp.sid(17)) AND area='operations';

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(14);
INSERT INTO parent_packages (id,tenant_id,parent_id,product_id,student_id)
SELECT pg_temp.sid(52),pg_temp.sid(2),id,pg_temp.sid(43),pg_temp.sid(33)
FROM parents WHERE profile_id=pg_temp.sid(14);

SELECT pg_temp.as_user(11);
SELECT ok(package_purchase_table(pg_temp.q('{"filters":{"total_value":["90"]}}'),'pending')
  @> jsonb_build_object('total',1,'rows',jsonb_build_array(jsonb_build_object('id',pg_temp.sid(52),
    'amount_payable',90,'discount_amount',10,'total_value',100))), 'price filter uses discounted payable');
SELECT is(pg_temp.ids(package_purchase_table(pg_temp.q('{"sort":{"key":"total_value","dir":"asc"}}'),'pending')),
  ARRAY[pg_temp.sid(52),pg_temp.sid(50)],'payable sorts ahead of equally priced undiscounted product');

SELECT pg_temp.as_user(17);
SELECT ok(package_purchase_table(pg_temp.q(),'pending','children') @> jsonb_build_object('total',2,
  'rows',jsonb_build_array(jsonb_build_object('value',pg_temp.sid(33),'label','One child'),
    jsonb_build_object('value',NULL))), 'hidden single child keeps its ID apart from a blank shared family');
SELECT is(pg_temp.ids(package_purchase_table(pg_temp.q('{"filters":{"children":[null]}}'),'pending')),
  ARRAY[pg_temp.sid(50)],'blank child excludes one-child purchases even when the embed is missing');
SELECT is(pg_temp.ids(package_purchase_table(pg_temp.q(jsonb_build_object('filters',
  jsonb_build_object('children',jsonb_build_array(pg_temp.sid(33))))),'pending')),
  ARRAY[pg_temp.sid(52)],'stored student ID still selects the hidden single child');

SELECT pg_temp.as_user(11);
UPDATE parent_packages SET status='cancelled' WHERE id=pg_temp.sid(52);
UPDATE parent_packages SET status='active' WHERE id=pg_temp.sid(50);
SELECT record_carried_over_package((SELECT id FROM parents WHERE profile_id=pg_temp.sid(14)),
  pg_temp.sid(43),'2026-08-25',6,pg_temp.sid(33));
SELECT ok(package_purchase_table(pg_temp.q('{"filters":{"status":["active"],"remaining":["6"],"start_date":["2026-08-25"]}}'),'held')
  @> jsonb_build_object('total',1,'rows',jsonb_build_array(jsonb_build_object('student_id',pg_temp.sid(33),
    'student_name','Twin','value_remaining',60,'start_date','2026-09-15','carried_over_start','2026-08-25'))),
  'active single child retains balance, coverage date and displayed original start');
SELECT is(package_purchase_table(pg_temp.q('{"filters":{"status":["active"]},"sort":{"key":"start_date","dir":"asc"}}'),'held')
  #>>'{rows,0,carried_over_start}', '2026-08-25','earlier displayed start sorts first');
SELECT is(package_purchase_table(pg_temp.q('{"filters":{"status":["active"]},"sort":{"key":"start_date","dir":"desc"}}'),'held')
  #>>'{rows,0,id}', pg_temp.sid(50)::text,'later displayed start sorts first descending');

UPDATE parent_packages SET status='cancelled' WHERE id=pg_temp.sid(50);
SELECT record_package_refund(pg_temp.sid(50),25,app_today(),'Fixture refund');
SELECT ok(package_purchase_table(pg_temp.q('{"search":"Beta"}'),'held')#>'{rows,0,refund}'
  @> jsonb_build_object('parent_package_id',pg_temp.sid(50),'amount',25,'note','Fixture refund'),
  'only the live refund attaches to the held purchase');
SELECT reverse_package_refund((SELECT id FROM package_refunds WHERE parent_package_id=pg_temp.sid(50)));
SELECT ok(package_purchase_table(pg_temp.q('{"search":"Beta"}'),'held')
  @> '{"total":1,"rows":[{"refund":null}]}','reversal removes the refund but preserves its purchase');

RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);
INSERT INTO students (id, full_name, assignment_status, tenant_id)
VALUES (pg_temp.sid(34),'Twin','assigned',pg_temp.sid(2));
INSERT INTO parent_students (parent_id,student_id)
SELECT id,pg_temp.sid(34) FROM parents WHERE profile_id=pg_temp.sid(19);
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(11);
SELECT ok(package_purchase_table(pg_temp.q(),'held','children')
  @> '{"total":2,"rows":[{"label":"Twin · Family Alpha"},{"label":"Twin · Family Beta"}]}',
  'shared and single-child namesakes show their respective family');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);
UPDATE profiles SET full_name='Family Alpha' WHERE id=pg_temp.sid(19);
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(11);
SELECT ok(package_purchase_table(pg_temp.q(),'held','parent_name')
  @> '{"total":2,"rows":[{"label":"Family Alpha · tap-purchases-14@test.local"},{"label":"Family Alpha · tap-purchases-19@test.local"}]}',
  'namesake parents remain identifiable by email');

SELECT pg_temp.as_user(10);
SELECT is(package_purchase_table(pg_temp.q(jsonb_build_object(
  'sort',jsonb_build_object('key',k,'dir',d),'limit',1,'offset',n)),'pending','',true)#>>'{rows,0,status}',
  CASE WHEN n=0 THEN 'pending' ELSE 'cancelled' END,
  format('actionable requests precede superseded offers for %s %s page %s',k,d,n+1))
FROM (VALUES ('requested_at'),('name')) keys(k)
CROSS JOIN (VALUES ('asc'),('desc')) dirs(d)
CROSS JOIN (VALUES (0),(1)) pages(n);

UPDATE parent_packages SET status='active' WHERE id=pg_temp.sid(51);
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);
SELECT set_config('swimsync.now', '2026-09-15 10:03+08', true);
INSERT INTO parent_packages (id,tenant_id,parent_id,product_id,requested_at)
SELECT pg_temp.sid(49),pg_temp.sid(1),id,pg_temp.sid(40),'2026-09-15 10:01+08'
FROM parents WHERE profile_id=pg_temp.sid(14);
UPDATE parent_packages SET status='cancelled' WHERE id=pg_temp.sid(49);
INSERT INTO parent_packages (id,tenant_id,parent_id,product_id,requested_at)
SELECT pg_temp.sid(2100),pg_temp.sid(1),id,pg_temp.sid(40),'2026-09-15 10:02+08'
FROM parents WHERE profile_id=pg_temp.sid(14);
UPDATE parent_packages SET status='cancelled' WHERE id=pg_temp.sid(2100);
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT is(pg_temp.ids(package_purchase_table(pg_temp.q(jsonb_build_object(
  'sort',jsonb_build_object('key','parent_name','dir',d),'limit',5)),'held')),
  ARRAY[pg_temp.sid(51),pg_temp.sid(2100),pg_temp.sid(49),pg_temp.sid(1001),pg_temp.sid(1002)],
  format('same parent %s prioritises active then newest requests then ascending purchase ID',d))
FROM (VALUES ('asc'),('desc')) dirs(d);

SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
SELECT * FROM finish();
ROLLBACK;
