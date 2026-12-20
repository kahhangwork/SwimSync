CREATE OR REPLACE FUNCTION public.unassigned_table(p_query jsonb, p_column text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
  packages boolean := public.has_admin_area(business,'packages','view') IS TRUE;
  keys text[] := ARRAY['full_name','parent_name','payment'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);
  IF NOT packages AND (sort_key='payment' OR p_column='payment' OR (p_query->'filters') ? 'payment') THEN
    RAISE insufficient_privilege;
  END IF;

  WITH scoped AS MATERIALIZED (
    SELECT s.id,s.full_name FROM public.students s
    WHERE s.tenant_id=business AND s.assignment_status='unassigned' AND s.is_active
      AND NOT EXISTS (SELECT FROM public.trial_bookings t WHERE t.tenant_id=business
        AND t.student_id=s.id AND t.cancelled_at IS NULL AND t.session_date>=public.app_today())
  ), families AS (
    SELECT ps.student_id,string_agg(pr.full_name,', ' ORDER BY p.id) AS parent_name,
      bool_or(strpos(lower(pr.full_name),term)>0) AS matched,
      jsonb_agg(jsonb_build_array(p.id,pr.full_name,pr.email) ORDER BY p.id) AS parents
    FROM scoped s JOIN public.parent_students ps ON ps.student_id=s.id
    JOIN public.parents p ON p.id=ps.parent_id LEFT JOIN public.profiles pr ON pr.id=p.profile_id
    GROUP BY ps.student_id
  ), balances AS (
    SELECT DISTINCT ON (student_id) student_id,coverage,
      sum(lessons_remaining) OVER (PARTITION BY student_id) AS available
    FROM public.student_package_coverage()
    WHERE packages AND tenant_id=business
      AND (p_column IN ('','payment') OR (p_query->'filters') ? 'payment')
    ORDER BY student_id,(coverage='ad_hoc'),(lessons_remaining>0) DESC NULLS LAST,expires_on,package_id,parent_id
  ), projected AS (
    SELECT jsonb_build_object(
      'data',jsonb_build_object('id',s.id,'full_name',s.full_name,'parent_name',coalesce(f.parent_name,'—'),
        'coverage',CASE WHEN b.coverage IS NOT NULL THEN jsonb_build_object(
          'coverage',b.coverage,'lessonsRemaining',b.available) END),
      'sort',CASE sort_key
        WHEN 'payment' THEN to_jsonb(b.coverage)
        WHEN 'parent_name' THEN to_jsonb(f.parent_name)
        ELSE to_jsonb(s.full_name) END,
      'options',jsonb_build_object(
        'full_name',jsonb_build_array(jsonb_build_array(s.id,s.full_name,f.parent_name)),
        'parent_name',coalesce(f.parents,'[[null,null]]'),
        'payment',jsonb_build_array(jsonb_build_array(b.coverage,CASE b.coverage
          WHEN 'ad_hoc' THEN 'Ad-hoc' WHEN 'package' THEN 'Package' WHEN 'mixed' THEN 'Mixed' END)))) AS item
    FROM scoped s LEFT JOIN families f ON f.student_id=s.id LEFT JOIN balances b ON b.student_id=s.id
    WHERE term='' OR strpos(lower(s.full_name),term)>0 OR f.matched
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped)) ||
    jsonb_build_object('summary',jsonb_build_object('canSeePayment',packages))
  INTO result FROM projected;
  RETURN result;
END;
$function$;
