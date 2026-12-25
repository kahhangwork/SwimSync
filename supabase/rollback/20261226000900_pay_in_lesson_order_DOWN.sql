CREATE OR REPLACE FUNCTION private.pays_since_package_ended(p_student uuid, p_category uuid, p_ended_at timestamp with time zone, p_before timestamp with time zone, p_returned uuid[], p_covered uuid[])
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM attendance a
      JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
     WHERE a.student_id = p_student
       AND a.status = 'present'
       AND (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore' > p_ended_at
       AND (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore' < p_before
       AND private.lesson_category(p_student, ls.class_id, ls.session_date) IS NOT DISTINCT FROM p_category
       AND a.id <> ALL (p_covered)
       AND NOT EXISTS (SELECT 1 FROM package_applications pa
                        WHERE pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id
                          AND pa.reversed_at IS NULL AND pa.id <> ALL (p_returned))
       AND NOT EXISTS (SELECT 1 FROM package_applications pa JOIN invoice_items ii ON ii.id = pa.invoice_item_id
                        WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id AND pa.reversed_at IS NULL))
$function$;
REVOKE ALL ON FUNCTION private.pays_since_package_ended(uuid, uuid, timestamptz, timestamptz, uuid[], uuid[]) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.absence_packages(p_tenant uuid, p_student uuid, p_category uuid, p_date date, p_start timestamp with time zone, p_bought_by timestamp with time zone)
 RETURNS TABLE(package_id uuid, rate numeric, value_remaining numeric, undated boolean, ends_on date, usable boolean, draw_rank integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT q.id, q.rate_per_lesson, q.value_remaining, q.undated, q.ends_on,
         q.status = 'active' AND (q.undated OR p_date <= q.ends_on),
         (row_number() OVER (ORDER BY (q.student_id IS NULL), CASE WHEN NOT q.undated THEN q.ends_on END, q.confirmed_at, q.id))::integer
    FROM (SELECT pp.*, u.undated,
                 CASE WHEN NOT u.undated THEN
                   COALESCE(pp.expires_on, package_effective_end(COALESCE(pp.carried_over_start, pp.start_date), pp.validity_weeks,
                                                                 pp.holiday_extension_days, pp.cancel_extension_days, pp.manual_extension_days)) END AS ends_on
            FROM parent_packages pp
            CROSS JOIN LATERAL (SELECT private.package_undated_at(pp.id, pp.no_expiry, p_start) AS undated) u
           WHERE pp.tenant_id = p_tenant
             AND pp.confirmed_at IS NOT NULL
             AND pp.confirmed_at <= p_bought_by
             AND pp.start_date <= p_date
             AND pp.parent_id IN (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = p_student)
             AND (pp.student_id IS NULL OR pp.student_id = p_student)
             AND (pp.category_id IS NULL OR pp.category_id = p_category)) q
$function$;
REVOKE ALL ON FUNCTION private.absence_packages(uuid, uuid, uuid, date, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.absence_free_reason(p_tenant uuid, p_student uuid, p_class uuid, p_date date, p_start timestamp with time zone, p_first_marked timestamp with time zone, OUT reason text, OUT hours integer, OUT deadline timestamp with time zone)
 RETURNS record
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_applies boolean;
BEGIN
  SELECT t.applies, t.hours, t.deadline INTO v_applies, hours, deadline FROM private.absence_terms_for(p_tenant, p_start) t;
  reason := CASE
    WHEN NOT v_applies THEN 'setting_off'
    WHEN EXISTS (SELECT 1 FROM lesson_sessions ls
                  WHERE ls.class_id = p_class AND ls.session_date = p_date AND ls.cancelled_at IS NOT NULL) THEN 'lesson_cancelled'
    WHEN NOT EXISTS (SELECT 1 FROM parent_students ps WHERE ps.student_id = p_student) THEN 'no_parent'
    WHEN EXISTS (SELECT 1 FROM trial_bookings tb
                  WHERE tb.student_id = p_student AND tb.class_id = p_class AND tb.session_date = p_date AND tb.cancelled_at IS NULL) THEN 'trial'
    WHEN EXISTS (SELECT 1 FROM absence_notices n
                  WHERE n.student_id = p_student AND n.class_id = p_class AND n.session_date = p_date AND n.withdrawn_at IS NULL
                    AND n.received_at <= n.scheduled_start - make_interval(hours => absence_free_reason.hours)) THEN 'notice_in_time'
    WHEN EXISTS (SELECT 1 FROM student_settlements ss
                  WHERE ss.student_id = p_student AND ss.reversed_at IS NULL AND ss.settled_through >= p_date) THEN 'settled_outside'
    WHEN p_first_marked <= absence_free_reason.deadline THEN 'marked_early'
  END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_absence_message(p_student uuid, p_class uuid, p_date date, p_received_at timestamp with time zone, p_reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_tenant uuid;
  v_start  timestamptz := private.lesson_starts_at(p_class, p_date);
  v_mark   attendance%ROWTYPE;
  v_old    absence_notices%ROWTYPE;
  v_hours  integer;
  v_id     uuid;
  d        absence_decisions%ROWTYPE;
BEGIN
  SELECT c.tenant_id INTO v_tenant FROM classes c WHERE c.id = p_class;
  IF v_uid IS NULL OR has_admin_area(v_tenant, 'operations', 'edit') IS NOT TRUE THEN
    RAISE EXCEPTION 'only the school can record this message' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_received_at IS NULL OR p_received_at > app_now() OR p_received_at < app_now() - interval '1 year' THEN
    RAISE EXCEPTION 'enter when the message arrived. It can''t be in the future' USING ERRCODE = 'check_violation';
  END IF;

  IF private.absence_charging_used(v_tenant) THEN
    PERFORM private.lock_absences(v_tenant);
  END IF;
  PERFORM 1 FROM students WHERE id = p_student AND tenant_id = v_tenant FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'that child is not at this school' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_old FROM absence_notices n
   WHERE n.student_id = p_student AND n.class_id = p_class AND n.session_date = p_date AND n.withdrawn_at IS NULL FOR UPDATE;
  IF v_old.received_at <= p_received_at THEN
    RAISE EXCEPTION 'a message from % is already recorded', sg_date_label((v_old.received_at AT TIME ZONE 'Asia/Singapore')::date, 'FMDD Mon') || to_char(v_old.received_at AT TIME ZONE 'Asia/Singapore', ', FMHH12:MI AM')
      USING ERRCODE = 'AB003';
  END IF;

  SELECT a.* INTO v_mark FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
   WHERE ls.class_id = p_class AND ls.session_date = p_date AND a.student_id = p_student;
  IF v_mark.id IS NULL THEN
    IF v_old.id IS NULL THEN
      v_id := record_absence_notice(p_student, p_class, p_date);
      UPDATE absence_notices SET received_at = p_received_at, entered_at = app_now() WHERE id = v_id;
      INSERT INTO audit_log (actor_id, action, entity_type, entity_id, tenant_id, new_value)
      VALUES (v_uid, 'absence_message_recorded', 'Student', p_student, v_tenant,
              jsonb_build_object('class_id', p_class, 'session_date', p_date, 'received_at', p_received_at, 'reason', NULLIF(btrim(COALESCE(p_reason, '')), '')));
      RETURN v_id;
    END IF;
    UPDATE absence_notices SET withdrawn_at = app_now(), withdrawn_by = v_uid WHERE id = v_old.id;
  ELSIF v_mark.status <> 'absent' THEN
    RAISE EXCEPTION 'this child is not marked absent' USING ERRCODE = 'check_violation';
  ELSE
    SELECT * INTO d FROM absence_decisions x WHERE x.attendance_id = v_mark.id;
    SELECT t.hours INTO v_hours FROM private.absence_terms_for(v_tenant, d.starts_at) t WHERE t.applies;
    IF d.charged AND p_received_at <= d.starts_at - make_interval(hours => v_hours) THEN
      PERFORM private.require_undo_absence(v_tenant, d.reason);
      IF btrim(COALESCE(p_reason, '')) = '' THEN
        RAISE EXCEPTION 'give a reason, because this removes the charge' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    UPDATE absence_notices SET withdrawn_at = app_now(), withdrawn_by = v_uid WHERE id = v_old.id;
  END IF;

  INSERT INTO absence_notices (tenant_id, student_id, class_id, session_date, scheduled_start, source, received_at, recorded_by, entered_at)
  VALUES (v_tenant, p_student, p_class, p_date, COALESCE(d.starts_at, v_start), 'school', p_received_at, v_uid, app_now())
  RETURNING id INTO v_id;

  IF d.attendance_id IS NOT NULL THEN
    PERFORM private.settle_absences(v_tenant, jsonb_build_array(jsonb_build_object(
      'attendance_id', v_mark.id, 'lesson_session_id', v_mark.lesson_session_id, 'student_id', p_student,
      'old_status', 'absent', 'new_status', 'absent', 'was_charged', d.charged, 'edit_reason', 'The school was told in time about this missed lesson')));
  END IF;
  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, tenant_id, old_value, new_value)
  VALUES (v_uid, 'absence_message_recorded', 'Student', p_student, v_tenant,
          CASE WHEN v_old.id IS NOT NULL THEN jsonb_build_object('received_at', v_old.received_at) END,
          jsonb_build_object('class_id', p_class, 'session_date', p_date, 'received_at', p_received_at, 'reason', NULLIF(btrim(COALESCE(p_reason, '')), '')));
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.missed_lesson_costs(p_student uuid, p_classes uuid[], p_dates date[])
 RETURNS TABLE(class_id uuid, session_date date, cost text, deadline timestamp with time zone, notice_hours integer, told_in_time boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid;
  v_start  timestamptz;
  v_free   record;
  v_ended  timestamptz;
  v_last   timestamptz;
  v_later  numeric;
  p        record;
BEGIN
  SELECT s.tenant_id INTO v_tenant FROM students s WHERE s.id = p_student;
  IF auth.uid() IS NULL OR (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'view')
       OR (parent_owns_student(p_student) AND NOT tenant_suspended(v_tenant))) IS NOT TRUE THEN
    RAISE EXCEPTION 'you cannot see this child''s lessons' USING ERRCODE = 'insufficient_privilege';
  END IF;

  FOR class_id, session_date IN
    SELECT x.c, x.d FROM unnest(p_classes, p_dates) AS x(c, d) JOIN classes k ON k.id = x.c AND k.tenant_id = v_tenant LIMIT 500
  LOOP
    v_start := private.lesson_starts_at(class_id, session_date);
    SELECT * INTO v_free FROM private.absence_free_reason(v_tenant, p_student, class_id, session_date, v_start, 'infinity') f;
    deadline := CASE WHEN v_free.reason IS DISTINCT FROM 'setting_off' THEN v_free.deadline END;
    notice_hours := CASE WHEN v_free.reason IS DISTINCT FROM 'setting_off' THEN v_free.hours END;
    told_in_time := (SELECT v_free.reason IS NOT DISTINCT FROM 'notice_in_time' FROM absence_notices n
                      WHERE n.student_id = p_student AND n.class_id = missed_lesson_costs.class_id
                        AND n.session_date = missed_lesson_costs.session_date AND n.withdrawn_at IS NULL);
    cost := CASE WHEN v_free.reason IS NOT NULL AND v_free.reason <> 'notice_in_time' THEN 'free' END;
    v_ended := NULL;
    IF cost IS NULL THEN
      FOR p IN SELECT q.* FROM private.absence_packages(v_tenant, p_student, private.lesson_category(p_student, class_id, session_date),
                                                       session_date, v_start, 'infinity') q ORDER BY q.draw_rank
      LOOP
        SELECT COALESCE(sum(pa.amount), 0) INTO v_later
          FROM package_applications pa JOIN lesson_sessions ls ON ls.id = pa.lesson_session_id
         WHERE pa.parent_package_id = p.package_id AND pa.reversed_at IS NULL
           AND (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore' > v_start
           AND NOT EXISTS (SELECT 1 FROM billing_periods bp
                            WHERE bp.tenant_id = v_tenant AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM'));
        IF p.usable AND p.value_remaining + v_later >= p.rate THEN
          cost := CASE WHEN p.undated THEN 'package' ELSE 'free' END;
          EXIT;
        END IF;
        SELECT max((ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore') INTO v_last
          FROM package_applications pa JOIN lesson_sessions ls ON ls.id = pa.lesson_session_id
         WHERE pa.parent_package_id = p.package_id AND pa.reversed_at IS NULL
           AND (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore' <= v_start;
        IF NOT p.undated AND session_date > p.ends_on AND p.value_remaining >= p.rate THEN
          v_last := (p.ends_on + 1)::timestamp AT TIME ZONE 'Asia/Singapore';
        END IF;
        v_ended := GREATEST(v_ended, v_last, (SELECT pp.start_date::timestamp AT TIME ZONE 'Asia/Singapore' FROM parent_packages pp WHERE pp.id = p.package_id));
      END LOOP;
    END IF;
    IF cost IS NULL THEN
      cost := CASE WHEN v_ended IS NOT NULL AND NOT private.pays_since_package_ended(p_student,
                     private.lesson_category(p_student, class_id, session_date), v_ended, v_start, '{}', '{}')
                   THEN 'free' ELSE 'adhoc' END;
    END IF;
    RETURN NEXT;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.draw_previewed_lessons(p_package uuid, p_after date, p_through date, p_fingerprint text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant   UUID;
  v_status   TEXT;
  v_now      TEXT;
  v_lessons  UUID[];
  v_students UUID[];
  v_funding  UUID[];
  v_draw     UUID;
  v_paid_by  UUID;
  v_drawn    INTEGER := 0;
  c_changed  CONSTANT TEXT := 'The lessons changed since you opened this list. Nothing was drawn. Check marked lessons again.';
BEGIN
  SELECT tenant_id INTO v_tenant FROM parent_packages WHERE id = p_package;
  IF auth.uid() IS NULL OR v_tenant IS NULL
     OR NOT COALESCE(is_platform_admin() OR has_admin_area(v_tenant, 'packages', 'edit'), false) THEN
    RAISE EXCEPTION 'not authorised to change this package' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF private.absence_charging_used(v_tenant) THEN
    PERFORM private.lock_absences(v_tenant);
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('draw_package_backlog:' || v_tenant::text, 0));
  PERFORM 1
     FROM attendance a
    WHERE (a.lesson_session_id, a.student_id) IN (
            SELECT b.lesson_session_id, b.student_id FROM admin_tables.backlog_lessons(p_package, p_after, p_through) b)
    ORDER BY a.lesson_session_id, a.student_id
      FOR NO KEY UPDATE;
  PERFORM 1
     FROM parent_packages pp
    WHERE pp.id = p_package
       OR pp.id IN (SELECT c.package_id FROM admin_tables.backlog_lessons(p_package, p_after, p_through) b
                      CROSS JOIN LATERAL package_candidates_for(b.lesson_session_id, b.student_id) c)
    ORDER BY pp.expires_on, pp.confirmed_at, pp.id
      FOR UPDATE;

  SELECT status INTO v_status FROM parent_packages WHERE id = p_package;
  IF v_status <> 'active' THEN
    RAISE EXCEPTION 'only an active package can draw lessons';
  END IF;

  SELECT array_agg(b.lesson_session_id ORDER BY b.position), array_agg(b.student_id ORDER BY b.position),
         array_agg(b.funding_package_id ORDER BY b.position),
         admin_tables.backlog_fingerprint(array_agg(
           admin_tables.backlog_line(b.lesson_session_id, b.student_id, b.funding_package_id)))
    INTO v_lessons, v_students, v_funding, v_now
    FROM admin_tables.backlog_source(p_package, p_after, p_through)
         WITH ORDINALITY AS b(lesson_session_id, session_date, student_id, student_name, class_title,
                              funding_package_id, funding_package_name, funds_this, position);
  IF v_now IS DISTINCT FROM p_fingerprint THEN
    RAISE EXCEPTION '%', c_changed USING ERRCODE = 'PK004';
  END IF;

  FOR i IN 1 .. COALESCE(array_length(v_lessons, 1), 0) LOOP
    PERFORM 1 FROM attendance a
      WHERE a.lesson_session_id = v_lessons[i] AND a.student_id = v_students[i]
        AND a.status IN ('present', 'trial_paid')
        FOR NO KEY UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION '%', c_changed USING ERRCODE = 'PK004';
    END IF;
    v_draw := package_draw_for(v_lessons[i], v_students[i]);
    v_paid_by := (SELECT pa.parent_package_id FROM package_applications pa WHERE pa.id = v_draw);
    IF v_paid_by IS DISTINCT FROM v_funding[i] THEN
      RAISE EXCEPTION '%', c_changed USING ERRCODE = 'PK004';
    END IF;
    IF v_paid_by IS NOT NULL THEN
      v_drawn := v_drawn + 1;
    END IF;
  END LOOP;
  IF v_drawn > 0 AND private.absence_charging_used(v_tenant) THEN
    PERFORM private.settle_absences(v_tenant, (
      SELECT jsonb_agg(jsonb_build_object('student_id', x.student_id)) FROM unnest(v_students) AS x(student_id)));
  END IF;
  RETURN v_drawn;
END;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_package_draw()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session UUID;
  v_student UUID;
  v_old_b   BOOLEAN;
  v_new_b   BOOLEAN;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_session := OLD.lesson_session_id; v_student := OLD.student_id;
  ELSE
    v_session := NEW.lesson_session_id; v_student := NEW.student_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM lesson_sessions ls
                   JOIN classes c ON c.id = ls.class_id
                   JOIN tenants t ON t.id = c.tenant_id
                  WHERE ls.id = v_session) THEN
    RETURN NULL;
  END IF;

  v_old_b := TG_OP <> 'INSERT' AND OLD.status IN ('present', 'trial_paid');
  v_new_b := TG_OP <> 'DELETE' AND NEW.status IN ('present', 'trial_paid');
  IF v_old_b = v_new_b THEN
    RETURN NULL;
  END IF;

  IF v_new_b THEN
    PERFORM package_draw_for(v_session, v_student);
  ELSE
    PERFORM package_return_for(v_session, v_student);
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION private.settle_absences(p_tenant uuid, p_changed jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_students uuid[];
  v_changed  uuid[];
  v_new      uuid[];
  v_value    jsonb := '{}';
  v_returned uuid[] := '{}';
  v_covered  uuid[] := '{}';
  v_draws    jsonb := '[]';
  v_redraw   jsonb := '[]';
  m          record;
  k          record;
  p          record;
  d          absence_decisions%ROWTYPE;
  v_free     record;
  v_reason   text;
  v_package  uuid;
  v_first    timestamptz;
  v_later    numeric;
  v_now      numeric;
  v_ended    timestamptz;
  v_last     timestamptz;
  v_bump     record;
BEGIN
  SELECT array_agg(DISTINCT x.student_id) INTO v_students FROM jsonb_to_recordset(p_changed) AS x(student_id uuid);
  IF v_students IS NULL THEN
    RETURN;
  END IF;
  WITH RECURSIVE family(student_id) AS (
    SELECT unnest(v_students)
    UNION
    SELECT sib.student_id FROM family f
      JOIN parent_students mine ON mine.student_id = f.student_id
      JOIN parent_students sib ON sib.parent_id = mine.parent_id
  )
  SELECT array_agg(f.student_id) INTO v_students FROM family f JOIN students s ON s.id = f.student_id WHERE s.tenant_id = p_tenant;
  SELECT COALESCE(array_agg(x.attendance_id), '{}'),
         COALESCE(array_agg(x.attendance_id) FILTER (WHERE x.new_status IN ('present', 'trial_paid') AND x.old_status IS DISTINCT FROM 'present' AND x.old_status IS DISTINCT FROM 'trial_paid'), '{}')
    INTO v_changed, v_new
    FROM jsonb_to_recordset(p_changed) AS x(attendance_id uuid, old_status text, new_status text);

  FOR k IN SELECT x.lesson_session_id, x.student_id
             FROM jsonb_to_recordset(p_changed) AS x(lesson_session_id uuid, student_id uuid, old_status text, new_status text)
            WHERE x.old_status = 'absent' AND x.new_status IS DISTINCT FROM 'absent'
              AND x.new_status IS DISTINCT FROM 'present' AND x.new_status IS DISTINCT FROM 'trial_paid'
  LOOP
    PERFORM package_return_for(k.lesson_session_id, k.student_id);
  END LOOP;
  UPDATE absence_decisions x
     SET reason = 'not_missed', parent_package_id = NULL, decided_at = app_now(),
         kept_reason = CASE WHEN x.reason IN ('no_parent', 'trial', 'notice_in_time') THEN x.reason ELSE x.kept_reason END
    FROM attendance a
   WHERE a.id = x.attendance_id AND a.id = ANY (v_changed) AND a.status <> 'absent' AND x.reason <> 'not_missed';

  PERFORM 1 FROM parent_packages pp
    WHERE pp.tenant_id = p_tenant AND pp.status = 'active'
      AND pp.parent_id IN (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = ANY (v_students))
    ORDER BY pp.expires_on, pp.confirmed_at, pp.id
      FOR UPDATE;

  SELECT COALESCE(jsonb_object_agg(q.id, q.value), '{}') INTO v_value
    FROM (SELECT pp.id, pp.value_remaining + COALESCE(sum(pa.amount), 0) AS value
            FROM parent_packages pp
            LEFT JOIN (package_applications pa
                       JOIN absence_decisions dd ON dd.lesson_session_id = pa.lesson_session_id AND dd.student_id = pa.student_id
                        AND dd.reason = 'charged_package'
                        AND NOT EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.student_id = dd.student_id AND ss.reversed_at IS NULL
                                           AND ss.settled_through >= (dd.starts_at AT TIME ZONE 'Asia/Singapore')::date)
                       JOIN lesson_sessions ls ON ls.id = pa.lesson_session_id)
              ON pa.parent_package_id = pp.id AND pa.reversed_at IS NULL
             AND (dd.attendance_id = ANY (v_changed)
                  OR NOT EXISTS (SELECT 1 FROM billing_periods bp
                                  WHERE bp.tenant_id = p_tenant AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM')))
           WHERE pp.tenant_id = p_tenant AND pp.status = 'active'
             AND pp.parent_id IN (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = ANY (v_students))
           GROUP BY pp.id) q;

  FOR m IN
    SELECT a.id AS attendance_id, a.lesson_session_id, a.student_id, a.marked_at, a.status = 'absent' AS missed,
           a.id = ANY (v_changed) AS changed, c.old_status, c.edit_reason, c.was_charged, ls.class_id, ls.session_date,
           COALESCE(CASE WHEN a.status = 'absent' THEN (SELECT dd.starts_at FROM absence_decisions dd WHERE dd.attendance_id = a.id AND (dd.reason <> 'not_missed' OR dd.decided_at >= dd.starts_at)) END,
                    (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore') AS starts_at,
           EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id) AS invoiced
      FROM attendance a
      JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
      JOIN classes cl ON cl.id = ls.class_id AND cl.tenant_id = p_tenant
      LEFT JOIN jsonb_to_recordset(p_changed) AS c(attendance_id uuid, old_status text, edit_reason text, was_charged boolean) ON c.attendance_id = a.id
     WHERE a.student_id = ANY (v_students)
       AND (a.status = 'absent' OR a.id = ANY (v_new))
       AND (a.id = ANY (v_changed)
            OR (NOT EXISTS (SELECT 1 FROM billing_periods bp
                             WHERE bp.tenant_id = p_tenant AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM'))
                AND NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id)))
     ORDER BY starts_at, (a.status = 'absent'), a.student_id, a.lesson_session_id
  LOOP
    FOR k IN SELECT x.* FROM jsonb_to_recordset(v_redraw) AS x(session uuid, student uuid, attendance uuid, date date, at timestamptz)
              WHERE x.at <= m.starts_at ORDER BY x.at, x.student, x.session
    LOOP
      v_redraw := (SELECT COALESCE(jsonb_agg(e), '[]') FROM jsonb_array_elements(v_redraw) e WHERE (e ->> 'attendance')::uuid <> k.attendance);
      SELECT c.package_id, c.rate INTO p
        FROM package_candidates_for(k.session, k.student) c
       WHERE (v_value ->> c.package_id::text)::numeric >= c.rate
       ORDER BY c.draw_rank LIMIT 1;
      IF p.package_id IS NOT NULL THEN
        v_value := v_value || jsonb_build_object(p.package_id::text, (v_value ->> p.package_id::text)::numeric - p.rate);
        v_draws := v_draws || jsonb_build_object('package', p.package_id, 'session', k.session, 'student', k.student, 'date', k.date, 'rate', p.rate);
        v_covered := v_covered || k.attendance;
      END IF;
    END LOOP;

    IF NOT m.missed THEN
      IF m.invoiced OR EXISTS (SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id = m.lesson_session_id
                                 AND pa.student_id = m.student_id AND pa.reversed_at IS NULL) THEN
        CONTINUE;
      END IF;
      SELECT c.package_id, c.rate INTO p
        FROM package_candidates_for(m.lesson_session_id, m.student_id) c
       WHERE (v_value ->> c.package_id::text)::numeric >= c.rate
       ORDER BY c.draw_rank LIMIT 1;
      IF p.package_id IS NOT NULL THEN
        v_value := v_value || jsonb_build_object(p.package_id::text, (v_value ->> p.package_id::text)::numeric - p.rate);
        v_draws := v_draws || jsonb_build_object('package', p.package_id, 'session', m.lesson_session_id, 'student', m.student_id, 'date', m.session_date, 'rate', p.rate);
        v_covered := v_covered || m.attendance_id;
      END IF;
      CONTINUE;
    END IF;

    SELECT * INTO d FROM absence_decisions x WHERE x.attendance_id = m.attendance_id;
    v_first := COALESCE(d.first_marked_at, CASE WHEN m.changed THEN app_now() ELSE m.marked_at END);
    v_reason := NULL;
    v_package := NULL;
    SELECT f.reason, f.hours, f.deadline INTO v_free
      FROM private.absence_free_reason(p_tenant, m.student_id, m.class_id, m.session_date, m.starts_at, v_first) f;
    IF d.reason = 'charged_package' AND v_free.reason IS DISTINCT FROM 'notice_in_time'
       AND NOT EXISTS (SELECT 1 FROM parent_packages pp WHERE pp.id = d.parent_package_id AND pp.status = 'active') THEN
      CONTINUE;
    END IF;
    IF d.reason = 'charged_package' AND v_free.reason = 'settled_outside' THEN
      CONTINUE;
    END IF;
    IF d.undone_at IS NOT NULL THEN
      v_reason := 'undone';
    ELSIF d.reason IN ('no_parent', 'trial', 'notice_in_time', 'marked_early', 'lesson_cancelled') THEN
      v_reason := d.reason;
    ELSIF d.reason = 'not_missed' AND d.kept_reason IS NOT NULL THEN
      v_reason := d.kept_reason;
    ELSE
      v_reason := v_free.reason;
    END IF;

    IF v_reason IS NULL THEN
      v_ended := NULL;
      FOR p IN SELECT * FROM private.absence_packages(p_tenant, m.student_id,
                 private.lesson_category(m.student_id, m.class_id, m.session_date), m.session_date, m.starts_at, v_first) q
                ORDER BY q.draw_rank
      LOOP
        IF p.usable AND NOT m.invoiced THEN
          SELECT COALESCE(sum(pa.amount), 0) INTO v_later
            FROM package_applications pa
            JOIN lesson_sessions ls ON ls.id = pa.lesson_session_id
            JOIN attendance a ON a.lesson_session_id = pa.lesson_session_id AND a.student_id = pa.student_id AND a.status <> 'absent'
           WHERE pa.parent_package_id = p.package_id AND pa.reversed_at IS NULL AND pa.id <> ALL (v_returned)
             AND (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore' > m.starts_at
             AND NOT EXISTS (SELECT 1 FROM billing_periods bp
                              WHERE bp.tenant_id = p_tenant AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM'));
          v_now := COALESCE((v_value ->> p.package_id::text)::numeric, p.value_remaining);
          IF v_now + v_later >= p.rate THEN
            IF NOT p.undated THEN
              v_reason := 'dated_package';
              EXIT;
            END IF;
          END IF;
          IF p.undated AND COALESCE(d.reason, '') NOT IN ('package_ended', 'charged_adhoc') AND v_now + v_later >= p.rate THEN
            IF v_now < p.rate THEN
              SELECT pa.id, pa.amount, pa.lesson_session_id, pa.student_id, a.id AS attendance_id, ls.session_date,
                     (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore' AS starts_at INTO v_bump
                FROM package_applications pa
                JOIN lesson_sessions ls ON ls.id = pa.lesson_session_id
                JOIN attendance a ON a.lesson_session_id = pa.lesson_session_id AND a.student_id = pa.student_id AND a.status <> 'absent'
               WHERE pa.parent_package_id = p.package_id AND pa.reversed_at IS NULL AND pa.id <> ALL (v_returned)
                 AND NOT EXISTS (SELECT 1 FROM billing_periods bp
                                  WHERE bp.tenant_id = p_tenant AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM'))
               ORDER BY ls.session_date DESC, ls.start_time DESC, pa.student_id DESC, pa.id LIMIT 1;
              v_returned := v_returned || v_bump.id;
              v_redraw := v_redraw || jsonb_build_object('session', v_bump.lesson_session_id, 'student', v_bump.student_id,
                'attendance', v_bump.attendance_id, 'date', v_bump.session_date, 'at', v_bump.starts_at);
              PERFORM package_return_for(v_bump.lesson_session_id, v_bump.student_id);
              v_now := v_now + v_bump.amount;
            END IF;
            v_value := v_value || jsonb_build_object(p.package_id::text, v_now - p.rate);
            v_reason := 'charged_package';
            v_package := p.package_id;
            EXIT;
          END IF;
        END IF;

        SELECT max(z.at) INTO v_last FROM (
          SELECT (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore' AS at
            FROM package_applications pa
            JOIN lesson_sessions ls ON ls.id = pa.lesson_session_id
            JOIN attendance a ON a.lesson_session_id = pa.lesson_session_id AND a.student_id = pa.student_id AND a.status <> 'absent'
           WHERE pa.parent_package_id = p.package_id AND pa.reversed_at IS NULL AND pa.id <> ALL (v_returned)
          UNION ALL
          SELECT x.starts_at FROM absence_decisions x
           WHERE x.parent_package_id = p.package_id AND x.attendance_id <> m.attendance_id
             AND (x.starts_at, x.student_id) < (m.starts_at, m.student_id)) z
         WHERE z.at <= m.starts_at;
        IF NOT p.undated AND m.session_date > p.ends_on AND p.value_remaining >= p.rate THEN
          v_last := (p.ends_on + 1)::timestamp AT TIME ZONE 'Asia/Singapore';
        END IF;
        v_ended := GREATEST(v_ended, v_last, (SELECT pp.start_date::timestamp AT TIME ZONE 'Asia/Singapore' FROM parent_packages pp WHERE pp.id = p.package_id));
      END LOOP;

      IF v_reason IS NULL THEN
        v_reason := CASE
          WHEN v_ended IS NOT NULL AND NOT private.pays_since_package_ended(m.student_id,
                 private.lesson_category(m.student_id, m.class_id, m.session_date), v_ended, m.starts_at, v_returned, v_covered)
          THEN 'package_ended' ELSE 'charged_adhoc' END;
      END IF;
    END IF;

    IF v_reason = 'undone' THEN
      UPDATE absence_decisions SET reason = 'undone', decided_at = app_now() WHERE attendance_id = m.attendance_id AND reason <> 'undone';
    ELSE
      INSERT INTO absence_decisions AS x (attendance_id, tenant_id, lesson_session_id, student_id, starts_at, reason,
                                          parent_package_id, notice_hours, deadline, first_marked_at)
      VALUES (m.attendance_id, p_tenant, m.lesson_session_id, m.student_id, m.starts_at, v_reason,
              v_package, v_free.hours, v_free.deadline, v_first)
      ON CONFLICT (attendance_id) DO UPDATE
        SET reason = EXCLUDED.reason, parent_package_id = EXCLUDED.parent_package_id, starts_at = EXCLUDED.starts_at,
            notice_hours = EXCLUDED.notice_hours, deadline = EXCLUDED.deadline, decided_at = app_now()
        WHERE (x.reason, x.parent_package_id, x.starts_at, x.notice_hours, x.deadline)
              IS DISTINCT FROM (EXCLUDED.reason, EXCLUDED.parent_package_id, EXCLUDED.starts_at, EXCLUDED.notice_hours, EXCLUDED.deadline);
    END IF;

    SELECT pa.id, pa.parent_package_id INTO p FROM package_applications pa
     WHERE pa.lesson_session_id = m.lesson_session_id AND pa.student_id = m.student_id AND pa.reversed_at IS NULL;
    IF p.id IS NOT NULL AND p.parent_package_id IS DISTINCT FROM v_package THEN
      v_returned := v_returned || p.id;
    END IF;
    IF v_package IS NOT NULL AND p.parent_package_id IS DISTINCT FROM v_package THEN
      v_draws := v_draws || jsonb_build_object('package', v_package, 'session', m.lesson_session_id, 'student', m.student_id, 'date', m.session_date,
        'rate', (SELECT pp.rate_per_lesson FROM parent_packages pp WHERE pp.id = v_package));
    END IF;

    IF m.invoiced AND m.changed THEN
      PERFORM private.settle_lesson_credit(m.lesson_session_id, m.student_id,
        m.old_status IN ('present', 'trial_paid') OR (m.old_status = 'absent' AND COALESCE(m.was_charged, d.charged, false)),
        v_reason IN ('charged_adhoc', 'charged_package'),
        COALESCE(m.old_status, 'absent')::attendance_status, 'absent', m.edit_reason);
    END IF;
  END LOOP;

  FOR k IN SELECT pa.lesson_session_id, pa.student_id FROM package_applications pa WHERE pa.id = ANY (v_returned) LOOP
    PERFORM package_return_for(k.lesson_session_id, k.student_id);
  END LOOP;
  FOR k IN SELECT * FROM jsonb_to_recordset(v_draws) AS x(package uuid, session uuid, student uuid, date date, rate numeric) LOOP
    INSERT INTO package_applications (parent_package_id, amount, lesson_session_id, student_id, lesson_date)
    VALUES (k.package, k.rate, k.session, k.student, k.date);
    UPDATE parent_packages SET value_remaining = value_remaining - k.rate WHERE id = k.package;
  END LOOP;
  FOR k IN SELECT * FROM jsonb_to_recordset(v_redraw) AS x(session uuid, student uuid) LOOP
    PERFORM package_draw_for(k.session, k.student);
  END LOOP;
END;
$function$;

DROP FUNCTION private.pay_in_lesson_order(uuid, uuid[], uuid[], text[]);
DROP FUNCTION private.work_out_lessons(uuid, uuid[], uuid[], text[], jsonb);
DROP FUNCTION private.take_in_marks(uuid, jsonb, text[]);
DROP FUNCTION private.end_void(uuid, boolean);
DROP FUNCTION private.give_lesson_back(uuid, bigint, boolean);
DROP FUNCTION private.save_old_mark_facts(uuid, attendance_status);
DROP FUNCTION private.save_mark_facts(uuid, uuid, bigint, timestamptz, timestamptz);
DROP FUNCTION private.only_package(uuid);
DROP FUNCTION private.packages_for_mark(uuid, uuid, uuid, date, timestamptz, timestamptz, boolean);
DROP FUNCTION private.may_use_package(uuid, uuid);
DROP TABLE private.returned_lessons;
DROP TABLE private.mark_facts;
DROP SEQUENCE private.mark_step;
DROP INDEX public.attendance_student;
