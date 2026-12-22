DROP FUNCTION public.last_month_collected();
DROP FUNCTION public.overview_table(jsonb,text,text);
DROP TRIGGER trg_payment_tag_on_activation ON public.parent_packages;
DROP FUNCTION public.payment_tag_on_activation();
DROP TRIGGER trg_payment_tag_on_school_move ON public.students;
DROP FUNCTION public.payment_tag_on_school_move();
DROP FUNCTION public.set_student_payment_tag(uuid,text);
DROP FUNCTION private.write_payment_tag(uuid,uuid,text);

CREATE OR REPLACE FUNCTION public.student_table_choices(p_query jsonb, p_column text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  tenant uuid := public.current_tenant_id();
  money boolean := public.has_admin_area(tenant,'packages','view') IS TRUE;
  sorts text[] := ARRAY['full_name','age','gender','date_of_birth','level_label','parent_name','status','class_sort_key','coach_name'];
  payment text[] := ARRAY['package','left','expires'];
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
  IF NOT money AND ((p_query->>'lowOnly')::boolean OR filters ?| payment OR p_column = ANY(payment)) THEN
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
           cv.lessons_remaining, cv.expires_on, coalesce(pp.no_expiry,false) AS no_expiry
    FROM searched s LEFT JOIN enrolments e ON e.student_id=s.id LEFT JOIN coverage cv ON cv.student_id=s.id
    LEFT JOIN public.parent_packages pp ON pp.id=cv.package_id AND pp.tenant_id=tenant
    WHERE (shortcut='All' OR (shortcut='Active' AND s.is_active) OR shortcut=s.state)
      AND (NOT (p_query->>'unclaimedOnly')::boolean OR s.parent_id IS NULL)
      AND (NOT (p_query->>'lowOnly')::boolean OR cv.low)
  ), fields AS (
    SELECT d.*,
      CASE sort_key WHEN 'age' THEN years::text WHEN 'gender' THEN gender::text WHEN 'date_of_birth' THEN date_of_birth::text
        WHEN 'level_label' THEN level_label WHEN 'parent_name' THEN parent_label WHEN 'status' THEN state
        WHEN 'class_sort_key' THEN class_sort_key WHEN 'coach_name' THEN coach_name ELSE full_name END AS sort_text,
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
      'postalCodes',codes,'coverage',cov,'lessons',lessons)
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
    IF cardinality(p_hidden)>12 OR NOT (p_hidden <@ ARRAY['age','gender','dob','postal','parent','level','package','left','expires','status','class','coach']) THEN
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
          'student_claims', 'makeup_bookings', 'student_skill_progress');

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

UPDATE private.student_column_choices SET hidden=array_remove(hidden,'payment_tag') WHERE 'payment_tag'=ANY(hidden);
DROP TABLE public.student_payment_tags;
