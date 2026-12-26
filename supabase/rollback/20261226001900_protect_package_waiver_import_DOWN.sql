BEGIN;
LOCK TABLE private.billing_release IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF private.use_open_lessons() OR EXISTS (SELECT 1 FROM private.billing_review WHERE revision>0) THEN
    RAISE EXCEPTION 'Keep the compatible billing version after activation.';
  END IF;
END;
$$;
CREATE OR REPLACE FUNCTION private.import_waivers()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1 FROM absence_decisions d
    JOIN invoice_items ii ON ii.lesson_session_id=d.lesson_session_id AND ii.student_id=d.student_id
    WHERE d.undone_at IS NOT NULL AND (d.reason IS DISTINCT FROM 'undone' OR ii.attendance_status IS DISTINCT FROM 'absent')
  ) THEN
    RAISE EXCEPTION 'Review invoiced corrections to old waivers before enabling lesson billing.' USING ERRCODE='BW001';
  END IF;
  INSERT INTO private.lesson_waivers(tenant_id,lesson_session_id,student_id,granted_by,granted_at,reason)
    SELECT d.tenant_id,d.lesson_session_id,d.student_id,d.undone_by,d.undone_at,d.undone_reason
      FROM absence_decisions d
     WHERE d.undone_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM private.lesson_waivers w
              WHERE w.student_id=d.student_id AND w.lesson_session_id=d.lesson_session_id);
  RETURN NEW;
END;
$function$;
COMMIT;
