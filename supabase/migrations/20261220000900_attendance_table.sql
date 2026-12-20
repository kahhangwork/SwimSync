CREATE FUNCTION admin_tables.operations_marks()
RETURNS TABLE(id uuid,student_id uuid,student_name text,class_id uuid,class_title text,
  lesson_session_id uuid,session_date date,status text,schedule text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  business uuid := public.current_tenant_id();
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY SELECT a.id,a.student_id,s.full_name::text,l.class_id,c.title::text,
      a.lesson_session_id,l.session_date,a.status::text,
      initcap(c.day_of_week::text)||' '||to_char(c.start_time,'HH24:MI')
    FROM public.attendance a JOIN public.students s ON s.id=a.student_id AND s.tenant_id=business
    JOIN public.lesson_sessions l ON l.id=a.lesson_session_id
    JOIN public.classes c ON c.id=l.class_id AND c.tenant_id=business;
END;
$$;

REVOKE ALL ON FUNCTION admin_tables.operations_marks() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION admin_tables.operations_marks() TO authenticated;

CREATE FUNCTION public.attendance_table(p_query jsonb,p_column text DEFAULT '',p_from date DEFAULT NULL,p_to date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['student_name','class_title','coach_name','session_date','status'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['student','class','coach'],keys,keys);
  IF p_from>p_to OR NOT isfinite(p_from) OR NOT isfinite(p_to) THEN RAISE invalid_parameter_value; END IF;

  WITH scoped AS MATERIALIZED (
    SELECT * FROM admin_tables.operations_marks()
  ), narrowed AS MATERIALIZED (
    SELECT * FROM scoped WHERE (p_from IS NULL OR session_date>=p_from) AND (p_to IS NULL OR session_date<=p_to)
      AND (term='' OR CASE p_query->>'searchField' WHEN 'student' THEN strpos(lower(student_name),term)>0
        WHEN 'class' THEN strpos(lower(class_title),term)>0 ELSE true END)
  ), teachers AS MATERIALIZED (
    SELECT c.id,coalesce(p.full_name,'Unknown') AS label FROM public.coaches c
    LEFT JOIN public.profiles p ON p.id=c.profile_id AND p.tenant_id=business WHERE c.tenant_id=business
  ), terms AS MATERIALIZED (
    SELECT * FROM public.class_coach_terms(ARRAY(SELECT DISTINCT class_id FROM narrowed))
  ), lessons AS MATERIALIZED (
    SELECT l.*,coalesce(sub.coach_id,r.paid_coach_id) AS main_id,
      sub.coach_id IS NOT NULL AND sub.coach_id IS DISTINCT FROM r.paid_coach_id AS is_cover
    FROM (SELECT DISTINCT lesson_session_id,class_id,session_date FROM narrowed) l
    LEFT JOIN public.session_coaches sub ON sub.lesson_session_id=l.lesson_session_id AND sub.tenant_id=business
    LEFT JOIN LATERAL (
      SELECT paid_coach_id FROM terms t WHERE t.class_id=l.class_id AND t.effective_from<=l.session_date
      ORDER BY effective_from DESC LIMIT 1
    ) r ON true
  ), shadows AS (
    SELECT DISTINCT l.lesson_session_id,c.id,c.label FROM lessons l
    JOIN public.class_shadow_coaches sh ON sh.tenant_id=business AND sh.class_id=l.class_id
      AND sh.effective_from<=l.session_date AND (sh.effective_to IS NULL OR sh.effective_to>=l.session_date)
    JOIN teachers c ON c.id=sh.coach_id AND c.id IS DISTINCT FROM l.main_id
    WHERE NOT EXISTS (SELECT FROM public.session_coach_absences x
      WHERE x.tenant_id=business AND x.lesson_session_id=l.lesson_session_id AND x.coach_id=c.id)
  ), assistants AS (
    SELECT lesson_session_id,array_agg(id ORDER BY label,id) AS ids,array_agg(label ORDER BY label,id) AS names,
      jsonb_agg(jsonb_build_array(id,label) ORDER BY label,id) AS options
    FROM shadows GROUP BY lesson_session_id
  ), attributed AS MATERIALIZED (
    SELECT l.lesson_session_id,c.id AS main_coach_id,c.label AS coach_name,l.is_cover,
      coalesce(a.ids,'{}') AS shadow_coach_ids,coalesce(a.names,'{}') AS shadow_coach_names,
      jsonb_build_array(jsonb_build_array(c.id,c.label)) || coalesce(a.options,'[]') AS options
    FROM lessons l LEFT JOIN teachers c ON c.id=l.main_id LEFT JOIN assistants a USING(lesson_session_id)
    WHERE term='' OR p_query->>'searchField'<>'coach' OR strpos(lower(c.label),term)>0
      OR EXISTS (SELECT FROM unnest(a.names) n WHERE strpos(lower(n),term)>0)
  ), labelled AS (
    SELECT n.*,(to_jsonb(n)-'schedule')||(to_jsonb(t)-'options') AS data,t.options,
      CASE n.status WHEN 'present' THEN 'Present' WHEN 'absent' THEN 'Absent'
      WHEN 'cancelled_rain' THEN 'Cancelled (Rain)' WHEN 'cancelled_coach' THEN 'Cancelled (Coach)'
      WHEN 'trial_paid' THEN 'Trial (Paid)' WHEN 'trial_free' THEN 'Trial (Free)'
      WHEN 'holiday' THEN 'Public Holiday' ELSE n.status END AS state
    FROM narrowed n JOIN attributed t USING(lesson_session_id)
  ), projected AS (
    SELECT jsonb_build_object('data',data,
      'secondary',CASE WHEN sort_key='session_date' THEN -dense_rank() OVER (ORDER BY student_name COLLATE public.admin_natural) END,
      'sort',CASE WHEN sort_key='status' THEN to_jsonb(state) ELSE data->sort_key END,
      'options',jsonb_build_object(
        'student_name',jsonb_build_array(jsonb_build_array(student_id,student_name,class_title)),
        'class_title',jsonb_build_array(jsonb_build_array(class_id,class_title,schedule)),
        'session_date',jsonb_build_array(jsonb_build_array(session_date,session_date)),
        'coach_name',options,'status',jsonb_build_array(jsonb_build_array(status,state)))) AS item
    FROM labelled
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped)) INTO result FROM projected;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.attendance_table(jsonb,text,date,date) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.attendance_table(jsonb,text,date,date) TO authenticated;
