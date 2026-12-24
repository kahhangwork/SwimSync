DROP FUNCTION public.set_class_price(uuid, numeric, date, numeric);
CREATE FUNCTION public.set_class_price(p_class_id uuid, p_price numeric, p_from date, p_expected numeric, p_until date DEFAULT NULL)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := class_tenant(p_class_id);
  v_sealed text;
  v_billed date;
  v_old    numeric;
  v_coach  uuid;
  v_next   date;
BEGIN
  IF auth.uid() IS NULL OR v_tenant IS NULL
     OR (is_platform_admin() OR has_admin_area(v_tenant, 'pricing', 'edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'your role cannot set this class''s price' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_price IS NULL OR p_price = 'NaN' OR p_price <= 0 OR p_price <> round(p_price, 2) THEN
    RAISE EXCEPTION 'a class price must be more than S$0, in dollars and cents';
  END IF;
  IF p_from IS NULL OR p_from > app_today() THEN
    RAISE EXCEPTION 'a price can start today or earlier, not in the future';
  END IF;

  PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;

  SELECT max(billing_month) INTO v_sealed FROM billing_periods WHERE tenant_id = v_tenant;
  IF v_sealed >= to_char(p_from, 'YYYY-MM') THEN
    RAISE EXCEPTION 'invoices are closed up to %, so a price can only start from % or later',
      sg_date_label((v_sealed || '-01')::date, 'Mon YYYY'),
      sg_date_label(((v_sealed || '-01')::date + interval '1 month')::date, 'DD Mon YYYY');
  END IF;

  SELECT r.price_per_lesson, r.paid_coach_id INTO v_old, v_coach FROM class_rate_on(p_class_id, p_from) r;
  IF v_old IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'someone has changed this price since you opened it: it is now S$% on %. Check it and try again',
      v_old, sg_date_label(p_from, 'DD Mon YYYY');
  END IF;

  SELECT min(effective_from) INTO v_next FROM class_rates
   WHERE class_id = p_class_id AND effective_from > p_from AND price_per_lesson <> v_old;
  IF p_until <> COALESCE(v_next - 1, 'infinity') THEN
    RAISE EXCEPTION 'someone has changed this price since you opened it. Check it and try again';
  END IF;
  IF v_old = p_price THEN
    RETURN v_next - 1;
  END IF;

  IF v_old > 0 THEN
    SELECT max(ls.session_date) INTO v_billed
      FROM lesson_sessions ls JOIN invoice_items i ON i.lesson_session_id = ls.id
     WHERE ls.session_date >= p_from AND i.amount = v_old
       AND p_class_id = COALESCE((SELECT m.home_class_id FROM makeup_bookings m
             WHERE m.student_id = i.student_id AND m.class_id = ls.class_id
               AND m.session_date = ls.session_date AND m.cancelled_at IS NULL
               AND i.attendance_status <> 'trial_paid'
               AND NOT EXISTS (SELECT 1 FROM student_class_enrolments e
                     WHERE e.student_id = i.student_id AND e.class_id = ls.class_id
                       AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date <= ls.session_date
                       AND (e.unenrolled_at IS NULL
                            OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= ls.session_date))), ls.class_id)
       AND (v_next IS NULL OR ls.session_date < v_next);
    IF v_billed IS NOT NULL THEN
      RAISE EXCEPTION 'lessons up to % are already on invoices at S$%, so a new price can only start from % or later',
        sg_date_label(v_billed, 'DD Mon YYYY'), v_old, sg_date_label(v_billed + 1, 'DD Mon YYYY');
    END IF;
  END IF;

  INSERT INTO class_rates (class_id, price_per_lesson, paid_coach_id, effective_from)
  VALUES (p_class_id, p_price, v_coach, p_from)
  ON CONFLICT (class_id, effective_from) DO UPDATE SET price_per_lesson = EXCLUDED.price_per_lesson;
  UPDATE class_rates SET price_per_lesson = p_price
   WHERE class_id = p_class_id AND effective_from > p_from
     AND (v_next IS NULL OR effective_from < v_next);

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, old_value, new_value, tenant_id)
  VALUES (auth.uid(), 'class_price_changed', 'Class', p_class_id,
          jsonb_build_object('price_per_lesson', v_old),
          jsonb_build_object('price_per_lesson', p_price, 'effective_from', p_from, 'effective_to', v_next - 1),
          v_tenant);
  RETURN v_next - 1;
END;
$function$
;
REVOKE ALL ON FUNCTION public.set_class_price(uuid, numeric, date, numeric, date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_class_price(uuid, numeric, date, numeric, date) TO authenticated;

DROP FUNCTION public.set_class_coach(uuid, uuid, date, uuid);
CREATE FUNCTION public.set_class_coach(p_class_id uuid, p_coach_id uuid, p_from date, p_expected uuid, p_until date DEFAULT NULL)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := class_tenant(p_class_id);
  v_coach  coaches%ROWTYPE;
  v_paid   text;
  v_price  numeric;
  v_old    uuid;
  v_next   date;
BEGIN
  IF auth.uid() IS NULL OR v_tenant IS NULL
     OR (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'your role cannot change this class''s coach' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_from IS NULL OR p_from > app_today() THEN
    RAISE EXCEPTION 'a coach can start today or earlier, not in the future';
  END IF;

  SELECT * INTO v_coach FROM coaches WHERE id = p_coach_id AND tenant_id = v_tenant FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'that coach does not belong to this business';
  END IF;
  PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;

  LOCK TABLE coach_payouts IN SHARE ROW EXCLUSIVE MODE;
  SELECT max(period_month) INTO v_paid FROM coach_payouts WHERE tenant_id = v_tenant AND status = 'paid';
  IF v_paid >= to_char(p_from, 'YYYY-MM') THEN
    RAISE EXCEPTION 'coach pay is settled up to %, so a new coach can only start from % or later',
      sg_date_label((v_paid || '-01')::date, 'Mon YYYY'),
      sg_date_label(((v_paid || '-01')::date + interval '1 month')::date, 'DD Mon YYYY');
  END IF;

  SELECT r.price_per_lesson, r.paid_coach_id INTO v_price, v_old FROM class_rate_on(p_class_id, p_from) r;
  IF v_old IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'someone has changed this class''s coach since you opened it. Check it and try again';
  END IF;

  SELECT min(effective_from) INTO v_next FROM class_rates
   WHERE class_id = p_class_id AND effective_from > p_from AND paid_coach_id <> v_old;
  IF p_until <> COALESCE(v_next - 1, 'infinity') THEN
    RAISE EXCEPTION 'someone has changed this class''s coach since you opened it. Check it and try again';
  END IF;
  IF v_old = p_coach_id THEN
    UPDATE classes SET coach_id = r.paid_coach_id
      FROM class_rate_on(p_class_id, app_today()) r
     WHERE id = p_class_id AND coach_id <> r.paid_coach_id;
    RETURN v_next - 1;
  END IF;

  IF v_coach.disabled_at IS NOT NULL AND (v_next IS NULL OR v_next > app_today()) THEN
    RAISE EXCEPTION 'that coach''s account is disabled, so they cannot take over the class';
  END IF;
  IF EXISTS (SELECT 1 FROM class_shadow_coaches s
              WHERE s.class_id = p_class_id AND s.coach_id = p_coach_id
                AND (s.effective_to IS NULL OR s.effective_to >= p_from)
                AND (v_next IS NULL OR s.effective_from < v_next)) THEN
    RAISE EXCEPTION 'that coach shadows this class on or after %. End their shadowing before that date first',
      sg_date_label(p_from, 'DD Mon YYYY');
  END IF;

  INSERT INTO class_rates (class_id, price_per_lesson, paid_coach_id, effective_from)
  VALUES (p_class_id, v_price, p_coach_id, p_from)
  ON CONFLICT (class_id, effective_from) DO UPDATE SET paid_coach_id = EXCLUDED.paid_coach_id;
  UPDATE class_rates SET paid_coach_id = p_coach_id
   WHERE class_id = p_class_id AND effective_from > p_from
     AND (v_next IS NULL OR effective_from < v_next);

  DELETE FROM coach_payouts
   WHERE tenant_id = v_tenant AND coach_id IN (v_old, p_coach_id) AND status = 'draft'
     AND period_month >= to_char(p_from, 'YYYY-MM')
     AND (v_next IS NULL OR period_month <= to_char(v_next - 1, 'YYYY-MM'));

  UPDATE classes SET coach_id = r.paid_coach_id
    FROM class_rate_on(p_class_id, app_today()) r
   WHERE id = p_class_id AND coach_id <> r.paid_coach_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, old_value, new_value, tenant_id)
  VALUES (auth.uid(), 'class_coach_changed', 'Class', p_class_id,
          jsonb_build_object('coach_id', v_old),
          jsonb_build_object('coach_id', p_coach_id, 'effective_from', p_from, 'effective_to', v_next - 1),
          v_tenant);
  RETURN v_next - 1;
END;
$function$
;
REVOKE ALL ON FUNCTION public.set_class_coach(uuid, uuid, date, uuid, date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_class_coach(uuid, uuid, date, uuid, date) TO authenticated;

DROP FUNCTION public.set_class_length(uuid, integer, date, integer);
CREATE FUNCTION public.set_class_length(p_class_id uuid, p_minutes integer, p_from date, p_expected integer, p_until date DEFAULT NULL)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := class_tenant(p_class_id);
  v_start  time;
  v_paid   text;
  v_old    smallint;
  v_next   date;
BEGIN
  IF auth.uid() IS NULL OR v_tenant IS NULL
     OR (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'your role cannot change how long this class lasts' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_from IS NULL OR p_from > app_today() THEN
    RAISE EXCEPTION 'a new length can start today or earlier, not in the future';
  END IF;

  SELECT start_time INTO v_start FROM classes WHERE id = p_class_id FOR UPDATE;
  IF p_minutes IS NULL OR p_minutes < 1 THEN
    RAISE EXCEPTION 'a class must last at least 1 minute';
  END IF;
  IF private.minutes_between('00:00', v_start) + p_minutes >= 1440 THEN
    RAISE EXCEPTION 'a class must end before midnight';
  END IF;

  LOCK TABLE coach_payouts IN SHARE ROW EXCLUSIVE MODE;
  v_paid := private.last_paid_coach_month(v_tenant);
  IF v_paid >= to_char(p_from, 'YYYY-MM') THEN
    RAISE EXCEPTION 'coach pay is settled up to %, so a new length can only start from % or later',
      sg_date_label((v_paid || '-01')::date, 'Mon YYYY'),
      sg_date_label(((v_paid || '-01')::date + interval '1 month')::date, 'DD Mon YYYY');
  END IF;

  v_old := private.class_length_on(p_class_id, p_from);
  IF v_old IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'someone has changed how long this class lasts since you opened it: it is now % minutes on %. Check it and try again',
      v_old, sg_date_label(p_from, 'DD Mon YYYY');
  END IF;

  SELECT min(effective_from) INTO v_next FROM class_lengths
   WHERE class_id = p_class_id AND effective_from > p_from AND minutes <> v_old;
  IF p_until <> COALESCE(v_next - 1, 'infinity') THEN
    RAISE EXCEPTION 'someone has changed how long this class lasts since you opened it. Check it and try again';
  END IF;
  IF v_old = p_minutes THEN
    RETURN v_next - 1;
  END IF;

  PERFORM private.record_class_length(p_class_id, p_minutes::smallint, p_from, v_next);
  IF v_next IS NULL THEN
    UPDATE classes SET end_time = start_time + make_interval(mins => p_minutes) WHERE id = p_class_id;
  END IF;
  RETURN v_next - 1;
END;
$function$
;
REVOKE ALL ON FUNCTION public.set_class_length(uuid, integer, date, integer, date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_class_length(uuid, integer, date, integer, date) TO authenticated;

DROP FUNCTION public.set_rain_pay(uuid, boolean, date, boolean);
CREATE FUNCTION public.set_rain_pay(p_tenant_id uuid, p_pays boolean, p_from date, p_expected boolean, p_until date DEFAULT NULL)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_paid text;
  v_old  boolean;
  v_next date;
BEGIN
  IF auth.uid() IS NULL OR p_tenant_id IS NULL
     OR (is_platform_admin() OR has_admin_area(p_tenant_id, 'wages', 'edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'your role cannot change pay for rain' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_pays IS NULL THEN
    RAISE EXCEPTION 'choose whether lessons cancelled by rain are paid';
  END IF;
  IF p_from IS NULL OR p_from > app_today() THEN
    RAISE EXCEPTION 'a change to rain pay can start today or earlier, not in the future';
  END IF;

  PERFORM 1 FROM tenants WHERE id = p_tenant_id FOR NO KEY UPDATE;
  LOCK TABLE coach_payouts IN SHARE ROW EXCLUSIVE MODE;
  v_paid := private.last_paid_coach_month(p_tenant_id);
  IF v_paid >= to_char(p_from, 'YYYY-MM') THEN
    RAISE EXCEPTION 'coach pay is settled up to %, so a change to rain pay can only start from % or later',
      sg_date_label((v_paid || '-01')::date, 'Mon YYYY'),
      sg_date_label(((v_paid || '-01')::date + interval '1 month')::date, 'DD Mon YYYY');
  END IF;

  v_old := private.rain_pays_on(p_tenant_id, p_from);
  IF v_old IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'someone has changed pay for rain since you opened it. Check it and try again';
  END IF;

  SELECT min(effective_from) INTO v_next FROM rain_pay_settings
   WHERE tenant_id = p_tenant_id AND effective_from > p_from AND pays_coach <> v_old;
  IF p_until <> COALESCE(v_next - 1, 'infinity') THEN
    RAISE EXCEPTION 'someone has changed pay for rain since you opened it. Check it and try again';
  END IF;
  IF v_old = p_pays THEN
    RETURN v_next - 1;
  END IF;

  PERFORM private.record_rain_pay(p_tenant_id, p_pays, p_from, v_next);
  IF v_next IS NULL THEN
    UPDATE tenants SET rain_pays_coach = p_pays WHERE id = p_tenant_id;
  END IF;
  RETURN v_next - 1;
END;
$function$
;
REVOKE ALL ON FUNCTION public.set_rain_pay(uuid, boolean, date, boolean, date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_rain_pay(uuid, boolean, date, boolean, date) TO authenticated;
