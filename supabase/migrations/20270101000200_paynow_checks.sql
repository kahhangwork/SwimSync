ALTER TABLE public.tenants
  ADD CONSTRAINT tenants_paynow_uen_format CHECK (paynow_uen ~ '^([0-9]{8}[A-Z]|(18|19|20)[0-9]{7}[A-Z]|[TSR][0-9]{2}[A-Z]{2}[0-9]{4}[A-Z])([A-Za-z0-9]{3})?$'),
  ADD CONSTRAINT tenants_paynow_mobile_format CHECK (paynow_mobile ~ '^[0-9]{8}$');

CREATE TABLE public.paynow_checks (
  tenant_id  uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  kind       text NOT NULL,
  value      text NOT NULL,
  saved_at   timestamptz NOT NULL DEFAULT now(), -- clock: stamp
  PRIMARY KEY (tenant_id, kind),
  CONSTRAINT paynow_checks_format CHECK (
    (kind = 'uen' AND value ~ '^([0-9]{8}[A-Z]|(18|19|20)[0-9]{7}[A-Z]|[TSR][0-9]{2}[A-Z]{2}[0-9]{4}[A-Z])([A-Za-z0-9]{3})?$')
    OR (kind = 'mobile' AND value ~ '^[0-9]{8}$')
  )
);
ALTER TABLE public.paynow_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY paynow_checks_select ON public.paynow_checks
  FOR SELECT TO authenticated USING (has_admin_area(tenant_id, 'billing', 'view'));
REVOKE ALL ON TABLE public.paynow_checks FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.paynow_checks TO authenticated;
COMMENT ON TABLE public.paynow_checks IS
  'A PayNow number saved but not yet confirmed by scanning its test QR. Bills never read it. Only confirm_paynow_number() moves one to tenants.';

CREATE FUNCTION public.save_paynow_number(p_tenant uuid, p_kind text, p_value text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_value text := regexp_replace(coalesce(p_value, ''), '\s', '', 'g');
  v_in_use text;
BEGIN
  IF has_admin_area(p_tenant, 'billing', 'edit') IS NOT TRUE THEN
    RAISE EXCEPTION 'your role cannot change PayNow numbers' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_kind = 'mobile' THEN
    v_value := regexp_replace(v_value, '^(\+65|0065|65(?=[0-9]{8}$))', '');
  ELSIF p_kind = 'uen' THEN
    v_value := CASE WHEN v_value ~ '^[0-9]{8}[A-Za-z]'
      THEN upper(left(v_value, 9)) || substr(v_value, 10)
      ELSE upper(left(v_value, 10)) || substr(v_value, 11) END;
  ELSE
    RAISE EXCEPTION 'unknown PayNow number type' USING ERRCODE = 'check_violation';
  END IF;

  SELECT CASE p_kind WHEN 'uen' THEN paynow_uen ELSE paynow_mobile END INTO v_in_use
    FROM tenants WHERE id = p_tenant FOR UPDATE;
  IF v_value = v_in_use THEN
    RAISE EXCEPTION 'This number is already in use.' USING ERRCODE = 'unique_violation';
  END IF;

  INSERT INTO paynow_checks (tenant_id, kind, value) VALUES (p_tenant, p_kind, v_value)
  ON CONFLICT (tenant_id, kind) DO UPDATE SET value = EXCLUDED.value, saved_at = EXCLUDED.saved_at;
  RETURN v_value;
EXCEPTION WHEN check_violation THEN
  IF p_kind = 'mobile' THEN
    RAISE EXCEPTION 'A PayNow mobile number has 8 digits.' USING ERRCODE = 'check_violation';
  ELSIF p_kind = 'uen' THEN
    RAISE EXCEPTION 'That isn''t a UEN. Check it against your ACRA or bank papers.' USING ERRCODE = 'check_violation';
  END IF;
  RAISE;
END;
$function$;

CREATE FUNCTION public.confirm_paynow_number(p_tenant uuid, p_kind text, p_value text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_old text;
BEGIN
  IF has_admin_area(p_tenant, 'billing', 'edit') IS NOT TRUE THEN
    RAISE EXCEPTION 'your role cannot change PayNow numbers' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT CASE p_kind WHEN 'uen' THEN paynow_uen ELSE paynow_mobile END INTO v_old
    FROM tenants WHERE id = p_tenant FOR UPDATE;
  DELETE FROM paynow_checks WHERE tenant_id = p_tenant AND kind = p_kind AND value = p_value;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This number has changed since you tested it. Reload this page and test the new one.'
      USING ERRCODE = 'no_data_found';
  END IF;

  UPDATE tenants
     SET paynow_uen = CASE p_kind WHEN 'uen' THEN p_value ELSE paynow_uen END,
         paynow_mobile = CASE p_kind WHEN 'mobile' THEN p_value ELSE paynow_mobile END
   WHERE id = p_tenant;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, old_value, new_value)
  VALUES (p_tenant, auth.uid(), 'paynow_confirmed', 'Tenant', p_tenant,
          jsonb_build_object('kind', p_kind, 'value', v_old),
          jsonb_build_object('kind', p_kind, 'value', p_value));
END;
$function$;

CREATE FUNCTION public.discard_paynow_number(p_tenant uuid, p_kind text, p_value text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF has_admin_area(p_tenant, 'billing', 'edit') IS NOT TRUE THEN
    RAISE EXCEPTION 'your role cannot change PayNow numbers' USING ERRCODE = 'insufficient_privilege';
  END IF;
  DELETE FROM paynow_checks WHERE tenant_id = p_tenant AND kind = p_kind AND value = p_value;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This number has changed since this page loaded, so nothing was discarded.'
      USING ERRCODE = 'no_data_found';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.save_paynow_number(uuid, text, text) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.confirm_paynow_number(uuid, text, text) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.discard_paynow_number(uuid, text, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.save_paynow_number(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_paynow_number(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.discard_paynow_number(uuid, text, text) TO authenticated;

ALTER POLICY audit_log_select ON public.audit_log USING ((is_platform_admin() OR (has_admin_area(tenant_id, 'operations'::admin_area, 'view'::admin_level) AND ((action <> ALL (ARRAY['payment_tag_changed'::text, 'payment_tag_failed'::text])) OR has_admin_area(tenant_id, 'billing'::admin_area, 'view'::admin_level) OR has_admin_area(tenant_id, 'packages'::admin_area, 'view'::admin_level)) AND ((action <> ALL (ARRAY['rain_pay_changed'::text, 'coach_presence_answered'::text])) OR has_admin_area(tenant_id, 'wages'::admin_area, 'view'::admin_level)) AND ((action <> ALL (ARRAY['credit_note_voided'::text, 'parent_debit_written_off'::text, 'paynow_confirmed'::text])) OR has_admin_area(tenant_id, 'billing'::admin_area, 'view'::admin_level)) AND ((action <> ALL (ARRAY['package_refund'::text, 'package_refund_reversed'::text, 'package_carried_over'::text])) OR has_admin_area(tenant_id, 'billing'::admin_area, 'view'::admin_level) OR has_admin_area(tenant_id, 'packages'::admin_area, 'view'::admin_level)) AND ((NOT admin_tables.holds_class_price(old_value, new_value)) OR has_admin_area(tenant_id, 'pricing'::admin_area, 'view'::admin_level)))));

CREATE OR REPLACE FUNCTION public.guard_tenant_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_map CONSTANT JSONB := '{
    "display_name":"profile","slug":"profile","logo_url":"profile","join_code":"profile",
    "setup_not_used":"profile","contact_phone":"profile",
    "paynow_qr_url":"billing","paynow_uen":"billing","paynow_mobile":"billing",
    "auto_invoice_enabled":"billing","invoice_run_day":"billing","invoice_payment_days":"billing",
    "rain_pays_coach":"wages","wage_run_day":"wages",
    "low_package_lessons":"packages","package_expiry_warning_days":"packages",
    "default_package_product_id":"packages","holiday_extension_days":"packages",
    "referral_enabled":"packages","referral_discount_type":"packages",
    "referral_discount_value":"packages","referral_reward_expiry_days":"packages",
    "referral_invoice_enabled":"billing,packages","referral_invoice_discount_type":"billing,packages",
    "referral_invoice_discount_value":"billing,packages",
    "updated_at":"any",
    "id":"nobody","created_at":"nobody","owner_profile_id":"nobody","suspended_at":"nobody",
    "credit_note_counter":"nobody","invoice_counter":"nobody","package_counter":"nobody",
    "progress_update_every":"nobody","progress_update_unit":"nobody"
  }';
  v_old  JSONB := to_jsonb(OLD);
  v_new  JSONB := to_jsonb(NEW);
  v_col  TEXT;
  v_area TEXT;
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN NEW;
  END IF;
  FOR v_col IN SELECT k FROM jsonb_object_keys(v_new) k WHERE v_new->k IS DISTINCT FROM v_old->k LOOP
    v_area := v_map->>v_col;
    IF v_area IS NULL THEN
      RAISE EXCEPTION 'tenants.% is not mapped to an area — add it to guard_tenant_columns() before a client may change it', v_col
        USING ERRCODE = 'insufficient_privilege';
    ELSIF v_area = 'any' THEN
      CONTINUE;
    ELSIF v_area = 'nobody' THEN
      RAISE EXCEPTION 'tenants.% cannot be changed directly', v_col USING ERRCODE = 'insufficient_privilege';
    ELSIF v_col IN ('paynow_uen', 'paynow_mobile') AND v_new->>v_col IS NOT NULL
          AND (is_platform_admin() OR has_admin_area(NEW.id, 'billing', 'edit')) THEN
      RAISE EXCEPTION 'PayNow numbers are now checked before use. Reload this page to change one.'
        USING ERRCODE = 'insufficient_privilege';
    ELSIF NOT is_platform_admin()
          AND EXISTS (SELECT 1 FROM unnest(string_to_array(v_area, ',')) need WHERE NOT has_admin_area(NEW.id, need::admin_area, 'edit')) THEN
      RAISE EXCEPTION 'your role cannot change % settings (tenants.%)', replace(v_area, ',', ' and '), v_col
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$function$;
