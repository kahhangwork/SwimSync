CREATE UNIQUE INDEX parent_students_one_parent_per_child
  ON public.parent_students (student_id);
