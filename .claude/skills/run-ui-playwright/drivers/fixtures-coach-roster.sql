
\set ON_ERROR_STOP on

CREATE TEMP TABLE rc AS
WITH t AS (SELECT app_today() AS today)
SELECT
  today,
  (today - 7)                                    AS lesson_date,
  (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
  )[EXTRACT(DOW FROM today)::int + 1]::day_of_week AS lesson_dow,
  CASE
    WHEN date_trunc('month', (today - 7) + 1) = date_trunc('month', (today - 7))
      THEN (today - 7) + 1
    ELSE (today - 7) - 1
  END AS extra_date
FROM t;

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES
  ('00000000-0000-0000-0000-000000000000','c7000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','roster-sub@swimsync.test',
   crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"RosterCov Sub","role":"coach","tenant_id":"70000000-0000-0000-0000-000000000001"}',
   NOW(), NOW(), '', '', '', ''),  -- clock-real: auth.users stamps are real time
  ('00000000-0000-0000-0000-000000000000','c7000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','roster-shadow@swimsync.test',
   crypt('password123', gen_salt('bf')), NOW(),  -- clock-real: auth.users stamps are real time
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"RosterCov Shadow","role":"coach","tenant_id":"70000000-0000-0000-0000-000000000001"}',
   NOW(), NOW(), '', '', '', '')  -- clock-real: auth.users stamps are real time
ON CONFLICT (id) DO NOTHING;

INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
SELECT c.id, v.amt, 60, '2026-01-01', v.rate_role::coach_rate_role
  FROM (VALUES ('c7000000-0000-0000-0000-000000000001'::uuid, 55.00, 'main'),
               ('c7000000-0000-0000-0000-000000000002'::uuid, 15.00, 'shadow'))
         AS v(pid, amt, rate_role)
  JOIN coaches c ON c.profile_id = v.pid
 WHERE NOT EXISTS (
   SELECT 1 FROM coach_rates r
    WHERE r.coach_id = c.id AND r.role = v.rate_role::coach_rate_role);

INSERT INTO locations (id, tenant_id, name) VALUES
  ('c7000000-0000-0000-0000-0000000010c1','70000000-0000-0000-0000-000000000001','RosterCov Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (
  id, coach_id, title, day_of_week, start_time, end_time,
  location_id, price_per_lesson, category_id, tenant_id, is_active
)
SELECT v.id, co.id, v.title, rc.lesson_dow, v.st::time, v.et::time,
       'c7000000-0000-0000-0000-0000000010c1', 40.00,
       '7c000000-0000-0000-0000-000000000002',
       '70000000-0000-0000-0000-000000000001', TRUE
  FROM rc,
       (VALUES ('c7000000-0000-0000-0000-00000000000a'::uuid,'RosterCov Lane',  '14:00','15:00'),
               ('c7000000-0000-0000-0000-00000000000b'::uuid,'RosterCov Second','15:15','16:15')
       ) AS v(id, title, st, et)
  CROSS JOIN coaches co
 WHERE co.profile_id = 'c0000000-0000-0000-0000-000000000001'
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id)
VALUES
  ('c7000000-0000-0000-0000-00000000000e','RosterCov Kid',  'assigned', TRUE,'70000000-0000-0000-0000-000000000001'),
  ('c7000000-0000-0000-0000-00000000000f','RosterCov Mate', 'assigned', TRUE,'70000000-0000-0000-0000-000000000001'),
  ('c7000000-0000-0000-0000-000000000010','RosterCov Guest','assigned', TRUE,'70000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT v.sid, v.cid, (rc.lesson_date - 3)::timestamptz, TRUE
  FROM rc, (VALUES
    ('c7000000-0000-0000-0000-00000000000e'::uuid,'c7000000-0000-0000-0000-00000000000a'::uuid),
    ('c7000000-0000-0000-0000-00000000000f'::uuid,'c7000000-0000-0000-0000-00000000000b'::uuid)
  ) AS v(sid, cid)
 WHERE NOT EXISTS (
   SELECT 1 FROM student_class_enrolments e
    WHERE e.student_id = v.sid AND e.class_id = v.cid);

INSERT INTO trial_bookings (student_id, class_id, session_date, tenant_id, category_id, booked_by)
SELECT 'c7000000-0000-0000-0000-000000000010','c7000000-0000-0000-0000-00000000000a',
       rc.lesson_date, '70000000-0000-0000-0000-000000000001',
       '7c000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-000000000001'
  FROM rc
 WHERE NOT EXISTS (
   SELECT 1 FROM trial_bookings b
    WHERE b.student_id = 'c7000000-0000-0000-0000-000000000010'
      AND b.class_id  = 'c7000000-0000-0000-0000-00000000000a');

INSERT INTO lesson_sessions (id, class_id, session_date, status)
SELECT 'c7000000-0000-0000-0000-0000000000d1','c7000000-0000-0000-0000-00000000000a',
       rc.extra_date, 'scheduled'
  FROM rc
ON CONFLICT (id) DO NOTHING;

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
SELECT 'c7000000-0000-0000-0000-0000000000d1','c7000000-0000-0000-0000-00000000000e',
       'present','c0000000-0000-0000-0000-000000000001'
 WHERE NOT EXISTS (
   SELECT 1 FROM attendance a
    WHERE a.lesson_session_id = 'c7000000-0000-0000-0000-0000000000d1'
      AND a.student_id = 'c7000000-0000-0000-0000-00000000000e');

INSERT INTO lesson_sessions (id, class_id, session_date, status)
SELECT 'c7000000-0000-0000-0000-0000000000d2','c7000000-0000-0000-0000-00000000000b',
       rc.lesson_date, 'scheduled'
  FROM rc
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  v_subs INT; v_admins INT; v_dow day_of_week; v_end TIME; v_now TIME; v_date DATE;
BEGIN
  SELECT count(*) INTO v_subs FROM coaches c
   WHERE c.profile_id IN ('c7000000-0000-0000-0000-000000000001',
                          'c7000000-0000-0000-0000-000000000002');
  IF v_subs <> 2 THEN
    RAISE EXCEPTION 'fixture: expected 2 coaches rows for the roster coaches, found %. '
                    'handle_new_user may have built parents instead — check raw_user_meta_data.', v_subs;
  END IF;

  SELECT count(*) INTO v_admins FROM profiles p
   WHERE p.id IN ('c7000000-0000-0000-0000-000000000001',
                  'c7000000-0000-0000-0000-000000000002')
     AND p.role = 'tenant_admin';
  IF v_admins <> 0 THEN
    RAISE EXCEPTION 'fixture: a roster coach is ALSO a tenant admin (% rows). '
                    'No RLS narrowing can be demonstrated on such an account (§7.131).', v_admins;
  END IF;

  SELECT c.day_of_week, c.end_time INTO v_dow, v_end
    FROM classes c WHERE c.id = 'c7000000-0000-0000-0000-00000000000a';
  SELECT lesson_date INTO v_date FROM rc;
  v_now := (app_now() AT TIME ZONE 'Asia/Singapore')::time;

  IF v_dow <> (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
              )[EXTRACT(DOW FROM app_today())::int + 1]::day_of_week THEN
    RAISE EXCEPTION 'fixture: the class weekday (%) is not today''s in SGT — '
                    'the lesson would render as Upcoming, not as a straggler.', v_dow;
  END IF;

  IF v_date >= app_today() THEN
    RAISE EXCEPTION 'fixture: the lesson under test (%) is not in the past. '
                    'It would be Upcoming, on nobody''s NEEDS MARKING list, and '
                    'the replaced-coach checks would pass while testing nothing.', v_date;
  END IF;
END $$;

SELECT today, lesson_date, lesson_dow, extra_date FROM rc;
