CREATE OR REPLACE FUNCTION public.accounting_summary(p_tenant uuid, p_month character)
 RETURNS TABLE(revenue numeric, revenue_invoiced numeric, revenue_settlements numeric, revenue_gross numeric, revenue_package_applied numeric, revenue_credit_applied numeric, revenue_balance_adjustment numeric, outstanding numeric, wages numeric, net numeric, wages_state text, revenue_packages numeric, revenue_package_refunds numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_gross       NUMERIC;
  v_package     NUMERIC;
  v_credit      NUMERIC;
  v_adjust      NUMERIC;
  v_invoiced    NUMERIC;
  v_settlements NUMERIC;
  v_outstanding NUMERIC;
  v_rated       INT;
  v_missing     INT;
  v_draft       INT;
  v_wages       NUMERIC;
  v_state       TEXT;
  v_packages    NUMERIC;
  v_revenue     NUMERIC;
  v_refunds     NUMERIC;
BEGIN
  IF NOT has_admin_area(p_tenant, 'accounting', 'view') THEN
    RAISE EXCEPTION 'only the business owner may read accounting figures';
  END IF;

  IF p_month !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'month must be YYYY-MM';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM billing_periods bp
     WHERE bp.tenant_id = p_tenant AND bp.billing_month = p_month
  ) THEN
    RAISE EXCEPTION 'month % is not sealed for this business', p_month;
  END IF;

  SELECT
    COALESCE(SUM(i.gross_amount), 0),
    COALESCE(SUM(i.package_applied), 0),
    COALESCE(SUM(i.credit_applied), 0),
    COALESCE(SUM(i.balance_adjustment), 0),
    COALESCE(SUM(i.net_amount - i.balance_adjustment), 0),
    COALESCE(SUM(i.net_amount) FILTER (WHERE i.status = 'outstanding'), 0)
  INTO v_gross, v_package, v_credit, v_adjust, v_invoiced, v_outstanding
  FROM invoices i
  WHERE i.tenant_id = p_tenant
    AND i.billing_month = p_month;

  SELECT COALESCE(SUM(ss.amount), 0)
    INTO v_settlements
    FROM student_settlements ss
   WHERE ss.tenant_id = p_tenant
     AND ss.kind = 'paid_outside'
     AND ss.reversed_at IS NULL
     AND to_char(ss.settled_through, 'YYYY-MM') = p_month;

  SELECT COALESCE(SUM(pp.amount_payable), 0)
    INTO v_packages
    FROM parent_packages pp
   WHERE pp.tenant_id = p_tenant
     AND pp.confirmed_at IS NOT NULL
     AND to_char(pp.confirmed_at AT TIME ZONE 'Asia/Singapore', 'YYYY-MM') = p_month;

  SELECT COALESCE(SUM(pr.amount), 0)
    INTO v_refunds
    FROM package_refunds pr
   WHERE pr.tenant_id = p_tenant
     AND pr.reversed_at IS NULL
     AND to_char(pr.refunded_on, 'YYYY-MM') = p_month;

  v_revenue := v_invoiced + v_settlements + v_packages - v_refunds;

  SELECT count(*) INTO v_rated
    FROM coaches c
   WHERE c.tenant_id = p_tenant
     AND EXISTS (SELECT 1 FROM coach_rates r WHERE r.coach_id = c.id);

  IF v_rated = 0 THEN
    v_wages := 0;
    v_state := 'final';
  ELSE
    SELECT count(*) INTO v_missing
      FROM coaches c
     WHERE c.tenant_id = p_tenant
       AND EXISTS (SELECT 1 FROM coach_rates r WHERE r.coach_id = c.id)
       AND NOT EXISTS (
         SELECT 1 FROM coach_payouts cp
          WHERE cp.tenant_id = p_tenant
            AND cp.coach_id = c.id
            AND cp.period_month = p_month);

    IF v_missing > 0 THEN
      v_wages := NULL;
      v_state := 'run_payouts';
    ELSE
      SELECT count(*) INTO v_draft
        FROM coach_payouts cp
       WHERE cp.tenant_id = p_tenant
         AND cp.status = 'draft'
         AND (
           cp.period_month = p_month
           OR EXISTS (
             SELECT 1 FROM coach_payout_items cpi
              WHERE cpi.payout_id = cp.id
                AND cpi.is_adjustment = TRUE
                AND cpi.original_period = p_month)
         );
      v_state := CASE WHEN v_draft > 0 THEN 'draft' ELSE 'final' END;
    END IF;
  END IF;

  IF v_state <> 'run_payouts' THEN
    SELECT COALESCE(SUM(cpi.amount), 0)
      INTO v_wages
      FROM coach_payout_items cpi
      JOIN coach_payouts cp ON cp.id = cpi.payout_id
     WHERE cp.tenant_id = p_tenant
       AND (
         (cp.period_month = p_month AND cpi.is_adjustment = FALSE)
         OR (cpi.is_adjustment = TRUE AND cpi.original_period = p_month)
       );
  END IF;

  RETURN QUERY SELECT
    v_revenue,
    v_invoiced,
    v_settlements,
    v_gross,
    v_package,
    v_credit,
    v_adjust,
    v_outstanding,
    v_wages,
    CASE WHEN v_wages IS NULL THEN NULL
         ELSE v_revenue - v_wages END,
    v_state,
    v_packages,
    v_refunds;
END;
$function$;

CREATE OR REPLACE FUNCTION public.assign_class_shadow(p_class_id uuid, p_coach_id uuid, p_effective_from date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_from   DATE := COALESCE(p_effective_from, today_sg());
  v_id     UUID;
BEGIN
  v_tenant := class_tenant(p_class_id);
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;
  IF NOT (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to assign coaches for this business';
  END IF;

  IF v_from > today_sg() THEN
    RAISE EXCEPTION 'a shadow assignment cannot start in the future (got %)', v_from;
  END IF;

  IF EXISTS (SELECT 1 FROM classes c
              WHERE c.id = p_class_id AND c.coach_id = p_coach_id) THEN
    RAISE EXCEPTION
      'that coach already teaches this class — they cannot also shadow it';
  END IF;

  PERFORM assert_payout_month_open(v_tenant, v_from, 'start a shadow assignment');

  INSERT INTO class_shadow_coaches
    (tenant_id, class_id, coach_id, effective_from, assigned_by)
  VALUES
    ('00000000-0000-0000-0000-000000000000', p_class_id, p_coach_id, v_from, auth.uid())
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.class_shadow_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_row    RECORD;
  v_tenant UUID;
BEGIN
  v_row := CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;

  SELECT c.tenant_id INTO v_tenant FROM classes c WHERE c.id = v_row.class_id;

  IF TG_OP <> 'DELETE' AND EXISTS (
    SELECT 1 FROM classes c
     WHERE c.id = NEW.class_id AND c.coach_id = NEW.coach_id
  ) THEN
    RAISE EXCEPTION
      'that coach already teaches this class — they cannot also shadow it';
  END IF;

  IF v_tenant IS NOT NULL THEN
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

CREATE OR REPLACE FUNCTION public.close_student_enrolment(p_student_id uuid, p_set_inactive boolean, p_class_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor  UUID := auth.uid();
  v_tenant UUID;
  v_old    JSONB;
  v_left   INT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF p_set_inactive THEN
    PERFORM set_students_active(ARRAY[p_student_id], FALSE);
    RETURN;
  END IF;

  IF p_class_id IS NULL THEN
    RAISE EXCEPTION
      'name the class to remove them from — a child may be in more than one';
  END IF;

  SELECT tenant_id INTO v_tenant FROM students WHERE id = p_student_id;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'student not found';
  END IF;

  IF NOT (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'edit')
          OR coach_owns_class(p_class_id)) THEN
    RAISE EXCEPTION 'not permitted to change this student''s enrolment';
  END IF;

  SELECT to_jsonb(s) INTO v_old FROM students s WHERE s.id = p_student_id;

  UPDATE student_class_enrolments
     SET is_active = FALSE, unenrolled_at = app_now()
   WHERE student_id = p_student_id
     AND class_id   = p_class_id
     AND is_active;

  SELECT count(*) INTO v_left
    FROM student_class_enrolments
   WHERE student_id = p_student_id AND is_active;

  UPDATE students
     SET assignment_status = CASE WHEN v_left = 0
                                  THEN 'unassigned'::assignment_status
                                  ELSE assignment_status END,
         updated_at        = NOW() -- clock: stamp
   WHERE id = p_student_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value, tenant_id)
  VALUES (v_actor, 'student_removed_from_class', 'Student', p_student_id,
          v_old || jsonb_build_object('removed_from_class_id', p_class_id),
          (SELECT to_jsonb(s) FROM students s WHERE s.id = p_student_id), v_tenant);
END;
$function$;

CREATE OR REPLACE FUNCTION public.coach_attribution_kind(p_session_id uuid, p_coach_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_class UUID;
  v_date  DATE;
BEGIN
  IF p_coach_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT ls.class_id, ls.session_date INTO v_class, v_date
    FROM lesson_sessions ls WHERE ls.id = p_session_id;

  IF v_class IS NULL THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM session_coaches sc
     WHERE sc.lesson_session_id = p_session_id AND sc.coach_id = p_coach_id
  ) THEN
    RETURN 'substitute';
  END IF;

  IF NOT EXISTS (
        SELECT 1 FROM session_coaches sc WHERE sc.lesson_session_id = p_session_id)
     AND EXISTS (
        SELECT 1 FROM class_rate_on(v_class, v_date) r
         WHERE r.paid_coach_id = p_coach_id)
  THEN
    RETURN 'terms';
  END IF;

  IF coach_shadowed_class_on(v_class, v_date, p_coach_id)
     AND NOT EXISTS (
        SELECT 1 FROM session_coach_absences a
         WHERE a.lesson_session_id = p_session_id AND a.coach_id = p_coach_id)
  THEN
    RETURN 'shadow';
  END IF;

  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.coach_serves_student(p_student_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM student_class_enrolments e
    JOIN classes c ON c.id = e.class_id
    WHERE e.student_id = p_student_id
      AND e.is_active
      AND c.coach_id = current_coach_id()
  ) OR EXISTS (
    SELECT 1 FROM trial_bookings tb
    JOIN classes c ON c.id = tb.class_id
    WHERE tb.student_id = p_student_id
      AND c.coach_id = current_coach_id()
  ) OR EXISTS (
    SELECT 1 FROM makeup_bookings mb
    JOIN classes c ON c.id = mb.class_id
    WHERE mb.student_id = p_student_id
      AND c.coach_id = current_coach_id()
  );
$function$;

CREATE OR REPLACE FUNCTION public.end_class_shadow(p_class_id uuid, p_coach_id uuid, p_effective_to date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_to     DATE := COALESCE(p_effective_to, today_sg());
  v_from   DATE;
BEGIN
  v_tenant := class_tenant(p_class_id);
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;
  IF NOT (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to assign coaches for this business';
  END IF;

  SELECT s.effective_from INTO v_from
    FROM class_shadow_coaches s
   WHERE s.class_id = p_class_id AND s.coach_id = p_coach_id AND s.effective_to IS NULL;

  IF v_from IS NULL THEN
    RAISE EXCEPTION 'that coach is not currently shadowing this class';
  END IF;

  IF v_to < v_from THEN
    RAISE EXCEPTION
      'a shadow assignment cannot end (%) before it started (%)', v_to, v_from;
  END IF;

  PERFORM assert_payout_month_open(v_tenant, v_to, 'end a shadow assignment');

  UPDATE class_shadow_coaches
     SET effective_to = v_to, ended_by = auth.uid(), ended_at = NOW() -- clock: stamp
   WHERE class_id = p_class_id AND coach_id = p_coach_id AND effective_to IS NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.generate_coach_payouts(p_tenant_id uuid, p_period_month text)
 RETURNS TABLE(coach_id uuid, coach_name text, gross numeric, status text, items integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_start DATE;
  v_end   DATE;
  v_coach RECORD;
  v_pay   RECORD;
  v_sess  RECORD;
  v_payout UUID;
  v_gross NUMERIC;
  v_items INT;
  v_status payout_status;
  v_bad   RECORD;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(p_tenant_id, 'wages', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to run payroll for this business';
  END IF;

  IF p_period_month !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'period must be YYYY-MM';
  END IF;

  v_start := (p_period_month || '-01')::DATE;
  v_end   := (v_start + INTERVAL '1 month' - INTERVAL '1 day')::DATE;

  IF EXISTS (
    SELECT 1
      FROM lesson_sessions ls
      JOIN classes c ON c.id = ls.class_id
     WHERE c.tenant_id = p_tenant_id
       AND ls.session_date BETWEEN v_start AND v_end
       AND NOT EXISTS (
         SELECT 1 FROM class_rates r
          WHERE r.class_id = ls.class_id AND r.effective_from <= ls.session_date
       )
  ) THEN
    RAISE EXCEPTION
      'a lesson in % has no class terms in force — refusing to run payroll '
      'rather than silently underpay', p_period_month;
  END IF;

  SELECT co.id, p.full_name AS coach_name, c.title AS class_title, ls.session_date
    INTO v_bad
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
    JOIN class_shadow_coaches s
      ON s.class_id = ls.class_id
     AND s.effective_from <= ls.session_date
     AND (s.effective_to IS NULL OR s.effective_to >= ls.session_date)
    JOIN coaches co ON co.id = s.coach_id
    JOIN profiles p ON p.id = co.profile_id
   WHERE c.tenant_id = p_tenant_id
     AND ls.session_date BETWEEN v_start AND v_end
     AND coach_attribution_kind(ls.id, s.coach_id) = 'shadow'
     AND session_pays_coach(ls.id)
     AND NOT EXISTS (
       SELECT 1 FROM coach_rates r
        WHERE r.coach_id = s.coach_id
          AND r.role = 'shadow'
          AND r.effective_from <= ls.session_date
     )
   ORDER BY ls.session_date
   LIMIT 1;

  IF v_bad.id IS NOT NULL THEN
    RAISE EXCEPTION
      'a shadow coach has no shadow rate in force — refusing to run payroll '
      'rather than pay the wrong rate: % on %, %',
      v_bad.coach_name, v_bad.class_title, v_bad.session_date;
  END IF;

  FOR v_coach IN
    SELECT c.id, p.full_name
      FROM coaches c JOIN profiles p ON p.id = c.profile_id
     WHERE c.tenant_id = p_tenant_id
       AND EXISTS (SELECT 1 FROM coach_rates r WHERE r.coach_id = c.id)
     ORDER BY p.full_name
  LOOP
    SELECT cp.id, cp.status INTO v_payout, v_status
      FROM coach_payouts cp
     WHERE cp.tenant_id = p_tenant_id
       AND cp.coach_id = v_coach.id
       AND cp.period_month = p_period_month;

    IF v_status = 'paid' THEN
      SELECT cp.gross_amount INTO v_gross FROM coach_payouts cp WHERE cp.id = v_payout;
      SELECT COUNT(*) INTO v_items FROM coach_payout_items WHERE payout_id = v_payout;
      RETURN QUERY SELECT v_coach.id, v_coach.full_name, v_gross, 'paid'::TEXT, v_items;
      CONTINUE;
    END IF;

    IF v_payout IS NULL THEN
      INSERT INTO coach_payouts (tenant_id, coach_id, period_month)
      VALUES (p_tenant_id, v_coach.id, p_period_month)
      RETURNING id INTO v_payout;
    ELSE
      DELETE FROM coach_payout_items WHERE payout_id = v_payout;
    END IF;

    v_gross := 0;
    v_items := 0;

    FOR v_sess IN
      SELECT ls.id, ls.session_date, c.title
        FROM lesson_sessions ls
        JOIN classes c ON c.id = ls.class_id
       WHERE c.tenant_id = p_tenant_id
         AND ls.session_date BETWEEN v_start AND v_end
         AND coach_attributed_to_session(ls.id, v_coach.id)
       ORDER BY ls.session_date
    LOOP
      CONTINUE WHEN NOT session_pays_coach(v_sess.id);

      SELECT * INTO v_pay FROM session_pay_amount(v_sess.id, v_coach.id);
      CONTINUE WHEN v_pay.amount IS NULL;

      DECLARE
        v_carried NUMERIC;
        v_net     NUMERIC;
      BEGIN
        v_carried := session_carried_for_coach(
                       p_tenant_id, v_coach.id, v_sess.id, v_payout);
        v_net := v_pay.amount - v_carried;

        IF v_net <> 0 THEN
          INSERT INTO coach_payout_items
            (payout_id, lesson_session_id, class_title, session_date, basis, minutes, amount)
          VALUES
            (v_payout, v_sess.id, v_sess.title, v_sess.session_date,
             v_pay.basis, v_pay.minutes, v_net);

          v_gross := v_gross + v_net;
          v_items := v_items + 1;
        END IF;
      END;
    END LOOP;

    FOR v_sess IN
      SELECT i.lesson_session_id AS id, i.session_date, i.class_title AS title,
             i.amount AS paid_amount, prev.period_month AS orig
        FROM coach_payout_items i
        JOIN coach_payouts prev ON prev.id = i.payout_id
       WHERE prev.tenant_id = p_tenant_id
         AND prev.coach_id = v_coach.id
         AND prev.status = 'paid'
         AND prev.period_month < p_period_month
         AND NOT i.is_adjustment
    LOOP
      DECLARE
        v_now     NUMERIC := 0;
        v_carried NUMERIC;
        v_diff    NUMERIC;
      BEGIN
        IF session_pays_coach(v_sess.id) THEN
          SELECT a.amount INTO v_now
            FROM session_pay_amount(v_sess.id, v_coach.id) a;
          v_now := COALESCE(v_now, 0);
        END IF;

        SELECT COALESCE(SUM(i2.amount), 0) INTO v_carried
          FROM coach_payout_items i2
          JOIN coach_payouts p2 ON p2.id = i2.payout_id
         WHERE p2.tenant_id = p_tenant_id
           AND p2.coach_id = v_coach.id
           AND i2.lesson_session_id = v_sess.id
           AND i2.is_adjustment
           AND p2.id <> v_payout;

        v_diff := v_now - v_sess.paid_amount - v_carried;

        IF v_diff <> 0 THEN
          INSERT INTO coach_payout_items
            (payout_id, lesson_session_id, class_title, session_date, basis,
             amount, is_adjustment, original_period)
          VALUES
            (v_payout, v_sess.id, v_sess.title, v_sess.session_date,
             'adjustment', v_diff, TRUE, v_sess.orig)
          ON CONFLICT DO NOTHING;
          v_gross := v_gross + v_diff;
          v_items := v_items + 1;
        END IF;
      END;
    END LOOP;

    FOR v_sess IN
      SELECT ls.id, ls.session_date, c.title,
             to_char(ls.session_date, 'YYYY-MM') AS orig
        FROM lesson_sessions ls
        JOIN classes c ON c.id = ls.class_id
       WHERE c.tenant_id = p_tenant_id
         AND ls.session_date < v_start
         AND (
           EXISTS (SELECT 1 FROM session_coaches sc
                    WHERE sc.lesson_session_id = ls.id
                      AND sc.coach_id = v_coach.id)
           OR coach_shadowed_class_on(ls.class_id, ls.session_date, v_coach.id)
         )
         AND EXISTS (
           SELECT 1 FROM coach_payouts settled
            WHERE settled.tenant_id = p_tenant_id
              AND settled.period_month = to_char(ls.session_date, 'YYYY-MM')
              AND settled.status = 'paid'
         )
         AND NOT EXISTS (
           SELECT 1
             FROM coach_payout_items i3
             JOIN coach_payouts p3 ON p3.id = i3.payout_id
            WHERE p3.tenant_id = p_tenant_id
              AND p3.coach_id = v_coach.id
              AND i3.lesson_session_id = ls.id
              AND NOT i3.is_adjustment
         )
    LOOP
      DECLARE
        v_now     NUMERIC := 0;
        v_carried NUMERIC;
        v_diff    NUMERIC;
      BEGIN
        IF session_pays_coach(v_sess.id) THEN
          SELECT a.amount INTO v_now
            FROM session_pay_amount(v_sess.id, v_coach.id) a;
          v_now := COALESCE(v_now, 0);
        END IF;

        v_carried := session_carried_for_coach(
                       p_tenant_id, v_coach.id, v_sess.id, v_payout);

        v_diff := v_now - 0 - v_carried;

        IF v_diff <> 0 THEN
          INSERT INTO coach_payout_items
            (payout_id, lesson_session_id, class_title, session_date, basis,
             amount, is_adjustment, original_period)
          VALUES
            (v_payout, v_sess.id, v_sess.title, v_sess.session_date,
             'adjustment', v_diff, TRUE, v_sess.orig)
          ON CONFLICT DO NOTHING;
          v_gross := v_gross + v_diff;
          v_items := v_items + 1;
        END IF;
      END;
    END LOOP;

    UPDATE coach_payouts
       SET gross_amount = v_gross, generated_at = NOW() -- clock: stamp
     WHERE id = v_payout;

    RETURN QUERY SELECT v_coach.id, v_coach.full_name, v_gross, 'draft'::TEXT, v_items;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_role        user_role;
  v_tenant      UUID;
  v_is_coach    BOOLEAN;
  v_meta_role   TEXT := NULLIF(NEW.raw_user_meta_data->>'role', '');
  v_nonce       TEXT := NULLIF(NEW.raw_user_meta_data->>'invitation_nonce', '');
  v_inv         staff_invitations%ROWTYPE;
  v_admin_role  UUID;
BEGIN
  IF session_user IN ('postgres', 'supabase_admin') THEN
    v_role := COALESCE(v_meta_role::user_role, 'parent');
    v_tenant := NULLIF(NEW.raw_user_meta_data->>'tenant_id', '')::UUID;
    v_is_coach := COALESCE((NEW.raw_user_meta_data->>'is_coach')::boolean, FALSE);
    v_admin_role := NULLIF(NEW.raw_user_meta_data->>'admin_role_id', '')::UUID;
  ELSIF v_nonce IS NOT NULL THEN
    SELECT * INTO v_inv FROM staff_invitations
     WHERE nonce = v_nonce
       AND lower(email) = lower(NEW.email)
       AND consumed_at IS NULL
       AND expires_at > now() -- clock-real: staff invitation expiry is a security window (§7.289)
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'this staff invitation is invalid, used or expired — ask the admin to send a new one'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    UPDATE staff_invitations SET consumed_at = now(), consumed_by = NEW.id WHERE nonce = v_nonce; -- clock-real: staff invitation consumption is a security stamp (§7.289)
    v_role := v_inv.role;
    v_tenant := v_inv.tenant_id;
    v_is_coach := v_inv.is_coach;
    v_admin_role := v_inv.admin_role_id;
  ELSIF v_meta_role IS NULL OR v_meta_role = 'parent' THEN
    v_role := 'parent';
    v_tenant := NULL;
    v_is_coach := FALSE;
  ELSE
    RAISE EXCEPTION 'staff accounts are created by invitation only'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_role IN ('coach', 'tenant_admin') AND v_tenant IS NULL THEN
    RAISE EXCEPTION
      'creating a % requires tenant_id in user_metadata — refusing to guess which business they belong to',
      v_role;
  END IF;

  IF v_role = 'tenant_admin' THEN
    IF EXISTS (SELECT 1 FROM tenants WHERE id = v_tenant AND owner_profile_id IS NULL) THEN
      v_admin_role := NULL;
    ELSIF v_admin_role IS NULL THEN
      SELECT id INTO v_admin_role FROM tenant_roles
       WHERE tenant_id = v_tenant AND standard_key = 'co_admin_as_before';
      IF v_admin_role IS NULL THEN
        RAISE EXCEPTION 'choose a role for the new admin — this business has no "Co-admin (as before)" role any more'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  ELSE
    v_admin_role := NULL;
  END IF;

  INSERT INTO profiles (id, email, role, full_name, tenant_id, admin_role_id)
  VALUES (
    NEW.id,
    NEW.email,
    v_role,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    CASE WHEN v_role IN ('parent', 'platform_admin') THEN NULL ELSE v_tenant END,
    v_admin_role
  );

  IF v_role = 'parent' THEN
    INSERT INTO parents (profile_id, signup_join_code)
    VALUES (NEW.id, NULLIF(NEW.raw_user_meta_data->>'join_code', ''));
  ELSIF v_role = 'coach' THEN
    INSERT INTO coaches (profile_id, tenant_id) VALUES (NEW.id, v_tenant);
  ELSIF v_role = 'tenant_admin' AND v_is_coach THEN
    INSERT INTO coaches (profile_id, tenant_id) VALUES (NEW.id, v_tenant);
  END IF;

  IF v_role = 'tenant_admin' THEN
    UPDATE tenants SET owner_profile_id = NEW.id
     WHERE id = v_tenant AND owner_profile_id IS NULL;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.join_tenant_by_code(p_code text)
 RETURNS TABLE(tenant_id uuid, display_name text, referred boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_parent_id  UUID;
  v_tenant     RECORD;
  v_code       TEXT;
  v_referrer   UUID;
  v_was_member BOOLEAN;
  v_has_pkg    BOOLEAN;
  v_referred   BOOLEAN := FALSE;
BEGIN
  v_parent_id := current_parent_id();
  IF v_parent_id IS NULL THEN
    RAISE EXCEPTION 'only a parent account can join with a code';
  END IF;

  v_code := UPPER(TRIM(COALESCE(p_code, '')));
  IF v_code = '' THEN
    RAISE EXCEPTION 'enter a join code';
  END IF;

  SELECT t.id, t.display_name, NULL::uuid AS referrer
    INTO v_tenant
    FROM tenants t WHERE UPPER(t.join_code) = v_code;

  IF v_tenant.id IS NULL THEN
    SELECT t.id, t.display_name, pt.parent_id AS referrer
      INTO v_tenant
      FROM parent_tenants pt
      JOIN tenants t ON t.id = pt.tenant_id
     WHERE UPPER(pt.referral_code) = v_code
       AND pt.is_active
       AND pt.referral_code_disabled_at IS NULL;
    v_referrer := v_tenant.referrer;
  END IF;

  IF v_tenant.id IS NULL THEN
    RAISE EXCEPTION 'that join code was not recognised';
  END IF;

  IF tenant_suspended(v_tenant.id) THEN
    RAISE EXCEPTION 'that join code was not recognised';
  END IF;

  IF v_referrer IS NOT NULL AND v_referrer = v_parent_id THEN
    RAISE EXCEPTION 'that join code was not recognised';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM parent_tenants pt2
    WHERE pt2.parent_id = v_parent_id AND pt2.tenant_id = v_tenant.id
  ) INTO v_was_member;
  SELECT EXISTS (
    SELECT 1 FROM parent_packages pp2
    WHERE pp2.parent_id = v_parent_id AND pp2.tenant_id = v_tenant.id
  ) INTO v_has_pkg;

  INSERT INTO parent_tenants (parent_id, tenant_id)
  VALUES (v_parent_id, v_tenant.id)
  ON CONFLICT ON CONSTRAINT parent_tenants_parent_id_tenant_id_key
  DO UPDATE SET is_active = TRUE, inactivated_at = NULL;

  IF v_referrer IS NOT NULL AND NOT v_was_member AND NOT v_has_pkg THEN
    INSERT INTO referrals (tenant_id, referrer_parent_id, referee_parent_id, code_used)
    VALUES (v_tenant.id, v_referrer, v_parent_id, v_code);

    INSERT INTO referral_rewards (tenant_id, parent_id, kind, referral_id)
    SELECT v_tenant.id, v_parent_id, 'referee_first', r.id
      FROM referrals r
     WHERE r.referee_parent_id = v_parent_id AND r.tenant_id = v_tenant.id;

    v_referred := TRUE;
  END IF;

  RETURN QUERY SELECT v_tenant.id, v_tenant.display_name, v_referred;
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
  v_count integer;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to void a day for this business.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM tenant_public_holidays
                  WHERE tenant_id = p_tenant AND holiday_date = p_date) THEN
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

  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_payout_paid(p_payout_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_status payout_status;
BEGIN
  SELECT tenant_id, status INTO v_tenant, v_status
    FROM coach_payouts WHERE id = p_payout_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'payout not found';
  END IF;
  IF NOT (is_platform_admin() OR has_admin_area(v_tenant, 'wages', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to mark this payout paid';
  END IF;
  IF v_status = 'paid' THEN
    RETURN;
  END IF;

  UPDATE coach_payouts
     SET status = 'paid', paid_at = NOW(), paid_marked_by = auth.uid() -- clock: stamp
   WHERE id = p_payout_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.parent_has_child_in_class(p_class_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT NOT tenant_suspended(
           (SELECT c.tenant_id FROM classes c WHERE c.id = p_class_id))
     AND (
    EXISTS (
      SELECT 1
      FROM student_class_enrolments e
      JOIN parent_students ps ON ps.student_id = e.student_id
      WHERE e.class_id = p_class_id
        AND ps.parent_id = current_parent_id()
    ) OR EXISTS (
      SELECT 1
      FROM trial_bookings tb
      JOIN parent_students ps ON ps.student_id = tb.student_id
      WHERE tb.class_id = p_class_id
        AND ps.parent_id = current_parent_id()
    ) OR EXISTS (
      SELECT 1
      FROM makeup_bookings mb
      JOIN parent_students ps ON ps.student_id = mb.student_id
      WHERE mb.class_id = p_class_id
        AND ps.parent_id = current_parent_id()
    )
  );
$function$;

CREATE OR REPLACE FUNCTION public.platform_tenant_admins(p_tenant_id uuid)
 RETURNS TABLE(profile_id uuid, email text, full_name text, is_owner boolean, is_disabled boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH me AS (SELECT is_platform_admin() AS ok)
  SELECT p.id,
         p.email,
         p.full_name,
         p.id IS NOT DISTINCT FROM t.owner_profile_id,
         p.admin_disabled_at IS NOT NULL
    FROM profiles p
    JOIN tenants t ON t.id = p.tenant_id
    CROSS JOIN me
   WHERE me.ok
     AND p.tenant_id = p_tenant_id
     AND p.role = 'tenant_admin'
   ORDER BY p.full_name;
$function$;

CREATE OR REPLACE FUNCTION public.platform_tenant_overview()
 RETURNS TABLE(tenant_id uuid, display_name text, shape text, join_code text, active_students integer, active_classes integer, coaches integer, staff_without_rate integer, last_attendance_date date, sessions_this_month integer, sessions_fully_marked integer, last_month_billing text, active_families integer, admin_email text, admin_status text, suspended_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH me AS (SELECT is_platform_admin() AS ok),
  bounds AS (
    SELECT
      to_char((date_trunc('month', (app_now() AT TIME ZONE 'Asia/Singapore')) - INTERVAL '1 month'), 'YYYY-MM') AS last_month,
      date_trunc('month', (app_now() AT TIME ZONE 'Asia/Singapore'))::date AS this_month_start,
      (date_trunc('month', (app_now() AT TIME ZONE 'Asia/Singapore')) + INTERVAL '1 month')::date AS next_month_start
  )
  SELECT
    t.id,
    t.display_name,
    CASE
      WHEN (SELECT COUNT(*) FROM coaches co WHERE co.tenant_id = t.id) = 1
       AND EXISTS (
             SELECT 1 FROM coaches co
             JOIN profiles pr ON pr.id = co.profile_id
             WHERE co.tenant_id = t.id
               AND pr.role = 'tenant_admin' AND pr.tenant_id = t.id)
        THEN 'private coach'
      ELSE 'school'
    END,
    t.join_code,
    (SELECT COUNT(*)::INT FROM students s
       WHERE s.tenant_id = t.id AND s.is_active),
    (SELECT COUNT(*)::INT FROM classes c
       WHERE c.tenant_id = t.id AND c.is_active),
    (SELECT COUNT(*)::INT FROM coaches co
       WHERE co.tenant_id = t.id),
    (SELECT COUNT(*)::INT FROM coaches co
       JOIN profiles pr ON pr.id = co.profile_id
       WHERE co.tenant_id = t.id
         AND NOT (pr.role = 'tenant_admin' AND pr.tenant_id = t.id)
         AND NOT EXISTS (SELECT 1 FROM coach_rates r WHERE r.coach_id = co.id)),
    (SELECT MAX(ls.session_date) FROM attendance a
       JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
       JOIN classes c ON c.id = ls.class_id
       WHERE c.tenant_id = t.id),
    (SELECT COUNT(*)::INT FROM lesson_sessions ls
       JOIN classes c ON c.id = ls.class_id
       WHERE c.tenant_id = t.id
         AND ls.session_date >= (SELECT this_month_start FROM bounds)
         AND ls.session_date <  (SELECT next_month_start FROM bounds)),
    (SELECT COUNT(*)::INT FROM lesson_sessions ls
       JOIN classes c ON c.id = ls.class_id
       WHERE c.tenant_id = t.id
         AND ls.session_date >= (SELECT this_month_start FROM bounds)
         AND ls.session_date <  (SELECT next_month_start FROM bounds)
         AND (SELECT COUNT(*) FROM attendance a WHERE a.lesson_session_id = ls.id)
             >= (SELECT COUNT(*) FROM student_class_enrolments e
                   WHERE e.class_id = ls.class_id AND e.is_active)
         AND (SELECT COUNT(*) FROM student_class_enrolments e
                WHERE e.class_id = ls.class_id AND e.is_active) > 0),
    CASE
      WHEN EXISTS (SELECT 1 FROM billing_periods bp
                     WHERE bp.tenant_id = t.id
                       AND bp.billing_month = (SELECT last_month FROM bounds))
        THEN 'sealed'
      WHEN EXISTS (SELECT 1 FROM invoices i
                     WHERE i.tenant_id = t.id
                       AND i.billing_month = (SELECT last_month FROM bounds))
        THEN 'open'
      ELSE 'never run'
    END,
    (SELECT COUNT(*)::INT FROM parent_tenants pt
       WHERE pt.tenant_id = t.id AND pt.is_active),
    (SELECT pr.email FROM profiles pr WHERE pr.id = t.owner_profile_id),
    COALESCE((
      SELECT CASE WHEN u.last_sign_in_at IS NULL THEN 'invited' ELSE 'active' END
      FROM profiles pr
      JOIN auth.users u ON u.id = pr.id
      WHERE pr.id = t.owner_profile_id
    ), 'none'),
    t.suspended_at
  FROM tenants t, me
  WHERE me.ok
  ORDER BY t.display_name;
$function$;

CREATE OR REPLACE FUNCTION public.prepare_admin_delete(p_profile_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_target profiles%ROWTYPE;
  r        RECORD;
  v_hit    BOOLEAN;
BEGIN
  SELECT tenant_id INTO v_tenant FROM profiles WHERE id = auth.uid();
  IF NOT has_admin_area(v_tenant, 'admins', 'edit') THEN
    RAISE EXCEPTION 'only the business owner may manage admin accounts';
  END IF;

  SELECT * INTO v_target FROM profiles
   WHERE id = p_profile_id AND tenant_id = v_tenant AND role = 'tenant_admin';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not an admin of your business';
  END IF;

  IF p_profile_id = (SELECT owner_profile_id FROM tenants WHERE id = v_tenant)
     AND p_profile_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'the business owner cannot be changed by another admin'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_profile_id = auth.uid() THEN
    RAISE EXCEPTION 'the owner cannot be deleted';
  END IF;

  IF EXISTS (SELECT 1 FROM coaches WHERE profile_id = p_profile_id) THEN
    RAISE EXCEPTION
      'this admin is also a coach — remove their admin role instead of deleting';
  END IF;

  FOR r IN SELECT ref_table, ref_column FROM profile_reference_columns() LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %I = $1)',
                   r.ref_table, r.ref_column)
      INTO v_hit USING p_profile_id;
    IF v_hit THEN
      IF r.ref_table = 'public.audit_log'::regclass THEN
        RAISE EXCEPTION
          'this admin has history recorded against their account and cannot be '
          'deleted — deactivate them instead. That revokes their access '
          'immediately, and keeps the record of what they did.';
      END IF;
      RAISE EXCEPTION
        'this admin has recorded activity (%.%) — deactivate them instead of deleting',
        r.ref_table, r.ref_column;
    END IF;
  END LOOP;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (auth.uid(), 'admin_deleted', 'Profile', p_profile_id,
          jsonb_build_object('tenant_id', v_tenant, 'email', v_target.email,
                             'full_name', v_target.full_name));

END;
$function$;

CREATE OR REPLACE FUNCTION public.provision_tenant(p_display_name text)
 RETURNS TABLE(tenant_id uuid, slug text, join_code text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_name  TEXT;
  v_base  TEXT;
  v_slug  TEXT;
  v_code  TEXT;
  v_n     INT := 1;
  v_id    UUID;
BEGIN
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'only the platform admin may create a business';
  END IF;

  v_name := trim(COALESCE(p_display_name, ''));
  IF v_name = '' THEN
    RAISE EXCEPTION 'a business needs a name';
  END IF;

  v_base := lower(v_name);
  v_base := regexp_replace(v_base, '[^a-z0-9]+', '-', 'g');
  v_base := trim(BOTH '-' FROM v_base);

  IF v_base = '' THEN
    v_base := 'tenant-' || substr(gen_random_uuid()::TEXT, 1, 8);
  END IF;

  v_slug := v_base;
  WHILE EXISTS (SELECT 1 FROM tenants t WHERE t.slug = v_slug) LOOP
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  END LOOP;

  LOOP
    v_code := generate_join_code();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM tenants t WHERE t.join_code = v_code);
  END LOOP;

  INSERT INTO tenants (display_name, slug, join_code)
  VALUES (v_name, v_slug, v_code)
  RETURNING id INTO v_id;

  INSERT INTO class_categories (tenant_id, name)
  VALUES (v_id, 'Default Private'), (v_id, 'Default Group');

  RETURN QUERY SELECT v_id, v_slug, v_code;
END;
$function$;

CREATE OR REPLACE FUNCTION public.reactivate_admin(p_profile_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_target profiles%ROWTYPE;
BEGIN
  SELECT tenant_id INTO v_tenant FROM profiles WHERE id = auth.uid();
  IF NOT has_admin_area(v_tenant, 'admins', 'edit') THEN
    RAISE EXCEPTION 'only the business owner may manage admin accounts';
  END IF;

  SELECT * INTO v_target FROM profiles
   WHERE id = p_profile_id AND tenant_id = v_tenant AND role = 'tenant_admin';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not an admin of your business';
  END IF;

  IF p_profile_id = (SELECT owner_profile_id FROM tenants WHERE id = v_tenant)
     AND p_profile_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'the business owner cannot be changed by another admin'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT is_tenant_owner(v_tenant)
     AND NOT role_is_within(v_target.admin_role_id,
                            (SELECT admin_role_id FROM profiles WHERE id = auth.uid())) THEN
    RAISE EXCEPTION 'you can only reactivate an admin whose role is no stronger than your own'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_target.admin_disabled_at IS NULL THEN
    RETURN;
  END IF;

  UPDATE profiles SET admin_disabled_at = NULL WHERE id = p_profile_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (auth.uid(), 'admin_reactivated', 'Profile', p_profile_id,
          jsonb_build_object('tenant_id', v_tenant));
END;
$function$;

CREATE OR REPLACE FUNCTION public.rename_student(p_student_id uuid, p_new_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor UUID := auth.uid();
  v_row   students%ROWTYPE;
  v_name  TEXT := btrim(COALESCE(p_new_name, ''));
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_row FROM students WHERE id = p_student_id;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'child not found';
  END IF;

  IF NOT has_admin_area(v_row.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may rename a child';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'a name is required' USING ERRCODE = 'check_violation';
  END IF;

  IF v_name = btrim(v_row.full_name) THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM students s
     WHERE s.tenant_id = v_row.tenant_id
       AND s.id <> p_student_id
       AND s.is_active
       AND lower(btrim(s.full_name)) = lower(v_name)
       AND s.date_of_birth IS NOT DISTINCT FROM v_row.date_of_birth
  ) THEN
    RAISE EXCEPTION '% is already registered with this coach or school.', v_name
      USING ERRCODE = 'unique_violation';
  END IF;

  BEGIN
    UPDATE students SET full_name = v_name WHERE id = p_student_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION '% is already registered with this coach or school.', v_name
      USING ERRCODE = 'unique_violation';
  END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.session_coach_stamp_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_class_tenant UUID;
  v_coach_tenant UUID;
BEGIN
  SELECT c.tenant_id INTO v_class_tenant
    FROM lesson_sessions ls JOIN classes c ON c.id = ls.class_id
   WHERE ls.id = NEW.lesson_session_id;

  IF v_class_tenant IS NULL THEN
    RAISE EXCEPTION 'lesson session % does not exist', NEW.lesson_session_id;
  END IF;

  SELECT co.tenant_id INTO v_coach_tenant FROM coaches co WHERE co.id = NEW.coach_id;

  IF v_coach_tenant IS DISTINCT FROM v_class_tenant THEN
    RAISE EXCEPTION
      'coach % belongs to a different business than this lesson', NEW.coach_id;
  END IF;

  NEW.tenant_id := v_class_tenant;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.session_pay_amount(p_session_id uuid, p_coach_id uuid)
 RETURNS TABLE(amount numeric, basis text, minutes smallint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_date   DATE;
  v_class  UUID;
  v_mins   SMALLINT;
  v_flat   NUMERIC;
  v_amt    NUMERIC;
  v_unit   SMALLINT;
  v_terms  UUID;
  v_kind   TEXT;
BEGIN
  SELECT ls.session_date, ls.class_id,
         EXTRACT(EPOCH FROM (c.end_time - c.start_time)) / 60
    INTO v_date, v_class, v_mins
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
   WHERE ls.id = p_session_id;

  IF v_date IS NULL OR p_coach_id IS NULL THEN
    RETURN;
  END IF;

  v_kind := coach_attribution_kind(p_session_id, p_coach_id);
  IF v_kind IS NULL THEN
    RETURN;
  END IF;

  SELECT r.paid_coach_id INTO v_terms FROM class_rate_on(v_class, v_date) r;

  IF v_terms IS NULL THEN
    RAISE EXCEPTION
      'no class terms in force for class % on % — refusing to price this lesson',
      v_class, v_date;
  END IF;

  IF v_kind <> 'shadow' AND p_coach_id = v_terms THEN
    SELECT o.flat_amount INTO v_flat
      FROM class_rate_overrides o
     WHERE o.class_id = v_class AND o.effective_from <= v_date
     ORDER BY o.effective_from DESC
     LIMIT 1;

    IF v_flat IS NOT NULL THEN
      RETURN QUERY SELECT v_flat, 'flat'::TEXT, v_mins;
      RETURN;
    END IF;
  END IF;

  SELECT r.amount, r.unit_minutes INTO v_amt, v_unit
    FROM coach_rate_on(
           p_coach_id,
           v_date,
           CASE WHEN v_kind = 'shadow' THEN 'shadow' ELSE 'main' END::coach_rate_role
         ) r;

  IF v_amt IS NULL AND v_kind = 'shadow' THEN
    RAISE EXCEPTION
      'coach % has no shadow rate in force on % — refusing to price this '
      'lesson rather than pay the wrong rate', p_coach_id, v_date;
  END IF;

  IF v_amt IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY SELECT ROUND(v_amt * (v_mins::NUMERIC / v_unit), 2), 'duration'::TEXT, v_mins;
END;
$function$;

CREATE OR REPLACE FUNCTION public.session_pays_coach(p_session_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_override BOOLEAN;
  v_tenant   UUID;
  v_rain     BOOLEAN;
  v_attended INT;
  v_rows     INT;
  v_coach_x  INT;
BEGIN
  SELECT COUNT(*) INTO v_rows FROM attendance WHERE lesson_session_id = p_session_id;
  IF v_rows = 0 THEN
    RETURN FALSE;
  END IF;

  SELECT COUNT(*) INTO v_coach_x
    FROM attendance
   WHERE lesson_session_id = p_session_id AND status = 'cancelled_coach';
  IF v_coach_x = v_rows THEN
    RETURN FALSE;
  END IF;

  SELECT pays_coach INTO v_override
    FROM session_pay_overrides WHERE lesson_session_id = p_session_id;
  IF v_override IS NOT NULL THEN
    RETURN v_override;
  END IF;

  SELECT COUNT(*) INTO v_attended
    FROM attendance
   WHERE lesson_session_id = p_session_id
     AND status IN ('present', 'trial_paid', 'trial_free');
  IF v_attended > 0 THEN
    RETURN TRUE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM attendance
     WHERE lesson_session_id = p_session_id AND status = 'cancelled_rain'
  ) THEN
    v_tenant := session_tenant(p_session_id);
    SELECT rain_pays_coach INTO v_rain FROM tenants WHERE id = v_tenant;
    RETURN COALESCE(v_rain, FALSE);
  END IF;

  RETURN FALSE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.session_shadow_coaches(p_class_id uuid, p_session_date date)
 RETURNS TABLE(coach_id uuid, full_name text, absent boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session UUID;
  v_may     BOOLEAN;
BEGIN
  SELECT ls.id INTO v_session
    FROM lesson_sessions ls
   WHERE ls.class_id = p_class_id AND ls.session_date = p_session_date;

  IF v_session IS NOT NULL THEN
    v_may := coach_is_main_on_session(v_session);
  ELSE
    v_may := EXISTS (
      SELECT 1 FROM classes c
       WHERE c.id = p_class_id AND c.coach_id = current_coach_id()
    );
  END IF;

  IF NOT v_may THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT s.coach_id,
         p.full_name,
         v_session IS NOT NULL AND EXISTS (
           SELECT 1 FROM session_coach_absences a
            WHERE a.lesson_session_id = v_session
              AND a.coach_id = s.coach_id
         ) AS absent
    FROM class_shadow_coaches s
    JOIN coaches  c ON c.id = s.coach_id
    JOIN profiles p ON p.id = c.profile_id
   WHERE s.class_id = p_class_id
     AND s.effective_from <= p_session_date
     AND (s.effective_to IS NULL OR s.effective_to >= p_session_date)
   ORDER BY p.full_name;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_enrolment_start(p_student_id uuid, p_class_id uuid, p_starts_on date, p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor      UUID := auth.uid();
  v_tenant     UUID;
  v_class      TEXT;
  v_day        TEXT;
  v_stu_tenant UUID;
  v_child      TEXT;
  v_start      DATE := COALESCE(p_starts_on, today_sg());
  v_row        student_class_enrolments%ROWTYPE;
  v_old_start  DATE;
  v_prev_end   DATE;
  v_marked     DATE;
  v_dropped    DATE[] := '{}';
  v_old        JSONB;
  v_new        JSONB;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF p_mode IS NULL OR p_mode NOT IN ('add', 'change') THEN
    RAISE EXCEPTION 'mode must be add or change';
  END IF;

  SELECT c.tenant_id, c.title, c.day_of_week::text
    INTO v_tenant, v_class, v_day
    FROM classes c
   WHERE c.id = p_class_id;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  IF NOT (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to change this child''s classes';
  END IF;

  SELECT s.tenant_id, s.full_name INTO v_stu_tenant, v_child
    FROM students s WHERE s.id = p_student_id;
  IF v_stu_tenant IS NULL THEN
    RAISE EXCEPTION 'student not found';
  END IF;
  IF v_stu_tenant <> v_tenant THEN
    RAISE EXCEPTION 'that child belongs to a different business';
  END IF;

  SELECT * INTO v_row
    FROM student_class_enrolments e
   WHERE e.student_id = p_student_id
     AND e.class_id   = p_class_id
     AND e.is_active
     FOR UPDATE;

  SELECT max((e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date)
    INTO v_prev_end
    FROM student_class_enrolments e
   WHERE e.student_id = p_student_id
     AND e.class_id   = p_class_id
     AND NOT e.is_active
     AND e.unenrolled_at IS NOT NULL;
  IF v_prev_end IS NOT NULL AND v_start < v_prev_end THEN
    RAISE EXCEPTION '% was last in % until % — the new start can''t be earlier than that.',
      v_child, v_class, sg_date_label(v_prev_end, 'FMDD Mon YYYY')
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_mode = 'add' THEN
    IF v_row.id IS NOT NULL THEN
      RAISE EXCEPTION '% is already in % (since %). To change when they started, use Change on the class roster.',
        v_child, v_class,
        sg_date_label((v_row.enrolled_at AT TIME ZONE 'Asia/Singapore')::date, 'FMDD Mon YYYY')
        USING ERRCODE = 'unique_violation';
    END IF;

    INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at)
    VALUES (p_student_id, p_class_id, enrolment_start_at(v_tenant, p_starts_on))
    RETURNING * INTO v_row;

    UPDATE students
       SET assignment_status = 'assigned', updated_at = NOW() -- clock: stamp
     WHERE id = p_student_id
       AND assignment_status <> 'assigned';

    v_new := to_jsonb(v_row);
    INSERT INTO audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
    VALUES (v_actor, 'enrolment_added', 'Student', p_student_id, NULL, v_new);

  ELSE
    IF v_row.id IS NULL THEN
      RAISE EXCEPTION '% is not in %.', v_child, v_class;
    END IF;

    v_old_start := (v_row.enrolled_at AT TIME ZONE 'Asia/Singapore')::date;
    v_old := to_jsonb(v_row);

    IF v_start > v_old_start THEN
      SELECT min(ls.session_date) INTO v_marked
        FROM attendance a
        JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
       WHERE a.student_id = p_student_id
         AND ls.class_id = p_class_id
         AND ls.session_date >= v_old_start
         AND ls.session_date <  v_start;
      IF v_marked IS NOT NULL THEN
        RAISE EXCEPTION '% already has a mark on % — the start can''t move past a marked lesson.',
          v_child, sg_date_label(v_marked, 'FMDD Mon YYYY')
          USING ERRCODE = 'check_violation';
      END IF;

      SELECT COALESCE(array_agg(d ORDER BY d), '{}') INTO v_dropped
        FROM (
          SELECT g::date AS d
            FROM generate_series(v_old_start, v_start - 1, INTERVAL '1 day') g
           WHERE (ARRAY['sunday','monday','tuesday','wednesday','thursday',
                        'friday','saturday'])[EXTRACT(DOW FROM g)::int + 1] = v_day
          UNION
          SELECT ls.session_date
            FROM lesson_sessions ls
           WHERE ls.class_id = p_class_id
             AND ls.session_date >= v_old_start
             AND ls.session_date <  v_start
        ) x
       WHERE NOT EXISTS (
         SELECT 1 FROM lesson_sessions ls
          WHERE ls.class_id = p_class_id
            AND ls.session_date = x.d
            AND ls.cancelled_at IS NOT NULL
       );
    END IF;

    UPDATE student_class_enrolments
       SET enrolled_at = enrolment_start_at(v_tenant, p_starts_on)
     WHERE id = v_row.id
    RETURNING * INTO v_row;

    v_new := to_jsonb(v_row) || jsonb_build_object('dropped_dates', to_jsonb(v_dropped));
    INSERT INTO audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
    VALUES (v_actor, 'enrolment_start_changed', 'Student', p_student_id, v_old, v_new);
  END IF;

  RETURN jsonb_build_object(
    'enrolment_id',    v_row.id,
    'starts_on',       (v_row.enrolled_at AT TIME ZONE 'Asia/Singapore')::date,
    'in_sealed_month', EXISTS (
      SELECT 1 FROM billing_periods bp
       WHERE bp.tenant_id = v_tenant
         AND bp.billing_month >= to_char(v_start, 'YYYY-MM')
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_parent_contact(p_parent_id uuid, p_full_name text, p_phone text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor  UUID := auth.uid();
  v_tenant UUID := current_tenant_id();
  v_prof   profiles%ROWTYPE;
  v_name   TEXT := btrim(COALESCE(p_full_name, ''));
  v_phone  TEXT := NULLIF(btrim(COALESCE(p_phone, '')), '');
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF v_tenant IS NULL OR NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only a business''s admin may correct a parent''s details';
  END IF;

  SELECT pr.* INTO v_prof FROM parents p JOIN profiles pr ON pr.id = p.profile_id WHERE p.id = p_parent_id;
  IF v_prof.id IS NULL THEN
    RAISE EXCEPTION 'parent not found';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM parent_tenants WHERE parent_id = p_parent_id AND tenant_id = v_tenant)
     AND NOT EXISTS (SELECT 1 FROM parent_students ps JOIN students s ON s.id = ps.student_id
                      WHERE ps.parent_id = p_parent_id AND s.tenant_id = v_tenant) THEN
    RAISE EXCEPTION 'this parent is not a family of your business';
  END IF;

  IF v_prof.role <> 'parent' THEN
    RAISE EXCEPTION 'only a parent''s details can be corrected here';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'a name is required' USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (SELECT 1 FROM student_claims WHERE parent_id = p_parent_id AND tenant_id = v_tenant
                AND status = 'pending') THEN
    RAISE EXCEPTION 'This parent has a claim waiting in Parent Requests. Approve or decline it first.';
  END IF;

  IF v_name = btrim(v_prof.full_name) AND v_phone IS NOT DISTINCT FROM v_prof.phone THEN
    RETURN;
  END IF;

  UPDATE profiles SET full_name = v_name, phone = v_phone, updated_at = app_now() WHERE id = v_prof.id;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, old_value, new_value)
  VALUES (
    v_tenant, v_actor, 'parent_contact_corrected', 'ParentTenant', p_parent_id,
    jsonb_build_object('full_name', v_prof.full_name, 'phone', v_prof.phone),
    jsonb_build_object('full_name', v_name, 'phone', v_phone)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_parent_tenant_active(p_parent_id uuid, p_tenant_id uuid, p_active boolean, p_student_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor UUID := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF NOT (is_platform_admin() OR has_admin_area(p_tenant_id, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to change this family';
  END IF;

  IF p_student_ids IS NOT NULL AND array_length(p_student_ids, 1) IS NOT NULL THEN
    PERFORM set_students_active(p_student_ids, p_active);
  END IF;

  UPDATE parent_tenants
     SET is_active      = p_active,
         inactivated_at = CASE WHEN p_active THEN NULL ELSE NOW() END -- clock: stamp
   WHERE parent_id = p_parent_id AND tenant_id = p_tenant_id
     AND is_active IS DISTINCT FROM p_active;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value, tenant_id)
  VALUES (v_actor,
          CASE WHEN p_active THEN 'family_reactivated' ELSE 'family_set_inactive' END,
          'ParentTenant', p_parent_id,
          jsonb_build_object('tenant_id', p_tenant_id),
          jsonb_build_object('is_active', p_active, 'students', p_student_ids),
          p_tenant_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_student_date_of_birth(p_student_id uuid, p_dob date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor UUID := auth.uid();
  v_row   students%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_row FROM students WHERE id = p_student_id;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'child not found';
  END IF;

  IF NOT has_admin_area(v_row.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may change a child''s date of birth';
  END IF;

  IF p_dob IS NOT NULL AND p_dob > app_today() THEN
    RAISE EXCEPTION 'a date of birth cannot be in the future' USING ERRCODE = 'check_violation';
  END IF;

  IF p_dob IS NOT DISTINCT FROM v_row.date_of_birth THEN
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM student_claims WHERE student_id = p_student_id AND status = 'pending') THEN
    RAISE EXCEPTION 'A parent is claiming this child in Parent Requests. Approve or decline it first.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM students s
     WHERE s.tenant_id = v_row.tenant_id AND s.id <> p_student_id AND s.is_active
       AND lower(btrim(s.full_name)) = lower(btrim(v_row.full_name))
       AND s.date_of_birth IS NOT DISTINCT FROM p_dob
  ) THEN
    RAISE EXCEPTION 'Another child called % with that date of birth is already registered with this business.',
      v_row.full_name USING ERRCODE = 'unique_violation';
  END IF;

  BEGIN
    UPDATE students SET date_of_birth = p_dob WHERE id = p_student_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Another child called % with that date of birth is already registered with this business.',
      v_row.full_name USING ERRCODE = 'unique_violation';
  END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_student_gender(p_student_id uuid, p_gender gender_type)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor UUID := auth.uid();
  v_row   students%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_row FROM students WHERE id = p_student_id;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'child not found';
  END IF;

  IF NOT has_admin_area(v_row.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may set a child''s gender';
  END IF;

  IF p_gender IS NULL THEN
    RAISE EXCEPTION 'a gender is required' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE students SET gender = p_gender WHERE id = p_student_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_students_active(p_student_ids uuid[], p_active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor  UUID := auth.uid();
  v_sid    UUID;
  v_tenant UUID;
  v_old    JSONB;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF p_student_ids IS NULL OR array_length(p_student_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'no students given';
  END IF;

  FOREACH v_sid IN ARRAY p_student_ids LOOP
    SELECT tenant_id INTO v_tenant FROM students WHERE id = v_sid;
    IF v_tenant IS NULL THEN
      RAISE EXCEPTION 'student % not found', v_sid;
    END IF;

    IF NOT (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'edit')
            OR coach_serves_student(v_sid)) THEN
      RAISE EXCEPTION 'not permitted to change this student';
    END IF;

    SELECT to_jsonb(s) INTO v_old FROM students s WHERE s.id = v_sid;

    IF NOT p_active THEN
      UPDATE student_class_enrolments
         SET is_active = FALSE, unenrolled_at = app_now()
       WHERE student_id = v_sid AND is_active;
    END IF;

    UPDATE students
       SET is_active      = p_active,
           inactivated_at = CASE WHEN p_active THEN NULL ELSE NOW() END, -- clock: stamp
           assignment_status = CASE WHEN p_active THEN assignment_status
                                    ELSE 'unassigned'::assignment_status END,
           updated_at     = NOW() -- clock: stamp
     WHERE id = v_sid;

    INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                           old_value, new_value, tenant_id)
    VALUES (v_actor,
            CASE WHEN p_active THEN 'student_reactivated' ELSE 'student_set_inactive' END,
            'Student', v_sid, v_old,
            (SELECT to_jsonb(s) FROM students s WHERE s.id = v_sid), v_tenant);

    UPDATE parent_tenants pt
       SET is_active      = p_active,
           inactivated_at = CASE WHEN p_active THEN NULL ELSE NOW() END -- clock: stamp
      FROM parent_students ps
     WHERE ps.student_id = v_sid
       AND pt.parent_id  = ps.parent_id
       AND pt.tenant_id  = v_tenant
       AND pt.is_active IS DISTINCT FROM p_active
       AND (
         p_active
         OR NOT EXISTS (
           SELECT 1 FROM students s2
             JOIN parent_students ps2 ON ps2.student_id = s2.id
            WHERE ps2.parent_id = ps.parent_id
              AND s2.tenant_id  = v_tenant
              AND s2.is_active
         )
       );
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.tenant_unmarked_lesson_count(p_tenant uuid)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF NOT (is_platform_admin() OR (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'view'))) THEN
    RAISE EXCEPTION 'Not authorized to read the unmarked-lesson count for this business.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  WITH win AS (
    SELECT markable_floor(p_tenant)                    AS floor_date,
           today_sg()                                  AS today_date,
           (app_now() AT TIME ZONE 'Asia/Singapore')::time AS now_time
  ),
  cls AS (
    SELECT c.id, c.day_of_week, c.end_time,
           CASE WHEN c.deactivated_at IS NOT NULL
                THEN (c.deactivated_at AT TIME ZONE 'Asia/Singapore')::date
           END AS cutoff,
           (CASE c.day_of_week
              WHEN 'sunday' THEN 0 WHEN 'monday' THEN 1 WHEN 'tuesday' THEN 2
              WHEN 'wednesday' THEN 3 WHEN 'thursday' THEN 4 WHEN 'friday' THEN 5
              WHEN 'saturday' THEN 6 END) AS dow
      FROM classes c
     WHERE c.tenant_id = p_tenant
  ),
  pattern AS (
    SELECT cl.id AS class_id, d::date AS session_date
      FROM cls cl, win w,
           generate_series(
             w.floor_date + (((cl.dow - EXTRACT(DOW FROM w.floor_date)::int) + 7) % 7) * INTERVAL '1 day',
             w.today_date,
             INTERVAL '7 days'
           ) AS d
  ),
  sess AS (
    SELECT ls.class_id, ls.session_date
      FROM lesson_sessions ls
      JOIN cls cl ON cl.id = ls.class_id
      CROSS JOIN win w
     WHERE ls.session_date BETWEEN w.floor_date AND w.today_date
  ),
  candidate AS (
    SELECT p.class_id, p.session_date
      FROM pattern p
      JOIN cls cl ON cl.id = p.class_id
     WHERE cl.cutoff IS NULL
        OR p.session_date < cl.cutoff
        OR EXISTS (SELECT 1 FROM sess s WHERE s.class_id = p.class_id AND s.session_date = p.session_date)
    UNION
    SELECT s.class_id, s.session_date FROM sess s
  ),
  expected AS (
    SELECT cd.class_id, cd.session_date, e.student_id
      FROM candidate cd
      JOIN student_class_enrolments e
        ON e.class_id = cd.class_id
       AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date <= cd.session_date
       AND (e.unenrolled_at IS NULL
            OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= cd.session_date)
     WHERE NOT EXISTS (
       SELECT 1 FROM lesson_sessions ls
        WHERE ls.class_id = cd.class_id
          AND ls.session_date = cd.session_date
          AND ls.cancelled_at IS NOT NULL
     )
    UNION
    SELECT cd.class_id, cd.session_date, tb.student_id
      FROM candidate cd
      JOIN trial_bookings tb ON tb.class_id = cd.class_id AND tb.session_date = cd.session_date AND tb.cancelled_at IS NULL
    UNION
    SELECT cd.class_id, cd.session_date, mb.student_id
      FROM candidate cd
      JOIN makeup_bookings mb ON mb.class_id = cd.class_id AND mb.session_date = cd.session_date AND mb.cancelled_at IS NULL
  ),
  agg AS (
    SELECT x.class_id, x.session_date,
           count(*) AS expected_ct,
           count(*) FILTER (WHERE EXISTS (
             SELECT 1 FROM lesson_sessions ls
              JOIN attendance a ON a.lesson_session_id = ls.id AND a.student_id = x.student_id
             WHERE ls.class_id = x.class_id AND ls.session_date = x.session_date
           )) AS marked_ct
      FROM expected x
     GROUP BY x.class_id, x.session_date
  )
  SELECT count(*)::int INTO v_count
    FROM agg a
    JOIN cls cl ON cl.id = a.class_id
    CROSS JOIN win w
   WHERE a.expected_ct > 0
     AND a.marked_ct < a.expected_ct
     AND (
       a.marked_ct > 0
       OR a.session_date < w.today_date
       OR (a.session_date = w.today_date AND cl.end_time <= w.now_time)
     );

  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.unlink_parent_from_student(p_parent_id uuid, p_student_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor   UUID := auth.uid();
  v_student students%ROWTYPE;
  v_claim   UUID;
  v_billed  TEXT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_student FROM students WHERE id = p_student_id;
  IF v_student.id IS NULL THEN
    RAISE EXCEPTION 'child not found';
  END IF;

  IF NOT has_admin_area(v_student.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may unlink a parent';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM parent_students WHERE parent_id = p_parent_id AND student_id = p_student_id) THEN
    RAISE EXCEPTION 'this parent is not linked to this child';
  END IF;

  SELECT i.billing_month INTO v_billed
    FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
   WHERE ii.student_id = p_student_id AND i.parent_id = p_parent_id
   LIMIT 1;
  IF v_billed IS NULL THEN
    SELECT pp.reference_number INTO v_billed
      FROM package_applications pa JOIN parent_packages pp ON pp.id = pa.parent_package_id
     WHERE pa.student_id = p_student_id AND pp.parent_id = p_parent_id AND pa.reversed_at IS NULL
     LIMIT 1;
  END IF;
  IF v_billed IS NOT NULL THEN
    RAISE EXCEPTION
      'This link cannot be removed: % has already been billed to this parent (%). Issue a credit note instead.',
      v_student.full_name, v_billed;
  END IF;

  SELECT id INTO v_claim FROM student_claims
   WHERE parent_id = p_parent_id AND student_id = p_student_id AND status = 'approved'
   ORDER BY decided_at DESC NULLS LAST LIMIT 1;
  IF v_claim IS NOT NULL THEN
    PERFORM undo_student_claim(v_claim);
    RETURN;
  END IF;

  DELETE FROM parent_students WHERE parent_id = p_parent_id AND student_id = p_student_id;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, old_value)
  VALUES (v_student.tenant_id, v_actor, 'parent_unlinked', 'Student', p_student_id,
          jsonb_build_object('parent_id', p_parent_id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.unmark_day_holiday(p_tenant uuid, p_date date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to un-void a day for this business.'
      USING ERRCODE = 'insufficient_privilege';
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
  SELECT count(*) INTO v_count FROM del;

  DELETE FROM lesson_sessions ls
  USING classes c
  WHERE ls.class_id = c.id
    AND c.tenant_id = p_tenant
    AND ls.session_date = p_date
    AND ls.off_schedule_reason IS NULL
    AND ls.cancelled_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id = ls.id);

  RETURN v_count;
END;
$function$;
