ALTER POLICY audit_log_select ON public.audit_log USING (is_platform_admin() OR (has_admin_area(tenant_id, 'operations', 'view')
  AND (action <> ALL (ARRAY['payment_tag_changed', 'payment_tag_failed']) OR has_admin_area(tenant_id, 'billing', 'view') OR has_admin_area(tenant_id, 'packages', 'view'))
  AND (action <> 'rain_pay_changed' OR has_admin_area(tenant_id, 'wages', 'view'))
  AND (action <> ALL (ARRAY['credit_note_voided', 'parent_debit_written_off']) OR has_admin_area(tenant_id, 'billing', 'view'))
  AND (NOT admin_tables.holds_class_price(old_value, new_value) OR has_admin_area(tenant_id, 'pricing', 'view'))));

CREATE OR REPLACE FUNCTION public.mark_payout_paid(p_payout_id uuid, p_expected numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_status payout_status;
  v_gross  NUMERIC;
BEGIN
  LOCK TABLE coach_payouts IN ROW EXCLUSIVE MODE;
  SELECT tenant_id INTO v_tenant
    FROM coach_payouts WHERE id = p_payout_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'payout not found';
  END IF;
  IF NOT (is_platform_admin() OR has_admin_area(v_tenant, 'wages', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to mark this payout paid';
  END IF;

  SELECT status, gross_amount INTO v_status, v_gross
    FROM coach_payouts WHERE id = p_payout_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This pay was cleared because a class or setting changed. Calculate payroll again.';
  END IF;
  IF v_status = 'paid' THEN
    RETURN;
  END IF;
  IF v_gross <> p_expected THEN
    RAISE EXCEPTION 'The pay was calculated again. Check the new amount.';
  END IF;
  IF v_gross <> (SELECT COALESCE(sum(amount), 0) FROM coach_payout_items WHERE payout_id = p_payout_id) THEN
    RAISE EXCEPTION 'A lesson in this pay was deleted. Calculate payroll again.';
  END IF;

  UPDATE coach_payouts
     SET status = 'paid', paid_at = NOW(), paid_marked_by = auth.uid() -- clock: stamp
   WHERE id = p_payout_id;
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
  v_date     DATE;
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
    SELECT session_date INTO v_date FROM lesson_sessions WHERE id = p_session_id;
    v_rain := private.rain_pays_on(v_tenant, v_date);
    IF v_rain IS NULL THEN
      RAISE EXCEPTION 'no rain pay setting in force for business % on % — refusing to price this lesson', v_tenant, v_date;
    END IF;
    RETURN v_rain;
  END IF;

  RETURN FALSE;
END;
$function$;

DROP FUNCTION public.answer_lesson_presence(uuid,boolean);

DROP FUNCTION public.month_presence_questions(uuid,text);

DROP FUNCTION public.my_presence_questions();

DROP FUNCTION private.main_coach_of(uuid);

DROP FUNCTION private.presence_answer(uuid);

DROP FUNCTION private.presence_asked(uuid);

DROP FUNCTION private.presence_started(uuid);
