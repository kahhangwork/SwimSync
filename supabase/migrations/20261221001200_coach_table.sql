CREATE FUNCTION public.coach_table(p_query jsonb,p_column text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['full_name','email','phone','classes','status'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT c.id,c.profile_id,c.disabled_at,coalesce(p.full_name,'—') AS full_name,
      coalesce(p.email,'—') AS email,p.phone
    FROM public.coaches c LEFT JOIN public.profiles p ON p.id=c.profile_id
    WHERE c.tenant_id=business
  ), lessons AS (
    SELECT coach_id,count(*) AS n,jsonb_agg(title ORDER BY title COLLATE public.admin_natural,id) AS titles,
      jsonb_agg(jsonb_build_array(id,title,initcap(day_of_week::text)||' '||to_char(start_time,'FMHH12:MI AM')) ORDER BY id) AS options,
      bool_or(strpos(lower(title),term)>0) AS found
    FROM public.classes WHERE tenant_id=business AND is_active GROUP BY coach_id
  ), projected AS (
    SELECT jsonb_build_object(
      'data',to_jsonb(s)||jsonb_build_object('class_titles',coalesce(l.titles,'[]')),
      'sort',CASE sort_key WHEN 'classes' THEN to_jsonb(coalesce(l.n,0))
        WHEN 'status' THEN to_jsonb((s.disabled_at IS NOT NULL)::int)
        ELSE to_jsonb(s)->sort_key END,
      'options',jsonb_build_object(
        'full_name',jsonb_build_array(jsonb_build_array(s.id,s.full_name,s.email)),
        'email',jsonb_build_array(jsonb_build_array(nullif(s.email,'—'),nullif(s.email,'—'))),
        'phone',jsonb_build_array(jsonb_build_array(s.phone,s.phone)),
        'classes',coalesce(l.options,'[[null,null]]'),
        'status',jsonb_build_array(jsonb_build_array(CASE WHEN s.disabled_at IS NULL THEN 'active' ELSE 'disabled' END,
          CASE WHEN s.disabled_at IS NULL THEN 'Active' ELSE 'Disabled' END)))) AS item
    FROM scoped s LEFT JOIN lessons l ON l.coach_id=s.id
    WHERE term='' OR strpos(lower(s.full_name),term)>0 OR strpos(lower(s.email),term)>0
      OR strpos(lower(s.phone),term)>0 OR l.found
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped))
  INTO result FROM projected;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.coach_table(jsonb,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.coach_table(jsonb,text) TO authenticated;
