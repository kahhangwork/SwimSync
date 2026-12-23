
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES
  ('00000000-0000-0000-0000-000000000000',
   'f0de0000-0000-0000-0000-00000000ad01',
   'authenticated', 'authenticated', 'frontdesk@swimsync.test',
   crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"FD Frontdesk","role":"tenant_admin","tenant_id":"70000000-0000-0000-0000-000000000001"}',
   NOW(), NOW(), '', '', '', '')  -- clock-real: auth.users stamps are real time
ON CONFLICT (id) DO NOTHING;

UPDATE profiles
   SET admin_role_id = (SELECT id FROM tenant_roles
                         WHERE tenant_id = '70000000-0000-0000-0000-000000000001'
                           AND standard_key = 'front_desk')
 WHERE id = 'f0de0000-0000-0000-0000-00000000ad01';

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000','f0de0000-0000-0000-0000-0000000000c1',
  'authenticated','authenticated','fd-coach-wen@swimsync.test',
  crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"FD Coach Wen","role":"coach","tenant_id":"70000000-0000-0000-0000-000000000001"}',
  NOW(), NOW(), '', '', '', ''  -- clock-real: auth.users stamps are real time
) ON CONFLICT (id) DO NOTHING;

INSERT INTO locations (id, tenant_id, name) VALUES
  ('f0de0000-0000-0000-0000-0000000010c1','70000000-0000-0000-0000-000000000001','FD Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (
  id, coach_id, title, day_of_week, start_time, end_time,
  location_id, price_per_lesson, category_id, capacity, colour
)
SELECT v.id, co.id, v.title,
       lower(trim(to_char(app_today() + v.day_offset, 'FMDay')))::day_of_week,
       '07:00'::time, '07:45'::time, 'f0de0000-0000-0000-0000-0000000010c1', 30.00,
       '7c000000-0000-0000-0000-000000000002', 6, 'sky'
FROM coaches co,
     (VALUES
       ('f0de0000-0000-0000-0000-000000000001'::uuid, 'FD Monday Squad', -1),
       ('f0de0000-0000-0000-0000-000000000002'::uuid, 'FD Guest Lane',    0)
     ) AS v(id, title, day_offset)
WHERE co.profile_id = 'f0de0000-0000-0000-0000-0000000000c1'
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active) VALUES
  ('f0de0000-0000-0000-0000-00000000a001','FD Alba', '70000000-0000-0000-0000-000000000001','assigned',   TRUE),
  ('f0de0000-0000-0000-0000-00000000a002','FD Bruno','70000000-0000-0000-0000-000000000001','assigned',   TRUE),
  ('f0de0000-0000-0000-0000-00000000a003','FD Cara', '70000000-0000-0000-0000-000000000001','unassigned', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
SELECT v.sid, 'f0de0000-0000-0000-0000-000000000001', TRUE,
       ((app_today() - 1) + TIME '12:00') AT TIME ZONE 'Asia/Singapore'
FROM (VALUES ('f0de0000-0000-0000-0000-00000000a001'::uuid),
             ('f0de0000-0000-0000-0000-00000000a002'::uuid)) AS v(sid)
WHERE NOT EXISTS (
  SELECT 1 FROM student_class_enrolments e
   WHERE e.student_id = v.sid AND e.class_id = 'f0de0000-0000-0000-0000-000000000001'
);

DO $$
DECLARE
  t      uuid := '70000000-0000-0000-0000-000000000001';
  d      date := app_today() - 1;
  v_role uuid;
  v_bad  text;
  n      int;
BEGIN
  SELECT id INTO v_role FROM tenant_roles WHERE tenant_id = t AND standard_key = 'front_desk';
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'front-desk fixture: the seed tenant has no standard Front desk role';
  END IF;
  SELECT string_agg(area || '=' || level, ', ' ORDER BY area) INTO v_bad
    FROM tenant_role_permissions
   WHERE role_id = v_role
     AND NOT ((area = 'operations' AND level = 'edit')
           OR (area = 'pricing' AND level = 'view')
           OR (area IN ('profile','admins','billing','packages','wages','accounting') AND level = 'none'));
  SELECT count(*) INTO n FROM tenant_role_permissions WHERE role_id = v_role;
  IF v_bad IS NOT NULL OR n <> 8 THEN
    RAISE EXCEPTION 'front-desk fixture: Front desk is not Operations=Edit + Pricing=View + all else None (% rows; off: %)', n, v_bad;
  END IF;
  IF (SELECT admin_role_id FROM profiles WHERE id = 'f0de0000-0000-0000-0000-00000000ad01') IS DISTINCT FROM v_role THEN
    RAISE EXCEPTION 'front-desk fixture: the persona is not on the Front desk role';
  END IF;
  IF EXISTS (SELECT 1 FROM tenants WHERE id = t AND owner_profile_id = 'f0de0000-0000-0000-0000-00000000ad01') THEN
    RAISE EXCEPTION 'front-desk fixture: the persona became the OWNER — owners pass every area';
  END IF;

  IF d < markable_floor(t) THEN
    RAISE EXCEPTION 'front-desk fixture: lesson date % is before the marking floor %', d, markable_floor(t);
  END IF;

  SELECT count(*) INTO n FROM classes c
   WHERE c.id::text LIKE 'f0de0000-%'
     AND EXISTS (SELECT 1 FROM class_rates r JOIN coaches co ON co.id = r.paid_coach_id
                  WHERE r.class_id = c.id AND r.effective_from <= d
                    AND co.profile_id = 'f0de0000-0000-0000-0000-0000000000c1');
  IF n <> 2 THEN
    RAISE EXCEPTION 'front-desk fixture: expected 2 classes paid to FD Coach Wen on %, got %', d, n;
  END IF;

  SELECT count(*) INTO n FROM student_class_enrolments
   WHERE class_id = 'f0de0000-0000-0000-0000-000000000001'
     AND (enrolled_at AT TIME ZONE 'Asia/Singapore')::date = d;
  IF n <> 2 THEN
    RAISE EXCEPTION 'front-desk fixture: expected 2 enrolments starting %, got %', d, n;
  END IF;
END $$;

SELECT
  (SELECT count(*) FROM classes WHERE id::text LIKE 'f0de0000-%')                        AS classes,
  (SELECT count(*) FROM students WHERE id::text LIKE 'f0de0000-%')                       AS kids,
  (SELECT count(*) FROM student_class_enrolments WHERE class_id::text LIKE 'f0de0000-%') AS enrolments,
  (SELECT r.name FROM profiles p JOIN tenant_roles r ON r.id = p.admin_role_id
    WHERE p.id = 'f0de0000-0000-0000-0000-00000000ad01')                                 AS role;
