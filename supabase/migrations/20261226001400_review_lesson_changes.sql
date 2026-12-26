CREATE TABLE private.review_reasons (
  school uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,actor uuid NOT NULL,lesson uuid NOT NULL,student uuid NOT NULL,
  action text NOT NULL,reason text NOT NULL CHECK(reason ~ '[^[:space:]]'),recorded_at timestamptz NOT NULL
);
ALTER TABLE private.review_reasons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.review_reasons FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE private.billing_review (
  school uuid PRIMARY KEY REFERENCES tenants ON DELETE CASCADE,
  revision bigint NOT NULL DEFAULT 0,
  operation text,
  actor uuid,
  tx xid8
);
ALTER TABLE private.billing_review ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.billing_review FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.in_billing_review(p_school uuid,p_action text)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $$
  SELECT EXISTS (SELECT 1 FROM private.billing_review r WHERE r.school=p_school AND r.operation=p_action
      AND r.actor=auth.uid() AND r.tx=pg_current_xact_id_if_assigned())
$$;
REVOKE ALL ON FUNCTION private.in_billing_review(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.earlier_invoice_open(p_school uuid,p_first date)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO public AS $$
  SELECT EXISTS (SELECT 1 FROM invoices i WHERE i.tenant_id=p_school
       AND i.billing_month<to_char(p_first,'YYYY-MM')::bpchar AND NOT EXISTS (
         SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=i.billing_month))
$$;
REVOKE ALL ON FUNCTION private.earlier_invoice_open(uuid,date) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.invoice_projection(p_school uuid,p_family uuid,p_lines jsonb)
RETURNS TABLE(billing_month date,gross numeric,discount numeric,credit numeric,debit numeric,due numeric)
LANGUAGE plpgsql STABLE SET search_path TO public AS $$
DECLARE
  t tenants%ROWTYPE;
  balance numeric;
  debt numeric;
  used uuid[] := '{}';
  reward uuid;
  last_date timestamptz;
  eligible numeric;
BEGIN
  SELECT * INTO t FROM tenants WHERE id=p_school;
  SELECT b.credit_balance,b.debit_balance INTO balance,debt FROM parent_tenant_balances b
   WHERE b.tenant_id=p_school AND b.parent_id=p_family;
  balance:=coalesce(balance,0);
  debt:=coalesce(debt,0);
  FOR billing_month,gross,eligible IN
    SELECT date_trunc('month',x.session_date::timestamp)::date,sum(x.amount),
           coalesce(sum(x.amount) FILTER (WHERE x.status='present'),0)
      FROM jsonb_to_recordset(p_lines) x(session_date date,status text,amount numeric)
      GROUP BY 1 ORDER BY 1
  LOOP
    IF gross IS NULL THEN RAISE EXCEPTION 'Set the missing lesson price before reviewing charges.'; END IF;
    discount:=0;
    IF t.referral_enabled AND t.referral_invoice_enabled AND t.referral_invoice_discount_type IS NOT NULL THEN
      last_date:=((billing_month+interval '1 month')::date-1)::timestamp AT TIME ZONE 'Asia/Singapore';
      SELECT rr.id INTO reward FROM referral_rewards rr
       WHERE rr.tenant_id=p_school AND rr.parent_id=p_family AND rr.id<>ALL(used)
         AND rr.status IN ('available','expired') AND rr.earned_at<last_date+interval '1 day'
         AND (rr.expires_at>last_date OR (rr.expires_at IS NULL AND rr.status='available'))
         AND (rr.kind='referee_first' OR NOT EXISTS (SELECT 1 FROM parent_packages p WHERE p.tenant_id=p_school
           AND p.parent_id=p_family AND p.status='active' AND p.value_remaining>=p.rate_per_lesson
           AND (p.no_expiry OR p.expires_on>=app_today())))
       ORDER BY rr.earned_at,rr.id LIMIT 1;
      IF reward IS NOT NULL THEN
        discount:=referral_discount_amount(t.referral_invoice_discount_type,t.referral_invoice_discount_value,eligible);
        IF discount>0 THEN used:=array_append(used,reward); END IF;
      END IF;
    END IF;
    debit:=debt;
    debt:=0;
    credit:=least(balance,greatest(0,gross-discount)+debit);
    balance:=balance-credit;
    due:=greatest(0,gross-discount)+debit-credit;
    RETURN NEXT;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.invoice_projection(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.funding_snapshot(p_school uuid,p_parents uuid[],p_new uuid,p_day date)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO public AS $$
  WITH families AS MATERIALIZED (
    SELECT p.id AS parent,pr.full_name AS family FROM parents p JOIN profiles pr ON pr.id=p.profile_id
      WHERE p.id=ANY(p_parents)
  ), relevant AS MATERIALIZED (
    SELECT l.id,l.lesson_session_id,l.student_id,l.status,l.parent_id,l.session_date,l.class_id,
           CASE WHEN l.disposition='closed' AND (l.status IN ('present','trial_paid') OR
                   (l.status='absent' AND EXISTS (SELECT 1 FROM absence_decisions d
                      WHERE d.attendance_id=l.id AND d.reason='charged_adhoc'))) THEN 'reported_late'
                ELSE l.disposition END AS disposition
      FROM private.lesson_charges(p_school,NULL,NULL,NULL) l
     WHERE (l.parent_id=ANY(p_parents) OR (p_day IS NOT NULL AND l.session_date=p_day))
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
    SELECT d.*,f.family,s.full_name AS child,c.title,ls.start_time,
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
  ), entries AS (
    SELECT 'lesson:'||m.class_id||':'||m.session_date||':'||m.student_id AS key,
           (to_jsonb(m)-'id'-'lesson_session_id')||jsonb_build_object('kind','lesson') AS val FROM marks m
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
$$;
REVOKE ALL ON FUNCTION private.funding_snapshot(uuid,uuid[],uuid,date) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.perform_lesson_change(p_school uuid,p_action text,p_args jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path TO public AS $$
DECLARE
  pack uuid := (p_args->>'package')::uuid;
  student uuid := (p_args->>'student')::uuid;
  product uuid := (p_args->>'product')::uuid;
  family uuid := (p_args->>'parent')::uuid;
  lesson uuid := (p_args->>'session')::uuid;
  start_day date := (p_args->>'start')::date;
  target_day date := (p_args->>'date')::date;
  reason text := p_args->>'reason';
  mark attendance%ROWTYPE;
  affected uuid[];
BEGIN
  CASE p_action
    WHEN 'waive','reverse' THEN
      IF p_action='reverse' AND (p_args->>'waiver') IS NULL THEN RAISE EXCEPTION 'Reload the waiver.'; END IF;
      PERFORM private.change_lesson_waiver(p_school,lesson,student,reason,
                CASE WHEN p_action='reverse' THEN (p_args->>'waiver')::uuid END);
    WHEN 'void' THEN
      IF mark_day_holiday(p_school,target_day)=0 THEN RAISE EXCEPTION 'No lessons to void.'; END IF;
    WHEN 'restore' THEN
      PERFORM restore_day_holiday(p_school,target_day);
    WHEN 'extend' THEN
      IF (p_args->>'end')::date IS NULL OR (p_args->>'end')::date <= (p_args->>'seen_end')::date THEN
        RAISE EXCEPTION 'Choose a later expiry date.';
      END IF;
      PERFORM extend_package_to(pack,(p_args->>'seen_end')::date,(p_args->>'end')::date,reason);
    WHEN 'sale' THEN
      IF start_day IS NULL THEN RAISE EXCEPTION 'Choose a start date.'; END IF;
      INSERT INTO parent_packages(tenant_id,parent_id,product_id,student_id,status,start_date)
        VALUES(p_school,family,product,student,'active',start_day) RETURNING id INTO pack;
    WHEN 'carry' THEN
      pack:=record_carried_over_package(family,product,start_day,(p_args->>'remaining')::integer,student);
    WHEN 'activate' THEN
      IF start_day IS NULL THEN RAISE EXCEPTION 'Choose a start date.'; END IF;
      UPDATE parent_packages SET status='active',start_date=start_day WHERE id=pack AND tenant_id=p_school AND status='pending';
      IF NOT FOUND THEN RAISE EXCEPTION 'This request is no longer pending. Reload packages.'; END IF;
    WHEN 'reassign' THEN
      PERFORM reassign_package_child(pack,student);
    WHEN 'correct' THEN
      IF coalesce(reason,'') !~ '[^[:space:]]' OR coalesce(p_args->>'status','') NOT IN
           ('present','absent','trial_free','trial_paid','cancelled_rain','cancelled_coach','holiday') THEN
        RAISE EXCEPTION 'Choose a mark and explain the correction.';
      END IF;
      UPDATE attendance a SET status=(p_args->>'status')::attendance_status,
             last_edited_by=auth.uid(),last_edited_at=app_now(),edit_reason='Holiday correction'
        FROM lesson_sessions ls JOIN classes c ON c.id=ls.class_id
       WHERE a.lesson_session_id=ls.id AND c.tenant_id=p_school AND ls.id=lesson AND a.student_id=student
         AND ((a.status='holiday')<>(p_args->>'status'='holiday'));
      IF NOT FOUND THEN RAISE EXCEPTION 'Reload the original lesson.'; END IF;
    WHEN 'reconcile' THEN
      SELECT array_agg(ps.student_id) INTO affected FROM parent_students ps JOIN parent_packages pp ON pp.parent_id=ps.parent_id
        WHERE pp.id=pack AND pp.tenant_id=p_school AND pp.status='active';
      PERFORM private.redistribute_open_lessons(p_school,affected);
    WHEN 'confirm_family' THEN
      IF coalesce(reason,'') !~ '[^[:space:]]' THEN RAISE EXCEPTION 'Explain how you checked this family.'; END IF;
      SELECT a.* INTO mark FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
       JOIN classes c ON c.id=ls.class_id AND c.tenant_id=p_school
       JOIN parent_students ps ON ps.student_id=a.student_id AND ps.parent_id=family
       WHERE a.student_id=student AND a.lesson_session_id=lesson FOR UPDATE OF a;
      IF mark.id IS NULL OR NOT EXISTS (SELECT 1 FROM private.open_lesson_marks(p_school,ARRAY[student]) e
              WHERE e.mark=mark.id AND e.review_family)
        OR EXISTS (SELECT 1 FROM private.mark_facts f WHERE f.attendance_id=mark.id AND f.parent_id<>family)
        OR EXISTS (SELECT 1 FROM package_applications pa JOIN parent_packages pp ON pp.id=pa.parent_package_id
                    WHERE pa.student_id=student AND pa.lesson_session_id=lesson AND pp.parent_id<>family) THEN
        RAISE EXCEPTION 'Original payment records do not match this family. Review individually.';
      END IF;
      PERFORM private.save_old_mark_facts(mark.id,mark.status);
      UPDATE private.mark_facts SET marked_unclaimed=true,parent_id=family WHERE attendance_id=mark.id;
      PERFORM private.redistribute_open_lessons(p_school,ARRAY[student]);
    ELSE RAISE EXCEPTION 'Unknown billing action.';
  END CASE;
  RETURN CASE WHEN p_action IN ('sale','carry','activate','extend','reconcile','reassign') THEN pack END;
END;
$$;
REVOKE ALL ON FUNCTION private.perform_lesson_change(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.review_lesson_change(p_school uuid,p_action text,p_args jsonb,p_seen text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $$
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
  WITH changed AS (
    SELECT k,old_state->k AS prior,new_state->k AS proposed FROM jsonb_object_keys(old_state||new_state) k
      WHERE old_state->k IS DISTINCT FROM new_state->k
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('before',prior,'after',proposed) ORDER BY k),'[]'),
         coalesce(bool_or(k LIKE 'invoice:%' OR k LIKE 'balance:%' OR
                   coalesce((prior->>'amount')::numeric,0)<>coalesce((proposed->>'amount')::numeric,0)
                   OR coalesce((prior->>'issued_credit')::numeric,0)<>coalesce((proposed->>'issued_credit')::numeric,0)),false),
         coalesce(bool_or(k LIKE 'package:%' OR prior->>'package' IS DISTINCT FROM proposed->>'package'),false)
    INTO edits,needs_billing,needs_packages FROM changed;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(edits) e WHERE
     e#>>'{after,kind}'='lesson' AND e#>>'{after,disposition}'='invoice' AND e#>>'{after,amount}' IS NULL) THEN
    RAISE EXCEPTION 'One of the changed lessons needs a price.';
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
$$;
REVOKE ALL ON FUNCTION public.review_lesson_change(uuid,text,jsonb,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.review_lesson_change(uuid,text,jsonb,text) TO authenticated;

CREATE FUNCTION private.protect_package_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $$
BEGIN
  IF private.use_open_lessons() AND current_setting('role',true)='authenticated' AND NEW.status='active'
     AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status OR OLD.start_date IS DISTINCT FROM NEW.start_date)
     AND NOT (private.in_billing_review(NEW.tenant_id,'sale') OR private.in_billing_review(NEW.tenant_id,'activate')
        OR private.in_billing_review(NEW.tenant_id,'carry')) THEN
    RAISE EXCEPTION 'Review the effects before confirming this package.' USING ERRCODE='PV003';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.protect_package_change() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER z_review_package BEFORE INSERT OR UPDATE OF status,start_date ON parent_packages
FOR EACH ROW EXECUTE FUNCTION private.protect_package_change();

CREATE FUNCTION private.protect_lesson_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $$
DECLARE
  school uuid;
  lesson_day date;
  learner uuid := CASE WHEN TG_OP='DELETE' THEN OLD.student_id ELSE NEW.student_id END;
BEGIN
  IF NOT private.use_open_lessons() THEN RETURN coalesce(NEW,OLD); END IF;
  SELECT c.tenant_id,ls.session_date INTO school,lesson_day FROM lesson_sessions ls JOIN classes c ON c.id=ls.class_id
    WHERE ls.id=CASE WHEN TG_OP='DELETE' THEN OLD.lesson_session_id ELSE NEW.lesson_session_id END;
  IF current_setting('role',true)='authenticated' AND (NEW.status='holiday' OR OLD.status='holiday')
     AND NOT (private.in_billing_review(school,'void') OR private.in_billing_review(school,'restore')
         OR private.in_billing_review(school,'correct')) THEN
    RAISE EXCEPTION 'Review the holiday in Holidays before changing this lesson.' USING ERRCODE='PV003';
  END IF;
  IF TG_OP='DELETE' AND EXISTS (SELECT 1 FROM private.lesson_waivers w WHERE w.lesson_session_id=OLD.lesson_session_id
                               AND w.student_id=learner) THEN
    RAISE EXCEPTION 'This record has financial history. Correct the attendance status instead of deleting it.' USING ERRCODE='PV004';
  END IF;
  IF NEW.status IN ('trial_paid','trial_free') AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM private.check_trial_history(school,learner,lesson_day,NEW.lesson_session_id);
  END IF;
  RETURN coalesce(NEW,OLD);
END;
$$;
REVOKE ALL ON FUNCTION private.protect_lesson_change() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER ab_review_lesson BEFORE INSERT OR UPDATE OR DELETE ON attendance
FOR EACH ROW EXECUTE FUNCTION private.protect_lesson_change();

CREATE FUNCTION private.check_trial_history(p_school uuid,p_student uuid,p_date date,p_session uuid)
RETURNS void LANGUAGE plpgsql SET search_path TO public AS $$
BEGIN
  PERFORM private.lock_absences(p_school);
  IF EXISTS (SELECT 1 FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
      JOIN classes c ON c.id=ls.class_id AND c.tenant_id=p_school
      WHERE a.student_id=p_student AND ls.id IS DISTINCT FROM p_session AND ls.session_date<=p_date
        AND a.status IN ('present','trial_paid') AND ls.cancelled_at IS NULL) THEN
    RAISE EXCEPTION 'This student has attended a regular or paid trial lesson here. Cancel the trial or record regular attendance.' USING ERRCODE='TR004';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.check_trial_history(uuid,uuid,date,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.lesson_waiver_status(p_school uuid,p_session uuid)
RETURNS TABLE(student_id uuid,waiver_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO public AS $$
  SELECT w.student_id,w.id FROM private.lesson_waivers w
   WHERE w.tenant_id=p_school AND w.lesson_session_id=p_session AND w.reversed_at IS NULL
     AND NOT tenant_suspended(p_school)
     AND (has_admin_area(p_school,'packages','edit') OR has_admin_area(p_school,'billing','edit'))
$$;
REVOKE ALL ON FUNCTION public.lesson_waiver_status(uuid,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.lesson_waiver_status(uuid,uuid) TO authenticated;

CREATE FUNCTION public.lesson_family_reviews(p_school uuid)
RETURNS TABLE(student_id uuid,student_name text,lesson_session_id uuid,lesson_day date,parent_id uuid,parent_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO public AS $$
BEGIN
  IF (has_admin_area(p_school,'billing','edit') AND has_admin_area(p_school,'packages','edit') AND NOT tenant_suspended(p_school)) IS NOT TRUE THEN
    RAISE EXCEPTION 'Financial access required.' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT m.student,s.full_name,m.session,m.lesson_date,m.parent,pr.full_name
    FROM private.open_lesson_marks(p_school,ARRAY(SELECT ps.student_id FROM parent_students ps JOIN parent_tenants pt
       ON pt.parent_id=ps.parent_id WHERE pt.tenant_id=p_school)) m
      JOIN students s ON s.id=m.student JOIN parents p ON p.id=m.parent JOIN profiles pr ON pr.id=p.profile_id
      JOIN parent_tenants pt ON pt.parent_id=m.parent AND pt.tenant_id=p_school
   WHERE m.review_family ORDER BY m.lesson_date,m.student,m.session;
END;
$$;
REVOKE ALL ON FUNCTION public.lesson_family_reviews(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.lesson_family_reviews(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lesson_billing_enabled() TO authenticated;
CREATE OR REPLACE FUNCTION private.lesson_charges(p_school uuid, p_marks uuid[], p_start date, p_end date)
 RETURNS TABLE(id uuid, lesson_session_id uuid, student_id uuid, status attendance_status, parent_id uuid, disposition text, session_date date, class_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT a.id,ls.id,a.student_id,a.status,ps.parent_id,
         CASE
           WHEN EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id=ls.id AND ii.student_id=a.student_id) THEN 'invoiced'
           WHEN EXISTS (SELECT 1 FROM private.lesson_waivers w WHERE w.tenant_id=p_school AND w.student_id=a.student_id
                         AND w.lesson_session_id=ls.id AND w.reversed_at IS NULL) THEN 'waived'
           WHEN EXISTS (SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id=ls.id AND pa.student_id=a.student_id
                         AND pa.reversed_at IS NULL) THEN 'funded'
           WHEN EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id=p_school AND ss.student_id=a.student_id
                         AND ss.reversed_at IS NULL AND (ss.settled_through>=ls.session_date OR EXISTS (
                           SELECT 1 FROM private.settlement_lessons sl WHERE sl.settlement_id=ss.id AND sl.lesson_session_id=ls.id))) THEN 'settled'
           WHEN EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id=p_school AND bp.billing_month=to_char(ls.session_date,'YYYY-MM')) THEN 'closed'
           WHEN a.status='absent' AND d.attendance_id IS NULL AND private.use_open_lessons() AND EXISTS (
                SELECT 1 FROM private.absence_terms_for(p_school,COALESCE(f.starts_at,
                  (ls.session_date+ls.start_time) AT TIME ZONE 'Asia/Singapore')) t WHERE t.applies) THEN 'unresolved'
           WHEN a.status='absent' AND d.reason='charged_package' THEN 'unresolved'
           WHEN a.status NOT IN ('present','trial_paid') AND NOT (a.status='absent' AND COALESCE(d.reason='charged_adhoc',false)) THEN 'free'
           WHEN ps.parent_id IS NULL THEN 'unclaimed'
           WHEN (private.use_open_lessons() OR s.tenant_id IS DISTINCT FROM p_school) AND EXISTS (
             SELECT 1 FROM private.eligible_marks(p_school,ARRAY[a.student_id],a.id) e WHERE e.review_family) THEN 'unresolved'
           WHEN EXISTS (SELECT 1 FROM invoices i WHERE i.tenant_id=p_school AND i.parent_id=ps.parent_id
                           AND i.billing_month=to_char(ls.session_date,'YYYY-MM')::bpchar) THEN 'reported_late'
           ELSE 'invoice'
         END,
         ls.session_date,c.id
    FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id JOIN classes c ON c.id=ls.class_id
      JOIN students s ON s.id=a.student_id LEFT JOIN parent_students ps ON ps.student_id=a.student_id
      LEFT JOIN absence_decisions d ON d.attendance_id=a.id AND d.tenant_id=p_school
      LEFT JOIN private.mark_facts f ON f.attendance_id=a.id
   WHERE c.tenant_id=p_school AND (p_marks IS NULL OR a.id=ANY(p_marks))
     AND (p_start IS NULL OR ls.session_date>=p_start) AND (p_end IS NULL OR ls.session_date<p_end)
$function$;
CREATE OR REPLACE FUNCTION public.billing_month_ready(p_tenant_id uuid, p_billing_month text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  first_day date := (p_billing_month||'-01')::date;
  end_day date := (first_day+interval '1 month')::date;
BEGIN
  IF NOT private.use_open_lessons() THEN RETURN false; END IF;
  PERFORM private.lock_absences(p_tenant_id);
  IF first_day IS NULL OR p_billing_month<>to_char(first_day,'YYYY-MM') OR end_day>app_today()
     OR NOT EXISTS (SELECT 1 FROM tenants WHERE id=p_tenant_id AND suspended_at IS NULL) THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM billing_periods WHERE tenant_id=p_tenant_id AND billing_month=p_billing_month) THEN
    RETURN true;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM lesson_sessions ls JOIN classes c ON c.id=ls.class_id LEFT JOIN attendance a ON a.lesson_session_id=ls.id
                WHERE (a.id IS NOT NULL OR ls.cancelled_at IS NOT NULL) AND c.tenant_id=p_tenant_id AND ls.session_date>=first_day AND ls.session_date<end_day)
     OR private.earlier_invoice_open(p_tenant_id,first_day)
     OR private.billing_gaps(p_tenant_id,least(first_day,markable_floor(p_tenant_id)),end_day)
     OR EXISTS (SELECT 1 FROM private.lesson_charges(p_tenant_id,NULL,NULL,end_day) l
                 WHERE l.disposition IN ('invoice','unclaimed','unresolved')) THEN
    RETURN false;
  END IF;
  RETURN true;
END;
$function$;
CREATE OR REPLACE FUNCTION public.require_invoice_lines(p_school uuid, p_parent uuid, p_month text, p_items jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  first_day date := (p_month||'-01')::date;
  lines_changed boolean;
  prices_changed boolean;
BEGIN
  IF NOT private.use_open_lessons() THEN RETURN; END IF;
  PERFORM private.lock_absences(p_school);
  IF p_month IS DISTINCT FROM to_char(first_day,'YYYY-MM') OR first_day>=date_trunc('month',app_today()::timestamp)::date
      OR NOT EXISTS (SELECT 1 FROM tenants WHERE id=p_school AND suspended_at IS NULL)
      OR EXISTS (SELECT 1 FROM billing_periods WHERE tenant_id=p_school AND billing_month=p_month)
      OR EXISTS (SELECT 1 FROM invoices WHERE tenant_id=p_school AND parent_id=p_parent AND billing_month=p_month::bpchar)
      OR EXISTS (SELECT 1 FROM private.lesson_charges(p_school,NULL,first_day,(first_day+interval '1 month')::date) l
                  WHERE l.disposition='unresolved' AND (l.parent_id=p_parent OR l.parent_id IS NULL)) THEN
    RAISE EXCEPTION 'This billing month or its lessons changed. Refresh and try again.' USING ERRCODE='MK001';
  END IF;
  PERFORM 1 FROM classes c WHERE c.tenant_id=p_school ORDER BY c.id FOR SHARE;
  IF private.earlier_invoice_open(p_school,first_day) OR private.billing_gaps(p_school,least(first_day,markable_floor(p_school)),(first_day+interval '1 month')::date)
     OR EXISTS (SELECT 1 FROM private.lesson_charges(p_school,NULL,NULL,first_day) l
                 WHERE l.disposition IN ('invoice','unclaimed','unresolved')) THEN
    RAISE EXCEPTION 'Check attendance and earlier billing before invoicing.' USING ERRCODE='MK001';
  END IF;
  WITH expected AS MATERIALIZED (
    SELECT * FROM private.invoice_lesson_prices(p_school,p_parent,first_day)
  ), supplied AS (
    SELECT *,count(*) OVER (PARTITION BY student_id,lesson_session_id) AS copies
      FROM jsonb_to_recordset(p_items) x(student_id uuid,lesson_session_id uuid,attendance_status attendance_status,
                                 session_date date,amount numeric,price_class_id uuid)
  )
  SELECT bool_or(e.student_id IS NULL OR s.student_id IS NULL OR s.copies<>1
            OR (e.attendance_status,e.session_date) IS DISTINCT FROM (s.attendance_status,s.session_date)),
         bool_or(e.amount IS NULL OR e.amount<0 OR (e.amount=0 AND e.price_class_id IS NOT NULL)
              OR (e.amount,e.price_class_id) IS DISTINCT FROM (s.amount,s.price_class_id))
    INTO lines_changed,prices_changed
    FROM expected e FULL JOIN supplied s USING(student_id,lesson_session_id);
  IF lines_changed IS NOT FALSE THEN
    RAISE EXCEPTION 'a mark changed after this invoice was worked out' USING ERRCODE='MK001';
  END IF;
  IF prices_changed IS NOT FALSE THEN
    RAISE EXCEPTION 'a class price changed after this invoice was worked out' USING ERRCODE='PR001';
  END IF;
END;
$function$;
CREATE OR REPLACE FUNCTION public.record_absence_message(p_student uuid, p_class uuid, p_date date, p_received_at timestamp with time zone, p_reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_tenant uuid;
  v_start  timestamptz := private.lesson_starts_at(p_class, p_date);
  v_mark   attendance%ROWTYPE;
  v_old    absence_notices%ROWTYPE;
  v_hours  integer;
  v_id     uuid;
  d        absence_decisions%ROWTYPE;
BEGIN
  IF private.use_open_lessons() THEN
    RAISE EXCEPTION 'This action is no longer available. Refresh the page.' USING ERRCODE='PV003';
  END IF;
  SELECT c.tenant_id INTO v_tenant FROM classes c WHERE c.id = p_class;
  IF v_uid IS NULL OR has_admin_area(v_tenant, 'operations', 'edit') IS NOT TRUE THEN
    RAISE EXCEPTION 'only the school can record this message' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_received_at IS NULL OR p_received_at > app_now() OR p_received_at < app_now() - interval '1 year' THEN
    RAISE EXCEPTION 'enter when the message arrived. It can''t be in the future' USING ERRCODE = 'check_violation';
  END IF;

  IF private.absence_charging_used(v_tenant) THEN
    PERFORM private.lock_absences(v_tenant);
  END IF;
  PERFORM 1 FROM students WHERE id = p_student AND tenant_id = v_tenant FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'that child is not at this school' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_old FROM absence_notices n
   WHERE n.student_id = p_student AND n.class_id = p_class AND n.session_date = p_date AND n.withdrawn_at IS NULL FOR UPDATE;
  IF v_old.received_at <= p_received_at THEN
    RAISE EXCEPTION 'a message from % is already recorded', sg_date_label((v_old.received_at AT TIME ZONE 'Asia/Singapore')::date, 'FMDD Mon') || to_char(v_old.received_at AT TIME ZONE 'Asia/Singapore', ', FMHH12:MI AM')
      USING ERRCODE = 'AB003';
  END IF;

  SELECT a.* INTO v_mark FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
   WHERE ls.class_id = p_class AND ls.session_date = p_date AND a.student_id = p_student;
  IF v_mark.id IS NULL THEN
    IF v_old.id IS NULL THEN
      v_id := record_absence_notice(p_student, p_class, p_date);
      UPDATE absence_notices SET received_at = p_received_at, entered_at = app_now() WHERE id = v_id;
      INSERT INTO audit_log (actor_id, action, entity_type, entity_id, tenant_id, new_value)
      VALUES (v_uid, 'absence_message_recorded', 'Student', p_student, v_tenant,
              jsonb_build_object('class_id', p_class, 'session_date', p_date, 'received_at', p_received_at, 'reason', NULLIF(btrim(COALESCE(p_reason, '')), '')));
      RETURN v_id;
    END IF;
    UPDATE absence_notices SET withdrawn_at = app_now(), withdrawn_by = v_uid WHERE id = v_old.id;
  ELSIF v_mark.status <> 'absent' THEN
    RAISE EXCEPTION 'this child is not marked absent' USING ERRCODE = 'check_violation';
  ELSE
    SELECT * INTO d FROM absence_decisions x WHERE x.attendance_id = v_mark.id;
    SELECT t.hours INTO v_hours FROM private.absence_terms_for(v_tenant, d.starts_at) t WHERE t.applies;
    IF d.charged AND p_received_at <= d.starts_at - make_interval(hours => v_hours) THEN
      PERFORM private.require_undo_absence(v_tenant, d.reason);
      IF btrim(COALESCE(p_reason, '')) = '' THEN
        RAISE EXCEPTION 'give a reason, because this removes the charge' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    UPDATE absence_notices SET withdrawn_at = app_now(), withdrawn_by = v_uid WHERE id = v_old.id;
  END IF;

  INSERT INTO absence_notices (tenant_id, student_id, class_id, session_date, scheduled_start, source, received_at, recorded_by, entered_at)
  VALUES (v_tenant, p_student, p_class, p_date, COALESCE(d.starts_at, v_start), 'school', p_received_at, v_uid, app_now())
  RETURNING id INTO v_id;

  IF p_received_at <= d.starts_at - make_interval(hours => v_hours) THEN
    PERFORM private.settle_absences(v_tenant, jsonb_build_array(jsonb_build_object(
      'attendance_id', v_mark.id, 'lesson_session_id', v_mark.lesson_session_id, 'student_id', p_student,
      'old_status', 'absent', 'new_status', 'absent', 'was_charged', d.charged, 'edit_reason', 'The school was told in time about this missed lesson')));
  END IF;
  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, tenant_id, old_value, new_value)
  VALUES (v_uid, 'absence_message_recorded', 'Student', p_student, v_tenant,
          CASE WHEN v_old.id IS NOT NULL THEN jsonb_build_object('received_at', v_old.received_at) END,
          jsonb_build_object('class_id', p_class, 'session_date', p_date, 'received_at', p_received_at, 'reason', NULLIF(btrim(COALESCE(p_reason, '')), '')));
  RETURN v_id;
END;
$function$;
CREATE OR REPLACE FUNCTION public.set_package_end_date_removed(p_package uuid, p_removed boolean)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_old parent_packages%ROWTYPE;
  v_end date;
BEGIN
  IF private.use_open_lessons() THEN
    RAISE EXCEPTION 'This action is no longer available. Refresh the page.' USING ERRCODE='PV003';
  END IF;
  SELECT * INTO v_old FROM parent_packages WHERE id = p_package;
  IF v_uid IS NULL OR has_admin_area(v_old.tenant_id, 'packages', 'edit') IS NOT TRUE THEN
    RAISE EXCEPTION 'you cannot change this package' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF private.absence_charging_used(v_old.tenant_id) THEN
    PERFORM private.lock_absences(v_old.tenant_id);
  END IF;
  SELECT * INTO v_old FROM parent_packages WHERE id = p_package FOR UPDATE;
  IF v_old.no_expiry = p_removed THEN
    RETURN v_old.expires_on;
  END IF;
  IF p_removed AND NOT private.absence_charging_on(v_old.tenant_id) THEN
    RAISE EXCEPTION 'A package can only go without an end date while you charge for missed lessons.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE parent_packages SET no_expiry = p_removed WHERE id = p_package RETURNING expires_on INTO v_end;
  INSERT INTO package_end_date_changes (parent_package_id, tenant_id, no_expiry, changed_by)
  VALUES (p_package, v_old.tenant_id, p_removed, v_uid);
  IF private.absence_charging_used(v_old.tenant_id) THEN
    PERFORM private.settle_absences_ahead(v_old.tenant_id, v_old.parent_id);
  END IF;
  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, tenant_id, old_value, new_value)
  VALUES (v_uid, CASE WHEN p_removed THEN 'package_end_date_removed' ELSE 'package_end_date_restored' END, 'parent_package', p_package, v_old.tenant_id,
          jsonb_build_object('expires_on', v_old.expires_on), jsonb_build_object('expires_on', v_end));
  RETURN v_end;
END;
$function$;
CREATE OR REPLACE FUNCTION public.draw_previewed_lessons(p_package uuid, p_after date, p_through date, p_fingerprint text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant   UUID;
  v_status   TEXT;
  v_now      TEXT;
  v_lessons  UUID[];
  v_students UUID[];
  v_funding  UUID[];
  v_draw     UUID;
  v_paid_by  UUID;
  v_drawn    INTEGER := 0;
  c_changed  CONSTANT TEXT := 'The lessons changed since you opened this list. Nothing was drawn. Check marked lessons again.';
BEGIN
  IF private.use_open_lessons() THEN
    RAISE EXCEPTION 'This action is no longer available. Refresh the page.' USING ERRCODE='PV003';
  END IF;
  SELECT tenant_id INTO v_tenant FROM parent_packages WHERE id = p_package;
  IF auth.uid() IS NULL OR v_tenant IS NULL
     OR NOT COALESCE(is_platform_admin() OR has_admin_area(v_tenant, 'packages', 'edit'), false) THEN
    RAISE EXCEPTION 'not authorised to change this package' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF private.absence_charging_used(v_tenant) THEN
    PERFORM private.lock_absences(v_tenant);
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('draw_package_backlog:' || v_tenant::text, 0));
  PERFORM 1
     FROM attendance a
    WHERE (a.lesson_session_id, a.student_id) IN (
            SELECT b.lesson_session_id, b.student_id FROM admin_tables.backlog_lessons(p_package, p_after, p_through) b)
    ORDER BY a.lesson_session_id, a.student_id
      FOR NO KEY UPDATE;
  PERFORM 1
     FROM parent_packages pp
    WHERE pp.id = p_package
       OR pp.id IN (SELECT c.package_id FROM admin_tables.backlog_lessons(p_package, p_after, p_through) b
                      CROSS JOIN LATERAL package_candidates_for(b.lesson_session_id, b.student_id) c)
    ORDER BY pp.expires_on, pp.confirmed_at, pp.id
      FOR UPDATE;

  SELECT status INTO v_status FROM parent_packages WHERE id = p_package;
  IF v_status <> 'active' THEN
    RAISE EXCEPTION 'only an active package can draw lessons';
  END IF;

  SELECT array_agg(b.lesson_session_id ORDER BY b.position), array_agg(b.student_id ORDER BY b.position),
         array_agg(b.funding_package_id ORDER BY b.position),
         admin_tables.backlog_fingerprint(array_agg(
           admin_tables.backlog_line(b.lesson_session_id, b.student_id, b.funding_package_id)))
    INTO v_lessons, v_students, v_funding, v_now
    FROM admin_tables.backlog_source(p_package, p_after, p_through)
         WITH ORDINALITY AS b(lesson_session_id, session_date, student_id, student_name, class_title,
                              funding_package_id, funding_package_name, funds_this, position);
  IF v_now IS DISTINCT FROM p_fingerprint THEN
    RAISE EXCEPTION '%', c_changed USING ERRCODE = 'PK004';
  END IF;

  FOR i IN 1 .. COALESCE(array_length(v_lessons, 1), 0) LOOP
    PERFORM 1 FROM attendance a
      WHERE a.lesson_session_id = v_lessons[i] AND a.student_id = v_students[i]
        AND a.status IN ('present', 'trial_paid')
        FOR NO KEY UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION '%', c_changed USING ERRCODE = 'PK004';
    END IF;
    v_draw := package_draw_for(v_lessons[i], v_students[i]);
    v_paid_by := (SELECT pa.parent_package_id FROM package_applications pa WHERE pa.id = v_draw);
    IF v_paid_by IS DISTINCT FROM v_funding[i] THEN
      RAISE EXCEPTION '%', c_changed USING ERRCODE = 'PK004';
    END IF;
    IF v_paid_by IS NOT NULL THEN
      v_drawn := v_drawn + 1;
    END IF;
  END LOOP;
  IF v_drawn > 0 AND private.absence_charging_used(v_tenant) THEN
    PERFORM private.settle_absences(v_tenant, (
      SELECT jsonb_agg(jsonb_build_object('attendance_id', a.id, 'lesson_session_id', a.lesson_session_id, 'student_id', a.student_id,
                                          'old_status', a.status, 'new_status', a.status))
        FROM unnest(v_lessons, v_students) AS x(lesson_session_id, student_id)
        JOIN attendance a ON a.lesson_session_id = x.lesson_session_id AND a.student_id = x.student_id
        JOIN package_applications pa ON pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL));
  END IF;
  RETURN v_drawn;
END;
$function$;
CREATE OR REPLACE FUNCTION public.record_absence_notice(p_student_id uuid, p_class_id uuid, p_session_date date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_class  classes%ROWTYPE;
  v_lesson lesson_sessions%ROWTYPE;
  v_parent boolean := parent_owns_student(p_student_id);
  v_start  timestamptz;
  v_id     uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT * INTO v_class FROM classes WHERE id = p_class_id;
  IF private.use_open_lessons() THEN
    IF v_parent IS NOT TRUE THEN
      RAISE EXCEPTION 'Only the parent can submit notice. Staff can mark attendance on lesson day.' USING ERRCODE='42501';
    END IF;
    PERFORM private.lock_absences(v_class.tenant_id);
  END IF;
  IF (v_parent OR has_admin_area(v_class.tenant_id, 'operations', 'edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'only this child''s parent or their school can say they will be absent' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM 1 FROM students WHERE id = p_student_id AND tenant_id = v_class.tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'that child is not at this school' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_lesson FROM lesson_sessions WHERE class_id = p_class_id AND session_date = p_session_date;
  v_start := private.lesson_starts_at(p_class_id, p_session_date);
  IF v_lesson.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'this lesson is already cancelled';
  END IF;
  IF v_lesson.id IS NULL THEN
    IF NOT v_class.is_active THEN
      RAISE EXCEPTION '% is no longer running', v_class.title;
    END IF;
    PERFORM assert_class_runs_on(p_class_id, p_session_date);
  END IF;

  IF NOT EXISTS (
       SELECT 1 FROM student_class_enrolments e
        WHERE e.student_id = p_student_id AND e.class_id = p_class_id
          AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date <= p_session_date
          AND (e.unenrolled_at IS NULL OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= p_session_date))
     AND NOT EXISTS (
       SELECT 1 FROM trial_bookings t
        WHERE t.student_id = p_student_id AND t.class_id = p_class_id
          AND t.session_date = p_session_date AND t.cancelled_at IS NULL)
     AND NOT EXISTS (
       SELECT 1 FROM makeup_bookings m
        WHERE m.student_id = p_student_id AND m.class_id = p_class_id
          AND m.session_date = p_session_date AND m.cancelled_at IS NULL) THEN
    RAISE EXCEPTION 'this child is not expected at that lesson';
  END IF;

  IF EXISTS (SELECT 1 FROM attendance WHERE lesson_session_id = v_lesson.id AND student_id = p_student_id) THEN
    RAISE EXCEPTION 'attendance is already saved for this lesson';
  END IF;
  IF v_parent AND app_now() >= v_start THEN
    RAISE EXCEPTION 'this lesson has already started. Contact the school instead';
  END IF;

  INSERT INTO absence_notices (tenant_id, student_id, class_id, session_date, scheduled_start, source, received_at, recorded_by)
  VALUES (v_class.tenant_id, p_student_id, p_class_id, p_session_date, v_start,
          CASE WHEN v_parent THEN 'parent' ELSE 'school' END, app_now(), v_uid)
  ON CONFLICT (student_id, class_id, session_date) WHERE withdrawn_at IS NULL DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM absence_notices
     WHERE student_id = p_student_id AND class_id = p_class_id
       AND session_date = p_session_date AND withdrawn_at IS NULL;
  END IF;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'this changed while you were saving. Try again';
  END IF;
  RETURN v_id;
END;
$function$;
CREATE OR REPLACE FUNCTION public.book_trial(p_class_id uuid, p_session_date date, p_student_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor    UUID := auth.uid();
  v_tenant   UUID;
  v_category UUID;
  v_class_day day_of_week;
  v_booking  UUID;
  v_class_title TEXT;
  v_host_active BOOLEAN;
  v_cap      SMALLINT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT c.tenant_id, c.category_id, c.day_of_week, c.title, c.is_active
    INTO v_tenant, v_category, v_class_day, v_class_title, v_host_active
    FROM classes c WHERE c.id = p_class_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  IF NOT v_host_active THEN
    RAISE EXCEPTION '% is no longer running', v_class_title;
  END IF;

  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may book a trial';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM students s
     WHERE s.id = p_student_id AND s.tenant_id = v_tenant
  ) THEN
    RAISE EXCEPTION 'that child belongs to another business';
  END IF;

  IF private.use_open_lessons() THEN
    PERFORM private.check_trial_history(v_tenant,p_student_id,p_session_date,NULL);
  END IF;
  IF p_session_date < markable_floor(v_tenant) THEN
    RAISE EXCEPTION
      'A trial cannot be booked before % — that month has been billed.',
      sg_date_label(markable_floor(v_tenant), 'DD Mon YYYY');
  END IF;

  IF (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
        )[EXTRACT(DOW FROM p_session_date)::int + 1] <> v_class_day::text THEN
    RAISE EXCEPTION
      '% runs on a %, but % is a %',
      v_class_title,
      v_class_day,
      sg_date_label(p_session_date, 'DD Mon YYYY'),
      (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
        )[EXTRACT(DOW FROM p_session_date)::int + 1];
  END IF;

  IF EXISTS (
    SELECT 1 FROM student_class_enrolments e
     WHERE e.student_id = p_student_id AND e.is_active
  ) THEN
    RAISE EXCEPTION
      'that child is already enrolled in a class — trials are for children not yet in one';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM parent_students ps
      JOIN parent_packages pp ON pp.parent_id = ps.parent_id
     WHERE ps.student_id = p_student_id
       AND pp.tenant_id = v_tenant
       AND pp.status = 'active'
       AND pp.value_remaining > 0
       AND (pp.student_id IS NULL OR pp.student_id = p_student_id)
       AND (pp.expires_on IS NULL OR pp.expires_on >= p_session_date)
  ) THEN
    RAISE EXCEPTION
      'that family already has a prepaid package with this business — a trial is for new families';
  END IF;

  PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;

  IF NOT EXISTS (SELECT 1 FROM classes WHERE id = p_class_id AND is_active) THEN
    RAISE EXCEPTION '% is no longer running', v_class_title;
  END IF;

  IF EXISTS (
    SELECT 1 FROM lesson_sessions ls
     WHERE ls.class_id = p_class_id
       AND ls.session_date = p_session_date
       AND ls.cancelled_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION
      '% on % has been cancelled — restore the lesson first, or pick another date',
      v_class_title, sg_date_label(p_session_date, 'DD Mon YYYY');
  END IF;

  v_cap := class_effective_capacity(p_class_id);
  IF v_cap IS NOT NULL
     AND class_expected_count(p_class_id, p_session_date) >= v_cap THEN
    RAISE EXCEPTION
      '% is full on % (% of %) — free a place or raise the class''s maximum first',
      v_class_title, sg_date_label(p_session_date, 'DD Mon YYYY'),
      class_expected_count(p_class_id, p_session_date), v_cap;
  END IF;

  INSERT INTO trial_bookings
    (tenant_id, student_id, class_id, session_date, category_id, booked_by)
  VALUES (v_tenant, p_student_id, p_class_id, p_session_date, v_category, v_actor)
  RETURNING id INTO v_booking;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (
    v_actor, 'trial_booked', 'Student', p_student_id,
    jsonb_build_object('class_id', p_class_id, 'session_date', p_session_date,
                       'category_id', v_category, 'booking_id', v_booking)
  );

  RETURN v_booking;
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
CREATE OR REPLACE FUNCTION public.restore_day_holiday(p_tenant uuid, p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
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
  END IF;
  SELECT name INTO v_name FROM tenant_public_holidays
   WHERE tenant_id = p_tenant AND holiday_date = p_date
     FOR UPDATE;

  IF private.use_open_lessons() THEN
    IF EXISTS (SELECT 1 FROM billing_periods WHERE tenant_id = p_tenant AND billing_month = to_char(p_date,'YYYY-MM'))
       OR EXISTS (
         SELECT 1 FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
           JOIN classes c ON c.id=ls.class_id
          WHERE c.tenant_id=p_tenant AND ls.session_date=p_date AND a.status='holiday'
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
    WHERE c.tenant_id = p_tenant AND ls.session_date = p_date AND a.status = 'holiday'
    ORDER BY a.lesson_session_id, a.student_id
      FOR UPDATE OF a;

  PERFORM 1
     FROM credit_notes cn
     JOIN lesson_sessions ls ON ls.id = cn.lesson_session_id
     JOIN classes c ON c.id = ls.class_id
    WHERE c.tenant_id = p_tenant AND ls.session_date = p_date AND cn.status <> 'reversed'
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
   WHERE c.tenant_id = p_tenant AND ls.session_date = p_date AND a.status = 'holiday'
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
     WHERE c.tenant_id = p_tenant AND ls.session_date = p_date AND a.status = 'holiday'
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
       AND c.tenant_id = p_tenant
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
                               'marks_restored', v_restored, 'marks_removed', v_removed));
  END IF;

  RETURN jsonb_build_object('restored', v_restored, 'unsaved', v_removed, 'invoiced', to_jsonb(v_invoiced));
END;
$function$;
CREATE OR REPLACE FUNCTION public.extend_package_to(p_package_id uuid, p_seen_end date, p_new_end date, p_reason text DEFAULT ''::text)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_end    DATE;
BEGIN
  SELECT tenant_id INTO v_tenant FROM parent_packages WHERE id = p_package_id;
  IF NOT COALESCE(is_platform_admin() OR has_admin_area(v_tenant, 'packages', 'edit'), false) THEN
    RAISE EXCEPTION 'Not authorized to extend this package.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF private.use_open_lessons() AND NOT private.in_billing_review(v_tenant,'extend') THEN
    RAISE EXCEPTION 'Review the extension before confirming.' USING ERRCODE='PV003';
  END IF;
  IF private.use_open_lessons() THEN
    PERFORM private.lock_absences(v_tenant);
  END IF;
  SELECT expires_on INTO v_end FROM parent_packages WHERE id = p_package_id FOR UPDATE;
  IF v_end IS DISTINCT FROM p_seen_end THEN
    RAISE EXCEPTION 'The end date is now %, so nothing was changed. Check the new end date before extending.',
      COALESCE(sg_date_label(v_end, 'FMDD Mon YYYY'), 'not set')
      USING ERRCODE = 'PK003';
  END IF;

  PERFORM extend_package(p_package_id, p_new_end - p_seen_end, p_reason);
  RETURN (SELECT expires_on FROM parent_packages WHERE id = p_package_id);
END;
$function$;
CREATE OR REPLACE FUNCTION public.record_carried_over_package(p_parent uuid, p_product uuid, p_original_start date, p_lessons_remaining integer, p_student uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_product  package_products%ROWTYPE;
  v_end      DATE;
  v_id       UUID;
  v_cons     TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_product FROM package_products WHERE id = p_product;
  IF v_product.id IS NULL THEN
    RAISE EXCEPTION 'Unknown package product.' USING ERRCODE = 'check_violation';
  END IF;

  IF NOT (is_platform_admin() OR has_admin_area(v_product.tenant_id, 'packages', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to bring in a package for this business.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF private.use_open_lessons() AND NOT private.in_billing_review(v_product.tenant_id,'carry') THEN
    RAISE EXCEPTION 'Review the package before bringing it in.' USING ERRCODE='PV003';
  END IF;
  IF NOT v_product.is_active THEN
    RAISE EXCEPTION 'That package is no longer offered.' USING ERRCODE = 'check_violation';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM parent_tenants pt
                  WHERE pt.parent_id = p_parent AND pt.tenant_id = v_product.tenant_id) THEN
    RAISE EXCEPTION 'That family is not in this business.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_original_start IS NULL THEN
    RAISE EXCEPTION 'Choose the date the package originally started.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_original_start > app_today() THEN
    RAISE EXCEPTION 'The original start date can''t be in the future.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_lessons_remaining IS NULL OR p_lessons_remaining < 1 OR p_lessons_remaining > v_product.lesson_count THEN
    RAISE EXCEPTION 'Lessons remaining must be between 1 and %.', v_product.lesson_count
      USING ERRCODE = 'check_violation';
  END IF;

  v_end := package_effective_end(p_original_start, v_product.validity_weeks, 0, 0, 0);
  IF NOT v_product.no_expiry AND v_end < app_today() THEN
    RAISE EXCEPTION 'That package expired on % — it can''t be brought in.', sg_date_label(v_end, 'FMDD Mon YYYY')
      USING ERRCODE = 'check_violation';
  END IF;

  BEGIN
    INSERT INTO parent_packages (tenant_id, parent_id, product_id, status, student_id,
                                 carried_over_start, carried_over_lessons)
    VALUES (v_product.tenant_id, p_parent, p_product, 'active', p_student,
            p_original_start, p_lessons_remaining)
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_cons = CONSTRAINT_NAME;
    IF v_cons = 'parent_packages_carried_once' THEN
      RAISE EXCEPTION 'This package has already been brought in.' USING ERRCODE = 'check_violation';
    END IF;
    RAISE;
  END;

  IF EXISTS (SELECT 1 FROM referrals r
              WHERE r.referee_parent_id = p_parent AND r.tenant_id = v_product.tenant_id
                AND r.status = 'pending') THEN
    RAISE EXCEPTION 'This family joined with a referral code. Void their referral on the Referrals page (Void referral) before bringing in a package.'
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  SELECT auth.uid(), 'package_carried_over', 'parent_package', pp.id,
         jsonb_build_object('original_start', pp.carried_over_start, 'lessons_remaining', pp.carried_over_lessons,
                            'rate_per_lesson', pp.rate_per_lesson, 'start_date', pp.start_date,
                            'expires_on', pp.expires_on)
    FROM parent_packages pp WHERE pp.id = v_id;

  RETURN v_id;
END;
$function$;
CREATE FUNCTION private.school_holiday_reconcile(p_dates date[],p_school uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_touched UUID[];
BEGIN
  IF p_dates IS NULL OR array_length(p_dates, 1) IS NULL THEN
    RETURN;
  END IF;

  WITH del AS (
    DELETE FROM package_holiday_extensions phe
    WHERE phe.holiday_date = ANY(p_dates)
      AND EXISTS (SELECT 1 FROM parent_packages owner WHERE owner.id=phe.parent_package_id AND owner.tenant_id=p_school)
      AND NOT EXISTS (SELECT 1 FROM parent_packages kept WHERE kept.id = phe.parent_package_id AND kept.no_expiry)
      AND NOT EXISTS (
        SELECT 1
        FROM attendance a
        JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
        JOIN classes c          ON c.id  = ls.class_id
        WHERE c.tenant_id=p_school AND a.status = 'holiday'
          AND ls.session_date = phe.holiday_date
          AND holiday_covering_package(a.student_id, ls.session_date, c.category_id, c.tenant_id) = phe.parent_package_id
      )
    RETURNING phe.parent_package_id
  ),
  ins AS (
    INSERT INTO package_holiday_extensions (parent_package_id, holiday_date, applied_days)
    SELECT DISTINCT
           holiday_covering_package(a.student_id, ls.session_date, c.category_id, c.tenant_id) AS pkg,
           ls.session_date,
           t.holiday_extension_days
    FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c          ON c.id  = ls.class_id
    JOIN parent_packages pp ON pp.id = holiday_covering_package(a.student_id, ls.session_date, c.category_id, c.tenant_id)
    JOIN tenants t          ON t.id  = pp.tenant_id
    WHERE c.tenant_id=p_school AND a.status = 'holiday'
      AND ls.session_date = ANY(p_dates)
      AND t.holiday_extension_days > 0
    ON CONFLICT (parent_package_id, holiday_date) DO NOTHING
    RETURNING parent_package_id
  )
  SELECT array_agg(DISTINCT pid) INTO v_touched
  FROM (SELECT parent_package_id AS pid FROM del
        UNION
        SELECT parent_package_id FROM ins) u;

  IF v_touched IS NULL THEN
    RETURN;
  END IF;

  PERFORM 1 FROM parent_packages WHERE id = ANY(v_touched) ORDER BY id FOR UPDATE;

  UPDATE parent_packages pp SET
    holiday_extension_days = COALESCE(
      (SELECT SUM(applied_days) FROM package_holiday_extensions WHERE parent_package_id = pp.id), 0)::int,
    expires_on = package_effective_end(
      COALESCE(pp.carried_over_start, pp.start_date), pp.validity_weeks,
      COALESCE((SELECT SUM(applied_days) FROM package_holiday_extensions WHERE parent_package_id = pp.id), 0)::int,
      pp.cancel_extension_days,
      pp.manual_extension_days)
  WHERE pp.id = ANY(v_touched)
    AND pp.start_date IS NOT NULL;
END;
$function$;

REVOKE ALL ON FUNCTION private.school_holiday_reconcile(date[],uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.holiday_reconcile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_dates DATE[];
  v_school uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT ls.session_date) INTO v_dates
    FROM newtab n JOIN lesson_sessions ls ON ls.id = n.lesson_session_id
    WHERE n.status = 'holiday';
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT ls.session_date) INTO v_dates
    FROM oldtab o JOIN lesson_sessions ls ON ls.id = o.lesson_session_id
    WHERE o.status = 'holiday';
  ELSE
    SELECT array_agg(DISTINCT d) INTO v_dates FROM (
      SELECT ls.session_date AS d FROM newtab n JOIN lesson_sessions ls ON ls.id = n.lesson_session_id WHERE n.status = 'holiday'
      UNION
      SELECT ls.session_date     FROM oldtab o JOIN lesson_sessions ls ON ls.id = o.lesson_session_id WHERE o.status = 'holiday'
    ) u;
  END IF;

  IF v_dates IS NOT NULL THEN
    IF private.use_open_lessons() THEN
      IF TG_OP='DELETE' THEN
        FOR v_school IN SELECT DISTINCT c.tenant_id FROM oldtab a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
                       JOIN classes c ON c.id=ls.class_id ORDER BY 1
        LOOP
          PERFORM private.school_holiday_reconcile(v_dates,v_school);
        END LOOP;
      ELSE
        FOR v_school IN SELECT DISTINCT c.tenant_id FROM newtab a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
                       JOIN classes c ON c.id=ls.class_id ORDER BY 1
        LOOP
          PERFORM private.school_holiday_reconcile(v_dates,v_school);
        END LOOP;
      END IF;
    ELSE
      PERFORM apply_holiday_reconcile(v_dates);
    END IF;
  END IF;
  RETURN NULL;
END;
$function$;
CREATE OR REPLACE FUNCTION public.holiday_reconcile_on_activation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_dates DATE[];
BEGIN
  IF NOT (
       (TG_OP = 'INSERT' AND NEW.status = 'active')
    OR (TG_OP = 'UPDATE' AND NEW.status = 'active' AND OLD.status IS DISTINCT FROM NEW.status)
  ) THEN
    RETURN NULL;
  END IF;

  SELECT array_agg(DISTINCT ls.session_date) INTO v_dates
  FROM attendance a
  JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
  JOIN classes c          ON c.id  = ls.class_id
  JOIN parent_students ps ON ps.student_id = a.student_id AND ps.parent_id = NEW.parent_id
  WHERE a.status = 'holiday'
    AND c.tenant_id = NEW.tenant_id
    AND ls.session_date >= NEW.start_date
    AND ls.session_date <  COALESCE(NEW.carried_over_start, NEW.start_date) + (NEW.validity_weeks * 7)
    AND (NEW.category_id IS NULL OR c.category_id = NEW.category_id);

  IF v_dates IS NOT NULL THEN
    IF private.use_open_lessons() THEN
      PERFORM private.school_holiday_reconcile(v_dates,NEW.tenant_id);
    ELSE
      PERFORM apply_holiday_reconcile(v_dates);
    END IF;
  END IF;
  RETURN NULL;
END;
$function$;
CREATE OR REPLACE FUNCTION public.reassign_package_child(p_package uuid, p_student uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_pkg    parent_packages%ROWTYPE;
  v_end    DATE;
  v_dates  DATE[];
  r        RECORD;
BEGIN
  SELECT pp.tenant_id INTO v_tenant FROM parent_packages pp WHERE pp.id = p_package;
  IF NOT COALESCE(is_platform_admin() OR has_admin_area(v_tenant, 'packages', 'edit'), false) THEN
    RAISE EXCEPTION 'Not authorized to change this package.' USING ERRCODE = '42501';
  END IF;

  IF private.use_open_lessons() THEN PERFORM private.lock_absences(v_tenant); END IF;
  IF private.use_open_lessons() AND NOT private.in_billing_review(v_tenant,'reassign') THEN
    RAISE EXCEPTION 'Review the change of child before confirming.' USING ERRCODE='PV003';
  END IF;
  SELECT * INTO v_pkg FROM parent_packages WHERE id = p_package FOR UPDATE;
  IF v_pkg.id IS NULL THEN
    RAISE EXCEPTION 'Package not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_pkg.student_id IS NULL THEN
    RAISE EXCEPTION 'This package is shared — it is not tied to one child.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_pkg.status = 'cancelled' THEN
    RAISE EXCEPTION 'This package is cancelled.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM package_applications pa WHERE pa.parent_package_id = p_package) THEN
    RAISE EXCEPTION 'A lesson has already drawn from this package — refund it instead.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_student = v_pkg.student_id THEN
    RAISE EXCEPTION 'The package is already for that child.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM assert_package_child(v_pkg.tenant_id, v_pkg.parent_id, p_student);

  UPDATE parent_packages SET student_id = p_student WHERE id = p_package;

  IF v_pkg.status = 'active' THEN
    v_end := COALESCE(v_pkg.carried_over_start, v_pkg.start_date) + (v_pkg.validity_weeks * 7);
    SELECT array_agg(DISTINCT d) INTO v_dates FROM (
      SELECT ls.session_date AS d
        FROM attendance a
        JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
        JOIN classes c          ON c.id = ls.class_id
       WHERE a.status = 'holiday'
         AND a.student_id IN (v_pkg.student_id, p_student)
         AND c.tenant_id = v_pkg.tenant_id
         AND ls.session_date >= v_pkg.start_date AND ls.session_date < v_end
      UNION
      SELECT phe.holiday_date FROM package_holiday_extensions phe WHERE phe.parent_package_id = p_package
    ) x;
    IF private.use_open_lessons() THEN
      PERFORM private.school_holiday_reconcile(v_dates,v_tenant);
    ELSE
      PERFORM apply_holiday_reconcile(v_dates);
    END IF;

    FOR r IN
      SELECT ls.class_id, ls.session_date
        FROM lesson_sessions ls
       WHERE ls.cancelled_at IS NOT NULL
         AND ls.session_date >= v_pkg.start_date AND ls.session_date < v_end
         AND EXISTS (SELECT 1 FROM student_class_enrolments e
                      WHERE e.class_id = ls.class_id AND e.student_id IN (v_pkg.student_id, p_student))
      UNION
      SELECT pce.class_id, pce.session_date FROM package_cancel_extensions pce WHERE pce.parent_package_id = p_package
    LOOP
      PERFORM apply_cancel_reconcile(r.class_id, r.session_date);
    END LOOP;
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  VALUES (auth.uid(), 'package_child_reassigned', 'parent_package', p_package,
          jsonb_build_object('student_id', v_pkg.student_id),
          jsonb_build_object('student_id', p_student));
END;
$function$;

CREATE FUNCTION public.holiday_recovery_cases(p_school uuid,p_day date)
RETURNS TABLE(student_id uuid,child text,lesson_session_id uuid,class_id uuid,title text,previous_status attendance_status)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO public AS $$
BEGIN
  IF (has_admin_area(p_school,'operations','edit') AND has_admin_area(p_school,'billing','edit')
        AND NOT tenant_suspended(p_school)) IS NOT TRUE THEN
    RAISE EXCEPTION 'Ask an admin with access to Operations and Billing.' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT a.student_id,s.full_name,ls.id,c.id,c.title,m.status
    FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
      JOIN classes c ON c.id=ls.class_id JOIN students s ON s.id=a.student_id
      LEFT JOIN private.mark_before_holiday m ON m.attendance_id=a.id
    WHERE c.tenant_id=p_school AND ls.session_date=p_day AND a.status='holiday'
    ORDER BY ls.start_time,c.id,s.full_name,a.student_id;
END;
$$;
REVOKE ALL ON FUNCTION public.holiday_recovery_cases(uuid,date) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.holiday_recovery_cases(uuid,date) TO authenticated;
