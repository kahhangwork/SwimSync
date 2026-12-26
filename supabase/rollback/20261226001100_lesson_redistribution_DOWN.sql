BEGIN;
LOCK TABLE private.billing_release IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF private.use_open_lessons() OR EXISTS (SELECT 1 FROM private.lesson_waivers) THEN
    RAISE EXCEPTION 'Retain the compatible version after billing changes.';
  END IF;
END;
$$;
CREATE OR REPLACE FUNCTION private.open_lesson_marks(p_school uuid, p_students uuid[])
 RETURNS TABLE(mark uuid, session uuid, student uuid, parent uuid, lesson_date date, starts_at timestamp with time zone, category uuid, missed boolean, exemption text, held uuid, amount numeric, review_family boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT a.id, ls.id, a.student_id, ps.parent_id, ls.session_date,
         COALESCE(f.starts_at, d.starts_at, (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore'),
         COALESCE(original.category_id, pp.category_id, CASE WHEN f.attendance_id IS NULL
           THEN private.lesson_category(a.student_id, c.id, ls.session_date) ELSE f.category_id END),
         a.status = 'absent',
         CASE WHEN w.id IS NOT NULL THEN 'undone'
              WHEN d.undone_at IS NOT NULL AND NOT EXISTS (
                SELECT 1 FROM private.lesson_waivers prior WHERE prior.tenant_id = p_school
                  AND prior.lesson_session_id = ls.id AND prior.student_id = a.student_id) THEN 'undone'
              WHEN a.status <> 'absent' THEN NULL
              WHEN d.reason IN ('undone','settled_outside') THEN COALESCE(d.kept_reason, (
                SELECT x.reason FROM private.absence_free_reason(p_school, a.student_id, c.id,
                  ls.session_date, d.starts_at, d.first_marked_at) x))
              WHEN d.reason IN ('charged_adhoc','charged_package','dated_package','package_ended') THEN NULL
              ELSE COALESCE(d.reason,'setting_off') END,
         pa.parent_package_id, pa.amount,
         CASE
           WHEN pa.id IS NOT NULL AND (pp.tenant_id <> p_school OR pp.parent_id <> ps.parent_id
                OR (pp.student_id IS NOT NULL AND pp.student_id <> a.student_id)) THEN true
           WHEN f.parent_id IS NOT NULL AND f.parent_id <> ps.parent_id THEN true
           WHEN original.parent_id IS NOT NULL THEN original.parent_id <> ps.parent_id
           ELSE (ps.created_at <= a.marked_at) IS NOT TRUE
         END
  FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id AND c.tenant_id = p_school
    JOIN students s ON s.id = a.student_id AND s.tenant_id = p_school
    JOIN parent_students ps ON ps.student_id = a.student_id
    LEFT JOIN private.mark_facts f ON f.attendance_id = a.id
    LEFT JOIN absence_decisions d ON d.attendance_id = a.id AND d.tenant_id = p_school
    LEFT JOIN private.lesson_waivers w ON w.lesson_session_id = ls.id AND w.student_id = a.student_id
         AND w.tenant_id = p_school AND w.reversed_at IS NULL
    LEFT JOIN package_applications pa ON pa.lesson_session_id = ls.id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
    LEFT JOIN parent_packages pp ON pp.id = pa.parent_package_id
    LEFT JOIN LATERAL (
      SELECT first_pack.parent_id, first_pack.category_id
        FROM package_applications first_draw
        JOIN parent_packages first_pack ON first_pack.id = first_draw.parent_package_id
       WHERE first_draw.lesson_session_id = ls.id AND first_draw.student_id = a.student_id
         AND first_pack.tenant_id = p_school
       ORDER BY first_draw.applied_at, first_draw.id LIMIT 1
    ) original ON true
  WHERE ps.parent_id IN (SELECT family.parent_id FROM parent_students family
                         JOIN students mine ON mine.id = family.student_id AND mine.tenant_id = p_school
                        WHERE family.student_id = ANY(p_students))
    AND a.status IN ('present','trial_paid','absent')
    AND (pa.id IS NULL OR pp.status = 'active')
    AND NOT EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id = p_school AND bp.billing_month = to_char(ls.session_date,'YYYY-MM'))
    AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.tenant_id = p_school AND i.parent_id = ps.parent_id
                    AND i.billing_month = to_char(ls.session_date,'YYYY-MM')::bpchar)
    AND NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = ls.id AND ii.student_id = a.student_id)
    AND NOT EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id = p_school AND ss.student_id = a.student_id
                    AND ss.reversed_at IS NULL AND (ss.settled_through >= ls.session_date OR EXISTS (
                      SELECT 1 FROM private.settlement_lessons sl WHERE sl.settlement_id = ss.id AND sl.lesson_session_id = ls.id)))
$function$;

CREATE OR REPLACE FUNCTION public.absence_lock_own_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := current_tenant_id();
BEGIN
  IF v_tenant IS NOT NULL AND private.absence_charging_used(v_tenant) THEN
    PERFORM private.lock_absences(v_tenant);
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.absence_lock_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.lesson_session_id ELSE NEW.lesson_session_id END;
  v_tenant  uuid;
BEGIN
  SELECT c.tenant_id INTO v_tenant FROM lesson_sessions ls JOIN classes c ON c.id = ls.class_id WHERE ls.id = v_session;
  IF v_tenant IS NOT NULL AND private.absence_charging_used(v_tenant) THEN
    PERFORM private.lock_absences(v_tenant);
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.absence_lock_invoice()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF private.absence_charging_used(NEW.tenant_id) THEN
    PERFORM private.lock_absences(NEW.tenant_id);
  END IF;
  RETURN NEW;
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
  v_tenant  UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_session := OLD.lesson_session_id; v_student := OLD.student_id;
  ELSE
    v_session := NEW.lesson_session_id; v_student := NEW.student_id;
  END IF;

  SELECT t.id INTO v_tenant
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
    JOIN tenants t ON t.id = c.tenant_id
   WHERE ls.id = v_session;
  IF v_tenant IS NULL OR private.absence_charging_used(v_tenant) THEN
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

CREATE OR REPLACE FUNCTION public.absence_settle()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_rows jsonb;
  t      record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM absence_charge_terms WHERE enabled) THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT jsonb_agg(jsonb_build_object('attendance_id', n.id, 'lesson_session_id', n.lesson_session_id, 'student_id', n.student_id,
                                        'old_status', NULL, 'new_status', n.status, 'edit_reason', n.edit_reason)) INTO v_rows
      FROM newtab n;
  ELSIF TG_OP = 'UPDATE' THEN
    SELECT jsonb_agg(jsonb_build_object('attendance_id', n.id, 'lesson_session_id', n.lesson_session_id, 'student_id', n.student_id,
                                        'old_status', o.status, 'new_status', n.status, 'edit_reason', n.edit_reason)) INTO v_rows
      FROM newtab n JOIN oldtab o ON o.id = n.id WHERE o.status <> n.status;
  ELSE
    SELECT jsonb_agg(jsonb_build_object('attendance_id', o.id, 'lesson_session_id', o.lesson_session_id, 'student_id', o.student_id,
                                        'old_status', o.status, 'new_status', NULL, 'edit_reason', NULL)) INTO v_rows
      FROM oldtab o;
  END IF;
  IF v_rows IS NULL THEN
    RETURN NULL;
  END IF;

  FOR t IN
    SELECT c.tenant_id, jsonb_agg(r.value) AS changed
      FROM jsonb_array_elements(v_rows) r
      JOIN lesson_sessions ls ON ls.id = (r.value ->> 'lesson_session_id')::uuid
      JOIN classes c ON c.id = ls.class_id
     WHERE private.absence_charging_used(c.tenant_id)
     GROUP BY c.tenant_id ORDER BY c.tenant_id
  LOOP
    PERFORM private.lock_absences(t.tenant_id);
    PERFORM private.settle_absences(t.tenant_id, t.changed);
  END LOOP;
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
  v_changed  uuid[] := ARRAY(SELECT x.attendance_id FROM jsonb_to_recordset(p_changed) AS x(attendance_id uuid));
  v_closed   text[] := ARRAY(SELECT bp.billing_month::text FROM billing_periods bp WHERE bp.tenant_id = p_tenant);
  v_invoiced jsonb;
BEGIN
  SELECT array_agg(s.id) INTO v_students
    FROM students s LEFT JOIN parent_students ps ON ps.student_id = s.id
   WHERE s.id IN (SELECT x.student_id FROM jsonb_to_recordset(p_changed) AS x(student_id uuid))
      OR ps.parent_id IN (SELECT mine.parent_id FROM jsonb_to_recordset(p_changed) AS x(student_id uuid) JOIN parent_students mine ON mine.student_id = x.student_id
                          UNION
                          SELECT pp.parent_id FROM jsonb_to_recordset(p_changed) AS x(student_id uuid, lesson_session_id uuid)
                            JOIN package_applications pa ON pa.lesson_session_id = x.lesson_session_id AND pa.student_id = x.student_id AND pa.reversed_at IS NULL
                            JOIN parent_packages pp ON pp.id = pa.parent_package_id
                          UNION
                          SELECT pp.parent_id FROM jsonb_to_recordset(p_changed) AS x(attendance_id uuid)
                            JOIN private.returned_lessons r ON r.attendance_id = x.attendance_id
                            JOIN parent_packages pp ON pp.id = r.parent_package_id);

  SELECT COALESCE(jsonb_agg(jsonb_build_object('mark', x.attendance_id, 'old', COALESCE(x.old_status, 'absent'), 'why', x.edit_reason,
           'charged', x.old_status IN ('present', 'trial_paid') OR (x.old_status = 'absent' AND COALESCE(x.was_charged, d.charged, false)))), '[]') INTO v_invoiced
    FROM jsonb_to_recordset(p_changed) AS x(attendance_id uuid, lesson_session_id uuid, student_id uuid, old_status text, new_status text, was_charged boolean, edit_reason text)
    LEFT JOIN absence_decisions d ON d.attendance_id = x.attendance_id
   WHERE x.new_status = 'absent' AND EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = x.lesson_session_id AND ii.student_id = x.student_id);

  PERFORM 1 FROM parent_packages pp
    WHERE pp.tenant_id = p_tenant AND pp.status = 'active'
      AND pp.parent_id IN (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = ANY (v_students))
    ORDER BY pp.expires_on, pp.confirmed_at, pp.id
      FOR UPDATE;
  PERFORM private.take_in_marks(p_tenant, p_changed, v_closed);
  PERFORM private.pay_in_lesson_order(p_tenant, v_students, v_changed, v_closed);

  PERFORM private.settle_lesson_credit(d.lesson_session_id, d.student_id, x.charged, d.charged, x.old, 'absent', x.why)
     FROM jsonb_to_recordset(v_invoiced) AS x(mark uuid, old attendance_status, why text, charged boolean) JOIN absence_decisions d ON d.attendance_id = x.mark;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_attendance_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid;
BEGIN
  IF OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;
  SELECT c.tenant_id INTO v_tenant FROM lesson_sessions ls JOIN classes c ON c.id = ls.class_id WHERE ls.id = NEW.lesson_session_id;
  IF NEW.status = 'absent' AND private.absence_charging_used(v_tenant) THEN
    RETURN NEW;
  END IF;
  PERFORM private.settle_lesson_credit(NEW.lesson_session_id, NEW.student_id,
    OLD.status IN ('present', 'trial_paid')
      OR (OLD.status = 'absent' AND EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = OLD.id AND d.charged)),
    NEW.status IN ('present', 'trial_paid'), OLD.status, NEW.status, NEW.edit_reason);
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.undo_absence_charge(p_session uuid, p_student uuid, p_reason text)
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

  SELECT name INTO v_name FROM tenant_public_holidays
   WHERE tenant_id = p_tenant AND holiday_date = p_date
     FOR UPDATE;

  IF private.absence_charging_used(p_tenant) THEN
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

DROP TRIGGER trg_zzz_fund_open_lessons ON parent_packages;
DROP FUNCTION private.fund_open_lessons();
DROP TRIGGER import_waivers ON private.billing_release;
DROP FUNCTION private.import_waivers();
DROP FUNCTION private.change_lesson_waiver(uuid,uuid,uuid,text,uuid);
DROP FUNCTION private.settle_open_marks(uuid,jsonb);
DROP FUNCTION private.redistribute_open_lessons(uuid,uuid[],uuid);
CREATE OR REPLACE FUNCTION private.allocate_open_lessons(p_school uuid, p_students uuid[], p_ask jsonb)
 RETURNS TABLE(asked integer, mark uuid, session uuid, student uuid, lesson_date date, held uuid, paid uuid, rate numeric, reason text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  remaining jsonb := '{}';
  m record;
  pack record;
  available numeric;
BEGIN
  FOR m IN
    WITH eligible AS MATERIALIZED (
      SELECT e.mark, e.session, e.student, e.parent, e.lesson_date, e.starts_at, e.category, e.missed, e.exemption, e.held, e.amount
        FROM private.open_lesson_marks(p_school, p_students) e WHERE NOT e.review_family
    ), freed AS (
      SELECT e.held, sum(e.amount) AS amount FROM eligible e WHERE e.held IS NOT NULL GROUP BY e.held
    ), queue AS (
      SELECT e.*, NULL::integer AS n FROM eligible e
      UNION ALL
      SELECT NULL, NULL, q.student_id, ps.parent_id, (q.starts_at AT TIME ZONE 'Asia/Singapore')::date,
             q.starts_at, q.category_id, q.missed, NULL, NULL, NULL, q.n
        FROM jsonb_to_recordset(p_ask) AS q(n integer, student_id uuid, starts_at timestamptz, category_id uuid, missed boolean)
        JOIN students s ON s.id = q.student_id AND s.tenant_id = p_school
        JOIN parent_students ps ON ps.student_id = s.id
       WHERE q.student_id = ANY(p_students)
    )
    SELECT x.*, candidates.list
      FROM queue x
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('id', p.id, 'value', p.value_remaining + COALESCE(f.amount,0),
                   'rate', p.rate_per_lesson, 'dated', validity.end_date IS NOT NULL)
                   ORDER BY p.student_id IS NULL, validity.end_date, p.confirmed_at, p.id) AS list
          FROM parent_packages p LEFT JOIN freed f ON f.held = p.id
          CROSS JOIN LATERAL (
            SELECT CASE WHEN NOT (CASE WHEN x.missed THEN private.package_undated_at(p.id,p.no_expiry,x.starts_at) ELSE p.no_expiry END)
              THEN COALESCE(p.expires_on, package_effective_end(COALESCE(p.carried_over_start,p.start_date),
                p.validity_weeks,p.holiday_extension_days,p.cancel_extension_days,p.manual_extension_days))
            END AS end_date OFFSET 0
          ) validity
         WHERE p.tenant_id = p_school AND p.parent_id = x.parent AND p.status = 'active'
           AND (p.student_id IS NULL OR p.student_id = x.student)
           AND (p.category_id IS NULL OR p.category_id = x.category)
           AND p.start_date <= x.lesson_date AND (validity.end_date IS NULL OR validity.end_date >= x.lesson_date
                OR (NOT x.missed AND EXISTS (
                  SELECT 1 FROM package_applications prior
                   WHERE prior.parent_package_id = p.id AND prior.lesson_session_id = x.session
                     AND prior.student_id = x.student
                     AND (private.package_undated_at(p.id, p.no_expiry, x.starts_at)
                          OR private.package_undated_at(p.id, p.no_expiry, prior.applied_at)))))
      ) candidates ON x.exemption IS NULL
     ORDER BY x.starts_at, x.missed, x.student, x.session, x.n
  LOOP
    asked := m.n;
    mark := m.mark;
    session := m.session;
    student := m.student;
    lesson_date := m.lesson_date;
    held := m.held;
    paid := NULL;
    rate := NULL;
    reason := COALESCE(m.exemption, CASE WHEN m.missed THEN 'charged_adhoc' END);
    IF m.exemption IS NULL THEN
      FOR pack IN SELECT * FROM jsonb_to_recordset(m.list) AS p(id uuid, value numeric, rate numeric, dated boolean)
      LOOP
        available := COALESCE((remaining ->> pack.id::text)::numeric, pack.value);
        CONTINUE WHEN available < pack.rate;
        IF m.missed AND pack.dated THEN
          reason := 'dated_package';
        ELSE
          paid := pack.id;
          rate := pack.rate;
          IF m.missed THEN reason := 'charged_package'; END IF;
          IF asked IS NULL THEN
            remaining := jsonb_set(remaining, ARRAY[pack.id::text], to_jsonb(available - rate));
          END IF;
        END IF;
        EXIT;
      END LOOP;
    END IF;
    RETURN NEXT;
  END LOOP;
END;
$function$;
DROP FUNCTION private.calculate_funding(uuid,uuid[],jsonb,uuid);
DROP FUNCTION private.eligible_marks(uuid,uuid[],uuid);
DROP FUNCTION private.use_open_lessons();
DROP TABLE private.billing_release;
COMMIT;
