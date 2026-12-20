CREATE FUNCTION public.parent_table(p_query jsonb,p_column text DEFAULT '',p_show_inactive boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  business uuid := public.current_tenant_id();
  packages boolean := public.has_admin_area(business,'packages','view') IS TRUE;
  keys text[] := ARRAY['full_name','email','phone','is_active','payment','children'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);
  IF p_show_inactive IS NULL THEN RAISE invalid_parameter_value; END IF;
  IF NOT packages AND (sort_key='payment' OR p_column='payment' OR (p_query->'filters') ? 'payment') THEN
    RAISE insufficient_privilege;
  END IF;

  WITH scoped AS MATERIALIZED (
    SELECT pt.parent_id AS id,pt.parent_id,pt.tenant_id,pt.is_active,pt.inactivated_at,
      coalesce(pr.full_name,'—') AS full_name,coalesce(pr.email,'—') AS email,pr.phone
    FROM public.parent_tenants pt LEFT JOIN public.parents p ON p.id=pt.parent_id
    LEFT JOIN public.profiles pr ON pr.id=p.profile_id
    WHERE pt.tenant_id=business AND (p_show_inactive OR pt.is_active)
  ), kids AS (
    SELECT ps.parent_id,jsonb_agg(jsonb_build_object('id',s.id,'full_name',s.full_name,'is_active',s.is_active)
      ORDER BY s.full_name COLLATE public.admin_natural,s.id) AS children,
      count(*) FILTER (WHERE s.is_active) AS active,count(*) AS total
    FROM public.parent_students ps JOIN public.students s ON s.id=ps.student_id AND s.tenant_id=business
    GROUP BY ps.parent_id
  ), balances AS (
    SELECT parent_id,sum(live_lessons_remaining) AS lessons_remaining
    FROM public.package_live_balances()
    WHERE packages AND tenant_id=business AND expires_on>=public.app_today()
    GROUP BY parent_id
  ), projected AS (
    SELECT jsonb_build_object(
      'data',to_jsonb(f)||jsonb_build_object('children',coalesce(k.children,'[]'),'lessons_remaining',b.lessons_remaining),
      'sort',CASE sort_key
        WHEN 'is_active' THEN to_jsonb((NOT f.is_active)::int)
        WHEN 'children' THEN to_jsonb(coalesce(k.active,0))
        WHEN 'payment' THEN to_jsonb(coalesce(b.lessons_remaining,-1))
        ELSE to_jsonb(f)->sort_key END,
      'options',jsonb_build_object(
        'full_name',jsonb_build_array(jsonb_build_array(f.id,f.full_name,f.email)),
        'email',jsonb_build_array(jsonb_build_array(nullif(f.email,'—'),nullif(f.email,'—'))),
        'phone',jsonb_build_array(jsonb_build_array(f.phone,f.phone)),
        'is_active',jsonb_build_array(jsonb_build_array(CASE WHEN f.is_active THEN 'active' ELSE 'inactive' END,
          CASE WHEN f.is_active THEN 'Active' ELSE 'Inactive' END)),
        'children',jsonb_build_array(jsonb_build_array(k.active||':'||k.total,k.active||' of '||k.total||' active')),
        'payment',jsonb_build_array(jsonb_build_array(coalesce(b.lessons_remaining::text,'ad_hoc'),
          coalesce('Package · '||b.lessons_remaining||' left','Ad-hoc'))))) AS item
    FROM scoped f LEFT JOIN kids k ON k.parent_id=f.id LEFT JOIN balances b ON b.parent_id=f.id
    WHERE term='' OR strpos(lower(f.full_name),term)>0 OR strpos(lower(f.email),term)>0
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped)) ||
    jsonb_build_object('summary',jsonb_build_object('canSeePayment',packages))
  INTO result FROM projected;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.parent_table(jsonb,text,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.parent_table(jsonb,text,boolean) TO authenticated;
