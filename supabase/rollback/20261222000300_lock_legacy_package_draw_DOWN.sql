CREATE OR REPLACE FUNCTION public.draw_package_backlog(p_package uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_status TEXT;
  v_n      INTEGER := 0;
  les      RECORD;
BEGIN
  SELECT pp.tenant_id, pp.status INTO v_tenant, v_status FROM parent_packages pp WHERE pp.id = p_package;
  IF auth.uid() IS NULL OR v_tenant IS NULL
     OR NOT COALESCE(is_platform_admin() OR has_admin_area(v_tenant, 'packages', 'edit'), false) THEN
    RAISE EXCEPTION 'not authorised to change this package' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_status <> 'active' THEN
    RAISE EXCEPTION 'only an active package can draw lessons';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('draw_package_backlog:' || v_tenant::text, 0));
  FOR les IN SELECT * FROM package_backlog_lessons(p_package) LOOP
    IF package_draw_for(les.lesson_session_id, les.student_id) IS NOT NULL THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN v_n;
END;
$function$
;

GRANT EXECUTE ON FUNCTION public.extend_package(uuid, integer, text) TO authenticated, service_role;
