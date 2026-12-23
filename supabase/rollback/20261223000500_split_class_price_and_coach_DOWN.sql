DROP FUNCTION public.set_class_price(uuid, numeric, date, numeric);
DROP FUNCTION public.set_class_coach(uuid, uuid, date, uuid);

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
