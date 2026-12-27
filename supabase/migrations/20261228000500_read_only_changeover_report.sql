CREATE FUNCTION private.billing_changeover_report()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO pg_catalog, public, pg_temp
AS $function$
BEGIN
  IF current_setting('transaction_read_only') <> 'on' OR private.use_open_lessons() THEN
    RAISE EXCEPTION 'Run the report read-only before activation.' USING ERRCODE='25006';
  END IF;
  RETURN (
    WITH lessons AS MATERIALIZED (
WITH schools AS MATERIALIZED (
  SELECT c.tenant_id AS school,array_agg(DISTINCT a.student_id) AS children
  FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id JOIN classes c ON c.id=ls.class_id
  GROUP BY c.tenant_id
), marks AS MATERIALIZED (
  SELECT s.school,m.* FROM schools s CROSS JOIN LATERAL private.open_lesson_marks(s.school,s.children) m
), pending AS MATERIALIZED (
  SELECT m.school,m.parent,bool_or(missing.decision) AS missing_decision FROM marks m
    JOIN students s ON s.id=m.student
    JOIN parent_students ps ON ps.student_id=m.student AND ps.parent_id=m.parent
    LEFT JOIN private.mark_facts f ON f.attendance_id=m.mark
    LEFT JOIN absence_decisions d ON d.attendance_id=m.mark AND d.tenant_id=m.school
    CROSS JOIN LATERAL (SELECT m.missed AND d.attendance_id IS NULL AND EXISTS (
      SELECT 1 FROM private.absence_terms_for(m.school,m.starts_at) t WHERE t.applies
    ) AS decision) missing
  WHERE missing.decision OR m.review_family OR (
    s.tenant_id IS DISTINCT FROM m.school AND ps.created_at>m.starts_at
    AND (f.marked_unclaimed AND f.parent_id=m.parent) IS NOT TRUE
    AND NOT EXISTS (SELECT 1 FROM package_applications pa JOIN parent_packages pp ON pp.id=pa.parent_package_id
      WHERE pa.student_id=m.student AND pa.lesson_session_id=m.session AND pp.tenant_id=m.school)
  )
  GROUP BY m.school,m.parent
), proposed AS MATERIALIZED (
  SELECT s.school,w.* FROM schools s CROSS JOIN LATERAL private.allocate_open_lessons(s.school,s.children,'[]') w
), costs AS (
  SELECT m.school,m.parent,m.student,m.session,m.lesson_date,m.starts_at,m.mark,m.held,m.amount,w.paid,w.rate,
    m.review_family,h.missing_decision,w.mark IS NULL AS no_decision,coalesce(trial.rate,r.price_per_lesson) AS price,
    CASE WHEN m.held IS NOT NULL THEN 'package'
         WHEN NOT m.missed OR d.reason='charged_adhoc' THEN 'individual'
         ELSE coalesce(d.reason,'setting_off') END AS original,
    CASE WHEN h.missing_decision THEN 'missing absence decision'
         WHEN w.mark IS NULL THEN 'review family'
         WHEN w.paid IS NOT NULL THEN 'package'
         WHEN w.reason IS NULL OR w.reason='charged_adhoc' THEN 'individual'
         ELSE w.reason END AS revised
  FROM marks m LEFT JOIN pending h ON h.school=m.school AND h.parent=m.parent
  LEFT JOIN proposed w ON h.parent IS NULL AND w.mark=m.mark AND w.school=m.school
  JOIN attendance a ON a.id=m.mark JOIN lesson_sessions ls ON ls.id=m.session
  LEFT JOIN absence_decisions d ON d.attendance_id=m.mark AND d.tenant_id=m.school
  LEFT JOIN LATERAL (
    SELECT t.rate FROM trial_bookings b JOIN trial_rates t ON t.category_id=b.category_id AND t.tenant_id=m.school
     WHERE a.status='trial_paid' AND b.tenant_id=m.school AND b.class_id=ls.class_id AND b.student_id=m.student
       AND b.session_date=m.lesson_date AND b.cancelled_at IS NULL AND t.effective_from<=m.lesson_date
     ORDER BY t.effective_from DESC LIMIT 1
  ) trial ON true
  LEFT JOIN makeup_bookings mk ON a.status<>'trial_paid' AND mk.tenant_id=m.school AND mk.class_id=ls.class_id
    AND mk.student_id=m.student AND mk.session_date=m.lesson_date AND mk.cancelled_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM student_class_enrolments e WHERE e.student_id=m.student AND e.class_id=ls.class_id
      AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date<=m.lesson_date
      AND (e.unenrolled_at IS NULL OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date>=m.lesson_date))
  LEFT JOIN LATERAL class_rate_on(coalesce(mk.home_class_id,ls.class_id),m.lesson_date) r ON true
), details AS (
  SELECT c.*,
    CASE WHEN missing_decision THEN 'Stop and verify missing absence decisions'
         WHEN no_decision OR review_family THEN 'Stop and verify the original family'
         WHEN (original='individual' OR revised='individual') AND coalesce(price,0)<=0 THEN 'Stop and verify the price'
         WHEN original=revised AND held IS NOT DISTINCT FROM paid THEN 'Unchanged'
         WHEN revised='undone' THEN 'Preserve prior goodwill'
         WHEN original='package_ended' AND revised='individual' THEN 'No usable credit at lesson time'
         WHEN revised='dated_package' THEN 'A dated credit covers the missed lesson'
         WHEN held IS NOT NULL OR paid IS NOT NULL THEN 'Reallocate open credits in lesson order'
         ELSE 'Stop and review the difference' END AS decision
  FROM costs c
)
SELECT school,parent,student,session,lesson_date,original,held AS old_package,revised,CASE WHEN no_decision THEN held ELSE paid END AS new_package,
       CASE WHEN original='individual' THEN nullif(price,0) ELSE 0 END AS old_lesson_charge,
       CASE WHEN NOT no_decision THEN CASE WHEN revised='individual' THEN nullif(price,0) ELSE 0 END END AS new_lesson_charge,
       CASE WHEN NOT no_decision AND held IS NOT NULL AND held IS DISTINCT FROM paid THEN amount ELSE 0 END AS returned_value,
       CASE WHEN paid IS NOT NULL AND held IS DISTINCT FROM paid THEN rate ELSE 0 END AS applied_value,
       decision
  FROM details ORDER BY school,parent,starts_at,student,session
    ), issues AS MATERIALIZED (

SELECT t.id AS school,l.parent_id,l.student_id,l.lesson_session_id,l.session_date,l.disposition,
       CASE WHEN l.parent_id IS NULL THEN 'Stop and verify the unlinked student'
            WHEN l.disposition='reported_late' THEN 'Stop and reconcile the lesson recorded after invoicing'
            ELSE 'Stop and verify the lesson decision' END AS decision
  FROM tenants t CROSS JOIN LATERAL private.lesson_charges(t.id,NULL,NULL,NULL) l
  JOIN lesson_sessions ls ON ls.id=l.lesson_session_id
  LEFT JOIN private.mark_facts f ON f.attendance_id=l.id
 WHERE l.disposition IN ('unclaimed','unresolved','reported_late') OR
   (l.disposition='free' AND l.status='absent'
     AND NOT EXISTS (SELECT 1 FROM absence_decisions d WHERE d.tenant_id=t.id AND d.attendance_id=l.id)
     AND EXISTS (SELECT 1 FROM private.absence_terms_for(t.id,coalesce(f.starts_at,
       (ls.session_date+ls.start_time) AT TIME ZONE 'Asia/Singapore')) a WHERE a.applies))
UNION ALL
SELECT d.tenant_id,i.parent_id,d.student_id,d.lesson_session_id,ii.session_date,'invoiced',
       'Stop and verify the billed correction and previous waiver'
  FROM absence_decisions d
  JOIN invoice_items ii ON ii.lesson_session_id=d.lesson_session_id AND ii.student_id=d.student_id
  JOIN invoices i ON i.id=ii.invoice_id
 WHERE d.undone_at IS NOT NULL AND (d.reason IS DISTINCT FROM 'undone' OR ii.attendance_status IS DISTINCT FROM 'absent')
UNION ALL
SELECT d.tenant_id,pp.parent_id,d.student_id,d.lesson_session_id,ls.session_date,'funded',
       'Stop and verify the protected package deduction and previous waiver'
  FROM absence_decisions d
  JOIN lesson_sessions ls ON ls.id=d.lesson_session_id
  JOIN package_applications pa ON pa.lesson_session_id=d.lesson_session_id AND pa.student_id=d.student_id
  JOIN parent_packages pp ON pp.id=pa.parent_package_id
 WHERE d.undone_at IS NOT NULL AND pa.reversed_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM private.open_lesson_marks(d.tenant_id,ARRAY[d.student_id]) m
                    WHERE m.mark=d.attendance_id AND NOT m.review_family)
UNION ALL
SELECT d.tenant_id,ps.parent_id,d.student_id,d.lesson_session_id,ls.session_date,'unresolved',
       'Stop and verify the outside payment before restoring this earlier absence'
  FROM absence_decisions d
  JOIN lesson_sessions ls ON ls.id=d.lesson_session_id
  LEFT JOIN parent_students ps ON ps.student_id=d.student_id
 WHERE d.reason='not_missed' AND EXISTS (
    SELECT 1 FROM student_settlements ss
     WHERE ss.tenant_id=d.tenant_id AND ss.student_id=d.student_id
       AND ss.reversed_at IS NULL AND ss.settled_through>=ls.session_date)
   AND NOT EXISTS (
    SELECT 1 FROM private.settlement_lessons sl JOIN student_settlements ss ON ss.id=sl.settlement_id
     WHERE ss.tenant_id=d.tenant_id AND ss.student_id=d.student_id AND ss.reversed_at IS NULL
       AND sl.lesson_session_id=d.lesson_session_id)
 ORDER BY school,session_date,student_id,lesson_session_id
    )
    SELECT jsonb_build_object(
      'schools', (SELECT count(*) FROM tenants),
      'lesson_count', (SELECT count(*) FROM lessons),
      'issue_count', (SELECT count(*) FROM issues),
      'lessons', coalesce((SELECT jsonb_agg(l) FROM lessons l),'[]'),
      'issues', coalesce((SELECT jsonb_agg(i) FROM issues i),'[]')
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION private.billing_changeover_report() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.billing_changeover_report() TO supabase_read_only_user;
