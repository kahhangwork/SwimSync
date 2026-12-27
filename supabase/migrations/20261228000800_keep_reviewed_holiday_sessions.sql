CREATE TABLE private.holiday_sessions (
  session_id uuid PRIMARY KEY REFERENCES public.lesson_sessions(id) ON DELETE CASCADE
);
REVOKE ALL ON private.holiday_sessions FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.holiday_session_closed(p_session uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO pg_catalog,public,pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM private.holiday_sessions h WHERE h.session_id=p_session
      AND EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id=h.session_id AND a.status='holiday')
  )
$function$;
REVOKE ALL ON FUNCTION private.holiday_session_closed(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.my_holiday_lessons(p_students uuid[],p_from date,p_through date)
RETURNS TABLE(student_id uuid,class_id uuid,session_date date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO pg_catalog,public,pg_temp
AS $function$
  WITH own AS MATERIALIZED (
    SELECT DISTINCT ps.student_id FROM parent_students ps
     WHERE ps.parent_id=current_parent_id() AND ps.student_id=ANY(p_students)
       AND parent_owns_student(ps.student_id) AND private.use_open_lessons()
  ), upcoming AS (
    SELECT a.student_id,a.lesson_session_id FROM own o JOIN attendance a ON a.student_id=o.student_id
     WHERE a.status='holiday'
    UNION
    SELECT o.student_id,ls.id FROM own o CROSS JOIN private.holiday_sessions h JOIN lesson_sessions ls ON ls.id=h.session_id
     WHERE ls.session_date BETWEEN p_from AND p_through AND private.holiday_session_closed(ls.id)
       AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.student_id=o.student_id AND a.lesson_session_id=ls.id)
       AND (EXISTS (SELECT 1 FROM student_class_enrolments e WHERE e.student_id=o.student_id AND e.class_id=ls.class_id
                     AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date<=ls.session_date
                     AND (e.unenrolled_at IS NULL OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date>=ls.session_date))
         OR EXISTS (SELECT 1 FROM trial_bookings b WHERE b.student_id=o.student_id AND b.class_id=ls.class_id
                     AND b.session_date=ls.session_date AND b.cancelled_at IS NULL)
         OR EXISTS (SELECT 1 FROM makeup_bookings b WHERE b.student_id=o.student_id AND b.class_id=ls.class_id
                     AND b.session_date=ls.session_date AND b.cancelled_at IS NULL))
  )
  SELECT u.student_id,ls.class_id,ls.session_date FROM upcoming u JOIN lesson_sessions ls ON ls.id=u.lesson_session_id
    JOIN classes c ON c.id=ls.class_id
    JOIN parent_tenants pt ON pt.tenant_id=c.tenant_id AND pt.parent_id=current_parent_id() AND pt.is_active
   WHERE ls.session_date BETWEEN p_from AND p_through AND NOT tenant_suspended(c.tenant_id)
   ORDER BY ls.session_date,ls.class_id,u.student_id
$function$;
REVOKE ALL ON FUNCTION public.my_holiday_lessons(uuid[],date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.my_holiday_lessons(uuid[],date,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_day_holiday(p_tenant uuid, p_date date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  selected uuid[];
  v_dow   text := (ARRAY['monday','tuesday','wednesday','thursday','friday','saturday','sunday'])
                    [EXTRACT(ISODOW FROM p_date)::int];
  v_name  text;
  v_count integer;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to void a day for this business.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF private.use_open_lessons() AND NOT private.in_billing_review(p_tenant,'void') THEN
    RAISE EXCEPTION 'Review the change before confirming.' USING ERRCODE='PV003';
  END IF;
  IF private.use_open_lessons() THEN
    PERFORM private.lock_absences(p_tenant);
    SELECT holiday_classes INTO selected FROM private.billing_review WHERE school=p_tenant;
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
  WHERE c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected))
    AND c.day_of_week::text = v_dow
    AND (c.is_active OR (c.deactivated_at IS NOT NULL
         AND (c.deactivated_at AT TIME ZONE 'Asia/Singapore')::date >= p_date))
  ON CONFLICT (class_id, session_date) DO NOTHING;

  WITH sessions AS (
    SELECT ls.id AS session_id, ls.class_id
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
    WHERE ls.session_date = p_date
      AND c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected))
      AND (c.day_of_week::text = v_dow OR (private.use_open_lessons() AND ls.off_schedule_reason IS NOT NULL))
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
       WHERE selected IS NULL OR attendance.status<>'holiday'
    RETURNING lesson_session_id
  ), closures AS (
    INSERT INTO private.holiday_sessions(session_id)
    SELECT DISTINCT lesson_session_id FROM ins WHERE private.use_open_lessons()
    ON CONFLICT DO NOTHING
  )
  SELECT count(*) INTO v_count FROM ins;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
  VALUES (p_tenant, v_actor, 'holiday_voided', 'Tenant', p_tenant,
          jsonb_build_object('holiday_date', p_date, 'holiday_name', v_name, 'marks_voided', v_count) ||
            CASE WHEN selected IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('classes',selected) END);

  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.restore_day_holiday(p_tenant uuid, p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  selected uuid[];
  v_actor    uuid := auth.uid();
  v_name     text;
  v_children text;
  v_unpaid   text[] := '{}';
  v_dead     text[];
  v_invoiced text[];
  v_back     uuid[];
  v_apps     uuid[];
  v_restored integer;
  v_removed  integer;
  r          record;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to un-void a day for this business.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF private.use_open_lessons() AND NOT private.in_billing_review(p_tenant,'restore') THEN
    RAISE EXCEPTION 'Review the change before confirming.' USING ERRCODE='PV003';
  END IF;
  IF private.use_open_lessons() THEN
    PERFORM private.lock_absences(p_tenant);
    SELECT holiday_classes INTO selected FROM private.billing_review WHERE school=p_tenant;
  END IF;
  SELECT name INTO v_name FROM tenant_public_holidays
   WHERE tenant_id = p_tenant AND holiday_date = p_date
     FOR UPDATE;

  IF private.use_open_lessons() THEN
    IF EXISTS (SELECT 1 FROM billing_periods WHERE tenant_id = p_tenant AND billing_month = to_char(p_date,'YYYY-MM'))
       OR EXISTS (
         SELECT 1 FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
           JOIN classes c ON c.id=ls.class_id
          WHERE c.tenant_id=p_tenant AND (selected IS NULL OR c.id=ANY(selected)) AND ls.session_date=p_date AND a.status='holiday'
            AND (EXISTS (SELECT 1 FROM invoices i JOIN parent_students ps ON ps.parent_id=i.parent_id
                          WHERE i.tenant_id=p_tenant AND ps.student_id=a.student_id AND i.billing_month=to_char(p_date,'YYYY-MM')::bpchar)
              OR EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id=ls.id AND ii.student_id=a.student_id)
              OR EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id=p_tenant AND ss.student_id=a.student_id
                         AND ss.reversed_at IS NULL AND ss.settled_through>=p_date))) THEN
      RAISE EXCEPTION 'This day includes billed or settled lessons. Review the lessons individually.' USING ERRCODE='HD004';
    END IF;
  ELSIF private.absence_charging_used(p_tenant) THEN
    PERFORM private.lock_absences(p_tenant);
  END IF;

  PERFORM 1
     FROM attendance a
     JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
     JOIN classes c ON c.id = ls.class_id
    WHERE c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected)) AND ls.session_date = p_date AND a.status = 'holiday'
    ORDER BY a.lesson_session_id, a.student_id
      FOR UPDATE OF a;

  PERFORM 1
     FROM credit_notes cn
     JOIN lesson_sessions ls ON ls.id = cn.lesson_session_id
     JOIN classes c ON c.id = ls.class_id
    WHERE c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected)) AND ls.session_date = p_date AND cn.status <> 'reversed'
    ORDER BY cn.id
      FOR UPDATE OF cn;

  SELECT string_agg(DISTINCT s.full_name, ', ' ORDER BY s.full_name) INTO v_children
    FROM attendance a
    JOIN private.mark_before_holiday m ON m.attendance_id = a.id
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id
    JOIN students s ON s.id = a.student_id
    JOIN invoice_items ii ON ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id
    JOIN credit_notes cn ON cn.invoice_item_id = ii.id AND cn.status <> 'reversed'
   WHERE c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected)) AND ls.session_date = p_date AND a.status = 'holiday'
     AND m.status IN ('present', 'trial_paid')
     AND (cn.status <> 'available' OR cn.applied_to_invoice_id IS NOT NULL
          OR EXISTS (SELECT 1 FROM credit_applications ca
                      WHERE ca.credit_note_id = cn.id AND ca.reversed_at IS NULL));
  IF v_children IS NOT NULL THEN
    RAISE EXCEPTION
      'Nothing was restored. An invoice has already used the credit note for this day: %. Void that credit note first, then press Restore again.',
      v_children USING ERRCODE = 'HD002';
  END IF;

  IF NOT private.use_open_lessons() THEN
  FOR r IN
    SELECT a.lesson_session_id, a.student_id, s.full_name,
           pa.parent_package_id, pa.amount, pa.invoice_item_id,
           EXISTS (SELECT 1 FROM parent_packages pp
                    WHERE pp.id = pa.parent_package_id
                      AND EXISTS (SELECT 1 FROM parent_students ps
                                   WHERE ps.parent_id = pp.parent_id AND ps.student_id = a.student_id)
                      AND (pp.student_id IS NULL OR pp.student_id = a.student_id)
                      AND (pp.category_id IS NULL OR pp.category_id = COALESCE(
                             (SELECT mb.category_id FROM makeup_bookings mb
                               WHERE mb.student_id = a.student_id AND mb.class_id = c.id
                                 AND mb.session_date = p_date AND mb.cancelled_at IS NULL
                               ORDER BY mb.booked_at LIMIT 1),
                             c.category_id))
                      AND p_date >= pp.start_date
                      AND (pp.no_expiry OR p_date <= pp.expires_on)) AS may_use
      FROM attendance a
      JOIN private.mark_before_holiday m ON m.attendance_id = a.id
      JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
      JOIN classes c ON c.id = ls.class_id
      JOIN students s ON s.id = a.student_id
      JOIN package_applications pa ON pa.id = m.package_application_id
     WHERE c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected)) AND ls.session_date = p_date AND a.status = 'holiday'
       AND m.status IN ('present', 'trial_paid')
       AND (pa.invoice_item_id IS NOT NULL
            OR (NOT EXISTS (SELECT 1 FROM invoice_items ii
                             WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id)
                AND NOT EXISTS (SELECT 1 FROM student_settlements ss
                                 WHERE ss.tenant_id = p_tenant AND ss.student_id = a.student_id AND ss.reversed_at IS NULL
                                   AND ss.settled_through >= p_date AND ss.recorded_at > pa.reversed_at)))
     ORDER BY pa.parent_package_id, a.lesson_session_id, a.student_id
  LOOP
    UPDATE parent_packages
       SET value_remaining = value_remaining - r.amount
     WHERE id = r.parent_package_id AND r.may_use AND status = 'active' AND value_remaining >= r.amount;
    IF FOUND THEN
      INSERT INTO package_applications
        (parent_package_id, amount, invoice_item_id, lesson_session_id, student_id, lesson_date)
      VALUES (r.parent_package_id, r.amount, r.invoice_item_id,
              CASE WHEN r.invoice_item_id IS NULL THEN r.lesson_session_id END,
              CASE WHEN r.invoice_item_id IS NULL THEN r.student_id END,
              CASE WHEN r.invoice_item_id IS NULL THEN p_date END);
    ELSIF r.invoice_item_id IS NOT NULL THEN
      v_unpaid := v_unpaid || r.full_name;
    END IF;
  END LOOP;
  END IF;

  WITH upd AS (
    UPDATE attendance a
       SET status         = m.status,
           marked_by      = m.marked_by,
           marked_at      = m.marked_at,
           last_edited_by = m.last_edited_by,
           last_edited_at = m.last_edited_at,
           edit_reason    = m.edit_reason
      FROM private.mark_before_holiday m, lesson_sessions ls, classes c
     WHERE m.attendance_id = a.id
       AND a.lesson_session_id = ls.id
       AND ls.class_id = c.id
       AND c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected))
       AND ls.session_date = p_date
       AND a.status = 'holiday'
    RETURNING a.id, m.package_application_id
  )
  SELECT array_agg(id), array_agg(package_application_id), count(*) INTO v_back, v_apps, v_restored FROM upd;

  IF NOT private.use_open_lessons() THEN
  SELECT array_agg(DISTINCT x.full_name) FILTER (WHERE x.never_billed),
         COALESCE(array_agg(DISTINCT x.full_name) FILTER (WHERE x.had_package AND NOT x.never_billed), '{}')
    INTO v_dead, v_invoiced
    FROM (
      SELECT s.full_name, pa.id IS NOT NULL AS had_package,
             EXISTS (SELECT 1 FROM billing_periods bp
                      WHERE bp.tenant_id = p_tenant AND bp.billing_month = to_char(p_date, 'YYYY-MM'))
             OR EXISTS (SELECT 1 FROM student_settlements ss
                         WHERE ss.tenant_id = p_tenant AND ss.student_id = a.student_id AND ss.reversed_at IS NULL AND ss.settled_through >= p_date)
             OR (EXISTS (SELECT 1 FROM parent_students ps WHERE ps.student_id = a.student_id)
                 AND NOT EXISTS (
                   SELECT 1 FROM parent_students ps
                    WHERE ps.student_id = a.student_id
                      AND NOT EXISTS (SELECT 1 FROM invoices i
                                       WHERE i.tenant_id = p_tenant AND i.parent_id = ps.parent_id
                                         AND i.billing_month = to_char(p_date, 'YYYY-MM')))) AS never_billed
        FROM unnest(v_back, v_apps) b(mark, app)
        JOIN attendance a ON a.id = b.mark
        JOIN students s ON s.id = a.student_id
        LEFT JOIN package_applications pa ON pa.id = b.app
       WHERE a.status IN ('present', 'trial_paid')
         AND NOT EXISTS (SELECT 1 FROM invoice_items ii
                          WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id)
         AND NOT EXISTS (SELECT 1 FROM package_applications live
                          WHERE live.lesson_session_id = a.lesson_session_id AND live.student_id = a.student_id
                            AND live.reversed_at IS NULL)
         AND NOT EXISTS (SELECT 1 FROM student_settlements ss
                          WHERE ss.tenant_id = p_tenant AND ss.student_id = a.student_id AND ss.reversed_at IS NULL AND ss.settled_through >= p_date
                            AND (pa.id IS NULL OR ss.recorded_at > pa.reversed_at))
    ) x;
  v_unpaid := v_unpaid || v_dead;
  IF v_unpaid <> '{}' THEN
    SELECT string_agg(DISTINCT n, ', ' ORDER BY n) INTO v_children FROM unnest(v_unpaid) n;
    RAISE EXCEPTION
      'Nothing was restored. No package or later invoice would charge for this day: %. Mark that day''s lessons by hand, and collect for the children named here yourself.',
      v_children USING ERRCODE = 'HD003';
  END IF;

  ELSE
    v_invoiced := ARRAY[]::text[];
  END IF;

  WITH del AS (
    DELETE FROM attendance a
    USING lesson_sessions ls, classes c
    WHERE a.lesson_session_id = ls.id
      AND ls.class_id = c.id
      AND c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected))
      AND ls.session_date = p_date
      AND a.status = 'holiday'
    RETURNING 1
  )
  SELECT count(*) INTO v_removed FROM del;

  DELETE FROM private.holiday_sessions h USING lesson_sessions ls,classes c
   WHERE h.session_id=ls.id AND ls.class_id=c.id AND c.tenant_id=p_tenant
     AND ls.session_date=p_date AND (selected IS NULL OR c.id=ANY(selected));

  DELETE FROM lesson_sessions ls
  USING classes c
  WHERE ls.class_id = c.id
    AND c.tenant_id = p_tenant AND (selected IS NULL OR c.id=ANY(selected))
    AND ls.session_date = p_date
    AND ls.off_schedule_reason IS NULL
    AND ls.cancelled_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM private.lesson_waivers w WHERE w.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM attendance x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM invoice_items x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM package_applications x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM session_coaches x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM session_coach_absences x WHERE x.lesson_session_id = ls.id)
    AND NOT EXISTS (SELECT 1 FROM coach_payout_items x JOIN coach_payouts p ON p.id = x.payout_id
                     WHERE x.lesson_session_id = ls.id AND p.status = 'paid');

  IF v_restored + v_removed > 0 THEN
    INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
    VALUES (p_tenant, v_actor, 'holiday_restored', 'Tenant', p_tenant,
            jsonb_build_object('holiday_date', p_date, 'holiday_name', v_name,
                               'marks_restored', v_restored, 'marks_removed', v_removed) ||
            CASE WHEN selected IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('classes',selected) END);
  END IF;

  RETURN jsonb_build_object('restored', v_restored, 'unsaved', v_removed, 'invoiced', to_jsonb(v_invoiced));
END;
$function$;

CREATE OR REPLACE FUNCTION public.school_coverage_gaps(p_school uuid)
 RETURNS TABLE(parent_id uuid, family text, student_id uuid, child text, class_id uuid, title text, category_id uuid, next_day date, held uuid, expired boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT private.use_open_lessons() OR has_admin_area(p_school,'packages','edit') IS NOT TRUE
     OR tenant_suspended(p_school) IS NOT FALSE THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY
  WITH enrolled AS (
    SELECT s.id AS learner,s.full_name AS name,c.id AS grp,c.title,c.category_id,c.day_of_week,c.start_time,
           ps.parent_id AS payer,greatest(app_today(),(e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date) AS first_day
      FROM students s JOIN student_class_enrolments e ON e.student_id=s.id AND e.is_active
      JOIN classes c ON c.id=e.class_id AND c.is_active AND c.tenant_id=p_school
      JOIN parent_students ps ON ps.student_id=s.id
      JOIN parent_tenants pt ON pt.parent_id=ps.parent_id AND pt.tenant_id=p_school AND pt.is_active
     WHERE s.tenant_id=p_school AND s.is_active
  ), upcoming AS (
    SELECT e.*,n.day FROM enrolled e CROSS JOIN LATERAL (
      SELECT dates.day FROM (
        SELECT e.first_day+i AS day FROM generate_series(0,90) i
          WHERE lower(to_char(e.first_day+i,'FMDay'))=e.day_of_week::text
        UNION SELECT ls.session_date FROM lesson_sessions ls WHERE ls.class_id=e.grp AND ls.session_date>=e.first_day
      ) dates
      LEFT JOIN lesson_sessions ls ON ls.class_id=e.grp AND ls.session_date=dates.day
      WHERE ls.cancelled_at IS NULL AND (dates.day+coalesce(ls.start_time,e.start_time)) AT TIME ZONE 'Asia/Singapore'>app_now()
        AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.student_id=e.learner AND a.lesson_session_id=ls.id)
        AND NOT private.holiday_session_closed(ls.id)
      ORDER BY dates.day LIMIT 1
    ) n
  ), first_lessons AS (
    SELECT DISTINCT ON (u.learner,u.category_id) u.* FROM upcoming u ORDER BY u.learner,u.category_id,u.day,u.start_time,u.grp
  )
  SELECT u.payer,pr.full_name,u.learner,u.name,u.grp,u.title,u.category_id,u.day,last_pack.id,last_pack.expired
    FROM first_lessons u JOIN parents p ON p.id=u.payer JOIN profiles pr ON pr.id=p.profile_id
    CROSS JOIN LATERAL (
      SELECT pp.id,coalesce(pp.expires_on<u.day,false) AS expired
      FROM parent_packages pp
      WHERE pp.tenant_id=p_school AND pp.parent_id=u.payer AND pp.status='active'
        AND (pp.student_id IS NULL OR pp.student_id=u.learner) AND (pp.category_id IS NULL OR pp.category_id=u.category_id)
        AND pp.start_date<=u.day
      ORDER BY (pp.value_remaining>=pp.rate_per_lesson AND (pp.no_expiry OR pp.expires_on>=u.day)) DESC NULLS LAST,
               pp.confirmed_at DESC,pp.id DESC LIMIT 1
    ) last_pack
    JOIN parent_packages chosen ON chosen.id=last_pack.id
   WHERE (last_pack.expired OR chosen.value_remaining<chosen.rate_per_lesson)
     AND NOT EXISTS (SELECT 1 FROM private.individual_payment_choices a
       WHERE a.school=p_school AND a.held=last_pack.id AND a.student=u.learner AND a.category IS NOT DISTINCT FROM u.category_id)
   ORDER BY u.payer,u.learner,u.grp;
END;
$function$;
