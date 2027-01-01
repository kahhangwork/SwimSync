ALTER TABLE public.tenants ADD COLUMN paynow_qr_url text;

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
