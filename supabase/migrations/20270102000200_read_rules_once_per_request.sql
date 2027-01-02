CREATE FUNCTION public.my_family_student_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT ps.student_id
    FROM parent_students ps
    JOIN students s ON s.id = ps.student_id
   WHERE ps.parent_id = (SELECT current_parent_id())
     AND NOT tenant_suspended(s.tenant_id);
$$;

CREATE FUNCTION public.my_coached_class_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT c.id FROM classes c WHERE c.coach_id = (SELECT current_coach_id())
  UNION
  SELECT s.class_id
    FROM class_shadow_coaches s
   WHERE s.coach_id = (SELECT current_coach_id())
     AND s.effective_from <= today_sg()
     AND (s.effective_to IS NULL OR s.effective_to >= today_sg())
  UNION
  SELECT ls.class_id
    FROM session_coaches sc
    JOIN lesson_sessions ls ON ls.id = sc.lesson_session_id
   WHERE sc.coach_id = (SELECT current_coach_id());
$$;

CREATE FUNCTION public.my_coached_student_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH mine AS MATERIALIZED (SELECT my_coached_class_ids() AS class_id)
  SELECT e.student_id FROM student_class_enrolments e JOIN mine USING (class_id)
  UNION
  SELECT tb.student_id FROM trial_bookings tb JOIN mine USING (class_id)
  UNION
  SELECT mb.student_id FROM makeup_bookings mb JOIN mine USING (class_id);
$$;

REVOKE ALL ON FUNCTION public.my_family_student_ids(), public.my_coached_class_ids(),
  public.my_coached_student_ids() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_family_student_ids(), public.my_coached_class_ids(),
  public.my_coached_student_ids() TO authenticated, service_role;

ALTER POLICY students_select ON public.students USING (
  (SELECT is_platform_admin())
  OR (created_by = (SELECT auth.uid()) AND NOT tenant_suspended(tenant_id))
  OR ((SELECT has_admin_area(current_tenant_id(), 'operations', 'view'))
      AND tenant_id = (SELECT current_tenant_id()))
  OR id IN (SELECT my_family_student_ids())
  OR id IN (SELECT my_coached_student_ids())
);

ALTER POLICY enrolments_select ON public.student_class_enrolments USING (
  (SELECT is_platform_admin())
  OR ((SELECT has_admin_area(current_tenant_id(), 'operations', 'view'))
      AND class_tenant(class_id) = (SELECT current_tenant_id()))
  OR student_id IN (SELECT my_family_student_ids())
  OR class_id IN (SELECT my_coached_class_ids())
);

ALTER POLICY enrolments_write ON public.student_class_enrolments USING (
  (SELECT is_platform_admin())
  OR ((SELECT has_admin_area(current_tenant_id(), 'operations', 'edit'))
      AND class_tenant(class_id) = (SELECT current_tenant_id()))
) WITH CHECK (
  (SELECT is_platform_admin())
  OR ((SELECT has_admin_area(current_tenant_id(), 'operations', 'edit'))
      AND class_tenant(class_id) = (SELECT current_tenant_id()))
);

CREATE FUNCTION public.my_school_parent_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT ps.parent_id
    FROM parent_students ps
    JOIN students s ON s.id = ps.student_id
   WHERE s.tenant_id = (SELECT current_tenant_id());
$$;

CREATE FUNCTION public.my_school_member_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT pt.parent_id
    FROM parent_tenants pt
   WHERE pt.tenant_id = (SELECT current_tenant_id())
     AND (SELECT has_admin_area(current_tenant_id(), 'operations', 'view'));
$$;

CREATE FUNCTION public.my_coached_parent_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT ps.parent_id
    FROM parent_students ps
    JOIN student_class_enrolments e ON e.student_id = ps.student_id AND e.is_active
    JOIN classes c ON c.id = e.class_id
   WHERE c.coach_id = (SELECT current_coach_id());
$$;

REVOKE ALL ON FUNCTION public.my_school_parent_ids(), public.my_school_member_ids(),
  public.my_coached_parent_ids() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_school_parent_ids(), public.my_school_member_ids(),
  public.my_coached_parent_ids() TO authenticated, service_role;

ALTER POLICY parent_students_select ON public.parent_students USING (
  (SELECT is_platform_admin())
  OR (parent_id = (SELECT current_parent_id()) AND student_id IN (SELECT my_family_student_ids()))
  OR parent_id IN (SELECT my_school_parent_ids())
  OR parent_id IN (SELECT my_coached_parent_ids())
);

ALTER POLICY parents_select ON public.parents USING (
  (SELECT is_platform_admin())
  OR profile_id = (SELECT auth.uid())
  OR id IN (SELECT my_school_parent_ids())
  OR id IN (SELECT my_school_member_ids())
);
