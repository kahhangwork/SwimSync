CREATE FUNCTION public.location_table(p_query jsonb,p_column text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['sort_order','name','address','notes','active_class_count'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT id,name,sort_order,address,notes FROM public.locations
    WHERE tenant_id=business AND archived_at IS NULL
  ), counts AS (
    SELECT location_id,count(*) FILTER (WHERE is_active) AS active,count(*) FILTER (WHERE NOT is_active) AS retired
    FROM public.classes WHERE tenant_id=business GROUP BY location_id
  ), projected AS (
    SELECT jsonb_build_object(
      'data',to_jsonb(l)||jsonb_build_object('active_class_count',coalesce(c.active,0),
        'retired_class_count',coalesce(c.retired,0)),
      'secondary',CASE WHEN sort_key='sort_order' THEN -dense_rank() OVER (ORDER BY l.name COLLATE public.admin_natural) END,
      'sort',CASE sort_key
        WHEN 'active_class_count' THEN to_jsonb(coalesce(c.active,0))
        ELSE to_jsonb(l)->sort_key END,
      'options',jsonb_build_object(
        'name',jsonb_build_array(jsonb_build_array(l.id,l.name)),
        'sort_order',jsonb_build_array(jsonb_build_array(l.sort_order::text,l.sort_order::text)),
        'address',jsonb_build_array(jsonb_build_array(nullif(btrim(l.address),''),nullif(btrim(l.address),''))),
        'notes',jsonb_build_array(jsonb_build_array(nullif(btrim(l.notes),''),nullif(btrim(l.notes),''))),
        'active_class_count',jsonb_build_array(jsonb_build_array(coalesce(c.active,0)::text,coalesce(c.active,0)::text)))) AS item
    FROM scoped l LEFT JOIN counts c ON c.location_id=l.id
    WHERE term='' OR strpos(lower(l.name),term)>0 OR strpos(lower(l.address),term)>0 OR strpos(lower(l.notes),term)>0
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped)) ||
    jsonb_build_object('summary',jsonb_build_object('nextOrder',(SELECT coalesce(max(sort_order)::bigint,0)+1 FROM scoped)))
  INTO result FROM projected;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.location_table(jsonb,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.location_table(jsonb,text) TO authenticated;
