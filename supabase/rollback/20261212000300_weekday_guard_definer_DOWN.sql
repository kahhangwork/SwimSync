-- Rollback for 20261212000300: the weekday lock's trigger reverts to invoker
-- rights (its EXISTS runs under the caller's RLS again). The lock itself stays.
ALTER FUNCTION public.guard_class_weekday_locked() SECURITY INVOKER;
