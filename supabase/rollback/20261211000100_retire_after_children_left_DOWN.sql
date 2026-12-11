-- DOWN for 20261211000100_retire_after_children_left.sql — restores assert_class_retirable() byte-identically
-- (captured with pg_get_functiondef on local before UP; md5(prosrc) cda0573702564ee7bcca86fa2a1c687d == prod).
-- No app change rides on UP, so nothing to revert first. Run with psql or `supabase db query -f` (one statement).
-- Rolling back does not un-retire classes retired under the relaxed rule. That is harmless: by construction they
-- hold only closed enrolments with every in-window lesson marked.

CREATE OR REPLACE FUNCTION public.assert_class_retirable(p_class_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_title  TEXT;
  v_floor  DATE;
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

  v_floor := markable_floor(v_tenant);

  -- ── Refusal 1: children still enrolled ───────────────────────────────────
  -- NOT `WHERE is_active` (§7.66 — that is a point-in-time flag, not a span).
  -- An enrolment closed YESTERDAY still has lessons this month that need marks,
  -- and retiring the class hides them.
  SELECT string_agg(DISTINCT s.full_name, ', ' ORDER BY s.full_name)
    INTO v_names
    FROM student_class_enrolments e
    JOIN students s ON s.id = e.student_id
   WHERE e.class_id = p_class_id
     AND (e.unenrolled_at IS NULL
          OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= v_floor);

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
