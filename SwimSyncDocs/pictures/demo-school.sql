\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code, paynow_uen, contact_phone, created_at)
VALUES ('de300000-0000-0000-0000-000000000001', 'demo-swim-school', 'Demo Swim School', 'SWIM-DEMO',
        '201900000X', '+6591234567', date_trunc('month', app_today()) - interval '1 month');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id::uuid, 'authenticated', 'authenticated', v.email,
       crypt('password123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
       jsonb_build_object('full_name', v.name, 'role', v.role)
         || CASE WHEN v.role = 'parent' THEN '{}'::jsonb
                 ELSE '{"tenant_id":"de300000-0000-0000-0000-000000000001"}'::jsonb END,
       now(), now(), '', '', '', ''
  FROM (VALUES
    ('de300000-0000-0000-0000-0000000000a1', 'jamie@example.com',  'Jamie Lim',     'tenant_admin'),
    ('de300000-0000-0000-0000-0000000000a2', 'aidan@example.com',  'Coach Aidan',   'coach'),
    ('de300000-0000-0000-0000-0000000000a3', 'mei@example.com',    'Coach Mei',     'coach'),
    ('de300000-0000-0000-0000-0000000000b1', 'sarah@example.com',  'Sarah Tan',     'parent'),
    ('de300000-0000-0000-0000-0000000000b2', 'rachel@example.com', 'Rachel Lee',    'parent'),
    ('de300000-0000-0000-0000-0000000000b3', 'daniel@example.com', 'Daniel Wong',   'parent'),
    ('de300000-0000-0000-0000-0000000000b4', 'priya@example.com',  'Priya Nair',    'parent'),
    ('de300000-0000-0000-0000-0000000000b5', 'grace@example.com',  'Grace Ng',      'parent'),
    ('de300000-0000-0000-0000-0000000000b6', 'olivia@example.com', 'Olivia Koh',    'parent')
  ) AS v(id, email, name, role);

UPDATE profiles SET phone = '+659123450' || right(id::text, 1) WHERE id::text LIKE 'de300000-%b_';

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('de300000-0000-0000-0000-00000000cc01', 'de300000-0000-0000-0000-000000000001', 'Group'),
  ('de300000-0000-0000-0000-00000000cc02', 'de300000-0000-0000-0000-000000000001', 'Private');

INSERT INTO locations (id, tenant_id, name, address, notes) VALUES
  ('de300000-0000-0000-0000-0000000010c1', 'de300000-0000-0000-0000-000000000001', 'Demo Pool', '1 Example Road', 'Meet at the small pool');

INSERT INTO tenant_levels (id, tenant_id, label, sort_order) VALUES
  ('de300000-0000-0000-0000-0000000001e1', 'de300000-0000-0000-0000-000000000001', 'Level 1', 1),
  ('de300000-0000-0000-0000-0000000001e2', 'de300000-0000-0000-0000-000000000001', 'Level 2', 2);
INSERT INTO tenant_level_skills (level_id, label, sort_order)
SELECT 'de300000-0000-0000-0000-0000000001e1', s, n
  FROM unnest(ARRAY['Blow bubbles', 'Float on front', 'Float on back', 'Kick 5 metres']) WITH ORDINALITY AS t(s, n);
INSERT INTO tenant_level_skills (level_id, label, sort_order)
SELECT 'de300000-0000-0000-0000-0000000001e2', s, n
  FROM unnest(ARRAY['Swim 10 metres', 'Tread water', 'Dive from the side']) WITH ORDINALITY AS t(s, n);

INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks) VALUES
  ('de300000-0000-0000-0000-0000000000e1', 'de300000-0000-0000-0000-000000000001', '10 group lessons',
   'de300000-0000-0000-0000-00000000cc01', 10, 28.00, 16);

DO $$
DECLARE
  t     CONSTANT uuid := 'de300000-0000-0000-0000-000000000001';
  today CONSTANT date := app_today();
  first CONSTANT date := (date_trunc('month', app_today()) - interval '1 month')::date;
  aidan uuid := (SELECT id FROM coaches WHERE profile_id = 'de300000-0000-0000-0000-0000000000a2');
  mei   uuid := (SELECT id FROM coaches WHERE profile_id = 'de300000-0000-0000-0000-0000000000a3');
  child record;
  d     date;
  c     record;
  sid   uuid;
  day   int;
BEGIN
  IF app_today() <> (now() AT TIME ZONE 'Asia/Singapore')::date THEN
    RAISE EXCEPTION 'the database clock is set to %, not today: put it back first', app_today();
  END IF;
  INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
  VALUES (aidan, 40, 60, first, 'main'), (mei, 45, 60, first, 'main');

  INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id, capacity, created_at)
  VALUES
    ('de300000-0000-0000-0000-0000000000c1', aidan, 'Starters', lower(to_char(today, 'FMDay'))::day_of_week, '09:00', '10:00',
     'de300000-0000-0000-0000-0000000010c1', 30, 'de300000-0000-0000-0000-00000000cc01', 6, first),
    ('de300000-0000-0000-0000-0000000000c2', aidan, 'Improvers', lower(to_char(today + 2, 'FMDay'))::day_of_week, '10:00', '11:00',
     'de300000-0000-0000-0000-0000000010c1', 35, 'de300000-0000-0000-0000-00000000cc01', 6, first),
    ('de300000-0000-0000-0000-0000000000c3', mei, 'Private lesson', lower(to_char(today + 3, 'FMDay'))::day_of_week, '16:00', '16:45',
     'de300000-0000-0000-0000-0000000010c1', 60, 'de300000-0000-0000-0000-00000000cc02', 1, first);
  UPDATE class_rates SET effective_from = first WHERE class_id::text LIKE 'de300000-%';

  INSERT INTO parent_tenants (parent_id, tenant_id, joined_at)
  SELECT id, t, first FROM parents WHERE profile_id::text LIKE 'de300000-%b_' ON CONFLICT DO NOTHING;

  FOR child IN SELECT * FROM (VALUES
      ('d1', 'Emma Tan',   date '2019-03-14', 'female', 'b1', 'c1', 'Has mild asthma. Inhaler is in her bag.'),
      ('d2', 'Lucas Tan',  date '2016-08-02', 'male',   'b1', 'c2', NULL),
      ('d3', 'Noah Lee',   date '2019-06-21', 'male',   'b2', 'c1', NULL),
      ('d4', 'Ava Wong',   date '2018-11-09', 'female', 'b3', 'c1', NULL),
      ('d5', 'Arjun Nair', date '2017-01-30', 'male',   'b4', 'c2', NULL),
      ('d6', 'Diya Nair',  date '2020-05-05', 'female', 'b4', 'c3', NULL),
      ('d7', 'Chloe Ng',   date '2020-02-17', 'female', 'b5', NULL, NULL),
      ('d8', 'Ryan Koh',   date '2018-04-11', 'male',   NULL, 'c2', NULL)
    ) AS v(id, name, born, sex, parent, class, notes)
  LOOP
    sid := ('de300000-0000-0000-0000-0000000000' || child.id)::uuid;
    INSERT INTO students (id, full_name, date_of_birth, gender, notes, tenant_id, assignment_status, level_id, provisional_contact_phone)
    VALUES (sid, child.name, child.born, child.sex::gender_type,
            child.notes, t, CASE WHEN child.class IS NULL THEN 'unassigned' ELSE 'assigned' END::assignment_status,
            CASE WHEN child.class = 'c1' THEN 'de300000-0000-0000-0000-0000000001e1'::uuid WHEN child.class = 'c2' THEN 'de300000-0000-0000-0000-0000000001e2'::uuid END,
            CASE WHEN child.parent IS NULL THEN '+6591234506' END);
    IF child.parent IS NOT NULL THEN
      INSERT INTO parent_students (parent_id, student_id)
      SELECT id, sid FROM parents WHERE profile_id = ('de300000-0000-0000-0000-0000000000' || child.parent)::uuid;
    END IF;
    IF child.class IS NOT NULL THEN
      INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at)
      VALUES (sid, ('de300000-0000-0000-0000-0000000000' || child.class)::uuid,
              (CASE WHEN child.id = 'd8' THEN greatest(today - 6, date_trunc('month', today)::date) ELSE first END)::timestamp AT TIME ZONE 'Asia/Singapore');
    END IF;
  END LOOP;

  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date)
  SELECT 'de300000-0000-0000-0000-0000000000f1', t, id, 'de300000-0000-0000-0000-0000000000e1', 'active', first
    FROM parents WHERE profile_id = 'de300000-0000-0000-0000-0000000000b2';

  day := 0;
  FOR d IN SELECT generate_series(first, today - 1, interval '1 day')::date LOOP
    FOR c IN SELECT * FROM classes WHERE tenant_id = t AND day_of_week::text = lower(to_char(d, 'FMDay')) LOOP
      day := day + 1;
      INSERT INTO lesson_sessions (class_id, session_date, start_time, end_time, status)
      VALUES (c.id, d, c.start_time, c.end_time, 'completed') RETURNING id INTO sid;
      INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
      SELECT sid, e.student_id,
             (CASE WHEN day = 5 THEN 'cancelled_rain'
                   WHEN day = 7 AND e.student_id::text LIKE '%d1' THEN 'absent' ELSE 'present' END)::attendance_status,
             (SELECT profile_id FROM coaches WHERE id = c.coach_id)
        FROM student_class_enrolments e
       WHERE e.class_id = c.id AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date <= d;
    END LOOP;
  END LOOP;

  INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id, graded_by, graded_at)
  SELECT t, ('de300000-0000-0000-0000-0000000000' || v.child)::uuid, s.id, g.id, 'de300000-0000-0000-0000-0000000000a1', now() - interval '20 days'
    FROM (VALUES ('d1', 1, 3), ('d1', 2, 3), ('d1', 3, 2), ('d3', 1, 3), ('d3', 2, 2), ('d4', 1, 2)) AS v(child, skill, grade)
    JOIN tenant_level_skills s ON s.level_id = 'de300000-0000-0000-0000-0000000001e1' AND s.sort_order = v.skill
    JOIN (SELECT id, row_number() OVER (ORDER BY rank) AS n FROM skill_grade_levels WHERE tenant_id = t) g ON g.n = v.grade;

  INSERT INTO student_claims (tenant_id, student_id, parent_id, claimed_name, claimed_dob, claimed_gender, certainty, match_reason)
  SELECT t, 'de300000-0000-0000-0000-0000000000d8', id, 'Ryan Koh', date '2018-04-11', 'male',
         'confirmed', 'phone'
    FROM parents WHERE profile_id = 'de300000-0000-0000-0000-0000000000b6';
END $$;

COMMIT;
