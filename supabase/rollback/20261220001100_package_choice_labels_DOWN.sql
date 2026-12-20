DO $patch$
DECLARE
  body text := pg_get_functiondef('public.package_product_table(jsonb,text,boolean)'::regprocedure);
  fragment text := $old$jsonb_build_array(id,name,concat_ws(' · ',coalesce(category_name,'All classes'),
          'S$'||round(price,2),CASE WHEN single_child THEN 'One child only' ELSE 'Shared across siblings' END,
          CASE WHEN NOT is_active THEN 'Retired' END))$old$;
  replacement text := $new$jsonb_build_array(id,name,coalesce(category_name,'All classes'))$new$;
BEGIN
  IF array_length(string_to_array(body,fragment),1) IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Unexpected catalogue choice expression';
  END IF;
  EXECUTE replace(body,fragment,replacement);
END
$patch$;
