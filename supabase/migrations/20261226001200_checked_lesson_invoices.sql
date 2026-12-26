ALTER TABLE private.mark_facts ADD COLUMN marked_unclaimed boolean NOT NULL DEFAULT false;

CREATE FUNCTION private.claim_lesson_family()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $$
DECLARE
  school uuid;
BEGIN
  IF NOT private.use_open_lessons() THEN RETURN NULL; END IF;
  SELECT tenant_id INTO school FROM students WHERE id=NEW.student_id;
  IF school IS NULL THEN RETURN NULL; END IF;
  PERFORM private.lock_absences(school);
  UPDATE private.mark_facts f SET parent_id=NEW.parent_id
    FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id JOIN classes c ON c.id=ls.class_id
   WHERE f.attendance_id=a.id AND f.marked_unclaimed AND f.parent_id IS NULL
     AND c.tenant_id=school AND a.student_id=NEW.student_id;
  IF FOUND THEN
    PERFORM private.redistribute_open_lessons(school,ARRAY[NEW.student_id]);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.claim_lesson_family() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER claim_lesson_family AFTER INSERT OR UPDATE OF student_id ON parent_students FOR EACH ROW EXECUTE FUNCTION private.claim_lesson_family();

CREATE FUNCTION private.lesson_charges(p_school uuid,p_marks uuid[],p_start date,p_end date)
RETURNS TABLE(id uuid,lesson_session_id uuid,student_id uuid,status attendance_status,parent_id uuid,
              disposition text,session_date date,class_id uuid)
LANGUAGE sql STABLE SET search_path TO public AS $$
  SELECT a.id,ls.id,a.student_id,a.status,ps.parent_id,
         CASE
           WHEN EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id=ls.id AND ii.student_id=a.student_id) THEN 'invoiced'
           WHEN EXISTS (SELECT 1 FROM private.lesson_waivers w WHERE w.tenant_id=p_school AND w.student_id=a.student_id
                         AND w.lesson_session_id=ls.id AND w.reversed_at IS NULL) THEN 'waived'
           WHEN EXISTS (SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id=ls.id AND pa.student_id=a.student_id
                         AND pa.reversed_at IS NULL) THEN 'funded'
           WHEN EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id=p_school AND ss.student_id=a.student_id
                         AND ss.reversed_at IS NULL AND (ss.settled_through>=ls.session_date OR EXISTS (
                           SELECT 1 FROM private.settlement_lessons sl WHERE sl.settlement_id=ss.id AND sl.lesson_session_id=ls.id))) THEN 'settled'
           WHEN EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(ls.session_date,'YYYY-MM')) THEN 'closed'
           WHEN a.status='absent' AND d.attendance_id IS NULL AND private.use_open_lessons() AND EXISTS (
                SELECT 1 FROM private.absence_terms_for(p_school,COALESCE(f.starts_at,
                  (ls.session_date+ls.start_time) AT TIME ZONE 'Asia/Singapore')) t WHERE t.applies) THEN 'unresolved'
           WHEN a.status='absent' AND d.reason='charged_package' THEN 'unresolved'
           WHEN a.status NOT IN ('present','trial_paid') AND NOT (a.status='absent' AND COALESCE(d.reason='charged_adhoc',false)) THEN 'free'
           WHEN s.tenant_id IS DISTINCT FROM p_school THEN 'unresolved'
           WHEN ps.parent_id IS NULL THEN 'unclaimed'
           WHEN private.use_open_lessons() AND EXISTS (
             SELECT 1 FROM private.eligible_marks(p_school,ARRAY[a.student_id],a.id) e WHERE e.review_family) THEN 'unresolved'
           WHEN EXISTS (SELECT 1 FROM invoices i WHERE i.tenant_id=p_school AND i.parent_id=ps.parent_id
                           AND i.billing_month=to_char(ls.session_date,'YYYY-MM')::bpchar) THEN 'reported_late'
           ELSE 'invoice'
         END,
         ls.session_date,c.id
    FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id JOIN classes c ON c.id=ls.class_id
      JOIN students s ON s.id=a.student_id LEFT JOIN parent_students ps ON ps.student_id=a.student_id
      LEFT JOIN absence_decisions d ON d.attendance_id=a.id AND d.tenant_id=p_school
      LEFT JOIN private.mark_facts f ON f.attendance_id=a.id
   WHERE c.tenant_id=p_school AND (p_marks IS NULL OR a.id=ANY(p_marks))
     AND (p_start IS NULL OR ls.session_date>=p_start) AND (p_end IS NULL OR ls.session_date<p_end)
$$;
REVOKE ALL ON FUNCTION private.lesson_charges(uuid,uuid[],date,date) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.billing_lesson_decisions(p_tenant_id uuid,p_attendance_ids uuid[])
RETURNS TABLE(id uuid,lesson_session_id uuid,student_id uuid,status attendance_status,parent_id uuid,disposition text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO public AS $$
DECLARE
  n integer;
BEGIN
  IF p_attendance_ids IS NULL OR cardinality(p_attendance_ids)>500 OR
      (SELECT count(DISTINCT x) FROM unnest(p_attendance_ids) x)<>cardinality(p_attendance_ids) THEN
    RAISE EXCEPTION 'Request a unique batch of up to 500 marks.' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  SELECT l.id,l.lesson_session_id,l.student_id,l.status,l.parent_id,l.disposition
    FROM private.lesson_charges(p_tenant_id,p_attendance_ids,NULL,NULL) l
   WHERE l.disposition<>'unresolved';
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>cardinality(p_attendance_ids) THEN
    RAISE EXCEPTION 'Could not confirm every lesson charge. Refresh and try again.' USING ERRCODE='MK001';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.billing_lesson_decisions(uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_lesson_decisions(uuid,uuid[]) TO service_role;

CREATE FUNCTION private.invoice_lesson_prices(p_school uuid,p_parent uuid,p_month date)
RETURNS TABLE(lesson_session_id uuid,student_id uuid,attendance_status attendance_status,session_date date,
              price_class_id uuid,amount numeric)
LANGUAGE sql STABLE SET search_path TO public AS $$
  SELECT l.lesson_session_id,l.student_id,l.status,l.session_date,
         CASE WHEN tr.rate IS NULL THEN source.id END,COALESCE(tr.rate,r.price_per_lesson)
    FROM private.lesson_charges(p_school,NULL,p_month,(p_month+interval '1 month')::date) l
    LEFT JOIN LATERAL (
      SELECT t.rate FROM trial_bookings b JOIN trial_rates t ON t.category_id=b.category_id AND t.tenant_id=p_school
       WHERE l.status='trial_paid' AND b.tenant_id=p_school AND b.class_id=l.class_id AND b.student_id=l.student_id
         AND b.session_date=l.session_date AND b.cancelled_at IS NULL AND t.effective_from<=l.session_date
       ORDER BY t.effective_from DESC LIMIT 1
    ) tr ON true
    LEFT JOIN makeup_bookings m ON l.status<>'trial_paid' AND m.tenant_id=p_school AND m.class_id=l.class_id
      AND m.student_id=l.student_id AND m.session_date=l.session_date AND m.cancelled_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM student_class_enrolments e WHERE e.student_id=l.student_id AND e.class_id=l.class_id
        AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date<=l.session_date
        AND (e.unenrolled_at IS NULL OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date>=l.session_date))
    CROSS JOIN LATERAL (SELECT COALESCE(m.home_class_id,l.class_id) AS id) source
    LEFT JOIN LATERAL class_rate_on(source.id,l.session_date) r ON true
   WHERE l.parent_id=p_parent AND l.disposition='invoice'
$$;
REVOKE ALL ON FUNCTION private.invoice_lesson_prices(uuid,uuid,date) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.billing_gaps(p_school uuid,p_first date,p_end date)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO public AS $$
  WITH school AS MATERIALIZED (SELECT * FROM classes WHERE tenant_id=p_school),
  dates AS (
    SELECT c.id,d::date AS day FROM school c
      CROSS JOIN generate_series(p_first::timestamp,p_end::timestamp-interval '1 day',interval '1 day') d
     WHERE (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[extract(dow FROM d)::int+1]=c.day_of_week::text
       AND (c.is_active OR d::date<=(c.deactivated_at AT TIME ZONE 'Asia/Singapore')::date)
    UNION
    SELECT ls.class_id,ls.session_date FROM lesson_sessions ls JOIN school c ON c.id=ls.class_id
     WHERE ls.session_date>=p_first AND ls.session_date<p_end
    UNION
    SELECT class_id,session_date FROM trial_bookings WHERE tenant_id=p_school AND cancelled_at IS NULL AND session_date>=p_first AND session_date<p_end
    UNION
    SELECT class_id,session_date FROM makeup_bookings WHERE tenant_id=p_school AND cancelled_at IS NULL AND session_date>=p_first AND session_date<p_end
  ), expected AS (
    SELECT d.id,d.day,e.student_id FROM dates d
      JOIN student_class_enrolments e ON e.class_id=d.id
        AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date<=d.day
        AND (e.unenrolled_at IS NULL OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date>=d.day)
     WHERE NOT EXISTS (SELECT 1 FROM lesson_sessions ls WHERE ls.class_id=d.id AND ls.session_date=d.day AND ls.cancelled_at IS NOT NULL)
    UNION ALL
    SELECT class_id,session_date,student_id FROM trial_bookings WHERE tenant_id=p_school AND cancelled_at IS NULL AND session_date>=p_first AND session_date<p_end
    UNION ALL
    SELECT class_id,session_date,student_id FROM makeup_bookings WHERE tenant_id=p_school AND cancelled_at IS NULL AND session_date>=p_first AND session_date<p_end
  )
  SELECT EXISTS (SELECT 1 FROM expected x
      WHERE NOT EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(x.day,'YYYY-MM'))
        AND NOT EXISTS (SELECT 1 FROM lesson_sessions ls JOIN attendance a ON a.lesson_session_id=ls.id
                         WHERE ls.class_id=x.id AND ls.session_date=x.day AND a.student_id=x.student_id))
$$;
REVOKE ALL ON FUNCTION private.billing_gaps(uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.require_invoice_lines(p_school uuid,p_parent uuid,p_month text,p_items jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $$
DECLARE
  first_day date := (p_month||'-01')::date;
  lines_changed boolean;
  prices_changed boolean;
BEGIN
  IF NOT private.use_open_lessons() THEN RETURN; END IF;
  PERFORM private.lock_absences(p_school);
  IF p_month IS DISTINCT FROM to_char(first_day,'YYYY-MM') OR first_day>=date_trunc('month',app_today()::timestamp)::date
      OR NOT EXISTS (SELECT 1 FROM tenants WHERE id=p_school AND suspended_at IS NULL)
      OR EXISTS (SELECT 1 FROM billing_periods WHERE tenant_id=p_school AND billing_month=p_month)
      OR EXISTS (SELECT 1 FROM invoices WHERE tenant_id=p_school AND parent_id=p_parent AND billing_month=p_month::bpchar)
      OR EXISTS (SELECT 1 FROM private.lesson_charges(p_school,NULL,first_day,(first_day+interval '1 month')::date) l
                  WHERE l.disposition='unresolved' AND (l.parent_id=p_parent OR l.parent_id IS NULL)) THEN
    RAISE EXCEPTION 'This billing month or its lessons changed. Refresh and try again.' USING ERRCODE='MK001';
  END IF;
  PERFORM 1 FROM classes c WHERE c.tenant_id=p_school ORDER BY c.id FOR SHARE;
  IF private.billing_gaps(p_school,least(first_day,markable_floor(p_school)),(first_day+interval '1 month')::date)
     OR EXISTS (SELECT 1 FROM private.lesson_charges(p_school,NULL,NULL,first_day) l
                 WHERE l.disposition IN ('invoice','unclaimed','unresolved')) THEN
    RAISE EXCEPTION 'Check attendance and earlier billing before invoicing.' USING ERRCODE='MK001';
  END IF;
  WITH expected AS MATERIALIZED (
    SELECT * FROM private.invoice_lesson_prices(p_school,p_parent,first_day)
  ), supplied AS (
    SELECT *,count(*) OVER (PARTITION BY student_id,lesson_session_id) AS copies
      FROM jsonb_to_recordset(p_items) x(student_id uuid,lesson_session_id uuid,attendance_status attendance_status,
                                 session_date date,amount numeric,price_class_id uuid)
  )
  SELECT bool_or(e.student_id IS NULL OR s.student_id IS NULL OR s.copies<>1
            OR (e.attendance_status,e.session_date) IS DISTINCT FROM (s.attendance_status,s.session_date)),
         bool_or(e.amount IS NULL OR e.amount<0 OR (e.amount=0 AND e.price_class_id IS NOT NULL)
              OR (e.amount,e.price_class_id) IS DISTINCT FROM (s.amount,s.price_class_id))
    INTO lines_changed,prices_changed
    FROM expected e FULL JOIN supplied s USING(student_id,lesson_session_id);
  IF lines_changed IS NOT FALSE THEN
    RAISE EXCEPTION 'a mark changed after this invoice was worked out' USING ERRCODE='MK001';
  END IF;
  IF prices_changed IS NOT FALSE THEN
    RAISE EXCEPTION 'a class price changed after this invoice was worked out' USING ERRCODE='PR001';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.require_invoice_lines(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.require_invoice_lines(uuid,uuid,text,jsonb) TO service_role;

CREATE FUNCTION public.billing_month_ready(p_tenant_id uuid,p_billing_month text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $$
DECLARE
  first_day date := (p_billing_month||'-01')::date;
  end_day date := (first_day+interval '1 month')::date;
BEGIN
  IF NOT private.use_open_lessons() THEN RETURN false; END IF;
  PERFORM private.lock_absences(p_tenant_id);
  IF first_day IS NULL OR p_billing_month<>to_char(first_day,'YYYY-MM') OR end_day>app_today()
     OR NOT EXISTS (SELECT 1 FROM tenants WHERE id=p_tenant_id AND suspended_at IS NULL) THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM billing_periods WHERE tenant_id=p_tenant_id AND billing_month=p_billing_month) THEN
    RETURN true;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM lesson_sessions ls JOIN classes c ON c.id=ls.class_id JOIN attendance a ON a.lesson_session_id=ls.id
                WHERE c.tenant_id=p_tenant_id AND ls.session_date>=first_day AND ls.session_date<end_day)
     OR private.billing_gaps(p_tenant_id,least(first_day,markable_floor(p_tenant_id)),end_day)
     OR EXISTS (SELECT 1 FROM private.lesson_charges(p_tenant_id,NULL,NULL,end_day) l
                 WHERE l.disposition IN ('invoice','unclaimed','unresolved')) THEN
    RETURN false;
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.billing_month_ready(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_month_ready(uuid,text) TO service_role;

CREATE FUNCTION public.seal_billing_month(p_tenant_id uuid,p_billing_month text)
RETURNS boolean LANGUAGE plpgsql SET search_path TO public AS $$
BEGIN
  IF public.billing_month_ready(p_tenant_id,p_billing_month) IS NOT TRUE THEN RETURN false; END IF;
  INSERT INTO billing_periods(tenant_id,billing_month,invoices_issued,notes)
    SELECT p_tenant_id,p_billing_month,count(*),'All eligible lesson charges were checked.'
      FROM invoices WHERE tenant_id=p_tenant_id AND billing_month=p_billing_month::bpchar
  ON CONFLICT (tenant_id,billing_month) DO NOTHING;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.seal_billing_month(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.seal_billing_month(uuid,text) TO service_role;
CREATE OR REPLACE FUNCTION private.eligible_marks(p_school uuid, p_students uuid[], p_only uuid)
 RETURNS TABLE(mark uuid, session uuid, student uuid, parent uuid, lesson_date date, starts_at timestamp with time zone, category uuid, missed boolean, exemption text, held uuid, amount numeric, review_family boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT a.id, ls.id, a.student_id, ps.parent_id, ls.session_date,
         COALESCE(f.starts_at, d.starts_at, (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore'),
         COALESCE(pp.category_id, CASE WHEN f.step>0 THEN f.category_id END, original.category_id, f.category_id, CASE WHEN f.attendance_id IS NULL
           THEN private.lesson_category(a.student_id, c.id, ls.session_date) ELSE f.category_id END),
         a.status = 'absent',
         CASE WHEN w.id IS NOT NULL THEN 'undone'
              WHEN d.undone_at IS NOT NULL AND NOT EXISTS (
                SELECT 1 FROM private.lesson_waivers prior WHERE prior.tenant_id = p_school
                  AND prior.lesson_session_id = ls.id AND prior.student_id = a.student_id) THEN 'undone'
              WHEN a.status <> 'absent' THEN NULL
              WHEN d.reason IN ('undone','settled_outside') THEN COALESCE(d.kept_reason, (
                SELECT x.reason FROM private.absence_free_reason(p_school, a.student_id, c.id,
                  ls.session_date, d.starts_at, d.first_marked_at) x))
              WHEN d.reason IN ('charged_adhoc','charged_package','dated_package','package_ended') THEN NULL
              ELSE COALESCE(d.reason,'setting_off') END,
         pa.parent_package_id, pa.amount,
         CASE
           WHEN pa.id IS NOT NULL AND (pp.tenant_id <> p_school OR pp.parent_id <> ps.parent_id
                OR (pp.student_id IS NOT NULL AND pp.student_id <> a.student_id)) THEN true
           WHEN f.parent_id IS NOT NULL AND f.parent_id <> ps.parent_id THEN true
           WHEN original.parent_id IS NOT NULL THEN original.parent_id <> ps.parent_id
           WHEN f.marked_unclaimed AND f.parent_id=ps.parent_id THEN false
           ELSE (ps.created_at <= a.marked_at) IS NOT TRUE
         END
  FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id AND c.tenant_id = p_school
    JOIN students s ON s.id = a.student_id AND s.tenant_id = p_school
    JOIN parent_students ps ON ps.student_id = a.student_id
    LEFT JOIN private.mark_facts f ON f.attendance_id = a.id
    LEFT JOIN absence_decisions d ON d.attendance_id = a.id AND d.tenant_id = p_school
    LEFT JOIN private.lesson_waivers w ON w.lesson_session_id = ls.id AND w.student_id = a.student_id
         AND w.tenant_id = p_school AND w.reversed_at IS NULL
    LEFT JOIN package_applications pa ON pa.lesson_session_id = ls.id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
    LEFT JOIN parent_packages pp ON pp.id = pa.parent_package_id
    LEFT JOIN LATERAL (
      SELECT first_pack.parent_id, first_pack.category_id
        FROM package_applications first_draw
        JOIN parent_packages first_pack ON first_pack.id = first_draw.parent_package_id
       WHERE first_draw.lesson_session_id = ls.id AND first_draw.student_id = a.student_id
         AND first_pack.tenant_id = p_school
       ORDER BY first_draw.applied_at, first_draw.id LIMIT 1
    ) original ON true
  WHERE ps.parent_id IN (SELECT family.parent_id FROM parent_students family
                         JOIN students mine ON mine.id = family.student_id AND mine.tenant_id = p_school
                        WHERE family.student_id = ANY(p_students))
    AND a.status IN ('present','trial_paid','absent')
    AND (pa.id IS NULL OR pp.status = 'active')
    AND ((p_only IS NOT NULL AND a.id=p_only) OR (p_only IS NULL
    AND NOT EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id = p_school AND bp.billing_month = to_char(ls.session_date,'YYYY-MM'))
    AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.tenant_id = p_school AND i.parent_id = ps.parent_id
                    AND i.billing_month = to_char(ls.session_date,'YYYY-MM')::bpchar)
    ))
    AND NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = ls.id AND ii.student_id = a.student_id)
    AND NOT EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id = p_school AND ss.student_id = a.student_id
                    AND ss.reversed_at IS NULL AND (ss.settled_through >= ls.session_date OR EXISTS (
                      SELECT 1 FROM private.settlement_lessons sl WHERE sl.settlement_id = ss.id AND sl.lesson_session_id = ls.id)))
$function$;
CREATE OR REPLACE FUNCTION private.settle_open_marks(p_school uuid, p_changed jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  k record;
  d absence_decisions%ROWTYPE;
  w private.lesson_waivers%ROWTYPE;
  free record;
  first_mark timestamptz;
  why text;
  before_charge boolean;
  after_charge boolean;
  students_changed uuid[];
BEGIN
  PERFORM private.lock_absences(p_school);
  WITH marks AS (
    SELECT * FROM jsonb_to_recordset(p_changed) x(student_id uuid,lesson_session_id uuid)
  )
  SELECT array_agg(student_id) INTO students_changed FROM (
    SELECT student_id FROM marks
    UNION
    SELECT ps.student_id FROM marks m
      JOIN package_applications pa ON pa.student_id=m.student_id AND pa.lesson_session_id=m.lesson_session_id AND pa.reversed_at IS NULL
      JOIN parent_packages pp ON pp.id=pa.parent_package_id AND pp.tenant_id=p_school
      JOIN parent_students ps ON ps.parent_id=pp.parent_id
  ) affected;
  FOR k IN
    SELECT x.*, ls.class_id, ls.session_date,
           (ls.session_date+ls.start_time) AT TIME ZONE 'Asia/Singapore' AS scheduled,
           f.starts_at,
           (SELECT pa.parent_package_id FROM package_applications pa WHERE pa.student_id=x.student_id
             AND pa.lesson_session_id=ls.id AND pa.reversed_at IS NULL) AS held,
           (EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(ls.session_date,'YYYY-MM'))
             OR EXISTS (SELECT 1 FROM invoices i JOIN parent_students ps ON ps.parent_id=i.parent_id
                          WHERE i.tenant_id=p_school AND ps.student_id=x.student_id AND i.billing_month=to_char(ls.session_date,'YYYY-MM')::bpchar)) AS closed,
           EXISTS (SELECT 1 FROM package_applications use_now JOIN parent_packages pp ON pp.id=use_now.parent_package_id
                    WHERE use_now.lesson_session_id=ls.id AND use_now.student_id=x.student_id AND use_now.reversed_at IS NULL
                      AND NOT private.package_undated_at(pp.id, pp.no_expiry, (ls.session_date+ls.start_time) AT TIME ZONE 'Asia/Singapore')) AS dated,
           EXISTS (SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id=ls.id AND pa.student_id=x.student_id
                      AND pa.reversed_at IS NULL) AS funded
      FROM jsonb_to_recordset(p_changed) x(attendance_id uuid, lesson_session_id uuid, student_id uuid,
                      old_status attendance_status, new_status attendance_status, edit_reason text)
      JOIN lesson_sessions ls ON ls.id=x.lesson_session_id
      JOIN classes c ON c.id=ls.class_id AND c.tenant_id=p_school
      JOIN students s ON s.id=x.student_id
      LEFT JOIN private.mark_facts f ON f.attendance_id=x.attendance_id
     ORDER BY ls.session_date,ls.start_time,x.student_id,x.lesson_session_id
  LOOP
    SELECT * INTO d FROM absence_decisions WHERE attendance_id=k.attendance_id;
    SELECT * INTO w FROM private.lesson_waivers WHERE tenant_id=p_school AND lesson_session_id=k.lesson_session_id
       AND student_id=k.student_id AND reversed_at IS NULL;
    before_charge := w.id IS NULL AND (k.old_status IN ('present','trial_paid') OR (k.old_status='absent' AND COALESCE(d.charged,false)));
    IF k.starts_at IS NULL AND k.new_status IS NOT NULL
        AND (k.new_status IN ('present','trial_paid','absent') OR k.old_status IN ('present','trial_paid','absent')) THEN
      PERFORM private.save_old_mark_facts(k.attendance_id,CASE WHEN k.new_status IN ('present','trial_paid','absent')
                                                    THEN k.new_status ELSE k.old_status END);
      IF k.old_status IS NULL OR k.old_status NOT IN ('present','trial_paid','absent') THEN
        UPDATE private.mark_facts SET marked_unclaimed=true WHERE attendance_id=k.attendance_id AND parent_id IS NULL;
      END IF;
      IF k.funded THEN
        UPDATE private.mark_facts f SET category_id=pp.category_id,parent_id=pp.parent_id
          FROM package_applications pa JOIN parent_packages pp ON pp.id=pa.parent_package_id
         WHERE pa.lesson_session_id=k.lesson_session_id AND pa.student_id=k.student_id AND pa.reversed_at IS NULL
           AND f.attendance_id=k.attendance_id AND pp.category_id IS NOT NULL;
      END IF;
    END IF;
    IF k.funded AND k.new_status='absent' AND k.old_status IS DISTINCT FROM 'absent'
       AND EXISTS (SELECT 1 FROM parent_packages pp WHERE pp.id=k.held AND pp.status='active')
       AND NOT private.may_use_package(k.held,k.student_id) THEN
      PERFORM package_return_for(k.lesson_session_id,k.student_id);
      k.funded := false;
      k.dated := false;
    END IF;
    IF k.starts_at IS NULL OR d.attendance_id IS NULL OR (d.reason='not_missed' AND d.decided_at < d.starts_at) THEN
      k.starts_at := k.scheduled;
      UPDATE private.mark_facts SET starts_at=k.scheduled WHERE attendance_id=k.attendance_id AND starts_at<>k.scheduled;
    END IF;
    IF k.closed AND k.old_status='absent' AND k.new_status='absent' THEN CONTINUE; END IF;
    IF k.new_status='absent' THEN
      first_mark := COALESCE(d.first_marked_at,app_now());
      SELECT * INTO free FROM private.absence_free_reason(p_school,k.student_id,k.class_id,k.session_date,k.starts_at,first_mark);
      why := CASE
        WHEN w.id IS NOT NULL THEN 'undone'
        WHEN d.reason IN ('no_parent','trial','notice_in_time','marked_early','lesson_cancelled') THEN d.reason
        WHEN d.kept_reason IS NOT NULL THEN d.kept_reason
        WHEN free.reason='settled_outside' AND k.old_status='absent' THEN COALESCE(d.reason,free.reason)
        ELSE COALESCE(free.reason, CASE WHEN k.dated THEN 'dated_package' WHEN k.funded THEN 'charged_package' ELSE 'charged_adhoc' END) END;
      INSERT INTO absence_decisions(attendance_id,tenant_id,lesson_session_id,student_id,starts_at,first_marked_at,
          reason,parent_package_id,notice_hours,deadline,undone_at,undone_by,undone_reason)
      VALUES (k.attendance_id,p_school,k.lesson_session_id,k.student_id,k.starts_at,first_mark,
          why, CASE WHEN why='charged_package' THEN (SELECT pa.parent_package_id FROM package_applications pa
            WHERE pa.lesson_session_id=k.lesson_session_id AND pa.student_id=k.student_id AND pa.reversed_at IS NULL) END,
          free.hours,free.deadline,w.granted_at,w.granted_by,w.reason)
      ON CONFLICT (attendance_id) DO UPDATE SET
        reason=EXCLUDED.reason,parent_package_id=EXCLUDED.parent_package_id,starts_at=EXCLUDED.starts_at,
        notice_hours=EXCLUDED.notice_hours,deadline=EXCLUDED.deadline,decided_at=app_now(),undone_at=EXCLUDED.undone_at,
        undone_by=EXCLUDED.undone_by,undone_reason=EXCLUDED.undone_reason;
      after_charge := why IN ('charged_adhoc','charged_package');
    ELSE
      UPDATE absence_decisions SET reason='not_missed',parent_package_id=NULL,decided_at=app_now(),
          kept_reason=CASE WHEN reason IN ('no_parent','trial','notice_in_time') THEN reason ELSE kept_reason END
        WHERE attendance_id=k.attendance_id AND reason<>'not_missed';
      after_charge := w.id IS NULL AND COALESCE(k.new_status IN ('present','trial_paid'),false);
    END IF;
    IF k.funded AND NOT after_charge THEN
      PERFORM package_return_for(k.lesson_session_id,k.student_id);
    END IF;
    IF k.closed AND NOT k.funded AND after_charge AND k.old_status IS DISTINCT FROM k.new_status THEN
      PERFORM private.redistribute_open_lessons(p_school,ARRAY[k.student_id],k.attendance_id);
    END IF;
    IF k.old_status IS NOT NULL AND k.new_status IS NOT NULL AND before_charge IS DISTINCT FROM after_charge THEN
      PERFORM private.settle_lesson_credit(k.lesson_session_id,k.student_id,before_charge,after_charge,k.old_status,k.new_status,k.edit_reason);
    END IF;
  END LOOP;
  PERFORM private.redistribute_open_lessons(p_school,students_changed);
END;
$function$;
CREATE OR REPLACE FUNCTION private.change_lesson_waiver(p_school uuid, p_session uuid, p_student uuid, p_reason text, p_reverse uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  actor uuid := auth.uid();
  mark attendance%ROWTYPE;
  waiver_id uuid;
  on_invoice boolean;
  from_package boolean;
  lesson_day date;
BEGIN
  IF actor IS NULL OR NOT private.use_open_lessons() OR
     (has_admin_area(p_school,'packages','edit') OR has_admin_area(p_school,'billing','edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'You cannot change this charge.' USING ERRCODE='42501';
  END IF;
  IF COALESCE(p_reason,'') !~ '[^[:space:]]' THEN
    RAISE EXCEPTION 'Give a reason for the change.' USING ERRCODE='23514';
  END IF;
  PERFORM private.lock_absences(p_school);
  SELECT a.* INTO mark FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
    JOIN classes c ON c.id=ls.class_id AND c.tenant_id=p_school
    JOIN students s ON s.id=a.student_id AND s.tenant_id=p_school
   WHERE a.lesson_session_id=p_session AND a.student_id=p_student AND a.status IN ('present','trial_paid','absent')
     FOR UPDATE OF a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reload the lesson.' USING ERRCODE='AB002';
  END IF;
  SELECT session_date INTO lesson_day FROM lesson_sessions WHERE id=p_session;
  SELECT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id=p_session AND ii.student_id=p_student),
         EXISTS (SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id=p_session AND pa.student_id=p_student AND pa.reversed_at IS NULL)
    INTO on_invoice,from_package;
  IF EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id=p_school AND ss.student_id=p_student
             AND ss.reversed_at IS NULL AND ss.settled_through>=lesson_day) THEN
    RAISE EXCEPTION 'Review the outside settlement first.' USING ERRCODE='AB002';
  END IF;
  IF EXISTS (SELECT 1 FROM package_applications pa JOIN parent_packages pp ON pp.id=pa.parent_package_id
              WHERE pa.student_id=p_student AND pa.lesson_session_id=p_session
                AND NOT EXISTS (SELECT 1 FROM parent_students ps WHERE ps.student_id=p_student AND ps.parent_id=pp.parent_id))
     OR EXISTS (SELECT 1 FROM private.eligible_marks(p_school,ARRAY[p_student],mark.id) e WHERE e.review_family)
     OR EXISTS (SELECT 1 FROM invoices i JOIN invoice_items ii ON ii.invoice_id=i.id
                 WHERE ii.student_id=p_student AND ii.lesson_session_id=p_session AND NOT EXISTS (
                     SELECT 1 FROM parent_students ps WHERE ps.student_id=p_student AND ps.parent_id=i.parent_id))
     OR NOT EXISTS (SELECT 1 FROM parent_students ps WHERE ps.student_id=p_student) THEN
    RAISE EXCEPTION 'Review the original family before changing this charge.' USING ERRCODE='AB002';
  END IF;
  IF p_reverse IS NULL THEN
    PERFORM private.require_undo_absence(p_school,CASE WHEN from_package THEN 'charged_package' ELSE 'charged_adhoc' END);
    IF EXISTS (SELECT 1 FROM private.lesson_waivers WHERE lesson_session_id=p_session AND student_id=p_student AND reversed_at IS NULL)
      OR (mark.status='absent' AND NOT EXISTS (SELECT 1 FROM absence_decisions WHERE attendance_id=mark.id AND charged)) THEN
      RAISE EXCEPTION 'This lesson is no longer charged.' USING ERRCODE='AB002';
    END IF;
    INSERT INTO private.lesson_waivers(tenant_id,lesson_session_id,student_id,granted_at,granted_by,reason)
    VALUES(p_school,p_session,p_student,app_now(),actor,btrim(p_reason)) RETURNING id INTO waiver_id;
    IF on_invoice THEN
      PERFORM private.settle_lesson_credit(p_session,p_student,true,false,mark.status,mark.status,'The school waived the lesson fee.');
    ELSIF from_package THEN
      PERFORM package_return_for(p_session,p_student);
    END IF;
    UPDATE absence_decisions SET reason='undone',parent_package_id=NULL,decided_at=app_now(),
            undone_by=actor,undone_at=app_now(),undone_reason=btrim(p_reason)
      WHERE attendance_id=mark.id AND mark.status='absent';
  ELSE
    IF NOT EXISTS (SELECT 1 FROM private.open_lesson_marks(p_school,ARRAY[p_student]) m
                  WHERE m.mark=mark.id AND NOT m.review_family) THEN
      RAISE EXCEPTION 'Only open lessons can have a waiver reversed.' USING ERRCODE='AB002';
    END IF;
    UPDATE private.lesson_waivers SET reversed_at=app_now(),reversed_by=actor,reversal_reason=btrim(p_reason)
      WHERE id=p_reverse AND tenant_id=p_school AND student_id=p_student AND lesson_session_id=p_session AND reversed_at IS NULL
      RETURNING id INTO waiver_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Reload the waiver.' USING ERRCODE='AB002'; END IF;
    UPDATE absence_decisions SET undone_at=NULL,undone_by=NULL,undone_reason=NULL
      WHERE attendance_id=mark.id AND reason='not_missed';
  END IF;
  PERFORM private.redistribute_open_lessons(p_school,ARRAY[p_student]);
  IF p_reverse IS NOT NULL THEN
    PERFORM private.require_undo_absence(p_school,CASE WHEN EXISTS (
        SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id=p_session AND pa.student_id=p_student AND pa.reversed_at IS NULL)
        THEN 'charged_package' ELSE 'charged_adhoc' END);
  END IF;
  INSERT INTO audit_log(actor_id,action,entity_type,entity_id,tenant_id,new_value)
    VALUES(actor,CASE WHEN p_reverse IS NULL THEN 'lesson_waived' ELSE 'lesson_waiver_reversed' END,
      'lesson_session',p_session,p_school,jsonb_build_object('student_id',p_student,'waiver_id',waiver_id));
END;
$function$;
CREATE OR REPLACE FUNCTION public.unbilled_sealed_lessons(p_tenant uuid)
 RETURNS TABLE(student_id uuid, student_name text, billing_month text, lessons bigint, earliest_session_date date, latest_session_date date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (is_platform_admin() OR (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'view'))) THEN
    RAISE EXCEPTION 'not authorised to read this business''s billing reports';
  END IF;

  RETURN QUERY
  SELECT
    a.student_id,
    s.full_name,
    to_char(ls.session_date, 'YYYY-MM'),
    count(*),
    min(ls.session_date),
    max(ls.session_date)
  FROM attendance a
  JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
  JOIN classes c          ON c.id = ls.class_id
  JOIN students s         ON s.id = a.student_id
  WHERE c.tenant_id = p_tenant
    AND NOT EXISTS (SELECT 1 FROM private.lesson_waivers w WHERE w.student_id=a.student_id
                    AND w.lesson_session_id=a.lesson_session_id AND w.reversed_at IS NULL)
    AND (a.status IN ('present', 'trial_paid')
         OR EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = a.id AND d.reason = 'charged_adhoc'))
    AND EXISTS (
      SELECT 1 FROM billing_periods bp
       WHERE bp.tenant_id = p_tenant
         AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM'))
    AND NOT EXISTS (
      SELECT 1 FROM invoice_items ii
       WHERE ii.student_id = a.student_id
         AND ii.lesson_session_id = a.lesson_session_id)
    AND NOT EXISTS (
      SELECT 1 FROM package_applications pa
       WHERE pa.student_id = a.student_id
         AND pa.lesson_session_id = a.lesson_session_id
         AND pa.reversed_at IS NULL)
    AND NOT EXISTS (
      SELECT 1 FROM private.settlement_lessons sl
        JOIN student_settlements ss ON ss.id = sl.settlement_id
       WHERE sl.lesson_session_id = a.lesson_session_id
         AND ss.student_id = a.student_id
         AND ss.reversed_at IS NULL)
  GROUP BY a.student_id, s.full_name, to_char(ls.session_date, 'YYYY-MM')
  ORDER BY to_char(ls.session_date, 'YYYY-MM'), s.full_name;
END;
$function$;
CREATE OR REPLACE FUNCTION private.record_settlement_lessons()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_after date := '-infinity';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_after := OLD.settled_through;
    DELETE FROM private.settlement_lessons sl
     USING lesson_sessions ls
     WHERE sl.settlement_id = NEW.id AND ls.id = sl.lesson_session_id AND ls.session_date > NEW.settled_through;
  END IF;

  INSERT INTO private.settlement_lessons (settlement_id, lesson_session_id)
  SELECT NEW.id, a.lesson_session_id
    FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id
   WHERE a.student_id = NEW.student_id
     AND c.tenant_id = NEW.tenant_id
     AND ls.session_date > v_after
     AND ls.session_date <= NEW.settled_through
     AND NOT EXISTS (SELECT 1 FROM private.lesson_waivers w WHERE w.student_id=a.student_id
                    AND w.lesson_session_id=a.lesson_session_id AND w.reversed_at IS NULL)
    AND (a.status IN ('present', 'trial_paid')
          OR EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = a.id AND d.reason = 'charged_adhoc'))
     AND (to_char(ls.session_date, 'YYYY-MM') = to_char(NEW.settled_through, 'YYYY-MM')
          OR NOT EXISTS (SELECT 1 FROM billing_periods bp
                          WHERE bp.tenant_id = NEW.tenant_id AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM')))
     AND NOT EXISTS (SELECT 1 FROM private.settlement_lessons sl
                       JOIN student_settlements ss ON ss.id = sl.settlement_id
                      WHERE sl.lesson_session_id = a.lesson_session_id
                        AND ss.student_id = a.student_id AND ss.reversed_at IS NULL);
  RETURN NULL;
END;
$function$;
CREATE OR REPLACE FUNCTION public.guard_invoice_item_not_drawn()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status attendance_status;
BEGIN
  IF NEW.lesson_session_id IS NULL OR NEW.student_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT a.status INTO v_status FROM attendance a
    WHERE a.lesson_session_id = NEW.lesson_session_id AND a.student_id = NEW.student_id
    FOR SHARE;
  IF EXISTS (SELECT 1 FROM package_applications pa
              WHERE pa.lesson_session_id = NEW.lesson_session_id
                AND pa.student_id = NEW.student_id
                AND pa.reversed_at IS NULL) THEN
    RAISE EXCEPTION 'lesson % for student % is already paid by a package and cannot also be invoiced',
      NEW.lesson_session_id, NEW.student_id
      USING ERRCODE = 'PK002';
  END IF;
  IF private.use_open_lessons() AND (v_status IS NULL OR EXISTS (
       SELECT 1 FROM private.lesson_waivers w WHERE w.lesson_session_id=NEW.lesson_session_id
        AND w.student_id=NEW.student_id AND w.reversed_at IS NULL)) THEN
    RAISE EXCEPTION 'a mark changed after this invoice was worked out' USING ERRCODE='MK001';
  END IF;
  IF v_status <> NEW.attendance_status THEN
    RAISE EXCEPTION 'a mark changed after this invoice was worked out' USING ERRCODE = 'MK001';
  END IF;
  IF NEW.attendance_status = 'absent' THEN
    PERFORM 1 FROM absence_decisions d
      WHERE d.lesson_session_id = NEW.lesson_session_id AND d.student_id = NEW.student_id AND d.reason = 'charged_adhoc'
        FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'a mark changed after this invoice was worked out' USING ERRCODE = 'MK001';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.create_invoice_with_items(p_parent_id uuid, p_tenant_id uuid, p_billing_month text, p_items jsonb)
 RETURNS TABLE(invoice_id uuid, credit_applied numeric, balance_adjustment numeric, net_amount numeric, due_date date, referral_discount numeric)
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_invoice_id UUID;
  v_gross      NUMERIC(10, 2);
  v_expected   INT;
  v_inserted   INT;
BEGIN
  PERFORM public.require_invoice_lines(p_tenant_id,p_parent_id,p_billing_month,p_items);
  SELECT count(*), COALESCE(sum(x.amount), 0)
    INTO v_expected, v_gross
    FROM jsonb_to_recordset(p_items) AS x(amount NUMERIC(10, 2));

  IF v_expected = 0 THEN
    RAISE EXCEPTION 'create_invoice_with_items: an invoice needs at least one line item';
  END IF;

  PERFORM 1 FROM classes c
   WHERE c.id IN (SELECT x.price_class_id FROM jsonb_to_recordset(p_items) AS x(price_class_id UUID))
   ORDER BY c.id
     FOR SHARE;

  IF EXISTS (
    SELECT 1
      FROM jsonb_to_recordset(p_items) AS x(price_class_id UUID, session_date DATE, amount NUMERIC(10, 2))
     WHERE x.price_class_id IS NOT NULL
       AND (SELECT r.price_per_lesson FROM class_rate_on(x.price_class_id, x.session_date) r)
             IS DISTINCT FROM x.amount
  ) THEN
    RAISE EXCEPTION 'a class price changed after this invoice was worked out' USING ERRCODE = 'PR001';
  END IF;

  INSERT INTO invoices (parent_id, tenant_id, billing_month, gross_amount, package_applied,
                        credit_applied, net_amount, status)
  VALUES (p_parent_id, p_tenant_id, p_billing_month, v_gross, 0, 0, v_gross,
          CASE WHEN v_gross = 0 THEN 'paid'::invoice_status ELSE 'outstanding'::invoice_status END)
  RETURNING id INTO v_invoice_id;

  INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status,
                             amount, class_title, session_date, student_name)
  SELECT v_invoice_id, x.student_id, x.lesson_session_id, x.attendance_status,
         x.amount, x.class_title, x.session_date, x.student_name
    FROM jsonb_to_recordset(p_items) AS x(
      student_id        UUID,
      lesson_session_id UUID,
      attendance_status attendance_status,
      amount            NUMERIC(10, 2),
      class_title       TEXT,
      session_date      DATE,
      student_name      TEXT
    );
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted <> v_expected THEN
    RAISE EXCEPTION 'create_invoice_with_items: % of % line items written', v_inserted, v_expected;
  END IF;

  PERFORM discount_invoice(v_invoice_id);
  PERFORM apply_credit_to_invoice(v_invoice_id);

  RETURN QUERY
    SELECT i.id, i.credit_applied, i.balance_adjustment, i.net_amount, i.due_date, i.referral_discount
      FROM invoices i
     WHERE i.id = v_invoice_id;
END;
$function$;

CREATE FUNCTION public.lesson_billing_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT private.use_open_lessons()
$$;
REVOKE ALL ON FUNCTION public.lesson_billing_enabled() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.lesson_billing_enabled() TO service_role;
