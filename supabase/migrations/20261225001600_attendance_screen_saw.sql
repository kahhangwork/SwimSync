ALTER TABLE public.attendance ADD COLUMN screen_saw jsonb;
COMMENT ON COLUMN public.attendance.screen_saw IS
  'What the screen that sent this mark had seen: status = the saved mark (null for none), notice = the id of the parent''s message (null for none). A missing key is not checked.';

CREATE FUNCTION public.guard_attendance_screen_saw()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_kid    text := 'one child';
  v_notice uuid;
  v_what   text;
  v_removed boolean := false;
  v_school uuid;
BEGIN
  IF NEW.screen_saw IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NOT NEW.screen_saw ? 'status'
       OR OLD.status::text IS NOT DISTINCT FROM NEW.screen_saw->>'status'
       OR OLD.status = NEW.status THEN
      RETURN NEW;
    END IF;
    v_what := format('%s changed the mark for %%s while you had this lesson open.', replace(COALESCE((SELECT full_name FROM profiles WHERE id = COALESCE(CASE WHEN OLD.status <> 'holiday' THEN OLD.last_edited_by END, OLD.marked_by)), 'Someone'), '%', '%%'));
  ELSE
    IF NOT NEW.screen_saw ? 'notice' AND NEW.screen_saw->>'status' IS NULL THEN
      RETURN NEW;
    END IF;
    PERFORM 1 FROM students WHERE id = NEW.student_id FOR KEY SHARE;
    IF EXISTS (SELECT 1 FROM attendance
                WHERE lesson_session_id = NEW.lesson_session_id AND student_id = NEW.student_id) THEN
      RETURN NEW;
    END IF;
    v_removed := NEW.screen_saw->>'status' IS NOT NULL;
    SELECT n.id INTO v_notice
      FROM lesson_sessions ls
      JOIN absence_notices n ON n.class_id = ls.class_id AND n.session_date = ls.session_date
     WHERE ls.id = NEW.lesson_session_id AND n.student_id = NEW.student_id AND n.withdrawn_at IS NULL;
    IF NOT v_removed AND v_notice::text IS NOT DISTINCT FROM NEW.screen_saw->>'notice' THEN
      RETURN NEW;
    END IF;
    v_what := CASE WHEN v_removed THEN 'The saved mark for %s was removed while you had this lesson open.'
      WHEN v_notice IS NULL
      THEN 'The message that %s can''t come was taken back.'
      ELSE 'The school was just told that %s can''t come.' END;
  END IF;

  v_school := session_tenant(NEW.lesson_session_id);
  IF NOT (coach_is_main_on_session(NEW.lesson_session_id) OR is_platform_admin()
          OR has_admin_area(v_school, 'operations', 'edit')) THEN
    RETURN NEW;
  END IF;
  SELECT COALESCE((SELECT full_name FROM students WHERE id = NEW.student_id AND tenant_id = v_school), v_kid) INTO v_kid;
  IF TG_OP = 'UPDATE' OR v_removed THEN
    RAISE EXCEPTION '% Nothing was saved. Check the marks, then save again.', format(v_what, v_kid)
      USING ERRCODE = 'AN002', DETAIL = NEW.student_id::text;
  END IF;
  RAISE EXCEPTION '% Nothing was saved. Check the marks, then save again.', format(v_what, v_kid)
      USING ERRCODE = 'AN001', DETAIL = NEW.student_id::text;
END;
$function$;
REVOKE ALL ON FUNCTION public.guard_attendance_screen_saw() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER guard_screen_saw_trg
  BEFORE INSERT OR UPDATE OF screen_saw ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_screen_saw();
