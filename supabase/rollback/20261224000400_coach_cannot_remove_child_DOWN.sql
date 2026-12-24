CREATE OR REPLACE FUNCTION public.close_student_enrolment(p_student_id uuid, p_set_inactive boolean, p_class_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor  UUID := auth.uid();
  v_tenant UUID;
  v_old    JSONB;
  v_left   INT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF p_set_inactive THEN
    PERFORM set_students_active(ARRAY[p_student_id], FALSE);
    RETURN;
  END IF;

  IF p_class_id IS NULL THEN
    RAISE EXCEPTION
      'name the class to remove them from — a child may be in more than one';
  END IF;

  SELECT tenant_id INTO v_tenant FROM students WHERE id = p_student_id;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'student not found';
  END IF;

  IF NOT (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'edit')
          OR coach_owns_class(p_class_id)) THEN
    RAISE EXCEPTION 'not permitted to change this student''s enrolment';
  END IF;

  SELECT to_jsonb(s) INTO v_old FROM students s WHERE s.id = p_student_id;

  UPDATE student_class_enrolments
     SET is_active = FALSE, unenrolled_at = app_now()
   WHERE student_id = p_student_id
     AND class_id   = p_class_id
     AND is_active;

  SELECT count(*) INTO v_left
    FROM student_class_enrolments
   WHERE student_id = p_student_id AND is_active;

  UPDATE students
     SET assignment_status = CASE WHEN v_left = 0
                                  THEN 'unassigned'::assignment_status
                                  ELSE assignment_status END,
         updated_at        = NOW() -- clock: stamp
   WHERE id = p_student_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value, tenant_id)
  VALUES (v_actor, 'student_removed_from_class', 'Student', p_student_id,
          v_old || jsonb_build_object('removed_from_class_id', p_class_id),
          (SELECT to_jsonb(s) FROM students s WHERE s.id = p_student_id), v_tenant);
END;
$function$;
