CREATE OR REPLACE FUNCTION public.draw_package_backlog(p_package uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  RAISE EXCEPTION 'This page is out of date, so nothing was drawn. Reload the page, then check marked lessons again.'
    USING ERRCODE = 'PK005';
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.extend_package(uuid, integer, text) FROM authenticated, service_role;
