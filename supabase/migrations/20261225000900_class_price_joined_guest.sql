CREATE OR REPLACE FUNCTION public.set_class_price(p_class_id uuid, p_price numeric, p_from date, p_expected numeric)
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
$function$;

