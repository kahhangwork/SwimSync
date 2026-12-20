CREATE FUNCTION public.package_purchase_table(p_query jsonb,p_panel text,p_column text DEFAULT '',p_show_superseded boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['parent_name','children','name','reference_number'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'packages','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  IF p_panel IS NULL OR p_panel NOT IN ('pending','held') OR p_show_superseded IS NULL OR
     (p_panel='held' AND p_show_superseded) THEN RAISE invalid_parameter_value; END IF;
  keys := keys || CASE WHEN p_panel='pending' THEN ARRAY['total_value','requested_at']
    ELSE ARRAY['remaining','start_date','expires_on','status'] END;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT p.id,p.parent_id,p.product_id,p.name,p.category_id,p.lesson_count,p.rate_per_lesson,
      p.total_value,p.amount_payable,p.discount_amount,p.value_remaining,p.status,p.confirmed_at,
      p.requested_at,p.start_date,p.expires_on,p.holiday_extension_days,p.cancel_extension_days,
      p.manual_extension_days,p.reference_number,p.offered_by,p.paid_claimed_at,p.superseded_by,
      p.student_id,p.carried_over_start,p.carried_over_lessons,
      CASE WHEN p.status='pending' THEN 'pending'
        WHEN p.status='cancelled' AND p.superseded_by IS NOT NULL THEN 'superseded' ELSE 'held' END AS panel
    FROM public.parent_packages p WHERE p.tenant_id=business
  ), totals AS (
    SELECT count(*) FILTER (WHERE panel='pending') AS pending,
      count(*) FILTER (WHERE panel='superseded') AS superseded,
      count(*) FILTER (WHERE panel='held') AS held FROM scoped
  ), selected AS MATERIALIZED (
    SELECT p.*,coalesce(pr.full_name,pr.email,'Unknown') AS parent_name,pr.email AS parent_detail
    FROM scoped p LEFT JOIN public.parents pa ON pa.id=p.parent_id
    LEFT JOIN public.profiles pr ON pr.id=pa.profile_id
    WHERE p.panel=p_panel OR (p_show_superseded AND p.panel='superseded')
  ), families AS (
    SELECT ps.parent_id,array_agg(s.full_name ORDER BY s.full_name COLLATE public.admin_natural,s.id) AS children,
      jsonb_agg(jsonb_build_array(s.id,s.full_name,family.parent_name)) AS options
    FROM public.parent_students ps JOIN public.students s ON s.id=ps.student_id AND s.tenant_id=business
    JOIN (SELECT DISTINCT parent_id,parent_name FROM selected) family ON family.parent_id=ps.parent_id
    WHERE s.is_active
    GROUP BY ps.parent_id
  ), hydrated AS (
    SELECT p.*,c.name AS category_name,coalesce(f.children,'{}') AS children,
      CASE WHEN p.student_id IS NOT NULL THEN coalesce(s.full_name,'One child') END AS student_name,
      CASE WHEN p.student_id IS NOT NULL THEN jsonb_build_array(jsonb_build_array(p.student_id,coalesce(s.full_name,'One child'),p.parent_name))
        ELSE coalesce(f.options,'[[null,null]]'::jsonb) END AS child_options,
      floor(round(p.value_remaining*100)/nullif(round(p.rate_per_lesson*100),0)) AS lessons_remaining,
      CASE WHEN r.id IS NOT NULL THEN jsonb_build_object('id',r.id,'parent_package_id',r.parent_package_id,
        'amount',r.amount,'refunded_on',r.refunded_on,'note',r.note) END AS refund
    FROM selected p LEFT JOIN public.class_categories c ON c.id=p.category_id AND c.tenant_id=business
    LEFT JOIN families f ON f.parent_id=p.parent_id
    LEFT JOIN public.students s ON s.id=p.student_id AND s.tenant_id=business
    LEFT JOIN public.package_refunds r ON r.parent_package_id=p.id AND r.tenant_id=business AND r.reversed_at IS NULL
    WHERE term='' OR strpos(lower(p.parent_name),term)>0 OR strpos(lower(p.name),term)>0
      OR strpos(lower(p.reference_number),term)>0
  ), labelled AS (
    SELECT h.*,to_jsonb(h)-ARRAY['category_id','panel','child_options','parent_detail'] AS data,
      coalesce(carried_over_start,start_date) AS starts,
      CASE WHEN panel='superseded' THEN total_value ELSE amount_payable END AS price,
      (requested_at AT TIME ZONE 'Asia/Singapore')::date AS requested
    FROM hydrated h
  ), projected AS (
    SELECT jsonb_build_object('data',data,
      'sort',CASE sort_key
        WHEN 'children' THEN to_jsonb(coalesce(student_name,array_to_string(children,', ')))
        WHEN 'start_date' THEN to_jsonb(starts)
        WHEN 'remaining' THEN CASE WHEN status='active' THEN to_jsonb(lessons_remaining) END
        WHEN 'total_value' THEN to_jsonb(price)
        WHEN 'requested_at' THEN to_jsonb(extract(epoch FROM requested_at))
        ELSE data->sort_key END,
      'options',jsonb_build_object(
        'parent_name',jsonb_build_array(jsonb_build_array(parent_id,parent_name,parent_detail)),
        'children',child_options,
        'name',jsonb_build_array(jsonb_build_array(product_id,name,coalesce(category_name,'All classes'))),
        'reference_number',jsonb_build_array(jsonb_build_array(reference_number,reference_number)),
        'remaining',CASE WHEN status='active' THEN jsonb_build_array(jsonb_build_array(lessons_remaining::text,
          lessons_remaining||CASE WHEN lessons_remaining=1 THEN ' lesson' ELSE ' lessons' END))
          ELSE jsonb_build_array(jsonb_build_array('value:'||trim_scale(value_remaining),'S$'||round(value_remaining,2))) END,
        'start_date',jsonb_build_array(jsonb_build_array(starts,starts)),
        'expires_on',jsonb_build_array(jsonb_build_array(expires_on,expires_on)),
        'status',jsonb_build_array(jsonb_build_array(status,initcap(status))),
        'total_value',jsonb_build_array(jsonb_build_array(trim_scale(price)::text,'S$'||round(price,2))),
        'requested_at',jsonb_build_array(jsonb_build_array(requested,requested)))) AS item
    FROM labelled
  )
  SELECT admin_tables.page(p_query,p_column,(SELECT jsonb_agg(item) FROM projected),
    CASE WHEN p_panel='held' THEN held ELSE pending END) ||
    jsonb_build_object('summary',jsonb_build_object('pending',pending,'superseded',superseded))
  INTO result FROM totals;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.package_purchase_table(jsonb,text,text,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.package_purchase_table(jsonb,text,text,boolean) TO authenticated;
