CREATE OR REPLACE FUNCTION public.enforce_settlement_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM students s WHERE s.id = NEW.student_id AND s.tenant_id = NEW.tenant_id)
     AND NOT EXISTS (SELECT 1 FROM attendance a
                       JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
                       JOIN classes c ON c.id = ls.class_id
                      WHERE a.student_id = NEW.student_id AND c.tenant_id = NEW.tenant_id) THEN
    RAISE EXCEPTION 'that child has never been at this school' USING ERRCODE = 'check_violation';
  END IF;
  IF private.use_open_lessons() THEN
    IF TG_OP='INSERT' THEN
      PERFORM private.lock_absences(NEW.tenant_id);
    ELSIF NOT pg_try_advisory_xact_lock(hashtextextended('absence_charges:' || NEW.tenant_id::text,0)) THEN
      RAISE EXCEPTION 'Lesson charges are being updated. Please retry.' USING ERRCODE='40001';
    END IF;
  END IF;
  RETURN NEW;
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
  active boolean := private.use_open_lessons();
  admin_entry boolean := current_setting('role',true)='authenticated' AND TG_OP='INSERT';
  closed boolean := active AND EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=NEW.tenant_id
                                       AND bp.billing_month=to_char(NEW.settled_through,'YYYY-MM'));
BEGIN
  IF active AND TG_OP='UPDATE'
     AND NOT pg_try_advisory_xact_lock(hashtextextended('absence_charges:' || NEW.tenant_id::text,0)) THEN
    RAISE EXCEPTION 'Lesson charges are being updated. Please retry.' USING ERRCODE='40001';
  END IF;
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
     AND (NOT active OR (
       NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.student_id=a.student_id AND ii.lesson_session_id=ls.id)
       AND NOT EXISTS (SELECT 1 FROM package_applications pa WHERE pa.student_id=a.student_id
                         AND pa.lesson_session_id=ls.id AND pa.reversed_at IS NULL)
       AND (NOT admin_entry OR CASE WHEN closed THEN
         to_char(ls.session_date,'YYYY-MM')=to_char(NEW.settled_through,'YYYY-MM')
         ELSE NOT EXISTS (SELECT 1 FROM parent_students ps WHERE ps.student_id=NEW.student_id)
          AND NOT EXISTS (SELECT 1 FROM student_settlements prior WHERE prior.tenant_id=NEW.tenant_id
                          AND prior.student_id=NEW.student_id AND prior.id<>NEW.id AND prior.reversed_at IS NULL
                          AND prior.settled_through>=ls.session_date) END)
     ))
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
  IF active AND TG_OP='INSERT' AND NEW.reversed_at IS NULL AND (
     (admin_entry AND NOT EXISTS (
       SELECT 1 FROM private.settlement_lessons sl JOIN lesson_sessions ls ON ls.id=sl.lesson_session_id
        WHERE sl.settlement_id=NEW.id
       HAVING count(*)=NEW.expected_lessons AND min(ls.session_date)=NEW.expected_from
          AND max(ls.session_date)=NEW.settled_through))
     OR (NOT FOUND AND (closed
          OR EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id=NEW.tenant_id
                     AND ss.student_id=NEW.student_id AND ss.id<>NEW.id AND ss.reversed_at IS NULL
                     AND ss.settled_through>=NEW.settled_through)))) THEN
    RAISE EXCEPTION 'These lessons have changed. Refresh the list before saving.' USING ERRCODE='ST001';
  END IF;
  RETURN NULL;
END;
$function$;
