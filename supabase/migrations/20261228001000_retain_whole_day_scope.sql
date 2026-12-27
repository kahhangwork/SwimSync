CREATE OR REPLACE FUNCTION private.holiday_session_closed(p_session uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM private.holiday_sessions h WHERE h.session_id=p_session
      AND (EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id=h.session_id AND a.status='holiday')
        OR (NOT EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id=h.session_id)
          AND EXISTS (
            SELECT 1 FROM lesson_sessions ls JOIN classes c ON c.id=ls.class_id
            JOIN classes peer ON peer.tenant_id=c.tenant_id
            JOIN lesson_sessions other ON other.class_id=peer.id AND other.session_date=ls.session_date
            JOIN attendance a ON a.lesson_session_id=other.id AND a.status='holiday'
            WHERE ls.id=h.session_id
          )))
  )
$function$;

CREATE OR REPLACE FUNCTION public.mark_day_holiday(p_tenant uuid, p_date date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  selected uuid[];
  v_dow   text := (ARRAY['monday','tuesday','wednesday','thursday','friday','saturday','sunday'])
                    [EXTRACT(ISODOW FROM p_date)::int];
  v_name  text;
  v_count integer;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to void a day for this business.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF private.use_open_lessons() AND NOT private.in_billing_review(p_tenant,'void') THEN
    RAISE EXCEPTION 'Review the change before confirming.' USING ERRCODE='PV003';
  END IF;
  IF private.use_open_lessons() THEN
    PERFORM private.lock_absences(p_tenant);
    SELECT holiday_classes INTO selected FROM private.billing_review WHERE school=p_tenant;
  END IF;
  SELECT name INTO v_name FROM tenant_public_holidays
   WHERE tenant_id = p_tenant AND holiday_date = p_date
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Add % to the public-holiday calendar before voiding its lessons.', p_date
      USING ERRCODE = 'check_violation';
  END IF;

  DELETE FROM private.holiday_sessions h USING lesson_sessions ls,classes c
   WHERE h.session_id=ls.id AND ls.class_id=c.id AND c.tenant_id=p_tenant AND ls.session_date=p_date
     AND NOT private.holiday_session_closed(h.session_id);

  INSERT INTO lesson_sessions (class_id, session_date, start_time, end_time)
  SELECT c.id, p_date, c.start_time, c.end_time
  FROM classes c
  WHERE c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected))
    AND c.day_of_week::text = v_dow
    AND (c.is_active OR (c.deactivated_at IS NOT NULL
         AND (c.deactivated_at AT TIME ZONE 'Asia/Singapore')::date >= p_date))
  ON CONFLICT (class_id, session_date) DO NOTHING;

  WITH sessions AS (
    SELECT ls.id AS session_id, ls.class_id
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
    WHERE ls.session_date = p_date
      AND c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected))
      AND (c.day_of_week::text = v_dow OR (private.use_open_lessons() AND ls.off_schedule_reason IS NOT NULL))
      AND (c.is_active OR (c.deactivated_at IS NOT NULL
           AND (c.deactivated_at AT TIME ZONE 'Asia/Singapore')::date >= p_date))
      AND ls.cancelled_at IS NULL
  ),
  expected AS (
    SELECT s.session_id, e.student_id
      FROM sessions s
      JOIN student_class_enrolments e ON e.class_id = s.class_id
       AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date <= p_date
       AND (e.unenrolled_at IS NULL
            OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= p_date)
    UNION
    SELECT s.session_id, tb.student_id
      FROM sessions s
      JOIN trial_bookings tb ON tb.class_id = s.class_id
       AND tb.session_date = p_date AND tb.cancelled_at IS NULL
    UNION
    SELECT s.session_id, mb.student_id
      FROM sessions s
      JOIN makeup_bookings mb ON mb.class_id = s.class_id
       AND mb.session_date = p_date AND mb.cancelled_at IS NULL
  ),
  ins AS (
    INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
    SELECT session_id, student_id, 'holiday', v_actor FROM expected
    ON CONFLICT (lesson_session_id, student_id)
      DO UPDATE SET status = 'holiday', marked_by = v_actor
       WHERE selected IS NULL OR attendance.status<>'holiday'
    RETURNING lesson_session_id
  ), closures AS (
    INSERT INTO private.holiday_sessions(session_id)
    SELECT s.session_id FROM sessions s WHERE EXISTS (SELECT 1 FROM ins)
    ON CONFLICT DO NOTHING
  )
  SELECT count(*) INTO v_count FROM ins;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
  VALUES (p_tenant, v_actor, 'holiday_voided', 'Tenant', p_tenant,
          jsonb_build_object('holiday_date', p_date, 'holiday_name', v_name, 'marks_voided', v_count) ||
            CASE WHEN selected IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('classes',selected) END);

  RETURN v_count;
END;
$function$;
