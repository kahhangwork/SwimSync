CREATE TABLE public.absence_decisions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id     uuid NOT NULL UNIQUE REFERENCES public.attendance(id) ON DELETE CASCADE,
  tenant_id         uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  lesson_session_id uuid NOT NULL REFERENCES public.lesson_sessions(id) ON DELETE CASCADE,
  student_id        uuid NOT NULL REFERENCES public.students(id),
  starts_at         timestamptz NOT NULL,
  reason            text NOT NULL CHECK (reason IN (
                      'charged_adhoc', 'charged_package',
                      'setting_off', 'notice_in_time', 'marked_early', 'dated_package', 'package_ended',
                      'trial', 'no_parent', 'settled_outside', 'lesson_cancelled', 'undone', 'not_missed')),
  charged           boolean GENERATED ALWAYS AS (reason IN ('charged_adhoc', 'charged_package')) STORED,
  parent_package_id uuid REFERENCES public.parent_packages(id),
  notice_hours      integer,
  deadline          timestamptz,
  first_marked_at   timestamptz NOT NULL,
  decided_at        timestamptz NOT NULL DEFAULT app_now(),
  undone_at         timestamptz,
  undone_by         uuid REFERENCES public.profiles(id),
  undone_reason     text,
  kept_reason       text CHECK (kept_reason IN ('no_parent', 'trial', 'notice_in_time')),
  UNIQUE (lesson_session_id, student_id),
  CONSTRAINT absence_decision_package CHECK ((reason = 'charged_package') = (parent_package_id IS NOT NULL)),
  CONSTRAINT absence_decision_undone CHECK ((reason <> 'undone' OR undone_at IS NOT NULL) AND (undone_at IS NULL OR reason IN ('undone', 'not_missed')) AND (undone_at IS NULL) = (undone_by IS NULL) AND (undone_at IS NULL) = (undone_reason IS NULL))
);
CREATE INDEX absence_decisions_tenant ON public.absence_decisions (tenant_id);
CREATE INDEX absence_decisions_student ON public.absence_decisions (student_id);
CREATE INDEX absence_decisions_package ON public.absence_decisions (parent_package_id) WHERE parent_package_id IS NOT NULL;
ALTER TABLE public.absence_decisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY absence_decisions_select ON public.absence_decisions FOR SELECT TO authenticated
  USING (is_platform_admin()
      OR (parent_owns_student(student_id) AND NOT tenant_suspended(tenant_id))
      OR has_admin_area(tenant_id, 'operations', 'view')
      OR has_admin_area(tenant_id, 'billing', 'view')
      OR has_admin_area(tenant_id, 'packages', 'view'));
REVOKE ALL ON public.absence_decisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.absence_decisions TO service_role;
GRANT SELECT (id, attendance_id, tenant_id, lesson_session_id, student_id, starts_at, reason, charged, parent_package_id, notice_hours, deadline,
              first_marked_at, decided_at, undone_at) ON public.absence_decisions TO authenticated;

CREATE TABLE public.package_end_date_changes (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parent_package_id uuid NOT NULL REFERENCES public.parent_packages(id) ON DELETE CASCADE,
  tenant_id         uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  no_expiry         boolean NOT NULL,
  changed_at        timestamptz NOT NULL DEFAULT app_now(),
  changed_by        uuid NOT NULL REFERENCES public.profiles(id)
);
CREATE INDEX package_end_date_changes_package ON public.package_end_date_changes (parent_package_id, id);
ALTER TABLE public.package_end_date_changes ENABLE ROW LEVEL SECURITY;
CREATE POLICY package_end_date_changes_select ON public.package_end_date_changes FOR SELECT TO authenticated
  USING (is_platform_admin() OR has_admin_area(tenant_id, 'packages', 'view'));
REVOKE ALL ON public.package_end_date_changes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.package_end_date_changes TO authenticated, service_role;

CREATE FUNCTION private.package_undated_at(p_package uuid, p_no_expiry boolean, p_at timestamptz)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT COALESCE(
    (SELECT c.no_expiry FROM public.package_end_date_changes c
      WHERE c.parent_package_id = p_package AND c.changed_at <= p_at ORDER BY c.id DESC LIMIT 1),
    (SELECT NOT c.no_expiry FROM public.package_end_date_changes c
      WHERE c.parent_package_id = p_package AND c.changed_at > p_at ORDER BY c.id LIMIT 1),
    p_no_expiry)
$function$;
REVOKE ALL ON FUNCTION private.package_undated_at(uuid, boolean, timestamptz) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.absence_packages(p_tenant uuid, p_student uuid, p_category uuid, p_date date, p_start timestamptz, p_bought_by timestamptz)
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

CREATE FUNCTION private.lesson_category(p_student uuid, p_class uuid, p_date date)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT COALESCE((SELECT mb.category_id FROM public.makeup_bookings mb
                    WHERE mb.student_id = p_student AND mb.class_id = p_class AND mb.session_date = p_date AND mb.cancelled_at IS NULL
                    ORDER BY mb.booked_at LIMIT 1),
                  (SELECT c.category_id FROM public.classes c WHERE c.id = p_class))
$function$;
REVOKE ALL ON FUNCTION private.lesson_category(uuid, uuid, date) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.absence_free_reason(p_tenant uuid, p_student uuid, p_class uuid, p_date date, p_start timestamptz, p_first_marked timestamptz, OUT reason text, OUT hours integer, OUT deadline timestamptz)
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
REVOKE ALL ON FUNCTION private.absence_free_reason(uuid, uuid, uuid, date, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.pays_since_package_ended(p_student uuid, p_category uuid, p_ended_at timestamptz, p_before timestamptz, p_returned uuid[], p_covered uuid[])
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

CREATE FUNCTION private.settle_lesson_credit(p_session uuid, p_student uuid, p_was_charged boolean, p_now_charged boolean, p_old attendance_status, p_new attendance_status, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item_id       UUID;
  v_item_amount   NUMERIC;
  v_invoice_id    UUID;
  v_parent_id     UUID;
  v_tenant_id     UUID;
  v_ref           TEXT;
  v_student_name  TEXT;
  v_app_id        UUID;
  v_app_amount    NUMERIC;
  v_app_reversed  TIMESTAMPTZ;
  v_package_id    UUID;
  v_cn_id         UUID;
  v_cn_status     TEXT;
  v_cn_amount     NUMERIC;
  v_cn_applied_inv UUID;
  v_cn_drawn      BOOLEAN;
  v_drawn_sum     NUMERIC;
  v_remainder     NUMERIC;
  v_paid_inv      UUID;
BEGIN
  SELECT ii.id, ii.amount, ii.invoice_id, i.parent_id, i.tenant_id, ii.student_name
  INTO   v_item_id, v_item_amount, v_invoice_id, v_parent_id, v_tenant_id, v_student_name
  FROM   invoice_items ii
  JOIN   invoices      i ON i.id = ii.invoice_id
  WHERE  ii.lesson_session_id = p_session
    AND  ii.student_id        = p_student
  LIMIT  1;

  IF v_item_id IS NULL THEN
    RETURN;
  END IF;

  IF v_tenant_id IS NULL THEN
    SELECT tenant_id INTO v_tenant_id FROM students WHERE id = p_student;
  END IF;

  IF v_student_name IS NULL THEN
    SELECT full_name INTO v_student_name FROM students WHERE id = p_student;
  END IF;

  IF p_was_charged AND NOT p_now_charged THEN
    SELECT pa.id, pa.amount, pa.reversed_at, pa.parent_package_id
    INTO   v_app_id, v_app_amount, v_app_reversed, v_package_id
    FROM   package_applications pa
    WHERE  pa.invoice_item_id = v_item_id
    ORDER BY (pa.reversed_at IS NULL) DESC, pa.applied_at
    LIMIT  1;

    IF v_app_id IS NOT NULL THEN
      IF v_app_reversed IS NULL THEN
        UPDATE package_applications
           SET reversed_at = NOW(), -- clock: stamp
               reversed_by = auth.uid()
         WHERE id = v_app_id
           AND reversed_at IS NULL;

        IF FOUND THEN
          UPDATE parent_packages
             SET value_remaining = value_remaining + v_app_amount
           WHERE id = v_package_id;
        END IF;
      END IF;
      RETURN;
    END IF;

    SELECT id, status, amount INTO v_cn_id, v_cn_status, v_cn_amount
    FROM credit_notes WHERE invoice_item_id = v_item_id
    FOR UPDATE;

    IF v_cn_id IS NOT NULL THEN
      IF v_cn_status = 'reversed' THEN
        IF EXISTS (SELECT 1 FROM credit_applications
                    WHERE credit_note_id = v_cn_id AND debited_at IS NOT NULL) THEN

          PERFORM 1 FROM parent_tenant_balances
           WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id
           FOR UPDATE;

          IF EXISTS (
            SELECT 1 FROM credit_applications
             WHERE credit_note_id = v_cn_id
               AND (folded_at IS NOT NULL OR written_off_at IS NOT NULL OR debited_at IS NULL)
          ) THEN
            RAISE EXCEPTION
              'credit note % was voided and its charge has already been billed or settled; that charge must be reversed before this lesson can be re-corrected',
              v_cn_id USING ERRCODE = 'CN002';
          END IF;

          SELECT COALESCE(SUM(amount), 0) INTO v_drawn_sum
            FROM credit_applications
           WHERE credit_note_id = v_cn_id
             AND debited_at IS NOT NULL AND folded_at IS NULL AND written_off_at IS NULL;

          UPDATE parent_tenant_balances
             SET debit_balance = debit_balance - v_drawn_sum, updated_at = NOW() -- clock: stamp
           WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id;

          UPDATE credit_applications
             SET debited_at = NULL, debited_by = NULL
           WHERE credit_note_id = v_cn_id
             AND debited_at IS NOT NULL AND folded_at IS NULL AND written_off_at IS NULL;

          v_remainder := v_cn_amount - v_drawn_sum;
          IF v_remainder > 0 THEN
            INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
            VALUES (v_parent_id, v_tenant_id, v_remainder)
            ON CONFLICT (parent_id, tenant_id) DO UPDATE
              SET credit_balance = parent_tenant_balances.credit_balance + EXCLUDED.credit_balance,
                  updated_at = NOW(); -- clock: stamp
          END IF;

          SELECT invoice_id INTO v_paid_inv
            FROM credit_applications
           WHERE credit_note_id = v_cn_id AND reversed_at IS NULL
           ORDER BY applied_at DESC NULLS LAST
           LIMIT 1;

          UPDATE credit_notes
             SET status                = CASE WHEN v_remainder > 0 THEN 'available' ELSE 'applied' END,
                 original_status       = p_old,
                 corrected_status      = p_new,
                 reason                = p_reason,
                 issued_at             = NOW(), -- clock: stamp
                 reversed_at           = NULL,
                 reversed_by           = NULL,
                 email_sent_at         = NULL,
                 applied_to_invoice_id = CASE WHEN v_remainder > 0 THEN NULL ELSE v_paid_inv END,
                 applied_at            = CASE WHEN v_remainder > 0 THEN NULL ELSE NOW() END -- clock: stamp
           WHERE id = v_cn_id;

          RETURN;
        END IF;

        UPDATE credit_notes
           SET status                = 'available',
               original_status       = p_old,
               corrected_status      = p_new,
               reason                = p_reason,
               issued_at             = NOW(), -- clock: stamp
               reversed_at           = NULL,
               reversed_by           = NULL,
               email_sent_at         = NULL,
               applied_to_invoice_id = NULL,
               applied_at            = NULL
         WHERE id = v_cn_id;

        INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
        VALUES (v_parent_id, v_tenant_id, v_item_amount)
        ON CONFLICT (parent_id, tenant_id) DO UPDATE
          SET credit_balance = parent_tenant_balances.credit_balance + EXCLUDED.credit_balance,
              updated_at = NOW(); -- clock: stamp
      END IF;
      RETURN;
    END IF;

    v_ref := next_credit_note_ref(v_tenant_id);

    INSERT INTO credit_notes (
      reference_number, parent_id, student_id, student_name, invoice_id,
      invoice_item_id, lesson_session_id, amount, original_status,
      corrected_status, status, reason, issued_at, tenant_id
    ) VALUES (
      v_ref, v_parent_id, p_student, v_student_name, v_invoice_id,
      v_item_id, p_session, v_item_amount, p_old, p_new,
      'available', p_reason, NOW(), v_tenant_id -- clock: stamp
    );

    INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
    VALUES (v_parent_id, v_tenant_id, v_item_amount)
    ON CONFLICT (parent_id, tenant_id) DO UPDATE
      SET credit_balance = parent_tenant_balances.credit_balance + EXCLUDED.credit_balance,
          updated_at = NOW(); -- clock: stamp

  ELSIF NOT p_was_charged AND p_now_charged THEN
    SELECT id, status, applied_to_invoice_id
      INTO v_cn_id, v_cn_status, v_cn_applied_inv
    FROM credit_notes
    WHERE invoice_item_id = v_item_id AND status <> 'reversed'
    FOR UPDATE;

    IF v_cn_id IS NULL THEN
      RETURN;
    END IF;

    SELECT EXISTS (SELECT 1 FROM credit_applications ca
                    WHERE ca.credit_note_id = v_cn_id
                      AND ca.reversed_at IS NULL)
    INTO v_cn_drawn;

    IF v_cn_drawn OR v_cn_status <> 'available' OR v_cn_applied_inv IS NOT NULL THEN
      RAISE EXCEPTION
        'credit note % for this lesson has already been applied to an invoice; it must be reversed manually before this lesson can be un-corrected',
        v_cn_id
        USING ERRCODE = 'CN001';
    END IF;

    UPDATE credit_notes
       SET status = 'reversed', reversed_at = NOW(), reversed_by = auth.uid() -- clock: stamp
     WHERE id = v_cn_id;

    UPDATE parent_tenant_balances
       SET credit_balance = credit_balance - v_item_amount, updated_at = NOW() -- clock: stamp
     WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id;
  END IF;

  RETURN;
END;
$function$;
REVOKE ALL ON FUNCTION private.settle_lesson_credit(uuid, uuid, boolean, boolean, attendance_status, attendance_status, text) FROM PUBLIC, anon, authenticated, service_role;


CREATE FUNCTION private.settle_absences(p_tenant uuid, p_changed jsonb)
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
REVOKE ALL ON FUNCTION private.settle_absences(uuid, jsonb) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.settle_absences_ahead(p_tenant uuid, p_parent uuid DEFAULT NULL)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_rows jsonb;
BEGIN
  SELECT jsonb_agg(jsonb_build_object('attendance_id', a.id, 'lesson_session_id', a.lesson_session_id, 'student_id', a.student_id,
                                      'old_status', 'absent', 'new_status', 'absent')) INTO v_rows
    FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id
   WHERE c.tenant_id = p_tenant AND a.status = 'absent' AND ls.session_date >= app_today()
     AND (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore' > app_now()
     AND (p_parent IS NULL OR a.student_id IN (SELECT ps.student_id FROM parent_students ps WHERE ps.parent_id = p_parent));
  IF v_rows IS NOT NULL THEN
    PERFORM private.settle_absences(p_tenant, v_rows);
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION private.settle_absences_ahead(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.absence_lock_tenant()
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

CREATE FUNCTION public.absence_lock_own_tenant()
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
REVOKE ALL ON FUNCTION public.absence_lock_own_tenant() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.absence_lock_invoice()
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
REVOKE ALL ON FUNCTION public.absence_lock_invoice() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.absence_settle()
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
REVOKE ALL ON FUNCTION public.absence_lock_tenant() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.absence_settle() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER aa_absence_lock_tenant BEFORE INSERT OR UPDATE OR DELETE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.absence_lock_tenant();
CREATE TRIGGER aa_absence_lock_own_tenant BEFORE UPDATE OR DELETE ON public.attendance
  FOR EACH STATEMENT EXECUTE FUNCTION public.absence_lock_own_tenant();
CREATE TRIGGER aa_absence_lock_invoice BEFORE INSERT ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.absence_lock_invoice();
CREATE TRIGGER trg_zz_absence_settle_ins AFTER INSERT ON public.attendance
  REFERENCING NEW TABLE AS newtab FOR EACH STATEMENT EXECUTE FUNCTION public.absence_settle();
CREATE TRIGGER trg_zz_absence_settle_upd AFTER UPDATE ON public.attendance
  REFERENCING OLD TABLE AS oldtab NEW TABLE AS newtab FOR EACH STATEMENT EXECUTE FUNCTION public.absence_settle();
CREATE TRIGGER trg_zz_absence_settle_del AFTER DELETE ON public.attendance
  REFERENCING OLD TABLE AS oldtab FOR EACH STATEMENT EXECUTE FUNCTION public.absence_settle();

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

CREATE OR REPLACE FUNCTION public.guard_invoice_item_not_drawn()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status attendance_status;
BEGIN
  IF NEW.lesson_session_id IS NULL OR NEW.student_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT a.status INTO v_status FROM attendance a
    WHERE a.lesson_session_id = NEW.lesson_session_id AND a.student_id = NEW.student_id
    FOR SHARE;
  IF EXISTS (SELECT 1 FROM package_applications pa
              WHERE pa.lesson_session_id = NEW.lesson_session_id
                AND pa.student_id = NEW.student_id
                AND pa.reversed_at IS NULL) THEN
    RAISE EXCEPTION 'lesson % for student % is already paid by a package and cannot also be invoiced',
      NEW.lesson_session_id, NEW.student_id
      USING ERRCODE = 'PK002';
  END IF;
  IF v_status <> NEW.attendance_status THEN
    RAISE EXCEPTION 'a mark changed after this invoice was worked out' USING ERRCODE = 'MK001';
  END IF;
  IF NEW.attendance_status = 'absent' THEN
    PERFORM 1 FROM absence_decisions d
      WHERE d.lesson_session_id = NEW.lesson_session_id AND d.student_id = NEW.student_id AND d.reason = 'charged_adhoc'
        FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'a mark changed after this invoice was worked out' USING ERRCODE = 'MK001';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_invoiced_mark()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_child TEXT;
BEGIN
  IF NEW.status NOT IN ('present', 'trial_paid') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM attendance a
                WHERE a.lesson_session_id = NEW.lesson_session_id AND a.student_id = NEW.student_id) THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.status = OLD.status
     OR (OLD.status = 'holiday'
         AND EXISTS (SELECT 1 FROM private.mark_before_holiday m
                      WHERE m.attendance_id = OLD.id AND m.status = NEW.status)) THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM invoice_items ii
                  WHERE ii.lesson_session_id = NEW.lesson_session_id
                    AND ii.student_id = NEW.student_id
                    AND ii.attendance_status <> NEW.status
                    AND NOT (ii.attendance_status = 'absent' AND NEW.status = 'present')) THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(btrim(full_name), ''), 'This child') INTO v_child FROM students WHERE id = NEW.student_id;
  IF NEW.status = 'trial_paid'
     AND EXISTS (SELECT 1 FROM invoice_items ii
                  WHERE ii.lesson_session_id = NEW.lesson_session_id AND ii.student_id = NEW.student_id AND ii.attendance_status = 'absent') THEN
    RAISE EXCEPTION
      '%: this lesson is already on an invoice as a missed lesson, so it can''t be changed to a paid trial. None of your changes were saved. Undo the charge for the missed lesson, then collect the trial price separately.',
      v_child USING ERRCODE = 'TR001';
  END IF;
  IF NEW.status = 'trial_paid' THEN
    RAISE EXCEPTION
      '%: this lesson is already on an invoice as Present, so it can''t be changed to a paid trial. None of your changes were saved. Mark % Absent to credit the lesson in full, then collect the trial price separately.',
      v_child, v_child USING ERRCODE = 'TR001';
  END IF;
  RAISE EXCEPTION
    '%: this lesson is already on an invoice as a paid trial, so it can''t be changed to Present. None of your changes were saved. Mark % Absent to credit the trial in full, then collect the lesson price separately.',
    v_child, v_child USING ERRCODE = 'TR001';
END;
$function$;

CREATE OR REPLACE FUNCTION public.refuse_marked_guest(p_class_id uuid, p_student_id uuid, p_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session UUID;
  v_status  TEXT;
  v_child   TEXT;
BEGIN
  SELECT id INTO v_session FROM lesson_sessions
   WHERE class_id = p_class_id AND session_date = p_date
     FOR UPDATE;
  IF v_session IS NULL THEN
    RETURN;
  END IF;

  SELECT a.status::text, COALESCE(NULLIF(btrim(s.full_name), ''), 'This child') INTO v_status, v_child
    FROM attendance a JOIN students s ON s.id = a.student_id
   WHERE a.lesson_session_id = v_session AND a.student_id = p_student_id;
  IF v_status IS NULL THEN
    RETURN;
  END IF;

  IF v_status = 'absent' AND EXISTS (SELECT 1 FROM absence_decisions d
                                     WHERE d.lesson_session_id = v_session AND d.student_id = p_student_id AND d.charged) THEN
    RAISE EXCEPTION
      '% missed the lesson on % and it is charged, so this booking can''t be cancelled. Open the lesson and press Undo charge instead.',
      v_child, sg_date_label(p_date, 'FMDD Mon YYYY') USING ERRCODE = 'TR002';
  END IF;
  IF v_status IN ('present', 'trial_paid') THEN
    RAISE EXCEPTION
      '% is already marked for the lesson on %, so this booking can''t be cancelled. Change the mark first. If the child didn''t come, mark them Absent.',
      v_child, sg_date_label(p_date, 'FMDD Mon YYYY') USING ERRCODE = 'TR002';
  END IF;
  RAISE EXCEPTION
    '% is already marked for the lesson on % and nothing is charged, so this booking doesn''t need cancelling.',
    v_child, sg_date_label(p_date, 'FMDD Mon YYYY') USING ERRCODE = 'TR002';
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

CREATE OR REPLACE FUNCTION public.unbilled_sealed_lessons(p_tenant uuid)
 RETURNS TABLE(student_id uuid, student_name text, billing_month text, lessons bigint, earliest_session_date date, latest_session_date date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (is_platform_admin() OR (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'view'))) THEN
    RAISE EXCEPTION 'not authorised to read this business''s billing reports';
  END IF;

  RETURN QUERY
  SELECT
    a.student_id,
    s.full_name,
    to_char(ls.session_date, 'YYYY-MM'),
    count(*),
    min(ls.session_date),
    max(ls.session_date)
  FROM attendance a
  JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
  JOIN classes c          ON c.id = ls.class_id
  JOIN students s         ON s.id = a.student_id
  WHERE c.tenant_id = p_tenant
    AND (a.status IN ('present', 'trial_paid')
         OR EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = a.id AND d.reason = 'charged_adhoc'))
    AND EXISTS (
      SELECT 1 FROM billing_periods bp
       WHERE bp.tenant_id = p_tenant
         AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM'))
    AND NOT EXISTS (
      SELECT 1 FROM invoice_items ii
       WHERE ii.student_id = a.student_id
         AND ii.lesson_session_id = a.lesson_session_id)
    AND NOT EXISTS (
      SELECT 1 FROM package_applications pa
       WHERE pa.student_id = a.student_id
         AND pa.lesson_session_id = a.lesson_session_id
         AND pa.reversed_at IS NULL)
    AND NOT EXISTS (
      SELECT 1 FROM student_settlements ss
       WHERE ss.student_id = a.student_id
         AND ss.reversed_at IS NULL
         AND ss.settled_through >= ls.session_date)
  GROUP BY a.student_id, s.full_name, to_char(ls.session_date, 'YYYY-MM')
  ORDER BY to_char(ls.session_date, 'YYYY-MM'), s.full_name;
END;
$function$;

CREATE OR REPLACE FUNCTION public.package_month_funding(p_tenant uuid)
 RETURNS TABLE(billing_month text, drawn_lessons integer, waiting_lessons integer, unmarked_lessons integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(is_platform_admin() OR has_admin_area(p_tenant, 'billing', 'view'), false) THEN
    RAISE EXCEPTION 'not authorised to read this business''s billing months' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH marks AS (
    SELECT to_char(ls.session_date, 'YYYY-MM') AS m,
           count(*) FILTER (WHERE pa.id IS NOT NULL)::INTEGER AS drawn,
           count(*) FILTER (
             WHERE pa.id IS NULL
               AND NOT EXISTS (SELECT 1 FROM invoice_items ii
                                WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id)
               AND NOT EXISTS (SELECT 1 FROM student_settlements ss
                                WHERE ss.student_id = a.student_id AND ss.reversed_at IS NULL
                                  AND ss.settled_through >= ls.session_date))::INTEGER AS waiting
      FROM attendance a
      JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
      JOIN classes c          ON c.id = ls.class_id
      LEFT JOIN package_applications pa
        ON pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
     WHERE c.tenant_id = p_tenant
       AND (a.status IN ('present', 'trial_paid')
            OR EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = a.id AND d.charged))
     GROUP BY 1
  ),
  unmarked AS (
    SELECT to_char(p.session_date, 'YYYY-MM') AS m, count(*)::INTEGER AS n
      FROM classes c
      CROSS JOIN LATERAL class_unmarked_lesson_pairs(c.id) p
     WHERE c.tenant_id = p_tenant
     GROUP BY 1
  )
  SELECT COALESCE(mk.m, u.m), COALESCE(mk.drawn, 0), COALESCE(mk.waiting, 0), COALESCE(u.n, 0)
    FROM marks mk
    FULL OUTER JOIN unmarked u ON u.m = mk.m
   ORDER BY 1;
END;
$function$;

