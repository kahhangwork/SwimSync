
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(16);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('5d100000-0000-0000-0000-000000000001','left-a','LEFT A','SWIM-LFTA');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id::uuid, 'authenticated','authenticated', v.email,
       crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', v.meta::jsonb, app_now(), app_now(), '', '', '', ''
  FROM (VALUES
   ('5d200000-0000-0000-0000-0000000000a1','left-admin@test.local','{"full_name":"LEFT Admin","role":"tenant_admin","tenant_id":"5d100000-0000-0000-0000-000000000001"}'),
   ('5d200000-0000-0000-0000-0000000000d1','left-parent@test.local','{"full_name":"LEFT Parent","role":"parent","phone":"91230009"}')) v(id, email, meta);
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, '5d100000-0000-0000-0000-000000000001' FROM parents WHERE profile_id = '5d200000-0000-0000-0000-0000000000d1';
INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson, validity_months, validity_weeks, is_active)
SELECT ('5d600000-0000-0000-0000-00000000000' || n)::uuid, '5d100000-0000-0000-0000-000000000001', 'LEFT pack ' || n, 8, 40, 12, 4, true
  FROM generate_series(1, 4) n;

CREATE FUNCTION pg_temp.fam() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT id FROM public.parents WHERE profile_id = '5d200000-0000-0000-0000-0000000000d1' $$;
CREATE FUNCTION pg_temp.order_pack(n int) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.parent_packages (parent_id, product_id) VALUES (pg_temp.fam(), ('5d600000-0000-0000-0000-00000000000' || n)::uuid);
  RETURN 'ordered';
EXCEPTION WHEN check_violation THEN RETURN SQLERRM;
END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated, service_role;

SET LOCAL ROLE service_role;
SELECT is(pg_temp.order_pack(2), 'ordered', 'the backend''s own sales are not held back');
RESET ROLE;
DELETE FROM parent_packages WHERE parent_id = pg_temp.fam();

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"5d200000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT is(pg_temp.order_pack(1), 'ordered', 'a family at the school can order');
SET LOCAL "request.jwt.claims" TO '{"sub":"5d200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT lives_ok($$ SELECT set_parent_tenant_active(pg_temp.fam(), '5d100000-0000-0000-0000-000000000001', false) $$, 'the school marks the family as left');

SET LOCAL "request.jwt.claims" TO '{"sub":"5d200000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT is(pg_temp.order_pack(2), 'You''re no longer with this school, so you can''t order its packages. Contact the school if that''s wrong.',
  'a family that left cannot order, and is told why');
SELECT is((SELECT count(*)::int FROM parent_packages WHERE parent_id = pg_temp.fam()), 1, 'they still see the order they made before');
SELECT is((SELECT count(*)::int FROM package_products WHERE id = '5d600000-0000-0000-0000-000000000001'), 1, 'and can still read what it was for');
SELECT lives_ok($$ SELECT claim_package_paid((SELECT id FROM parent_packages WHERE parent_id = pg_temp.fam())) $$, 'they can still say they paid for it');
SELECT is((SELECT paid_claimed_at IS NOT NULL FROM parent_packages WHERE parent_id = pg_temp.fam()), true, 'and that is saved');
UPDATE parent_packages SET status = 'cancelled' WHERE parent_id = pg_temp.fam() AND status = 'pending';
SELECT is((SELECT status::text FROM parent_packages WHERE parent_id = pg_temp.fam()), 'cancelled', 'they can still cancel it');
SELECT throws_ok($$ UPDATE parent_packages SET status = 'pending' WHERE parent_id = pg_temp.fam() $$, '23514', 'Illegal package status change (cancelled -> pending).', 'but cannot bring it back that way');

SET LOCAL "request.jwt.claims" TO '{"sub":"5d200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT is(pg_temp.order_pack(3), 'ordered', 'the school can record a sale to them all the same');
SELECT lives_ok($$ SELECT create_package_offer(pg_temp.fam(), '5d600000-0000-0000-0000-000000000001', app_today()) $$, 'and send them an offer');

SET LOCAL "request.jwt.claims" TO '{"sub":"5d200000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT is(pg_temp.order_pack(4) LIKE 'You''re no longer with this school%', true, 'they still cannot order after that');
SELECT lives_ok($$ SELECT * FROM join_tenant_by_code('SWIM-LFTA') $$, 'they rejoin with the code');
SELECT is(pg_temp.order_pack(4), 'ordered', 'and can order again');

SELECT * FROM finish();
ROLLBACK;
