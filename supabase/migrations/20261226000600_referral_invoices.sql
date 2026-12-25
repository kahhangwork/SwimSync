ALTER TABLE public.tenants
  ADD COLUMN referral_invoice_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN referral_invoice_discount_type text,
  ADD COLUMN referral_invoice_discount_value numeric(10,2),
  ADD CONSTRAINT tenants_referral_invoice_type_check CHECK (referral_invoice_discount_type IN ('percent', 'amount')),
  ADD CONSTRAINT tenants_referral_invoice_value_check CHECK (
    (referral_invoice_discount_type IS NULL) = (referral_invoice_discount_value IS NULL)
    AND (referral_invoice_discount_value IS NULL OR (referral_invoice_discount_value > 0
         AND (referral_invoice_discount_type <> 'percent' OR referral_invoice_discount_value <= 100)))),
  ADD CONSTRAINT tenants_referral_invoice_enabled_check CHECK (NOT referral_invoice_enabled OR referral_invoice_discount_value IS NOT NULL);

ALTER TABLE public.invoices ADD COLUMN referral_discount numeric(10,2) NOT NULL DEFAULT 0,
  ADD CONSTRAINT invoices_referral_discount_check CHECK (referral_discount >= 0 AND referral_discount <= gross_amount);
ALTER TABLE public.invoice_items ADD COLUMN referral_discount numeric(10,2) NOT NULL DEFAULT 0,
  ADD CONSTRAINT invoice_items_referral_discount_check CHECK (referral_discount = 0 OR (referral_discount > 0 AND referral_discount <= amount AND attendance_status = 'present'));
ALTER TABLE public.referral_rewards ADD COLUMN used_invoice_id uuid REFERENCES public.invoices(id),
  ADD CONSTRAINT referral_rewards_used_once_check CHECK (used_invoice_id IS NULL OR (status = 'used' AND used_package_id IS NULL));
CREATE UNIQUE INDEX referral_rewards_used_invoice_key ON public.referral_rewards (used_invoice_id) WHERE used_invoice_id IS NOT NULL;
ALTER TABLE public.referrals ADD COLUMN converted_invoice_id uuid REFERENCES public.invoices(id);

CREATE FUNCTION public.discount_invoice(p_invoice_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_inv      invoices%ROWTYPE;
  v_type     text;
  v_value    numeric;
  v_base     numeric;
  v_discount numeric;
  v_month_end timestamptz;
  v_reward   uuid;
BEGIN
  SELECT * INTO v_inv FROM invoices WHERE id = p_invoice_id;
  SELECT t.referral_invoice_discount_type, t.referral_invoice_discount_value INTO v_type, v_value
    FROM tenants t WHERE t.id = v_inv.tenant_id AND t.referral_enabled AND t.referral_invoice_enabled;
  IF v_type IS NULL THEN
    RETURN 0;
  END IF;

  SELECT COALESCE(sum(ii.amount), 0) INTO v_base FROM invoice_items ii WHERE ii.invoice_id = p_invoice_id AND ii.attendance_status = 'present';
  v_discount := referral_discount_amount(v_type, v_value, v_base);
  IF v_discount <= 0 THEN
    RETURN 0;
  END IF;

  v_month_end := ((v_inv.billing_month || '-01')::date + interval '1 month' - interval '1 day')::date::timestamp AT TIME ZONE 'Asia/Singapore';
  SELECT rr.id INTO v_reward
    FROM referral_rewards rr
   WHERE rr.parent_id = v_inv.parent_id AND rr.tenant_id = v_inv.tenant_id
     AND rr.status IN ('available', 'expired') AND rr.earned_at < v_month_end + interval '1 day'
     AND (rr.expires_at > v_month_end OR (rr.expires_at IS NULL AND rr.status = 'available'))
     AND (rr.kind = 'referee_first' OR NOT EXISTS (
       SELECT 1 FROM parent_packages pp
        WHERE pp.parent_id = rr.parent_id AND pp.tenant_id = rr.tenant_id AND pp.status = 'active'
          AND pp.value_remaining >= pp.rate_per_lesson AND (pp.no_expiry OR pp.expires_on >= app_today())))
   ORDER BY rr.earned_at, rr.id
     FOR UPDATE SKIP LOCKED
   LIMIT 1;
  IF v_reward IS NULL THEN
    RETURN 0;
  END IF;

  UPDATE invoice_items ii SET referral_discount = s.share
    FROM (SELECT x.id, round(v_discount * sum(x.amount) OVER w / v_base, 2)
                       - round(v_discount * (sum(x.amount) OVER w - x.amount) / v_base, 2) AS share
            FROM invoice_items x WHERE x.invoice_id = p_invoice_id AND x.attendance_status = 'present'
          WINDOW w AS (ORDER BY x.session_date, x.id)) s
   WHERE ii.id = s.id AND s.share > 0;
  UPDATE invoices SET referral_discount = v_discount WHERE id = p_invoice_id;
  UPDATE referral_rewards SET status = 'used', used_invoice_id = p_invoice_id, used_at = now() -- clock: stamp
   WHERE id = v_reward;
  RETURN v_discount;
END;
$function$;
REVOKE ALL ON FUNCTION public.discount_invoice(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.discount_invoice(uuid) TO service_role;

CREATE FUNCTION public.log_referral_invoice_setting()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, tenant_id, old_value, new_value)
  VALUES (auth.uid(), 'referral_invoice_discount_changed', 'Tenant', NEW.id, NEW.id,
          jsonb_build_object('enabled', OLD.referral_invoice_enabled, 'type', OLD.referral_invoice_discount_type, 'value', OLD.referral_invoice_discount_value),
          jsonb_build_object('enabled', NEW.referral_invoice_enabled, 'type', NEW.referral_invoice_discount_type, 'value', NEW.referral_invoice_discount_value));
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.log_referral_invoice_setting() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER trg_log_referral_invoice_setting AFTER UPDATE OF referral_invoice_enabled, referral_invoice_discount_type, referral_invoice_discount_value ON public.tenants
  FOR EACH ROW WHEN ((OLD.referral_invoice_enabled, OLD.referral_invoice_discount_type, OLD.referral_invoice_discount_value)
                     IS DISTINCT FROM (NEW.referral_invoice_enabled, NEW.referral_invoice_discount_type, NEW.referral_invoice_discount_value))
  EXECUTE FUNCTION public.log_referral_invoice_setting();


CREATE FUNCTION private.referrer_earns(p_tenant uuid, p_parent uuid, p_package uuid, p_invoice uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ref           referrals%ROWTYPE;
  v_same_house    boolean;
  v_expiry        timestamptz;
BEGIN
  SELECT * INTO v_ref FROM referrals
    WHERE referee_parent_id = p_parent
      AND tenant_id = p_tenant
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
         SET status = 'converted', converted_package_id = p_package, converted_invoice_id = p_invoice, converted_at = now()  -- clock: stamp
       WHERE id = v_ref.id;

      SELECT CASE WHEN t.referral_reward_expiry_days IS NULL THEN NULL
                  ELSE app_now() + (t.referral_reward_expiry_days || ' days')::interval END
        INTO v_expiry
        FROM tenants t WHERE t.id = p_tenant;

      INSERT INTO referral_rewards (tenant_id, parent_id, kind, referral_id, expires_at)
      VALUES (p_tenant, v_ref.referrer_parent_id, 'referrer', v_ref.id, v_expiry);
    END IF;
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION private.referrer_earns(uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.settle_referral_reward()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_became_active boolean;
  v_reward        referral_rewards%ROWTYPE;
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
    IF NEW.amount_payable > 0 OR NOT EXISTS (SELECT 1 FROM tenants t WHERE t.id = NEW.tenant_id AND t.referral_invoice_enabled) THEN
      PERFORM private.referrer_earns(NEW.tenant_id, NEW.parent_id, NEW.id, NULL);
    END IF;
  END IF;

  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.confirm_invoice_paid(p_invoice_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
  v_row invoices%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_row FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invoice not found';
  END IF;

  IF NOT ((is_platform_admin() OR has_admin_area(v_row.tenant_id, 'billing', 'edit'))) THEN
    RAISE EXCEPTION 'not allowed to confirm this invoice';
  END IF;

  IF v_row.status = 'paid' THEN
    RAISE EXCEPTION 'invoice is already paid';
  END IF;

  UPDATE invoices
     SET status = 'paid',
         paid_at = NOW(), -- clock: stamp
         paid_marked_by = v_uid
   WHERE id = p_invoice_id;

  INSERT INTO payment_records (invoice_id, marked_by, notes)
  VALUES (p_invoice_id, v_uid, p_notes);

  IF v_row.net_amount > 0
     AND EXISTS (SELECT 1 FROM tenants t WHERE t.id = v_row.tenant_id AND t.referral_enabled AND t.referral_invoice_enabled)
     AND EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.invoice_id = p_invoice_id AND ii.attendance_status = 'present') THEN
    PERFORM private.referrer_earns(v_row.tenant_id, v_row.parent_id, NULL, p_invoice_id);
  END IF;

  RETURN NOW(); -- clock: stamp
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_credit_to_invoice(p_invoice_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_parent_id  UUID;
  v_tenant_id  UUID;
  v_gross      NUMERIC(10, 2);
  v_package    NUMERIC(10, 2);
  v_referral   NUMERIC(10, 2);
  v_adj        NUMERIC(10, 2);
  v_cash       NUMERIC(10, 2);
  v_balance    NUMERIC(10, 2);
  v_debit      NUMERIC(10, 2);
  v_folded     NUMERIC(10, 2);
  v_cap        NUMERIC(10, 2);
  v_remaining  NUMERIC(10, 2);
  v_allocated  NUMERIC(10, 2) := 0;
  v_existing   NUMERIC(10, 2);
  v_net        NUMERIC(10, 2);
  v_note       RECORD;
  v_used       NUMERIC(10, 2);
  v_note_rem   NUMERIC(10, 2);
  v_draw       NUMERIC(10, 2);
BEGIN
  SELECT parent_id, tenant_id, gross_amount, package_applied, referral_discount, balance_adjustment
    INTO v_parent_id, v_tenant_id, v_gross, v_package, v_referral, v_adj
    FROM invoices
   WHERE id = p_invoice_id;

  IF v_parent_id IS NULL THEN
    RAISE EXCEPTION 'apply_credit_to_invoice: invoice % not found', p_invoice_id;
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_existing
    FROM credit_applications
   WHERE invoice_id = p_invoice_id AND reversed_at IS NULL;
  IF v_adj <> 0 OR v_existing > 0 THEN
    RETURN v_existing;
  END IF;

  SELECT credit_balance, debit_balance INTO v_balance, v_debit
    FROM parent_tenant_balances
   WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id
   FOR UPDATE;
  v_balance := COALESCE(v_balance, 0);
  v_debit   := COALESCE(v_debit, 0);

  v_cash := GREATEST(v_gross - v_package - v_referral, 0) + v_debit;

  v_cap := LEAST(v_cash, v_balance);
  v_remaining := v_cap;

  IF v_cap > 0 THEN
    FOR v_note IN
      SELECT id, amount
        FROM credit_notes
       WHERE parent_id = v_parent_id
         AND tenant_id = v_tenant_id
         AND status = 'available'
       ORDER BY issued_at, id
       FOR UPDATE
    LOOP
      EXIT WHEN v_remaining <= 0;

      SELECT COALESCE(SUM(amount), 0) INTO v_used
        FROM credit_applications
       WHERE credit_note_id = v_note.id AND reversed_at IS NULL;

      v_note_rem := v_note.amount - v_used;

      IF v_note_rem <= 0 THEN
        UPDATE credit_notes SET status = 'applied' WHERE id = v_note.id;
        CONTINUE;
      END IF;

      v_draw := LEAST(v_note_rem, v_remaining);

      INSERT INTO credit_applications (credit_note_id, invoice_id, amount)
        VALUES (v_note.id, p_invoice_id, v_draw);

      IF v_draw >= v_note_rem THEN
        UPDATE credit_notes
           SET status = 'applied',
               applied_to_invoice_id = p_invoice_id,
               applied_at = NOW() -- clock: stamp
         WHERE id = v_note.id;
      END IF;

      v_remaining := v_remaining - v_draw;
    END LOOP;

    v_allocated := v_cap - v_remaining;

    IF v_allocated > 0 THEN
      UPDATE parent_tenant_balances
         SET credit_balance = credit_balance - v_allocated,
             updated_at = NOW() -- clock: stamp
       WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id;
    END IF;
  END IF;

  IF v_debit > 0 THEN
    UPDATE parent_tenant_balances
       SET debit_balance = debit_balance - v_debit, updated_at = NOW() -- clock: stamp
     WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id;

    WITH stamped AS (
      UPDATE credit_applications ca
         SET folded_at = NOW(), folded_invoice_id = p_invoice_id -- clock: stamp
        FROM credit_notes cn
       WHERE ca.credit_note_id = cn.id
         AND cn.parent_id      = v_parent_id
         AND cn.tenant_id      = v_tenant_id
         AND ca.debited_at     IS NOT NULL
         AND ca.folded_at      IS NULL
         AND ca.written_off_at IS NULL
      RETURNING ca.amount
    )
    SELECT COALESCE(SUM(amount), 0) INTO v_folded FROM stamped;

    IF v_folded > 0 AND v_folded <> v_debit THEN
      RAISE EXCEPTION
        'debit fold reconciliation failed: stamped % but consumed % (folded/pending invariant drift)',
        v_folded, v_debit;
    END IF;
  END IF;

  v_net := v_cash - v_allocated;
  UPDATE invoices
     SET credit_applied     = v_allocated,
         balance_adjustment = v_debit,
         net_amount         = v_net,
         status             = CASE WHEN v_net = 0 THEN 'paid'::invoice_status
                                   ELSE 'outstanding'::invoice_status END
   WHERE id = p_invoice_id;

  RETURN v_allocated;
END;
$function$;

DROP FUNCTION public.create_invoice_with_items(uuid, uuid, text, jsonb);
CREATE FUNCTION public.create_invoice_with_items(p_parent_id uuid, p_tenant_id uuid, p_billing_month text, p_items jsonb)
 RETURNS TABLE(invoice_id uuid, credit_applied numeric, balance_adjustment numeric, net_amount numeric, due_date date, referral_discount numeric)
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_invoice_id UUID;
  v_gross      NUMERIC(10, 2);
  v_expected   INT;
  v_inserted   INT;
BEGIN
  SELECT count(*), COALESCE(sum(x.amount), 0)
    INTO v_expected, v_gross
    FROM jsonb_to_recordset(p_items) AS x(amount NUMERIC(10, 2));

  IF v_expected = 0 THEN
    RAISE EXCEPTION 'create_invoice_with_items: an invoice needs at least one line item';
  END IF;

  PERFORM 1 FROM classes c
   WHERE c.id IN (SELECT x.price_class_id FROM jsonb_to_recordset(p_items) AS x(price_class_id UUID))
   ORDER BY c.id
     FOR SHARE;

  IF EXISTS (
    SELECT 1
      FROM jsonb_to_recordset(p_items) AS x(price_class_id UUID, session_date DATE, amount NUMERIC(10, 2))
     WHERE x.price_class_id IS NOT NULL
       AND (SELECT r.price_per_lesson FROM class_rate_on(x.price_class_id, x.session_date) r)
             IS DISTINCT FROM x.amount
  ) THEN
    RAISE EXCEPTION 'a class price changed after this invoice was worked out' USING ERRCODE = 'PR001';
  END IF;

  INSERT INTO invoices (parent_id, tenant_id, billing_month, gross_amount, package_applied,
                        credit_applied, net_amount, status)
  VALUES (p_parent_id, p_tenant_id, p_billing_month, v_gross, 0, 0, v_gross,
          CASE WHEN v_gross = 0 THEN 'paid'::invoice_status ELSE 'outstanding'::invoice_status END)
  RETURNING id INTO v_invoice_id;

  INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status,
                             amount, class_title, session_date, student_name)
  SELECT v_invoice_id, x.student_id, x.lesson_session_id, x.attendance_status,
         x.amount, x.class_title, x.session_date, x.student_name
    FROM jsonb_to_recordset(p_items) AS x(
      student_id        UUID,
      lesson_session_id UUID,
      attendance_status attendance_status,
      amount            NUMERIC(10, 2),
      class_title       TEXT,
      session_date      DATE,
      student_name      TEXT
    );
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted <> v_expected THEN
    RAISE EXCEPTION 'create_invoice_with_items: % of % line items written', v_inserted, v_expected;
  END IF;

  PERFORM discount_invoice(v_invoice_id);
  PERFORM apply_credit_to_invoice(v_invoice_id);

  RETURN QUERY
    SELECT i.id, i.credit_applied, i.balance_adjustment, i.net_amount, i.due_date, i.referral_discount
      FROM invoices i
     WHERE i.id = v_invoice_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.create_invoice_with_items(uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_invoice_with_items(uuid, uuid, text, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION private.settle_lesson_credit(p_session uuid, p_student uuid, p_was_charged boolean, p_now_charged boolean, p_old attendance_status, p_new attendance_status, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item_id       UUID;
  v_item_amount   NUMERIC;
  v_invoice_id    UUID;
  v_parent_id     UUID;
  v_tenant_id     UUID;
  v_ref           TEXT;
  v_student_name  TEXT;
  v_app_id        UUID;
  v_app_amount    NUMERIC;
  v_app_reversed  TIMESTAMPTZ;
  v_package_id    UUID;
  v_cn_id         UUID;
  v_cn_status     TEXT;
  v_cn_amount     NUMERIC;
  v_cn_applied_inv UUID;
  v_cn_drawn      BOOLEAN;
  v_drawn_sum     NUMERIC;
  v_remainder     NUMERIC;
  v_paid_inv      UUID;
BEGIN
  SELECT ii.id, ii.amount - ii.referral_discount, ii.invoice_id, i.parent_id, i.tenant_id, ii.student_name
  INTO   v_item_id, v_item_amount, v_invoice_id, v_parent_id, v_tenant_id, v_student_name
  FROM   invoice_items ii
  JOIN   invoices      i ON i.id = ii.invoice_id
  WHERE  ii.lesson_session_id = p_session
    AND  ii.student_id        = p_student
  LIMIT  1;

  IF v_item_id IS NULL THEN
    RETURN;
  END IF;

  IF v_tenant_id IS NULL THEN
    SELECT tenant_id INTO v_tenant_id FROM students WHERE id = p_student;
  END IF;

  IF v_student_name IS NULL THEN
    SELECT full_name INTO v_student_name FROM students WHERE id = p_student;
  END IF;

  IF p_was_charged AND NOT p_now_charged THEN
    SELECT pa.id, pa.amount, pa.reversed_at, pa.parent_package_id
    INTO   v_app_id, v_app_amount, v_app_reversed, v_package_id
    FROM   package_applications pa
    WHERE  pa.invoice_item_id = v_item_id
    ORDER BY (pa.reversed_at IS NULL) DESC, pa.applied_at
    LIMIT  1;

    IF v_app_id IS NOT NULL THEN
      IF v_app_reversed IS NULL THEN
        UPDATE package_applications
           SET reversed_at = NOW(), -- clock: stamp
               reversed_by = auth.uid()
         WHERE id = v_app_id
           AND reversed_at IS NULL;

        IF FOUND THEN
          UPDATE parent_packages
             SET value_remaining = value_remaining + v_app_amount
           WHERE id = v_package_id;
        END IF;
      END IF;
      RETURN;
    END IF;

    IF v_item_amount = 0 AND EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.id = v_item_id AND ii.referral_discount > 0) THEN
      RETURN;
    END IF;

    SELECT id, status, amount INTO v_cn_id, v_cn_status, v_cn_amount
    FROM credit_notes WHERE invoice_item_id = v_item_id
    FOR UPDATE;

    IF v_cn_id IS NOT NULL THEN
      IF v_cn_status = 'reversed' THEN
        IF EXISTS (SELECT 1 FROM credit_applications
                    WHERE credit_note_id = v_cn_id AND debited_at IS NOT NULL) THEN

          PERFORM 1 FROM parent_tenant_balances
           WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id
           FOR UPDATE;

          IF EXISTS (
            SELECT 1 FROM credit_applications
             WHERE credit_note_id = v_cn_id
               AND (folded_at IS NOT NULL OR written_off_at IS NOT NULL OR debited_at IS NULL)
          ) THEN
            RAISE EXCEPTION
              'credit note % was voided and its charge has already been billed or settled; that charge must be reversed before this lesson can be re-corrected',
              v_cn_id USING ERRCODE = 'CN002';
          END IF;

          SELECT COALESCE(SUM(amount), 0) INTO v_drawn_sum
            FROM credit_applications
           WHERE credit_note_id = v_cn_id
             AND debited_at IS NOT NULL AND folded_at IS NULL AND written_off_at IS NULL;

          UPDATE parent_tenant_balances
             SET debit_balance = debit_balance - v_drawn_sum, updated_at = NOW() -- clock: stamp
           WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id;

          UPDATE credit_applications
             SET debited_at = NULL, debited_by = NULL
           WHERE credit_note_id = v_cn_id
             AND debited_at IS NOT NULL AND folded_at IS NULL AND written_off_at IS NULL;

          v_remainder := v_cn_amount - v_drawn_sum;
          IF v_remainder > 0 THEN
            INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
            VALUES (v_parent_id, v_tenant_id, v_remainder)
            ON CONFLICT (parent_id, tenant_id) DO UPDATE
              SET credit_balance = parent_tenant_balances.credit_balance + EXCLUDED.credit_balance,
                  updated_at = NOW(); -- clock: stamp
          END IF;

          SELECT invoice_id INTO v_paid_inv
            FROM credit_applications
           WHERE credit_note_id = v_cn_id AND reversed_at IS NULL
           ORDER BY applied_at DESC NULLS LAST
           LIMIT 1;

          UPDATE credit_notes
             SET status                = CASE WHEN v_remainder > 0 THEN 'available' ELSE 'applied' END,
                 original_status       = p_old,
                 corrected_status      = p_new,
                 reason                = p_reason,
                 issued_at             = NOW(), -- clock: stamp
                 reversed_at           = NULL,
                 reversed_by           = NULL,
                 email_sent_at         = NULL,
                 applied_to_invoice_id = CASE WHEN v_remainder > 0 THEN NULL ELSE v_paid_inv END,
                 applied_at            = CASE WHEN v_remainder > 0 THEN NULL ELSE NOW() END -- clock: stamp
           WHERE id = v_cn_id;

          RETURN;
        END IF;

        UPDATE credit_notes
           SET status                = 'available',
               original_status       = p_old,
               corrected_status      = p_new,
               reason                = p_reason,
               issued_at             = NOW(), -- clock: stamp
               reversed_at           = NULL,
               reversed_by           = NULL,
               email_sent_at         = NULL,
               applied_to_invoice_id = NULL,
               applied_at            = NULL
         WHERE id = v_cn_id;

        INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
        VALUES (v_parent_id, v_tenant_id, v_item_amount)
        ON CONFLICT (parent_id, tenant_id) DO UPDATE
          SET credit_balance = parent_tenant_balances.credit_balance + EXCLUDED.credit_balance,
              updated_at = NOW(); -- clock: stamp
      END IF;
      RETURN;
    END IF;

    v_ref := next_credit_note_ref(v_tenant_id);

    INSERT INTO credit_notes (
      reference_number, parent_id, student_id, student_name, invoice_id,
      invoice_item_id, lesson_session_id, amount, original_status,
      corrected_status, status, reason, issued_at, tenant_id
    ) VALUES (
      v_ref, v_parent_id, p_student, v_student_name, v_invoice_id,
      v_item_id, p_session, v_item_amount, p_old, p_new,
      'available', p_reason, NOW(), v_tenant_id -- clock: stamp
    );

    INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
    VALUES (v_parent_id, v_tenant_id, v_item_amount)
    ON CONFLICT (parent_id, tenant_id) DO UPDATE
      SET credit_balance = parent_tenant_balances.credit_balance + EXCLUDED.credit_balance,
          updated_at = NOW(); -- clock: stamp

  ELSIF NOT p_was_charged AND p_now_charged THEN
    SELECT id, status, applied_to_invoice_id
      INTO v_cn_id, v_cn_status, v_cn_applied_inv
    FROM credit_notes
    WHERE invoice_item_id = v_item_id AND status <> 'reversed'
    FOR UPDATE;

    IF v_cn_id IS NULL THEN
      RETURN;
    END IF;

    SELECT EXISTS (SELECT 1 FROM credit_applications ca
                    WHERE ca.credit_note_id = v_cn_id
                      AND ca.reversed_at IS NULL)
    INTO v_cn_drawn;

    IF v_cn_drawn OR v_cn_status <> 'available' OR v_cn_applied_inv IS NOT NULL THEN
      RAISE EXCEPTION
        'credit note % for this lesson has already been applied to an invoice; it must be reversed manually before this lesson can be un-corrected',
        v_cn_id
        USING ERRCODE = 'CN001';
    END IF;

    UPDATE credit_notes
       SET status = 'reversed', reversed_at = NOW(), reversed_by = auth.uid() -- clock: stamp
     WHERE id = v_cn_id;

    UPDATE parent_tenant_balances
       SET credit_balance = credit_balance - v_item_amount, updated_at = NOW() -- clock: stamp
     WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id;
  END IF;

  RETURN;
END;
$function$;

DROP FUNCTION public.accounting_summary(uuid, character);
CREATE FUNCTION public.accounting_summary(p_tenant uuid, p_month character)
 RETURNS TABLE(revenue numeric, revenue_invoiced numeric, revenue_settlements numeric, revenue_gross numeric, revenue_package_applied numeric, revenue_credit_applied numeric, revenue_balance_adjustment numeric, outstanding numeric, wages numeric, net numeric, wages_state text, revenue_packages numeric, revenue_package_refunds numeric, revenue_referral_discount numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_gross       NUMERIC;
  v_package     NUMERIC;
  v_credit      NUMERIC;
  v_adjust      NUMERIC;
  v_invoiced    NUMERIC;
  v_settlements NUMERIC;
  v_outstanding NUMERIC;
  v_rated       INT;
  v_missing     INT;
  v_draft       INT;
  v_wages       NUMERIC;
  v_state       TEXT;
  v_packages    NUMERIC;
  v_revenue     NUMERIC;
  v_refunds     NUMERIC;
  v_referral    NUMERIC;
BEGIN
  IF NOT has_admin_area(p_tenant, 'accounting', 'view') THEN
    RAISE EXCEPTION 'only the business owner may read accounting figures';
  END IF;

  IF p_month !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'month must be YYYY-MM';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM billing_periods bp
     WHERE bp.tenant_id = p_tenant AND bp.billing_month = p_month
  ) THEN
    RAISE EXCEPTION 'month % is not sealed for this business', p_month;
  END IF;

  SELECT
    COALESCE(SUM(i.gross_amount), 0),
    COALESCE(SUM(i.package_applied), 0),
    COALESCE(SUM(i.credit_applied), 0),
    COALESCE(SUM(i.balance_adjustment), 0),
    COALESCE(SUM(i.net_amount - i.balance_adjustment), 0),
    COALESCE(SUM(i.net_amount) FILTER (WHERE i.status = 'outstanding'), 0),
    COALESCE(SUM(i.referral_discount), 0)
  INTO v_gross, v_package, v_credit, v_adjust, v_invoiced, v_outstanding, v_referral
  FROM invoices i
  WHERE i.tenant_id = p_tenant
    AND i.billing_month = p_month;

  SELECT COALESCE(SUM(ss.amount), 0)
    INTO v_settlements
    FROM student_settlements ss
   WHERE ss.tenant_id = p_tenant
     AND ss.kind = 'paid_outside'
     AND ss.reversed_at IS NULL
     AND to_char(ss.settled_through, 'YYYY-MM') = p_month;

  SELECT COALESCE(SUM(pp.amount_payable), 0)
    INTO v_packages
    FROM parent_packages pp
   WHERE pp.tenant_id = p_tenant
     AND pp.confirmed_at IS NOT NULL
     AND to_char(pp.confirmed_at AT TIME ZONE 'Asia/Singapore', 'YYYY-MM') = p_month;

  SELECT COALESCE(SUM(pr.amount), 0)
    INTO v_refunds
    FROM package_refunds pr
   WHERE pr.tenant_id = p_tenant
     AND pr.reversed_at IS NULL
     AND to_char(pr.refunded_on, 'YYYY-MM') = p_month;

  v_revenue := v_invoiced + v_settlements + v_packages - v_refunds;

  SELECT count(*) INTO v_rated
    FROM coaches c
   WHERE c.tenant_id = p_tenant
     AND EXISTS (SELECT 1 FROM coach_rates r WHERE r.coach_id = c.id);

  IF v_rated = 0 THEN
    v_wages := 0;
    v_state := 'final';
  ELSE
    SELECT count(*) INTO v_missing
      FROM coaches c
     WHERE c.tenant_id = p_tenant
       AND EXISTS (SELECT 1 FROM coach_rates r WHERE r.coach_id = c.id)
       AND NOT EXISTS (
         SELECT 1 FROM coach_payouts cp
          WHERE cp.tenant_id = p_tenant
            AND cp.coach_id = c.id
            AND cp.period_month = p_month);

    IF v_missing > 0 THEN
      v_wages := NULL;
      v_state := 'run_payouts';
    ELSE
      SELECT count(*) INTO v_draft
        FROM coach_payouts cp
       WHERE cp.tenant_id = p_tenant
         AND cp.status = 'draft'
         AND (
           cp.period_month = p_month
           OR EXISTS (
             SELECT 1 FROM coach_payout_items cpi
              WHERE cpi.payout_id = cp.id
                AND cpi.is_adjustment = TRUE
                AND cpi.original_period = p_month)
         );
      v_state := CASE WHEN v_draft > 0 THEN 'draft' ELSE 'final' END;
    END IF;
  END IF;

  IF v_state <> 'run_payouts' THEN
    SELECT COALESCE(SUM(cpi.amount), 0)
      INTO v_wages
      FROM coach_payout_items cpi
      JOIN coach_payouts cp ON cp.id = cpi.payout_id
     WHERE cp.tenant_id = p_tenant
       AND (
         (cp.period_month = p_month AND cpi.is_adjustment = FALSE)
         OR (cpi.is_adjustment = TRUE AND cpi.original_period = p_month)
       );
  END IF;

  RETURN QUERY SELECT
    v_revenue,
    v_invoiced,
    v_settlements,
    v_gross,
    v_package,
    v_credit,
    v_adjust,
    v_outstanding,
    v_wages,
    CASE WHEN v_wages IS NULL THEN NULL
         ELSE v_revenue - v_wages END,
    v_state,
    v_packages,
    v_refunds,
    v_referral;
END;
$function$;
REVOKE ALL ON FUNCTION public.accounting_summary(uuid, character) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.accounting_summary(uuid, character) TO authenticated;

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
    ELSIF NOT is_platform_admin()
          AND EXISTS (SELECT 1 FROM unnest(string_to_array(v_area, ',')) need WHERE NOT has_admin_area(NEW.id, need::admin_area, 'edit')) THEN
      RAISE EXCEPTION 'your role cannot change % settings (tenants.%)', replace(v_area, ',', ' and '), v_col
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.pin_invoice_public_fields()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF (NEW.reference_number IS DISTINCT FROM OLD.reference_number
      OR NEW.public_token IS DISTINCT FROM OLD.public_token)
     AND current_user = 'authenticated' THEN
    RAISE EXCEPTION 'invoices.reference_number and public_token are not client-writable — they identify the invoice to banks and to the public page.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.invoice_email_sent_at IS DISTINCT FROM OLD.invoice_email_sent_at
      OR NEW.invoice_email_claimed_at IS DISTINCT FROM OLD.invoice_email_claimed_at)
     AND current_user = 'authenticated' THEN
    RAISE EXCEPTION 'invoices.invoice_email_sent_at and invoice_email_claimed_at are not client-writable — only the email sender settles them.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.due_date IS DISTINCT FROM OLD.due_date
     AND current_user = 'authenticated' THEN
    RAISE EXCEPTION 'invoices.due_date is changed only through change_invoice_due_date() — later only, and recorded.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.referral_discount IS DISTINCT FROM OLD.referral_discount
     AND current_user = 'authenticated' THEN
    RAISE EXCEPTION 'invoices.referral_discount is worked out when the invoice is made, never edited.'
      USING ERRCODE = 'check_violation';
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
    SELECT i.id,i.parent_id,i.billing_month,i.gross_amount,i.package_applied,i.referral_discount,i.credit_applied,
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
