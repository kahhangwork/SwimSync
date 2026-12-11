-- ============================================================
-- A price Correction may not rewrite a billed month (BACKLOG Wave 10 #11).
--
-- set_class_terms(p_correct_in_place => true) rewrites the latest class_rates
-- row on or before v_from, but its sealed-month and paid-payout refusals
-- checked only v_from's own month. A class whose only row starts 2000-01-01
-- (prod) could have every sealed month re-valued by "Fixing a mistake".
-- New: a correction is refused when the row it rewrites started in or before
-- a sealed billing_periods month, or a paid coach_payouts month; the message
-- points to "A change from today". A typo fix on a row started after the
-- last billed month still works. Change-from-today is untouched.
-- Body copied from the live pg_get_functiondef (§7.40; local md5 == prod,
-- b7767f3e…). Signature, SECURITY DEFINER, search_path and ACL unchanged.
-- Rollback: supabase/rollback/20261212000100_correction_sealed_month_guard_DOWN.sql
-- ============================================================

CREATE OR REPLACE FUNCTION public.set_class_terms(p_class_id uuid, p_title text, p_day_of_week day_of_week, p_start_time time without time zone, p_end_time time without time zone, p_location_name text, p_price_per_lesson numeric, p_coach_id uuid, p_effective_from date DEFAULT NULL::date, p_correct_in_place boolean DEFAULT false, p_location_address text DEFAULT NULL::text, p_location_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor    UUID := auth.uid();
  v_tenant   UUID;
  v_from     DATE := COALESCE(p_effective_from, today_sg());
  v_cur      RECORD;
  v_old      JSONB;
  v_month    TEXT;
  v_row_from DATE;
  v_row_month TEXT;
  v_since    TEXT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  v_tenant := class_tenant(p_class_id);
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;
  -- 20260927000500: additive area checks, one per group that actually
  -- changes (ROLES_PERMISSIONS_PLAN.md §5.3 2). The platform admin keeps its
  -- arm (P7). A call that changes nothing still needs one of the two.
  IF NOT is_platform_admin() THEN
    IF NOT (has_admin_area(v_tenant, 'operations', 'edit') OR has_admin_area(v_tenant, 'pricing', 'edit')) THEN
      RAISE EXCEPTION 'not permitted to edit this class';
    END IF;
    IF EXISTS (SELECT 1 FROM classes c WHERE c.id = p_class_id AND (
             c.title       IS DISTINCT FROM p_title
          OR c.day_of_week IS DISTINCT FROM p_day_of_week
          OR c.start_time  IS DISTINCT FROM p_start_time
          OR c.end_time    IS DISTINCT FROM p_end_time
          OR c.coach_id    IS DISTINCT FROM p_coach_id
          OR (p_location_id IS NOT NULL AND c.location_id IS DISTINCT FROM p_location_id)))
       AND NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
      RAISE EXCEPTION 'your role can change this class''s price but not its schedule, coach or location';
    END IF;
    IF (SELECT r.price_per_lesson FROM class_rate_on(p_class_id, COALESCE(p_effective_from, today_sg())) r)
         IS DISTINCT FROM p_price_per_lesson
       AND NOT has_admin_area(v_tenant, 'pricing', 'edit') THEN
      RAISE EXCEPTION 'your role can change this class''s schedule but not its price';
    END IF;
  END IF;

  IF p_price_per_lesson IS NULL OR p_price_per_lesson < 0 THEN
    RAISE EXCEPTION 'price per lesson must be zero or more';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM coaches c WHERE c.id = p_coach_id AND c.tenant_id = v_tenant
  ) THEN
    RAISE EXCEPTION 'that coach does not belong to this business';
  END IF;

  IF p_coach_id IS DISTINCT FROM (SELECT c.coach_id FROM classes c WHERE c.id = p_class_id)
     AND EXISTS (
       SELECT 1 FROM class_shadow_coaches s
        WHERE s.class_id = p_class_id
          AND s.coach_id = p_coach_id
          AND s.effective_to IS NULL)
  THEN
    RAISE EXCEPTION
      'that coach is currently shadowing this class — end their shadow '
      'assignment first, then hand the class over. Their past shadow pay is '
      'kept either way.';
  END IF;

  IF v_from > today_sg() THEN
    RAISE EXCEPTION 'terms cannot start in the future (got %)', v_from;
  END IF;

  SELECT to_jsonb(c) INTO v_old FROM classes c WHERE c.id = p_class_id;

  -- The free-text columns are gone; location is set by FK only.  A NULL
  -- p_location_id (an old 11-arg positional caller) leaves the location unchanged.
  UPDATE classes
     SET title            = p_title,
         day_of_week      = p_day_of_week,
         start_time       = p_start_time,
         end_time         = p_end_time,
         location_id      = COALESCE(p_location_id, location_id),
         coach_id         = p_coach_id,
         updated_at       = NOW()  -- clock: stamp
   WHERE id = p_class_id;

  SELECT r.price_per_lesson, r.paid_coach_id
    INTO v_cur
    FROM class_rate_on(p_class_id, v_from) r;

  IF v_cur.price_per_lesson IS NOT DISTINCT FROM p_price_per_lesson
     AND v_cur.paid_coach_id IS NOT DISTINCT FROM p_coach_id THEN
    RETURN;
  END IF;

  v_month := to_char(v_from, 'YYYY-MM');

  IF EXISTS (
    SELECT 1 FROM billing_periods bp
     WHERE bp.tenant_id = v_tenant AND bp.billing_month >= v_month
  ) THEN
    RAISE EXCEPTION
      'cannot change terms from % — % or a later month has already been '
      'invoiced and sealed. Issue a credit note instead.', v_from, v_month;
  END IF;

  IF EXISTS (
    SELECT 1 FROM coach_payouts cp
     WHERE cp.tenant_id = v_tenant AND cp.status = 'paid'
       AND cp.period_month >= v_month
  ) THEN
    RAISE EXCEPTION
      'cannot change terms from % — a coach payout for % or later has already '
      'been paid. The correction will surface as an adjustment instead.',
      v_from, v_month;
  END IF;

  -- 20261212000100 (BACKLOG Wave 10 #11): a CORRECTION rewrites the row in
  -- force on v_from, which may have started long before v_month — the guards
  -- above see only v_month. Refuse when that row covers a sealed billing month
  -- or a paid coach-payout month; a typo fix on a row started after the last
  -- billed month still goes through. No row at all: the UPDATE below is a no-op.
  IF p_correct_in_place THEN
    SELECT MAX(r.effective_from) INTO v_row_from
      FROM class_rates r
     WHERE r.class_id = p_class_id AND r.effective_from <= v_from;
    v_row_month := to_char(v_row_from, 'YYYY-MM');
    -- seed_class_rate() dates a class's first row 2000-01-01; never show that.
    v_since := CASE WHEN v_row_from = DATE '2000-01-01' THEN 'the class was created'
                    ELSE sg_date_label(v_row_from, 'DD Mon YYYY') END;

    IF v_row_from IS NOT NULL AND EXISTS (
      SELECT 1 FROM billing_periods bp
       WHERE bp.tenant_id = v_tenant AND bp.billing_month >= v_row_month
    ) THEN
      RAISE EXCEPTION
        'cannot fix this as a mistake — the current price and coach have applied since %, '
        'and a month since then has already been invoiced and sealed. Choose '
        '"A change from today" instead, so billed months keep their price.',
        v_since;
    END IF;

    IF v_row_from IS NOT NULL AND EXISTS (
      SELECT 1 FROM coach_payouts cp
       WHERE cp.tenant_id = v_tenant AND cp.status = 'paid'
         AND cp.period_month >= v_row_month
    ) THEN
      RAISE EXCEPTION
        'cannot fix this as a mistake — the current terms have applied since %, '
        'and a coach payout since then has already been paid. Choose '
        '"A change from today" instead, so paid months keep their terms.',
        v_since;
    END IF;
  END IF;

  IF p_correct_in_place THEN
    UPDATE class_rates r
       SET price_per_lesson = p_price_per_lesson,
           paid_coach_id    = p_coach_id
     WHERE r.class_id = p_class_id
       AND r.effective_from = v_row_from;  -- the row the guard above checked
  ELSE
    INSERT INTO class_rates (class_id, price_per_lesson, paid_coach_id, effective_from)
    VALUES (p_class_id, p_price_per_lesson, p_coach_id, v_from)
    ON CONFLICT (class_id, effective_from)
    DO UPDATE SET price_per_lesson = EXCLUDED.price_per_lesson,
                  paid_coach_id    = EXCLUDED.paid_coach_id;
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value, tenant_id)
  VALUES (
    v_actor,
    CASE WHEN p_correct_in_place THEN 'class_terms_corrected'
         ELSE 'class_terms_changed' END,
    'Class',
    p_class_id,
    v_old,
    jsonb_build_object(
      'effective_from',   v_from,
      'price_per_lesson', p_price_per_lesson,
      'paid_coach_id',    p_coach_id,
      'class',            (SELECT to_jsonb(c) FROM classes c WHERE c.id = p_class_id)
    ),
    v_tenant
  );
END;
$function$;
