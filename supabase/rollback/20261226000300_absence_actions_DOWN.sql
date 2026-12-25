DROP TRIGGER trg_zz_undated_product_offered ON public.package_products;
DROP TRIGGER trg_zz_undated_product_reoffered ON public.package_products;
DROP TRIGGER trg_zz_undated_package_sold ON public.parent_packages;
DROP FUNCTION public.undated_needs_charging();
DROP TRIGGER trg_absence_parent_unlinked ON public.parent_students;

CREATE OR REPLACE FUNCTION public.derive_package_product_validity()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF current_user = 'authenticated' AND NEW.no_expiry THEN
    RAISE EXCEPTION 'A package without an end date cannot be offered yet.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.validity_weeks IS NULL AND NEW.validity_months IS NOT NULL THEN
    NEW.validity_weeks := GREATEST(1, round(NEW.validity_months * 52.0 / 12.0)::int);
  ELSIF NEW.validity_months IS NULL AND NEW.validity_weeks IS NOT NULL THEN
    NEW.validity_months := GREATEST(1, round(NEW.validity_weeks * 12.0 / 52.0)::int);
  END IF;
  RETURN NEW;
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
  SELECT tenant_id INTO v_tenant FROM parent_packages WHERE id = p_package;
  IF auth.uid() IS NULL OR v_tenant IS NULL
     OR NOT COALESCE(is_platform_admin() OR has_admin_area(v_tenant, 'packages', 'edit'), false) THEN
    RAISE EXCEPTION 'not authorised to change this package' USING ERRCODE = 'insufficient_privilege';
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
  RETURN v_drawn;
END;
$function$;

DROP FUNCTION public.absence_parent_unlinked();

DROP FUNCTION public.absence_undo_reasons(uuid);

DROP FUNCTION public.missed_lesson_costs(uuid,uuid[],date[]);

DROP FUNCTION public.record_absence_message(uuid,uuid,date,timestamp with time zone,text);

DROP FUNCTION public.repeated_misses(uuid);

DROP FUNCTION public.set_absence_charging(uuid,boolean,integer,bigint);

DROP FUNCTION public.set_package_end_date_removed(uuid,boolean);

DROP FUNCTION public.undo_absence_charge(uuid,uuid,text);

DROP FUNCTION private.require_undo_absence(uuid,text);
