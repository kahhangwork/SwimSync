-- Rollback for 20261212000200: removes the weekday lock. Re-opens the gap where
-- moving a class's weekday after lessons were recorded blocks billing.
DROP TRIGGER IF EXISTS trg_class_weekday_locked ON public.classes;
DROP FUNCTION IF EXISTS public.guard_class_weekday_locked();
