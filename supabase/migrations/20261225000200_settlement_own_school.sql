CREATE FUNCTION public.enforce_settlement_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM students s WHERE s.id = NEW.student_id AND s.tenant_id = NEW.tenant_id) THEN
    RAISE EXCEPTION 'that child is not at this school' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_settlement_tenant() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_settlement_tenant
  BEFORE INSERT OR UPDATE OF student_id, tenant_id ON public.student_settlements
  FOR EACH ROW EXECUTE FUNCTION public.enforce_settlement_tenant();
