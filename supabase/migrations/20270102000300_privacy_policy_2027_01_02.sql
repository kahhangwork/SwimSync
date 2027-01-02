CREATE OR REPLACE FUNCTION private.privacy_version()
 RETURNS date
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$ SELECT DATE '2027-01-02' $function$;
REVOKE ALL ON FUNCTION private.privacy_version() FROM PUBLIC, anon, authenticated, service_role;
