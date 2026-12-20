SET LOCAL lock_timeout = '5s';

CREATE FUNCTION private.require_contact_number()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  new_phone text;
  old_phone text;
BEGIN
  IF TG_RELID = 'public.profiles'::regclass THEN
    new_phone := NEW.phone;
    IF TG_OP = 'UPDATE' THEN old_phone := OLD.phone; END IF;
  ELSIF TG_RELID = 'public.students'::regclass THEN
    new_phone := NEW.provisional_contact_phone;
    IF TG_OP = 'UPDATE' THEN old_phone := OLD.provisional_contact_phone; END IF;
  ELSE
    RAISE EXCEPTION 'Unexpected contact table';
  END IF;

  IF new_phone IS NOT NULL AND new_phone IS DISTINCT FROM old_phone
     AND NOT private.contact_shape(new_phone) THEN
    RAISE EXCEPTION 'Please refresh and enter a valid international phone number.' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION private.require_contact_number() FROM PUBLIC,anon,authenticated,service_role;

CREATE TRIGGER require_profile_contact_number AFTER INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION private.require_contact_number();
CREATE TRIGGER require_student_contact_number AFTER INSERT OR UPDATE ON public.students
FOR EACH ROW EXECUTE FUNCTION private.require_contact_number();
