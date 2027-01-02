ALTER POLICY parent_students_select ON public.parent_students USING (
  (parent_id = current_parent_id() AND parent_owns_student(student_id))
  OR is_platform_admin()
  OR tenant_serves_parent(parent_id)
  OR coach_serves_parent(parent_id)
);

ALTER POLICY parents_select ON public.parents USING (
  profile_id = auth.uid()
  OR is_platform_admin()
  OR tenant_serves_parent(id)
  OR tenant_admin_has_member(id)
);

DROP FUNCTION public.my_coached_parent_ids();
DROP FUNCTION public.my_school_member_ids();
DROP FUNCTION public.my_school_parent_ids();

ALTER POLICY students_select ON public.students USING (
  is_platform_admin()
  OR (created_by = auth.uid() AND NOT tenant_suspended(tenant_id))
  OR parent_owns_student(id)
  OR has_admin_area(tenant_id, 'operations', 'view')
  OR coach_serves_student(id)
  OR coach_rostered_with_student(id)
  OR coach_taught_student(id)
);

ALTER POLICY enrolments_select ON public.student_class_enrolments USING (
  is_platform_admin()
  OR parent_owns_student(student_id)
  OR coach_owns_class(class_id)
  OR coach_rostered_in_class(class_id)
  OR has_admin_area(class_tenant(class_id), 'operations', 'view')
);

ALTER POLICY enrolments_write ON public.student_class_enrolments USING (
  is_platform_admin() OR has_admin_area(class_tenant(class_id), 'operations', 'edit')
) WITH CHECK (
  is_platform_admin() OR has_admin_area(class_tenant(class_id), 'operations', 'edit')
);

DROP FUNCTION public.my_coached_student_ids();
DROP FUNCTION public.my_coached_class_ids();
DROP FUNCTION public.my_family_student_ids();
