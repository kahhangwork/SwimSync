CREATE OR REPLACE FUNCTION private.require_trial_eligibility(p_school uuid, p_student uuid, p_date date, p_session uuid, p_start time)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM private.lock_absences(p_school);
  IF EXISTS (SELECT 1 FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
      JOIN classes c ON c.id=ls.class_id AND c.tenant_id=p_school
      WHERE a.student_id=p_student AND ls.id IS DISTINCT FROM p_session AND (ls.session_date<p_date OR
           (ls.session_date=p_date AND ls.start_time<=p_start))
        AND a.status IN ('present','trial_paid') AND ls.cancelled_at IS NULL) THEN
    RAISE EXCEPTION 'This student has attended a regular or paid trial lesson here. Cancel the trial or record regular attendance.' USING ERRCODE='TR004';
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION private.require_trial_eligibility(uuid,uuid,date,uuid,time) FROM PUBLIC,anon,authenticated,service_role;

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
      FROM private.lesson_charges(p_school,ARRAY(
        SELECT a.id FROM attendance a JOIN parent_students ps ON ps.student_id=a.student_id
          WHERE ps.parent_id=ANY(p_parents)
        UNION ALL
        SELECT a.id FROM lesson_sessions ls JOIN attendance a ON a.lesson_session_id=ls.id
          WHERE ls.session_date=p_day
      ),NULL,NULL) l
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

CREATE OR REPLACE FUNCTION public.lesson_family_reviews(p_school uuid)
 RETURNS TABLE(student_id uuid, student_name text, lesson_session_id uuid, lesson_day date, parent_id uuid, parent_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF (has_admin_area(p_school,'billing','edit') AND has_admin_area(p_school,'packages','edit') AND NOT tenant_suspended(p_school)) IS NOT TRUE THEN
    RAISE EXCEPTION 'Financial access required.' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT m.student,CASE WHEN s.tenant_id=p_school THEN s.full_name ELSE 'Former student' END,m.session,m.lesson_date,pt.parent_id,pr.full_name
    FROM private.open_lesson_marks(p_school,ARRAY(
      SELECT DISTINCT a.student_id FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
        JOIN classes c ON c.id=ls.class_id WHERE c.tenant_id=p_school)) m
      JOIN students s ON s.id=m.student
      LEFT JOIN parent_tenants pt ON pt.parent_id=m.parent AND pt.tenant_id=p_school
      LEFT JOIN parents p ON p.id=pt.parent_id LEFT JOIN profiles pr ON pr.id=p.profile_id
   WHERE m.review_family ORDER BY m.lesson_date,m.student,m.session;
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

CREATE OR REPLACE FUNCTION public.history_table(p_query jsonb, p_column text DEFAULT ''::text, p_entity text DEFAULT 'All'::text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['created_at','actor','what','change'];
  sees_price boolean := public.has_admin_area(business,'pricing','view') IS TRUE;
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT a.id,a.created_at,a.actor_id,p.full_name AS actor_name,a.action,a.entity_type,
      a.entity_id,a.old_value,
      CASE WHEN a.action='lesson_change_confirmed' THEN a.new_value-'review' ELSE a.new_value END AS new_value
    FROM (
      SELECT l.id,l.created_at,l.actor_id,l.action,l.entity_type,l.entity_id,l.old_value,l.new_value
      FROM public.audit_log l
      WHERE l.tenant_id=business AND (sees_price OR NOT admin_tables.holds_class_price(l.old_value,l.new_value))
      UNION ALL
      SELECT * FROM admin_tables.class_changes() WHERE NOT sees_price
    ) a LEFT JOIN public.profiles p ON p.id=a.actor_id
    WHERE (p_entity='All' OR p_entity IN (a.entity_type,admin_tables.entity_label(a.entity_type)))
      AND (p_from IS NULL OR a.created_at >= (p_from::timestamp AT TIME ZONE 'Asia/Singapore'))
      AND (p_to IS NULL OR a.created_at < ((p_to+1)::timestamp AT TIME ZONE 'Asia/Singapore'))
  ), described AS (
    SELECT a.*,
      to_char(a.created_at AT TIME ZONE 'Asia/Singapore','YYYY-MM-DD') AS day_label,
      CASE WHEN a.actor_id IS NULL THEN 'system'
        WHEN nullif(btrim(a.actor_name),'') IS NULL THEN 'unknown user ('||left(a.actor_id::text,8)||'…)'
        ELSE a.actor_name END AS actor_label,
      CASE WHEN jsonb_typeof(a.old_value)='object' THEN a.old_value END AS before_row,
      CASE WHEN jsonb_typeof(a.new_value)='object' THEN a.new_value END AS after_row
    FROM scoped a
  ), named AS (
    SELECT d.*,
      CASE WHEN before_row IS NOT NULL AND after_row IS NOT NULL THEN 'Changed'
        WHEN before_row IS NOT NULL THEN 'Removed' WHEN after_row IS NOT NULL THEN 'Created'
        ELSE '—' END AS kind,
      CASE action
        WHEN 'lesson_change_confirmed' THEN 'Lesson change confirmed'
        WHEN 'lesson_waived' THEN 'Lesson charge waived'
        WHEN 'lesson_waiver_reversed' THEN 'Lesson waiver reversed'
        WHEN 'holiday_voided' THEN 'Holiday voided'
        WHEN 'holiday_restored' THEN 'Holiday restored'
        WHEN 'substitute_assigned' THEN 'Substitute assigned'
        WHEN 'substitute_changed' THEN 'Substitute changed'
        WHEN 'substitute_removed' THEN 'Substitute removed'
        WHEN 'absence_charging_changed' THEN 'Missed lesson charges changed'
        WHEN 'absence_charge_undone' THEN 'Missed lesson charge undone'
        WHEN 'absence_message_recorded' THEN 'Absence message recorded'
        WHEN 'package_end_date_removed' THEN 'Package end date removed'
        WHEN 'package_end_date_restored' THEN 'Package end date restored'
        WHEN 'referral_invoice_discount_changed' THEN 'Referral discount on invoices changed'
        WHEN 'coach_presence_answered' THEN 'Coach was there answered' END AS event
    FROM described d
  ), expanded AS (
    SELECT d.*,coalesce(event,kind||' '||entity_type) AS what_stored,
      coalesce(event,kind||' '||admin_tables.entity_label(entity_type)) AS what_label,
      diff.first_field,diff.options,diff.details
    FROM named d CROSS JOIN LATERAL (
      SELECT min(k COLLATE "C") AS first_field,
        jsonb_agg(jsonb_build_array(k,k) ORDER BY k COLLATE "C") AS options,
        string_agg(concat_ws(' ',k,before_row->>k,after_row->>k),' ') AS details
      FROM jsonb_object_keys(coalesce(before_row,'{}')||coalesce(after_row,'{}')) f(k)
      WHERE before_row IS NULL OR after_row IS NULL OR
        coalesce(before_row->k,'null'::jsonb) IS DISTINCT FROM coalesce(after_row->k,'null'::jsonb)
    ) diff
  ), projected AS (
    SELECT jsonb_build_object(
      'data',jsonb_build_object('id',id,'created_at',created_at,'actor_id',actor_id,'actor_name',actor_name,
        'action',action,'entity_type',entity_type,'entity_id',entity_id,'old_value',old_value,'new_value',new_value),
      'sort',CASE sort_key WHEN 'created_at' THEN to_jsonb(extract(epoch FROM created_at))
        WHEN 'actor' THEN to_jsonb(actor_label) WHEN 'what' THEN to_jsonb(what_label)
        ELSE to_jsonb(coalesce(first_field,action)) END,
      'options',jsonb_build_object(
        'created_at',jsonb_build_array(jsonb_build_array(day_label,day_label)),
        'actor',jsonb_build_array(jsonb_build_array(actor_id,actor_label)),
        'what',jsonb_build_array(jsonb_build_array(what_stored,what_label))||
          CASE WHEN p_column='what' THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_array(what_label)) END,
        'change',coalesce(options,jsonb_build_array(jsonb_build_array(action,action))))) AS item
    FROM expanded
    WHERE term='' OR strpos(lower(actor_label),term)>0 OR strpos(lower(what_label),term)>0 OR strpos(lower(what_stored),term)>0
      OR strpos(day_label,term)>0 OR strpos(lower(action),term)>0 OR strpos(lower(details),term)>0
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped))
  INTO result FROM projected;
  RETURN result;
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
    PERFORM private.require_trial_eligibility(v_tenant,p_student_id,p_session_date,NULL,
      (private.lesson_starts_at(p_class_id,p_session_date) AT TIME ZONE 'Asia/Singapore')::time);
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

CREATE OR REPLACE FUNCTION public.holiday_recovery_cases(p_school uuid, p_day date)
 RETURNS TABLE(student_id uuid, child text, lesson_session_id uuid, class_id uuid, title text, previous_status attendance_status)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF (has_admin_area(p_school,'operations','edit') AND has_admin_area(p_school,'billing','edit')
        AND NOT tenant_suspended(p_school)) IS NOT TRUE THEN
    RAISE EXCEPTION 'Ask an admin with access to Operations and Billing.' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT a.student_id,CASE WHEN s.tenant_id=p_school THEN s.full_name ELSE 'Former student' END,ls.id,c.id,c.title,m.status
    FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
      JOIN classes c ON c.id=ls.class_id JOIN students s ON s.id=a.student_id
      LEFT JOIN private.mark_before_holiday m ON m.attendance_id=a.id
    WHERE c.tenant_id=p_school AND ls.session_date=p_day AND a.status='holiday'
    ORDER BY ls.start_time,c.id,2,a.student_id;
END;
$function$;
