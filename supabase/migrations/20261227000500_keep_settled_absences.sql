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
      IF why='settled_outside' AND NOT EXISTS (
        SELECT 1 FROM private.settlement_lessons sl JOIN student_settlements ss ON ss.id=sl.settlement_id
         WHERE sl.lesson_session_id=k.lesson_session_id AND ss.tenant_id=p_school
           AND ss.student_id=k.student_id AND ss.reversed_at IS NULL
      ) AND NOT EXISTS (
        SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(k.session_date,'YYYY-MM')
      ) THEN
        INSERT INTO private.settlement_lessons(settlement_id,lesson_session_id)
          SELECT ss.id,k.lesson_session_id FROM student_settlements ss
           WHERE ss.tenant_id=p_school AND ss.student_id=k.student_id AND ss.reversed_at IS NULL
             AND ss.settled_through>=k.session_date
           ORDER BY ss.settled_through,ss.recorded_at,ss.id LIMIT 1
          ON CONFLICT DO NOTHING;
      END IF;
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
