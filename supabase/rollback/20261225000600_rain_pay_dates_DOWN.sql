CREATE OR REPLACE FUNCTION public.session_pays_coach(p_session_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_override BOOLEAN;
  v_tenant   UUID;
  v_rain     BOOLEAN;
  v_attended INT;
  v_rows     INT;
  v_coach_x  INT;
BEGIN
  SELECT COUNT(*) INTO v_rows FROM attendance WHERE lesson_session_id = p_session_id;
  IF v_rows = 0 THEN
    RETURN FALSE;
  END IF;

  SELECT COUNT(*) INTO v_coach_x
    FROM attendance
   WHERE lesson_session_id = p_session_id AND status = 'cancelled_coach';
  IF v_coach_x = v_rows THEN
    RETURN FALSE;
  END IF;

  SELECT pays_coach INTO v_override
    FROM session_pay_overrides WHERE lesson_session_id = p_session_id;
  IF v_override IS NOT NULL THEN
    RETURN v_override;
  END IF;

  SELECT COUNT(*) INTO v_attended
    FROM attendance
   WHERE lesson_session_id = p_session_id
     AND status IN ('present', 'trial_paid', 'trial_free');
  IF v_attended > 0 THEN
    RETURN TRUE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM attendance
     WHERE lesson_session_id = p_session_id AND status = 'cancelled_rain'
  ) THEN
    v_tenant := session_tenant(p_session_id);
    SELECT rain_pays_coach INTO v_rain FROM tenants WHERE id = v_tenant;
    RETURN COALESCE(v_rain, FALSE);
  END IF;

  RETURN FALSE;
END;
$function$
;

DROP TRIGGER trg_follow_rain_pay ON public.tenants;
DROP FUNCTION public.set_rain_pay(uuid, boolean, date, boolean);
DROP FUNCTION private.follow_rain_pay();
DROP FUNCTION private.record_rain_pay(uuid, boolean, date, date);
DROP FUNCTION private.rain_pays_on(uuid, date);
DROP TABLE public.rain_pay_settings;
