CREATE OR REPLACE FUNCTION public.package_candidates_for(p_session uuid, p_student uuid)
 RETURNS TABLE(package_id uuid, rate numeric, value_remaining numeric, expires_on date, confirmed_at timestamp with time zone, lesson_date date, tenant_id uuid, draw_rank integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH les AS (
    SELECT ls.session_date, c.tenant_id,
           COALESCE((SELECT mb.category_id FROM makeup_bookings mb
                      WHERE mb.student_id = p_student AND mb.class_id = ls.class_id
                        AND mb.session_date = ls.session_date AND mb.cancelled_at IS NULL
                      ORDER BY mb.booked_at LIMIT 1),
                    c.category_id) AS category_id
      FROM lesson_sessions ls
      JOIN classes c ON c.id = ls.class_id
     WHERE ls.id = p_session
  )
  SELECT pp.id, pp.rate_per_lesson, pp.value_remaining, pp.expires_on, pp.confirmed_at,
         les.session_date, les.tenant_id,
         (row_number() OVER (ORDER BY (pp.student_id IS NULL), pp.expires_on, pp.confirmed_at, pp.id))::integer
    FROM les
    JOIN parent_packages pp ON pp.tenant_id = les.tenant_id
   WHERE pp.status = 'active'
     AND pp.parent_id IN (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = p_student)
     AND (pp.student_id IS NULL OR pp.student_id = p_student)
     AND (pp.category_id IS NULL OR pp.category_id = les.category_id)
     AND les.session_date >= pp.start_date
     AND (pp.no_expiry OR les.session_date <= pp.expires_on)
     AND NOT EXISTS (SELECT 1 FROM invoice_items ii
                      WHERE ii.lesson_session_id = p_session AND ii.student_id = p_student)
     AND NOT EXISTS (SELECT 1 FROM package_applications pa
                      WHERE pa.lesson_session_id = p_session AND pa.student_id = p_student
                        AND pa.reversed_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM student_settlements ss
                      WHERE ss.tenant_id = les.tenant_id AND ss.student_id = p_student AND ss.reversed_at IS NULL
                        AND ss.settled_through >= les.session_date)
   ORDER BY 8
$function$;

CREATE OR REPLACE FUNCTION private.settle_lesson_credit(p_session uuid, p_student uuid, p_was_charged boolean, p_now_charged boolean, p_old attendance_status, p_new attendance_status, p_reason text)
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
  SELECT ii.id, ii.amount - ii.referral_discount, ii.invoice_id, i.parent_id, i.tenant_id, ii.student_name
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

    IF v_item_amount = 0 AND EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.id = v_item_id AND ii.referral_discount > 0) THEN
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
    IF NOT EXISTS (SELECT 1 FROM package_applications pa WHERE pa.invoice_item_id = v_item_id AND pa.reversed_at IS NULL) THEN
      SELECT pa.amount, pa.parent_package_id INTO v_app_amount, v_package_id
        FROM package_applications pa
       WHERE pa.invoice_item_id = v_item_id
       ORDER BY pa.reversed_at DESC, pa.applied_at DESC
       LIMIT 1;
      IF v_package_id IS NOT NULL THEN
        UPDATE parent_packages
           SET value_remaining = value_remaining - v_app_amount
         WHERE id = v_package_id AND value_remaining >= v_app_amount AND private.may_use_package(v_package_id, p_student);
        IF FOUND THEN
          INSERT INTO package_applications (parent_package_id, amount, invoice_item_id)
          VALUES (v_package_id, v_app_amount, v_item_id);
        ELSIF p_old <> 'holiday' THEN
          RAISE EXCEPTION
            '%: the package that paid for this lesson can''t pay for it again, so it can''t be changed back. None of your changes were saved.',
            v_student_name USING ERRCODE = 'PK001';
        END IF;
        RETURN;
      END IF;
    END IF;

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
  PERFORM private.lock_absences(p_school);
  IF NOT private.use_open_lessons() THEN
    PERFORM 1 FROM attendance a
      WHERE (a.student_id, a.lesson_session_id) IN (SELECT x.student_id, x.lesson_session_id
              FROM jsonb_to_recordset(p_items) AS x(student_id uuid, lesson_session_id uuid))
      ORDER BY a.lesson_session_id, a.student_id
        FOR SHARE;
    IF EXISTS (
      SELECT 1 FROM private.lesson_charges(p_school, NULL, first_day, (first_day + interval '1 month')::date) l
       WHERE l.parent_id = p_parent AND l.disposition = 'invoice'
         AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(p_items) AS x(student_id uuid, lesson_session_id uuid)
                          WHERE x.student_id = l.student_id AND x.lesson_session_id = l.lesson_session_id)
    ) OR EXISTS (
      SELECT 1 FROM jsonb_to_recordset(p_items) AS x(student_id uuid, lesson_session_id uuid)
       WHERE NOT EXISTS (SELECT 1 FROM attendance a
                          WHERE a.student_id = x.student_id AND a.lesson_session_id = x.lesson_session_id)
    ) THEN
      RAISE EXCEPTION 'a mark changed after this invoice was worked out' USING ERRCODE = 'MK001';
    END IF;
    RETURN;
  END IF;
  IF p_month IS DISTINCT FROM to_char(first_day,'YYYY-MM') OR first_day>=date_trunc('month',app_today()::timestamp)::date
      OR NOT EXISTS (SELECT 1 FROM tenants WHERE id=p_school AND suspended_at IS NULL)
      OR EXISTS (SELECT 1 FROM billing_periods WHERE tenant_id=p_school AND billing_month=p_month)
      OR EXISTS (SELECT 1 FROM invoices WHERE tenant_id=p_school AND parent_id=p_parent AND billing_month=p_month::bpchar)
      OR EXISTS (SELECT 1 FROM private.lesson_charges(p_school,NULL,first_day,(first_day+interval '1 month')::date) l
                  WHERE l.disposition='unresolved' AND (l.parent_id=p_parent OR l.parent_id IS NULL)) THEN
    RAISE EXCEPTION 'This billing month or its lessons changed. Refresh and try again.' USING ERRCODE='MK001';
  END IF;
  PERFORM 1 FROM classes c WHERE c.tenant_id=p_school ORDER BY c.id FOR SHARE;
  IF private.earlier_invoice_open(p_school,first_day) OR private.billing_gaps(p_school,least(first_day,markable_floor(p_school)),(first_day+interval '1 month')::date)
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

CREATE FUNCTION private.keep_unbilled_month_open()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_first date := (NEW.billing_month || '-01')::date;
  v_next  date := (v_first + interval '1 month')::date;
BEGIN
  IF current_setting('role', true) IS DISTINCT FROM 'service_role' OR private.use_open_lessons() THEN
    RETURN NEW;
  END IF;
  PERFORM private.lock_absences(NEW.tenant_id);
  IF EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id = NEW.tenant_id AND bp.billing_month = NEW.billing_month) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM private.lesson_charges(NEW.tenant_id, NULL, v_first, v_next) l WHERE l.disposition IN ('invoice', 'unclaimed'))
     OR EXISTS (SELECT 1 FROM classes c CROSS JOIN LATERAL class_unmarked_lesson_pairs(c.id) p
                 WHERE c.tenant_id = NEW.tenant_id AND p.session_date >= v_first AND p.session_date < v_next
                   AND (EXISTS (SELECT 1 FROM lesson_sessions ls WHERE ls.class_id = c.id AND ls.session_date = p.session_date)
                        OR EXISTS (SELECT 1 FROM tenant_public_holidays h WHERE h.tenant_id = NEW.tenant_id AND h.holiday_date = p.session_date))) THEN
    RAISE EXCEPTION 'a lesson in this month changed while the invoices were being made' USING ERRCODE = 'MK001';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.keep_unbilled_month_open() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER trg_keep_unbilled_month_open BEFORE INSERT ON public.billing_periods
FOR EACH ROW EXECUTE FUNCTION private.keep_unbilled_month_open();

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
  PERFORM private.lock_absences(p_tenant);
  IF private.use_open_lessons() THEN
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
       WHERE (selected IS NULL OR attendance.status<>'holiday')
         AND (NOT private.use_open_lessons() OR NOT private.holiday_session_closed(attendance.lesson_session_id))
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

CREATE OR REPLACE FUNCTION public.restore_day_holiday(p_tenant uuid, p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  selected uuid[];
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
  v_closures integer;
  r          record;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to un-void a day for this business.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF private.use_open_lessons() AND NOT private.in_billing_review(p_tenant,'restore') THEN
    RAISE EXCEPTION 'Review the change before confirming.' USING ERRCODE='PV003';
  END IF;
  PERFORM private.lock_absences(p_tenant);
  IF private.use_open_lessons() THEN
    SELECT holiday_classes INTO selected FROM private.billing_review WHERE school=p_tenant;
  END IF;
  SELECT name INTO v_name FROM tenant_public_holidays
   WHERE tenant_id = p_tenant AND holiday_date = p_date
     FOR UPDATE;

  IF private.use_open_lessons() THEN
    IF EXISTS (SELECT 1 FROM billing_periods WHERE tenant_id = p_tenant AND billing_month = to_char(p_date,'YYYY-MM'))
       OR EXISTS (
         SELECT 1 FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
           JOIN classes c ON c.id=ls.class_id
          WHERE c.tenant_id=p_tenant AND (selected IS NULL OR c.id=ANY(selected)) AND ls.session_date=p_date AND a.status='holiday'
            AND (EXISTS (SELECT 1 FROM invoices i JOIN parent_students ps ON ps.parent_id=i.parent_id
                          WHERE i.tenant_id=p_tenant AND ps.student_id=a.student_id AND i.billing_month=to_char(p_date,'YYYY-MM')::bpchar)
              OR EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id=ls.id AND ii.student_id=a.student_id)
              OR EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id=p_tenant AND ss.student_id=a.student_id
                         AND ss.reversed_at IS NULL AND ss.settled_through>=p_date))) THEN
      RAISE EXCEPTION 'This day includes billed or settled lessons. Review the lessons individually.' USING ERRCODE='HD004';
    END IF;
  END IF;

  PERFORM 1
     FROM attendance a
     JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
     JOIN classes c ON c.id = ls.class_id
    WHERE c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected)) AND ls.session_date = p_date AND a.status = 'holiday'
    ORDER BY a.lesson_session_id, a.student_id
      FOR UPDATE OF a;

  PERFORM 1
     FROM credit_notes cn
     JOIN lesson_sessions ls ON ls.id = cn.lesson_session_id
     JOIN classes c ON c.id = ls.class_id
    WHERE c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected)) AND ls.session_date = p_date AND cn.status <> 'reversed'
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
   WHERE c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected)) AND ls.session_date = p_date AND a.status = 'holiday'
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
     WHERE c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected)) AND ls.session_date = p_date AND a.status = 'holiday'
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
       AND c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected))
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
      AND c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected))
      AND ls.session_date = p_date
      AND a.status = 'holiday'
    RETURNING 1
  )
  SELECT count(*) INTO v_removed FROM del;

  DELETE FROM private.holiday_sessions h USING lesson_sessions ls,classes c
   WHERE h.session_id=ls.id AND ls.class_id=c.id AND c.tenant_id=p_tenant
     AND ls.session_date=p_date AND (selected IS NULL OR c.id=ANY(selected));

  GET DIAGNOSTICS v_closures = ROW_COUNT;

  DELETE FROM lesson_sessions ls
  USING classes c
  WHERE ls.class_id = c.id
    AND c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected))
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

  IF v_restored + v_removed + v_closures > 0 THEN
    INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
    VALUES (p_tenant, v_actor, 'holiday_restored', 'Tenant', p_tenant,
            jsonb_build_object('holiday_date', p_date, 'holiday_name', v_name,
                               'marks_restored', v_restored, 'marks_removed', v_removed) ||
            CASE WHEN selected IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('classes',selected) END);
  END IF;

  RETURN jsonb_build_object('restored', v_restored, 'unsaved', v_removed, 'invoiced', to_jsonb(v_invoiced));
END;
$function$;

CREATE OR REPLACE FUNCTION public.restore_lesson(p_class_id uuid, p_date date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor        UUID := auth.uid();
  v_tenant       UUID;
  v_title        TEXT;
  v_active       BOOLEAN;
  v_session      UUID;
  v_cancelled_at TIMESTAMPTZ;
  v_floor        DATE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT c.tenant_id, c.title, c.is_active INTO v_tenant, v_title, v_active
    FROM classes c WHERE c.id = p_class_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may restore a lesson';
  END IF;

  PERFORM private.lock_absences(v_tenant);
  PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;

  IF NOT EXISTS (SELECT 1 FROM classes WHERE id = p_class_id AND is_active) THEN
    RAISE EXCEPTION '% is no longer running — restore the class before one of its lessons', v_title;
  END IF;

  SELECT ls.id, ls.cancelled_at INTO v_session, v_cancelled_at
    FROM lesson_sessions ls
   WHERE ls.class_id = p_class_id AND ls.session_date = p_date;

  IF v_session IS NULL OR v_cancelled_at IS NULL THEN
    RAISE EXCEPTION 'there is no cancelled lesson for % on % to restore',
      v_title, sg_date_label(p_date, 'DD Mon YYYY');
  END IF;

  IF EXISTS (
    SELECT 1 FROM billing_periods bp
     WHERE bp.tenant_id = v_tenant
       AND bp.billing_month = to_char(p_date, 'YYYY-MM')
  ) THEN
    RAISE EXCEPTION
      '% has already been billed — a lesson restored into a billed month could never be invoiced. Leave it cancelled.',
      sg_date_label(p_date, 'Mon YYYY');
  END IF;

  v_floor := markable_floor(v_tenant);
  IF p_date < v_floor THEN
    RAISE EXCEPTION
      'That lesson (%) cannot be restored — attendance can only be recorded back to %, so it could never be marked or billed.',
      sg_date_label(p_date, 'DD Mon YYYY'), sg_date_label(v_floor, 'DD Mon YYYY');
  END IF;

  UPDATE lesson_sessions
     SET status = 'scheduled', cancelled_at = NULL,
         cancelled_by = NULL, cancellation_reason = NULL
   WHERE id = v_session;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (
    v_actor, 'lesson_restored', 'lesson_session', v_session,
    jsonb_build_object('class_id', p_class_id, 'class_title', v_title, 'session_date', p_date)
  );

  RETURN v_session;
END;
$function$;

CREATE OR REPLACE FUNCTION private.cover_coach_is_active()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_off  date;
  v_date date;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.coach_id = OLD.coach_id AND NEW.lesson_session_id = OLD.lesson_session_id THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM coaches WHERE id = NEW.coach_id FOR SHARE;
  v_off := private.coach_disabled_on(NEW.coach_id);
  SELECT session_date INTO v_date FROM lesson_sessions WHERE id = NEW.lesson_session_id FOR SHARE;
  IF v_date > v_off THEN
    RAISE EXCEPTION 'that coach''s account was disabled on %, so they cannot cover a lesson after that day',
      sg_date_label(v_off, 'DD Mon YYYY');
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.class_shadow_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_row     RECORD;
  v_tenant  UUID;
  v_paid    TEXT;
  v_first   DATE;
  v_taught  DATE;
  v_off     DATE;
  v_only_end BOOLEAN := FALSE;
BEGIN
  v_row := CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;

  SELECT c.tenant_id INTO v_tenant FROM classes c WHERE c.id = v_row.class_id;

  IF TG_OP = 'UPDATE' THEN
    v_only_end := to_jsonb(NEW) - ARRAY['effective_to', 'ended_by', 'ended_at']
                = to_jsonb(OLD) - ARRAY['effective_to', 'ended_by', 'ended_at'];
  END IF;

  IF v_only_end THEN
    IF NEW.effective_to IS NOT DISTINCT FROM OLD.effective_to THEN
      RETURN NEW;
    END IF;
    v_first := LEAST(COALESCE(OLD.effective_to, 'infinity'), COALESCE(NEW.effective_to, 'infinity')) + 1;
    v_paid := private.last_paid_coach_month(v_tenant);
    IF v_first <= app_today() THEN
      IF v_paid >= to_char(v_first, 'YYYY-MM') THEN
        RAISE EXCEPTION 'coach pay is settled up to %, so this shadowing can only end on % or later',
          sg_date_label((v_paid || '-01')::date, 'Mon YYYY'),
          sg_date_label(LEAST(((v_paid || '-01')::date + interval '1 month')::date - 1, app_today()), 'DD Mon YYYY');
      END IF;
    END IF;
    IF NEW.effective_to < COALESCE(OLD.effective_to, 'infinity') THEN
      RETURN NEW;
    END IF;
  END IF;

  IF TG_OP <> 'DELETE' THEN
    v_taught := private.taught_class_until(NEW.class_id, NEW.coach_id, NEW.effective_from, NEW.effective_to);
    IF v_taught = 'infinity' OR EXISTS (
      SELECT 1 FROM classes c
       WHERE c.id = NEW.class_id AND c.coach_id = NEW.coach_id
    ) THEN
      RAISE EXCEPTION
        'that coach already teaches this class — they cannot also shadow it';
    END IF;
    IF v_taught IS NOT NULL THEN
      RAISE EXCEPTION 'that coach taught this class until %, so they can only shadow it from % or later',
        sg_date_label(v_taught, 'DD Mon YYYY'), sg_date_label(v_taught + 1, 'DD Mon YYYY');
    END IF;

    IF TG_OP = 'UPDATE' THEN
      BEGIN
        PERFORM 1 FROM coaches WHERE id = NEW.coach_id FOR SHARE NOWAIT;
      EXCEPTION WHEN lock_not_available THEN
        RAISE EXCEPTION 'someone is changing this coach right now. Try again in a moment' USING ERRCODE = 'lock_not_available';
      END;
    ELSE
      PERFORM 1 FROM coaches WHERE id = NEW.coach_id FOR SHARE;
    END IF;
    v_off := private.coach_disabled_on(NEW.coach_id);
    IF v_off < COALESCE(NEW.effective_to, 'infinity') THEN
      RAISE EXCEPTION 'that coach''s account was disabled on %, so they cannot shadow a class after that day',
        sg_date_label(v_off, 'DD Mon YYYY');
    END IF;
  END IF;

  IF v_tenant IS NOT NULL AND NOT v_only_end THEN
    PERFORM assert_payout_month_open(
      v_tenant,
      LEAST(v_row.effective_from,
            COALESCE((CASE TG_OP WHEN 'UPDATE' THEN OLD.effective_from END),
                     v_row.effective_from)),
      'change a shadow assignment');
  END IF;

  RETURN v_row;
END;
$function$;

CREATE OR REPLACE FUNCTION private.work_out_lessons(p_tenant uuid, p_students uuid[], p_changed uuid[], p_closed text[], p_ask jsonb)
 RETURNS TABLE(asked integer, mark uuid, session uuid, student uuid, lesson_date date, held uuid, paid uuid, rate numeric, reason text, took bigint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
DECLARE
  v_open      uuid[];
  v_held      uuid[];
  v_amount    numeric[];
  v_from      timestamptz;
  v_first     timestamptz;
  v_pack      uuid[];
  v_place     jsonb;
  v_rate      numeric[];
  v_left      integer[];
  v_kids      jsonb;
  v_last      timestamptz[] := '{}';
  v_until     timestamptz[];
  v_own       timestamptz[] := '{}';
  v_unpaid    uuid[] := '{}';
  v_ret       bigint[] := '{}';
  v_ret_step  bigint[] := '{}';
  v_ret_used  boolean[] := '{}';
  v_ret_at    timestamptz[] := '{}';
  v_ret_miss  boolean[] := '{}';
  v_ret_kid   uuid[] := '{}';
  v_ret_from  integer[] := '{}';
  v_ret_to    integer[] := '{}';
  v_use_place integer[];
  v_use_at    timestamptz[];
  v_use_miss  boolean[];
  v_use_kid   uuid[];
  m           record;
  e           jsonb;
  i           integer;
  r           integer;
  v_has       boolean;
  v_later     boolean;
  v_ended     timestamptz;
BEGIN
  SELECT COALESCE(array_agg(a.id), '{}'), array_agg(pa.parent_package_id), array_agg(pa.amount),
         min((SELECT max((x.value ->> 'from')::timestamptz) FROM jsonb_array_elements(f.packages) x)) FILTER (WHERE a.status = 'absent'),
         min(f.starts_at) FILTER (WHERE a.status = 'absent')
    INTO v_open, v_held, v_amount, v_from, v_first
    FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id AND c.tenant_id = p_tenant
    JOIN private.mark_facts f ON f.attendance_id = a.id AND f.packages IS NOT NULL
    LEFT JOIN parent_students ps ON ps.student_id = a.student_id
    LEFT JOIN package_applications pa ON pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
    LEFT JOIN parent_packages pp ON pp.id = pa.parent_package_id
   WHERE a.student_id = ANY (p_students)
     AND (a.id IN (SELECT unnest(p_changed))
          OR (to_char(ls.session_date, 'YYYY-MM') <> ALL (p_closed)
              AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.parent_id = ps.parent_id AND i.tenant_id = p_tenant AND i.billing_month = to_char(ls.session_date, 'YYYY-MM')::bpchar)))
     AND (a.status IN ('present', 'trial_paid')
          OR (a.status = 'absent' AND EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = a.id
                                                 AND d.reason IN ('charged_package', 'charged_adhoc', 'package_ended', 'dated_package', 'settled_outside'))))
     AND CASE WHEN f.final_reason IS NOT NULL THEN a.id IN (SELECT unnest(p_changed)) AND f.packages <> '[]'
              ELSE f.parent_id IS NOT DISTINCT FROM ps.parent_id
                   AND (pa.id IS NULL OR (pp.status = 'active' AND pp.parent_id = ps.parent_id AND (pp.student_id IS NULL OR pp.student_id = a.student_id))) END
     AND ((a.status = 'absent' AND a.id IN (SELECT unnest(p_changed)))
          OR NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id))
     AND NOT EXISTS (SELECT 1 FROM student_settlements ss
                      WHERE ss.tenant_id = p_tenant AND ss.student_id = a.student_id AND ss.reversed_at IS NULL AND ss.settled_through >= ls.session_date
                        AND (f.final_reason IS NULL OR NOT f.before_void -> 'settled' ? ss.id::text));
  SELECT LEAST(v_from, min((SELECT max((x.value ->> 'from')::timestamptz) FROM jsonb_array_elements(q.packages) x))), LEAST(v_first, min(q.starts_at))
    INTO v_from, v_first
    FROM jsonb_to_recordset(p_ask) AS q(starts_at timestamptz, packages jsonb);

  WITH holding AS (
    SELECT o.pack, sum(o.amount) AS amount FROM unnest(v_held, v_amount) o(pack, amount) WHERE o.pack IS NOT NULL GROUP BY 1
  ), packs AS (
    SELECT holding.pack AS id FROM holding
    UNION
    SELECT (x.value ->> 'id')::uuid FROM unnest(v_open) o(id) JOIN private.mark_facts f ON f.attendance_id = o.id CROSS JOIN jsonb_array_elements(f.packages) x
    UNION
    SELECT (x.value ->> 'id')::uuid FROM jsonb_to_recordset(p_ask) AS q(packages jsonb) CROSS JOIN jsonb_array_elements(q.packages) x
  )
  SELECT array_agg(q.id), jsonb_object_agg(q.id, q.place), array_agg(q.rate_per_lesson), array_agg(q.has), jsonb_agg(q.kids)
    INTO v_pack, v_place, v_rate, v_left, v_kids
    FROM (SELECT pp.id, row_number() OVER () AS place, pp.rate_per_lesson, floor((pp.value_remaining + COALESCE(holding.amount, 0)) / pp.rate_per_lesson)::integer AS has,
                 ARRAY(SELECT ps.student_id FROM parent_students ps
                        WHERE pp.status = 'active' AND ps.parent_id = pp.parent_id AND (pp.student_id IS NULL OR pp.student_id = ps.student_id)) AS kids
            FROM packs JOIN parent_packages pp ON pp.id = packs.id LEFT JOIN holding ON holding.pack = pp.id) q;

  FOR m IN
    SELECT x.id, x.step, p.place, x.starts_at, x.missed, a.student_id,
           (x.used_by IS NULL OR EXISTS (SELECT 1 FROM unnest(v_open) o(id) WHERE o.id = x.used_by))
             AND NOT EXISTS (SELECT 1 FROM private.returned_lessons later WHERE later.replaces = x.id) AS free
      FROM unnest(v_pack) WITH ORDINALITY p(id, place)
      JOIN private.returned_lessons x ON x.parent_package_id = p.id
      LEFT JOIN attendance a ON a.id = x.attendance_id
     ORDER BY p.place, x.step, x.id
  LOOP
    v_has := m.free AND v_left[m.place] >= 1;
    IF v_has THEN
      v_left[m.place] := v_left[m.place] - 1;
    END IF;
    v_ret := v_ret || m.id;
    v_ret_step := v_ret_step || m.step;
    v_ret_used := v_ret_used || NOT v_has;
    v_ret_at := v_ret_at || m.starts_at;
    v_ret_miss := v_ret_miss || m.missed;
    v_ret_kid := v_ret_kid || m.student_id;
    v_ret_from[m.place] := COALESCE(v_ret_from[m.place], cardinality(v_ret));
    v_ret_to[m.place] := cardinality(v_ret);
  END LOOP;

  IF v_from IS NOT NULL THEN
    SELECT array_agg(l.place), array_agg(l.at), array_agg(l.missed), array_agg(l.student_id) INTO v_use_place, v_use_at, v_use_miss, v_use_kid
      FROM (SELECT u.*, row_number() OVER (PARTITION BY u.place, u.at < v_first ORDER BY u.at DESC) AS n FROM (
            SELECT p.place::integer, COALESCE(f.starts_at, (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore') AS at, a.status = 'absent' AS missed, a.student_id
              FROM unnest(v_pack) WITH ORDINALITY p(id, place)
              JOIN package_applications pa ON pa.parent_package_id = p.id AND pa.reversed_at IS NULL
              JOIN attendance a ON a.lesson_session_id = pa.lesson_session_id AND a.student_id = pa.student_id
              JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
              LEFT JOIN private.mark_facts f ON f.attendance_id = a.id
             WHERE NOT EXISTS (SELECT 1 FROM unnest(v_open) o(id) WHERE o.id = a.id)) u) l
     WHERE l.n = 1 OR l.at >= v_first;
  END IF;

  FOR m IN
    SELECT a.id, a.lesson_session_id, a.student_id, a.status = 'absent' AS missed, a.status = 'present' AS came, f.step, f.starts_at, ls.session_date, o.held,
           (v_place ->> (f.packages -> 0 ->> 'id'))::integer AS place,
           EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id) AS invoiced
      FROM unnest(p_changed) x(id)
      JOIN unnest(v_open, v_held) o(id, held) ON o.id = x.id
      JOIN private.mark_facts f ON f.attendance_id = x.id AND f.final_reason IS NOT NULL
      JOIN attendance a ON a.id = x.id
      JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
     ORDER BY f.starts_at, a.status = 'absent', a.student_id, a.lesson_session_id
  LOOP
    asked := NULL;
    mark := m.id;
    session := m.lesson_session_id;
    student := m.student_id;
    lesson_date := m.session_date;
    held := m.held;
    paid := NULL;
    rate := NULL;
    took := NULL;
    i := m.place;
    r := NULL;
    FOR n IN REVERSE COALESCE(v_ret_to[i], 0) .. COALESCE(v_ret_from[i], 1) LOOP
      IF NOT v_ret_used[n] AND v_ret_step[n] < m.step THEN
        r := n;
        EXIT;
      END IF;
    END LOOP;
    IF NOT m.invoiced AND (r IS NOT NULL OR v_left[i] >= 1) THEN
      paid := v_pack[i];
      rate := v_rate[i];
      IF r IS NOT NULL THEN
        v_ret_used[r] := true;
        took := v_ret[r];
      ELSE
        v_left[i] := v_left[i] - 1;
      END IF;
      v_use_place := v_use_place || i;
      v_use_at := v_use_at || m.starts_at;
      v_use_miss := v_use_miss || m.missed;
      v_use_kid := v_use_kid || m.student_id;
    ELSIF m.came THEN
      v_unpaid := v_unpaid || m.id;
    END IF;
    reason := CASE WHEN NOT m.missed THEN NULL WHEN paid IS NULL THEN 'package_ended' ELSE 'charged_package' END;
    RETURN NEXT;
  END LOOP;

  SELECT array_agg(u.at ORDER BY p.place) INTO v_until
    FROM unnest(v_pack) WITH ORDINALITY p(id, place)
    LEFT JOIN (SELECT x.place, max(x.at) AS at FROM unnest(v_use_place, v_use_at) x(place, at) GROUP BY 1) u ON u.place = p.place;

  FOR m IN
    SELECT s.*, dense_rank() OVER (ORDER BY s.student_id, s.category_id)::integer AS kid_type
      FROM (
        SELECT NULL::integer AS n, NULL::integer AS used, true AS open, a.id, a.lesson_session_id, a.student_id, a.status = 'absent' AS missed, a.status = 'present' AS came,
               f.step, f.starts_at, f.category_id, f.packages, ls.session_date, o.held,
               a.id IN (SELECT unnest(p_changed)) AND EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id) AS invoiced
          FROM unnest(v_open, v_held) o(id, held)
          JOIN attendance a ON a.id = o.id
          JOIN private.mark_facts f ON f.attendance_id = a.id AND f.final_reason IS NULL
          JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
        UNION ALL
        SELECT NULL, NULL, false, NULL, NULL, a.student_id, false, true, NULL, at.starts_at,
               CASE WHEN f.attendance_id IS NULL THEN private.lesson_category(a.student_id, ls.class_id, ls.session_date) ELSE f.category_id END, NULL, NULL, NULL, false
          FROM attendance a
          JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
          LEFT JOIN private.mark_facts f ON f.attendance_id = a.id
          LEFT JOIN package_applications pa ON pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
          LEFT JOIN unnest(v_open) o(id) ON o.id = a.id
          CROSS JOIN LATERAL (SELECT COALESCE(f.starts_at, (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore') AS starts_at) at
         WHERE a.student_id = ANY (p_students) AND a.status = 'present'
           AND (a.id = ANY (v_unpaid) OR (o.id IS NULL AND pa.id IS NULL AND at.starts_at >= v_from))
        UNION ALL
        SELECT NULL, u.place, false, NULL, NULL, u.student_id, u.missed, false, NULL, u.at, NULL, NULL, NULL, NULL, false
          FROM unnest(v_use_place, v_use_at, v_use_miss, v_use_kid) u(place, at, missed, student_id)
        UNION ALL
        SELECT q.n, NULL, true, NULL, NULL, q.student_id, true, false, 9223372036854775807, q.starts_at, q.category_id, q.packages, NULL, NULL, false
          FROM jsonb_to_recordset(p_ask) AS q(n integer, student_id uuid, starts_at timestamptz, category_id uuid, packages jsonb)) s
     ORDER BY s.starts_at, s.missed, s.student_id, s.used IS NOT NULL, s.lesson_session_id
  LOOP
    IF m.used IS NOT NULL THEN
      v_last[m.used] := m.starts_at;
      CONTINUE;
    ELSIF NOT m.open THEN
      v_own[m.kid_type] := m.starts_at;
      CONTINUE;
    END IF;
    asked := m.n;
    mark := m.id;
    session := m.lesson_session_id;
    student := m.student_id;
    lesson_date := m.session_date;
    held := m.held;
    paid := NULL;
    rate := NULL;
    reason := NULL;
    took := NULL;
    v_ended := NULL;
    FOR x IN 0 .. jsonb_array_length(m.packages) - 1 LOOP
      e := m.packages -> x;
      i := (v_place ->> (e ->> 'id'))::integer;
      r := NULL;
      FOR n IN REVERSE COALESCE(v_ret_to[i], 0) .. COALESCE(v_ret_from[i], 1) LOOP
        IF NOT v_ret_used[n] AND v_ret_step[n] < m.step THEN
          r := n;
          EXIT;
        END IF;
      END LOOP;
      v_has := r IS NOT NULL OR v_left[i] >= 1;
      CONTINUE WHEN NOT v_has AND NOT m.missed;

      IF (e ->> 'usable')::boolean AND NOT m.invoiced THEN
        IF (e ->> 'dated')::boolean THEN
          v_later := v_has OR COALESCE(v_until[i] > m.starts_at, false);
          FOR n IN COALESCE(v_ret_from[i], 1) .. COALESCE(v_ret_to[i], 0) LOOP
            EXIT WHEN v_later;
            v_later := v_ret_at[n] > m.starts_at AND v_ret_step[n] >= m.step;
          END LOOP;
          IF v_later THEN
            reason := 'dated_package';
            EXIT;
          END IF;
        ELSIF v_has AND v_kids -> (i - 1) ? m.student_id::text THEN
          paid := v_pack[i];
          rate := v_rate[i];
          reason := 'charged_package';
          EXIT WHEN m.n IS NOT NULL;
          IF r IS NOT NULL THEN
            v_ret_used[r] := true;
            took := v_ret[r];
          ELSE
            v_left[i] := v_left[i] - 1;
          END IF;
          v_last[i] := m.starts_at;
          EXIT;
        END IF;
      END IF;
      IF m.missed THEN
        v_ended := GREATEST(v_ended, (e ->> 'from')::timestamptz, v_last[i], CASE WHEN v_has THEN (e ->> 'ended')::timestamptz END);
        FOR n IN COALESCE(v_ret_from[i], 1) .. COALESCE(v_ret_to[i], 0) LOOP
          IF v_ret_step[n] >= m.step AND (v_ret_at[n], v_ret_miss[n], v_ret_kid[n]) < (m.starts_at, true, m.student_id) THEN
            v_ended := GREATEST(v_ended, v_ret_at[n]);
          ELSIF v_ret_step[n] >= m.step AND NOT v_ret_used[n] THEN
            v_ended := GREATEST(v_ended, (e ->> 'ended')::timestamptz);
          END IF;
        END LOOP;
      END IF;
    END LOOP;

    IF m.came AND paid IS NULL THEN
      v_own[m.kid_type] := m.starts_at;
    END IF;
    IF NOT m.missed THEN
      reason := NULL;
    ELSIF reason IS NULL THEN
      reason := CASE WHEN v_ended >= COALESCE(v_own[m.kid_type], v_ended) THEN 'package_ended' ELSE 'charged_adhoc' END;
    END IF;
    RETURN NEXT;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION private.take_in_marks(p_tenant uuid, p_changed jsonb, p_closed text[])
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
DECLARE
  v_step   bigint := nextval('private.mark_step');
  k        record;
  f        private.mark_facts%ROWTYPE;
  d        absence_decisions%ROWTYPE;
  v_free   record;
  v_reason text;
  v_first  timestamptz;
  v_back   boolean;
  v_own    parent_packages%ROWTYPE;
BEGIN
  FOR k IN
    SELECT x.attendance_id AS mark, x.lesson_session_id AS session, x.student_id AS student, x.old_status, x.new_status, a.id IS NULL AS gone,
           ls.class_id, ls.session_date, (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore' AS starts_at,
           pa.parent_package_id AS held,
           to_char(ls.session_date, 'YYYY-MM') = ANY (p_closed)
             OR EXISTS (SELECT 1 FROM invoices i JOIN parent_students ps ON ps.parent_id = i.parent_id
                         WHERE ps.student_id = x.student_id AND i.tenant_id = p_tenant AND i.billing_month = to_char(ls.session_date, 'YYYY-MM')::bpchar) AS closed,
           EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = x.lesson_session_id AND ii.student_id = x.student_id) AS invoiced,
           (SELECT COALESCE(jsonb_agg(o.id), '[]') FROM student_settlements o
             WHERE o.tenant_id = p_tenant AND o.student_id = x.student_id AND o.reversed_at IS NULL AND o.settled_through >= ls.session_date) AS settled,
           (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = x.student_id) AS parent_id
      FROM jsonb_to_recordset(p_changed) AS x(attendance_id uuid, lesson_session_id uuid, student_id uuid,
                                              old_status attendance_status, new_status attendance_status)
      JOIN lesson_sessions ls ON ls.id = x.lesson_session_id
      LEFT JOIN attendance a ON a.id = x.attendance_id
      LEFT JOIN package_applications pa ON pa.lesson_session_id = x.lesson_session_id AND pa.student_id = x.student_id AND pa.reversed_at IS NULL
     ORDER BY ls.session_date, ls.start_time, x.student_id, x.lesson_session_id
  LOOP
    SELECT * INTO f FROM private.mark_facts x WHERE x.attendance_id = k.mark;
    IF NOT FOUND AND k.old_status IN ('present', 'trial_paid', 'absent') THEN
      PERFORM private.save_old_mark_facts(k.mark, k.old_status);
      SELECT * INTO f FROM private.mark_facts x WHERE x.attendance_id = k.mark;
    END IF;
    SELECT * INTO d FROM absence_decisions x WHERE x.attendance_id = k.mark;
    IF k.new_status <> 'absent' THEN
      UPDATE absence_decisions x
         SET reason = 'not_missed', parent_package_id = NULL, decided_at = app_now(),
             kept_reason = CASE WHEN x.reason IN ('no_parent', 'trial', 'notice_in_time') THEN x.reason ELSE x.kept_reason END
       WHERE x.attendance_id = k.mark AND x.reason <> 'not_missed';
    END IF;

    IF k.new_status = 'holiday' THEN
      UPDATE private.mark_facts x
         SET before_void = jsonb_build_object('settled', k.settled, 'reason', COALESCE(d.reason, CASE k.old_status WHEN 'absent' THEN 'setting_off' ELSE 'attended' END),
               'package', k.held, 'package_status', (SELECT pp.status FROM parent_packages pp WHERE pp.id = k.held),
               'step', COALESCE((SELECT r.step + 1 FROM private.returned_lessons r WHERE r.used_by = k.mark), 0))
       WHERE x.attendance_id = k.mark;
      IF k.held IS NOT NULL THEN
        PERFORM private.give_lesson_back(k.mark, v_step, true);
      END IF;
      CONTINUE;
    END IF;

    v_back := false;
    IF k.old_status = 'holiday' THEN
      v_back := COALESCE(k.new_status = f.status, false);
      SELECT * INTO v_own FROM parent_packages pp WHERE pp.id = (f.before_void ->> 'package')::uuid;
      IF NOT v_back THEN
        UPDATE private.returned_lessons later SET replaces = r.replaces FROM private.returned_lessons r WHERE r.attendance_id = k.mark AND r.by_void AND later.replaces = r.id;
        PERFORM private.end_void(k.mark, false);
      ELSIF v_own.status IS DISTINCT FROM f.before_void ->> 'package_status' THEN
        UPDATE private.mark_facts x SET final_reason = NULL WHERE x.attendance_id = k.mark RETURNING x.* INTO f;
      ELSIF k.closed OR k.settled <> '[]' OR f.final_reason IS NOT NULL OR f.packages IS NULL OR f.parent_id IS DISTINCT FROM k.parent_id
            OR v_own.parent_id <> f.parent_id OR v_own.status <> 'active' THEN
        UPDATE private.mark_facts x
           SET final_reason = x.before_void ->> 'reason', step = (x.before_void ->> 'step')::bigint, packages = private.only_package(v_own.id)
         WHERE x.attendance_id = k.mark RETURNING x.* INTO f;
      END IF;
    END IF;

    IF k.gone OR k.new_status NOT IN ('present', 'trial_paid', 'absent') THEN
      PERFORM package_return_for(k.session, k.student);
      UPDATE private.returned_lessons SET used_by = NULL WHERE used_by = k.mark;
      DELETE FROM private.mark_facts x WHERE x.attendance_id = k.mark;
      CONTINUE;
    END IF;
    IF k.new_status <> 'absent' THEN
      IF v_back THEN
        PERFORM private.end_void(k.mark, NOT k.settled <@ (f.before_void -> 'settled'));
      ELSE
        PERFORM private.save_mark_facts(p_tenant, k.mark, CASE WHEN k.held IS NOT NULL AND k.old_status <> k.new_status THEN COALESCE(f.step, v_step) ELSE v_step END, k.starts_at, NULL);
      END IF;
      IF k.old_status = k.new_status THEN
        UPDATE private.mark_facts x SET packages = private.only_package(k.held) WHERE x.attendance_id = k.mark;
      END IF;
      CONTINUE;
    END IF;

    v_first := COALESCE(d.first_marked_at, app_now());
    IF d.reason <> 'not_missed' OR d.decided_at >= d.starts_at THEN
      k.starts_at := d.starts_at;
    END IF;
    SELECT x.reason, x.hours, x.deadline INTO v_free
      FROM private.absence_free_reason(p_tenant, k.student, k.class_id, k.session_date, k.starts_at, v_first) x;
    v_reason := CASE
      WHEN d.undone_at IS NOT NULL THEN 'undone'
      WHEN d.reason IN ('no_parent', 'trial', 'notice_in_time', 'marked_early', 'lesson_cancelled') THEN d.reason
      WHEN d.reason = 'not_missed' AND d.kept_reason IS NOT NULL THEN d.kept_reason
      WHEN v_back AND f.final_reason IS NOT NULL AND k.settled <@ (f.before_void -> 'settled')
           AND (v_free.reason = 'settled_outside' OR (v_free.reason = 'no_parent' AND f.packages <> '[]')) THEN NULL
      WHEN v_back AND f.final_reason IS NOT NULL AND k.invoiced AND v_free.reason = 'settled_outside' THEN NULL
      ELSE v_free.reason END;
    IF v_reason = 'settled_outside' AND k.old_status = 'absent' THEN
      CONTINUE;
    END IF;
    IF v_back THEN
      PERFORM private.end_void(k.mark, v_reason IS NOT NULL);
      UPDATE private.mark_facts x
         SET packages = (SELECT jsonb_agg(CASE WHEN private.package_undated_at(pp.id, pp.no_expiry, k.starts_at) THEN p.value
                                               ELSE p.value || '{"dated": true}' END ORDER BY p.ordinality)
                           FROM jsonb_array_elements(x.packages) WITH ORDINALITY p
                           JOIN parent_packages pp ON pp.id = (p.value ->> 'id')::uuid)
       WHERE x.attendance_id = k.mark AND x.final_reason IS NULL AND x.packages <> '[]';
    END IF;

    IF NOT v_back AND k.old_status IS DISTINCT FROM 'absent' THEN
      PERFORM private.save_mark_facts(p_tenant, k.mark, CASE WHEN k.held IS NOT NULL THEN f.step ELSE v_step END, k.starts_at, v_first);
    ELSIF k.starts_at > app_now() AND f.parent_id IS NOT DISTINCT FROM k.parent_id THEN
      UPDATE private.mark_facts x SET packages = private.packages_for_mark(p_tenant, k.student, x.category_id, k.session_date, k.starts_at, v_first, true)
       WHERE x.attendance_id = k.mark AND x.final_reason IS NULL;
    END IF;
    IF v_reason IS NOT NULL AND k.old_status = 'absent' THEN
      PERFORM private.give_lesson_back(k.mark, v_step, false);
    ELSIF v_reason IS NOT NULL OR (NOT v_back AND k.old_status <> 'absent' AND NOT private.may_use_package(k.held, k.student)) THEN
      PERFORM package_return_for(k.session, k.student);
      UPDATE private.returned_lessons SET used_by = NULL WHERE used_by = k.mark;
    END IF;

    v_reason := COALESCE(v_reason, CASE WHEN v_back AND f.packages = '[]' THEN f.final_reason END,
                         CASE WHEN d.reason IN ('charged_package', 'charged_adhoc', 'package_ended', 'dated_package') THEN d.reason END, 'package_ended');
    INSERT INTO absence_decisions (attendance_id, tenant_id, lesson_session_id, student_id, starts_at, reason, first_marked_at)
    VALUES (k.mark, p_tenant, k.session, k.student, k.starts_at, 'package_ended', v_first)
    ON CONFLICT (attendance_id) DO NOTHING;
    UPDATE absence_decisions x
       SET reason = v_reason, parent_package_id = CASE WHEN v_reason = 'charged_package' THEN x.parent_package_id END,
           starts_at = k.starts_at, notice_hours = v_free.hours, deadline = v_free.deadline, decided_at = app_now()
     WHERE x.attendance_id = k.mark
       AND (x.reason, x.starts_at, x.notice_hours, x.deadline) IS DISTINCT FROM (v_reason, k.starts_at, v_free.hours, v_free.deadline);
  END LOOP;
END;
$function$;
