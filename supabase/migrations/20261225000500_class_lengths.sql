CREATE TABLE public.class_lengths (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  minutes smallint NOT NULL CHECK (minutes > 0),
  effective_from date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), -- clock: stamp
  UNIQUE (class_id, effective_from)
);
ALTER TABLE public.class_lengths ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.class_lengths FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.class_lengths TO authenticated;
GRANT ALL ON TABLE public.class_lengths TO service_role;
CREATE POLICY class_lengths_select ON public.class_lengths FOR SELECT TO authenticated
  USING (is_platform_admin() OR has_admin_area(class_tenant(class_id), 'operations', 'view'));

CREATE FUNCTION private.minutes_between(p_start time, p_end time)
 RETURNS smallint
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ SELECT (EXTRACT(EPOCH FROM (p_end - p_start)) / 60)::smallint $function$;

CREATE FUNCTION private.class_length_on(p_class_id uuid, p_date date)
 RETURNS smallint
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT l.minutes FROM class_lengths l
   WHERE l.class_id = p_class_id AND l.effective_from <= p_date
   ORDER BY l.effective_from DESC
   LIMIT 1
$function$;

CREATE FUNCTION private.last_paid_coach_month(p_tenant_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT max(period_month) FROM coach_payouts WHERE tenant_id = p_tenant_id AND status = 'paid'
$function$;

CREATE FUNCTION private.record_class_length(p_class_id uuid, p_minutes smallint, p_from date, p_next date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := class_tenant(p_class_id);
  v_old    smallint := private.class_length_on(p_class_id, p_from);
BEGIN
  INSERT INTO class_lengths (class_id, minutes, effective_from)
  VALUES (p_class_id, p_minutes, p_from)
  ON CONFLICT (class_id, effective_from) DO UPDATE SET minutes = EXCLUDED.minutes;
  UPDATE class_lengths SET minutes = p_minutes
   WHERE class_id = p_class_id AND effective_from > p_from
     AND (p_next IS NULL OR effective_from < p_next);

  UPDATE lesson_sessions
     SET end_time = start_time + make_interval(mins => p_minutes)
   WHERE class_id = p_class_id AND session_date >= p_from
     AND (p_next IS NULL OR session_date < p_next);

  DELETE FROM coach_payouts cp
   WHERE cp.tenant_id = v_tenant AND cp.status = 'draft'
     AND EXISTS (SELECT 1 FROM coach_payout_items i JOIN lesson_sessions ls ON ls.id = i.lesson_session_id
                  WHERE i.payout_id = cp.id AND ls.class_id = p_class_id AND ls.session_date >= p_from
                    AND (p_next IS NULL OR ls.session_date < p_next));

  IF auth.uid() IS NOT NULL THEN
    INSERT INTO audit_log (actor_id, action, entity_type, entity_id, old_value, new_value, tenant_id)
    VALUES (auth.uid(), 'class_length_changed', 'Class', p_class_id,
            jsonb_build_object('minutes', v_old),
            jsonb_build_object('minutes', p_minutes, 'effective_from', p_from, 'effective_to', p_next - 1),
            v_tenant);
  END IF;
END;
$function$;

CREATE FUNCTION private.follow_class_length()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_minutes smallint := private.minutes_between(NEW.start_time, NEW.end_time);
  v_paid    text;
  v_from    date;
BEGIN
  IF v_minutes <= 0 THEN
    RAISE EXCEPTION 'a class must end after it starts';
  END IF;

  IF TG_OP = 'INSERT' THEN
    INSERT INTO class_lengths (class_id, minutes, effective_from)
    VALUES (NEW.id, v_minutes, DATE '2000-01-01');
    RETURN NULL;
  END IF;

  IF v_minutes <> (SELECT l.minutes FROM class_lengths l WHERE l.class_id = NEW.id ORDER BY l.effective_from DESC LIMIT 1) THEN
    LOCK TABLE coach_payouts IN SHARE ROW EXCLUSIVE MODE;
    v_paid := private.last_paid_coach_month(NEW.tenant_id);
    v_from := GREATEST(app_today(), ((v_paid || '-01')::date + interval '1 month')::date);
    DELETE FROM class_lengths WHERE class_id = NEW.id AND effective_from > v_from;
    PERFORM private.record_class_length(NEW.id, v_minutes, v_from, NULL);
  END IF;

  IF NEW.start_time IS DISTINCT FROM OLD.start_time THEN
    IF private.minutes_between('00:00', NEW.start_time) + GREATEST(
         private.class_length_on(NEW.id, app_today()),
         (SELECT max(l.minutes) FROM class_lengths l WHERE l.class_id = NEW.id AND l.effective_from > app_today())) >= 1440 THEN
      RAISE EXCEPTION 'a class must end before midnight';
    END IF;
    UPDATE lesson_sessions
       SET start_time = NEW.start_time,
           end_time   = NEW.start_time + make_interval(mins => private.class_length_on(NEW.id, session_date))
     WHERE class_id = NEW.id AND session_date >= app_today();
  END IF;
  RETURN NULL;
END;
$function$;

CREATE TRIGGER trg_follow_class_length AFTER INSERT OR UPDATE OF start_time, end_time ON public.classes
  FOR EACH ROW EXECUTE FUNCTION private.follow_class_length();

INSERT INTO public.class_lengths (class_id, minutes, effective_from)
SELECT c.id, private.minutes_between(c.start_time, c.end_time), DATE '2000-01-01' FROM public.classes c;

CREATE FUNCTION public.set_class_length(p_class_id uuid, p_minutes integer, p_from date, p_expected integer)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := class_tenant(p_class_id);
  v_start  time;
  v_paid   text;
  v_old    smallint;
  v_next   date;
BEGIN
  IF auth.uid() IS NULL OR v_tenant IS NULL
     OR (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'your role cannot change how long this class lasts' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_from IS NULL OR p_from > app_today() THEN
    RAISE EXCEPTION 'a new length can start today or earlier, not in the future';
  END IF;

  SELECT start_time INTO v_start FROM classes WHERE id = p_class_id FOR UPDATE;
  IF p_minutes IS NULL OR p_minutes < 1 THEN
    RAISE EXCEPTION 'a class must last at least 1 minute';
  END IF;
  IF private.minutes_between('00:00', v_start) + p_minutes >= 1440 THEN
    RAISE EXCEPTION 'a class must end before midnight';
  END IF;

  LOCK TABLE coach_payouts IN SHARE ROW EXCLUSIVE MODE;
  v_paid := private.last_paid_coach_month(v_tenant);
  IF v_paid >= to_char(p_from, 'YYYY-MM') THEN
    RAISE EXCEPTION 'coach pay is settled up to %, so a new length can only start from % or later',
      sg_date_label((v_paid || '-01')::date, 'Mon YYYY'),
      sg_date_label(((v_paid || '-01')::date + interval '1 month')::date, 'DD Mon YYYY');
  END IF;

  v_old := private.class_length_on(p_class_id, p_from);
  IF v_old IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'someone has changed how long this class lasts since you opened it: it is now % minutes on %. Check it and try again',
      v_old, sg_date_label(p_from, 'DD Mon YYYY');
  END IF;

  SELECT min(effective_from) INTO v_next FROM class_lengths
   WHERE class_id = p_class_id AND effective_from > p_from AND minutes <> v_old;
  IF v_old = p_minutes THEN
    RETURN v_next - 1;
  END IF;

  PERFORM private.record_class_length(p_class_id, p_minutes::smallint, p_from, v_next);
  IF v_next IS NULL THEN
    UPDATE classes SET end_time = start_time + make_interval(mins => p_minutes) WHERE id = p_class_id;
  END IF;
  RETURN v_next - 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fill_lesson_session_times()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_start time;
  v_end   time;
  v_mins  smallint := private.class_length_on(NEW.class_id, NEW.session_date);
BEGIN
  SELECT c.start_time, c.end_time INTO v_start, v_end FROM classes c WHERE c.id = NEW.class_id;
  IF NEW.start_time IS NULL OR NEW.end_time IS NULL
     OR (NEW.start_time = v_start AND NEW.end_time = v_end) THEN
    NEW.start_time := v_start;
    NEW.end_time := CASE WHEN v_mins = private.minutes_between(v_start, v_end) THEN v_end
                         ELSE v_start + make_interval(mins => v_mins) END;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.session_pay_amount(p_session_id uuid, p_coach_id uuid)
 RETURNS TABLE(amount numeric, basis text, minutes smallint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_date   DATE;
  v_class  UUID;
  v_mins   SMALLINT;
  v_flat   NUMERIC;
  v_amt    NUMERIC;
  v_unit   SMALLINT;
  v_terms  UUID;
  v_kind   TEXT;
BEGIN
  SELECT ls.session_date, ls.class_id INTO v_date, v_class
    FROM lesson_sessions ls WHERE ls.id = p_session_id;

  IF v_date IS NULL OR p_coach_id IS NULL THEN
    RETURN;
  END IF;

  v_kind := coach_attribution_kind(p_session_id, p_coach_id);
  IF v_kind IS NULL THEN
    RETURN;
  END IF;

  SELECT r.paid_coach_id INTO v_terms FROM class_rate_on(v_class, v_date) r;

  IF v_terms IS NULL THEN
    RAISE EXCEPTION
      'no class terms in force for class % on % — refusing to price this lesson',
      v_class, v_date;
  END IF;

  v_mins := private.class_length_on(v_class, v_date);
  IF v_mins IS NULL THEN
    RAISE EXCEPTION
      'no length in force for class % on % — refusing to price this lesson',
      v_class, v_date;
  END IF;

  IF v_kind <> 'shadow' AND p_coach_id = v_terms THEN
    SELECT o.flat_amount INTO v_flat
      FROM class_rate_overrides o
     WHERE o.class_id = v_class AND o.effective_from <= v_date
     ORDER BY o.effective_from DESC
     LIMIT 1;

    IF v_flat IS NOT NULL THEN
      RETURN QUERY SELECT v_flat, 'flat'::TEXT, v_mins;
      RETURN;
    END IF;
  END IF;

  SELECT r.amount, r.unit_minutes INTO v_amt, v_unit
    FROM coach_rate_on(
           p_coach_id,
           v_date,
           CASE WHEN v_kind = 'shadow' THEN 'shadow' ELSE 'main' END::coach_rate_role
         ) r;

  IF v_amt IS NULL AND v_kind = 'shadow' THEN
    RAISE EXCEPTION
      'coach % has no shadow rate in force on % — refusing to price this '
      'lesson rather than pay the wrong rate', p_coach_id, v_date;
  END IF;

  IF v_amt IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY SELECT ROUND(v_amt * (v_mins::NUMERIC / v_unit), 2), 'duration'::TEXT, v_mins;
END;
$function$
;

REVOKE ALL ON FUNCTION private.minutes_between(time, time) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.class_length_on(uuid, date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.last_paid_coach_month(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.record_class_length(uuid, smallint, date, date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.follow_class_length() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_class_length(uuid, integer, date, integer) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_class_length(uuid, integer, date, integer) TO authenticated;
