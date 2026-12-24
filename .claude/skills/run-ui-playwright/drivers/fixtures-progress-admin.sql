\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('e6a10000-0000-0000-0000-000000000001','progress-admin','ProgAdm Swim','SWIM-PGAD')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id::uuid, 'authenticated', 'authenticated', v.email,
       crypt('password123', gen_salt('bf')), app_now(), '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('full_name', v.name, 'role', v.role, 'tenant_id', 'e6a10000-0000-0000-0000-000000000001')
         || CASE WHEN v.role = 'tenant_admin' THEN '{"is_coach":false}'::jsonb ELSE '{}'::jsonb END,
       app_now(), app_now(), '', '', '', ''
  FROM (VALUES
    ('e6a10000-0000-0000-0000-0000000000a1','progress-admin-owner@swimsync.test', 'ProgAdm Owner', 'tenant_admin'),
    ('e6a10000-0000-0000-0000-0000000000a2','progress-admin-viewer@swimsync.test','ProgAdm Viewer','tenant_admin'),
    ('e6a10000-0000-0000-0000-0000000000b1','progress-admin-pike@swimsync.test',  'ProgAdm Pike',  'coach'),
    ('e6a10000-0000-0000-0000-0000000000b2','progress-admin-reed@swimsync.test',  'ProgAdm Reed',  'coach')
  ) AS v(id, email, name, role)
ON CONFLICT (id) DO NOTHING;

UPDATE tenants SET owner_profile_id = 'e6a10000-0000-0000-0000-0000000000a1', progress_update_every = NULL, progress_update_unit = NULL
 WHERE id = 'e6a10000-0000-0000-0000-000000000001';

INSERT INTO tenant_roles (id, tenant_id, name)
VALUES ('e6a10000-0000-0000-0000-0000000000e1','e6a10000-0000-0000-0000-000000000001','ProgAdm View only')
ON CONFLICT (id) DO NOTHING;
INSERT INTO tenant_role_permissions (role_id, area, level)
SELECT 'e6a10000-0000-0000-0000-0000000000e1', v.area::admin_area, v.level::admin_level
  FROM (VALUES ('operations','view'),('billing','none'),('profile','none'),('admins','none'),
               ('pricing','none'),('packages','none'),('wages','none'),('accounting','none')) AS v(area, level)
ON CONFLICT (role_id, area) DO UPDATE SET level = EXCLUDED.level;
UPDATE profiles SET admin_role_id = 'e6a10000-0000-0000-0000-0000000000e1' WHERE id = 'e6a10000-0000-0000-0000-0000000000a2';

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('e6a10000-0000-0000-0000-00000000cc01','e6a10000-0000-0000-0000-000000000001','ProgAdm Group')
ON CONFLICT (id) DO NOTHING;
INSERT INTO locations (id, tenant_id, name)
VALUES ('e6a10000-0000-0000-0000-0000000010c1','e6a10000-0000-0000-0000-000000000001','ProgAdm Pool')
ON CONFLICT (id) DO NOTHING;
INSERT INTO tenant_levels (id, tenant_id, label, sort_order)
VALUES ('e6a10000-0000-0000-0000-0000000001e1','e6a10000-0000-0000-0000-000000000001','ProgAdm Minnow',1),
       ('e6a10000-0000-0000-0000-0000000001e2','e6a10000-0000-0000-0000-000000000001','ProgAdm Marlin',2)
ON CONFLICT (id) DO NOTHING;
INSERT INTO tenant_level_skills (id, level_id, label, sort_order)
VALUES ('e6a10000-0000-0000-0000-0000000005c1','e6a10000-0000-0000-0000-0000000001e2','ProgAdm Glide',1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id, is_active)
SELECT v.id::uuid, 'e6a10000-0000-0000-0000-000000000001', co.id, v.title,
       lower(trim(to_char(app_today() + 2, 'FMDay')))::day_of_week, v.starts::time, v.ends::time,
       'e6a10000-0000-0000-0000-0000000010c1', 30.00, 'e6a10000-0000-0000-0000-00000000cc01', TRUE
  FROM (VALUES
    ('e6a10000-0000-0000-0000-0000000000c1','ProgAdm Lane One','e6a10000-0000-0000-0000-0000000000b1','09:00','09:45'),
    ('e6a10000-0000-0000-0000-0000000000c2','ProgAdm Lane Two','e6a10000-0000-0000-0000-0000000000b2','10:00','10:45')
  ) AS v(id, title, coach, starts, ends)
  JOIN coaches co ON co.profile_id = v.coach::uuid
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active, level_id)
VALUES ('e6a10000-0000-0000-0000-0000000000d1','PA Alder', 'e6a10000-0000-0000-0000-000000000001','assigned',TRUE,NULL),
       ('e6a10000-0000-0000-0000-0000000000d2','PA Birch', 'e6a10000-0000-0000-0000-000000000001','assigned',TRUE,NULL),
       ('e6a10000-0000-0000-0000-0000000000d3','PA Cedar', 'e6a10000-0000-0000-0000-000000000001','assigned',TRUE,NULL),
       ('e6a10000-0000-0000-0000-0000000000d4','PA Dogwood','e6a10000-0000-0000-0000-000000000001','assigned',TRUE,NULL),
       ('e6a10000-0000-0000-0000-0000000000d5','PA Elm',   'e6a10000-0000-0000-0000-000000000001','assigned',TRUE,NULL),
       ('e6a10000-0000-0000-0000-0000000000d6','PA Fir',   'e6a10000-0000-0000-0000-000000000001','assigned',TRUE,'e6a10000-0000-0000-0000-0000000001e1')
ON CONFLICT (id) DO NOTHING;

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
SELECT s.id, CASE WHEN s.full_name = 'PA Fir' THEN 'e6a10000-0000-0000-0000-0000000000c2'::uuid
                  ELSE 'e6a10000-0000-0000-0000-0000000000c1'::uuid END,
       TRUE, ((app_today() - 90) + TIME '12:00') AT TIME ZONE 'Asia/Singapore'
  FROM students s
 WHERE s.tenant_id = 'e6a10000-0000-0000-0000-000000000001'
   AND NOT EXISTS (SELECT 1 FROM student_class_enrolments e WHERE e.student_id = s.id);

DELETE FROM progress_updates WHERE tenant_id = 'e6a10000-0000-0000-0000-000000000001';
INSERT INTO progress_updates (id, tenant_id, student_id, coach_id, coach_name, written_by, written_at, original_words, status)
SELECT v.id::uuid, 'e6a10000-0000-0000-0000-000000000001', v.student::uuid, co.id, p.full_name, p.id,
       ((app_today() - v.days) + TIME '12:00') AT TIME ZONE 'Asia/Singapore', v.words, 'waiting'
  FROM (VALUES
    ('e6a10000-0000-0000-0000-0000000000f4','e6a10000-0000-0000-0000-0000000000d4','e6a10000-0000-0000-0000-0000000000b1',2,'Blows bubbles for five seconds. Next, a front float.'),
    ('e6a10000-0000-0000-0000-0000000000f1','e6a10000-0000-0000-0000-0000000000d1','e6a10000-0000-0000-0000-0000000000b1',5,'kicks alot stronger now, next breathing to the side'),
    ('e6a10000-0000-0000-0000-0000000000f3','e6a10000-0000-0000-0000-0000000000d3','e6a10000-0000-0000-0000-0000000000b1',3,'Tired today.'),
    ('e6a10000-0000-0000-0000-0000000000f2','e6a10000-0000-0000-0000-0000000000d2','e6a10000-0000-0000-0000-0000000000b1',4,'Glides three metres.'),
    ('e6a10000-0000-0000-0000-0000000000f6','e6a10000-0000-0000-0000-0000000000d6','e6a10000-0000-0000-0000-0000000000b2',60,'gud push off the wall')
  ) AS v(id, student, coach, days, words)
  JOIN profiles p ON p.id = v.coach::uuid
  JOIN coaches co ON co.profile_id = p.id;

UPDATE progress_updates SET status = 'shared', shared_words = 'Good push off the wall.', version = 2
 WHERE id = 'e6a10000-0000-0000-0000-0000000000f6';
UPDATE progress_update_versions v
   SET changed_at = u.written_at + (v.version - 1) * interval '1 day',
       changed_by = CASE WHEN v.version = 1 THEN u.written_by ELSE 'e6a10000-0000-0000-0000-0000000000a1'::uuid END
  FROM progress_updates u
 WHERE u.id = v.update_id AND u.tenant_id = 'e6a10000-0000-0000-0000-000000000001';

UPDATE students SET level_id = 'e6a10000-0000-0000-0000-0000000001e2' WHERE id = 'e6a10000-0000-0000-0000-0000000000d6';
INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
SELECT 'e6a10000-0000-0000-0000-000000000001', 'e6a10000-0000-0000-0000-0000000000d6', 'e6a10000-0000-0000-0000-0000000005c1', g.id
  FROM skill_grade_levels g
 WHERE g.tenant_id = 'e6a10000-0000-0000-0000-000000000001'
   AND NOT EXISTS (SELECT 1 FROM student_skill_progress p WHERE p.student_id = 'e6a10000-0000-0000-0000-0000000000d6')
 ORDER BY g.rank LIMIT 1;

DO $$
DECLARE
  t CONSTANT uuid := 'e6a10000-0000-0000-0000-000000000001';
  v_waiting int; v_kids int; v_levels int; v_grades int; v_admins int; v_versions int;
BEGIN
  SELECT count(*) INTO v_waiting FROM progress_updates WHERE tenant_id = t AND status = 'waiting';
  SELECT count(*) INTO v_kids FROM private.progress_due(t);
  SELECT count(*) INTO v_levels FROM student_level_history WHERE tenant_id = t AND source = 'changed';
  SELECT count(*) INTO v_grades FROM student_grade_history WHERE tenant_id = t;
  SELECT count(*) INTO v_versions FROM progress_update_versions WHERE update_id = 'e6a10000-0000-0000-0000-0000000000f6';
  SELECT count(*) INTO v_admins FROM profiles
   WHERE id IN ('e6a10000-0000-0000-0000-0000000000b1','e6a10000-0000-0000-0000-0000000000b2') AND role <> 'coach';
  IF v_waiting <> 4 OR v_kids <> 6 OR v_levels < 1 OR v_grades < 1 OR v_versions <> 2 OR v_admins <> 0 THEN
    RAISE EXCEPTION 'progress-admin fixture: expected waiting 4 / children 6 / level changes 1+ / grades 1+ / versions 2 / coaches who are admins 0, got % / % / % / % / % / %',
      v_waiting, v_kids, v_levels, v_grades, v_versions, v_admins;
  END IF;
END $$;

COMMIT;
