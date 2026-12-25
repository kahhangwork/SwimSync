CREATE TABLE private.settlement_lessons (
  settlement_id uuid NOT NULL REFERENCES public.student_settlements(id) ON DELETE CASCADE,
  lesson_session_id uuid NOT NULL REFERENCES public.lesson_sessions(id) ON DELETE CASCADE,
  PRIMARY KEY (settlement_id, lesson_session_id)
);
CREATE INDEX settlement_lessons_lesson ON private.settlement_lessons (lesson_session_id);
ALTER TABLE private.settlement_lessons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.settlement_lessons FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO private.settlement_lessons (settlement_id, lesson_session_id)
SELECT ss.id, a.lesson_session_id
  FROM public.student_settlements ss
  JOIN public.attendance a ON a.student_id = ss.student_id
  JOIN public.lesson_sessions ls ON ls.id = a.lesson_session_id AND ls.session_date <= ss.settled_through
 WHERE (a.status IN ('present', 'trial_paid')
          OR EXISTS (SELECT 1 FROM public.absence_decisions d WHERE d.attendance_id = a.id AND d.reason = 'charged_adhoc'));

CREATE FUNCTION private.record_settlement_lessons()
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
REVOKE ALL ON FUNCTION private.record_settlement_lessons() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_settlement_lessons
  AFTER INSERT ON public.student_settlements
  FOR EACH ROW EXECUTE FUNCTION private.record_settlement_lessons();
CREATE TRIGGER trg_settlement_lessons_date
  AFTER UPDATE ON public.student_settlements
  FOR EACH ROW WHEN (NEW.settled_through IS DISTINCT FROM OLD.settled_through)
  EXECUTE FUNCTION private.record_settlement_lessons();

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
      SELECT 1 FROM private.settlement_lessons sl
        JOIN student_settlements ss ON ss.id = sl.settlement_id
       WHERE sl.lesson_session_id = a.lesson_session_id
         AND ss.student_id = a.student_id
         AND ss.reversed_at IS NULL)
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
               AND NOT EXISTS (SELECT 1 FROM private.settlement_lessons sl
                                 JOIN student_settlements ss ON ss.id = sl.settlement_id
                                WHERE sl.lesson_session_id = a.lesson_session_id
                                  AND ss.student_id = a.student_id AND ss.reversed_at IS NULL))::INTEGER AS waiting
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
