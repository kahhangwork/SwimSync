CREATE POLICY students_insert ON public.students FOR INSERT TO authenticated
  WITH CHECK (is_platform_admin() OR has_admin_area(tenant_id, 'operations'::admin_area, 'edit'::admin_level));
GRANT INSERT ON public.students TO authenticated;
