CREATE TABLE private.lesson_waivers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants ON DELETE CASCADE,
  lesson_session_id uuid NOT NULL REFERENCES public.lesson_sessions,
  student_id uuid NOT NULL REFERENCES public.students,
  granted_by uuid NOT NULL,
  granted_at timestamptz NOT NULL,
  reason text NOT NULL CHECK (reason ~ '[^[:space:]]'),
  reversed_by uuid,
  reversed_at timestamptz,
  reversal_reason text,
  CHECK ((reversed_at IS NULL) = (reversed_by IS NULL)
     AND (reversed_at IS NULL) = (reversal_reason IS NULL)
     AND reversal_reason ~ '[^[:space:]]')
);
CREATE UNIQUE INDEX lesson_waiver_active ON private.lesson_waivers (lesson_session_id, student_id) WHERE reversed_at IS NULL;
CREATE INDEX lesson_waiver_school ON private.lesson_waivers (tenant_id, student_id);
ALTER TABLE private.lesson_waivers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.lesson_waivers FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.open_lesson_marks(p_school uuid, p_students uuid[])
RETURNS TABLE (mark uuid, session uuid, student uuid, parent uuid, lesson_date date, starts_at timestamptz,
               category uuid, missed boolean, exemption text, held uuid, amount numeric, review_family boolean)
LANGUAGE sql STABLE SET search_path TO public AS $$
  SELECT a.id, ls.id, a.student_id, ps.parent_id, ls.session_date,
         COALESCE(f.starts_at, d.starts_at, (ls.session_date + ls.start_time) AT TIME ZONE 'Asia/Singapore'),
         COALESCE(original.category_id, pp.category_id, CASE WHEN f.attendance_id IS NULL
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
    AND NOT EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.tenant_id = p_school AND bp.billing_month = to_char(ls.session_date,'YYYY-MM'))
    AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.tenant_id = p_school AND i.parent_id = ps.parent_id
                    AND i.billing_month = to_char(ls.session_date,'YYYY-MM')::bpchar)
    AND NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = ls.id AND ii.student_id = a.student_id)
    AND NOT EXISTS (SELECT 1 FROM student_settlements ss WHERE ss.tenant_id = p_school AND ss.student_id = a.student_id
                    AND ss.reversed_at IS NULL AND (ss.settled_through >= ls.session_date OR EXISTS (
                      SELECT 1 FROM private.settlement_lessons sl WHERE sl.settlement_id = ss.id AND sl.lesson_session_id = ls.id)))
$$;
REVOKE ALL ON FUNCTION private.open_lesson_marks(uuid,uuid[]) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.allocate_open_lessons(p_school uuid, p_students uuid[], p_ask jsonb)
RETURNS TABLE (asked integer, mark uuid, session uuid, student uuid, lesson_date date, held uuid, paid uuid, rate numeric, reason text)
LANGUAGE plpgsql STABLE SET search_path TO public AS $$
DECLARE
  remaining jsonb := '{}';
  m record;
  pack record;
  available numeric;
BEGIN
  FOR m IN
    WITH eligible AS MATERIALIZED (
      SELECT e.mark, e.session, e.student, e.parent, e.lesson_date, e.starts_at, e.category, e.missed, e.exemption, e.held, e.amount
        FROM private.open_lesson_marks(p_school, p_students) e WHERE NOT e.review_family
    ), freed AS (
      SELECT e.held, sum(e.amount) AS amount FROM eligible e WHERE e.held IS NOT NULL GROUP BY e.held
    ), queue AS (
      SELECT e.*, NULL::integer AS n FROM eligible e
      UNION ALL
      SELECT NULL, NULL, q.student_id, ps.parent_id, (q.starts_at AT TIME ZONE 'Asia/Singapore')::date,
             q.starts_at, q.category_id, q.missed, NULL, NULL, NULL, q.n
        FROM jsonb_to_recordset(p_ask) AS q(n integer, student_id uuid, starts_at timestamptz, category_id uuid, missed boolean)
        JOIN students s ON s.id = q.student_id AND s.tenant_id = p_school
        JOIN parent_students ps ON ps.student_id = s.id
       WHERE q.student_id = ANY(p_students)
    )
    SELECT x.*, candidates.list
      FROM queue x
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('id', p.id, 'value', p.value_remaining + COALESCE(f.amount,0),
                   'rate', p.rate_per_lesson, 'dated', validity.end_date IS NOT NULL)
                   ORDER BY p.student_id IS NULL, validity.end_date, p.confirmed_at, p.id) AS list
          FROM parent_packages p LEFT JOIN freed f ON f.held = p.id
          CROSS JOIN LATERAL (
            SELECT CASE WHEN NOT (CASE WHEN x.missed THEN private.package_undated_at(p.id,p.no_expiry,x.starts_at) ELSE p.no_expiry END)
              THEN COALESCE(p.expires_on, package_effective_end(COALESCE(p.carried_over_start,p.start_date),
                p.validity_weeks,p.holiday_extension_days,p.cancel_extension_days,p.manual_extension_days))
            END AS end_date OFFSET 0
          ) validity
         WHERE p.tenant_id = p_school AND p.parent_id = x.parent AND p.status = 'active'
           AND (p.student_id IS NULL OR p.student_id = x.student)
           AND (p.category_id IS NULL OR p.category_id = x.category)
           AND p.start_date <= x.lesson_date AND (validity.end_date IS NULL OR validity.end_date >= x.lesson_date
                OR (NOT x.missed AND EXISTS (
                  SELECT 1 FROM package_applications prior
                   WHERE prior.parent_package_id = p.id AND prior.lesson_session_id = x.session
                     AND prior.student_id = x.student
                     AND (private.package_undated_at(p.id, p.no_expiry, x.starts_at)
                          OR private.package_undated_at(p.id, p.no_expiry, prior.applied_at)))))
      ) candidates ON x.exemption IS NULL
     ORDER BY x.starts_at, x.missed, x.student, x.session, x.n
  LOOP
    asked := m.n;
    mark := m.mark;
    session := m.session;
    student := m.student;
    lesson_date := m.lesson_date;
    held := m.held;
    paid := NULL;
    rate := NULL;
    reason := COALESCE(m.exemption, CASE WHEN m.missed THEN 'charged_adhoc' END);
    IF m.exemption IS NULL THEN
      FOR pack IN SELECT * FROM jsonb_to_recordset(m.list) AS p(id uuid, value numeric, rate numeric, dated boolean)
      LOOP
        available := COALESCE((remaining ->> pack.id::text)::numeric, pack.value);
        CONTINUE WHEN available < pack.rate;
        IF m.missed AND pack.dated THEN
          reason := 'dated_package';
        ELSE
          paid := pack.id;
          rate := pack.rate;
          IF m.missed THEN reason := 'charged_package'; END IF;
          IF asked IS NULL THEN
            remaining := jsonb_set(remaining, ARRAY[pack.id::text], to_jsonb(available - rate));
          END IF;
        END IF;
        EXIT;
      END LOOP;
    END IF;
    RETURN NEXT;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.allocate_open_lessons(uuid,uuid[],jsonb) FROM PUBLIC, anon, authenticated, service_role;
