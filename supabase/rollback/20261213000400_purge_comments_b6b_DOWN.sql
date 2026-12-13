CREATE OR REPLACE FUNCTION public.add_unclaimed_student(p_class_id uuid, p_full_name text, p_kind unclaimed_student_kind, p_session_date date DEFAULT NULL::date, p_status attendance_status DEFAULT NULL::attendance_status, p_date_of_birth date DEFAULT NULL::date, p_contact_name text DEFAULT NULL::text, p_contact_phone text DEFAULT NULL::text, p_contact_email text DEFAULT NULL::text, p_starts_on date DEFAULT NULL::date, p_gender gender_type DEFAULT NULL::gender_type)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor    UUID := auth.uid();
  v_tenant   UUID;
  v_student  UUID;
  v_name     TEXT := trim(COALESCE(p_full_name, ''));
  v_start_at TIMESTAMPTZ;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'a name is required' USING ERRCODE = 'check_violation';
  END IF;

  v_tenant := class_tenant(p_class_id);
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  -- BOTH kinds are now admin-only. A TRIAL always was (like book_trial()); an
  -- ONGOING student joins it as of 2026-08-21 — every new child goes through
  -- the admin, no coach arm. (§7.202)
  IF p_kind = 'trial' THEN
    IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
      RAISE EXCEPTION 'only this business''s admin may book a trial';
    END IF;
    IF p_session_date IS NULL THEN
      RAISE EXCEPTION 'a trial needs the date of the lesson'
        USING ERRCODE = 'check_violation';
    END IF;
    -- A trial is one dated lesson, not a placement; a start date means nothing here.
    IF p_starts_on IS NOT NULL THEN
      RAISE EXCEPTION 'a trial has its own lesson date — no start date'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'not permitted to add a student to this class';
  ELSE
    -- 20261005000100: validated BEFORE the student row, so a bad date adds nothing.
    v_start_at := enrolment_start_at(v_tenant, p_starts_on);
  END IF;

  -- 20261111000100 (contract): gender is required — refused here, not only in the form.
  -- AFTER the permission gates, so a caller who may not add a child is told THAT, and
  -- BEFORE the student row, so a refusal adds nothing.
  IF p_gender IS NULL THEN
    RAISE EXCEPTION 'a gender is required' USING ERRCODE = 'check_violation';
  END IF;

  BEGIN
    INSERT INTO students (
      full_name, date_of_birth, gender, tenant_id, created_by, assignment_status,
      provisional_contact_name, provisional_contact_phone, provisional_contact_email
    )
    VALUES (
      v_name, p_date_of_birth, p_gender, v_tenant, v_actor,
      -- A trial is not an assignment. They are expected at ONE lesson, not
      -- placed in the class, so they stay unassigned until someone enrols them
      -- deliberately.
      (CASE WHEN p_kind = 'trial' THEN 'unassigned' ELSE 'assigned' END)::assignment_status,
      NULLIF(trim(COALESCE(p_contact_name, '')), ''),
      NULLIF(trim(COALESCE(p_contact_phone, '')), ''),
      NULLIF(trim(COALESCE(p_contact_email, '')), '')
    )
    RETURNING id INTO v_student;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION
      'A child called % with that date of birth is already registered with this business. If this is the same child, find them on the roster instead of adding them again.',
      v_name
      USING ERRCODE = 'unique_violation';
  END;

  IF p_kind = 'trial' THEN
    -- One booking, nothing else. book_trial() carries the date and
    -- already-a-customer checks; a brand-new child can trip neither, but
    -- routing through it keeps ONE definition of what booking means.
    PERFORM book_trial(p_class_id, p_session_date, v_student);
  ELSE
    INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at)
    VALUES (v_student, p_class_id, v_start_at);
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (
    v_actor,
    CASE WHEN p_kind = 'trial' THEN 'unclaimed_trial_booked'
         ELSE 'unclaimed_student_added' END,
    'Student',
    v_student,
    (SELECT to_jsonb(s) FROM students s WHERE s.id = v_student)
  );

  RETURN v_student;
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_credit_to_invoice(p_invoice_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_parent_id  UUID;
  v_tenant_id  UUID;
  v_gross      NUMERIC(10, 2);
  v_package    NUMERIC(10, 2);
  v_adj        NUMERIC(10, 2);
  v_cash       NUMERIC(10, 2);
  v_balance    NUMERIC(10, 2);
  v_debit      NUMERIC(10, 2);
  v_folded     NUMERIC(10, 2);   -- ⟨FOLLOWUP⟩ stamped sum, for the reconciliation
  v_cap        NUMERIC(10, 2);
  v_remaining  NUMERIC(10, 2);
  v_allocated  NUMERIC(10, 2) := 0;
  v_existing   NUMERIC(10, 2);
  v_net        NUMERIC(10, 2);
  v_note       RECORD;
  v_used       NUMERIC(10, 2);
  v_note_rem   NUMERIC(10, 2);
  v_draw       NUMERIC(10, 2);
BEGIN
  SELECT parent_id, tenant_id, gross_amount, package_applied, balance_adjustment
    INTO v_parent_id, v_tenant_id, v_gross, v_package, v_adj
    FROM invoices
   WHERE id = p_invoice_id;

  IF v_parent_id IS NULL THEN
    RAISE EXCEPTION 'apply_credit_to_invoice: invoice % not found', p_invoice_id;
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_existing
    FROM credit_applications
   WHERE invoice_id = p_invoice_id AND reversed_at IS NULL;
  IF v_adj <> 0 OR v_existing > 0 THEN
    RETURN v_existing;
  END IF;

  SELECT credit_balance, debit_balance INTO v_balance, v_debit
    FROM parent_tenant_balances
   WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id
   FOR UPDATE;
  v_balance := COALESCE(v_balance, 0);
  v_debit   := COALESCE(v_debit, 0);

  v_cash := GREATEST(v_gross - v_package, 0) + v_debit;

  v_cap := LEAST(v_cash, v_balance);
  v_remaining := v_cap;

  IF v_cap > 0 THEN
    FOR v_note IN
      SELECT id, amount
        FROM credit_notes
       WHERE parent_id = v_parent_id
         AND tenant_id = v_tenant_id
         AND status = 'available'
       ORDER BY issued_at, id
       FOR UPDATE
    LOOP
      EXIT WHEN v_remaining <= 0;

      SELECT COALESCE(SUM(amount), 0) INTO v_used
        FROM credit_applications
       WHERE credit_note_id = v_note.id AND reversed_at IS NULL;

      v_note_rem := v_note.amount - v_used;

      IF v_note_rem <= 0 THEN
        UPDATE credit_notes SET status = 'applied' WHERE id = v_note.id;
        CONTINUE;
      END IF;

      v_draw := LEAST(v_note_rem, v_remaining);

      INSERT INTO credit_applications (credit_note_id, invoice_id, amount)
        VALUES (v_note.id, p_invoice_id, v_draw);

      IF v_draw >= v_note_rem THEN
        UPDATE credit_notes
           SET status = 'applied',
               applied_to_invoice_id = p_invoice_id,
               applied_at = NOW()
         WHERE id = v_note.id;
      END IF;

      v_remaining := v_remaining - v_draw;
    END LOOP;

    v_allocated := v_cap - v_remaining;

    IF v_allocated > 0 THEN
      UPDATE parent_tenant_balances
         SET credit_balance = credit_balance - v_allocated,
             updated_at = NOW()
       WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id;
    END IF;
  END IF;

  -- ⟨DEBIT⟩ consume the folded debit (row locked; this zeroes it), and
  -- ⟨FOLLOWUP / RISK 5⟩ stamp the debited-pending draws it consumed. The stamped
  -- sum MUST equal the consumed debit, or the folded/pending invariant has drifted.
  IF v_debit > 0 THEN
    UPDATE parent_tenant_balances
       SET debit_balance = debit_balance - v_debit, updated_at = NOW()
     WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id;

    WITH stamped AS (
      UPDATE credit_applications ca
         SET folded_at = NOW(), folded_invoice_id = p_invoice_id
        FROM credit_notes cn
       WHERE ca.credit_note_id = cn.id
         AND cn.parent_id      = v_parent_id
         AND cn.tenant_id      = v_tenant_id
         AND ca.debited_at     IS NOT NULL
         AND ca.folded_at      IS NULL
         AND ca.written_off_at IS NULL
      RETURNING ca.amount
    )
    SELECT COALESCE(SUM(amount), 0) INTO v_folded FROM stamped;

    -- Reconcile the stamped rows against the consumed debit. A debit with NO
    -- traceable debited draws (v_folded = 0) is benign HERE — there is no row a
    -- later re-correction could wrongly unwind (the auto-unwind requires a debited
    -- draw to exist) — so the fold bills it and moves on. (write_off_parent_balance
    -- is deliberately STRICTER on the same state: it RAISES rather than zeroing a
    -- zero-trace debit, so an untraceable debit surfaces for investigation instead
    -- of being silently forgiven. The two are consistent: bill-and-carry is safe,
    -- forgive-without-trace is not.) But once draws exist their sum MUST equal the
    -- debit, BOTH directions: an over-stamp brands a row billed that was not
    -- covered, an under-stamp would leave real debit untraced (RISK 5).
    IF v_folded > 0 AND v_folded <> v_debit THEN
      RAISE EXCEPTION
        'debit fold reconciliation failed: stamped % but consumed % (folded/pending invariant drift)',
        v_folded, v_debit;
    END IF;
  END IF;

  v_net := v_cash - v_allocated;
  UPDATE invoices
     SET credit_applied     = v_allocated,
         balance_adjustment = v_debit,
         net_amount         = v_net,
         status             = CASE WHEN v_net = 0 THEN 'paid'::invoice_status
                                   ELSE 'outstanding'::invoice_status END
   WHERE id = p_invoice_id;

  RETURN v_allocated;
END;
$function$;

CREATE OR REPLACE FUNCTION public.assign_session_coach(p_class_id uuid, p_session_date date, p_coach_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session     UUID;
  v_terms_coach UUID;
BEGIN
  IF NOT (is_platform_admin() OR has_admin_area(class_tenant(p_class_id), 'operations', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to assign coaches for this business';
  END IF;

  -- The no-op guard (see header). class_rate_on() returns exactly one row for a
  -- date that has terms in force, and every class has terms from 2000-01-01.
  SELECT paid_coach_id INTO v_terms_coach
    FROM class_rate_on(p_class_id, p_session_date);
  IF v_terms_coach IS NOT NULL AND p_coach_id = v_terms_coach THEN
    RAISE EXCEPTION
      'that coach already teaches this lesson — a substitute must be a different '
      'coach (to go back to the class''s own coach, remove the substitute)';
  END IF;

  SELECT ls.id INTO v_session
    FROM lesson_sessions ls
   WHERE ls.class_id = p_class_id AND ls.session_date = p_session_date;

  IF v_session IS NULL THEN
    -- Refuse a date the class does not run on. A roster row against a
    -- fabricated date is a lesson that will be marked, paid and BILLED on a day
    -- the class never met. An existing row is honoured either way, because a
    -- rescheduled or extra lesson is legitimately off-pattern.
    PERFORM assert_class_runs_on(p_class_id, p_session_date);

    INSERT INTO lesson_sessions (class_id, session_date)
    VALUES (p_class_id, p_session_date)
    ON CONFLICT (class_id, session_date) DO NOTHING;

    SELECT ls.id INTO v_session
      FROM lesson_sessions ls
     WHERE ls.class_id = p_class_id AND ls.session_date = p_session_date;
  END IF;

  PERFORM set_session_main_coach(v_session, p_coach_id);

  RETURN v_session;
END;
$function$;

CREATE OR REPLACE FUNCTION public.book_makeup(p_class_id uuid, p_session_date date, p_student_id uuid, p_home_class_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor          UUID := auth.uid();
  v_tenant         UUID;
  v_host_category  UUID;
  v_host_active    BOOLEAN;
  v_class_day      day_of_week;
  v_class_title    TEXT;
  v_home_class     UUID;
  v_home_category  UUID;
  v_home_title     TEXT;
  v_n_enrolments   INT;
  v_booking        UUID;
  v_cap            SMALLINT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT c.tenant_id, c.category_id, c.day_of_week, c.title, c.is_active
    INTO v_tenant, v_host_category, v_class_day, v_class_title, v_host_active
    FROM classes c WHERE c.id = p_class_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  IF NOT v_host_active THEN
    RAISE EXCEPTION '% is no longer running', v_class_title;
  END IF;

  -- Admin only. Arranging is the admin's, observing is the coach's — the same
  -- split book_trial and schedule_extra_lesson enforce.
  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may book a make-up';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM students s
     WHERE s.id = p_student_id AND s.tenant_id = v_tenant
  ) THEN
    RAISE EXCEPTION 'that child belongs to another business';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM students s
     WHERE s.id = p_student_id AND s.is_active
  ) THEN
    RAISE EXCEPTION 'that child is no longer attending — reactivate them first';
  END IF;

  -- ── The HOME class: named by the admin, or derived when there is no choice ─
  SELECT count(*) INTO v_n_enrolments
    FROM student_class_enrolments e
   WHERE e.student_id = p_student_id AND e.is_active;

  IF v_n_enrolments = 0 THEN
    RAISE EXCEPTION
      'that child is not enrolled in a class — a make-up is for enrolled children; book a trial instead';
  END IF;

  IF p_home_class_id IS NULL THEN
    IF v_n_enrolments > 1 THEN
      RAISE EXCEPTION
        'that child is in more than one class — say which class this make-up is for';
    END IF;
    -- STRICT, not plain: if the one-row assumption ever breaks again this
    -- raises rather than picking a row and pricing an invoice from it.
    SELECT e.class_id, c.category_id, c.title
      INTO STRICT v_home_class, v_home_category, v_home_title
      FROM student_class_enrolments e
      JOIN classes c ON c.id = e.class_id
     WHERE e.student_id = p_student_id AND e.is_active;
  ELSE
    SELECT e.class_id, c.category_id, c.title
      INTO v_home_class, v_home_category, v_home_title
      FROM student_class_enrolments e
      JOIN classes c ON c.id = e.class_id
     WHERE e.student_id = p_student_id
       AND e.is_active
       AND e.class_id = p_home_class_id;

    IF v_home_class IS NULL THEN
      RAISE EXCEPTION
        'that is not one of the child''s current classes — pick the class this make-up replaces';
    END IF;
  END IF;

  -- ── ANY of their own classes? That is an extra lesson, not a guest slot ────
  -- Widened from `v_home_class = p_class_id` — see the header. Booking into the
  -- child's OTHER class is the silent-void case.
  IF EXISTS (
    SELECT 1 FROM student_class_enrolments e
     WHERE e.student_id = p_student_id
       AND e.class_id   = p_class_id
       AND e.is_active
  ) THEN
    RAISE EXCEPTION
      'that is one of the child''s own classes — a make-up is a guest slot in a class they are NOT in. Schedule an "Extra lesson" on the Classes page instead';
  END IF;

  -- ── Same category only ───────────────────────────────────────────────────
  -- Compared LIVE at booking time, then v_home_category is snapshotted onto
  -- the row (§7.45 — both category columns are mutable).
  IF v_home_category IS DISTINCT FROM v_host_category THEN
    RAISE EXCEPTION
      'a make-up must stay in the child''s own category: % is %, but % is %',
      v_home_title,
      (SELECT name FROM class_categories WHERE id = v_home_category),
      v_class_title,
      (SELECT name FROM class_categories WHERE id = v_host_category);
  END IF;

  -- ── The date must be a lesson that will actually happen ──────────────────
  -- Either a day this class runs (EXTRACT(DOW), not to_char — a non-English
  -- lc_time would break every name comparison, see book_trial), OR a date an
  -- admin-scheduled off-schedule session already exists for. The OR branch is
  -- deliberate: guesting into another class's extra lesson is a real make-up,
  -- and the session's existence proves the lesson is real and markable — the
  -- same reasoning as guard_attendance_date's deliberate no-weekday-check.
  IF (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
        )[EXTRACT(DOW FROM p_session_date)::int + 1] <> v_class_day::text
     AND NOT EXISTS (
       SELECT 1 FROM lesson_sessions ls
        WHERE ls.class_id = p_class_id AND ls.session_date = p_session_date
     )
  THEN
    RAISE EXCEPTION
      '% runs on a %, and no extra lesson is scheduled for % — pick a day the class actually meets',
      v_class_title, v_class_day, sg_date_label(p_session_date, 'DD Mon YYYY');
  END IF;

  -- ── Floor: never into an already-billed month ────────────────────────────
  -- A booking below the attendance window can neither be marked nor bill — it
  -- would be silently lost. Future dates are allowed, no ceiling: the picker's
  -- window is an affordance, this is the guard.
  IF p_session_date < markable_floor(v_tenant) THEN
    RAISE EXCEPTION
      'A make-up cannot be booked before % — that month has been billed.',
      sg_date_label(markable_floor(v_tenant), 'DD Mon YYYY');
  END IF;

  -- ── Duplicate live booking: a plain sentence, not a constraint error ─────
  IF EXISTS (
    SELECT 1 FROM makeup_bookings mb
     WHERE mb.student_id = p_student_id
       AND mb.class_id = p_class_id
       AND mb.session_date = p_session_date
       AND mb.cancelled_at IS NULL
  ) THEN
    RAISE EXCEPTION 'that child is already booked into that lesson';
  END IF;

  -- ── Serialise against a concurrent RETIRE and the last seat (§7.198, §7.200) ─
  -- Lock the class row FIRST, UNCONDITIONALLY. §7.198 locked only a CAPPED class
  -- (the last-seat race is booking-vs-booking); §7.200 is booking-vs-RETIRE and
  -- exists on an UNCAPPED class too — makeup_bookings.class_id's FK takes only
  -- FOR KEY SHARE, which does not serialise against deactivate_class()'s non-key
  -- is_active UPDATE. The "unlimited classes never lock" optimisation is
  -- deliberately traded here for correctness.
  PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;

  -- Re-read is_active UNDER the lock. The check at the top read it WITHOUT a
  -- lock; a deactivate_class() that committed in the gap would otherwise leave
  -- this guest in a now-retired class — an unmarkable booking that blocks the
  -- month with no override, breaking the "a retired class holds zero live
  -- guests" invariant. (The reverse — a retire racing THIS booking — is caught
  -- by trg_class_retirement_guard re-running assert_class_retirable once this
  -- lock releases, §7.199.)
  IF NOT EXISTS (SELECT 1 FROM classes WHERE id = p_class_id AND is_active) THEN
    RAISE EXCEPTION '% is no longer running', v_class_title;
  END IF;

  -- ── A cancelled lesson takes no guests (20260821000700, plan RISK 3) ─────
  -- Read UNDER the lock: cancel_lesson() holds this same lock while it checks
  -- for guests and writes, so this either sees the cancellation or precedes
  -- it — and in the second case cancel_lesson() sees this guest and refuses.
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

  -- ── Capacity: a hard refusal for EVERYONE, admin included (Decision 1) ────
  -- Counts the lesson's expected set on p_session_date (enrolled-by-span +
  -- trial + make-up guests) against the effective maximum. LAST, so an
  -- already-booked child hears "already booked" above, not "full". Read UNDER
  -- the lock (§7.200) so a concurrent capacity DECREASE is seen — the stale-v_cap
  -- half §7.198 left by reading v_cap before the lock.
  v_cap := class_effective_capacity(p_class_id);
  IF v_cap IS NOT NULL
     AND class_expected_count(p_class_id, p_session_date) >= v_cap THEN
    RAISE EXCEPTION
      '% is full on % (% of %) — free a place or raise the class''s maximum first',
      v_class_title, sg_date_label(p_session_date, 'DD Mon YYYY'),
      class_expected_count(p_class_id, p_session_date), v_cap;
  END IF;

  INSERT INTO makeup_bookings
    (tenant_id, student_id, class_id, session_date, category_id, home_class_id, booked_by)
  VALUES
    (v_tenant, p_student_id, p_class_id, p_session_date, v_home_category, v_home_class, v_actor)
  RETURNING id INTO v_booking;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (
    v_actor, 'makeup_booked', 'Student', p_student_id,
    jsonb_build_object('class_id', p_class_id, 'session_date', p_session_date,
                       'category_id', v_home_category, 'home_class_id', v_home_class,
                       'booking_id', v_booking)
  );

  RETURN v_booking;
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

  -- NEW in 20260810000100. See the header.
  IF NOT v_host_active THEN
    RAISE EXCEPTION '% is no longer running', v_class_title;
  END IF;

  -- Admin only. Booking is an arrangement, not an observation.
  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may book a trial';
  END IF;

  -- The student must belong to this business.
  IF NOT EXISTS (
    SELECT 1 FROM students s
     WHERE s.id = p_student_id AND s.tenant_id = v_tenant
  ) THEN
    RAISE EXCEPTION 'that child belongs to another business';
  END IF;

  -- ── 0. Not into an already-billed month ─────────────────────────────────
  -- New in 20260806000200. See the header above this function: this is the one
  -- refusal in that migration that did not exist before it.
  IF p_session_date < markable_floor(v_tenant) THEN
    RAISE EXCEPTION
      'A trial cannot be booked before % — that month has been billed.',
      sg_date_label(markable_floor(v_tenant), 'DD Mon YYYY');
  END IF;

  -- ── 1. The date must be a day this class actually runs ──────────────────
  -- Otherwise the child is expected at a lesson that never happens: never on
  -- any roster, never marked, and blocking the billing month indefinitely with
  -- no visible cause.
  --
  -- EXTRACT(DOW) rather than to_char(…,'day'): to_char renders the weekday
  -- NAME through `lc_time`, so on a server with a non-English locale every
  -- comparison here would fail and NO trial could ever be booked. DOW is an
  -- integer and means the same thing everywhere. 0 = Sunday.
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

  -- ── 2. Not already a customer: an ACTIVE enrolment in ANY class ─────────
  -- A trial means "not in a class yet". A CLOSED enrolment does not block — a
  -- family that left and is considering coming back, possibly to a different
  -- class, is a real trial.
  IF EXISTS (
    SELECT 1 FROM student_class_enrolments e
     WHERE e.student_id = p_student_id AND e.is_active
  ) THEN
    RAISE EXCEPTION
      'that child is already enrolled in a class — trials are for children not yet in one';
  END IF;

  -- ── 3. Nor holding prepaid value ────────────────────────────────────────
  -- Checked across EVERY parent linked to the child: parent_students is
  -- many-to-many, so testing only the first would make this bypassable
  -- depending on which row came back first. Only packages that can cover THIS
  -- child count (single-child packages, 20261010000100): a sibling's one-child
  -- package is not this child's prepaid value.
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

  -- ── Serialise against a concurrent RETIRE and the last seat (§7.198, §7.200) ─
  -- Same rule as book_makeup, and same reasoning: lock the class row FIRST and
  -- UNCONDITIONALLY, then re-check is_active and the capacity UNDER the lock.
  -- The lock closes booking-vs-retire on an UNCAPPED class too, where
  -- trial_bookings.class_id's FK (FOR KEY SHARE) does not serialise against
  -- deactivate_class()'s non-key is_active UPDATE.
  PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;

  -- Re-read is_active under the lock: a deactivate_class() that committed since
  -- the top-of-function read would otherwise leave this trial guest in a retired
  -- class (§7.200). The reverse direction is caught by trg_class_retirement_guard
  -- (§7.199).
  IF NOT EXISTS (SELECT 1 FROM classes WHERE id = p_class_id AND is_active) THEN
    RAISE EXCEPTION '% is no longer running', v_class_title;
  END IF;

  -- ── A cancelled lesson takes no guests (20260821000700, plan RISK 3) ─────
  -- Under the lock, for the reason book_makeup gives.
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

  -- ── Capacity: a hard refusal for EVERYONE, admin included (Decision 1) ────
  -- The expected set on p_session_date against the effective maximum, AFTER
  -- every refusal above, read UNDER the lock (§7.200). (A duplicate live trial is
  -- still caught by trial_bookings_live_slot_uniq -> 23505; at capacity the count
  -- check may fire first and read "full" — a cosmetic edge, kept because
  -- book_trial has never carried its own duplicate sentence and trial_onboarding
  -- pins the index behaviour.)
  v_cap := class_effective_capacity(p_class_id);
  IF v_cap IS NOT NULL
     AND class_expected_count(p_class_id, p_session_date) >= v_cap THEN
    RAISE EXCEPTION
      '% is full on % (% of %) — free a place or raise the class''s maximum first',
      v_class_title, sg_date_label(p_session_date, 'DD Mon YYYY'),
      class_expected_count(p_class_id, p_session_date), v_cap;
  END IF;

  -- category_id is SNAPSHOTTED from the class. See the column comment on
  -- trial_bookings: classes.category_id is mutable and money depends on it.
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

CREATE OR REPLACE FUNCTION public.cancel_lesson(p_class_id uuid, p_date date, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor        UUID := auth.uid();
  v_tenant       UUID;
  v_title        TEXT;
  v_active       BOOLEAN;
  v_session      UUID;
  v_cancelled_at TIMESTAMPTZ;
  v_guests       TEXT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT c.tenant_id, c.title, c.is_active INTO v_tenant, v_title, v_active
    FROM classes c WHERE c.id = p_class_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  -- Admin only. Cancelling is an arrangement, not an observation — the same
  -- split book_trial, book_makeup and schedule_extra_lesson enforce.
  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may cancel a lesson';
  END IF;

  IF NOT v_active THEN
    RAISE EXCEPTION '% is no longer running — a retired class has no lessons to cancel', v_title;
  END IF;

  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION
      'a reason is required — it is what the parent and the coach will see in place of the lesson';
  END IF;

  -- ── RISK 2: advance means ADVANCE ─────────────────────────────────────────
  -- today_sg(), never a session-time-zone date (§7.7). A lesson that is today or in the past
  -- either ran (mark it) or did not (the coach records cancelled_rain /
  -- cancelled_coach, which satisfies the gate without billing — core.ts: "there
  -- is no case that needs a bypass"). This function is not that path.
  IF p_date <= today_sg() THEN
    RAISE EXCEPTION
      'Only a lesson that has not happened yet can be cancelled here. % is today or already past — if it did not run, record it as cancelled (rain / coach) on its attendance screen instead.',
      sg_date_label(p_date, 'DD Mon YYYY');
  END IF;

  -- ── RISK 3: serialise against a concurrent booking (§7.198, §7.200) ───────
  -- book_makeup / book_trial / schedule_extra_lesson take this same class-row
  -- lock before they write, so a guest booked "at the same instant" is either
  -- visible to the refusal below or refused by their own cancelled check.
  PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;

  -- Re-read is_active under the lock (a deactivate_class() that committed in
  -- the gap would otherwise leave a cancelled session on a retired class).
  IF NOT EXISTS (SELECT 1 FROM classes WHERE id = p_class_id AND is_active) THEN
    RAISE EXCEPTION '% is no longer running — a retired class has no lessons to cancel', v_title;
  END IF;

  SELECT ls.id, ls.cancelled_at INTO v_session, v_cancelled_at
    FROM lesson_sessions ls
   WHERE ls.class_id = p_class_id AND ls.session_date = p_date;

  -- Idempotent: cancelling a cancelled lesson is a no-op, not an error (two
  -- admins, a double-click, a retried request).
  IF v_cancelled_at IS NOT NULL THEN
    RETURN v_session;
  END IF;

  -- Nothing to cancel on a day the class does not meet — unless an admin
  -- already scheduled an extra lesson there (the session row proves it).
  IF v_session IS NULL THEN
    PERFORM assert_class_runs_on(p_class_id, p_date);
  END IF;

  -- ── RISK 2: a marked lesson RAN ───────────────────────────────────────────
  -- Unreachable for a future date through the product (assert_markable_date
  -- refuses marking ahead), but the engine must not have to trust that: the
  -- refusal is structural, so no marked reality is ever deleted by a cancel.
  IF v_session IS NOT NULL
     AND EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id = v_session) THEN
    RAISE EXCEPTION
      'Attendance has already been recorded for % on % — a lesson that was marked is a lesson that ran. Correct the marks instead.',
      v_title, sg_date_label(p_date, 'DD Mon YYYY');
  END IF;

  -- ── RISK 3: live guests are NAMED, never silently stranded ────────────────
  -- A make-up booking is a parent's credit for a missed lesson; voiding it
  -- underneath them is the exact loss this refusal exists to prevent.
  SELECT string_agg(b.label, ', ' ORDER BY b.label) INTO v_guests
    FROM (
      SELECT s.full_name || ' (trial)' AS label
        FROM trial_bookings tb JOIN students s ON s.id = tb.student_id
       WHERE tb.class_id = p_class_id AND tb.session_date = p_date AND tb.cancelled_at IS NULL
      UNION ALL
      SELECT s.full_name || ' (make-up)'
        FROM makeup_bookings mb JOIN students s ON s.id = mb.student_id
       WHERE mb.class_id = p_class_id AND mb.session_date = p_date AND mb.cancelled_at IS NULL
    ) b;

  IF v_guests IS NOT NULL THEN
    RAISE EXCEPTION
      '% on % still has guests booked: %. Move or cancel those bookings first — cancelling the lesson would silently strand them.',
      v_title, sg_date_label(p_date, 'DD Mon YYYY'), v_guests;
  END IF;

  -- ── Write ─────────────────────────────────────────────────────────────────
  -- The row is created if the lesson was never touched (rows are lazy, PRD §7.5)
  -- and flagged in place if it was (an extra lesson, or a session a substitute
  -- was assigned to). trg_fill_session_times fills the times on insert.
  IF v_session IS NULL THEN
    INSERT INTO lesson_sessions
      (class_id, session_date, status, cancelled_at, cancelled_by, cancellation_reason)
    VALUES
      (p_class_id, p_date, 'cancelled', now(), v_actor, btrim(p_reason))
    RETURNING id INTO v_session;
  ELSE
    UPDATE lesson_sessions
       SET status = 'cancelled', cancelled_at = now(),
           cancelled_by = v_actor, cancellation_reason = btrim(p_reason)
     WHERE id = v_session;
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (
    v_actor, 'lesson_cancelled', 'lesson_session', v_session,
    jsonb_build_object(
      'class_id', p_class_id,
      'class_title', v_title,
      'session_date', p_date,
      'reason', btrim(p_reason)
    )
  );

  RETURN v_session;
END;
$function$;

CREATE OR REPLACE FUNCTION public.claim_credit_note_email(p_credit_note_id uuid, p_manual boolean DEFAULT false)
 RETURNS TABLE(claimed_at timestamp with time zone, prior_state text, issued_at timestamp with time zone)
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_state  TEXT;
  v_issued TIMESTAMPTZ;
BEGIN
  SELECT email_delivery_state(c.email_sent_at, c.email_claimed_at), c.issued_at
    INTO v_state, v_issued
    FROM credit_notes c WHERE c.id = p_credit_note_id
    FOR UPDATE;

  IF v_state IN ('UNSENT', 'RETRYABLE') OR (p_manual AND v_state = 'MAY_HAVE_SENT') THEN
    UPDATE credit_notes SET email_claimed_at = now() WHERE id = p_credit_note_id;
    claimed_at := now();
    prior_state := v_state;
    issued_at := v_issued;   -- versions the Idempotency-Key: credit-note/<id>/<issued_at epoch>
    RETURN NEXT;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.claim_invoice_paid(p_invoice_id uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid  UUID := auth.uid();
  v_row  invoices%ROWTYPE;
  v_when TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  -- The caller must BE the invoice's parent — not an admin, not a coach.
  -- A claim is the family speaking for itself.
  SELECT i.* INTO v_row
    FROM invoices i
    JOIN parents p ON p.id = i.parent_id
   WHERE i.id = p_invoice_id
     AND p.profile_id = v_uid
     FOR UPDATE OF i;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'invoice not found';
  END IF;

  -- Suspension gate (20260813000300). The already-sent public-invoice LINK
  -- stays payable forever (decision 8) — this closes only the app-side write.
  IF tenant_suspended(v_row.tenant_id) THEN
    RAISE EXCEPTION 'this business is currently suspended';
  END IF;

  -- Idempotent: claiming twice keeps the FIRST timestamp — when the parent
  -- first said "paid" is the fact the admin checks the bank against.
  IF v_row.paid_claimed_at IS NOT NULL THEN
    RETURN v_row.paid_claimed_at;
  END IF;

  IF v_row.status <> 'outstanding' THEN
    RAISE EXCEPTION 'invoice is not outstanding';
  END IF;

  UPDATE invoices
     SET paid_claimed_at = NOW()
   WHERE id = p_invoice_id
  RETURNING paid_claimed_at INTO v_when;

  RETURN v_when;
END;
$function$;

CREATE OR REPLACE FUNCTION public.confirm_invoice_paid(p_invoice_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
  v_row invoices%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_row FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invoice not found';
  END IF;

  -- Gate copied verbatim from the invoices_update policy — see header.
  IF NOT ((is_platform_admin() OR has_admin_area(v_row.tenant_id, 'billing', 'edit'))) THEN
    RAISE EXCEPTION 'not allowed to confirm this invoice';
  END IF;

  IF v_row.status = 'paid' THEN
    RAISE EXCEPTION 'invoice is already paid';
  END IF;

  UPDATE invoices
     SET status = 'paid',
         paid_at = NOW(),
         paid_marked_by = v_uid
   WHERE id = p_invoice_id;

  -- The half the admin panel used to skip: every confirmation leaves an
  -- audit row, whoever performed it.
  INSERT INTO payment_records (invoice_id, marked_by, notes)
  VALUES (p_invoice_id, v_uid, p_notes);

  RETURN NOW();
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_package_offer(p_parent_id uuid, p_product_id uuid, p_start_date date, p_student_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_product  package_products%ROWTYPE;
  v_offer_id uuid;
BEGIN
  SELECT * INTO v_product FROM package_products WHERE id = p_product_id;
  IF v_product.id IS NULL THEN
    RAISE EXCEPTION 'Unknown package product.' USING ERRCODE = 'no_data_found';
  END IF;

  IF NOT (is_platform_admin() OR has_admin_area(v_product.tenant_id, 'packages', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to offer a package for this business.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT v_product.is_active THEN
    RAISE EXCEPTION 'That package is no longer offered.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- The parent must belong to this product's business. Parents link to a tenant
  -- via parent_tenants (many-to-many), NOT profiles.tenant_id (that is NULL for
  -- a parent — it names a STAFF member's home tenant).
  IF NOT EXISTS (
    SELECT 1 FROM parent_tenants pt
    WHERE pt.parent_id = p_parent_id AND pt.tenant_id = v_product.tenant_id
  ) THEN
    RAISE EXCEPTION 'That family is not in this business.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- ⚠ RISK 12 — one open offer per AUDIENCE (the family, or one child: single-child
  -- packages, 20261010000100). A second (or a double-click) must not mint a second
  -- pay link; the first would then 404 after supersede.
  IF EXISTS (
    SELECT 1 FROM parent_packages
    WHERE tenant_id = v_product.tenant_id
      AND parent_id = p_parent_id
      AND student_id IS NOT DISTINCT FROM p_student_id
      AND status = 'pending'
      AND offered_by IS NOT NULL
      AND paid_claimed_at IS NULL
      AND superseded_by IS NULL
  ) THEN
    RAISE EXCEPTION 'An offer is already open for % — Decline it first.',
      COALESCE((SELECT s.full_name FROM students s WHERE s.id = p_student_id), 'this family')
      USING ERRCODE = 'unique_violation';
  END IF;

  -- The lifecycle trigger enforces product kind ↔ child (and D11).
  INSERT INTO parent_packages (tenant_id, parent_id, product_id, status,
                               start_date, offered_by, offered_at, student_id)
  VALUES (v_product.tenant_id, p_parent_id, p_product_id, 'pending',
          p_start_date, auth.uid(), now(), p_student_id)  -- clock: stamp
  RETURNING id INTO v_offer_id;

  RETURN v_offer_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.deactivate_admin(p_profile_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_target profiles%ROWTYPE;
BEGIN
  SELECT tenant_id INTO v_tenant FROM profiles WHERE id = auth.uid();
  -- 20260927000600: the Admins & roles area, not ownership (D9). The
  -- message is kept verbatim — the owner-only suites still pin it.
  IF NOT has_admin_area(v_tenant, 'admins', 'edit') THEN
    RAISE EXCEPTION 'only the business owner may manage admin accounts';
  END IF;

  SELECT * INTO v_target FROM profiles
   WHERE id = p_profile_id AND tenant_id = v_tenant AND role = 'tenant_admin';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not an admin of your business';
  END IF;

  -- §5.4: nobody but the owner may act on the owner — ADDED here; until now
  -- only the caller-must-be-owner rule protected them.
  IF p_profile_id = (SELECT owner_profile_id FROM tenants WHERE id = v_tenant)
     AND p_profile_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'the business owner cannot be changed by another admin'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_profile_id = auth.uid() THEN
    RAISE EXCEPTION 'the owner cannot be deactivated';
  END IF;

  IF v_target.admin_disabled_at IS NOT NULL THEN
    RETURN; -- idempotent: already deactivated, nothing to do, no audit row
  END IF;

  UPDATE profiles SET admin_disabled_at = NOW() WHERE id = p_profile_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (auth.uid(), 'admin_deactivated', 'Profile', p_profile_id,
          jsonb_build_object('tenant_id', v_tenant));
END;
$function$;

CREATE OR REPLACE FUNCTION public.deactivate_class(p_class_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor  UUID := auth.uid();
  v_tenant UUID;
  v_title  TEXT;
  v_active BOOLEAN;
  v_old    JSONB;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT c.tenant_id, c.title, c.is_active
    INTO v_tenant, v_title, v_active
    FROM classes c
   WHERE c.id = p_class_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'not permitted to deactivate this class';
  END IF;

  -- Idempotent. Re-deactivating must not move deactivated_at: that date is what
  -- the engine expects lessons up to, and rewriting it would silently widen the
  -- expectation window on a class already retired.
  IF NOT v_active THEN
    RETURN;
  END IF;

  -- The three refusals, now shared with the raw-UPDATE trigger (§7.199).
  -- Called here so the refusal lands before the audit snapshot below, keeping
  -- this function's order and error messages exactly as they were.
  PERFORM assert_class_retirable(p_class_id);

  SELECT to_jsonb(c) INTO v_old FROM classes c WHERE c.id = p_class_id;

  UPDATE classes
     SET is_active      = FALSE,
         deactivated_at = app_now(),
         updated_at     = NOW()
   WHERE id = p_class_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (v_actor, 'class_deactivated', 'Class', p_class_id, v_old,
          (SELECT to_jsonb(c) FROM classes c WHERE c.id = p_class_id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_role(p_role_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant  UUID := current_tenant_id();
  v_name    TEXT;
  v_holders INT;
BEGIN
  IF NOT is_tenant_owner(v_tenant) THEN
    RAISE EXCEPTION 'only the business owner may delete roles' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT name INTO v_name FROM tenant_roles WHERE id = p_role_id AND tenant_id = v_tenant FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such role in your business' USING ERRCODE = 'no_data_found';
  END IF;
  SELECT count(*) INTO v_holders FROM profiles WHERE admin_role_id = p_role_id;
  IF v_holders > 0 THEN
    RAISE EXCEPTION '"%" is held by % admin(s) — give them another role first', v_name, v_holders
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  -- Audit FIRST: audit_log derives its tenant from the role row.
  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, old_value, tenant_id)
  VALUES (auth.uid(), 'role_deleted', 'TenantRole', p_role_id, jsonb_build_object('name', v_name), v_tenant);
  DELETE FROM tenant_roles WHERE id = p_role_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_skill_progress_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_student_tenant UUID;
  v_skill_tenant   UUID;
  v_grade_tenant   UUID;
BEGIN
  SELECT tenant_id INTO v_student_tenant FROM students WHERE id = NEW.student_id;
  IF v_student_tenant IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'skill progress tenant must match the student''s business'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT l.tenant_id INTO v_skill_tenant
    FROM tenant_level_skills s
    JOIN tenant_levels l ON l.id = s.level_id
   WHERE s.id = NEW.skill_id;
  IF v_skill_tenant IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'that skill belongs to another business'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT tenant_id INTO v_grade_tenant FROM skill_grade_levels WHERE id = NEW.grade_level_id;
  IF v_grade_tenant IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'that grade level belongs to another business'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Server-authoritative audit stamp (auth.uid() reads the JWT, not the DEFINER
  -- role, so it is still the real caller here). NULL for backend/service writes.
  -- Stamp on every write EXCEPT a bare student_id repoint — see the header.
  IF NOT (TG_OP = 'UPDATE'
          AND NEW.student_id     IS DISTINCT FROM     OLD.student_id
          AND NEW.grade_level_id IS NOT DISTINCT FROM OLD.grade_level_id) THEN
    NEW.graded_by := auth.uid();
    NEW.graded_at := NOW();
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enrolment_start_at(p_tenant_id uuid, p_starts_on date)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_today DATE := today_sg();
  v_floor DATE := markable_floor(p_tenant_id);
BEGIN
  IF p_starts_on IS NULL OR p_starts_on = v_today THEN
    RETURN app_now();
  END IF;

  -- D6: a future start is a different feature.
  IF p_starts_on > v_today THEN
    RAISE EXCEPTION 'A class can''t start in the future — pick today or an earlier date.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- D3: earlier than the floor is unmarkable anyway.
  IF p_starts_on < v_floor THEN
    RAISE EXCEPTION 'The earliest start date allowed is %.', sg_date_label(v_floor, 'FMDD Mon YYYY')
      USING ERRCODE = 'check_violation';
  END IF;

  -- D10: 12:00 Singapore — the UTC date and the SGT date are the same day.
  RETURN (p_starts_on + TIME '12:00') AT TIME ZONE 'Asia/Singapore';
END;
$function$;

CREATE OR REPLACE FUNCTION public.merge_students(p_survivor_id uuid, p_duplicate_id uuid)
 RETURNS TABLE(moved_parent_links integer, moved_trial_bookings integer, moved_makeup_bookings integer, moved_settlements integer, moved_claims integer, moved_skill_progress integer, dropped_collisions integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor      UUID := auth.uid();
  v_surv       students%ROWTYPE;
  v_dup        students%ROWTYPE;
  v_surv_att   INT;
  v_dup_att    INT;
  v_unknown    TEXT;
  v_ps INT := 0; v_tb INT := 0; v_mb INT := 0; v_ss INT := 0; v_cl INT := 0;
  v_sp INT := 0;
  v_drop INT := 0; v_drop_ps INT := 0; v_drop_tb INT := 0; v_drop_mb INT := 0;
  v_drop_sp INT := 0;
  v_ps_before INT; v_tb_before INT; v_mb_before INT; v_ss_before INT; v_sp_before INT;
  v_ps_after  INT; v_tb_after  INT; v_mb_after  INT; v_ss_after  INT; v_sp_after  INT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF p_survivor_id = p_duplicate_id THEN
    RAISE EXCEPTION 'those are the same child';
  END IF;

  SELECT * INTO v_surv FROM students WHERE id = p_survivor_id;
  SELECT * INTO v_dup  FROM students WHERE id = p_duplicate_id;

  IF v_surv.id IS NULL OR v_dup.id IS NULL THEN
    RAISE EXCEPTION 'child not found';
  END IF;

  IF v_surv.tenant_id <> v_dup.tenant_id THEN
    RAISE EXCEPTION 'those two children belong to different businesses';
  END IF;

  -- Tenant derived from the ROWS, never from a parameter (§7.42).
  IF NOT has_admin_area(v_surv.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may merge two children';
  END IF;

  -- ⚠ RISK 4 — THE STRUCTURAL GUARD. DO NOT REMOVE OR "SIMPLIFY" THIS.
  --
  -- This function ends in a DELETE, so every CASCADING foreign key into
  -- students silently takes rows with it. The mitigation cannot be a list in
  -- a comment that someone remembers to update. It is this: ask the CATALOGUE
  -- what cascades, and REFUSE if anything has appeared that this function has
  -- not been taught to move. student_skill_progress (2026-08-28) is the newest
  -- table this guard caught — it failed the suite the moment the table landed.
  SELECT string_agg(conrelid::regclass::text, ', ')
    INTO v_unknown
    FROM pg_constraint
   WHERE confrelid = 'students'::regclass
     AND contype = 'f'
     AND confdeltype = 'c'
     AND conrelid::regclass::text NOT IN
         ('parent_students', 'student_settlements', 'trial_bookings',
          'student_claims', 'makeup_bookings', 'student_skill_progress');

  IF v_unknown IS NOT NULL THEN
    RAISE EXCEPTION
      'merge_students has not been taught to move %, which now CASCADES from students. Teach it before merging, or the merge will destroy those rows.',
      v_unknown;
  END IF;

  -- ── Direction. Asserted, never inferred silently. ───────────────────────
  SELECT count(*)::INT INTO v_surv_att FROM attendance WHERE student_id = p_survivor_id;
  SELECT count(*)::INT INTO v_dup_att  FROM attendance WHERE student_id = p_duplicate_id;

  IF v_surv_att > 0 AND v_dup_att > 0 THEN
    RAISE EXCEPTION
      'Both children have lessons recorded (% and %). Merging would move attendance off a real record — this one needs to be sorted out by hand.',
      v_surv_att, v_dup_att;
  END IF;

  -- The survivor must be the row with the history. If the caller has them the
  -- wrong way round, REFUSE and say so rather than quietly swapping.
  IF v_dup_att > 0 THEN
    RAISE EXCEPTION
      'The child you marked as the duplicate is the one with % lessons recorded. Swap them: the record with the history must be the one that survives.',
      v_dup_att;
  END IF;

  IF EXISTS (SELECT 1 FROM invoice_items WHERE student_id = p_duplicate_id)
     OR EXISTS (SELECT 1 FROM credit_notes WHERE student_id = p_duplicate_id) THEN
    RAISE EXCEPTION
      'The duplicate record already appears on an invoice or credit note, so it cannot be deleted. Sort this one out by hand.';
  END IF;

  -- Counted before anything moves, so the invariant at the end is honest.
  SELECT count(*)::INT INTO v_ps_before FROM parent_students;
  SELECT count(*)::INT INTO v_tb_before FROM trial_bookings;
  SELECT count(*)::INT INTO v_mb_before FROM makeup_bookings;
  SELECT count(*)::INT INTO v_ss_before FROM student_settlements;
  SELECT count(*)::INT INTO v_sp_before FROM student_skill_progress;

  -- ── 1. The duplicate's better fields, ONLY where the survivor has none ──
  BEGIN
    UPDATE students
       SET date_of_birth = COALESCE(date_of_birth, v_dup.date_of_birth),
           gender        = COALESCE(gender,        v_dup.gender),
           notes         = COALESCE(notes,         v_dup.notes),
           level_id      = COALESCE(level_id,      v_dup.level_id),
           provisional_contact_name  = COALESCE(provisional_contact_name,  v_dup.provisional_contact_name),
           provisional_contact_phone = COALESCE(provisional_contact_phone, v_dup.provisional_contact_phone),
           provisional_contact_email = COALESCE(provisional_contact_email, v_dup.provisional_contact_email)
     WHERE id = p_survivor_id;
  EXCEPTION WHEN unique_violation THEN
    -- Filling the DOB can collide with a THIRD row of the same name and date.
    -- The merge is still correct; only the enrichment is impossible.
    NULL;
  END;

  -- ── 2. Parent links ─────────────────────────────────────────────────────
  WITH moved AS (
    UPDATE parent_students ps
       SET student_id = p_survivor_id
     WHERE ps.student_id = p_duplicate_id
       AND NOT EXISTS (
         SELECT 1 FROM parent_students x
          WHERE x.student_id = p_survivor_id AND x.parent_id = ps.parent_id
       )
    RETURNING 1
  ) SELECT count(*)::INT INTO v_ps FROM moved;

  WITH dropped AS (
    DELETE FROM parent_students WHERE student_id = p_duplicate_id RETURNING 1
  ) SELECT count(*)::INT INTO v_drop_ps FROM dropped;

  -- ── 2b. One-child packages (20261010000100) ─────────────────────────────
  -- parent_packages.student_id is ON DELETE RESTRICT, so the final DELETE would
  -- abort. The package follows its child; the survivor is linked to the parent by
  -- step 2, which the lifecycle trigger re-checks. Not a cascade, so not in the
  -- allowlist above, and not a RETURNS column (that would break the caller).
  UPDATE parent_packages SET student_id = p_survivor_id WHERE student_id = p_duplicate_id;

  -- ── 3. Trial bookings ───────────────────────────────────────────────────
  WITH moved AS (
    UPDATE trial_bookings tb
       SET student_id = p_survivor_id
     WHERE tb.student_id = p_duplicate_id
       AND (
         tb.cancelled_at IS NOT NULL
         OR NOT EXISTS (
           SELECT 1 FROM trial_bookings x
            WHERE x.student_id = p_survivor_id
              AND x.class_id = tb.class_id
              AND x.session_date = tb.session_date
              AND x.cancelled_at IS NULL
         )
       )
    RETURNING 1
  ) SELECT count(*)::INT INTO v_tb FROM moved;

  WITH dropped AS (
    DELETE FROM trial_bookings WHERE student_id = p_duplicate_id RETURNING 1
  ) SELECT count(*)::INT INTO v_drop_tb FROM dropped;

  -- ── 3b. Make-up bookings — same live-slot rule as trials ────────────────
  WITH moved AS (
    UPDATE makeup_bookings mb
       SET student_id = p_survivor_id
     WHERE mb.student_id = p_duplicate_id
       AND (
         mb.cancelled_at IS NOT NULL
         OR NOT EXISTS (
           SELECT 1 FROM makeup_bookings x
            WHERE x.student_id = p_survivor_id
              AND x.class_id = mb.class_id
              AND x.session_date = mb.session_date
              AND x.cancelled_at IS NULL
         )
       )
    RETURNING 1
  ) SELECT count(*)::INT INTO v_mb FROM moved;

  WITH dropped AS (
    DELETE FROM makeup_bookings WHERE student_id = p_duplicate_id RETURNING 1
  ) SELECT count(*)::INT INTO v_drop_mb FROM dropped;

  -- ── 3c. Skill progress — collision key is UNIQUE (student_id, skill_id) ──
  -- A graded skill moves to the survivor unless the survivor already holds a
  -- grade on that skill; the survivor holds the history, so its grade wins and
  -- the duplicate's colliding row is dropped. The student_id repoint fires
  -- enforce_skill_progress_tenant (validation only — the grade is unchanged, so
  -- graded_by/graded_at are preserved, not re-stamped to the merging admin).
  WITH moved AS (
    UPDATE student_skill_progress sp
       SET student_id = p_survivor_id
     WHERE sp.student_id = p_duplicate_id
       AND NOT EXISTS (
         SELECT 1 FROM student_skill_progress x
          WHERE x.student_id = p_survivor_id AND x.skill_id = sp.skill_id
       )
    RETURNING 1
  ) SELECT count(*)::INT INTO v_sp FROM moved;

  WITH dropped AS (
    DELETE FROM student_skill_progress WHERE student_id = p_duplicate_id RETURNING 1
  ) SELECT count(*)::INT INTO v_drop_sp FROM dropped;

  v_drop := v_drop_ps + v_drop_tb + v_drop_mb + v_drop_sp;

  -- ── 4. Settlements — no unique constraint, so all of them move ──────────
  WITH moved AS (
    UPDATE student_settlements SET student_id = p_survivor_id
     WHERE student_id = p_duplicate_id
    RETURNING 1
  ) SELECT count(*)::INT INTO v_ss FROM moved;

  -- ── 5. Claims ───────────────────────────────────────────────────────────
  UPDATE student_claims sc
     SET status = 'declined', decided_at = NOW()  -- clock: stamp
   WHERE sc.student_id = p_duplicate_id
     AND sc.status = 'pending'
     AND EXISTS (
       SELECT 1 FROM student_claims x
        WHERE x.student_id = p_survivor_id
          AND x.parent_id = sc.parent_id
          AND x.status = 'pending'
     );

  WITH moved AS (
    UPDATE student_claims SET student_id = p_survivor_id
     WHERE student_id = p_duplicate_id
    RETURNING 1
  ) SELECT count(*)::INT INTO v_cl FROM moved;

  -- ── 6. Enrolments. Safe to delete: the duplicate has no attendance. ─────
  DELETE FROM student_class_enrolments WHERE student_id = p_duplicate_id;

  -- ── 7. The record of what was destroyed, BEFORE destroying it ───────────
  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, old_value, new_value)
  VALUES (
    v_surv.tenant_id, v_actor, 'students_merged', 'Student', p_survivor_id,
    to_jsonb(v_dup),
    jsonb_build_object(
      'survivor_id', p_survivor_id, 'duplicate_id', p_duplicate_id,
      'moved_parent_links', v_ps, 'moved_trial_bookings', v_tb,
      'moved_makeup_bookings', v_mb,
      'moved_settlements', v_ss, 'moved_claims', v_cl,
      'moved_skill_progress', v_sp
    )
  );

  DELETE FROM students WHERE id = p_duplicate_id;

  -- ── 8. THE INVARIANT: a merge MOVES rows, it never destroys them. ───────
  SELECT count(*)::INT INTO v_ps_after FROM parent_students;
  SELECT count(*)::INT INTO v_tb_after FROM trial_bookings;
  SELECT count(*)::INT INTO v_mb_after FROM makeup_bookings;
  SELECT count(*)::INT INTO v_ss_after FROM student_settlements;
  SELECT count(*)::INT INTO v_sp_after FROM student_skill_progress;

  IF v_ss_after <> v_ss_before THEN
    RAISE EXCEPTION
      'merge lost % settlement row(s) — rolling back. A settlement is recorded revenue.',
      v_ss_before - v_ss_after;
  END IF;

  IF v_ps_after + v_tb_after + v_mb_after + v_sp_after
     > v_ps_before + v_tb_before + v_mb_before + v_sp_before THEN
    RAISE EXCEPTION 'merge invented rows — rolling back';
  END IF;

  IF (v_ps_before + v_tb_before + v_mb_before + v_sp_before)
     - (v_ps_after + v_tb_after + v_mb_after + v_sp_after) <> v_drop THEN
    RAISE EXCEPTION
      'merge lost % row(s) beyond the % deliberate collision drop(s) — rolling back',
      (v_ps_before + v_tb_before + v_mb_before + v_sp_before)
        - (v_ps_after + v_tb_after + v_mb_after + v_sp_after) - v_drop, v_drop;
  END IF;

  RETURN QUERY SELECT v_ps, v_tb, v_mb, v_ss, v_cl, v_sp, v_drop;
END;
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
-- Children whose covering set includes a started, unexpired package of their own.
own_kids AS (
  SELECT DISTINCT pp.student_id, pp.parent_id, pp.tenant_id
  FROM parent_packages pp
  WHERE pp.student_id IS NOT NULL
    AND pp.status = 'active'
    AND pp.start_date <= (SELECT d FROM today)
    AND pp.expires_on >= (SELECT d FROM today)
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
-- A family row: a SHARED package expired within 30 days and the family holds nothing live or pending of either
-- kind (D11 — a family that moved to one-child packages is not nudged back to shared).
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
             OR (o.status = 'active' AND o.expires_on >= (SELECT d FROM today)))
    )
  GROUP BY pp.parent_id, pp.tenant_id
),
-- A child row: the child's OWN package expired within 30 days and nothing usable by them is live or pending.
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
             OR (o.status = 'active' AND o.expires_on >= (SELECT d FROM today)))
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
-- Most recent non-cancelled package of the row's audience (the family's shared ones, or the child's own) — its
-- product AND category.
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
    CASE WHEN op.is_active THEN o.product_id END,   -- the active original
    cat.default_product_id,                          -- the original's category default
    t.default_package_product_id                     -- the all-classes default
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

CREATE OR REPLACE FUNCTION public.package_usage(p_package uuid)
 RETURNS TABLE(lesson_date date, student_id uuid, student_name text, class_title text, amount numeric, source text, applied_at timestamp with time zone, reversed_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_parent UUID;
BEGIN
  SELECT pp.tenant_id, pp.parent_id INTO v_tenant, v_parent FROM parent_packages pp WHERE pp.id = p_package;
  IF auth.uid() IS NULL OR v_tenant IS NULL
     -- COALESCE: for a non-parent current_parent_id() is NULL, the arm is NULL, and NOT (… OR NULL) is NULL —
     -- an IF on NULL does NOT raise. Caught by pgTAP 34–36 (a coach / another business / front desk read it).
     OR NOT COALESCE(is_platform_admin()
             OR has_admin_area(v_tenant, 'packages', 'view')
             OR (v_parent = current_parent_id() AND NOT tenant_suspended(v_tenant)), false) THEN
    RAISE EXCEPTION 'not authorised to read this package' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT pa.lesson_date, pa.student_id, s.full_name, c.title, pa.amount, 'marking'::TEXT,
         pa.applied_at, pa.reversed_at
    FROM package_applications pa
    JOIN lesson_sessions ls ON ls.id = pa.lesson_session_id
    JOIN classes c          ON c.id = ls.class_id
    JOIN students s         ON s.id = pa.student_id
   WHERE pa.parent_package_id = p_package
  UNION ALL
  SELECT ii.session_date, ii.student_id, ii.student_name, ii.class_title, pa.amount, 'invoice'::TEXT,
         pa.applied_at, pa.reversed_at
    FROM package_applications pa
    JOIN invoice_items ii ON ii.id = pa.invoice_item_id
   WHERE pa.parent_package_id = p_package
  ORDER BY 1 DESC, 3, 7 DESC;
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

  -- RISK 10: lock the row BEFORE the draw check. package_draw_for locks its candidates FOR UPDATE before it
  -- inserts a draw, so a concurrent marking and this reassignment serialise.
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
  -- D4: "ever drawn", reversed draws included — a reversal restores the balance, so the balance cannot tell.
  IF EXISTS (SELECT 1 FROM package_applications pa WHERE pa.parent_package_id = p_package) THEN
    RAISE EXCEPTION 'A lesson has already drawn from this package — refund it instead.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_student = v_pkg.student_id THEN
    RAISE EXCEPTION 'The package is already for that child.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM assert_package_child(v_pkg.tenant_id, v_pkg.parent_id, p_student);

  UPDATE parent_packages SET student_id = p_student WHERE id = p_package;

  -- Recompute extensions so none earned by the old child survive, and the new child's are earned. Only an active
  -- package can hold one (holiday_covering_package reads active rows); the window is the nominal one it uses.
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
    PERFORM apply_holiday_reconcile(v_dates);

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

  -- The tenant comes from the PRODUCT, never from a caller argument.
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

  -- expires_on is the LAST covered day (coverage is <= expires_on), so it may be today but not before.
  v_end := package_effective_end(p_original_start, v_product.validity_weeks, 0, 0, 0);
  IF v_end < app_today() THEN
    RAISE EXCEPTION 'That package expired on % — it can''t be brought in.', sg_date_label(v_end, 'FMDD Mon YYYY')
      USING ERRCODE = 'check_violation';
  END IF;

  -- The lifecycle trigger owns start_date / expires_on / the balance / the price, and enforces kind <-> child.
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

  -- A family that joined with a friend's REF- code is an existing customer once its old package is brought in, not a
  -- referral (CARRIED_OVER_REFERRAL_BLOCK_PLAN §1). Refuse while that referral is still pending; the exit is
  -- void_referral() (Referrals page → Void referral). ⚠ THIS MUST STAY THE LAST CHECK — after the INSERT, so every
  -- other refusal (expired, lesson count, which child, already brought in) answers first: the exit is an irreversible
  -- void, and the admin must never be sent to do it for a bring-in that would fail anyway (plan RISK 1). Raising here
  -- rolls back the INSERT and everything its triggers did (all in-database; the PKG counter is a row, not a sequence).
  -- Only the REFEREE side: a family that referred others can still be brought in.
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

CREATE OR REPLACE FUNCTION public.record_package_refund(p_package uuid, p_amount numeric, p_refunded_on date, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_pp        parent_packages%ROWTYPE;
  v_paid_on   DATE;
  v_id        UUID;
  v_note      TEXT := NULLIF(btrim(p_note), '');
BEGIN
  -- Lock the package first: a double-click or two admins collapse to one refund.
  SELECT * INTO v_pp FROM parent_packages WHERE id = p_package FOR UPDATE;
  IF v_pp.id IS NULL THEN
    RAISE EXCEPTION 'That package could not be found.';
  END IF;

  IF NOT (is_platform_admin() OR has_admin_area(v_pp.tenant_id, 'packages'::admin_area, 'edit'::admin_level)) THEN
    RAISE EXCEPTION 'Your role cannot record refunds for this business.';
  END IF;

  IF v_pp.status <> 'cancelled' OR v_pp.confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Only a cancelled package that was paid for can be refunded.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Enter a refund amount above S$0.';
  END IF;
  IF p_amount <> round(p_amount, 2) THEN
    RAISE EXCEPTION 'A refund amount can have at most two decimal places.';
  END IF;
  -- A carried-over package was paid for before SwimSync (amount_payable 0): its cap is the value left NOW (D3/Q1).
  IF v_pp.carried_over_start IS NOT NULL THEN
    IF p_amount > v_pp.value_remaining THEN
      RAISE EXCEPTION 'A refund cannot be more than the value left on the package (S$%).', to_char(v_pp.value_remaining, 'FM999999990.00');
    END IF;
  ELSIF p_amount > v_pp.amount_payable THEN
    RAISE EXCEPTION 'A refund cannot be more than the family paid (S$%).', to_char(v_pp.amount_payable, 'FM999999990.00');
  END IF;

  -- Dates in SGT (§7.7/§7.227): today_sg(), and the confirmation instant read in Asia/Singapore.
  v_paid_on := (v_pp.confirmed_at AT TIME ZONE 'Asia/Singapore')::date;
  IF p_refunded_on IS NULL THEN
    RAISE EXCEPTION 'Choose the date the refund was paid.';
  END IF;
  IF p_refunded_on > today_sg() THEN
    RAISE EXCEPTION 'A refund cannot be dated in the future.';
  END IF;
  IF p_refunded_on < v_paid_on THEN
    RAISE EXCEPTION 'A refund cannot be dated before the package was paid (%).', sg_date_label(v_paid_on, 'FMDD Mon YYYY');
  END IF;
  IF EXISTS (SELECT 1 FROM billing_periods bp
              WHERE bp.tenant_id = v_pp.tenant_id
                AND bp.billing_month = to_char(p_refunded_on, 'YYYY-MM')) THEN
    RAISE EXCEPTION 'That month is closed — refunds can only be dated in an open month.';
  END IF;

  IF EXISTS (SELECT 1 FROM package_refunds pr WHERE pr.parent_package_id = v_pp.id AND pr.reversed_at IS NULL) THEN
    RAISE EXCEPTION 'This package already has a refund recorded. Reverse it first to record a different one.';
  END IF;

  INSERT INTO package_refunds (tenant_id, parent_package_id, amount, refunded_on, note, recorded_by)
  VALUES (v_pp.tenant_id, v_pp.id, p_amount, p_refunded_on, v_note, auth.uid())
  RETURNING id INTO v_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (auth.uid(), 'package_refund', 'parent_package', v_pp.id,
          jsonb_build_object('refund_id', v_id, 'amount', p_amount, 'refunded_on', p_refunded_on, 'note', v_note));

  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.remove_admin_role(p_profile_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_target profiles%ROWTYPE;
BEGIN
  SELECT tenant_id INTO v_tenant FROM profiles WHERE id = auth.uid();
  -- 20260927000600: the Admins & roles area, not ownership (D9). The
  -- message is kept verbatim — the owner-only suites still pin it.
  IF NOT has_admin_area(v_tenant, 'admins', 'edit') THEN
    RAISE EXCEPTION 'only the business owner may manage admin accounts';
  END IF;

  SELECT * INTO v_target FROM profiles
   WHERE id = p_profile_id AND tenant_id = v_tenant AND role = 'tenant_admin';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not an admin of your business';
  END IF;

  -- §5.4: nobody but the owner may act on the owner — ADDED here; until now
  -- only the caller-must-be-owner rule protected them.
  IF p_profile_id = (SELECT owner_profile_id FROM tenants WHERE id = v_tenant)
     AND p_profile_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'the business owner cannot be changed by another admin'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_profile_id = auth.uid() THEN
    RAISE EXCEPTION 'the owner cannot remove their own admin role';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM coaches WHERE profile_id = p_profile_id) THEN
    RAISE EXCEPTION
      'this admin is not a coach — a pure admin account is deleted, not demoted';
  END IF;

  UPDATE profiles SET role = 'coach', admin_disabled_at = NULL
   WHERE id = p_profile_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (auth.uid(), 'admin_role_removed', 'Profile', p_profile_id,
          jsonb_build_object('tenant_id', v_tenant));
END;
$function$;

CREATE OR REPLACE FUNCTION public.restore_lesson(p_class_id uuid, p_date date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor        UUID := auth.uid();
  v_tenant       UUID;
  v_title        TEXT;
  v_active       BOOLEAN;
  v_session      UUID;
  v_cancelled_at TIMESTAMPTZ;
  v_floor        DATE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT c.tenant_id, c.title, c.is_active INTO v_tenant, v_title, v_active
    FROM classes c WHERE c.id = p_class_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may restore a lesson';
  END IF;

  -- Same lock as cancel_lesson and the booking RPCs, so a restore and a cancel
  -- of the same lesson serialise rather than interleave.
  PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;

  -- Mirrors cancel_lesson's refusal (re-read under the lock): a lesson restored
  -- into a RETIRED class is a lesson no screen renders (§7.109) — it would be
  -- expected, unmarkable, and block the month. Reactivate the class first.
  IF NOT EXISTS (SELECT 1 FROM classes WHERE id = p_class_id AND is_active) THEN
    RAISE EXCEPTION '% is no longer running — restore the class before one of its lessons', v_title;
  END IF;

  SELECT ls.id, ls.cancelled_at INTO v_session, v_cancelled_at
    FROM lesson_sessions ls
   WHERE ls.class_id = p_class_id AND ls.session_date = p_date;

  IF v_session IS NULL OR v_cancelled_at IS NULL THEN
    RAISE EXCEPTION 'there is no cancelled lesson for % on % to restore',
      v_title, sg_date_label(p_date, 'DD Mon YYYY');
  END IF;

  -- ── RISK 2: never restore INTO a sealed month (§11.6) ─────────────────────
  -- The marking floor does NOT cover this: markable_floor() is LEAST(calendar,
  -- month-after-latest-seal), so a sealed month inside the calendar window is
  -- still markable (that is §8.48's reported-and-settled path, deliberate). A
  -- lesson restored there would be an expected lesson the invoice run can never
  -- pick up again, so it is refused outright.
  IF EXISTS (
    SELECT 1 FROM billing_periods bp
     WHERE bp.tenant_id = v_tenant
       AND bp.billing_month = to_char(p_date, 'YYYY-MM')
  ) THEN
    RAISE EXCEPTION
      '% has already been billed — a lesson restored into a billed month could never be invoiced. Leave it cancelled.',
      sg_date_label(p_date, 'Mon YYYY');
  END IF;

  -- ── …nor below the marking floor ──────────────────────────────────────────
  -- Below the floor nobody can record attendance (assert_markable_date), so a
  -- restored lesson there is expected, unmarkable, and blocks its month with no
  -- override and no screen able to clear it (§7.109's shape).
  v_floor := markable_floor(v_tenant);
  IF p_date < v_floor THEN
    RAISE EXCEPTION
      'That lesson (%) cannot be restored — attendance can only be recorded back to %, so it could never be marked or billed.',
      sg_date_label(p_date, 'DD Mon YYYY'), sg_date_label(v_floor, 'DD Mon YYYY');
  END IF;

  -- The row stays (its history is the audit trail; the engine and every screen
  -- treat a bare session row as an ordinary lesson). Only the flag is cleared.
  UPDATE lesson_sessions
     SET status = 'scheduled', cancelled_at = NULL,
         cancelled_by = NULL, cancellation_reason = NULL
   WHERE id = v_session;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (
    v_actor, 'lesson_restored', 'lesson_session', v_session,
    jsonb_build_object('class_id', p_class_id, 'class_title', v_title, 'session_date', p_date)
  );

  RETURN v_session;
END;
$function$;

CREATE OR REPLACE FUNCTION public.schedule_extra_lesson(p_class_id uuid, p_date date, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor   UUID := auth.uid();
  v_tenant  UUID;
  v_session UUID;
  v_title   TEXT;
  v_active  BOOLEAN;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  -- The tenant is DERIVED FROM THE CLASS and is not a parameter. A SECURITY
  -- DEFINER writer is exempt from pin_student_tenant() and from every
  -- current_user-seam trigger (§7.42), so a tenant it merely accepted would be
  -- checked by nothing downstream.
  SELECT c.tenant_id, c.title, c.is_active INTO v_tenant, v_title, v_active
    FROM classes c WHERE c.id = p_class_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  -- NEW in 20260810000100. See the header.
  IF NOT v_active THEN
    RAISE EXCEPTION '% is no longer running', v_title;
  END IF;

  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may schedule an extra lesson';
  END IF;

  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION
      'a reason is required — it is what tells the coach why this lesson exists';
  END IF;

  -- The weekday rule is waived here (that is the whole point) and FUTURE dates
  -- are allowed: a makeup lesson is arranged ahead, like a trial booking, and
  -- appears on the coach's roster so they can mark it on the day. The FLOOR
  -- still applies — below markable_floor() nobody may record attendance, so the
  -- lesson would be created already unmarkable, and after the engine change of
  -- 2026-08-10 an unmarkable lesson is one that BLOCKS.
  IF p_date < markable_floor(v_tenant) THEN
    RAISE EXCEPTION
      'An extra lesson cannot be added before % — attendance can no longer be recorded that far back.',
      sg_date_label(markable_floor(v_tenant), 'DD Mon YYYY');
  END IF;

  -- ── A cancelled lesson is restored, not scheduled over (20260821000700) ───
  PERFORM 1 FROM classes WHERE id = p_class_id FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM lesson_sessions ls
     WHERE ls.class_id = p_class_id
       AND ls.session_date = p_date
       AND ls.cancelled_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION
      '% on % was cancelled — restore that lesson instead of scheduling over it',
      v_title, sg_date_label(p_date, 'DD Mon YYYY');
  END IF;

  INSERT INTO lesson_sessions (class_id, session_date, off_schedule_reason)
  VALUES (p_class_id, p_date, btrim(p_reason))
  ON CONFLICT (class_id, session_date) DO NOTHING
  RETURNING id INTO v_session;

  -- DO NOTHING returns no row, so a second identical call must resolve the
  -- existing session rather than returning NULL and reading as a failure.
  IF v_session IS NULL THEN
    SELECT id INTO v_session
      FROM lesson_sessions
     WHERE class_id = p_class_id AND session_date = p_date;
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (
    v_actor, 'extra_lesson_scheduled', 'lesson_session', v_session,
    jsonb_build_object(
      'class_id', p_class_id,
      'class_title', v_title,
      'session_date', p_date,
      'reason', btrim(p_reason)
    )
  );

  RETURN v_session;
END $function$;

CREATE OR REPLACE FUNCTION public.student_package_coverage()
 RETURNS TABLE(student_id uuid, parent_id uuid, tenant_id uuid, coverage text, lessons_remaining integer, package_id uuid, package_name text, expires_on date, low boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
WITH live AS (
  SELECT lv.parent_package_id, lv.parent_id, lv.tenant_id, lv.category_id,
         lv.live_lessons_remaining, lv.expires_on, lv.name,
         pp.student_id AS own_student
  FROM package_live_balances() lv
  JOIN parent_packages pp ON pp.id = lv.parent_package_id
  WHERE lv.expires_on >= (app_now() AT TIME ZONE 'Asia/Singapore')::date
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
-- ⚠ RISK 2 — "low" is a verdict over the packages THIS CHILD can draw from (shared, or their own); for a
-- shared-only family that is the old family verdict. A child with an open pending row or a future-start active
-- package usable by them is NOT low (those are not in `live`, so without this exclusion they would flag as low
-- forever).
kid AS (
  SELECT l.student_id, l.parent_id, l.tenant_id,
         sum(lv.live_lessons_remaining)::integer AS kid_left,
         max(lv.expires_on)                      AS kid_max_expiry
  FROM links l
  JOIN live lv ON lv.parent_id = l.parent_id AND lv.tenant_id = l.tenant_id
              AND (lv.own_student IS NULL OR lv.own_student = l.student_id)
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
       OR k.kid_max_expiry - (app_now() AT TIME ZONE 'Asia/Singapore')::date
            <= t.package_expiry_warning_days)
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
-- The covering package to SHOW per student: earliest-expiring covering package
-- that still has live lessons (fallback: earliest covering). Covering = the
-- package is usable by the child (shared, or their own) AND is all-classes or
-- its category is one of the student's.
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

CREATE OR REPLACE FUNCTION public.suggest_package_start(p_parent_id uuid, p_product_id uuid, p_student_id uuid DEFAULT NULL::uuid)
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH today AS (
    SELECT (app_now() AT TIME ZONE 'Asia/Singapore')::date AS d
  ),
  prod AS (
    SELECT tenant_id, category_id FROM package_products WHERE id = p_product_id
  ),
  -- The parent's active packages that would OVERLAP the new one's coverage
  -- (same category, or either side is all-classes), and that the new package's
  -- audience can draw from (shared, or this child's own).
  active_pkgs AS (
    SELECT pp.id, pp.category_id, pp.expires_on, pp.rate_per_lesson, pp.value_remaining
    FROM parent_packages pp
    JOIN prod ON pp.tenant_id = prod.tenant_id
    WHERE pp.parent_id = p_parent_id
      AND pp.status = 'active'
      AND (pp.student_id IS NULL OR pp.student_id = p_student_id)
      AND (prod.category_id IS NULL
           OR pp.category_id IS NULL
           OR pp.category_id = prod.category_id)
  ),
  -- Weekly draw rate PER package: how many of the covered kids' current
  -- active class enrolments this package would fund (one class = one lesson/wk;
  -- two kids, or a kid in two classes, both raise the rate — §8.43). A one-child
  -- sale counts that child only.
  weekly AS (
    SELECT ap.id,
           count(*) AS weekly_lessons
    FROM active_pkgs ap
    JOIN parent_students ps        ON ps.parent_id = p_parent_id
                                    AND (p_student_id IS NULL OR ps.student_id = p_student_id)
    JOIN student_class_enrolments e ON e.student_id = ps.student_id AND e.is_active
    JOIN classes c                  ON c.id = e.class_id
                                    AND c.is_active
                                    AND c.tenant_id = (SELECT tenant_id FROM prod)
                                    AND (ap.category_id IS NULL OR c.category_id = ap.category_id)
    GROUP BY ap.id
  ),
  done_dates AS (
    SELECT
      CASE
        WHEN COALESCE(w.weekly_lessons, 0) > 0 THEN
          LEAST(
            ap.expires_on,
            (SELECT d FROM today)
              + (ceil(floor(ap.value_remaining / ap.rate_per_lesson)::numeric
                      / w.weekly_lessons)::int * 7)
          )
        ELSE ap.expires_on
      END AS done_date
    FROM active_pkgs ap
    LEFT JOIN weekly w ON w.id = ap.id
  )
  SELECT COALESCE(
    (SELECT max(done_date) + 1 FROM done_dates),
    (SELECT d FROM today)
  );
$function$;

CREATE OR REPLACE FUNCTION public.unbilled_sealed_lessons(p_tenant uuid)
 RETURNS TABLE(student_id uuid, student_name text, billing_month text, lessons bigint, earliest_session_date date, latest_session_date date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (is_platform_admin() OR (is_platform_admin() OR has_admin_area(p_tenant, 'operations', 'view'))) THEN
    RAISE EXCEPTION 'not authorised to read this business''s billing reports';
  END IF;

  RETURN QUERY
  SELECT
    a.student_id,
    s.full_name,
    to_char(ls.session_date, 'YYYY-MM'),
    count(*),
    min(ls.session_date),
    max(ls.session_date)
  FROM attendance a
  JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
  JOIN classes c          ON c.id = ls.class_id
  JOIN students s         ON s.id = a.student_id
  WHERE c.tenant_id = p_tenant
    -- The engine's own billability rule (core.ts BILLABLE, PRD §5.4).
    AND a.status IN ('present', 'trial_paid')
    -- Only months this tenant has SEALED. An unsealed month is not orphaned:
    -- its lessons hold the month open and bill normally.
    AND EXISTS (
      SELECT 1 FROM billing_periods bp
       WHERE bp.tenant_id = p_tenant
         AND bp.billing_month = to_char(ls.session_date, 'YYYY-MM'))
    -- Never billed: no invoice line for THIS student on THIS lesson.
    AND NOT EXISTS (
      SELECT 1 FROM invoice_items ii
       WHERE ii.student_id = a.student_id
         AND ii.lesson_session_id = a.lesson_session_id)
    -- Wave 6: not paid by a package at marking.
    AND NOT EXISTS (
      SELECT 1 FROM package_applications pa
       WHERE pa.student_id = a.student_id
         AND pa.lesson_session_id = a.lesson_session_id
         AND pa.reversed_at IS NULL)
    -- Not already settled: same rule the engine applies to unclaimed
    -- attendance — a live settlement covers lessons ON OR BEFORE its date.
    AND NOT EXISTS (
      SELECT 1 FROM student_settlements ss
       WHERE ss.student_id = a.student_id
         AND ss.reversed_at IS NULL
         AND ss.settled_through >= ls.session_date)
  GROUP BY a.student_id, s.full_name, to_char(ls.session_date, 'YYYY-MM')
  ORDER BY to_char(ls.session_date, 'YYYY-MM'), s.full_name;
END;
$function$;

CREATE OR REPLACE FUNCTION public.void_credit_note(p_note_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor      UUID := auth.uid();
  v_tenant     UUID;
  v_parent     UUID;
  v_amount     NUMERIC(10, 2);
  v_status     TEXT;
  v_ref        TEXT;
  v_drawn      NUMERIC(10, 2) := 0;
  v_debited    NUMERIC(10, 2) := 0;   -- ⟨DEBIT⟩ paid draws recovered as debit
  v_undrawn    NUMERIC(10, 2);
  v_new_bal    NUMERIC(10, 2);
  v_app        RECORD;
  v_inv_status TEXT;                  -- ⟨DEBIT⟩ paid vs outstanding per draw
  v_reopened   JSONB := '[]'::jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'a reason is required to void a credit note';
  END IF;

  SELECT tenant_id, parent_id, amount, status, reference_number
    INTO v_tenant, v_parent, v_amount, v_status, v_ref
    FROM credit_notes WHERE id = p_note_id FOR UPDATE;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'credit note not found';
  END IF;

  IF NOT has_admin_area(v_tenant, 'billing', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may void a credit note';
  END IF;

  IF v_status = 'reversed' THEN
    RAISE EXCEPTION 'that credit note is already reversed';
  END IF;

  -- ── Unwind each un-recovered LIVE draw ─────────────────────────────────────
  -- ⟨DEBIT⟩ skip draws already recovered as a debit (debited_at) so a re-void of
  -- a re-activated note cannot charge the same draw twice.
  FOR v_app IN
    SELECT id, invoice_id, amount
      FROM credit_applications
     WHERE credit_note_id = p_note_id
       AND reversed_at IS NULL
       AND debited_at  IS NULL
     FOR UPDATE
  LOOP
    -- Lock the invoice to serialise against confirm_invoice_paid().
    SELECT status INTO v_inv_status
      FROM invoices WHERE id = v_app.invoice_id FOR UPDATE;

    IF v_inv_status = 'paid' THEN
      -- ⟨DEBIT⟩ Paid invoice is immutable: its discount STANDS (credit_applied and
      -- net_amount stay as history). Recover the drawn value as a debit on the
      -- account. Mark debited_at ONLY, never reversed_at — the draw is NOT undone,
      -- so credit_applied still reconciles with its non-reversed applications
      -- (RISK 6). The debited_at guard alone stops a re-void from double-charging.
      UPDATE credit_applications
         SET debited_at = NOW(), debited_by = v_actor
       WHERE id = v_app.id;
      v_debited := v_debited + v_app.amount;
    ELSE
      -- Outstanding invoice: reopen it (existing behaviour).
      UPDATE credit_applications
         SET reversed_at = NOW(), reversed_by = v_actor
       WHERE id = v_app.id;
      UPDATE invoices
         SET credit_applied  = credit_applied - v_app.amount,
             net_amount      = net_amount + v_app.amount,
             status          = 'outstanding',
             paid_at         = NULL,
             paid_marked_by  = NULL,
             paid_claimed_at = NULL
       WHERE id = v_app.invoice_id;
      v_reopened := v_reopened
        || jsonb_build_object('invoice_id', v_app.invoice_id, 'amount', v_app.amount);
    END IF;

    v_drawn := v_drawn + v_app.amount;
  END LOOP;

  v_undrawn := v_amount - v_drawn;

  UPDATE credit_notes
     SET status                = 'reversed',
         reversed_at           = NOW(),
         reversed_by           = v_actor,
         applied_to_invoice_id = NULL,
         applied_at            = NULL
   WHERE id = p_note_id;

  -- Pool: remove the undrawn remainder only (unchanged). The reopened draws
  -- return to the tenant as the invoices' increased net; the debited draws are
  -- recovered via debit_balance below — neither returns to the pool.
  IF v_undrawn <> 0 THEN
    UPDATE parent_tenant_balances
       SET credit_balance = credit_balance - v_undrawn, updated_at = NOW()
     WHERE parent_id = v_parent AND tenant_id = v_tenant;
  END IF;

  -- ⟨DEBIT⟩ post the paid-draw total as a debit the next invoice will collect.
  IF v_debited > 0 THEN
    INSERT INTO parent_tenant_balances (parent_id, tenant_id, debit_balance)
    VALUES (v_parent, v_tenant, v_debited)
    ON CONFLICT (parent_id, tenant_id) DO UPDATE
      SET debit_balance = parent_tenant_balances.debit_balance + EXCLUDED.debit_balance,
          updated_at = NOW();
  END IF;

  SELECT credit_balance INTO v_new_bal
    FROM parent_tenant_balances
   WHERE parent_id = v_parent AND tenant_id = v_tenant;
  IF COALESCE(v_new_bal, 0) < 0 THEN
    RAISE EXCEPTION
      'voiding % would drive the credit balance negative (to %)', v_ref, v_new_bal;
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, tenant_id, new_value)
  VALUES (
    v_actor, 'credit_note_voided', 'credit_note', p_note_id, v_tenant,
    jsonb_build_object(
      'reference', v_ref,
      'reason', btrim(p_reason),
      'amount', v_amount,
      'drawn_reversed', v_drawn,
      'debit_posted', v_debited,
      'undrawn_removed', v_undrawn,
      'invoices_reopened', v_reopened
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.void_referral(p_referral_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ref      referrals%ROWTYPE;
  v_reason   TEXT := coalesce(nullif(trim(p_reason), ''), 'Voided by admin');
  v_reward   UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_ref FROM referrals WHERE id = p_referral_id FOR UPDATE;
  IF v_ref.id IS NULL THEN
    RAISE EXCEPTION 'No such referral.' USING ERRCODE = 'no_data_found';
  END IF;

  IF NOT (is_platform_admin() OR has_admin_area(v_ref.tenant_id, 'packages', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to void this referral.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_ref.status <> 'pending' THEN
    RAISE EXCEPTION 'Only a pending referral can be voided.' USING ERRCODE = 'check_violation';
  END IF;

  -- The family's own first-package discount for THIS referral — by referral_id + kind, never by parent (plan RISK 4).
  -- Already 'void' (the Rewards page's Void) is skipped. ⚠ NO EXCEPTION BLOCK around this call (plan RISK 5): a
  -- refusal (the discount is on a package the family has marked paid) must abort the whole void.
  SELECT rr.id INTO v_reward FROM referral_rewards rr
   WHERE rr.referral_id = v_ref.id AND rr.kind = 'referee_first' AND rr.status IN ('available', 'reserved');
  IF v_reward IS NOT NULL THEN
    PERFORM void_referral_reward(v_reward, v_reason);
  END IF;

  UPDATE referrals SET status = 'void', void_reason = v_reason WHERE id = v_ref.id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  VALUES (auth.uid(), 'referral_voided', 'referral', v_ref.id,
          jsonb_build_object('status', 'pending'),
          jsonb_build_object('status', 'void', 'void_reason', v_reason, 'referee_reward_voided', v_reward IS NOT NULL));
END;
$function$;

CREATE OR REPLACE FUNCTION public.void_referral_reward(p_reward_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_reward referral_rewards%ROWTYPE;
  v_claimed timestamptz;
BEGIN
  SELECT * INTO v_reward FROM referral_rewards WHERE id = p_reward_id FOR UPDATE;
  IF v_reward.id IS NULL THEN
    RAISE EXCEPTION 'No such reward.' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT (is_platform_admin() OR has_admin_area(v_reward.tenant_id, 'packages', 'edit')) THEN
    RAISE EXCEPTION 'Not authorized to void this reward.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_reward.status NOT IN ('available', 'reserved') THEN
    RAISE EXCEPTION 'Only an unused reward can be voided.' USING ERRCODE = 'check_violation';
  END IF;

  IF v_reward.status = 'reserved' AND v_reward.reserved_package_id IS NOT NULL THEN
    SELECT paid_claimed_at INTO v_claimed FROM parent_packages
      WHERE id = v_reward.reserved_package_id;
    IF v_claimed IS NOT NULL THEN
      RAISE EXCEPTION 'This reward is on a package the family has already paid — it cannot be voided.'
        USING ERRCODE = 'check_violation';
    END IF;
    -- Unclaimed: restore the reserved package to full price.
    UPDATE parent_packages
       SET discount_amount = 0, amount_payable = total_value, referral_reward_id = NULL
     WHERE id = v_reward.reserved_package_id;
  END IF;

  UPDATE referral_rewards
     SET status = 'void', voided_by = auth.uid(), voided_at = now(), void_reason = p_reason
   WHERE id = p_reward_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.write_off_parent_balance(p_parent_id uuid, p_tenant_id uuid, p_reason text)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor   UUID := auth.uid();
  v_debit   NUMERIC(10, 2);
  v_stamped NUMERIC(10, 2);
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'a reason is required to write off a balance';
  END IF;

  IF NOT has_admin_area(p_tenant_id, 'billing', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may write off a balance';
  END IF;

  SELECT debit_balance INTO v_debit
    FROM parent_tenant_balances
   WHERE parent_id = p_parent_id AND tenant_id = p_tenant_id
   FOR UPDATE;

  -- CN-R3: refuse on absent row too, not only on 0.
  IF v_debit IS NULL OR v_debit = 0 THEN
    RAISE EXCEPTION 'this family has nothing to write off';
  END IF;

  WITH woff AS (
    UPDATE credit_applications ca
       SET written_off_at = NOW(), written_off_by = v_actor
      FROM credit_notes cn
     WHERE ca.credit_note_id = cn.id
       AND cn.parent_id      = p_parent_id
       AND cn.tenant_id      = p_tenant_id
       AND ca.debited_at     IS NOT NULL
       AND ca.folded_at      IS NULL
       AND ca.written_off_at IS NULL
    RETURNING ca.amount
  )
  SELECT COALESCE(SUM(amount), 0) INTO v_stamped FROM woff;

  IF v_stamped <> v_debit THEN
    RAISE EXCEPTION
      'write-off reconciliation failed: stamped % but debit_balance is % (invariant drift)',
      v_stamped, v_debit;
  END IF;

  UPDATE parent_tenant_balances
     SET debit_balance = 0, updated_at = NOW()
   WHERE parent_id = p_parent_id AND tenant_id = p_tenant_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, tenant_id, new_value)
  VALUES (
    v_actor, 'parent_debit_written_off', 'ParentTenant', p_parent_id, p_tenant_id,
    jsonb_build_object('reason', btrim(p_reason), 'amount', v_debit)
  );

  RETURN v_debit;
END;
$function$;
