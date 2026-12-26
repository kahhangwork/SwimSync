CREATE OR REPLACE FUNCTION private.calculate_funding(p_school uuid, p_students uuid[], p_ask jsonb, p_only uuid)
 RETURNS TABLE(asked integer, mark uuid, session uuid, student uuid, lesson_date date, held uuid, paid uuid, rate numeric, reason text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  remaining jsonb := '{}';
  m record;
  pack record;
  available numeric;
BEGIN
  FOR m IN
    WITH eligible AS MATERIALIZED (
      SELECT e.mark, e.session, e.student, e.parent, e.lesson_date, e.starts_at, e.category, e.missed, e.exemption, e.held, e.amount
        FROM private.eligible_marks(p_school, p_students, p_only) e WHERE NOT e.review_family
    ), freed AS (
      SELECT e.held, sum(e.amount) AS amount FROM eligible e WHERE e.held IS NOT NULL GROUP BY e.held
    ), queue AS (
      SELECT e.*, NULL::integer AS n FROM eligible e
      UNION ALL
      SELECT NULL, NULL, q.student_id, ps.parent_id, (q.starts_at AT TIME ZONE 'Asia/Singapore')::date,
             q.starts_at, q.category_id, q.missed, NULL, NULL, NULL, q.n
        FROM jsonb_to_recordset(p_ask) AS q(n integer, student_id uuid, starts_at timestamptz, category_id uuid, missed boolean)
        JOIN students s ON s.id = q.student_id AND s.tenant_id = p_school
        JOIN parent_students ps ON ps.student_id = s.id
       WHERE q.student_id = ANY(p_students)
    )
    SELECT x.*, candidates.list
      FROM queue x
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('id', p.id, 'value', p.value_remaining + COALESCE(f.amount,0),
                   'rate', p.rate_per_lesson, 'dated', validity.end_date IS NOT NULL)
                   ORDER BY p.student_id IS NULL, validity.end_date, p.confirmed_at, p.id) AS list
          FROM parent_packages p LEFT JOIN freed f ON f.held = p.id
          CROSS JOIN LATERAL (
            SELECT CASE WHEN NOT (CASE WHEN x.missed THEN private.package_undated_at(p.id,p.no_expiry,x.starts_at) ELSE p.no_expiry END)
              THEN COALESCE(p.expires_on, package_effective_end(COALESCE(p.carried_over_start,p.start_date),
                p.validity_weeks,p.holiday_extension_days,p.cancel_extension_days,p.manual_extension_days))
            END AS end_date OFFSET 0
          ) validity
         WHERE p.tenant_id = p_school AND p.parent_id = x.parent AND p.status = 'active'
           AND (p.student_id IS NULL OR p.student_id = x.student)
           AND (p.category_id IS NULL OR p.category_id = x.category)
           AND p.start_date <= x.lesson_date AND (validity.end_date IS NULL OR validity.end_date >= x.lesson_date
                OR (NOT x.missed AND EXISTS (
                  SELECT 1 FROM package_applications prior
                   WHERE prior.parent_package_id = p.id AND prior.lesson_session_id = x.session
                     AND prior.student_id = x.student
                     AND (private.package_undated_at(p.id, p.no_expiry, x.starts_at)
                          OR private.package_undated_at(p.id, p.no_expiry, prior.applied_at)))))
      ) candidates ON x.exemption IS NULL
     ORDER BY x.starts_at, x.missed, x.student, x.session, x.n
  LOOP
    asked := m.n;
    mark := m.mark;
    session := m.session;
    student := m.student;
    lesson_date := m.lesson_date;
    held := m.held;
    paid := NULL;
    rate := NULL;
    reason := COALESCE(m.exemption, CASE WHEN m.missed THEN 'charged_adhoc' END);
    IF m.exemption IS NULL THEN
      FOR pack IN SELECT * FROM jsonb_to_recordset(m.list) AS p(id uuid, value numeric, rate numeric, dated boolean)
      LOOP
        available := COALESCE((remaining ->> pack.id::text)::numeric, pack.value);
        CONTINUE WHEN available < pack.rate;
        IF m.missed AND pack.dated THEN
          reason := 'dated_package';
        ELSE
          paid := pack.id;
          rate := pack.rate;
          IF m.missed THEN reason := 'charged_package'; END IF;
          IF asked IS NULL OR NOT m.missed THEN
            remaining := jsonb_set(remaining, ARRAY[pack.id::text], to_jsonb(available - rate));
          END IF;
        END IF;
        EXIT;
      END LOOP;
    END IF;
    RETURN NEXT;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.missed_lesson_costs(p_student uuid, p_classes uuid[], p_dates date[])
 RETURNS TABLE(class_id uuid, session_date date, cost text, deadline timestamp with time zone, notice_hours integer, told_in_time boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid;
  v_family uuid[];
  v_closed text[];
BEGIN
  SELECT s.tenant_id INTO v_tenant FROM students s WHERE s.id = p_student;
  IF auth.uid() IS NULL OR (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'view')
       OR (parent_owns_student(p_student) AND NOT tenant_suspended(v_tenant))) IS NOT TRUE THEN
    RAISE EXCEPTION 'you cannot see this child''s lessons' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_family := ARRAY(SELECT sib.student_id FROM parent_students mine JOIN parent_students sib ON sib.parent_id = mine.parent_id WHERE mine.student_id = p_student);
  IF private.use_open_lessons() THEN
    IF cardinality(p_classes) IS DISTINCT FROM cardinality(p_dates) OR cardinality(p_dates)>500 OR
       EXISTS (SELECT 1 FROM unnest(p_classes,p_dates) u(c,d) WHERE c IS NULL OR d IS NULL GROUP BY c,d) OR
       EXISTS (SELECT 1 FROM unnest(p_classes,p_dates) u(c,d) GROUP BY c,d HAVING count(*)>1) THEN
      RAISE EXCEPTION 'Choose up to 500 distinct lessons.' USING ERRCODE='22023';
    END IF;
    RETURN QUERY
    WITH lessons AS (
      SELECT row_number() OVER ()::integer AS n, x.c, x.d, x.at, f.reason, f.hours, f.deadline
        FROM (SELECT u.c, u.d, private.lesson_starts_at(u.c, u.d) AS at
                FROM unnest(p_classes, p_dates) AS u(c, d) JOIN classes k ON k.id = u.c AND k.tenant_id = v_tenant LIMIT 500) x
        CROSS JOIN LATERAL private.absence_free_reason(v_tenant, p_student, x.c, x.d, x.at, 'infinity') f
    ), asked AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('n', l.n, 'student_id', p_student, 'starts_at', l.at, 'category_id', k.id,
               'missed',true)), '[]') AS list
        FROM lessons l CROSS JOIN LATERAL (SELECT private.lesson_category(p_student, l.c, l.d) AS id) k
       WHERE l.reason IS NULL OR l.reason = 'notice_in_time'
    )
    SELECT l.c, l.d, CASE WHEN l.reason IS NOT NULL AND l.reason<>'notice_in_time' THEN 'free'
           WHEN w.reason='charged_package' THEN 'package' WHEN w.reason='charged_adhoc' THEN 'adhoc'
           WHEN w.reason='dated_package' THEN 'free' WHEN l.reason='notice_in_time' THEN 'free' ELSE 'unavailable' END,
           CASE WHEN l.reason IS DISTINCT FROM 'setting_off' THEN l.deadline END,
           CASE WHEN l.reason IS DISTINCT FROM 'setting_off' THEN l.hours END,
           (SELECT l.reason IS NOT DISTINCT FROM 'notice_in_time' FROM absence_notices t
             WHERE t.student_id = p_student AND t.class_id = l.c AND t.session_date = l.d AND t.withdrawn_at IS NULL)
      FROM lessons l
      LEFT JOIN private.allocate_open_lessons(v_tenant, v_family, (SELECT asked.list FROM asked)) w ON w.asked = l.n
     ORDER BY l.n;
    RETURN;
  END IF;
  v_closed := ARRAY(SELECT bp.billing_month::text FROM billing_periods bp WHERE bp.tenant_id = v_tenant);

  RETURN QUERY
  WITH lessons AS (
    SELECT row_number() OVER ()::integer AS n, x.c, x.d, x.at, f.reason, f.hours, f.deadline
      FROM (SELECT u.c, u.d, private.lesson_starts_at(u.c, u.d) AS at
              FROM unnest(p_classes, p_dates) AS u(c, d) JOIN classes k ON k.id = u.c AND k.tenant_id = v_tenant LIMIT 500) x
      CROSS JOIN LATERAL private.absence_free_reason(v_tenant, p_student, x.c, x.d, x.at, 'infinity') f
  ), asked AS (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('n', l.n, 'student_id', p_student, 'starts_at', l.at, 'category_id', k.id,
             'packages', private.packages_for_mark(v_tenant, p_student, k.id, l.d, l.at, 'infinity', true))), '[]') AS list
      FROM lessons l CROSS JOIN LATERAL (SELECT private.lesson_category(p_student, l.c, l.d) AS id) k
     WHERE l.reason IS NULL OR l.reason = 'notice_in_time'
  )
  SELECT l.c, l.d, CASE w.reason WHEN 'charged_package' THEN 'package' WHEN 'charged_adhoc' THEN 'adhoc' ELSE 'free' END,
         CASE WHEN l.reason IS DISTINCT FROM 'setting_off' THEN l.deadline END,
         CASE WHEN l.reason IS DISTINCT FROM 'setting_off' THEN l.hours END,
         (SELECT l.reason IS NOT DISTINCT FROM 'notice_in_time' FROM absence_notices t
           WHERE t.student_id = p_student AND t.class_id = l.c AND t.session_date = l.d AND t.withdrawn_at IS NULL)
    FROM lessons l
    LEFT JOIN private.work_out_lessons(v_tenant, v_family, '{}', v_closed, (SELECT asked.list FROM asked)) w ON w.asked = l.n
   ORDER BY l.n;
END;
$function$;

CREATE OR REPLACE FUNCTION private.perform_lesson_change(p_school uuid, p_action text, p_args jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  pack uuid := (p_args->>'package')::uuid;
  student uuid := (p_args->>'student')::uuid;
  product uuid := (p_args->>'product')::uuid;
  family uuid := (p_args->>'parent')::uuid;
  lesson uuid := (p_args->>'session')::uuid;
  start_day date := (p_args->>'start')::date;
  target_day date := (p_args->>'date')::date;
  reason text := p_args->>'reason';
  mark attendance%ROWTYPE;
  affected uuid[];
BEGIN
  CASE p_action
    WHEN 'waive','reverse' THEN
      IF p_action='reverse' AND (p_args->>'waiver') IS NULL THEN RAISE EXCEPTION 'Reload the waiver.'; END IF;
      PERFORM private.change_lesson_waiver(p_school,lesson,student,reason,
                CASE WHEN p_action='reverse' THEN (p_args->>'waiver')::uuid END);
    WHEN 'void' THEN
      IF mark_day_holiday(p_school,target_day)=0 THEN RAISE EXCEPTION 'No lessons to void.'; END IF;
    WHEN 'restore' THEN
      PERFORM restore_day_holiday(p_school,target_day);
    WHEN 'extend' THEN
      IF (p_args->>'end')::date IS NULL OR (p_args->>'end')::date <= (p_args->>'seen_end')::date THEN
        RAISE EXCEPTION 'Choose a later expiry date.';
      END IF;
      PERFORM extend_package_to(pack,(p_args->>'seen_end')::date,(p_args->>'end')::date,reason);
    WHEN 'sale' THEN
      IF start_day IS NULL THEN RAISE EXCEPTION 'Choose a start date.'; END IF;
      INSERT INTO parent_packages(tenant_id,parent_id,product_id,student_id,status,start_date)
        VALUES(p_school,family,product,student,'active',start_day) RETURNING id INTO pack;
    WHEN 'carry' THEN
      pack:=record_carried_over_package(family,product,start_day,(p_args->>'remaining')::integer,student);
    WHEN 'activate' THEN
      IF start_day IS NULL THEN RAISE EXCEPTION 'Choose a start date.'; END IF;
      UPDATE parent_packages SET status='active',start_date=start_day WHERE id=pack AND tenant_id=p_school AND status='pending';
      IF NOT FOUND THEN RAISE EXCEPTION 'This request is no longer pending. Reload packages.'; END IF;
    WHEN 'reassign' THEN
      PERFORM reassign_package_child(pack,student);
    WHEN 'correct' THEN
      IF coalesce(reason,'') !~ '[^[:space:]]' OR coalesce(p_args->>'status','') NOT IN
           ('present','absent','trial_free','trial_paid','cancelled_rain','cancelled_coach','holiday') THEN
        RAISE EXCEPTION 'Choose a mark and explain the correction.';
      END IF;
      IF p_args->>'status' IN ('trial_paid','trial_free') AND NOT EXISTS (
        SELECT 1 FROM trial_bookings b JOIN lesson_sessions ls ON ls.class_id=b.class_id AND ls.session_date=b.session_date
          WHERE b.tenant_id=p_school AND b.student_id=student AND ls.id=lesson AND b.cancelled_at IS NULL
      ) THEN
        RAISE EXCEPTION 'Check the trial booking before correcting the lesson.' USING ERRCODE='TR003';
      END IF;
      UPDATE attendance a SET status=(p_args->>'status')::attendance_status,
             last_edited_by=auth.uid(),last_edited_at=app_now(),edit_reason='Holiday correction'
        FROM lesson_sessions ls JOIN classes c ON c.id=ls.class_id
       WHERE a.lesson_session_id=ls.id AND c.tenant_id=p_school AND ls.id=lesson AND a.student_id=student
         AND ((a.status='holiday')<>(p_args->>'status'='holiday'));
      IF NOT FOUND THEN RAISE EXCEPTION 'Reload the original lesson.'; END IF;
    WHEN 'reconcile' THEN
      SELECT array_agg(ps.student_id) INTO affected FROM parent_students ps JOIN parent_packages pp ON pp.parent_id=ps.parent_id
        WHERE pp.id=pack AND pp.tenant_id=p_school AND pp.status='active';
      PERFORM private.redistribute_open_lessons(p_school,affected);
    WHEN 'confirm_family' THEN
      IF coalesce(reason,'') !~ '[^[:space:]]' THEN RAISE EXCEPTION 'Explain how you checked this family.'; END IF;
      SELECT a.* INTO mark FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
       JOIN classes c ON c.id=ls.class_id AND c.tenant_id=p_school
       JOIN parent_students ps ON ps.student_id=a.student_id AND ps.parent_id=family
       WHERE a.student_id=student AND a.lesson_session_id=lesson FOR UPDATE OF a;
      IF mark.id IS NULL OR NOT EXISTS (SELECT 1 FROM private.open_lesson_marks(p_school,ARRAY[student]) e
              WHERE e.mark=mark.id AND e.review_family)
        OR EXISTS (SELECT 1 FROM private.mark_facts f WHERE f.attendance_id=mark.id AND f.parent_id<>family)
        OR EXISTS (SELECT 1 FROM package_applications pa JOIN parent_packages pp ON pp.id=pa.parent_package_id
                    WHERE pa.student_id=student AND pa.lesson_session_id=lesson AND pp.parent_id<>family) THEN
        RAISE EXCEPTION 'Original payment records do not match this family. Review individually.';
      END IF;
      PERFORM private.save_old_mark_facts(mark.id,mark.status);
      UPDATE private.mark_facts SET marked_unclaimed=true,parent_id=family WHERE attendance_id=mark.id;
      PERFORM private.redistribute_open_lessons(p_school,ARRAY[student]);
    ELSE RAISE EXCEPTION 'Unknown billing action.';
  END CASE;
  RETURN CASE WHEN p_action IN ('sale','carry','activate','extend','reconcile','reassign') THEN pack END;
END;
$function$;

CREATE FUNCTION public.family_lesson_estimates(p_school uuid,p_lessons jsonb)
RETURNS TABLE(student_id uuid,class_id uuid,day date,credit_id uuid,price numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO public AS $$
DECLARE
  family uuid:=current_parent_id();
  children uuid[];
  requests jsonb;
BEGIN
  IF NOT private.use_open_lessons() OR family IS NULL OR tenant_suspended(p_school) IS NOT FALSE
    OR NOT EXISTS (SELECT 1 FROM parent_tenants pt WHERE pt.tenant_id=p_school AND pt.parent_id=family AND pt.is_active) THEN
    RAISE insufficient_privilege;
  END IF;
  IF jsonb_typeof(p_lessons) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lessons)>500 THEN
    RAISE invalid_parameter_value;
  END IF;
  SELECT array_agg(ps.student_id) INTO children FROM parent_students ps WHERE ps.parent_id=family;
  WITH requested AS (
    SELECT DISTINCT q.student,q.class,q.day
      FROM jsonb_to_recordset(p_lessons) q(student uuid,class uuid,day date)
  ), valid AS (
    SELECT q.*,private.lesson_starts_at(q.class,q.day) AS starts_at,
      private.lesson_category(q.student,q.class,q.day) AS category,
      CASE WHEN e.id IS NULL THEN m.home_class_id ELSE q.class END AS source
    FROM requested q JOIN students s ON s.id=q.student AND s.tenant_id=p_school AND s.id=ANY(children)
      JOIN classes c ON c.id=q.class AND c.tenant_id=p_school
      LEFT JOIN student_class_enrolments e ON e.student_id=q.student AND e.class_id=q.class AND e.is_active
           AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date<=q.day
      LEFT JOIN makeup_bookings m ON m.student_id=q.student AND m.class_id=q.class AND m.session_date=q.day
           AND m.cancelled_at IS NULL AND m.tenant_id=p_school
     WHERE (e.id IS NOT NULL OR m.home_class_id IS NOT NULL) AND q.day IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM student_settlements st WHERE st.tenant_id=p_school AND st.student_id=q.student
                         AND st.reversed_at IS NULL AND st.settled_through>=q.day)
       AND NOT EXISTS (SELECT 1 FROM lesson_sessions ls LEFT JOIN attendance a ON a.lesson_session_id=ls.id AND a.student_id=q.student
               WHERE ls.class_id=q.class AND ls.session_date=q.day AND (ls.cancelled_at IS NOT NULL OR a.id IS NOT NULL))
  ), ordered AS (
    SELECT v.*,row_number() OVER (ORDER BY v.starts_at,v.student,v.class) AS n FROM valid v
  )
  SELECT jsonb_agg(jsonb_build_object('n',v.n,'student_id',v.student,'class_id',v.class,'day',v.day,'starts_at',v.starts_at,
     'category_id',v.category,'missed',false,'price',nullif(r.price_per_lesson,0))) INTO requests
    FROM ordered v LEFT JOIN LATERAL class_rate_on(v.source,v.day) r ON true;
  IF coalesce(jsonb_array_length(requests),0)<>jsonb_array_length(p_lessons) THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY SELECT x.student_id,x.class_id,x.day,f.paid,x.price
    FROM jsonb_to_recordset(requests) x(n integer,student_id uuid,class_id uuid,day date,price numeric)
    JOIN private.allocate_open_lessons(p_school,children,requests) f ON f.asked=x.n
    ORDER BY x.n;
END;
$$;

CREATE FUNCTION public.my_lesson_funding(p_student uuid,p_session uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO public AS $$
DECLARE
  answer text;
BEGIN
  IF NOT private.use_open_lessons() OR parent_owns_student(p_student) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  SELECT l.disposition INTO answer FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
    JOIN classes c ON c.id=ls.class_id AND NOT tenant_suspended(c.tenant_id)
    JOIN parent_students ps ON ps.student_id=a.student_id AND ps.parent_id=current_parent_id()
    JOIN parent_tenants pt ON pt.parent_id=ps.parent_id AND pt.tenant_id=c.tenant_id
    LEFT JOIN private.mark_facts f ON f.attendance_id=a.id
    CROSS JOIN LATERAL private.lesson_charges(c.tenant_id,ARRAY[a.id],NULL,NULL) l
   WHERE a.student_id=p_student AND a.lesson_session_id=p_session AND l.parent_id=ps.parent_id
     AND (f.parent_id=ps.parent_id OR (f.parent_id IS NULL AND (
       EXISTS (SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id=p_session AND pa.student_id=p_student)
       OR EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id=p_session AND ii.student_id=p_student))))
     AND NOT EXISTS (SELECT 1 FROM package_applications pa JOIN parent_packages pp ON pp.id=pa.parent_package_id
          WHERE pa.lesson_session_id=p_session AND pa.student_id=p_student
            AND (pp.parent_id<>ps.parent_id OR pp.tenant_id<>c.tenant_id))
     AND NOT EXISTS (SELECT 1 FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id
          WHERE ii.lesson_session_id=p_session AND ii.student_id=p_student
            AND (i.parent_id<>ps.parent_id OR i.tenant_id<>c.tenant_id));
  IF answer IS NULL OR answer='unresolved' THEN RAISE insufficient_privilege; END IF;
  RETURN answer;
END;
$$;

CREATE FUNCTION public.lesson_review_history(p_school uuid,p_session uuid)
RETURNS TABLE(student_id uuid,operation text,reason text,recorded_at timestamptz,actor uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO public AS $$
BEGIN
  IF NOT private.use_open_lessons() OR (has_admin_area(p_school,'billing','edit') AND has_admin_area(p_school,'packages','edit')
     AND NOT tenant_suspended(p_school)) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY
    SELECT w.student_id,'waive',w.reason,w.granted_at,w.granted_by FROM private.lesson_waivers w
      WHERE w.tenant_id=p_school AND w.lesson_session_id=p_session
    UNION ALL SELECT w.student_id,'reverse',w.reversal_reason,w.reversed_at,w.reversed_by FROM private.lesson_waivers w
      WHERE w.tenant_id=p_school AND w.lesson_session_id=p_session AND w.reversed_at IS NOT NULL
    UNION ALL SELECT r.student,r.action,r.reason,r.recorded_at,r.actor FROM private.review_reasons r
      WHERE r.school=p_school AND r.lesson=p_session ORDER BY 4 DESC,1,2;
END;
$$;

CREATE TABLE private.holiday_year_reviews(
  school uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
  school_year integer NOT NULL,
  confirmed_by uuid NOT NULL,
  confirmed_at timestamptz NOT NULL,
  PRIMARY KEY(school,school_year)
);
CREATE TABLE private.individual_payment_choices(
  school uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
  student uuid NOT NULL,
  category uuid,
  held uuid NOT NULL REFERENCES parent_packages ON DELETE CASCADE,
  chosen_by uuid NOT NULL,
  chosen_at timestamptz NOT NULL,
  UNIQUE NULLS NOT DISTINCT(school,student,category,held)
);
ALTER TABLE private.holiday_year_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.individual_payment_choices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.holiday_year_reviews,private.individual_payment_choices FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.holiday_review_year(p_school uuid)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO public AS $$
DECLARE
  yr integer:=extract(year FROM app_today());
BEGIN
  IF NOT private.use_open_lessons() OR has_admin_area(p_school,'operations','edit') IS NOT TRUE
     OR tenant_suspended(p_school) IS NOT FALSE THEN RAISE insufficient_privilege; END IF;
  IF EXISTS (SELECT 1 FROM private.holiday_year_reviews WHERE school=p_school AND school_year=yr) THEN RETURN NULL; END IF;
  RETURN yr;
END;
$$;

CREATE FUNCTION public.confirm_holiday_year(p_school uuid,p_year integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $$
BEGIN
  PERFORM holiday_review_year(p_school);
  IF p_year IS DISTINCT FROM extract(year FROM app_today())::integer THEN RAISE invalid_parameter_value; END IF;
  INSERT INTO private.holiday_year_reviews VALUES(p_school,p_year,auth.uid(),app_now()) ON CONFLICT DO NOTHING;
END;
$$;

CREATE FUNCTION public.school_coverage_gaps(p_school uuid)
RETURNS TABLE(parent_id uuid,family text,student_id uuid,child text,class_id uuid,title text,category_id uuid,
 next_day date,held uuid,expired boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO public AS $$
BEGIN
  IF NOT private.use_open_lessons() OR has_admin_area(p_school,'packages','edit') IS NOT TRUE
     OR tenant_suspended(p_school) IS NOT FALSE THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY
  WITH enrolled AS (
    SELECT s.id AS learner,s.full_name AS name,c.id AS grp,c.title,c.category_id,c.day_of_week,c.start_time,
           ps.parent_id AS payer,greatest(app_today(),(e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date) AS first_day
      FROM students s JOIN student_class_enrolments e ON e.student_id=s.id AND e.is_active
      JOIN classes c ON c.id=e.class_id AND c.is_active AND c.tenant_id=p_school
      JOIN parent_students ps ON ps.student_id=s.id
      JOIN parent_tenants pt ON pt.parent_id=ps.parent_id AND pt.tenant_id=p_school AND pt.is_active
     WHERE s.tenant_id=p_school AND s.is_active
  ), upcoming AS (
    SELECT e.*,n.day FROM enrolled e CROSS JOIN LATERAL (
      SELECT dates.day FROM (
        SELECT e.first_day+i AS day FROM generate_series(0,90) i
          WHERE lower(to_char(e.first_day+i,'FMDay'))=e.day_of_week::text
        UNION SELECT ls.session_date FROM lesson_sessions ls WHERE ls.class_id=e.grp AND ls.session_date>=e.first_day
      ) dates
      LEFT JOIN lesson_sessions ls ON ls.class_id=e.grp AND ls.session_date=dates.day
      WHERE ls.cancelled_at IS NULL AND (dates.day+coalesce(ls.start_time,e.start_time)) AT TIME ZONE 'Asia/Singapore'>app_now()
        AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.student_id=e.learner AND a.lesson_session_id=ls.id)
        AND (ls.id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM tenant_public_holidays h WHERE h.tenant_id=p_school AND h.holiday_date=dates.day))
      ORDER BY dates.day LIMIT 1
    ) n
  ), first_lessons AS (
    SELECT DISTINCT ON (u.learner,u.category_id) u.* FROM upcoming u ORDER BY u.learner,u.category_id,u.day,u.start_time,u.grp
  )
  SELECT u.payer,pr.full_name,u.learner,u.name,u.grp,u.title,u.category_id,u.day,last_pack.id,last_pack.expired
    FROM first_lessons u JOIN parents p ON p.id=u.payer JOIN profiles pr ON pr.id=p.profile_id
    CROSS JOIN LATERAL (
      SELECT pp.id,coalesce(pp.expires_on<u.day,false) AS expired
      FROM parent_packages pp
      WHERE pp.tenant_id=p_school AND pp.parent_id=u.payer AND pp.status='active'
        AND (pp.student_id IS NULL OR pp.student_id=u.learner) AND (pp.category_id IS NULL OR pp.category_id=u.category_id)
        AND pp.start_date<=u.day
      ORDER BY (pp.value_remaining>=pp.rate_per_lesson AND (pp.no_expiry OR pp.expires_on>=u.day)) DESC NULLS LAST,
               pp.confirmed_at DESC,pp.id DESC LIMIT 1
    ) last_pack
    JOIN parent_packages chosen ON chosen.id=last_pack.id
   WHERE (last_pack.expired OR chosen.value_remaining<chosen.rate_per_lesson)
     AND NOT EXISTS (SELECT 1 FROM private.individual_payment_choices a
       WHERE a.school=p_school AND a.held=last_pack.id AND a.student=u.learner AND a.category IS NOT DISTINCT FROM u.category_id)
   ORDER BY u.payer,u.learner,u.grp;
END;
$$;

CREATE FUNCTION public.confirm_individual_payment(p_school uuid,p_student uuid,p_class uuid,p_package uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $$
BEGIN
  IF has_admin_area(p_school,'packages','edit') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM private.lock_absences(p_school);
  INSERT INTO private.individual_payment_choices
    SELECT p_school,g.student_id,g.category_id,p_package,auth.uid(),app_now()
      FROM school_coverage_gaps(p_school) g
     WHERE g.student_id=p_student AND g.class_id=p_class AND g.held=p_package
    ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'Coverage changed. Reload Home.' USING ERRCODE='PV002'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.family_lesson_estimates(uuid,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.family_lesson_estimates(uuid,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.my_lesson_funding(uuid,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.my_lesson_funding(uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.lesson_review_history(uuid,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.lesson_review_history(uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.holiday_review_year(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.holiday_review_year(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.confirm_holiday_year(uuid,integer) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.confirm_holiday_year(uuid,integer) TO authenticated;
REVOKE ALL ON FUNCTION public.school_coverage_gaps(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.school_coverage_gaps(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.confirm_individual_payment(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.confirm_individual_payment(uuid,uuid,uuid,uuid) TO authenticated;
