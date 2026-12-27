CREATE OR REPLACE FUNCTION private.lesson_charges(p_school uuid, p_marks uuid[], p_start date, p_end date)
 RETURNS TABLE(id uuid, lesson_session_id uuid, student_id uuid, status attendance_status, parent_id uuid, disposition text, session_date date, class_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT a.id,ls.id,a.student_id,a.status,ps.parent_id,
         CASE
           WHEN EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id=ls.id AND ii.student_id=a.student_id) THEN 'invoiced'
           WHEN EXISTS (SELECT 1 FROM private.lesson_waivers w WHERE w.tenant_id=p_school AND w.student_id=a.student_id
                         AND w.lesson_session_id=ls.id AND w.reversed_at IS NULL) THEN 'waived'
           WHEN EXISTS (SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id=ls.id AND pa.student_id=a.student_id
                         AND pa.reversed_at IS NULL) THEN 'funded'
           WHEN EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id=p_school AND ss.student_id=a.student_id
                         AND ss.reversed_at IS NULL AND ((ss.settled_through>=ls.session_date AND
                           (NOT private.use_open_lessons() OR (a.status='absent' AND d.reason='settled_outside') OR NOT EXISTS (
                             SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school
                               AND bp.billing_month=to_char(ls.session_date,'YYYY-MM')))) OR EXISTS (
                           SELECT 1 FROM private.settlement_lessons sl WHERE sl.settlement_id=ss.id AND sl.lesson_session_id=ls.id))) THEN 'settled'
           WHEN EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(ls.session_date,'YYYY-MM')) THEN 'closed'
           WHEN a.status='absent' AND d.attendance_id IS NULL AND private.use_open_lessons() AND EXISTS (
                SELECT 1 FROM private.absence_terms_for(p_school,COALESCE(f.starts_at,
                  (ls.session_date+ls.start_time) AT TIME ZONE 'Asia/Singapore')) t WHERE t.applies) THEN 'unresolved'
           WHEN a.status='absent' AND d.reason='charged_package' THEN 'unresolved'
           WHEN a.status NOT IN ('present','trial_paid') AND NOT (a.status='absent' AND COALESCE(d.reason='charged_adhoc',false)) THEN 'free'
           WHEN ps.parent_id IS NULL THEN 'unclaimed'
           WHEN (private.use_open_lessons() OR s.tenant_id IS DISTINCT FROM p_school) AND EXISTS (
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
   WHERE c.tenant_id=p_school AND (p_marks IS NULL OR a.id IN (SELECT unnest(p_marks)))
     AND (p_start IS NULL OR ls.session_date>=p_start) AND (p_end IS NULL OR ls.session_date<p_end)
$function$;

CREATE OR REPLACE FUNCTION private.funding_snapshot(p_school uuid, p_parents uuid[], p_new uuid, p_day date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH families AS MATERIALIZED (
    SELECT p.id AS parent,pr.full_name AS family FROM parents p JOIN profiles pr ON pr.id=p.profile_id
      WHERE p.id=ANY(p_parents)
  ), relevant AS MATERIALIZED (
    SELECT l.id,l.lesson_session_id,l.student_id,l.status,CASE WHEN l.parent_id=ANY(p_parents) THEN l.parent_id END AS parent_id,l.session_date,l.class_id,
           CASE WHEN l.disposition='closed' AND (l.status IN ('present','trial_paid') OR
                   (l.status='absent' AND EXISTS (SELECT 1 FROM absence_decisions d
                      WHERE d.attendance_id=l.id AND d.reason='charged_adhoc'))) THEN 'reported_late'
                ELSE l.disposition END AS disposition
      FROM private.lesson_charges(p_school,CASE WHEN p_day IS NULL THEN ARRAY(
        SELECT a.id FROM attendance a JOIN parent_students ps ON ps.student_id=a.student_id
          WHERE ps.parent_id=ANY(p_parents)
      ) ELSE ARRAY(
        SELECT a.id FROM classes c JOIN lesson_sessions ls ON ls.class_id=c.id
          JOIN attendance a ON a.lesson_session_id=ls.id
         WHERE c.tenant_id=p_school AND (ls.session_date=p_day OR NOT EXISTS (
           SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(ls.session_date,'YYYY-MM')
         ))
      ) END,NULL,NULL) l
     WHERE (l.parent_id=ANY(p_parents) OR (p_day IS NOT NULL AND l.session_date=p_day))
       AND (p_day IS NULL OR l.session_date=p_day OR NOT EXISTS (
         SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(l.session_date,'YYYY-MM')
       ))
  ), priced AS MATERIALIZED (
    SELECT l.id,COALESCE(tr.rate,r.price_per_lesson) AS amount FROM relevant l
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

     WHERE l.disposition IN ('invoice','reported_late','unclaimed')
  ), marks AS MATERIALIZED (
    SELECT d.*,f.family,CASE WHEN s.tenant_id=p_school THEN s.full_name ELSE 'Former student' END AS child,c.title,ls.start_time,
           CASE WHEN pa.parent_package_id=p_new THEN 'new' ELSE pa.parent_package_id::text END AS package,
           CASE WHEN d.disposition IN ('invoice','reported_late','unclaimed') THEN price.amount
                WHEN d.disposition='invoiced' THEN ii.amount-ii.referral_discount
                ELSE 0 END AS amount,
           coalesce(w.active,false) AS waived,w.changes,
           coalesce(notes.credit,0) AS issued_credit
      FROM relevant d LEFT JOIN families f ON f.parent=d.parent_id
      JOIN lesson_sessions ls ON ls.id=d.lesson_session_id JOIN classes c ON c.id=ls.class_id
      JOIN students s ON s.id=d.student_id
      LEFT JOIN package_applications pa ON pa.student_id=s.id AND pa.lesson_session_id=ls.id AND pa.reversed_at IS NULL
      LEFT JOIN invoice_items ii ON ii.student_id=s.id AND ii.lesson_session_id=ls.id
      LEFT JOIN LATERAL (SELECT bool_or(lw.reversed_at IS NULL) AS active,count(*) AS changes FROM private.lesson_waivers lw
                         WHERE lw.lesson_session_id=ls.id AND lw.student_id=s.id AND lw.tenant_id=p_school) w ON true
      LEFT JOIN LATERAL (SELECT sum(cn.amount) AS credit FROM credit_notes cn WHERE cn.invoice_item_id=ii.id AND cn.status<>'reversed') notes ON true
      LEFT JOIN priced price ON price.id=d.id
  ), billable AS (
    SELECT m.parent_id,jsonb_agg(jsonb_build_object('amount',m.amount,'session_date',m.session_date,'status',m.status)) AS lines
      FROM marks m WHERE m.disposition='invoice' GROUP BY m.parent_id
        HAVING count(m.amount)=count(*)
  ), entries AS (
    SELECT 'lesson:'||m.class_id||':'||m.session_date||':'||m.student_id AS key,
           (to_jsonb(m)-'id'-'lesson_session_id')||jsonb_build_object('kind','lesson') AS val FROM marks m
    UNION ALL
    SELECT 'package:'||CASE WHEN p.id=p_new THEN 'new' ELSE p.id::text END,
      jsonb_build_object('kind','package','parent_id',p.parent_id,'family',f.family,'name',p.name,
       'package',CASE WHEN p.id=p_new THEN 'new' ELSE p.id::text END,'student_id',p.student_id,'product',p.product_id,
       'status',p.status,'start_date',p.start_date,'expires_on',p.expires_on,'rate',p.rate_per_lesson,
       'remaining',p.value_remaining/p.rate_per_lesson,'payable',p.amount_payable,'discount',p.discount_amount)
      FROM parent_packages p JOIN families f ON f.parent=p.parent_id WHERE p.tenant_id=p_school
    UNION ALL
    SELECT 'invoice:'||f.parent||':'||i.billing_month,
       to_jsonb(i)||jsonb_build_object('kind','invoice','parent_id',f.parent,'family',f.family)
      FROM billable b JOIN families f ON f.parent=b.parent_id CROSS JOIN LATERAL private.invoice_projection(p_school,f.parent,b.lines) i
    UNION ALL
    SELECT 'balance:'||f.parent,jsonb_build_object('kind','balance','parent_id',f.parent,'family',f.family,
             'credit',coalesce(b.credit_balance,0),'debit',coalesce(b.debit_balance,0))
      FROM families f LEFT JOIN parent_tenant_balances b ON b.tenant_id=p_school AND b.parent_id=f.parent
  )
  SELECT coalesce(jsonb_object_agg(key,val),'{}') FROM entries
$function$;
