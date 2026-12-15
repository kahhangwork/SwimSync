
DO $$
DECLARE
  v_t1 UUID;
  v_t2 UUID;
  v_parent UUID;
  v_student1 UUID;
  v_student2 UUID;
  v_coach2 UUID;
BEGIN
  SELECT id INTO v_t1 FROM tenants WHERE slug = 'marcus-swim';

  INSERT INTO tenants (slug, display_name, join_code, paynow_qr_url)
  VALUES ('harbour-swim', 'Harbour Swim Club', 'SWIM-HARB',
          'https://example.test/harbour-qr.png')
  ON CONFLICT (slug) DO UPDATE SET display_name = EXCLUDED.display_name
  RETURNING id INTO v_t2;

  UPDATE tenants SET paynow_qr_url = 'https://example.test/marcus-qr.png'
   WHERE id = v_t1 AND paynow_qr_url IS NULL;

  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'phase4-parent@test.local') THEN
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      'f4000000-0000-0000-7000-000000000001',
      'authenticated', 'authenticated', 'phase4-parent@test.local',
      crypt('password123', gen_salt('bf')),
      NOW(),  -- clock-real: auth.users stamps are real time
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Phase4 Parent","role":"parent"}',
      NOW(), NOW(), '', '', '', ''  -- clock-real: auth.users stamps are real time
    );
  END IF;

  SELECT p.id INTO v_parent
    FROM parents p JOIN profiles pr ON pr.id = p.profile_id
   WHERE pr.email = 'phase4-parent@test.local';

  IF v_parent IS NULL THEN
    RAISE EXCEPTION 'seed the parent phase4-parent@test.local first';
  END IF;

  INSERT INTO parent_tenants (parent_id, tenant_id) VALUES (v_parent, v_t1)
    ON CONFLICT DO NOTHING;
  INSERT INTO parent_tenants (parent_id, tenant_id) VALUES (v_parent, v_t2)
    ON CONFLICT DO NOTHING;

  SELECT id INTO v_student1 FROM students
   WHERE tenant_id = v_t1 AND full_name = 'Phase4 KidA';
  IF v_student1 IS NULL THEN
    INSERT INTO students (full_name, assignment_status, tenant_id)
    VALUES ('Phase4 KidA', 'assigned', v_t1) RETURNING id INTO v_student1;
  END IF;
  SELECT id INTO v_student2 FROM students
   WHERE tenant_id = v_t2 AND full_name = 'Phase4 KidB';
  IF v_student2 IS NULL THEN
    INSERT INTO students (full_name, assignment_status, tenant_id)
    VALUES ('Phase4 KidB', 'assigned', v_t2) RETURNING id INTO v_student2;
  END IF;

  INSERT INTO parent_students (parent_id, student_id) VALUES
    (v_parent, v_student1), (v_parent, v_student2)
  ON CONFLICT (parent_id, student_id) DO NOTHING;

  INSERT INTO invoices (parent_id, tenant_id, billing_month, gross_amount, net_amount)
  SELECT v_parent, v_t1, '2026-06', 50.00, 50.00
   WHERE NOT EXISTS (SELECT 1 FROM invoices i
                      WHERE i.parent_id = v_parent AND i.tenant_id = v_t1
                        AND i.billing_month = '2026-06');
  INSERT INTO invoices (parent_id, tenant_id, billing_month, gross_amount, net_amount)
  SELECT v_parent, v_t2, '2026-06', 80.00, 80.00
   WHERE NOT EXISTS (SELECT 1 FROM invoices i
                      WHERE i.parent_id = v_parent AND i.tenant_id = v_t2
                        AND i.billing_month = '2026-06');

  INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
  VALUES (v_parent, v_t2, 15.00)
  ON CONFLICT (parent_id, tenant_id) DO UPDATE SET credit_balance = 15.00;
END $$;
