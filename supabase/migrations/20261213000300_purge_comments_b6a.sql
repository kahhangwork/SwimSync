CREATE OR REPLACE FUNCTION public.apply_cancel_reconcile(p_class_id uuid, p_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_touched UUID[];
BEGIN
  IF p_class_id IS NULL OR p_date IS NULL THEN
    RETURN;
  END IF;

  WITH del AS (
    DELETE FROM package_cancel_extensions pce
    WHERE pce.class_id = p_class_id
      AND pce.session_date = p_date
      AND NOT EXISTS (
        SELECT 1
        FROM lesson_sessions ls
        JOIN classes c ON c.id = ls.class_id
        JOIN student_class_enrolments e
          ON e.class_id = ls.class_id
         AND (e.enrolled_at   AT TIME ZONE 'Asia/Singapore')::date <= ls.session_date
         AND (e.unenrolled_at IS NULL
              OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= ls.session_date)
        WHERE ls.class_id = p_class_id
          AND ls.session_date = p_date
          AND ls.cancelled_at IS NOT NULL
          AND holiday_covering_package(e.student_id, ls.session_date, c.category_id, c.tenant_id)
              = pce.parent_package_id
      )
    RETURNING pce.parent_package_id
  ),
  ins AS (
    INSERT INTO package_cancel_extensions (parent_package_id, class_id, session_date, applied_days)
    SELECT DISTINCT
           holiday_covering_package(e.student_id, ls.session_date, c.category_id, c.tenant_id) AS pkg,
           p_class_id,
           p_date,
           t.holiday_extension_days
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
    JOIN student_class_enrolments e
      ON e.class_id = ls.class_id
     AND (e.enrolled_at   AT TIME ZONE 'Asia/Singapore')::date <= ls.session_date
     AND (e.unenrolled_at IS NULL
          OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= ls.session_date)
    JOIN parent_packages pp
      ON pp.id = holiday_covering_package(e.student_id, ls.session_date, c.category_id, c.tenant_id)
    JOIN tenants t ON t.id = c.tenant_id
    WHERE ls.class_id = p_class_id
      AND ls.session_date = p_date
      AND ls.cancelled_at IS NOT NULL
      AND t.holiday_extension_days > 0
    ON CONFLICT (parent_package_id, class_id, session_date) DO NOTHING
    RETURNING parent_package_id
  )
  SELECT array_agg(DISTINCT pid) INTO v_touched
  FROM (SELECT parent_package_id AS pid FROM del
        UNION
        SELECT parent_package_id FROM ins) u;

  IF v_touched IS NULL THEN
    RETURN;
  END IF;

  PERFORM 1 FROM parent_packages WHERE id = ANY(v_touched) ORDER BY id FOR UPDATE;

  UPDATE parent_packages pp SET
    cancel_extension_days = COALESCE(
      (SELECT SUM(applied_days) FROM package_cancel_extensions WHERE parent_package_id = pp.id), 0)::int,
    expires_on = package_effective_end(
      COALESCE(pp.carried_over_start, pp.start_date), pp.validity_weeks,
      pp.holiday_extension_days,
      COALESCE((SELECT SUM(applied_days) FROM package_cancel_extensions WHERE parent_package_id = pp.id), 0)::int,
      pp.manual_extension_days)
  WHERE pp.id = ANY(v_touched)
    AND pp.start_date IS NOT NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_holiday_reconcile(p_dates date[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_touched UUID[];
BEGIN
  IF p_dates IS NULL OR array_length(p_dates, 1) IS NULL THEN
    RETURN;
  END IF;

  WITH del AS (
    DELETE FROM package_holiday_extensions phe
    WHERE phe.holiday_date = ANY(p_dates)
      AND NOT EXISTS (
        SELECT 1
        FROM attendance a
        JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
        JOIN classes c          ON c.id  = ls.class_id
        WHERE a.status = 'holiday'
          AND ls.session_date = phe.holiday_date
          AND holiday_covering_package(a.student_id, ls.session_date, c.category_id, c.tenant_id) = phe.parent_package_id
      )
    RETURNING phe.parent_package_id
  ),
  ins AS (
    INSERT INTO package_holiday_extensions (parent_package_id, holiday_date, applied_days)
    SELECT DISTINCT
           holiday_covering_package(a.student_id, ls.session_date, c.category_id, c.tenant_id) AS pkg,
           ls.session_date,
           t.holiday_extension_days
    FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c          ON c.id  = ls.class_id
    JOIN parent_packages pp ON pp.id = holiday_covering_package(a.student_id, ls.session_date, c.category_id, c.tenant_id)
    JOIN tenants t          ON t.id  = pp.tenant_id
    WHERE a.status = 'holiday'
      AND ls.session_date = ANY(p_dates)
      AND t.holiday_extension_days > 0
    ON CONFLICT (parent_package_id, holiday_date) DO NOTHING
    RETURNING parent_package_id
  )
  SELECT array_agg(DISTINCT pid) INTO v_touched
  FROM (SELECT parent_package_id AS pid FROM del
        UNION
        SELECT parent_package_id FROM ins) u;

  IF v_touched IS NULL THEN
    RETURN;
  END IF;

  PERFORM 1 FROM parent_packages WHERE id = ANY(v_touched) ORDER BY id FOR UPDATE;

  UPDATE parent_packages pp SET
    holiday_extension_days = COALESCE(
      (SELECT SUM(applied_days) FROM package_holiday_extensions WHERE parent_package_id = pp.id), 0)::int,
    expires_on = package_effective_end(
      COALESCE(pp.carried_over_start, pp.start_date), pp.validity_weeks,
      COALESCE((SELECT SUM(applied_days) FROM package_holiday_extensions WHERE parent_package_id = pp.id), 0)::int,
      pp.cancel_extension_days,
      pp.manual_extension_days)
  WHERE pp.id = ANY(v_touched)
    AND pp.start_date IS NOT NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_referral_reward()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_reward_id uuid;
  v_type  text;
  v_value numeric;
  v_disc  numeric;
BEGIN
  IF NEW.carried_over_start IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT rr.id INTO v_reward_id
  FROM referral_rewards rr
  WHERE rr.parent_id = NEW.parent_id
    AND rr.tenant_id = NEW.tenant_id
    AND (rr.expires_at IS NULL OR rr.expires_at > app_now())
    AND (
      rr.status = 'available'
      OR (
        rr.status = 'reserved'
        AND NEW.status IN ('pending', 'active')
        AND EXISTS (
          SELECT 1 FROM parent_packages pp
          WHERE pp.id = rr.reserved_package_id
            AND pp.id <> NEW.id
            AND pp.parent_id = NEW.parent_id
            AND pp.tenant_id = NEW.tenant_id
            AND pp.student_id IS NOT DISTINCT FROM NEW.student_id
            AND pp.status = 'pending'
            AND pp.offered_by IS NOT NULL
            AND pp.paid_claimed_at IS NULL
        )
      )
    )
  ORDER BY rr.earned_at, rr.id
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF v_reward_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT dt.discount_type, dt.discount_value INTO v_type, v_value
    FROM referral_discount_for(NEW.product_id) dt;
  v_disc := referral_discount_amount(v_type, v_value, NEW.total_value);

  IF v_disc <= 0 THEN
    RETURN NEW;
  END IF;

  NEW.discount_amount    := v_disc;
  NEW.amount_payable     := NEW.total_value - v_disc;
  NEW.referral_reward_id := v_reward_id;

  UPDATE referral_rewards
     SET status = 'reserved', reserved_package_id = NEW.id
   WHERE id = v_reward_id;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.assert_class_retirable(p_class_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_title  TEXT;
  v_names  TEXT;
  v_dates  DATE[];
BEGIN
  SELECT c.tenant_id, c.title
    INTO v_tenant, v_title
    FROM classes c
   WHERE c.id = p_class_id;

  IF v_tenant IS NULL THEN
    RETURN;
  END IF;

  SELECT string_agg(DISTINCT s.full_name, ', ' ORDER BY s.full_name)
    INTO v_names
    FROM student_class_enrolments e
    JOIN students s ON s.id = e.student_id
   WHERE e.class_id = p_class_id
     AND (e.is_active
          OR e.unenrolled_at IS NULL
          OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date > today_sg());

  IF v_names IS NOT NULL THEN
    RAISE EXCEPTION
      '% still has children on its roster: %. Remove each of them from the class first (Students → Remove from class), which records the date they left. Nothing is closed for you — the leave date decides what they are billed.',
      v_title, v_names;
  END IF;

  SELECT string_agg(b.label, ', ' ORDER BY b.label)
    INTO v_names
    FROM (
      SELECT s.full_name || ' on ' || sg_date_label(tb.session_date, 'DD Mon YYYY') AS label
        FROM trial_bookings tb
        JOIN students s ON s.id = tb.student_id
       WHERE tb.class_id = p_class_id
         AND tb.cancelled_at IS NULL
         AND tb.session_date >= today_sg()
      UNION ALL
      SELECT s.full_name || ' on ' || sg_date_label(mb.session_date, 'DD Mon YYYY')
        FROM makeup_bookings mb
        JOIN students s ON s.id = mb.student_id
       WHERE mb.class_id = p_class_id
         AND mb.cancelled_at IS NULL
         AND mb.session_date >= today_sg()
    ) b;

  IF v_names IS NOT NULL THEN
    RAISE EXCEPTION
      '% has guests booked into lessons that have not happened yet: %. Cancel those bookings first, or wait until the lessons have been taught and marked.',
      v_title, v_names;
  END IF;

  v_dates := class_unmarked_lesson_dates(p_class_id);

  IF array_length(v_dates, 1) IS NOT NULL THEN
    RAISE EXCEPTION
      '% has lessons still waiting to be marked: %. Mark them before retiring the class — an unmarked lesson blocks the whole month from being billed, with no override, and an inactive class disappears from the coach''s screens.',
      v_title,
      (SELECT string_agg(sg_date_label(d, 'DD Mon YYYY'), ', ' ORDER BY d)
         FROM unnest(v_dates) AS d);
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.assert_class_runs_on(p_class_id uuid, p_date date)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_class_day day_of_week;
  v_title     TEXT;
  v_date_day  TEXT;
BEGIN
  SELECT c.day_of_week, c.title
    INTO v_class_day, v_title
    FROM classes c
   WHERE c.id = p_class_id;

  IF v_class_day IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  v_date_day := (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
                )[EXTRACT(DOW FROM p_date)::int + 1];

  IF v_date_day <> v_class_day::text THEN
    RAISE EXCEPTION
      '% runs on a %, but % is a %. If the lesson genuinely moved, your business''s admin can schedule it as an extra lesson.',
      v_title, v_class_day, sg_date_label(p_date, 'DD Mon YYYY'), v_date_day;
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.assign_parent_package_reference()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.tenant_id IS NULL THEN
    RAISE EXCEPTION
      'package reference cannot be minted before tenant_id is set — trigger order broken (expected trg_parent_package_reference to fire AFTER trg_parent_package_lifecycle)'
      USING ERRCODE = 'check_violation';
  END IF;

  NEW.reference_number := next_package_ref(
    NEW.tenant_id,
    to_char(NEW.requested_at AT TIME ZONE 'Asia/Singapore', 'YYYY')
  );

  NEW.public_token := encode(extensions.gen_random_bytes(16), 'hex');

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.audit_log_tenant_of(p_entity_type text, p_entity_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
BEGIN
  CASE p_entity_type
    WHEN 'Student' THEN
      SELECT s.tenant_id INTO v_tenant FROM students s WHERE s.id = p_entity_id;
    WHEN 'Class' THEN
      SELECT c.tenant_id INTO v_tenant FROM classes c WHERE c.id = p_entity_id;
    WHEN 'lesson_session' THEN
      SELECT c.tenant_id INTO v_tenant
        FROM lesson_sessions ls
        JOIN classes c ON c.id = ls.class_id
       WHERE ls.id = p_entity_id;
    WHEN 'Profile' THEN
      SELECT p.tenant_id INTO v_tenant FROM profiles p WHERE p.id = p_entity_id;
    WHEN 'Coach' THEN
      SELECT c.tenant_id INTO v_tenant FROM coaches c WHERE c.id = p_entity_id;
    WHEN 'credit_note' THEN
      SELECT cn.tenant_id INTO v_tenant FROM credit_notes cn WHERE cn.id = p_entity_id;
    WHEN 'ParentTenant' THEN
      v_tenant := NULL;
    WHEN 'Tenant' THEN
      v_tenant := p_entity_id;
    WHEN 'TenantRole' THEN
      SELECT r.tenant_id INTO v_tenant FROM tenant_roles r WHERE r.id = p_entity_id;
    WHEN 'parent_package' THEN
      SELECT pp.tenant_id INTO v_tenant FROM parent_packages pp WHERE pp.id = p_entity_id;
    WHEN 'referral' THEN
      SELECT r.tenant_id INTO v_tenant FROM referrals r WHERE r.id = p_entity_id;
    ELSE
      RAISE EXCEPTION
        'audit_log: no tenant derivation for entity_type %. Add one to '
        'audit_log_tenant_of() — a row with no tenant is readable by the '
        'platform admin and by nobody else (20260804000300).', p_entity_type;
  END CASE;

  RETURN v_tenant;
END;
$function$;

CREATE OR REPLACE FUNCTION public.audit_student_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor UUID;
BEGIN
  SELECT p.id INTO v_actor FROM profiles p WHERE p.id = auth.uid();

  IF v_actor IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (v_actor, 'student_updated', 'Student', NEW.id,
          to_jsonb(OLD), to_jsonb(NEW));

  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_package_reconcile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM apply_cancel_reconcile(NEW.class_id, NEW.session_date);
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM apply_cancel_reconcile(OLD.class_id, OLD.session_date);
  ELSE
    PERFORM apply_cancel_reconcile(OLD.class_id, OLD.session_date);
    IF NEW.class_id IS DISTINCT FROM OLD.class_id
       OR NEW.session_date IS DISTINCT FROM OLD.session_date THEN
      PERFORM apply_cancel_reconcile(NEW.class_id, NEW.session_date);
    END IF;
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.check_admin_role_present()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_profile UUID;
BEGIN
  IF TG_TABLE_NAME = 'tenants' THEN
    v_profile := OLD.owner_profile_id;
  ELSE
    v_profile := NEW.id;
  END IF;
  IF v_profile IS NOT NULL AND EXISTS (
       SELECT 1 FROM profiles p
        WHERE p.id = v_profile
          AND p.role = 'tenant_admin'
          AND p.admin_role_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM tenants t
                           WHERE t.id = p.tenant_id AND t.owner_profile_id = p.id)) THEN
    RAISE EXCEPTION 'every co-admin must hold a role (profile %)', v_profile
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.claim_invoice_email(p_invoice_id uuid, p_manual boolean DEFAULT false)
 RETURNS TABLE(claimed_at timestamp with time zone, prior_state text)
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_state TEXT;
BEGIN
  SELECT email_delivery_state(i.invoice_email_sent_at, i.invoice_email_claimed_at)
    INTO v_state
    FROM invoices i WHERE i.id = p_invoice_id
    FOR UPDATE;

  IF v_state IN ('UNSENT', 'RETRYABLE') OR (p_manual AND v_state = 'MAY_HAVE_SENT') THEN
    UPDATE invoices SET invoice_email_claimed_at = now() WHERE id = p_invoice_id; -- clock-real: invoice email claim lease is real time, never a calendar decision
    claimed_at := now(); -- clock-real: invoice email claim lease is real time, never a calendar decision
    prior_state := v_state;
    RETURN NEXT;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.class_unmarked_lesson_dates(p_class_id uuid)
 RETURNS date[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
           array_agg(DISTINCT p.session_date ORDER BY p.session_date),
           '{}'::DATE[]
         )
    FROM class_unmarked_lesson_pairs(p_class_id) p;
$function$;

CREATE OR REPLACE FUNCTION public.class_unmarked_lesson_pairs(p_class_id uuid)
 RETURNS TABLE(session_date date, student_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH cls AS (
    SELECT c.id, c.tenant_id, c.day_of_week
      FROM classes c
     WHERE c.id = p_class_id
  ),
  win AS (
    SELECT markable_floor((SELECT tenant_id FROM cls)) AS floor_date,
           today_sg()                                  AS today_date
  ),
  candidate_dates AS (
    SELECT d::date AS session_date
      FROM win w,
           generate_series(w.floor_date, w.today_date, INTERVAL '1 day') AS d
     WHERE (ARRAY['sunday','monday','tuesday','wednesday','thursday',
                  'friday','saturday'])[EXTRACT(DOW FROM d)::int + 1]
           = (SELECT day_of_week::text FROM cls)
    UNION
    SELECT ls.session_date
      FROM lesson_sessions ls, win w
     WHERE ls.class_id = p_class_id
       AND ls.session_date BETWEEN w.floor_date AND w.today_date
  ),
  expected AS (
    SELECT cd.session_date, e.student_id
      FROM candidate_dates cd
      JOIN student_class_enrolments e
        ON e.class_id = p_class_id
       AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date <= cd.session_date
       AND (e.unenrolled_at IS NULL
            OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= cd.session_date)
     WHERE NOT EXISTS (
       SELECT 1 FROM lesson_sessions ls
        WHERE ls.class_id = p_class_id
          AND ls.session_date = cd.session_date
          AND ls.cancelled_at IS NOT NULL
     )
    UNION
    SELECT tb.session_date, tb.student_id
      FROM trial_bookings tb
      JOIN candidate_dates cd ON cd.session_date = tb.session_date
     WHERE tb.class_id = p_class_id
       AND tb.cancelled_at IS NULL
    UNION
    SELECT mb.session_date, mb.student_id
      FROM makeup_bookings mb
      JOIN candidate_dates cd ON cd.session_date = mb.session_date
     WHERE mb.class_id = p_class_id
       AND mb.cancelled_at IS NULL
  )
  SELECT x.session_date, x.student_id
    FROM expected x
   WHERE NOT EXISTS (
     SELECT 1
       FROM lesson_sessions ls
       JOIN attendance a
         ON a.lesson_session_id = ls.id
        AND a.student_id = x.student_id
      WHERE ls.class_id = p_class_id
        AND ls.session_date = x.session_date
   );
$function$;

CREATE OR REPLACE FUNCTION public.disable_coach(p_coach_id uuid, p_replacement_coach_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_coach       coaches%ROWTYPE;
  v_owner       UUID;
  v_class       RECORD;
  v_price       NUMERIC;
  v_class_names TEXT;
  v_reassigned  UUID[] := '{}';
BEGIN
  SELECT * INTO v_coach FROM coaches WHERE id = p_coach_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such coach';
  END IF;

  IF NOT has_admin_area(v_coach.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'not permitted to manage coaches for this business';
  END IF;

  IF v_coach.disabled_at IS NOT NULL THEN
    RETURN;
  END IF;

  SELECT t.owner_profile_id INTO v_owner
    FROM tenants t WHERE t.id = v_coach.tenant_id;
  IF v_coach.profile_id IS NOT DISTINCT FROM v_owner AND NOT EXISTS (
    SELECT 1 FROM coaches c
     WHERE c.tenant_id = v_coach.tenant_id
       AND c.id <> p_coach_id
       AND c.disabled_at IS NULL
  ) THEN
    RAISE EXCEPTION
      'this is the owner''s coach account and the business''s only active '
      'coach — hire another coach before disabling it';
  END IF;

  IF p_replacement_coach_id IS NOT NULL THEN
    IF p_replacement_coach_id = p_coach_id THEN
      RAISE EXCEPTION 'a coach cannot be their own replacement';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM coaches c
       WHERE c.id = p_replacement_coach_id
         AND c.tenant_id = v_coach.tenant_id
         AND c.disabled_at IS NULL
    ) THEN
      RAISE EXCEPTION
        'the replacement must be an active coach of this business';
    END IF;
  END IF;

  SELECT string_agg(c.title, ', ' ORDER BY c.title) INTO v_class_names
    FROM classes c
   WHERE c.coach_id = p_coach_id AND c.is_active;
  IF v_class_names IS NOT NULL AND p_replacement_coach_id IS NULL THEN
    RAISE EXCEPTION
      'this coach still teaches: %. Choose a replacement coach — the classes '
      'are handed over and the coach disabled in one step.', v_class_names;
  END IF;

  FOR v_class IN
    SELECT c.* FROM classes c
     WHERE c.coach_id = p_coach_id AND c.is_active
     ORDER BY c.title
  LOOP
    SELECT r.price_per_lesson INTO v_price
      FROM class_rate_on(v_class.id, today_sg()) r;
    PERFORM set_class_terms(
      v_class.id,
      v_class.title,
      v_class.day_of_week,
      v_class.start_time,
      v_class.end_time,
      NULL,
      COALESCE(v_price, v_class.price_per_lesson),
      p_replacement_coach_id,
      NULL,
      FALSE,
      NULL,
      v_class.location_id
    );
    v_reassigned := v_reassigned || v_class.id;
  END LOOP;

  UPDATE class_shadow_coaches
     SET effective_to = GREATEST(effective_from, today_sg()),
         ended_by     = auth.uid(),
         ended_at     = NOW() -- clock: stamp
   WHERE coach_id = p_coach_id AND effective_to IS NULL;

  DELETE FROM session_coaches sc
   USING lesson_sessions ls
   WHERE ls.id = sc.lesson_session_id
     AND sc.coach_id = p_coach_id
     AND ls.session_date > today_sg();

  UPDATE coaches SET disabled_at = NOW() WHERE id = p_coach_id; -- clock: stamp

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (auth.uid(), 'coach_disabled', 'Coach', p_coach_id,
          jsonb_build_object('disabled_at', NULL),
          jsonb_build_object(
            'disabled_at',           NOW(), -- clock: stamp
            'replacement_coach_id',  p_replacement_coach_id,
            'classes_reassigned',    to_jsonb(v_reassigned)));
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_category_default_product()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_product package_products%ROWTYPE;
BEGIN
  IF NEW.default_product_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.default_product_id IS NOT DISTINCT FROM OLD.default_product_id THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_product FROM package_products WHERE id = NEW.default_product_id;
  IF v_product.id IS NULL OR v_product.tenant_id <> NEW.tenant_id THEN
    RAISE EXCEPTION 'A category default must be a package of this business.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NOT v_product.is_active THEN
    RAISE EXCEPTION 'A retired package cannot be a default.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF v_product.category_id IS NOT NULL AND v_product.category_id <> NEW.id THEN
    RAISE EXCEPTION 'That package belongs to a different category.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_class_capacity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cap   smallint;
  v_taken integer;
  v_title text;
BEGIN
  IF NOT NEW.is_active THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.is_active AND OLD.class_id = NEW.class_id THEN RETURN NEW; END IF;
  v_cap := class_effective_capacity(NEW.class_id);
  IF v_cap IS NULL THEN RETURN NEW; END IF;
  PERFORM 1 FROM classes WHERE id = NEW.class_id FOR UPDATE;
  SELECT count(*) INTO v_taken FROM student_class_enrolments e
   WHERE e.class_id = NEW.class_id AND e.is_active
     AND e.id <> NEW.id AND e.student_id <> NEW.student_id;
  IF v_taken >= v_cap THEN
    SELECT title INTO v_title FROM classes WHERE id = NEW.class_id;
    RAISE EXCEPTION '% is full (% of %) — free a place or raise the class''s maximum first',
      v_title, v_taken, v_cap;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.enforce_enrolment_schedule()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_day        day_of_week;
  v_start      TIME;
  v_end        TIME;
  v_title      TEXT;
  v_own_active BOOLEAN;
  v_clash      TEXT;
BEGIN
  SELECT c.day_of_week, c.start_time, c.end_time, c.title, c.is_active
    INTO v_day, v_start, v_end, v_title, v_own_active
    FROM classes c
   WHERE c.id = NEW.class_id
     FOR UPDATE;

  IF v_day IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  IF NOT v_own_active THEN
    RAISE EXCEPTION
      '% has been retired — restore it on the Classes page before enrolling anyone',
      v_title;
  END IF;

  SELECT string_agg(c2.title, ', ' ORDER BY c2.title)
    INTO v_clash
    FROM student_class_enrolments e2
    JOIN classes c2 ON c2.id = e2.class_id
   WHERE e2.student_id = NEW.student_id
     AND e2.is_active
     AND e2.id       <> NEW.id
     AND e2.class_id <> NEW.class_id
     AND c2.day_of_week = v_day
     AND c2.start_time < v_end
     AND v_start       < c2.end_time;

  IF v_clash IS NOT NULL THEN
    RAISE EXCEPTION
      '% clashes with % — a child cannot be in two classes at the same time. '
      'Remove them from one first.',
      v_title, v_clash;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_enrolment_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_student_tenant UUID;
  v_class_tenant   UUID;
BEGIN
  SELECT tenant_id INTO v_student_tenant FROM students WHERE id = NEW.student_id;
  SELECT tenant_id INTO v_class_tenant   FROM classes  WHERE id = NEW.class_id;

  IF v_student_tenant IS DISTINCT FROM v_class_tenant THEN
    RAISE EXCEPTION
      'cross-tenant enrolment refused: student % is in tenant %, class % is in tenant %',
      NEW.student_id, v_student_tenant, NEW.class_id, v_class_tenant;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_holiday_admin_only()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_touches_holiday BOOLEAN;
  v_session UUID;
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  v_touches_holiday :=
       (TG_OP = 'INSERT' AND NEW.status = 'holiday')
    OR (TG_OP = 'UPDATE' AND (NEW.status = 'holiday' OR OLD.status = 'holiday'))
    OR (TG_OP = 'DELETE' AND OLD.status = 'holiday');

  IF v_touches_holiday THEN
    v_session := COALESCE(NEW.lesson_session_id, OLD.lesson_session_id);
    IF NOT (is_platform_admin() OR has_admin_area(session_tenant(v_session), 'operations', 'edit')) THEN
      RAISE EXCEPTION 'Only a tenant admin can set or clear a public-holiday mark.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_parent_package_lifecycle()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_product package_products%ROWTYPE;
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

    NEW.tenant_id       := v_product.tenant_id;
    NEW.name            := v_product.name;
    NEW.category_id     := v_product.category_id;
    NEW.lesson_count    := v_product.lesson_count;
    NEW.rate_per_lesson := v_product.rate_per_lesson;
    NEW.validity_months := v_product.validity_months;
    NEW.validity_weeks  := v_product.validity_weeks;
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
      NEW.expires_on   := package_effective_end(COALESCE(NEW.carried_over_start, NEW.start_date), NEW.validity_weeks,
                                                 NEW.holiday_extension_days,
                                                 NEW.cancel_extension_days,
                                                 NEW.manual_extension_days);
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
      NEW.expires_on   := package_effective_end(COALESCE(NEW.carried_over_start, NEW.start_date), NEW.validity_weeks,
                                                 NEW.holiday_extension_days,
                                                 NEW.cancel_extension_days,
                                                 NEW.manual_extension_days);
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

CREATE OR REPLACE FUNCTION public.guard_attendance_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_date         DATE;
  v_tenant       UUID;
  v_cancelled_at TIMESTAMPTZ;
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM attendance a
     WHERE a.lesson_session_id = NEW.lesson_session_id
       AND a.student_id = NEW.student_id
  ) THEN
    RETURN NEW;
  END IF;

  SELECT ls.session_date, c.tenant_id, ls.cancelled_at
    INTO v_date, v_tenant, v_cancelled_at
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
   WHERE ls.id = NEW.lesson_session_id;

  IF v_date IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION
      'That lesson (%) was cancelled by your business''s admin. Restore it on the admin panel before recording attendance.',
      sg_date_label(v_date, 'DD Mon YYYY');
  END IF;

  PERFORM assert_markable_date(v_date, v_tenant);

  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.guard_class_retirement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.is_active AND NOT NEW.is_active THEN
    PERFORM assert_class_retirable(NEW.id);
  ELSIF NOT OLD.is_active AND NOT NEW.is_active
        AND NEW.deactivated_at IS DISTINCT FROM OLD.deactivated_at THEN
    RAISE EXCEPTION
      'a retired class''s retirement date cannot be changed — reactivate it first if it is running again, then retire it afresh';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_package_draw_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant     UUID;
  v_date       DATE;
  v_pkg        RECORD;
  v_left_now   INTEGER;
  v_left_after INTEGER;
  v_found      INTEGER := 0;
  v_first_date DATE;
  v_first_kid  TEXT;
  v_first_cls  TEXT;
  v_refuse     BOOLEAN := false;
BEGIN
  IF NEW.status NOT IN ('present', 'trial_paid') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM attendance a
                WHERE a.lesson_session_id = NEW.lesson_session_id AND a.student_id = NEW.student_id) THEN
      RETURN NEW;
    END IF;
  ELSIF OLD.status IN ('present', 'trial_paid') THEN
    RETURN NEW;
  END IF;

  BEGIN
    SELECT c.tenant_id, ls.session_date INTO v_tenant, v_date
      FROM lesson_sessions ls JOIN classes c ON c.id = ls.class_id
     WHERE ls.id = NEW.lesson_session_id;
    IF v_tenant IS NULL THEN
      RETURN NEW;
    END IF;

    SELECT pp.id, pp.parent_id, pp.category_id, pp.start_date, pp.expires_on,
           pp.rate_per_lesson, pp.value_remaining, pp.student_id
      INTO v_pkg
      FROM package_candidates_for(NEW.lesson_session_id, NEW.student_id) c
      JOIN parent_packages pp ON pp.id = c.package_id
     WHERE c.value_remaining >= c.rate
     ORDER BY c.draw_rank
     LIMIT 1;
    IF v_pkg.id IS NULL THEN
      RETURN NEW;
    END IF;

    v_left_now   := floor(v_pkg.value_remaining / v_pkg.rate_per_lesson)::INTEGER;
    v_left_after := v_left_now - 1;

    SELECT count(*),
           (array_agg(q.session_date ORDER BY q.session_date, q.full_name, q.title))[1],
           (array_agg(q.full_name    ORDER BY q.session_date, q.full_name, q.title))[1],
           (array_agg(q.title        ORDER BY q.session_date, q.full_name, q.title))[1]
      INTO v_found, v_first_date, v_first_kid, v_first_cls
      FROM (
        SELECT p.session_date, s.full_name, c.title
          FROM classes c
          CROSS JOIN LATERAL class_unmarked_lesson_pairs(c.id) p
          JOIN students s ON s.id = p.student_id
         WHERE c.tenant_id = v_tenant
           AND (EXISTS (SELECT 1 FROM student_class_enrolments e JOIN parent_students ps ON ps.student_id = e.student_id
                         WHERE e.class_id = c.id AND ps.parent_id = v_pkg.parent_id)
                OR EXISTS (SELECT 1 FROM makeup_bookings mb JOIN parent_students ps ON ps.student_id = mb.student_id
                            WHERE mb.class_id = c.id AND ps.parent_id = v_pkg.parent_id AND mb.cancelled_at IS NULL)
                OR EXISTS (SELECT 1 FROM trial_bookings tb JOIN parent_students ps ON ps.student_id = tb.student_id
                            WHERE tb.class_id = c.id AND ps.parent_id = v_pkg.parent_id AND tb.cancelled_at IS NULL))
           AND (c.deactivated_at IS NULL
                OR p.session_date <= (c.deactivated_at AT TIME ZONE 'Asia/Singapore')::date)
           AND EXISTS (SELECT 1 FROM parent_students ps
                        WHERE ps.student_id = p.student_id AND ps.parent_id = v_pkg.parent_id)
           AND (v_pkg.student_id IS NULL OR p.student_id = v_pkg.student_id)
           AND p.session_date <  v_date
           AND p.session_date >= markable_floor(v_tenant)
           AND p.session_date >= v_pkg.start_date
           AND p.session_date <= v_pkg.expires_on
           AND NOT EXISTS (SELECT 1 FROM lesson_sessions lx
                            WHERE lx.class_id = c.id AND lx.session_date = p.session_date
                              AND lx.cancelled_at IS NOT NULL)
           AND (v_pkg.category_id IS NULL
                OR v_pkg.category_id = COALESCE(
                     (SELECT mb.category_id FROM makeup_bookings mb
                       WHERE mb.student_id = p.student_id AND mb.class_id = c.id
                         AND mb.session_date = p.session_date AND mb.cancelled_at IS NULL
                       ORDER BY mb.booked_at LIMIT 1),
                     c.category_id))
         ORDER BY p.session_date, s.full_name, c.title
         LIMIT v_left_after + 1
      ) q;

    v_refuse := v_found > v_left_after;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'guard_package_draw_order failed open for lesson % student %: % (%)',
      NEW.lesson_session_id, NEW.student_id, SQLERRM, SQLSTATE;
    RETURN NEW;
  END;

  IF v_refuse THEN
    RAISE EXCEPTION '%', format(
      'Mark %s first — the package has %s lesson%s left. (%s · %s) Nothing was saved.',
      sg_date_label(v_first_date, 'FMDD Mon'), v_left_now, CASE WHEN v_left_now = 1 THEN '' ELSE 's' END,
      COALESCE(v_first_kid, 'a sibling'), COALESCE(v_first_cls, 'another class'))
      USING ERRCODE = 'PK001';
  END IF;
  RETURN NEW;
END;
$function$;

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

CREATE OR REPLACE FUNCTION public.guard_session_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.off_schedule_reason IS NOT NULL THEN
    RAISE EXCEPTION
      'An off-schedule lesson is scheduled by your business''s admin, not recorded directly.';
  END IF;

  IF TG_OP = 'UPDATE'
     AND NEW.off_schedule_reason IS DISTINCT FROM OLD.off_schedule_reason THEN
    RAISE EXCEPTION
      'An off-schedule lesson is scheduled by your business''s admin, not recorded directly.';
  END IF;

  IF TG_OP = 'INSERT'
     AND (NEW.cancelled_at IS NOT NULL
          OR NEW.cancelled_by IS NOT NULL
          OR NEW.cancellation_reason IS NOT NULL
          OR NEW.status = 'cancelled') THEN
    RAISE EXCEPTION
      'A lesson is cancelled or restored by your business''s admin, not recorded directly.';
  END IF;

  IF TG_OP = 'UPDATE'
     AND (NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at
          OR NEW.cancelled_by IS DISTINCT FROM OLD.cancelled_by
          OR NEW.cancellation_reason IS DISTINCT FROM OLD.cancellation_reason
          OR (NEW.status = 'cancelled') <> (OLD.status = 'cancelled')) THEN
    RAISE EXCEPTION
      'A lesson is cancelled or restored by your business''s admin, not recorded directly.';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.session_date IS NOT DISTINCT FROM OLD.session_date THEN
    RETURN NEW;
  END IF;

  SELECT c.tenant_id INTO v_tenant FROM classes c WHERE c.id = NEW.class_id;

  PERFORM assert_markable_date(NEW.session_date, v_tenant);

  IF TG_OP = 'INSERT' OR OLD.off_schedule_reason IS NULL THEN
    PERFORM assert_class_runs_on(NEW.class_id, NEW.session_date);
  END IF;

  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.guard_tenant_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_map CONSTANT JSONB := '{
    "display_name":"profile","slug":"profile","logo_url":"profile","join_code":"profile",
    "paynow_qr_url":"billing","paynow_uen":"billing","paynow_mobile":"billing",
    "auto_invoice_enabled":"billing","invoice_run_day":"billing","invoice_payment_days":"billing",
    "rain_pays_coach":"wages","wage_run_day":"wages",
    "low_package_lessons":"packages","package_expiry_warning_days":"packages",
    "default_package_product_id":"packages","holiday_extension_days":"packages",
    "referral_enabled":"packages","referral_discount_type":"packages",
    "referral_discount_value":"packages","referral_reward_expiry_days":"packages",
    "updated_at":"any",
    "id":"nobody","created_at":"nobody","owner_profile_id":"nobody","suspended_at":"nobody",
    "credit_note_counter":"nobody","invoice_counter":"nobody","package_counter":"nobody"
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
    ELSIF NOT is_platform_admin() AND NOT has_admin_area(NEW.id, v_area::admin_area, 'edit') THEN
      RAISE EXCEPTION 'your role cannot change % settings (tenants.%)', v_area, v_col
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_attendance_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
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
  IF OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;

  SELECT ii.id, ii.amount, ii.invoice_id, i.parent_id, i.tenant_id, ii.student_name
  INTO   v_item_id, v_item_amount, v_invoice_id, v_parent_id, v_tenant_id, v_student_name
  FROM   invoice_items ii
  JOIN   invoices      i ON i.id = ii.invoice_id
  WHERE  ii.lesson_session_id = NEW.lesson_session_id
    AND  ii.student_id        = NEW.student_id
  LIMIT  1;

  IF v_item_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_tenant_id IS NULL THEN
    SELECT tenant_id INTO v_tenant_id FROM students WHERE id = NEW.student_id;
  END IF;

  IF v_student_name IS NULL THEN
    SELECT full_name INTO v_student_name FROM students WHERE id = NEW.student_id;
  END IF;

  IF OLD.status IN ('present', 'trial_paid')
     AND NEW.status NOT IN ('present', 'trial_paid')
  THEN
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
      RETURN NEW;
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
                 original_status       = OLD.status,
                 corrected_status      = NEW.status,
                 reason                = NEW.edit_reason,
                 issued_at             = NOW(), -- clock: stamp
                 reversed_at           = NULL,
                 reversed_by           = NULL,
                 email_sent_at         = NULL,
                 applied_to_invoice_id = CASE WHEN v_remainder > 0 THEN NULL ELSE v_paid_inv END,
                 applied_at            = CASE WHEN v_remainder > 0 THEN NULL ELSE NOW() END -- clock: stamp
           WHERE id = v_cn_id;

          RETURN NEW;
        END IF;

        UPDATE credit_notes
           SET status                = 'available',
               original_status       = OLD.status,
               corrected_status      = NEW.status,
               reason                = NEW.edit_reason,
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
      RETURN NEW;
    END IF;

    v_ref := next_credit_note_ref(v_tenant_id);

    INSERT INTO credit_notes (
      reference_number, parent_id, student_id, student_name, invoice_id,
      invoice_item_id, lesson_session_id, amount, original_status,
      corrected_status, status, reason, issued_at, tenant_id
    ) VALUES (
      v_ref, v_parent_id, NEW.student_id, v_student_name, v_invoice_id,
      v_item_id, NEW.lesson_session_id, v_item_amount, OLD.status, NEW.status,
      'available', NEW.edit_reason, NOW(), v_tenant_id -- clock: stamp
    );

    INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
    VALUES (v_parent_id, v_tenant_id, v_item_amount)
    ON CONFLICT (parent_id, tenant_id) DO UPDATE
      SET credit_balance = parent_tenant_balances.credit_balance + EXCLUDED.credit_balance,
          updated_at = NOW(); -- clock: stamp

  ELSIF OLD.status NOT IN ('present', 'trial_paid')
        AND NEW.status IN ('present', 'trial_paid')
  THEN
    SELECT id, status, applied_to_invoice_id
      INTO v_cn_id, v_cn_status, v_cn_applied_inv
    FROM credit_notes
    WHERE invoice_item_id = v_item_id AND status <> 'reversed'
    FOR UPDATE;

    IF v_cn_id IS NULL THEN
      RETURN NEW;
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

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.holiday_reconcile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_dates DATE[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT ls.session_date) INTO v_dates
    FROM newtab n JOIN lesson_sessions ls ON ls.id = n.lesson_session_id
    WHERE n.status = 'holiday';
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT ls.session_date) INTO v_dates
    FROM oldtab o JOIN lesson_sessions ls ON ls.id = o.lesson_session_id
    WHERE o.status = 'holiday';
  ELSE
    SELECT array_agg(DISTINCT d) INTO v_dates FROM (
      SELECT ls.session_date AS d FROM newtab n JOIN lesson_sessions ls ON ls.id = n.lesson_session_id WHERE n.status = 'holiday'
      UNION
      SELECT ls.session_date     FROM oldtab o JOIN lesson_sessions ls ON ls.id = o.lesson_session_id WHERE o.status = 'holiday'
    ) u;
  END IF;

  IF v_dates IS NOT NULL THEN
    PERFORM apply_holiday_reconcile(v_dates);
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.holiday_reconcile_on_activation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_dates DATE[];
BEGIN
  IF NOT (
       (TG_OP = 'INSERT' AND NEW.status = 'active')
    OR (TG_OP = 'UPDATE' AND NEW.status = 'active' AND OLD.status IS DISTINCT FROM NEW.status)
  ) THEN
    RETURN NULL;
  END IF;

  SELECT array_agg(DISTINCT ls.session_date) INTO v_dates
  FROM attendance a
  JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
  JOIN classes c          ON c.id  = ls.class_id
  JOIN parent_students ps ON ps.student_id = a.student_id AND ps.parent_id = NEW.parent_id
  WHERE a.status = 'holiday'
    AND c.tenant_id = NEW.tenant_id
    AND ls.session_date >= NEW.start_date
    AND ls.session_date <  COALESCE(NEW.carried_over_start, NEW.start_date) + (NEW.validity_weeks * 7)
    AND (NEW.category_id IS NULL OR c.category_id = NEW.category_id);

  IF v_dates IS NOT NULL THEN
    PERFORM apply_holiday_reconcile(v_dates);
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.markable_floor(p_tenant_id uuid)
 RETURNS date
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT LEAST(
    session_window_start(),
    COALESCE(
      (SELECT (to_date(MAX(bp.billing_month), 'YYYY-MM') + INTERVAL '1 month')::date
         FROM billing_periods bp
        WHERE bp.tenant_id = p_tenant_id),
      (SELECT (t.created_at AT TIME ZONE 'Asia/Singapore')::date
         FROM tenants t
        WHERE t.id = p_tenant_id)
    )
  )
$function$;

CREATE OR REPLACE FUNCTION public.package_candidates_for(p_session uuid, p_student uuid)
 RETURNS TABLE(package_id uuid, rate numeric, value_remaining numeric, expires_on date, confirmed_at timestamp with time zone, lesson_date date, tenant_id uuid, draw_rank integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH les AS (
    SELECT ls.session_date, c.tenant_id,
           COALESCE((SELECT mb.category_id FROM makeup_bookings mb
                      WHERE mb.student_id = p_student AND mb.class_id = ls.class_id
                        AND mb.session_date = ls.session_date AND mb.cancelled_at IS NULL
                      ORDER BY mb.booked_at LIMIT 1),
                    c.category_id) AS category_id
      FROM lesson_sessions ls
      JOIN classes c ON c.id = ls.class_id
     WHERE ls.id = p_session
  )
  SELECT pp.id, pp.rate_per_lesson, pp.value_remaining, pp.expires_on, pp.confirmed_at,
         les.session_date, les.tenant_id,
         (row_number() OVER (ORDER BY (pp.student_id IS NULL), pp.expires_on, pp.confirmed_at, pp.id))::integer
    FROM les
    JOIN parent_packages pp ON pp.tenant_id = les.tenant_id
   WHERE pp.status = 'active'
     AND pp.parent_id IN (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = p_student)
     AND (pp.student_id IS NULL OR pp.student_id = p_student)
     AND (pp.category_id IS NULL OR pp.category_id = les.category_id)
     AND les.session_date >= pp.start_date
     AND les.session_date <= pp.expires_on
     AND NOT EXISTS (SELECT 1 FROM invoice_items ii
                      WHERE ii.lesson_session_id = p_session AND ii.student_id = p_student)
     AND NOT EXISTS (SELECT 1 FROM package_applications pa
                      WHERE pa.lesson_session_id = p_session AND pa.student_id = p_student
                        AND pa.reversed_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM student_settlements ss
                      WHERE ss.student_id = p_student AND ss.reversed_at IS NULL
                        AND ss.settled_through >= les.session_date)
   ORDER BY 8
$function$;

CREATE OR REPLACE FUNCTION public.package_draw_for(p_session uuid, p_student uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_pkg  UUID;
  v_rate NUMERIC;
  v_date DATE;
  v_app  UUID;
BEGIN
  PERFORM 1
     FROM parent_packages pp
    WHERE pp.id IN (SELECT c.package_id FROM package_candidates_for(p_session, p_student) c)
    ORDER BY pp.expires_on, pp.confirmed_at, pp.id
      FOR UPDATE;

  SELECT c.package_id, c.rate, c.lesson_date
    INTO v_pkg, v_rate, v_date
    FROM package_candidates_for(p_session, p_student) c
   WHERE c.value_remaining >= c.rate
   ORDER BY c.draw_rank
   LIMIT 1;

  IF v_pkg IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO package_applications (parent_package_id, amount, lesson_session_id, student_id, lesson_date)
  VALUES (v_pkg, v_rate, p_session, p_student, v_date)
  RETURNING id INTO v_app;

  UPDATE parent_packages SET value_remaining = value_remaining - v_rate WHERE id = v_pkg;
  RETURN v_app;
END;
$function$;

CREATE OR REPLACE FUNCTION public.package_live_balances()
 RETURNS TABLE(parent_package_id uuid, parent_id uuid, tenant_id uuid, name text, category_id uuid, rate_per_lesson numeric, lesson_count integer, total_value numeric, expires_on date, value_remaining numeric, live_value_remaining numeric, live_lessons_remaining integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT pp.id, pp.parent_id, pp.tenant_id, pp.name, pp.category_id,
         pp.rate_per_lesson, pp.lesson_count, pp.total_value, pp.expires_on,
         pp.value_remaining,
         pp.value_remaining,
         floor(pp.value_remaining / pp.rate_per_lesson)::integer
    FROM parent_packages pp
   WHERE pp.status = 'active'
   ORDER BY pp.expires_on, pp.confirmed_at, pp.id
$function$;

CREATE OR REPLACE FUNCTION public.pin_student_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     AND current_user = 'authenticated' THEN
    RAISE EXCEPTION
      'A student cannot be moved between businesses directly. Use reassign_student_tenant().'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.created_by IS DISTINCT FROM OLD.created_by
     AND current_user = 'authenticated' THEN
    RAISE EXCEPTION
      'students.created_by is not client-writable — it is part of the row''s own access rule.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_reassign_owner(p_tenant_id uuid, p_new_owner_profile_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_old_owner UUID;
  v_target    profiles%ROWTYPE;
  v_full      UUID;
BEGIN
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'only the platform admin may reassign a business''s owner';
  END IF;

  SELECT owner_profile_id INTO v_old_owner
    FROM tenants WHERE id = p_tenant_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such business';
  END IF;

  IF v_old_owner = p_new_owner_profile_id THEN
    RETURN;
  END IF;

  SELECT * INTO v_target FROM profiles
   WHERE id = p_new_owner_profile_id
     AND role = 'tenant_admin'
     AND tenant_id = p_tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the new owner must be an admin of that business';
  END IF;
  IF v_target.admin_disabled_at IS NOT NULL THEN
    RAISE EXCEPTION
      'that admin is deactivated — reactivate them before making them owner';
  END IF;

  UPDATE tenants SET owner_profile_id = p_new_owner_profile_id
   WHERE id = p_tenant_id;

  IF v_old_owner IS NOT NULL THEN
    SELECT id INTO v_full FROM tenant_roles
     WHERE tenant_id = p_tenant_id AND standard_key = 'full_admin';
    IF v_full IS NULL THEN
      RAISE EXCEPTION 'this business has no "Full admin" role for the outgoing owner — recreate it first';
    END IF;
    UPDATE profiles SET admin_role_id = v_full
     WHERE id = v_old_owner AND role = 'tenant_admin' AND admin_role_id IS NULL;
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (auth.uid(), 'owner_reassigned', 'Tenant', p_tenant_id,
          jsonb_build_object('owner_profile_id', v_old_owner),
          jsonb_build_object('owner_profile_id', p_new_owner_profile_id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.profiles_admin_role_shape()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.role IS DISTINCT FROM 'tenant_admin' THEN
    NEW.admin_role_id := NULL;
  ELSIF NEW.admin_role_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM tenant_roles WHERE id = NEW.admin_role_id AND tenant_id = NEW.tenant_id) THEN
    RAISE EXCEPTION 'that role belongs to a different business' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.reactivate_coach(p_coach_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_coach coaches%ROWTYPE;
BEGIN
  SELECT * INTO v_coach FROM coaches WHERE id = p_coach_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such coach';
  END IF;

  IF NOT has_admin_area(v_coach.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'not permitted to manage coaches for this business';
  END IF;

  IF v_coach.disabled_at IS NULL THEN
    RETURN;
  END IF;

  UPDATE coaches SET disabled_at = NULL WHERE id = p_coach_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (auth.uid(), 'coach_reactivated', 'Coach', p_coach_id,
          jsonb_build_object('disabled_at', v_coach.disabled_at),
          jsonb_build_object('disabled_at', NULL));
END;
$function$;

CREATE OR REPLACE FUNCTION public.reassign_student_tenant(p_student_id uuid, p_tenant_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor  UUID := auth.uid();
  v_old    JSONB;
  v_parent UUID;
BEGIN
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'only the platform admin may move a student between businesses';
  END IF;

  SELECT to_jsonb(s) INTO v_old FROM students s WHERE s.id = p_student_id;
  IF v_old IS NULL THEN
    RAISE EXCEPTION 'student not found';
  END IF;

  IF EXISTS (SELECT 1 FROM parent_packages
              WHERE student_id = p_student_id AND status IN ('active', 'pending')) THEN
    RAISE EXCEPTION 'This child holds a one-child package — reassign, refund or cancel their package first';
  END IF;

  UPDATE student_class_enrolments
     SET is_active = FALSE, unenrolled_at = app_now()
   WHERE student_id = p_student_id AND is_active;

  UPDATE students
     SET tenant_id = p_tenant_id,
         assignment_status = 'unassigned',
         level_id = NULL,
         updated_at = NOW()  -- clock: stamp
   WHERE id = p_student_id;

  FOR v_parent IN
    SELECT parent_id FROM parent_students WHERE student_id = p_student_id
  LOOP
    IF EXISTS (
      SELECT 1 FROM parent_tenants
       WHERE parent_id = v_parent AND tenant_id = p_tenant_id
    ) THEN
      UPDATE parent_tenants
         SET is_active = TRUE, inactivated_at = NULL
       WHERE parent_id = v_parent
         AND tenant_id = p_tenant_id
         AND NOT is_active;
    ELSE
      INSERT INTO parent_tenants (parent_id, tenant_id)
      VALUES (v_parent, p_tenant_id)
      ON CONFLICT (parent_id, tenant_id) DO NOTHING;
    END IF;
  END LOOP;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value, tenant_id)
  VALUES (v_actor, 'student_tenant_reassigned', 'Student', p_student_id, v_old,
          (SELECT to_jsonb(s) FROM students s WHERE s.id = p_student_id),
          p_tenant_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_audit_log_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_derived UUID;
BEGIN
  v_derived := audit_log_tenant_of(NEW.entity_type, NEW.entity_id);

  IF v_derived IS NOT NULL THEN
    NEW.tenant_id := v_derived;
  ELSIF NEW.tenant_id IS NULL THEN
    RAISE EXCEPTION
      'audit_log: cannot determine the business for % %. A row with no '
      'tenant_id is invisible to the business it describes (20260804000300).',
      NEW.entity_type, NEW.entity_id;
  END IF;

  RETURN NEW;
END;
$function$;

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

  IF p_correct_in_place THEN
    SELECT MAX(r.effective_from) INTO v_row_from
      FROM class_rates r
     WHERE r.class_id = p_class_id AND r.effective_from <= v_from;
    v_row_month := to_char(v_row_from, 'YYYY-MM');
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
       AND r.effective_from = v_row_from;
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
         AND NEW.paid_claimed_at IS NULL THEN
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
            AND pr1.phone IS NOT NULL AND pr1.phone = pr2.phone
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

CREATE OR REPLACE FUNCTION public.supersede_open_package_offer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status IN ('pending', 'active') THEN
    UPDATE parent_packages
       SET status        = 'cancelled',
           cancelled_at  = COALESCE(cancelled_at, now()),  -- clock: stamp
           superseded_by = NEW.id
     WHERE tenant_id       = NEW.tenant_id
       AND parent_id       = NEW.parent_id
       AND student_id      IS NOT DISTINCT FROM NEW.student_id
       AND id             <> NEW.id
       AND status          = 'pending'
       AND offered_by      IS NOT NULL
       AND paid_claimed_at IS NULL;
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.suspend_tenant(p_tenant_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant tenants%ROWTYPE;
BEGIN
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'not permitted to suspend a business';
  END IF;

  SELECT * INTO v_tenant FROM tenants WHERE id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such business';
  END IF;

  IF v_tenant.suspended_at IS NOT NULL THEN
    RETURN;
  END IF;

  UPDATE tenants SET suspended_at = NOW() WHERE id = p_tenant_id; -- clock: stamp

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (auth.uid(), 'tenant_suspended', 'Tenant', p_tenant_id,
          jsonb_build_object('suspended_at', NULL),
          jsonb_build_object('suspended_at', NOW())); -- clock: stamp
END;
$function$;

CREATE OR REPLACE FUNCTION public.sync_class_display_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_class UUID := COALESCE(NEW.class_id, OLD.class_id);
  v_price NUMERIC;
BEGIN
  SELECT r.price_per_lesson INTO v_price
    FROM class_rates r
   WHERE r.class_id = v_class AND r.effective_from <= today_sg()
   ORDER BY r.effective_from DESC
   LIMIT 1;

  UPDATE classes
     SET price_per_lesson = v_price
   WHERE id = v_class
     AND v_price IS NOT NULL
     AND price_per_lesson IS DISTINCT FROM v_price;

  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.unsuspend_tenant(p_tenant_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant tenants%ROWTYPE;
BEGIN
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'not permitted to unsuspend a business';
  END IF;

  SELECT * INTO v_tenant FROM tenants WHERE id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such business';
  END IF;

  IF v_tenant.suspended_at IS NULL THEN
    RETURN;
  END IF;

  UPDATE tenants SET suspended_at = NULL WHERE id = p_tenant_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (auth.uid(), 'tenant_unsuspended', 'Tenant', p_tenant_id,
          jsonb_build_object('suspended_at', v_tenant.suspended_at),
          jsonb_build_object('suspended_at', NULL));
END;
$function$;
