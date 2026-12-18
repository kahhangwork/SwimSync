\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code, paynow_mobile)
VALUES ('ac900000-0000-0000-0000-000000000001','parent-detail','Detail Swim','SWIM-PDTL','91234567')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', u.id::uuid, 'authenticated', 'authenticated', u.email,
       crypt('password123', gen_salt('bf')), now(),  -- clock-real: auth.users stamps are real time
       '{"provider":"email","providers":["email"]}', u.meta::jsonb, now(), now(), '', '', '', ''  -- clock-real: auth.users stamps are real time
  FROM (VALUES
    ('ac900000-0000-0000-0000-0000000000a1','parent-detail-coach@swimsync.test',
     '{"full_name":"Detail Coach","role":"coach","tenant_id":"ac900000-0000-0000-0000-000000000001"}'),
    ('ac900000-0000-0000-0000-0000000000f1','parent-detail-parent@swimsync.test',
     '{"full_name":"Detail Parent","role":"parent"}'),
    ('ac900000-0000-0000-0000-0000000000f2','parent-detail-stranger@swimsync.test',
     '{"full_name":"Detail Stranger","role":"parent"}')
  ) AS u(id, email, meta)
ON CONFLICT (id) DO NOTHING;

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('ac900000-0000-0000-0000-00000000cc01','ac900000-0000-0000-0000-000000000001','Detail Group')
ON CONFLICT (id) DO NOTHING;

INSERT INTO locations (id, tenant_id, name, address, notes)
VALUES ('ac900000-0000-0000-0000-0000000010c1','ac900000-0000-0000-0000-000000000001',
        'Detail Pool','1 Detail Road, Singapore 123456','Meet at the shallow end'),
       ('ac900000-0000-0000-0000-0000000010c2','ac900000-0000-0000-0000-000000000001',
        'Detail Annexe', NULL, NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO tenant_levels (id, tenant_id, label, sort_order, note)
VALUES ('ac900000-0000-0000-0000-000000001001','ac900000-0000-0000-0000-000000000001',
        'Detail Dolphins', 1, 'Happy in deep water')
ON CONFLICT (id) DO NOTHING;

INSERT INTO tenant_level_skills (id, level_id, label, sort_order)
VALUES ('ac900000-0000-0000-0000-000000001101','ac900000-0000-0000-0000-000000001001','Detail Float', 1),
       ('ac900000-0000-0000-0000-000000001102','ac900000-0000-0000-0000-000000001001','Detail Glide', 2),
       ('ac900000-0000-0000-0000-000000001103','ac900000-0000-0000-0000-000000001001','Detail Dive', 3)
ON CONFLICT (id) DO NOTHING;

INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson, validity_weeks)
VALUES ('ac900000-0000-0000-0000-0000000000e1','ac900000-0000-0000-0000-000000000001','Detail 4-Pack', 4, 30.00, 26)
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  t     CONSTANT uuid := 'ac900000-0000-0000-0000-000000000001';
  v_p   uuid;
  v_co  uuid;
  v_now date := date_trunc('month', app_today())::date;
  v_m1  date := (v_now - interval '1 month')::date;
  v_m2  date := (v_now - interval '2 months')::date;
BEGIN
  SELECT id INTO v_p  FROM parents WHERE profile_id = 'ac900000-0000-0000-0000-0000000000f1';
  SELECT id INTO v_co FROM coaches WHERE profile_id = 'ac900000-0000-0000-0000-0000000000a1';

  INSERT INTO parent_tenants (parent_id, tenant_id)
  SELECT p.id, t FROM parents p WHERE p.profile_id::text LIKE 'ac900000-%'
  ON CONFLICT DO NOTHING;

  INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time,
                       location_id, price_per_lesson, category_id)
  VALUES ('ac900000-0000-0000-0000-0000000000c1', t, v_co, 'Detail Tuesday', 'tuesday', '16:00', '17:30',
          'ac900000-0000-0000-0000-0000000010c1', 30.00, 'ac900000-0000-0000-0000-00000000cc01'),
         ('ac900000-0000-0000-0000-0000000000c2', t, v_co, 'Detail Friday', 'friday', '09:00', '10:00',
          'ac900000-0000-0000-0000-0000000010c2', 30.00, 'ac900000-0000-0000-0000-00000000cc01')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO students (id, full_name, date_of_birth, gender, notes, tenant_id, assignment_status, is_active, level_id)
  VALUES ('ac900000-0000-0000-0000-0000000000d1','Dana Detail',
          (app_today() - interval '8 years' - interval '10 days')::date, 'female', 'Wears goggles',
          t, 'assigned', TRUE, 'ac900000-0000-0000-0000-000000001001'),
         ('ac900000-0000-0000-0000-0000000000d2','Umi Detail', NULL, 'male', NULL, t, 'unassigned', TRUE, NULL),
         ('ac900000-0000-0000-0000-0000000000d3','Ivan Detail', NULL, 'male', NULL, t, 'assigned', FALSE, NULL)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO parent_students (parent_id, student_id)
  SELECT v_p, s.id FROM students s WHERE s.tenant_id = t
  ON CONFLICT DO NOTHING;

  INSERT INTO student_class_enrolments (id, student_id, class_id, enrolled_at)
  VALUES ('ac900000-0000-0000-0000-000000000ee1','ac900000-0000-0000-0000-0000000000d1',
          'ac900000-0000-0000-0000-0000000000c1', app_now()),
         ('ac900000-0000-0000-0000-000000000ee2','ac900000-0000-0000-0000-0000000000d1',
          'ac900000-0000-0000-0000-0000000000c2', app_now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
  SELECT t, 'ac900000-0000-0000-0000-0000000000d1', v.skill::uuid, g.id
    FROM (VALUES ('ac900000-0000-0000-0000-000000001101', 3),
                 ('ac900000-0000-0000-0000-000000001102', 1)) AS v(skill, rank)
    JOIN skill_grade_levels g ON g.tenant_id = t AND g.rank = v.rank
  ON CONFLICT DO NOTHING;

  INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time, status)
  VALUES ('ac900000-0000-0000-0000-0000000005e1','ac900000-0000-0000-0000-0000000000c1', v_m2 + 4,  '16:00','17:30','completed'),
         ('ac900000-0000-0000-0000-0000000005e2','ac900000-0000-0000-0000-0000000000c1', v_m1 + 4,  '16:00','17:30','completed'),
         ('ac900000-0000-0000-0000-0000000005e3','ac900000-0000-0000-0000-0000000000c2', v_m1 + 8,  '09:00','10:00','completed'),
         ('ac900000-0000-0000-0000-0000000005e4','ac900000-0000-0000-0000-0000000000c1', v_m1 + 12, '16:00','17:30','completed')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO parent_packages (id, product_id, tenant_id, parent_id, status, start_date, amount_payable, reference_number)
  VALUES ('ac900000-0000-0000-0000-0000000000e2','ac900000-0000-0000-0000-0000000000e1', t, v_p,
          'active', v_m1, 120.00, 'PKG-PD-0001')
  ON CONFLICT (id) DO NOTHING;
  UPDATE parent_packages SET value_remaining = 90.00 WHERE id = 'ac900000-0000-0000-0000-0000000000e2';

  INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, package_applied, credit_applied,
                        balance_adjustment, net_amount, status, generated_at, paid_at, due_date, reference_number)
  VALUES ('ac900000-0000-0000-0000-0000000000b1', v_p, t, to_char(v_m2,'YYYY-MM'), 31.00, 0, 0, 0, 31.00, 'paid',
          (v_m1::timestamp + time '10:00') AT TIME ZONE 'Asia/Singapore',
          ((v_m1 + 2)::timestamp + time '10:00') AT TIME ZONE 'Asia/Singapore', v_m1 + 7, 'INV-PD-0001'),
         ('ac900000-0000-0000-0000-0000000000b2', v_p, t, to_char(v_m1,'YYYY-MM'), 92.00, 30.00, 25.00, 10.00, 47.00, 'outstanding',
          (v_now::timestamp + time '00:30') AT TIME ZONE 'Asia/Singapore', NULL, app_today() - 1, 'INV-PD-0002')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO invoice_items (id, invoice_id, student_id, lesson_session_id, attendance_status, amount,
                             class_title, session_date, student_name)
  VALUES ('ac900000-0000-0000-0000-0000000001b1','ac900000-0000-0000-0000-0000000000b1','ac900000-0000-0000-0000-0000000000d1',
          'ac900000-0000-0000-0000-0000000005e1','present', 31.00,'Detail Tuesday', v_m2 + 4, 'Dana Detail'),
         ('ac900000-0000-0000-0000-0000000001b4','ac900000-0000-0000-0000-0000000000b2','ac900000-0000-0000-0000-0000000000d1',
          'ac900000-0000-0000-0000-0000000005e4','present', 33.00,'Detail Last', v_m1 + 12, 'Dana Detail'),
         ('ac900000-0000-0000-0000-0000000001b2','ac900000-0000-0000-0000-0000000000b2','ac900000-0000-0000-0000-0000000000d1',
          'ac900000-0000-0000-0000-0000000005e2','present', 30.00,'Detail First', v_m1 + 4, 'Dana Detail'),
         ('ac900000-0000-0000-0000-0000000001b3','ac900000-0000-0000-0000-0000000000b2','ac900000-0000-0000-0000-0000000000d1',
          'ac900000-0000-0000-0000-0000000005e3','present', 29.00,'Detail Middle', v_m1 + 8, 'Dana Detail')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO package_applications (id, parent_package_id, invoice_item_id, amount)
  VALUES ('ac900000-0000-0000-0000-0000000003a1','ac900000-0000-0000-0000-0000000000e2',
          'ac900000-0000-0000-0000-0000000001b2', 30.00)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO credit_notes (id, reference_number, parent_id, student_id, invoice_id, invoice_item_id,
                            lesson_session_id, amount, original_status, corrected_status, reason, tenant_id,
                            student_name, status, applied_to_invoice_id, applied_at)
  VALUES ('ac900000-0000-0000-0000-0000000002a1','CN-PD-0001', v_p, 'ac900000-0000-0000-0000-0000000000d1',
          'ac900000-0000-0000-0000-0000000000b1','ac900000-0000-0000-0000-0000000001b1',
          'ac900000-0000-0000-0000-0000000005e1', 25.00,'present','cancelled_rain','Detail rain correction', t,
          'Dana Detail','applied','ac900000-0000-0000-0000-0000000000b2', app_now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
  VALUES (v_p, t, 12.50)
  ON CONFLICT (parent_id, tenant_id) DO UPDATE SET credit_balance = 12.50;
END $$;

COMMIT;
