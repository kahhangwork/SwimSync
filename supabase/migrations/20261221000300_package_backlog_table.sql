DO $patch$
DECLARE
  body text := pg_get_functiondef('public.package_backlog_lessons(uuid)'::regprocedure);
  ordering text := 'ORDER BY ls.session_date, a.student_id';
BEGIN
  IF array_length(string_to_array(body,ordering||chr(10)),1) IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Unexpected marked lesson order';
  END IF;
  EXECUTE replace(body,ordering,ordering||', ls.start_time, ls.id');
END
$patch$;

DO $patch$
DECLARE
  body text := pg_get_functiondef('public.package_backlog_preview(uuid)'::regprocedure);
  signature text := 'public.package_backlog_preview(p_package uuid)';
  outputs text := 'RETURNS TABLE(session_date date,';
  assign text := 'session_date := les.session_date;';
BEGIN
  IF strpos(body,signature)=0 OR strpos(body,outputs)=0 OR strpos(body,assign)=0 THEN
    RAISE EXCEPTION 'Unexpected preview definition';
  END IF;
  body := replace(body,signature,'admin_tables.backlog_source(p_package uuid)');
  body := replace(body,outputs,'RETURNS TABLE(lesson_session_id uuid, session_date date,');
  EXECUTE replace(body,assign,'lesson_session_id := les.lesson_session_id; '||assign);
END
$patch$;

REVOKE ALL ON FUNCTION admin_tables.backlog_source(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.package_backlog_preview(p_package uuid)
RETURNS TABLE(session_date date,student_id uuid,student_name text,class_title text,
  funding_package_id uuid,funding_package_name text,funds_this boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT session_date,student_id,student_name,class_title,funding_package_id,funding_package_name,funds_this
  FROM admin_tables.backlog_source(p_package)
$$;

CREATE FUNCTION public.package_backlog_table(p_package uuid,p_query jsonb,p_column text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['session_date','student_name','class_title','funding'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'packages','view') IS NOT TRUE OR NOT EXISTS (
    SELECT FROM public.parent_packages WHERE id=p_package AND tenant_id=business
  ) THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT b.*,l.class_id,l.start_time,b.lesson_session_id::text||':'||b.student_id AS id,
      CASE WHEN b.funds_this THEN 'this package' WHEN b.funding_package_id IS NULL THEN 'stays ad-hoc'
           ELSE coalesce(b.funding_package_name,'another package') END AS funding
    FROM admin_tables.backlog_source(p_package) b
    JOIN public.lesson_sessions l ON l.id=b.lesson_session_id
    JOIN public.classes c ON c.id=l.class_id AND c.tenant_id=business
  ), totals AS (
    SELECT count(*) AS total,count(*) FILTER (WHERE funds_this) AS own,
      count(*) FILTER (WHERE NOT funds_this AND funding_package_id IS NOT NULL) AS other,
      count(*) FILTER (WHERE funding_package_id IS NULL) AS adhoc FROM scoped
  ), projected AS (
    SELECT jsonb_build_object('data',to_jsonb(s)-'funding','sort',to_jsonb(s)->sort_key,
      'secondary',-row_number() OVER (ORDER BY session_date,student_id,start_time,lesson_session_id),
      'options',jsonb_build_object(
        'session_date',jsonb_build_array(jsonb_build_array(session_date,session_date)),
        'student_name',jsonb_build_array(jsonb_build_array(student_id,student_name)),
        'class_title',jsonb_build_array(jsonb_build_array(class_id,class_title,to_char(start_time,'HH24:MI'))),
        'funding',jsonb_build_array(jsonb_build_array(funding_package_id,funding)))) AS item
    FROM scoped s WHERE term='' OR strpos(lower(student_name),term)>0
      OR strpos(lower(class_title),term)>0 OR strpos(lower(funding),term)>0
  )
  SELECT admin_tables.page(p_query,p_column,(SELECT jsonb_agg(item) FROM projected),total) ||
    jsonb_build_object('summary',jsonb_build_object('total',total,'thisPackage',own,'otherPackage',other,'adhoc',adhoc))
  INTO result FROM totals;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.package_backlog_table(uuid,jsonb,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.package_backlog_table(uuid,jsonb,text) TO authenticated;
