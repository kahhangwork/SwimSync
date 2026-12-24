CREATE FUNCTION public.guard_invoiced_mark()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_child TEXT;
BEGIN
  IF NEW.status NOT IN ('present', 'trial_paid') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM attendance a
                WHERE a.lesson_session_id = NEW.lesson_session_id AND a.student_id = NEW.student_id) THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.status = OLD.status
     OR (OLD.status = 'holiday'
         AND EXISTS (SELECT 1 FROM private.mark_before_holiday m
                      WHERE m.attendance_id = OLD.id AND m.status = NEW.status)) THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM invoice_items ii
                  WHERE ii.lesson_session_id = NEW.lesson_session_id
                    AND ii.student_id = NEW.student_id
                    AND ii.attendance_status <> NEW.status) THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(btrim(full_name), ''), 'This child') INTO v_child FROM students WHERE id = NEW.student_id;
  IF NEW.status = 'trial_paid' THEN
    RAISE EXCEPTION
      '%: this lesson is already on an invoice as Present, so it can''t be changed to a paid trial. None of your changes were saved. Mark % Absent to credit the lesson in full, then collect the trial price separately.',
      v_child, v_child USING ERRCODE = 'TR001';
  END IF;
  RAISE EXCEPTION
    '%: this lesson is already on an invoice as a paid trial, so it can''t be changed to Present. None of your changes were saved. Mark % Absent to credit the trial in full, then collect the lesson price separately.',
    v_child, v_child USING ERRCODE = 'TR001';
END;
$function$;
REVOKE ALL ON FUNCTION public.guard_invoiced_mark() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER guard_invoiced_mark_trg
  BEFORE INSERT OR UPDATE OF status ON attendance
  FOR EACH ROW EXECUTE FUNCTION guard_invoiced_mark();

CREATE FUNCTION public.guard_cancelled_guest()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_class UUID;
  v_date  DATE;
  v_child TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM attendance a
              WHERE a.lesson_session_id = NEW.lesson_session_id AND a.student_id = NEW.student_id) THEN
    RETURN NEW;
  END IF;

  SELECT class_id, session_date INTO v_class, v_date FROM lesson_sessions WHERE id = NEW.lesson_session_id;

  PERFORM 1 FROM trial_bookings
    WHERE student_id = NEW.student_id AND class_id = v_class AND session_date = v_date AND cancelled_at IS NULL
      FOR SHARE;
  IF FOUND THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM makeup_bookings
    WHERE student_id = NEW.student_id AND class_id = v_class AND session_date = v_date AND cancelled_at IS NULL
      FOR SHARE;
  IF FOUND THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM trial_bookings
                  WHERE student_id = NEW.student_id AND class_id = v_class AND session_date = v_date)
     AND NOT EXISTS (SELECT 1 FROM makeup_bookings
                      WHERE student_id = NEW.student_id AND class_id = v_class AND session_date = v_date) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM student_class_enrolments e
              WHERE e.student_id = NEW.student_id AND e.class_id = v_class
                AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date <= v_date
                AND (e.unenrolled_at IS NULL
                     OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= v_date)) THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(btrim(full_name), ''), 'This child') INTO v_child FROM students WHERE id = NEW.student_id;
  RAISE EXCEPTION
    '%: this booking was cancelled, so no mark can be saved. None of your changes were saved. Open the lesson again to take % off the list.',
    v_child, v_child USING ERRCODE = 'TR003';
END;
$function$;
REVOKE ALL ON FUNCTION public.guard_cancelled_guest() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER guard_cancelled_guest_trg
  BEFORE INSERT ON attendance
  FOR EACH ROW EXECUTE FUNCTION guard_cancelled_guest();

CREATE OR REPLACE FUNCTION public.guard_invoice_item_not_drawn()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status attendance_status;
BEGIN
  IF NEW.lesson_session_id IS NULL OR NEW.student_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT a.status INTO v_status FROM attendance a
    WHERE a.lesson_session_id = NEW.lesson_session_id AND a.student_id = NEW.student_id
    FOR SHARE;
  IF EXISTS (SELECT 1 FROM package_applications pa
              WHERE pa.lesson_session_id = NEW.lesson_session_id
                AND pa.student_id = NEW.student_id
                AND pa.reversed_at IS NULL) THEN
    RAISE EXCEPTION 'lesson % for student % is already paid by a package and cannot also be invoiced',
      NEW.lesson_session_id, NEW.student_id
      USING ERRCODE = 'PK002';
  END IF;
  IF v_status <> NEW.attendance_status THEN
    RAISE EXCEPTION 'a mark changed after this invoice was worked out' USING ERRCODE = 'MK001';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE UPDATE ON trial_bookings, makeup_bookings FROM authenticated;
DROP POLICY trial_bookings_update ON trial_bookings;
DROP POLICY makeup_bookings_update ON makeup_bookings;

CREATE FUNCTION public.refuse_marked_guest(p_class_id uuid, p_student_id uuid, p_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session UUID;
  v_status  TEXT;
  v_child   TEXT;
BEGIN
  SELECT id INTO v_session FROM lesson_sessions
   WHERE class_id = p_class_id AND session_date = p_date
     FOR UPDATE;
  IF v_session IS NULL THEN
    RETURN;
  END IF;

  SELECT a.status::text, COALESCE(NULLIF(btrim(s.full_name), ''), 'This child') INTO v_status, v_child
    FROM attendance a JOIN students s ON s.id = a.student_id
   WHERE a.lesson_session_id = v_session AND a.student_id = p_student_id;
  IF v_status IS NULL THEN
    RETURN;
  END IF;

  IF v_status IN ('present', 'trial_paid') THEN
    RAISE EXCEPTION
      '% is already marked for the lesson on %, so this booking can''t be cancelled. Change the mark first: Absent takes the charge away.',
      v_child, sg_date_label(p_date, 'FMDD Mon YYYY') USING ERRCODE = 'TR002';
  END IF;
  RAISE EXCEPTION
    '% is already marked for the lesson on % and nothing is charged, so this booking doesn''t need cancelling.',
    v_child, sg_date_label(p_date, 'FMDD Mon YYYY') USING ERRCODE = 'TR002';
END;
$function$;
REVOKE ALL ON FUNCTION public.refuse_marked_guest(uuid, uuid, date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cancel_trial_booking(p_booking_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor   UUID := auth.uid();
  v_booking trial_bookings%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;

  SELECT * INTO v_booking FROM trial_bookings WHERE id = p_booking_id FOR UPDATE;
  IF v_booking.id IS NULL THEN RAISE EXCEPTION 'booking not found'; END IF;
  IF NOT has_admin_area(v_booking.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may cancel a trial';
  END IF;

  IF v_booking.cancelled_at IS NULL THEN
    PERFORM refuse_marked_guest(v_booking.class_id, v_booking.student_id, v_booking.session_date);
  END IF;

  UPDATE trial_bookings
     SET cancelled_at = NOW(), cancelled_by = v_actor -- clock: stamp
   WHERE id = p_booking_id AND cancelled_at IS NULL;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (v_actor, 'trial_booking_cancelled', 'Student',
          (SELECT student_id FROM trial_bookings WHERE id = p_booking_id),
          jsonb_build_object('booking_id', p_booking_id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_makeup_booking(p_booking_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor   UUID := auth.uid();
  v_booking makeup_bookings%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;

  SELECT * INTO v_booking FROM makeup_bookings WHERE id = p_booking_id FOR UPDATE;
  IF v_booking.id IS NULL THEN RAISE EXCEPTION 'booking not found'; END IF;
  IF NOT has_admin_area(v_booking.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may cancel a make-up';
  END IF;

  IF v_booking.cancelled_at IS NULL THEN
    PERFORM refuse_marked_guest(v_booking.class_id, v_booking.student_id, v_booking.session_date);
  END IF;

  UPDATE makeup_bookings
     SET cancelled_at = NOW(), cancelled_by = v_actor -- clock: stamp
   WHERE id = p_booking_id AND cancelled_at IS NULL;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (v_actor, 'makeup_booking_cancelled', 'Student',
          (SELECT student_id FROM makeup_bookings WHERE id = p_booking_id),
          jsonb_build_object('booking_id', p_booking_id));
END;
$function$;

