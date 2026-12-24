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
  SELECT ls.session_date, ls.class_id,
         EXTRACT(EPOCH FROM (c.end_time - c.start_time)) / 60
    INTO v_date, v_class, v_mins
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
   WHERE ls.id = p_session_id;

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

CREATE OR REPLACE FUNCTION public.fill_lesson_session_times()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.start_time IS NULL OR NEW.end_time IS NULL THEN
    SELECT c.start_time, c.end_time
    INTO   NEW.start_time, NEW.end_time
    FROM   classes c
    WHERE  c.id = NEW.class_id;
  END IF;
  RETURN NEW;
END;
$function$
;

DROP TRIGGER trg_follow_class_length ON public.classes;
DROP FUNCTION public.set_class_length(uuid, integer, date, integer);
DROP FUNCTION private.follow_class_length();
DROP FUNCTION private.record_class_length(uuid, smallint, date, date, time);
DROP FUNCTION private.last_paid_coach_month(uuid);
DROP FUNCTION private.class_length_on(uuid, date);
DROP FUNCTION private.minutes_between(time, time);
DROP TABLE public.class_lengths;
