ALTER TABLE attendance ADD COLUMN before_holiday JSONB;

CREATE FUNCTION public.save_mark_before_holiday()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status <> 'holiday' THEN
    NEW.before_holiday := NULL;
  ELSIF OLD.status = 'holiday' THEN
    NEW.before_holiday := OLD.before_holiday;
  ELSE
    NEW.before_holiday := jsonb_build_object(
      'status', OLD.status,
      'marked_by', OLD.marked_by,
      'marked_at', OLD.marked_at,
      'last_edited_by', OLD.last_edited_by,
      'last_edited_at', OLD.last_edited_at,
      'edit_reason', OLD.edit_reason,
      'package_application_id', (
        SELECT pa.id FROM package_applications pa
         WHERE pa.reversed_at IS NULL
           AND ((pa.lesson_session_id = OLD.lesson_session_id AND pa.student_id = OLD.student_id)
                OR pa.invoice_item_id IN (
                     SELECT ii.id FROM invoice_items ii
                      WHERE ii.lesson_session_id = OLD.lesson_session_id AND ii.student_id = OLD.student_id))
         ORDER BY (pa.invoice_item_id IS NULL) DESC, pa.applied_at, pa.id
         LIMIT 1));
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.save_mark_before_holiday() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_attendance_before_holiday
  BEFORE INSERT OR UPDATE ON attendance
  FOR EACH ROW EXECUTE FUNCTION save_mark_before_holiday();

CREATE FUNCTION public.keep_voided_holiday()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL
     AND (TG_OP = 'DELETE' OR (NEW.tenant_id, NEW.holiday_date) IS DISTINCT FROM (OLD.tenant_id, OLD.holiday_date))
     AND EXISTS (
       SELECT 1 FROM lesson_sessions ls
         JOIN classes c ON c.id = ls.class_id
         JOIN attendance a ON a.lesson_session_id = ls.id
        WHERE c.tenant_id = OLD.tenant_id
          AND ls.session_date = OLD.holiday_date
          AND a.status = 'holiday') THEN
    RAISE EXCEPTION 'The lessons on % are still voided. Press Restore first, then remove the holiday.',
      sg_date_label(OLD.holiday_date, 'FMDD Mon YYYY')
      USING ERRCODE = 'HD001';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$function$;
REVOKE ALL ON FUNCTION public.keep_voided_holiday() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_keep_voided_holiday
  BEFORE DELETE OR UPDATE ON tenant_public_holidays
  FOR EACH ROW EXECUTE FUNCTION keep_voided_holiday();

CREATE OR REPLACE FUNCTION public.mark_day_holiday(p_tenant uuid, p_date date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_dow   text := (ARRAY['monday','tuesday','wednesday','thursday','friday','saturday','sunday'])
                    [EXTRACT(ISODOW FROM p_date)::int];
  v_name  text;
  v_count integer;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to void a day for this business.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT name INTO v_name FROM tenant_public_holidays
   WHERE tenant_id = p_tenant AND holiday_date = p_date
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Add % to the public-holiday calendar before voiding its lessons.', p_date
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO lesson_sessions (class_id, session_date, start_time, end_time)
  SELECT c.id, p_date, c.start_time, c.end_time
  FROM classes c
  WHERE c.tenant_id = p_tenant
    AND c.day_of_week::text = v_dow
    AND (c.is_active OR (c.deactivated_at IS NOT NULL
         AND (c.deactivated_at AT TIME ZONE 'Asia/Singapore')::date >= p_date))
  ON CONFLICT (class_id, session_date) DO NOTHING;

  WITH sessions AS (
    SELECT ls.id AS session_id, ls.class_id
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
    WHERE ls.session_date = p_date
      AND c.tenant_id = p_tenant
      AND c.day_of_week::text = v_dow
      AND (c.is_active OR (c.deactivated_at IS NOT NULL
           AND (c.deactivated_at AT TIME ZONE 'Asia/Singapore')::date >= p_date))
      AND ls.cancelled_at IS NULL
  ),
  expected AS (
    SELECT s.session_id, e.student_id
      FROM sessions s
      JOIN student_class_enrolments e ON e.class_id = s.class_id
       AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date <= p_date
       AND (e.unenrolled_at IS NULL
            OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= p_date)
    UNION
    SELECT s.session_id, tb.student_id
      FROM sessions s
      JOIN trial_bookings tb ON tb.class_id = s.class_id
       AND tb.session_date = p_date AND tb.cancelled_at IS NULL
    UNION
    SELECT s.session_id, mb.student_id
      FROM sessions s
      JOIN makeup_bookings mb ON mb.class_id = s.class_id
       AND mb.session_date = p_date AND mb.cancelled_at IS NULL
  ),
  ins AS (
    INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
    SELECT session_id, student_id, 'holiday', v_actor FROM expected
    ON CONFLICT (lesson_session_id, student_id)
      DO UPDATE SET status = 'holiday', marked_by = v_actor
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM ins;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
  VALUES (p_tenant, v_actor, 'holiday_voided', 'Tenant', p_tenant,
          jsonb_build_object('holiday_date', p_date, 'holiday_name', v_name, 'marks_voided', v_count));

  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.unmark_day_holiday(p_tenant uuid, p_date date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor    uuid := auth.uid();
  v_name     text;
  v_children text;
  v_unpaid   text[] := '{}';
  v_restored integer;
  v_removed  integer;
  r          record;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to un-void a day for this business.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT name INTO v_name FROM tenant_public_holidays
   WHERE tenant_id = p_tenant AND holiday_date = p_date
     FOR UPDATE;

  PERFORM 1
     FROM attendance a
     JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
     JOIN classes c ON c.id = ls.class_id
    WHERE c.tenant_id = p_tenant AND ls.session_date = p_date AND a.status = 'holiday'
    ORDER BY a.lesson_session_id, a.student_id
      FOR UPDATE OF a;

  PERFORM 1
     FROM parent_tenant_balances b
    WHERE b.tenant_id = p_tenant
      AND b.parent_id IN (
        SELECT cn.parent_id
          FROM credit_notes cn
          JOIN lesson_sessions ls ON ls.id = cn.lesson_session_id
          JOIN classes c ON c.id = ls.class_id
         WHERE c.tenant_id = p_tenant AND ls.session_date = p_date AND cn.status <> 'reversed')
    ORDER BY b.parent_id
      FOR UPDATE;

  SELECT string_agg(DISTINCT s.full_name, ', ' ORDER BY s.full_name) INTO v_children
    FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id
    JOIN students s ON s.id = a.student_id
    JOIN invoice_items ii ON ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id
    JOIN credit_notes cn ON cn.invoice_item_id = ii.id AND cn.status <> 'reversed'
   WHERE c.tenant_id = p_tenant AND ls.session_date = p_date AND a.status = 'holiday'
     AND a.before_holiday->>'status' IN ('present', 'trial_paid')
     AND (cn.status <> 'available' OR cn.applied_to_invoice_id IS NOT NULL
          OR EXISTS (SELECT 1 FROM credit_applications ca
                      WHERE ca.credit_note_id = cn.id AND ca.reversed_at IS NULL));
  IF v_children IS NOT NULL THEN
    RAISE EXCEPTION
      'Nothing was restored. An invoice has already used the credit note for this day: %. Void that credit note first, then press Restore again.',
      v_children USING ERRCODE = 'HD002';
  END IF;

  FOR r IN
    SELECT a.lesson_session_id, a.student_id, s.full_name, ls.session_date,
           pa.parent_package_id, pa.amount, pa.invoice_item_id
      FROM attendance a
      JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
      JOIN classes c ON c.id = ls.class_id
      JOIN students s ON s.id = a.student_id
      JOIN package_applications pa ON pa.id = (a.before_holiday->>'package_application_id')::uuid
     WHERE c.tenant_id = p_tenant AND ls.session_date = p_date AND a.status = 'holiday'
       AND a.before_holiday->>'status' IN ('present', 'trial_paid')
       AND (pa.invoice_item_id IS NOT NULL
            OR (NOT EXISTS (SELECT 1 FROM invoice_items ii
                             WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id)
                AND NOT EXISTS (SELECT 1 FROM student_settlements ss
                                 WHERE ss.student_id = a.student_id AND ss.reversed_at IS NULL
                                   AND ss.settled_through >= ls.session_date)))
     ORDER BY pa.parent_package_id, a.lesson_session_id, a.student_id
  LOOP
    UPDATE parent_packages
       SET value_remaining = value_remaining - r.amount
     WHERE id = r.parent_package_id AND status = 'active' AND value_remaining >= r.amount;
    IF FOUND THEN
      INSERT INTO package_applications
        (parent_package_id, amount, invoice_item_id, lesson_session_id, student_id, lesson_date)
      VALUES (r.parent_package_id, r.amount, r.invoice_item_id,
              CASE WHEN r.invoice_item_id IS NULL THEN r.lesson_session_id END,
              CASE WHEN r.invoice_item_id IS NULL THEN r.student_id END,
              CASE WHEN r.invoice_item_id IS NULL THEN r.session_date END);
    ELSIF r.invoice_item_id IS NOT NULL THEN
      v_unpaid := v_unpaid || r.full_name;
    END IF;
  END LOOP;
  IF v_unpaid <> '{}' THEN
    SELECT string_agg(DISTINCT n, ', ' ORDER BY n) INTO v_children FROM unnest(v_unpaid) n;
    RAISE EXCEPTION
      'Nothing was restored. The package that paid for this day has no lesson left to take: %. Mark that day''s lessons by hand instead.',
      v_children USING ERRCODE = 'HD003';
  END IF;

  WITH upd AS (
    UPDATE attendance a
       SET status         = (a.before_holiday->>'status')::attendance_status,
           marked_by      = COALESCE((SELECT p.id FROM profiles p
                                       WHERE p.id = (a.before_holiday->>'marked_by')::uuid), v_actor),
           marked_at      = (a.before_holiday->>'marked_at')::timestamptz,
           last_edited_by = (SELECT p.id FROM profiles p
                              WHERE p.id = (a.before_holiday->>'last_edited_by')::uuid),
           last_edited_at = (a.before_holiday->>'last_edited_at')::timestamptz,
           edit_reason    = a.before_holiday->>'edit_reason'
      FROM lesson_sessions ls, classes c
     WHERE a.lesson_session_id = ls.id
       AND ls.class_id = c.id
       AND c.tenant_id = p_tenant
       AND ls.session_date = p_date
       AND a.status = 'holiday'
       AND a.before_holiday IS NOT NULL
    RETURNING 1
  )
  SELECT count(*) INTO v_restored FROM upd;

  WITH del AS (
    DELETE FROM attendance a
    USING lesson_sessions ls, classes c
    WHERE a.lesson_session_id = ls.id
      AND ls.class_id = c.id
      AND c.tenant_id = p_tenant
      AND ls.session_date = p_date
      AND a.status = 'holiday'
    RETURNING 1
  )
  SELECT count(*) INTO v_removed FROM del;

  DELETE FROM lesson_sessions ls
  USING classes c
  WHERE ls.class_id = c.id
    AND c.tenant_id = p_tenant
    AND ls.session_date = p_date
    AND ls.off_schedule_reason IS NULL
    AND ls.cancelled_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM attendance x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM invoice_items x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM package_applications x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM session_coaches x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM session_coach_absences x WHERE x.lesson_session_id = ls.id);

  IF v_restored + v_removed > 0 THEN
    INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
    VALUES (p_tenant, v_actor, 'holiday_restored', 'Tenant', p_tenant,
            jsonb_build_object('holiday_date', p_date, 'holiday_name', v_name,
                               'marks_restored', v_restored, 'marks_removed', v_removed));
  END IF;

  RETURN v_restored;
END;
$function$;
