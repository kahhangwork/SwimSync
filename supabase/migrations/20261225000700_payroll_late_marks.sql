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

  PERFORM pg_advisory_xact_lock(hashtextextended('coach_payroll:' || p_tenant_id::text, 0));
  LOCK TABLE coach_payouts IN ROW EXCLUSIVE MODE;
  PERFORM 1 FROM coach_payouts cp
   WHERE cp.tenant_id = p_tenant_id AND cp.period_month = p_period_month
   ORDER BY cp.id
     FOR UPDATE;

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
           OR (EXISTS (SELECT 1 FROM coach_payouts own
                        WHERE own.tenant_id = p_tenant_id
                          AND own.coach_id = v_coach.id
                          AND own.period_month = to_char(ls.session_date, 'YYYY-MM')
                          AND own.status = 'paid')
               AND coach_attribution_kind(ls.id, v_coach.id) = 'terms')
           OR EXISTS (SELECT 1
                        FROM coach_payout_items late
                        JOIN coach_payouts paid ON paid.id = late.payout_id
                       WHERE paid.tenant_id = p_tenant_id
                         AND paid.coach_id = v_coach.id
                         AND paid.status = 'paid'
                         AND paid.period_month < p_period_month
                         AND late.lesson_session_id = ls.id
                         AND late.is_adjustment)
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

    UPDATE coach_payouts cp
       SET gross_amount = v_gross, generated_at = NOW() -- clock: stamp
     WHERE cp.id = v_payout AND cp.status = 'draft';

    RETURN QUERY SELECT v_coach.id, v_coach.full_name, v_gross, 'draft'::TEXT, v_items;
  END LOOP;
END;
$function$
;
