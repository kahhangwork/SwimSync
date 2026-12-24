CREATE FUNCTION public.guard_student_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_family CONSTANT text[] := ARRAY['full_name', 'date_of_birth', 'gender', 'notes'];
  v_school CONSTANT text[] := ARRAY['level_id', 'provisional_contact_name', 'provisional_contact_phone', 'provisional_contact_email'];
  v_changed text[];
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  SELECT array_agg(k ORDER BY k) INTO v_changed
    FROM jsonb_object_keys(to_jsonb(NEW)) k
   WHERE to_jsonb(NEW)->k IS DISTINCT FROM to_jsonb(OLD)->k;

  IF v_changed IS NULL OR v_changed <@ v_family THEN
    RETURN NEW;
  END IF;
  IF NOT v_changed <@ (v_family || v_school) THEN
    RAISE EXCEPTION 'This part of a child''s record can''t be changed directly.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT (is_platform_admin() OR has_admin_area(NEW.tenant_id, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'Only the school can change a child''s level or contact details.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.guard_student_columns() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_student_protected_columns
  BEFORE UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.guard_student_columns();
