\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('ae500000-0000-0000-7000-000000000001','progress-parent','Lagoon Swim','SWIM-PRPA'),
       ('ae500000-0000-0000-7000-000000000002','progress-parent-b','Harbour Swim','SWIM-PRPB')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
 ('00000000-0000-0000-0000-000000000000','ae500000-0000-0000-0000-0000000000a1',
  'authenticated','authenticated','progress-parent-owner@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Progress Owner","role":"tenant_admin","tenant_id":"ae500000-0000-0000-7000-000000000001"}',
  app_now(), app_now(), '','','',''),
 ('00000000-0000-0000-0000-000000000000','ae500000-0000-0000-0000-0000000000a2',
  'authenticated','authenticated','progress-parent-coach@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Coach Reef","role":"coach","tenant_id":"ae500000-0000-0000-7000-000000000001"}',
  app_now(), app_now(), '','','',''),
 ('00000000-0000-0000-0000-000000000000','ae500000-0000-0000-0000-0000000000b1',
  'authenticated','authenticated','progress-parent@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Pearl Lagoon","role":"parent"}',
  app_now(), app_now(), '','','','')
ON CONFLICT (id) DO NOTHING;

UPDATE tenants SET owner_profile_id = 'ae500000-0000-0000-0000-0000000000a1'
 WHERE id = 'ae500000-0000-0000-7000-000000000001'
   AND owner_profile_id IS DISTINCT FROM 'ae500000-0000-0000-0000-0000000000a1';

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('ae500000-0000-0000-0000-00000000cc01','ae500000-0000-0000-7000-000000000001','Lagoon Group')
ON CONFLICT (id) DO NOTHING;

INSERT INTO locations (id, tenant_id, name)
VALUES ('ae500000-0000-0000-0000-0000000010c1','ae500000-0000-0000-7000-000000000001','Lagoon Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO tenant_levels (id, tenant_id, label, sort_order)
VALUES ('ae500000-0000-0000-0000-0000000001e1','ae500000-0000-0000-7000-000000000001','Seahorse',1),
       ('ae500000-0000-0000-0000-0000000001e2','ae500000-0000-0000-7000-000000000001','Dolphin',2)
ON CONFLICT (id) DO NOTHING;

INSERT INTO tenant_level_skills (id, level_id, label, sort_order)
VALUES ('ae500000-0000-0000-0000-0000000005a1','ae500000-0000-0000-0000-0000000001e2','Torpedo Glide',1),
       ('ae500000-0000-0000-0000-0000000005a2','ae500000-0000-0000-0000-0000000001e2','Side Breathing',2),
       ('ae500000-0000-0000-0000-0000000005a3','ae500000-0000-0000-0000-0000000001e2','Aeroplane Kick',3)
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, date_of_birth, tenant_id, assignment_status, is_active, level_id)
VALUES ('ae500000-0000-0000-0000-0000000000d1','Ava Lagoon','2019-05-14','ae500000-0000-0000-7000-000000000001','assigned',TRUE,'ae500000-0000-0000-0000-0000000001e1'),
       ('ae500000-0000-0000-0000-0000000000d2','Ben Lagoon','2020-09-02','ae500000-0000-0000-7000-000000000001','assigned',TRUE,NULL),
       ('ae500000-0000-0000-0000-0000000000d3','Cleo Lagoon','2017-03-08','ae500000-0000-0000-7000-000000000002','unassigned',FALSE,NULL)
ON CONFLICT (id) DO UPDATE SET is_active = EXCLUDED.is_active, assignment_status = EXCLUDED.assignment_status,
                               level_id = EXCLUDED.level_id;

DELETE FROM progress_updates       WHERE student_id::text LIKE 'ae500000-%';
DELETE FROM student_skill_progress WHERE student_id::text LIKE 'ae500000-%';
DELETE FROM student_grade_history  WHERE student_id::text LIKE 'ae500000-%';
DELETE FROM student_level_history  WHERE student_id::text LIKE 'ae500000-%';
DELETE FROM audit_log
 WHERE tenant_id IN ('ae500000-0000-0000-7000-000000000001','ae500000-0000-0000-7000-000000000002')
    OR entity_id IN (SELECT id FROM students WHERE id::text LIKE 'ae500000-%');

INSERT INTO parent_tenants (parent_id, tenant_id, is_active)
SELECT p.id, v.tenant, v.active
  FROM parents p,
       (VALUES ('ae500000-0000-0000-7000-000000000001'::uuid, TRUE),
               ('ae500000-0000-0000-7000-000000000002'::uuid, FALSE)) AS v(tenant, active)
 WHERE p.profile_id = 'ae500000-0000-0000-0000-0000000000b1'
ON CONFLICT (parent_id, tenant_id) DO NOTHING;

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, s.id
  FROM parents p, students s
 WHERE p.profile_id = 'ae500000-0000-0000-0000-0000000000b1' AND s.id::text LIKE 'ae500000-%'
   AND NOT EXISTS (SELECT 1 FROM parent_students ps WHERE ps.parent_id = p.id AND ps.student_id = s.id);

DO $$
DECLARE
  t     CONSTANT uuid := 'ae500000-0000-0000-7000-000000000001';
  c     CONSTANT uuid := 'ae500000-0000-0000-0000-0000000000c1';
  ava   CONSTANT uuid := 'ae500000-0000-0000-0000-0000000000d1';
  ben   CONSTANT uuid := 'ae500000-0000-0000-0000-0000000000d2';
  coach CONSTANT uuid := 'ae500000-0000-0000-0000-0000000000a2';
  inv   CONSTANT uuid := 'ae500000-0000-0000-0000-0000000000f1';
  v_d   date := (date_trunc('month', app_today()) - interval '5 days')::date;
  v_co  uuid;
  v_par uuid;
BEGIN
  SELECT id INTO v_co  FROM coaches WHERE profile_id = coach;
  SELECT id INTO v_par FROM parents WHERE profile_id = 'ae500000-0000-0000-0000-0000000000b1';
  IF v_co IS NULL OR v_par IS NULL THEN
    RAISE EXCEPTION 'fixture: the coach or parent row was not created by the auth trigger';
  END IF;

  INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time,
                       location_id, price_per_lesson, category_id, is_active)
  VALUES (c, t, v_co, 'Dolphins', lower(trim(to_char(v_d, 'FMDay')))::day_of_week, '16:00', '17:00',
          'ae500000-0000-0000-0000-0000000010c1', 40.00, 'ae500000-0000-0000-0000-00000000cc01', TRUE)
  ON CONFLICT (id) DO UPDATE SET day_of_week = EXCLUDED.day_of_week;

  DELETE FROM student_class_enrolments WHERE class_id = c;
  INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
  VALUES (ava, c, TRUE, v_d - 21), (ben, c, TRUE, v_d - 21);

  DELETE FROM invoices WHERE id = inv;
  DELETE FROM attendance WHERE lesson_session_id IN (SELECT id FROM lesson_sessions WHERE class_id = c);
  DELETE FROM lesson_sessions WHERE class_id = c;
  INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time, status)
  SELECT ('ae500000-0000-0000-0000-0000000000e' || n)::uuid, c, v_d - 7 * n, '16:00', '17:00', 'completed'
    FROM generate_series(0, 3) n;
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
  SELECT s.id, k.id, 'present', coach
    FROM lesson_sessions s, (VALUES (ava), (ben)) AS k(id) WHERE s.class_id = c;

  INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, credit_applied, net_amount, status, reference_number)
  VALUES (inv, v_par, t, to_char(v_d, 'YYYY-MM'), 160.00, 0, 160.00, 'outstanding', 'INV-PP-0001');
  INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date, student_name)
  SELECT inv, ava, s.id, 'present', 40.00, 'Dolphins', s.session_date, 'Ava Lagoon'
    FROM lesson_sessions s WHERE s.class_id = c;
END $$;

INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
SELECT g.tenant_id, 'ae500000-0000-0000-0000-0000000000d1', s.id, g.id
  FROM tenant_level_skills s
  JOIN skill_grade_levels g ON g.tenant_id = 'ae500000-0000-0000-7000-000000000001' AND g.label = 'Developing'
 WHERE s.id IN ('ae500000-0000-0000-0000-0000000005a1','ae500000-0000-0000-0000-0000000005a2');
UPDATE student_grade_history SET changed_at = app_now() - interval '120 days'
 WHERE student_id = 'ae500000-0000-0000-0000-0000000000d1';

UPDATE student_skill_progress
   SET grade_level_id = (SELECT id FROM skill_grade_levels
                          WHERE tenant_id = 'ae500000-0000-0000-7000-000000000001' AND label = 'Mastered')
 WHERE student_id = 'ae500000-0000-0000-0000-0000000000d1' AND skill_id = 'ae500000-0000-0000-0000-0000000005a1';
UPDATE student_grade_history SET changed_at = app_now() - interval '60 days'
 WHERE student_id = 'ae500000-0000-0000-0000-0000000000d1' AND from_label = 'Developing';

UPDATE students SET level_id = 'ae500000-0000-0000-0000-0000000001e2' WHERE id = 'ae500000-0000-0000-0000-0000000000d1';
UPDATE student_level_history SET changed_at = app_now() - interval '90 days'
 WHERE student_id = 'ae500000-0000-0000-0000-0000000000d1';

SELECT set_config('request.jwt.claims', '{"sub":"ae500000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
SELECT write_progress_update(v.save_key::uuid, 'ae500000-0000-0000-0000-0000000000d1', v.words)
  FROM (VALUES
    ('ae500000-0000-0000-0000-000000005001', 'DRAFTORIGINAL kick much better la'),
    ('ae500000-0000-0000-0000-000000005002', 'Glides 5 metres on her own. Next, keeping her legs straight when she kicks.'),
    ('ae500000-0000-0000-0000-000000005003', 'DRAFTWAITING not checked yet'),
    ('ae500000-0000-0000-0000-000000005004', 'DRAFTREFUSED the school kept this back'),
    ('ae500000-0000-0000-0000-000000005005', 'DRAFTTAKEN shared by mistake')
  ) AS v(save_key, words);

SELECT set_config('request.jwt.claims', '{"sub":"ae500000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
SELECT CASE split_part(u.original_words, ' ', 1)
         WHEN 'DRAFTORIGINAL' THEN share_progress_update(u.id, 1, 'Kicks are much stronger now. Next, breathing to the side without lifting her head.')
         WHEN 'DRAFTREFUSED' THEN dont_share_progress_update(u.id, 1)
         ELSE share_progress_update(u.id, 1, u.original_words)
       END
  FROM (SELECT * FROM progress_updates
         WHERE student_id = 'ae500000-0000-0000-0000-0000000000d1' AND original_words NOT LIKE 'DRAFTWAITING%'
         ORDER BY id) u;
SELECT take_back_progress_update(id, 2) FROM progress_updates
 WHERE student_id = 'ae500000-0000-0000-0000-0000000000d1' AND original_words LIKE 'DRAFTTAKEN%';
SELECT set_config('request.jwt.claims', '', true);

UPDATE progress_updates
   SET written_at = app_now() - CASE split_part(original_words, ' ', 1)
         WHEN 'DRAFTORIGINAL' THEN interval '5 days' WHEN 'Glides' THEN interval '35 days'
         WHEN 'DRAFTREFUSED' THEN interval '20 days' WHEN 'DRAFTTAKEN' THEN interval '10 days' ELSE interval '1 day' END
 WHERE student_id = 'ae500000-0000-0000-0000-0000000000d1';

INSERT INTO progress_updates (id, tenant_id, student_id, coach_id, coach_name, written_by, written_at,
                              original_words, shared_words, status)
SELECT ('ae500000-0000-0000-0000-0000000060' || lpad(n::text, 2, '0'))::uuid, 'ae500000-0000-0000-7000-000000000001',
       'ae500000-0000-0000-0000-0000000000d2', co.id, 'Coach Reef', co.profile_id, app_now() - n * interval '7 days',
       'Ben note ' || lpad(n::text, 2, '0'), 'Ben note ' || lpad(n::text, 2, '0'), 'shared'
  FROM coaches co, generate_series(1, 12) n
 WHERE co.profile_id = 'ae500000-0000-0000-0000-0000000000a2';

INSERT INTO progress_updates (id, tenant_id, student_id, coach_id, coach_name, written_by, written_at,
                              original_words, shared_words, status)
SELECT 'ae500000-0000-0000-0000-000000006101', 'ae500000-0000-0000-7000-000000000001',
       'ae500000-0000-0000-0000-0000000000d3', co.id, 'Coach Reef', co.profile_id, app_now() - interval '200 days',
       'OLDSCHOOL words', 'OLDSCHOOL words', 'shared'
  FROM coaches co WHERE co.profile_id = 'ae500000-0000-0000-0000-0000000000a2';

DO $$
DECLARE
  v_got text;
BEGIN
  SELECT (SELECT string_agg(status || count, ',' ORDER BY status)
            FROM (SELECT status, count(*) FROM progress_updates WHERE student_id = 'ae500000-0000-0000-0000-0000000000d1' GROUP BY status) x)
      || '|' || (SELECT count(*) FROM progress_updates WHERE student_id = 'ae500000-0000-0000-0000-0000000000d2' AND status = 'shared')
      || '|' || (SELECT count(*) FROM progress_update_views v JOIN progress_updates u ON u.id = v.update_id WHERE u.student_id::text LIKE 'ae500000-%')
      || '|' || (SELECT count(*) FROM student_grade_history WHERE student_id = 'ae500000-0000-0000-0000-0000000000d1')
      || '|' || (SELECT count(*) FROM student_level_history WHERE student_id = 'ae500000-0000-0000-0000-0000000000d1')
      || '|' || (SELECT count(*) FROM parent_students WHERE student_id::text LIKE 'ae500000-%')
      || '|' || (SELECT string_agg(is_active::text, ',' ORDER BY tenant_id) FROM parent_tenants WHERE tenant_id::text LIKE 'ae500000-%')
      || '|' || (SELECT role::text FROM profiles WHERE id = 'ae500000-0000-0000-0000-0000000000a2')
    INTO v_got;
  IF v_got IS DISTINCT FROM 'not_shared1,shared2,taken_back1,waiting1|12|0|3|1|3|true,false|coach' THEN
    RAISE EXCEPTION 'fixture: got %', v_got;
  END IF;
END $$;

COMMIT;
