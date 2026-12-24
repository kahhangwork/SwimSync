\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('17000000-0000-0000-0000-000000000001','progress-coach','ProgressCoach Swim','SWIM-PRGC')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
 ('00000000-0000-0000-0000-000000000000','17000000-0000-0000-0000-0000000000a1',
  'authenticated','authenticated','progress-coach-coach@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Robin Sample","role":"coach","tenant_id":"17000000-0000-0000-0000-000000000001"}',
  app_now(), app_now(), '','','',''),
 ('00000000-0000-0000-0000-000000000000','17000000-0000-0000-0000-0000000000a2',
  'authenticated','authenticated','progress-coach-owner@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Morgan Sample","role":"tenant_admin","is_coach":true,"tenant_id":"17000000-0000-0000-0000-000000000001"}',
  app_now(), app_now(), '','','','')
ON CONFLICT (id) DO NOTHING;

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('17000000-0000-0000-0000-00000000cc01','17000000-0000-0000-0000-000000000001','ProgressCoach Group')
ON CONFLICT (id) DO NOTHING;

INSERT INTO locations (id, tenant_id, name)
VALUES ('17000000-0000-0000-0000-0000000010c1','17000000-0000-0000-0000-000000000001','ProgressCoach Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO tenant_levels (id, tenant_id, label, sort_order)
VALUES ('17000000-0000-0000-0000-000000000041','17000000-0000-0000-0000-000000000001','Seahorse',1),
       ('17000000-0000-0000-0000-000000000042','17000000-0000-0000-0000-000000000001','Dolphin',2)
ON CONFLICT (id) DO NOTHING;

INSERT INTO tenant_level_skills (id, level_id, label, sort_order)
VALUES ('17000000-0000-0000-0000-000000000051','17000000-0000-0000-0000-000000000042','Aeroplane Kick',1),
('17000000-0000-0000-0000-000000000052','17000000-0000-0000-0000-000000000042','Torpedo Glide',2),
('17000000-0000-0000-0000-000000000053','17000000-0000-0000-0000-000000000042','Streamline Float',3),
('17000000-0000-0000-0000-000000000054','17000000-0000-0000-0000-000000000042','Side Breathing',4),
('17000000-0000-0000-0000-000000000055','17000000-0000-0000-0000-000000000042','Treading Water',5),
('17000000-0000-0000-0000-000000000056','17000000-0000-0000-0000-000000000042','Front Crawl Arms',6)
ON CONFLICT (id) DO NOTHING;

DELETE FROM attendance WHERE lesson_session_id IN
  (SELECT id FROM lesson_sessions WHERE class_id::text LIKE '17000000-%');
DELETE FROM audit_log WHERE tenant_id = '17000000-0000-0000-0000-000000000001'
  OR entity_id::text LIKE '17000000-%'
  OR entity_id IN (SELECT id FROM lesson_sessions WHERE class_id::text LIKE '17000000-%');
DELETE FROM lesson_sessions WHERE class_id::text LIKE '17000000-%';
DELETE FROM progress_updates WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM progress_spread_dates WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM student_skill_progress WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM student_grade_history WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM student_level_history WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM class_shadow_coaches WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE '17000000-%';

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id, is_active)
SELECT v.id, '17000000-0000-0000-0000-000000000001', co.id, v.title,
       lower(trim(to_char(app_today() + v.ahead, 'FMDay')))::day_of_week,
       v.st::time, v.et::time, '17000000-0000-0000-0000-0000000010c1', 30.00,
       '17000000-0000-0000-0000-00000000cc01', TRUE
  FROM (VALUES
    ('17000000-0000-0000-0000-0000000000c1'::uuid,'Dolphins','17000000-0000-0000-0000-0000000000a1'::uuid,0,'16:00','16:45'),
    ('17000000-0000-0000-0000-0000000000c2'::uuid,'Turtles', '17000000-0000-0000-0000-0000000000a1'::uuid,1,'17:00','17:45'),
    ('17000000-0000-0000-0000-0000000000c3'::uuid,'Squad',   '17000000-0000-0000-0000-0000000000a2'::uuid,2,'09:00','09:45')
  ) AS v(id, title, coach, ahead, st, et)
  JOIN coaches co ON co.profile_id = v.coach
ON CONFLICT (id) DO UPDATE SET day_of_week = EXCLUDED.day_of_week, is_active = TRUE;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active, level_id, date_of_birth)
VALUES
  ('17000000-0000-0000-0000-0000000000d1','Ava Sample','17000000-0000-0000-0000-000000000001','assigned',TRUE,'17000000-0000-0000-0000-000000000042', app_today() - 2919),
  ('17000000-0000-0000-0000-0000000000d2','Bartholomew Montgomery Sample','17000000-0000-0000-0000-000000000001','assigned',TRUE,'17000000-0000-0000-0000-000000000042', app_today() - 2500),
  ('17000000-0000-0000-0000-0000000000d3','Kai Sample','17000000-0000-0000-0000-000000000001','assigned',TRUE,'17000000-0000-0000-0000-000000000042', app_today() - 2300),
  ('17000000-0000-0000-0000-0000000000d4','Emma Sample','17000000-0000-0000-0000-000000000001','assigned',TRUE,'17000000-0000-0000-0000-000000000042', app_today() - 3100),
  ('17000000-0000-0000-0000-0000000000d5','Chloe Sample','17000000-0000-0000-0000-000000000001','assigned',TRUE,'17000000-0000-0000-0000-000000000042', app_today() - 2700),
  ('17000000-0000-0000-0000-0000000000d6','Ethan Sample','17000000-0000-0000-0000-000000000001','assigned',TRUE,'17000000-0000-0000-0000-000000000042', app_today() - 2650),
  ('17000000-0000-0000-0000-0000000000d7','Noah Sample','17000000-0000-0000-0000-000000000001','assigned',TRUE,'17000000-0000-0000-0000-000000000042', app_today() - 2750)
ON CONFLICT (id) DO UPDATE SET is_active = TRUE, assignment_status = 'assigned', level_id = EXCLUDED.level_id;
DELETE FROM student_level_history WHERE tenant_id = '17000000-0000-0000-0000-000000000001';

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
VALUES
  ('17000000-0000-0000-0000-0000000000d1','17000000-0000-0000-0000-0000000000c1', TRUE, app_now() - interval '240 days'),
  ('17000000-0000-0000-0000-0000000000d2','17000000-0000-0000-0000-0000000000c2', TRUE, app_now() - interval '240 days'),
  ('17000000-0000-0000-0000-0000000000d3','17000000-0000-0000-0000-0000000000c1', TRUE, app_now() - interval '240 days'),
  ('17000000-0000-0000-0000-0000000000d4','17000000-0000-0000-0000-0000000000c2', TRUE, app_now() - interval '240 days'),
  ('17000000-0000-0000-0000-0000000000d5','17000000-0000-0000-0000-0000000000c2', TRUE, app_now() - interval '240 days'),
  ('17000000-0000-0000-0000-0000000000d6','17000000-0000-0000-0000-0000000000c1', TRUE, app_now() - interval '240 days'),
  ('17000000-0000-0000-0000-0000000000d7','17000000-0000-0000-0000-0000000000c3', TRUE, app_now() - interval '240 days');

INSERT INTO class_shadow_coaches (id, tenant_id, class_id, coach_id, effective_from, effective_to, assigned_by)
SELECT '17000000-0000-0000-0000-0000000005a1','17000000-0000-0000-0000-000000000001','17000000-0000-0000-0000-0000000000c3', co.id, app_today() - 30, NULL, NULL
  FROM coaches co WHERE co.profile_id = '17000000-0000-0000-0000-0000000000a1';

INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
VALUES
  ('17000000-0000-0000-0000-000000000001','17000000-0000-0000-0000-0000000000d1','17000000-0000-0000-0000-000000000051',(SELECT id FROM skill_grade_levels WHERE tenant_id = '17000000-0000-0000-0000-000000000001' AND label = 'Mastered')),
  ('17000000-0000-0000-0000-000000000001','17000000-0000-0000-0000-0000000000d1','17000000-0000-0000-0000-000000000052',(SELECT id FROM skill_grade_levels WHERE tenant_id = '17000000-0000-0000-0000-000000000001' AND label = 'Mastered')),
  ('17000000-0000-0000-0000-000000000001','17000000-0000-0000-0000-0000000000d1','17000000-0000-0000-0000-000000000053',(SELECT id FROM skill_grade_levels WHERE tenant_id = '17000000-0000-0000-0000-000000000001' AND label = 'Mastered')),
  ('17000000-0000-0000-0000-000000000001','17000000-0000-0000-0000-0000000000d1','17000000-0000-0000-0000-000000000054',(SELECT id FROM skill_grade_levels WHERE tenant_id = '17000000-0000-0000-0000-000000000001' AND label = 'Developing'));
DELETE FROM student_grade_history WHERE tenant_id = '17000000-0000-0000-0000-000000000001';

INSERT INTO student_grade_history (tenant_id, student_id, skill_id, skill_label, from_grade_id, from_label, to_grade_id, to_label, source, changed_at)
VALUES
  ('17000000-0000-0000-0000-000000000001','17000000-0000-0000-0000-0000000000d1','17000000-0000-0000-0000-000000000051','Aeroplane Kick',(SELECT id FROM skill_grade_levels WHERE tenant_id = '17000000-0000-0000-0000-000000000001' AND label = 'Competent'),'Competent',(SELECT id FROM skill_grade_levels WHERE tenant_id = '17000000-0000-0000-0000-000000000001' AND label = 'Mastered'),'Mastered','graded', app_now() - interval '211 days'),
  ('17000000-0000-0000-0000-000000000001','17000000-0000-0000-0000-0000000000d1','17000000-0000-0000-0000-000000000052','Torpedo Glide',(SELECT id FROM skill_grade_levels WHERE tenant_id = '17000000-0000-0000-0000-000000000001' AND label = 'Developing'),'Developing',(SELECT id FROM skill_grade_levels WHERE tenant_id = '17000000-0000-0000-0000-000000000001' AND label = 'Mastered'),'Mastered','graded', app_now() - interval '118 days'),
  ('17000000-0000-0000-0000-000000000001','17000000-0000-0000-0000-0000000000d1','17000000-0000-0000-0000-000000000054','Side Breathing',NULL,NULL,(SELECT id FROM skill_grade_levels WHERE tenant_id = '17000000-0000-0000-0000-000000000001' AND label = 'Developing'),'Developing','graded', app_now() - interval '118 days');

INSERT INTO student_level_history (tenant_id, student_id, from_level_id, from_label, to_level_id, to_label, source, changed_at)
VALUES ('17000000-0000-0000-0000-000000000001','17000000-0000-0000-0000-0000000000d1','17000000-0000-0000-0000-000000000041','Seahorse','17000000-0000-0000-0000-000000000042','Dolphin','changed', app_now() - interval '146 days');

INSERT INTO progress_updates (id, tenant_id, student_id, coach_id, coach_name, written_by, written_at, original_words, shared_words, status)
SELECT v.id, '17000000-0000-0000-0000-000000000001', v.sid, co.id, p.full_name, p.id, app_now() - v.ago, v.words, v.words, 'shared'
  FROM (VALUES
    ('17000000-0000-0000-0000-0000000000e1'::uuid,'17000000-0000-0000-0000-0000000000d1'::uuid,'17000000-0000-0000-0000-0000000000a1'::uuid, interval '59 days',
     'Kicks are much stronger now. Next, breathing to the side without lifting her head.'),
    ('17000000-0000-0000-0000-0000000000e2'::uuid,'17000000-0000-0000-0000-0000000000d1'::uuid,'17000000-0000-0000-0000-0000000000a2'::uuid, interval '89 days',
     'Glides 5 metres on her own. Next, keeping her legs straight when she kicks.'),
    ('17000000-0000-0000-0000-0000000000e3'::uuid,'17000000-0000-0000-0000-0000000000d3'::uuid,'17000000-0000-0000-0000-0000000000a1'::uuid, interval '34 days', 'Floats on his own now.'),
    ('17000000-0000-0000-0000-0000000000e4'::uuid,'17000000-0000-0000-0000-0000000000d4'::uuid,'17000000-0000-0000-0000-0000000000a1'::uuid, interval '30 days', 'Blows bubbles with her face in.')
  ) AS v(id, sid, writer, ago, words)
  JOIN profiles p ON p.id = v.writer
  JOIN coaches co ON co.profile_id = v.writer;

UPDATE tenants SET progress_update_every = 1, progress_update_unit = 'month' WHERE id = '17000000-0000-0000-0000-000000000001';
INSERT INTO progress_spread_dates (student_id, tenant_id, due_on, set_at)
VALUES
  ('17000000-0000-0000-0000-0000000000d1','17000000-0000-0000-0000-000000000001', app_today() + (-28), app_now() - interval '1 hour'),
  ('17000000-0000-0000-0000-0000000000d2','17000000-0000-0000-0000-000000000001', app_today() + (-14), app_now() - interval '1 hour'),
  ('17000000-0000-0000-0000-0000000000d3','17000000-0000-0000-0000-000000000001', app_today() + (-4), app_now() - interval '1 hour'),
  ('17000000-0000-0000-0000-0000000000d4','17000000-0000-0000-0000-000000000001', app_today() + (0), app_now() - interval '1 hour'),
  ('17000000-0000-0000-0000-0000000000d5','17000000-0000-0000-0000-000000000001', app_today() + (5), app_now() - interval '1 hour'),
  ('17000000-0000-0000-0000-0000000000d6','17000000-0000-0000-0000-000000000001', app_today() + (12), app_now() - interval '1 hour'),
  ('17000000-0000-0000-0000-0000000000d7','17000000-0000-0000-0000-000000000001', app_today() + (3), app_now() - interval '1 hour');

DO $$
DECLARE v_due text; v_people int; v_grades int; v_today int;
BEGIN
  SELECT string_agg((app_today() - d.due_on)::text, ',' ORDER BY d.due_on, d.student_id) INTO v_due
    FROM private.progress_due('17000000-0000-0000-0000-000000000001') d JOIN coaches co ON co.id = d.coach_id
   WHERE co.profile_id = '17000000-0000-0000-0000-0000000000a1';
  SELECT count(*) INTO v_people FROM profiles p JOIN coaches co ON co.profile_id = p.id
   WHERE (p.id, p.role::text) IN (('17000000-0000-0000-0000-0000000000a1','coach'), ('17000000-0000-0000-0000-0000000000a2','tenant_admin'));
  SELECT count(*) INTO v_grades FROM student_grade_history WHERE tenant_id = '17000000-0000-0000-0000-000000000001';
  SELECT count(*) INTO v_today FROM classes
   WHERE id = '17000000-0000-0000-0000-0000000000c1' AND day_of_week::text = lower(trim(to_char(app_today(), 'FMDay')));
  IF v_due IS DISTINCT FROM '28,14,4,0,-5,-12' OR v_people <> 2 OR v_grades <> 3 OR v_today <> 1 THEN
    RAISE EXCEPTION 'fixture: expected days late 28,14,4,0,-5,-12 / coach and owner 2 / grade rows 3 / a class today 1, got % / % / % / %',
      v_due, v_people, v_grades, v_today;
  END IF;
END $$;

COMMIT;
