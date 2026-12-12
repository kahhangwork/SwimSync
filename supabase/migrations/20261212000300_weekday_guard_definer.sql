-- The weekday lock's trigger sees every lesson, not only the caller's
-- (hardening of 20261212000200).
--
-- guard_class_weekday_locked() asks "does this class have ANY lesson?" with an
-- EXISTS over lesson_sessions. As an invoker-rights function that EXISTS ran
-- under the CALLER's RLS, so a caller allowed to UPDATE a class but not to see
-- its lessons would get "none" and move the weekday. Not reachable today
-- (classes_write needs operations:edit, which implies sessions_select's
-- operations:view; set_class_terms is already SECURITY DEFINER), but it would
-- open silently the day those two policies diverge. A guard must not depend on
-- what the caller is allowed to read.
--
-- ALTER, not CREATE OR REPLACE: the body is unchanged (search_path is already
-- pinned to public; it reads auth.uid(), never current_user — §7.38). EXECUTE
-- stays revoked from PUBLIC/anon/authenticated; a trigger needs none.
--
-- Rollback: supabase/rollback/20261212000300_weekday_guard_definer_DOWN.sql

ALTER FUNCTION public.guard_class_weekday_locked() SECURITY DEFINER;
