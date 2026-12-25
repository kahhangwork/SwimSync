CREATE TABLE public.absence_charge_terms (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id    uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  enabled      boolean NOT NULL,
  notice_hours integer NOT NULL CHECK (notice_hours BETWEEN 1 AND 168),
  changed_at   timestamptz NOT NULL DEFAULT app_now(),
  changed_by   uuid NOT NULL REFERENCES public.profiles(id)
);
CREATE INDEX absence_charge_terms_tenant ON public.absence_charge_terms (tenant_id, id);
ALTER TABLE public.absence_charge_terms ENABLE ROW LEVEL SECURITY;
CREATE POLICY absence_charge_terms_select ON public.absence_charge_terms FOR SELECT TO authenticated
  USING (is_platform_admin() OR tenant_id = current_tenant_id() OR parent_in_tenant(tenant_id));
REVOKE ALL ON public.absence_charge_terms FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.absence_charge_terms TO authenticated;
GRANT SELECT ON public.absence_charge_terms TO service_role;

ALTER TABLE public.absence_notices ADD COLUMN entered_at timestamptz;

CREATE FUNCTION private.absence_charging_used(p_tenant uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.absence_charge_terms t WHERE t.tenant_id = p_tenant AND t.enabled)
$function$;
REVOKE ALL ON FUNCTION private.absence_charging_used(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.absence_charging_on(p_tenant uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT COALESCE((SELECT t.enabled FROM public.absence_charge_terms t WHERE t.tenant_id = p_tenant ORDER BY t.id DESC LIMIT 1), false)
$function$;
REVOKE ALL ON FUNCTION private.absence_charging_on(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.lock_absences(p_tenant uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('absence_charges:' || p_tenant::text, 0))
$function$;
REVOKE ALL ON FUNCTION private.lock_absences(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.absence_terms_for(p_tenant uuid, p_start timestamptz, OUT applies boolean, OUT hours integer, OUT deadline timestamptz)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_window integer;
  v_wider  integer;
BEGIN
  applies := false;
  SELECT t.notice_hours INTO v_window
    FROM (SELECT x.enabled, x.notice_hours FROM absence_charge_terms x
           WHERE x.tenant_id = p_tenant AND x.changed_at < p_start
           ORDER BY x.id DESC LIMIT 1) t
   WHERE t.enabled;
  IF v_window IS NULL THEN
    RETURN;
  END IF;

  LOOP
    SELECT max(p.notice_hours), min(p.notice_hours) INTO v_wider, hours
      FROM (SELECT x.enabled, x.notice_hours, x.changed_at, lead(x.changed_at) OVER (ORDER BY x.id) AS ended_at
              FROM absence_charge_terms x WHERE x.tenant_id = p_tenant) p
     WHERE p.enabled
       AND p.changed_at < p_start
       AND p.ended_at IS DISTINCT FROM p.changed_at
       AND (p.ended_at IS NULL OR p.ended_at > p_start - make_interval(hours => v_window));
    EXIT WHEN v_wider = v_window;
    v_window := v_wider;
  END LOOP;

  deadline := p_start - make_interval(hours => hours);
  applies := EXISTS (SELECT 1 FROM absence_charge_terms x WHERE x.tenant_id = p_tenant AND x.changed_at <= deadline)
    AND NOT EXISTS (
      SELECT 1
        FROM (SELECT x.enabled, x.changed_at, lead(x.changed_at) OVER (ORDER BY x.id) AS ended_at
                FROM absence_charge_terms x WHERE x.tenant_id = p_tenant) p
       WHERE NOT p.enabled
         AND p.changed_at < p_start
         AND p.ended_at IS DISTINCT FROM p.changed_at
         AND (p.ended_at IS NULL OR p.ended_at > absence_terms_for.deadline));
END;
$function$;
REVOKE ALL ON FUNCTION private.absence_terms_for(uuid, timestamptz) FROM PUBLIC, anon, authenticated, service_role;
