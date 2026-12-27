CREATE OR REPLACE FUNCTION public.my_holiday_lessons(p_students uuid[], p_from date, p_through date)
 RETURNS TABLE(student_id uuid, class_id uuid, session_date date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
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
    JOIN parent_tenants pt ON pt.tenant_id=c.tenant_id AND pt.parent_id=current_parent_id()
   WHERE ls.session_date BETWEEN p_from AND p_through AND NOT tenant_suspended(c.tenant_id)
   ORDER BY ls.session_date,ls.class_id,u.student_id
$function$;

CREATE OR REPLACE FUNCTION private.holiday_session_closed(p_session uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM private.holiday_sessions h WHERE h.session_id=p_session
      AND (EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id=h.session_id AND a.status='holiday')
        OR NOT EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id=h.session_id))
  )
$function$;

CREATE OR REPLACE FUNCTION public.holiday_class_choices(p_school uuid, p_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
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
      (EXISTS(SELECT 1 FROM attendance a WHERE a.lesson_session_id=s.session AND a.status='holiday')
        OR private.holiday_session_closed(s.session)) AS can_restore
    FROM schedule s
  )
  SELECT coalesce(jsonb_agg(to_jsonb(l)-'session'-'scheduled' ORDER BY l.starts,l.title,l.id),'[]')
    INTO choices FROM listed l WHERE l.can_void OR l.can_restore;
  RETURN choices;
END;
$function$;

CREATE OR REPLACE FUNCTION private.funding_snapshot(p_school uuid, p_parents uuid[], p_new uuid, p_day date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH families AS MATERIALIZED (
    SELECT p.id AS parent,pr.full_name AS family FROM parents p JOIN profiles pr ON pr.id=p.profile_id
      WHERE p.id=ANY(p_parents)
  ), relevant AS MATERIALIZED (
    SELECT l.id,l.lesson_session_id,l.student_id,l.status,CASE WHEN l.parent_id=ANY(p_parents) THEN l.parent_id END AS parent_id,l.session_date,l.class_id,
           CASE WHEN l.disposition='closed' AND (l.status IN ('present','trial_paid') OR
                   (l.status='absent' AND EXISTS (SELECT 1 FROM absence_decisions d
                      WHERE d.attendance_id=l.id AND d.reason='charged_adhoc'))) THEN 'reported_late'
                ELSE l.disposition END AS disposition
      FROM private.lesson_charges(p_school,CASE WHEN p_day IS NULL THEN ARRAY(
        SELECT a.id FROM attendance a JOIN parent_students ps ON ps.student_id=a.student_id
          WHERE ps.parent_id=ANY(p_parents)
      ) ELSE ARRAY(
        SELECT a.id FROM classes c JOIN lesson_sessions ls ON ls.class_id=c.id
          JOIN attendance a ON a.lesson_session_id=ls.id
         WHERE c.tenant_id=p_school AND (ls.session_date=p_day OR NOT EXISTS (
           SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(ls.session_date,'YYYY-MM')
         ))
      ) END,NULL,NULL) l
     WHERE (l.parent_id=ANY(p_parents) OR (p_day IS NOT NULL AND l.session_date=p_day))
       AND (p_day IS NULL OR l.session_date=p_day OR NOT EXISTS (
         SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(l.session_date,'YYYY-MM')
       ))
  ), priced AS MATERIALIZED (
    SELECT l.id,COALESCE(tr.rate,r.price_per_lesson) AS amount FROM relevant l
    LEFT JOIN LATERAL (
      SELECT t.rate FROM trial_bookings b JOIN trial_rates t ON t.category_id=b.category_id AND t.tenant_id=p_school
       WHERE l.status='trial_paid' AND b.tenant_id=p_school AND b.class_id=l.class_id AND b.student_id=l.student_id
         AND b.session_date=l.session_date AND b.cancelled_at IS NULL AND t.effective_from<=l.session_date
       ORDER BY t.effective_from DESC LIMIT 1
    ) tr ON true
    LEFT JOIN makeup_bookings m ON l.status<>'trial_paid' AND m.tenant_id=p_school AND m.class_id=l.class_id
      AND m.student_id=l.student_id AND m.session_date=l.session_date AND m.cancelled_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM student_class_enrolments e WHERE e.student_id=l.student_id AND e.class_id=l.class_id
        AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date<=l.session_date
        AND (e.unenrolled_at IS NULL OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date>=l.session_date))
    CROSS JOIN LATERAL (SELECT COALESCE(m.home_class_id,l.class_id) AS id) source
    LEFT JOIN LATERAL class_rate_on(source.id,l.session_date) r ON true

     WHERE l.disposition IN ('invoice','reported_late','unclaimed')
  ), marks AS MATERIALIZED (
    SELECT d.*,f.family,CASE WHEN s.tenant_id=p_school THEN s.full_name ELSE 'Former student' END AS child,c.title,ls.start_time,
           CASE WHEN pa.parent_package_id=p_new THEN 'new' ELSE pa.parent_package_id::text END AS package,
           CASE WHEN d.disposition IN ('invoice','reported_late','unclaimed') THEN price.amount
                WHEN d.disposition='invoiced' THEN ii.amount-ii.referral_discount
                ELSE 0 END AS amount,
           coalesce(w.active,false) AS waived,w.changes,
           coalesce(notes.credit,0) AS issued_credit
      FROM relevant d LEFT JOIN families f ON f.parent=d.parent_id
      JOIN lesson_sessions ls ON ls.id=d.lesson_session_id JOIN classes c ON c.id=ls.class_id
      JOIN students s ON s.id=d.student_id
      LEFT JOIN package_applications pa ON pa.student_id=s.id AND pa.lesson_session_id=ls.id AND pa.reversed_at IS NULL
      LEFT JOIN invoice_items ii ON ii.student_id=s.id AND ii.lesson_session_id=ls.id
      LEFT JOIN LATERAL (SELECT bool_or(lw.reversed_at IS NULL) AS active,count(*) AS changes FROM private.lesson_waivers lw
                         WHERE lw.lesson_session_id=ls.id AND lw.student_id=s.id AND lw.tenant_id=p_school) w ON true
      LEFT JOIN LATERAL (SELECT sum(cn.amount) AS credit FROM credit_notes cn WHERE cn.invoice_item_id=ii.id AND cn.status<>'reversed') notes ON true
      LEFT JOIN priced price ON price.id=d.id
  ), billable AS (
    SELECT m.parent_id,jsonb_agg(jsonb_build_object('amount',m.amount,'session_date',m.session_date,'status',m.status)) AS lines
      FROM marks m WHERE m.disposition='invoice' GROUP BY m.parent_id
        HAVING count(m.amount)=count(*)
  ), entries AS (
    SELECT 'lesson:'||m.class_id||':'||m.session_date||':'||m.student_id AS key,
           (to_jsonb(m)-'id'-'lesson_session_id')||jsonb_build_object('kind','lesson') AS val FROM marks m
    UNION ALL
    SELECT 'closure:'||c.id||':'||ls.session_date,
      jsonb_build_object('kind','closure','class_id',c.id,'title',c.title,
                         'session_date',ls.session_date,'start_time',ls.start_time)
      FROM private.holiday_sessions h JOIN lesson_sessions ls ON ls.id=h.session_id
      JOIN classes c ON c.id=ls.class_id AND c.tenant_id=p_school
     WHERE ls.session_date=p_day AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id=h.session_id)
    UNION ALL
    SELECT 'package:'||CASE WHEN p.id=p_new THEN 'new' ELSE p.id::text END,
      jsonb_build_object('kind','package','parent_id',p.parent_id,'family',f.family,'name',p.name,
       'package',CASE WHEN p.id=p_new THEN 'new' ELSE p.id::text END,'student_id',p.student_id,'product',p.product_id,
       'status',p.status,'start_date',p.start_date,'expires_on',p.expires_on,'rate',p.rate_per_lesson,
       'remaining',p.value_remaining/p.rate_per_lesson,'payable',p.amount_payable,'discount',p.discount_amount)
      FROM parent_packages p JOIN families f ON f.parent=p.parent_id WHERE p.tenant_id=p_school
    UNION ALL
    SELECT 'invoice:'||f.parent||':'||i.billing_month,
       to_jsonb(i)||jsonb_build_object('kind','invoice','parent_id',f.parent,'family',f.family)
      FROM billable b JOIN families f ON f.parent=b.parent_id CROSS JOIN LATERAL private.invoice_projection(p_school,f.parent,b.lines) i
    UNION ALL
    SELECT 'balance:'||f.parent,jsonb_build_object('kind','balance','parent_id',f.parent,'family',f.family,
             'credit',coalesce(b.credit_balance,0),'debit',coalesce(b.debit_balance,0))
      FROM families f LEFT JOIN parent_tenant_balances b ON b.tenant_id=p_school AND b.parent_id=f.parent
  )
  SELECT coalesce(jsonb_object_agg(key,val),'{}') FROM entries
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
  v_closures integer;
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

  GET DIAGNOSTICS v_closures = ROW_COUNT;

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

  IF v_restored + v_removed + v_closures > 0 THEN
    INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
    VALUES (p_tenant, v_actor, 'holiday_restored', 'Tenant', p_tenant,
            jsonb_build_object('holiday_date', p_date, 'holiday_name', v_name,
                               'marks_restored', v_restored, 'marks_removed', v_removed) ||
            CASE WHEN selected IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('classes',selected) END);
  END IF;

  RETURN jsonb_build_object('restored', v_restored, 'unsaved', v_removed, 'invoiced', to_jsonb(v_invoiced));
END;
$function$;

CREATE OR REPLACE FUNCTION public.keep_voided_holiday()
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
        WHERE c.tenant_id = OLD.tenant_id
          AND ls.session_date = OLD.holiday_date
          AND (EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id=ls.id AND a.status='holiday')
            OR (private.use_open_lessons() AND private.holiday_session_closed(ls.id)))) THEN
    RAISE EXCEPTION 'The lessons on % are still voided. Press Restore first, then remove the holiday.',
      sg_date_label(OLD.holiday_date, 'FMDD Mon YYYY')
      USING ERRCODE = 'HD001';
  END IF;
  IF TG_OP = 'DELETE' OR (NEW.tenant_id, NEW.holiday_date) IS DISTINCT FROM (OLD.tenant_id, OLD.holiday_date) THEN
    DELETE FROM private.holiday_sessions h USING lesson_sessions ls, classes c
     WHERE h.session_id=ls.id AND c.id=ls.class_id AND c.tenant_id=OLD.tenant_id AND ls.session_date=OLD.holiday_date;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$function$;
