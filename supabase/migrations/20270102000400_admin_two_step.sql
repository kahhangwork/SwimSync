CREATE TABLE private.two_step_required (required boolean PRIMARY KEY CHECK (required));
ALTER TABLE private.two_step_required ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.two_step_required FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.two_step_state()
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_token   jsonb := auth.jwt();
  v_me      uuid := auth.uid();
  v_session auth.aal_level;
BEGIN
  IF v_token ? 'session_id' THEN
    SELECT s.aal INTO v_session FROM auth.sessions s
     WHERE s.id = (v_token->>'session_id')::uuid AND s.user_id = v_me;
  END IF;
  IF v_session = 'aal2' AND v_token->>'aal' = 'aal2' THEN
    RETURN 'code';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p
                  WHERE p.id = v_me AND p.role IN ('tenant_admin', 'platform_admin')) THEN
    RETURN 'free';
  END IF;
  IF v_token ? 'session_id' AND v_session IS NULL THEN
    RETURN 'signed_out';
  END IF;
  IF EXISTS (SELECT 1 FROM private.two_step_required)
     OR EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = v_me AND f.status = 'verified') THEN
    RETURN 'locked';
  END IF;
  RETURN 'free';
END;
$$;
REVOKE ALL ON FUNCTION private.two_step_state() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.two_step_passed()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT private.two_step_state() IN ('code', 'free');
$$;

CREATE FUNCTION public.two_step_status()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT COALESCE((
    SELECT CASE
             WHEN me.state = 'signed_out' THEN 'signed_out'
             WHEN me.state = 'locked' THEN CASE WHEN f.verified > 0 THEN 'needs_code' ELSE 'needs_setup' END
             WHEN f.verified = 1 AND (p.role = 'platform_admin'
                  OR EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = p.tenant_id AND t.owner_profile_id = p.id))
               THEN 'needs_backup'
             ELSE 'ok'
           END
      FROM public.profiles p
      CROSS JOIN (SELECT private.two_step_state() AS state) me
      CROSS JOIN LATERAL (SELECT count(*) AS verified FROM auth.mfa_factors m
                           WHERE m.user_id = p.id AND m.status = 'verified') f
     WHERE p.id = auth.uid() AND p.role IN ('tenant_admin', 'platform_admin')
  ), 'ok');
$$;

CREATE OR REPLACE FUNCTION public.is_platform_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'platform_admin'
  ) AND private.two_step_state() IN ('code', 'free');
$function$;

CREATE OR REPLACE FUNCTION public.is_tenant_admin(p_tenant_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT p_tenant_id IS NOT NULL
     AND NOT tenant_suspended(p_tenant_id)
     AND EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
      AND role = 'tenant_admin'
      AND tenant_id = p_tenant_id
      AND admin_disabled_at IS NULL
  )
     AND private.two_step_state() IN ('code', 'free');
$function$;

CREATE OR REPLACE FUNCTION public.current_tenant_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT tenant_id FROM profiles
   WHERE id = auth.uid()
     AND (role NOT IN ('tenant_admin', 'platform_admin') OR private.two_step_state() IN ('code', 'free')
          OR current_coach_id() IS NOT NULL);
$function$;

CREATE FUNCTION public.platform_reset_two_step(p_profile_id uuid, p_approved_by text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_tenant   uuid;
  v_approver text := btrim(COALESCE(p_approved_by, ''), E' \t\r\n');
  v_removed  integer;
BEGIN
  IF NOT public.is_platform_admin() OR private.two_step_state() <> 'code' THEN
    RAISE EXCEPTION 'Enter the code from your own authenticator app first.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_approver = '' THEN
    RAISE EXCEPTION 'Enter who approved this.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT p.tenant_id INTO v_tenant FROM public.profiles p
   WHERE p.id = p_profile_id AND p.role = 'tenant_admin' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That person is not a school admin.' USING ERRCODE = 'no_data_found';
  END IF;

  DELETE FROM auth.mfa_factors WHERE user_id = p_profile_id AND status = 'verified';
  GET DIAGNOSTICS v_removed = ROW_COUNT;
  IF v_removed = 0 THEN
    RAISE EXCEPTION 'That admin has no authenticator to remove.' USING ERRCODE = 'no_data_found';
  END IF;
  DELETE FROM auth.mfa_factors WHERE user_id = p_profile_id;
  DELETE FROM auth.sessions WHERE user_id = p_profile_id;

  INSERT INTO public.audit_log (tenant_id, actor_id, action, entity_type, entity_id, old_value, new_value)
  VALUES (v_tenant, auth.uid(), 'two_step_reset', 'Profile', p_profile_id,
          jsonb_build_object('authenticators', v_removed),
          jsonb_build_object('authenticators', 0, 'approved_by', v_approver));
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_admin_role(p_profile_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_target profiles%ROWTYPE;
BEGIN
  SELECT tenant_id INTO v_tenant FROM profiles WHERE id = auth.uid();
  IF NOT has_admin_area(v_tenant, 'admins', 'edit') THEN
    RAISE EXCEPTION 'only the business owner may manage admin accounts';
  END IF;

  SELECT * INTO v_target FROM profiles
   WHERE id = p_profile_id AND tenant_id = v_tenant AND role = 'tenant_admin';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not an admin of your business';
  END IF;

  IF p_profile_id = (SELECT owner_profile_id FROM tenants WHERE id = v_tenant)
     AND p_profile_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'the business owner cannot be changed by another admin'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_profile_id = auth.uid() THEN
    RAISE EXCEPTION 'the owner cannot remove their own admin role';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM coaches WHERE profile_id = p_profile_id) THEN
    RAISE EXCEPTION
      'this admin is not a coach — a pure admin account is deleted, not demoted';
  END IF;

  UPDATE profiles SET role = 'coach', admin_disabled_at = NULL
   WHERE id = p_profile_id;
  DELETE FROM auth.mfa_factors WHERE user_id = p_profile_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (auth.uid(), 'admin_role_removed', 'Profile', p_profile_id,
          jsonb_build_object('tenant_id', v_tenant));
END;
$function$;

REVOKE ALL ON FUNCTION public.two_step_passed(), public.two_step_status(),
  public.platform_reset_two_step(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.two_step_passed(), public.two_step_status(),
  public.platform_reset_two_step(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.two_step_passed() TO service_role;

ALTER POLICY students_select ON public.students USING (
  (SELECT is_platform_admin())
  OR (created_by = (SELECT auth.uid()) AND NOT tenant_suspended(tenant_id) AND (SELECT two_step_passed()))
  OR ((SELECT has_admin_area(current_tenant_id(), 'operations', 'view'))
      AND tenant_id = (SELECT current_tenant_id()))
  OR id IN (SELECT my_family_student_ids())
  OR id IN (SELECT my_coached_student_ids())
);

ALTER POLICY students_update ON public.students USING (
  is_platform_admin()
  OR (created_by = auth.uid() AND NOT tenant_suspended(tenant_id) AND (SELECT two_step_passed()))
  OR parent_owns_student(id)
  OR has_admin_area(tenant_id, 'operations', 'edit')
) WITH CHECK (
  is_platform_admin()
  OR (created_by = auth.uid() AND NOT tenant_suspended(tenant_id) AND (SELECT two_step_passed()))
  OR parent_owns_student(id)
  OR has_admin_area(tenant_id, 'operations', 'edit')
);
