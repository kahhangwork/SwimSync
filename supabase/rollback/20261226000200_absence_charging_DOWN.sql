DROP TRIGGER aa_absence_lock_own_tenant ON public.attendance;
DROP FUNCTION public.absence_lock_own_tenant();
DROP TRIGGER aa_absence_lock_invoice ON public.invoices;
DROP FUNCTION public.absence_lock_invoice();
DROP TRIGGER aa_absence_lock_tenant ON public.attendance;

DROP TRIGGER trg_zz_absence_settle_del ON public.attendance;

DROP TRIGGER trg_zz_absence_settle_ins ON public.attendance;

DROP TRIGGER trg_zz_absence_settle_upd ON public.attendance;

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
                    AND ii.attendance_status <> NEW.status) THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(btrim(full_name), ''), 'This child') INTO v_child FROM students WHERE id = NEW.student_id;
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

CREATE OR REPLACE FUNCTION public.handle_attendance_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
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
  IF OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;

  SELECT ii.id, ii.amount, ii.invoice_id, i.parent_id, i.tenant_id, ii.student_name
  INTO   v_item_id, v_item_amount, v_invoice_id, v_parent_id, v_tenant_id, v_student_name
  FROM   invoice_items ii
  JOIN   invoices      i ON i.id = ii.invoice_id
  WHERE  ii.lesson_session_id = NEW.lesson_session_id
    AND  ii.student_id        = NEW.student_id
  LIMIT  1;

  IF v_item_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_tenant_id IS NULL THEN
    SELECT tenant_id INTO v_tenant_id FROM students WHERE id = NEW.student_id;
  END IF;

  IF v_student_name IS NULL THEN
    SELECT full_name INTO v_student_name FROM students WHERE id = NEW.student_id;
  END IF;

  IF OLD.status IN ('present', 'trial_paid')
     AND NEW.status NOT IN ('present', 'trial_paid')
  THEN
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
      RETURN NEW;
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
                 original_status       = OLD.status,
                 corrected_status      = NEW.status,
                 reason                = NEW.edit_reason,
                 issued_at             = NOW(), -- clock: stamp
                 reversed_at           = NULL,
                 reversed_by           = NULL,
                 email_sent_at         = NULL,
                 applied_to_invoice_id = CASE WHEN v_remainder > 0 THEN NULL ELSE v_paid_inv END,
                 applied_at            = CASE WHEN v_remainder > 0 THEN NULL ELSE NOW() END -- clock: stamp
           WHERE id = v_cn_id;

          RETURN NEW;
        END IF;

        UPDATE credit_notes
           SET status                = 'available',
               original_status       = OLD.status,
               corrected_status      = NEW.status,
               reason                = NEW.edit_reason,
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
      RETURN NEW;
    END IF;

    v_ref := next_credit_note_ref(v_tenant_id);

    INSERT INTO credit_notes (
      reference_number, parent_id, student_id, student_name, invoice_id,
      invoice_item_id, lesson_session_id, amount, original_status,
      corrected_status, status, reason, issued_at, tenant_id
    ) VALUES (
      v_ref, v_parent_id, NEW.student_id, v_student_name, v_invoice_id,
      v_item_id, NEW.lesson_session_id, v_item_amount, OLD.status, NEW.status,
      'available', NEW.edit_reason, NOW(), v_tenant_id -- clock: stamp
    );

    INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
    VALUES (v_parent_id, v_tenant_id, v_item_amount)
    ON CONFLICT (parent_id, tenant_id) DO UPDATE
      SET credit_balance = parent_tenant_balances.credit_balance + EXCLUDED.credit_balance,
          updated_at = NOW(); -- clock: stamp

  ELSIF OLD.status NOT IN ('present', 'trial_paid')
        AND NEW.status IN ('present', 'trial_paid')
  THEN
    SELECT id, status, applied_to_invoice_id
      INTO v_cn_id, v_cn_status, v_cn_applied_inv
    FROM credit_notes
    WHERE invoice_item_id = v_item_id AND status <> 'reversed'
    FOR UPDATE;

    IF v_cn_id IS NULL THEN
      RETURN NEW;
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

  RETURN NEW;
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
       AND a.status IN ('present', 'trial_paid')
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

  IF v_status IN ('present', 'trial_paid') THEN
    RAISE EXCEPTION
      '% is already marked for the lesson on %, so this booking can''t be cancelled. Change the mark first: Absent takes the charge away.',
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
    AND a.status IN ('present', 'trial_paid')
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

DROP FUNCTION public.absence_lock_tenant();

DROP FUNCTION public.absence_settle();

DROP FUNCTION private.absence_free_reason(uuid,uuid,uuid,date,timestamp with time zone,timestamp with time zone);

DROP FUNCTION private.absence_packages(uuid,uuid,uuid,date,timestamp with time zone,timestamp with time zone);

DROP FUNCTION private.lesson_category(uuid,uuid,date);

DROP FUNCTION private.package_undated_at(uuid,boolean,timestamp with time zone);

DROP FUNCTION private.pays_since_package_ended(uuid,uuid,timestamp with time zone,timestamp with time zone,uuid[],uuid[]);

DROP FUNCTION private.settle_absences(uuid,jsonb);

DROP FUNCTION private.settle_absences_ahead(uuid,uuid);

DROP FUNCTION private.settle_lesson_credit(uuid,uuid,boolean,boolean,public.attendance_status,public.attendance_status,text);
