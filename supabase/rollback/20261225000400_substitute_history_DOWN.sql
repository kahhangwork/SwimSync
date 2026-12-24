DROP TRIGGER trg_substitute_history ON session_coaches;
DROP FUNCTION log_substitute_change();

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

  DELETE FROM session_coaches WHERE lesson_session_id = p_session_id;

  INSERT INTO session_coaches (tenant_id, lesson_session_id, coach_id, assigned_by)
  VALUES ('00000000-0000-0000-0000-000000000000', p_session_id, p_coach_id, auth.uid());
END;
$function$

;

