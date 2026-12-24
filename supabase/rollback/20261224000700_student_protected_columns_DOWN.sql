BEGIN;
DROP TRIGGER trg_student_protected_columns ON public.students;
DROP FUNCTION public.guard_student_columns();
COMMIT;
