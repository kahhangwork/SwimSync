DROP FUNCTION public.package_usage(uuid);

CREATE FUNCTION public.package_usage(p_package uuid)
 RETURNS TABLE(lesson_date date, student_id uuid, student_name text, class_title text, amount numeric, source text, applied_at timestamp with time zone, reversed_at timestamp with time zone, missed boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_parent UUID;
BEGIN
  SELECT pp.tenant_id, pp.parent_id INTO v_tenant, v_parent FROM parent_packages pp WHERE pp.id = p_package;
  IF auth.uid() IS NULL OR v_tenant IS NULL
     OR NOT COALESCE(is_platform_admin()
             OR has_admin_area(v_tenant, 'packages', 'view')
             OR (v_parent = current_parent_id() AND NOT tenant_suspended(v_tenant)), false) THEN
    RAISE EXCEPTION 'not authorised to read this package' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT pa.lesson_date, pa.student_id, s.full_name, c.title, pa.amount, 'marking'::TEXT,
         pa.applied_at, pa.reversed_at,
         EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id = pa.lesson_session_id AND a.student_id = pa.student_id AND a.status = 'absent')
    FROM package_applications pa
    JOIN lesson_sessions ls ON ls.id = pa.lesson_session_id
    JOIN classes c          ON c.id = ls.class_id
    JOIN students s         ON s.id = pa.student_id
   WHERE pa.parent_package_id = p_package
  UNION ALL
  SELECT ii.session_date, ii.student_id, ii.student_name, ii.class_title, pa.amount, 'invoice'::TEXT,
         pa.applied_at, pa.reversed_at, ii.attendance_status = 'absent'
    FROM package_applications pa
    JOIN invoice_items ii ON ii.id = pa.invoice_item_id
   WHERE pa.parent_package_id = p_package
  ORDER BY 1 DESC, 3, 7 DESC;
END;
$function$;
REVOKE ALL ON FUNCTION public.package_usage(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.package_usage(uuid) TO authenticated;
