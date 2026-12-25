CREATE SEQUENCE private.mark_step;

CREATE TABLE private.mark_facts (
  attendance_id uuid PRIMARY KEY REFERENCES public.attendance (id) ON DELETE CASCADE,
  status        public.attendance_status NOT NULL CHECK (status IN ('present', 'trial_paid', 'absent')),
  step          bigint NOT NULL,
  starts_at     timestamptz NOT NULL,
  category_id   uuid,
  parent_id     uuid,
  packages      jsonb,
  before_void   jsonb,
  final_reason  text
);

CREATE TABLE private.returned_lessons (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parent_package_id uuid NOT NULL REFERENCES public.parent_packages (id) ON DELETE CASCADE,
  attendance_id     uuid REFERENCES public.attendance (id) ON DELETE SET NULL,
  starts_at         timestamptz NOT NULL,
  missed            boolean NOT NULL,
  step              bigint NOT NULL,
  by_void           boolean NOT NULL,
  replaces          bigint REFERENCES private.returned_lessons (id) ON DELETE CASCADE,
  used_by           uuid UNIQUE REFERENCES public.attendance (id) ON DELETE SET NULL
);
CREATE INDEX returned_lessons_package ON private.returned_lessons (parent_package_id);
CREATE INDEX returned_lessons_mark ON private.returned_lessons (attendance_id);
CREATE INDEX returned_lessons_replaces ON private.returned_lessons (replaces);
CREATE INDEX attendance_student ON public.attendance (student_id);

ALTER TABLE private.mark_facts ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.returned_lessons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.mark_facts, private.returned_lessons FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE private.mark_step FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.absence_free_reason(p_tenant uuid, p_student uuid, p_class uuid, p_date date, p_start timestamp with time zone, p_first_marked timestamp with time zone, OUT reason text, OUT hours integer, OUT deadline timestamp with time zone)
 RETURNS record
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_applies boolean;
BEGIN
  SELECT t.applies, t.hours, t.deadline INTO v_applies, hours, deadline FROM private.absence_terms_for(p_tenant, p_start) t;
  reason := CASE
    WHEN NOT v_applies THEN 'setting_off'
    WHEN EXISTS (SELECT 1 FROM lesson_sessions ls
                  WHERE ls.class_id = p_class AND ls.session_date = p_date AND ls.cancelled_at IS NOT NULL) THEN 'lesson_cancelled'
    WHEN NOT EXISTS (SELECT 1 FROM parent_students ps WHERE ps.student_id = p_student) THEN 'no_parent'
    WHEN EXISTS (SELECT 1 FROM trial_bookings tb
                  WHERE tb.student_id = p_student AND tb.class_id = p_class AND tb.session_date = p_date AND tb.cancelled_at IS NULL) THEN 'trial'
    WHEN EXISTS (SELECT 1 FROM absence_notices n
                  WHERE n.student_id = p_student AND n.class_id = p_class AND n.session_date = p_date AND n.withdrawn_at IS NULL
                    AND n.received_at <= n.scheduled_start - make_interval(hours => absence_free_reason.hours)) THEN 'notice_in_time'
    WHEN EXISTS (SELECT 1 FROM student_settlements ss
                  WHERE ss.tenant_id = p_tenant AND ss.student_id = p_student AND ss.reversed_at IS NULL AND ss.settled_through >= p_date) THEN 'settled_outside'
    WHEN p_first_marked <= absence_free_reason.deadline THEN 'marked_early'
  END;
END;
$function$;

CREATE FUNCTION private.may_use_package(p_package uuid, p_student uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM parent_packages pp JOIN parent_students ps ON ps.parent_id = pp.parent_id
                  WHERE pp.id = p_package AND pp.status = 'active' AND ps.student_id = p_student AND (pp.student_id IS NULL OR pp.student_id = p_student))
$function$;
REVOKE ALL ON FUNCTION private.may_use_package(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.packages_for_mark(p_tenant uuid, p_student uuid, p_category uuid, p_date date, p_starts_at timestamptz, p_bought_by timestamptz, p_missed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
BEGIN
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', q.id, 'dated', p_missed AND NOT q.undated, 'usable', q.status = 'active' AND (q.undated OR p_date <= q.ends_on),
                                                 'from', q.start_date::timestamp AT TIME ZONE 'Asia/Singapore',
                                                 'ended', CASE WHEN p_date > q.ends_on THEN (q.ends_on + 1)::timestamp AT TIME ZONE 'Asia/Singapore' END)
                              ORDER BY q.student_id IS NULL, q.ends_on, q.confirmed_at, q.id), '[]')
      FROM (SELECT pp.*, u.undated,
                   CASE WHEN NOT u.undated THEN
                     COALESCE(pp.expires_on, package_effective_end(COALESCE(pp.carried_over_start, pp.start_date), pp.validity_weeks,
                                                                   pp.holiday_extension_days, pp.cancel_extension_days, pp.manual_extension_days)) END AS ends_on
              FROM parent_packages pp
              CROSS JOIN LATERAL (SELECT CASE WHEN p_missed THEN private.package_undated_at(pp.id, pp.no_expiry, p_starts_at) ELSE pp.no_expiry END AS undated OFFSET 0) u
             WHERE pp.tenant_id = p_tenant
               AND pp.parent_id IN (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = p_student)
               AND (pp.student_id IS NULL OR pp.student_id = p_student)
               AND (pp.category_id IS NULL OR pp.category_id = p_category)
               AND pp.start_date <= p_date
               AND CASE WHEN p_missed THEN pp.confirmed_at <= p_bought_by ELSE pp.status = 'active' AND (pp.no_expiry OR pp.expires_on >= p_date) END) q);
END;
$function$;
REVOKE ALL ON FUNCTION private.packages_for_mark(uuid, uuid, uuid, date, timestamptz, timestamptz, boolean) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.only_package(p_package uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', pp.id, 'dated', false, 'usable', true, 'from', pp.start_date::timestamp AT TIME ZONE 'Asia/Singapore')), '[]')
    FROM parent_packages pp WHERE pp.id = p_package
$function$;
REVOKE ALL ON FUNCTION private.only_package(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.save_mark_facts(p_tenant uuid, p_mark uuid, p_step bigint, p_starts_at timestamptz, p_bought_by timestamptz)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
BEGIN
  INSERT INTO private.mark_facts (attendance_id, status, step, starts_at, category_id, parent_id, packages)
  SELECT a.id, a.status, p_step, p_starts_at, c.id, (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = a.student_id),
         private.packages_for_mark(p_tenant, a.student_id, c.id, ls.session_date, p_starts_at, p_bought_by, a.status = 'absent')
    FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    CROSS JOIN LATERAL (SELECT private.lesson_category(a.student_id, ls.class_id, ls.session_date) AS id) c
   WHERE a.id = p_mark
  ON CONFLICT (attendance_id) DO UPDATE
    SET status = EXCLUDED.status, step = EXCLUDED.step, starts_at = EXCLUDED.starts_at, category_id = EXCLUDED.category_id,
        parent_id = EXCLUDED.parent_id, packages = EXCLUDED.packages, final_reason = NULL;
END;
$function$;
REVOKE ALL ON FUNCTION private.save_mark_facts(uuid, uuid, bigint, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.save_old_mark_facts(p_mark uuid, p_status attendance_status)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$
  INSERT INTO private.mark_facts (attendance_id, status, step, starts_at, category_id, parent_id)
  SELECT a.id, p_status, 0, (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore',
         private.lesson_category(a.student_id, ls.class_id, ls.session_date),
         (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = a.student_id)
    FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
   WHERE a.id = p_mark
  ON CONFLICT (attendance_id) DO NOTHING
$function$;
REVOKE ALL ON FUNCTION private.save_old_mark_facts(uuid, attendance_status) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.give_lesson_back(p_mark uuid, p_step bigint, p_by_void boolean)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
BEGIN
  INSERT INTO private.returned_lessons (parent_package_id, attendance_id, starts_at, missed, step, by_void, replaces)
  SELECT pa.parent_package_id, a.id, f.starts_at, f.status = 'absent', p_step, p_by_void, (SELECT r.id FROM private.returned_lessons r WHERE r.used_by = a.id)
    FROM attendance a
    JOIN private.mark_facts f ON f.attendance_id = a.id
    JOIN package_applications pa ON pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
   WHERE a.id = p_mark;
  UPDATE private.returned_lessons SET used_by = NULL WHERE used_by = p_mark;
  PERFORM package_return_for(a.lesson_session_id, a.student_id) FROM attendance a WHERE a.id = p_mark;
END;
$function$;
REVOKE ALL ON FUNCTION private.give_lesson_back(uuid, bigint, boolean) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.end_void(p_mark uuid, p_stays_back boolean)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$
  UPDATE private.returned_lessons SET by_void = false WHERE attendance_id = p_mark AND by_void AND p_stays_back;
  DELETE FROM private.returned_lessons WHERE attendance_id = p_mark AND by_void;
$function$;
REVOKE ALL ON FUNCTION private.end_void(uuid, boolean) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.take_in_marks(p_tenant uuid, p_changed jsonb, p_closed text[])
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
DECLARE
  v_step   bigint := nextval('private.mark_step');
  k        record;
  f        private.mark_facts%ROWTYPE;
  d        absence_decisions%ROWTYPE;
  v_free   record;
  v_reason text;
  v_first  timestamptz;
  v_back   boolean;
  v_own    parent_packages%ROWTYPE;
BEGIN
  FOR k IN
    SELECT x.attendance_id AS mark, x.lesson_session_id AS session, x.student_id AS student, x.old_status, x.new_status, a.id IS NULL AS gone,
           ls.class_id, ls.session_date, (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore' AS starts_at,
           pa.parent_package_id AS held,
           to_char(ls.session_date, 'YYYY-MM') = ANY (p_closed)
             OR EXISTS (SELECT 1 FROM invoices i JOIN parent_students ps ON ps.parent_id = i.parent_id
                         WHERE ps.student_id = x.student_id AND i.tenant_id = p_tenant AND i.billing_month = to_char(ls.session_date, 'YYYY-MM')::bpchar) AS closed,
           EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = x.lesson_session_id AND ii.student_id = x.student_id) AS invoiced,
           (SELECT COALESCE(jsonb_agg(o.id), '[]') FROM student_settlements o
             WHERE o.tenant_id = p_tenant AND o.student_id = x.student_id AND o.reversed_at IS NULL AND o.settled_through >= ls.session_date) AS settled,
           (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = x.student_id) AS parent_id
      FROM jsonb_to_recordset(p_changed) AS x(attendance_id uuid, lesson_session_id uuid, student_id uuid,
                                              old_status attendance_status, new_status attendance_status)
      JOIN lesson_sessions ls ON ls.id = x.lesson_session_id
      LEFT JOIN attendance a ON a.id = x.attendance_id
      LEFT JOIN package_applications pa ON pa.lesson_session_id = x.lesson_session_id AND pa.student_id = x.student_id AND pa.reversed_at IS NULL
     ORDER BY ls.session_date, ls.start_time, x.student_id, x.lesson_session_id
  LOOP
    SELECT * INTO f FROM private.mark_facts x WHERE x.attendance_id = k.mark;
    IF NOT FOUND AND k.old_status IN ('present', 'trial_paid', 'absent') THEN
      PERFORM private.save_old_mark_facts(k.mark, k.old_status);
      SELECT * INTO f FROM private.mark_facts x WHERE x.attendance_id = k.mark;
    END IF;
    SELECT * INTO d FROM absence_decisions x WHERE x.attendance_id = k.mark;
    IF k.new_status <> 'absent' THEN
      UPDATE absence_decisions x
         SET reason = 'not_missed', parent_package_id = NULL, decided_at = app_now(),
             kept_reason = CASE WHEN x.reason IN ('no_parent', 'trial', 'notice_in_time') THEN x.reason ELSE x.kept_reason END
       WHERE x.attendance_id = k.mark AND x.reason <> 'not_missed';
    END IF;

    IF k.new_status = 'holiday' THEN
      UPDATE private.mark_facts x
         SET before_void = jsonb_build_object('settled', k.settled, 'reason', COALESCE(d.reason, CASE k.old_status WHEN 'absent' THEN 'setting_off' ELSE 'attended' END),
               'package', k.held, 'package_status', (SELECT pp.status FROM parent_packages pp WHERE pp.id = k.held),
               'step', COALESCE((SELECT r.step + 1 FROM private.returned_lessons r WHERE r.used_by = k.mark), 0))
       WHERE x.attendance_id = k.mark;
      IF k.held IS NOT NULL THEN
        PERFORM private.give_lesson_back(k.mark, v_step, true);
      END IF;
      CONTINUE;
    END IF;

    v_back := false;
    IF k.old_status = 'holiday' THEN
      v_back := COALESCE(k.new_status = f.status, false);
      SELECT * INTO v_own FROM parent_packages pp WHERE pp.id = (f.before_void ->> 'package')::uuid;
      IF NOT v_back THEN
        UPDATE private.returned_lessons later SET replaces = r.replaces FROM private.returned_lessons r WHERE r.attendance_id = k.mark AND r.by_void AND later.replaces = r.id;
        PERFORM private.end_void(k.mark, false);
      ELSIF v_own.status IS DISTINCT FROM f.before_void ->> 'package_status' THEN
        UPDATE private.mark_facts x SET final_reason = NULL WHERE x.attendance_id = k.mark RETURNING x.* INTO f;
      ELSIF k.closed OR k.settled <> '[]' OR f.final_reason IS NOT NULL OR f.packages IS NULL OR f.parent_id IS DISTINCT FROM k.parent_id
            OR v_own.parent_id <> f.parent_id OR v_own.status <> 'active' THEN
        UPDATE private.mark_facts x
           SET final_reason = x.before_void ->> 'reason', step = (x.before_void ->> 'step')::bigint, packages = private.only_package(v_own.id)
         WHERE x.attendance_id = k.mark RETURNING x.* INTO f;
      END IF;
    END IF;

    IF k.gone OR k.new_status NOT IN ('present', 'trial_paid', 'absent') THEN
      PERFORM package_return_for(k.session, k.student);
      UPDATE private.returned_lessons SET used_by = NULL WHERE used_by = k.mark;
      DELETE FROM private.mark_facts x WHERE x.attendance_id = k.mark;
      CONTINUE;
    END IF;
    IF k.new_status <> 'absent' THEN
      IF v_back THEN
        PERFORM private.end_void(k.mark, NOT k.settled <@ (f.before_void -> 'settled'));
      ELSE
        PERFORM private.save_mark_facts(p_tenant, k.mark, CASE WHEN k.held IS NOT NULL AND k.old_status <> k.new_status THEN COALESCE(f.step, v_step) ELSE v_step END, k.starts_at, NULL);
      END IF;
      IF k.old_status = k.new_status THEN
        UPDATE private.mark_facts x SET packages = private.only_package(k.held) WHERE x.attendance_id = k.mark;
      END IF;
      CONTINUE;
    END IF;

    v_first := COALESCE(d.first_marked_at, app_now());
    IF d.reason <> 'not_missed' OR d.decided_at >= d.starts_at THEN
      k.starts_at := d.starts_at;
    END IF;
    SELECT x.reason, x.hours, x.deadline INTO v_free
      FROM private.absence_free_reason(p_tenant, k.student, k.class_id, k.session_date, k.starts_at, v_first) x;
    v_reason := CASE
      WHEN d.undone_at IS NOT NULL THEN 'undone'
      WHEN d.reason IN ('no_parent', 'trial', 'notice_in_time', 'marked_early', 'lesson_cancelled') THEN d.reason
      WHEN d.reason = 'not_missed' AND d.kept_reason IS NOT NULL THEN d.kept_reason
      WHEN v_back AND f.final_reason IS NOT NULL AND k.settled <@ (f.before_void -> 'settled')
           AND (v_free.reason = 'settled_outside' OR (v_free.reason = 'no_parent' AND f.packages <> '[]')) THEN NULL
      WHEN v_back AND f.final_reason IS NOT NULL AND k.invoiced AND v_free.reason = 'settled_outside' THEN NULL
      ELSE v_free.reason END;
    IF v_reason = 'settled_outside' AND k.old_status = 'absent' THEN
      CONTINUE;
    END IF;
    IF v_back THEN
      PERFORM private.end_void(k.mark, v_reason IS NOT NULL);
    END IF;

    IF NOT v_back AND k.old_status IS DISTINCT FROM 'absent' THEN
      PERFORM private.save_mark_facts(p_tenant, k.mark, CASE WHEN k.held IS NOT NULL THEN f.step ELSE v_step END, k.starts_at, v_first);
    ELSIF k.starts_at > app_now() AND f.parent_id IS NOT DISTINCT FROM k.parent_id THEN
      UPDATE private.mark_facts x SET packages = private.packages_for_mark(p_tenant, k.student, x.category_id, k.session_date, k.starts_at, v_first, true)
       WHERE x.attendance_id = k.mark AND x.final_reason IS NULL;
    END IF;
    IF v_reason IS NOT NULL AND k.old_status = 'absent' THEN
      PERFORM private.give_lesson_back(k.mark, v_step, false);
    ELSIF v_reason IS NOT NULL OR (NOT v_back AND k.old_status <> 'absent' AND NOT private.may_use_package(k.held, k.student)) THEN
      PERFORM package_return_for(k.session, k.student);
      UPDATE private.returned_lessons SET used_by = NULL WHERE used_by = k.mark;
    END IF;

    v_reason := COALESCE(v_reason, CASE WHEN v_back AND f.packages = '[]' THEN f.final_reason END,
                         CASE WHEN d.reason IN ('charged_package', 'charged_adhoc', 'package_ended', 'dated_package') THEN d.reason END, 'package_ended');
    INSERT INTO absence_decisions (attendance_id, tenant_id, lesson_session_id, student_id, starts_at, reason, first_marked_at)
    VALUES (k.mark, p_tenant, k.session, k.student, k.starts_at, 'package_ended', v_first)
    ON CONFLICT (attendance_id) DO NOTHING;
    UPDATE absence_decisions x
       SET reason = v_reason, parent_package_id = CASE WHEN v_reason = 'charged_package' THEN x.parent_package_id END,
           starts_at = k.starts_at, notice_hours = v_free.hours, deadline = v_free.deadline, decided_at = app_now()
     WHERE x.attendance_id = k.mark
       AND (x.reason, x.starts_at, x.notice_hours, x.deadline) IS DISTINCT FROM (v_reason, k.starts_at, v_free.hours, v_free.deadline);
  END LOOP;
END;
$function$;
REVOKE ALL ON FUNCTION private.take_in_marks(uuid, jsonb, text[]) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.work_out_lessons(p_tenant uuid, p_students uuid[], p_changed uuid[], p_closed text[], p_ask jsonb)
 RETURNS TABLE(asked integer, mark uuid, session uuid, student uuid, lesson_date date, held uuid, paid uuid, rate numeric, reason text, took bigint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
DECLARE
  v_open      uuid[];
  v_held      uuid[];
  v_amount    numeric[];
  v_from      timestamptz;
  v_first     timestamptz;
  v_pack      uuid[];
  v_place     jsonb;
  v_rate      numeric[];
  v_left      integer[];
  v_kids      jsonb;
  v_last      timestamptz[] := '{}';
  v_until     timestamptz[];
  v_own       timestamptz[] := '{}';
  v_unpaid    uuid[] := '{}';
  v_ret       bigint[] := '{}';
  v_ret_step  bigint[] := '{}';
  v_ret_used  boolean[] := '{}';
  v_ret_at    timestamptz[] := '{}';
  v_ret_miss  boolean[] := '{}';
  v_ret_kid   uuid[] := '{}';
  v_ret_from  integer[] := '{}';
  v_ret_to    integer[] := '{}';
  v_use_place integer[];
  v_use_at    timestamptz[];
  v_use_miss  boolean[];
  v_use_kid   uuid[];
  m           record;
  e           jsonb;
  i           integer;
  r           integer;
  v_has       boolean;
  v_later     boolean;
  v_ended     timestamptz;
BEGIN
  SELECT COALESCE(array_agg(a.id), '{}'), array_agg(pa.parent_package_id), array_agg(pa.amount),
         min((SELECT max((x.value ->> 'from')::timestamptz) FROM jsonb_array_elements(f.packages) x)) FILTER (WHERE a.status = 'absent'),
         min(f.starts_at) FILTER (WHERE a.status = 'absent')
    INTO v_open, v_held, v_amount, v_from, v_first
    FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id AND c.tenant_id = p_tenant
    JOIN private.mark_facts f ON f.attendance_id = a.id AND f.packages IS NOT NULL
    LEFT JOIN parent_students ps ON ps.student_id = a.student_id
    LEFT JOIN package_applications pa ON pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
    LEFT JOIN parent_packages pp ON pp.id = pa.parent_package_id
   WHERE a.student_id = ANY (p_students)
     AND (a.id IN (SELECT unnest(p_changed))
          OR (to_char(ls.session_date, 'YYYY-MM') <> ALL (p_closed)
              AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.parent_id = ps.parent_id AND i.tenant_id = p_tenant AND i.billing_month = to_char(ls.session_date, 'YYYY-MM')::bpchar)))
     AND (a.status IN ('present', 'trial_paid')
          OR (a.status = 'absent' AND EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = a.id
                                                 AND d.reason IN ('charged_package', 'charged_adhoc', 'package_ended', 'dated_package', 'settled_outside'))))
     AND CASE WHEN f.final_reason IS NOT NULL THEN a.id IN (SELECT unnest(p_changed)) AND f.packages <> '[]'
              ELSE f.parent_id IS NOT DISTINCT FROM ps.parent_id
                   AND (pa.id IS NULL OR (pp.status = 'active' AND pp.parent_id = ps.parent_id AND (pp.student_id IS NULL OR pp.student_id = a.student_id))) END
     AND ((a.status = 'absent' AND a.id IN (SELECT unnest(p_changed)))
          OR NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id))
     AND NOT EXISTS (SELECT 1 FROM student_settlements ss
                      WHERE ss.tenant_id = p_tenant AND ss.student_id = a.student_id AND ss.reversed_at IS NULL AND ss.settled_through >= ls.session_date
                        AND (f.final_reason IS NULL OR NOT f.before_void -> 'settled' ? ss.id::text));
  SELECT LEAST(v_from, min((SELECT max((x.value ->> 'from')::timestamptz) FROM jsonb_array_elements(q.packages) x))), LEAST(v_first, min(q.starts_at))
    INTO v_from, v_first
    FROM jsonb_to_recordset(p_ask) AS q(starts_at timestamptz, packages jsonb);

  WITH holding AS (
    SELECT o.pack, sum(o.amount) AS amount FROM unnest(v_held, v_amount) o(pack, amount) WHERE o.pack IS NOT NULL GROUP BY 1
  ), packs AS (
    SELECT holding.pack AS id FROM holding
    UNION
    SELECT (x.value ->> 'id')::uuid FROM unnest(v_open) o(id) JOIN private.mark_facts f ON f.attendance_id = o.id CROSS JOIN jsonb_array_elements(f.packages) x
    UNION
    SELECT (x.value ->> 'id')::uuid FROM jsonb_to_recordset(p_ask) AS q(packages jsonb) CROSS JOIN jsonb_array_elements(q.packages) x
  )
  SELECT array_agg(q.id), jsonb_object_agg(q.id, q.place), array_agg(q.rate_per_lesson), array_agg(q.has), jsonb_agg(q.kids)
    INTO v_pack, v_place, v_rate, v_left, v_kids
    FROM (SELECT pp.id, row_number() OVER () AS place, pp.rate_per_lesson, floor((pp.value_remaining + COALESCE(holding.amount, 0)) / pp.rate_per_lesson)::integer AS has,
                 ARRAY(SELECT ps.student_id FROM parent_students ps
                        WHERE pp.status = 'active' AND ps.parent_id = pp.parent_id AND (pp.student_id IS NULL OR pp.student_id = ps.student_id)) AS kids
            FROM packs JOIN parent_packages pp ON pp.id = packs.id LEFT JOIN holding ON holding.pack = pp.id) q;

  FOR m IN
    SELECT x.id, x.step, p.place, x.starts_at, x.missed, a.student_id,
           (x.used_by IS NULL OR EXISTS (SELECT 1 FROM unnest(v_open) o(id) WHERE o.id = x.used_by))
             AND NOT EXISTS (SELECT 1 FROM private.returned_lessons later WHERE later.replaces = x.id) AS free
      FROM unnest(v_pack) WITH ORDINALITY p(id, place)
      JOIN private.returned_lessons x ON x.parent_package_id = p.id
      LEFT JOIN attendance a ON a.id = x.attendance_id
     ORDER BY p.place, x.step, x.id
  LOOP
    v_has := m.free AND v_left[m.place] >= 1;
    IF v_has THEN
      v_left[m.place] := v_left[m.place] - 1;
    END IF;
    v_ret := v_ret || m.id;
    v_ret_step := v_ret_step || m.step;
    v_ret_used := v_ret_used || NOT v_has;
    v_ret_at := v_ret_at || m.starts_at;
    v_ret_miss := v_ret_miss || m.missed;
    v_ret_kid := v_ret_kid || m.student_id;
    v_ret_from[m.place] := COALESCE(v_ret_from[m.place], cardinality(v_ret));
    v_ret_to[m.place] := cardinality(v_ret);
  END LOOP;

  IF v_from IS NOT NULL THEN
    SELECT array_agg(l.place), array_agg(l.at), array_agg(l.missed), array_agg(l.student_id) INTO v_use_place, v_use_at, v_use_miss, v_use_kid
      FROM (SELECT u.*, row_number() OVER (PARTITION BY u.place, u.at < v_first ORDER BY u.at DESC) AS n FROM (
            SELECT p.place::integer, COALESCE(f.starts_at, (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore') AS at, a.status = 'absent' AS missed, a.student_id
              FROM unnest(v_pack) WITH ORDINALITY p(id, place)
              JOIN package_applications pa ON pa.parent_package_id = p.id AND pa.reversed_at IS NULL
              JOIN attendance a ON a.lesson_session_id = pa.lesson_session_id AND a.student_id = pa.student_id
              JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
              LEFT JOIN private.mark_facts f ON f.attendance_id = a.id
             WHERE NOT EXISTS (SELECT 1 FROM unnest(v_open) o(id) WHERE o.id = a.id)) u) l
     WHERE l.n = 1 OR l.at >= v_first;
  END IF;

  FOR m IN
    SELECT a.id, a.lesson_session_id, a.student_id, a.status = 'absent' AS missed, a.status = 'present' AS came, f.step, f.starts_at, ls.session_date, o.held,
           (v_place ->> (f.packages -> 0 ->> 'id'))::integer AS place,
           EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id) AS invoiced
      FROM unnest(p_changed) x(id)
      JOIN unnest(v_open, v_held) o(id, held) ON o.id = x.id
      JOIN private.mark_facts f ON f.attendance_id = x.id AND f.final_reason IS NOT NULL
      JOIN attendance a ON a.id = x.id
      JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
     ORDER BY f.starts_at, a.status = 'absent', a.student_id, a.lesson_session_id
  LOOP
    asked := NULL;
    mark := m.id;
    session := m.lesson_session_id;
    student := m.student_id;
    lesson_date := m.session_date;
    held := m.held;
    paid := NULL;
    rate := NULL;
    took := NULL;
    i := m.place;
    r := NULL;
    FOR n IN REVERSE COALESCE(v_ret_to[i], 0) .. COALESCE(v_ret_from[i], 1) LOOP
      IF NOT v_ret_used[n] AND v_ret_step[n] < m.step THEN
        r := n;
        EXIT;
      END IF;
    END LOOP;
    IF NOT m.invoiced AND (r IS NOT NULL OR v_left[i] >= 1) THEN
      paid := v_pack[i];
      rate := v_rate[i];
      IF r IS NOT NULL THEN
        v_ret_used[r] := true;
        took := v_ret[r];
      ELSE
        v_left[i] := v_left[i] - 1;
      END IF;
      v_use_place := v_use_place || i;
      v_use_at := v_use_at || m.starts_at;
      v_use_miss := v_use_miss || m.missed;
      v_use_kid := v_use_kid || m.student_id;
    ELSIF m.came THEN
      v_unpaid := v_unpaid || m.id;
    END IF;
    reason := CASE WHEN NOT m.missed THEN NULL WHEN paid IS NULL THEN 'package_ended' ELSE 'charged_package' END;
    RETURN NEXT;
  END LOOP;

  SELECT array_agg(u.at ORDER BY p.place) INTO v_until
    FROM unnest(v_pack) WITH ORDINALITY p(id, place)
    LEFT JOIN (SELECT x.place, max(x.at) AS at FROM unnest(v_use_place, v_use_at) x(place, at) GROUP BY 1) u ON u.place = p.place;

  FOR m IN
    SELECT s.*, dense_rank() OVER (ORDER BY s.student_id, s.category_id)::integer AS kid_type
      FROM (
        SELECT NULL::integer AS n, NULL::integer AS used, true AS open, a.id, a.lesson_session_id, a.student_id, a.status = 'absent' AS missed, a.status = 'present' AS came,
               f.step, f.starts_at, f.category_id, f.packages, ls.session_date, o.held,
               a.id IN (SELECT unnest(p_changed)) AND EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id) AS invoiced
          FROM unnest(v_open, v_held) o(id, held)
          JOIN attendance a ON a.id = o.id
          JOIN private.mark_facts f ON f.attendance_id = a.id AND f.final_reason IS NULL
          JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
        UNION ALL
        SELECT NULL, NULL, false, NULL, NULL, a.student_id, false, true, NULL, at.starts_at,
               CASE WHEN f.attendance_id IS NULL THEN private.lesson_category(a.student_id, ls.class_id, ls.session_date) ELSE f.category_id END, NULL, NULL, NULL, false
          FROM attendance a
          JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
          LEFT JOIN private.mark_facts f ON f.attendance_id = a.id
          LEFT JOIN package_applications pa ON pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
          LEFT JOIN unnest(v_open) o(id) ON o.id = a.id
          CROSS JOIN LATERAL (SELECT COALESCE(f.starts_at, (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore') AS starts_at) at
         WHERE a.student_id = ANY (p_students) AND a.status = 'present'
           AND (a.id = ANY (v_unpaid) OR (o.id IS NULL AND pa.id IS NULL AND at.starts_at >= v_from))
        UNION ALL
        SELECT NULL, u.place, false, NULL, NULL, u.student_id, u.missed, false, NULL, u.at, NULL, NULL, NULL, NULL, false
          FROM unnest(v_use_place, v_use_at, v_use_miss, v_use_kid) u(place, at, missed, student_id)
        UNION ALL
        SELECT q.n, NULL, true, NULL, NULL, q.student_id, true, false, 9223372036854775807, q.starts_at, q.category_id, q.packages, NULL, NULL, false
          FROM jsonb_to_recordset(p_ask) AS q(n integer, student_id uuid, starts_at timestamptz, category_id uuid, packages jsonb)) s
     ORDER BY s.starts_at, s.missed, s.student_id, s.used IS NOT NULL, s.lesson_session_id
  LOOP
    IF m.used IS NOT NULL THEN
      v_last[m.used] := m.starts_at;
      CONTINUE;
    ELSIF NOT m.open THEN
      v_own[m.kid_type] := m.starts_at;
      CONTINUE;
    END IF;
    asked := m.n;
    mark := m.id;
    session := m.lesson_session_id;
    student := m.student_id;
    lesson_date := m.session_date;
    held := m.held;
    paid := NULL;
    rate := NULL;
    reason := NULL;
    took := NULL;
    v_ended := NULL;
    FOR x IN 0 .. jsonb_array_length(m.packages) - 1 LOOP
      e := m.packages -> x;
      i := (v_place ->> (e ->> 'id'))::integer;
      r := NULL;
      FOR n IN REVERSE COALESCE(v_ret_to[i], 0) .. COALESCE(v_ret_from[i], 1) LOOP
        IF NOT v_ret_used[n] AND v_ret_step[n] < m.step THEN
          r := n;
          EXIT;
        END IF;
      END LOOP;
      v_has := r IS NOT NULL OR v_left[i] >= 1;
      CONTINUE WHEN NOT v_has AND NOT m.missed;

      IF (e ->> 'usable')::boolean AND NOT m.invoiced THEN
        IF (e ->> 'dated')::boolean THEN
          v_later := v_has OR COALESCE(v_until[i] > m.starts_at, false);
          FOR n IN COALESCE(v_ret_from[i], 1) .. COALESCE(v_ret_to[i], 0) LOOP
            EXIT WHEN v_later;
            v_later := v_ret_at[n] > m.starts_at AND v_ret_step[n] >= m.step;
          END LOOP;
          IF v_later THEN
            reason := 'dated_package';
            EXIT;
          END IF;
        ELSIF v_has AND v_kids -> (i - 1) ? m.student_id::text THEN
          paid := v_pack[i];
          rate := v_rate[i];
          reason := 'charged_package';
          EXIT WHEN m.n IS NOT NULL;
          IF r IS NOT NULL THEN
            v_ret_used[r] := true;
            took := v_ret[r];
          ELSE
            v_left[i] := v_left[i] - 1;
          END IF;
          v_last[i] := m.starts_at;
          EXIT;
        END IF;
      END IF;
      IF m.missed THEN
        v_ended := GREATEST(v_ended, (e ->> 'from')::timestamptz, v_last[i], CASE WHEN v_has THEN (e ->> 'ended')::timestamptz END);
        FOR n IN COALESCE(v_ret_from[i], 1) .. COALESCE(v_ret_to[i], 0) LOOP
          IF v_ret_step[n] >= m.step AND (v_ret_at[n], v_ret_miss[n], v_ret_kid[n]) < (m.starts_at, true, m.student_id) THEN
            v_ended := GREATEST(v_ended, v_ret_at[n]);
          END IF;
        END LOOP;
      END IF;
    END LOOP;

    IF m.came AND paid IS NULL THEN
      v_own[m.kid_type] := m.starts_at;
    END IF;
    IF NOT m.missed THEN
      reason := NULL;
    ELSIF reason IS NULL THEN
      reason := CASE WHEN v_ended >= COALESCE(v_own[m.kid_type], v_ended) THEN 'package_ended' ELSE 'charged_adhoc' END;
    END IF;
    RETURN NEXT;
  END LOOP;
END;
$function$;
REVOKE ALL ON FUNCTION private.work_out_lessons(uuid, uuid[], uuid[], text[], jsonb) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.pay_in_lesson_order(p_tenant uuid, p_students uuid[], p_changed uuid[], p_closed text[])
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
DECLARE
  v_rows jsonb;
BEGIN
  PERFORM private.save_old_mark_facts(a.id, a.status)
     FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id JOIN classes c ON c.id = ls.class_id AND c.tenant_id = p_tenant
    WHERE a.student_id = ANY (p_students) AND a.status IN ('present', 'trial_paid', 'absent')
      AND ls.session_date >= (SELECT min(pp.start_date) FROM parent_packages pp JOIN parent_students ps ON ps.parent_id = pp.parent_id
                               WHERE pp.tenant_id = p_tenant AND ps.student_id = ANY (p_students))
      AND NOT EXISTS (SELECT 1 FROM private.mark_facts f WHERE f.attendance_id = a.id);

  SELECT jsonb_agg(to_jsonb(w)) INTO v_rows FROM private.work_out_lessons(p_tenant, p_students, p_changed, p_closed, '[]') w
   WHERE w.held IS DISTINCT FROM w.paid
      OR w.took IS DISTINCT FROM (SELECT r.id FROM private.returned_lessons r WHERE r.used_by = w.mark)
      OR (w.reason IS NOT NULL AND NOT EXISTS (SELECT 1 FROM absence_decisions d WHERE d.attendance_id = w.mark AND d.reason = w.reason AND d.parent_package_id IS NOT DISTINCT FROM w.paid));

  UPDATE absence_decisions d SET reason = w.reason, parent_package_id = w.paid, decided_at = app_now()
    FROM jsonb_to_recordset(v_rows) AS w(mark uuid, reason text, paid uuid)
   WHERE d.attendance_id = w.mark AND w.reason IS NOT NULL AND (d.reason, d.parent_package_id) IS DISTINCT FROM (w.reason, w.paid);

  PERFORM package_return_for(w.session, w.student)
     FROM jsonb_to_recordset(v_rows) AS w(session uuid, student uuid, held uuid, paid uuid) WHERE w.held IS NOT NULL AND w.held IS DISTINCT FROM w.paid;
  INSERT INTO package_applications (parent_package_id, amount, lesson_session_id, student_id, lesson_date)
  SELECT w.paid, w.rate, w.session, w.student, w.lesson_date
    FROM jsonb_to_recordset(v_rows) AS w(session uuid, student uuid, lesson_date date, held uuid, paid uuid, rate numeric)
   WHERE w.paid IS NOT NULL AND w.held IS DISTINCT FROM w.paid;
  UPDATE parent_packages pp SET value_remaining = pp.value_remaining - used.amount
    FROM (SELECT w.paid, sum(w.rate) AS amount FROM jsonb_to_recordset(v_rows) AS w(held uuid, paid uuid, rate numeric)
           WHERE w.held IS DISTINCT FROM w.paid GROUP BY 1) used
   WHERE pp.id = used.paid;

  UPDATE private.returned_lessons x SET used_by = NULL
    FROM jsonb_to_recordset(v_rows) AS w(mark uuid, took bigint) WHERE x.used_by = w.mark AND x.id IS DISTINCT FROM w.took;
  UPDATE private.returned_lessons x SET used_by = w.mark
    FROM jsonb_to_recordset(v_rows) AS w(mark uuid, took bigint) WHERE x.id = w.took AND x.used_by IS DISTINCT FROM w.mark;
END;
$function$;
REVOKE ALL ON FUNCTION private.pay_in_lesson_order(uuid, uuid[], uuid[], text[]) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.settle_absences(p_tenant uuid, p_changed jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_students uuid[];
  v_changed  uuid[] := ARRAY(SELECT x.attendance_id FROM jsonb_to_recordset(p_changed) AS x(attendance_id uuid));
  v_closed   text[] := ARRAY(SELECT bp.billing_month::text FROM billing_periods bp WHERE bp.tenant_id = p_tenant);
  v_invoiced jsonb;
BEGIN
  SELECT array_agg(s.id) INTO v_students
    FROM students s LEFT JOIN parent_students ps ON ps.student_id = s.id
   WHERE s.id IN (SELECT x.student_id FROM jsonb_to_recordset(p_changed) AS x(student_id uuid))
      OR ps.parent_id IN (SELECT mine.parent_id FROM jsonb_to_recordset(p_changed) AS x(student_id uuid) JOIN parent_students mine ON mine.student_id = x.student_id
                          UNION
                          SELECT pp.parent_id FROM jsonb_to_recordset(p_changed) AS x(student_id uuid, lesson_session_id uuid)
                            JOIN package_applications pa ON pa.lesson_session_id = x.lesson_session_id AND pa.student_id = x.student_id AND pa.reversed_at IS NULL
                            JOIN parent_packages pp ON pp.id = pa.parent_package_id
                          UNION
                          SELECT pp.parent_id FROM jsonb_to_recordset(p_changed) AS x(attendance_id uuid)
                            JOIN private.returned_lessons r ON r.attendance_id = x.attendance_id
                            JOIN parent_packages pp ON pp.id = r.parent_package_id);

  SELECT COALESCE(jsonb_agg(jsonb_build_object('mark', x.attendance_id, 'old', COALESCE(x.old_status, 'absent'), 'why', x.edit_reason,
           'charged', x.old_status IN ('present', 'trial_paid') OR (x.old_status = 'absent' AND COALESCE(x.was_charged, d.charged, false)))), '[]') INTO v_invoiced
    FROM jsonb_to_recordset(p_changed) AS x(attendance_id uuid, lesson_session_id uuid, student_id uuid, old_status text, new_status text, was_charged boolean, edit_reason text)
    LEFT JOIN absence_decisions d ON d.attendance_id = x.attendance_id
   WHERE x.new_status = 'absent' AND EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = x.lesson_session_id AND ii.student_id = x.student_id);

  PERFORM 1 FROM parent_packages pp
    WHERE pp.tenant_id = p_tenant AND pp.status = 'active'
      AND pp.parent_id IN (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = ANY (v_students))
    ORDER BY pp.expires_on, pp.confirmed_at, pp.id
      FOR UPDATE;
  PERFORM private.take_in_marks(p_tenant, p_changed, v_closed);
  PERFORM private.pay_in_lesson_order(p_tenant, v_students, v_changed, v_closed);

  PERFORM private.settle_lesson_credit(d.lesson_session_id, d.student_id, x.charged, d.charged, x.old, 'absent', x.why)
     FROM jsonb_to_recordset(v_invoiced) AS x(mark uuid, old attendance_status, why text, charged boolean) JOIN absence_decisions d ON d.attendance_id = x.mark;
END;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_package_draw()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session UUID;
  v_student UUID;
  v_old_b   BOOLEAN;
  v_new_b   BOOLEAN;
  v_tenant  UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_session := OLD.lesson_session_id; v_student := OLD.student_id;
  ELSE
    v_session := NEW.lesson_session_id; v_student := NEW.student_id;
  END IF;

  SELECT t.id INTO v_tenant
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
    JOIN tenants t ON t.id = c.tenant_id
   WHERE ls.id = v_session;
  IF v_tenant IS NULL OR private.absence_charging_used(v_tenant) THEN
    RETURN NULL;
  END IF;

  v_old_b := TG_OP <> 'INSERT' AND OLD.status IN ('present', 'trial_paid');
  v_new_b := TG_OP <> 'DELETE' AND NEW.status IN ('present', 'trial_paid');
  IF v_old_b = v_new_b THEN
    RETURN NULL;
  END IF;

  IF v_new_b THEN
    PERFORM package_draw_for(v_session, v_student);
  ELSE
    PERFORM package_return_for(v_session, v_student);
  END IF;
  RETURN NULL;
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

CREATE OR REPLACE FUNCTION public.missed_lesson_costs(p_student uuid, p_classes uuid[], p_dates date[])
 RETURNS TABLE(class_id uuid, session_date date, cost text, deadline timestamp with time zone, notice_hours integer, told_in_time boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid;
  v_family uuid[];
  v_closed text[];
BEGIN
  SELECT s.tenant_id INTO v_tenant FROM students s WHERE s.id = p_student;
  IF auth.uid() IS NULL OR (is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'view')
       OR (parent_owns_student(p_student) AND NOT tenant_suspended(v_tenant))) IS NOT TRUE THEN
    RAISE EXCEPTION 'you cannot see this child''s lessons' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_family := ARRAY(SELECT sib.student_id FROM parent_students mine JOIN parent_students sib ON sib.parent_id = mine.parent_id WHERE mine.student_id = p_student);
  v_closed := ARRAY(SELECT bp.billing_month::text FROM billing_periods bp WHERE bp.tenant_id = v_tenant);

  RETURN QUERY
  WITH lessons AS (
    SELECT row_number() OVER ()::integer AS n, x.c, x.d, x.at, f.reason, f.hours, f.deadline
      FROM (SELECT u.c, u.d, private.lesson_starts_at(u.c, u.d) AS at
              FROM unnest(p_classes, p_dates) AS u(c, d) JOIN classes k ON k.id = u.c AND k.tenant_id = v_tenant LIMIT 500) x
      CROSS JOIN LATERAL private.absence_free_reason(v_tenant, p_student, x.c, x.d, x.at, 'infinity') f
  ), asked AS (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('n', l.n, 'student_id', p_student, 'starts_at', l.at, 'category_id', k.id,
             'packages', private.packages_for_mark(v_tenant, p_student, k.id, l.d, l.at, 'infinity', true))), '[]') AS list
      FROM lessons l CROSS JOIN LATERAL (SELECT private.lesson_category(p_student, l.c, l.d) AS id) k
     WHERE l.reason IS NULL OR l.reason = 'notice_in_time'
  )
  SELECT l.c, l.d, CASE w.reason WHEN 'charged_package' THEN 'package' WHEN 'charged_adhoc' THEN 'adhoc' ELSE 'free' END,
         CASE WHEN l.reason IS DISTINCT FROM 'setting_off' THEN l.deadline END,
         CASE WHEN l.reason IS DISTINCT FROM 'setting_off' THEN l.hours END,
         (SELECT l.reason IS NOT DISTINCT FROM 'notice_in_time' FROM absence_notices t
           WHERE t.student_id = p_student AND t.class_id = l.c AND t.session_date = l.d AND t.withdrawn_at IS NULL)
    FROM lessons l
    LEFT JOIN private.work_out_lessons(v_tenant, v_family, '{}', v_closed, (SELECT asked.list FROM asked)) w ON w.asked = l.n
   ORDER BY l.n;
END;
$function$;

DROP FUNCTION private.pays_since_package_ended(uuid, uuid, timestamptz, timestamptz, uuid[], uuid[]);
DROP FUNCTION private.absence_packages(uuid, uuid, uuid, date, timestamptz, timestamptz);
