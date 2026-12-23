CREATE OR REPLACE FUNCTION public.seed_standard_roles(p_tenant uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  r RECORD;
  v_id UUID;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('full_admin', 'Full admin',
     '{"operations":"edit","profile":"edit","admins":"edit","pricing":"edit","billing":"edit","packages":"edit","wages":"edit","accounting":"edit"}'),
    ('operations_assistant', 'Operations assistant',
     '{"operations":"edit","profile":"edit","admins":"none","pricing":"none","billing":"none","packages":"none","wages":"none","accounting":"none"}'),
    ('front_desk', 'Front desk',
     '{"operations":"edit","profile":"none","admins":"none","pricing":"none","billing":"none","packages":"none","wages":"none","accounting":"none"}'),
    ('co_admin_as_before', 'Co-admin (as before)',
     '{"operations":"edit","profile":"edit","admins":"none","pricing":"edit","billing":"edit","packages":"edit","wages":"edit","accounting":"none"}')
  ) AS t(key, name, grid)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM tenant_roles WHERE tenant_id = p_tenant AND standard_key = r.key) THEN
      INSERT INTO tenant_roles (tenant_id, name, standard_key)
      VALUES (p_tenant, r.name, r.key) RETURNING id INTO v_id;
      PERFORM set_role_grid(v_id, r.grid::jsonb);
    END IF;
  END LOOP;
END;
$function$
;

UPDATE public.tenant_role_permissions p
   SET level = 'none'
  FROM public.tenant_roles r
 WHERE r.id = p.role_id AND r.standard_key = 'front_desk' AND p.area = 'pricing' AND p.level = 'view'
   AND NOT EXISTS (SELECT 1 FROM public.tenant_role_permissions o
                    WHERE o.role_id = r.id AND o.area <> 'pricing'
                      AND o.level <> CASE WHEN o.area = 'operations' THEN 'edit' ELSE 'none' END::public.admin_level)
   AND NOT EXISTS (SELECT 1 FROM public.audit_log a
                    WHERE a.entity_id = r.id AND a.action = 'role_permissions_updated');

DROP POLICY class_rate_overrides_admin ON public.class_rate_overrides;
DROP POLICY class_rate_overrides_admin_select ON public.class_rate_overrides;
CREATE POLICY class_rate_overrides_admin ON public.class_rate_overrides TO authenticated
  USING (is_platform_admin() OR has_admin_area(class_tenant(class_id), 'pricing', 'edit'))
  WITH CHECK (is_platform_admin() OR has_admin_area(class_tenant(class_id), 'pricing', 'edit'));
CREATE POLICY class_rate_overrides_admin_select ON public.class_rate_overrides FOR SELECT TO authenticated
  USING (is_platform_admin() OR has_admin_area(class_tenant(class_id), 'pricing', 'view'));

GRANT EXECUTE ON FUNCTION public.coach_rate_on(uuid, date, coach_rate_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.session_pay_amount(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.session_pay_amount(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.session_carried_for_coach(uuid, uuid, uuid, uuid) TO authenticated;
