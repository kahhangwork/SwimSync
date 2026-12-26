BEGIN;
LOCK TABLE private.billing_release IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF private.use_open_lessons() OR EXISTS (SELECT 1 FROM private.mark_facts WHERE marked_unclaimed) THEN
    RAISE EXCEPTION 'Keep the compatible billing version after activation.';
  END IF;
END;
$$;
CREATE OR REPLACE FUNCTION private.eligible_marks(p_school uuid, p_students uuid[], p_only uuid)
 RETURNS TABLE(mark uuid, session uuid, student uuid, parent uuid, lesson_date date, starts_at timestamp with time zone, category uuid, missed boolean, exemption text, held uuid, amount numeric, review_family boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT a.id, ls.id, a.student_id, ps.parent_id, ls.session_date,
         COALESCE(f.starts_at, d.starts_at, (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore'),
         COALESCE(pp.category_id, CASE WHEN f.step>0 THEN f.category_id END, original.category_id, f.category_id, CASE WHEN f.attendance_id IS NULL
           THEN private.lesson_category(a.student_id, c.id, ls.session_date) ELSE f.category_id END),
         a.status = 'absent',
         CASE WHEN w.id IS NOT NULL THEN 'undone'
              WHEN d.undone_at IS NOT NULL AND NOT EXISTS (
                SELECT 1 FROM private.lesson_waivers prior WHERE prior.tenant_id = p_school
                  AND prior.lesson_session_id = ls.id AND prior.student_id = a.student_id) THEN 'undone'
              WHEN a.status <> 'absent' THEN NULL
              WHEN d.reason IN ('undone','settled_outside') THEN COALESCE(d.kept_reason, (
                SELECT x.reason FROM private.absence_free_reason(p_school, a.student_id, c.id,
                  ls.session_date, d.starts_at, d.first_marked_at) x))
              WHEN d.reason IN ('charged_adhoc','charged_package','dated_package','package_ended') THEN NULL
              ELSE COALESCE(d.reason,'setting_off') END,
         pa.parent_package_id, pa.amount,
         CASE
           WHEN pa.id IS NOT NULL AND (pp.tenant_id <> p_school OR pp.parent_id <> ps.parent_id
                OR (pp.student_id IS NOT NULL AND pp.student_id <> a.student_id)) THEN true
           WHEN f.parent_id IS NOT NULL AND f.parent_id <> ps.parent_id THEN true
           WHEN original.parent_id IS NOT NULL THEN original.parent_id <> ps.parent_id
           ELSE (ps.created_at <= a.marked_at) IS NOT TRUE
         END
  FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id AND c.tenant_id = p_school
    JOIN students s ON s.id = a.student_id AND s.tenant_id = p_school
    JOIN parent_students ps ON ps.student_id = a.student_id
    LEFT JOIN private.mark_facts f ON f.attendance_id = a.id
    LEFT JOIN absence_decisions d ON d.attendance_id = a.id AND d.tenant_id = p_school
    LEFT JOIN private.lesson_waivers w ON w.lesson_session_id = ls.id AND w.student_id = a.student_id
         AND w.tenant_id = p_school AND w.reversed_at IS NULL
    LEFT JOIN package_applications pa ON pa.lesson_session_id = ls.id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
    LEFT JOIN parent_packages pp ON pp.id = pa.parent_package_id
    LEFT JOIN LATERAL (
      SELECT first_pack.parent_id, first_pack.category_id
        FROM package_applications first_draw
        JOIN parent_packages first_pack ON first_pack.id = first_draw.parent_package_id
       WHERE first_draw.lesson_session_id = ls.id AND first_draw.student_id = a.student_id
         AND first_pack.tenant_id = p_school
       ORDER BY first_draw.applied_at, first_draw.id LIMIT 1
    ) original ON true
  WHERE ps.parent_id IN (SELECT family.parent_id FROM parent_students family
                         JOIN students mine ON mine.id = family.student_id AND mine.tenant_id = p_school
                        WHERE family.student_id = ANY(p_students))
    AND a.status IN ('present','trial_paid','absent')
    AND (pa.id IS NULL OR pp.status = 'active')
    AND ((p_only IS NOT NULL AND a.id=p_only) OR (p_only IS NULL
    AND NOT EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id = p_school AND bp.billing_month = to_char(ls.session_date,'YYYY-MM'))
    AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.tenant_id = p_school AND i.parent_id = ps.parent_id
                    AND i.billing_month = to_char(ls.session_date,'YYYY-MM')::bpchar)
    ))
    AND NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = ls.id AND ii.student_id = a.student_id)
    AND NOT EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id = p_school AND ss.student_id = a.student_id
                    AND ss.reversed_at IS NULL AND (ss.settled_through >= ls.session_date OR EXISTS (
                      SELECT 1 FROM private.settlement_lessons sl WHERE sl.settlement_id = ss.id AND sl.lesson_session_id = ls.id)))
$function$;

CREATE OR REPLACE FUNCTION private.settle_open_marks(p_school uuid, p_changed jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  k record;
  d absence_decisions%ROWTYPE;
  w private.lesson_waivers%ROWTYPE;
  free record;
  first_mark timestamptz;
  why text;
  before_charge boolean;
  after_charge boolean;
  students_changed uuid[];
BEGIN
  PERFORM private.lock_absences(p_school);
  WITH marks AS (
    SELECT * FROM jsonb_to_recordset(p_changed) x(student_id uuid,lesson_session_id uuid)
  )
  SELECT array_agg(student_id) INTO students_changed FROM (
    SELECT student_id FROM marks
    UNION
    SELECT ps.student_id FROM marks m
      JOIN package_applications pa ON pa.student_id=m.student_id AND pa.lesson_session_id=m.lesson_session_id AND pa.reversed_at IS NULL
      JOIN parent_packages pp ON pp.id=pa.parent_package_id AND pp.tenant_id=p_school
      JOIN parent_students ps ON ps.parent_id=pp.parent_id
  ) affected;
  FOR k IN
    SELECT x.*, ls.class_id, ls.session_date,
           (ls.session_date+ls.start_time) AT TIME ZONE 'Asia/Singapore' AS scheduled,
           f.starts_at,
           (SELECT pa.parent_package_id FROM package_applications pa WHERE pa.student_id=x.student_id
             AND pa.lesson_session_id=ls.id AND pa.reversed_at IS NULL) AS held,
           (EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(ls.session_date,'YYYY-MM'))
             OR EXISTS (SELECT 1 FROM invoices i JOIN parent_students ps ON ps.parent_id=i.parent_id
                          WHERE i.tenant_id=p_school AND ps.student_id=x.student_id AND i.billing_month=to_char(ls.session_date,'YYYY-MM')::bpchar)) AS closed,
           EXISTS (SELECT 1 FROM package_applications use_now JOIN parent_packages pp ON pp.id=use_now.parent_package_id
                    WHERE use_now.lesson_session_id=ls.id AND use_now.student_id=x.student_id AND use_now.reversed_at IS NULL
                      AND NOT private.package_undated_at(pp.id, pp.no_expiry, (ls.session_date+ls.start_time) AT TIME ZONE 'Asia/Singapore')) AS dated,
           EXISTS (SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id=ls.id AND pa.student_id=x.student_id
                      AND pa.reversed_at IS NULL) AS funded
      FROM jsonb_to_recordset(p_changed) x(attendance_id uuid, lesson_session_id uuid, student_id uuid,
                      old_status attendance_status, new_status attendance_status, edit_reason text)
      JOIN lesson_sessions ls ON ls.id=x.lesson_session_id
      JOIN classes c ON c.id=ls.class_id AND c.tenant_id=p_school
      JOIN students s ON s.id=x.student_id
      LEFT JOIN private.mark_facts f ON f.attendance_id=x.attendance_id
     ORDER BY ls.session_date,ls.start_time,x.student_id,x.lesson_session_id
  LOOP
    SELECT * INTO d FROM absence_decisions WHERE attendance_id=k.attendance_id;
    SELECT * INTO w FROM private.lesson_waivers WHERE tenant_id=p_school AND lesson_session_id=k.lesson_session_id
       AND student_id=k.student_id AND reversed_at IS NULL;
    before_charge := w.id IS NULL AND (k.old_status IN ('present','trial_paid') OR (k.old_status='absent' AND COALESCE(d.charged,false)));
    IF k.starts_at IS NULL AND k.new_status IS NOT NULL
        AND (k.new_status IN ('present','trial_paid','absent') OR k.old_status IN ('present','trial_paid','absent')) THEN
      PERFORM private.save_old_mark_facts(k.attendance_id,CASE WHEN k.new_status IN ('present','trial_paid','absent')
                                                    THEN k.new_status ELSE k.old_status END);
      IF k.funded THEN
        UPDATE private.mark_facts f SET category_id=pp.category_id,parent_id=pp.parent_id
          FROM package_applications pa JOIN parent_packages pp ON pp.id=pa.parent_package_id
         WHERE pa.lesson_session_id=k.lesson_session_id AND pa.student_id=k.student_id AND pa.reversed_at IS NULL
           AND f.attendance_id=k.attendance_id AND pp.category_id IS NOT NULL;
      END IF;
    END IF;
    IF k.funded AND k.new_status='absent' AND k.old_status IS DISTINCT FROM 'absent'
       AND EXISTS (SELECT 1 FROM parent_packages pp WHERE pp.id=k.held AND pp.status='active')
       AND NOT private.may_use_package(k.held,k.student_id) THEN
      PERFORM package_return_for(k.lesson_session_id,k.student_id);
      k.funded := false;
      k.dated := false;
    END IF;
    IF k.starts_at IS NULL OR d.attendance_id IS NULL OR (d.reason='not_missed' AND d.decided_at < d.starts_at) THEN
      k.starts_at := k.scheduled;
      UPDATE private.mark_facts SET starts_at=k.scheduled WHERE attendance_id=k.attendance_id AND starts_at<>k.scheduled;
    END IF;
    IF k.new_status='absent' THEN
      first_mark := COALESCE(d.first_marked_at,app_now());
      SELECT * INTO free FROM private.absence_free_reason(p_school,k.student_id,k.class_id,k.session_date,k.starts_at,first_mark);
      why := CASE
        WHEN w.id IS NOT NULL THEN 'undone'
        WHEN d.reason IN ('no_parent','trial','notice_in_time','marked_early','lesson_cancelled') THEN d.reason
        WHEN d.kept_reason IS NOT NULL THEN d.kept_reason
        WHEN free.reason='settled_outside' AND k.old_status='absent' THEN COALESCE(d.reason,free.reason)
        ELSE COALESCE(free.reason, CASE WHEN k.dated THEN 'dated_package' WHEN k.funded THEN 'charged_package' ELSE 'charged_adhoc' END) END;
      INSERT INTO absence_decisions(attendance_id,tenant_id,lesson_session_id,student_id,starts_at,first_marked_at,
          reason,parent_package_id,notice_hours,deadline,undone_at,undone_by,undone_reason)
      VALUES (k.attendance_id,p_school,k.lesson_session_id,k.student_id,k.starts_at,first_mark,
          why, CASE WHEN why='charged_package' THEN (SELECT pa.parent_package_id FROM package_applications pa
            WHERE pa.lesson_session_id=k.lesson_session_id AND pa.student_id=k.student_id AND pa.reversed_at IS NULL) END,
          free.hours,free.deadline,w.granted_at,w.granted_by,w.reason)
      ON CONFLICT (attendance_id) DO UPDATE SET
        reason=EXCLUDED.reason,parent_package_id=EXCLUDED.parent_package_id,starts_at=EXCLUDED.starts_at,
        notice_hours=EXCLUDED.notice_hours,deadline=EXCLUDED.deadline,decided_at=app_now(),undone_at=EXCLUDED.undone_at,
        undone_by=EXCLUDED.undone_by,undone_reason=EXCLUDED.undone_reason;
      after_charge := why IN ('charged_adhoc','charged_package');
    ELSE
      UPDATE absence_decisions SET reason='not_missed',parent_package_id=NULL,decided_at=app_now(),
          kept_reason=CASE WHEN reason IN ('no_parent','trial','notice_in_time') THEN reason ELSE kept_reason END
        WHERE attendance_id=k.attendance_id AND reason<>'not_missed';
      after_charge := w.id IS NULL AND COALESCE(k.new_status IN ('present','trial_paid'),false);
    END IF;
    IF k.funded AND NOT after_charge THEN
      PERFORM package_return_for(k.lesson_session_id,k.student_id);
    END IF;
    IF k.closed AND NOT k.funded AND after_charge AND k.old_status IS DISTINCT FROM k.new_status THEN
      PERFORM private.redistribute_open_lessons(p_school,ARRAY[k.student_id],k.attendance_id);
    END IF;
    IF k.old_status IS NOT NULL AND k.new_status IS NOT NULL AND before_charge IS DISTINCT FROM after_charge THEN
      PERFORM private.settle_lesson_credit(k.lesson_session_id,k.student_id,before_charge,after_charge,k.old_status,k.new_status,k.edit_reason);
    END IF;
  END LOOP;
  PERFORM private.redistribute_open_lessons(p_school,students_changed);
END;
$function$;

CREATE OR REPLACE FUNCTION private.change_lesson_waiver(p_school uuid, p_session uuid, p_student uuid, p_reason text, p_reverse uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  actor uuid := auth.uid();
  mark attendance%ROWTYPE;
  waiver_id uuid;
  on_invoice boolean;
  from_package boolean;
  lesson_day date;
BEGIN
  IF actor IS NULL OR NOT private.use_open_lessons() OR
     (has_admin_area(p_school,'packages','edit') OR has_admin_area(p_school,'billing','edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'You cannot change this charge.' USING ERRCODE='42501';
  END IF;
  IF COALESCE(p_reason,'') !~ '[^[:space:]]' THEN
    RAISE EXCEPTION 'Give a reason for the change.' USING ERRCODE='23514';
  END IF;
  PERFORM private.lock_absences(p_school);
  SELECT a.* INTO mark FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
    JOIN classes c ON c.id=ls.class_id AND c.tenant_id=p_school
    JOIN students s ON s.id=a.student_id AND s.tenant_id=p_school
   WHERE a.lesson_session_id=p_session AND a.student_id=p_student AND a.status IN ('present','trial_paid','absent')
     FOR UPDATE OF a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reload the lesson.' USING ERRCODE='AB002';
  END IF;
  SELECT session_date INTO lesson_day FROM lesson_sessions WHERE id=p_session;
  SELECT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id=p_session AND ii.student_id=p_student),
         EXISTS (SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id=p_session AND pa.student_id=p_student AND pa.reversed_at IS NULL)
    INTO on_invoice,from_package;
  IF EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id=p_school AND ss.student_id=p_student
             AND ss.reversed_at IS NULL AND ss.settled_through>=lesson_day) THEN
    RAISE EXCEPTION 'Review the outside settlement first.' USING ERRCODE='AB002';
  END IF;
  IF p_reverse IS NULL THEN
    PERFORM private.require_undo_absence(p_school,CASE WHEN from_package THEN 'charged_package' ELSE 'charged_adhoc' END);
    IF EXISTS (SELECT 1 FROM private.lesson_waivers WHERE lesson_session_id=p_session AND student_id=p_student AND reversed_at IS NULL)
      OR (mark.status='absent' AND NOT EXISTS (SELECT 1 FROM absence_decisions WHERE attendance_id=mark.id AND charged)) THEN
      RAISE EXCEPTION 'This lesson is no longer charged.' USING ERRCODE='AB002';
    END IF;
    INSERT INTO private.lesson_waivers(tenant_id,lesson_session_id,student_id,granted_at,granted_by,reason)
    VALUES(p_school,p_session,p_student,app_now(),actor,btrim(p_reason)) RETURNING id INTO waiver_id;
    IF on_invoice THEN
      PERFORM private.settle_lesson_credit(p_session,p_student,true,false,mark.status,mark.status,'The school waived the lesson fee.');
    ELSIF from_package THEN
      PERFORM package_return_for(p_session,p_student);
    END IF;
    UPDATE absence_decisions SET reason='undone',parent_package_id=NULL,decided_at=app_now(),
            undone_by=actor,undone_at=app_now(),undone_reason=btrim(p_reason)
      WHERE attendance_id=mark.id AND mark.status='absent';
  ELSE
    IF NOT EXISTS (SELECT 1 FROM private.open_lesson_marks(p_school,ARRAY[p_student]) m
                  WHERE m.mark=mark.id AND NOT m.review_family) THEN
      RAISE EXCEPTION 'Only open lessons can have a waiver reversed.' USING ERRCODE='AB002';
    END IF;
    UPDATE private.lesson_waivers SET reversed_at=app_now(),reversed_by=actor,reversal_reason=btrim(p_reason)
      WHERE id=p_reverse AND tenant_id=p_school AND student_id=p_student AND lesson_session_id=p_session AND reversed_at IS NULL
      RETURNING id INTO waiver_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Reload the waiver.' USING ERRCODE='AB002'; END IF;
    UPDATE absence_decisions SET undone_at=NULL,undone_by=NULL,undone_reason=NULL
      WHERE attendance_id=mark.id AND reason='not_missed';
  END IF;
  PERFORM private.redistribute_open_lessons(p_school,ARRAY[p_student]);
  IF p_reverse IS NOT NULL THEN
    PERFORM private.require_undo_absence(p_school,CASE WHEN EXISTS (
        SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id=p_session AND pa.student_id=p_student AND pa.reversed_at IS NULL)
        THEN 'charged_package' ELSE 'charged_adhoc' END);
  END IF;
  INSERT INTO audit_log(actor_id,action,entity_type,entity_id,tenant_id,new_value)
    VALUES(actor,CASE WHEN p_reverse IS NULL THEN 'lesson_waived' ELSE 'lesson_waiver_reversed' END,
      'lesson_session',p_session,p_school,jsonb_build_object('student_id',p_student,'waiver_id',waiver_id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.unbilled_sealed_lessons(p_tenant uuid)
 RETURNS TABLE(student_id uuid, student_name text, billing_month text, lessons bigint, earliest_session_date date, latest_session_date date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (is_platform_admin() OR (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'view'))) THEN
    RAISE EXCEPTION 'not authorised to read this business''s billing reports';
  END IF;

  RETURN QUERY
  SELECT
    a.student_id,
    s.full_name,
    to_char(ls.session_date, 'YYYY-MM'),
    count(*),
    min(ls.session_date),
    max(ls.session_date)
  FROM attendance a
  JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
  JOIN classes c          ON c.id = ls.class_id
  JOIN students s         ON s.id = a.student_id
  WHERE c.tenant_id = p_tenant
    AND (a.status IN ('present', 'trial_paid')
         OR EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = a.id AND d.reason = 'charged_adhoc'))
    AND EXISTS (
      SELECT 1 FROM billing_periods bp
       WHERE bp.tenant_id = p_tenant
         AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM'))
    AND NOT EXISTS (
      SELECT 1 FROM invoice_items ii
       WHERE ii.student_id = a.student_id
         AND ii.lesson_session_id = a.lesson_session_id)
    AND NOT EXISTS (
      SELECT 1 FROM package_applications pa
       WHERE pa.student_id = a.student_id
         AND pa.lesson_session_id = a.lesson_session_id
         AND pa.reversed_at IS NULL)
    AND NOT EXISTS (
      SELECT 1 FROM private.settlement_lessons sl
        JOIN student_settlements ss ON ss.id = sl.settlement_id
       WHERE sl.lesson_session_id = a.lesson_session_id
         AND ss.student_id = a.student_id
         AND ss.reversed_at IS NULL)
  GROUP BY a.student_id, s.full_name, to_char(ls.session_date, 'YYYY-MM')
  ORDER BY to_char(ls.session_date, 'YYYY-MM'), s.full_name;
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
BEGIN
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
     AND (a.status IN ('present', 'trial_paid')
          OR EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = a.id AND d.reason = 'charged_adhoc'))
     AND (to_char(ls.session_date, 'YYYY-MM') = to_char(NEW.settled_through, 'YYYY-MM')
          OR NOT EXISTS (SELECT 1 FROM billing_periods bp
                          WHERE bp.tenant_id = NEW.tenant_id AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM')))
     AND NOT EXISTS (SELECT 1 FROM private.settlement_lessons sl
                       JOIN student_settlements ss ON ss.id = sl.settlement_id
                      WHERE sl.lesson_session_id = a.lesson_session_id
                        AND ss.student_id = a.student_id AND ss.reversed_at IS NULL);
  RETURN NULL;
END;
$function$;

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
  IF NEW.attendance_status = 'absent' THEN
    PERFORM 1 FROM absence_decisions d
      WHERE d.lesson_session_id = NEW.lesson_session_id AND d.student_id = NEW.student_id AND d.reason = 'charged_adhoc'
        FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'a mark changed after this invoice was worked out' USING ERRCODE = 'MK001';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_invoice_with_items(p_parent_id uuid, p_tenant_id uuid, p_billing_month text, p_items jsonb)
 RETURNS TABLE(invoice_id uuid, credit_applied numeric, balance_adjustment numeric, net_amount numeric, due_date date, referral_discount numeric)
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_invoice_id UUID;
  v_gross      NUMERIC(10, 2);
  v_expected   INT;
  v_inserted   INT;
BEGIN
  SELECT count(*), COALESCE(sum(x.amount), 0)
    INTO v_expected, v_gross
    FROM jsonb_to_recordset(p_items) AS x(amount NUMERIC(10, 2));

  IF v_expected = 0 THEN
    RAISE EXCEPTION 'create_invoice_with_items: an invoice needs at least one line item';
  END IF;

  PERFORM 1 FROM classes c
   WHERE c.id IN (SELECT x.price_class_id FROM jsonb_to_recordset(p_items) AS x(price_class_id UUID))
   ORDER BY c.id
     FOR SHARE;

  IF EXISTS (
    SELECT 1
      FROM jsonb_to_recordset(p_items) AS x(price_class_id UUID, session_date DATE, amount NUMERIC(10, 2))
     WHERE x.price_class_id IS NOT NULL
       AND (SELECT r.price_per_lesson FROM class_rate_on(x.price_class_id, x.session_date) r)
             IS DISTINCT FROM x.amount
  ) THEN
    RAISE EXCEPTION 'a class price changed after this invoice was worked out' USING ERRCODE = 'PR001';
  END IF;

  INSERT INTO invoices (parent_id, tenant_id, billing_month, gross_amount, package_applied,
                        credit_applied, net_amount, status)
  VALUES (p_parent_id, p_tenant_id, p_billing_month, v_gross, 0, 0, v_gross,
          CASE WHEN v_gross = 0 THEN 'paid'::invoice_status ELSE 'outstanding'::invoice_status END)
  RETURNING id INTO v_invoice_id;

  INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status,
                             amount, class_title, session_date, student_name)
  SELECT v_invoice_id, x.student_id, x.lesson_session_id, x.attendance_status,
         x.amount, x.class_title, x.session_date, x.student_name
    FROM jsonb_to_recordset(p_items) AS x(
      student_id        UUID,
      lesson_session_id UUID,
      attendance_status attendance_status,
      amount            NUMERIC(10, 2),
      class_title       TEXT,
      session_date      DATE,
      student_name      TEXT
    );
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted <> v_expected THEN
    RAISE EXCEPTION 'create_invoice_with_items: % of % line items written', v_inserted, v_expected;
  END IF;

  PERFORM discount_invoice(v_invoice_id);
  PERFORM apply_credit_to_invoice(v_invoice_id);

  RETURN QUERY
    SELECT i.id, i.credit_applied, i.balance_adjustment, i.net_amount, i.due_date, i.referral_discount
      FROM invoices i
     WHERE i.id = v_invoice_id;
END;
$function$;

DROP FUNCTION public.lesson_billing_enabled();
DROP FUNCTION public.billing_month_ready(uuid,text);
DROP FUNCTION public.seal_billing_month(uuid,text);
DROP FUNCTION private.billing_gaps(uuid,date,date);
DROP FUNCTION public.require_invoice_lines(uuid,uuid,text,jsonb);
DROP FUNCTION private.invoice_lesson_prices(uuid,uuid,date);
DROP FUNCTION public.billing_lesson_decisions(uuid,uuid[]);
DROP FUNCTION private.lesson_charges(uuid,uuid[],date,date);
DROP TRIGGER claim_lesson_family ON parent_students;
DROP FUNCTION private.claim_lesson_family();
ALTER TABLE private.mark_facts DROP COLUMN marked_unclaimed;
COMMIT;
