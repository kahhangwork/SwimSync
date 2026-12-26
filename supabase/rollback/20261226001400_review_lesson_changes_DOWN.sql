BEGIN;
LOCK TABLE private.billing_release IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF private.use_open_lessons() OR EXISTS (SELECT 1 FROM private.billing_review WHERE revision>0) THEN
    RAISE EXCEPTION 'Keep the compatible billing version after activation.';
  END IF;
END;
$$;
CREATE OR REPLACE FUNCTION private.lesson_charges(p_school uuid, p_marks uuid[], p_start date, p_end date)
 RETURNS TABLE(id uuid, lesson_session_id uuid, student_id uuid, status attendance_status, parent_id uuid, disposition text, session_date date, class_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT a.id,ls.id,a.student_id,a.status,ps.parent_id,
         CASE
           WHEN EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id=ls.id AND ii.student_id=a.student_id) THEN 'invoiced'
           WHEN EXISTS (SELECT 1 FROM private.lesson_waivers w WHERE w.tenant_id=p_school AND w.student_id=a.student_id
                         AND w.lesson_session_id=ls.id AND w.reversed_at IS NULL) THEN 'waived'
           WHEN EXISTS (SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id=ls.id AND pa.student_id=a.student_id
                         AND pa.reversed_at IS NULL) THEN 'funded'
           WHEN EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id=p_school AND ss.student_id=a.student_id
                         AND ss.reversed_at IS NULL AND (ss.settled_through>=ls.session_date OR EXISTS (
                           SELECT 1 FROM private.settlement_lessons sl WHERE sl.settlement_id=ss.id AND sl.lesson_session_id=ls.id))) THEN 'settled'
           WHEN EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(ls.session_date,'YYYY-MM')) THEN 'closed'
           WHEN a.status='absent' AND d.attendance_id IS NULL AND private.use_open_lessons() AND EXISTS (
                SELECT 1 FROM private.absence_terms_for(p_school,COALESCE(f.starts_at,
                  (ls.session_date+ls.start_time) AT TIME ZONE 'Asia/Singapore')) t WHERE t.applies) THEN 'unresolved'
           WHEN a.status='absent' AND d.reason='charged_package' THEN 'unresolved'
           WHEN a.status NOT IN ('present','trial_paid') AND NOT (a.status='absent' AND COALESCE(d.reason='charged_adhoc',false)) THEN 'free'
           WHEN s.tenant_id IS DISTINCT FROM p_school AND ps.parent_id IS NULL THEN 'unresolved'
           WHEN ps.parent_id IS NULL THEN 'unclaimed'
           WHEN (private.use_open_lessons() OR s.tenant_id IS DISTINCT FROM p_school) AND EXISTS (
             SELECT 1 FROM private.eligible_marks(p_school,ARRAY[a.student_id],a.id) e WHERE e.review_family) THEN 'unresolved'
           WHEN EXISTS (SELECT 1 FROM invoices i WHERE i.tenant_id=p_school AND i.parent_id=ps.parent_id
                           AND i.billing_month=to_char(ls.session_date,'YYYY-MM')::bpchar) THEN 'reported_late'
           ELSE 'invoice'
         END,
         ls.session_date,c.id
    FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id JOIN classes c ON c.id=ls.class_id
      JOIN students s ON s.id=a.student_id LEFT JOIN parent_students ps ON ps.student_id=a.student_id
      LEFT JOIN absence_decisions d ON d.attendance_id=a.id AND d.tenant_id=p_school
      LEFT JOIN private.mark_facts f ON f.attendance_id=a.id
   WHERE c.tenant_id=p_school AND (p_marks IS NULL OR a.id=ANY(p_marks))
     AND (p_start IS NULL OR ls.session_date>=p_start) AND (p_end IS NULL OR ls.session_date<p_end)
$function$;

CREATE OR REPLACE FUNCTION public.billing_month_ready(p_tenant_id uuid, p_billing_month text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  first_day date := (p_billing_month||'-01')::date;
  end_day date := (first_day+interval '1 month')::date;
BEGIN
  IF NOT private.use_open_lessons() THEN RETURN false; END IF;
  PERFORM private.lock_absences(p_tenant_id);
  IF first_day IS NULL OR p_billing_month<>to_char(first_day,'YYYY-MM') OR end_day>app_today()
     OR NOT EXISTS (SELECT 1 FROM tenants WHERE id=p_tenant_id AND suspended_at IS NULL) THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM billing_periods WHERE tenant_id=p_tenant_id AND billing_month=p_billing_month) THEN
    RETURN true;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM lesson_sessions ls JOIN classes c ON c.id=ls.class_id JOIN attendance a ON a.lesson_session_id=ls.id
                WHERE c.tenant_id=p_tenant_id AND ls.session_date>=first_day AND ls.session_date<end_day)
     OR private.billing_gaps(p_tenant_id,least(first_day,markable_floor(p_tenant_id)),end_day)
     OR EXISTS (SELECT 1 FROM private.lesson_charges(p_tenant_id,NULL,NULL,end_day) l
                 WHERE l.disposition IN ('invoice','unclaimed','unresolved')) THEN
    RETURN false;
  END IF;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.require_invoice_lines(p_school uuid, p_parent uuid, p_month text, p_items jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  first_day date := (p_month||'-01')::date;
  lines_changed boolean;
  prices_changed boolean;
BEGIN
  IF NOT private.use_open_lessons() THEN RETURN; END IF;
  PERFORM private.lock_absences(p_school);
  IF p_month IS DISTINCT FROM to_char(first_day,'YYYY-MM') OR first_day>=date_trunc('month',app_today()::timestamp)::date
      OR NOT EXISTS (SELECT 1 FROM tenants WHERE id=p_school AND suspended_at IS NULL)
      OR EXISTS (SELECT 1 FROM billing_periods WHERE tenant_id=p_school AND billing_month=p_month)
      OR EXISTS (SELECT 1 FROM invoices WHERE tenant_id=p_school AND parent_id=p_parent AND billing_month=p_month::bpchar)
      OR EXISTS (SELECT 1 FROM private.lesson_charges(p_school,NULL,first_day,(first_day+interval '1 month')::date) l
                  WHERE l.disposition='unresolved' AND (l.parent_id=p_parent OR l.parent_id IS NULL)) THEN
    RAISE EXCEPTION 'This billing month or its lessons changed. Refresh and try again.' USING ERRCODE='MK001';
  END IF;
  PERFORM 1 FROM classes c WHERE c.tenant_id=p_school ORDER BY c.id FOR SHARE;
  IF private.billing_gaps(p_school,least(first_day,markable_floor(p_school)),(first_day+interval '1 month')::date)
     OR EXISTS (SELECT 1 FROM private.lesson_charges(p_school,NULL,NULL,first_day) l
                 WHERE l.disposition IN ('invoice','unclaimed','unresolved')) THEN
    RAISE EXCEPTION 'Check attendance and earlier billing before invoicing.' USING ERRCODE='MK001';
  END IF;
  WITH expected AS MATERIALIZED (
    SELECT * FROM private.invoice_lesson_prices(p_school,p_parent,first_day)
  ), supplied AS (
    SELECT *,count(*) OVER (PARTITION BY student_id,lesson_session_id) AS copies
      FROM jsonb_to_recordset(p_items) x(student_id uuid,lesson_session_id uuid,attendance_status attendance_status,
                                 session_date date,amount numeric,price_class_id uuid)
  )
  SELECT bool_or(e.student_id IS NULL OR s.student_id IS NULL OR s.copies<>1
            OR (e.attendance_status,e.session_date) IS DISTINCT FROM (s.attendance_status,s.session_date)),
         bool_or(e.amount IS NULL OR e.amount<0 OR (e.amount=0 AND e.price_class_id IS NOT NULL)
              OR (e.amount,e.price_class_id) IS DISTINCT FROM (s.amount,s.price_class_id))
    INTO lines_changed,prices_changed
    FROM expected e FULL JOIN supplied s USING(student_id,lesson_session_id);
  IF lines_changed IS NOT FALSE THEN
    RAISE EXCEPTION 'a mark changed after this invoice was worked out' USING ERRCODE='MK001';
  END IF;
  IF prices_changed IS NOT FALSE THEN
    RAISE EXCEPTION 'a class price changed after this invoice was worked out' USING ERRCODE='PR001';
  END IF;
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

  IF p_received_at <= d.starts_at - make_interval(hours => v_hours) THEN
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

CREATE OR REPLACE FUNCTION public.set_package_end_date_removed(p_package uuid, p_removed boolean)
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
      SELECT jsonb_agg(jsonb_build_object('attendance_id', a.id, 'lesson_session_id', a.lesson_session_id, 'student_id', a.student_id,
                                          'old_status', a.status, 'new_status', a.status))
        FROM unnest(v_lessons, v_students) AS x(lesson_session_id, student_id)
        JOIN attendance a ON a.lesson_session_id = x.lesson_session_id AND a.student_id = x.student_id
        JOIN package_applications pa ON pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL));
  END IF;
  RETURN v_drawn;
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_absence_notice(p_student_id uuid, p_class_id uuid, p_session_date date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_class  classes%ROWTYPE;
  v_lesson lesson_sessions%ROWTYPE;
  v_parent boolean := parent_owns_student(p_student_id);
  v_start  timestamptz;
  v_id     uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT * INTO v_class FROM classes WHERE id = p_class_id;
  IF (v_parent OR has_admin_area(v_class.tenant_id, 'operations', 'edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'only this child''s parent or their school can say they will be absent' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM 1 FROM students WHERE id = p_student_id AND tenant_id = v_class.tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'that child is not at this school' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_lesson FROM lesson_sessions WHERE class_id = p_class_id AND session_date = p_session_date;
  v_start := private.lesson_starts_at(p_class_id, p_session_date);
  IF v_lesson.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'this lesson is already cancelled';
  END IF;
  IF v_lesson.id IS NULL THEN
    IF NOT v_class.is_active THEN
      RAISE EXCEPTION '% is no longer running', v_class.title;
    END IF;
    PERFORM assert_class_runs_on(p_class_id, p_session_date);
  END IF;

  IF NOT EXISTS (
       SELECT 1 FROM student_class_enrolments e
        WHERE e.student_id = p_student_id AND e.class_id = p_class_id
          AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date <= p_session_date
          AND (e.unenrolled_at IS NULL OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= p_session_date))
     AND NOT EXISTS (
       SELECT 1 FROM trial_bookings t
        WHERE t.student_id = p_student_id AND t.class_id = p_class_id
          AND t.session_date = p_session_date AND t.cancelled_at IS NULL)
     AND NOT EXISTS (
       SELECT 1 FROM makeup_bookings m
        WHERE m.student_id = p_student_id AND m.class_id = p_class_id
          AND m.session_date = p_session_date AND m.cancelled_at IS NULL) THEN
    RAISE EXCEPTION 'this child is not expected at that lesson';
  END IF;

  IF EXISTS (SELECT 1 FROM attendance WHERE lesson_session_id = v_lesson.id AND student_id = p_student_id) THEN
    RAISE EXCEPTION 'attendance is already saved for this lesson';
  END IF;
  IF v_parent AND app_now() >= v_start THEN
    RAISE EXCEPTION 'this lesson has already started. Contact the school instead';
  END IF;

  INSERT INTO absence_notices (tenant_id, student_id, class_id, session_date, scheduled_start, source, received_at, recorded_by)
  VALUES (v_class.tenant_id, p_student_id, p_class_id, p_session_date, v_start,
          CASE WHEN v_parent THEN 'parent' ELSE 'school' END, app_now(), v_uid)
  ON CONFLICT (student_id, class_id, session_date) WHERE withdrawn_at IS NULL DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM absence_notices
     WHERE student_id = p_student_id AND class_id = p_class_id
       AND session_date = p_session_date AND withdrawn_at IS NULL;
  END IF;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'this changed while you were saving. Try again';
  END IF;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.book_trial(p_class_id uuid, p_session_date date, p_student_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor    UUID := auth.uid();
  v_tenant   UUID;
  v_category UUID;
  v_class_day day_of_week;
  v_booking  UUID;
  v_class_title TEXT;
  v_host_active BOOLEAN;
  v_cap      SMALLINT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT c.tenant_id, c.category_id, c.day_of_week, c.title, c.is_active
    INTO v_tenant, v_category, v_class_day, v_class_title, v_host_active
    FROM classes c WHERE c.id = p_class_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  IF NOT v_host_active THEN
    RAISE EXCEPTION '% is no longer running', v_class_title;
  END IF;

  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may book a trial';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM students s
     WHERE s.id = p_student_id AND s.tenant_id = v_tenant
  ) THEN
    RAISE EXCEPTION 'that child belongs to another business';
  END IF;

  IF p_session_date < markable_floor(v_tenant) THEN
    RAISE EXCEPTION
      'A trial cannot be booked before % — that month has been billed.',
      sg_date_label(markable_floor(v_tenant), 'DD Mon YYYY');
  END IF;

  IF (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
        )[EXTRACT(DOW FROM p_session_date)::int + 1] <> v_class_day::text THEN
    RAISE EXCEPTION
      '% runs on a %, but % is a %',
      v_class_title,
      v_class_day,
      sg_date_label(p_session_date, 'DD Mon YYYY'),
      (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
        )[EXTRACT(DOW FROM p_session_date)::int + 1];
  END IF;

  IF EXISTS (
    SELECT 1 FROM student_class_enrolments e
     WHERE e.student_id = p_student_id AND e.is_active
  ) THEN
    RAISE EXCEPTION
      'that child is already enrolled in a class — trials are for children not yet in one';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM parent_students ps
      JOIN parent_packages pp ON pp.parent_id = ps.parent_id
     WHERE ps.student_id = p_student_id
       AND pp.tenant_id = v_tenant
       AND pp.status = 'active'
       AND pp.value_remaining > 0
       AND (pp.student_id IS NULL OR pp.student_id = p_student_id)
       AND (pp.expires_on IS NULL OR pp.expires_on >= p_session_date)
  ) THEN
    RAISE EXCEPTION
      'that family already has a prepaid package with this business — a trial is for new families';
  END IF;

  PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;

  IF NOT EXISTS (SELECT 1 FROM classes WHERE id = p_class_id AND is_active) THEN
    RAISE EXCEPTION '% is no longer running', v_class_title;
  END IF;

  IF EXISTS (
    SELECT 1 FROM lesson_sessions ls
     WHERE ls.class_id = p_class_id
       AND ls.session_date = p_session_date
       AND ls.cancelled_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION
      '% on % has been cancelled — restore the lesson first, or pick another date',
      v_class_title, sg_date_label(p_session_date, 'DD Mon YYYY');
  END IF;

  v_cap := class_effective_capacity(p_class_id);
  IF v_cap IS NOT NULL
     AND class_expected_count(p_class_id, p_session_date) >= v_cap THEN
    RAISE EXCEPTION
      '% is full on % (% of %) — free a place or raise the class''s maximum first',
      v_class_title, sg_date_label(p_session_date, 'DD Mon YYYY'),
      class_expected_count(p_class_id, p_session_date), v_cap;
  END IF;

  INSERT INTO trial_bookings
    (tenant_id, student_id, class_id, session_date, category_id, booked_by)
  VALUES (v_tenant, p_student_id, p_class_id, p_session_date, v_category, v_actor)
  RETURNING id INTO v_booking;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (
    v_actor, 'trial_booked', 'Student', p_student_id,
    jsonb_build_object('class_id', p_class_id, 'session_date', p_session_date,
                       'category_id', v_category, 'booking_id', v_booking)
  );

  RETURN v_booking;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_day_holiday(p_tenant uuid, p_date date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_dow   text := (ARRAY['monday','tuesday','wednesday','thursday','friday','saturday','sunday'])
                    [EXTRACT(ISODOW FROM p_date)::int];
  v_name  text;
  v_count integer;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to void a day for this business.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF private.use_open_lessons() THEN
    PERFORM private.lock_absences(p_tenant);
  END IF;
  SELECT name INTO v_name FROM tenant_public_holidays
   WHERE tenant_id = p_tenant AND holiday_date = p_date
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Add % to the public-holiday calendar before voiding its lessons.', p_date
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO lesson_sessions (class_id, session_date, start_time, end_time)
  SELECT c.id, p_date, c.start_time, c.end_time
  FROM classes c
  WHERE c.tenant_id = p_tenant
    AND c.day_of_week::text = v_dow
    AND (c.is_active OR (c.deactivated_at IS NOT NULL
         AND (c.deactivated_at AT TIME ZONE 'Asia/Singapore')::date >= p_date))
  ON CONFLICT (class_id, session_date) DO NOTHING;

  WITH sessions AS (
    SELECT ls.id AS session_id, ls.class_id
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
    WHERE ls.session_date = p_date
      AND c.tenant_id = p_tenant
      AND c.day_of_week::text = v_dow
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
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM ins;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
  VALUES (p_tenant, v_actor, 'holiday_voided', 'Tenant', p_tenant,
          jsonb_build_object('holiday_date', p_date, 'holiday_name', v_name, 'marks_voided', v_count));

  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.restore_day_holiday(p_tenant uuid, p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor    uuid := auth.uid();
  v_name     text;
  v_children text;
  v_unpaid   text[] := '{}';
  v_dead     text[];
  v_invoiced text[];
  v_back     uuid[];
  v_apps     uuid[];
  v_restored integer;
  v_removed  integer;
  r          record;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to un-void a day for this business.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF private.use_open_lessons() THEN
    PERFORM private.lock_absences(p_tenant);
  END IF;
  SELECT name INTO v_name FROM tenant_public_holidays
   WHERE tenant_id = p_tenant AND holiday_date = p_date
     FOR UPDATE;

  IF private.use_open_lessons() THEN
    IF EXISTS (SELECT 1 FROM billing_periods WHERE tenant_id = p_tenant AND billing_month = to_char(p_date,'YYYY-MM'))
       OR EXISTS (
         SELECT 1 FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
           JOIN classes c ON c.id=ls.class_id
          WHERE c.tenant_id=p_tenant AND ls.session_date=p_date AND a.status='holiday'
            AND (EXISTS (SELECT 1 FROM invoices i JOIN parent_students ps ON ps.parent_id=i.parent_id
                          WHERE i.tenant_id=p_tenant AND ps.student_id=a.student_id AND i.billing_month=to_char(p_date,'YYYY-MM')::bpchar)
              OR EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id=ls.id AND ii.student_id=a.student_id)
              OR EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id=p_tenant AND ss.student_id=a.student_id
                         AND ss.reversed_at IS NULL AND ss.settled_through>=p_date))) THEN
      RAISE EXCEPTION 'This day includes billed or settled lessons. Review the lessons individually.' USING ERRCODE='HD004';
    END IF;
  ELSIF private.absence_charging_used(p_tenant) THEN
    PERFORM private.lock_absences(p_tenant);
  END IF;

  PERFORM 1
     FROM attendance a
     JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
     JOIN classes c ON c.id = ls.class_id
    WHERE c.tenant_id = p_tenant AND ls.session_date = p_date AND a.status = 'holiday'
    ORDER BY a.lesson_session_id, a.student_id
      FOR UPDATE OF a;

  PERFORM 1
     FROM credit_notes cn
     JOIN lesson_sessions ls ON ls.id = cn.lesson_session_id
     JOIN classes c ON c.id = ls.class_id
    WHERE c.tenant_id = p_tenant AND ls.session_date = p_date AND cn.status <> 'reversed'
    ORDER BY cn.id
      FOR UPDATE OF cn;

  SELECT string_agg(DISTINCT s.full_name, ', ' ORDER BY s.full_name) INTO v_children
    FROM attendance a
    JOIN private.mark_before_holiday m ON m.attendance_id = a.id
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id
    JOIN students s ON s.id = a.student_id
    JOIN invoice_items ii ON ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id
    JOIN credit_notes cn ON cn.invoice_item_id = ii.id AND cn.status <> 'reversed'
   WHERE c.tenant_id = p_tenant AND ls.session_date = p_date AND a.status = 'holiday'
     AND m.status IN ('present', 'trial_paid')
     AND (cn.status <> 'available' OR cn.applied_to_invoice_id IS NOT NULL
          OR EXISTS (SELECT 1 FROM credit_applications ca
                      WHERE ca.credit_note_id = cn.id AND ca.reversed_at IS NULL));
  IF v_children IS NOT NULL THEN
    RAISE EXCEPTION
      'Nothing was restored. An invoice has already used the credit note for this day: %. Void that credit note first, then press Restore again.',
      v_children USING ERRCODE = 'HD002';
  END IF;

  IF NOT private.use_open_lessons() THEN
  FOR r IN
    SELECT a.lesson_session_id, a.student_id, s.full_name,
           pa.parent_package_id, pa.amount, pa.invoice_item_id,
           EXISTS (SELECT 1 FROM parent_packages pp
                    WHERE pp.id = pa.parent_package_id
                      AND EXISTS (SELECT 1 FROM parent_students ps
                                   WHERE ps.parent_id = pp.parent_id AND ps.student_id = a.student_id)
                      AND (pp.student_id IS NULL OR pp.student_id = a.student_id)
                      AND (pp.category_id IS NULL OR pp.category_id = COALESCE(
                             (SELECT mb.category_id FROM makeup_bookings mb
                               WHERE mb.student_id = a.student_id AND mb.class_id = c.id
                                 AND mb.session_date = p_date AND mb.cancelled_at IS NULL
                               ORDER BY mb.booked_at LIMIT 1),
                             c.category_id))
                      AND p_date >= pp.start_date
                      AND (pp.no_expiry OR p_date <= pp.expires_on)) AS may_use
      FROM attendance a
      JOIN private.mark_before_holiday m ON m.attendance_id = a.id
      JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
      JOIN classes c ON c.id = ls.class_id
      JOIN students s ON s.id = a.student_id
      JOIN package_applications pa ON pa.id = m.package_application_id
     WHERE c.tenant_id = p_tenant AND ls.session_date = p_date AND a.status = 'holiday'
       AND m.status IN ('present', 'trial_paid')
       AND (pa.invoice_item_id IS NOT NULL
            OR (NOT EXISTS (SELECT 1 FROM invoice_items ii
                             WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id)
                AND NOT EXISTS (SELECT 1 FROM student_settlements ss
                                 WHERE ss.tenant_id = p_tenant AND ss.student_id = a.student_id AND ss.reversed_at IS NULL
                                   AND ss.settled_through >= p_date AND ss.recorded_at > pa.reversed_at)))
     ORDER BY pa.parent_package_id, a.lesson_session_id, a.student_id
  LOOP
    UPDATE parent_packages
       SET value_remaining = value_remaining - r.amount
     WHERE id = r.parent_package_id AND r.may_use AND status = 'active' AND value_remaining >= r.amount;
    IF FOUND THEN
      INSERT INTO package_applications
        (parent_package_id, amount, invoice_item_id, lesson_session_id, student_id, lesson_date)
      VALUES (r.parent_package_id, r.amount, r.invoice_item_id,
              CASE WHEN r.invoice_item_id IS NULL THEN r.lesson_session_id END,
              CASE WHEN r.invoice_item_id IS NULL THEN r.student_id END,
              CASE WHEN r.invoice_item_id IS NULL THEN p_date END);
    ELSIF r.invoice_item_id IS NOT NULL THEN
      v_unpaid := v_unpaid || r.full_name;
    END IF;
  END LOOP;
  END IF;

  WITH upd AS (
    UPDATE attendance a
       SET status         = m.status,
           marked_by      = m.marked_by,
           marked_at      = m.marked_at,
           last_edited_by = m.last_edited_by,
           last_edited_at = m.last_edited_at,
           edit_reason    = m.edit_reason
      FROM private.mark_before_holiday m, lesson_sessions ls, classes c
     WHERE m.attendance_id = a.id
       AND a.lesson_session_id = ls.id
       AND ls.class_id = c.id
       AND c.tenant_id = p_tenant
       AND ls.session_date = p_date
       AND a.status = 'holiday'
    RETURNING a.id, m.package_application_id
  )
  SELECT array_agg(id), array_agg(package_application_id), count(*) INTO v_back, v_apps, v_restored FROM upd;

  IF NOT private.use_open_lessons() THEN
  SELECT array_agg(DISTINCT x.full_name) FILTER (WHERE x.never_billed),
         COALESCE(array_agg(DISTINCT x.full_name) FILTER (WHERE x.had_package AND NOT x.never_billed), '{}')
    INTO v_dead, v_invoiced
    FROM (
      SELECT s.full_name, pa.id IS NOT NULL AS had_package,
             EXISTS (SELECT 1 FROM billing_periods bp
                      WHERE bp.tenant_id = p_tenant AND bp.billing_month = to_char(p_date, 'YYYY-MM'))
             OR EXISTS (SELECT 1 FROM student_settlements ss
                         WHERE ss.tenant_id = p_tenant AND ss.student_id = a.student_id AND ss.reversed_at IS NULL AND ss.settled_through >= p_date)
             OR (EXISTS (SELECT 1 FROM parent_students ps WHERE ps.student_id = a.student_id)
                 AND NOT EXISTS (
                   SELECT 1 FROM parent_students ps
                    WHERE ps.student_id = a.student_id
                      AND NOT EXISTS (SELECT 1 FROM invoices i
                                       WHERE i.tenant_id = p_tenant AND i.parent_id = ps.parent_id
                                         AND i.billing_month = to_char(p_date, 'YYYY-MM')))) AS never_billed
        FROM unnest(v_back, v_apps) b(mark, app)
        JOIN attendance a ON a.id = b.mark
        JOIN students s ON s.id = a.student_id
        LEFT JOIN package_applications pa ON pa.id = b.app
       WHERE a.status IN ('present', 'trial_paid')
         AND NOT EXISTS (SELECT 1 FROM invoice_items ii
                          WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id)
         AND NOT EXISTS (SELECT 1 FROM package_applications live
                          WHERE live.lesson_session_id = a.lesson_session_id AND live.student_id = a.student_id
                            AND live.reversed_at IS NULL)
         AND NOT EXISTS (SELECT 1 FROM student_settlements ss
                          WHERE ss.tenant_id = p_tenant AND ss.student_id = a.student_id AND ss.reversed_at IS NULL AND ss.settled_through >= p_date
                            AND (pa.id IS NULL OR ss.recorded_at > pa.reversed_at))
    ) x;
  v_unpaid := v_unpaid || v_dead;
  IF v_unpaid <> '{}' THEN
    SELECT string_agg(DISTINCT n, ', ' ORDER BY n) INTO v_children FROM unnest(v_unpaid) n;
    RAISE EXCEPTION
      'Nothing was restored. No package or later invoice would charge for this day: %. Mark that day''s lessons by hand, and collect for the children named here yourself.',
      v_children USING ERRCODE = 'HD003';
  END IF;

  ELSE
    v_invoiced := ARRAY[]::text[];
  END IF;

  WITH del AS (
    DELETE FROM attendance a
    USING lesson_sessions ls, classes c
    WHERE a.lesson_session_id = ls.id
      AND ls.class_id = c.id
      AND c.tenant_id = p_tenant
      AND ls.session_date = p_date
      AND a.status = 'holiday'
    RETURNING 1
  )
  SELECT count(*) INTO v_removed FROM del;

  DELETE FROM lesson_sessions ls
  USING classes c
  WHERE ls.class_id = c.id
    AND c.tenant_id = p_tenant
    AND ls.session_date = p_date
    AND ls.off_schedule_reason IS NULL
    AND ls.cancelled_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM private.lesson_waivers w WHERE w.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM attendance x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM invoice_items x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM package_applications x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM session_coaches x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM session_coach_absences x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM coach_payout_items x JOIN coach_payouts p ON p.id = x.payout_id
                     WHERE x.lesson_session_id = ls.id AND p.status = 'paid');

  IF v_restored + v_removed > 0 THEN
    INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
    VALUES (p_tenant, v_actor, 'holiday_restored', 'Tenant', p_tenant,
            jsonb_build_object('holiday_date', p_date, 'holiday_name', v_name,
                               'marks_restored', v_restored, 'marks_removed', v_removed));
  END IF;

  RETURN jsonb_build_object('restored', v_restored, 'unsaved', v_removed, 'invoiced', to_jsonb(v_invoiced));
END;
$function$;

CREATE OR REPLACE FUNCTION public.extend_package_to(p_package_id uuid, p_seen_end date, p_new_end date, p_reason text DEFAULT ''::text)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_end    DATE;
BEGIN
  SELECT tenant_id INTO v_tenant FROM parent_packages WHERE id = p_package_id;
  IF NOT COALESCE(is_platform_admin() OR has_admin_area(v_tenant, 'packages', 'edit'), false) THEN
    RAISE EXCEPTION 'Not authorized to extend this package.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF private.use_open_lessons() THEN
    PERFORM private.lock_absences(v_tenant);
  END IF;
  SELECT expires_on INTO v_end FROM parent_packages WHERE id = p_package_id FOR UPDATE;
  IF v_end IS DISTINCT FROM p_seen_end THEN
    RAISE EXCEPTION 'The end date is now %, so nothing was changed. Check the new end date before extending.',
      COALESCE(sg_date_label(v_end, 'FMDD Mon YYYY'), 'not set')
      USING ERRCODE = 'PK003';
  END IF;

  PERFORM extend_package(p_package_id, p_new_end - p_seen_end, p_reason);
  RETURN (SELECT expires_on FROM parent_packages WHERE id = p_package_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_carried_over_package(p_parent uuid, p_product uuid, p_original_start date, p_lessons_remaining integer, p_student uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_product  package_products%ROWTYPE;
  v_end      DATE;
  v_id       UUID;
  v_cons     TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_product FROM package_products WHERE id = p_product;
  IF v_product.id IS NULL THEN
    RAISE EXCEPTION 'Unknown package product.' USING ERRCODE = 'check_violation';
  END IF;

  IF NOT (is_platform_admin() OR has_admin_area(v_product.tenant_id, 'packages', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to bring in a package for this business.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT v_product.is_active THEN
    RAISE EXCEPTION 'That package is no longer offered.' USING ERRCODE = 'check_violation';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM parent_tenants pt
                  WHERE pt.parent_id = p_parent AND pt.tenant_id = v_product.tenant_id) THEN
    RAISE EXCEPTION 'That family is not in this business.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_original_start IS NULL THEN
    RAISE EXCEPTION 'Choose the date the package originally started.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_original_start > app_today() THEN
    RAISE EXCEPTION 'The original start date can''t be in the future.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_lessons_remaining IS NULL OR p_lessons_remaining < 1 OR p_lessons_remaining > v_product.lesson_count THEN
    RAISE EXCEPTION 'Lessons remaining must be between 1 and %.', v_product.lesson_count
      USING ERRCODE = 'check_violation';
  END IF;

  v_end := package_effective_end(p_original_start, v_product.validity_weeks, 0, 0, 0);
  IF NOT v_product.no_expiry AND v_end < app_today() THEN
    RAISE EXCEPTION 'That package expired on % — it can''t be brought in.', sg_date_label(v_end, 'FMDD Mon YYYY')
      USING ERRCODE = 'check_violation';
  END IF;

  BEGIN
    INSERT INTO parent_packages (tenant_id, parent_id, product_id, status, student_id,
                                 carried_over_start, carried_over_lessons)
    VALUES (v_product.tenant_id, p_parent, p_product, 'active', p_student,
            p_original_start, p_lessons_remaining)
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_cons = CONSTRAINT_NAME;
    IF v_cons = 'parent_packages_carried_once' THEN
      RAISE EXCEPTION 'This package has already been brought in.' USING ERRCODE = 'check_violation';
    END IF;
    RAISE;
  END;

  IF EXISTS (SELECT 1 FROM referrals r
              WHERE r.referee_parent_id = p_parent AND r.tenant_id = v_product.tenant_id
                AND r.status = 'pending') THEN
    RAISE EXCEPTION 'This family joined with a referral code. Void their referral on the Referrals page (Void referral) before bringing in a package.'
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  SELECT auth.uid(), 'package_carried_over', 'parent_package', pp.id,
         jsonb_build_object('original_start', pp.carried_over_start, 'lessons_remaining', pp.carried_over_lessons,
                            'rate_per_lesson', pp.rate_per_lesson, 'start_date', pp.start_date,
                            'expires_on', pp.expires_on)
    FROM parent_packages pp WHERE pp.id = v_id;

  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.holiday_reconcile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_dates DATE[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT ls.session_date) INTO v_dates
    FROM newtab n JOIN lesson_sessions ls ON ls.id = n.lesson_session_id
    WHERE n.status = 'holiday';
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT ls.session_date) INTO v_dates
    FROM oldtab o JOIN lesson_sessions ls ON ls.id = o.lesson_session_id
    WHERE o.status = 'holiday';
  ELSE
    SELECT array_agg(DISTINCT d) INTO v_dates FROM (
      SELECT ls.session_date AS d FROM newtab n JOIN lesson_sessions ls ON ls.id = n.lesson_session_id WHERE n.status = 'holiday'
      UNION
      SELECT ls.session_date     FROM oldtab o JOIN lesson_sessions ls ON ls.id = o.lesson_session_id WHERE o.status = 'holiday'
    ) u;
  END IF;

  IF v_dates IS NOT NULL THEN
    PERFORM apply_holiday_reconcile(v_dates);
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.holiday_reconcile_on_activation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_dates DATE[];
BEGIN
  IF NOT (
       (TG_OP = 'INSERT' AND NEW.status = 'active')
    OR (TG_OP = 'UPDATE' AND NEW.status = 'active' AND OLD.status IS DISTINCT FROM NEW.status)
  ) THEN
    RETURN NULL;
  END IF;

  SELECT array_agg(DISTINCT ls.session_date) INTO v_dates
  FROM attendance a
  JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
  JOIN classes c          ON c.id  = ls.class_id
  JOIN parent_students ps ON ps.student_id = a.student_id AND ps.parent_id = NEW.parent_id
  WHERE a.status = 'holiday'
    AND c.tenant_id = NEW.tenant_id
    AND ls.session_date >= NEW.start_date
    AND ls.session_date <  COALESCE(NEW.carried_over_start, NEW.start_date) + (NEW.validity_weeks * 7)
    AND (NEW.category_id IS NULL OR c.category_id = NEW.category_id);

  IF v_dates IS NOT NULL THEN
    PERFORM apply_holiday_reconcile(v_dates);
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.reassign_package_child(p_package uuid, p_student uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_pkg    parent_packages%ROWTYPE;
  v_end    DATE;
  v_dates  DATE[];
  r        RECORD;
BEGIN
  SELECT pp.tenant_id INTO v_tenant FROM parent_packages pp WHERE pp.id = p_package;
  IF NOT COALESCE(is_platform_admin() OR has_admin_area(v_tenant, 'packages', 'edit'), false) THEN
    RAISE EXCEPTION 'Not authorized to change this package.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_pkg FROM parent_packages WHERE id = p_package FOR UPDATE;
  IF v_pkg.id IS NULL THEN
    RAISE EXCEPTION 'Package not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_pkg.student_id IS NULL THEN
    RAISE EXCEPTION 'This package is shared — it is not tied to one child.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_pkg.status = 'cancelled' THEN
    RAISE EXCEPTION 'This package is cancelled.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM package_applications pa WHERE pa.parent_package_id = p_package) THEN
    RAISE EXCEPTION 'A lesson has already drawn from this package — refund it instead.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_student = v_pkg.student_id THEN
    RAISE EXCEPTION 'The package is already for that child.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM assert_package_child(v_pkg.tenant_id, v_pkg.parent_id, p_student);

  UPDATE parent_packages SET student_id = p_student WHERE id = p_package;

  IF v_pkg.status = 'active' THEN
    v_end := COALESCE(v_pkg.carried_over_start, v_pkg.start_date) + (v_pkg.validity_weeks * 7);
    SELECT array_agg(DISTINCT d) INTO v_dates FROM (
      SELECT ls.session_date AS d
        FROM attendance a
        JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
        JOIN classes c          ON c.id = ls.class_id
       WHERE a.status = 'holiday'
         AND a.student_id IN (v_pkg.student_id, p_student)
         AND c.tenant_id = v_pkg.tenant_id
         AND ls.session_date >= v_pkg.start_date AND ls.session_date < v_end
      UNION
      SELECT phe.holiday_date FROM package_holiday_extensions phe WHERE phe.parent_package_id = p_package
    ) x;
    PERFORM apply_holiday_reconcile(v_dates);

    FOR r IN
      SELECT ls.class_id, ls.session_date
        FROM lesson_sessions ls
       WHERE ls.cancelled_at IS NOT NULL
         AND ls.session_date >= v_pkg.start_date AND ls.session_date < v_end
         AND EXISTS (SELECT 1 FROM student_class_enrolments e
                      WHERE e.class_id = ls.class_id AND e.student_id IN (v_pkg.student_id, p_student))
      UNION
      SELECT pce.class_id, pce.session_date FROM package_cancel_extensions pce WHERE pce.parent_package_id = p_package
    LOOP
      PERFORM apply_cancel_reconcile(r.class_id, r.session_date);
    END LOOP;
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  VALUES (auth.uid(), 'package_child_reassigned', 'parent_package', p_package,
          jsonb_build_object('student_id', v_pkg.student_id),
          jsonb_build_object('student_id', p_student));
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.lesson_billing_enabled() FROM authenticated;
DROP TRIGGER ab_review_lesson ON attendance;
DROP TRIGGER z_review_package ON parent_packages;
DROP FUNCTION private.protect_lesson_change();
DROP FUNCTION private.protect_package_change();
DROP FUNCTION private.check_trial_history(uuid,uuid,date,uuid);
DROP FUNCTION private.school_holiday_reconcile(date[],uuid);
DROP FUNCTION public.holiday_recovery_cases(uuid,date);
DROP FUNCTION public.lesson_family_reviews(uuid);
DROP FUNCTION public.lesson_waiver_status(uuid,uuid);
DROP FUNCTION public.review_lesson_change(uuid,text,jsonb,text);
DROP FUNCTION private.perform_lesson_change(uuid,text,jsonb);
DROP FUNCTION private.funding_snapshot(uuid,uuid[],uuid,date);
DROP FUNCTION private.invoice_projection(uuid,uuid,jsonb);
DROP FUNCTION private.earlier_invoice_open(uuid,date);
DROP FUNCTION private.in_billing_review(uuid,text);
DROP TABLE private.billing_review;
DROP TABLE private.review_reasons;
COMMIT;
