
BEGIN;

\set tenant '70000000-0000-0000-0000-000000000001'

DO $$
DECLARE
  v_tenant   UUID := '70000000-0000-0000-0000-000000000001';
  v_class    UUID := 'fb000000-0000-0000-0000-000000000001';
  v_coach    UUID;
  v_coach_pf UUID;
  v_month    DATE;
  v_sat      DATE;
  v_session  UUID;
  v_walkin   UUID;
BEGIN
  SELECT co.id, co.profile_id INTO v_coach, v_coach_pf
    FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
   WHERE pr.email = 'coach@swimsync.test';

  INSERT INTO locations (id, tenant_id, name)
  VALUES ('fb000000-0000-0000-0000-0000000010c1', v_tenant, 'Trial Pool')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO classes (id, coach_id, tenant_id, title, day_of_week,
                       start_time, end_time, location_id, price_per_lesson, category_id)
  VALUES (v_class, v_coach, v_tenant, 'Trial Onboarding Class', 'saturday',
          '14:00', '15:00', 'fb000000-0000-0000-0000-0000000010c1', 40,
          (SELECT cc.id FROM class_categories cc
            WHERE cc.tenant_id = v_tenant
              AND lower(trim(cc.name)) = 'default group'))
  ON CONFLICT (id) DO NOTHING;

  v_month := date_trunc('month', app_today()) - INTERVAL '1 month';

  DELETE FROM attendance a USING students s
    WHERE a.student_id = s.id AND s.full_name = 'Fixture Walkin';
  DELETE FROM student_class_enrolments e USING students s
    WHERE e.student_id = s.id AND s.full_name = 'Fixture Walkin';
  DELETE FROM student_settlements ss USING students s
    WHERE ss.student_id = s.id AND s.full_name = 'Fixture Walkin';
  DELETE FROM students WHERE full_name = 'Fixture Walkin';
  DELETE FROM billing_periods
    WHERE tenant_id = v_tenant AND billing_month = to_char(v_month, 'YYYY-MM');
  DELETE FROM billing_runs
    WHERE tenant_id = v_tenant AND billing_month = to_char(v_month, 'YYYY-MM')
      AND unclaimed_students @> '[{"student_name": "Fixture Walkin"}]';

  INSERT INTO students (full_name, tenant_id, assignment_status, created_by)
  VALUES ('Fixture Walkin', v_tenant, 'assigned', v_coach_pf)
  RETURNING id INTO v_walkin;

  FOR v_sat IN
    SELECT d::date FROM generate_series(
      v_month, (v_month + INTERVAL '1 month - 1 day')::date, INTERVAL '1 day'
    ) d
    WHERE EXTRACT(DOW FROM d) = 6
  LOOP
    INSERT INTO lesson_sessions (class_id, session_date)
    VALUES (v_class, v_sat)
    ON CONFLICT ON CONSTRAINT lesson_sessions_class_id_session_date_key DO NOTHING;

    SELECT id INTO v_session FROM lesson_sessions
      WHERE class_id = v_class AND session_date = v_sat;

    INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
    SELECT v_session, e.student_id, 'present', v_coach_pf
      FROM student_class_enrolments e
     WHERE e.class_id = v_class AND e.is_active
    ON CONFLICT DO NOTHING;
  END LOOP;

  SELECT MIN(session_date) INTO v_sat FROM lesson_sessions
    WHERE class_id = v_class
      AND session_date >= v_month
      AND session_date < v_month + INTERVAL '1 month';

  SELECT id INTO v_session FROM lesson_sessions
    WHERE class_id = v_class AND session_date = v_sat;

  INSERT INTO student_class_enrolments
    (student_id, class_id, enrolled_at, unenrolled_at, is_active)
  VALUES (v_walkin, v_class, v_sat, v_sat, FALSE);

  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
  VALUES (v_session, v_walkin, 'trial_paid', v_coach_pf);

  RAISE NOTICE 'Fixture Walkin billable on % (billing month %)',
    v_sat, to_char(v_month, 'YYYY-MM');
END $$;

COMMIT;
