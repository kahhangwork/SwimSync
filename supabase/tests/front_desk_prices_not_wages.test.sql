BEGIN;
SELECT set_config('swimsync.now', '2026-12-20 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(18);
SELECT is(app_today(), '2026-12-20'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES ('fd100000-0000-0000-0000-0000000000a0', 'tap-desk', 'TAP Desk', 'SWIM-DSK1');
CREATE FUNCTION pg_temp.mkuser(p_id UUID, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', 'tap-desk-' || p_id || '@test.local',
    crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', p_meta, app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;
SELECT pg_temp.mkuser('fd110000-0000-0000-0000-000000000009', '{"full_name":"Desk Owner","role":"tenant_admin","tenant_id":"fd100000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser('fd110000-0000-0000-0000-000000000001', '{"full_name":"Desk Coach","role":"coach","tenant_id":"fd100000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser('fd110000-0000-0000-0000-000000000002', jsonb_build_object('full_name', 'Desk', 'role', 'tenant_admin',
  'tenant_id', 'fd100000-0000-0000-0000-0000000000a0', 'admin_role_id',
  (SELECT id FROM tenant_roles WHERE tenant_id = 'fd100000-0000-0000-0000-0000000000a0' AND standard_key = 'front_desk')));

INSERT INTO class_categories (tenant_id, name) VALUES ('fd100000-0000-0000-0000-0000000000a0', 'Desk Group');
INSERT INTO locations (tenant_id, name) VALUES ('fd100000-0000-0000-0000-0000000000a0', 'Desk Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'fd120000-0000-0000-0000-000000000001', c.id, 'Desk Class', 'saturday', '10:00', '11:00',
       (SELECT id FROM locations WHERE name = 'Desk Pool'), 30, (SELECT id FROM class_categories WHERE name = 'Desk Group')
  FROM coaches c WHERE c.profile_id = 'fd110000-0000-0000-0000-000000000001';
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
SELECT id, 77.77, 60, '2020-01-01', 'main' FROM coaches WHERE profile_id = 'fd110000-0000-0000-0000-000000000001';
INSERT INTO class_rate_overrides (class_id, flat_amount, effective_from) VALUES ('fd120000-0000-0000-0000-000000000001', 66.66, '2020-01-01');
INSERT INTO coach_payouts (tenant_id, coach_id, period_month, status, gross_amount)
SELECT tenant_id, id, '2026-11', 'paid', 88.88 FROM coaches WHERE profile_id = 'fd110000-0000-0000-0000-000000000001';
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES ('fd130000-0000-0000-0000-000000000001', 'fd120000-0000-0000-0000-000000000001', '2026-11-07');
INSERT INTO coach_payout_items (payout_id, lesson_session_id, class_title, session_date, basis, minutes, amount)
SELECT id, 'fd130000-0000-0000-0000-000000000001', 'Desk Class', '2026-11-07', 'class', 60, 88.88
  FROM coach_payouts WHERE tenant_id = 'fd100000-0000-0000-0000-0000000000a0';
SELECT set_config('tap.coach', (SELECT id::text FROM coaches WHERE profile_id = 'fd110000-0000-0000-0000-000000000001'), true);

SELECT is((SELECT string_agg(area || ' ' || level, ', ' ORDER BY area) FROM tenant_role_permissions
            WHERE role_id = (SELECT id FROM tenant_roles WHERE tenant_id = 'fd100000-0000-0000-0000-0000000000a0' AND standard_key = 'front_desk')
              AND level <> 'none'),
  'operations edit, pricing view', 'a new school''s Front desk runs classes and sees prices, and nothing else');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"fd110000-0000-0000-0000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT owner_profile_id FROM tenants WHERE id = 'fd100000-0000-0000-0000-0000000000a0'), 'fd110000-0000-0000-0000-000000000009'::uuid,
  'fixture: the Front desk user is not the owner');
SELECT is((class_table('{"search":"","searchField":"all","filters":{},"sort":{"key":"title","dir":"asc"},"offset":0,"limit":50}'::jsonb)#>>'{rows,0,price_per_lesson}')::numeric,
  30.00, 'Front desk sees what a class costs');
SELECT throws_ok($$ SELECT set_class_price('fd120000-0000-0000-0000-000000000001', 40, '2026-12-20', 30) $$, '42501',
  'your role cannot set this class''s price', 'but cannot change it');
SELECT is((SELECT count(*)::int FROM coach_rates), 0, 'Front desk reads no pay rate');
SELECT is((SELECT count(*)::int FROM class_rate_overrides), 0, 'no flat pay for a class');
SELECT throws_ok($$ INSERT INTO class_rate_overrides (class_id, flat_amount, effective_from)
  VALUES ('fd120000-0000-0000-0000-000000000001', 99, '2026-12-01') $$, '42501',
  'new row violates row-level security policy for table "class_rate_overrides"', 'nor writes one');
SELECT is((SELECT count(*)::int FROM coach_payouts), 0, 'no payout');
SELECT is((SELECT count(*)::int FROM coach_payout_items), 0, 'and no payout line');
SELECT throws_ok($$ SELECT * FROM coach_rate_on(current_setting('tap.coach')::uuid, '2026-12-20', 'main') $$, '42501',
  'permission denied for function coach_rate_on', 'nor asks for a rate directly');
SELECT throws_ok($$ SELECT * FROM session_pay_amount('fd130000-0000-0000-0000-000000000001') $$, '42501',
  'permission denied for function session_pay_amount', 'nor what one lesson pays');
SELECT throws_ok($$ SELECT * FROM session_pay_amount('fd130000-0000-0000-0000-000000000001', current_setting('tap.coach')::uuid) $$, '42501',
  'permission denied for function session_pay_amount', 'nor what it pays one coach');
SELECT throws_ok($$ SELECT session_carried_for_coach('fd100000-0000-0000-0000-0000000000a0', current_setting('tap.coach')::uuid,
  'fd130000-0000-0000-0000-000000000001', NULL) $$, '42501',
  'permission denied for function session_carried_for_coach', 'nor what a coach was already paid for it');
SELECT throws_ok($$ SELECT * FROM generate_coach_payouts('fd100000-0000-0000-0000-0000000000a0', '2026-12') $$, 'P0001',
  'not permitted to run payroll for this business', 'nor runs payroll');
SELECT throws_ok($$ SELECT set_rain_pay('fd100000-0000-0000-0000-0000000000a0', TRUE, '2026-12-20', FALSE) $$, '42501',
  'your role cannot change pay for rain', 'nor changes pay for rain');
RESET ROLE;
SELECT is((SELECT COALESCE(string_agg(p.polrelid::regclass || '.' || p.polname, ', ' ORDER BY p.polname), '') FROM pg_policy p
            WHERE p.polrelid IN ('coach_rates'::regclass, 'coach_payouts'::regclass, 'coach_payout_items'::regclass,
                                 'session_pay_overrides'::regclass, 'class_rate_overrides'::regclass,
                                 'rain_pay_settings'::regclass)
              AND pg_get_expr(p.polqual, p.polrelid) !~ '''wages''::admin_area'),
  '', 'every rule on a pay table asks for Wages');

SELECT is((SELECT COALESCE(string_agg(DISTINCT p.proname, ', ' ORDER BY p.proname), '') FROM pg_proc p
            WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
              AND p.prosrc ~ '\m(coach_rates|coach_payouts|coach_payout_items|session_pay_overrides|class_rate_overrides|coach_rate_on|session_pay_amount|session_carried_for_coach)\M'
              AND has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  'accounting_summary, assign_class_shadow, disable_coach, end_class_shadow, generate_coach_payouts, mark_payout_paid, platform_tenant_overview, restore_day_holiday, session_pays_coach, set_class_coach, set_class_length, set_class_terms, set_rain_pay',
  'every signed-in function that touches coach pay is on this list — before adding one, prove it refuses a role without Wages');

SELECT * FROM finish();
ROLLBACK;
