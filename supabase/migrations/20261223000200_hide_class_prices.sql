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
      CASE WHEN sees_price THEN c.price_per_lesson END AS price_per_lesson,c.category_id,c.capacity,c.colour,c.is_active,c.deactivated_at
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

CREATE OR REPLACE FUNCTION public.set_class_terms(p_class_id uuid, p_title text, p_day_of_week day_of_week, p_start_time time without time zone, p_end_time time without time zone, p_location_name text, p_price_per_lesson numeric, p_coach_id uuid, p_effective_from date DEFAULT NULL::date, p_correct_in_place boolean DEFAULT false, p_location_address text DEFAULT NULL::text, p_location_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor    UUID := auth.uid();
  v_tenant   UUID;
  v_from     DATE := COALESCE(p_effective_from, today_sg());
  v_cur      RECORD;
  v_old      JSONB;
  v_month    TEXT;
  v_row_from DATE;
  v_row_month TEXT;
  v_since    TEXT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  v_tenant := class_tenant(p_class_id);
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;
  IF NOT is_platform_admin() THEN
    IF NOT (has_admin_area(v_tenant, 'operations', 'edit') OR has_admin_area(v_tenant, 'pricing', 'edit')) THEN
      RAISE EXCEPTION 'not permitted to edit this class';
    END IF;
    PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;
    IF p_price_per_lesson IS NOT NULL AND NOT has_admin_area(v_tenant, 'pricing', 'view') THEN
      RAISE EXCEPTION 'your role cannot see or set class prices — reload the page and save again';
    END IF;
    IF p_price_per_lesson IS NULL AND NOT has_admin_area(v_tenant, 'pricing', 'edit') THEN
      p_price_per_lesson := (SELECT r.price_per_lesson FROM class_rate_on(p_class_id, v_from) r);
    END IF;
    IF EXISTS (SELECT 1 FROM classes c WHERE c.id = p_class_id AND (
             c.title       IS DISTINCT FROM p_title
          OR c.day_of_week IS DISTINCT FROM p_day_of_week
          OR c.start_time  IS DISTINCT FROM p_start_time
          OR c.end_time    IS DISTINCT FROM p_end_time
          OR c.coach_id    IS DISTINCT FROM p_coach_id
          OR (p_location_id IS NOT NULL AND c.location_id IS DISTINCT FROM p_location_id)))
       AND NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
      RAISE EXCEPTION 'your role can change this class''s price but not its schedule, coach or location';
    END IF;
    IF (SELECT r.price_per_lesson FROM class_rate_on(p_class_id, COALESCE(p_effective_from, today_sg())) r)
         IS DISTINCT FROM p_price_per_lesson
       AND NOT has_admin_area(v_tenant, 'pricing', 'edit') THEN
      RAISE EXCEPTION 'your role can change this class''s schedule but not its price';
    END IF;
  END IF;

  IF p_price_per_lesson IS NULL OR p_price_per_lesson < 0 THEN
    RAISE EXCEPTION 'price per lesson must be zero or more';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM coaches c WHERE c.id = p_coach_id AND c.tenant_id = v_tenant
  ) THEN
    RAISE EXCEPTION 'that coach does not belong to this business';
  END IF;

  IF p_coach_id IS DISTINCT FROM (SELECT c.coach_id FROM classes c WHERE c.id = p_class_id)
     AND EXISTS (
       SELECT 1 FROM class_shadow_coaches s
        WHERE s.class_id = p_class_id
          AND s.coach_id = p_coach_id
          AND s.effective_to IS NULL)
  THEN
    RAISE EXCEPTION
      'that coach is currently shadowing this class — end their shadow '
      'assignment first, then hand the class over. Their past shadow pay is '
      'kept either way.';
  END IF;

  IF v_from > today_sg() THEN
    RAISE EXCEPTION 'terms cannot start in the future (got %)', v_from;
  END IF;

  SELECT to_jsonb(c) INTO v_old FROM classes c WHERE c.id = p_class_id;

  UPDATE classes
     SET title            = p_title,
         day_of_week      = p_day_of_week,
         start_time       = p_start_time,
         end_time         = p_end_time,
         location_id      = COALESCE(p_location_id, location_id),
         coach_id         = p_coach_id,
         updated_at       = NOW()  -- clock: stamp
   WHERE id = p_class_id;

  SELECT r.price_per_lesson, r.paid_coach_id
    INTO v_cur
    FROM class_rate_on(p_class_id, v_from) r;

  IF v_cur.price_per_lesson IS NOT DISTINCT FROM p_price_per_lesson
     AND v_cur.paid_coach_id IS NOT DISTINCT FROM p_coach_id THEN
    RETURN;
  END IF;

  v_month := to_char(v_from, 'YYYY-MM');

  IF EXISTS (
    SELECT 1 FROM billing_periods bp
     WHERE bp.tenant_id = v_tenant AND bp.billing_month >= v_month
  ) THEN
    RAISE EXCEPTION
      'cannot change terms from % — % or a later month has already been '
      'invoiced and sealed. Issue a credit note instead.', v_from, v_month;
  END IF;

  IF EXISTS (
    SELECT 1 FROM coach_payouts cp
     WHERE cp.tenant_id = v_tenant AND cp.status = 'paid'
       AND cp.period_month >= v_month
  ) THEN
    RAISE EXCEPTION
      'cannot change terms from % — a coach payout for % or later has already '
      'been paid. The correction will surface as an adjustment instead.',
      v_from, v_month;
  END IF;

  IF p_correct_in_place THEN
    SELECT MAX(r.effective_from) INTO v_row_from
      FROM class_rates r
     WHERE r.class_id = p_class_id AND r.effective_from <= v_from;
    v_row_month := to_char(v_row_from, 'YYYY-MM');
    v_since := CASE WHEN v_row_from = DATE '2000-01-01' THEN 'the class was created'
                    ELSE sg_date_label(v_row_from, 'DD Mon YYYY') END;

    IF v_row_from IS NOT NULL AND EXISTS (
      SELECT 1 FROM billing_periods bp
       WHERE bp.tenant_id = v_tenant AND bp.billing_month >= v_row_month
    ) THEN
      RAISE EXCEPTION
        'cannot fix this as a mistake — the current price and coach have applied since %, '
        'and a month since then has already been invoiced and sealed. Choose '
        '"A change from today" instead, so billed months keep their price.',
        v_since;
    END IF;

    IF v_row_from IS NOT NULL AND EXISTS (
      SELECT 1 FROM coach_payouts cp
       WHERE cp.tenant_id = v_tenant AND cp.status = 'paid'
         AND cp.period_month >= v_row_month
    ) THEN
      RAISE EXCEPTION
        'cannot fix this as a mistake — the current terms have applied since %, '
        'and a coach payout since then has already been paid. Choose '
        '"A change from today" instead, so paid months keep their terms.',
        v_since;
    END IF;
  END IF;

  IF p_correct_in_place THEN
    UPDATE class_rates r
       SET price_per_lesson = p_price_per_lesson,
           paid_coach_id    = p_coach_id
     WHERE r.class_id = p_class_id
       AND r.effective_from = v_row_from;
  ELSE
    INSERT INTO class_rates (class_id, price_per_lesson, paid_coach_id, effective_from)
    VALUES (p_class_id, p_price_per_lesson, p_coach_id, v_from)
    ON CONFLICT (class_id, effective_from)
    DO UPDATE SET price_per_lesson = EXCLUDED.price_per_lesson,
                  paid_coach_id    = EXCLUDED.paid_coach_id;
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value, tenant_id)
  VALUES (
    v_actor,
    CASE WHEN p_correct_in_place THEN 'class_terms_corrected'
         ELSE 'class_terms_changed' END,
    'Class',
    p_class_id,
    v_old,
    jsonb_build_object(
      'effective_from',   v_from,
      'price_per_lesson', p_price_per_lesson,
      'paid_coach_id',    p_coach_id,
      'class',            (SELECT to_jsonb(c) FROM classes c WHERE c.id = p_class_id)
    ),
    v_tenant
  );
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
      a.entity_id,
      CASE WHEN sees_price OR a.entity_type<>'Class' OR jsonb_typeof(a.old_value) IS DISTINCT FROM 'object' THEN a.old_value
        ELSE (a.old_value-'price_per_lesson')#-'{class,price_per_lesson}' END AS old_value,
      CASE WHEN sees_price OR a.entity_type<>'Class' OR jsonb_typeof(a.new_value) IS DISTINCT FROM 'object' THEN a.new_value
        ELSE (a.new_value-'price_per_lesson')#-'{class,price_per_lesson}' END AS new_value
    FROM public.audit_log a LEFT JOIN public.profiles p ON p.id=a.actor_id
    WHERE a.tenant_id=business AND (p_entity='All' OR a.entity_type=p_entity)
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
  ), expanded AS (
    SELECT d.*,
      (CASE WHEN before_row IS NOT NULL AND after_row IS NOT NULL THEN 'Changed'
        WHEN before_row IS NOT NULL THEN 'Removed' WHEN after_row IS NOT NULL THEN 'Created'
        ELSE '—' END)||' '||entity_type AS what_label,
      diff.first_field,diff.options,diff.details
    FROM described d CROSS JOIN LATERAL (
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
        'what',jsonb_build_array(jsonb_build_array(what_label,what_label)),
        'change',coalesce(options,jsonb_build_array(jsonb_build_array(action,action))))) AS item
    FROM expanded
    WHERE term='' OR strpos(lower(actor_label),term)>0 OR strpos(lower(what_label),term)>0
      OR strpos(day_label,term)>0 OR strpos(lower(action),term)>0 OR strpos(lower(details),term)>0
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped))
  INTO result FROM projected;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.disable_coach(p_coach_id uuid, p_replacement_coach_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_coach       coaches%ROWTYPE;
  v_owner       UUID;
  v_class       RECORD;
  v_price       NUMERIC;
  v_class_names TEXT;
  v_reassigned  UUID[] := '{}';
BEGIN
  SELECT * INTO v_coach FROM coaches WHERE id = p_coach_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such coach';
  END IF;

  IF NOT has_admin_area(v_coach.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'not permitted to manage coaches for this business';
  END IF;

  IF v_coach.disabled_at IS NOT NULL THEN
    RETURN;
  END IF;

  SELECT t.owner_profile_id INTO v_owner
    FROM tenants t WHERE t.id = v_coach.tenant_id;
  IF v_coach.profile_id IS NOT DISTINCT FROM v_owner AND NOT EXISTS (
    SELECT 1 FROM coaches c
     WHERE c.tenant_id = v_coach.tenant_id
       AND c.id <> p_coach_id
       AND c.disabled_at IS NULL
  ) THEN
    RAISE EXCEPTION
      'this is the owner''s coach account and the business''s only active '
      'coach — hire another coach before disabling it';
  END IF;

  IF p_replacement_coach_id IS NOT NULL THEN
    IF p_replacement_coach_id = p_coach_id THEN
      RAISE EXCEPTION 'a coach cannot be their own replacement';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM coaches c
       WHERE c.id = p_replacement_coach_id
         AND c.tenant_id = v_coach.tenant_id
         AND c.disabled_at IS NULL
    ) THEN
      RAISE EXCEPTION
        'the replacement must be an active coach of this business';
    END IF;
  END IF;

  SELECT string_agg(c.title, ', ' ORDER BY c.title) INTO v_class_names
    FROM classes c
   WHERE c.coach_id = p_coach_id AND c.is_active;
  IF v_class_names IS NOT NULL AND p_replacement_coach_id IS NULL THEN
    RAISE EXCEPTION
      'this coach still teaches: %. Choose a replacement coach — the classes '
      'are handed over and the coach disabled in one step.', v_class_names;
  END IF;

  FOR v_class IN
    SELECT c.* FROM classes c
     WHERE c.coach_id = p_coach_id AND c.is_active
     ORDER BY c.title
  LOOP
    SELECT r.price_per_lesson INTO v_price
      FROM class_rate_on(v_class.id, today_sg()) r;
    PERFORM set_class_terms(
      v_class.id,
      v_class.title,
      v_class.day_of_week,
      v_class.start_time,
      v_class.end_time,
      NULL,
      CASE WHEN has_admin_area(v_coach.tenant_id, 'pricing', 'view')
        THEN COALESCE(v_price, v_class.price_per_lesson) END,
      p_replacement_coach_id,
      NULL,
      FALSE,
      NULL,
      v_class.location_id
    );
    v_reassigned := v_reassigned || v_class.id;
  END LOOP;

  UPDATE class_shadow_coaches
     SET effective_to = GREATEST(effective_from, today_sg()),
         ended_by     = auth.uid(),
         ended_at     = NOW() -- clock: stamp
   WHERE coach_id = p_coach_id AND effective_to IS NULL;

  DELETE FROM session_coaches sc
   USING lesson_sessions ls
   WHERE ls.id = sc.lesson_session_id
     AND sc.coach_id = p_coach_id
     AND ls.session_date > today_sg();

  UPDATE coaches SET disabled_at = NOW() WHERE id = p_coach_id; -- clock: stamp

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (auth.uid(), 'coach_disabled', 'Coach', p_coach_id,
          jsonb_build_object('disabled_at', NULL),
          jsonb_build_object(
            'disabled_at',           NOW(), -- clock: stamp
            'replacement_coach_id',  p_replacement_coach_id,
            'classes_reassigned',    to_jsonb(v_reassigned)));
END;
$function$;
