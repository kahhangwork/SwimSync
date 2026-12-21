CREATE FUNCTION public.holiday_table(p_query jsonb,p_column text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['holiday_date','name','void_count'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT id,holiday_date,name FROM public.tenant_public_holidays WHERE tenant_id=business
  ), counts AS (
    SELECT s.session_date,count(*) AS n FROM public.attendance a
    JOIN public.lesson_sessions s ON s.id=a.lesson_session_id
    JOIN public.classes c ON c.id=s.class_id
    WHERE c.tenant_id=business AND a.status='holiday'
    GROUP BY s.session_date
  ), matched AS (
    SELECT h.*,coalesce(c.n,0) AS void_count
    FROM scoped h LEFT JOIN counts c ON c.session_date=h.holiday_date
    WHERE term='' OR strpos(lower(h.name),term)>0 OR strpos(to_char(h.holiday_date,'YYYY-MM-DD'),term)>0
  ), projected AS (
    SELECT jsonb_build_object(
      'data',to_jsonb(m),
      'sort',to_jsonb(m)->sort_key,
      'options',jsonb_build_object(
        'holiday_date',jsonb_build_array(jsonb_build_array(m.holiday_date,m.holiday_date)),
        'name',jsonb_build_array(jsonb_build_array(m.id,m.name,m.holiday_date)),
        'void_count',jsonb_build_array(jsonb_build_array(m.void_count::text,
          CASE WHEN m.void_count=0 THEN 'Not voided' ELSE 'Voided · '||m.void_count||
            CASE WHEN m.void_count=1 THEN ' lesson' ELSE ' lessons' END END)))) AS item
    FROM matched m
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped))
  INTO result FROM projected;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.holiday_table(jsonb,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.holiday_table(jsonb,text) TO authenticated;
