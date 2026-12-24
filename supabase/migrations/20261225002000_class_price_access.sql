DO $$
DECLARE
  open_columns text := (SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) FROM pg_attribute
                         WHERE attrelid = 'public.classes'::regclass AND attnum > 0 AND NOT attisdropped
                           AND attname <> 'price_per_lesson');
BEGIN
  REVOKE SELECT, UPDATE ON public.classes FROM authenticated;
  EXECUTE format('GRANT SELECT (%1$s), UPDATE (%1$s) ON public.classes TO authenticated', open_columns);
END $$;

DROP POLICY class_rates_admin ON public.class_rates;
DROP POLICY class_rates_coach_select ON public.class_rates;
REVOKE INSERT, UPDATE, DELETE ON public.class_rates FROM authenticated;

ALTER POLICY audit_log_select ON public.audit_log USING (
  is_platform_admin()
  OR (has_admin_area(tenant_id, 'operations', 'view')
      AND (action <> ALL (ARRAY['payment_tag_changed', 'payment_tag_failed'])
           OR has_admin_area(tenant_id, 'billing', 'view')
           OR has_admin_area(tenant_id, 'packages', 'view'))
      AND (action <> 'rain_pay_changed' OR has_admin_area(tenant_id, 'wages', 'view'))
      AND (action <> ALL (ARRAY['credit_note_voided', 'parent_debit_written_off']) OR has_admin_area(tenant_id, 'billing', 'view'))
      AND (NOT admin_tables.holds_class_price(old_value, new_value)
           OR has_admin_area(tenant_id, 'pricing', 'view'))));

REVOKE EXECUTE ON FUNCTION public.set_class_terms(uuid, text, day_of_week, time, time, text, numeric, uuid, date, boolean, text, uuid) FROM authenticated;

ALTER POLICY parent_tenant_balances_select ON public.parent_tenant_balances USING (
  is_platform_admin()
  OR (parent_id = current_parent_id() AND NOT tenant_suspended(tenant_id))
  OR has_admin_area(tenant_id, 'billing', 'view'));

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
      'this family has an unbilled charge%owing; write it off or settle it before offboarding',
      CASE WHEN is_platform_admin() OR has_admin_area(NEW.tenant_id, 'billing', 'view') THEN ' of ' || v_debit || ' ' ELSE ' ' END USING ERRCODE = 'OFB01';
  END IF;

  RETURN NEW;
END;
$function$;
