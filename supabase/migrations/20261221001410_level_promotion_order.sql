CREATE OR REPLACE FUNCTION public.level_table(p_query jsonb,p_column text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['sort_order','label','note','skills','student_count'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT id,label,sort_order,note FROM public.tenant_levels WHERE tenant_id=business
  ), skills AS (
    SELECT sk.level_id,count(*) AS n,
      jsonb_agg(jsonb_build_object('id',sk.id,'label',sk.label,'sort_order',sk.sort_order)
        ORDER BY sk.sort_order,sk.label COLLATE public.admin_natural,sk.id) AS items,
      jsonb_agg(jsonb_build_array(sk.id,sk.label,l.label) ORDER BY sk.id) AS options,
      bool_or(strpos(lower(sk.label),term)>0) AS found
    FROM public.tenant_level_skills sk JOIN scoped l ON l.id=sk.level_id
    GROUP BY sk.level_id
  ), students AS (
    SELECT level_id,count(*) FILTER (WHERE is_active) AS active,count(*) FILTER (WHERE NOT is_active) AS inactive
    FROM public.students WHERE tenant_id=business AND level_id IS NOT NULL GROUP BY level_id
  ), projected AS (
    SELECT jsonb_build_object(
      'data',to_jsonb(l)||jsonb_build_object('student_count',coalesce(s.active,0),
        'inactive_count',coalesce(s.inactive,0),'skills',coalesce(k.items,'[]')),
      'secondary',CASE WHEN sort_key='sort_order' THEN -dense_rank() OVER (ORDER BY l.label COLLATE pg_catalog."en-x-icu") END,
      'sort',CASE sort_key
        WHEN 'skills' THEN to_jsonb(coalesce(k.n,0))
        WHEN 'student_count' THEN to_jsonb(coalesce(s.active,0))
        ELSE to_jsonb(l)->sort_key END,
      'options',jsonb_build_object(
        'label',jsonb_build_array(jsonb_build_array(l.id,l.label)),
        'sort_order',jsonb_build_array(jsonb_build_array(l.sort_order::text,l.sort_order::text)),
        'note',jsonb_build_array(jsonb_build_array(nullif(btrim(l.note),''),nullif(btrim(l.note),''))),
        'skills',coalesce(k.options,'[[null,null]]'),
        'student_count',jsonb_build_array(jsonb_build_array(coalesce(s.active,0)::text,coalesce(s.active,0)::text)))) AS item
    FROM scoped l LEFT JOIN skills k ON k.level_id=l.id LEFT JOIN students s ON s.level_id=l.id
    WHERE term='' OR strpos(lower(l.label),term)>0 OR strpos(lower(l.note),term)>0 OR k.found
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped)) ||
    jsonb_build_object('summary',jsonb_build_object('nextOrder',(SELECT coalesce(max(sort_order)::bigint,0)+1 FROM scoped)))
  INTO result FROM projected;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.level_table(jsonb,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.level_table(jsonb,text) TO authenticated;
