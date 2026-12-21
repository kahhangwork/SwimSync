CREATE OR REPLACE FUNCTION public.class_table(p_query jsonb, p_column text DEFAULT ''::text, p_show_retired boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['title','coach_name','day_of_week','start_time','location_name','price_per_lesson','student_count'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);
  IF p_show_retired IS NULL THEN RAISE invalid_parameter_value; END IF;

  WITH classes_here AS MATERIALIZED (
    SELECT c.id,c.title,c.coach_id,c.day_of_week,c.start_time,c.end_time,c.location_id,
      c.price_per_lesson,c.category_id,c.capacity,c.colour,c.is_active,c.deactivated_at
    FROM public.classes c WHERE c.tenant_id=business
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
        'price_per_lesson',jsonb_build_array(jsonb_build_array(m.price_per_lesson::text,'S$'||to_char(m.price_per_lesson,'FM999999999990.00'))),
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
