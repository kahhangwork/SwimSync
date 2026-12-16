CREATE OR REPLACE FUNCTION public.add_unclaimed_student(p_class_id uuid, p_full_name text, p_kind unclaimed_student_kind, p_session_date date DEFAULT NULL::date, p_status attendance_status DEFAULT NULL::attendance_status, p_date_of_birth date DEFAULT NULL::date, p_contact_name text DEFAULT NULL::text, p_contact_phone text DEFAULT NULL::text, p_contact_email text DEFAULT NULL::text, p_starts_on date DEFAULT NULL::date, p_gender gender_type DEFAULT NULL::gender_type)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor    UUID := auth.uid();
  v_tenant   UUID;
  v_student  UUID;
  v_name     TEXT := trim(COALESCE(p_full_name, ''));
  v_start_at TIMESTAMPTZ;
  v_dup_active BOOLEAN;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'a name is required' USING ERRCODE = 'check_violation';
  END IF;

  v_tenant := class_tenant(p_class_id);
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  IF p_kind = 'trial' THEN
    IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
      RAISE EXCEPTION 'only this business''s admin may book a trial';
    END IF;
    IF p_session_date IS NULL THEN
      RAISE EXCEPTION 'a trial needs the date of the lesson'
        USING ERRCODE = 'check_violation';
    END IF;
    IF p_starts_on IS NOT NULL THEN
      RAISE EXCEPTION 'a trial has its own lesson date — no start date'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'not permitted to add a student to this class';
  ELSE
    v_start_at := enrolment_start_at(v_tenant, p_starts_on);
  END IF;

  IF p_gender IS NULL THEN
    RAISE EXCEPTION 'a gender is required' USING ERRCODE = 'check_violation';
  END IF;

  IF p_date_of_birth IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('student_no_dob:' || v_tenant::text || ':' || lower(v_name), 0));

    SELECT s.is_active INTO v_dup_active
      FROM students s
     WHERE s.tenant_id = v_tenant
       AND s.date_of_birth IS NULL
       AND lower(btrim(s.full_name)) = lower(v_name)
     ORDER BY s.is_active DESC
     LIMIT 1;

    IF v_dup_active THEN
      RAISE EXCEPTION
        'A child called % with no date of birth is already registered with this business. If this is the same child, find them on the Students page instead of adding them again. If it is a different child, add a date of birth to one of them.',
        v_name
        USING ERRCODE = 'unique_violation';
    ELSIF NOT v_dup_active THEN
      RAISE EXCEPTION
        'A child called % with no date of birth is already registered with this business, but is inactive. If this is the same child, open them from the Inactive filter on the Students page and press Set active. If it is a different child, add a date of birth to one of them.',
        v_name
        USING ERRCODE = 'unique_violation';
    END IF;
  END IF;

  BEGIN
    INSERT INTO students (
      full_name, date_of_birth, gender, tenant_id, created_by, assignment_status,
      provisional_contact_name, provisional_contact_phone, provisional_contact_email
    )
    VALUES (
      v_name, p_date_of_birth, p_gender, v_tenant, v_actor,
      (CASE WHEN p_kind = 'trial' THEN 'unassigned' ELSE 'assigned' END)::assignment_status,
      NULLIF(trim(COALESCE(p_contact_name, '')), ''),
      NULLIF(trim(COALESCE(p_contact_phone, '')), ''),
      NULLIF(trim(COALESCE(p_contact_email, '')), '')
    )
    RETURNING id INTO v_student;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION
      'A child called % with that date of birth is already registered with this business. If this is the same child, find them on the roster instead of adding them again.',
      v_name
      USING ERRCODE = 'unique_violation';
  END;

  IF p_kind = 'trial' THEN
    PERFORM book_trial(p_class_id, p_session_date, v_student);
  ELSE
    INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at)
    VALUES (v_student, p_class_id, v_start_at);
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (
    v_actor,
    CASE WHEN p_kind = 'trial' THEN 'unclaimed_trial_booked'
         ELSE 'unclaimed_student_added' END,
    'Student',
    v_student,
    (SELECT to_jsonb(s) FROM students s WHERE s.id = v_student)
  );

  RETURN v_student;
END;
$function$;
