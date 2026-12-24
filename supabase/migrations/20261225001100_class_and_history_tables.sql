CREATE FUNCTION admin_tables.holds_class_price(p_old jsonb, p_new jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT coalesce(jsonb_path_exists(p_old,'$.**.price_per_lesson'),false)
      OR coalesce(jsonb_path_exists(p_new,'$.**.price_per_lesson'),false)
$function$;

CREATE FUNCTION admin_tables.class_prices()
 RETURNS TABLE(class_id uuid, price_per_lesson numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
BEGIN
  IF public.has_admin_area(business,'pricing','view') IS NOT TRUE THEN RETURN; END IF;
  RETURN QUERY SELECT c.id,c.price_per_lesson FROM public.classes c WHERE c.tenant_id=business;
END;
$function$;

CREATE FUNCTION admin_tables.class_changes()
 RETURNS TABLE(id uuid, created_at timestamptz, actor_id uuid, action text, entity_type text, entity_id uuid, old_value jsonb, new_value jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY SELECT a.id,a.created_at,a.actor_id,a.action,a.entity_type,a.entity_id,
      CASE WHEN jsonb_typeof(a.old_value)='object' THEN (a.old_value-'price_per_lesson')#-'{class,price_per_lesson}' ELSE a.old_value END,
      CASE WHEN jsonb_typeof(a.new_value)='object' THEN (a.new_value-'price_per_lesson')#-'{class,price_per_lesson}' ELSE a.new_value END
    FROM public.audit_log a
    WHERE a.tenant_id=business AND a.entity_type='Class' AND admin_tables.holds_class_price(a.old_value,a.new_value);
END;
$function$;

CREATE FUNCTION admin_tables.entity_label(p_type text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT CASE p_type
    WHEN 'Tenant' THEN 'Business'
    WHEN 'TenantRole' THEN 'Role'
    WHEN 'ParentTenant' THEN 'Family'
    WHEN 'lesson_session' THEN 'Lesson'
    WHEN 'credit_note' THEN 'Credit note'
    WHEN 'parent_package' THEN 'Package'
    WHEN 'referral' THEN 'Referral'
    ELSE p_type END
$function$;

REVOKE ALL ON FUNCTION admin_tables.holds_class_price(jsonb,jsonb), admin_tables.class_prices(), admin_tables.class_changes(), admin_tables.entity_label(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_tables.holds_class_price(jsonb,jsonb), admin_tables.class_prices(), admin_tables.class_changes(), admin_tables.entity_label(text) TO authenticated;

ALTER POLICY audit_log_select ON public.audit_log USING (
  is_platform_admin()
  OR (has_admin_area(tenant_id, 'operations', 'view')
      AND (action <> ALL (ARRAY['payment_tag_changed', 'payment_tag_failed'])
           OR has_admin_area(tenant_id, 'billing', 'view')
           OR has_admin_area(tenant_id, 'packages', 'view'))
      AND (action <> 'rain_pay_changed' OR has_admin_area(tenant_id, 'wages', 'view'))));

CREATE OR REPLACE FUNCTION public.class_table(p_query jsonb, p_column text DEFAULT ''::text, p_show_retired boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['title','coach_name','day_of_week','start_time','location_name','price_per_lesson','student_count'];
  sees_price boolean := public.has_admin_area(business,'pricing','view') IS TRUE;
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  IF NOT sees_price THEN keys := array_remove(keys,'price_per_lesson'); END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);
  IF p_show_retired IS NULL THEN RAISE invalid_parameter_value; END IF;

  WITH classes_here AS MATERIALIZED (
    SELECT c.id,c.title,c.coach_id,c.day_of_week,c.start_time,c.end_time,c.location_id,
      pr.price_per_lesson,c.category_id,c.capacity,c.colour,c.is_active,c.deactivated_at
    FROM public.classes c LEFT JOIN admin_tables.class_prices() pr ON pr.class_id=c.id
    WHERE c.tenant_id=business
  ), enrolled AS (
    SELECT e.class_id,count(*) AS n
    FROM public.student_class_enrolments e JOIN classes_here c ON c.id=e.class_id
    JOIN public.students s ON s.id=e.student_id AND s.tenant_id=business
    WHERE e.is_active GROUP BY e.class_id
  ), trials AS (
    SELECT t.class_id,count(*) AS n
    FROM public.trial_bookings t JOIN classes_here c ON c.id=t.class_id
    WHERE t.tenant_id=business AND t.cancelled_at IS NULL AND t.session_date>=public.app_today()
    GROUP BY t.class_id
  ), matched AS (
    SELECT c.*,coalesce(p.full_name,'—') AS coach_name,coalesce(l.name,'—') AS location_name,
      cat.default_capacity AS category_default_capacity,
      coalesce(e.n,0) AS student_count,coalesce(t.n,0) AS trial_count
    FROM classes_here c LEFT JOIN public.coaches co ON co.id=c.coach_id AND co.tenant_id=business
    LEFT JOIN public.profiles p ON p.id=co.profile_id
    LEFT JOIN public.locations l ON l.id=c.location_id AND l.tenant_id=business
    LEFT JOIN public.class_categories cat ON cat.id=c.category_id AND cat.tenant_id=business
    LEFT JOIN enrolled e ON e.class_id=c.id LEFT JOIN trials t ON t.class_id=c.id
    WHERE (p_show_retired OR c.is_active)
      AND (term='' OR strpos(lower(c.title),term)>0 OR strpos(lower(coalesce(p.full_name,'—')),term)>0)
  ), projected AS (
    SELECT jsonb_build_object(
      'data',to_jsonb(m),
      'secondary',CASE sort_key
        WHEN 'day_of_week' THEN -extract(epoch FROM m.start_time)
        WHEN 'start_time' THEN -array_position(
          ARRAY['monday','tuesday','wednesday','thursday','friday','saturday','sunday'],m.day_of_week::text)
      END,
      'sort',CASE WHEN sort_key='day_of_week' THEN to_jsonb(array_position(
        ARRAY['monday','tuesday','wednesday','thursday','friday','saturday','sunday'],m.day_of_week::text))
        ELSE to_jsonb(m)->sort_key END,
      'options',jsonb_build_object(
        'title',jsonb_build_array(jsonb_build_array(m.id,m.title,initcap(m.day_of_week::text)||' '||to_char(m.start_time,'FMHH12:MI AM')||' · '||m.location_name)),
        'coach_name',jsonb_build_array(jsonb_build_array(m.coach_id,m.coach_name,m.title)),
        'day_of_week',jsonb_build_array(jsonb_build_array(m.day_of_week,initcap(m.day_of_week::text))),
        'start_time',jsonb_build_array(jsonb_build_array(m.start_time::text||'/'||m.end_time::text,
          to_char(m.start_time,'FMHH12:MI AM')||' – '||to_char(m.end_time,'FMHH12:MI AM'))),
        'location_name',jsonb_build_array(jsonb_build_array(m.location_id,m.location_name,m.title)),
        'price_per_lesson',CASE WHEN sees_price THEN jsonb_build_array(jsonb_build_array(m.price_per_lesson::text,'S$'||to_char(m.price_per_lesson,'FM999999999990.00'))) ELSE '[]'::jsonb END,
        'student_count',jsonb_build_array(jsonb_build_array(m.student_count::text,m.student_count||' enrolled')))) AS item
    FROM matched m
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),
    (SELECT count(*) FROM classes_here WHERE p_show_retired OR is_active)) ||
    jsonb_build_object('summary',jsonb_build_object('active',(SELECT count(*) FROM classes_here WHERE is_active),
      'retired',(SELECT count(*) FROM classes_here WHERE NOT is_active)))
  INTO result FROM projected;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.history_table(p_query jsonb, p_column text DEFAULT ''::text, p_entity text DEFAULT 'All'::text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['created_at','actor','what','change'];
  sees_price boolean := public.has_admin_area(business,'pricing','view') IS TRUE;
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT a.id,a.created_at,a.actor_id,p.full_name AS actor_name,a.action,a.entity_type,
      a.entity_id,a.old_value,a.new_value
    FROM (
      SELECT l.id,l.created_at,l.actor_id,l.action,l.entity_type,l.entity_id,l.old_value,l.new_value
      FROM public.audit_log l
      WHERE l.tenant_id=business AND (sees_price OR NOT admin_tables.holds_class_price(l.old_value,l.new_value))
      UNION ALL
      SELECT * FROM admin_tables.class_changes() WHERE NOT sees_price
    ) a LEFT JOIN public.profiles p ON p.id=a.actor_id
    WHERE (p_entity='All' OR p_entity IN (a.entity_type,admin_tables.entity_label(a.entity_type)))
      AND (p_from IS NULL OR a.created_at >= (p_from::timestamp AT TIME ZONE 'Asia/Singapore'))
      AND (p_to IS NULL OR a.created_at < ((p_to+1)::timestamp AT TIME ZONE 'Asia/Singapore'))
  ), described AS (
    SELECT a.*,
      to_char(a.created_at AT TIME ZONE 'Asia/Singapore','YYYY-MM-DD') AS day_label,
      CASE WHEN a.actor_id IS NULL THEN 'system'
        WHEN nullif(btrim(a.actor_name),'') IS NULL THEN 'unknown user ('||left(a.actor_id::text,8)||'…)'
        ELSE a.actor_name END AS actor_label,
      CASE WHEN jsonb_typeof(a.old_value)='object' THEN a.old_value END AS before_row,
      CASE WHEN jsonb_typeof(a.new_value)='object' THEN a.new_value END AS after_row
    FROM scoped a
  ), named AS (
    SELECT d.*,
      CASE WHEN before_row IS NOT NULL AND after_row IS NOT NULL THEN 'Changed'
        WHEN before_row IS NOT NULL THEN 'Removed' WHEN after_row IS NOT NULL THEN 'Created'
        ELSE '—' END AS kind,
      CASE action
        WHEN 'holiday_voided' THEN 'Holiday voided'
        WHEN 'holiday_restored' THEN 'Holiday restored'
        WHEN 'substitute_assigned' THEN 'Substitute assigned'
        WHEN 'substitute_changed' THEN 'Substitute changed'
        WHEN 'substitute_removed' THEN 'Substitute removed' END AS event
    FROM described d
  ), expanded AS (
    SELECT d.*,coalesce(event,kind||' '||entity_type) AS what_stored,
      coalesce(event,kind||' '||admin_tables.entity_label(entity_type)) AS what_label,
      diff.first_field,diff.options,diff.details
    FROM named d CROSS JOIN LATERAL (
      SELECT min(k COLLATE "C") AS first_field,
        jsonb_agg(jsonb_build_array(k,k) ORDER BY k COLLATE "C") AS options,
        string_agg(concat_ws(' ',k,before_row->>k,after_row->>k),' ') AS details
      FROM jsonb_object_keys(coalesce(before_row,'{}')||coalesce(after_row,'{}')) f(k)
      WHERE before_row IS NULL OR after_row IS NULL OR
        coalesce(before_row->k,'null'::jsonb) IS DISTINCT FROM coalesce(after_row->k,'null'::jsonb)
    ) diff
  ), projected AS (
    SELECT jsonb_build_object(
      'data',jsonb_build_object('id',id,'created_at',created_at,'actor_id',actor_id,'actor_name',actor_name,
        'action',action,'entity_type',entity_type,'entity_id',entity_id,'old_value',old_value,'new_value',new_value),
      'sort',CASE sort_key WHEN 'created_at' THEN to_jsonb(extract(epoch FROM created_at))
        WHEN 'actor' THEN to_jsonb(actor_label) WHEN 'what' THEN to_jsonb(what_label)
        ELSE to_jsonb(coalesce(first_field,action)) END,
      'options',jsonb_build_object(
        'created_at',jsonb_build_array(jsonb_build_array(day_label,day_label)),
        'actor',jsonb_build_array(jsonb_build_array(actor_id,actor_label)),
        'what',jsonb_build_array(jsonb_build_array(what_stored,what_label))||
          CASE WHEN p_column='what' THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_array(what_label)) END,
        'change',coalesce(options,jsonb_build_array(jsonb_build_array(action,action))))) AS item
    FROM expanded
    WHERE term='' OR strpos(lower(actor_label),term)>0 OR strpos(lower(what_label),term)>0 OR strpos(lower(what_stored),term)>0
      OR strpos(day_label,term)>0 OR strpos(lower(action),term)>0 OR strpos(lower(details),term)>0
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped))
  INTO result FROM projected;
  RETURN result;
END;
$function$;
