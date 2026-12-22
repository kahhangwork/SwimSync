
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('c9800000-0000-0000-0000-000000000001','overview-tag','OV Swim','SWIM-OVTG')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
 ('00000000-0000-0000-0000-000000000000','c9800000-0000-0000-0000-0000000000a1',
  'authenticated','authenticated','overview-owner@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"OV Owner","role":"tenant_admin","is_coach":false,"tenant_id":"c9800000-0000-0000-0000-000000000001"}',
  app_now(), app_now(), '','','',''),
 ('00000000-0000-0000-0000-000000000000','c9800000-0000-0000-0000-0000000000a2',
  'authenticated','authenticated','overview-billing@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"OV Billing","role":"tenant_admin","is_coach":false,"tenant_id":"c9800000-0000-0000-0000-000000000001"}',
  app_now(), app_now(), '','','',''),
 ('00000000-0000-0000-0000-000000000000','c9800000-0000-0000-0000-0000000000f1',
  'authenticated','authenticated','overview-ash@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"OV Ash","role":"parent"}',
  app_now(), app_now(), '','','',''),
 ('00000000-0000-0000-0000-000000000000','c9800000-0000-0000-0000-0000000000f2',
  'authenticated','authenticated','overview-birch@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"OV Birch","role":"parent"}',
  app_now(), app_now(), '','','',''),
 ('00000000-0000-0000-0000-000000000000','c9800000-0000-0000-0000-0000000000f3',
  'authenticated','authenticated','overview-cedar@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"OV Cedar","role":"parent"}',
  app_now(), app_now(), '','','','')
ON CONFLICT (id) DO NOTHING;

UPDATE tenants SET owner_profile_id = 'c9800000-0000-0000-0000-0000000000a1', package_counter = 0 WHERE id = 'c9800000-0000-0000-0000-000000000001';

INSERT INTO tenant_roles (id, tenant_id, name) VALUES ('c9800000-0000-0000-0000-0000000000e1','c9800000-0000-0000-0000-000000000001','OV Billing only')
ON CONFLICT (id) DO NOTHING;
INSERT INTO tenant_role_permissions (role_id, area, level)
SELECT 'c9800000-0000-0000-0000-0000000000e1', v.area::admin_area, v.level::admin_level
FROM (VALUES ('operations','view'),('billing','edit'),('profile','none'),('admins','none'),
             ('pricing','none'),('packages','none'),('wages','none'),('accounting','none')) AS v(area, level)
ON CONFLICT (role_id, area) DO UPDATE SET level = EXCLUDED.level;
UPDATE profiles SET admin_role_id = 'c9800000-0000-0000-0000-0000000000e1' WHERE id = 'c9800000-0000-0000-0000-0000000000a2';

DELETE FROM parent_packages      WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
DELETE FROM student_payment_tags WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
DELETE FROM billing_periods      WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';
DELETE FROM audit_log            WHERE tenant_id = 'c9800000-0000-0000-0000-000000000001';

INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks)
VALUES ('c9800000-0000-0000-0000-000000000021','c9800000-0000-0000-0000-000000000001','OV 10 Any',NULL,10,30.00,12)
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active) VALUES
  ('c9800000-0000-0000-0000-0000000000d1','OV Amy','c9800000-0000-0000-0000-000000000001','unassigned',TRUE),
  ('c9800000-0000-0000-0000-0000000000d2','OV Ben','c9800000-0000-0000-0000-000000000001','unassigned',TRUE),
  ('c9800000-0000-0000-0000-0000000000d3','OV Bea','c9800000-0000-0000-0000-000000000001','unassigned',TRUE),
  ('c9800000-0000-0000-0000-0000000000d4','OV Cal','c9800000-0000-0000-0000-000000000001','unassigned',TRUE)
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  t  CONSTANT uuid := 'c9800000-0000-0000-0000-000000000001';
  m1 CONSTANT text := to_char(app_today() - interval '1 month', 'YYYY-MM');
  m2 CONSTANT text := to_char(app_today() - interval '2 months', 'YYYY-MM');
  v_a uuid; v_b uuid; v_c uuid; seen text;
BEGIN
  SELECT id INTO v_a FROM parents WHERE profile_id = 'c9800000-0000-0000-0000-0000000000f1';
  SELECT id INTO v_b FROM parents WHERE profile_id = 'c9800000-0000-0000-0000-0000000000f2';
  SELECT id INTO v_c FROM parents WHERE profile_id = 'c9800000-0000-0000-0000-0000000000f3';

  INSERT INTO parent_tenants (parent_id, tenant_id) VALUES (v_a, t), (v_b, t), (v_c, t)
  ON CONFLICT (parent_id, tenant_id) DO UPDATE SET is_active = TRUE;
  INSERT INTO parent_students (parent_id, student_id)
  SELECT v.p, v.s FROM (VALUES (v_a, 'c9800000-0000-0000-0000-0000000000d1'::uuid), (v_b, 'c9800000-0000-0000-0000-0000000000d2'::uuid),
                               (v_b, 'c9800000-0000-0000-0000-0000000000d3'::uuid), (v_c, 'c9800000-0000-0000-0000-0000000000d4'::uuid)) AS v(p, s)
   WHERE NOT EXISTS (SELECT 1 FROM parent_students ps WHERE ps.student_id = v.s);

  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, requested_at, confirmed_at, start_date)
  VALUES ('c9800000-0000-0000-0000-000000000031', t, v_a, 'c9800000-0000-0000-0000-000000000021', 'active',
          app_now() - interval '9 days', app_now() - interval '7 days', app_today() - 7);
  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, requested_at)
  VALUES ('c9800000-0000-0000-0000-000000000032', t, v_c, 'c9800000-0000-0000-0000-000000000021', 'pending', app_now() - interval '1 day');

  INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, net_amount, status,
                        reference_number, public_token, generated_at)
  VALUES ('c9800000-0000-0000-0000-0000000000b1', v_a, t, m1,  45.50,  45.50, 'outstanding', 'INV-OV-0001', 'c9800000c0ffee00c9800000c0ffee01', app_now()),
         ('c9800000-0000-0000-0000-0000000000b2', v_b, t, m2, 120.00, 120.00, 'outstanding', 'INV-OV-0002', 'c9800000c0ffee00c9800000c0ffee02', app_now() - interval '40 days'),
         ('c9800000-0000-0000-0000-0000000000b3', v_c, t, m1,  80.00,  80.00, 'paid',        'INV-OV-0003', 'c9800000c0ffee00c9800000c0ffee03', app_now())
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance) VALUES (v_b, t, 15.00)
  ON CONFLICT (parent_id, tenant_id) DO UPDATE SET credit_balance = 15.00;
  INSERT INTO billing_periods (tenant_id, billing_month, completed_at) VALUES (t, m2, app_now()), (t, m1, app_now());

  SELECT string_agg(s.full_name || ':' || coalesce(g.payment_tag, 'none'), ',' ORDER BY s.full_name) INTO seen
    FROM students s LEFT JOIN student_payment_tags g ON g.student_id = s.id WHERE s.tenant_id = t;
  IF seen IS DISTINCT FROM 'OV Amy:package,OV Bea:none,OV Ben:none,OV Cal:none' THEN
    RAISE EXCEPTION 'overview fixture: tags are %', seen;
  END IF;
  IF (SELECT count(*) FROM invoices WHERE tenant_id = t) <> 3
     OR (SELECT admin_role_id FROM profiles WHERE id = 'c9800000-0000-0000-0000-0000000000a2') IS DISTINCT FROM 'c9800000-0000-0000-0000-0000000000e1'::uuid THEN
    RAISE EXCEPTION 'overview fixture: invoices or the billing role are not as written';
  END IF;
END $$;

COMMIT;
