CREATE TABLE public.lesson_presence (
  lesson_session_id uuid PRIMARY KEY REFERENCES public.lesson_sessions(id) ON DELETE CASCADE,
  tenant_id         uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  coach_id          uuid NOT NULL REFERENCES public.coaches(id) ON DELETE CASCADE,
  was_there         boolean NOT NULL,
  answered_by       uuid NOT NULL REFERENCES public.profiles(id),
  answered_at       timestamptz NOT NULL DEFAULT now() -- clock: stamp
);
CREATE INDEX lesson_presence_tenant ON public.lesson_presence (tenant_id);
CREATE INDEX lesson_presence_coach ON public.lesson_presence (coach_id);
ALTER TABLE public.lesson_presence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_presence FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.presence_asked(p_session uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM lesson_sessions ls
     WHERE ls.id = p_session AND ls.cancelled_at IS NULL
       AND ls.session_date >= (SELECT (s.value #>> '{}')::date FROM app_settings s WHERE s.key = 'coach_question_from')
       AND EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id = ls.id AND a.status IN ('absent', 'cancelled_rain'))
       AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id = ls.id AND a.status IN ('present', 'trial_paid', 'trial_free'))
       AND NOT EXISTS (SELECT 1 FROM session_pay_overrides o WHERE o.lesson_session_id = ls.id))
$function$;
REVOKE ALL ON FUNCTION private.presence_asked(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.presence_started(p_session uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE((SELECT (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore' <= app_now() FROM lesson_sessions ls WHERE ls.id = p_session), false)
$function$;
REVOKE ALL ON FUNCTION private.presence_started(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.main_coach_of(p_session uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE((SELECT sc.coach_id FROM session_coaches sc WHERE sc.lesson_session_id = ls.id),
                  (SELECT r.paid_coach_id FROM class_rate_on(ls.class_id, ls.session_date) r), c.coach_id)
    FROM lesson_sessions ls JOIN classes c ON c.id = ls.class_id
   WHERE ls.id = p_session
$function$;
REVOKE ALL ON FUNCTION private.main_coach_of(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.presence_answer(p_session uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT lp.was_there FROM lesson_presence lp
   WHERE lp.lesson_session_id = p_session AND lp.coach_id = private.main_coach_of(p_session)
$function$;
REVOKE ALL ON FUNCTION private.presence_answer(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.answer_lesson_presence(p_session uuid, p_was_there boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_tenant uuid := session_tenant(p_session);
  v_coach  uuid := current_coach_id();
  v_main   uuid;
  v_office boolean;
  v_before boolean;
BEGIN
  v_office := COALESCE(is_platform_admin() OR has_admin_area(v_tenant, 'wages', 'edit'), false);
  IF v_uid IS NULL OR v_tenant IS NULL
     OR NOT (v_office OR COALESCE(v_coach = private.main_coach_of(p_session), false)) THEN
    RAISE EXCEPTION 'you cannot answer for this lesson' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_was_there IS NULL THEN
    RAISE EXCEPTION 'choose Yes or No' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('coach_payroll:' || v_tenant::text, 0));
  PERFORM 1 FROM lesson_sessions WHERE id = p_session FOR NO KEY UPDATE;
  IF NOT private.presence_asked(p_session) THEN
    RAISE EXCEPTION 'this lesson does not need an answer any more. Reload the page' USING ERRCODE = 'LP001';
  END IF;
  IF NOT private.presence_started(p_session) THEN
    RAISE EXCEPTION 'this lesson has not started yet' USING ERRCODE = 'LP005';
  END IF;
  v_main := private.main_coach_of(p_session);
  IF NOT v_office AND v_main IS DISTINCT FROM v_coach THEN
    RAISE EXCEPTION 'you cannot answer for this lesson' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_before := private.presence_answer(p_session);
  IF v_before = p_was_there THEN
    RETURN;
  END IF;
  IF v_before IS NOT NULL AND NOT v_office THEN
    RAISE EXCEPTION 'this lesson is already answered. Ask the school to change it' USING ERRCODE = 'LP002';
  END IF;

  INSERT INTO lesson_presence (lesson_session_id, tenant_id, coach_id, was_there, answered_by, answered_at)
  VALUES (p_session, v_tenant, v_main, p_was_there, v_uid, clock_timestamp()) -- clock: stamp
  ON CONFLICT (lesson_session_id) DO UPDATE
    SET coach_id = EXCLUDED.coach_id, was_there = EXCLUDED.was_there, answered_by = EXCLUDED.answered_by, answered_at = EXCLUDED.answered_at;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, tenant_id, old_value, new_value)
  VALUES (v_uid, 'coach_presence_answered', 'lesson_session', p_session, v_tenant,
          CASE WHEN v_before IS NOT NULL THEN jsonb_build_object('was_there', v_before) END, jsonb_build_object('was_there', p_was_there, 'coach_id', v_main));
END;
$function$;
REVOKE ALL ON FUNCTION public.answer_lesson_presence(uuid, boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.answer_lesson_presence(uuid, boolean) TO authenticated;

CREATE FUNCTION public.my_presence_questions()
 RETURNS TABLE(session_id uuid, class_title text, session_date date, start_time time, rained boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH quiet AS MATERIALIZED (
    SELECT ls.id, c.title, ls.session_date, ls.start_time, a.rained
      FROM lesson_sessions ls
      JOIN classes c ON c.id = ls.class_id
     CROSS JOIN LATERAL (
       SELECT bool_or(x.status = 'cancelled_rain') AS rained, bool_or(x.status IN ('absent', 'cancelled_rain')) AS missed,
              bool_or(x.status IN ('present', 'trial_paid', 'trial_free')) AS attended
         FROM attendance x WHERE x.lesson_session_id = ls.id) a
     WHERE c.tenant_id = (SELECT k.tenant_id FROM coaches k WHERE k.id = current_coach_id())
       AND ls.session_date >= (SELECT (s.value #>> '{}')::date FROM app_settings s WHERE s.key = 'coach_question_from')
       AND a.missed AND NOT a.attended)
  SELECT q.id, q.title, q.session_date, q.start_time, q.rained
    FROM quiet q
   WHERE private.main_coach_of(q.id) = current_coach_id() AND private.presence_asked(q.id)
     AND private.presence_answer(q.id) IS NULL AND private.presence_started(q.id)
   ORDER BY q.session_date, q.start_time, q.title, q.id
$function$;
REVOKE ALL ON FUNCTION public.my_presence_questions() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.my_presence_questions() TO authenticated;

CREATE FUNCTION public.month_presence_questions(p_tenant uuid, p_month text)
 RETURNS TABLE(session_id uuid, coach_id uuid, coach_name text, class_title text, session_date date, start_time time, rained boolean, was_there boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR (is_platform_admin() OR has_admin_area(p_tenant, 'wages', 'view')) IS NOT TRUE THEN
    RAISE EXCEPTION 'you cannot see coach pay' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT ls.id, k.id, p.full_name, c.title, ls.session_date, ls.start_time,
         EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id = ls.id AND a.status = 'cancelled_rain'), private.presence_answer(ls.id)
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id AND c.tenant_id = p_tenant
    JOIN coaches k ON k.id = private.main_coach_of(ls.id)
    JOIN profiles p ON p.id = k.profile_id
   WHERE to_char(ls.session_date, 'YYYY-MM') = p_month
     AND private.presence_asked(ls.id) AND private.presence_started(ls.id)
   ORDER BY (private.presence_answer(ls.id) IS NOT NULL), ls.session_date, ls.start_time, c.title, ls.id;
END;
$function$;
REVOKE ALL ON FUNCTION public.month_presence_questions(uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.month_presence_questions(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.session_pays_coach(p_session_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_override BOOLEAN;
  v_tenant   UUID;
  v_rain     BOOLEAN;
  v_date     DATE;
  v_attended INT;
  v_rows     INT;
  v_coach_x  INT;
BEGIN
  SELECT COUNT(*) INTO v_rows FROM attendance WHERE lesson_session_id = p_session_id;
  IF v_rows = 0 THEN
    RETURN FALSE;
  END IF;

  SELECT COUNT(*) INTO v_coach_x
    FROM attendance
   WHERE lesson_session_id = p_session_id AND status = 'cancelled_coach';
  IF v_coach_x = v_rows THEN
    RETURN FALSE;
  END IF;

  SELECT pays_coach INTO v_override
    FROM session_pay_overrides WHERE lesson_session_id = p_session_id;
  IF v_override IS NOT NULL THEN
    RETURN v_override;
  END IF;

  SELECT COUNT(*) INTO v_attended
    FROM attendance
   WHERE lesson_session_id = p_session_id
     AND status IN ('present', 'trial_paid', 'trial_free');
  IF v_attended > 0 THEN
    RETURN TRUE;
  END IF;

  IF private.presence_asked(p_session_id) THEN
    RETURN COALESCE(private.presence_answer(p_session_id), FALSE);
  END IF;

  IF EXISTS (
    SELECT 1 FROM attendance
     WHERE lesson_session_id = p_session_id AND status = 'cancelled_rain'
  ) THEN
    v_tenant := session_tenant(p_session_id);
    SELECT session_date INTO v_date FROM lesson_sessions WHERE id = p_session_id;
    v_rain := private.rain_pays_on(v_tenant, v_date);
    IF v_rain IS NULL THEN
      RAISE EXCEPTION 'no rain pay setting in force for business % on % — refusing to price this lesson', v_tenant, v_date;
    END IF;
    RETURN v_rain;
  END IF;

  RETURN FALSE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_payout_paid(p_payout_id uuid, p_expected numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_status payout_status;
  v_gross  NUMERIC;
  v_coach  UUID;
  v_month  TEXT;
  v_made   TIMESTAMPTZ;
  v_open   INT;
  v_newer  BOOLEAN;
BEGIN
  SELECT tenant_id INTO v_tenant
    FROM coach_payouts WHERE id = p_payout_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'payout not found';
  END IF;
  IF NOT (is_platform_admin() OR has_admin_area(v_tenant, 'wages', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to mark this payout paid';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('coach_payroll:' || v_tenant::text, 0));
  LOCK TABLE coach_payouts IN ROW EXCLUSIVE MODE;

  SELECT status, gross_amount, coach_id, period_month, generated_at INTO v_status, v_gross, v_coach, v_month, v_made
    FROM coach_payouts WHERE id = p_payout_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This pay was cleared because a class or setting changed. Calculate payroll again.';
  END IF;
  IF v_status = 'paid' THEN
    RETURN;
  END IF;
  IF v_gross <> p_expected THEN
    RAISE EXCEPTION 'The pay was calculated again. Check the new amount.';
  END IF;
  IF v_gross <> (SELECT COALESCE(sum(amount), 0) FROM coach_payout_items WHERE payout_id = p_payout_id) THEN
    RAISE EXCEPTION 'A lesson in this pay was deleted. Calculate payroll again.';
  END IF;

  SELECT count(*) INTO v_open
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id AND c.tenant_id = v_tenant
   WHERE ls.session_date >= (v_month || '-01')::date AND ls.session_date < ((v_month || '-01')::date + interval '1 month')::date
     AND private.presence_asked(ls.id) AND coach_attributed_to_session(ls.id, v_coach)
     AND private.presence_answer(ls.id) IS NULL AND private.presence_started(ls.id);
  IF v_open > 0 THEN
    RAISE EXCEPTION 'Say if the coach was there for % first', CASE WHEN v_open = 1 THEN '1 lesson' ELSE v_open || ' lessons' END
      USING ERRCODE = 'LP003';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM lesson_presence lp
      JOIN lesson_sessions ls ON ls.id = lp.lesson_session_id
     WHERE lp.tenant_id = v_tenant AND lp.answered_at > v_made
       AND ls.session_date < ((v_month || '-01')::date + interval '1 month')::date
       AND coach_attributed_to_session(ls.id, v_coach)) INTO v_newer;
  IF v_newer THEN
    RAISE EXCEPTION 'An answer about a lesson changed after this pay was calculated. Calculate payroll again.' USING ERRCODE = 'LP004';
  END IF;

  UPDATE coach_payouts
     SET status = 'paid', paid_at = NOW(), paid_marked_by = auth.uid() -- clock: stamp
   WHERE id = p_payout_id;
END;
$function$;

ALTER POLICY audit_log_select ON public.audit_log USING (is_platform_admin() OR (has_admin_area(tenant_id, 'operations', 'view')
  AND (action <> ALL (ARRAY['payment_tag_changed', 'payment_tag_failed']) OR has_admin_area(tenant_id, 'billing', 'view') OR has_admin_area(tenant_id, 'packages', 'view'))
  AND (action <> ALL (ARRAY['rain_pay_changed', 'coach_presence_answered']) OR has_admin_area(tenant_id, 'wages', 'view'))
  AND (action <> ALL (ARRAY['credit_note_voided', 'parent_debit_written_off']) OR has_admin_area(tenant_id, 'billing', 'view'))
  AND (NOT admin_tables.holds_class_price(old_value, new_value) OR has_admin_area(tenant_id, 'pricing', 'view'))));
