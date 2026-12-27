CREATE OR REPLACE FUNCTION private.eligible_marks(p_school uuid, p_students uuid[], p_only uuid)
 RETURNS TABLE(mark uuid, session uuid, student uuid, parent uuid, lesson_date date, starts_at timestamp with time zone, category uuid, missed boolean, exemption text, held uuid, amount numeric, review_family boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH family_members AS MATERIALIZED (
    SELECT ps.student_id,ps.parent_id,ps.created_at
      FROM parent_students ps
     WHERE ps.parent_id IN (SELECT family.parent_id FROM parent_students family
                              WHERE family.student_id = ANY(p_students))
  ), marks AS MATERIALIZED (
    SELECT a.id,a.lesson_session_id,a.student_id,a.status,a.marked_at,ps.parent_id,ps.created_at
      FROM family_members ps JOIN attendance a ON a.student_id=ps.student_id
     WHERE (p_only IS NULL OR a.id=p_only) AND a.status IN ('present','trial_paid','absent')
  )
  SELECT a.id, ls.id, a.student_id, a.parent_id, ls.session_date,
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
           WHEN pa.id IS NOT NULL AND (pp.tenant_id <> p_school OR pp.parent_id <> a.parent_id
                OR (pp.student_id IS NOT NULL AND pp.student_id <> a.student_id)) THEN true
           WHEN f.marked_unclaimed AND f.parent_id IS NULL THEN true
           WHEN f.parent_id IS NOT NULL AND f.parent_id <> a.parent_id THEN true
           WHEN original.parent_id IS NOT NULL THEN original.parent_id <> a.parent_id
           WHEN f.marked_unclaimed AND f.parent_id=a.parent_id THEN false
           WHEN s.tenant_id IS DISTINCT FROM p_school AND private.use_open_lessons()
                AND a.created_at > COALESCE(f.starts_at,d.starts_at,(ls.session_date+ls.start_time) AT TIME ZONE 'Asia/Singapore') THEN true
           ELSE (a.created_at <= a.marked_at) IS NOT TRUE
         END
  FROM marks a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id AND c.tenant_id = p_school
    JOIN students s ON s.id=a.student_id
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
  WHERE (pa.id IS NULL OR pp.status = 'active')
    AND ((p_only IS NOT NULL AND a.id=p_only) OR (p_only IS NULL
    AND NOT EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id = p_school AND bp.billing_month = to_char(ls.session_date,'YYYY-MM'))
    AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.tenant_id = p_school AND i.parent_id = a.parent_id
                    AND i.billing_month = to_char(ls.session_date,'YYYY-MM')::bpchar)
    ))
    AND NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = ls.id AND ii.student_id = a.student_id)
    AND NOT EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id = p_school AND ss.student_id = a.student_id
                    AND ss.reversed_at IS NULL AND ((ss.settled_through >= ls.session_date AND
                      (p_only IS NULL OR NOT private.use_open_lessons() OR NOT EXISTS (
                        SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(ls.session_date,'YYYY-MM'))))
                      OR EXISTS (
                      SELECT 1 FROM private.settlement_lessons sl WHERE sl.settlement_id = ss.id AND sl.lesson_session_id = ls.id)))
$function$;
