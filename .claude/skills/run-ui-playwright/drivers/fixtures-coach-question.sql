\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code, rain_pays_coach)
VALUES ('9b000000-0000-0000-0000-000000000001','coach-question','CoachQuestion Swim','SWIM-CQST', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
 ('00000000-0000-0000-0000-000000000000','9b000000-0000-0000-0000-0000000000a1',
  'authenticated','authenticated','coach-question-coach@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"CoachQuestion Coach","role":"coach","tenant_id":"9b000000-0000-0000-0000-000000000001"}',
  app_now(), app_now(), '','','',''),
 ('00000000-0000-0000-0000-000000000000','9b000000-0000-0000-0000-0000000000a2',
  'authenticated','authenticated','coach-question-owner@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"CoachQuestion Owner","role":"tenant_admin","tenant_id":"9b000000-0000-0000-0000-000000000001"}',
  app_now(), app_now(), '','','','')
ON CONFLICT (id) DO NOTHING;

UPDATE tenants SET owner_profile_id = '9b000000-0000-0000-0000-0000000000a2'
 WHERE id = '9b000000-0000-0000-0000-000000000001';

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('9b000000-0000-0000-0000-00000000cc01','9b000000-0000-0000-0000-000000000001','CoachQuestion Group')
ON CONFLICT (id) DO NOTHING;

INSERT INTO locations (id, tenant_id, name)
VALUES ('9b000000-0000-0000-0000-0000000010c1','9b000000-0000-0000-0000-000000000001','CoachQuestion Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id, is_active)
SELECT '9b000000-0000-0000-0000-0000000000c1', '9b000000-0000-0000-0000-000000000001', co.id, 'CoachQuestion Class',
       'saturday', '09:00', '10:00', '9b000000-0000-0000-0000-0000000010c1', 30.00,
       '9b000000-0000-0000-0000-00000000cc01', TRUE
  FROM coaches co WHERE co.profile_id = '9b000000-0000-0000-0000-0000000000a1'
ON CONFLICT (id) DO NOTHING;

INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from)
SELECT co.id, 60.00, 60, DATE '2025-01-01'
  FROM coaches co WHERE co.profile_id = '9b000000-0000-0000-0000-0000000000a1'
ON CONFLICT (coach_id, role, effective_from) DO NOTHING;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active)
VALUES ('9b000000-0000-0000-0000-0000000000d1','Quinn CoachQuestion','9b000000-0000-0000-0000-000000000001','unassigned',TRUE)
ON CONFLICT (id) DO NOTHING;

WITH first_day AS (
  SELECT (date_trunc('month', app_today()) - interval '1 month')::date AS d
), first_saturday AS (
  SELECT d + (6 - extract(dow FROM d)::int) AS d FROM first_day
)
INSERT INTO lesson_sessions (id, class_id, session_date, status)
SELECT v.id, '9b000000-0000-0000-0000-0000000000c1', s.d + v.days, 'completed'
  FROM first_saturday s
 CROSS JOIN (VALUES
    ('9b000000-0000-0000-0000-0000000000e1'::uuid, 0),
    ('9b000000-0000-0000-0000-0000000000e2'::uuid, 7),
    ('9b000000-0000-0000-0000-0000000000e3'::uuid, 14)
  ) AS v(id, days)
ON CONFLICT (id) DO NOTHING;

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
SELECT v.lesson, '9b000000-0000-0000-0000-0000000000d1', v.mark::attendance_status, '9b000000-0000-0000-0000-0000000000a1'
  FROM (VALUES
    ('9b000000-0000-0000-0000-0000000000e1'::uuid, 'present'),
    ('9b000000-0000-0000-0000-0000000000e2'::uuid, 'absent'),
    ('9b000000-0000-0000-0000-0000000000e3'::uuid, 'cancelled_rain')
  ) AS v(lesson, mark)
ON CONFLICT (lesson_session_id, student_id) DO NOTHING;

DO $$
DECLARE v_marks text; v_months int; v_staff int; v_rates int;
BEGIN
  SELECT string_agg(a.status::text, ', ' ORDER BY ls.session_date), count(DISTINCT to_char(ls.session_date, 'YYYY-MM'))
    INTO v_marks, v_months
    FROM lesson_sessions ls JOIN attendance a ON a.lesson_session_id = ls.id
   WHERE ls.class_id = '9b000000-0000-0000-0000-0000000000c1'
     AND to_char(ls.session_date, 'YYYY-MM') = to_char(date_trunc('month', app_today()) - interval '1 day', 'YYYY-MM');
  SELECT count(*) INTO v_staff FROM profiles
   WHERE (id, role::text) IN (('9b000000-0000-0000-0000-0000000000a1','coach'),
                              ('9b000000-0000-0000-0000-0000000000a2','tenant_admin'));
  SELECT count(*) INTO v_rates FROM coach_rates r JOIN coaches co ON co.id = r.coach_id
   WHERE co.profile_id = '9b000000-0000-0000-0000-0000000000a1';
  IF v_marks IS DISTINCT FROM 'present, absent, cancelled_rain' OR v_months <> 1 OR v_staff <> 2 OR v_rates <> 1 THEN
    RAISE EXCEPTION 'fixture: expected last month''s marks present, absent, cancelled_rain / coach and owner 2 / rates 1, got % / % / %',
      v_marks, v_staff, v_rates;
  END IF;
END $$;

COMMIT;
