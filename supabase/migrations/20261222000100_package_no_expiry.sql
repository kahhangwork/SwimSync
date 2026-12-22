ALTER TABLE public.package_products ADD COLUMN no_expiry boolean NOT NULL DEFAULT false;
ALTER TABLE public.parent_packages ADD COLUMN no_expiry boolean NOT NULL DEFAULT false;

ALTER TABLE public.parent_packages DROP CONSTRAINT parent_packages_check1;
ALTER TABLE public.parent_packages ADD CONSTRAINT parent_packages_active_dates
  CHECK ((NOT no_expiry OR expires_on IS NULL)
         AND (status <> 'active' OR (confirmed_at IS NOT NULL AND start_date IS NOT NULL
              AND no_expiry = (expires_on IS NULL))));

CREATE OR REPLACE FUNCTION public.derive_package_product_validity()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF current_user = 'authenticated' AND NEW.no_expiry THEN
    RAISE EXCEPTION 'A package without an end date cannot be offered yet.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.validity_weeks IS NULL AND NEW.validity_months IS NOT NULL THEN
    NEW.validity_weeks := GREATEST(1, round(NEW.validity_months * 52.0 / 12.0)::int);
  ELSIF NEW.validity_months IS NULL AND NEW.validity_weeks IS NOT NULL THEN
    NEW.validity_months := GREATEST(1, round(NEW.validity_weeks * 12.0 / 52.0)::int);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.pin_package_product_terms()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.lesson_count    IS DISTINCT FROM OLD.lesson_count
     OR NEW.rate_per_lesson IS DISTINCT FROM OLD.rate_per_lesson
     OR NEW.validity_months IS DISTINCT FROM OLD.validity_months
     OR NEW.validity_weeks  IS DISTINCT FROM OLD.validity_weeks
     OR NEW.no_expiry       IS DISTINCT FROM OLD.no_expiry
     OR NEW.category_id     IS DISTINCT FROM OLD.category_id
     OR NEW.tenant_id       IS DISTINCT FROM OLD.tenant_id
  THEN
    RAISE EXCEPTION
      'A package product''s terms cannot be edited. Retire it (is_active = false) and create a new one.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_parent_package_lifecycle()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_product package_products%ROWTYPE;
  v_dated_end DATE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO v_product FROM package_products WHERE id = NEW.product_id;

    IF v_product.id IS NULL THEN
      RAISE EXCEPTION 'Unknown package product.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT v_product.is_active THEN
      RAISE EXCEPTION 'That package is no longer offered.' USING ERRCODE = 'check_violation';
    END IF;

    IF current_user = 'authenticated'
       AND (NEW.carried_over_start IS NOT NULL OR NEW.carried_over_lessons IS NOT NULL) THEN
      RAISE EXCEPTION 'A carried-over package is recorded with Bring in package, not inserted directly.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF current_user = 'authenticated' AND NEW.no_expiry THEN
      RAISE EXCEPTION 'Whether a package has an end date is part of what the business sells, not set on the sale.'
        USING ERRCODE = 'check_violation';
    END IF;

    NEW.tenant_id       := v_product.tenant_id;
    NEW.name            := v_product.name;
    NEW.category_id     := v_product.category_id;
    NEW.lesson_count    := v_product.lesson_count;
    NEW.rate_per_lesson := v_product.rate_per_lesson;
    NEW.validity_months := v_product.validity_months;
    NEW.validity_weeks  := v_product.validity_weeks;
    NEW.no_expiry       := v_product.no_expiry;
    NEW.total_value     := v_product.lesson_count * v_product.rate_per_lesson;
    NEW.value_remaining := NEW.total_value;
    NEW.cancelled_at    := NULL;
    NEW.discount_amount    := 0;
    NEW.amount_payable     := NEW.total_value;
    NEW.referral_reward_id := NULL;
    NEW.holiday_extension_days := 0;
    NEW.cancel_extension_days  := 0;
    NEW.manual_extension_days  := 0;
    NEW.paid_claimed_at := NULL;
    NEW.superseded_by   := NULL;

    IF v_product.single_child THEN
      IF NEW.student_id IS NULL THEN
        RAISE EXCEPTION 'Choose which child this package is for.' USING ERRCODE = 'check_violation';
      END IF;
      PERFORM assert_package_child(NEW.tenant_id, NEW.parent_id, NEW.student_id);
    ELSIF NEW.student_id IS NOT NULL THEN
      RAISE EXCEPTION 'This package is shared — it can''t be tied to one child.' USING ERRCODE = 'check_violation';
    END IF;
    PERFORM assert_package_kind_free(NEW.tenant_id, NEW.parent_id, v_product.single_child);

    IF current_user = 'authenticated' AND NOT (is_platform_admin() OR has_admin_area(NEW.tenant_id, 'packages', 'edit')) THEN
      NEW.status       := 'pending';
      NEW.confirmed_at := NULL;
      NEW.confirmed_by := NULL;
      NEW.start_date   := NULL;
      NEW.expires_on   := NULL;
      NEW.offered_by   := NULL;
      NEW.offered_at   := NULL;
    ELSIF NEW.status = 'active' THEN
      NEW.confirmed_at := CASE WHEN current_user = 'authenticated' THEN app_now() ELSE COALESCE(NEW.confirmed_at, app_now()) END;
      NEW.confirmed_by := COALESCE(NEW.confirmed_by, auth.uid());
      NEW.start_date   := COALESCE(NEW.start_date,
                                   (NEW.confirmed_at AT TIME ZONE 'Asia/Singapore')::date);
      IF NEW.carried_over_start IS NOT NULL THEN
        NEW.start_date      := app_today();
        NEW.value_remaining := NEW.carried_over_lessons * NEW.rate_per_lesson;
        NEW.amount_payable  := 0;
        NEW.discount_amount := 0;
      END IF;
      NEW.expires_on   := CASE WHEN NOT NEW.no_expiry THEN
                            package_effective_end(COALESCE(NEW.carried_over_start, NEW.start_date), NEW.validity_weeks,
                                                 NEW.holiday_extension_days,
                                                 NEW.cancel_extension_days,
                                                 NEW.manual_extension_days) END;
    ELSE
      NEW.status       := 'pending';
      NEW.confirmed_at := NULL;
      NEW.confirmed_by := NULL;
      NEW.expires_on   := NULL;
    END IF;

    RETURN NEW;
  END IF;


  IF NEW.product_id      IS DISTINCT FROM OLD.product_id
     OR NEW.tenant_id       IS DISTINCT FROM OLD.tenant_id
     OR NEW.parent_id       IS DISTINCT FROM OLD.parent_id
     OR NEW.name            IS DISTINCT FROM OLD.name
     OR NEW.category_id     IS DISTINCT FROM OLD.category_id
     OR NEW.lesson_count    IS DISTINCT FROM OLD.lesson_count
     OR NEW.rate_per_lesson IS DISTINCT FROM OLD.rate_per_lesson
     OR NEW.total_value     IS DISTINCT FROM OLD.total_value
     OR NEW.validity_months IS DISTINCT FROM OLD.validity_months
     OR NEW.validity_weeks  IS DISTINCT FROM OLD.validity_weeks
     OR NEW.requested_at    IS DISTINCT FROM OLD.requested_at
     OR NEW.carried_over_start   IS DISTINCT FROM OLD.carried_over_start
     OR NEW.carried_over_lessons IS DISTINCT FROM OLD.carried_over_lessons
  THEN
    RAISE EXCEPTION 'A package''s terms are a record of the sale and cannot be edited.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF (OLD.student_id IS NULL) <> (NEW.student_id IS NULL) THEN
    RAISE EXCEPTION 'Whether a package is shared or for one child is part of the sale and cannot be changed.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.student_id IS DISTINCT FROM OLD.student_id THEN
    IF current_user = 'authenticated' THEN
      RAISE EXCEPTION 'Use Change child to move a package to another child.'
        USING ERRCODE = 'check_violation';
    END IF;
    PERFORM assert_package_child(NEW.tenant_id, NEW.parent_id, NEW.student_id);
  END IF;

  IF NEW.no_expiry IS DISTINCT FROM OLD.no_expiry THEN
    IF current_user = 'authenticated' THEN
      RAISE EXCEPTION 'A package''s end date is removed or restored by the system, not edited directly.'
        USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.status <> 'active' OR NEW.status <> 'active' THEN
      RAISE EXCEPTION 'Only an active package can have its end date removed or restored.'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.holiday_extension_days IS DISTINCT FROM OLD.holiday_extension_days
       OR NEW.cancel_extension_days IS DISTINCT FROM OLD.cancel_extension_days
       OR NEW.manual_extension_days IS DISTINCT FROM OLD.manual_extension_days
       OR NEW.start_date IS DISTINCT FROM OLD.start_date THEN
      RAISE EXCEPTION 'Removing or restoring an end date changes nothing else on the package.'
        USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.no_expiry AND EXISTS (SELECT 1 FROM package_products WHERE id = OLD.product_id AND no_expiry) THEN
      RAISE EXCEPTION 'This package was sold without an end date, so there is none to restore.'
        USING ERRCODE = 'check_violation';
    END IF;
    v_dated_end := package_effective_end(COALESCE(OLD.carried_over_start, OLD.start_date), OLD.validity_weeks,
                                         OLD.holiday_extension_days,
                                         OLD.cancel_extension_days,
                                         OLD.manual_extension_days);
    IF NEW.no_expiry AND OLD.expires_on IS DISTINCT FROM v_dated_end THEN
      RAISE EXCEPTION 'This package''s end date does not match its terms, so it could not be restored later.'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.expires_on := CASE WHEN NOT NEW.no_expiry THEN v_dated_end END;
  ELSIF NEW.no_expiry
     AND (NEW.holiday_extension_days IS DISTINCT FROM OLD.holiday_extension_days
          OR NEW.cancel_extension_days IS DISTINCT FROM OLD.cancel_extension_days
          OR NEW.manual_extension_days IS DISTINCT FROM OLD.manual_extension_days) THEN
    RAISE EXCEPTION 'A package without an end date cannot be extended.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF current_user = 'authenticated'
     AND (NEW.holiday_extension_days IS DISTINCT FROM OLD.holiday_extension_days
          OR NEW.cancel_extension_days IS DISTINCT FROM OLD.cancel_extension_days
          OR NEW.manual_extension_days IS DISTINCT FROM OLD.manual_extension_days)
  THEN
    RAISE EXCEPTION 'Package extension fields are set by the system, not edited directly.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF current_user = 'authenticated'
     AND (NEW.offered_by         IS DISTINCT FROM OLD.offered_by
          OR NEW.offered_at      IS DISTINCT FROM OLD.offered_at
          OR NEW.paid_claimed_at IS DISTINCT FROM OLD.paid_claimed_at
          OR NEW.superseded_by   IS DISTINCT FROM OLD.superseded_by)
  THEN
    RAISE EXCEPTION 'Offer and payment-claim fields are set by the system, not edited directly.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF current_user = 'authenticated'
     AND (NEW.discount_amount    IS DISTINCT FROM OLD.discount_amount
          OR NEW.amount_payable     IS DISTINCT FROM OLD.amount_payable
          OR NEW.referral_reward_id IS DISTINCT FROM OLD.referral_reward_id)
  THEN
    RAISE EXCEPTION 'Referral discount fields are set by the system, not edited directly.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF current_user = 'authenticated'
     AND NEW.start_date IS DISTINCT FROM OLD.start_date
  THEN
    IF NOT (is_platform_admin() OR has_admin_area(OLD.tenant_id, 'packages', 'edit')) THEN
      RAISE EXCEPTION 'Only the business sets a package''s start date.'
        USING ERRCODE = 'check_violation';
    ELSIF OLD.status = 'active' THEN
      RAISE EXCEPTION 'A package''s start date is fixed once active — cancel and re-sell to change it.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW.value_remaining IS DISTINCT FROM OLD.value_remaining
     AND current_user = 'authenticated'
  THEN
    RAISE EXCEPTION 'A package balance is moved by billing, never edited directly.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'pending' AND NEW.status = 'active' THEN
      IF current_user = 'authenticated' AND NOT (is_platform_admin() OR has_admin_area(OLD.tenant_id, 'packages', 'edit')) THEN
        RAISE EXCEPTION 'Only the business can confirm a package purchase.'
          USING ERRCODE = 'check_violation';
      END IF;
      NEW.confirmed_at := CASE WHEN current_user = 'authenticated' THEN app_now() ELSE COALESCE(NULLIF(NEW.confirmed_at, OLD.confirmed_at), app_now()) END;
      NEW.confirmed_by := COALESCE(NEW.confirmed_by, auth.uid());
      NEW.start_date   := COALESCE(NEW.start_date, OLD.start_date,
                                   (NEW.confirmed_at AT TIME ZONE 'Asia/Singapore')::date);
      NEW.expires_on   := CASE WHEN NOT NEW.no_expiry THEN
                            package_effective_end(COALESCE(NEW.carried_over_start, NEW.start_date), NEW.validity_weeks,
                                                 NEW.holiday_extension_days,
                                                 NEW.cancel_extension_days,
                                                 NEW.manual_extension_days) END;
    ELSIF OLD.status = 'pending' AND NEW.status = 'cancelled' THEN
      NEW.cancelled_at := COALESCE(NEW.cancelled_at, NOW());  -- clock: stamp
    ELSIF OLD.status = 'active' AND NEW.status = 'cancelled' THEN
      IF current_user = 'authenticated' AND NOT (is_platform_admin() OR has_admin_area(OLD.tenant_id, 'packages', 'edit')) THEN
        RAISE EXCEPTION 'Only the business can cancel an active package.'
          USING ERRCODE = 'check_violation';
      END IF;
      NEW.cancelled_at := COALESCE(NEW.cancelled_at, NOW());  -- clock: stamp
    ELSE
      RAISE EXCEPTION 'Illegal package status change (% -> %).', OLD.status, NEW.status
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    IF current_user = 'authenticated'
       AND (NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at
            OR NEW.confirmed_by IS DISTINCT FROM OLD.confirmed_by
            OR NEW.expires_on   IS DISTINCT FROM OLD.expires_on
            OR NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at)
    THEN
      RAISE EXCEPTION 'Confirmation fields are set by the status transition, not edited.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
