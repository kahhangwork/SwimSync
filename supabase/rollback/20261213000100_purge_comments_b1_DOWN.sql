CREATE OR REPLACE FUNCTION public.add_child_or_claim(p_tenant_id uuid, p_full_name text, p_date_of_birth date, p_gender text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_mode add_child_mode DEFAULT 'check'::add_child_mode, p_candidate_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(outcome text, student_id uuid, candidates jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor    UUID := auth.uid();
  v_parent   UUID := current_parent_id();
  v_name     TEXT := btrim(COALESCE(p_full_name, ''));
  v_reason   TEXT;
  v_student  UUID;
  v_cands    JSONB;
  v_existing UUID;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF v_parent IS NULL THEN
    RAISE EXCEPTION 'only a parent can add a child';
  END IF;

  -- The guard that replaces the tenant pin. See the header.
  IF NOT parent_in_tenant(p_tenant_id) THEN
    RAISE EXCEPTION 'you have not joined that business';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'a name is required' USING ERRCODE = 'check_violation';
  END IF;

  -- 20261111000100 (contract): gender is required in EVERY mode — a claim carries it
  -- to the admin as claimed_gender. Blank counts as missing (p_gender is TEXT here).
  IF NULLIF(btrim(COALESCE(p_gender, '')), '') IS NULL THEN
    RAISE EXCEPTION 'a gender is required' USING ERRCODE = 'check_violation';
  END IF;

  -- ── The block (PARENT_CLAIM_PLAN decision 5) ─────────────────────────────
  -- While a claim is pending, this parent cannot re-add the same child. Without
  -- it, tapping Save again is a way straight round the popup.
  --
  -- ⚠ IS NOT DISTINCT FROM, NOT `=`. Half the children this feature exists for
  -- have no date of birth — that is precisely why students_identity_uniq lets
  -- their duplicate through. With `=`, a NULL dob makes the whole predicate
  -- NULL, the block silently never fires, and the bug returns.
  SELECT sc.id INTO v_existing
    FROM student_claims sc
   WHERE sc.parent_id = v_parent
     AND sc.tenant_id = p_tenant_id
     AND sc.status = 'pending'
     AND lower(btrim(sc.claimed_name)) = lower(v_name)
     AND sc.claimed_dob IS NOT DISTINCT FROM p_date_of_birth
   LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN QUERY SELECT 'already_pending'::TEXT, NULL::UUID, NULL::JSONB;
    RETURN;
  END IF;

  -- ── claim_confirmed / claim_unsure ───────────────────────────────────────
  IF p_mode IN ('claim_confirmed', 'claim_unsure') THEN
    IF p_candidate_id IS NULL THEN
      RAISE EXCEPTION 'which child are you claiming?' USING ERRCODE = 'check_violation';
    END IF;

    -- ⚠ NEVER TRUST THE CANDIDATE ID FROM THE CLIENT. Re-derive eligibility
    -- from find_student_candidates() rather than checking a couple of columns
    -- here: that function IS the definition of "a child this parent may claim"
    -- (unclaimed, this tenant, actually matching, not already pending), and a
    -- second hand-written copy of that rule would drift. Without this, a parent
    -- could post any student id they could guess.
    SELECT c.match_reason INTO v_reason
      FROM find_student_candidates(p_tenant_id, v_name, p_date_of_birth) c
     WHERE c.student_id = p_candidate_id;

    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'that child is not one you can claim';
    END IF;

    INSERT INTO student_claims (
      tenant_id, student_id, parent_id,
      claimed_name, claimed_dob, claimed_gender, claimed_notes,
      certainty, match_reason
    ) VALUES (
      p_tenant_id, p_candidate_id, v_parent,
      v_name, p_date_of_birth,
      NULLIF(btrim(COALESCE(p_gender, '')), ''),
      NULLIF(btrim(COALESCE(p_notes, '')), ''),
      (CASE WHEN p_mode = 'claim_confirmed' THEN 'confirmed' ELSE 'unsure' END)::claim_certainty,
      v_reason
    );

    INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
    VALUES (
      p_tenant_id, v_actor, 'student_claim_filed', 'Student', p_candidate_id,
      jsonb_build_object(
        'parent_id', v_parent, 'certainty', p_mode::TEXT,
        'match_reason', v_reason, 'claimed_name', v_name
      )
    );

    RETURN QUERY SELECT 'pending'::TEXT, p_candidate_id, NULL::JSONB;
    RETURN;
  END IF;

  -- ── check: look before creating ──────────────────────────────────────────
  IF p_mode = 'check' THEN
    SELECT jsonb_agg(to_jsonb(c)) INTO v_cands
      FROM find_student_candidates(p_tenant_id, v_name, p_date_of_birth) c;

    IF v_cands IS NOT NULL AND jsonb_array_length(v_cands) > 0 THEN
      -- INSERT NOTHING. The parent has not answered yet.
      RETURN QUERY SELECT 'candidates'::TEXT, NULL::UUID, v_cands;
      RETURN;
    END IF;
  END IF;

  -- ── create (no candidates, or the parent said "no") ──────────────────────
  -- ⚠ TRIPWIRE: everything below must stay byte-for-byte equivalent to what
  -- the app's plain INSERT did before this function existed. Same columns, same
  -- defaults, same friendly 23505. A parent whose child matches nothing must
  -- not be able to tell this slice shipped.
  BEGIN
    INSERT INTO students (
      full_name, date_of_birth, gender, notes,
      assignment_status, is_active, tenant_id, created_by
    ) VALUES (
      v_name, p_date_of_birth,
      -- gender is the gender_type ENUM, not text — cast explicitly. An unknown
      -- value raises here rather than being silently dropped.
      NULLIF(btrim(lower(COALESCE(p_gender, ''))), '')::gender_type,
      NULLIF(btrim(COALESCE(p_notes, '')), ''),
      'unassigned', TRUE, p_tenant_id, v_actor
    )
    RETURNING id INTO v_student;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION
      '% is already registered with this coach or school.', v_name
      USING ERRCODE = 'unique_violation';
  END;

  -- No ON CONFLICT clause, deliberately: the student was created two statements
  -- ago, so a link to them cannot already exist. It would also be AMBIGUOUS —
  -- `student_id` is both a column of parent_students and one of this function's
  -- OUT parameters, and a conflict target cannot tell them apart.
  INSERT INTO parent_students (parent_id, student_id) VALUES (v_parent, v_student);

  -- A deliberate "no, that is a different child" is worth recording: it is the
  -- moment a known duplicate is created on purpose, and the admin's detection
  -- list will surface the pair afterwards. The parent may be wrong.
  IF p_mode = 'create_anyway' THEN
    INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
    VALUES (
      p_tenant_id, v_actor, 'child_created_despite_candidates', 'Student', v_student,
      jsonb_build_object('parent_id', v_parent, 'claimed_name', v_name)
    );
  END IF;

  RETURN QUERY SELECT 'created'::TEXT, v_student, NULL::JSONB;
END;
$function$;

CREATE OR REPLACE FUNCTION public.approve_student_claim(p_claim_id uuid)
 RETURNS TABLE(student_id uuid, others_declined integer, dob_filled boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor   UUID := auth.uid();
  v_claim   student_claims%ROWTYPE;
  v_profile UUID;
  v_others  INT := 0;
  v_dob     BOOLEAN := FALSE;
  v_gender  BOOLEAN := FALSE;
  v_notes   BOOLEAN := FALSE;
  v_had_dob BOOLEAN;
  v_had_gen BOOLEAN;
  v_had_not BOOLEAN;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_claim FROM student_claims WHERE id = p_claim_id;
  IF v_claim.id IS NULL THEN
    RAISE EXCEPTION 'claim not found';
  END IF;

  IF NOT has_admin_area(v_claim.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may decide a claim';
  END IF;

  IF v_claim.status <> 'pending' THEN
    RAISE EXCEPTION 'that claim has already been decided';
  END IF;

  SELECT p.profile_id INTO v_profile FROM parents p WHERE p.id = v_claim.parent_id;
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'that parent account no longer exists';
  END IF;

  PERFORM link_invited_parent(v_profile, v_claim.student_id);

  -- What was MISSING before we touched it. Read first, so "we filled this" is
  -- a fact rather than an inference from the value afterwards.
  SELECT date_of_birth IS NULL, gender IS NULL, notes IS NULL
    INTO v_had_dob, v_had_gen, v_had_not
    FROM students WHERE id = v_claim.student_id;

  IF v_claim.claimed_dob IS NOT NULL AND v_had_dob THEN
    BEGIN
      UPDATE students SET date_of_birth = v_claim.claimed_dob
       WHERE id = v_claim.student_id AND date_of_birth IS NULL;
      v_dob := FOUND;
    EXCEPTION WHEN unique_violation THEN
      -- A third row already has that name and date. Keep the link, skip this.
      v_dob := FALSE;
    END;
  END IF;

  UPDATE students
     SET gender = COALESCE(
           gender,
           (CASE WHEN lower(btrim(COALESCE(v_claim.claimed_gender, '')))
                      IN ('male','female','other')
                 THEN lower(btrim(v_claim.claimed_gender))::gender_type END)
         ),
         notes  = COALESCE(notes, v_claim.claimed_notes)
   WHERE id = v_claim.student_id;

  v_gender := v_had_gen AND lower(btrim(COALESCE(v_claim.claimed_gender, '')))
                             IN ('male','female','other');
  v_notes  := v_had_not AND v_claim.claimed_notes IS NOT NULL;

  UPDATE student_claims
     SET status = 'approved', decided_at = NOW(), decided_by = v_actor,
         filled_dob = v_dob, filled_gender = v_gender, filled_notes = v_notes
   WHERE id = p_claim_id;

  WITH closed AS (
    UPDATE student_claims sc
       SET status = 'declined', decided_at = NOW()
     WHERE sc.student_id = v_claim.student_id
       AND sc.id <> p_claim_id
       AND sc.status = 'pending'
    RETURNING 1
  )
  SELECT count(*)::INT INTO v_others FROM closed;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
  VALUES (
    v_claim.tenant_id, v_actor, 'student_claim_approved', 'Student', v_claim.student_id,
    jsonb_build_object(
      'claim_id', p_claim_id, 'parent_id', v_claim.parent_id,
      'others_declined', v_others, 'dob_filled', v_dob,
      'gender_filled', v_gender, 'notes_filled', v_notes
    )
  );

  RETURN QUERY SELECT v_claim.student_id, v_others, v_dob;
END;
$function$;

CREATE OR REPLACE FUNCTION public.dismiss_student_claim(p_claim_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_parent UUID := current_parent_id();
  v_claim  student_claims%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_claim FROM student_claims WHERE id = p_claim_id;
  IF v_claim.id IS NULL THEN
    RAISE EXCEPTION 'claim not found';
  END IF;

  -- Their own claim only. student_claims has no UPDATE policy at all, so this
  -- gate is the whole boundary — the same arrangement as every other writer on
  -- this table.
  IF v_parent IS NULL OR v_claim.parent_id <> v_parent THEN
    RAISE EXCEPTION 'that is not your request';
  END IF;

  IF v_claim.status = 'pending' THEN
    RAISE EXCEPTION 'that request is still being checked by your coach';
  END IF;

  UPDATE student_claims SET dismissed_at = NOW() WHERE id = p_claim_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.find_roster_duplicates(p_tenant_id uuid, p_full_name text, p_phone text DEFAULT NULL::text, p_dob date DEFAULT NULL::date)
 RETURNS TABLE(student_id uuid, full_name text, parent_name text, is_active boolean, reason text, last_lesson date)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_phone TEXT := normalize_phone(p_phone);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  -- RULE 1. The whole boundary. Refuse, do not return empty. False for a coach
  -- and for a foreign-tenant admin.
  IF NOT has_admin_area(p_tenant_id, 'operations', 'view') THEN
    RAISE EXCEPTION 'not an admin of this business';
  END IF;

  RETURN QUERY
  WITH roster AS (
    -- RULE 2: this tenant only. Active AND inactive.
    SELECT s.id, s.full_name, s.date_of_birth, s.is_active,
           s.provisional_contact_phone
      FROM students s
     WHERE s.tenant_id = p_tenant_id
  ),
  -- Claiming parents of THIS tenant's students only (rule 2).
  parented AS (
    SELECT ps.student_id,
           pr.full_name              AS parent_name,
           normalize_phone(pr.phone) AS parent_phone
      FROM roster r
      JOIN parent_students ps ON ps.student_id = r.id
      JOIN parents         pa ON pa.id = ps.parent_id
      JOIN profiles        pr ON pr.id = pa.profile_id
  ),
  scored AS (
    SELECT r.id, r.full_name, r.is_active,
           (SELECT p.parent_name FROM parented p
             WHERE p.student_id = r.id
             ORDER BY p.parent_name LIMIT 1) AS parent_name,
           CASE
             -- Phone always wins, regardless of DOB. Either the child's own
             -- provisional contact number, or any claiming parent's account.
             WHEN v_phone IS NOT NULL AND (
                    normalize_phone(r.provisional_contact_phone) = v_phone
                    OR EXISTS (SELECT 1 FROM parented p
                                WHERE p.student_id = r.id
                                  AND p.parent_phone = v_phone)
                  )
               THEN 'phone'
             -- Name is the weaker signal, and a KNOWN different DOB kills it:
             -- two "Ethan Tan" born on different days are namesakes, not a dup.
             WHEN names_match(r.full_name, p_full_name)
              AND NOT (p_dob IS NOT NULL
                       AND r.date_of_birth IS NOT NULL
                       AND r.date_of_birth <> p_dob)
               THEN 'name'
             ELSE NULL
           END AS reason
      FROM roster r
  )
  SELECT
    sc.id,
    sc.full_name,
    sc.parent_name,
    sc.is_active,
    sc.reason,
    (SELECT max(ls.session_date)
       FROM attendance a
       JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
      WHERE a.student_id = sc.id)
  FROM scored sc
  WHERE sc.reason IS NOT NULL
  -- Strongest signal first, active before inactive, then name for stability.
  ORDER BY CASE sc.reason WHEN 'phone' THEN 1 ELSE 2 END,
           sc.is_active DESC,
           sc.full_name
  -- RULE 4.
  LIMIT 5;
END;
$function$;

CREATE OR REPLACE FUNCTION public.find_student_candidates(p_tenant_id uuid, p_full_name text, p_dob date DEFAULT NULL::date)
 RETURNS TABLE(student_id uuid, masked_name text, match_reason text, last_lesson date, class_title text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_parent UUID := current_parent_id();
  v_phone  TEXT;
  v_email  TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF v_parent IS NULL THEN
    RAISE EXCEPTION 'only a parent can look for their own child';
  END IF;

  IF NOT parent_in_tenant(p_tenant_id) THEN
    RAISE EXCEPTION 'you have not joined that business';
  END IF;

  SELECT normalize_phone(pr.phone), lower(btrim(pr.email))
    INTO v_phone, v_email
    FROM profiles pr WHERE pr.id = auth.uid();

  RETURN QUERY
  WITH unclaimed AS (
    SELECT s.*
      FROM students s
     WHERE s.tenant_id = p_tenant_id
       AND s.is_active
       AND NOT EXISTS (SELECT 1 FROM parent_students ps WHERE ps.student_id = s.id)
       AND NOT EXISTS (
         SELECT 1 FROM student_claims sc
          WHERE sc.student_id = s.id
            AND sc.parent_id = v_parent
            AND sc.status = 'pending'
       )
  ),
  scored AS (
    SELECT u.id,
           u.full_name,
           CASE
             WHEN v_email IS NOT NULL
              AND v_email <> ''
              AND lower(btrim(u.provisional_contact_email)) = v_email
               THEN 'email'
             WHEN v_phone IS NOT NULL
              AND normalize_phone(u.provisional_contact_phone) = v_phone
               THEN 'phone'
             WHEN p_dob IS NOT NULL
              AND u.date_of_birth = p_dob
              AND lower(btrim(u.full_name)) = lower(btrim(p_full_name))
               THEN 'name_dob'
             WHEN names_match(u.full_name, p_full_name)
              AND NOT (
                u.date_of_birth IS NOT NULL
                AND p_dob IS NOT NULL
                AND u.date_of_birth <> p_dob
              )
               THEN
                 -- Both sides have a number and they disagree: still offered
                 -- (it may be the child's other parent), but marked, ranked
                 -- last, and flagged to the admin. See the header.
                 CASE
                   WHEN v_phone IS NOT NULL
                    AND normalize_phone(u.provisional_contact_phone) IS NOT NULL
                    AND normalize_phone(u.provisional_contact_phone) <> v_phone
                     THEN 'name_only_phone_differs'
                   ELSE 'name_only'
                 END
             ELSE NULL
           END AS reason
      FROM unclaimed u
  )
  SELECT
    sc.id,
    (
      initcap((name_tokens(sc.full_name))[1]) || COALESCE(
        (SELECT string_agg(' ' || upper(left(t, 1)) || '.', '')
           FROM unnest((name_tokens(sc.full_name))[2:]) AS t),
        ''
      )
    )::TEXT,
    sc.reason,
    (SELECT max(ls.session_date)
       FROM attendance a
       JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
      WHERE a.student_id = sc.id),
    (SELECT c.title
       FROM attendance a
       JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
       JOIN classes c ON c.id = ls.class_id
      WHERE a.student_id = sc.id
      ORDER BY ls.session_date DESC
      LIMIT 1)
  FROM scored sc
  WHERE sc.reason IS NOT NULL
  ORDER BY CASE sc.reason
             WHEN 'email'    THEN 1
             WHEN 'phone'    THEN 2
             WHEN 'name_dob' THEN 3
             WHEN 'name_only' THEN 4
             ELSE 5
           END,
           sc.full_name
  LIMIT 3;
END;
$function$;

CREATE OR REPLACE FUNCTION public.link_invited_parent(p_profile_id uuid, p_student_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor   UUID := auth.uid();
  v_tenant  UUID;
  v_parent  UUID;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  -- The tenant comes from the STUDENT, never from the caller's input — same
  -- rule as add_unclaimed_student, and for the same reason: this is SECURITY
  -- DEFINER, so pin_student_tenant() does not apply.
  SELECT s.tenant_id INTO v_tenant FROM students s WHERE s.id = p_student_id;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'student not found';
  END IF;

  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may link a parent to this child';
  END IF;

  SELECT p.id INTO v_parent FROM parents p WHERE p.profile_id = p_profile_id;
  IF v_parent IS NULL THEN
    RAISE EXCEPTION 'that account is not a parent account';
  END IF;

  -- Already linked to THIS parent: a no-op. An invite resent, or an admin
  -- clicking twice, must not error — nothing about the desired state differs.
  IF EXISTS (
    SELECT 1 FROM parent_students ps
     WHERE ps.student_id = p_student_id AND ps.parent_id = v_parent
  ) THEN
    RETURN;
  END IF;

  -- Linked to SOMEBODY ELSE: refuse. Adding a second parent to a family is a
  -- real future case (parent_students is many-to-many — see BACKLOG household
  -- split billing), but it is not what an invite does, and silently attaching
  -- a stranger to an existing family is the worst outcome available here.
  --
  -- The two cases are separated deliberately. Collapsing them into one "already
  -- has a parent" refusal makes the harmless case (re-inviting the same person)
  -- fail, and collapsing them the other way lets the dangerous one through.
  IF EXISTS (SELECT 1 FROM parent_students ps WHERE ps.student_id = p_student_id) THEN
    RAISE EXCEPTION 'that child is already linked to a different parent account';
  END IF;

  INSERT INTO parent_tenants (parent_id, tenant_id)
  VALUES (v_parent, v_tenant)
  ON CONFLICT ON CONSTRAINT parent_tenants_parent_id_tenant_id_key DO NOTHING;

  INSERT INTO parent_students (parent_id, student_id)
  VALUES (v_parent, p_student_id)
  ON CONFLICT (parent_id, student_id) DO NOTHING;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (
    v_actor, 'unclaimed_student_linked_to_parent', 'Student', p_student_id,
    jsonb_build_object('parent_id', v_parent, 'tenant_id', v_tenant)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_student_claims()
 RETURNS TABLE(id uuid, status text, certainty text, match_reason text, created_at timestamp with time zone, decided_at timestamp with time zone, claimed_name text, claimed_dob date, student_id uuid, student_name text, student_dob date, lessons integer, parent_id uuid, parent_name text, parent_email text, parent_phone text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  RETURN QUERY
  SELECT
    sc.id,
    sc.status::TEXT,
    sc.certainty::TEXT,
    sc.match_reason,
    sc.created_at,
    sc.decided_at,
    sc.claimed_name,
    sc.claimed_dob,
    sc.student_id,
    s.full_name,
    s.date_of_birth,
    -- The number that makes a wrong approval expensive, so it belongs on the
    -- decision screen rather than a click away.
    (SELECT count(*)::INT FROM attendance a WHERE a.student_id = s.id),
    sc.parent_id,
    pr.full_name,
    pr.email,
    pr.phone
  FROM student_claims sc
  JOIN students s  ON s.id = sc.student_id
  JOIN parents p   ON p.id = sc.parent_id
  JOIN profiles pr ON pr.id = p.profile_id
  -- The whole boundary. Per claim, against that claim's own tenant.
  WHERE has_admin_area(sc.tenant_id, 'operations', 'view')
  ORDER BY sc.created_at DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.undo_student_claim(p_claim_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor   UUID := auth.uid();
  v_claim   student_claims%ROWTYPE;
  v_invoice TEXT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_claim FROM student_claims WHERE id = p_claim_id;
  IF v_claim.id IS NULL THEN
    RAISE EXCEPTION 'claim not found';
  END IF;

  IF NOT has_admin_area(v_claim.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may undo a claim';
  END IF;

  IF v_claim.status <> 'approved' THEN
    RAISE EXCEPTION 'only an approved claim can be undone';
  END IF;

  SELECT i.billing_month INTO v_invoice
    FROM invoice_items ii
    JOIN invoices i ON i.id = ii.invoice_id
   WHERE ii.student_id = v_claim.student_id
     AND i.parent_id = v_claim.parent_id
   LIMIT 1;

  IF v_invoice IS NOT NULL THEN
    RAISE EXCEPTION
      'This link cannot be undone: % has already been invoiced to this parent (%). Issue a credit note instead.',
      (SELECT full_name FROM students WHERE id = v_claim.student_id), v_invoice;
  END IF;

  DELETE FROM parent_students
   WHERE parent_id = v_claim.parent_id
     AND student_id = v_claim.student_id;

  -- ⚠ AND UNDO WHAT THE APPROVAL WROTE ONTO THE CHILD. Each field is cleared
  -- only if it STILL holds exactly what this claim supplied — a coach may have
  -- corrected it since, and destroying their correction to reverse ours would
  -- be a worse error than the one being fixed.
  UPDATE students s
     SET date_of_birth = CASE
           WHEN v_claim.filled_dob AND s.date_of_birth IS NOT DISTINCT FROM v_claim.claimed_dob
             THEN NULL ELSE s.date_of_birth END,
         gender = CASE
           WHEN v_claim.filled_gender
            AND s.gender::text IS NOT DISTINCT FROM lower(btrim(v_claim.claimed_gender))
             THEN NULL ELSE s.gender END,
         notes = CASE
           WHEN v_claim.filled_notes AND s.notes IS NOT DISTINCT FROM v_claim.claimed_notes
             THEN NULL ELSE s.notes END
   WHERE s.id = v_claim.student_id;

  UPDATE student_claims
     SET status = 'declined', decided_at = NOW(), decided_by = v_actor,
         filled_dob = FALSE, filled_gender = FALSE, filled_notes = FALSE
   WHERE id = p_claim_id;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, new_value)
  VALUES (
    v_claim.tenant_id, v_actor, 'student_claim_undone', 'Student', v_claim.student_id,
    jsonb_build_object(
      'claim_id', p_claim_id, 'parent_id', v_claim.parent_id,
      'reverted_dob', v_claim.filled_dob,
      'reverted_gender', v_claim.filled_gender,
      'reverted_notes', v_claim.filled_notes
    )
  );
END;
$function$;
