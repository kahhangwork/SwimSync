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
  PERFORM 1 FROM coaches WHERE id IN (p_coach_id, p_replacement_coach_id) ORDER BY id FOR NO KEY UPDATE;
  SELECT * INTO v_coach FROM coaches WHERE id = p_coach_id;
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

  PERFORM 1 FROM classes WHERE coach_id = p_coach_id ORDER BY id FOR UPDATE;
  LOCK TABLE coach_payouts IN SHARE ROW EXCLUSIVE MODE;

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
      CASE WHEN has_admin_area(v_coach.tenant_id, 'pricing', 'view')
        THEN COALESCE(v_price, v_class.price_per_lesson) END,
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
   WHERE coach_id = p_coach_id AND (effective_to IS NULL OR effective_to > today_sg());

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
    PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;
    IF p_price_per_lesson IS NOT NULL AND NOT has_admin_area(v_tenant, 'pricing', 'view') THEN
      RAISE EXCEPTION 'your role cannot see or set class prices — reload the page and save again';
    END IF;
    IF p_price_per_lesson IS NULL AND NOT has_admin_area(v_tenant, 'pricing', 'edit') THEN
      p_price_per_lesson := (SELECT r.price_per_lesson FROM class_rate_on(p_class_id, v_from) r);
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

  LOCK TABLE coach_payouts IN SHARE ROW EXCLUSIVE MODE;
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

  IF p_coach_id IS DISTINCT FROM v_cur.paid_coach_id
     AND EXISTS (SELECT 1 FROM class_shadow_coaches s
                  WHERE s.class_id = p_class_id AND s.coach_id = p_coach_id
                    AND s.effective_to >= COALESCE(v_row_from, v_from)
                    AND (s.effective_to > today_sg() OR COALESCE(v_row_from, v_from) < today_sg())) THEN
    RAISE EXCEPTION 'that coach shadows this class on or after %. End their shadowing before that date first',
      sg_date_label(COALESCE(v_row_from, v_from), 'DD Mon YYYY');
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

  IF v_cur.paid_coach_id IS DISTINCT FROM p_coach_id THEN
    DELETE FROM coach_payouts
     WHERE tenant_id = v_tenant AND coach_id IN (v_cur.paid_coach_id, p_coach_id) AND status = 'draft'
       AND period_month >= to_char(COALESCE(v_row_from, v_from), 'YYYY-MM');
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

CREATE OR REPLACE FUNCTION public.reactivate_class(p_class_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor  UUID := auth.uid();
  v_tenant UUID;
  v_active BOOLEAN;
  v_old    JSONB;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT c.tenant_id, c.is_active
    INTO v_tenant, v_active
    FROM classes c
   WHERE c.id = p_class_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'not permitted to reactivate this class';
  END IF;

  IF v_active THEN
    RETURN;
  END IF;

  PERFORM 1 FROM coaches WHERE id = (SELECT c.coach_id FROM classes c WHERE c.id = p_class_id) FOR SHARE;

  SELECT to_jsonb(c) INTO v_old FROM classes c WHERE c.id = p_class_id;

  UPDATE classes
     SET is_active      = TRUE,
         deactivated_at = NULL,
         updated_at     = NOW() -- clock: stamp
   WHERE id = p_class_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (v_actor, 'class_reactivated', 'Class', p_class_id, v_old,
          (SELECT to_jsonb(c) FROM classes c WHERE c.id = p_class_id));
END $function$;

CREATE OR REPLACE FUNCTION public.class_shadow_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_row     RECORD;
  v_tenant  UUID;
  v_paid    TEXT;
  v_first   DATE;
  v_taught  DATE;
  v_off     DATE;
  v_only_end BOOLEAN := FALSE;
BEGIN
  v_row := CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;

  SELECT c.tenant_id INTO v_tenant FROM classes c WHERE c.id = v_row.class_id;

  IF TG_OP = 'UPDATE' THEN
    v_only_end := to_jsonb(NEW) - ARRAY['effective_to', 'ended_by', 'ended_at']
                = to_jsonb(OLD) - ARRAY['effective_to', 'ended_by', 'ended_at'];
  END IF;

  IF v_only_end THEN
    IF NEW.effective_to IS NOT DISTINCT FROM OLD.effective_to THEN
      RETURN NEW;
    END IF;
    v_first := LEAST(COALESCE(OLD.effective_to, 'infinity'), COALESCE(NEW.effective_to, 'infinity')) + 1;
    v_paid := private.last_paid_coach_month(v_tenant);
    IF v_first <= app_today() THEN
      IF v_paid >= to_char(v_first, 'YYYY-MM') THEN
        RAISE EXCEPTION 'coach pay is settled up to %, so this shadowing can only end on % or later',
          sg_date_label((v_paid || '-01')::date, 'Mon YYYY'),
          sg_date_label(LEAST(((v_paid || '-01')::date + interval '1 month')::date - 1, app_today()), 'DD Mon YYYY');
      END IF;
    END IF;
    IF NEW.effective_to < COALESCE(OLD.effective_to, 'infinity') THEN
      RETURN NEW;
    END IF;
  END IF;

  IF TG_OP <> 'DELETE' THEN
    v_taught := private.taught_class_until(NEW.class_id, NEW.coach_id, NEW.effective_from, NEW.effective_to);
    IF v_taught = 'infinity' OR EXISTS (
      SELECT 1 FROM classes c
       WHERE c.id = NEW.class_id AND c.coach_id = NEW.coach_id
    ) THEN
      RAISE EXCEPTION
        'that coach already teaches this class — they cannot also shadow it';
    END IF;
    IF v_taught IS NOT NULL THEN
      RAISE EXCEPTION 'that coach taught this class until %, so they can only shadow it from % or later',
        sg_date_label(v_taught, 'DD Mon YYYY'), sg_date_label(v_taught + 1, 'DD Mon YYYY');
    END IF;

    PERFORM 1 FROM coaches WHERE id = NEW.coach_id FOR SHARE;
    v_off := private.coach_disabled_on(NEW.coach_id);
    IF v_off < COALESCE(NEW.effective_to, 'infinity') THEN
      RAISE EXCEPTION 'that coach''s account was disabled on %, so they cannot shadow a class after that day',
        sg_date_label(v_off, 'DD Mon YYYY');
    END IF;
  END IF;

  IF v_tenant IS NOT NULL AND NOT v_only_end THEN
    PERFORM assert_payout_month_open(
      v_tenant,
      LEAST(v_row.effective_from,
            COALESCE((CASE TG_OP WHEN 'UPDATE' THEN OLD.effective_from END),
                     v_row.effective_from)),
      'change a shadow assignment');
  END IF;

  RETURN v_row;
END;
$function$;

CREATE OR REPLACE FUNCTION private.class_coach_is_active()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.coach_id IS NOT DISTINCT FROM OLD.coach_id AND (OLD.is_active OR NOT NEW.is_active) THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM coaches WHERE id = NEW.coach_id FOR SHARE;
  IF private.coach_disabled_on(NEW.coach_id) IS NOT NULL THEN
    IF TG_OP = 'UPDATE' AND NEW.coach_id IS NOT DISTINCT FROM OLD.coach_id THEN
      RAISE EXCEPTION 'its coach is disabled. Press More actions, then Edit, and change the coach. Then press Restore again';
    END IF;
    RAISE EXCEPTION 'that coach''s account is disabled, so they cannot be given a class. Choose another coach';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.keep_paid_lesson()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_off date;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.class_id = OLD.class_id AND NEW.session_date = OLD.session_date THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    PERFORM 1 FROM coaches WHERE id IN (SELECT sc.coach_id FROM session_coaches sc WHERE sc.lesson_session_id = OLD.id) FOR SHARE;
    SELECT private.coach_disabled_on(sc.coach_id) INTO v_off FROM session_coaches sc WHERE sc.lesson_session_id = OLD.id;
    IF NEW.session_date > v_off THEN
      RAISE EXCEPTION 'that coach''s account was disabled on %, so they cannot cover a lesson after that day',
        sg_date_label(v_off, 'DD Mon YYYY');
    END IF;
  END IF;
  PERFORM 1 FROM coach_payouts p
    WHERE p.id IN (SELECT i.payout_id FROM coach_payout_items i WHERE i.lesson_session_id = OLD.id)
    ORDER BY p.id FOR SHARE;
  IF EXISTS (SELECT 1 FROM coach_payout_items i JOIN coach_payouts p ON p.id = i.payout_id
              WHERE i.lesson_session_id = OLD.id AND p.status = 'paid') THEN
    RAISE EXCEPTION 'the lesson on % is in coach pay already marked as paid, so it can''t be %',
      sg_date_label(OLD.session_date, 'DD Mon YYYY'), CASE TG_OP WHEN 'DELETE' THEN 'deleted' ELSE 'moved' END;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER trg_class_coach_is_active ON public.classes;
CREATE TRIGGER trg_class_coach_is_active BEFORE INSERT OR UPDATE OF coach_id, is_active ON public.classes
  FOR EACH ROW EXECUTE FUNCTION private.class_coach_is_active();
