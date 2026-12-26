CREATE OR REPLACE FUNCTION public.family_lesson_estimates(p_school uuid, p_lessons jsonb)
 RETURNS TABLE(student_id uuid, class_id uuid, day date, credit_id uuid, price numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  family uuid:=current_parent_id();
  children uuid[];
  requests jsonb;
BEGIN
  IF NOT private.use_open_lessons() OR family IS NULL OR tenant_suspended(p_school) IS NOT FALSE
    OR NOT EXISTS (SELECT 1 FROM parent_tenants pt WHERE pt.tenant_id=p_school AND pt.parent_id=family AND pt.is_active) THEN
    RAISE insufficient_privilege;
  END IF;
  IF jsonb_typeof(p_lessons) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lessons)>500 THEN
    RAISE invalid_parameter_value;
  END IF;
  SELECT array_agg(ps.student_id) INTO children FROM parent_students ps WHERE ps.parent_id=family;
  WITH requested AS (
    SELECT DISTINCT q.student,q.class,q.day
      FROM jsonb_to_recordset(p_lessons) q(student uuid,class uuid,day date)
  ), valid AS (
    SELECT q.*,EXISTS (SELECT 1 FROM student_settlements st
              WHERE st.tenant_id=p_school AND st.student_id=q.student AND st.reversed_at IS NULL
                AND st.settled_through>=q.day) AS settled,
      private.lesson_starts_at(q.class,q.day) AS starts_at,
      private.lesson_category(q.student,q.class,q.day) AS category,
      CASE WHEN e.id IS NULL THEN m.home_class_id ELSE q.class END AS source
    FROM requested q JOIN students s ON s.id=q.student AND s.tenant_id=p_school AND s.id=ANY(children)
      JOIN classes c ON c.id=q.class AND c.tenant_id=p_school
      LEFT JOIN student_class_enrolments e ON e.student_id=q.student AND e.class_id=q.class AND e.is_active
           AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date<=q.day
      LEFT JOIN makeup_bookings m ON m.student_id=q.student AND m.class_id=q.class AND m.session_date=q.day
           AND m.cancelled_at IS NULL AND m.tenant_id=p_school
     WHERE (e.id IS NOT NULL OR m.home_class_id IS NOT NULL) AND q.day IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM lesson_sessions ls LEFT JOIN attendance a ON a.lesson_session_id=ls.id AND a.student_id=q.student
               WHERE ls.class_id=q.class AND ls.session_date=q.day AND (ls.cancelled_at IS NOT NULL OR a.id IS NOT NULL))
  ), ordered AS (
    SELECT v.*,row_number() OVER (ORDER BY v.starts_at,v.student,v.class) AS n FROM valid v
  )
  SELECT jsonb_agg(jsonb_build_object('n',v.n,'student_id',v.student,'class_id',v.class,'day',v.day,'starts_at',v.starts_at,
     'category_id',v.category,'missed',false,'settled',v.settled,
     'price',CASE WHEN NOT v.settled THEN nullif(r.price_per_lesson,0) END)) INTO requests
    FROM ordered v LEFT JOIN LATERAL class_rate_on(v.source,v.day) r ON true;
  IF coalesce(jsonb_array_length(requests),0)<>jsonb_array_length(p_lessons) THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY SELECT x.student_id,x.class_id,x.day,f.paid,x.price
    FROM jsonb_to_recordset(requests) x(n integer,student_id uuid,class_id uuid,day date,price numeric,settled boolean)
    LEFT JOIN private.allocate_open_lessons(p_school,children,
      (SELECT coalesce(jsonb_agg(j),'[]') FROM jsonb_array_elements(requests) j WHERE j->>'settled'='false')
    ) f ON f.asked=x.n
    WHERE x.settled OR f.asked IS NOT NULL
    ORDER BY x.n;
END;
$function$;

CREATE OR REPLACE FUNCTION public.withdraw_absence_notice(p_notice_id uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_notice absence_notices%ROWTYPE;
  v_parent boolean;
  v_when   timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT * INTO v_notice FROM absence_notices WHERE id = p_notice_id;
  v_parent := parent_owns_student(v_notice.student_id);
  IF (v_parent OR has_admin_area(v_notice.tenant_id, 'operations', 'edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'only this child''s parent or their school can take this back' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF private.use_open_lessons() THEN
    IF v_parent IS NOT TRUE AND v_notice.source IS DISTINCT FROM 'school' THEN
      RAISE insufficient_privilege;
    END IF;
    PERFORM private.lock_absences(v_notice.tenant_id);
  END IF;
  PERFORM 1 FROM students WHERE id = v_notice.student_id FOR UPDATE;
  SELECT * INTO v_notice FROM absence_notices WHERE id = p_notice_id FOR UPDATE;
  IF private.use_open_lessons() THEN
    IF NOT FOUND OR tenant_suspended(v_notice.tenant_id) IS NOT FALSE THEN RAISE insufficient_privilege; END IF;
    v_parent := parent_owns_student(v_notice.student_id) AND EXISTS (
      SELECT 1 FROM students s WHERE s.id=v_notice.student_id AND s.tenant_id=v_notice.tenant_id
    );
    IF (v_parent OR (v_notice.source='school' AND has_admin_area(v_notice.tenant_id,'operations','edit'))) IS NOT TRUE THEN
      RAISE insufficient_privilege;
    END IF;
  END IF;
  IF v_notice.withdrawn_at IS NOT NULL THEN
    RAISE EXCEPTION 'this was already taken back';
  END IF;
  IF EXISTS (SELECT 1 FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
              WHERE ls.class_id = v_notice.class_id AND ls.session_date = v_notice.session_date
                AND a.student_id = v_notice.student_id) THEN
    RAISE EXCEPTION 'attendance is already saved for this lesson';
  END IF;
  IF v_parent AND app_now() >= private.lesson_starts_at(v_notice.class_id, v_notice.session_date) THEN
    RAISE EXCEPTION 'this lesson has already started. Contact the school instead';
  END IF;

  UPDATE absence_notices SET withdrawn_at = app_now(), withdrawn_by = v_uid
   WHERE id = p_notice_id
  RETURNING withdrawn_at INTO v_when;
  RETURN v_when;
END;
$function$;
