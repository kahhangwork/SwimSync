CREATE FUNCTION private.require_contact_number()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  value text := to_jsonb(NEW)->>TG_ARGV[0];
BEGIN
  IF TG_OP = 'UPDATE' AND value IS NOT DISTINCT FROM (to_jsonb(OLD)->>TG_ARGV[0]) THEN
    RETURN NEW;
  END IF;
  IF value IS NOT NULL AND (value !~ '^[+][1-9][0-9]{6,14}$'
     OR (value LIKE '+65%' AND value !~ '^[+]65[3689][0-9]{7}$')) THEN
    RAISE EXCEPTION 'Please update your app and enter an international phone number.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION private.require_contact_number() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER require_profile_contact_number AFTER INSERT OR UPDATE OF phone ON public.profiles
FOR EACH ROW EXECUTE FUNCTION private.require_contact_number('phone');
CREATE TRIGGER require_student_contact_number AFTER INSERT OR UPDATE OF provisional_contact_phone ON public.students
FOR EACH ROW EXECUTE FUNCTION private.require_contact_number('provisional_contact_phone');
