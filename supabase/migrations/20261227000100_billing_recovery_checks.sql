ALTER TABLE public.student_settlements ADD COLUMN expected_lessons integer, ADD COLUMN expected_from date;

CREATE OR REPLACE FUNCTION public.review_lesson_change(p_school uuid, p_action text, p_args jsonb, p_seen text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  actor uuid := auth.uid();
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
    SELECT coalesce(jsonb_agg(x.name ORDER BY x.name),'[]') INTO recorded FROM (
      SELECT DISTINCT pr.full_name AS name FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
       JOIN classes c ON c.id=ls.class_id JOIN profiles pr ON pr.id IN (a.marked_by,a.last_edited_by)
      WHERE c.tenant_id=p_school AND ls.session_date=target_day AND a.status<>'holiday'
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
  INSERT INTO private.billing_review(school,operation,actor,tx) VALUES(p_school,p_action,actor,pg_current_xact_id())
    ON CONFLICT(school) DO UPDATE SET operation=EXCLUDED.operation,actor=EXCLUDED.actor,tx=EXCLUDED.tx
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
  proof:=encode(extensions.digest(convert_to(jsonb_build_array(p_school,actor,p_action,p_args,rev,edits,recorded)::text,'UTF8'),'sha256'),'hex');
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
  UPDATE private.billing_review SET operation=NULL,actor=NULL,tx=NULL,
     revision=revision+CASE WHEN p_seen IS NULL THEN 0 ELSE 1 END WHERE school=p_school;
  RETURN jsonb_build_object('proof',proof,'changes',edits,'recorded_by',recorded,'confirmed',p_seen IS NOT NULL,
    'package_id',CASE WHEN p_seen IS NOT NULL THEN package_id END);
END;
$function$;

CREATE OR REPLACE FUNCTION public.package_month_funding(p_tenant uuid)
 RETURNS TABLE(billing_month text, drawn_lessons integer, waiting_lessons integer, unmarked_lessons integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(is_platform_admin() OR has_admin_area(p_tenant, 'billing', 'view'), false) THEN
    RAISE EXCEPTION 'not authorised to read this business''s billing months' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH marks AS (
    SELECT to_char(ls.session_date, 'YYYY-MM') AS m,
           count(*) FILTER (WHERE pa.id IS NOT NULL)::INTEGER AS drawn,
           count(*) FILTER (
             WHERE pa.id IS NULL
               AND NOT EXISTS (SELECT 1 FROM private.lesson_waivers w
                                WHERE w.tenant_id=p_tenant AND w.student_id=a.student_id
                                  AND w.lesson_session_id=a.lesson_session_id AND w.reversed_at IS NULL)
               AND NOT EXISTS (SELECT 1 FROM invoice_items ii
                                WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id)
               AND NOT EXISTS (SELECT 1 FROM private.settlement_lessons sl
                                 JOIN student_settlements ss ON ss.id = sl.settlement_id
                                WHERE sl.lesson_session_id = a.lesson_session_id
                                  AND ss.student_id = a.student_id AND ss.reversed_at IS NULL))::INTEGER AS waiting
      FROM attendance a
      JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
      JOIN classes c          ON c.id = ls.class_id
      LEFT JOIN package_applications pa
        ON pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
     WHERE c.tenant_id = p_tenant
       AND (a.status IN ('present', 'trial_paid')
            OR EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = a.id AND d.charged))
     GROUP BY 1
  ),
  unmarked AS (
    SELECT to_char(p.session_date, 'YYYY-MM') AS m, count(*)::INTEGER AS n
      FROM classes c
      CROSS JOIN LATERAL class_unmarked_lesson_pairs(c.id) p
     WHERE c.tenant_id = p_tenant
     GROUP BY 1
  )
  SELECT COALESCE(mk.m, u.m), COALESCE(mk.drawn, 0), COALESCE(mk.waiting, 0), COALESCE(u.n, 0)
    FROM marks mk
    FULL OUTER JOIN unmarked u ON u.m = mk.m
   ORDER BY 1;
END;
$function$;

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

  IF private.use_open_lessons() AND NOT private.in_billing_review(p_tenant,'void') THEN
    RAISE EXCEPTION 'Review the change before confirming.' USING ERRCODE='PV003';
  END IF;
  IF private.use_open_lessons() THEN
    PERFORM private.lock_absences(p_tenant);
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
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM ins;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
  VALUES (p_tenant, v_actor, 'holiday_voided', 'Tenant', p_tenant,
          jsonb_build_object('holiday_date', p_date, 'holiday_name', v_name, 'marks_voided', v_count));

  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_package_refund(p_package uuid, p_amount numeric, p_refunded_on date, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_pp        parent_packages%ROWTYPE;
  v_paid_on   DATE;
  v_id        UUID;
  v_note      TEXT := NULLIF(btrim(p_note), '');
BEGIN
  IF private.use_open_lessons() THEN
    PERFORM private.lock_absences(x.tenant_id) FROM parent_packages x
     WHERE x.id=p_package AND (is_platform_admin() OR has_admin_area(x.tenant_id,'packages','edit'));
  END IF;
  SELECT * INTO v_pp FROM parent_packages WHERE id = p_package FOR UPDATE;
  IF v_pp.id IS NULL THEN
    RAISE EXCEPTION 'That package could not be found.';
  END IF;

  IF NOT (is_platform_admin() OR has_admin_area(v_pp.tenant_id, 'packages'::admin_area, 'edit'::admin_level)) THEN
    RAISE EXCEPTION 'Your role cannot record refunds for this business.';
  END IF;

  IF v_pp.status <> 'cancelled' OR v_pp.confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Only a cancelled package that was paid for can be refunded.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Enter a refund amount above S$0.';
  END IF;
  IF p_amount <> round(p_amount, 2) THEN
    RAISE EXCEPTION 'A refund amount can have at most two decimal places.';
  END IF;
  IF v_pp.carried_over_start IS NOT NULL THEN
    IF p_amount > v_pp.value_remaining THEN
      RAISE EXCEPTION 'A refund cannot be more than the value left on the package (S$%).', to_char(v_pp.value_remaining, 'FM999999990.00');
    END IF;
  ELSIF p_amount > v_pp.amount_payable THEN
    RAISE EXCEPTION 'A refund cannot be more than the family paid (S$%).', to_char(v_pp.amount_payable, 'FM999999990.00');
  END IF;

  v_paid_on := (v_pp.confirmed_at AT TIME ZONE 'Asia/Singapore')::date;
  IF p_refunded_on IS NULL THEN
    RAISE EXCEPTION 'Choose the date the refund was paid.';
  END IF;
  IF p_refunded_on > today_sg() THEN
    RAISE EXCEPTION 'A refund cannot be dated in the future.';
  END IF;
  IF p_refunded_on < v_paid_on THEN
    RAISE EXCEPTION 'A refund cannot be dated before the package was paid (%).', sg_date_label(v_paid_on, 'FMDD Mon YYYY');
  END IF;
  IF EXISTS (SELECT 1 FROM billing_periods bp
              WHERE bp.tenant_id = v_pp.tenant_id
                AND bp.billing_month = to_char(p_refunded_on, 'YYYY-MM')) THEN
    RAISE EXCEPTION 'That month is closed — refunds can only be dated in an open month.';
  END IF;

  IF EXISTS (SELECT 1 FROM package_refunds pr WHERE pr.parent_package_id = v_pp.id AND pr.reversed_at IS NULL) THEN
    RAISE EXCEPTION 'This package already has a refund recorded. Reverse it first to record a different one.';
  END IF;

  INSERT INTO package_refunds (tenant_id, parent_package_id, amount, refunded_on, note, recorded_by)
  VALUES (v_pp.tenant_id, v_pp.id, p_amount, p_refunded_on, v_note, auth.uid())
  RETURNING id INTO v_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (auth.uid(), 'package_refund', 'parent_package', v_pp.id,
          jsonb_build_object('refund_id', v_id, 'amount', p_amount, 'refunded_on', p_refunded_on, 'note', v_note));

  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.reverse_package_refund(p_refund uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_r package_refunds%ROWTYPE;
BEGIN
  IF private.use_open_lessons() THEN
    PERFORM private.lock_absences(x.tenant_id) FROM package_refunds x
     WHERE x.id=p_refund AND (is_platform_admin() OR has_admin_area(x.tenant_id,'packages','edit'));
  END IF;
  SELECT * INTO v_r FROM package_refunds WHERE id = p_refund FOR UPDATE;
  IF v_r.id IS NULL THEN
    RAISE EXCEPTION 'That refund could not be found.';
  END IF;

  IF NOT (is_platform_admin() OR has_admin_area(v_r.tenant_id, 'packages'::admin_area, 'edit'::admin_level)) THEN
    RAISE EXCEPTION 'Your role cannot reverse refunds for this business.';
  END IF;

  IF v_r.reversed_at IS NOT NULL THEN
    RAISE EXCEPTION 'This refund has already been reversed.';
  END IF;

  IF EXISTS (SELECT 1 FROM billing_periods bp
              WHERE bp.tenant_id = v_r.tenant_id
                AND bp.billing_month = to_char(v_r.refunded_on, 'YYYY-MM')) THEN
    RAISE EXCEPTION 'That refund''s month is closed — it can no longer be reversed.';
  END IF;

  UPDATE package_refunds SET reversed_at = now(), reversed_by = auth.uid() WHERE id = v_r.id; -- clock: stamp

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, old_value)
  VALUES (auth.uid(), 'package_refund_reversed', 'parent_package', v_r.parent_package_id,
          jsonb_build_object('refund_id', v_r.id, 'amount', v_r.amount, 'refunded_on', v_r.refunded_on));
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_settlement_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM students s WHERE s.id = NEW.student_id AND s.tenant_id = NEW.tenant_id)
     AND NOT EXISTS (SELECT 1 FROM attendance a
                       JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
                       JOIN classes c ON c.id = ls.class_id
                      WHERE a.student_id = NEW.student_id AND c.tenant_id = NEW.tenant_id) THEN
    RAISE EXCEPTION 'that child has never been at this school' USING ERRCODE = 'check_violation';
  END IF;
  IF private.use_open_lessons() THEN
    PERFORM private.lock_absences(NEW.tenant_id);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.record_settlement_lessons()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_after date := '-infinity';
  active boolean := private.use_open_lessons();
  admin_entry boolean := current_setting('role',true)='authenticated' AND TG_OP='INSERT';
  closed boolean := active AND EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=NEW.tenant_id
                                       AND bp.billing_month=to_char(NEW.settled_through,'YYYY-MM'));
BEGIN
  IF active AND TG_OP='UPDATE'
     AND NOT pg_try_advisory_xact_lock(hashtextextended('absence_charges:' || NEW.tenant_id::text,0)) THEN
    RAISE EXCEPTION 'Lesson charges are being updated. Please retry.' USING ERRCODE='40001';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    v_after := OLD.settled_through;
    DELETE FROM private.settlement_lessons sl
     USING lesson_sessions ls
     WHERE sl.settlement_id = NEW.id AND ls.id = sl.lesson_session_id AND ls.session_date > NEW.settled_through;
  END IF;

  INSERT INTO private.settlement_lessons (settlement_id, lesson_session_id)
  SELECT NEW.id, a.lesson_session_id
    FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id
   WHERE a.student_id = NEW.student_id
     AND c.tenant_id = NEW.tenant_id
     AND ls.session_date > v_after
     AND ls.session_date <= NEW.settled_through
     AND (NOT active OR (
       NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.student_id=a.student_id AND ii.lesson_session_id=ls.id)
       AND NOT EXISTS (SELECT 1 FROM package_applications pa WHERE pa.student_id=a.student_id
                         AND pa.lesson_session_id=ls.id AND pa.reversed_at IS NULL)
       AND (NOT admin_entry OR CASE WHEN closed THEN
         to_char(ls.session_date,'YYYY-MM')=to_char(NEW.settled_through,'YYYY-MM')
         ELSE NOT EXISTS (SELECT 1 FROM parent_students ps WHERE ps.student_id=NEW.student_id) END)
     ))
     AND NOT EXISTS (SELECT 1 FROM private.lesson_waivers w WHERE w.student_id=a.student_id
                    AND w.lesson_session_id=a.lesson_session_id AND w.reversed_at IS NULL)
    AND (a.status IN ('present', 'trial_paid')
          OR EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = a.id AND d.reason = 'charged_adhoc'))
     AND (to_char(ls.session_date, 'YYYY-MM') = to_char(NEW.settled_through, 'YYYY-MM')
          OR NOT EXISTS (SELECT 1 FROM billing_periods bp
                          WHERE bp.tenant_id = NEW.tenant_id AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM')))
     AND NOT EXISTS (SELECT 1 FROM private.settlement_lessons sl
                       JOIN student_settlements ss ON ss.id = sl.settlement_id
                      WHERE sl.lesson_session_id = a.lesson_session_id
                        AND ss.student_id = a.student_id AND ss.reversed_at IS NULL);
  IF active AND TG_OP='INSERT' AND NEW.reversed_at IS NULL AND (
     (admin_entry AND NOT EXISTS (
       SELECT 1 FROM private.settlement_lessons sl JOIN lesson_sessions ls ON ls.id=sl.lesson_session_id
        WHERE sl.settlement_id=NEW.id
       HAVING count(*)=NEW.expected_lessons AND min(ls.session_date)=NEW.expected_from
          AND max(ls.session_date)=NEW.settled_through))
     OR (NOT FOUND AND (closed
          OR EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id=NEW.tenant_id
                     AND ss.student_id=NEW.student_id AND ss.id<>NEW.id AND ss.reversed_at IS NULL
                     AND ss.settled_through>=NEW.settled_through)))) THEN
    RAISE EXCEPTION 'These lessons have changed. Refresh the list before saving.' USING ERRCODE='ST001';
  END IF;
  RETURN NULL;
END;
$function$;
