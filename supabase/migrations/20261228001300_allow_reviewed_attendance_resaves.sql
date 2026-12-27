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
  IF current_setting('role',true)='authenticated' AND (NEW.status='holiday' OR OLD.status='holiday'
     OR (TG_OP<>'DELETE' AND private.holiday_session_closed(NEW.lesson_session_id)
       AND NOT EXISTS (SELECT 1 FROM attendance saved WHERE saved.lesson_session_id=NEW.lesson_session_id
                         AND saved.student_id=NEW.student_id AND saved.status<>'holiday')))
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
  v_first_group UUID;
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
           (array_agg(q.session_date ORDER BY q.session_date, q.full_name, q.title, q.class_id))[1],
           (array_agg(q.full_name    ORDER BY q.session_date, q.full_name, q.title, q.class_id))[1],
           (array_agg(q.title        ORDER BY q.session_date, q.full_name, q.title, q.class_id))[1],
           (array_agg(q.class_id ORDER BY q.session_date, q.full_name, q.title, q.class_id))[1]
      INTO v_found, v_first_date, v_first_kid, v_first_cls, v_first_group
      FROM (
        SELECT p.session_date, s.full_name, c.title, c.id AS class_id
          FROM classes c
          CROSS JOIN LATERAL private.unmarked_pairs(c.id,ARRAY(
            SELECT ps.student_id FROM parent_students ps WHERE ps.parent_id=v_pkg.parent_id
          )) p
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
         ORDER BY p.session_date, s.full_name, c.title, c.id
         LIMIT v_left_after + 1
      ) q;

    v_refuse := v_found > v_left_after;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'guard_package_draw_order failed open for lesson % student %: % (%)',
      NEW.lesson_session_id, NEW.student_id, SQLERRM, SQLSTATE;
    RETURN NEW;
  END;

  IF v_refuse AND private.use_open_lessons() AND EXISTS (
    SELECT 1 FROM lesson_sessions ls WHERE ls.class_id=v_first_group AND ls.session_date=v_first_date
      AND private.holiday_session_closed(ls.id)
  ) THEN
    RAISE EXCEPTION 'Ask an admin to review % in Holidays for % before saving this lesson. Nothing was saved.',
      v_first_cls, sg_date_label(v_first_date, 'FMDD Mon') USING ERRCODE='PK001';
  END IF;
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
