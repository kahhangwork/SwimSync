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
  IF EXISTS (
    SELECT 1 FROM absence_decisions d
    JOIN package_applications pa ON pa.lesson_session_id=d.lesson_session_id AND pa.student_id=d.student_id
    WHERE d.undone_at IS NOT NULL AND pa.reversed_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM private.open_lesson_marks(d.tenant_id,ARRAY[d.student_id]) m
                       WHERE m.mark=d.attendance_id AND NOT m.review_family)
  ) THEN
    RAISE EXCEPTION 'Review protected package deductions for old waivers before enabling lesson billing.' USING ERRCODE='BW002';
  END IF;
  INSERT INTO private.lesson_waivers(tenant_id,lesson_session_id,student_id,granted_by,granted_at,reason)
    SELECT d.tenant_id,d.lesson_session_id,d.student_id,d.undone_by,d.undone_at,d.undone_reason
      FROM absence_decisions d
     WHERE d.undone_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM private.lesson_waivers w
              WHERE w.student_id=d.student_id AND w.lesson_session_id=d.lesson_session_id);
  RETURN NEW;
END;
$function$;
