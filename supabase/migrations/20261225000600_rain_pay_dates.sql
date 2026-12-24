CREATE TABLE public.rain_pay_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  pays_coach boolean NOT NULL,
  effective_from date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), -- clock: stamp
  UNIQUE (tenant_id, effective_from)
);
ALTER TABLE public.rain_pay_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rain_pay_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.rain_pay_settings TO authenticated;
GRANT ALL ON TABLE public.rain_pay_settings TO service_role;
CREATE POLICY rain_pay_settings_select ON public.rain_pay_settings FOR SELECT TO authenticated
  USING (is_platform_admin() OR has_admin_area(tenant_id, 'wages', 'view'));

CREATE FUNCTION private.rain_pays_on(p_tenant_id uuid, p_date date)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT r.pays_coach FROM rain_pay_settings r
   WHERE r.tenant_id = p_tenant_id AND r.effective_from <= p_date
   ORDER BY r.effective_from DESC
   LIMIT 1
$function$;

CREATE FUNCTION private.record_rain_pay(p_tenant_id uuid, p_pays boolean, p_from date, p_next date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_old boolean := private.rain_pays_on(p_tenant_id, p_from);
BEGIN
  INSERT INTO rain_pay_settings (tenant_id, pays_coach, effective_from)
  VALUES (p_tenant_id, p_pays, p_from)
  ON CONFLICT (tenant_id, effective_from) DO UPDATE SET pays_coach = EXCLUDED.pays_coach;
  UPDATE rain_pay_settings SET pays_coach = p_pays
   WHERE tenant_id = p_tenant_id AND effective_from > p_from
     AND (p_next IS NULL OR effective_from < p_next);

  DELETE FROM coach_payouts
   WHERE tenant_id = p_tenant_id AND status = 'draft'
     AND period_month >= to_char(p_from, 'YYYY-MM')
     AND (p_next IS NULL OR period_month <= to_char(p_next - 1, 'YYYY-MM'));

  IF auth.uid() IS NOT NULL THEN
    INSERT INTO audit_log (actor_id, action, entity_type, entity_id, old_value, new_value, tenant_id)
    VALUES (auth.uid(), 'rain_pay_changed', 'Tenant', p_tenant_id,
            jsonb_build_object('rain_pays_coach', v_old),
            jsonb_build_object('rain_pays_coach', p_pays, 'effective_from', p_from, 'effective_to', p_next - 1),
            p_tenant_id);
  END IF;
END;
$function$;

CREATE FUNCTION private.follow_rain_pay()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_paid text;
  v_from date;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO rain_pay_settings (tenant_id, pays_coach, effective_from)
    VALUES (NEW.id, NEW.rain_pays_coach, DATE '2000-01-01');
    RETURN NULL;
  END IF;

  IF NEW.rain_pays_coach = (SELECT r.pays_coach FROM rain_pay_settings r WHERE r.tenant_id = NEW.id ORDER BY r.effective_from DESC LIMIT 1) THEN
    RETURN NULL;
  END IF;

  LOCK TABLE coach_payouts IN SHARE ROW EXCLUSIVE MODE;
  v_paid := private.last_paid_coach_month(NEW.id);
  v_from := GREATEST(app_today(), ((v_paid || '-01')::date + interval '1 month')::date);
  DELETE FROM rain_pay_settings WHERE tenant_id = NEW.id AND effective_from > v_from;
  PERFORM private.record_rain_pay(NEW.id, NEW.rain_pays_coach, v_from, NULL);
  RETURN NULL;
END;
$function$;

CREATE TRIGGER trg_follow_rain_pay AFTER INSERT OR UPDATE OF rain_pays_coach ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION private.follow_rain_pay();

INSERT INTO public.rain_pay_settings (tenant_id, pays_coach, effective_from)
SELECT t.id, t.rain_pays_coach, DATE '2000-01-01' FROM public.tenants t;

CREATE FUNCTION public.set_rain_pay(p_tenant_id uuid, p_pays boolean, p_from date, p_expected boolean)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_paid text;
  v_old  boolean;
  v_next date;
BEGIN
  IF auth.uid() IS NULL OR p_tenant_id IS NULL
     OR (is_platform_admin() OR has_admin_area(p_tenant_id, 'wages', 'edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'your role cannot change pay for rain' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_pays IS NULL THEN
    RAISE EXCEPTION 'choose whether lessons cancelled by rain are paid';
  END IF;
  IF p_from IS NULL OR p_from > app_today() THEN
    RAISE EXCEPTION 'a change to rain pay can start today or earlier, not in the future';
  END IF;

  PERFORM 1 FROM tenants WHERE id = p_tenant_id FOR NO KEY UPDATE;
  LOCK TABLE coach_payouts IN SHARE ROW EXCLUSIVE MODE;
  v_paid := private.last_paid_coach_month(p_tenant_id);
  IF v_paid >= to_char(p_from, 'YYYY-MM') THEN
    RAISE EXCEPTION 'coach pay is settled up to %, so a change to rain pay can only start from % or later',
      sg_date_label((v_paid || '-01')::date, 'Mon YYYY'),
      sg_date_label(((v_paid || '-01')::date + interval '1 month')::date, 'DD Mon YYYY');
  END IF;

  v_old := private.rain_pays_on(p_tenant_id, p_from);
  IF v_old IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'someone has changed pay for rain since you opened it. Check it and try again';
  END IF;

  SELECT min(effective_from) INTO v_next FROM rain_pay_settings
   WHERE tenant_id = p_tenant_id AND effective_from > p_from AND pays_coach <> v_old;
  IF v_old = p_pays THEN
    RETURN v_next - 1;
  END IF;

  PERFORM private.record_rain_pay(p_tenant_id, p_pays, p_from, v_next);
  IF v_next IS NULL THEN
    UPDATE tenants SET rain_pays_coach = p_pays WHERE id = p_tenant_id;
  END IF;
  RETURN v_next - 1;
END;
$function$;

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
  v_date     DATE;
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
    SELECT session_date INTO v_date FROM lesson_sessions WHERE id = p_session_id;
    v_rain := private.rain_pays_on(v_tenant, v_date);
    IF v_rain IS NULL THEN
      RAISE EXCEPTION 'no rain pay setting in force for business % on % — refusing to price this lesson', v_tenant, v_date;
    END IF;
    RETURN v_rain;
  END IF;

  RETURN FALSE;
END;
$function$
;

REVOKE ALL ON FUNCTION private.rain_pays_on(uuid, date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.record_rain_pay(uuid, boolean, date, date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.follow_rain_pay() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_rain_pay(uuid, boolean, date, boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_rain_pay(uuid, boolean, date, boolean) TO authenticated;
