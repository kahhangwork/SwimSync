DROP TRIGGER guard_screen_saw_trg ON public.attendance;
DROP FUNCTION public.guard_attendance_screen_saw();
ALTER TABLE public.attendance DROP COLUMN screen_saw;
