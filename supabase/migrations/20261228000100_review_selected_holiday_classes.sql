ALTER TABLE private.billing_review ADD COLUMN holiday_classes uuid[];

CREATE FUNCTION public.holiday_class_choices(p_school uuid,p_day date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  choices jsonb;
BEGIN
  IF (private.use_open_lessons() AND has_admin_area(p_school,'operations','edit') AND NOT tenant_suspended(p_school)
      AND EXISTS (SELECT 1 FROM tenant_public_holidays h WHERE h.tenant_id=p_school AND h.holiday_date=p_day)) IS NOT TRUE THEN
    RAISE EXCEPTION 'Holiday unavailable.' USING ERRCODE='42501';
  END IF;
  WITH schedule AS MATERIALIZED (
    SELECT c.id,c.title,coalesce(ls.start_time,c.start_time) AS starts,loc.name AS location,pr.full_name AS coach,
      ls.id AS session,
      (c.day_of_week::text=(ARRAY['monday','tuesday','wednesday','thursday','friday','saturday','sunday'])[extract(isodow FROM p_day)::integer]
       OR ls.off_schedule_reason IS NOT NULL)
       AND (c.is_active OR (c.deactivated_at AT TIME ZONE 'Asia/Singapore')::date>=p_day)
       AND ls.cancelled_at IS NULL AS scheduled
    FROM classes c LEFT JOIN lesson_sessions ls ON ls.class_id=c.id AND ls.session_date=p_day
      LEFT JOIN locations loc ON loc.id=c.location_id AND loc.tenant_id=p_school
      LEFT JOIN coaches coach ON coach.id=c.coach_id AND coach.tenant_id=p_school
      LEFT JOIN profiles pr ON pr.id=coach.profile_id
    WHERE c.tenant_id=p_school
  ), roster AS (
    SELECT s.id,e.student_id FROM schedule s JOIN student_class_enrolments e ON e.class_id=s.id
     WHERE s.scheduled AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date<=p_day
       AND (e.unenrolled_at IS NULL OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date>=p_day)
    UNION
    SELECT s.id,b.student_id FROM schedule s JOIN trial_bookings b ON b.class_id=s.id
     WHERE s.scheduled AND b.session_date=p_day AND b.cancelled_at IS NULL
    UNION
    SELECT s.id,b.student_id FROM schedule s JOIN makeup_bookings b ON b.class_id=s.id
     WHERE s.scheduled AND b.session_date=p_day AND b.cancelled_at IS NULL
  ), listed AS (
    SELECT s.*,
      EXISTS(SELECT 1 FROM roster r WHERE r.id=s.id AND NOT EXISTS(
        SELECT 1 FROM attendance a WHERE a.lesson_session_id=s.session AND a.student_id=r.student_id AND a.status='holiday')) AS can_void,
      EXISTS(SELECT 1 FROM attendance a WHERE a.lesson_session_id=s.session AND a.status='holiday') AS can_restore
    FROM schedule s
  )
  SELECT coalesce(jsonb_agg(to_jsonb(l)-'session'-'scheduled' ORDER BY l.starts,l.title,l.id),'[]')
    INTO choices FROM listed l WHERE l.can_void OR l.can_restore;
  RETURN choices;
END;
$function$;

REVOKE ALL ON FUNCTION public.holiday_class_choices(uuid,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.holiday_class_choices(uuid,date) TO authenticated;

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
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM ins;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
  VALUES (p_tenant, v_actor, 'holiday_voided', 'Tenant', p_tenant,
          jsonb_build_object('holiday_date', p_date, 'holiday_name', v_name, 'marks_voided', v_count,'classes',selected));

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
                               'marks_restored', v_restored, 'marks_removed', v_removed,'classes',selected));
  END IF;

  RETURN jsonb_build_object('restored', v_restored, 'unsaved', v_removed, 'invoiced', to_jsonb(v_invoiced));
END;
$function$;

CREATE OR REPLACE FUNCTION public.review_lesson_change(p_school uuid, p_action text, p_args jsonb, p_seen text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  actor uuid := auth.uid();
  selected uuid[];
  selection jsonb;
  family uuid;
  families uuid[];
  student uuid := (p_args->>'student')::uuid;
  lesson uuid := (p_args->>'session')::uuid;
  target_day date := (p_args->>'date')::date;
  package_id uuid;
  rev bigint;
  old_state jsonb;
  new_state jsonb;
  edits jsonb;
  recorded jsonb := '[]';
  proof text;
  needs_billing boolean;
  needs_packages boolean;
  billing boolean := has_admin_area(p_school,'billing','edit') IS TRUE;
  packages boolean := has_admin_area(p_school,'packages','edit') IS TRUE;
  operations boolean := has_admin_area(p_school,'operations','edit') IS TRUE;
BEGIN
  IF p_action NOT IN ('void','restore') THEN target_day:=NULL; END IF;
  IF p_action NOT IN ('waive','reverse','confirm_family','correct') THEN lesson:=NULL; END IF;
  IF actor IS NULL OR NOT (billing OR packages OR operations) OR tenant_suspended(p_school) IS NOT FALSE THEN
    RAISE EXCEPTION 'Admin access required.' USING ERRCODE='42501';
  END IF;
  IF NOT private.use_open_lessons() THEN RAISE EXCEPTION 'Billing review is not active.'; END IF;
  IF jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR p_action IS NULL THEN RAISE EXCEPTION 'Choose a billing action.'; END IF;
  PERFORM private.lock_absences(p_school);
  IF p_action IN ('void','restore') THEN
    IF NOT operations OR target_day IS NULL THEN RAISE EXCEPTION 'Operations edit required.' USING ERRCODE='42501'; END IF;
    IF p_args ? 'classes' THEN
      IF jsonb_typeof(p_args->'classes') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Reload the holiday and choose available classes.' USING ERRCODE='HD005';
      END IF;
      SELECT array_agg((choice->>'id')::uuid),jsonb_agg(choice ORDER BY choice->>'id') INTO selected,selection
        FROM jsonb_array_elements(holiday_class_choices(p_school,target_day)) choice
       WHERE (choice->>('can_'||p_action))::boolean AND (p_args->'classes') ? (choice->>'id');
      IF selected IS NULL OR cardinality(selected)<>jsonb_array_length(p_args->'classes') THEN
        RAISE EXCEPTION 'Reload the holiday and choose available classes.' USING ERRCODE='HD005';
      END IF;
    END IF;
    SELECT coalesce(jsonb_agg(x.name ORDER BY x.name),'[]') INTO recorded FROM (
      SELECT DISTINCT pr.full_name AS name FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
       JOIN classes c ON c.id=ls.class_id JOIN profiles pr ON pr.id IN (a.marked_by,a.last_edited_by)
      WHERE c.tenant_id=p_school AND ls.session_date=target_day AND a.status<>'holiday'
        AND (selected IS NULL OR c.id=ANY(selected))
    ) x;
    SELECT array_agg(parent_id) INTO families FROM parent_tenants WHERE tenant_id=p_school;
  ELSIF p_action='correct' THEN
    IF NOT operations THEN RAISE EXCEPTION 'Operations edit required.' USING ERRCODE='42501'; END IF;
    SELECT ls.session_date INTO target_day FROM lesson_sessions ls JOIN classes c ON c.id=ls.class_id
     WHERE c.tenant_id=p_school AND ls.id=lesson;
    IF target_day IS NULL THEN RAISE EXCEPTION 'Reload this lesson.' USING ERRCODE='42501'; END IF;
    SELECT array_agg(parent_id) INTO families FROM parent_tenants WHERE tenant_id=p_school;
  ELSIF p_action IN ('waive','reverse','confirm_family') THEN
    IF NOT (billing OR packages) OR (p_action='confirm_family' AND NOT (billing AND packages)) THEN
      RAISE EXCEPTION 'Financial access required.' USING ERRCODE='42501';
    END IF;
    SELECT ps.parent_id INTO family FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
      JOIN classes c ON c.id=ls.class_id JOIN parent_students ps ON ps.student_id=a.student_id
     JOIN parent_tenants pt ON pt.parent_id=ps.parent_id AND pt.tenant_id=p_school
     WHERE c.tenant_id=p_school AND ls.id=lesson AND a.student_id=student;
    IF p_action='confirm_family' AND (p_args->>'parent')::uuid IS DISTINCT FROM family THEN
      RAISE EXCEPTION 'The family changed. Review again.';
    END IF;
    families:=ARRAY[family];
  ELSIF p_action IN ('sale','carry','activate','extend','reconcile','reassign') THEN
    IF NOT packages THEN RAISE EXCEPTION 'Packages edit required.' USING ERRCODE='42501'; END IF;
    IF p_action IN ('sale','carry') THEN
      SELECT pt.parent_id INTO family FROM parent_tenants pt JOIN package_products pp ON pp.tenant_id=pt.tenant_id
       WHERE pt.tenant_id=p_school AND pt.parent_id=(p_args->>'parent')::uuid AND pp.id=(p_args->>'product')::uuid
         AND (student IS NULL OR EXISTS (SELECT 1 FROM students s JOIN parent_students ps ON ps.student_id=s.id
                 WHERE s.id=student AND s.tenant_id=p_school AND ps.parent_id=pt.parent_id));
    ELSE
      SELECT pp.parent_id INTO family FROM parent_packages pp WHERE pp.id=(p_args->>'package')::uuid AND pp.tenant_id=p_school;
    END IF;
    families:=ARRAY[family];
  ELSE
    RAISE EXCEPTION 'Unknown billing action.';
  END IF;
  IF family IS NULL AND p_action NOT IN ('void','restore','correct') THEN RAISE EXCEPTION 'Reload this record.' USING ERRCODE='42501'; END IF;
  INSERT INTO private.billing_review(school,operation,actor,tx,holiday_classes) VALUES(p_school,p_action,actor,pg_current_xact_id(),selected)
    ON CONFLICT(school) DO UPDATE SET operation=EXCLUDED.operation,actor=EXCLUDED.actor,tx=EXCLUDED.tx,holiday_classes=EXCLUDED.holiday_classes
    RETURNING revision INTO rev;
  old_state:=private.funding_snapshot(p_school,families,NULL,target_day);
  BEGIN
    package_id:=private.perform_lesson_change(p_school,p_action,p_args);
    new_state:=private.funding_snapshot(p_school,families,CASE WHEN p_action IN ('sale','carry') THEN package_id END,target_day);
    IF p_seen IS NULL THEN RAISE SQLSTATE 'PV001'; END IF;
  EXCEPTION WHEN SQLSTATE 'PV001' THEN
    IF p_seen IS NOT NULL OR new_state IS NULL THEN RAISE; END IF;
  END;
  IF p_action='confirm_family' THEN
    SELECT jsonb_object_agg(key,CASE WHEN value->>'kind'='lesson' AND value->>'student_id'=student::text
      AND EXISTS (SELECT 1 FROM lesson_sessions ls WHERE ls.id=lesson AND ls.class_id::text=value->>'class_id'
                   AND ls.session_date::text=value->>'session_date')
      AND value->>'disposition' IN ('free','waived') THEN value||'{"disposition":"unresolved"}'::jsonb ELSE value END)
      INTO old_state FROM jsonb_each(old_state);
  END IF;
  WITH changed AS (
    SELECT k,old_state->k AS prior,new_state->k AS proposed FROM jsonb_object_keys(old_state||new_state) k
      WHERE old_state->k IS DISTINCT FROM new_state->k
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('before',prior,'after',proposed) ORDER BY k),'[]'),
         coalesce(bool_or(k LIKE 'invoice:%' OR k LIKE 'balance:%' OR
                   prior->>'disposition' IN ('invoiced','settled') OR proposed->>'disposition' IN ('invoiced','settled') OR
                   (NOT packages AND (coalesce((prior->>'changes')::int,0)>0 OR coalesce((proposed->>'changes')::int,0)>0
                     OR prior->>'disposition'='waived' OR proposed->>'disposition'='waived')) OR
                   coalesce((prior->>'amount')::numeric,0)<>0 OR coalesce((proposed->>'amount')::numeric,0)<>0
                   OR coalesce((prior->>'issued_credit')::numeric,0)<>0 OR coalesce((proposed->>'issued_credit')::numeric,0)<>0),false),
         coalesce(bool_or(k LIKE 'package:%' OR prior->>'package' IS NOT NULL OR proposed->>'package' IS NOT NULL),false)
    INTO edits,needs_billing,needs_packages FROM changed;
  IF EXISTS (SELECT 1 FROM (SELECT key,value AS v FROM jsonb_each(old_state)
                   UNION ALL SELECT key,value FROM jsonb_each(new_state)) sides
     WHERE v->>'kind'='lesson' AND v->>'disposition' IN ('invoice','reported_late','unclaimed')
       AND (old_state->key IS DISTINCT FROM new_state->key OR (v->>'disposition'='invoice' AND v->>'parent_id' IN (
         SELECT e#>>'{before,parent_id}' FROM jsonb_array_elements(edits) e
         UNION SELECT e#>>'{after,parent_id}' FROM jsonb_array_elements(edits) e)))
       AND (v->>'amount' IS NULL OR (v->>'amount')::numeric<=0)) THEN
    RAISE EXCEPTION 'Set the missing lesson price before reviewing charges.' USING ERRCODE='PV005';
  END IF;
  IF (needs_billing AND NOT billing) OR (needs_packages AND NOT packages) THEN
    RAISE EXCEPTION 'Ask an admin with Billing and Packages edit access to review this change.' USING ERRCODE='42501';
  END IF;
  IF edits='[]' AND p_action<>'reconcile' THEN RAISE EXCEPTION 'Nothing changed. Refresh and try again.'; END IF;
  proof:=encode(extensions.digest(convert_to(jsonb_build_array(p_school,actor,p_action,p_args,rev,edits,recorded,selection)::text,'UTF8'),'sha256'),'hex');
  IF p_seen IS NOT NULL THEN
    IF proof<>p_seen THEN RAISE EXCEPTION 'The result has changed. Review the updated amounts.' USING ERRCODE='PV002'; END IF;
    INSERT INTO audit_log(actor_id,tenant_id,action,entity_type,entity_id,new_value)
      VALUES(actor,p_school,'lesson_change_confirmed',
             CASE WHEN package_id IS NOT NULL THEN 'parent_package' WHEN lesson IS NOT NULL THEN 'lesson_session' ELSE 'Tenant' END,
             coalesce(package_id,lesson,p_school),
             jsonb_build_object('operation',p_action,'review',proof,'changes',jsonb_array_length(edits)));
  END IF;
  IF p_seen IS NOT NULL AND p_action IN ('confirm_family','correct') THEN
    INSERT INTO private.review_reasons(school,actor,lesson,student,action,reason,recorded_at)
      VALUES(p_school,actor,lesson,student,p_action,p_args->>'reason',app_now());
  END IF;
  UPDATE private.billing_review SET operation=NULL,actor=NULL,tx=NULL,holiday_classes=NULL,
     revision=revision+CASE WHEN p_seen IS NULL THEN 0 ELSE 1 END WHERE school=p_school;
  RETURN jsonb_build_object('proof',proof,'changes',edits,'recorded_by',recorded,'classes',selection,'confirmed',p_seen IS NOT NULL,
    'package_id',CASE WHEN p_seen IS NOT NULL THEN package_id END);
END;
$function$;
