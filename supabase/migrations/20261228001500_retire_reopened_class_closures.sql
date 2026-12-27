CREATE OR REPLACE FUNCTION private.perform_lesson_change(p_school uuid, p_action text, p_args jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  pack uuid := (p_args->>'package')::uuid;
  student uuid := (p_args->>'student')::uuid;
  product uuid := (p_args->>'product')::uuid;
  family uuid := (p_args->>'parent')::uuid;
  lesson uuid := (p_args->>'session')::uuid;
  start_day date := (p_args->>'start')::date;
  target_day date := (p_args->>'date')::date;
  reason text := p_args->>'reason';
  mark attendance%ROWTYPE;
  affected uuid[];
BEGIN
  CASE p_action
    WHEN 'waive','reverse' THEN
      IF p_action='reverse' AND (p_args->>'waiver') IS NULL THEN RAISE EXCEPTION 'Reload the waiver.'; END IF;
      PERFORM private.change_lesson_waiver(p_school,lesson,student,reason,
                CASE WHEN p_action='reverse' THEN (p_args->>'waiver')::uuid END);
    WHEN 'void' THEN
      IF mark_day_holiday(p_school,target_day)=0 THEN RAISE EXCEPTION 'No lessons to void.'; END IF;
    WHEN 'restore' THEN
      PERFORM restore_day_holiday(p_school,target_day);
    WHEN 'extend' THEN
      IF (p_args->>'end')::date IS NULL OR (p_args->>'end')::date <= (p_args->>'seen_end')::date THEN
        RAISE EXCEPTION 'Choose a later expiry date.';
      END IF;
      PERFORM extend_package_to(pack,(p_args->>'seen_end')::date,(p_args->>'end')::date,reason);
    WHEN 'sale' THEN
      IF start_day IS NULL THEN RAISE EXCEPTION 'Choose a start date.'; END IF;
      INSERT INTO parent_packages(tenant_id,parent_id,product_id,student_id,status,start_date)
        VALUES(p_school,family,product,student,'active',start_day) RETURNING id INTO pack;
    WHEN 'carry' THEN
      pack:=record_carried_over_package(family,product,start_day,(p_args->>'remaining')::integer,student);
    WHEN 'activate' THEN
      IF start_day IS NULL THEN RAISE EXCEPTION 'Choose a start date.'; END IF;
      UPDATE parent_packages SET status='active',start_date=start_day WHERE id=pack AND tenant_id=p_school AND status='pending';
      IF NOT FOUND THEN RAISE EXCEPTION 'This request is no longer pending. Reload packages.'; END IF;
    WHEN 'reassign' THEN
      PERFORM reassign_package_child(pack,student);
    WHEN 'correct' THEN
      IF coalesce(reason,'') !~ '[^[:space:]]' OR coalesce(p_args->>'status','') NOT IN
           ('present','absent','trial_free','trial_paid','cancelled_rain','cancelled_coach','holiday') THEN
        RAISE EXCEPTION 'Choose a mark and explain the correction.';
      END IF;
      IF p_args->>'status' IN ('trial_paid','trial_free') AND NOT EXISTS (
        SELECT 1 FROM trial_bookings b JOIN lesson_sessions ls ON ls.class_id=b.class_id AND ls.session_date=b.session_date
          WHERE b.tenant_id=p_school AND b.student_id=student AND ls.id=lesson AND b.cancelled_at IS NULL
      ) THEN
        RAISE EXCEPTION 'Check the trial booking before correcting the lesson.' USING ERRCODE='TR003';
      END IF;
      UPDATE attendance a SET status=(p_args->>'status')::attendance_status,
             last_edited_by=auth.uid(),last_edited_at=app_now(),edit_reason='Holiday correction'
        FROM lesson_sessions ls JOIN classes c ON c.id=ls.class_id
       WHERE a.lesson_session_id=ls.id AND c.tenant_id=p_school AND ls.id=lesson AND a.student_id=student
         AND ((a.status='holiday')<>(p_args->>'status'='holiday'));
      IF NOT FOUND THEN RAISE EXCEPTION 'Reload the original lesson.'; END IF;
      DELETE FROM private.holiday_sessions h
       WHERE h.session_id=lesson AND NOT EXISTS (
         SELECT 1 FROM attendance a WHERE a.lesson_session_id=h.session_id
           AND a.student_id<>student AND a.status='holiday'
       );
    WHEN 'reconcile' THEN
      SELECT array_agg(ps.student_id) INTO affected FROM parent_students ps JOIN parent_packages pp ON pp.parent_id=ps.parent_id
        WHERE pp.id=pack AND pp.tenant_id=p_school AND pp.status='active';
      PERFORM private.redistribute_open_lessons(p_school,affected);
    WHEN 'confirm_family' THEN
      IF coalesce(reason,'') !~ '[^[:space:]]' THEN RAISE EXCEPTION 'Explain how you checked this family.'; END IF;
      SELECT a.* INTO mark FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
       JOIN classes c ON c.id=ls.class_id AND c.tenant_id=p_school
       JOIN parent_students ps ON ps.student_id=a.student_id AND ps.parent_id=family
       WHERE a.student_id=student AND a.lesson_session_id=lesson FOR UPDATE OF a;
      IF mark.id IS NULL OR NOT EXISTS (SELECT 1 FROM private.open_lesson_marks(p_school,ARRAY[student]) e
              WHERE e.mark=mark.id AND e.review_family)
        OR EXISTS (SELECT 1 FROM private.mark_facts f WHERE f.attendance_id=mark.id AND f.parent_id<>family)
        OR EXISTS (SELECT 1 FROM package_applications pa JOIN parent_packages pp ON pp.id=pa.parent_package_id
                    WHERE pa.student_id=student AND pa.lesson_session_id=lesson AND pp.parent_id<>family) THEN
        RAISE EXCEPTION 'Original payment records do not match this family. Review individually.';
      END IF;
      PERFORM private.save_old_mark_facts(mark.id,mark.status);
      UPDATE private.mark_facts SET marked_unclaimed=true,parent_id=family WHERE attendance_id=mark.id;
      PERFORM private.redistribute_open_lessons(p_school,ARRAY[student]);
    ELSE RAISE EXCEPTION 'Unknown billing action.';
  END CASE;
  RETURN CASE WHEN p_action IN ('sale','carry','activate','extend','reconcile','reassign') THEN pack END;
END;
$function$;
