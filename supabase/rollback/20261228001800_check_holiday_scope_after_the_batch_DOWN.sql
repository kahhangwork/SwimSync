BEGIN;
LOCK TABLE private.billing_release IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF private.use_open_lessons() THEN
    RAISE EXCEPTION 'Keep the compatible billing version after activation.';
  END IF;
END;
$$;
DROP TRIGGER retire_holidays_after_delete ON public.attendance;
DROP TRIGGER retire_holidays_after_update ON public.attendance;
DROP FUNCTION private.retire_reopened_holidays();
CREATE OR REPLACE FUNCTION private.protect_lesson_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  school uuid;
  lesson_day date;
  learner uuid := CASE WHEN TG_OP='DELETE' THEN OLD.student_id ELSE NEW.student_id END;
BEGIN
  IF NOT private.use_open_lessons() THEN
    IF TG_OP IN ('UPDATE','DELETE') AND OLD.status='holiday'
       AND (TG_OP='DELETE' OR NEW.status<>'holiday' OR NEW.lesson_session_id<>OLD.lesson_session_id) THEN
      PERFORM 1 FROM private.holiday_sessions WHERE session_id=OLD.lesson_session_id FOR UPDATE;
      IF FOUND THEN
        DELETE FROM private.holiday_sessions h
         WHERE h.session_id=OLD.lesson_session_id AND NOT EXISTS (
           SELECT 1 FROM attendance a WHERE a.lesson_session_id=h.session_id
             AND a.id<>OLD.id AND a.status='holiday'
         );
      END IF;
    END IF;
    RETURN coalesce(NEW,OLD);
  END IF;
  SELECT c.tenant_id,ls.session_date INTO school,lesson_day FROM lesson_sessions ls JOIN classes c ON c.id=ls.class_id
    WHERE ls.id=CASE WHEN TG_OP='DELETE' THEN OLD.lesson_session_id ELSE NEW.lesson_session_id END;
  IF current_setting('role',true)='authenticated' AND (NEW.status='holiday' OR OLD.status='holiday'
     OR (TG_OP<>'DELETE' AND private.holiday_session_closed(NEW.lesson_session_id)
       AND NOT EXISTS (SELECT 1 FROM attendance saved WHERE saved.lesson_session_id=NEW.lesson_session_id
                         AND saved.student_id=NEW.student_id AND saved.status<>'holiday')))
     AND NOT (private.in_billing_review(school,'void') OR private.in_billing_review(school,'restore')
         OR private.in_billing_review(school,'correct')) THEN
    RAISE EXCEPTION 'Review the holiday in Holidays before changing this lesson.' USING ERRCODE='PV003';
  END IF;
  IF TG_OP='DELETE' AND EXISTS (SELECT 1 FROM private.lesson_waivers w WHERE w.lesson_session_id=OLD.lesson_session_id
                               AND w.student_id=learner) THEN
    RAISE EXCEPTION 'This record has financial history. Correct the attendance status instead of deleting it.' USING ERRCODE='PV004';
  END IF;
  IF NEW.status IN ('trial_paid','trial_free')
     AND NOT private.in_billing_review(school,'restore')
     AND ((TG_OP='UPDATE' AND OLD.status IS DISTINCT FROM NEW.status)
       OR (TG_OP='INSERT' AND NOT EXISTS (SELECT 1 FROM attendance saved
             WHERE saved.lesson_session_id=NEW.lesson_session_id AND saved.student_id=learner AND saved.status=NEW.status))) THEN
    PERFORM private.require_trial_eligibility(school,learner,lesson_day,NEW.lesson_session_id,
      (SELECT start_time FROM lesson_sessions WHERE id=NEW.lesson_session_id));
  END IF;
  RETURN coalesce(NEW,OLD);
END;
$function$;
COMMIT;
