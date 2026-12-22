CREATE TABLE public.student_payment_tags (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  payment_tag text NOT NULL CHECK (payment_tag IN ('monthly','package')),
  updated_at timestamptz NOT NULL DEFAULT now(), -- clock: stamp
  PRIMARY KEY (tenant_id,student_id)
);
ALTER TABLE public.student_payment_tags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_payment_tags FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.student_payment_tags TO authenticated;

CREATE POLICY student_payment_tags_select ON public.student_payment_tags
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.has_admin_area(tenant_id,'billing','view')
    OR public.has_admin_area(tenant_id,'packages','view'));

ALTER POLICY audit_log_select ON public.audit_log
  USING (public.is_platform_admin() OR (public.has_admin_area(tenant_id,'operations','view')
    AND (action NOT IN ('payment_tag_changed','payment_tag_failed')
      OR public.has_admin_area(tenant_id,'billing','view') OR public.has_admin_area(tenant_id,'packages','view'))));

CREATE FUNCTION private.write_payment_tag(p_tenant uuid,p_student uuid,p_tag text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  actor uuid;
BEGIN
  IF p_tag='monthly' AND NOT EXISTS (SELECT FROM public.student_payment_tags t
      WHERE t.tenant_id=p_tenant AND t.student_id=p_student) THEN
    RETURN;
  END IF;

  INSERT INTO public.student_payment_tags AS t (tenant_id,student_id,payment_tag) VALUES (p_tenant,p_student,p_tag)
  ON CONFLICT (tenant_id,student_id) DO UPDATE SET payment_tag=excluded.payment_tag,updated_at=now() -- clock: stamp
    WHERE t.payment_tag<>excluded.payment_tag;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT p.id INTO actor FROM public.profiles p WHERE p.id=auth.uid();
  IF actor IS NOT NULL THEN
    INSERT INTO public.audit_log (tenant_id,actor_id,action,entity_type,entity_id,old_value,new_value)
    VALUES (p_tenant,actor,'payment_tag_changed','Student',p_student,
      jsonb_build_object('payment_tag',CASE p_tag WHEN 'monthly' THEN 'package' ELSE 'monthly' END),jsonb_build_object('payment_tag',p_tag));
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.write_payment_tag(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.set_student_payment_tag(p_student_id uuid,p_tag text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  business uuid;
BEGIN
  SELECT s.tenant_id INTO business FROM public.students s WHERE s.id=p_student_id FOR KEY SHARE;
  IF public.has_admin_area(business,'billing','edit') IS NOT TRUE THEN
    RAISE EXCEPTION 'Only an admin who can change Billing can change how a family usually pays.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (p_tag IN ('monthly','package')) IS NOT TRUE THEN
    RAISE EXCEPTION 'Choose Monthly or Package.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM private.write_payment_tag(business,p_student_id,p_tag);
END;
$$;
REVOKE ALL ON FUNCTION public.set_student_payment_tag(uuid,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.set_student_payment_tag(uuid,text) TO authenticated;

CREATE FUNCTION public.payment_tag_on_activation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '2s' AS $$
DECLARE
  child uuid;
  actor uuid;
BEGIN
  IF TG_OP='UPDATE' AND OLD.status='active' THEN RETURN NULL; END IF;

  BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('first-package:'||NEW.parent_id||NEW.tenant_id,0));
    IF EXISTS (SELECT FROM public.parent_packages p WHERE p.parent_id=NEW.parent_id AND p.tenant_id=NEW.tenant_id
               AND p.id<>NEW.id AND p.confirmed_at IS NOT NULL) THEN
      RETURN NULL;
    END IF;

    FOR child IN
      SELECT s.id FROM public.parent_students ps
      JOIN public.students s ON s.id=ps.student_id AND s.tenant_id=NEW.tenant_id
      WHERE ps.parent_id=NEW.parent_id AND CASE WHEN NEW.student_id IS NOT NULL THEN s.id=NEW.student_id
        ELSE NEW.category_id IS NULL
          OR NOT EXISTS (SELECT FROM public.student_class_enrolments e WHERE e.student_id=s.id AND e.is_active)
          OR EXISTS (SELECT FROM public.student_class_enrolments e JOIN public.classes c ON c.id=e.class_id
                     WHERE e.student_id=s.id AND e.is_active AND c.category_id=NEW.category_id) END
      ORDER BY s.id
    LOOP
      PERFORM private.write_payment_tag(NEW.tenant_id,child,'package');
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'payment tag not updated for package %: % (%)',NEW.id,SQLERRM,SQLSTATE;
    BEGIN
      SELECT p.id INTO actor FROM public.profiles p WHERE p.id=auth.uid();
      IF actor IS NOT NULL THEN
        INSERT INTO public.audit_log (tenant_id,actor_id,action,entity_type,entity_id,new_value)
        VALUES (NEW.tenant_id,actor,'payment_tag_failed','parent_package',NEW.id,
          jsonb_build_object('payment_tag','not updated','reason',SQLERRM));
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'payment tag failure not recorded for package %: %',NEW.id,SQLERRM;
    END;
  END;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.payment_tag_on_activation() FROM PUBLIC,anon,authenticated,service_role;

CREATE TRIGGER trg_payment_tag_on_activation AFTER INSERT OR UPDATE ON public.parent_packages
  FOR EACH ROW WHEN (NEW.status='active') EXECUTE FUNCTION public.payment_tag_on_activation();

CREATE FUNCTION public.payment_tag_on_school_move()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.student_payment_tags t WHERE t.student_id=NEW.id AND t.tenant_id<>NEW.tenant_id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.payment_tag_on_school_move() FROM PUBLIC,anon,authenticated,service_role;

CREATE TRIGGER trg_payment_tag_on_school_move AFTER UPDATE OF tenant_id ON public.students
  FOR EACH ROW WHEN (NEW.tenant_id<>OLD.tenant_id) EXECUTE FUNCTION public.payment_tag_on_school_move();

INSERT INTO public.student_payment_tags (tenant_id,student_id,payment_tag)
SELECT DISTINCT c.tenant_id,c.student_id,'package' FROM public.student_package_coverage() c
WHERE c.coverage IN ('package','mixed');

CREATE FUNCTION public.overview_table(p_query jsonb,p_column text DEFAULT '',p_show text DEFAULT 'all')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  business uuid := public.current_tenant_id();
  packages boolean := public.has_admin_area(business,'packages','view') IS TRUE;
  keys text[] := ARRAY['parent_name','owed','lessons_left','credit','children'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'billing','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);
  IF (p_show IN ('all','monthly','package','mismatch')) IS NOT TRUE THEN RAISE invalid_parameter_value; END IF;
  IF NOT packages AND (p_show='mismatch' OR sort_key='lessons_left' OR p_column='lessons_left'
      OR (p_query->'filters') ? 'lessons_left') THEN
    RAISE insufficient_privilege;
  END IF;

  WITH coverage AS MATERIALIZED (
    SELECT c.student_id,c.parent_id,c.coverage,c.lessons_remaining FROM public.student_package_coverage() c
    WHERE packages AND c.tenant_id=business
  ), kids AS MATERIALIZED (
    SELECT ps.parent_id,s.id,s.full_name,coalesce(t.payment_tag,'monthly') AS tag,
      CASE WHEN packages THEN coalesce(c.coverage,'ad_hoc') END AS coverage,c.lessons_remaining,
      CASE WHEN packages AND coalesce(c.coverage,'ad_hoc')='ad_hoc' THEN (
        SELECT min(p.start_date) FROM public.parent_packages p
        WHERE p.parent_id=ps.parent_id AND p.tenant_id=business AND p.status='active' AND p.start_date>public.app_today()
          AND CASE WHEN p.student_id IS NOT NULL THEN p.student_id=s.id
            ELSE p.category_id IS NULL
              OR NOT EXISTS (SELECT FROM public.student_class_enrolments e WHERE e.student_id=s.id AND e.is_active)
              OR EXISTS (SELECT FROM public.student_class_enrolments e JOIN public.classes k ON k.id=e.class_id
                         WHERE e.student_id=s.id AND e.is_active AND k.category_id=p.category_id) END) END AS starts_on
    FROM public.students s JOIN public.parent_students ps ON ps.student_id=s.id
    LEFT JOIN public.student_payment_tags t ON t.tenant_id=business AND t.student_id=s.id
    LEFT JOIN coverage c ON c.student_id=s.id AND c.parent_id=ps.parent_id
    WHERE s.tenant_id=business AND s.is_active
  ), judged AS MATERIALIZED (
    SELECT k.*,CASE WHEN packages THEN CASE tag WHEN 'monthly' THEN coverage<>'ad_hoc'
      ELSE coverage='ad_hoc' AND starts_on IS NULL END END AS mismatch FROM kids k
  ), owing AS (
    SELECT i.parent_id,sum(i.net_amount) AS owed,count(*) AS invoices,
      sum(i.net_amount) FILTER (WHERE public.is_overdue(i) AND i.paid_claimed_at IS NULL) AS overdue
    FROM public.invoices i WHERE i.tenant_id=business AND i.status='outstanding' GROUP BY i.parent_id
  ), balances AS (
    SELECT b.parent_id,b.credit_balance AS credit,b.debit_balance AS charge
    FROM public.parent_tenant_balances b WHERE b.tenant_id=business
  ), lessons AS (
    SELECT l.parent_id,sum(l.live_lessons_remaining) AS lessons_left FROM public.package_live_balances() l
    WHERE packages AND l.tenant_id=business AND (l.expires_on IS NULL OR l.expires_on>=public.app_today())
    GROUP BY l.parent_id
  ), families AS MATERIALIZED (
    SELECT f.parent_id AS id,coalesce(pr.full_name,'—') AS parent_name,pr.email,
      coalesce(o.owed,0)::numeric(12,2) AS owed,coalesce(o.overdue,0)::numeric(12,2) AS overdue,coalesce(o.invoices,0) AS invoices,
      coalesce(b.credit,0)::numeric(12,2) AS credit,coalesce(b.charge,0)::numeric(12,2) AS charge,l.lessons_left
    FROM (SELECT pt.parent_id FROM public.parent_tenants pt WHERE pt.tenant_id=business AND pt.is_active
          UNION SELECT k.parent_id FROM kids k UNION SELECT w.parent_id FROM owing w
          UNION SELECT x.parent_id FROM balances x WHERE x.credit>0 OR x.charge>0) f
    LEFT JOIN public.parents p ON p.id=f.parent_id LEFT JOIN public.profiles pr ON pr.id=p.profile_id
    LEFT JOIN owing o ON o.parent_id=f.parent_id LEFT JOIN balances b ON b.parent_id=f.parent_id
    LEFT JOIN lessons l ON l.parent_id=f.parent_id
  ), listed AS (
    SELECT k.parent_id,
      jsonb_agg(jsonb_build_object('id',k.id,'full_name',k.full_name,'tag',k.tag,'coverage',k.coverage,
        'lessons_left',k.lessons_remaining,'starts_on',k.starts_on,'mismatch',k.mismatch)
        ORDER BY k.full_name COLLATE public.admin_natural,k.id) AS children,
      jsonb_agg(jsonb_build_array(k.id,k.full_name)) AS names,
      bool_or(strpos(lower(k.full_name),term)>0) AS found,count(*) AS total
    FROM judged k WHERE p_show='all' OR k.tag=p_show OR (p_show='mismatch' AND k.mismatch)
    GROUP BY k.parent_id
  ), projected AS (
    SELECT jsonb_build_object(
      'data',to_jsonb(f)||jsonb_build_object('children',coalesce(k.children,'[]')),
      'sort',CASE sort_key WHEN 'children' THEN to_jsonb(coalesce(k.total,0))
        WHEN 'lessons_left' THEN to_jsonb(coalesce(f.lessons_left,-1)) ELSE to_jsonb(f)->sort_key END,
      'options',jsonb_build_object(
        'parent_name',jsonb_build_array(jsonb_build_array(f.id,f.parent_name,f.email)),
        'owed',jsonb_build_array(jsonb_build_array(f.owed::text,'S$'||f.owed::text)),
        'lessons_left',jsonb_build_array(jsonb_build_array(f.lessons_left::text,f.lessons_left::text)),
        'credit',jsonb_build_array(jsonb_build_array(f.credit::text,'S$'||f.credit::text)),
        'children',coalesce(k.names,'[[null,null]]'))) AS item
    FROM families f LEFT JOIN listed k ON k.parent_id=f.id
    WHERE (p_show='all' OR k.parent_id IS NOT NULL)
      AND (term='' OR strpos(lower(f.parent_name),term)>0 OR k.found)
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM families))
    || jsonb_build_object('summary',jsonb_build_object('canSeePackages',packages,
      'owed',(SELECT coalesce(sum(owed),0) FROM families),'overdue',(SELECT coalesce(sum(overdue),0) FROM families),
      'credit',(SELECT coalesce(sum(credit),0) FROM families),'charge',(SELECT coalesce(sum(charge),0) FROM families),
      'monthly',(SELECT count(*) FROM judged WHERE tag='monthly'),'package',(SELECT count(*) FROM judged WHERE tag='package'),
      'mismatch',CASE WHEN packages THEN (SELECT count(*) FROM judged WHERE mismatch) END,
      'unlinked',(SELECT count(*) FROM public.students s WHERE s.tenant_id=business AND s.is_active
        AND NOT EXISTS (SELECT FROM public.parent_students ps WHERE ps.student_id=s.id))))
  INTO result FROM projected;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.overview_table(jsonb,text,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.overview_table(jsonb,text,text) TO authenticated;

CREATE FUNCTION public.last_month_collected()
RETURNS TABLE (billing_month text,collected numeric,billed numeric)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  business uuid := public.current_tenant_id();
BEGIN
  IF public.has_admin_area(business,'billing','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY SELECT m.billing_month::text,coalesce(sum(i.net_amount) FILTER (WHERE i.status='paid'),0),coalesce(sum(i.net_amount),0)
    FROM (SELECT p.billing_month FROM public.billing_periods p WHERE p.tenant_id=business
          ORDER BY p.billing_month DESC LIMIT 1) m
    LEFT JOIN public.invoices i ON i.tenant_id=business AND i.billing_month=m.billing_month
    GROUP BY m.billing_month;
END;
$$;
REVOKE ALL ON FUNCTION public.last_month_collected() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.last_month_collected() TO authenticated;

CREATE OR REPLACE FUNCTION public.student_table_choices(p_query jsonb, p_column text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  tenant uuid := public.current_tenant_id();
  money boolean := public.has_admin_area(tenant,'packages','view') IS TRUE;
  sorts text[] := ARRAY['full_name','age','gender','date_of_birth','level_label','parent_name','status','class_sort_key','coach_name','payment_tag'];
  payment text[] := ARRAY['package','left','expires','payment_tag'];
  columns_allowed text[] := sorts || payment || ARRAY['postal'];
  keys text[] := ARRAY['search','searchField','statusFilter','lowOnly','unclaimedOnly','filters','sort','offset','limit'];
  filters jsonb := p_query->'filters';
  sorting jsonb := p_query->'sort';
  sort_key text := sorting->>'key';
  ascending_order boolean := sorting->>'dir' = 'asc';
  term text := lower(btrim(p_query->>'search'));
  shortcut text := p_query->>'statusFilter';
  start_at bigint;
  batch integer;
  result jsonb;
BEGIN
  IF public.has_admin_area(tenant,'operations','view') IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  IF jsonb_typeof(p_query) IS DISTINCT FROM 'object' THEN
    RAISE invalid_parameter_value;
  END IF;
  IF NOT p_query ?& keys OR p_query - keys <> '{}' OR
     jsonb_typeof(p_query->'search') <> 'string' OR
     (p_query->>'searchField' IN ('student','parent')) IS NOT TRUE OR
     (shortcut IN ('All','Active','Inactive','Assigned','Unassigned')) IS NOT TRUE OR
     jsonb_typeof(p_query->'lowOnly') <> 'boolean' OR jsonb_typeof(p_query->'unclaimedOnly') <> 'boolean' OR
     jsonb_typeof(filters) <> 'object' OR jsonb_typeof(sorting) <> 'object' OR
     jsonb_typeof(p_query->'offset') <> 'number' OR jsonb_typeof(p_query->'limit') <> 'number' THEN
    RAISE invalid_parameter_value;
  END IF;
  IF sorting - ARRAY['key','dir'] <> '{}' OR (sort_key = ANY(sorts)) IS NOT TRUE OR
     (sorting->>'dir' IN ('asc','desc')) IS NOT TRUE OR
     filters - columns_allowed <> '{}' OR (p_column IS NOT NULL AND p_column <> ALL(columns_allowed)) OR
     EXISTS (SELECT FROM jsonb_each(filters) WHERE jsonb_typeof(value) <> 'array') THEN
    RAISE invalid_parameter_value;
  END IF;
  IF EXISTS (SELECT FROM jsonb_each(filters) f CROSS JOIN LATERAL jsonb_array_elements(f.value) v
             WHERE jsonb_typeof(v.value) NOT IN ('string','null')) OR
     (p_query->>'offset')::numeric NOT BETWEEN 0 AND 9007199254740991 OR
     (p_query->>'limit')::numeric NOT BETWEEN 1 AND 1000 THEN
    RAISE invalid_parameter_value;
  END IF;
  start_at := (p_query->>'offset')::numeric;
  batch := (p_query->>'limit')::numeric;
  IF start_at <> (p_query->>'offset')::numeric OR batch <> (p_query->>'limit')::numeric OR
     start_at % batch <> 0 OR start_at + batch > 9007199254740991 THEN
    RAISE invalid_parameter_value;
  END IF;
  IF NOT money AND ((p_query->>'lowOnly')::boolean OR filters ?| payment OR p_column = ANY(payment) OR sort_key='payment_tag') THEN
    RAISE insufficient_privilege;
  END IF;

  WITH roster AS MATERIALIZED (
    SELECT s.id, s.full_name, s.date_of_birth, s.gender, s.level_id, l.label AS level_label,
           s.assignment_status, s.is_active, s.inactivated_at,
           CASE WHEN s.date_of_birth <= public.app_today()
             THEN extract(year FROM age(public.app_today()::timestamp,s.date_of_birth::timestamp))::int END AS years,
           CASE WHEN NOT s.is_active THEN 'Inactive' WHEN s.assignment_status='assigned' THEN 'Assigned' ELSE 'Unassigned' END AS state
    FROM public.students s LEFT JOIN public.tenant_levels l ON l.id=s.level_id AND l.tenant_id=tenant
    WHERE s.tenant_id=tenant
  ), families AS (
    SELECT ps.student_id, (array_agg(p.id ORDER BY p.id))[1] AS parent_id,
           (array_agg(pr.full_name ORDER BY p.id))[1] AS parent_name,
           bool_or(strpos(lower(pr.full_name),term)>0) AS parent_match,
           jsonb_agg(jsonb_build_array(p.id,pr.full_name)) AS parents,
           array_agg(DISTINCT p.postal_code ORDER BY p.postal_code) FILTER (WHERE p.postal_code IS NOT NULL) AS codes
    FROM roster r JOIN public.parent_students ps ON ps.student_id=r.id
    JOIN public.parents p ON p.id=ps.parent_id LEFT JOIN public.profiles pr ON pr.id=p.profile_id
    GROUP BY ps.student_id
  ), searched AS MATERIALIZED (
    SELECT r.*, f.parent_id, coalesce(f.parent_name,'—') AS parent_name, f.parents, coalesce(f.codes,'{}') AS codes
    FROM roster r LEFT JOIN families f ON f.student_id=r.id
    WHERE term='' OR CASE WHEN p_query->>'searchField'='parent' THEN f.parent_match ELSE strpos(lower(r.full_name),term)>0 END
  ), sessions AS (
    SELECT e.student_id,c.id,c.title,c.day_of_week::text AS day,c.start_time,
           co.id AS coach_id,pr.full_name AS coach_name,
           array_position(ARRAY['monday','tuesday','wednesday','thursday','friday','saturday','sunday'],lower(c.day_of_week::text))-1 AS weekday
    FROM public.student_class_enrolments e JOIN public.classes c ON c.id=e.class_id AND c.tenant_id=tenant
    LEFT JOIN public.coaches co ON co.id=c.coach_id AND co.tenant_id=tenant
    LEFT JOIN public.profiles pr ON pr.id=co.profile_id
    WHERE e.is_active
  ), enrolments AS (
    SELECT student_id,
           jsonb_agg(jsonb_build_object('id',id,'title',title,'day',day,'start_time',start_time,
             'start',to_char(start_time,'FMHH12:MI AM'),'coach_name',coach_name) ORDER BY weekday,start_time,id) AS classes,
           jsonb_agg(jsonb_build_array(id,title,initcap(day)||' '||to_char(start_time,'FMHH12:MI AM'))) AS titles,
           jsonb_agg(jsonb_build_array(coach_id,coach_name,title)) FILTER (WHERE coach_id IS NOT NULL) AS coaches,
           (array_agg(weekday||'|'||start_time||'|' ORDER BY weekday,start_time,id))[1] AS first_slot,
           (array_agg(coach_name ORDER BY weekday,start_time,id))[1] AS coach_name
    FROM sessions GROUP BY student_id
  ), coverage AS (
    SELECT DISTINCT ON (student_id) * FROM public.student_package_coverage()
    WHERE money AND tenant_id=tenant
      AND (p_column IS NULL OR p_column = ANY(payment) OR filters ?| payment OR (p_query->>'lowOnly')::boolean)
    ORDER BY student_id, (coverage='ad_hoc'), expires_on, package_id, parent_id
  ), details AS (
    SELECT s.*, e.classes, e.titles, e.coaches, e.first_slot||lower(s.full_name) AS class_sort_key,e.coach_name,
           CASE WHEN s.parent_id IS NULL THEN 'No parent account' ELSE s.parent_name END AS parent_label,
           CASE WHEN cv.student_id IS NOT NULL THEN jsonb_build_object(
             'parentId',cv.parent_id,'tenantId',cv.tenant_id,'coverage',cv.coverage,'lessonsRemaining',cv.lessons_remaining,
             'low',cv.low,'packageId',cv.package_id,'packageName',cv.package_name,'expiresOn',cv.expires_on) END AS cov,
           CASE WHEN cv.coverage IS NULL OR cv.coverage='ad_hoc' THEN 'ad_hoc'
                ELSE coalesce(pp.product_id::text,'unallocated') END AS package_key,
           CASE WHEN cv.coverage IS NULL OR cv.coverage='ad_hoc' THEN 'Ad-hoc'
                ELSE coalesce(cv.package_name,'Package') END AS package_label,
           cv.lessons_remaining, cv.expires_on, coalesce(pp.no_expiry,false) AS no_expiry,
           CASE WHEN money THEN coalesce(tag.payment_tag,'monthly') END AS payment_tag
    FROM searched s LEFT JOIN enrolments e ON e.student_id=s.id LEFT JOIN coverage cv ON cv.student_id=s.id
    LEFT JOIN public.parent_packages pp ON pp.id=cv.package_id AND pp.tenant_id=tenant
    LEFT JOIN public.student_payment_tags tag ON money AND tag.tenant_id=tenant AND tag.student_id=s.id
    WHERE (shortcut='All' OR (shortcut='Active' AND s.is_active) OR shortcut=s.state)
      AND (NOT (p_query->>'unclaimedOnly')::boolean OR s.parent_id IS NULL)
      AND (NOT (p_query->>'lowOnly')::boolean OR cv.low)
  ), fields AS (
    SELECT d.*,
      CASE sort_key WHEN 'age' THEN years::text WHEN 'gender' THEN gender::text WHEN 'date_of_birth' THEN date_of_birth::text
        WHEN 'level_label' THEN level_label WHEN 'parent_name' THEN parent_label WHEN 'status' THEN state
        WHEN 'class_sort_key' THEN class_sort_key WHEN 'coach_name' THEN coach_name
        WHEN 'payment_tag' THEN payment_tag ELSE full_name END AS sort_text,
      jsonb_build_object(
        'full_name',jsonb_build_array(jsonb_build_array(id,full_name)),
        'age',jsonb_build_array(jsonb_build_array(years::text,years::text)),
        'gender',jsonb_build_array(jsonb_build_array(gender,initcap(gender::text))),
        'date_of_birth',jsonb_build_array(jsonb_build_array(date_of_birth,date_of_birth)),
        'level_label',jsonb_build_array(jsonb_build_array(level_id,level_label)),
        'parent_name',coalesce(parents,'[[null,"No parent account"]]'),
        'status',jsonb_build_array(jsonb_build_array(state,state)),
        'class_sort_key',coalesce(titles,'[[null,null]]'),
        'coach_name',coalesce(coaches,'[[null,null]]'),
        'postal',coalesce((SELECT jsonb_agg(jsonb_build_array(code,code)) FROM unnest(codes) code),'[[null,null]]'),
        'package',jsonb_build_array(jsonb_build_array(package_key,package_label)),
        'payment_tag',jsonb_build_array(jsonb_build_array(payment_tag,initcap(payment_tag))),
        'left',jsonb_build_array(jsonb_build_array(lessons_remaining::text,lessons_remaining::text)),
        'expires',jsonb_build_array(CASE WHEN no_expiry THEN jsonb_build_array('no_expiry','No end date')
          ELSE jsonb_build_array(expires_on,expires_on) END)
      ) AS options
    FROM details d
  ), matched AS MATERIALIZED (
    SELECT f.*, CASE WHEN btrim(sort_text,U&'\0009\000a\000b\000c\000d\0020\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\2028\2029\202f\205f\3000\feff') NOT IN ('','—','–') THEN sort_text END COLLATE public.admin_natural AS ordering
    FROM fields f WHERE NOT EXISTS (
      SELECT FROM jsonb_each(filters) filter_entry
      WHERE filter_entry.key IS DISTINCT FROM p_column AND filter_entry.value <> '[]' AND NOT EXISTS (
        SELECT FROM jsonb_array_elements(f.options->filter_entry.key) choice
        WHERE filter_entry.value @> jsonb_build_array(choice.value->0)
      )
    )
  ), selected AS (
    SELECT * FROM matched WHERE p_column IS NULL
    ORDER BY CASE WHEN ascending_order THEN ordering END ASC NULLS LAST,
             CASE WHEN NOT ascending_order THEN ordering END DESC NULLS LAST,id
    LIMIT batch OFFSET start_at
  ), lesson_counts AS (
    SELECT a.student_id,count(*) AS lessons FROM public.attendance a
    JOIN selected s ON s.id=a.student_id GROUP BY a.student_id
  ), hydrated AS (
    SELECT s.*,coalesce(l.lessons,0) AS lessons
    FROM selected s LEFT JOIN lesson_counts l ON l.student_id=s.id
  ), choices AS (
    SELECT pair->>0 AS value,
           coalesce(string_agg(DISTINCT pair->>1,' / ' ORDER BY pair->>1),'(Blanks)') AS label,
           min(CASE p_column WHEN 'full_name' THEN concat_ws(' · ',nullif(m.parent_name,'—'),m.classes#>>'{0,title}')
                             WHEN 'parent_name' THEN m.full_name ELSE pair->>2 END) AS detail
    FROM matched m CROSS JOIN LATERAL jsonb_array_elements(m.options->p_column) pair WHERE p_column IS NOT NULL GROUP BY pair->>0
  ), labelled AS (
    SELECT value,label,detail,count(*) OVER (PARTITION BY label) AS occurrences,
           count(*) OVER (PARTITION BY label,detail) AS ties FROM choices
  ), choice_page AS (
    SELECT * FROM labelled ORDER BY label COLLATE public.admin_natural,value LIMIT batch OFFSET start_at
  )
  SELECT CASE WHEN p_column IS NULL THEN jsonb_build_object(
    'offset',start_at,'total',(SELECT count(*) FROM matched),
    'totals',(SELECT jsonb_build_object('active',count(*) FILTER (WHERE is_active),
              'inactive',count(*) FILTER (WHERE NOT is_active),'all',count(*)) FROM roster),
    'unclaimedCount',(SELECT count(*) FROM searched WHERE is_active AND parent_id IS NULL),
    'rows',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',id,'full_name',full_name,'date_of_birth',date_of_birth,'gender',gender,
      'level_id',level_id,'level_label',level_label,'assignment_status',assignment_status,'is_active',is_active,
      'inactivated_at',inactivated_at,'parent_id',parent_id,'parent_name',parent_name,
      'classes',coalesce(classes,'[]'),'class_sort_key',class_sort_key,'coach_name',coach_name,
      'postalCodes',codes,'coverage',cov,'paymentTag',payment_tag,'lessons',lessons)
      ORDER BY CASE WHEN ascending_order THEN ordering END ASC NULLS LAST,
               CASE WHEN NOT ascending_order THEN ordering END DESC NULLS LAST,id) FROM hydrated),'[]')
  ) ELSE jsonb_build_object('offset',start_at,'total',(SELECT count(*) FROM choices),
    'rows',coalesce((SELECT jsonb_agg(jsonb_build_object('value',value,'label',
      CASE WHEN occurrences>1 THEN concat_ws(' · ',label,nullif(detail,''),
        CASE WHEN ties>1 THEN coalesce(value,'(blank)') END) ELSE label END)
      ORDER BY label COLLATE public.admin_natural,value) FROM choice_page),'[]'))
  END INTO result;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.student_columns(p_tenant uuid, p_hidden text[] DEFAULT NULL::text[])
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF public.has_admin_area(p_tenant,'operations','view') IS NOT TRUE THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;
  IF p_hidden IS NOT NULL THEN
    IF cardinality(p_hidden)>13 OR NOT (p_hidden <@ ARRAY['age','gender','dob','postal','parent','level','payment_tag','package','left','expires','status','class','coach']) THEN
      RAISE EXCEPTION 'Invalid column selection';
    END IF;
    INSERT INTO private.student_column_choices VALUES (auth.uid(),p_tenant,p_hidden)
    ON CONFLICT (admin_id,tenant_id) DO UPDATE SET hidden=excluded.hidden;
  END IF;
  RETURN coalesce((SELECT hidden FROM private.student_column_choices
    WHERE tenant_id=p_tenant AND admin_id=auth.uid()), ARRAY['postal']);
END;
$function$;

CREATE OR REPLACE FUNCTION private.lock_student_merge(p_survivor_id uuid, p_duplicate_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor      UUID := auth.uid();
  v_surv       students%ROWTYPE;
  v_dup        students%ROWTYPE;
  v_surv_att   INT;
  v_dup_att    INT;
  v_unknown    TEXT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF p_survivor_id = p_duplicate_id THEN
    RAISE EXCEPTION 'those are the same child';
  END IF;

  SELECT * INTO v_surv FROM students WHERE id = p_survivor_id;
  SELECT * INTO v_dup  FROM students WHERE id = p_duplicate_id;

  IF v_surv.id IS NULL OR v_dup.id IS NULL THEN
    RAISE EXCEPTION 'child not found';
  END IF;

  IF v_surv.tenant_id <> v_dup.tenant_id THEN
    RAISE EXCEPTION 'those two children belong to different businesses';
  END IF;

  IF NOT has_admin_area(v_surv.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may merge two children';
  END IF;

  PERFORM id FROM students WHERE id IN (p_survivor_id,p_duplicate_id) ORDER BY id FOR UPDATE;
  IF (SELECT count(*) FROM students WHERE id IN (p_survivor_id,p_duplicate_id)
      AND tenant_id=v_surv.tenant_id)<>2 THEN
    RAISE EXCEPTION 'The records changed. Review them again.' USING ERRCODE='PM002';
  END IF;

  IF EXISTS (
    SELECT FROM parent_students a JOIN parent_students b ON a.parent_id <> b.parent_id
    WHERE a.student_id = p_survivor_id AND b.student_id = p_duplicate_id
  ) THEN
    RAISE EXCEPTION 'These students are linked to different parent accounts. Review their family details before merging.';
  END IF;

  SELECT string_agg(conrelid::regclass::text, ', ')
    INTO v_unknown
    FROM pg_constraint
   WHERE confrelid = 'students'::regclass
     AND contype = 'f'
     AND confdeltype = 'c'
     AND conrelid::regclass::text NOT IN
         ('parent_students', 'student_settlements', 'trial_bookings',
          'student_claims', 'makeup_bookings', 'student_skill_progress', 'student_payment_tags');

  IF v_unknown IS NOT NULL THEN
    RAISE EXCEPTION
      'merge_students has not been taught to move %, which now CASCADES from students. Teach it before merging, or the merge will destroy those rows.',
      v_unknown;
  END IF;

  SELECT count(*)::INT INTO v_surv_att FROM attendance WHERE student_id = p_survivor_id;
  SELECT count(*)::INT INTO v_dup_att  FROM attendance WHERE student_id = p_duplicate_id;

  IF v_surv_att > 0 AND v_dup_att > 0 THEN
    RAISE EXCEPTION
      'Both children have lessons recorded (% and %). Merging would move attendance off a real record — this one needs to be sorted out by hand.',
      v_surv_att, v_dup_att;
  END IF;

  IF v_dup_att > 0 THEN
    RAISE EXCEPTION
      'The child you marked as the duplicate is the one with % lessons recorded. Swap them: the record with the history must be the one that survives.',
      v_dup_att;
  END IF;

  IF EXISTS (SELECT 1 FROM invoice_items WHERE student_id = p_duplicate_id)
     OR EXISTS (SELECT 1 FROM credit_notes WHERE student_id = p_duplicate_id) THEN
    RAISE EXCEPTION
      'The duplicate record already appears on an invoice or credit note, so it cannot be deleted. Sort this one out by hand.';
  END IF;

END;
$function$;
