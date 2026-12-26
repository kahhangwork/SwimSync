BEGIN;
LOCK TABLE private.billing_release IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF private.use_open_lessons() OR EXISTS (SELECT 1 FROM private.billing_review WHERE revision>0) THEN
    RAISE EXCEPTION 'Keep the compatible billing version after activation.';
  END IF;
END;
$$;
DROP FUNCTION public.confirm_individual_payment(uuid,uuid,uuid,uuid);
DROP FUNCTION public.school_coverage_gaps(uuid);
DROP FUNCTION public.confirm_holiday_year(uuid,integer);
DROP FUNCTION public.holiday_review_year(uuid);
DROP FUNCTION public.lesson_review_history(uuid,uuid);
DROP FUNCTION public.my_lesson_funding(uuid,uuid);
DROP FUNCTION public.family_lesson_estimates(uuid,jsonb);
DROP TABLE private.individual_payment_choices,private.holiday_year_reviews;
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
          IF asked IS NULL THEN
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
COMMIT;
