CREATE FUNCTION private.retire_empty_holiday()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog,public,pg_temp
AS $function$
BEGIN
  IF NOT private.use_open_lessons() THEN
    DELETE FROM private.holiday_sessions h
     WHERE h.session_id IN (SELECT n.lesson_session_id FROM entered n WHERE n.status<>'holiday')
       AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id=h.session_id AND a.status='holiday');
  END IF;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION private.retire_empty_holiday() FROM PUBLIC,anon,authenticated,service_role;

CREATE TRIGGER retire_empty_holiday AFTER INSERT ON public.attendance
REFERENCING NEW TABLE AS entered FOR EACH STATEMENT
EXECUTE FUNCTION private.retire_empty_holiday();
