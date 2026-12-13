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
    -- Drop rows for THIS lesson no longer justified: the lesson is no longer
    -- cancelled (a restore or a delete), or the covering enrolment is gone.
    DELETE FROM package_cancel_extensions pce
    WHERE pce.class_id = p_class_id
      AND pce.session_date = p_date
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
    -- Add rows for the packages covering THIS lesson's currently-enrolled kids,
    -- if it is cancelled and the tenant grants > 0 days. DISTINCT dedups siblings
    -- sharing one package on this one lesson.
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

  -- Serialize concurrent reconciles on the same package (ORDER BY => no
  -- deadlock), then rewrite its cancel accumulator (SUM over ALL its cancelled
  -- lessons) and expiry from the spine.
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

  -- Remove state rows no longer justified by a holiday lesson; add newly-justified
  -- ones (applied_days = the tenant's current setting; 0 => write nothing, RISK 11).
  -- Collect every package whose state changed so we can recompute its expiry once.
  WITH del AS (
    DELETE FROM package_holiday_extensions phe
    WHERE phe.holiday_date = ANY(p_dates)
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

  -- Serialize concurrent reconciles on the same package, then rewrite its
  -- accumulator = SUM(applied_days) and its expiry from the spine formula.
  -- ORDER BY so two overlapping reconciles lock in the same order (no deadlock).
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

CREATE OR REPLACE FUNCTION public.apply_referral_reward()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_reward_id uuid;
  v_type  text;
  v_value numeric;
  v_disc  numeric;
BEGIN
  -- A carried-over package was bought before SwimSync: no referral discount (D6).
  IF NEW.carried_over_start IS NOT NULL THEN
    RETURN NEW;
  END IF;

  -- Pick the oldest usable reward for THIS family. The candidate set is:
  --   available + unexpired, OR reserved by an open unclaimed offer of the same
  -- family that this insert is about to supersede (RISK 4 — the offer still
  -- holds the reward while this row is priced; create_package_offer refuses on
  -- an open offer so it cannot release it, so the handoff resolves HERE).
  -- Single-child packages (20261010000100): "about to supersede" is exactly
  -- supersede_open_package_offer()'s predicate (same parent, tenant AND audience)
  -- — change both or neither. Otherwise Ben's request would take the reward Ava's
  -- offer holds, and both rows would carry the discount (RISK 3).
  SELECT rr.id INTO v_reward_id
  FROM referral_rewards rr
  WHERE rr.parent_id = NEW.parent_id
    AND rr.tenant_id = NEW.tenant_id
    AND (rr.expires_at IS NULL OR rr.expires_at > app_now())
    AND (
      rr.status = 'available'
      OR (
        rr.status = 'reserved'
        AND NEW.status IN ('pending', 'active')
        AND EXISTS (
          SELECT 1 FROM parent_packages pp
          WHERE pp.id = rr.reserved_package_id
            AND pp.id <> NEW.id
            AND pp.parent_id = NEW.parent_id
            AND pp.tenant_id = NEW.tenant_id
            AND pp.student_id IS NOT DISTINCT FROM NEW.student_id
            AND pp.status = 'pending'
            AND pp.offered_by IS NOT NULL
            AND pp.paid_claimed_at IS NULL
        )
      )
    )
  ORDER BY rr.earned_at, rr.id
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF v_reward_id IS NULL THEN
    RETURN NEW;  -- no reward; base price stands.
  END IF;

  SELECT dt.discount_type, dt.discount_value INTO v_type, v_value
    FROM referral_discount_for(NEW.product_id) dt;
  v_disc := referral_discount_amount(v_type, v_value, NEW.total_value);

  -- ⚠ D9 / D15 — a 0-discount product (or programme off) does NOT consume a
  -- reward; it waits for the next eligible package.
  IF v_disc <= 0 THEN
    RETURN NEW;
  END IF;

  NEW.discount_amount    := v_disc;
  NEW.amount_payable     := NEW.total_value - v_disc;
  NEW.referral_reward_id := v_reward_id;

  UPDATE referral_rewards
     SET status = 'reserved', reserved_package_id = NEW.id
   WHERE id = v_reward_id;

  RETURN NEW;
END;
$function$;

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
$function$;

CREATE OR REPLACE FUNCTION public.assert_class_runs_on(p_class_id uuid, p_date date)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_class_day day_of_week;
  v_title     TEXT;
  v_date_day  TEXT;
BEGIN
  SELECT c.day_of_week, c.title
    INTO v_class_day, v_title
    FROM classes c
   WHERE c.id = p_class_id;

  IF v_class_day IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  -- EXTRACT(DOW) rather than to_char(…,'day'): to_char renders the weekday NAME
  -- through `lc_time`, so on a server with a non-English locale every
  -- comparison here fails and NO lesson could ever be marked. DOW is an integer
  -- and means the same thing everywhere. 0 = Sunday. Lifted verbatim from
  -- book_trial() (20260725000800) — do not rewrite this from scratch.
  v_date_day := (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
                )[EXTRACT(DOW FROM p_date)::int + 1];

  IF v_date_day <> v_class_day::text THEN
    RAISE EXCEPTION
      '% runs on a %, but % is a %. If the lesson genuinely moved, your business''s admin can schedule it as an extra lesson.',
      v_title, v_class_day, sg_date_label(p_date, 'DD Mon YYYY'), v_date_day;
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.assign_parent_package_reference()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.tenant_id IS NULL THEN
    -- Unreachable while this trigger sorts AFTER trg_parent_package_lifecycle,
    -- which is what fills tenant_id from the product. If it ever fires, a
    -- trigger was renamed: same-timing row triggers run in alphabetical order
    -- by trigger name, and 'trg_parent_package_reference' must sort after
    -- 'trg_parent_package_lifecycle'. See this migration's header.
    RAISE EXCEPTION
      'package reference cannot be minted before tenant_id is set — trigger order broken (expected trg_parent_package_reference to fire AFTER trg_parent_package_lifecycle)'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Unconditional: whatever the insert claimed is discarded. Do NOT "restore"
  -- an IS NULL guard here, and do NOT gate it on current_user — inside a
  -- SECURITY DEFINER function current_user is the owner, so such a check
  -- never fires. See this section's header.
  NEW.reference_number := next_package_ref(
    NEW.tenant_id,
    to_char(NEW.requested_at AT TIME ZONE 'Asia/Singapore', 'YYYY')
  );

  -- ⚠ RISK 4 — mint the public token HERE, in the DEFINER trigger, and
  -- unconditionally. A parent INSERTs into parent_packages directly; an
  -- invoker-rights mint would die with `permission denied for gen_random_bytes`
  -- for the authenticated role, and an only-when-NULL mint would be
  -- parent-writable. Same doctrine as assign_invoice_public_fields.
  NEW.public_token := encode(extensions.gen_random_bytes(16), 'hex');

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.audit_log_tenant_of(p_entity_type text, p_entity_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
BEGIN
  CASE p_entity_type
    WHEN 'Student' THEN
      SELECT s.tenant_id INTO v_tenant FROM students s WHERE s.id = p_entity_id;
    WHEN 'Class' THEN
      SELECT c.tenant_id INTO v_tenant FROM classes c WHERE c.id = p_entity_id;
    WHEN 'lesson_session' THEN
      SELECT c.tenant_id INTO v_tenant
        FROM lesson_sessions ls
        JOIN classes c ON c.id = ls.class_id
       WHERE ls.id = p_entity_id;
    WHEN 'Profile' THEN
      SELECT p.tenant_id INTO v_tenant FROM profiles p WHERE p.id = p_entity_id;
    WHEN 'Coach' THEN
      SELECT c.tenant_id INTO v_tenant FROM coaches c WHERE c.id = p_entity_id;
    WHEN 'credit_note' THEN
      -- ⟨ITEM 3⟩ void_credit_note() audits under this type. The note is UPDATEd,
      -- never deleted, so it exists at insert time; its own tenant_id is the row.
      SELECT cn.tenant_id INTO v_tenant FROM credit_notes cn WHERE cn.id = p_entity_id;
    WHEN 'ParentTenant' THEN
      v_tenant := NULL;
    WHEN 'Tenant' THEN
      v_tenant := p_entity_id;
    WHEN 'TenantRole' THEN
      -- 20260927000300: role CRUD. delete_role audits BEFORE deleting, so
      -- the row still exists here.
      SELECT r.tenant_id INTO v_tenant FROM tenant_roles r WHERE r.id = p_entity_id;
    WHEN 'parent_package' THEN
      -- 20260928000100: record/reverse_package_refund audit under the package.
      SELECT pp.tenant_id INTO v_tenant FROM parent_packages pp WHERE pp.id = p_entity_id;
    WHEN 'referral' THEN
      -- 20261118000400: void_referral() audits under the referral. It is UPDATEd, never deleted.
      SELECT r.tenant_id INTO v_tenant FROM referrals r WHERE r.id = p_entity_id;
    ELSE
      RAISE EXCEPTION
        'audit_log: no tenant derivation for entity_type %. Add one to '
        'audit_log_tenant_of() — a row with no tenant is readable by the '
        'platform admin and by nobody else (20260804000300).', p_entity_type;
  END CASE;

  RETURN v_tenant;
END;
$function$;

CREATE OR REPLACE FUNCTION public.audit_student_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor UUID;
BEGIN
  -- Abort vector 2. Resolved through profiles rather than taken from auth.uid()
  -- directly, so an auth.users row with no profiles row skips the record
  -- instead of violating the FK and killing the caller's UPDATE.
  SELECT p.id INTO v_actor FROM profiles p WHERE p.id = auth.uid();

  IF v_actor IS NULL THEN
    -- No JWT: a migration, psql, the seed, or an edge function under
    -- service_role. Record nothing and let the write through. Deliberate: an
    -- audit gap on a backend path is recoverable, a refused student write is not.
    RETURN NULL;
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (v_actor, 'student_updated', 'Student', NEW.id,
          to_jsonb(OLD), to_jsonb(NEW));

  -- AFTER trigger: the return value is ignored. NULL rather than NEW so this
  -- function cannot be read as having a say in the row (see §7.61 above).
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_package_reconcile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM apply_cancel_reconcile(NEW.class_id, NEW.session_date);
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM apply_cancel_reconcile(OLD.class_id, OLD.session_date);
  ELSE  -- UPDATE
    PERFORM apply_cancel_reconcile(OLD.class_id, OLD.session_date);
    IF NEW.class_id IS DISTINCT FROM OLD.class_id
       OR NEW.session_date IS DISTINCT FROM OLD.session_date THEN
      PERFORM apply_cancel_reconcile(NEW.class_id, NEW.session_date);
    END IF;
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.check_admin_role_present()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_profile UUID;
BEGIN
  -- Two branches, not a CASE: PL/pgSQL resolves every field reference in an
  -- expression, so OLD.owner_profile_id inside a CASE fails on the profiles
  -- trigger (no such field) even when that arm is never taken.
  IF TG_TABLE_NAME = 'tenants' THEN
    v_profile := OLD.owner_profile_id;
  ELSE
    v_profile := NEW.id;
  END IF;
  IF v_profile IS NOT NULL AND EXISTS (
       SELECT 1 FROM profiles p
        WHERE p.id = v_profile
          AND p.role = 'tenant_admin'
          AND p.admin_role_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM tenants t
                           WHERE t.id = p.tenant_id AND t.owner_profile_id = p.id)) THEN
    RAISE EXCEPTION 'every co-admin must hold a role (profile %)', v_profile
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.claim_invoice_email(p_invoice_id uuid, p_manual boolean DEFAULT false)
 RETURNS TABLE(claimed_at timestamp with time zone, prior_state text)
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_state TEXT;
BEGIN
  -- The row lock serialises racing claimers: the second one reads the first
  -- one's claim and sees SENDING.
  SELECT email_delivery_state(i.invoice_email_sent_at, i.invoice_email_claimed_at)
    INTO v_state
    FROM invoices i WHERE i.id = p_invoice_id
    FOR UPDATE;

  IF v_state IN ('UNSENT', 'RETRYABLE') OR (p_manual AND v_state = 'MAY_HAVE_SENT') THEN
    UPDATE invoices SET invoice_email_claimed_at = now() WHERE id = p_invoice_id;
    claimed_at := now();
    prior_state := v_state;
    RETURN NEXT;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.class_unmarked_lesson_dates(p_class_id uuid)
 RETURNS date[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- Wave 6: the body moved into class_unmarked_lesson_pairs, unchanged. Same result, one derivation.
  SELECT COALESCE(
           array_agg(DISTINCT p.session_date ORDER BY p.session_date),
           '{}'::DATE[]
         )
    FROM class_unmarked_lesson_pairs(p_class_id) p;
$function$;

CREATE OR REPLACE FUNCTION public.class_unmarked_lesson_pairs(p_class_id uuid)
 RETURNS TABLE(session_date date, student_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH cls AS (
    SELECT c.id, c.tenant_id, c.day_of_week
      FROM classes c
     WHERE c.id = p_class_id
  ),
  win AS (
    SELECT markable_floor((SELECT tenant_id FROM cls)) AS floor_date,
           today_sg()                                  AS today_date
  ),
  -- Every date the class was DUE to run in the window, plus every date it
  -- actually recorded a session on. The second arm is not redundant: an extra
  -- lesson (schedule_extra_lesson) sits off the class's own weekday and would
  -- never appear in the weekday series.
  candidate_dates AS (
    SELECT d::date AS session_date
      FROM win w,
           generate_series(w.floor_date, w.today_date, INTERVAL '1 day') AS d
     WHERE (ARRAY['sunday','monday','tuesday','wednesday','thursday',
                  'friday','saturday'])[EXTRACT(DOW FROM d)::int + 1]
           = (SELECT day_of_week::text FROM cls)
    UNION
    SELECT ls.session_date
      FROM lesson_sessions ls, win w
     WHERE ls.class_id = p_class_id
       AND ls.session_date BETWEEN w.floor_date AND w.today_date
  ),
  -- (date, student) pairs someone should have marked.
  expected AS (
    SELECT cd.session_date, e.student_id
      FROM candidate_dates cd
      JOIN student_class_enrolments e
        ON e.class_id = p_class_id
       AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date <= cd.session_date
       AND (e.unenrolled_at IS NULL
            OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= cd.session_date)
     -- A cancelled lesson expects nobody enrolled (20260821000700).
     WHERE NOT EXISTS (
       SELECT 1 FROM lesson_sessions ls
        WHERE ls.class_id = p_class_id
          AND ls.session_date = cd.session_date
          AND ls.cancelled_at IS NOT NULL
     )
    UNION
    SELECT tb.session_date, tb.student_id
      FROM trial_bookings tb
      JOIN candidate_dates cd ON cd.session_date = tb.session_date
     WHERE tb.class_id = p_class_id
       AND tb.cancelled_at IS NULL
    UNION
    SELECT mb.session_date, mb.student_id
      FROM makeup_bookings mb
      JOIN candidate_dates cd ON cd.session_date = mb.session_date
     WHERE mb.class_id = p_class_id
       AND mb.cancelled_at IS NULL
  )
  SELECT x.session_date, x.student_id
    FROM expected x
   WHERE NOT EXISTS (
     SELECT 1
       FROM lesson_sessions ls
       JOIN attendance a
         ON a.lesson_session_id = ls.id
        AND a.student_id = x.student_id
      WHERE ls.class_id = p_class_id
        AND ls.session_date = x.session_date
   );
$function$;

CREATE OR REPLACE FUNCTION public.disable_coach(p_coach_id uuid, p_replacement_coach_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_coach       coaches%ROWTYPE;
  v_owner       UUID;
  v_class       RECORD;
  v_price       NUMERIC;
  v_class_names TEXT;
  v_reassigned  UUID[] := '{}';
BEGIN
  SELECT * INTO v_coach FROM coaches WHERE id = p_coach_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such coach';
  END IF;

  IF NOT has_admin_area(v_coach.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'not permitted to manage coaches for this business';
  END IF;

  IF v_coach.disabled_at IS NOT NULL THEN
    RETURN;
  END IF;

  SELECT t.owner_profile_id INTO v_owner
    FROM tenants t WHERE t.id = v_coach.tenant_id;
  IF v_coach.profile_id IS NOT DISTINCT FROM v_owner AND NOT EXISTS (
    SELECT 1 FROM coaches c
     WHERE c.tenant_id = v_coach.tenant_id
       AND c.id <> p_coach_id
       AND c.disabled_at IS NULL
  ) THEN
    RAISE EXCEPTION
      'this is the owner''s coach account and the business''s only active '
      'coach — hire another coach before disabling it';
  END IF;

  IF p_replacement_coach_id IS NOT NULL THEN
    IF p_replacement_coach_id = p_coach_id THEN
      RAISE EXCEPTION 'a coach cannot be their own replacement';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM coaches c
       WHERE c.id = p_replacement_coach_id
         AND c.tenant_id = v_coach.tenant_id
         AND c.disabled_at IS NULL
    ) THEN
      RAISE EXCEPTION
        'the replacement must be an active coach of this business';
    END IF;
  END IF;

  SELECT string_agg(c.title, ', ' ORDER BY c.title) INTO v_class_names
    FROM classes c
   WHERE c.coach_id = p_coach_id AND c.is_active;
  IF v_class_names IS NOT NULL AND p_replacement_coach_id IS NULL THEN
    RAISE EXCEPTION
      'this coach still teaches: %. Choose a replacement coach — the classes '
      'are handed over and the coach disabled in one step.', v_class_names;
  END IF;

  FOR v_class IN
    SELECT c.* FROM classes c
     WHERE c.coach_id = p_coach_id AND c.is_active
     ORDER BY c.title
  LOOP
    SELECT r.price_per_lesson INTO v_price
      FROM class_rate_on(v_class.id, today_sg()) r;
    PERFORM set_class_terms(
      v_class.id,
      v_class.title,
      v_class.day_of_week,
      v_class.start_time,
      v_class.end_time,
      NULL,     -- p_location_name — free-text column dropped (contract), ignored
      COALESCE(v_price, v_class.price_per_lesson),
      p_replacement_coach_id,
      NULL,     -- effective from today
      FALSE,    -- a handover, never an in-place correction
      NULL,     -- p_location_address — dropped, ignored
      v_class.location_id   -- p_location_id: keep the class's location
    );
    v_reassigned := v_reassigned || v_class.id;
  END LOOP;

  UPDATE class_shadow_coaches
     SET effective_to = GREATEST(effective_from, today_sg()),
         ended_by     = auth.uid(),
         ended_at     = NOW()
   WHERE coach_id = p_coach_id AND effective_to IS NULL;

  DELETE FROM session_coaches sc
   USING lesson_sessions ls
   WHERE ls.id = sc.lesson_session_id
     AND sc.coach_id = p_coach_id
     AND ls.session_date > today_sg();

  UPDATE coaches SET disabled_at = NOW() WHERE id = p_coach_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (auth.uid(), 'coach_disabled', 'Coach', p_coach_id,
          jsonb_build_object('disabled_at', NULL),
          jsonb_build_object(
            'disabled_at',           NOW(),
            'replacement_coach_id',  p_replacement_coach_id,
            'classes_reassigned',    to_jsonb(v_reassigned)));
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_category_default_product()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_product package_products%ROWTYPE;
BEGIN
  IF NEW.default_product_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.default_product_id IS NOT DISTINCT FROM OLD.default_product_id THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_product FROM package_products WHERE id = NEW.default_product_id;
  IF v_product.id IS NULL OR v_product.tenant_id <> NEW.tenant_id THEN
    RAISE EXCEPTION 'A category default must be a package of this business.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NOT v_product.is_active THEN
    RAISE EXCEPTION 'A retired package cannot be a default.'
      USING ERRCODE = 'check_violation';
  END IF;
  -- The package must fit this category, or be all-classes (NULL category).
  IF v_product.category_id IS NOT NULL AND v_product.category_id <> NEW.id THEN
    RAISE EXCEPTION 'That package belongs to a different category.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_class_capacity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cap   smallint;
  v_taken integer;
  v_title text;
BEGIN
  -- Only an OPENING matters: a closed span (add_unclaimed_student's 'trial' row)
  -- occupies no seat, and a closing UPDATE frees one.
  IF NOT NEW.is_active THEN RETURN NEW; END IF;
  -- §7.57: detect the update. `OLD.class_id = NEW.class_id` is load-bearing —
  -- a row MOVED to another class with is_active untouched (true->true) is a NEW
  -- opening in the destination and must be checked there; without this term the
  -- early return would skip it, so the `UPDATE OF … class_id` arm on the trigger
  -- would be dead. No live path sets class_id today; this is the structural
  -- insurance the trigger declaration claims (verified 2026-08-20 review).
  IF TG_OP = 'UPDATE' AND OLD.is_active AND OLD.class_id = NEW.class_id THEN RETURN NEW; END IF;
  v_cap := class_effective_capacity(NEW.class_id);
  IF v_cap IS NULL THEN RETURN NEW; END IF;
  -- ⚠ §7.198: serialise the last seat. Lock the class row before the roster
  -- count so two concurrent enrolments (or an enrolment racing a booking) for
  -- this class cannot both read cap-1 and both commit. NULL cap returned above,
  -- so an unlimited class never locks.
  PERFORM 1 FROM classes WHERE id = NEW.class_id FOR UPDATE;
  -- ⚠ RISK 1 / §7.126: `e.student_id <> NEW.student_id` is NOT redundant with
  -- `e.id <> NEW.id`. A BEFORE trigger runs BEFORE the unique-index check, so a
  -- duplicate of a child already in a full class reaches this count first;
  -- without this term the admin is told "full" instead of getting the 23505 the
  -- index exists to raise. Same trap enforce_enrolment_schedule documents.
  SELECT count(*) INTO v_taken FROM student_class_enrolments e
   WHERE e.class_id = NEW.class_id AND e.is_active
     AND e.id <> NEW.id AND e.student_id <> NEW.student_id;
  IF v_taken >= v_cap THEN
    SELECT title INTO v_title FROM classes WHERE id = NEW.class_id;
    RAISE EXCEPTION '% is full (% of %) — free a place or raise the class''s maximum first',
      v_title, v_taken, v_cap;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.enforce_enrolment_schedule()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_day        day_of_week;
  v_start      TIME;
  v_end        TIME;
  v_title      TEXT;
  v_own_active BOOLEAN;
  v_clash      TEXT;
BEGIN
  -- ⚠ §7.201: lock the entered class row and read is_active UNDER the lock. An
  -- unlocked read is stale by the time the enrolment commits — a concurrent
  -- deactivate_class() in the gap would land an ACTIVE enrolment in a now-retired
  -- class (the roster-axis twin of the booking race §7.200). FOR UPDATE on
  -- NEW.class_id ONLY (the class being ENTERED); the c2 overlap check below stays
  -- lock-free and is_active-blind by standing prohibition. The reverse direction
  -- is caught by trg_class_retirement_guard once this lock releases (§7.199).
  SELECT c.day_of_week, c.start_time, c.end_time, c.title, c.is_active
    INTO v_day, v_start, v_end, v_title, v_own_active
    FROM classes c
   WHERE c.id = NEW.class_id
     FOR UPDATE;

  IF v_day IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;

  -- Half one of the inversion. Nothing may ENTER a retired class; the class
  -- guards added in 20260810000100 said the same thing for bookings.
  IF NOT v_own_active THEN
    RAISE EXCEPTION
      '% has been retired — restore it on the Classes page before enrolling anyone',
      v_title;
  END IF;

  -- Half two. Note the absence of `AND c2.is_active` — deliberate, see above.
  -- `e2.id <> NEW.id` handles the UPDATE case, and also the INSERT that an
  -- .upsert() resolves to an UPDATE (§7.57). Column defaults are applied before
  -- BEFORE-ROW triggers, so NEW.id is populated on INSERT.
  --
  -- `e2.class_id <> NEW.class_id` IS NOT REDUNDANT — it is the difference
  -- between two rules. This trigger owns "two DIFFERENT classes at the same
  -- time"; the SAME class twice is the unique index's job. Without this line a
  -- duplicate enrolment reaches the trigger first (BEFORE INSERT precedes the
  -- index check), the class overlaps ITSELF, and the admin is told
  -- "Mon 5pm clashes with Mon 5pm" instead of getting a 23505. Measured, not
  -- predicted — it is what the first version actually did.
  SELECT string_agg(c2.title, ', ' ORDER BY c2.title)
    INTO v_clash
    FROM student_class_enrolments e2
    JOIN classes c2 ON c2.id = e2.class_id
   WHERE e2.student_id = NEW.student_id
     AND e2.is_active
     AND e2.id       <> NEW.id
     AND e2.class_id <> NEW.class_id
     AND c2.day_of_week = v_day
     AND c2.start_time < v_end
     AND v_start       < c2.end_time;

  IF v_clash IS NOT NULL THEN
    RAISE EXCEPTION
      '% clashes with % — a child cannot be in two classes at the same time. '
      'Remove them from one first.',
      v_title, v_clash;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_enrolment_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_student_tenant UUID;
  v_class_tenant   UUID;
BEGIN
  SELECT tenant_id INTO v_student_tenant FROM students WHERE id = NEW.student_id;
  SELECT tenant_id INTO v_class_tenant   FROM classes  WHERE id = NEW.class_id;

  -- Both columns are NOT NULL, so this is a straight comparison now. A
  -- cross-tenant enrolment is the single most damaging row this schema can
  -- hold: it would put a child on another business's roster, in their
  -- attendance, and on their invoices.
  IF v_student_tenant IS DISTINCT FROM v_class_tenant THEN
    RAISE EXCEPTION
      'cross-tenant enrolment refused: student % is in tenant %, class % is in tenant %',
      NEW.student_id, v_student_tenant, NEW.class_id, v_class_tenant;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_holiday_admin_only()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_touches_holiday BOOLEAN;
  v_session UUID;
BEGIN
  -- Only client DML is gated; backend writers (postgres) pass through.
  IF current_user <> 'authenticated' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  v_touches_holiday :=
       (TG_OP = 'INSERT' AND NEW.status = 'holiday')
    OR (TG_OP = 'UPDATE' AND (NEW.status = 'holiday' OR OLD.status = 'holiday'))
    OR (TG_OP = 'DELETE' AND OLD.status = 'holiday');

  IF v_touches_holiday THEN
    v_session := COALESCE(NEW.lesson_session_id, OLD.lesson_session_id);
    IF NOT (is_platform_admin() OR has_admin_area(session_tenant(v_session), 'operations', 'edit')) THEN
      RAISE EXCEPTION 'Only a tenant admin can set or clear a public-holiday mark.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_parent_package_lifecycle()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_product package_products%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO v_product FROM package_products WHERE id = NEW.product_id;

    IF v_product.id IS NULL THEN
      RAISE EXCEPTION 'Unknown package product.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT v_product.is_active THEN
      RAISE EXCEPTION 'That package is no longer offered.' USING ERRCODE = 'check_violation';
    END IF;

    -- Carried-over packages (CARRIED_OVER_PACKAGES_PLAN.md): only record_carried_over_package() may create one.
    IF current_user = 'authenticated'
       AND (NEW.carried_over_start IS NOT NULL OR NEW.carried_over_lessons IS NOT NULL) THEN
      RAISE EXCEPTION 'A carried-over package is recorded with Bring in package, not inserted directly.'
        USING ERRCODE = 'check_violation';
    END IF;

    NEW.tenant_id       := v_product.tenant_id;
    NEW.name            := v_product.name;
    NEW.category_id     := v_product.category_id;
    NEW.lesson_count    := v_product.lesson_count;
    NEW.rate_per_lesson := v_product.rate_per_lesson;
    NEW.validity_months := v_product.validity_months;
    NEW.validity_weeks  := v_product.validity_weeks;
    NEW.total_value     := v_product.lesson_count * v_product.rate_per_lesson;
    NEW.value_remaining := NEW.total_value;
    NEW.cancelled_at    := NULL;
    NEW.discount_amount    := 0;
    NEW.amount_payable     := NEW.total_value;
    NEW.referral_reward_id := NULL;
    NEW.holiday_extension_days := 0;
    NEW.cancel_extension_days  := 0;
    NEW.manual_extension_days  := 0;
    NEW.paid_claimed_at := NULL;
    NEW.superseded_by   := NULL;

    -- Single-child packages (20261010000100): the product's kind, read at sale.
    IF v_product.single_child THEN
      IF NEW.student_id IS NULL THEN
        RAISE EXCEPTION 'Choose which child this package is for.' USING ERRCODE = 'check_violation';
      END IF;
      PERFORM assert_package_child(NEW.tenant_id, NEW.parent_id, NEW.student_id);
    ELSIF NEW.student_id IS NOT NULL THEN
      RAISE EXCEPTION 'This package is shared — it can''t be tied to one child.' USING ERRCODE = 'check_violation';
    END IF;
    PERFORM assert_package_kind_free(NEW.tenant_id, NEW.parent_id, v_product.single_child);

    IF current_user = 'authenticated' AND NOT (is_platform_admin() OR has_admin_area(NEW.tenant_id, 'packages', 'edit')) THEN
      NEW.status       := 'pending';
      NEW.confirmed_at := NULL;
      NEW.confirmed_by := NULL;
      NEW.start_date   := NULL;
      NEW.expires_on   := NULL;
      NEW.offered_by   := NULL;
      NEW.offered_at   := NULL;
    ELSIF NEW.status = 'active' THEN
      NEW.confirmed_at := CASE WHEN current_user = 'authenticated' THEN app_now() ELSE COALESCE(NEW.confirmed_at, app_now()) END;
      NEW.confirmed_by := COALESCE(NEW.confirmed_by, auth.uid());
      NEW.start_date   := COALESCE(NEW.start_date,
                                   (NEW.confirmed_at AT TIME ZONE 'Asia/Singapore')::date);
      -- Carried-over: coverage starts TODAY (nothing earlier draws, D1); the balance is what is left; nothing
      -- was paid here (D3). Expiry is anchored on the ORIGINAL start (D2).
      IF NEW.carried_over_start IS NOT NULL THEN
        NEW.start_date      := app_today();
        NEW.value_remaining := NEW.carried_over_lessons * NEW.rate_per_lesson;
        NEW.amount_payable  := 0;
        NEW.discount_amount := 0;
      END IF;
      NEW.expires_on   := package_effective_end(COALESCE(NEW.carried_over_start, NEW.start_date), NEW.validity_weeks,
                                                 NEW.holiday_extension_days,
                                                 NEW.cancel_extension_days,
                                                 NEW.manual_extension_days);
    ELSE
      NEW.status       := 'pending';
      NEW.confirmed_at := NULL;
      NEW.confirmed_by := NULL;
      NEW.expires_on   := NULL;
    END IF;

    RETURN NEW;
  END IF;

  -- UPDATE ---------------------------------------------------------------

  IF NEW.product_id      IS DISTINCT FROM OLD.product_id
     OR NEW.tenant_id       IS DISTINCT FROM OLD.tenant_id
     OR NEW.parent_id       IS DISTINCT FROM OLD.parent_id
     OR NEW.name            IS DISTINCT FROM OLD.name
     OR NEW.category_id     IS DISTINCT FROM OLD.category_id
     OR NEW.lesson_count    IS DISTINCT FROM OLD.lesson_count
     OR NEW.rate_per_lesson IS DISTINCT FROM OLD.rate_per_lesson
     OR NEW.total_value     IS DISTINCT FROM OLD.total_value
     OR NEW.validity_months IS DISTINCT FROM OLD.validity_months
     OR NEW.validity_weeks  IS DISTINCT FROM OLD.validity_weeks
     OR NEW.requested_at    IS DISTINCT FROM OLD.requested_at
     OR NEW.carried_over_start   IS DISTINCT FROM OLD.carried_over_start
     OR NEW.carried_over_lessons IS DISTINCT FROM OLD.carried_over_lessons
  THEN
    RAISE EXCEPTION 'A package''s terms are a record of the sale and cannot be edited.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Single-child packages (20261010000100): the kind is a sold term (D2) for every role; the child moves only
  -- through reassign_package_child (or merge_students), never a client's direct write.
  IF (OLD.student_id IS NULL) <> (NEW.student_id IS NULL) THEN
    RAISE EXCEPTION 'Whether a package is shared or for one child is part of the sale and cannot be changed.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.student_id IS DISTINCT FROM OLD.student_id THEN
    IF current_user = 'authenticated' THEN
      RAISE EXCEPTION 'Use Change child to move a package to another child.'
        USING ERRCODE = 'check_violation';
    END IF;
    PERFORM assert_package_child(NEW.tenant_id, NEW.parent_id, NEW.student_id);
  END IF;

  IF current_user = 'authenticated'
     AND (NEW.holiday_extension_days IS DISTINCT FROM OLD.holiday_extension_days
          OR NEW.cancel_extension_days IS DISTINCT FROM OLD.cancel_extension_days
          OR NEW.manual_extension_days IS DISTINCT FROM OLD.manual_extension_days)
  THEN
    RAISE EXCEPTION 'Package extension fields are set by the system, not edited directly.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF current_user = 'authenticated'
     AND (NEW.offered_by         IS DISTINCT FROM OLD.offered_by
          OR NEW.offered_at      IS DISTINCT FROM OLD.offered_at
          OR NEW.paid_claimed_at IS DISTINCT FROM OLD.paid_claimed_at
          OR NEW.superseded_by   IS DISTINCT FROM OLD.superseded_by)
  THEN
    RAISE EXCEPTION 'Offer and payment-claim fields are set by the system, not edited directly.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF current_user = 'authenticated'
     AND (NEW.discount_amount    IS DISTINCT FROM OLD.discount_amount
          OR NEW.amount_payable     IS DISTINCT FROM OLD.amount_payable
          OR NEW.referral_reward_id IS DISTINCT FROM OLD.referral_reward_id)
  THEN
    RAISE EXCEPTION 'Referral discount fields are set by the system, not edited directly.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF current_user = 'authenticated'
     AND NEW.start_date IS DISTINCT FROM OLD.start_date
  THEN
    IF NOT (is_platform_admin() OR has_admin_area(OLD.tenant_id, 'packages', 'edit')) THEN
      RAISE EXCEPTION 'Only the business sets a package''s start date.'
        USING ERRCODE = 'check_violation';
    ELSIF OLD.status = 'active' THEN
      RAISE EXCEPTION 'A package''s start date is fixed once active — cancel and re-sell to change it.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW.value_remaining IS DISTINCT FROM OLD.value_remaining
     AND current_user = 'authenticated'
  THEN
    RAISE EXCEPTION 'A package balance is moved by billing, never edited directly.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'pending' AND NEW.status = 'active' THEN
      IF current_user = 'authenticated' AND NOT (is_platform_admin() OR has_admin_area(OLD.tenant_id, 'packages', 'edit')) THEN
        RAISE EXCEPTION 'Only the business can confirm a package purchase.'
          USING ERRCODE = 'check_violation';
      END IF;
      NEW.confirmed_at := CASE WHEN current_user = 'authenticated' THEN app_now() ELSE COALESCE(NULLIF(NEW.confirmed_at, OLD.confirmed_at), app_now()) END;
      NEW.confirmed_by := COALESCE(NEW.confirmed_by, auth.uid());
      NEW.start_date   := COALESCE(NEW.start_date, OLD.start_date,
                                   (NEW.confirmed_at AT TIME ZONE 'Asia/Singapore')::date);
      NEW.expires_on   := package_effective_end(COALESCE(NEW.carried_over_start, NEW.start_date), NEW.validity_weeks,
                                                 NEW.holiday_extension_days,
                                                 NEW.cancel_extension_days,
                                                 NEW.manual_extension_days);
    ELSIF OLD.status = 'pending' AND NEW.status = 'cancelled' THEN
      NEW.cancelled_at := COALESCE(NEW.cancelled_at, NOW());  -- clock: stamp
    ELSIF OLD.status = 'active' AND NEW.status = 'cancelled' THEN
      IF current_user = 'authenticated' AND NOT (is_platform_admin() OR has_admin_area(OLD.tenant_id, 'packages', 'edit')) THEN
        RAISE EXCEPTION 'Only the business can cancel an active package.'
          USING ERRCODE = 'check_violation';
      END IF;
      NEW.cancelled_at := COALESCE(NEW.cancelled_at, NOW());  -- clock: stamp
    ELSE
      RAISE EXCEPTION 'Illegal package status change (% -> %).', OLD.status, NEW.status
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    IF current_user = 'authenticated'
       AND (NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at
            OR NEW.confirmed_by IS DISTINCT FROM OLD.confirmed_by
            OR NEW.expires_on   IS DISTINCT FROM OLD.expires_on
            OR NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at)
    THEN
      RAISE EXCEPTION 'Confirmation fields are set by the status transition, not edited.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_attendance_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_date         DATE;
  v_tenant       UUID;
  v_cancelled_at TIMESTAMPTZ;
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  -- ⚠ A BEFORE INSERT TRIGGER ALSO FIRES FOR ROWS THAT RESOLVE TO AN UPDATE.
  -- PostgREST emits `.upsert(…, { onConflict })` as
  -- INSERT … ON CONFLICT DO UPDATE, and Postgres runs BEFORE INSERT triggers
  -- for every candidate row BEFORE the conflict is detected. Confirmed
  -- empirically, not reasoned about.
  --
  -- So without this branch the guard would refuse every CORRECTION to an
  -- out-of-window lesson — which is the credit-note flow (PRD §7.8), the exact
  -- feature the INSERT/UPDATE split was chosen to protect. Worse, the coach's
  -- save sends every student in ONE statement, so a single refused row fails
  -- the whole class's save.
  --
  -- An existing row for this (session, student) means this is a correction, not
  -- a new charge. Corrections are always allowed; only NEW charges are bounded.
  IF EXISTS (
    SELECT 1 FROM attendance a
     WHERE a.lesson_session_id = NEW.lesson_session_id
       AND a.student_id = NEW.student_id
  ) THEN
    RETURN NEW;
  END IF;

  SELECT ls.session_date, c.tenant_id, ls.cancelled_at
    INTO v_date, v_tenant, v_cancelled_at
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
   WHERE ls.id = NEW.lesson_session_id;

  -- No session means the FK is about to reject this anyway; raising here would
  -- replace a clear referential error with a confusing one about dates.
  IF v_date IS NULL THEN
    RETURN NEW;
  END IF;

  -- A cancelled lesson takes no new marks (plan RISK 4). This is the
  -- load-bearing refusal — the coach app hiding the lesson is cosmetic. A raw
  -- POST, a deep link and a screen loaded before the cancel all land here.
  IF v_cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION
      'That lesson (%) was cancelled by your business''s admin. Restore it on the admin panel before recording attendance.',
      sg_date_label(v_date, 'DD Mon YYYY');
  END IF;

  -- Deliberately NO weekday check. The session's existence already settled
  -- that, and an off-schedule lesson scheduled by the admin must remain
  -- markable by the coach.
  --
  -- v_tenant cannot be NULL past the guard above (classes.tenant_id is NOT
  -- NULL and the join is inner), but if it ever were, markable_floor() answers
  -- with the calendar floor rather than failing — see guard_session_date.
  PERFORM assert_markable_date(v_date, v_tenant);

  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.guard_class_retirement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Trust boundary: only a user-context write is guarded (see note above).
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.is_active AND NOT NEW.is_active THEN
    -- Retiring: the three refusals.
    PERFORM assert_class_retirable(NEW.id);
  ELSIF NOT OLD.is_active AND NOT NEW.is_active
        AND NEW.deactivated_at IS DISTINCT FROM OLD.deactivated_at THEN
    -- Already retired, staying retired: the date must NOT move. deactivate_class()
    -- refuses to rewrite it because the engine reads deactivated_at as how far the
    -- class was expected to run, and moving it silently widens that window on a
    -- class no coach screen renders. This closes the same hole on the raw path: a
    -- raw `UPDATE classes SET deactivated_at = <other>` where is_active stays false
    -- would otherwise sail through classes_write + the UPDATE grant (§7.199).
    -- (Clearing it to NULL is already blocked by classes_inactive_requires_
    -- deactivated_at; reactivation goes false->true and is never guarded.)
    RAISE EXCEPTION
      'a retired class''s retirement date cannot be changed — reactivate it first if it is running again, then retire it afresh';
  END IF;
  RETURN NEW;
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
           pp.rate_per_lesson, pp.value_remaining, pp.student_id
      INTO v_pkg
      FROM package_candidates_for(NEW.lesson_session_id, NEW.student_id) c
      JOIN parent_packages pp ON pp.id = c.package_id
     WHERE c.value_remaining >= c.rate
     ORDER BY c.draw_rank
     LIMIT 1;
    IF v_pkg.id IS NULL THEN
      RETURN NEW;                                   -- nothing would draw: ad-hoc, no claim to protect
    END IF;

    v_left_now   := floor(v_pkg.value_remaining / v_pkg.rate_per_lesson)::INTEGER;
    v_left_after := v_left_now - 1;

    -- Earlier unmarked (date, child) pairs this package would also cover. Stops at left_after + 1. The
    -- earliest one is named in the message FROM THE SAME ROWS — a separate lookup would name a lesson the
    -- filters excluded (caught by pgTAP case 19).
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
           -- RISK 10: only classes the family is in (enrolled or booked) — never every class of the business.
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
           -- Single-child packages (20261010000100): a one-child package is claimed by its own child only.
           AND (v_pkg.student_id IS NULL OR p.student_id = v_pkg.student_id)
           AND p.session_date <  v_date
           AND p.session_date >= markable_floor(v_tenant)
           AND p.session_date >= v_pkg.start_date
           AND p.session_date <= v_pkg.expires_on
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

CREATE OR REPLACE FUNCTION public.guard_parent_offboard_balance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_debit NUMERIC(10, 2);
BEGIN
  -- FOR UPDATE: block until any in-flight void's balance UPDATE commits, so a debit
  -- posted concurrently cannot slip a family offboard while they still owe (TOCTOU).
  SELECT debit_balance INTO v_debit
    FROM parent_tenant_balances
   WHERE parent_id = NEW.parent_id AND tenant_id = NEW.tenant_id
   FOR UPDATE;

  IF COALESCE(v_debit, 0) > 0 THEN
    RAISE EXCEPTION
      'this family has an unbilled charge of % owing; write it off or settle it before offboarding',
      v_debit USING ERRCODE = 'OFB01';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_session_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  -- off_schedule_reason is the admin's authorisation, so a client may never
  -- write it. Checked on INSERT and UPDATE alike.
  IF TG_OP = 'INSERT' AND NEW.off_schedule_reason IS NOT NULL THEN
    RAISE EXCEPTION
      'An off-schedule lesson is scheduled by your business''s admin, not recorded directly.';
  END IF;

  IF TG_OP = 'UPDATE'
     AND NEW.off_schedule_reason IS DISTINCT FROM OLD.off_schedule_reason THEN
    RAISE EXCEPTION
      'An off-schedule lesson is scheduled by your business''s admin, not recorded directly.';
  END IF;

  -- The cancel columns are written by cancel_lesson()/restore_lesson() only.
  -- A client setting them would self-authorise a cancellation; a client
  -- clearing them would restore a lesson past restore_lesson()'s sealed-month
  -- refusal. `status` rides along because the CHECK ties it to cancelled_at.
  IF TG_OP = 'INSERT'
     AND (NEW.cancelled_at IS NOT NULL
          OR NEW.cancelled_by IS NOT NULL
          OR NEW.cancellation_reason IS NOT NULL
          OR NEW.status = 'cancelled') THEN
    RAISE EXCEPTION
      'A lesson is cancelled or restored by your business''s admin, not recorded directly.';
  END IF;

  IF TG_OP = 'UPDATE'
     AND (NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at
          OR NEW.cancelled_by IS DISTINCT FROM OLD.cancelled_by
          OR NEW.cancellation_reason IS DISTINCT FROM OLD.cancellation_reason
          OR (NEW.status = 'cancelled') <> (OLD.status = 'cancelled')) THEN
    RAISE EXCEPTION
      'A lesson is cancelled or restored by your business''s admin, not recorded directly.';
  END IF;

  -- An UPDATE that does not move the date is not this trigger's business — that
  -- is an ordinary edit to a session that already passed the rule.
  IF TG_OP = 'UPDATE' AND NEW.session_date IS NOT DISTINCT FROM OLD.session_date THEN
    RETURN NEW;
  END IF;

  -- ⚠ FAIL OPEN, NOT CLOSED. A class that resolves to no tenant leaves v_tenant
  -- NULL, which markable_floor() answers with the calendar floor — the exact
  -- rule that applied before this migration. Do NOT raise here instead: the FK
  -- on class_id is about to reject the row anyway, and a guard that refuses on
  -- its own lookup miss turns a data oddity into "no coach can mark anything".
  -- Same reasoning as the v_date IS NULL branch in guard_attendance_date.
  SELECT c.tenant_id INTO v_tenant FROM classes c WHERE c.id = NEW.class_id;

  PERFORM assert_markable_date(NEW.session_date, v_tenant);

  -- An existing off-schedule lesson keeps its exemption when edited, otherwise
  -- the admin's own makeup lesson would become uneditable by the coach.
  IF TG_OP = 'INSERT' OR OLD.off_schedule_reason IS NULL THEN
    PERFORM assert_class_runs_on(NEW.class_id, NEW.session_date);
  END IF;

  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.guard_tenant_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_map CONSTANT JSONB := '{
    "display_name":"profile","slug":"profile","logo_url":"profile","join_code":"profile",
    "paynow_qr_url":"billing","paynow_uen":"billing","paynow_mobile":"billing",
    "auto_invoice_enabled":"billing","invoice_run_day":"billing","invoice_payment_days":"billing",
    "rain_pays_coach":"wages","wage_run_day":"wages",
    "low_package_lessons":"packages","package_expiry_warning_days":"packages",
    "default_package_product_id":"packages","holiday_extension_days":"packages",
    "referral_enabled":"packages","referral_discount_type":"packages",
    "referral_discount_value":"packages","referral_reward_expiry_days":"packages",
    "updated_at":"any",
    "id":"nobody","created_at":"nobody","owner_profile_id":"nobody","suspended_at":"nobody",
    "credit_note_counter":"nobody","invoice_counter":"nobody","package_counter":"nobody"
  }';
  v_old  JSONB := to_jsonb(OLD);
  v_new  JSONB := to_jsonb(NEW);
  v_col  TEXT;
  v_area TEXT;
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN NEW;
  END IF;
  FOR v_col IN SELECT k FROM jsonb_object_keys(v_new) k WHERE v_new->k IS DISTINCT FROM v_old->k LOOP
    v_area := v_map->>v_col;
    IF v_area IS NULL THEN
      RAISE EXCEPTION 'tenants.% is not mapped to an area — add it to guard_tenant_columns() before a client may change it', v_col
        USING ERRCODE = 'insufficient_privilege';
    ELSIF v_area = 'any' THEN
      CONTINUE;
    ELSIF v_area = 'nobody' THEN
      -- guard_tenants_owner already refuses owner_profile_id with its own
      -- message; this also closes the counters and suspension.
      RAISE EXCEPTION 'tenants.% cannot be changed directly', v_col USING ERRCODE = 'insufficient_privilege';
    ELSIF NOT is_platform_admin() AND NOT has_admin_area(NEW.id, v_area::admin_area, 'edit') THEN
      RAISE EXCEPTION 'your role cannot change % settings (tenants.%)', v_area, v_col
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_attendance_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item_id       UUID;
  v_item_amount   NUMERIC;
  v_invoice_id    UUID;
  v_parent_id     UUID;
  v_tenant_id     UUID;
  v_ref           TEXT;
  v_student_name  TEXT;
  v_app_id        UUID;
  v_app_amount    NUMERIC;
  v_app_reversed  TIMESTAMPTZ;
  v_package_id    UUID;
  v_cn_id         UUID;
  v_cn_status     TEXT;
  v_cn_amount     NUMERIC;   -- ⟨FOLLOWUP⟩ the note's own amount
  v_cn_applied_inv UUID;
  v_cn_drawn      BOOLEAN;
  v_drawn_sum     NUMERIC;   -- ⟨FOLLOWUP⟩ sum of the debited-pending draws
  v_remainder     NUMERIC;   -- ⟨FOLLOWUP⟩ undrawn remainder returning to the pool
  v_paid_inv      UUID;      -- ⟨FOLLOWUP⟩ a live draw's invoice, for a re-applied note
BEGIN
  IF OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;

  SELECT ii.id, ii.amount, ii.invoice_id, i.parent_id, i.tenant_id, ii.student_name
  INTO   v_item_id, v_item_amount, v_invoice_id, v_parent_id, v_tenant_id, v_student_name
  FROM   invoice_items ii
  JOIN   invoices      i ON i.id = ii.invoice_id
  WHERE  ii.lesson_session_id = NEW.lesson_session_id
    AND  ii.student_id        = NEW.student_id
  LIMIT  1;

  IF v_item_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_tenant_id IS NULL THEN
    SELECT tenant_id INTO v_tenant_id FROM students WHERE id = NEW.student_id;
  END IF;

  IF v_student_name IS NULL THEN
    SELECT full_name INTO v_student_name FROM students WHERE id = NEW.student_id;
  END IF;

  -- ══ CORRECTION: billable → non-billable ═══════════════════════════════════
  IF OLD.status IN ('present', 'trial_paid')
     AND NEW.status NOT IN ('present', 'trial_paid')
  THEN
    SELECT pa.id, pa.amount, pa.reversed_at, pa.parent_package_id
    INTO   v_app_id, v_app_amount, v_app_reversed, v_package_id
    FROM   package_applications pa
    WHERE  pa.invoice_item_id = v_item_id
    ORDER BY (pa.reversed_at IS NULL) DESC, pa.applied_at
    LIMIT  1;

    IF v_app_id IS NOT NULL THEN
      IF v_app_reversed IS NULL THEN
        UPDATE package_applications
           SET reversed_at = NOW(),
               reversed_by = auth.uid()
         WHERE id = v_app_id
           AND reversed_at IS NULL;

        IF FOUND THEN
          UPDATE parent_packages
             SET value_remaining = value_remaining + v_app_amount
           WHERE id = v_package_id;
        END IF;
      END IF;
      RETURN NEW;
    END IF;

    -- FOR UPDATE (RISK 5 / lock): serialise against void_credit_note, which locks
    -- the note first — so a void cannot race this re-correction.
    SELECT id, status, amount INTO v_cn_id, v_cn_status, v_cn_amount
    FROM credit_notes WHERE invoice_item_id = v_item_id
    FOR UPDATE;

    IF v_cn_id IS NOT NULL THEN
      IF v_cn_status = 'reversed' THEN
        -- ⟨FOLLOWUP a⟩ A note voided-and-recovered as a debit: AUTO-UNWIND when the
        -- void is still fully reversible (every draw debited + PENDING), else CN002.
        IF EXISTS (SELECT 1 FROM credit_applications
                    WHERE credit_note_id = v_cn_id AND debited_at IS NOT NULL) THEN

          -- ⟨RISK 5 / lock — MANDATORY⟩ Take the balance row FOR UPDATE BEFORE any
          -- read below. Without it a concurrent fold (apply_credit_to_invoice, i.e.
          -- a billing run) or write_off can commit BETWEEN the reversibility check
          -- and the drawn-sum read: the guard passes on the pre-commit snapshot,
          -- the SUM reads 0 on the post-commit snapshot, and the note is re-credited
          -- IN FULL against a charge already billed/settled — a silent double refund.
          -- This lock serialises against apply's and write_off's own balance locks.
          PERFORM 1 FROM parent_tenant_balances
           WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id
           FOR UPDATE;

          -- Not fully reversible if ANY draw is folded (billed), written off, or is
          -- anything other than a debited-pending draw (an outstanding-reopen or a
          -- live never-debited draw — debited_at IS NULL). Keep CN002.
          IF EXISTS (
            SELECT 1 FROM credit_applications
             WHERE credit_note_id = v_cn_id
               AND (folded_at IS NOT NULL OR written_off_at IS NOT NULL OR debited_at IS NULL)
          ) THEN
            RAISE EXCEPTION
              'credit note % was voided and its charge has already been billed or settled; that charge must be reversed before this lesson can be re-corrected',
              v_cn_id USING ERRCODE = 'CN002';
          END IF;

          -- Fully reversible → un-void exactly. RISK 2: subtract the DRAWN sum,
          -- NEVER the note amount.
          SELECT COALESCE(SUM(amount), 0) INTO v_drawn_sum
            FROM credit_applications
           WHERE credit_note_id = v_cn_id
             AND debited_at IS NOT NULL AND folded_at IS NULL AND written_off_at IS NULL;

          -- 1. undo the debit posting
          UPDATE parent_tenant_balances
             SET debit_balance = debit_balance - v_drawn_sum, updated_at = NOW()
           WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id;

          -- 2. the draws become ordinary live draws again (they STAND on their
          --    paid invoices — that is why the note is 'applied', not re-credited).
          --    Clear ONLY the pending draws (RISK 5 belt: never a folded/written one).
          UPDATE credit_applications
             SET debited_at = NULL, debited_by = NULL
           WHERE credit_note_id = v_cn_id
             AND debited_at IS NOT NULL AND folded_at IS NULL AND written_off_at IS NULL;

          -- 3. the undrawn remainder returns to the pool
          v_remainder := v_cn_amount - v_drawn_sum;
          IF v_remainder > 0 THEN
            INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
            VALUES (v_parent_id, v_tenant_id, v_remainder)
            ON CONFLICT (parent_id, tenant_id) DO UPDATE
              SET credit_balance = parent_tenant_balances.credit_balance + EXCLUDED.credit_balance,
                  updated_at = NOW();
          END IF;

          -- 4. restore the note. RISK 1: a partially-drawn note goes back to
          --    'available' or its remainder is unspendable. RISK 8: a fully-drawn
          --    note gets its applied_to_invoice_id / applied_at back.
          SELECT invoice_id INTO v_paid_inv
            FROM credit_applications
           WHERE credit_note_id = v_cn_id AND reversed_at IS NULL
           ORDER BY applied_at DESC NULLS LAST
           LIMIT 1;

          UPDATE credit_notes
             SET status                = CASE WHEN v_remainder > 0 THEN 'available' ELSE 'applied' END,
                 original_status       = OLD.status,
                 corrected_status      = NEW.status,
                 reason                = NEW.edit_reason,
                 issued_at             = NOW(),
                 reversed_at           = NULL,
                 reversed_by           = NULL,
                 email_sent_at         = NULL,
                 applied_to_invoice_id = CASE WHEN v_remainder > 0 THEN NULL ELSE v_paid_inv END,
                 applied_at            = CASE WHEN v_remainder > 0 THEN NULL ELSE NOW() END
           WHERE id = v_cn_id;

          RETURN NEW;
        END IF;

        -- (not debited) — the existing re-activation, unchanged.
        UPDATE credit_notes
           SET status                = 'available',
               original_status       = OLD.status,
               corrected_status      = NEW.status,
               reason                = NEW.edit_reason,
               issued_at             = NOW(),
               reversed_at           = NULL,
               reversed_by           = NULL,
               email_sent_at         = NULL,
               applied_to_invoice_id = NULL,
               applied_at            = NULL
         WHERE id = v_cn_id;

        INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
        VALUES (v_parent_id, v_tenant_id, v_item_amount)
        ON CONFLICT (parent_id, tenant_id) DO UPDATE
          SET credit_balance = parent_tenant_balances.credit_balance + EXCLUDED.credit_balance,
              updated_at = NOW();
      END IF;
      RETURN NEW;
    END IF;

    v_ref := next_credit_note_ref(v_tenant_id);

    INSERT INTO credit_notes (
      reference_number, parent_id, student_id, student_name, invoice_id,
      invoice_item_id, lesson_session_id, amount, original_status,
      corrected_status, status, reason, issued_at, tenant_id
    ) VALUES (
      v_ref, v_parent_id, NEW.student_id, v_student_name, v_invoice_id,
      v_item_id, NEW.lesson_session_id, v_item_amount, OLD.status, NEW.status,
      'available', NEW.edit_reason, NOW(), v_tenant_id
    );

    INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
    VALUES (v_parent_id, v_tenant_id, v_item_amount)
    ON CONFLICT (parent_id, tenant_id) DO UPDATE
      SET credit_balance = parent_tenant_balances.credit_balance + EXCLUDED.credit_balance,
          updated_at = NOW();

  -- ══ UN-CORRECTION: non-billable → billable ════════════════════════════════
  ELSIF OLD.status NOT IN ('present', 'trial_paid')
        AND NEW.status IN ('present', 'trial_paid')
  THEN
    SELECT id, status, applied_to_invoice_id
      INTO v_cn_id, v_cn_status, v_cn_applied_inv
    FROM credit_notes
    WHERE invoice_item_id = v_item_id AND status <> 'reversed'
    FOR UPDATE;

    IF v_cn_id IS NULL THEN
      RETURN NEW;
    END IF;

    SELECT EXISTS (SELECT 1 FROM credit_applications ca
                    WHERE ca.credit_note_id = v_cn_id
                      AND ca.reversed_at IS NULL)
    INTO v_cn_drawn;

    IF v_cn_drawn OR v_cn_status <> 'available' OR v_cn_applied_inv IS NOT NULL THEN
      RAISE EXCEPTION
        'credit note % for this lesson has already been applied to an invoice; it must be reversed manually before this lesson can be un-corrected',
        v_cn_id
        USING ERRCODE = 'CN001';
    END IF;

    UPDATE credit_notes
       SET status = 'reversed', reversed_at = NOW(), reversed_by = auth.uid()
     WHERE id = v_cn_id;

    UPDATE parent_tenant_balances
       SET credit_balance = credit_balance - v_item_amount, updated_at = NOW()
     WHERE parent_id = v_parent_id AND tenant_id = v_tenant_id;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.holiday_reconcile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_dates DATE[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT ls.session_date) INTO v_dates
    FROM newtab n JOIN lesson_sessions ls ON ls.id = n.lesson_session_id
    WHERE n.status = 'holiday';
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT ls.session_date) INTO v_dates
    FROM oldtab o JOIN lesson_sessions ls ON ls.id = o.lesson_session_id
    WHERE o.status = 'holiday';
  ELSE  -- UPDATE
    SELECT array_agg(DISTINCT d) INTO v_dates FROM (
      SELECT ls.session_date AS d FROM newtab n JOIN lesson_sessions ls ON ls.id = n.lesson_session_id WHERE n.status = 'holiday'
      UNION
      SELECT ls.session_date     FROM oldtab o JOIN lesson_sessions ls ON ls.id = o.lesson_session_id WHERE o.status = 'holiday'
    ) u;
  END IF;

  IF v_dates IS NOT NULL THEN
    PERFORM apply_holiday_reconcile(v_dates);
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.holiday_reconcile_on_activation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_dates DATE[];
BEGIN
  IF NOT (
       (TG_OP = 'INSERT' AND NEW.status = 'active')
    OR (TG_OP = 'UPDATE' AND NEW.status = 'active' AND OLD.status IS DISTINCT FROM NEW.status)
  ) THEN
    RETURN NULL;
  END IF;

  -- Holiday dates already inside this package's NOMINAL window, for its parent's
  -- children, in a class of a covered category.
  SELECT array_agg(DISTINCT ls.session_date) INTO v_dates
  FROM attendance a
  JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
  JOIN classes c          ON c.id  = ls.class_id
  JOIN parent_students ps ON ps.student_id = a.student_id AND ps.parent_id = NEW.parent_id
  WHERE a.status = 'holiday'
    AND c.tenant_id = NEW.tenant_id  -- the resolver is tenant-scoped; don't collect another business's dates
    AND ls.session_date >= NEW.start_date
    AND ls.session_date <  COALESCE(NEW.carried_over_start, NEW.start_date) + (NEW.validity_weeks * 7)
    AND (NEW.category_id IS NULL OR c.category_id = NEW.category_id);

  IF v_dates IS NOT NULL THEN
    PERFORM apply_holiday_reconcile(v_dates);
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.markable_floor(p_tenant_id uuid)
 RETURNS date
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT LEAST(
    session_window_start(),
    COALESCE(
      -- The month after the latest month this business has sealed. to_date on
      -- a 'YYYY-MM' CHAR(7) lands on the 1st, so +1 month is the 1st of the
      -- next one. MAX over a text column is safe here precisely because the
      -- format is zero-padded and fixed-width: lexical order is chronological.
      (SELECT (to_date(MAX(bp.billing_month), 'YYYY-MM') + INTERVAL '1 month')::date
         FROM billing_periods bp
        WHERE bp.tenant_id = p_tenant_id),
      -- Nothing sealed: the business has never billed, so nothing it recorded
      -- can have been locked out — but the window still must not open before
      -- the business existed. Singapore-local, like every other date here (§7.7).
      (SELECT (t.created_at AT TIME ZONE 'Asia/Singapore')::date
         FROM tenants t
        WHERE t.id = p_tenant_id)
    )
  )
$function$;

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
         -- THE draw order (D5): the child's own package first, then FIFO by expiry. Callers order by this, only.
         (row_number() OVER (ORDER BY (pp.student_id IS NULL), pp.expires_on, pp.confirmed_at, pp.id))::integer
    FROM les
    JOIN parent_packages pp ON pp.tenant_id = les.tenant_id
   WHERE pp.status = 'active'
     AND pp.parent_id IN (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = p_student)
     AND (pp.student_id IS NULL OR pp.student_id = p_student)
     AND (pp.category_id IS NULL OR pp.category_id = les.category_id)
     AND les.session_date >= pp.start_date
     AND les.session_date <= pp.expires_on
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

CREATE OR REPLACE FUNCTION public.package_draw_for(p_session uuid, p_student uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_pkg  UUID;
  v_rate NUMERIC;
  v_date DATE;
  v_app  UUID;
BEGIN
  -- Lock EVERY candidate in the one fixed order first (two coaches marking siblings at once can neither
  -- overdraw nor deadlock), then choose against the post-lock balances.
  PERFORM 1
     FROM parent_packages pp
    WHERE pp.id IN (SELECT c.package_id FROM package_candidates_for(p_session, p_student) c)
    ORDER BY pp.expires_on, pp.confirmed_at, pp.id
      FOR UPDATE;

  SELECT c.package_id, c.rate, c.lesson_date
    INTO v_pkg, v_rate, v_date
    FROM package_candidates_for(p_session, p_student) c
   WHERE c.value_remaining >= c.rate
   ORDER BY c.draw_rank
   LIMIT 1;

  IF v_pkg IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO package_applications (parent_package_id, amount, lesson_session_id, student_id, lesson_date)
  VALUES (v_pkg, v_rate, p_session, p_student, v_date)
  RETURNING id INTO v_app;

  UPDATE parent_packages SET value_remaining = value_remaining - v_rate WHERE id = v_pkg;
  RETURN v_app;
END;
$function$;

CREATE OR REPLACE FUNCTION public.package_live_balances()
 RETURNS TABLE(parent_package_id uuid, parent_id uuid, tenant_id uuid, name text, category_id uuid, rate_per_lesson numeric, lesson_count integer, total_value numeric, expires_on date, value_remaining numeric, live_value_remaining numeric, live_lessons_remaining integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  -- Every lesson a package pays for is drawn AT MARKING, so the stored balance IS the live one. The simulation of
  -- un-invoiced lessons this used to run served only the removed pay-at-the-run matcher. Invoker rights (RLS
  -- scopes the rows), FIFO order and the RETURNS TABLE shape are unchanged, so every caller reads it as before.
  SELECT pp.id, pp.parent_id, pp.tenant_id, pp.name, pp.category_id,
         pp.rate_per_lesson, pp.lesson_count, pp.total_value, pp.expires_on,
         pp.value_remaining,
         pp.value_remaining,
         floor(pp.value_remaining / pp.rate_per_lesson)::integer
    FROM parent_packages pp
   WHERE pp.status = 'active'
   ORDER BY pp.expires_on, pp.confirmed_at, pp.id
$function$;

CREATE OR REPLACE FUNCTION public.pin_student_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     AND current_user = 'authenticated' THEN
    RAISE EXCEPTION
      'A student cannot be moved between businesses directly. Use reassign_student_tenant().'
      USING ERRCODE = 'check_violation';
  END IF;

  -- created_by feeds students_update's own USING clause, so letting a client
  -- rewrite it would let them grant themselves permission on the row.
  IF NEW.created_by IS DISTINCT FROM OLD.created_by
     AND current_user = 'authenticated' THEN
    RAISE EXCEPTION
      'students.created_by is not client-writable — it is part of the row''s own access rule.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_reassign_owner(p_tenant_id uuid, p_new_owner_profile_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_old_owner UUID;
  v_target    profiles%ROWTYPE;
  v_full      UUID;
BEGIN
  -- THE GATE, first act. Platform admin only — decision 2: no self-service.
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'only the platform admin may reassign a business''s owner';
  END IF;

  -- FOR UPDATE: serializes concurrent transfers of the same tenant, so the
  -- audit rows' old_value → new_value chain always replays to true history.
  -- Without it, two racing calls both record the original owner as old_value.
  SELECT owner_profile_id INTO v_old_owner
    FROM tenants WHERE id = p_tenant_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such business';
  END IF;

  -- Idempotent: already the owner → nothing to do, no audit row. The API-less
  -- UI path retries freely (the deactivate_admin precedent, 20260806000100).
  IF v_old_owner = p_new_owner_profile_id THEN
    RETURN;
  END IF;

  -- The target must be a LIVE admin of THAT business. v_old_owner may be NULL
  -- (owner's auth account deleted → ON DELETE SET NULL) — that is the
  -- lost-owner case this RPC exists for, and it needs no special arm.
  SELECT * INTO v_target FROM profiles
   WHERE id = p_new_owner_profile_id
     AND role = 'tenant_admin'
     AND tenant_id = p_tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the new owner must be an admin of that business';
  END IF;
  IF v_target.admin_disabled_at IS NOT NULL THEN
    RAISE EXCEPTION
      'that admin is deactivated — reactivate them before making them owner';
  END IF;

  -- Passes guard_tenants_owner: current_user is postgres inside a definer
  -- function (§7.38). This UPDATE is the entire transfer; everything downstream
  -- (overview, resend-invite) keys on the column.
  UPDATE tenants SET owner_profile_id = p_new_owner_profile_id
   WHERE id = p_tenant_id;

  -- P6 (20260927000300): the outgoing owner stays a co-admin on Full admin.
  IF v_old_owner IS NOT NULL THEN
    SELECT id INTO v_full FROM tenant_roles
     WHERE tenant_id = p_tenant_id AND standard_key = 'full_admin';
    IF v_full IS NULL THEN
      RAISE EXCEPTION 'this business has no "Full admin" role for the outgoing owner — recreate it first';
    END IF;
    UPDATE profiles SET admin_role_id = v_full
     WHERE id = v_old_owner AND role = 'tenant_admin' AND admin_role_id IS NULL;
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (auth.uid(), 'owner_reassigned', 'Tenant', p_tenant_id,
          jsonb_build_object('owner_profile_id', v_old_owner),
          jsonb_build_object('owner_profile_id', p_new_owner_profile_id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.profiles_admin_role_shape()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.role IS DISTINCT FROM 'tenant_admin' THEN
    NEW.admin_role_id := NULL;          -- remove_admin_role (→ coach) drops the role
  ELSIF NEW.admin_role_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM tenant_roles WHERE id = NEW.admin_role_id AND tenant_id = NEW.tenant_id) THEN
    RAISE EXCEPTION 'that role belongs to a different business' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.reactivate_coach(p_coach_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_coach coaches%ROWTYPE;
BEGIN
  SELECT * INTO v_coach FROM coaches WHERE id = p_coach_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such coach';
  END IF;

  IF NOT has_admin_area(v_coach.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'not permitted to manage coaches for this business';
  END IF;

  IF v_coach.disabled_at IS NULL THEN
    RETURN; -- idempotent: already active, nothing to do, no audit row
  END IF;

  UPDATE coaches SET disabled_at = NULL WHERE id = p_coach_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (auth.uid(), 'coach_reactivated', 'Coach', p_coach_id,
          jsonb_build_object('disabled_at', v_coach.disabled_at),
          jsonb_build_object('disabled_at', NULL));
END;
$function$;

CREATE OR REPLACE FUNCTION public.reassign_student_tenant(p_student_id uuid, p_tenant_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor  UUID := auth.uid();
  v_old    JSONB;
  v_parent UUID;
BEGIN
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'only the platform admin may move a student between businesses';
  END IF;

  SELECT to_jsonb(s) INTO v_old FROM students s WHERE s.id = p_student_id;
  IF v_old IS NULL THEN
    RAISE EXCEPTION 'student not found';
  END IF;

  -- Single-child packages (20261010000100): a one-child package cannot follow its
  -- child to another business (its draws, price and reference are this one's).
  IF EXISTS (SELECT 1 FROM parent_packages
              WHERE student_id = p_student_id AND status IN ('active', 'pending')) THEN
    RAISE EXCEPTION 'This child holds a one-child package — reassign, refund or cancel their package first';
  END IF;

  UPDATE student_class_enrolments
     SET is_active = FALSE, unenrolled_at = app_now()
   WHERE student_id = p_student_id AND is_active;

  -- level_id = NULL alongside the tenant change: tenant A's level ladder is
  -- meaningless at B, and leaving it set makes trg_student_level_tenant refuse
  -- the whole move (see header #1). B's admin re-levels the student.
  UPDATE students
     SET tenant_id = p_tenant_id,
         assignment_status = 'unassigned',
         level_id = NULL,
         updated_at = NOW()  -- clock: stamp
   WHERE id = p_student_id;

  -- Give every linked parent a membership at B so the family can see the child
  -- they now own. Zero parents (an admin-created child) is a clean no-op.
  FOR v_parent IN
    SELECT parent_id FROM parent_students WHERE student_id = p_student_id
  LOOP
    IF EXISTS (
      SELECT 1 FROM parent_tenants
       WHERE parent_id = v_parent AND tenant_id = p_tenant_id
    ) THEN
      -- Membership exists — reactivate it if a previous offboarding left it
      -- inactive, or the pickers and billing grouping (which filter is_active)
      -- would keep the family invisible at B. Does not fire the offboard guard.
      UPDATE parent_tenants
         SET is_active = TRUE, inactivated_at = NULL
       WHERE parent_id = v_parent
         AND tenant_id = p_tenant_id
         AND NOT is_active;
    ELSE
      -- ON CONFLICT DO NOTHING (never DO UPDATE) so two concurrent moves of
      -- siblings sharing a parent cannot race to a unique violation on
      -- (parent_id, tenant_id). §7.57 does not apply — nothing is UPDATEd on
      -- conflict, so there is no upsert-resolved update to govern.
      INSERT INTO parent_tenants (parent_id, tenant_id)
      VALUES (v_parent, p_tenant_id)
      ON CONFLICT (parent_id, tenant_id) DO NOTHING;
    END IF;
  END LOOP;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value, tenant_id)
  VALUES (v_actor, 'student_tenant_reassigned', 'Student', p_student_id, v_old,
          (SELECT to_jsonb(s) FROM students s WHERE s.id = p_student_id),
          p_tenant_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_audit_log_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_derived UUID;
BEGIN
  v_derived := audit_log_tenant_of(NEW.entity_type, NEW.entity_id);

  IF v_derived IS NOT NULL THEN
    -- Derived wins. The client never had a legitimate say here.
    NEW.tenant_id := v_derived;
  ELSIF NEW.tenant_id IS NULL THEN
    RAISE EXCEPTION
      'audit_log: cannot determine the business for % %. A row with no '
      'tenant_id is invisible to the business it describes (20260804000300).',
      NEW.entity_type, NEW.entity_id;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_class_terms(p_class_id uuid, p_title text, p_day_of_week day_of_week, p_start_time time without time zone, p_end_time time without time zone, p_location_name text, p_price_per_lesson numeric, p_coach_id uuid, p_effective_from date DEFAULT NULL::date, p_correct_in_place boolean DEFAULT false, p_location_address text DEFAULT NULL::text, p_location_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor    UUID := auth.uid();
  v_tenant   UUID;
  v_from     DATE := COALESCE(p_effective_from, today_sg());
  v_cur      RECORD;
  v_old      JSONB;
  v_month    TEXT;
  v_row_from DATE;
  v_row_month TEXT;
  v_since    TEXT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  v_tenant := class_tenant(p_class_id);
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'class not found';
  END IF;
  -- 20260927000500: additive area checks, one per group that actually
  -- changes (ROLES_PERMISSIONS_PLAN.md §5.3 2). The platform admin keeps its
  -- arm (P7). A call that changes nothing still needs one of the two.
  IF NOT is_platform_admin() THEN
    IF NOT (has_admin_area(v_tenant, 'operations', 'edit') OR has_admin_area(v_tenant, 'pricing', 'edit')) THEN
      RAISE EXCEPTION 'not permitted to edit this class';
    END IF;
    IF EXISTS (SELECT 1 FROM classes c WHERE c.id = p_class_id AND (
             c.title       IS DISTINCT FROM p_title
          OR c.day_of_week IS DISTINCT FROM p_day_of_week
          OR c.start_time  IS DISTINCT FROM p_start_time
          OR c.end_time    IS DISTINCT FROM p_end_time
          OR c.coach_id    IS DISTINCT FROM p_coach_id
          OR (p_location_id IS NOT NULL AND c.location_id IS DISTINCT FROM p_location_id)))
       AND NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
      RAISE EXCEPTION 'your role can change this class''s price but not its schedule, coach or location';
    END IF;
    IF (SELECT r.price_per_lesson FROM class_rate_on(p_class_id, COALESCE(p_effective_from, today_sg())) r)
         IS DISTINCT FROM p_price_per_lesson
       AND NOT has_admin_area(v_tenant, 'pricing', 'edit') THEN
      RAISE EXCEPTION 'your role can change this class''s schedule but not its price';
    END IF;
  END IF;

  IF p_price_per_lesson IS NULL OR p_price_per_lesson < 0 THEN
    RAISE EXCEPTION 'price per lesson must be zero or more';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM coaches c WHERE c.id = p_coach_id AND c.tenant_id = v_tenant
  ) THEN
    RAISE EXCEPTION 'that coach does not belong to this business';
  END IF;

  IF p_coach_id IS DISTINCT FROM (SELECT c.coach_id FROM classes c WHERE c.id = p_class_id)
     AND EXISTS (
       SELECT 1 FROM class_shadow_coaches s
        WHERE s.class_id = p_class_id
          AND s.coach_id = p_coach_id
          AND s.effective_to IS NULL)
  THEN
    RAISE EXCEPTION
      'that coach is currently shadowing this class — end their shadow '
      'assignment first, then hand the class over. Their past shadow pay is '
      'kept either way.';
  END IF;

  IF v_from > today_sg() THEN
    RAISE EXCEPTION 'terms cannot start in the future (got %)', v_from;
  END IF;

  SELECT to_jsonb(c) INTO v_old FROM classes c WHERE c.id = p_class_id;

  -- The free-text columns are gone; location is set by FK only.  A NULL
  -- p_location_id (an old 11-arg positional caller) leaves the location unchanged.
  UPDATE classes
     SET title            = p_title,
         day_of_week      = p_day_of_week,
         start_time       = p_start_time,
         end_time         = p_end_time,
         location_id      = COALESCE(p_location_id, location_id),
         coach_id         = p_coach_id,
         updated_at       = NOW()  -- clock: stamp
   WHERE id = p_class_id;

  SELECT r.price_per_lesson, r.paid_coach_id
    INTO v_cur
    FROM class_rate_on(p_class_id, v_from) r;

  IF v_cur.price_per_lesson IS NOT DISTINCT FROM p_price_per_lesson
     AND v_cur.paid_coach_id IS NOT DISTINCT FROM p_coach_id THEN
    RETURN;
  END IF;

  v_month := to_char(v_from, 'YYYY-MM');

  IF EXISTS (
    SELECT 1 FROM billing_periods bp
     WHERE bp.tenant_id = v_tenant AND bp.billing_month >= v_month
  ) THEN
    RAISE EXCEPTION
      'cannot change terms from % — % or a later month has already been '
      'invoiced and sealed. Issue a credit note instead.', v_from, v_month;
  END IF;

  IF EXISTS (
    SELECT 1 FROM coach_payouts cp
     WHERE cp.tenant_id = v_tenant AND cp.status = 'paid'
       AND cp.period_month >= v_month
  ) THEN
    RAISE EXCEPTION
      'cannot change terms from % — a coach payout for % or later has already '
      'been paid. The correction will surface as an adjustment instead.',
      v_from, v_month;
  END IF;

  -- 20261212000100 (BACKLOG Wave 10 #11): a CORRECTION rewrites the row in
  -- force on v_from, which may have started long before v_month — the guards
  -- above see only v_month. Refuse when that row covers a sealed billing month
  -- or a paid coach-payout month; a typo fix on a row started after the last
  -- billed month still goes through. No row at all: the UPDATE below is a no-op.
  IF p_correct_in_place THEN
    SELECT MAX(r.effective_from) INTO v_row_from
      FROM class_rates r
     WHERE r.class_id = p_class_id AND r.effective_from <= v_from;
    v_row_month := to_char(v_row_from, 'YYYY-MM');
    -- seed_class_rate() dates a class's first row 2000-01-01; never show that.
    v_since := CASE WHEN v_row_from = DATE '2000-01-01' THEN 'the class was created'
                    ELSE sg_date_label(v_row_from, 'DD Mon YYYY') END;

    IF v_row_from IS NOT NULL AND EXISTS (
      SELECT 1 FROM billing_periods bp
       WHERE bp.tenant_id = v_tenant AND bp.billing_month >= v_row_month
    ) THEN
      RAISE EXCEPTION
        'cannot fix this as a mistake — the current price and coach have applied since %, '
        'and a month since then has already been invoiced and sealed. Choose '
        '"A change from today" instead, so billed months keep their price.',
        v_since;
    END IF;

    IF v_row_from IS NOT NULL AND EXISTS (
      SELECT 1 FROM coach_payouts cp
       WHERE cp.tenant_id = v_tenant AND cp.status = 'paid'
         AND cp.period_month >= v_row_month
    ) THEN
      RAISE EXCEPTION
        'cannot fix this as a mistake — the current terms have applied since %, '
        'and a coach payout since then has already been paid. Choose '
        '"A change from today" instead, so paid months keep their terms.',
        v_since;
    END IF;
  END IF;

  IF p_correct_in_place THEN
    UPDATE class_rates r
       SET price_per_lesson = p_price_per_lesson,
           paid_coach_id    = p_coach_id
     WHERE r.class_id = p_class_id
       AND r.effective_from = v_row_from;  -- the row the guard above checked
  ELSE
    INSERT INTO class_rates (class_id, price_per_lesson, paid_coach_id, effective_from)
    VALUES (p_class_id, p_price_per_lesson, p_coach_id, v_from)
    ON CONFLICT (class_id, effective_from)
    DO UPDATE SET price_per_lesson = EXCLUDED.price_per_lesson,
                  paid_coach_id    = EXCLUDED.paid_coach_id;
  END IF;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value, tenant_id)
  VALUES (
    v_actor,
    CASE WHEN p_correct_in_place THEN 'class_terms_corrected'
         ELSE 'class_terms_changed' END,
    'Class',
    p_class_id,
    v_old,
    jsonb_build_object(
      'effective_from',   v_from,
      'price_per_lesson', p_price_per_lesson,
      'paid_coach_id',    p_coach_id,
      'class',            (SELECT to_jsonb(c) FROM classes c WHERE c.id = p_class_id)
    ),
    v_tenant
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_referral_reward()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_became_active boolean;
  v_reward        referral_rewards%ROWTYPE;
  v_ref           referrals%ROWTYPE;
  v_same_house    boolean;
  v_expiry        timestamptz;
BEGIN
  -- A carried-over package settles no reward and converts no referral (D6).
  IF NEW.carried_over_start IS NOT NULL THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_became_active := (NEW.status = 'active');
  ELSE
    v_became_active := (NEW.status = 'active' AND OLD.status <> 'active');
  END IF;

  -- (a) Reserved reward settles when its package goes active. ⚠ RISK 13 — a
  -- reward that EXPIRED while reserved settles as 'expired' and the discount is
  -- zeroed ONLY on an unclaimed row; a claimed row keeps the price it was paid
  -- (§7.159 family — never re-price a paid_claimed_at row).
  IF NEW.referral_reward_id IS NOT NULL AND v_became_active THEN
    SELECT * INTO v_reward FROM referral_rewards
      WHERE id = NEW.referral_reward_id FOR UPDATE;
    IF v_reward.status = 'reserved' THEN
      IF v_reward.expires_at IS NOT NULL AND v_reward.expires_at <= app_now()
         AND NEW.paid_claimed_at IS NULL THEN
        UPDATE referral_rewards SET status = 'expired' WHERE id = v_reward.id;
        UPDATE parent_packages
           SET discount_amount = 0, amount_payable = total_value, referral_reward_id = NULL
         WHERE id = NEW.id;
      ELSE
        UPDATE referral_rewards
           SET status = 'used', used_package_id = NEW.id, used_at = now()  -- clock: stamp
         WHERE id = v_reward.id;
      END IF;
    END IF;
  END IF;

  -- (b) A pending row that is cancelled (parent cancel, or supersede) releases
  -- its reserved reward back to available (or expired). The reserved_package_id
  -- guard is the RISK 4 safety: if apply_referral_reward re-pointed the reward
  -- to a newer row, this WHERE does not match and the reward is NOT released.
  IF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'cancelled'
     AND NEW.referral_reward_id IS NOT NULL THEN
    UPDATE referral_rewards
       SET status = CASE WHEN expires_at IS NOT NULL AND expires_at <= app_now()
                         THEN 'expired' ELSE 'available' END,
           reserved_package_id = NULL
     WHERE id = NEW.referral_reward_id
       AND status = 'reserved'
       AND reserved_package_id = NEW.id;
  END IF;

  -- (c) Conversion — the referee's first package goes active. Once per referral
  -- (the pending→converted transition is the idempotency guard). ⚠ RISK 1 — a
  -- shared student / phone / postal_code voids it as same_household with no
  -- reward; the admin's manual Grant is the override.
  IF v_became_active THEN
    SELECT * INTO v_ref FROM referrals
      WHERE referee_parent_id = NEW.parent_id
        AND tenant_id = NEW.tenant_id
        AND status = 'pending'
      FOR UPDATE;
    IF FOUND THEN
      v_same_house := (
        EXISTS (
          SELECT 1 FROM parent_students a
          JOIN parent_students b ON a.student_id = b.student_id
          WHERE a.parent_id = v_ref.referrer_parent_id
            AND b.parent_id = v_ref.referee_parent_id
        )
        OR EXISTS (
          SELECT 1
          FROM parents pa1 JOIN profiles pr1 ON pr1.id = pa1.profile_id
          JOIN parents pa2 ON pa2.id = v_ref.referee_parent_id
          JOIN profiles pr2 ON pr2.id = pa2.profile_id
          WHERE pa1.id = v_ref.referrer_parent_id
            AND pr1.phone IS NOT NULL AND pr1.phone = pr2.phone
        )
        OR EXISTS (
          SELECT 1 FROM parents pa1 JOIN parents pa2 ON pa2.id = v_ref.referee_parent_id
          WHERE pa1.id = v_ref.referrer_parent_id
            AND pa1.postal_code IS NOT NULL AND pa1.postal_code = pa2.postal_code
        )
      );

      IF v_same_house THEN
        UPDATE referrals
           SET status = 'void', void_reason = 'same_household'
         WHERE id = v_ref.id;
      ELSE
        UPDATE referrals
           SET status = 'converted', converted_package_id = NEW.id, converted_at = now()  -- clock: stamp
         WHERE id = v_ref.id;

        SELECT CASE WHEN t.referral_reward_expiry_days IS NULL THEN NULL
                    ELSE app_now() + (t.referral_reward_expiry_days || ' days')::interval END
          INTO v_expiry
          FROM tenants t WHERE t.id = NEW.tenant_id;

        INSERT INTO referral_rewards (tenant_id, parent_id, kind, referral_id, expires_at)
        VALUES (NEW.tenant_id, v_ref.referrer_parent_id, 'referrer', v_ref.id, v_expiry);
      END IF;
    END IF;
  END IF;

  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.supersede_open_package_offer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- A new pending request (from either side) or a direct active sale closes the
  -- family's open UNCLAIMED admin offer, so a family never holds two live pay
  -- links. It NEVER touches a parent's own pending request (offered_by IS NULL)
  -- nor an offer the family already PAID (paid_claimed_at IS NOT NULL — RISK 1:
  -- cancelled is terminal, and the PKG- reference on the bank statement must
  -- stay live). DEFINER so the lifecycle pins do not reject the system's own
  -- write; explicit tenant/parent scoping because DEFINER bypasses RLS.
  -- AFTER INSERT only: it never fires on UPDATE, so its own UPDATE cannot
  -- re-enter it (§7.57).
  -- Single-child packages (20261010000100): only the SAME audience's offer (the
  -- family, or one child). This predicate is apply_referral_reward()'s handoff
  -- arm — change both or neither (RISK 3).
  IF NEW.status IN ('pending', 'active') THEN
    UPDATE parent_packages
       SET status        = 'cancelled',
           cancelled_at  = COALESCE(cancelled_at, now()),  -- clock: stamp
           superseded_by = NEW.id
     WHERE tenant_id       = NEW.tenant_id
       AND parent_id       = NEW.parent_id
       AND student_id      IS NOT DISTINCT FROM NEW.student_id
       AND id             <> NEW.id
       AND status          = 'pending'
       AND offered_by      IS NOT NULL
       AND paid_claimed_at IS NULL;
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.suspend_tenant(p_tenant_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant tenants%ROWTYPE;
BEGIN
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'not permitted to suspend a business';
  END IF;

  -- FOR UPDATE: serializes concurrent suspends, so the idempotency check and
  -- the audit row cannot race.
  SELECT * INTO v_tenant FROM tenants WHERE id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such business';
  END IF;

  IF v_tenant.suspended_at IS NOT NULL THEN
    RETURN; -- idempotent: already suspended, nothing to do, no audit row
  END IF;

  UPDATE tenants SET suspended_at = NOW() WHERE id = p_tenant_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (auth.uid(), 'tenant_suspended', 'Tenant', p_tenant_id,
          jsonb_build_object('suspended_at', NULL),
          jsonb_build_object('suspended_at', NOW()));
END;
$function$;

CREATE OR REPLACE FUNCTION public.sync_class_display_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_class UUID := COALESCE(NEW.class_id, OLD.class_id);
  v_price NUMERIC;
BEGIN
  SELECT r.price_per_lesson INTO v_price
    FROM class_rates r
   WHERE r.class_id = v_class AND r.effective_from <= today_sg()
   ORDER BY r.effective_from DESC
   LIMIT 1;

  -- IS DISTINCT FROM: a no-op write would bump classes.updated_at on every
  -- rate insert, including the seeding one, for no change.
  UPDATE classes
     SET price_per_lesson = v_price
   WHERE id = v_class
     AND v_price IS NOT NULL
     AND price_per_lesson IS DISTINCT FROM v_price;

  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.unsuspend_tenant(p_tenant_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant tenants%ROWTYPE;
BEGIN
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'not permitted to unsuspend a business';
  END IF;

  SELECT * INTO v_tenant FROM tenants WHERE id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such business';
  END IF;

  IF v_tenant.suspended_at IS NULL THEN
    RETURN; -- idempotent: not suspended, nothing to do, no audit row
  END IF;

  UPDATE tenants SET suspended_at = NULL WHERE id = p_tenant_id;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id,
                         old_value, new_value)
  VALUES (auth.uid(), 'tenant_unsuspended', 'Tenant', p_tenant_id,
          jsonb_build_object('suspended_at', v_tenant.suspended_at),
          jsonb_build_object('suspended_at', NULL));
END;
$function$;
