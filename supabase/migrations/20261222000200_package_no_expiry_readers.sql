CREATE OR REPLACE FUNCTION public.package_candidates_for(p_session uuid, p_student uuid)
 RETURNS TABLE(package_id uuid, rate numeric, value_remaining numeric, expires_on date, confirmed_at timestamp with time zone, lesson_date date, tenant_id uuid, draw_rank integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH les AS (
    SELECT ls.session_date, c.tenant_id,
           COALESCE((SELECT mb.category_id FROM makeup_bookings mb
                      WHERE mb.student_id = p_student AND mb.class_id = ls.class_id
                        AND mb.session_date = ls.session_date AND mb.cancelled_at IS NULL
                      ORDER BY mb.booked_at LIMIT 1),
                    c.category_id) AS category_id
      FROM lesson_sessions ls
      JOIN classes c ON c.id = ls.class_id
     WHERE ls.id = p_session
  )
  SELECT pp.id, pp.rate_per_lesson, pp.value_remaining, pp.expires_on, pp.confirmed_at,
         les.session_date, les.tenant_id,
         (row_number() OVER (ORDER BY (pp.student_id IS NULL), pp.expires_on, pp.confirmed_at, pp.id))::integer
    FROM les
    JOIN parent_packages pp ON pp.tenant_id = les.tenant_id
   WHERE pp.status = 'active'
     AND pp.parent_id IN (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = p_student)
     AND (pp.student_id IS NULL OR pp.student_id = p_student)
     AND (pp.category_id IS NULL OR pp.category_id = les.category_id)
     AND les.session_date >= pp.start_date
     AND (pp.no_expiry OR les.session_date <= pp.expires_on)
     AND NOT EXISTS (SELECT 1 FROM invoice_items ii
                      WHERE ii.lesson_session_id = p_session AND ii.student_id = p_student)
     AND NOT EXISTS (SELECT 1 FROM package_applications pa
                      WHERE pa.lesson_session_id = p_session AND pa.student_id = p_student
                        AND pa.reversed_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM student_settlements ss
                      WHERE ss.student_id = p_student AND ss.reversed_at IS NULL
                        AND ss.settled_through >= les.session_date)
   ORDER BY 8
$function$;

CREATE OR REPLACE FUNCTION public.package_backlog_lessons(p_package uuid)
 RETURNS TABLE(lesson_session_id uuid, student_id uuid, session_date date, class_title text, student_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT a.lesson_session_id, a.student_id, ls.session_date, c.title, s.full_name
    FROM parent_packages pp
    JOIN parent_students ps ON ps.parent_id = pp.parent_id
    JOIN attendance a       ON a.student_id = ps.student_id
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c          ON c.id = ls.class_id AND c.tenant_id = pp.tenant_id
    JOIN students s         ON s.id = a.student_id
   WHERE pp.id = p_package
     AND (pp.student_id IS NULL OR a.student_id = pp.student_id)
     AND a.status IN ('present', 'trial_paid')
     AND ls.session_date >= pp.start_date
     AND (pp.no_expiry OR ls.session_date <= pp.expires_on)
     AND NOT EXISTS (SELECT 1 FROM billing_periods bp
                      WHERE bp.tenant_id = pp.tenant_id
                        AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM'))
     AND EXISTS (SELECT 1 FROM package_candidates_for(a.lesson_session_id, a.student_id) pc
                  WHERE pc.package_id = p_package)
   ORDER BY ls.session_date, a.student_id, ls.start_time, ls.id
$function$;

CREATE OR REPLACE FUNCTION public.guard_package_draw_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant     UUID;
  v_date       DATE;
  v_pkg        RECORD;
  v_left_now   INTEGER;
  v_left_after INTEGER;
  v_found      INTEGER := 0;
  v_first_date DATE;
  v_first_kid  TEXT;
  v_first_cls  TEXT;
  v_refuse     BOOLEAN := false;
BEGIN
  IF NEW.status NOT IN ('present', 'trial_paid') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM attendance a
                WHERE a.lesson_session_id = NEW.lesson_session_id AND a.student_id = NEW.student_id) THEN
      RETURN NEW;
    END IF;
  ELSIF OLD.status IN ('present', 'trial_paid') THEN
    RETURN NEW;
  END IF;

  BEGIN
    SELECT c.tenant_id, ls.session_date INTO v_tenant, v_date
      FROM lesson_sessions ls JOIN classes c ON c.id = ls.class_id
     WHERE ls.id = NEW.lesson_session_id;
    IF v_tenant IS NULL THEN
      RETURN NEW;
    END IF;

    SELECT pp.id, pp.parent_id, pp.category_id, pp.start_date, pp.expires_on,
           pp.rate_per_lesson, pp.value_remaining, pp.student_id, pp.no_expiry
      INTO v_pkg
      FROM package_candidates_for(NEW.lesson_session_id, NEW.student_id) c
      JOIN parent_packages pp ON pp.id = c.package_id
     WHERE c.value_remaining >= c.rate
     ORDER BY c.draw_rank
     LIMIT 1;
    IF v_pkg.id IS NULL THEN
      RETURN NEW;
    END IF;

    v_left_now   := floor(v_pkg.value_remaining / v_pkg.rate_per_lesson)::INTEGER;
    v_left_after := v_left_now - 1;

    SELECT count(*),
           (array_agg(q.session_date ORDER BY q.session_date, q.full_name, q.title))[1],
           (array_agg(q.full_name    ORDER BY q.session_date, q.full_name, q.title))[1],
           (array_agg(q.title        ORDER BY q.session_date, q.full_name, q.title))[1]
      INTO v_found, v_first_date, v_first_kid, v_first_cls
      FROM (
        SELECT p.session_date, s.full_name, c.title
          FROM classes c
          CROSS JOIN LATERAL class_unmarked_lesson_pairs(c.id) p
          JOIN students s ON s.id = p.student_id
         WHERE c.tenant_id = v_tenant
           AND (EXISTS (SELECT 1 FROM student_class_enrolments e JOIN parent_students ps ON ps.student_id = e.student_id
                         WHERE e.class_id = c.id AND ps.parent_id = v_pkg.parent_id)
                OR EXISTS (SELECT 1 FROM makeup_bookings mb JOIN parent_students ps ON ps.student_id = mb.student_id
                            WHERE mb.class_id = c.id AND ps.parent_id = v_pkg.parent_id AND mb.cancelled_at IS NULL)
                OR EXISTS (SELECT 1 FROM trial_bookings tb JOIN parent_students ps ON ps.student_id = tb.student_id
                            WHERE tb.class_id = c.id AND ps.parent_id = v_pkg.parent_id AND tb.cancelled_at IS NULL))
           AND (c.deactivated_at IS NULL
                OR p.session_date <= (c.deactivated_at AT TIME ZONE 'Asia/Singapore')::date)
           AND EXISTS (SELECT 1 FROM parent_students ps
                        WHERE ps.student_id = p.student_id AND ps.parent_id = v_pkg.parent_id)
           AND (v_pkg.student_id IS NULL OR p.student_id = v_pkg.student_id)
           AND p.session_date <  v_date
           AND p.session_date >= markable_floor(v_tenant)
           AND p.session_date >= v_pkg.start_date
           AND (v_pkg.no_expiry OR p.session_date <= v_pkg.expires_on)
           AND NOT EXISTS (SELECT 1 FROM lesson_sessions lx
                            WHERE lx.class_id = c.id AND lx.session_date = p.session_date
                              AND lx.cancelled_at IS NOT NULL)
           AND (v_pkg.category_id IS NULL
                OR v_pkg.category_id = COALESCE(
                     (SELECT mb.category_id FROM makeup_bookings mb
                       WHERE mb.student_id = p.student_id AND mb.class_id = c.id
                         AND mb.session_date = p.session_date AND mb.cancelled_at IS NULL
                       ORDER BY mb.booked_at LIMIT 1),
                     c.category_id))
         ORDER BY p.session_date, s.full_name, c.title
         LIMIT v_left_after + 1
      ) q;

    v_refuse := v_found > v_left_after;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'guard_package_draw_order failed open for lesson % student %: % (%)',
      NEW.lesson_session_id, NEW.student_id, SQLERRM, SQLSTATE;
    RETURN NEW;
  END;

  IF v_refuse THEN
    RAISE EXCEPTION '%', format(
      'Mark %s first — the package has %s lesson%s left. (%s · %s) Nothing was saved.',
      sg_date_label(v_first_date, 'FMDD Mon'), v_left_now, CASE WHEN v_left_now = 1 THEN '' ELSE 's' END,
      COALESCE(v_first_kid, 'a sibling'), COALESCE(v_first_cls, 'another class'))
      USING ERRCODE = 'PK001';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.assert_package_kind_free(p_tenant uuid, p_parent uuid, p_single_child boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('package_kind:' || p_parent::text || ':' || p_tenant::text, 0));
  IF EXISTS (
    SELECT 1 FROM parent_packages pp
     WHERE pp.parent_id = p_parent
       AND pp.tenant_id = p_tenant
       AND (pp.student_id IS NOT NULL) <> p_single_child
       AND (pp.status = 'pending'
            OR (pp.status = 'active'
                AND pp.value_remaining >= pp.rate_per_lesson
                AND (pp.no_expiry OR pp.expires_on >= app_today())))
  ) THEN
    IF p_single_child THEN
      RAISE EXCEPTION 'This family already has a shared package that is pending or has lessons left — a one-child package can be bought once it is used up.'
        USING ERRCODE = 'check_violation';
    ELSE
      RAISE EXCEPTION 'This family has a one-child package that is pending or has lessons left — a shared package can be bought once it is used up.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.holiday_covering_package(p_student_id uuid, p_date date, p_category_id uuid, p_tenant_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT pp.id
  FROM parent_packages pp
  JOIN parent_students ps ON ps.parent_id = pp.parent_id
  WHERE ps.student_id = p_student_id
    AND pp.tenant_id = p_tenant_id
    AND pp.status = 'active'
    AND NOT pp.no_expiry
    AND (pp.student_id IS NULL OR pp.student_id = p_student_id)
    AND (pp.category_id IS NULL OR pp.category_id = p_category_id)
    AND p_date >= pp.start_date
    AND p_date <  COALESCE(pp.carried_over_start, pp.start_date) + (pp.validity_weeks * 7)
  ORDER BY (pp.student_id IS NULL), pp.expires_on, pp.confirmed_at, pp.id
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.apply_holiday_reconcile(p_dates date[])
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
      AND NOT EXISTS (SELECT 1 FROM parent_packages kept WHERE kept.id = phe.parent_package_id AND kept.no_expiry)
      AND NOT EXISTS (
        SELECT 1
        FROM attendance a
        JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
        JOIN classes c          ON c.id  = ls.class_id
        WHERE a.status = 'holiday'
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
    WHERE a.status = 'holiday'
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

CREATE OR REPLACE FUNCTION public.apply_cancel_reconcile(p_class_id uuid, p_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_touched UUID[];
BEGIN
  IF p_class_id IS NULL OR p_date IS NULL THEN
    RETURN;
  END IF;

  WITH del AS (
    DELETE FROM package_cancel_extensions pce
    WHERE pce.class_id = p_class_id
      AND pce.session_date = p_date
      AND NOT EXISTS (SELECT 1 FROM parent_packages kept WHERE kept.id = pce.parent_package_id AND kept.no_expiry)
      AND NOT EXISTS (
        SELECT 1
        FROM lesson_sessions ls
        JOIN classes c ON c.id = ls.class_id
        JOIN student_class_enrolments e
          ON e.class_id = ls.class_id
         AND (e.enrolled_at   AT TIME ZONE 'Asia/Singapore')::date <= ls.session_date
         AND (e.unenrolled_at IS NULL
              OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= ls.session_date)
        WHERE ls.class_id = p_class_id
          AND ls.session_date = p_date
          AND ls.cancelled_at IS NOT NULL
          AND holiday_covering_package(e.student_id, ls.session_date, c.category_id, c.tenant_id)
              = pce.parent_package_id
      )
    RETURNING pce.parent_package_id
  ),
  ins AS (
    INSERT INTO package_cancel_extensions (parent_package_id, class_id, session_date, applied_days)
    SELECT DISTINCT
           holiday_covering_package(e.student_id, ls.session_date, c.category_id, c.tenant_id) AS pkg,
           p_class_id,
           p_date,
           t.holiday_extension_days
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
    JOIN student_class_enrolments e
      ON e.class_id = ls.class_id
     AND (e.enrolled_at   AT TIME ZONE 'Asia/Singapore')::date <= ls.session_date
     AND (e.unenrolled_at IS NULL
          OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= ls.session_date)
    JOIN parent_packages pp
      ON pp.id = holiday_covering_package(e.student_id, ls.session_date, c.category_id, c.tenant_id)
    JOIN tenants t ON t.id = c.tenant_id
    WHERE ls.class_id = p_class_id
      AND ls.session_date = p_date
      AND ls.cancelled_at IS NOT NULL
      AND t.holiday_extension_days > 0
    ON CONFLICT (parent_package_id, class_id, session_date) DO NOTHING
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
    cancel_extension_days = COALESCE(
      (SELECT SUM(applied_days) FROM package_cancel_extensions WHERE parent_package_id = pp.id), 0)::int,
    expires_on = package_effective_end(
      COALESCE(pp.carried_over_start, pp.start_date), pp.validity_weeks,
      pp.holiday_extension_days,
      COALESCE((SELECT SUM(applied_days) FROM package_cancel_extensions WHERE parent_package_id = pp.id), 0)::int,
      pp.manual_extension_days)
  WHERE pp.id = ANY(v_touched)
    AND pp.start_date IS NOT NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.extend_package(p_package_id uuid, p_days integer, p_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  pp parent_packages%ROWTYPE;
BEGIN
  SELECT * INTO pp FROM parent_packages WHERE id = p_package_id;
  IF pp.id IS NULL THEN
    RAISE EXCEPTION 'Unknown package.' USING ERRCODE = 'no_data_found';
  END IF;

  IF NOT (is_platform_admin() OR has_admin_area(pp.tenant_id, 'packages', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to extend this package.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF pp.status <> 'active' THEN
    RAISE EXCEPTION 'Only an active package can be extended.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF pp.no_expiry THEN
    RAISE EXCEPTION 'This package has no end date to extend.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_days IS NULL OR p_days < 1 OR p_days > 365 THEN
    RAISE EXCEPTION 'Extension must be between 1 and 365 days.'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE parent_packages SET
    manual_extension_days = manual_extension_days + p_days,
    expires_on = package_effective_end(COALESCE(carried_over_start, start_date), validity_weeks,
                                       holiday_extension_days,
                                       cancel_extension_days,
                                       manual_extension_days + p_days)
  WHERE id = p_package_id;

  INSERT INTO package_extension_events (parent_package_id, kind, delta_days, reason, created_by)
  VALUES (p_package_id, 'manual', p_days, COALESCE(NULLIF(trim(p_reason), ''), 'Manual extension'),
          auth.uid());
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

CREATE OR REPLACE FUNCTION public.student_package_coverage()
 RETURNS TABLE(student_id uuid, parent_id uuid, tenant_id uuid, coverage text, lessons_remaining integer, package_id uuid, package_name text, expires_on date, low boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
WITH live AS (
  SELECT lv.parent_package_id, lv.parent_id, lv.tenant_id, lv.category_id,
         lv.live_lessons_remaining, lv.expires_on, lv.name,
         pp.student_id AS own_student, pp.no_expiry
  FROM package_live_balances() lv
  JOIN parent_packages pp ON pp.id = lv.parent_package_id
  WHERE (pp.no_expiry OR lv.expires_on >= (app_now() AT TIME ZONE 'Asia/Singapore')::date)
    AND pp.start_date <= (app_now() AT TIME ZONE 'Asia/Singapore')::date
),
links AS (
  SELECT ps.student_id, ps.parent_id, s.tenant_id
  FROM parent_students ps
  JOIN students s ON s.id = ps.student_id
),
cats AS (
  SELECT DISTINCT sce.student_id, c.category_id
  FROM student_class_enrolments sce
  JOIN classes c ON c.id = sce.class_id
  WHERE sce.is_active
),
kid AS (
  SELECT l.student_id, l.parent_id, l.tenant_id,
         COALESCE(sum(lv.live_lessons_remaining) FILTER (WHERE u.usable), 0)::integer AS kid_left,
         max(lv.expires_on)                      AS kid_max_expiry,
         bool_or(lv.no_expiry AND u.usable AND lv.live_lessons_remaining > 0) AS kid_open_ended
  FROM links l
  JOIN live lv ON lv.parent_id = l.parent_id AND lv.tenant_id = l.tenant_id
              AND (lv.own_student IS NULL OR lv.own_student = l.student_id)
  CROSS JOIN LATERAL (
    SELECT NOT lv.no_expiry OR lv.category_id IS NULL
        OR NOT EXISTS (SELECT 1 FROM cats ct WHERE ct.student_id = l.student_id)
        OR EXISTS (SELECT 1 FROM cats ct WHERE ct.student_id = l.student_id AND ct.category_id = lv.category_id) AS usable
  ) u
  GROUP BY l.student_id, l.parent_id, l.tenant_id
),
open_row AS (
  SELECT DISTINCT pp.parent_id, pp.tenant_id, pp.student_id AS own_student
  FROM parent_packages pp
  WHERE pp.status = 'pending'
     OR (pp.status = 'active'
         AND pp.start_date > (app_now() AT TIME ZONE 'Asia/Singapore')::date)
),
kid_low AS (
  SELECT k.student_id, k.parent_id, k.tenant_id,
    ( (k.kid_left <= t.low_package_lessons
       OR (NOT k.kid_open_ended
           AND k.kid_max_expiry - (app_now() AT TIME ZONE 'Asia/Singapore')::date
                 <= t.package_expiry_warning_days))
      AND NOT EXISTS (SELECT 1 FROM open_row o
                       WHERE o.parent_id = k.parent_id AND o.tenant_id = k.tenant_id
                         AND (o.own_student IS NULL OR o.own_student = k.student_id))
    ) AS low
  FROM kid k
  JOIN tenants t ON t.id = k.tenant_id
),
verdict AS (
  SELECT
    l.student_id, l.parent_id, l.tenant_id,
    (SELECT count(*) FROM cats ct WHERE ct.student_id = l.student_id) AS n_cats,
    (SELECT count(*) FROM cats ct
      WHERE ct.student_id = l.student_id
        AND EXISTS (
          SELECT 1 FROM live lv
          WHERE lv.parent_id = l.parent_id
            AND lv.tenant_id = l.tenant_id
            AND (lv.own_student IS NULL OR lv.own_student = l.student_id)
            AND (lv.category_id IS NULL OR lv.category_id = ct.category_id)
        )) AS n_covered,
    EXISTS (
      SELECT 1 FROM live lv
      WHERE lv.parent_id = l.parent_id AND lv.tenant_id = l.tenant_id
        AND (lv.own_student IS NULL OR lv.own_student = l.student_id)
    ) AS has_any
  FROM links l
),
cover AS (
  SELECT v.student_id, v.parent_id,
    (SELECT lv.parent_package_id FROM live lv
      WHERE lv.parent_id = v.parent_id AND lv.tenant_id = v.tenant_id
        AND (lv.own_student IS NULL OR lv.own_student = v.student_id)
        AND (lv.category_id IS NULL
             OR lv.category_id IN (SELECT ct.category_id FROM cats ct
                                    WHERE ct.student_id = v.student_id))
      ORDER BY (lv.live_lessons_remaining > 0) DESC, lv.expires_on, lv.parent_package_id
      LIMIT 1) AS package_id
  FROM verdict v
)
SELECT
  v.student_id,
  v.parent_id,
  v.tenant_id,
  CASE
    WHEN v.n_cats = 0 THEN CASE WHEN v.has_any THEN 'package' ELSE 'ad_hoc' END
    WHEN v.n_covered = 0 THEN 'ad_hoc'
    WHEN v.n_covered = v.n_cats THEN 'package'
    ELSE 'mixed'
  END AS coverage,
  CASE
    WHEN (v.n_cats = 0 AND v.has_any) OR v.n_covered > 0 THEN
      (SELECT sum(lv.live_lessons_remaining)::integer
       FROM live lv
       WHERE lv.parent_id = v.parent_id
         AND lv.tenant_id = v.tenant_id
         AND (lv.own_student IS NULL OR lv.own_student = v.student_id)
         AND (v.n_cats = 0
              OR lv.category_id IS NULL
              OR lv.category_id IN (SELECT ct.category_id FROM cats ct
                                     WHERE ct.student_id = v.student_id)))
    ELSE NULL
  END AS lessons_remaining,
  cv.package_id,
  (SELECT lv.name       FROM live lv WHERE lv.parent_package_id = cv.package_id) AS package_name,
  (SELECT lv.expires_on FROM live lv WHERE lv.parent_package_id = cv.package_id) AS expires_on,
  CASE WHEN ((v.n_cats = 0 AND v.has_any) OR v.n_covered > 0)
       THEN COALESCE(kl.low, false) ELSE false END AS low
FROM verdict v
LEFT JOIN cover cv    ON cv.student_id = v.student_id AND cv.parent_id = v.parent_id
LEFT JOIN kid_low kl  ON kl.student_id = v.student_id AND kl.parent_id = v.parent_id AND kl.tenant_id = v.tenant_id
$function$;

CREATE OR REPLACE FUNCTION public.package_renewal_candidates()
 RETURNS TABLE(parent_id uuid, tenant_id uuid, parent_name text, parent_phone text, children text, package_name text, lessons_left integer, expires_on date, expired_days_ago integer, original_product_id uuid, suggested_product_id uuid, has_open_offer boolean, student_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
WITH today AS (SELECT (app_now() AT TIME ZONE 'Asia/Singapore')::date AS d),
cov AS MATERIALIZED (
  SELECT * FROM student_package_coverage()
),
own_kids AS (
  SELECT DISTINCT pp.student_id, pp.parent_id, pp.tenant_id
  FROM parent_packages pp
  WHERE pp.student_id IS NOT NULL
    AND pp.status = 'active'
    AND pp.start_date <= (SELECT d FROM today)
    AND (pp.expires_on >= (SELECT d FROM today)
         OR (pp.no_expiry
             AND (pp.value_remaining >= pp.rate_per_lesson
                  OR NOT EXISTS (SELECT 1 FROM parent_packages later
                                  WHERE later.parent_id = pp.parent_id AND later.tenant_id = pp.tenant_id
                                    AND later.student_id IS NULL AND later.status = 'active'
                                    AND later.confirmed_at > pp.confirmed_at))))
),
low_fams AS (
  SELECT DISTINCT c.parent_id, c.tenant_id FROM cov c
  WHERE c.low
    AND NOT EXISTS (SELECT 1 FROM own_kids k
                     WHERE k.student_id = c.student_id AND k.parent_id = c.parent_id AND k.tenant_id = c.tenant_id)
),
low_kids AS (
  SELECT DISTINCT c.student_id, c.parent_id, c.tenant_id FROM cov c
  JOIN own_kids k ON k.student_id = c.student_id AND k.parent_id = c.parent_id AND k.tenant_id = c.tenant_id
  WHERE c.low
),
expired_fams AS (
  SELECT pp.parent_id, pp.tenant_id,
         (SELECT d FROM today) - max(pp.expires_on) AS expired_days_ago
  FROM parent_packages pp
  WHERE pp.status = 'active'
    AND pp.student_id IS NULL
    AND pp.expires_on <  (SELECT d FROM today)
    AND pp.expires_on >= (SELECT d FROM today) - 30
    AND NOT EXISTS (
      SELECT 1 FROM parent_packages o
      WHERE o.parent_id = pp.parent_id AND o.tenant_id = pp.tenant_id
        AND (o.status = 'pending'
             OR (o.status = 'active' AND ((o.no_expiry AND o.value_remaining >= o.rate_per_lesson)
                                      OR o.expires_on >= (SELECT d FROM today))))
    )
  GROUP BY pp.parent_id, pp.tenant_id
),
expired_kids AS (
  SELECT pp.student_id, pp.parent_id, pp.tenant_id,
         (SELECT d FROM today) - max(pp.expires_on) AS expired_days_ago
  FROM parent_packages pp
  WHERE pp.status = 'active'
    AND pp.student_id IS NOT NULL
    AND pp.expires_on <  (SELECT d FROM today)
    AND pp.expires_on >= (SELECT d FROM today) - 30
    AND NOT EXISTS (
      SELECT 1 FROM parent_packages o
      WHERE o.parent_id = pp.parent_id AND o.tenant_id = pp.tenant_id
        AND (o.student_id IS NULL OR o.student_id = pp.student_id)
        AND (o.status = 'pending'
             OR (o.status = 'active' AND ((o.no_expiry AND o.value_remaining >= o.rate_per_lesson)
                                      OR o.expires_on >= (SELECT d FROM today))))
    )
  GROUP BY pp.student_id, pp.parent_id, pp.tenant_id
),
fams AS (
  SELECT parent_id, tenant_id, NULL::uuid AS student_id, NULL::integer AS expired_days_ago FROM low_fams
  UNION
  SELECT parent_id, tenant_id, NULL::uuid, expired_days_ago FROM expired_fams
        WHERE (parent_id, tenant_id) NOT IN (SELECT parent_id, tenant_id FROM low_fams)
  UNION
  SELECT parent_id, tenant_id, student_id, NULL::integer FROM low_kids
  UNION
  SELECT parent_id, tenant_id, student_id, expired_days_ago FROM expired_kids
        WHERE (student_id, parent_id, tenant_id) NOT IN (SELECT student_id, parent_id, tenant_id FROM low_kids)
),
original AS (
  SELECT DISTINCT ON (pp.parent_id, pp.tenant_id, pp.student_id)
         pp.parent_id, pp.tenant_id, pp.student_id, pp.product_id, pp.category_id
  FROM parent_packages pp
  WHERE pp.status <> 'cancelled'
  ORDER BY pp.parent_id, pp.tenant_id, pp.student_id, pp.requested_at DESC
)
SELECT
  f.parent_id,
  f.tenant_id,
  pr.full_name AS parent_name,
  pr.phone     AS parent_phone,
  CASE WHEN f.student_id IS NULL THEN
    (SELECT string_agg(s.full_name, ', ' ORDER BY s.full_name)
       FROM parent_students ps JOIN students s ON s.id = ps.student_id
      WHERE ps.parent_id = f.parent_id AND s.is_active)
  ELSE (SELECT s.full_name FROM students s WHERE s.id = f.student_id)
  END AS children,
  (SELECT c.package_name FROM cov c
    WHERE c.parent_id = f.parent_id AND c.tenant_id = f.tenant_id
      AND (f.student_id IS NULL OR c.student_id = f.student_id)
      AND c.package_id IS NOT NULL
    ORDER BY c.expires_on NULLS LAST LIMIT 1) AS package_name,
  (SELECT max(c.lessons_remaining) FROM cov c
    WHERE c.parent_id = f.parent_id AND c.tenant_id = f.tenant_id
      AND (f.student_id IS NULL OR c.student_id = f.student_id)) AS lessons_left,
  (SELECT min(c.expires_on) FROM cov c
    WHERE c.parent_id = f.parent_id AND c.tenant_id = f.tenant_id
      AND (f.student_id IS NULL OR c.student_id = f.student_id)
      AND c.package_id IS NOT NULL) AS expires_on,
  f.expired_days_ago,
  o.product_id AS original_product_id,
  COALESCE(
    CASE WHEN op.is_active THEN o.product_id END,
    cat.default_product_id,
    t.default_package_product_id
  ) AS suggested_product_id,
  EXISTS (SELECT 1 FROM parent_packages x
           WHERE x.parent_id = f.parent_id AND x.tenant_id = f.tenant_id
             AND x.student_id IS NOT DISTINCT FROM f.student_id
             AND x.status = 'pending' AND x.offered_by IS NOT NULL
             AND x.paid_claimed_at IS NULL AND x.superseded_by IS NULL) AS has_open_offer,
  f.student_id
FROM fams f
JOIN parents pa   ON pa.id = f.parent_id
JOIN profiles pr  ON pr.id = pa.profile_id
JOIN tenants t    ON t.id = f.tenant_id
LEFT JOIN original o           ON o.parent_id = f.parent_id AND o.tenant_id = f.tenant_id
                              AND o.student_id IS NOT DISTINCT FROM f.student_id
LEFT JOIN package_products op  ON op.id = o.product_id
LEFT JOIN class_categories cat ON cat.id = o.category_id
$function$;

CREATE OR REPLACE FUNCTION public.parent_table(p_query jsonb, p_column text DEFAULT ''::text, p_show_inactive boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
  packages boolean := public.has_admin_area(business,'packages','view') IS TRUE;
  keys text[] := ARRAY['full_name','email','phone','is_active','payment','children'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);
  IF p_show_inactive IS NULL THEN RAISE invalid_parameter_value; END IF;
  IF NOT packages AND (sort_key='payment' OR p_column='payment' OR (p_query->'filters') ? 'payment') THEN
    RAISE insufficient_privilege;
  END IF;

  WITH scoped AS MATERIALIZED (
    SELECT pt.parent_id AS id,pt.parent_id,pt.tenant_id,pt.is_active,pt.inactivated_at,
      coalesce(pr.full_name,'—') AS full_name,coalesce(pr.email,'—') AS email,pr.phone
    FROM public.parent_tenants pt LEFT JOIN public.parents p ON p.id=pt.parent_id
    LEFT JOIN public.profiles pr ON pr.id=p.profile_id
    WHERE pt.tenant_id=business AND (p_show_inactive OR pt.is_active)
  ), kids AS (
    SELECT ps.parent_id,jsonb_agg(jsonb_build_object('id',s.id,'full_name',s.full_name,'is_active',s.is_active)
      ORDER BY s.full_name COLLATE public.admin_natural,s.id) AS children,
      count(*) FILTER (WHERE s.is_active) AS active,count(*) AS total
    FROM public.parent_students ps JOIN public.students s ON s.id=ps.student_id AND s.tenant_id=business
    GROUP BY ps.parent_id
  ), balances AS (
    SELECT parent_id,sum(live_lessons_remaining) AS lessons_remaining
    FROM public.package_live_balances()
    WHERE packages AND tenant_id=business AND (expires_on IS NULL OR expires_on>=public.app_today())
    GROUP BY parent_id
  ), projected AS (
    SELECT jsonb_build_object(
      'data',to_jsonb(f)||jsonb_build_object('children',coalesce(k.children,'[]'),'lessons_remaining',b.lessons_remaining),
      'sort',CASE sort_key
        WHEN 'is_active' THEN to_jsonb((NOT f.is_active)::int)
        WHEN 'children' THEN to_jsonb(coalesce(k.active,0))
        WHEN 'payment' THEN to_jsonb(coalesce(b.lessons_remaining,-1))
        ELSE to_jsonb(f)->sort_key END,
      'options',jsonb_build_object(
        'full_name',jsonb_build_array(jsonb_build_array(f.id,f.full_name,f.email)),
        'email',jsonb_build_array(jsonb_build_array(nullif(f.email,'—'),nullif(f.email,'—'))),
        'phone',jsonb_build_array(jsonb_build_array(f.phone,f.phone)),
        'is_active',jsonb_build_array(jsonb_build_array(CASE WHEN f.is_active THEN 'active' ELSE 'inactive' END,
          CASE WHEN f.is_active THEN 'Active' ELSE 'Inactive' END)),
        'children',jsonb_build_array(jsonb_build_array(k.active||':'||k.total,k.active||' of '||k.total||' active')),
        'payment',jsonb_build_array(jsonb_build_array(coalesce(b.lessons_remaining::text,'ad_hoc'),
          coalesce('Package · '||b.lessons_remaining||' left','Ad-hoc'))))) AS item
    FROM scoped f LEFT JOIN kids k ON k.parent_id=f.id LEFT JOIN balances b ON b.parent_id=f.id
    WHERE term='' OR strpos(lower(f.full_name),term)>0 OR strpos(lower(f.email),term)>0
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped)) ||
    jsonb_build_object('summary',jsonb_build_object('canSeePayment',packages))
  INTO result FROM projected;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.student_table_choices(p_query jsonb, p_column text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  tenant uuid := public.current_tenant_id();
  money boolean := public.has_admin_area(tenant,'packages','view') IS TRUE;
  sorts text[] := ARRAY['full_name','age','gender','date_of_birth','level_label','parent_name','status','class_sort_key','coach_name'];
  payment text[] := ARRAY['package','left','expires'];
  columns_allowed text[] := sorts || payment || ARRAY['postal'];
  keys text[] := ARRAY['search','searchField','statusFilter','lowOnly','unclaimedOnly','filters','sort','offset','limit'];
  filters jsonb := p_query->'filters';
  sorting jsonb := p_query->'sort';
  sort_key text := sorting->>'key';
  ascending_order boolean := sorting->>'dir' = 'asc';
  term text := lower(btrim(p_query->>'search'));
  shortcut text := p_query->>'statusFilter';
  start_at bigint;
  batch integer;
  result jsonb;
BEGIN
  IF public.has_admin_area(tenant,'operations','view') IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  IF jsonb_typeof(p_query) IS DISTINCT FROM 'object' THEN
    RAISE invalid_parameter_value;
  END IF;
  IF NOT p_query ?& keys OR p_query - keys <> '{}' OR
     jsonb_typeof(p_query->'search') <> 'string' OR
     (p_query->>'searchField' IN ('student','parent')) IS NOT TRUE OR
     (shortcut IN ('All','Active','Inactive','Assigned','Unassigned')) IS NOT TRUE OR
     jsonb_typeof(p_query->'lowOnly') <> 'boolean' OR jsonb_typeof(p_query->'unclaimedOnly') <> 'boolean' OR
     jsonb_typeof(filters) <> 'object' OR jsonb_typeof(sorting) <> 'object' OR
     jsonb_typeof(p_query->'offset') <> 'number' OR jsonb_typeof(p_query->'limit') <> 'number' THEN
    RAISE invalid_parameter_value;
  END IF;
  IF sorting - ARRAY['key','dir'] <> '{}' OR (sort_key = ANY(sorts)) IS NOT TRUE OR
     (sorting->>'dir' IN ('asc','desc')) IS NOT TRUE OR
     filters - columns_allowed <> '{}' OR (p_column IS NOT NULL AND p_column <> ALL(columns_allowed)) OR
     EXISTS (SELECT FROM jsonb_each(filters) WHERE jsonb_typeof(value) <> 'array') THEN
    RAISE invalid_parameter_value;
  END IF;
  IF EXISTS (SELECT FROM jsonb_each(filters) f CROSS JOIN LATERAL jsonb_array_elements(f.value) v
             WHERE jsonb_typeof(v.value) NOT IN ('string','null')) OR
     (p_query->>'offset')::numeric NOT BETWEEN 0 AND 9007199254740991 OR
     (p_query->>'limit')::numeric NOT BETWEEN 1 AND 1000 THEN
    RAISE invalid_parameter_value;
  END IF;
  start_at := (p_query->>'offset')::numeric;
  batch := (p_query->>'limit')::numeric;
  IF start_at <> (p_query->>'offset')::numeric OR batch <> (p_query->>'limit')::numeric OR
     start_at % batch <> 0 OR start_at + batch > 9007199254740991 THEN
    RAISE invalid_parameter_value;
  END IF;
  IF NOT money AND ((p_query->>'lowOnly')::boolean OR filters ?| payment OR p_column = ANY(payment)) THEN
    RAISE insufficient_privilege;
  END IF;

  WITH roster AS MATERIALIZED (
    SELECT s.id, s.full_name, s.date_of_birth, s.gender, s.level_id, l.label AS level_label,
           s.assignment_status, s.is_active, s.inactivated_at,
           CASE WHEN s.date_of_birth <= public.app_today()
             THEN extract(year FROM age(public.app_today()::timestamp,s.date_of_birth::timestamp))::int END AS years,
           CASE WHEN NOT s.is_active THEN 'Inactive' WHEN s.assignment_status='assigned' THEN 'Assigned' ELSE 'Unassigned' END AS state
    FROM public.students s LEFT JOIN public.tenant_levels l ON l.id=s.level_id AND l.tenant_id=tenant
    WHERE s.tenant_id=tenant
  ), families AS (
    SELECT ps.student_id, (array_agg(p.id ORDER BY p.id))[1] AS parent_id,
           (array_agg(pr.full_name ORDER BY p.id))[1] AS parent_name,
           bool_or(strpos(lower(pr.full_name),term)>0) AS parent_match,
           jsonb_agg(jsonb_build_array(p.id,pr.full_name)) AS parents,
           array_agg(DISTINCT p.postal_code ORDER BY p.postal_code) FILTER (WHERE p.postal_code IS NOT NULL) AS codes
    FROM roster r JOIN public.parent_students ps ON ps.student_id=r.id
    JOIN public.parents p ON p.id=ps.parent_id LEFT JOIN public.profiles pr ON pr.id=p.profile_id
    GROUP BY ps.student_id
  ), searched AS MATERIALIZED (
    SELECT r.*, f.parent_id, coalesce(f.parent_name,'—') AS parent_name, f.parents, coalesce(f.codes,'{}') AS codes
    FROM roster r LEFT JOIN families f ON f.student_id=r.id
    WHERE term='' OR CASE WHEN p_query->>'searchField'='parent' THEN f.parent_match ELSE strpos(lower(r.full_name),term)>0 END
  ), sessions AS (
    SELECT e.student_id,c.id,c.title,c.day_of_week::text AS day,c.start_time,
           co.id AS coach_id,pr.full_name AS coach_name,
           array_position(ARRAY['monday','tuesday','wednesday','thursday','friday','saturday','sunday'],lower(c.day_of_week::text))-1 AS weekday
    FROM public.student_class_enrolments e JOIN public.classes c ON c.id=e.class_id AND c.tenant_id=tenant
    LEFT JOIN public.coaches co ON co.id=c.coach_id AND co.tenant_id=tenant
    LEFT JOIN public.profiles pr ON pr.id=co.profile_id
    WHERE e.is_active
  ), enrolments AS (
    SELECT student_id,
           jsonb_agg(jsonb_build_object('id',id,'title',title,'day',day,'start_time',start_time,
             'start',to_char(start_time,'FMHH12:MI AM'),'coach_name',coach_name) ORDER BY weekday,start_time,id) AS classes,
           jsonb_agg(jsonb_build_array(id,title,initcap(day)||' '||to_char(start_time,'FMHH12:MI AM'))) AS titles,
           jsonb_agg(jsonb_build_array(coach_id,coach_name,title)) FILTER (WHERE coach_id IS NOT NULL) AS coaches,
           (array_agg(weekday||'|'||start_time||'|' ORDER BY weekday,start_time,id))[1] AS first_slot,
           (array_agg(coach_name ORDER BY weekday,start_time,id))[1] AS coach_name
    FROM sessions GROUP BY student_id
  ), coverage AS (
    SELECT DISTINCT ON (student_id) * FROM public.student_package_coverage()
    WHERE money AND tenant_id=tenant
      AND (p_column IS NULL OR p_column = ANY(payment) OR filters ?| payment OR (p_query->>'lowOnly')::boolean)
    ORDER BY student_id, (coverage='ad_hoc'), expires_on, package_id, parent_id
  ), details AS (
    SELECT s.*, e.classes, e.titles, e.coaches, e.first_slot||lower(s.full_name) AS class_sort_key,e.coach_name,
           CASE WHEN s.parent_id IS NULL THEN 'No parent account' ELSE s.parent_name END AS parent_label,
           CASE WHEN cv.student_id IS NOT NULL THEN jsonb_build_object(
             'parentId',cv.parent_id,'tenantId',cv.tenant_id,'coverage',cv.coverage,'lessonsRemaining',cv.lessons_remaining,
             'low',cv.low,'packageId',cv.package_id,'packageName',cv.package_name,'expiresOn',cv.expires_on) END AS cov,
           CASE WHEN cv.coverage IS NULL OR cv.coverage='ad_hoc' THEN 'ad_hoc'
                ELSE coalesce(pp.product_id::text,'unallocated') END AS package_key,
           CASE WHEN cv.coverage IS NULL OR cv.coverage='ad_hoc' THEN 'Ad-hoc'
                ELSE coalesce(cv.package_name,'Package') END AS package_label,
           cv.lessons_remaining, cv.expires_on, coalesce(pp.no_expiry,false) AS no_expiry
    FROM searched s LEFT JOIN enrolments e ON e.student_id=s.id LEFT JOIN coverage cv ON cv.student_id=s.id
    LEFT JOIN public.parent_packages pp ON pp.id=cv.package_id AND pp.tenant_id=tenant
    WHERE (shortcut='All' OR (shortcut='Active' AND s.is_active) OR shortcut=s.state)
      AND (NOT (p_query->>'unclaimedOnly')::boolean OR s.parent_id IS NULL)
      AND (NOT (p_query->>'lowOnly')::boolean OR cv.low)
  ), fields AS (
    SELECT d.*,
      CASE sort_key WHEN 'age' THEN years::text WHEN 'gender' THEN gender::text WHEN 'date_of_birth' THEN date_of_birth::text
        WHEN 'level_label' THEN level_label WHEN 'parent_name' THEN parent_label WHEN 'status' THEN state
        WHEN 'class_sort_key' THEN class_sort_key WHEN 'coach_name' THEN coach_name ELSE full_name END AS sort_text,
      jsonb_build_object(
        'full_name',jsonb_build_array(jsonb_build_array(id,full_name)),
        'age',jsonb_build_array(jsonb_build_array(years::text,years::text)),
        'gender',jsonb_build_array(jsonb_build_array(gender,initcap(gender::text))),
        'date_of_birth',jsonb_build_array(jsonb_build_array(date_of_birth,date_of_birth)),
        'level_label',jsonb_build_array(jsonb_build_array(level_id,level_label)),
        'parent_name',coalesce(parents,'[[null,"No parent account"]]'),
        'status',jsonb_build_array(jsonb_build_array(state,state)),
        'class_sort_key',coalesce(titles,'[[null,null]]'),
        'coach_name',coalesce(coaches,'[[null,null]]'),
        'postal',coalesce((SELECT jsonb_agg(jsonb_build_array(code,code)) FROM unnest(codes) code),'[[null,null]]'),
        'package',jsonb_build_array(jsonb_build_array(package_key,package_label)),
        'left',jsonb_build_array(jsonb_build_array(lessons_remaining::text,lessons_remaining::text)),
        'expires',jsonb_build_array(CASE WHEN no_expiry THEN jsonb_build_array('no_expiry','No end date')
          ELSE jsonb_build_array(expires_on,expires_on) END)
      ) AS options
    FROM details d
  ), matched AS MATERIALIZED (
    SELECT f.*, CASE WHEN btrim(sort_text,U&'\0009\000a\000b\000c\000d\0020\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\2028\2029\202f\205f\3000\feff') NOT IN ('','—','–') THEN sort_text END COLLATE public.admin_natural AS ordering
    FROM fields f WHERE NOT EXISTS (
      SELECT FROM jsonb_each(filters) filter_entry
      WHERE filter_entry.key IS DISTINCT FROM p_column AND filter_entry.value <> '[]' AND NOT EXISTS (
        SELECT FROM jsonb_array_elements(f.options->filter_entry.key) choice
        WHERE filter_entry.value @> jsonb_build_array(choice.value->0)
      )
    )
  ), selected AS (
    SELECT * FROM matched WHERE p_column IS NULL
    ORDER BY CASE WHEN ascending_order THEN ordering END ASC NULLS LAST,
             CASE WHEN NOT ascending_order THEN ordering END DESC NULLS LAST,id
    LIMIT batch OFFSET start_at
  ), lesson_counts AS (
    SELECT a.student_id,count(*) AS lessons FROM public.attendance a
    JOIN selected s ON s.id=a.student_id GROUP BY a.student_id
  ), hydrated AS (
    SELECT s.*,coalesce(l.lessons,0) AS lessons
    FROM selected s LEFT JOIN lesson_counts l ON l.student_id=s.id
  ), choices AS (
    SELECT pair->>0 AS value,
           coalesce(string_agg(DISTINCT pair->>1,' / ' ORDER BY pair->>1),'(Blanks)') AS label,
           min(CASE p_column WHEN 'full_name' THEN concat_ws(' · ',nullif(m.parent_name,'—'),m.classes#>>'{0,title}')
                             WHEN 'parent_name' THEN m.full_name ELSE pair->>2 END) AS detail
    FROM matched m CROSS JOIN LATERAL jsonb_array_elements(m.options->p_column) pair WHERE p_column IS NOT NULL GROUP BY pair->>0
  ), labelled AS (
    SELECT value,label,detail,count(*) OVER (PARTITION BY label) AS occurrences,
           count(*) OVER (PARTITION BY label,detail) AS ties FROM choices
  ), choice_page AS (
    SELECT * FROM labelled ORDER BY label COLLATE public.admin_natural,value LIMIT batch OFFSET start_at
  )
  SELECT CASE WHEN p_column IS NULL THEN jsonb_build_object(
    'offset',start_at,'total',(SELECT count(*) FROM matched),
    'totals',(SELECT jsonb_build_object('active',count(*) FILTER (WHERE is_active),
              'inactive',count(*) FILTER (WHERE NOT is_active),'all',count(*)) FROM roster),
    'unclaimedCount',(SELECT count(*) FROM searched WHERE is_active AND parent_id IS NULL),
    'rows',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',id,'full_name',full_name,'date_of_birth',date_of_birth,'gender',gender,
      'level_id',level_id,'level_label',level_label,'assignment_status',assignment_status,'is_active',is_active,
      'inactivated_at',inactivated_at,'parent_id',parent_id,'parent_name',parent_name,
      'classes',coalesce(classes,'[]'),'class_sort_key',class_sort_key,'coach_name',coach_name,
      'postalCodes',codes,'coverage',cov,'lessons',lessons)
      ORDER BY CASE WHEN ascending_order THEN ordering END ASC NULLS LAST,
               CASE WHEN NOT ascending_order THEN ordering END DESC NULLS LAST,id) FROM hydrated),'[]')
  ) ELSE jsonb_build_object('offset',start_at,'total',(SELECT count(*) FROM choices),
    'rows',coalesce((SELECT jsonb_agg(jsonb_build_object('value',value,'label',
      CASE WHEN occurrences>1 THEN concat_ws(' · ',label,nullif(detail,''),
        CASE WHEN ties>1 THEN coalesce(value,'(blank)') END) ELSE label END)
      ORDER BY label COLLATE public.admin_natural,value) FROM choice_page),'[]'))
  END INTO result;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.package_purchase_table(p_query jsonb, p_panel text, p_column text DEFAULT ''::text, p_show_superseded boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['parent_name','children','name','reference_number'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'packages','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  IF p_panel IS NULL OR p_panel NOT IN ('pending','held') OR p_show_superseded IS NULL OR
     (p_panel='held' AND p_show_superseded) THEN RAISE invalid_parameter_value; END IF;
  keys := keys || CASE WHEN p_panel='pending' THEN ARRAY['total_value','requested_at']
    ELSE ARRAY['remaining','start_date','expires_on','status'] END;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT p.id,p.parent_id,p.product_id,p.name,p.category_id,p.lesson_count,p.rate_per_lesson,
      p.total_value,p.amount_payable,p.discount_amount,p.value_remaining,p.status,p.confirmed_at,
      p.requested_at,p.start_date,p.expires_on,p.no_expiry,p.holiday_extension_days,p.cancel_extension_days,
      p.manual_extension_days,p.reference_number,p.offered_by,p.paid_claimed_at,p.superseded_by,
      p.student_id,p.carried_over_start,p.carried_over_lessons,
      CASE WHEN p.status='pending' THEN 'pending'
        WHEN p.status='cancelled' AND p.superseded_by IS NOT NULL THEN 'superseded' ELSE 'held' END AS panel
    FROM public.parent_packages p WHERE p.tenant_id=business
  ), totals AS (
    SELECT count(*) FILTER (WHERE panel='pending') AS pending,
      count(*) FILTER (WHERE panel='superseded') AS superseded,
      count(*) FILTER (WHERE panel='held') AS held FROM scoped
  ), selected AS MATERIALIZED (
    SELECT p.*,coalesce(pr.full_name,pr.email,'Unknown') AS parent_name,pr.email AS parent_detail
    FROM scoped p LEFT JOIN public.parents pa ON pa.id=p.parent_id
    LEFT JOIN public.profiles pr ON pr.id=pa.profile_id
    WHERE p.panel=p_panel OR (p_show_superseded AND p.panel='superseded')
  ), families AS (
    SELECT ps.parent_id,array_agg(s.full_name ORDER BY s.full_name COLLATE public.admin_natural,s.id) AS children,
      jsonb_agg(jsonb_build_array(s.id,s.full_name,family.parent_name)) AS options
    FROM public.parent_students ps JOIN public.students s ON s.id=ps.student_id AND s.tenant_id=business
    JOIN (SELECT DISTINCT parent_id,parent_name FROM selected) family ON family.parent_id=ps.parent_id
    WHERE s.is_active
    GROUP BY ps.parent_id
  ), hydrated AS (
    SELECT p.*,c.name AS category_name,coalesce(f.children,'{}') AS children,
      CASE WHEN p.student_id IS NOT NULL THEN coalesce(s.full_name,'One child') END AS student_name,
      CASE WHEN p.student_id IS NOT NULL THEN jsonb_build_array(jsonb_build_array(p.student_id,coalesce(s.full_name,'One child'),p.parent_name))
        ELSE coalesce(f.options,'[[null,null]]'::jsonb) END AS child_options,
      floor(round(p.value_remaining*100)/nullif(round(p.rate_per_lesson*100),0)) AS lessons_remaining,
      CASE WHEN r.id IS NOT NULL THEN jsonb_build_object('id',r.id,'parent_package_id',r.parent_package_id,
        'amount',r.amount,'refunded_on',r.refunded_on,'note',r.note) END AS refund
    FROM selected p LEFT JOIN public.class_categories c ON c.id=p.category_id AND c.tenant_id=business
    LEFT JOIN families f ON f.parent_id=p.parent_id
    LEFT JOIN public.students s ON s.id=p.student_id AND s.tenant_id=business
    LEFT JOIN public.package_refunds r ON r.parent_package_id=p.id AND r.tenant_id=business AND r.reversed_at IS NULL
    WHERE term='' OR strpos(lower(p.parent_name),term)>0 OR strpos(lower(p.name),term)>0
      OR strpos(lower(p.reference_number),term)>0
  ), labelled AS (
    SELECT h.*,to_jsonb(h)-ARRAY['category_id','panel','child_options','parent_detail'] AS data,
      coalesce(carried_over_start,start_date) AS starts,
      CASE WHEN panel='superseded' THEN total_value ELSE amount_payable END AS price,
      (requested_at AT TIME ZONE 'Asia/Singapore')::date AS requested
    FROM hydrated h
  ), projected AS (
    SELECT jsonb_build_object('data',data,
      'priority',CASE WHEN p_panel='pending' THEN (panel='superseded')::int END,
      'secondary',CASE WHEN p_panel='held' AND sort_key='parent_name'
        THEN -dense_rank() OVER (ORDER BY status,requested_at DESC) END,
      'sort',CASE sort_key
        WHEN 'children' THEN to_jsonb(coalesce(student_name,array_to_string(children,', ')))
        WHEN 'start_date' THEN to_jsonb(starts)
        WHEN 'remaining' THEN CASE WHEN status='active' THEN to_jsonb(lessons_remaining) END
        WHEN 'total_value' THEN to_jsonb(price)
        WHEN 'requested_at' THEN to_jsonb(extract(epoch FROM requested_at))
        ELSE data->sort_key END,
      'options',jsonb_build_object(
        'parent_name',jsonb_build_array(jsonb_build_array(parent_id,parent_name,parent_detail)),
        'children',child_options,
        'name',jsonb_build_array(jsonb_build_array(product_id,name,coalesce(category_name,'All classes'))),
        'reference_number',jsonb_build_array(jsonb_build_array(reference_number,reference_number)),
        'remaining',CASE WHEN status='active' THEN jsonb_build_array(jsonb_build_array(lessons_remaining::text,
          lessons_remaining||CASE WHEN lessons_remaining=1 THEN ' lesson' ELSE ' lessons' END))
          ELSE jsonb_build_array(jsonb_build_array('value:'||trim_scale(value_remaining),'S$'||round(value_remaining,2))) END,
        'start_date',jsonb_build_array(jsonb_build_array(starts,starts)),
        'expires_on',jsonb_build_array(CASE WHEN no_expiry THEN jsonb_build_array('no_expiry','No end date')
          ELSE jsonb_build_array(expires_on,expires_on) END),
        'status',jsonb_build_array(jsonb_build_array(status,initcap(status))),
        'total_value',jsonb_build_array(jsonb_build_array(trim_scale(price)::text,'S$'||round(price,2))),
        'requested_at',jsonb_build_array(jsonb_build_array(requested,requested)))) AS item
    FROM labelled
  )
  SELECT admin_tables.page(p_query,p_column,(SELECT jsonb_agg(item) FROM projected),
    CASE WHEN p_panel='held' THEN held ELSE pending END) ||
    jsonb_build_object('summary',jsonb_build_object('pending',pending,'superseded',superseded))
  INTO result FROM totals;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.package_product_table(p_query jsonb, p_column text DEFAULT ''::text, p_show_retired boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['name','category_name','kind','lesson_count','rate_per_lesson','price','validity_weeks','holder_count'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'packages','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['name'],keys,keys);
  IF p_show_retired IS NULL THEN RAISE invalid_parameter_value; END IF;

  WITH scoped AS MATERIALIZED (
    SELECT id,name,category_id,lesson_count,rate_per_lesson,validity_weeks,no_expiry,is_active,single_child
    FROM public.package_products WHERE tenant_id=business
  ), holders AS (
    SELECT product_id,count(*) AS holder_count FROM public.parent_packages
    WHERE tenant_id=business AND status<>'cancelled' GROUP BY product_id
  ), products AS (
    SELECT p.*,c.name AS category_name,coalesce(h.holder_count,0) AS holder_count
    FROM scoped p LEFT JOIN public.class_categories c ON c.id=p.category_id AND c.tenant_id=business
    LEFT JOIN holders h ON h.product_id=p.id
    WHERE (p_show_retired OR p.is_active) AND strpos(lower(p.name),term)>0
  ), projected AS (
    SELECT jsonb_build_object('data',to_jsonb(p),
      'sort',CASE sort_key WHEN 'category_name' THEN to_jsonb(coalesce(category_name,'All classes'))
        WHEN 'kind' THEN to_jsonb(single_child::int) WHEN 'price' THEN to_jsonb(price)
        WHEN 'validity_weeks' THEN CASE WHEN NOT no_expiry THEN to_jsonb(validity_weeks) END
        ELSE to_jsonb(p)->sort_key END,
      'options',jsonb_build_object(
        'name',jsonb_build_array(jsonb_build_array(id,name,concat_ws(' · ',coalesce(category_name,'All classes'),
          'S$'||round(price,2),CASE WHEN single_child THEN 'One child only' ELSE 'Shared across siblings' END,
          CASE WHEN NOT is_active THEN 'Retired' END))),
        'category_name',jsonb_build_array(jsonb_build_array(category_id,coalesce(category_name,'All classes'))),
        'kind',jsonb_build_array(jsonb_build_array(CASE WHEN single_child THEN 'single' ELSE 'shared' END,
          CASE WHEN single_child THEN 'One child only' ELSE 'Shared across siblings' END)),
        'lesson_count',jsonb_build_array(jsonb_build_array(lesson_count::text,lesson_count)),
        'rate_per_lesson',jsonb_build_array(jsonb_build_array(trim_scale(rate_per_lesson)::text,'S$'||round(rate_per_lesson,2))),
        'price',jsonb_build_array(jsonb_build_array(trim_scale(price)::text,'S$'||round(price,2))),
        'validity_weeks',jsonb_build_array(CASE WHEN no_expiry THEN jsonb_build_array('no_expiry','No end date')
          ELSE jsonb_build_array(validity_weeks::text,validity_weeks||CASE WHEN validity_weeks=1 THEN ' week' ELSE ' weeks' END) END),
        'holder_count',jsonb_build_array(jsonb_build_array(holder_count::text,holder_count)))) AS item
    FROM products p CROSS JOIN LATERAL (SELECT lesson_count*rate_per_lesson AS price) calc
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped)) INTO result FROM projected;
  RETURN result;
END;
$function$;

CREATE FUNCTION admin_tables.backlog_lessons(p_package uuid, p_after date, p_through date)
 RETURNS TABLE(lesson_session_id uuid, student_id uuid, session_date date, class_title text, student_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT b.lesson_session_id, b.student_id, b.session_date, b.class_title, b.student_name
    FROM public.package_backlog_lessons(p_package)
         WITH ORDINALITY AS b(lesson_session_id, student_id, session_date, class_title, student_name, position)
   WHERE (p_after IS NULL OR b.session_date > p_after)
     AND (p_through IS NULL OR b.session_date <= p_through)
   ORDER BY b.position
$function$;

CREATE FUNCTION admin_tables.backlog_source(p_package uuid, p_after date, p_through date)
 RETURNS TABLE(lesson_session_id uuid, session_date date, student_id uuid, student_name text, class_title text, funding_package_id uuid, funding_package_name text, funds_this boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_sim    JSONB := '{}';
  les      RECORD;
  c        RECORD;
  v_rem    NUMERIC;
  v_pick   UUID;
  v_rate   NUMERIC;
BEGIN
  SELECT pp.tenant_id INTO v_tenant FROM parent_packages pp WHERE pp.id = p_package;
  IF auth.uid() IS NULL OR v_tenant IS NULL
     OR NOT COALESCE(is_platform_admin() OR has_admin_area(v_tenant, 'packages', 'view'), false) THEN
    RAISE EXCEPTION 'not authorised to read this package' USING ERRCODE = 'insufficient_privilege';
  END IF;

  FOR les IN SELECT * FROM admin_tables.backlog_lessons(p_package, p_after, p_through) LOOP
    v_pick := NULL;
    FOR c IN SELECT * FROM package_candidates_for(les.lesson_session_id, les.student_id) pc
              ORDER BY pc.draw_rank LOOP
      v_rem := COALESCE((v_sim ->> c.package_id::text)::NUMERIC, c.value_remaining);
      IF v_rem >= c.rate THEN
        v_pick := c.package_id; v_rate := c.rate;
        v_sim := v_sim || jsonb_build_object(c.package_id::text, v_rem - c.rate);
        EXIT;
      END IF;
    END LOOP;
    lesson_session_id := les.lesson_session_id; session_date := les.session_date; student_id := les.student_id;
    student_name := les.student_name; class_title := les.class_title;
    funding_package_id := v_pick;
    funding_package_name := (SELECT name FROM parent_packages WHERE id = v_pick);
    funds_this := v_pick IS NOT DISTINCT FROM p_package;
    RETURN NEXT;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION admin_tables.backlog_source(p_package uuid)
 RETURNS TABLE(lesson_session_id uuid, session_date date, student_id uuid, student_name text, class_title text, funding_package_id uuid, funding_package_name text, funds_this boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY SELECT * FROM admin_tables.backlog_source(p_package, NULL, NULL);
END;
$function$;

CREATE FUNCTION admin_tables.backlog_line(p_lesson uuid, p_student uuid, p_funding uuid)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT p_lesson || ':' || p_student || ':' || coalesce(p_funding::text, '-')
$function$;

CREATE FUNCTION admin_tables.backlog_fingerprint(p_lines text[])
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT encode(sha256(convert_to(coalesce(
    (SELECT string_agg(line, ',' ORDER BY line COLLATE "C") FROM unnest(p_lines) line), ''), 'UTF8')), 'hex')
$function$;

CREATE FUNCTION admin_tables.backlog_table(p_package uuid, p_after date, p_through date, p_query jsonb, p_column text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['session_date','student_name','class_title','funding'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'packages','view') IS NOT TRUE OR NOT EXISTS (
    SELECT FROM public.parent_packages WHERE id=p_package AND tenant_id=business
  ) THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT b.*,l.class_id,l.start_time,b.lesson_session_id::text||':'||b.student_id AS id,
      CASE WHEN b.funds_this THEN 'this package' WHEN b.funding_package_id IS NULL THEN 'stays ad-hoc'
           ELSE coalesce(b.funding_package_name,'another package') END AS funding
    FROM admin_tables.backlog_source(p_package,p_after,p_through) b
    JOIN public.lesson_sessions l ON l.id=b.lesson_session_id
    JOIN public.classes c ON c.id=l.class_id AND c.tenant_id=business
  ), totals AS (
    SELECT count(*) AS total,count(*) FILTER (WHERE funds_this) AS own,
      count(*) FILTER (WHERE NOT funds_this AND funding_package_id IS NOT NULL) AS other,
      count(*) FILTER (WHERE funding_package_id IS NULL) AS adhoc,
      admin_tables.backlog_fingerprint(array_agg(admin_tables.backlog_line(lesson_session_id,student_id,funding_package_id))) AS fingerprint
    FROM scoped
  ), projected AS (
    SELECT jsonb_build_object('data',to_jsonb(s)-'funding','sort',to_jsonb(s)->sort_key,
      'secondary',-row_number() OVER (ORDER BY session_date,student_id,start_time,lesson_session_id),
      'options',jsonb_build_object(
        'session_date',jsonb_build_array(jsonb_build_array(session_date,session_date)),
        'student_name',jsonb_build_array(jsonb_build_array(student_id,student_name)),
        'class_title',jsonb_build_array(jsonb_build_array(class_id,class_title,to_char(start_time,'HH24:MI'))),
        'funding',jsonb_build_array(jsonb_build_array(funding_package_id,funding)))) AS item
    FROM scoped s WHERE term='' OR strpos(lower(student_name),term)>0
      OR strpos(lower(class_title),term)>0 OR strpos(lower(funding),term)>0
  )
  SELECT admin_tables.page(p_query,p_column,(SELECT jsonb_agg(item) FROM projected),total) ||
    jsonb_build_object('summary',jsonb_build_object('total',total,'thisPackage',own,'otherPackage',other,'adhoc',adhoc,
      'fingerprint',fingerprint))
  INTO result FROM totals;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.package_backlog_table(p_package uuid, p_query jsonb, p_column text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  RETURN admin_tables.backlog_table(p_package,NULL,NULL,p_query,p_column) #- '{summary,fingerprint}';
END;
$function$;

CREATE FUNCTION public.package_backlog_page(p_package uuid, p_after date, p_through date, p_query jsonb, p_column text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  RETURN admin_tables.backlog_table(p_package,p_after,p_through,p_query,p_column);
END;
$function$;
GRANT EXECUTE ON FUNCTION public.package_backlog_page(uuid,date,date,jsonb,text) TO authenticated;

CREATE FUNCTION public.draw_previewed_lessons(p_package uuid, p_after date, p_through date, p_fingerprint text)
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
GRANT EXECUTE ON FUNCTION public.draw_previewed_lessons(uuid,date,date,text) TO authenticated;

CREATE FUNCTION public.extend_package_to(p_package_id uuid, p_seen_end date, p_new_end date, p_reason text DEFAULT ''::text)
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
GRANT EXECUTE ON FUNCTION public.extend_package_to(uuid,date,date,text) TO authenticated;
