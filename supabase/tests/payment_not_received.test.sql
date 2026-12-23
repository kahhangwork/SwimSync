BEGIN;
SELECT set_config('swimsync.now', '2026-12-23 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(77);
SELECT is(app_today(), '2026-12-23'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('9a1d0000-0000-0000-0000-0000000000a0', 'tap-lost-a', 'TAP Lost A', 'SWIM-LSA1'),
  ('9a1d0000-0000-0000-0000-0000000000b0', 'tap-lost-b', 'TAP Lost B', 'SWIM-LSB1');
CREATE FUNCTION pg_temp.u(p_n INT) RETURNS UUID AS $$ SELECT ('9a1d0000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.mkuser(p_n INT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', pg_temp.u(p_n), 'authenticated', 'authenticated', 'tap-lost-' || p_n || '@test.local',
    crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', p_meta, app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.as_user(p_n INT) RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text, true) $$ LANGUAGE sql;

SELECT pg_temp.mkuser(1, '{"full_name":"Owner","role":"tenant_admin","tenant_id":"9a1d0000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser(9, '{"full_name":"Other Owner","role":"tenant_admin","tenant_id":"9a1d0000-0000-0000-0000-0000000000b0"}');
SELECT pg_temp.mkuser(8, '{"full_name":"Platform","role":"parent"}');
UPDATE profiles SET role = 'platform_admin' WHERE id = pg_temp.u(8);
SELECT pg_temp.mkuser(11, '{"full_name":"Coach","role":"coach","tenant_id":"9a1d0000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser(n, '{"full_name":"Parent","role":"parent"}') FROM unnest(ARRAY[21, 22]) n;
UPDATE tenants SET owner_profile_id = pg_temp.u(1) WHERE id = '9a1d0000-0000-0000-0000-0000000000a0';
UPDATE tenants SET owner_profile_id = pg_temp.u(9) WHERE id = '9a1d0000-0000-0000-0000-0000000000b0';
SELECT pg_temp.as_user(1);
SELECT create_role(n, jsonb_build_object('operations','edit','profile','edit','admins','none','pricing','none','billing',b,'packages',p,'wages','none','accounting','none'))
  FROM (VALUES ('L Billing', 'edit', 'view'), ('L Packages', 'view', 'edit')) v(n, b, p);
SELECT pg_temp.mkuser(n, jsonb_build_object('full_name', 'Admin ' || n, 'role', 'tenant_admin', 'tenant_id', '9a1d0000-0000-0000-0000-0000000000a0',
  'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = '9a1d0000-0000-0000-0000-0000000000a0' AND name = r)))
  FROM (VALUES (2, 'L Billing'), (3, 'L Packages')) v(n, r);
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, '9a1d0000-0000-0000-0000-0000000000a0' FROM parents WHERE profile_id IN (pg_temp.u(21), pg_temp.u(22));
INSERT INTO class_categories (id, tenant_id, name) VALUES (pg_temp.u(201), '9a1d0000-0000-0000-0000-0000000000a0', 'L Group');
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_months, validity_weeks)
VALUES (pg_temp.u(221), '9a1d0000-0000-0000-0000-0000000000a0', 'Ten Lessons', pg_temp.u(201), 10, 35, 4, 16);
CREATE FUNCTION pg_temp.parent(p_n INT) RETURNS UUID AS $$ SELECT id FROM public.parents WHERE profile_id = pg_temp.u(p_n) $$ LANGUAGE sql STABLE SECURITY DEFINER;
INSERT INTO invoices (id, tenant_id, parent_id, billing_month, gross_amount, net_amount) VALUES
  (pg_temp.u(501), '9a1d0000-0000-0000-0000-0000000000a0', pg_temp.parent(21), '2026-11', 160, 160);

CREATE FUNCTION pg_temp.inv() RETURNS TEXT AS $$
  SELECT concat_ws(' ', i.status, i.net_amount, 'claim ' || to_char(i.paid_claimed_at AT TIME ZONE 'Asia/Singapore', 'DD HH24:MI'), 'lost ' || to_char(i.not_received_at AT TIME ZONE 'Asia/Singapore', 'DD HH24:MI'))
    FROM public.invoices i WHERE id = pg_temp.u(501) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.pkg(p_id UUID) RETURNS TEXT AS $$
  SELECT concat_ws(' ', p.status, p.amount_payable, 'claim ' || to_char(p.paid_claimed_at AT TIME ZONE 'Asia/Singapore', 'DD HH24:MI'), 'lost ' || to_char(p.not_received_at AT TIME ZONE 'Asia/Singapore', 'DD HH24:MI'))
    FROM public.parent_packages p WHERE id = p_id $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE TEMP TABLE kept (k TEXT PRIMARY KEY, id UUID, seen TEXT);
GRANT ALL ON kept TO authenticated;
CREATE FUNCTION pg_temp.seen(p_k TEXT) RETURNS TIMESTAMPTZ AS $$ SELECT seen::timestamptz FROM kept WHERE k = p_k $$ LANGUAGE sql STABLE;
CREATE FUNCTION pg_temp.id(p_k TEXT) RETURNS UUID AS $$ SELECT id FROM kept WHERE k = p_k $$ LANGUAGE sql STABLE;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(2);
SELECT is(pg_temp.inv(), 'outstanding 160.00', 'an unpaid invoice nobody has claimed');
SELECT throws_ok($$ SELECT mark_invoice_not_received(pg_temp.u(501), NULL) $$, 'P0001', 'the parent has not said they paid', 'invoice: refused until the parent says they paid');
SELECT pg_temp.as_user(21);
SELECT lives_ok($$ SELECT claim_invoice_paid(pg_temp.u(501)) $$, 'invoice: the parent says they paid');
RESET ROLE;
UPDATE invoices SET paid_claimed_at = '2026-12-22 09:00:00.123456+08' WHERE id = pg_temp.u(501);
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(2);
INSERT INTO kept SELECT 'inv1', id, to_jsonb(i)->>'paid_claimed_at' FROM invoices i WHERE id = pg_temp.u(501);
SELECT is(pg_temp.inv(), 'outstanding 160.00 claim 22 09:00', 'invoice: the claim shows');

SELECT throws_ok(format('UPDATE invoices SET %s WHERE id = pg_temp.u(501)', c), '23514', 'Payment claims are set by the system, not edited directly.', 'invoice: Billing edit cannot do it directly: ' || c)
  FROM unnest(ARRAY['paid_claimed_at = NULL', 'not_received_at = app_now()']) c;
SELECT lives_ok($$ UPDATE invoices SET reminded_at = app_now() WHERE id = pg_temp.u(501) $$, 'invoice: other direct edits still work');
SELECT pg_temp.as_user(3);
SELECT throws_ok($$ SELECT mark_invoice_not_received(pg_temp.u(501), pg_temp.seen('inv1')) $$, '42501', 'your role cannot change this invoice', 'invoice: Packages edit is not enough');
SELECT pg_temp.as_user(9);
SELECT throws_ok($$ SELECT mark_invoice_not_received(pg_temp.u(501), pg_temp.seen('inv1')) $$, '42501', 'your role cannot change this invoice', 'invoice: another school''s owner is refused');
SELECT pg_temp.as_user(11);
SELECT throws_ok($$ SELECT mark_invoice_not_received(pg_temp.u(501), pg_temp.seen('inv1')) $$, '42501', 'your role cannot change this invoice', 'invoice: a coach is refused');
SELECT pg_temp.as_user(8);
SELECT throws_ok($$ SELECT mark_invoice_not_received(pg_temp.u(501), pg_temp.seen('inv1')) $$, '42501', 'your role cannot change this invoice', 'invoice: the platform admin is refused');
SELECT pg_temp.as_user(21);
SELECT throws_ok($$ SELECT mark_invoice_not_received(pg_temp.u(501), pg_temp.seen('inv1')) $$, '42501', 'your role cannot change this invoice', 'invoice: the parent is refused');
SELECT pg_temp.as_user(2);
SELECT throws_ok($$ SELECT mark_invoice_not_received(pg_temp.u(599), pg_temp.seen('inv1')) $$, '42501', 'your role cannot change this invoice', 'invoice: an unknown one is refused the same way');
SELECT throws_ok($$ SELECT mark_invoice_not_received(pg_temp.u(501), NULL) $$, 'P0001', 'the parent has said they paid again since you opened this. Check your account and try again', 'invoice: a call that names no claim is refused');

SELECT lives_ok($$ SELECT mark_invoice_not_received(pg_temp.u(501), pg_temp.seen('inv1')) $$, 'invoice: Billing edit marks it not received, using the time exactly as the screen read it');
SELECT is(pg_temp.inv(), 'outstanding 160.00 lost 23 10:00', 'invoice: unpaid again, same amount, and it says when');
SELECT throws_ok($$ SELECT mark_invoice_not_received(pg_temp.u(501), pg_temp.seen('inv1')) $$, 'P0001', 'the parent has not said they paid', 'invoice: a second press changes nothing');
SELECT results_eq($$ SELECT claimed_at, recorded_by, recorded_at, parent_package_id FROM payment_not_received WHERE invoice_id = pg_temp.u(501) $$,
  $$ VALUES ('2026-12-22 09:00:00.123456+08'::timestamptz, pg_temp.u(2), '2026-12-23 10:00+08'::timestamptz, NULL::uuid) $$, 'invoice: the record keeps the claim, who and when');
SELECT pg_temp.as_user(21);
SELECT is((SELECT i.not_received_at FROM invoices i), '2026-12-23 10:00+08'::timestamptz, 'invoice: the parent sees it was not received');
SELECT is((SELECT count(*) FROM payment_not_received WHERE tenant_id = '9a1d0000-0000-0000-0000-0000000000a0'), 0::bigint, 'but not who recorded it');

SELECT lives_ok($$ SELECT claim_invoice_paid(pg_temp.u(501)) $$, 'invoice: the parent can press I''ve paid again');
SELECT ok((SELECT paid_claimed_at IS NOT NULL AND not_received_at IS NULL FROM invoices WHERE id = pg_temp.u(501)), 'invoice: which itself sets a new claim and removes "not received"');
RESET ROLE;
UPDATE invoices SET paid_claimed_at = '2026-12-23 11:00+08' WHERE id = pg_temp.u(501);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.inv(), 'outstanding 160.00 claim 23 11:00', 'invoice: a new claim hides the old "not received"');
SELECT pg_temp.as_user(2);
SELECT throws_ok($$ SELECT mark_invoice_not_received(pg_temp.u(501), pg_temp.seen('inv1')) $$, 'P0001', 'the parent has said they paid again since you opened this. Check your account and try again', 'invoice: an old popup cannot clear the newer claim');
SELECT is(pg_temp.inv(), 'outstanding 160.00 claim 23 11:00', 'invoice: the newer claim stands');
SELECT lives_ok($$ SELECT confirm_invoice_paid(pg_temp.u(501)) $$, 'invoice: the payment is confirmed');
SELECT throws_ok($$ SELECT mark_invoice_not_received(pg_temp.u(501), '2026-12-23 11:00+08') $$, 'P0001', 'this invoice is already paid', 'invoice: refused once it is paid');
SELECT is((SELECT count(*) FROM payment_not_received WHERE tenant_id = '9a1d0000-0000-0000-0000-0000000000a0'), 1::bigint, 'invoice: and only the real one is on record');
RESET ROLE;
UPDATE invoices SET status = 'outstanding', paid_at = NULL, paid_claimed_at = NULL WHERE id = pg_temp.u(501);
SELECT is(pg_temp.inv(), 'outstanding 160.00', 'invoice: one reopened later, as voiding a credit note does, does not bring the old "not received" back');
UPDATE invoices SET not_received_at = app_now() WHERE id = pg_temp.u(501);
SET LOCAL ROLE authenticated;
SELECT is((invoice_table('{"search":"","searchField":"student","filters":{},"sort":{"key":"status","dir":"asc"},"offset":0,"limit":50}'::jsonb)#>>'{rows,0,not_received_at}')::timestamptz, app_now(), 'invoice: the admin''s list carries the date');
SELECT lives_ok($$ SELECT confirm_invoice_paid(pg_temp.u(501)) $$, 'invoice: it can be confirmed with no new claim');
RESET ROLE;
SELECT is(pg_temp.inv(), 'paid 160.00', 'invoice: a paid one never shows "not received"');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(21);
SELECT lives_ok($$ INSERT INTO parent_packages (tenant_id, parent_id, product_id, not_received_at) VALUES ('9a1d0000-0000-0000-0000-0000000000a0', pg_temp.parent(21), pg_temp.u(221), '2026-12-01') $$, 'package: a parent buys one in the app');
INSERT INTO kept SELECT 'pkg', id, NULL FROM parent_packages;
SELECT is(pg_temp.pkg(pg_temp.id('pkg')), 'pending 350.00', 'package: it waits for payment, and a "not received" sent with it is ignored');
SELECT pg_temp.as_user(3);
SELECT throws_ok($$ SELECT mark_package_not_received(pg_temp.id('pkg'), NULL) $$, 'P0001', 'the parent has not said they paid', 'package: refused until the parent says they paid');

SELECT pg_temp.as_user(22);
SELECT throws_ok($$ SELECT claim_package_paid(pg_temp.id('pkg')) $$, 'P0001', 'package not found', 'package: another parent cannot say it is paid');
SELECT pg_temp.as_user(1);
SELECT throws_ok($$ SELECT claim_package_paid(pg_temp.id('pkg')) $$, 'P0001', 'package not found', 'package: nor can the owner');
SELECT pg_temp.as_user(21);
SELECT is(claim_package_paid(pg_temp.id('pkg')), '2026-12-23 10:00+08'::timestamptz, 'package: the parent says they paid');
SELECT set_config('swimsync.now', '2026-12-23 10:30+08', true);
SELECT is(claim_package_paid(pg_temp.id('pkg')), '2026-12-23 10:00+08'::timestamptz, 'package: a second press keeps the first time');
SELECT is(pg_temp.pkg(pg_temp.id('pkg')), 'pending 350.00 claim 23 10:00', 'package: it does not start by itself');
UPDATE kept SET seen = (SELECT to_jsonb(p)->>'paid_claimed_at' FROM parent_packages p) WHERE k = 'pkg';
SELECT throws_ok($$ UPDATE parent_packages SET paid_claimed_at = NULL $$, '23514', 'Offer and payment-claim fields are set by the system, not edited directly.', 'package: a parent cannot take the claim off directly');

SELECT pg_temp.as_user(2);
SELECT throws_ok($$ SELECT mark_package_not_received(pg_temp.id('pkg'), pg_temp.seen('pkg')) $$, '42501', 'your role cannot change this package', 'package: Billing edit is not enough');
SELECT pg_temp.as_user(9);
SELECT throws_ok($$ SELECT mark_package_not_received(pg_temp.id('pkg'), pg_temp.seen('pkg')) $$, '42501', 'your role cannot change this package', 'package: another school''s owner is refused');
SELECT pg_temp.as_user(11);
SELECT throws_ok($$ SELECT mark_package_not_received(pg_temp.id('pkg'), pg_temp.seen('pkg')) $$, '42501', 'your role cannot change this package', 'package: a coach is refused');
SELECT pg_temp.as_user(8);
SELECT throws_ok($$ SELECT mark_package_not_received(pg_temp.id('pkg'), pg_temp.seen('pkg')) $$, '42501', 'your role cannot change this package', 'package: the platform admin is refused');
SELECT pg_temp.as_user(21);
SELECT throws_ok($$ SELECT mark_package_not_received(pg_temp.id('pkg'), pg_temp.seen('pkg')) $$, '42501', 'your role cannot change this package', 'package: the parent is refused');
SELECT pg_temp.as_user(3);
SELECT throws_ok($$ SELECT mark_package_not_received(pg_temp.id('pkg'), NULL) $$, 'P0001', 'the parent has said they paid again since you opened this. Check your account and try again', 'package: a call that names no claim is refused');
SELECT lives_ok($$ SELECT mark_package_not_received(pg_temp.id('pkg'), pg_temp.seen('pkg')) $$, 'package: Packages edit marks it not received');
SELECT is(pg_temp.pkg(pg_temp.id('pkg')), 'pending 350.00 lost 23 10:30', 'package: still waiting, same amount, and it says when');
SELECT is((package_purchase_table('{"search":"","searchField":"all","filters":{},"sort":{"key":"parent_name","dir":"asc"},"offset":0,"limit":50}'::jsonb, 'pending')#>>'{rows,0,not_received_at}')::timestamptz, app_now(), 'package: the admin''s list carries the date');
SELECT results_eq($$ SELECT claimed_at, recorded_by, invoice_id FROM payment_not_received WHERE parent_package_id = pg_temp.id('pkg') $$,
  $$ VALUES ('2026-12-23 10:00+08'::timestamptz, pg_temp.u(3), NULL::uuid) $$, 'package: the record keeps the claim and who');
SELECT is((SELECT count(*) FROM payment_not_received WHERE tenant_id = '9a1d0000-0000-0000-0000-0000000000a0'), 2::bigint, 'an admin who views Billing and Packages reads both records');
SELECT pg_temp.as_user(9);
SELECT is((SELECT count(*) FROM payment_not_received WHERE tenant_id = '9a1d0000-0000-0000-0000-0000000000a0'), 0::bigint, 'another school''s owner reads none');
SELECT pg_temp.as_user(11);
SELECT is((SELECT count(*) FROM payment_not_received WHERE tenant_id = '9a1d0000-0000-0000-0000-0000000000a0'), 0::bigint, 'nor does a coach');

SELECT pg_temp.as_user(21);
SELECT is((SELECT p.not_received_at FROM parent_packages p), '2026-12-23 10:30+08'::timestamptz, 'package: the parent sees it was not received');
SELECT throws_ok($$ UPDATE parent_packages SET not_received_at = NULL $$, '23514', 'Offer and payment-claim fields are set by the system, not edited directly.', 'package: and cannot remove that');
SELECT set_config('swimsync.now', '2026-12-23 11:00+08', true);
SELECT is(claim_package_paid(pg_temp.id('pkg')), '2026-12-23 11:00+08'::timestamptz, 'package: the parent can press I''ve paid again');
SELECT is(pg_temp.pkg(pg_temp.id('pkg')), 'pending 350.00 claim 23 11:00', 'package: a new claim hides the old "not received"');
SELECT pg_temp.as_user(3);
SELECT throws_ok($$ SELECT mark_package_not_received(pg_temp.id('pkg'), pg_temp.seen('pkg')) $$, 'P0001', 'the parent has said they paid again since you opened this. Check your account and try again', 'package: an old popup cannot clear the newer claim');
SELECT is(pg_temp.pkg(pg_temp.id('pkg')), 'pending 350.00 claim 23 11:00', 'package: the newer claim stands');
SELECT lives_ok($$ UPDATE parent_packages SET status = 'active' WHERE id = pg_temp.id('pkg') $$, 'package: the payment is confirmed');
SELECT throws_ok($$ SELECT mark_package_not_received(pg_temp.id('pkg'), '2026-12-23 11:00+08') $$, 'P0001', 'this package is no longer waiting for payment', 'package: refused once it has started');
SELECT pg_temp.as_user(21);
SELECT throws_ok($$ SELECT claim_package_paid(pg_temp.id('pkg')) $$, 'P0001', 'this package is no longer waiting for payment', 'package: nor can the parent claim it again');

RESET ROLE;
UPDATE tenants SET referral_enabled = TRUE, referral_discount_type = 'amount', referral_discount_value = 20 WHERE id = '9a1d0000-0000-0000-0000-0000000000a0';
INSERT INTO referral_rewards (tenant_id, parent_id, kind, granted_by, grant_reason, expires_at)
VALUES ('9a1d0000-0000-0000-0000-0000000000a0', pg_temp.parent(22), 'manual', pg_temp.u(1), 'test', '2026-12-24 00:00+08');
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(3);
INSERT INTO kept SELECT 'offer', create_package_offer(pg_temp.parent(22), pg_temp.u(221), '2026-12-23'), NULL;
SELECT is(pg_temp.pkg(pg_temp.id('offer')), 'pending 330.00', 'offer: S$20 off from a referral');
SELECT pg_temp.as_user(22);
SELECT claim_package_paid(pg_temp.id('offer'));
SELECT pg_temp.as_user(3);
INSERT INTO kept SELECT 'offer2', create_package_offer(pg_temp.parent(22), pg_temp.u(221), '2026-12-23'), NULL;
SELECT throws_ok($$ SELECT mark_package_not_received(pg_temp.id('offer'), app_now()) $$, 'P0001', 'another package is also waiting for this family to pay. Decline one of the two first, so they cannot pay twice', 'offer: refused while a second one is open');
UPDATE parent_packages SET status = 'cancelled' WHERE id = pg_temp.id('offer2');
SELECT lives_ok($$ SELECT mark_package_not_received(pg_temp.id('offer'), app_now()) $$, 'offer: allowed once the second one is declined');
SELECT set_config('swimsync.now', '2026-12-26 10:00+08', true);
UPDATE parent_packages SET status = 'active' WHERE id = pg_temp.id('offer');
SELECT is(pg_temp.pkg(pg_temp.id('offer')), 'active 330.00', 'offer: found and confirmed after the referral ran out, the price is still the one they paid');
SELECT set_config('swimsync.now', '2026-12-23 11:00+08', true);
SELECT pg_temp.as_user(21);
INSERT INTO parent_packages (tenant_id, parent_id, product_id) VALUES ('9a1d0000-0000-0000-0000-0000000000a0', pg_temp.parent(21), pg_temp.u(221));
INSERT INTO kept SELECT 'pkg2', id, NULL FROM parent_packages WHERE status = 'pending';
SELECT claim_package_paid(pg_temp.id('pkg2'));
SELECT pg_temp.as_user(3);
SELECT mark_package_not_received(pg_temp.id('pkg2'), app_now());
UPDATE parent_packages SET status = 'active' WHERE id = pg_temp.id('pkg2');
SELECT is(pg_temp.pkg(pg_temp.id('pkg2')), 'active 350.00', 'package: one confirmed after "not received" never shows it again');
SELECT pg_temp.as_user(21);
RESET ROLE;
UPDATE tenants SET suspended_at = app_now() WHERE id = '9a1d0000-0000-0000-0000-0000000000a0';
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT claim_package_paid(pg_temp.id('pkg2')) $$, 'P0001', 'this business is currently suspended', 'package: a suspended school takes no claims');
SELECT set_config('request.jwt.claims', '', true);
SELECT throws_ok($$ SELECT claim_package_paid(pg_temp.id('pkg2')) $$, 'P0001', 'not authenticated', 'package: a claim with no user is refused');
SELECT throws_ok(format('SELECT %s(pg_temp.u(501), NULL)', f), 'P0001', 'not authenticated', f || ' with no user is refused') FROM unnest(ARRAY['mark_invoice_not_received', 'mark_package_not_received']) f;
RESET ROLE;

SELECT throws_ok($$ INSERT INTO payment_not_received (tenant_id, claimed_at, recorded_by, recorded_at) VALUES ('9a1d0000-0000-0000-0000-0000000000a0', app_now(), pg_temp.u(1), app_now()) $$, '23514', 'new row for relation "payment_not_received" violates check constraint "payment_not_received_one_bill"', 'a record is always about one bill');
SELECT ok(NOT has_function_privilege('anon', f, 'EXECUTE') AND NOT has_function_privilege('service_role', f, 'EXECUTE'), f || ' is for signed-in users only')
  FROM unnest(ARRAY['public.mark_invoice_not_received(uuid,timestamptz)', 'public.mark_package_not_received(uuid,timestamptz)', 'public.claim_package_paid(uuid)']) f;

SELECT * FROM finish();
ROLLBACK;
