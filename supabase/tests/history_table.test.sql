BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 00:30+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(74);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('16950000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

CREATE FUNCTION pg_temp.as_user(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.sid(n), 'role', 'authenticated')::text, true)
$$;

CREATE FUNCTION pg_temp.q(patch jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{
    "search":"","searchField":"all",
    "filters":{},
    "sort":{"key":"created_at","dir":"desc"},"offset":0,"limit":1000
  }'::jsonb || patch
$$;

CREATE FUNCTION pg_temp.denied(persona text) RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  RETURN NEXT throws_ok(
    'SELECT public.history_table(pg_temp.q())',
    '42501', 'insufficient_privilege', persona || ' cannot read pages or counts');
  RETURN NEXT throws_ok(
    'SELECT public.history_table(pg_temp.q(), ''actor'')',
    '42501', 'insufficient_privilege', persona || ' cannot enumerate actors');
END
$$;

GRANT EXECUTE ON FUNCTION pg_temp.sid(integer), pg_temp.as_user(integer),
  pg_temp.q(jsonb), pg_temp.denied(text) TO authenticated;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-history-a', 'TAP History A', 'SWIM-PA16'),
  (pg_temp.sid(2), 'tap-history-b', 'TAP History B', 'SWIM-PB16');

CREATE FUNCTION pg_temp.make_user(n integer, label text, kind text,
  business integer DEFAULT NULL, role_name text DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  )
  VALUES (
    '00000000-0000-0000-0000-000000000000', pg_temp.sid(n),
    'authenticated', 'authenticated', 'tap-history-' || n || '@test.local',
    'x', app_now(), '{"provider":"email"}',
    jsonb_strip_nulls(jsonb_build_object(
      'full_name', label, 'role', kind, 'tenant_id', pg_temp.sid(business),
      'admin_role_id', (SELECT id FROM tenant_roles
        WHERE tenant_id = pg_temp.sid(business) AND name = role_name)
    )), app_now(), app_now(), '', '', '', ''
  )
$$;

SELECT pg_temp.make_user(10, 'Owner A', 'tenant_admin', 1);
SELECT pg_temp.make_user(11, 'Owner B', 'tenant_admin', 2);
SELECT pg_temp.make_user(12, 'Twin', 'coach', 1);
SELECT pg_temp.make_user(13, 'Twin', 'parent');
SELECT pg_temp.make_user(16, 'Platform Only', 'platform_admin');

SELECT pg_temp.as_user(10);
SELECT create_role(label, jsonb_build_object(
  'operations', ops, 'packages', packages, 'profile', 'none', 'admins', 'none',
  'pricing', 'none', 'billing', billing, 'wages', wages, 'accounting', 'none'
))
FROM (VALUES
  ('History None', 'none', 'none', 'none', 'none'),
  ('History View', 'view', 'none', 'none', 'none'),
  ('History Edit', 'edit', 'none', 'none', 'none'),
  ('History Pay', 'view', 'none', 'view', 'none'),
  ('History Packages', 'view', 'view', 'none', 'none'),
  ('History Billing', 'view', 'none', 'none', 'view')
) AS r(label, ops, packages, wages, billing);

SELECT pg_temp.make_user(17, 'None A', 'tenant_admin', 1, 'History None');
SELECT pg_temp.make_user(18, 'View A', 'tenant_admin', 1, 'History View');
SELECT pg_temp.make_user(19, 'Edit A', 'tenant_admin', 1, 'History Edit');
SELECT pg_temp.make_user(20, 'Pay A', 'tenant_admin', 1, 'History Pay');
SELECT pg_temp.make_user(21, 'Packages A', 'tenant_admin', 1, 'History Packages');
SELECT pg_temp.make_user(22, 'Billing A', 'tenant_admin', 1, 'History Billing');

SELECT set_config('request.jwt.claims', '{}', true);

DELETE FROM audit_log WHERE tenant_id IN (pg_temp.sid(1),pg_temp.sid(2));
INSERT INTO audit_log(id,tenant_id,actor_id,entity_type,entity_id,created_at,action,old_value,new_value) VALUES
 (pg_temp.sid(40),pg_temp.sid(1),pg_temp.sid(10),'Tenant',pg_temp.sid(1),'2026-09-15 00:00+08','insert',NULL,'{"title":"Lane 10","active":true}'),
 (pg_temp.sid(41),pg_temp.sid(1),pg_temp.sid(11),'ParentTenant',pg_temp.sid(30),'2026-09-15 23:59:59.999999+08','edit','{"title":"Lane 10","stable":3}','{"title":"Lane %_,","stable":3}'),
 (pg_temp.sid(42),pg_temp.sid(1),pg_temp.sid(10),'Tenant',pg_temp.sid(1),'2026-09-16 00:00+08','erase','{"name":"Lane 2"}',NULL);
INSERT INTO audit_log(id,tenant_id,actor_id,entity_type,entity_id,created_at,action,new_value)
SELECT pg_temp.sid(k),pg_temp.sid(2),pg_temp.sid(11),'Tenant',pg_temp.sid(2),app_now(),'bulk',jsonb_build_object('foreign',k)
FROM generate_series(2001,1001,-1) k;
ANALYZE audit_log;
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(10);
SELECT ok(history_table(pg_temp.q()) @> '{"scopeTotal":3,"total":3}', 'tenant scope');
SELECT is(history_table(pg_temp.q(),'','All','2026-09-15','2026-09-15')->>'total','2','SGT full day includes subseconds');
SELECT is(jsonb_path_query_array(history_table(pg_temp.q(),'','All','2026-09-15','2026-09-15'),'$.rows[*].id'),
 jsonb_build_array(pg_temp.sid(41),pg_temp.sid(40)),'SGT includes midnight and excludes the next midnight by ID');
SELECT ok(history_table(pg_temp.q(),'created_at','All','2026-09-15','2026-09-15') @>
 '{"total":1,"rows":[{"value":"2026-09-15"}]}','date choices use SGT and the same shortcut bounds');
SELECT is(history_table(pg_temp.q(),'','ParentTenant')->>'total','1','entity shortcut');
SELECT is(history_table(pg_temp.q('{"search":"%_,"}'))->>'total','1','literal value');
SELECT is(history_table(pg_temp.q('{"search":"stable"}'))->>'total','0','unchanged fields excluded');
SELECT is(history_table(pg_temp.q('{"search":"Owner B"}'))->>'total','0','hidden actor not searchable');
SELECT ok(history_table(pg_temp.q(),'actor')->'rows' @> jsonb_build_array(jsonb_build_object(
 'value',pg_temp.sid(11),'label','unknown user (16950000…)')),'unknown actor distinct from system');
SELECT ok(history_table(pg_temp.q(),'change') @> '{"total":3,"rows":[{"value":"title"},{"value":"active"},{"value":"name"}]}','changed field choices');
SELECT is(history_table(pg_temp.q('{"filters":{"created_at":["2026-09-15"],"change":["title","name"]}}'))->>'total','2','union and intersection');
SELECT is(history_table(pg_temp.q('{"filters":{"what":["Changed ParentTenant"]}}'))->>'total','1','kind and entity filter');
SELECT is(history_table(pg_temp.q(jsonb_build_object('filters',jsonb_build_object('actor',jsonb_build_array(pg_temp.sid(10))))))->>'total','2','actor by ID');
SELECT is(history_table(pg_temp.q('{"filters":{"change":["title"],"created_at":["2026-09-15"]}}'),'change')->>'total','2','choices omit own filter');
SELECT is(jsonb_path_query_array(history_table(pg_temp.q(jsonb_build_object('sort',
  jsonb_build_object('key',col,'dir',direction)))),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(a),pg_temp.sid(b),pg_temp.sid(c)),col||' '||direction)
FROM (VALUES
 ('created_at','asc',40,41,42),('created_at','desc',42,41,40),
 ('actor','asc',40,42,41),('actor','desc',41,40,42),
 ('what','asc',41,40,42),('what','desc',42,40,41),
 ('change','asc',40,42,41),('change','desc',41,42,40)
) v(col,direction,a,b,c);
SELECT throws_ok($$SELECT history_table(pg_temp.q('{"tenant_id":"other"}'))$$,'22023','invalid_parameter_value','no override');
SELECT throws_ok($$SELECT history_table(pg_temp.q(),'email')$$,'22023','invalid_parameter_value','invalid choice');
RESET ROLE;
SELECT is(history_table(pg_temp.q())->>'scopeTotal','3','scope without RLS');
SELECT is(history_table(pg_temp.q('{"search":"foreign"}'),'change')->>'total','0','no foreign choices without RLS');
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(11);
CREATE TEMP TABLE pages AS
SELECT n,history_table(pg_temp.q(jsonb_build_object('offset',n))) AS page FROM (VALUES (0),(1000)) v(n);
SELECT ok(bool_and(page @> jsonb_build_object('total',1001,'scopeTotal',1001,'offset',n)
  AND jsonb_array_length(page->'rows')=least(1000,1001-n)), 'second tenant page ranges') FROM pages;
SELECT is((SELECT array_agg((item->>'id')::uuid ORDER BY n,pos)
 FROM pages,jsonb_array_elements(page->'rows') WITH ORDINALITY AS r(item,pos)),
 ARRAY(SELECT pg_temp.sid(k) FROM generate_series(1001,2001) k ORDER BY k),'tied timestamps across pages');
SELECT is(history_table(pg_temp.q('{"search":"2001"}'))->>'total','1','search last row');
SELECT pg_temp.as_user(18);
SELECT is(history_table(pg_temp.q())->>'total','3','Operations View');
SELECT pg_temp.as_user(19);
SELECT is(history_table(pg_temp.q())->>'total','3','Operations Edit');
RESET ROLE;
INSERT INTO audit_log (id,tenant_id,actor_id,action,entity_type,entity_id,old_value,new_value,created_at)
VALUES (pg_temp.sid(3001),pg_temp.sid(1),pg_temp.sid(10),'class_terms_changed','Class',pg_temp.sid(3002),
  '{"title":"Lane","price_per_lesson":66.66}',
  '{"price_per_lesson":77.77,"paid_coach_id":null,"class":{"title":"Lane","price_per_lesson":77.77}}',app_now());
SET LOCAL ROLE authenticated;
SELECT ok(history_table(pg_temp.q())::text !~ 'price_per_lesson|66\.66|77\.77'
  AND history_table(pg_temp.q())->'rows' @> '[{"action":"class_terms_changed","new_value":{"class":{"title":"Lane"}}}]',
  'a role without Pricing sees the class change but no price');
SELECT is(history_table(pg_temp.q('{"search":"77.77"}'))->>'total','0','a role without Pricing cannot search for a class price');
SELECT ok(history_table(pg_temp.q(),'change')::text !~ 'price_per_lesson','a role without Pricing has no price in the change filter');
SELECT pg_temp.as_user(10);
SELECT ok(history_table(pg_temp.q('{"search":"77.77"}'))->'rows' @>
  '[{"old_value":{"price_per_lesson":66.66},"new_value":{"price_per_lesson":77.77,"class":{"price_per_lesson":77.77}}}]',
  'the owner still sees the class price in the history');
RESET ROLE;
INSERT INTO audit_log (id,tenant_id,actor_id,action,entity_type,entity_id,old_value,new_value,created_at)
SELECT pg_temp.sid(3010+n),pg_temp.sid(1),pg_temp.sid(10),act,'Tenant',pg_temp.sid(1),was::jsonb,became::jsonb,app_now()
FROM (VALUES (1,'holiday_voided',NULL,'{"d":1}'),(2,'holiday_restored','{"d":1}',NULL),(3,'substitute_assigned',NULL,'{"d":1}'),
  (4,'substitute_changed','{"d":1}','{"d":2}'),(5,'substitute_removed','{"d":1}',NULL)) v(n,act,was,became);
SET LOCAL ROLE authenticated;
SELECT is((SELECT string_agg(item->>'value',', ' ORDER BY item->>'value') FROM jsonb_array_elements(history_table(pg_temp.q(),'what')->'rows') item),
  'Changed Class, Changed ParentTenant, Created Tenant, Holiday restored, Holiday voided, Removed Tenant, Substitute assigned, Substitute changed, Substitute removed',
  'the What filter keeps the values an open tab may still hold');
SELECT is((SELECT string_agg(item->>'label',', ' ORDER BY item->>'label') FROM jsonb_array_elements(history_table(pg_temp.q(),'what')->'rows') item),
  'Changed Class, Changed Family, Created Business, Holiday restored, Holiday voided, Removed Business, Substitute assigned, Substitute changed, Substitute removed',
  'and offers the words the screen shows');
SELECT is(jsonb_path_query_array(history_table(pg_temp.q(jsonb_build_object('filters',jsonb_build_object('what',jsonb_build_array(word))))),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(41)),'the What filter takes "'||word||'"')
FROM (VALUES ('Changed Family'),('Changed ParentTenant')) v(word);
SELECT is(jsonb_path_query_array(history_table(pg_temp.q(jsonb_build_object('search',word))),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(41)),'searching "'||word||'" finds the family change')
FROM (VALUES ('Changed Family'),('changed parenttenant')) v(word);
SELECT is(history_table(pg_temp.q(),'',kind)->>'total','1','the Type filter takes "'||kind||'"')
FROM (VALUES ('Family'),('ParentTenant')) v(kind);
SELECT is(jsonb_path_query_array(history_table(pg_temp.q(jsonb_build_object('search',label))),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(3010+n)),'searching "'||label||'" finds that change only')
FROM (VALUES (1,'Holiday voided'),(2,'holiday restored'),(3,'Substitute assigned'),(4,'Substitute changed'),(5,'Substitute removed')) v(n,label);
SELECT is(jsonb_path_query_array(history_table(pg_temp.q('{"filters":{"what":["Holiday voided"]}}')),'$.rows[*].id'),
  jsonb_build_array(pg_temp.sid(3011)),'and the filter picks it out');
SELECT is(history_table(pg_temp.q('{"filters":{"what":["Created Tenant"]}}'))->>'total','1','which "Created Tenant" no longer does');
SELECT pg_temp.as_user(19);
SELECT ok((SELECT count(*)=0 FROM admin_tables.class_changes() WHERE admin_tables.holds_class_price(old_value,new_value))
  AND (SELECT count(*)=1 FROM admin_tables.class_changes()),'class changes read for a role without Pricing hold no price');
RESET ROLE;
SELECT is((SELECT string_agg(stored||'='||admin_tables.entity_label(stored),', ' ORDER BY stored COLLATE "C")
  FROM (SELECT DISTINCT m[1] AS stored FROM pg_proc, regexp_matches(prosrc,'WHEN ''(\w+)'' THEN','g') m WHERE proname='audit_log_tenant_of') kinds),
  'Class=Class, Coach=Coach, ParentTenant=Family, Profile=Profile, Student=Student, Tenant=Business, TenantRole=Role, credit_note=Credit note, lesson_session=Lesson, parent_package=Package, referral=Referral',
  'every kind of thing the history can hold has a name for the screen');
INSERT INTO audit_log (id,tenant_id,actor_id,action,entity_type,entity_id,old_value,new_value,created_at)
VALUES (pg_temp.sid(3020),pg_temp.sid(1),pg_temp.sid(10),'rain_pay_changed','Tenant',pg_temp.sid(1),
  '{"rain_pays_coach":true}','{"rain_pays_coach":false,"effective_from":"2026-09-15"}',app_now());
CREATE FUNCTION pg_temp.rain() RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ',history_table(pg_temp.q('{"search":"rain_pay"}'))->>'total',(history_table(pg_temp.q())::text ~ 'rain_pay'),
    (history_table(pg_temp.q(),'change')::text ~ 'rain_pay'),(SELECT count(*) FROM audit_log WHERE action='rain_pay_changed'),
    history_table(pg_temp.q())->>'scopeTotal')
$$;
GRANT EXECUTE ON FUNCTION pg_temp.rain() TO authenticated;
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(20);
SELECT is(pg_temp.rain(),'1 t t 1 10','Wages View reads a change to rain pay');
SELECT pg_temp.as_user(10);
SELECT is(pg_temp.rain(),'1 t t 1 10','and so does the owner');
SELECT pg_temp.as_user(18);
SELECT is(pg_temp.rain(),'0 f f 0 9','a role without Wages does not, on the page, in its filters or counts, or directly');
RESET ROLE;
INSERT INTO audit_log (id,tenant_id,actor_id,action,entity_type,entity_id,old_value,new_value,created_at) VALUES
 (pg_temp.sid(3031),pg_temp.sid(1),pg_temp.sid(10),'package_refund','parent_package',pg_temp.sid(3030),NULL,'{"amount":311.11}',app_now()),
 (pg_temp.sid(3032),pg_temp.sid(1),pg_temp.sid(10),'package_refund_reversed','parent_package',pg_temp.sid(3030),'{"amount":311.11}',NULL,app_now()),
 (pg_temp.sid(3033),pg_temp.sid(1),pg_temp.sid(10),'package_carried_over','parent_package',pg_temp.sid(3030),NULL,'{"rate_per_lesson":311.11}',app_now()),
 (pg_temp.sid(3034),pg_temp.sid(1),pg_temp.sid(10),'package_child_reassigned','parent_package',pg_temp.sid(3030),'{"student_id":1}','{"student_id":2}',app_now());
CREATE FUNCTION pg_temp.money(n integer) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user(n);
  SELECT concat_ws(' ',history_table(pg_temp.q('{"search":"311.11"}'))->>'total',(history_table(pg_temp.q())::text ~ '311'),
    (history_table(pg_temp.q(),'change')::text ~ 'rate_per_lesson|amount'),(SELECT count(*) FROM audit_log WHERE entity_id=pg_temp.sid(3030)))
$$;
GRANT EXECUTE ON FUNCTION pg_temp.money(integer) TO authenticated;
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.money(n),want,who||': package refunds and prices in the history')
FROM (VALUES (10,'Owner','3 t t 4'),(21,'Packages View','3 t t 4'),(22,'Billing View','3 t t 4'),
  (18,'Operations View','0 f f 1'),(19,'Operations Edit','0 f f 1'),(20,'Wages View','0 f f 1')) v(n,who,want);
SELECT pg_temp.as_user(12);
SELECT pg_temp.denied('Coach');
SELECT pg_temp.as_user(13);
SELECT pg_temp.denied('Parent');
SELECT pg_temp.as_user(16);
SELECT pg_temp.denied('Platform only');
SELECT pg_temp.as_user(17);
SELECT pg_temp.denied('Operations None');
SELECT pg_temp.as_user(10);
SELECT deactivate_admin(pg_temp.sid(18));
SELECT pg_temp.as_user(18);
SELECT pg_temp.denied('Revoked viewer');
SELECT pg_temp.as_user(16);
SELECT suspend_tenant(pg_temp.sid(1));
SELECT pg_temp.as_user(10);
SELECT pg_temp.denied('Suspended tenant owner');
SELECT * FROM finish();
ROLLBACK;
