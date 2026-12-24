
DO $$
DECLARE
  v_tenant   UUID;
  v_class    UUID := 'a6000000-0000-0000-0000-0000000000c0'::uuid;
  v_title    TEXT := 'AdmGeo Saturday Squad';
  v_dow      TEXT := 'saturday';
  v_dow_num  INT;
  v_date     DATE;
  v_parent   UUID;
  v_coach    UUID;
  v_coach_pr UUID;
  v_cat      UUID;
  v_month    CHAR(7);
BEGIN
  SELECT tenant_id INTO v_tenant FROM classes
   WHERE title = 'Saturday Beginners' ORDER BY created_at, id LIMIT 1;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'seed class "Saturday Beginners" is missing — is the database seeded?';
  END IF;

  SELECT id, profile_id INTO v_coach, v_coach_pr
    FROM coaches WHERE tenant_id = v_tenant ORDER BY id LIMIT 1;
  IF v_coach IS NULL THEN
    RAISE EXCEPTION 'no coach in the seed tenant % — is the database seeded?', v_tenant;
  END IF;

  SELECT id INTO v_cat FROM class_categories
   WHERE tenant_id = v_tenant ORDER BY name, id LIMIT 1;
  IF v_cat IS NULL THEN
    RAISE EXCEPTION 'no class category for tenant % — categories are mandatory since §8.11', v_tenant;
  END IF;

  INSERT INTO locations (id, tenant_id, name)
  VALUES ('a6000000-0000-0000-0000-0000000010c1', v_tenant, 'AdmGeo Pool')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                       location_id, price_per_lesson, is_active, tenant_id, category_id)
  VALUES (v_class, v_coach, v_title, v_dow::day_of_week, '14:00', '15:00',
          'a6000000-0000-0000-0000-0000000010c1', 40.00, TRUE, v_tenant, v_cat)
  ON CONFLICT (id) DO NOTHING;

  v_dow_num := CASE v_dow
    WHEN 'sunday' THEN 0 WHEN 'monday' THEN 1 WHEN 'tuesday'  THEN 2
    WHEN 'wednesday' THEN 3 WHEN 'thursday' THEN 4 WHEN 'friday' THEN 5
    WHEN 'saturday' THEN 6 END;

  SELECT max(d::date) INTO v_date
    FROM generate_series(markable_floor(v_tenant)::timestamp,
                         today_sg()::timestamp, interval '1 day') d
   WHERE EXTRACT(DOW FROM d) = v_dow_num;

  IF v_date IS NULL THEN
    RAISE EXCEPTION
      'no % fell between the marking floor (%) and today (%) — the window is '
      'shorter than a week, which should be impossible; check markable_floor()',
      v_dow, markable_floor(v_tenant), today_sg();
  END IF;

  v_month := to_char((today_sg() - interval '4 months'), 'YYYY-MM');

  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000','a6000000-0000-0000-0000-0000000000b1',
    'authenticated','authenticated','admgeo-parent@test.local',
    crypt('password123', gen_salt('bf')), now(),  -- clock-real: auth.users stamps are real time
    '{"provider":"email"}', '{"full_name":"AdmGeo Parent","role":"parent"}', now(), now(),  -- clock-real: auth.users stamps are real time
    '','','','')
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO v_parent FROM parents
   WHERE profile_id = 'a6000000-0000-0000-0000-0000000000b1';
  IF v_parent IS NULL THEN
    RAISE EXCEPTION 'handle_new_user did not create a parents row for the AdmGeo parent';
  END IF;

  INSERT INTO parent_tenants (parent_id, tenant_id) VALUES (v_parent, v_tenant)
    ON CONFLICT ON CONSTRAINT parent_tenants_parent_id_tenant_id_key DO NOTHING;

  INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, is_active)
  VALUES
    ('a6000000-0000-0000-7000-0000000000a1'::uuid, 'AdmGeo Enrolled Child',
     '2018-05-04', 'assigned',   v_tenant, TRUE),
    ('a6000000-0000-0000-0000-0000000000a2'::uuid, 'AdmGeo Waiting Child',
     '2019-09-21', 'unassigned', v_tenant, TRUE),
    ('a6000000-0000-0000-0000-0000000000a3'::uuid, 'AdmGeo Trial Child',
     '2019-03-12', 'unassigned', v_tenant, TRUE)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO parent_students (parent_id, student_id) VALUES
    (v_parent, 'a6000000-0000-0000-7000-0000000000a1'::uuid),
    (v_parent, 'a6000000-0000-0000-0000-0000000000a2'::uuid),
    (v_parent, 'a6000000-0000-0000-0000-0000000000a3'::uuid)
  ON CONFLICT DO NOTHING;

  INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
  VALUES ('a6000000-0000-0000-7000-0000000000a1'::uuid, v_class,
          v_date::timestamptz, TRUE)
  ON CONFLICT DO NOTHING;

  INSERT INTO tenant_levels (id, tenant_id, label, sort_order) VALUES
    ('a6000000-0000-0000-0000-0000000000c1'::uuid, v_tenant, 'AdmGeo Starter', 1),
    ('a6000000-0000-0000-0000-0000000000c2'::uuid, v_tenant, 'AdmGeo Improver', 2)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO tenant_level_skills (id, level_id, label, sort_order) VALUES
    ('a6000000-0000-0000-0000-0000000000c3'::uuid, 'a6000000-0000-0000-0000-0000000000c1'::uuid, 'AdmGeo Float', 1)
  ON CONFLICT (id) DO NOTHING;

  UPDATE students SET level_id = 'a6000000-0000-0000-0000-0000000000c1'::uuid
   WHERE id = 'a6000000-0000-0000-7000-0000000000a1'::uuid;

  INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson,
                                validity_months, is_active)
  VALUES ('a6000000-0000-0000-0000-0000000000d1'::uuid, v_tenant,
          'AdmGeo 10-lesson pack', 10, 40.00, 6, TRUE)
  ON CONFLICT (id) DO NOTHING;


  INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time, status)
  SELECT 'a6000000-0000-0000-0000-0000000000e1'::uuid, v_class, v_date,
         c.start_time, c.end_time, 'completed'
    FROM classes c WHERE c.id = v_class
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO attendance (id, lesson_session_id, student_id, status, marked_by)
  VALUES ('a6000000-0000-0000-0000-0000000000e2'::uuid,
          'a6000000-0000-0000-0000-0000000000e1'::uuid,
          'a6000000-0000-0000-7000-0000000000a1'::uuid, 'present', v_coach_pr)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, name, lesson_count,
                               rate_per_lesson, total_value, validity_months,
                               value_remaining, status, confirmed_at, expires_on)
  VALUES ('a6000000-0000-0000-0000-0000000000d2'::uuid, v_tenant, v_parent,
          'a6000000-0000-0000-0000-0000000000d1'::uuid, 'AdmGeo 10-lesson pack',
          10, 40.00, 400.00, 6, 400.00, 'active', app_now(),
          (today_sg() + interval '6 months')::date)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount,
                        net_amount, status, reference_number, public_token)
  VALUES ('a6000000-0000-0000-0000-0000000000f1'::uuid, v_parent, v_tenant, v_month,
          40.00, 40.00, 'outstanding', 'INV-' || left(v_month, 4) || '-9801',
          'a6000000admgeo00a6000000admgeo00')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO invoice_items (id, invoice_id, student_id, lesson_session_id,
                             attendance_status, amount, class_title, session_date,
                             student_name)
  VALUES ('a6000000-0000-0000-0000-0000000000f2'::uuid,
          'a6000000-0000-0000-0000-0000000000f1'::uuid,
          'a6000000-0000-0000-7000-0000000000a1'::uuid,
          'a6000000-0000-0000-0000-0000000000e1'::uuid,
          'present', 40.00, v_title, v_date, 'AdmGeo Enrolled Child')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO credit_notes (id, reference_number, parent_id, student_id, invoice_id,
                            invoice_item_id, lesson_session_id, amount,
                            original_status, corrected_status, reason, tenant_id,
                            student_name)
  VALUES ('a6000000-0000-0000-0000-0000000000fa'::uuid,
          'CN-' || left(v_month, 4) || '-9801', v_parent,
          'a6000000-0000-0000-7000-0000000000a1'::uuid,
          'a6000000-0000-0000-0000-0000000000f1'::uuid,
          'a6000000-0000-0000-0000-0000000000f2'::uuid,
          'a6000000-0000-0000-0000-0000000000e1'::uuid,
          40.00, 'present', 'cancelled_rain',
          'AdmGeo fixture — geometry sweep only', v_tenant, 'AdmGeo Enrolled Child')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO coach_payouts (id, tenant_id, coach_id, period_month, gross_amount, status)
  VALUES ('a6000000-0000-0000-0000-0000000000fb'::uuid, v_tenant, v_coach,
          to_char(app_today(), 'YYYY-MM'), 0, 'draft')
  ON CONFLICT DO NOTHING;

  INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                       location_id, price_per_lesson, is_active, tenant_id, category_id)
  VALUES ('a6000000-0000-0000-0000-0000000000c9'::uuid, v_coach, 'AdmGeo Sunday Squad', 'sunday', '14:00', '15:00',
          'a6000000-0000-0000-0000-0000000010c1', 40.00, TRUE, v_tenant, v_cat)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO makeup_bookings (id, tenant_id, student_id, class_id, session_date, category_id, home_class_id, booked_by)
  VALUES ('a6000000-0000-0000-0000-0000000000a8'::uuid, v_tenant, 'a6000000-0000-0000-7000-0000000000a1'::uuid,
          'a6000000-0000-0000-0000-0000000000c9'::uuid, app_today() + 7 - EXTRACT(DOW FROM app_today())::int,
          v_cat, v_class, v_coach_pr)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO trial_bookings (id, tenant_id, student_id, class_id, session_date, category_id, booked_by)
  VALUES ('a6000000-0000-0000-0000-0000000000a9'::uuid, v_tenant, 'a6000000-0000-0000-0000-0000000000a3'::uuid,
          'a6000000-0000-0000-0000-0000000000c9'::uuid, app_today() + 7 - EXTRACT(DOW FROM app_today())::int,
          v_cat, v_coach_pr)
  ON CONFLICT (id) DO NOTHING;

  RAISE NOTICE 'AdmGeo fixture: lesson date %, billing month %', v_date, v_month;
END $$;

SELECT (SELECT count(*) FROM students        WHERE full_name LIKE 'AdmGeo %') AS students,
       (SELECT count(*) FROM tenant_levels   WHERE label     LIKE 'AdmGeo %') AS levels,
       (SELECT count(*) FROM package_products WHERE name     LIKE 'AdmGeo %') AS products,
       (SELECT count(*) FROM parent_packages WHERE name      LIKE 'AdmGeo %') AS packages,
       (SELECT count(*) FROM attendance      WHERE id = 'a6000000-0000-0000-0000-0000000000e2'::uuid) AS attendance,
       (SELECT count(*) FROM invoices        WHERE id = 'a6000000-0000-0000-0000-0000000000f1'::uuid) AS invoices,
       (SELECT count(*) FROM credit_notes    WHERE id = 'a6000000-0000-0000-0000-0000000000fa'::uuid) AS credit_notes,
       (SELECT count(*) FROM coach_payouts   WHERE id = 'a6000000-0000-0000-0000-0000000000fb'::uuid) AS coach_payouts;
