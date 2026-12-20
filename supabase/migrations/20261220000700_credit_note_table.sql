CREATE SCHEMA admin_tables;
REVOKE ALL ON SCHEMA admin_tables FROM PUBLIC, anon, service_role;
GRANT USAGE ON SCHEMA admin_tables TO authenticated;

CREATE FUNCTION admin_tables.check_query(q jsonb, choice text, searches text[], sorts text[], columns_allowed text[])
RETURNS void LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  fields text[] := ARRAY['search','searchField','filters','sort','offset','limit'];
  start_at numeric;
  batch numeric;
BEGIN
  IF jsonb_typeof(q) IS DISTINCT FROM 'object' THEN RAISE invalid_parameter_value; END IF;
  IF NOT q ?& fields OR q - fields <> '{}' OR jsonb_typeof(q->'search') <> 'string' OR
     (q->>'searchField'=ANY(searches)) IS NOT TRUE OR jsonb_typeof(q->'filters') <> 'object' OR
     jsonb_typeof(q->'sort') <> 'object' OR jsonb_typeof(q->'offset') <> 'number' OR
     jsonb_typeof(q->'limit') <> 'number' OR choice IS NULL OR (choice<>'' AND choice<>ALL(columns_allowed)) THEN
    RAISE invalid_parameter_value;
  END IF;
  start_at := (q->>'offset')::numeric;
  batch := (q->>'limit')::numeric;
  IF start_at<0 OR batch NOT BETWEEN 1 AND 1000 OR trunc(start_at)<>start_at OR trunc(batch)<>batch OR
     start_at+batch>9007199254740991 THEN RAISE invalid_parameter_value; END IF;
  IF start_at%batch<>0 OR (q->'sort') - ARRAY['key','dir'] <> '{}' OR
     (q#>>'{sort,key}'=ANY(sorts)) IS NOT TRUE OR (q#>>'{sort,dir}' IN ('asc','desc')) IS NOT TRUE OR
     (q->'filters') - columns_allowed <> '{}' OR EXISTS (
       SELECT FROM jsonb_each(q->'filters') f WHERE jsonb_typeof(f.value)<>'array'
     ) THEN RAISE invalid_parameter_value; END IF;
  IF EXISTS (
    SELECT FROM jsonb_each(q->'filters') f, jsonb_array_elements(f.value) v
    WHERE jsonb_typeof(v.value) NOT IN ('null','string')
  ) THEN RAISE invalid_parameter_value; END IF;
END;
$$;

CREATE FUNCTION admin_tables.page(q jsonb, choice text, source jsonb, scope_total bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
WITH matches AS MATERIALIZED (
  SELECT r->'data' AS payload,r->'options' AS options,r#>>'{data,id}' AS id,(r->>'secondary')::numeric AS secondary,
         CASE WHEN jsonb_typeof(r->'sort')='number' THEN (r->>'sort')::numeric END AS number_key,
         CASE WHEN jsonb_typeof(r->'sort')='string' AND
           btrim(r->>'sort',U&'\0009\000a\000b\000c\000d\0020\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\2028\2029\202f\205f\3000\feff') NOT IN ('','—','–')
           THEN r->>'sort' END COLLATE public.admin_natural AS text_key
  FROM jsonb_array_elements(source) r
  WHERE NOT EXISTS (
    SELECT FROM jsonb_each(q->'filters') f
    WHERE f.key<>choice AND f.value<>'[]' AND NOT EXISTS (
      SELECT FROM jsonb_array_elements(r->'options'->f.key) opt
      WHERE f.value @> jsonb_build_array(opt->0)
    )
  )
), grouped AS (
  SELECT opt->>0 AS value, coalesce(string_agg(DISTINCT opt->>1,' / ' ORDER BY opt->>1),'(Blanks)') AS label,
         min(opt->>2) AS detail
  FROM matches m, jsonb_array_elements(m.options->choice) opt WHERE choice<>''
  GROUP BY opt->>0
), choices AS (
  SELECT value,label,detail,count(*) OVER (PARTITION BY label) AS repeats,
         count(*) OVER (PARTITION BY label,detail) AS ties
  FROM grouped
), ordered AS MATERIALIZED (
  SELECT payload,row_number() OVER (ORDER BY
    CASE WHEN q#>>'{sort,dir}'='asc' THEN number_key END NULLS LAST,
    CASE WHEN q#>>'{sort,dir}'='desc' THEN number_key END DESC NULLS LAST,
    CASE WHEN q#>>'{sort,dir}'='asc' THEN text_key END NULLS LAST,
    CASE WHEN q#>>'{sort,dir}'='desc' THEN text_key END DESC NULLS LAST,secondary DESC NULLS LAST,id) AS position
  FROM matches WHERE choice=''
  UNION ALL
  SELECT jsonb_build_object('value',value,'label',CASE WHEN repeats=1 THEN label ELSE
    concat_ws(' · ',label,nullif(detail,''),CASE WHEN ties>1 THEN coalesce(value,'(blank)') END) END),
    row_number() OVER (ORDER BY label COLLATE public.admin_natural,value)
  FROM choices
)
SELECT jsonb_build_object(
  'scopeTotal',scope_total,'total',count(*),'offset',q->'offset',
  'revision',encode(sha256(convert_to(coalesce(string_agg(
    encode(sha256(convert_to(payload::text,'UTF8')),'hex'),'' ORDER BY position),''),'UTF8')),'hex'),
  'rows',coalesce(jsonb_agg(payload ORDER BY position) FILTER (
     WHERE position>(q->>'offset')::numeric AND position<=(q->>'offset')::numeric+(q->>'limit')::numeric
  ),'[]')
) FROM ordered
$$;

REVOKE ALL ON FUNCTION admin_tables.check_query(jsonb,text,text[],text[],text[]),
  admin_tables.page(jsonb,text,jsonb,bigint) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION admin_tables.check_query(jsonb,text,text[],text[],text[]),
  admin_tables.page(jsonb,text,jsonb,bigint) TO authenticated;

CREATE FUNCTION public.credit_note_table(p_query jsonb, p_column text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  business uuid := public.current_tenant_id();
  sorts text[] := ARRAY['reference_number','student_name','parent_name','amount','reason','linked_invoice_id','created_at','status'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'billing','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['student','parent','reference'],sorts,sorts||ARRAY['email_state']);
  WITH notes AS MATERIALIZED (
    SELECT n.id,n.reference_number,n.student_id,coalesce(n.student_name,s.full_name,'—') AS student_name,
           n.parent_id,coalesce(pr.full_name,'—') AS parent_name,n.amount,n.reason,
           n.issued_at,n.applied_to_invoice_id AS linked_invoice_id,(n.issued_at AT TIME ZONE 'Asia/Singapore')::date AS created_at,
           n.status,n.email_sent_at,public.credit_note_email_state(n) AS email_state,n.tenant_id,
           n.applied_to_invoice_id,EXISTS (SELECT FROM public.credit_applications ca
             WHERE ca.credit_note_id=n.id AND ca.reversed_at IS NULL) AS has_applications
    FROM public.credit_notes n
    LEFT JOIN public.students s ON s.id=n.student_id AND s.tenant_id=business
    LEFT JOIN public.parents p ON p.id=n.parent_id LEFT JOIN public.profiles pr ON pr.id=p.profile_id
    WHERE n.tenant_id=business
  ), searched AS (
    SELECT to_jsonb(n)-'parent_id'-'issued_at' AS data,n.*,
           CASE n.status WHEN 'applied' THEN 'Applied' WHEN 'reversed' THEN 'Reversed' ELSE 'Available' END AS state,
           CASE WHEN n.status='reversed' THEN 'Credit voided' WHEN n.email_state='SENT' THEN 'Emailed'
                WHEN n.email_state='SENDING' THEN 'Sending…' WHEN n.email_state='MAY_HAVE_SENT' THEN 'May have been sent — Resend anyway?'
                ELSE 'Not emailed' END AS notified
    FROM notes n WHERE term='' OR strpos(lower(CASE p_query->>'searchField'
      WHEN 'student' THEN student_name WHEN 'parent' THEN parent_name ELSE reference_number END),term)>0
  ), projected AS (
    SELECT jsonb_build_object('data',data,
      'secondary',CASE WHEN sort_key='created_at' THEN extract(epoch FROM issued_at) END,
      'sort',CASE WHEN sort_key='status' THEN to_jsonb(state) ELSE data->sort_key END,
      'options',jsonb_build_object(
        'reference_number',jsonb_build_array(jsonb_build_array(reference_number,reference_number)),
        'student_name',jsonb_build_array(jsonb_build_array(student_id,student_name,parent_name)),
        'parent_name',jsonb_build_array(jsonb_build_array(parent_id,parent_name,student_name)),
        'amount',jsonb_build_array(jsonb_build_array(amount::text,'S$'||amount::text)),
        'reason',jsonb_build_array(jsonb_build_array(reason,reason)),
        'linked_invoice_id',jsonb_build_array(jsonb_build_array(linked_invoice_id,left(linked_invoice_id::text,8))),
        'created_at',jsonb_build_array(jsonb_build_array(created_at,created_at)),
        'status',jsonb_build_array(jsonb_build_array(state,state)),
        'email_state',jsonb_build_array(jsonb_build_array(notified,notified))
      )) AS item
    FROM searched
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM notes))
    INTO result FROM projected;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.credit_note_table(jsonb,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.credit_note_table(jsonb,text) TO authenticated;
