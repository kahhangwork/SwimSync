CREATE FUNCTION public.package_product_table(p_query jsonb,p_column text DEFAULT '',p_show_retired boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['name','category_name','kind','lesson_count','rate_per_lesson','price','validity_weeks','holder_count'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'packages','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['name'],keys,keys);
  IF p_show_retired IS NULL THEN RAISE invalid_parameter_value; END IF;

  WITH scoped AS MATERIALIZED (
    SELECT id,name,category_id,lesson_count,rate_per_lesson,validity_weeks,is_active,single_child
    FROM public.package_products WHERE tenant_id=business
  ), holders AS (
    SELECT product_id,count(*) AS holder_count FROM public.parent_packages
    WHERE tenant_id=business AND status<>'cancelled' GROUP BY product_id
  ), products AS (
    SELECT p.*,c.name AS category_name,coalesce(h.holder_count,0) AS holder_count
    FROM scoped p LEFT JOIN public.class_categories c ON c.id=p.category_id AND c.tenant_id=business
    LEFT JOIN holders h ON h.product_id=p.id
    WHERE (p_show_retired OR p.is_active) AND strpos(lower(p.name),term)>0
  ), projected AS (
    SELECT jsonb_build_object('data',to_jsonb(p),
      'sort',CASE sort_key WHEN 'category_name' THEN to_jsonb(coalesce(category_name,'All classes'))
        WHEN 'kind' THEN to_jsonb(single_child::int) WHEN 'price' THEN to_jsonb(price)
        ELSE to_jsonb(p)->sort_key END,
      'options',jsonb_build_object(
        'name',jsonb_build_array(jsonb_build_array(id,name,coalesce(category_name,'All classes'))),
        'category_name',jsonb_build_array(jsonb_build_array(category_id,coalesce(category_name,'All classes'))),
        'kind',jsonb_build_array(jsonb_build_array(CASE WHEN single_child THEN 'single' ELSE 'shared' END,
          CASE WHEN single_child THEN 'One child only' ELSE 'Shared across siblings' END)),
        'lesson_count',jsonb_build_array(jsonb_build_array(lesson_count::text,lesson_count)),
        'rate_per_lesson',jsonb_build_array(jsonb_build_array(trim_scale(rate_per_lesson)::text,'S$'||round(rate_per_lesson,2))),
        'price',jsonb_build_array(jsonb_build_array(trim_scale(price)::text,'S$'||round(price,2))),
        'validity_weeks',jsonb_build_array(jsonb_build_array(validity_weeks::text,validity_weeks||CASE WHEN validity_weeks=1 THEN ' week' ELSE ' weeks' END)),
        'holder_count',jsonb_build_array(jsonb_build_array(holder_count::text,holder_count)))) AS item
    FROM products p CROSS JOIN LATERAL (SELECT lesson_count*rate_per_lesson AS price) calc
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped)) INTO result FROM projected;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.package_product_table(jsonb,text,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.package_product_table(jsonb,text,boolean) TO authenticated;
