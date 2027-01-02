ALTER POLICY students_select ON public.students USING (
  (SELECT is_platform_admin())
  OR (created_by = (SELECT auth.uid()) AND NOT tenant_suspended(tenant_id))
  OR ((SELECT has_admin_area(current_tenant_id(), 'operations', 'view'))
      AND tenant_id = (SELECT current_tenant_id()))
  OR id IN (SELECT my_family_student_ids())
  OR id IN (SELECT my_coached_student_ids())
);

ALTER POLICY students_update ON public.students USING (
  is_platform_admin()
  OR (created_by = auth.uid() AND NOT tenant_suspended(tenant_id))
  OR parent_owns_student(id)
  OR has_admin_area(tenant_id, 'operations', 'edit')
) WITH CHECK (
  is_platform_admin()
  OR (created_by = auth.uid() AND NOT tenant_suspended(tenant_id))
  OR parent_owns_student(id)
  OR has_admin_area(tenant_id, 'operations', 'edit')
);

CREATE OR REPLACE FUNCTION public.is_platform_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'platform_admin'
  );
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
  );
$function$;

CREATE OR REPLACE FUNCTION public.current_tenant_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT tenant_id FROM profiles WHERE id = auth.uid();
$function$;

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

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (auth.uid(), 'admin_role_removed', 'Profile', p_profile_id,
          jsonb_build_object('tenant_id', v_tenant));
END;
$function$;

DROP FUNCTION public.platform_reset_two_step(uuid, text);
DROP FUNCTION public.two_step_status();
DROP FUNCTION public.two_step_passed();
DROP FUNCTION private.two_step_state();
DROP TABLE private.two_step_required;
