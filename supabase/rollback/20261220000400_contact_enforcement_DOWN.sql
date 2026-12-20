BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TRIGGER require_student_contact_number ON public.students;
DROP TRIGGER require_profile_contact_number ON public.profiles;
DROP FUNCTION private.require_contact_number();
COMMIT;
