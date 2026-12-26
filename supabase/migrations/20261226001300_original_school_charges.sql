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
                         AND ss.reversed_at IS NULL AND (ss.settled_through>=ls.session_date OR EXISTS (
                           SELECT 1 FROM private.settlement_lessons sl WHERE sl.settlement_id=ss.id AND sl.lesson_session_id=ls.id))) THEN 'settled'
           WHEN EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(ls.session_date,'YYYY-MM')) THEN 'closed'
           WHEN a.status='absent' AND d.attendance_id IS NULL AND private.use_open_lessons() AND EXISTS (
                SELECT 1 FROM private.absence_terms_for(p_school,COALESCE(f.starts_at,
                  (ls.session_date+ls.start_time) AT TIME ZONE 'Asia/Singapore')) t WHERE t.applies) THEN 'unresolved'
           WHEN a.status='absent' AND d.reason='charged_package' THEN 'unresolved'
           WHEN a.status NOT IN ('present','trial_paid') AND NOT (a.status='absent' AND COALESCE(d.reason='charged_adhoc',false)) THEN 'free'
           WHEN s.tenant_id IS DISTINCT FROM p_school AND ps.parent_id IS NULL THEN 'unresolved'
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
   WHERE c.tenant_id=p_school AND (p_marks IS NULL OR a.id=ANY(p_marks))
     AND (p_start IS NULL OR ls.session_date>=p_start) AND (p_end IS NULL OR ls.session_date<p_end)
$function$;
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
           WHEN f.marked_unclaimed AND f.parent_id IS NULL THEN true
           WHEN f.parent_id IS NOT NULL AND f.parent_id <> ps.parent_id THEN true
           WHEN original.parent_id IS NOT NULL THEN original.parent_id <> ps.parent_id
           WHEN f.marked_unclaimed AND f.parent_id=ps.parent_id THEN false
           WHEN s.tenant_id IS DISTINCT FROM p_school AND private.use_open_lessons()
                AND ps.created_at > COALESCE(f.starts_at,d.starts_at,(ls.session_date+ls.start_time) AT TIME ZONE 'Asia/Singapore') THEN true
           ELSE (ps.created_at <= a.marked_at) IS NOT TRUE
         END
  FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id AND c.tenant_id = p_school
    JOIN students s ON s.id=a.student_id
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
CREATE OR REPLACE FUNCTION private.fund_open_lessons()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  children uuid[];
BEGIN
  IF NOT private.use_open_lessons() OR NEW.status <> 'active' THEN RETURN NULL; END IF;
  IF TG_OP='UPDATE' AND (NEW.status,NEW.expires_on,NEW.student_id,NEW.start_date)
     IS NOT DISTINCT FROM (OLD.status,OLD.expires_on,OLD.student_id,OLD.start_date) THEN
    RETURN NULL;
  END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended('absence_charges:' || NEW.tenant_id::text, 0)) THEN
    RAISE EXCEPTION 'Lesson charges are being updated. Please retry.' USING ERRCODE='40001';
  END IF;
  SELECT array_agg(ps.student_id) INTO children FROM parent_students ps
    WHERE ps.parent_id=NEW.parent_id;
  IF children IS NOT NULL THEN
    PERFORM private.redistribute_open_lessons(NEW.tenant_id,children);
  END IF;
  RETURN NULL;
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
  IF EXISTS (SELECT 1 FROM private.lesson_charges(p_school,ARRAY[mark.id],NULL,NULL) l WHERE l.disposition='unresolved')
     OR EXISTS (SELECT 1 FROM private.mark_facts f JOIN parent_students ps ON ps.student_id=p_student
                  WHERE f.attendance_id=mark.id AND ((f.parent_id IS NOT NULL AND f.parent_id<>ps.parent_id)
                     OR (f.marked_unclaimed AND f.parent_id IS NULL)))
     OR EXISTS (SELECT 1 FROM package_applications pa JOIN parent_packages pp ON pp.id=pa.parent_package_id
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
