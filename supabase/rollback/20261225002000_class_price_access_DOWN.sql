CREATE OR REPLACE FUNCTION public.guard_parent_offboard_balance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_debit NUMERIC(10, 2);
BEGIN
  SELECT debit_balance INTO v_debit
    FROM parent_tenant_balances
   WHERE parent_id = NEW.parent_id AND tenant_id = NEW.tenant_id
   FOR UPDATE;

  IF COALESCE(v_debit, 0) > 0 THEN
    RAISE EXCEPTION
      'this family has an unbilled charge of % owing; write it off or settle it before offboarding',
      v_debit USING ERRCODE = 'OFB01';
  END IF;

  RETURN NEW;
END;
$function$;

ALTER POLICY parent_tenant_balances_select ON public.parent_tenant_balances USING (
  is_platform_admin()
  OR (parent_id = current_parent_id() AND NOT tenant_suspended(tenant_id))
  OR tenant_id = current_tenant_id());

GRANT EXECUTE ON FUNCTION public.set_class_terms(uuid, text, day_of_week, time, time, text, numeric, uuid, date, boolean, text, uuid) TO authenticated;

ALTER POLICY audit_log_select ON public.audit_log USING (
  is_platform_admin()
  OR (has_admin_area(tenant_id, 'operations', 'view')
      AND (action <> ALL (ARRAY['payment_tag_changed', 'payment_tag_failed'])
           OR has_admin_area(tenant_id, 'billing', 'view')
           OR has_admin_area(tenant_id, 'packages', 'view'))
      AND (action <> 'rain_pay_changed' OR has_admin_area(tenant_id, 'wages', 'view'))));

GRANT INSERT, UPDATE, DELETE ON public.class_rates TO authenticated;
CREATE POLICY class_rates_coach_select ON public.class_rates FOR SELECT TO authenticated USING (paid_coach_id = current_coach_id());
CREATE POLICY class_rates_admin ON public.class_rates TO authenticated
  USING (is_platform_admin() OR has_admin_area(class_tenant(class_id), 'pricing', 'edit'))
  WITH CHECK (is_platform_admin() OR has_admin_area(class_tenant(class_id), 'pricing', 'edit'));

REVOKE SELECT, UPDATE ON public.classes FROM authenticated;
GRANT SELECT, UPDATE ON public.classes TO authenticated;
