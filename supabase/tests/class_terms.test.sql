
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(25);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('88888888-0000-0000-0000-000000000002','terms','Terms Swim','SWIM-TERM');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','79000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','terms-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Terms Admin","role":"tenant_admin","tenant_id":"88888888-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','79000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','terms-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Terms Coach","role":"coach","tenant_id":"88888888-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','79000000-0000-0000-0000-000000000003',
   'authenticated','authenticated','terms-coach-b@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Terms Coach B","role":"coach","tenant_id":"88888888-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', '');

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('88888888-0000-0000-0000-000000000003','other','Other Swim','SWIM-OTHR');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','79000000-0000-0000-0000-000000000004',
   'authenticated','authenticated','other-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Other Coach","role":"coach","tenant_id":"88888888-0000-0000-0000-000000000003"}', app_now(), app_now(), '', '', '', '');

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM class_categories c
    WHERE c.tenant_id = t.id AND lower(trim(c.name)) = 'default group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, tenant_id, category_id)
SELECT '67000000-0000-0000-0000-000000000001', c.id, 'Terms Test', 'monday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 30, '88888888-0000-0000-0000-000000000002',
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id
           AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id='79000000-0000-0000-0000-000000000002';

CREATE FUNCTION pg_temp.rate_on(p_class uuid, p_date date) RETURNS TABLE (price_per_lesson numeric)
LANGUAGE sql SECURITY DEFINER AS $$ SELECT r.price_per_lesson FROM public.class_rate_on(p_class, p_date) r $$;
GRANT EXECUTE ON FUNCTION pg_temp.rate_on(uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION set_class_terms(uuid, text, day_of_week, time, time, text, numeric, uuid, date, boolean, text, uuid) TO authenticated;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000001','Renamed','monday',
       '10:00','11:00','Pool', 30,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000002')) $$,
  'a class can be renamed through the RPC'
);
SELECT is(
  (SELECT COUNT(*)::INT FROM class_rates WHERE class_id='67000000-0000-0000-0000-000000000001'),
  1,
  'a rename inserts NO dated row — only the seeded one exists'
);
SELECT is((SELECT title FROM classes WHERE id='67000000-0000-0000-0000-000000000001'),
          'Renamed', 'and the rename actually landed');

SELECT lives_ok(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000001','Renamed','monday',
       '10:00','11:00','Pool', 45,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000002'),
       NULL, TRUE) $$,
  'a price typo can be corrected in place'
);
SELECT is(
  (SELECT COUNT(*)::INT FROM class_rates WHERE class_id='67000000-0000-0000-0000-000000000001'),
  1,
  'CORRECT rewrites the existing row rather than adding a period'
);
SELECT is(
  (SELECT price_per_lesson FROM pg_temp.rate_on('67000000-0000-0000-0000-000000000001', DATE '2020-01-01')),
  45.00,
  'and the correction reaches history too — there was never a $30 period'
);

SELECT lives_ok(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000001','Renamed','monday',
       '10:00','11:00','Pool', 60,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000002'),
       today_sg(), FALSE) $$,
  'a genuine price rise can be dated from today'
);
SELECT is(
  (SELECT COUNT(*)::INT FROM class_rates WHERE class_id='67000000-0000-0000-0000-000000000001'),
  2,
  'CHANGE adds a second period'
);
SELECT is(
  (SELECT price_per_lesson FROM pg_temp.rate_on('67000000-0000-0000-0000-000000000001', DATE '2020-01-01')),
  45.00,
  'CHANGE leaves earlier lessons on the OLD price — the whole point'
);
SELECT is(
  (SELECT price_per_lesson FROM pg_temp.rate_on('67000000-0000-0000-0000-000000000001', today_sg())),
  60.00,
  'and today onward is on the new one'
);

SELECT throws_ok(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000001','Renamed','monday',
       '10:00','11:00','Pool', 99,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000002'),
       today_sg() + 30, FALSE) $$,
  NULL, NULL,
  'terms cannot be dated into the future (the display sync only tracks today)'
);

SELECT throws_ok(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000001','Renamed','monday',
       '10:00','11:00','Pool', -5,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000002')) $$,
  NULL, NULL,
  'a negative price is refused'
);

SELECT throws_ok(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000001','Renamed','monday',
       '10:00','11:00','Pool', 60,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000004')) $$,
  NULL, NULL,
  'a coach from ANOTHER business cannot be assigned the class'
);


SELECT lives_ok(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000001','Renamed','monday',
       '10:00','11:00','Pool', 30,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000002'),
       today_sg(), FALSE) $$,
  'terms may start TODAY in Singapore — the guard must not read a UTC date'
);

SELECT throws_ok(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000001','Renamed','monday',
       '10:00','11:00','Pool', 30,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000002'),
       today_sg() + 1, FALSE) $$,
  NULL, NULL,
  'tomorrow is still refused — the fix moves the boundary, it does not remove it'
);

SELECT is(
  (SELECT string_agg(p.proname, ', ' ORDER BY p.proname)
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND (p.prosrc ~ 'CURRENT[_]DATE' OR p.prosrc ~ 'now\(\)::date')
      AND NOT EXISTS (SELECT 1 FROM pg_depend d
                       WHERE d.objid = p.oid AND d.deptype = 'e')),
  NULL,
  'NO function in public derives a date from the session time zone — use today_sg()'
);


RESET ROLE;
INSERT INTO billing_periods (tenant_id, billing_month, invoices_issued)
VALUES ('88888888-0000-0000-0000-000000000002', to_char(today_sg(),'YYYY-MM'), 1);
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000001','Renamed','monday',
       '10:00','11:00','Pool', 75,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000002'),
       today_sg(), FALSE) $$,
  NULL, NULL,
  'terms cannot be repriced into a month that has already been invoiced and sealed'
);

RESET ROLE;
DELETE FROM billing_periods WHERE tenant_id = '88888888-0000-0000-0000-000000000002';
INSERT INTO billing_periods (tenant_id, billing_month, invoices_issued)
VALUES ('88888888-0000-0000-0000-000000000002', '2026-08', 1);
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, tenant_id, category_id)
SELECT '67000000-0000-0000-0000-000000000002', c.id, 'Sealed Test', 'tuesday',
       '10:00','11:00',
       (SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'),
       40, '88888888-0000-0000-0000-000000000002',
       (SELECT cc.id FROM class_categories cc WHERE cc.tenant_id = c.tenant_id AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id='79000000-0000-0000-0000-000000000002';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT throws_like(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000002','Sealed Test','tuesday',
       '10:00','11:00','Pool', 50,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000002'),
       NULL, TRUE) $$,
  '%since the class was created%"A change from today"%',
  'a correction whose row covers a SEALED month is refused, pointing to Change from today'
);
SELECT is(
  (SELECT price_per_lesson FROM pg_temp.rate_on('67000000-0000-0000-0000-000000000002', DATE '2026-08-01')),
  40.00,
  'the sealed month keeps the price it was billed at'
);
SELECT lives_ok(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000002','Sealed Test','tuesday',
       '10:00','11:00','Pool', 50,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000002'),
       today_sg(), FALSE) $$,
  'a change from today is still allowed beside a sealed earlier month'
);
SELECT lives_ok(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000002','Sealed Test','tuesday',
       '10:00','11:00','Pool', 55,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000002'),
       NULL, TRUE) $$,
  'a correction of a row that started after the last sealed month still works'
);
SELECT results_eq(
  $$ SELECT effective_from, price_per_lesson FROM class_rates
      WHERE class_id = '67000000-0000-0000-0000-000000000002' ORDER BY effective_from $$,
  $$ VALUES ((SELECT MIN(effective_from) FROM class_rates WHERE class_id = '67000000-0000-0000-0000-000000000002'), 40.00::numeric),
            (today_sg(), 55.00::numeric) $$,
  'the typo fix rewrote only today''s row; the billed row is still $40'
);

RESET ROLE;
DELETE FROM billing_periods WHERE tenant_id = '88888888-0000-0000-0000-000000000002';
INSERT INTO coach_payouts (tenant_id, coach_id, period_month, status)
SELECT '88888888-0000-0000-0000-000000000002', c.id, '2026-08', 'paid'
  FROM coaches c WHERE c.profile_id='79000000-0000-0000-0000-000000000002';
UPDATE class_rates SET price_per_lesson = 40
 WHERE class_id = '67000000-0000-0000-0000-000000000002';
DELETE FROM class_rates
 WHERE class_id = '67000000-0000-0000-0000-000000000002' AND effective_from = today_sg();
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT throws_like(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000002','Sealed Test','tuesday',
       '10:00','11:00','Pool', 50,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000002'),
       NULL, TRUE) $$,
  '%"A change from today"%',
  'a correction whose row covers a PAID coach-payout month is refused too'
);
RESET ROLE;
DELETE FROM coach_payouts WHERE tenant_id = '88888888-0000-0000-0000-000000000002';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT lives_ok(
  $$ SELECT set_class_terms('67000000-0000-0000-0000-000000000002','Sealed Test','tuesday',
       '10:00','11:00','Pool', 50,
       (SELECT id FROM coaches WHERE profile_id='79000000-0000-0000-0000-000000000002'),
       NULL, TRUE) $$,
  'with no sealed or paid month, an early row can still be corrected'
);


SELECT * FROM finish();
ROLLBACK;
