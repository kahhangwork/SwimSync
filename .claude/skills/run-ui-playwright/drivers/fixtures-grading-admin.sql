
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('c3000000-0000-0000-0000-000000000001','grading-admin','GradAdm Swim','SWIM-GRAD')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES ('00000000-0000-0000-0000-000000000000','c3000000-0000-0000-0000-0000000000a1',
  'authenticated','authenticated','grading-admin-owner@swimsync.test',
  crypt('password123', gen_salt('bf')), now(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"GradAdm Owner","role":"tenant_admin","is_coach":true,"tenant_id":"c3000000-0000-0000-0000-000000000001"}',
  now(), now(), '','','','')  -- clock-real: auth.users stamps are real time
ON CONFLICT (id) DO NOTHING;

UPDATE tenants SET owner_profile_id = 'c3000000-0000-0000-0000-0000000000a1'
 WHERE id = 'c3000000-0000-0000-0000-000000000001'
   AND owner_profile_id IS DISTINCT FROM 'c3000000-0000-0000-0000-0000000000a1';

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('c3000000-0000-0000-0000-00000000cc01','c3000000-0000-0000-0000-000000000001','GradAdm Group')
ON CONFLICT (id) DO NOTHING;

INSERT INTO locations (id, tenant_id, name)
VALUES ('c3000000-0000-0000-0000-0000000010c1','c3000000-0000-0000-0000-000000000001','GradAdm Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id, is_active)
SELECT v.id, 'c3000000-0000-0000-0000-000000000001', co.id, v.title,
       v.dow::day_of_week, v.st::time, v.et::time,
       'c3000000-0000-0000-0000-0000000010c1', v.price,
       'c3000000-0000-0000-0000-00000000cc01', TRUE
  FROM (VALUES
    ('c3000000-0000-0000-0000-0000000000c1'::uuid,'GradAdm Tuesday','tuesday','09:00','10:00',30.00),
    ('c3000000-0000-0000-0000-0000000000c2'::uuid,'GradAdm Thursday','thursday','09:00','10:00',35.00),
    ('c3000000-0000-0000-0000-0000000000c3'::uuid,'GradAdm Saturday','saturday','09:00','10:00',40.00)
  ) AS v(id, title, dow, st, et, price)
  JOIN coaches co ON co.profile_id = 'c3000000-0000-0000-0000-0000000000a1'
ON CONFLICT (id) DO NOTHING;

INSERT INTO tenant_levels (id, tenant_id, label, sort_order, note)
VALUES
  ('c3000000-0000-0000-0000-0000000001e1','c3000000-0000-0000-0000-000000000001','GradAdm Level One',1,NULL),
  ('c3000000-0000-0000-0000-0000000001e2','c3000000-0000-0000-0000-000000000001','GradAdm Level Two',2,NULL),
  ('c3000000-0000-0000-0000-0000000001e3','c3000000-0000-0000-0000-000000000001','GradAdm Level Three',3,NULL)
ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, sort_order = EXCLUDED.sort_order, note = NULL;

INSERT INTO tenant_level_skills (id, level_id, label, sort_order)
VALUES
  ('c3000000-0000-0000-0000-0000000005a1','c3000000-0000-0000-0000-0000000001e1','GradAdm Float',1),
  ('c3000000-0000-0000-0000-0000000005a2','c3000000-0000-0000-0000-0000000001e1','GradAdm Glide',2),
  ('c3000000-0000-0000-0000-0000000005b1','c3000000-0000-0000-0000-0000000001e2','GradAdm Kick',1),
  ('c3000000-0000-0000-0000-0000000005c1','c3000000-0000-0000-0000-0000000001e3','GradAdm Tread',1),
  ('c3000000-0000-0000-0000-0000000005c2','c3000000-0000-0000-0000-0000000001e3','GradAdm Dive',2),
  ('c3000000-0000-0000-0000-0000000005c3','c3000000-0000-0000-0000-0000000001e3','GradAdm Scull',3)
ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, sort_order = EXCLUDED.sort_order;

DELETE FROM skill_grade_levels
 WHERE tenant_id = 'c3000000-0000-0000-0000-000000000001'
   AND label NOT IN ('Developing','Competent','Mastered');

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active,
                      level_id, provisional_contact_phone)
VALUES
  ('c3000000-0000-0000-0000-0000000000d1','GradAdm Trialkid','c3000000-0000-0000-0000-000000000001','unassigned',TRUE,NULL,'+6591230001'),
  ('c3000000-0000-0000-0000-0000000000d2','GradAdm Twoclass','c3000000-0000-0000-0000-000000000001','assigned',TRUE,NULL,NULL),
  ('c3000000-0000-0000-0000-0000000000d3','GradAdm Promo','c3000000-0000-0000-0000-000000000001','assigned',TRUE,'c3000000-0000-0000-0000-0000000001e1',NULL),
  ('c3000000-0000-0000-0000-0000000000d4','GradAdm Held','c3000000-0000-0000-0000-000000000001','assigned',TRUE,'c3000000-0000-0000-0000-0000000001e1',NULL),
  ('c3000000-0000-0000-0000-0000000000d5','GradAdm Modalkid','c3000000-0000-0000-0000-000000000001','assigned',TRUE,'c3000000-0000-0000-0000-0000000001e1',NULL)
ON CONFLICT (id) DO UPDATE SET assignment_status = EXCLUDED.assignment_status,
                               level_id = EXCLUDED.level_id;

DELETE FROM makeup_bookings    WHERE student_id = 'c3000000-0000-0000-0000-0000000000d2';
DELETE FROM student_class_enrolments WHERE student_id = 'c3000000-0000-0000-0000-0000000000d1';
DELETE FROM student_skill_progress
 WHERE student_id IN ('c3000000-0000-0000-0000-0000000000d3','c3000000-0000-0000-0000-0000000000d5');
DELETE FROM student_grade_history
 WHERE student_id IN ('c3000000-0000-0000-0000-0000000000d3','c3000000-0000-0000-0000-0000000000d5');

INSERT INTO student_class_enrolments (student_id, class_id, is_active)
SELECT v.sid, v.cid, TRUE
  FROM (VALUES
    ('c3000000-0000-0000-0000-0000000000d2'::uuid,'c3000000-0000-0000-0000-0000000000c1'::uuid),
    ('c3000000-0000-0000-0000-0000000000d2'::uuid,'c3000000-0000-0000-0000-0000000000c2'::uuid),
    ('c3000000-0000-0000-0000-0000000000d3'::uuid,'c3000000-0000-0000-0000-0000000000c3'::uuid),
    ('c3000000-0000-0000-0000-0000000000d4'::uuid,'c3000000-0000-0000-0000-0000000000c3'::uuid),
    ('c3000000-0000-0000-0000-0000000000d5'::uuid,'c3000000-0000-0000-0000-0000000000c3'::uuid)
  ) AS v(sid, cid)
 WHERE NOT EXISTS (SELECT 1 FROM student_class_enrolments e
                    WHERE e.student_id = v.sid AND e.class_id = v.cid AND e.is_active);

DELETE FROM trial_bookings WHERE student_id = 'c3000000-0000-0000-0000-0000000000d1';
INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by)
SELECT 'c3000000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-0000000000d1',
       'c3000000-0000-0000-0000-0000000000c1', v.d,
       'c3000000-0000-0000-0000-00000000cc01', 'c3000000-0000-0000-0000-0000000000a1'
  FROM (SELECT app_today() AS t) sg,
  LATERAL (VALUES
    (sg.t - ((EXTRACT(DOW FROM sg.t)::int - 2 + 7) % 7)
          - CASE WHEN EXTRACT(DOW FROM sg.t)::int = 2 THEN 7 ELSE 0 END),
    (sg.t + ((2 - EXTRACT(DOW FROM sg.t)::int + 7) % 7)
          + CASE WHEN EXTRACT(DOW FROM sg.t)::int = 2 THEN 7 ELSE 0 END)
  ) AS v(d);

INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
SELECT 'c3000000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-0000000000d3', s.id,
       (SELECT id FROM skill_grade_levels WHERE tenant_id = 'c3000000-0000-0000-0000-000000000001'
         ORDER BY rank DESC LIMIT 1)
  FROM tenant_level_skills s WHERE s.level_id = 'c3000000-0000-0000-0000-0000000001e1';

ALTER TABLE student_skill_progress DISABLE TRIGGER trg_skill_progress_tenant;
ALTER TABLE student_skill_progress DISABLE TRIGGER trg_record_grade_history;
UPDATE student_skill_progress SET graded_at = app_now() - interval '90 days'
 WHERE student_id = 'c3000000-0000-0000-0000-0000000000d3';
ALTER TABLE student_skill_progress ENABLE TRIGGER trg_skill_progress_tenant;
ALTER TABLE student_skill_progress ENABLE TRIGGER trg_record_grade_history;
UPDATE student_grade_history SET changed_at = app_now() - interval '90 days'
 WHERE student_id = 'c3000000-0000-0000-0000-0000000000d3';

INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
SELECT 'c3000000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-0000000000d4',
       'c3000000-0000-0000-0000-0000000005a1',
       (SELECT id FROM skill_grade_levels WHERE tenant_id = 'c3000000-0000-0000-0000-000000000001'
         ORDER BY rank ASC LIMIT 1)
 WHERE NOT EXISTS (SELECT 1 FROM student_skill_progress
                    WHERE student_id = 'c3000000-0000-0000-0000-0000000000d4'
                      AND skill_id = 'c3000000-0000-0000-0000-0000000005a1');

DO $$
DECLARE v_scale int; v_trials int; v_homes int;
BEGIN
  SELECT count(*) INTO v_scale FROM skill_grade_levels WHERE tenant_id = 'c3000000-0000-0000-0000-000000000001';
  SELECT count(*) INTO v_trials FROM trial_bookings
   WHERE student_id = 'c3000000-0000-0000-0000-0000000000d1' AND cancelled_at IS NULL;
  SELECT count(*) INTO v_homes FROM student_class_enrolments
   WHERE student_id = 'c3000000-0000-0000-0000-0000000000d2' AND is_active;
  IF v_scale <> 3 OR v_trials <> 2 OR v_homes <> 2 THEN
    RAISE EXCEPTION 'fixture: expected scale 3 / live trials 2 / Twoclass homes 2, got % / % / %',
      v_scale, v_trials, v_homes;
  END IF;
END $$;

COMMIT;
