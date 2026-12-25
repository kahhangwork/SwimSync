SELECT set_config('swimsync.now', '2026-10-27 20:00+08', false);
SELECT pg_temp.terms(true, 4, '2025-12-01 08:00+08');
UPDATE tenants SET created_at = '2025-12-01' WHERE id = 'd7000000-0000-0000-0000-0000000000a0';
INSERT INTO ids VALUES ('three', 'd7500000-0000-0000-0000-000000000004');
INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.id('three'), 'd7000000-0000-0000-0000-0000000000a0', pg_temp.id('coach'), 'three', 'tuesday', '15:00', '15:45', 'd7800000-0000-0000-0000-000000000001', 35.00, pg_temp.id('group');
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry)
VALUES ('d7600000-0000-0000-0000-00000000000a', 'd7000000-0000-0000-0000-0000000000a0', 'Open 10', pg_temp.id('group'), 10, 30.00, 20, true);

CREATE FUNCTION pg_temp.kid(p_set int, p_family int, p_kid int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('d7300000-0000-0000-0000-' || lpad((p_set * 100000 + p_family * 100 + p_kid)::text, 12, '0'))::uuid $$;
CREATE PROCEDURE public.make_families(p_set int, p_kids int, p_classes text[], p_weeks int, p_packages int) LANGUAGE plpgsql AS $$
DECLARE n int; k int; v_parent uuid; v_user uuid; d date; c text;
BEGIN
  FOR n IN 1..10 LOOP
    v_user := ('d7100000-0000-0000-0000-' || lpad((p_set * 1000 + n)::text, 12, '0'))::uuid;
    PERFORM pg_temp.mkuser(v_user, 'timing-' || p_set || '-' || n || '@test.local', jsonb_build_object('full_name', 'Timing ' || n, 'role', 'parent'));
    SELECT p.id INTO v_parent FROM parents p WHERE p.profile_id = v_user;
    INSERT INTO parent_tenants (parent_id, tenant_id) VALUES (v_parent, 'd7000000-0000-0000-0000-0000000000a0');
    FOR k IN 1..p_kids LOOP
      INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id) VALUES (pg_temp.kid(p_set, n, k), 'Kid ' || n || '-' || k, 'assigned', true, 'd7000000-0000-0000-0000-0000000000a0');
      INSERT INTO parent_students (parent_id, student_id) VALUES (v_parent, pg_temp.kid(p_set, n, k));
      INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active) SELECT pg_temp.kid(p_set, n, k), pg_temp.id(x), ('2026-10-20'::date - (p_weeks - 1) * 7 - 1)::timestamptz, true FROM unnest(p_classes) x;
    END LOOP;
    INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date, confirmed_at)
    SELECT gen_random_uuid(), 'd7000000-0000-0000-0000-0000000000a0', v_parent, 'd7600000-0000-0000-0000-00000000000a', 'active', '2025-12-02', '2025-12-02'::timestamptz + g * interval '1 day' FROM generate_series(1, p_packages) g;
  END LOOP;
  FOR d IN SELECT x::date FROM generate_series('2026-10-20'::date - (p_weeks - 1) * 7, '2026-10-20', '7 days') x LOOP
    FOREACH c IN ARRAY p_classes LOOP
      INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
      SELECT pg_temp.s(c, d), pg_temp.kid(p_set, n2, k2), (CASE WHEN h < 15 THEN 'absent' WHEN h < 20 THEN 'cancelled_rain' ELSE 'present' END)::attendance_status, 'd7100000-0000-0000-0000-0000000000c1'
        FROM generate_series(1, 10) n2, generate_series(1, p_kids) k2, LATERAL (SELECT abs(hashtext(n2 || '/' || k2 || '/' || d || c)) % 100 AS h) q;
    END LOOP;
  END LOOP;
END $$;

COMMIT;
CALL public.make_families(1, 2, ARRAY['nine','eleven'], 9, 3);
CALL public.make_families(2, 3, ARRAY['nine','eleven','three'], 26, 20);
ANALYZE;
CALL public.make_families(3, 2, ARRAY['nine','eleven'], 26, 10);
ANALYZE;
CALL public.make_families(4, 2, ARRAY['nine','eleven'], 26, 10);
CALL public.make_families(5, 2, ARRAY['nine','eleven'], 26, 10);
CALL public.make_families(6, 2, ARRAY['nine','eleven'], 26, 10);
ANALYZE;
CALL public.make_families(7, 2, ARRAY['nine','eleven'], 26, 10);
CALL public.make_families(8, 2, ARRAY['nine','eleven'], 26, 10);
CALL public.make_families(9, 2, ARRAY['nine','eleven'], 26, 10);
CALL public.make_families(10, 2, ARRAY['nine','eleven'], 26, 10);
CALL public.make_families(11, 2, ARRAY['nine','eleven'], 26, 10);
ANALYZE;
CALL public.make_families(12, 2, ARRAY['nine','eleven'], 26, 10);
CALL public.make_families(13, 2, ARRAY['nine','eleven'], 26, 10);
CALL public.make_families(14, 2, ARRAY['nine','eleven'], 26, 10);
CALL public.make_families(15, 2, ARRAY['nine','eleven'], 26, 10);
CALL public.make_families(16, 2, ARRAY['nine','eleven'], 26, 10);
CALL public.make_families(17, 2, ARRAY['nine','eleven'], 26, 10);
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES ('d7000000-0000-0000-0000-0000000000a0', '2026-10-20', 'Closed');
SELECT set_config('request.jwt.claims', '{"sub":"d7100000-0000-0000-0000-0000000000a1","role":"authenticated"}', false);
SELECT count(undo_absence_charge(d.lesson_session_id, d.student_id, 'ill'))
  FROM (SELECT DISTINCT ON (x.student_id) x.lesson_session_id, x.student_id FROM absence_decisions x
         WHERE x.reason = 'charged_package' ORDER BY x.student_id, x.starts_at DESC) d;
INSERT INTO billing_periods (tenant_id, billing_month)
SELECT 'd7000000-0000-0000-0000-0000000000a0', to_char(m, 'YYYY-MM') FROM generate_series('2025-12-01'::date, '2026-09-01', '1 month') m;

CREATE FUNCTION public.kid(p_set int, p_family int, p_kid int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('d7300000-0000-0000-0000-' || lpad((p_set * 100000 + p_family * 100 + p_kid)::text, 12, '0'))::uuid $$;
CREATE FUNCTION public.save_class(p_set int, p_date date) RETURNS void LANGUAGE sql AS $$
  INSERT INTO lesson_sessions (class_id, session_date) SELECT c.id, p_date FROM classes c WHERE c.title = 'nine' AND c.tenant_id = 'd7000000-0000-0000-0000-0000000000a0' ON CONFLICT DO NOTHING;
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
  SELECT (SELECT ls.id FROM lesson_sessions ls JOIN classes c ON c.id = ls.class_id WHERE c.title = 'nine' AND c.tenant_id = 'd7000000-0000-0000-0000-0000000000a0' AND ls.session_date = p_date), kid(p_set, n, 1),
         (CASE WHEN n <= 2 THEN 'absent' WHEN n = 3 THEN 'cancelled_rain' ELSE 'present' END)::attendance_status, 'd7100000-0000-0000-0000-0000000000c1' FROM generate_series(1, 10) n
  ON CONFLICT (lesson_session_id, student_id) DO UPDATE SET status = EXCLUDED.status $$;
CREATE FUNCTION public.ask_forecast(p_set int) RETURNS bigint LANGUAGE sql AS $$
  SELECT count(*) FROM (SELECT array_agg(c.id) AS ids, array_agg('2026-11-03'::date + w * 7) AS days FROM generate_series(0, 7) w, classes c
                         WHERE c.title IN ('nine', 'eleven') AND c.tenant_id = 'd7000000-0000-0000-0000-0000000000a0') l, missed_lesson_costs(kid(p_set, 1, 1), l.ids, l.days) $$;
CREATE FUNCTION public.time_it(p_what text, p_times int) RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE t0 timestamptz; v text; v_all numeric[] := '{}';
BEGIN
  PERFORM set_config('swimsync.now', '2026-10-27 20:00+08', false), set_config('request.jwt.claims', '{"sub":"d7100000-0000-0000-0000-0000000000a1","role":"authenticated"}', false);
  FOR n IN 1 .. p_times LOOP
    BEGIN
      IF p_what LIKE '%restore_day%' THEN PERFORM mark_day_holiday('d7000000-0000-0000-0000-0000000000a0', '2026-10-20'); END IF;
      IF p_what LIKE '%, off' THEN UPDATE absence_charge_terms SET enabled = false; END IF;
      t0 := clock_timestamp();
      EXECUTE 'SELECT ' || split_part(p_what, ', off', 1);
      RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = (extract(epoch FROM clock_timestamp() - t0) * 1000)::text;
    EXCEPTION WHEN SQLSTATE 'ZZ001' THEN GET STACKED DIAGNOSTICS v = MESSAGE_TEXT; v_all := v_all || v::numeric;
    END;
  END LOOP;
  RETURN (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY x) FROM unnest(v_all) x);
END $$;
