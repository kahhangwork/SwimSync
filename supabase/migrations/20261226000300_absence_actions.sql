CREATE FUNCTION public.set_absence_charging(p_tenant uuid, p_enabled boolean, p_notice_hours integer, p_seen_id bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid  uuid := auth.uid();
  v_last absence_charge_terms%ROWTYPE;
  v_id   bigint;
BEGIN
  IF v_uid IS NULL OR (has_admin_area(p_tenant, 'billing', 'edit') AND has_admin_area(p_tenant, 'packages', 'edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'changing this needs edit access to both Billing and Packages' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_enabled IS NULL OR p_notice_hours IS NULL OR p_notice_hours NOT BETWEEN 1 AND 168 THEN
    RAISE EXCEPTION 'the notice must be a whole number of hours from 1 to 168' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM private.lock_absences(p_tenant);
  SELECT * INTO v_last FROM absence_charge_terms WHERE tenant_id = p_tenant ORDER BY id DESC LIMIT 1;
  IF v_last.id IS DISTINCT FROM p_seen_id THEN
    RAISE EXCEPTION 'someone else changed this setting. Reload the page and check it first' USING ERRCODE = 'AB001';
  END IF;
  IF v_last.enabled = p_enabled AND v_last.notice_hours = p_notice_hours THEN
    RETURN v_last.id;
  END IF;

  INSERT INTO absence_charge_terms (tenant_id, enabled, notice_hours, changed_by)
  VALUES (p_tenant, p_enabled, p_notice_hours, v_uid)
  RETURNING id INTO v_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, tenant_id, old_value, new_value)
  VALUES (v_uid, 'absence_charging_changed', 'Tenant', p_tenant, p_tenant,
          CASE WHEN v_last.id IS NOT NULL THEN jsonb_build_object('enabled', v_last.enabled, 'notice_hours', v_last.notice_hours) END,
          jsonb_build_object('enabled', p_enabled, 'notice_hours', p_notice_hours));

  PERFORM private.settle_absences_ahead(p_tenant);
  RETURN v_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.set_absence_charging(uuid, boolean, integer, bigint) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_absence_charging(uuid, boolean, integer, bigint) TO authenticated;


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


CREATE FUNCTION private.require_undo_absence(p_tenant uuid, p_reason_code text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF p_reason_code = 'charged_package' AND has_admin_area(p_tenant, 'packages', 'edit') IS NOT TRUE THEN
    RAISE EXCEPTION 'giving a package lesson back needs edit access to Packages' USING ERRCODE = 'insufficient_privilege';
  ELSIF p_reason_code = 'charged_adhoc' AND has_admin_area(p_tenant, 'billing', 'edit') IS NOT TRUE THEN
    RAISE EXCEPTION 'removing this charge needs edit access to Billing' USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION private.require_undo_absence(uuid, text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.undo_absence_charge(p_session uuid, p_student uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_tenant uuid;
  d        absence_decisions%ROWTYPE;
BEGIN
  SELECT x.tenant_id INTO v_tenant FROM absence_decisions x WHERE x.lesson_session_id = p_session AND x.student_id = p_student;
  IF v_uid IS NULL OR v_tenant IS NULL
     OR (has_admin_area(v_tenant, 'packages', 'edit') OR has_admin_area(v_tenant, 'billing', 'edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'you cannot change this charge' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF btrim(COALESCE(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'give a reason' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM private.lock_absences(v_tenant);
  SELECT * INTO d FROM absence_decisions x WHERE x.lesson_session_id = p_session AND x.student_id = p_student FOR UPDATE;
  IF d.charged IS NOT TRUE THEN
    RAISE EXCEPTION 'this lesson is not charged any more. Reload the page' USING ERRCODE = 'AB002';
  END IF;
  PERFORM private.require_undo_absence(v_tenant, d.reason);

  UPDATE absence_decisions
     SET reason = 'undone', parent_package_id = NULL, undone_at = app_now(), undone_by = v_uid, undone_reason = btrim(p_reason)
   WHERE attendance_id = d.attendance_id;
  PERFORM private.settle_absences(v_tenant, jsonb_build_array(jsonb_build_object(
    'attendance_id', d.attendance_id, 'lesson_session_id', p_session, 'student_id', p_student,
    'old_status', 'absent', 'new_status', 'absent', 'was_charged', true, 'edit_reason', 'The school removed the charge for this missed lesson')));

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, tenant_id, old_value, new_value)
  VALUES (v_uid, 'absence_charge_undone', 'lesson_session', p_session, v_tenant,
          jsonb_build_object('student_id', p_student, 'reason', d.reason, 'parent_package_id', d.parent_package_id),
          jsonb_build_object('student_id', p_student, 'undone_reason', btrim(p_reason)));
END;
$function$;
REVOKE ALL ON FUNCTION public.undo_absence_charge(uuid, uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.undo_absence_charge(uuid, uuid, text) TO authenticated;

CREATE FUNCTION public.absence_undo_reasons(p_session uuid)
 RETURNS TABLE(student_id uuid, undone_reason text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT d.student_id, d.undone_reason FROM absence_decisions d
   WHERE d.lesson_session_id = p_session AND d.undone_reason IS NOT NULL AND auth.uid() IS NOT NULL
     AND (is_platform_admin() OR has_admin_area(d.tenant_id, 'operations', 'view') OR has_admin_area(d.tenant_id, 'billing', 'view')
          OR has_admin_area(d.tenant_id, 'packages', 'view'))
$function$;
REVOKE ALL ON FUNCTION public.absence_undo_reasons(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.absence_undo_reasons(uuid) TO authenticated;

CREATE FUNCTION public.record_absence_message(p_student uuid, p_class uuid, p_date date, p_received_at timestamptz, p_reason text DEFAULT NULL)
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
REVOKE ALL ON FUNCTION public.record_absence_message(uuid, uuid, date, timestamptz, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.record_absence_message(uuid, uuid, date, timestamptz, text) TO authenticated;

CREATE FUNCTION public.missed_lesson_costs(p_student uuid, p_classes uuid[], p_dates date[])
 RETURNS TABLE(class_id uuid, session_date date, cost text, deadline timestamptz, notice_hours integer, told_in_time boolean)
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
REVOKE ALL ON FUNCTION public.missed_lesson_costs(uuid, uuid[], date[]) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.missed_lesson_costs(uuid, uuid[], date[]) TO authenticated;

CREATE FUNCTION public.repeated_misses(p_tenant uuid)
 RETURNS TABLE(student_id uuid, student_name text, class_id uuid, class_title text, misses integer, last_missed date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR has_admin_area(p_tenant, 'operations', 'view') IS NOT TRUE THEN
    RAISE EXCEPTION 'you cannot see this school''s attendance' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (SELECT t.enabled FROM absence_charge_terms t WHERE t.tenant_id = p_tenant ORDER BY t.id DESC LIMIT 1) IS NOT TRUE THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH marks AS (
    SELECT a.student_id AS sid, ls.class_id AS cid, ls.session_date AS on_date,
           (a.status = 'absent' AND d.reason IN ('charged_adhoc', 'charged_package', 'dated_package', 'package_ended', 'no_parent', 'settled_outside', 'undone')
             AND NOT EXISTS (SELECT 1 FROM absence_notices n WHERE n.student_id = a.student_id AND n.class_id = ls.class_id
                               AND n.session_date = ls.session_date AND n.withdrawn_at IS NULL)) AS silent
      FROM student_class_enrolments e
      JOIN classes c ON c.id = e.class_id AND c.tenant_id = p_tenant AND c.is_active
      JOIN students s ON s.id = e.student_id AND s.is_active
      JOIN lesson_sessions ls ON ls.class_id = e.class_id AND ls.cancelled_at IS NULL
       AND ls.session_date >= (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date
      JOIN attendance a ON a.lesson_session_id = ls.id AND a.student_id = e.student_id
      LEFT JOIN absence_decisions d ON d.attendance_id = a.id
     WHERE e.is_active AND a.status NOT IN ('cancelled_rain', 'cancelled_coach', 'holiday')
  ), runs AS (
    SELECT m.sid, m.cid, count(*)::integer AS n, max(m.on_date) AS last_on
      FROM marks m
     WHERE m.silent
       AND NOT EXISTS (SELECT 1 FROM marks later WHERE later.sid = m.sid AND later.cid = m.cid AND later.on_date > m.on_date AND NOT later.silent)
     GROUP BY m.sid, m.cid
  )
  SELECT r.sid, s.full_name, r.cid, c.title, r.n, r.last_on
    FROM runs r JOIN students s ON s.id = r.sid JOIN classes c ON c.id = r.cid
   WHERE r.n >= 2
   ORDER BY s.full_name, s.id, c.title, c.id;
END;
$function$;
REVOKE ALL ON FUNCTION public.repeated_misses(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.repeated_misses(uuid) TO authenticated;

CREATE FUNCTION public.set_package_end_date_removed(p_package uuid, p_removed boolean)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_old parent_packages%ROWTYPE;
  v_end date;
BEGIN
  SELECT * INTO v_old FROM parent_packages WHERE id = p_package;
  IF v_uid IS NULL OR has_admin_area(v_old.tenant_id, 'packages', 'edit') IS NOT TRUE THEN
    RAISE EXCEPTION 'you cannot change this package' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF private.absence_charging_used(v_old.tenant_id) THEN
    PERFORM private.lock_absences(v_old.tenant_id);
  END IF;
  SELECT * INTO v_old FROM parent_packages WHERE id = p_package FOR UPDATE;
  IF v_old.no_expiry = p_removed THEN
    RETURN v_old.expires_on;
  END IF;
  IF p_removed AND NOT private.absence_charging_on(v_old.tenant_id) THEN
    RAISE EXCEPTION 'A package can only go without an end date while you charge for missed lessons.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE parent_packages SET no_expiry = p_removed WHERE id = p_package RETURNING expires_on INTO v_end;
  INSERT INTO package_end_date_changes (parent_package_id, tenant_id, no_expiry, changed_by)
  VALUES (p_package, v_old.tenant_id, p_removed, v_uid);
  IF private.absence_charging_used(v_old.tenant_id) THEN
    PERFORM private.settle_absences_ahead(v_old.tenant_id, v_old.parent_id);
  END IF;
  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, tenant_id, old_value, new_value)
  VALUES (v_uid, CASE WHEN p_removed THEN 'package_end_date_removed' ELSE 'package_end_date_restored' END, 'parent_package', p_package, v_old.tenant_id,
          jsonb_build_object('expires_on', v_old.expires_on), jsonb_build_object('expires_on', v_end));
  RETURN v_end;
END;
$function$;
REVOKE ALL ON FUNCTION public.set_package_end_date_removed(uuid, boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_package_end_date_removed(uuid, boolean) TO authenticated;

CREATE FUNCTION public.undated_needs_charging()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT private.absence_charging_on(NEW.tenant_id) THEN
    RAISE EXCEPTION 'Packages with no end date can only be sold while missed lessons are charged.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.undated_needs_charging() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER trg_zz_undated_product_offered BEFORE INSERT ON public.package_products
  FOR EACH ROW WHEN (NEW.no_expiry AND NEW.is_active) EXECUTE FUNCTION public.undated_needs_charging();
CREATE TRIGGER trg_zz_undated_product_reoffered BEFORE UPDATE OF is_active ON public.package_products
  FOR EACH ROW WHEN (NEW.no_expiry AND NEW.is_active AND NOT OLD.is_active) EXECUTE FUNCTION public.undated_needs_charging();
CREATE TRIGGER trg_zz_undated_package_sold BEFORE INSERT ON public.parent_packages
  FOR EACH ROW WHEN (NEW.no_expiry) EXECUTE FUNCTION public.undated_needs_charging();

CREATE FUNCTION public.absence_parent_unlinked()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT d.tenant_id, jsonb_agg(jsonb_build_object('attendance_id', d.attendance_id, 'lesson_session_id', d.lesson_session_id,
             'student_id', d.student_id, 'old_status', 'absent', 'new_status', 'absent')) AS changed
      FROM absence_decisions d
     WHERE d.student_id = OLD.student_id AND d.reason = 'charged_adhoc'
       AND NOT EXISTS (SELECT 1 FROM parent_students ps WHERE ps.student_id = OLD.student_id)
       AND NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = d.lesson_session_id AND ii.student_id = d.student_id)
     GROUP BY d.tenant_id
  LOOP
    PERFORM private.lock_absences(t.tenant_id);
    PERFORM private.settle_absences(t.tenant_id, t.changed);
  END LOOP;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.absence_parent_unlinked() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER trg_absence_parent_unlinked AFTER DELETE ON public.parent_students
  FOR EACH ROW EXECUTE FUNCTION public.absence_parent_unlinked();

CREATE OR REPLACE FUNCTION public.derive_package_product_validity()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.validity_weeks IS NULL AND NEW.validity_months IS NOT NULL THEN
    NEW.validity_weeks := GREATEST(1, round(NEW.validity_months * 52.0 / 12.0)::int);
  ELSIF NEW.validity_months IS NULL AND NEW.validity_weeks IS NOT NULL THEN
    NEW.validity_months := GREATEST(1, round(NEW.validity_weeks * 12.0 / 52.0)::int);
  END IF;
  RETURN NEW;
END;
$function$;
