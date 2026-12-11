-- ============================================================
-- Lock a class's weekday once it has a lesson recorded (BACKLOG Wave 10 #12).
--
-- classes.day_of_week is updated in place, not effective-dated. Expected
-- lesson dates (expectedLessonDates, class_unmarked_lesson_pairs) are
-- projected from the CURRENT weekday across the whole open window, so moving
-- a class with marked Sundays to Saturday makes every open-window Saturday
-- "expected and unmarked" (month blocked, no override), and
-- assert_class_runs_on then refuses edits to the real Sunday marks.
--
-- New: a BEFORE UPDATE trigger refuses a day_of_week change once any
-- lesson_sessions row exists for the class (any status — a cancelled lesson
-- is still a dated record on the old weekday). A trigger, not a check inside
-- set_class_terms, because classes_write also lets the app UPDATE the column
-- directly. Before the first lesson the weekday stays editable (typo fix);
-- start/end time stay editable — billing never reads the time.
--
-- Scope: app requests only (auth.uid() set — a signed-in user, the RPC
-- included, since SECURITY DEFINER keeps the JWT). Operator SQL, the
-- service role and UI-driver fixtures (no JWT subject) are untouched: a dozen
-- fixtures re-upsert day_of_week on classes that already hold lessons, as
-- their floor-derived dates move. The platform admin is NOT exempt — this is
-- data integrity, not a permission.
-- Rollback: supabase/rollback/20261212000200_lock_class_weekday_DOWN.sql
-- ============================================================

CREATE OR REPLACE FUNCTION public.guard_class_weekday_locked()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL
     AND EXISTS (SELECT 1 FROM lesson_sessions ls WHERE ls.class_id = NEW.id)
  THEN
    RAISE EXCEPTION
      'this class already has lessons recorded on %s, so its weekday cannot '
      'change — create a new class for the new day instead. Its time can '
      'still be edited.', initcap(OLD.day_of_week::text)
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_class_weekday_locked() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_class_weekday_locked
  BEFORE UPDATE ON public.classes
  FOR EACH ROW
  WHEN (NEW.day_of_week IS DISTINCT FROM OLD.day_of_week)
  EXECUTE FUNCTION public.guard_class_weekday_locked();
