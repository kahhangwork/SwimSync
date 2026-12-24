CREATE FUNCTION public.log_substitute_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session UUID := CASE WHEN TG_OP = 'DELETE' THEN OLD.lesson_session_id ELSE NEW.lesson_session_id END;
  v_lesson  JSONB;
BEGIN
  IF auth.uid() IS NULL OR (TG_OP = 'UPDATE' AND NEW.coach_id = OLD.coach_id) THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object('class_id', c.id, 'class_title', c.title, 'session_date', ls.session_date)
    INTO v_lesson
    FROM lesson_sessions ls JOIN classes c ON c.id = ls.class_id
   WHERE ls.id = v_session;
  IF v_lesson IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  VALUES (
    auth.uid(),
    CASE TG_OP WHEN 'INSERT' THEN 'substitute_assigned'
               WHEN 'UPDATE' THEN 'substitute_changed'
               ELSE 'substitute_removed' END,
    'lesson_session', v_session,
    CASE TG_OP WHEN 'UPDATE' THEN jsonb_build_object('coach_id', OLD.coach_id)
               WHEN 'DELETE' THEN v_lesson || jsonb_build_object('coach_id', OLD.coach_id) END,
    CASE WHEN TG_OP <> 'DELETE' THEN v_lesson || jsonb_build_object('coach_id', NEW.coach_id) END
  );
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.log_substitute_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_substitute_history
  AFTER INSERT OR UPDATE OR DELETE ON session_coaches
  FOR EACH ROW EXECUTE FUNCTION log_substitute_change();

CREATE OR REPLACE FUNCTION public.set_session_main_coach(p_session_id uuid, p_coach_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(session_tenant(p_session_id), 'operations', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to assign coaches for this business';
  END IF;

  INSERT INTO session_coaches (tenant_id, lesson_session_id, coach_id, assigned_by)
  VALUES ('00000000-0000-0000-0000-000000000000', p_session_id, p_coach_id, auth.uid())
  ON CONFLICT ON CONSTRAINT one_substitute_per_session DO UPDATE
    SET id          = EXCLUDED.id,
        coach_id    = EXCLUDED.coach_id,
        assigned_by = EXCLUDED.assigned_by,
        assigned_at = EXCLUDED.assigned_at;
END;
$function$;
