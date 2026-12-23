ALTER TABLE public.invoices ADD COLUMN not_received_at timestamptz;
ALTER TABLE public.parent_packages ADD COLUMN not_received_at timestamptz;

CREATE TABLE public.payment_not_received (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  invoice_id        uuid REFERENCES public.invoices(id) ON DELETE CASCADE,
  parent_package_id uuid REFERENCES public.parent_packages(id) ON DELETE CASCADE,
  claimed_at        timestamptz NOT NULL,
  recorded_by       uuid NOT NULL REFERENCES public.profiles(id),
  recorded_at       timestamptz NOT NULL,
  CONSTRAINT payment_not_received_one_bill CHECK (num_nonnulls(invoice_id, parent_package_id) = 1)
);
CREATE INDEX payment_not_received_tenant ON public.payment_not_received (tenant_id);
CREATE INDEX payment_not_received_invoice ON public.payment_not_received (invoice_id);
CREATE INDEX payment_not_received_package ON public.payment_not_received (parent_package_id);

ALTER TABLE public.payment_not_received ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_not_received_select ON public.payment_not_received FOR SELECT TO authenticated
  USING (is_platform_admin()
      OR (invoice_id IS NOT NULL AND has_admin_area(tenant_id, 'billing', 'view'))
      OR (parent_package_id IS NOT NULL AND has_admin_area(tenant_id, 'packages', 'view')));
REVOKE ALL ON TABLE public.payment_not_received FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.payment_not_received TO authenticated;

CREATE FUNCTION public.clear_not_received()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.not_received_at := NULL;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.clear_not_received() FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.guard_invoice_payment_claim()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_user = 'authenticated' THEN
    RAISE EXCEPTION 'Payment claims are set by the system, not edited directly.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.guard_invoice_payment_claim() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER trg_guard_invoice_payment_claim BEFORE UPDATE OF paid_claimed_at, not_received_at ON public.invoices
  FOR EACH ROW WHEN (NEW.paid_claimed_at IS DISTINCT FROM OLD.paid_claimed_at OR NEW.not_received_at IS DISTINCT FROM OLD.not_received_at)
  EXECUTE FUNCTION public.guard_invoice_payment_claim();
CREATE TRIGGER trg_zz_clear_not_received BEFORE UPDATE ON public.invoices
  FOR EACH ROW WHEN (NEW.not_received_at IS NOT NULL AND (NEW.paid_claimed_at IS NOT NULL OR NEW.status <> 'outstanding'))
  EXECUTE FUNCTION public.clear_not_received();
CREATE TRIGGER trg_zz_clear_not_received BEFORE UPDATE ON public.parent_packages
  FOR EACH ROW WHEN (NEW.not_received_at IS NOT NULL AND (NEW.paid_claimed_at IS NOT NULL OR NEW.status <> 'pending'))
  EXECUTE FUNCTION public.clear_not_received();

CREATE FUNCTION public.mark_invoice_not_received(p_invoice_id uuid, p_claimed_at timestamptz)
 RETURNS timestamptz
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_row invoices%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT * INTO v_row FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF has_admin_area(v_row.tenant_id, 'billing', 'edit') IS NOT TRUE THEN
    RAISE EXCEPTION 'your role cannot change this invoice' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_row.status <> 'outstanding' THEN
    RAISE EXCEPTION 'this invoice is already paid';
  END IF;
  IF v_row.paid_claimed_at IS NULL THEN
    RAISE EXCEPTION 'the parent has not said they paid';
  END IF;
  IF v_row.paid_claimed_at IS DISTINCT FROM p_claimed_at THEN
    RAISE EXCEPTION 'the parent has said they paid again since you opened this. Check your account and try again';
  END IF;

  INSERT INTO payment_not_received (tenant_id, invoice_id, claimed_at, recorded_by, recorded_at)
  VALUES (v_row.tenant_id, v_row.id, v_row.paid_claimed_at, v_uid, app_now());
  UPDATE invoices SET paid_claimed_at = NULL, not_received_at = app_now() WHERE id = v_row.id;
  RETURN app_now();
END;
$function$;

CREATE FUNCTION public.mark_package_not_received(p_package_id uuid, p_claimed_at timestamptz)
 RETURNS timestamptz
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_row parent_packages%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT * INTO v_row FROM parent_packages WHERE id = p_package_id FOR UPDATE;
  IF has_admin_area(v_row.tenant_id, 'packages', 'edit') IS NOT TRUE THEN
    RAISE EXCEPTION 'your role cannot change this package' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_row.status <> 'pending' THEN
    RAISE EXCEPTION 'this package is no longer waiting for payment';
  END IF;
  IF v_row.paid_claimed_at IS NULL THEN
    RAISE EXCEPTION 'the parent has not said they paid';
  END IF;
  IF v_row.paid_claimed_at IS DISTINCT FROM p_claimed_at THEN
    RAISE EXCEPTION 'the parent has said they paid again since you opened this. Check your account and try again';
  END IF;
  PERFORM 1 FROM parents WHERE id = v_row.parent_id FOR UPDATE;
  IF v_row.offered_by IS NOT NULL AND EXISTS (
       SELECT 1 FROM parent_packages o
        WHERE o.tenant_id = v_row.tenant_id AND o.parent_id = v_row.parent_id
          AND o.student_id IS NOT DISTINCT FROM v_row.student_id
          AND o.id <> v_row.id AND o.status = 'pending' AND o.paid_claimed_at IS NULL) THEN
    RAISE EXCEPTION 'another package is also waiting for this family to pay. Decline one of the two first, so they cannot pay twice';
  END IF;

  INSERT INTO payment_not_received (tenant_id, parent_package_id, claimed_at, recorded_by, recorded_at)
  VALUES (v_row.tenant_id, v_row.id, v_row.paid_claimed_at, v_uid, app_now());
  UPDATE parent_packages SET paid_claimed_at = NULL, not_received_at = app_now() WHERE id = v_row.id;
  RETURN app_now();
END;
$function$;

CREATE FUNCTION public.claim_package_paid(p_package_id uuid)
 RETURNS timestamptz
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid  uuid := auth.uid();
  v_row  parent_packages%ROWTYPE;
  v_when timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT pp.* INTO v_row
    FROM parent_packages pp JOIN parents p ON p.id = pp.parent_id
   WHERE pp.id = p_package_id AND p.profile_id = v_uid
     FOR UPDATE OF pp;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'package not found';
  END IF;
  IF tenant_suspended(v_row.tenant_id) THEN
    RAISE EXCEPTION 'this business is currently suspended';
  END IF;
  IF v_row.status <> 'pending' THEN
    RAISE EXCEPTION 'this package is no longer waiting for payment';
  END IF;
  IF v_row.paid_claimed_at IS NOT NULL THEN
    RETURN v_row.paid_claimed_at;
  END IF;
  UPDATE parent_packages SET paid_claimed_at = app_now() WHERE id = v_row.id
  RETURNING paid_claimed_at INTO v_when;
  RETURN v_when;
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
    NEW.not_received_at := NULL;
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
          OR NEW.not_received_at IS DISTINCT FROM OLD.not_received_at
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

CREATE OR REPLACE FUNCTION public.invoice_table(p_query jsonb, p_column text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['parent_name','student_names','billing_month','gross_amount','package_applied',
    'credit_applied','net_amount','due_date','status'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'billing','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['student','parent'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT i.id,i.parent_id,i.billing_month,i.gross_amount,i.package_applied,i.credit_applied,
      i.balance_adjustment,i.net_amount,i.status,i.reference_number,i.public_token,i.reminded_at,
      i.paid_claimed_at,i.not_received_at,i.due_date,public.is_overdue(i) AS is_overdue,
      coalesce(pr.full_name,'—') AS parent_name,
      CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('profiles',
        CASE WHEN pr.id IS NOT NULL THEN jsonb_build_object('full_name',pr.full_name,'phone',pr.phone) END) END AS parents
    FROM public.invoices i LEFT JOIN public.parents p ON p.id=i.parent_id
    LEFT JOIN public.profiles pr ON pr.id=p.profile_id
    WHERE i.tenant_id=business
  ), lines AS MATERIALIZED (
    SELECT ii.id,ii.invoice_id,ii.student_id,ii.student_name,ii.session_date,
      coalesce(ii.student_name,s.full_name) AS label,
      CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('full_name',s.full_name) END AS students
    FROM scoped i JOIN admin_tables.billing_invoice_lines() ii ON ii.invoice_id=i.id
    LEFT JOIN public.students s ON s.id=ii.student_id AND s.tenant_id=business
  ), searched AS MATERIALIZED (
    SELECT i.*, CASE WHEN status<>'outstanding' THEN 'Paid' WHEN paid_claimed_at IS NOT NULL THEN 'Claimed'
      WHEN is_overdue THEN 'Overdue' ELSE 'Outstanding' END AS tag
    FROM scoped i WHERE term='' OR CASE WHEN p_query->>'searchField'='parent'
      THEN strpos(lower(i.parent_name),term)>0
      ELSE i.id IN (SELECT invoice_id FROM lines WHERE strpos(lower(label),term)>0) END
  ), items AS (
    SELECT l.invoice_id,
      jsonb_agg(jsonb_build_object('student_id',l.student_id,'student_name',l.student_name,'students',l.students)
        ORDER BY l.session_date,l.student_id,l.id) AS invoice_items,
      jsonb_agg(jsonb_build_array(l.student_id,l.label,i.parent_name)) AS children
    FROM lines l JOIN searched i ON i.id=l.invoice_id
    GROUP BY l.invoice_id
  ), names AS (
    SELECT invoice_id,string_agg(label,', ' ORDER BY first_day,student_id,label) AS joined
    FROM (SELECT invoice_id,student_id,label,min(session_date) AS first_day FROM lines
          WHERE nullif(label,'') IS NOT NULL GROUP BY invoice_id,student_id,label) n
    GROUP BY invoice_id
  ), changes AS (
    SELECT c.invoice_id,jsonb_agg(jsonb_build_object('old_due_date',c.old_due_date,'new_due_date',c.new_due_date,
      'reason',c.reason,'changed_at',c.changed_at,'profiles',
      CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('full_name',p.full_name) END)
      ORDER BY c.changed_at,c.id) AS history
    FROM public.invoice_due_date_changes c JOIN searched i ON i.id=c.invoice_id
    LEFT JOIN public.profiles p ON p.id=c.changed_by WHERE c.tenant_id=business
    GROUP BY c.invoice_id
  ), hydrated AS (
    SELECT i.*,coalesce(n.joined,'—') AS student_names,coalesce(it.children,'[[null,null]]') AS children,
      (to_jsonb(i)-ARRAY['parent_id','parent_name','tag']) || jsonb_build_object(
        'invoice_items',coalesce(it.invoice_items,'[]'),'invoice_due_date_changes',coalesce(c.history,'[]')) AS data
    FROM searched i LEFT JOIN items it ON it.invoice_id=i.id
    LEFT JOIN names n ON n.invoice_id=i.id LEFT JOIN changes c ON c.invoice_id=i.id
  ), projected AS (
    SELECT jsonb_build_object('data',data,
      'sort',CASE sort_key WHEN 'status' THEN to_jsonb(tag) WHEN 'parent_name' THEN to_jsonb(parent_name)
        WHEN 'student_names' THEN to_jsonb(student_names) ELSE data->sort_key END,
      'options',jsonb_build_object(
        'parent_name',jsonb_build_array(jsonb_build_array(parent_id,parent_name,student_names)),
        'student_names',children,
        'billing_month',jsonb_build_array(jsonb_build_array(billing_month,billing_month)),
        'gross_amount',jsonb_build_array(jsonb_build_array(gross_amount::text,'S$'||gross_amount::text)),
        'package_applied',jsonb_build_array(jsonb_build_array(package_applied::text,'S$'||package_applied::text)),
        'credit_applied',jsonb_build_array(jsonb_build_array(credit_applied::text,'S$'||credit_applied::text)),
        'net_amount',jsonb_build_array(jsonb_build_array(net_amount::text,'S$'||net_amount::text)),
        'due_date',jsonb_build_array(jsonb_build_array(due_date,due_date)),
        'status',jsonb_build_array(jsonb_build_array(tag,tag)))) AS item
    FROM hydrated
  ), amounts AS (
    SELECT jsonb_build_object(
      'total',jsonb_build_object('amount',coalesce(sum(net_amount),0),'invoices',count(*)),
      'overdue',jsonb_build_object('amount',coalesce(sum(net_amount) FILTER (WHERE tag='Overdue'),0),
        'invoices',count(*) FILTER (WHERE tag='Overdue')),
      'claimed',jsonb_build_object('amount',coalesce(sum(net_amount) FILTER (WHERE tag='Claimed'),0),
        'invoices',count(*) FILTER (WHERE tag='Claimed'))) AS summary
    FROM searched WHERE status='outstanding'
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped))
    || jsonb_build_object('summary',(SELECT summary FROM amounts)) INTO result FROM projected;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.package_purchase_table(p_query jsonb, p_panel text, p_column text DEFAULT ''::text, p_show_superseded boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['parent_name','children','name','reference_number'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'packages','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  IF p_panel IS NULL OR p_panel NOT IN ('pending','held') OR p_show_superseded IS NULL OR
     (p_panel='held' AND p_show_superseded) THEN RAISE invalid_parameter_value; END IF;
  keys := keys || CASE WHEN p_panel='pending' THEN ARRAY['total_value','requested_at']
    ELSE ARRAY['remaining','start_date','expires_on','status'] END;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT p.id,p.parent_id,p.product_id,p.name,p.category_id,p.lesson_count,p.rate_per_lesson,
      p.total_value,p.amount_payable,p.discount_amount,p.value_remaining,p.status,p.confirmed_at,
      p.requested_at,p.start_date,p.expires_on,p.no_expiry,p.holiday_extension_days,p.cancel_extension_days,
      p.manual_extension_days,p.reference_number,p.offered_by,p.paid_claimed_at,p.not_received_at,p.superseded_by,
      p.student_id,p.carried_over_start,p.carried_over_lessons,
      CASE WHEN p.status='pending' THEN 'pending'
        WHEN p.status='cancelled' AND p.superseded_by IS NOT NULL THEN 'superseded' ELSE 'held' END AS panel
    FROM public.parent_packages p WHERE p.tenant_id=business
  ), totals AS (
    SELECT count(*) FILTER (WHERE panel='pending') AS pending,
      count(*) FILTER (WHERE panel='superseded') AS superseded,
      count(*) FILTER (WHERE panel='held') AS held FROM scoped
  ), selected AS MATERIALIZED (
    SELECT p.*,coalesce(pr.full_name,pr.email,'Unknown') AS parent_name,pr.email AS parent_detail
    FROM scoped p LEFT JOIN public.parents pa ON pa.id=p.parent_id
    LEFT JOIN public.profiles pr ON pr.id=pa.profile_id
    WHERE p.panel=p_panel OR (p_show_superseded AND p.panel='superseded')
  ), families AS (
    SELECT ps.parent_id,array_agg(s.full_name ORDER BY s.full_name COLLATE public.admin_natural,s.id) AS children,
      jsonb_agg(jsonb_build_array(s.id,s.full_name,family.parent_name)) AS options
    FROM public.parent_students ps JOIN public.students s ON s.id=ps.student_id AND s.tenant_id=business
    JOIN (SELECT DISTINCT parent_id,parent_name FROM selected) family ON family.parent_id=ps.parent_id
    WHERE s.is_active
    GROUP BY ps.parent_id
  ), hydrated AS (
    SELECT p.*,c.name AS category_name,coalesce(f.children,'{}') AS children,
      CASE WHEN p.student_id IS NOT NULL THEN coalesce(s.full_name,'One child') END AS student_name,
      CASE WHEN p.student_id IS NOT NULL THEN jsonb_build_array(jsonb_build_array(p.student_id,coalesce(s.full_name,'One child'),p.parent_name))
        ELSE coalesce(f.options,'[[null,null]]'::jsonb) END AS child_options,
      floor(round(p.value_remaining*100)/nullif(round(p.rate_per_lesson*100),0)) AS lessons_remaining,
      CASE WHEN r.id IS NOT NULL THEN jsonb_build_object('id',r.id,'parent_package_id',r.parent_package_id,
        'amount',r.amount,'refunded_on',r.refunded_on,'note',r.note) END AS refund
    FROM selected p LEFT JOIN public.class_categories c ON c.id=p.category_id AND c.tenant_id=business
    LEFT JOIN families f ON f.parent_id=p.parent_id
    LEFT JOIN public.students s ON s.id=p.student_id AND s.tenant_id=business
    LEFT JOIN public.package_refunds r ON r.parent_package_id=p.id AND r.tenant_id=business AND r.reversed_at IS NULL
    WHERE term='' OR strpos(lower(p.parent_name),term)>0 OR strpos(lower(p.name),term)>0
      OR strpos(lower(p.reference_number),term)>0
  ), labelled AS (
    SELECT h.*,to_jsonb(h)-ARRAY['category_id','panel','child_options','parent_detail'] AS data,
      coalesce(carried_over_start,start_date) AS starts,
      CASE WHEN panel='superseded' THEN total_value ELSE amount_payable END AS price,
      (requested_at AT TIME ZONE 'Asia/Singapore')::date AS requested
    FROM hydrated h
  ), projected AS (
    SELECT jsonb_build_object('data',data,
      'priority',CASE WHEN p_panel='pending' THEN (panel='superseded')::int END,
      'secondary',CASE WHEN p_panel='held' AND sort_key='parent_name'
        THEN -dense_rank() OVER (ORDER BY status,requested_at DESC) END,
      'sort',CASE sort_key
        WHEN 'children' THEN to_jsonb(coalesce(student_name,array_to_string(children,', ')))
        WHEN 'start_date' THEN to_jsonb(starts)
        WHEN 'remaining' THEN CASE WHEN status='active' THEN to_jsonb(lessons_remaining) END
        WHEN 'total_value' THEN to_jsonb(price)
        WHEN 'requested_at' THEN to_jsonb(extract(epoch FROM requested_at))
        ELSE data->sort_key END,
      'options',jsonb_build_object(
        'parent_name',jsonb_build_array(jsonb_build_array(parent_id,parent_name,parent_detail)),
        'children',child_options,
        'name',jsonb_build_array(jsonb_build_array(product_id,name,coalesce(category_name,'All classes'))),
        'reference_number',jsonb_build_array(jsonb_build_array(reference_number,reference_number)),
        'remaining',CASE WHEN status='active' THEN jsonb_build_array(jsonb_build_array(lessons_remaining::text,
          lessons_remaining||CASE WHEN lessons_remaining=1 THEN ' lesson' ELSE ' lessons' END))
          ELSE jsonb_build_array(jsonb_build_array('value:'||trim_scale(value_remaining),'S$'||round(value_remaining,2))) END,
        'start_date',jsonb_build_array(jsonb_build_array(starts,starts)),
        'expires_on',jsonb_build_array(CASE WHEN no_expiry THEN jsonb_build_array('no_expiry','No end date')
          ELSE jsonb_build_array(expires_on,expires_on) END),
        'status',jsonb_build_array(jsonb_build_array(status,initcap(status))),
        'total_value',jsonb_build_array(jsonb_build_array(trim_scale(price)::text,'S$'||round(price,2))),
        'requested_at',jsonb_build_array(jsonb_build_array(requested,requested)))) AS item
    FROM labelled
  )
  SELECT admin_tables.page(p_query,p_column,(SELECT jsonb_agg(item) FROM projected),
    CASE WHEN p_panel='held' THEN held ELSE pending END) ||
    jsonb_build_object('summary',jsonb_build_object('pending',pending,'superseded',superseded))
  INTO result FROM totals;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_referral_reward()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_became_active boolean;
  v_reward        referral_rewards%ROWTYPE;
  v_ref           referrals%ROWTYPE;
  v_same_house    boolean;
  v_expiry        timestamptz;
BEGIN
  IF NEW.carried_over_start IS NOT NULL THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_became_active := (NEW.status = 'active');
  ELSE
    v_became_active := (NEW.status = 'active' AND OLD.status <> 'active');
  END IF;

  IF NEW.referral_reward_id IS NOT NULL AND v_became_active THEN
    SELECT * INTO v_reward FROM referral_rewards
      WHERE id = NEW.referral_reward_id FOR UPDATE;
    IF v_reward.status = 'reserved' THEN
      IF v_reward.expires_at IS NOT NULL AND v_reward.expires_at <= app_now()
         AND NEW.paid_claimed_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM payment_not_received n WHERE n.parent_package_id = NEW.id) THEN
        UPDATE referral_rewards SET status = 'expired' WHERE id = v_reward.id;
        UPDATE parent_packages
           SET discount_amount = 0, amount_payable = total_value, referral_reward_id = NULL
         WHERE id = NEW.id;
      ELSE
        UPDATE referral_rewards
           SET status = 'used', used_package_id = NEW.id, used_at = now()  -- clock: stamp
         WHERE id = v_reward.id;
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'cancelled'
     AND NEW.referral_reward_id IS NOT NULL THEN
    UPDATE referral_rewards
       SET status = CASE WHEN expires_at IS NOT NULL AND expires_at <= app_now()
                         THEN 'expired' ELSE 'available' END,
           reserved_package_id = NULL
     WHERE id = NEW.referral_reward_id
       AND status = 'reserved'
       AND reserved_package_id = NEW.id;
  END IF;

  IF v_became_active THEN
    SELECT * INTO v_ref FROM referrals
      WHERE referee_parent_id = NEW.parent_id
        AND tenant_id = NEW.tenant_id
        AND status = 'pending'
      FOR UPDATE;
    IF FOUND THEN
      v_same_house := (
        EXISTS (
          SELECT 1 FROM parent_students a
          JOIN parent_students b ON a.student_id = b.student_id
          WHERE a.parent_id = v_ref.referrer_parent_id
            AND b.parent_id = v_ref.referee_parent_id
        )
        OR EXISTS (
          SELECT 1
          FROM parents pa1 JOIN profiles pr1 ON pr1.id = pa1.profile_id
          JOIN parents pa2 ON pa2.id = v_ref.referee_parent_id
          JOIN profiles pr2 ON pr2.id = pa2.profile_id
          WHERE pa1.id = v_ref.referrer_parent_id
            AND pr1.phone IS NOT NULL AND (pr1.phone = pr2.phone OR normalize_phone(pr1.phone) = normalize_phone(pr2.phone))
        )
        OR EXISTS (
          SELECT 1 FROM parents pa1 JOIN parents pa2 ON pa2.id = v_ref.referee_parent_id
          WHERE pa1.id = v_ref.referrer_parent_id
            AND pa1.postal_code IS NOT NULL AND pa1.postal_code = pa2.postal_code
        )
      );

      IF v_same_house THEN
        UPDATE referrals
           SET status = 'void', void_reason = 'same_household'
         WHERE id = v_ref.id;
      ELSE
        UPDATE referrals
           SET status = 'converted', converted_package_id = NEW.id, converted_at = now()  -- clock: stamp
         WHERE id = v_ref.id;

        SELECT CASE WHEN t.referral_reward_expiry_days IS NULL THEN NULL
                    ELSE app_now() + (t.referral_reward_expiry_days || ' days')::interval END
          INTO v_expiry
          FROM tenants t WHERE t.id = NEW.tenant_id;

        INSERT INTO referral_rewards (tenant_id, parent_id, kind, referral_id, expires_at)
        VALUES (NEW.tenant_id, v_ref.referrer_parent_id, 'referrer', v_ref.id, v_expiry);
      END IF;
    END IF;
  END IF;

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_invoice_not_received(uuid, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_package_not_received(uuid, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_package_paid(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_invoice_not_received(uuid, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_package_not_received(uuid, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_package_paid(uuid) TO authenticated;
