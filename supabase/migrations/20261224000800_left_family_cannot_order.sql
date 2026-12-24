CREATE FUNCTION public.parent_active_in_tenant(p_tenant_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM parent_tenants
     WHERE tenant_id = p_tenant_id AND parent_id = current_parent_id() AND is_active
  );
$function$;
REVOKE ALL ON FUNCTION public.parent_active_in_tenant(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.parent_active_in_tenant(uuid) TO authenticated;

CREATE FUNCTION public.guard_package_order_membership()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN NEW;
  END IF;
  IF NEW.parent_id = current_parent_id()
     AND NOT (is_platform_admin() OR has_admin_area(NEW.tenant_id, 'packages', 'edit'))
     AND NOT parent_active_in_tenant(NEW.tenant_id) THEN
    RAISE EXCEPTION 'You''re no longer with this school, so you can''t order its packages. Contact the school if that''s wrong.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.guard_package_order_membership() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_zz_order_needs_active_membership
  BEFORE INSERT ON public.parent_packages
  FOR EACH ROW EXECUTE FUNCTION public.guard_package_order_membership();
