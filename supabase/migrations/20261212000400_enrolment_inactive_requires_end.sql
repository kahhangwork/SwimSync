-- ════════════════════════════════════════════════════════════════════════════
-- AN INACTIVE ENROLMENT MUST RECORD WHEN IT ENDED.
--
-- docs/plans/WAVE11_CLOSED_SPAN_PROJECTION_PLAN.md, Unit M. Ships immediately
-- BEFORE the engine change (Wave 11 #13) that makes the billing engine's weekday
-- projection follow enrolment SPANS — closed ones included — instead of only
-- the enrolments active today.
--
-- ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
-- An enrolment is a span: enrolled_at .. unenrolled_at, Singapore dates,
-- inclusive. EVERY reader takes a NULL unenrolled_at as "still enrolled":
-- class_unmarked_lesson_pairs / tenant_unmarked_lesson_count (the Billing
-- months page), the shared studentsEnrolledOn() in attendanceCompleteness.ts
-- (engine, admin pre-flight, coach app), and the coach roster. None of them
-- reads is_active to decide who is expected on a date.
--
-- So a row with is_active = false AND unenrolled_at IS NULL is an OPEN span: it
-- expects the child at every lesson from enrolled_at onward, for ever. Until
-- Wave 11 #13 the engine hid it — it projected a class's weekday only when
-- someone was active TODAY — but once the projection follows spans, that row
-- blocks every billing month with an unmarked lesson for a child who is not
-- there, and the block has no override by design (§8a). The only "fix" would be
-- marking a departed child absent every week, for ever.
--
-- The plan forbids repairing that in one reader (treating inactive as closed):
-- the engine would then disagree with class_unmarked_lesson_pairs again, which
-- is §7.18's divergence and the very bug Wave 11 #13 closes. The shape has to
-- be made unwritable instead, at the DOOR.
--
-- ── WHAT WAS ALREADY TRUE, VERIFIED RATHER THAN ASSUMED (2026-12-12) ────────
-- * Production: 40 enrolments — (is_active false, end date set) 10,
--   (true, no end date) 30. ZERO rows of the forbidden shape.
-- * Every function that ends an enrolment writes BOTH fields together, read off
--   pg_proc (not the migration files, §7.40):
--     close_student_enrolment, set_students_active, reassign_student_tenant —
--     each `SET is_active = FALSE, unenrolled_at = app_now()`.
--   No app code writes is_active = false to an enrolment, and nothing
--   re-activates a row (a re-add inserts a new one).
-- * Every UI-driver and pgTAP fixture that writes an inactive enrolment also
--   writes unenrolled_at (grep, then check-fixture-roundtrip.sh loads them all).
--
-- IT ALSO CLOSES A REAL HOLE. `authenticated` holds UPDATE on this table and RLS
-- lets a tenant admin reach their own rows, so `UPDATE student_class_enrolments
-- SET is_active = false` over PostgREST wrote the forbidden shape (proven by
-- enrolment_end_date_check.test.sql before this migration). Only the screens
-- kept it out (§7.32); now the database does.
--
-- ── WHAT THIS DOES NOT DO ───────────────────────────────────────────────────
-- * The reverse direction (is_active = true WITH an end date) is not forbidden:
--   it is not an open span — the dates close it — and production has 0 such
--   rows. Forbidding it would widen the set of writes that can start failing.
-- * No back-fill. A guessed end date moves a child's span, and so what is
--   billable. A violator is a data decision for the user — hence the probe.
--
-- Twin of classes_inactive_requires_deactivated_at (20260810000100 §3), same
-- shape: probe, ADD … NOT VALID, VALIDATE, COMMENT.

-- ── 1. Probe — RAISE before touching the table ─────────────────────────────
DO $$
DECLARE
  v_bad INTEGER;
BEGIN
  SELECT count(*) INTO v_bad
    FROM public.student_class_enrolments
   WHERE is_active = false AND unenrolled_at IS NULL;

  IF v_bad > 0 THEN
    RAISE EXCEPTION
      '% enrolment(s) are inactive with no unenrolled_at. Each is an OPEN span to every reader. Do NOT back-fill a guessed date here — find each child''s real last day with the user, set it, then re-run.',
      v_bad;
  END IF;
END $$;

-- ── 2. The rule ─────────────────────────────────────────────────────────────
ALTER TABLE public.student_class_enrolments
  ADD CONSTRAINT student_class_enrolments_inactive_requires_unenrolled_at
  CHECK (is_active = true OR unenrolled_at IS NOT NULL) NOT VALID;

ALTER TABLE public.student_class_enrolments
  VALIDATE CONSTRAINT student_class_enrolments_inactive_requires_unenrolled_at;

COMMENT ON CONSTRAINT student_class_enrolments_inactive_requires_unenrolled_at
  ON public.student_class_enrolments IS
  'An ended enrolment must record WHEN it ended. Every reader of an enrolment span (class_unmarked_lesson_pairs, studentsEnrolledOn, the coach roster, the billing engine''s weekday projection) treats a NULL unenrolled_at as still enrolled, so an inactive row without one would expect the child at every lesson for ever and block every billing month. 20261212000400.';
