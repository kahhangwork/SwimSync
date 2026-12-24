CREATE OR REPLACE FUNCTION public.set_students_active(p_student_ids uuid[], p_active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor  UUID := auth.uid();
  v_sid    UUID;
  v_tenant UUID;
  v_old    JSONB;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF p_student_ids IS NULL OR array_length(p_student_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'no students given';
  END IF;

  FOREACH v_sid IN ARRAY p_student_ids LOOP
    SELECT tenant_id INTO v_tenant FROM students WHERE id = v_sid;
    IF v_tenant IS NULL THEN
      RAISE EXCEPTION 'student % not found', v_sid;
    END IF;

    IF NOT (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'edit')
            OR coach_serves_student(v_sid)) THEN
      RAISE EXCEPTION 'not permitted to change this student';
    END IF;

    SELECT to_jsonb(s) INTO v_old FROM students s WHERE s.id = v_sid;

    IF NOT p_active THEN
      UPDATE student_class_enrolments
         SET is_active = FALSE, unenrolled_at = app_now()
       WHERE student_id = v_sid AND is_active;
    END IF;

    UPDATE students
       SET is_active      = p_active,
           inactivated_at = CASE WHEN p_active THEN NULL ELSE NOW() END, -- clock: stamp
           assignment_status = CASE WHEN p_active THEN assignment_status
                                    ELSE 'unassigned'::assignment_status END,
           updated_at     = NOW() -- clock: stamp
     WHERE id = v_sid;

    INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                           old_value, new_value, tenant_id)
    VALUES (v_actor,
            CASE WHEN p_active THEN 'student_reactivated' ELSE 'student_set_inactive' END,
            'Student', v_sid, v_old,
            (SELECT to_jsonb(s) FROM students s WHERE s.id = v_sid), v_tenant);

    UPDATE parent_tenants pt
       SET is_active      = p_active,
           inactivated_at = CASE WHEN p_active THEN NULL ELSE NOW() END -- clock: stamp
      FROM parent_students ps
     WHERE ps.student_id = v_sid
       AND pt.parent_id  = ps.parent_id
       AND pt.tenant_id  = v_tenant
       AND pt.is_active IS DISTINCT FROM p_active
       AND (
         p_active
         OR NOT EXISTS (
           SELECT 1 FROM students s2
             JOIN parent_students ps2 ON ps2.student_id = s2.id
            WHERE ps2.parent_id = ps.parent_id
              AND s2.tenant_id  = v_tenant
              AND s2.is_active
         )
       );
  END LOOP;
END;
$function$;
