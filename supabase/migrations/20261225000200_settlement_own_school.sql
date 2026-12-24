CREATE FUNCTION public.enforce_settlement_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM students s WHERE s.id = NEW.student_id AND s.tenant_id = NEW.tenant_id)
     AND NOT EXISTS (SELECT 1 FROM attendance a
                       JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
                       JOIN classes c ON c.id = ls.class_id
                      WHERE a.student_id = NEW.student_id AND c.tenant_id = NEW.tenant_id) THEN
    RAISE EXCEPTION 'that child has never been at this school' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_settlement_tenant() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_settlement_tenant
  BEFORE INSERT OR UPDATE OF student_id, tenant_id ON public.student_settlements
  FOR EACH ROW EXECUTE FUNCTION public.enforce_settlement_tenant();
