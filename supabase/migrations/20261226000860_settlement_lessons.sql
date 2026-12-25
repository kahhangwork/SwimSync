CREATE TABLE private.settlement_lessons (
  settlement_id uuid NOT NULL REFERENCES public.student_settlements(id) ON DELETE CASCADE,
  attendance_id uuid NOT NULL REFERENCES public.attendance(id) ON DELETE CASCADE,
  PRIMARY KEY (settlement_id, attendance_id)
);
CREATE INDEX settlement_lessons_attendance ON private.settlement_lessons (attendance_id);
ALTER TABLE private.settlement_lessons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.settlement_lessons FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO private.settlement_lessons (settlement_id, attendance_id)
SELECT ss.id, a.id
  FROM public.student_settlements ss
  JOIN public.attendance a ON a.student_id = ss.student_id
  JOIN public.lesson_sessions ls ON ls.id = a.lesson_session_id AND ls.session_date <= ss.settled_through
 WHERE a.status IN ('present', 'trial_paid')
    OR EXISTS (SELECT 1 FROM public.absence_decisions d WHERE d.attendance_id = a.id AND d.reason = 'charged_adhoc');

CREATE FUNCTION private.record_settlement_lessons()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  DELETE FROM private.settlement_lessons WHERE settlement_id = NEW.id;
  INSERT INTO private.settlement_lessons (settlement_id, attendance_id)
  SELECT NEW.id, a.id
    FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id
   WHERE a.student_id = NEW.student_id
     AND c.tenant_id = NEW.tenant_id
     AND ls.session_date <= NEW.settled_through
     AND (a.status IN ('present', 'trial_paid')
          OR EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = a.id AND d.reason = 'charged_adhoc'))
     AND (to_char(ls.session_date, 'YYYY-MM') = to_char(NEW.settled_through, 'YYYY-MM')
          OR NOT EXISTS (SELECT 1 FROM billing_periods bp
                          WHERE bp.tenant_id = NEW.tenant_id AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM')));
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION private.record_settlement_lessons() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_settlement_lessons
  AFTER INSERT OR UPDATE OF settled_through ON public.student_settlements
  FOR EACH ROW EXECUTE FUNCTION private.record_settlement_lessons();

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
       WHERE sl.attendance_id = a.id
         AND ss.reversed_at IS NULL)
  GROUP BY a.student_id, s.full_name, to_char(ls.session_date, 'YYYY-MM')
  ORDER BY to_char(ls.session_date, 'YYYY-MM'), s.full_name;
END;
$function$;
