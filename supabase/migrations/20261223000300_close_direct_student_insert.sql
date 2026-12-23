DROP POLICY students_insert ON public.students;
REVOKE INSERT ON public.students FROM authenticated;
