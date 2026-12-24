CREATE FUNCTION private.taught_class_until(p_class_id uuid, p_coach_id uuid, p_from date, p_to date)
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT max(COALESCE(r.next_from - 1, 'infinity'))
    FROM (SELECT paid_coach_id, effective_from, lead(effective_from) OVER (ORDER BY effective_from) AS next_from
            FROM class_rates WHERE class_id = p_class_id) r
   WHERE r.paid_coach_id = p_coach_id
     AND r.effective_from <= COALESCE(p_to, 'infinity')
     AND COALESCE(r.next_from, 'infinity') > p_from
$function$;

CREATE FUNCTION private.coach_disabled_on(p_coach_id uuid)
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT (disabled_at AT TIME ZONE 'Asia/Singapore')::date FROM coaches WHERE id = p_coach_id
$function$;

REVOKE ALL ON FUNCTION private.taught_class_until(uuid, uuid, date, date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.coach_disabled_on(uuid) FROM PUBLIC, anon, authenticated, service_role;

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

CREATE OR REPLACE FUNCTION public.assign_class_shadow(p_class_id uuid, p_coach_id uuid, p_effective_from date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_from   DATE := COALESCE(p_effective_from, today_sg());
  v_id     UUID;
  v_off    DATE;
BEGIN
  v_tenant := class_tenant(p_class_id);
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;
  IF NOT (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to assign coaches for this business';
  END IF;

  IF v_from > today_sg() THEN
    RAISE EXCEPTION 'a shadow assignment cannot start in the future (got %)', v_from;
  END IF;

  PERFORM 1 FROM coaches WHERE id = p_coach_id FOR SHARE;
  PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;
  LOCK TABLE coach_payouts IN SHARE ROW EXCLUSIVE MODE;

  v_off := private.coach_disabled_on(p_coach_id);
  IF v_from > v_off THEN
    RAISE EXCEPTION 'that coach''s account was disabled on %, so they cannot shadow a class after that day',
      sg_date_label(v_off, 'DD Mon YYYY');
  END IF;

  PERFORM assert_payout_month_open(v_tenant, v_from, 'start a shadow assignment');

  INSERT INTO class_shadow_coaches
    (tenant_id, class_id, coach_id, effective_from, effective_to, assigned_by)
  VALUES
    ('00000000-0000-0000-0000-000000000000', p_class_id, p_coach_id, v_from, v_off, auth.uid())
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.end_class_shadow(p_class_id uuid, p_coach_id uuid, p_effective_to date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_to     DATE := COALESCE(p_effective_to, today_sg());
  v_from   DATE;
BEGIN
  v_tenant := class_tenant(p_class_id);
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;
  IF NOT (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to assign coaches for this business';
  END IF;

  PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;
  LOCK TABLE coach_payouts IN SHARE ROW EXCLUSIVE MODE;

  SELECT s.effective_from INTO v_from
    FROM class_shadow_coaches s
   WHERE s.class_id = p_class_id AND s.coach_id = p_coach_id AND s.effective_to IS NULL;

  IF v_from IS NULL THEN
    RAISE EXCEPTION 'that coach is not currently shadowing this class';
  END IF;

  IF v_to < v_from THEN
    RAISE EXCEPTION
      'a shadow assignment cannot end (%) before it started (%)', v_to, v_from;
  END IF;

  UPDATE class_shadow_coaches
     SET effective_to = v_to, ended_by = auth.uid(), ended_at = NOW() -- clock: stamp
   WHERE class_id = p_class_id AND coach_id = p_coach_id AND effective_to IS NULL;
END;
$function$
;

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
$function$
;

CREATE OR REPLACE FUNCTION public.assign_session_coach(p_class_id uuid, p_session_date date, p_coach_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session     UUID;
  v_terms_coach UUID;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(class_tenant(p_class_id), 'operations', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to assign coaches for this business';
  END IF;

  PERFORM 1 FROM coaches WHERE id = p_coach_id FOR SHARE;

  SELECT paid_coach_id INTO v_terms_coach
    FROM class_rate_on(p_class_id, p_session_date);
  IF v_terms_coach IS NOT NULL AND p_coach_id = v_terms_coach THEN
    RAISE EXCEPTION
      'that coach already teaches this lesson — a substitute must be a different '
      'coach (to go back to the class''s own coach, remove the substitute)';
  END IF;

  SELECT ls.id INTO v_session
    FROM lesson_sessions ls
   WHERE ls.class_id = p_class_id AND ls.session_date = p_session_date;

  IF v_session IS NULL THEN
    PERFORM assert_class_runs_on(p_class_id, p_session_date);

    INSERT INTO lesson_sessions (class_id, session_date)
    VALUES (p_class_id, p_session_date)
    ON CONFLICT (class_id, session_date) DO NOTHING;

    SELECT ls.id INTO v_session
      FROM lesson_sessions ls
     WHERE ls.class_id = p_class_id AND ls.session_date = p_session_date;
  END IF;

  PERFORM set_session_main_coach(v_session, p_coach_id);

  RETURN v_session;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.set_session_main_coach(p_session_id uuid, p_coach_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_off  DATE;
  v_date DATE;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(session_tenant(p_session_id), 'operations', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to assign coaches for this business';
  END IF;

  PERFORM 1 FROM coaches WHERE id = p_coach_id FOR SHARE;
  v_off := private.coach_disabled_on(p_coach_id);
  SELECT session_date INTO v_date FROM lesson_sessions WHERE id = p_session_id;
  IF v_date > v_off THEN
    RAISE EXCEPTION 'that coach''s account was disabled on %, so they cannot cover a lesson after that day',
      sg_date_label(v_off, 'DD Mon YYYY');
  END IF;

  INSERT INTO session_coaches (tenant_id, lesson_session_id, coach_id, assigned_by)
  VALUES ('00000000-0000-0000-0000-000000000000', p_session_id, p_coach_id, auth.uid())
  ON CONFLICT ON CONSTRAINT one_substitute_per_session DO UPDATE
    SET id          = EXCLUDED.id,
        coach_id    = EXCLUDED.coach_id,
        assigned_by = EXCLUDED.assigned_by,
        assigned_at = EXCLUDED.assigned_at;
END;
$function$
;
