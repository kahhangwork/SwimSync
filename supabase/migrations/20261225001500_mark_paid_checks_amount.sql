DROP FUNCTION public.mark_payout_paid(uuid);
CREATE FUNCTION public.mark_payout_paid(p_payout_id uuid, p_expected numeric DEFAULT NULL)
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

  UPDATE coach_payouts
     SET status = 'paid', paid_at = NOW(), paid_marked_by = auth.uid() -- clock: stamp
   WHERE id = p_payout_id;
END;
$function$
;
REVOKE ALL ON FUNCTION public.mark_payout_paid(uuid, numeric) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.mark_payout_paid(uuid, numeric) TO authenticated;
