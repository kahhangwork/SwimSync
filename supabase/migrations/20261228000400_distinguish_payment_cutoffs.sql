CREATE OR REPLACE FUNCTION public.my_lesson_funding(p_student uuid, p_session uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  answer text;
BEGIN
  IF NOT private.use_open_lessons() OR parent_owns_student(p_student) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  SELECT CASE WHEN l.disposition='settled' AND a.status IN ('present','trial_paid')
      AND NOT EXISTS (
        SELECT 1 FROM private.settlement_lessons sl JOIN student_settlements ss ON ss.id=sl.settlement_id
         WHERE sl.lesson_session_id=p_session AND ss.student_id=p_student
           AND ss.tenant_id=c.tenant_id AND ss.reversed_at IS NULL
      ) THEN 'check_payment' ELSE l.disposition END INTO answer FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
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
$function$;
