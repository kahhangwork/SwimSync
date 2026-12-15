
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('c8000000-0000-0000-0000-000000000001','packages-admin','PkgAdm Swim','SWIM-PKAD')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
 ('00000000-0000-0000-0000-000000000000','c8000000-0000-0000-0000-0000000000a1',
  'authenticated','authenticated','packages-admin-owner@swimsync.test',
  crypt('password123', gen_salt('bf')), now(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"PkgAdm Owner","role":"tenant_admin","is_coach":false,"tenant_id":"c8000000-0000-0000-0000-000000000001"}',
  now(), now(), '','','',''),  -- clock-real: auth.users stamps are real time
 ('00000000-0000-0000-0000-000000000000','c8000000-0000-0000-0000-0000000000f1',
  'authenticated','authenticated','packages-admin-alder@swimsync.test',
  crypt('password123', gen_salt('bf')), now(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"PkgAdm Parent Alder","role":"parent"}',
  now(), now(), '','','',''),  -- clock-real: auth.users stamps are real time
 ('00000000-0000-0000-0000-000000000000','c8000000-0000-0000-0000-0000000000f2',
  'authenticated','authenticated','packages-admin-birch@swimsync.test',
  crypt('password123', gen_salt('bf')), now(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"PkgAdm Parent Birch","role":"parent"}',
  now(), now(), '','','',''),  -- clock-real: auth.users stamps are real time
 ('00000000-0000-0000-0000-000000000000','c8000000-0000-0000-0000-0000000000f3',
  'authenticated','authenticated','packages-admin-cedar@swimsync.test',
  crypt('password123', gen_salt('bf')), now(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"PkgAdm Parent Cedar","role":"parent"}',
  now(), now(), '','','','')  -- clock-real: auth.users stamps are real time
ON CONFLICT (id) DO NOTHING;

DELETE FROM package_refunds  WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
DELETE FROM billing_periods  WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
DELETE FROM parent_packages  WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
DELETE FROM audit_log        WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';

UPDATE tenants
   SET owner_profile_id = 'c8000000-0000-0000-0000-0000000000a1',
       package_counter = 0,
       default_package_product_id = NULL,
       referral_enabled = FALSE
 WHERE id = 'c8000000-0000-0000-0000-000000000001';

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('c8000000-0000-0000-0000-00000000cc01','c8000000-0000-0000-0000-000000000001','PkgAdm Group'),
       ('c8000000-0000-0000-0000-00000000cc02','c8000000-0000-0000-0000-000000000001','PkgAdm Private')
ON CONFLICT (id) DO NOTHING;
UPDATE class_categories SET default_product_id = NULL, default_capacity = NULL
 WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';

INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count,
                              rate_per_lesson, validity_weeks)
VALUES ('c8000000-0000-0000-0000-0000000002a1','c8000000-0000-0000-0000-000000000001',
        'PkgAdm 10 Group','c8000000-0000-0000-0000-00000000cc01',10,30.00,12),
       ('c8000000-0000-0000-0000-0000000002a2','c8000000-0000-0000-0000-000000000001',
        'PkgAdm 5 Any',NULL,5,40.00,6),
       ('c8000000-0000-0000-0000-0000000002a3','c8000000-0000-0000-0000-000000000001',
        'PkgAdm Retiree','c8000000-0000-0000-0000-00000000cc02',4,50.00,8)
ON CONFLICT (id) DO UPDATE SET is_active = TRUE;

DELETE FROM package_products WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001'
  AND id NOT IN ('c8000000-0000-0000-0000-0000000002a1','c8000000-0000-0000-0000-0000000002a2',
                 'c8000000-0000-0000-0000-0000000002a3');
DELETE FROM class_categories WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001'
  AND id NOT IN ('c8000000-0000-0000-0000-00000000cc01','c8000000-0000-0000-0000-00000000cc02');

DO $$
DECLARE
  t     CONSTANT uuid := 'c8000000-0000-0000-0000-000000000001';
  v_a   uuid;
  v_b   uuid;
  v_c   uuid;
  v_sg  date := app_today();
BEGIN
  SELECT id INTO v_a FROM parents WHERE profile_id = 'c8000000-0000-0000-0000-0000000000f1';
  SELECT id INTO v_b FROM parents WHERE profile_id = 'c8000000-0000-0000-0000-0000000000f2';
  SELECT id INTO v_c FROM parents WHERE profile_id = 'c8000000-0000-0000-0000-0000000000f3';

  INSERT INTO parent_tenants (parent_id, tenant_id)
  VALUES (v_a, t), (v_b, t), (v_c, t)
  ON CONFLICT (parent_id, tenant_id) DO UPDATE SET is_active = TRUE;

  DELETE FROM parent_students WHERE student_id IN
    ('c8000000-0000-0000-0000-0000000000d2','c8000000-0000-0000-0000-0000000000d3');
  DELETE FROM students WHERE id IN
    ('c8000000-0000-0000-0000-0000000000d2','c8000000-0000-0000-0000-0000000000d3');
  INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active)
  VALUES ('c8000000-0000-0000-0000-0000000000d1','PkgAdm Kid Alder', t, 'assigned', TRUE)
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO parent_students (parent_id, student_id)
  SELECT v_a, 'c8000000-0000-0000-0000-0000000000d1'
   WHERE NOT EXISTS (SELECT 1 FROM parent_students ps
                      WHERE ps.parent_id = v_a
                        AND ps.student_id = 'c8000000-0000-0000-0000-0000000000d1');

  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status,
                               requested_at, confirmed_at, start_date)
  VALUES ('c8000000-0000-0000-0000-0000000003a1', t, v_a,
          'c8000000-0000-0000-0000-0000000002a1', 'active',
          app_now() - interval '20 days', app_now() - interval '14 days', v_sg - 14);

  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status,
                               requested_at, offered_by, offered_at, start_date)
  VALUES ('c8000000-0000-0000-0000-0000000003a2', t, v_b,
          'c8000000-0000-0000-0000-0000000002a2', 'pending',
          app_now() - interval '3 days', 'c8000000-0000-0000-0000-0000000000a1',
          now() - interval '3 days', v_sg);  -- clock-real: offered_at is a real stamp (create_package_offer writes now())

  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, requested_at)
  VALUES ('c8000000-0000-0000-0000-0000000003a3', t, v_b,
          'c8000000-0000-0000-0000-0000000002a1', 'pending', app_now() - interval '1 day');
END $$;

DO $$
DECLARE v_pk text; v_prod text; v_cat text; v_pt int; v_kids text;
BEGIN
  SELECT string_agg(right(id::text, 3) || ':' || status || ':' ||
                    coalesce(right(superseded_by::text, 3), '-'), ',' ORDER BY id) INTO v_pk
    FROM parent_packages WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
  SELECT string_agg(name || ':' || is_active, ',' ORDER BY name) INTO v_prod
    FROM package_products WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
  SELECT string_agg(name || ':' || coalesce(default_product_id::text, '-') || ':' ||
                    coalesce(default_capacity::text, '-'), ',' ORDER BY name) INTO v_cat
    FROM class_categories WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001';
  SELECT count(*) INTO v_pt FROM parent_tenants
   WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001' AND is_active;
  SELECT string_agg(pr.full_name, ',' ORDER BY pr.full_name) INTO v_kids
    FROM parent_students ps JOIN parents p ON p.id = ps.parent_id
    JOIN profiles pr ON pr.id = p.profile_id
   WHERE pr.id::text LIKE 'c8000000-%';
  IF EXISTS (SELECT 1 FROM package_refunds WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001')
     OR EXISTS (SELECT 1 FROM billing_periods WHERE tenant_id = 'c8000000-0000-0000-0000-000000000001') THEN
    RAISE EXCEPTION 'fixture: a refund or a sealed month survived the reset (verify-packages-admin 6b writes both)';
  END IF;
  IF v_pk IS DISTINCT FROM '3a1:active:-,3a2:cancelled:3a3,3a3:pending:-'
     OR v_prod IS DISTINCT FROM 'PkgAdm 10 Group:true,PkgAdm 5 Any:true,PkgAdm Retiree:true'
     OR v_cat IS DISTINCT FROM 'PkgAdm Group:-:-,PkgAdm Private:-:-'
     OR v_pt <> 3
     OR v_kids IS DISTINCT FROM 'PkgAdm Parent Alder' THEN
    RAISE EXCEPTION 'fixture: packages % / products % / categories % / members % / with a child %',
      v_pk, v_prod, v_cat, v_pt, v_kids;
  END IF;
END $$;

COMMIT;
