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
      SELECT 1 FROM student_settlements ss
       WHERE ss.student_id = a.student_id
         AND ss.reversed_at IS NULL
         AND ss.settled_through >= ls.session_date)
  GROUP BY a.student_id, s.full_name, to_char(ls.session_date, 'YYYY-MM')
  ORDER BY to_char(ls.session_date, 'YYYY-MM'), s.full_name;
END;
$function$;

CREATE OR REPLACE FUNCTION public.package_month_funding(p_tenant uuid)
 RETURNS TABLE(billing_month text, drawn_lessons integer, waiting_lessons integer, unmarked_lessons integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(is_platform_admin() OR has_admin_area(p_tenant, 'billing', 'view'), false) THEN
    RAISE EXCEPTION 'not authorised to read this business''s billing months' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH marks AS (
    SELECT to_char(ls.session_date, 'YYYY-MM') AS m,
           count(*) FILTER (WHERE pa.id IS NOT NULL)::INTEGER AS drawn,
           count(*) FILTER (
             WHERE pa.id IS NULL
               AND NOT EXISTS (SELECT 1 FROM invoice_items ii
                                WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id)
               AND NOT EXISTS (SELECT 1 FROM student_settlements ss
                                WHERE ss.student_id = a.student_id AND ss.reversed_at IS NULL
                                  AND ss.settled_through >= ls.session_date))::INTEGER AS waiting
      FROM attendance a
      JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
      JOIN classes c          ON c.id = ls.class_id
      LEFT JOIN package_applications pa
        ON pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
     WHERE c.tenant_id = p_tenant
       AND (a.status IN ('present', 'trial_paid')
            OR EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = a.id AND d.charged))
     GROUP BY 1
  ),
  unmarked AS (
    SELECT to_char(p.session_date, 'YYYY-MM') AS m, count(*)::INTEGER AS n
      FROM classes c
      CROSS JOIN LATERAL class_unmarked_lesson_pairs(c.id) p
     WHERE c.tenant_id = p_tenant
     GROUP BY 1
  )
  SELECT COALESCE(mk.m, u.m), COALESCE(mk.drawn, 0), COALESCE(mk.waiting, 0), COALESCE(u.n, 0)
    FROM marks mk
    FULL OUTER JOIN unmarked u ON u.m = mk.m
   ORDER BY 1;
END;
$function$;

DROP TRIGGER trg_settlement_lessons ON public.student_settlements;
DROP TRIGGER trg_settlement_lessons_date ON public.student_settlements;
DROP FUNCTION private.record_settlement_lessons();
DROP TABLE private.settlement_lessons;
