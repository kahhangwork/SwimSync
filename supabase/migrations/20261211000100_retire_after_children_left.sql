-- ============================================================
-- A class can retire once every child has ALREADY left.
-- Plan: docs/plans/RETIRE_AFTER_CHILDREN_LEFT_PLAN.md (BACKLOG Wave 10 item 10).
--
-- Refusal 1 of assert_class_retirable() counted every enrolment whose leave
-- date was on or after markable_floor(tenant), so a class emptied on 11 Dec
-- could not retire before 1 Feb. It now counts only children who have not
-- left: no leave date, a leave date after today (SG date), or is_active.
-- Refusals 2 and 3 are byte-identical; refusal 3 still refuses any unmarked
-- lesson of a departed child inside the window, by name and date.
-- Body copied from the live pg_get_functiondef (§7.40; local md5 == prod).
-- Signature, SECURITY DEFINER, search_path and ACL unchanged (CREATE OR REPLACE).
-- Rollback: supabase/rollback/20261211000100_retire_after_children_left_DOWN.sql
-- ============================================================

CREATE OR REPLACE FUNCTION public.assert_class_retirable(p_class_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_title  TEXT;
  v_names  TEXT;
  v_dates  DATE[];
BEGIN
  SELECT c.tenant_id, c.title
    INTO v_tenant, v_title
    FROM classes c
   WHERE c.id = p_class_id;

  -- No row (a DELETE, or a bad id): nothing to strand, nothing to assert.
  IF v_tenant IS NULL THEN
    RETURN;
  END IF;

  -- ── Refusal 1: children still enrolled ───────────────────────────────────
  -- "Is anyone still in this class?" — a child whose leave date is AFTER today
  -- (Singapore date), with no leave date, or still flagged active.
  -- 20261211000100 (docs/plans/RETIRE_AFTER_CHILDREN_LEFT_PLAN.md): until then this
  -- also counted every child who left on or after markable_floor(), so a class
  -- emptied mid-month could not retire for up to seven weeks. A leave date of
  -- TODAY counts as left (user decision D2).
  -- ⚠ Refusal 3 is now the ONLY gate for a departed child's unmarked lessons:
  -- the invoice engine projects weekday dates only for classes with ACTIVE
  -- enrolments (generate-invoices tally.ts), so it cannot see them. Do not
  -- weaken refusal 3 on the strength of the engine.
  -- Still reads the SPAN, never is_active alone (§7.66): a future leave date
  -- refuses even when is_active is false; is_active is an extra arm (D6).
  SELECT string_agg(DISTINCT s.full_name, ', ' ORDER BY s.full_name)
    INTO v_names
    FROM student_class_enrolments e
    JOIN students s ON s.id = e.student_id
   WHERE e.class_id = p_class_id
     AND (e.is_active
          OR e.unenrolled_at IS NULL
          OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date > today_sg());

  IF v_names IS NOT NULL THEN
    RAISE EXCEPTION
      '% still has children on its roster: %. Remove each of them from the class first (Students → Remove from class), which records the date they left. Nothing is closed for you — the leave date decides what they are billed.',
      v_title, v_names;
  END IF;

  -- ── Refusal 2: guests booked into a lesson that has not happened ─────────
  -- Both booking tables. book_makeup() already refuses an inactive host class,
  -- but nothing guarded retiring a class that ALREADY holds bookings — the
  -- guest is expected there and nowhere else.
  SELECT string_agg(b.label, ', ' ORDER BY b.label)
    INTO v_names
    FROM (
      SELECT s.full_name || ' on ' || sg_date_label(tb.session_date, 'DD Mon YYYY') AS label
        FROM trial_bookings tb
        JOIN students s ON s.id = tb.student_id
       WHERE tb.class_id = p_class_id
         AND tb.cancelled_at IS NULL
         AND tb.session_date >= today_sg()
      UNION ALL
      SELECT s.full_name || ' on ' || sg_date_label(mb.session_date, 'DD Mon YYYY')
        FROM makeup_bookings mb
        JOIN students s ON s.id = mb.student_id
       WHERE mb.class_id = p_class_id
         AND mb.cancelled_at IS NULL
         AND mb.session_date >= today_sg()
    ) b;

  IF v_names IS NOT NULL THEN
    RAISE EXCEPTION
      '% has guests booked into lessons that have not happened yet: %. Cancel those bookings first, or wait until the lessons have been taught and marked.',
      v_title, v_names;
  END IF;

  -- ── Refusal 3: lessons still owed a mark ─────────────────────────────────
  -- The structural one. Without it the deadlock is reachable by an admin doing
  -- nothing unreasonable: retire a class mid-month with last week unmarked, and
  -- the month blocks on a lesson the coach can no longer see.
  v_dates := class_unmarked_lesson_dates(p_class_id);

  IF array_length(v_dates, 1) IS NOT NULL THEN
    RAISE EXCEPTION
      '% has lessons still waiting to be marked: %. Mark them before retiring the class — an unmarked lesson blocks the whole month from being billed, with no override, and an inactive class disappears from the coach''s screens.',
      v_title,
      (SELECT string_agg(sg_date_label(d, 'DD Mon YYYY'), ', ' ORDER BY d)
         FROM unnest(v_dates) AS d);
  END IF;
END;
$function$

;
