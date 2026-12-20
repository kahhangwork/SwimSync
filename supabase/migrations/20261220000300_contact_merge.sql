CREATE FUNCTION private.contact_shape(p_phone text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT p_phone ~ '^[+][1-9][0-9]{6,14}$'
    AND (p_phone NOT LIKE '+65%' OR p_phone ~ '^[+]65[3689][0-9]{7}$')
$$;
REVOKE ALL ON FUNCTION private.contact_shape(text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.lock_student_merge(p_survivor_id uuid, p_duplicate_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = public, pg_temp
AS $function$
DECLARE
  v_actor      UUID := auth.uid();
  v_surv       students%ROWTYPE;
  v_dup        students%ROWTYPE;
  v_surv_att   INT;
  v_dup_att    INT;
  v_unknown    TEXT;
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

  IF NOT has_admin_area(v_surv.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may merge two children';
  END IF;

  PERFORM id FROM students WHERE id IN (p_survivor_id,p_duplicate_id) ORDER BY id FOR UPDATE;
  IF (SELECT count(*) FROM students WHERE id IN (p_survivor_id,p_duplicate_id)
      AND tenant_id=v_surv.tenant_id)<>2 THEN
    RAISE EXCEPTION 'The records changed. Review them again.' USING ERRCODE='PM002';
  END IF;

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

  SELECT count(*)::INT INTO v_surv_att FROM attendance WHERE student_id = p_survivor_id;
  SELECT count(*)::INT INTO v_dup_att  FROM attendance WHERE student_id = p_duplicate_id;

  IF v_surv_att > 0 AND v_dup_att > 0 THEN
    RAISE EXCEPTION
      'Both children have lessons recorded (% and %). Merging would move attendance off a real record — this one needs to be sorted out by hand.',
      v_surv_att, v_dup_att;
  END IF;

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

END;
$function$;
REVOKE ALL ON FUNCTION private.lock_student_merge(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.merge_students(p_survivor_id uuid, p_duplicate_id uuid)
 RETURNS TABLE(moved_parent_links integer, moved_trial_bookings integer, moved_makeup_bookings integer, moved_settlements integer, moved_claims integer, moved_skill_progress integer, dropped_collisions integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public, pg_temp
AS $function$
DECLARE
  v_actor      UUID := auth.uid();
  v_surv       students%ROWTYPE;
  v_dup        students%ROWTYPE;
  v_ps INT := 0; v_tb INT := 0; v_mb INT := 0; v_ss INT := 0; v_cl INT := 0;
  v_sp INT := 0;
  v_drop INT := 0; v_drop_ps INT := 0; v_drop_tb INT := 0; v_drop_mb INT := 0;
  v_drop_sp INT := 0;
  v_ps_before INT; v_tb_before INT; v_mb_before INT; v_ss_before INT; v_sp_before INT;
  v_ps_after  INT; v_tb_after  INT; v_mb_after  INT; v_ss_after  INT; v_sp_after  INT;
BEGIN
  PERFORM private.lock_student_merge(p_survivor_id,p_duplicate_id);
  SELECT * INTO STRICT v_surv FROM students WHERE id=p_survivor_id;
  SELECT * INTO STRICT v_dup FROM students WHERE id=p_duplicate_id;
  IF v_surv.provisional_contact_phone IS NULL AND v_dup.provisional_contact_phone IS NOT NULL THEN
    IF EXISTS (SELECT FROM student_claims WHERE student_id IN (p_survivor_id,p_duplicate_id) AND status='pending') THEN
      RAISE EXCEPTION 'Resolve the pending parent request before merging.' USING ERRCODE='PM003';
    END IF;
    IF NOT private.contact_shape(v_dup.provisional_contact_phone) THEN
      RAISE EXCEPTION 'Correct or clear the duplicate provisional phone before merging.' USING ERRCODE='PM001';
    END IF;
  END IF;

  SELECT count(*)::INT INTO v_ps_before FROM parent_students;
  SELECT count(*)::INT INTO v_tb_before FROM trial_bookings;
  SELECT count(*)::INT INTO v_mb_before FROM makeup_bookings;
  SELECT count(*)::INT INTO v_ss_before FROM student_settlements;
  SELECT count(*)::INT INTO v_sp_before FROM student_skill_progress;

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

  UPDATE parent_packages SET student_id = p_survivor_id WHERE student_id = p_duplicate_id;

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

  WITH moved AS (
    UPDATE student_settlements SET student_id = p_survivor_id
     WHERE student_id = p_duplicate_id
    RETURNING 1
  ) SELECT count(*)::INT INTO v_ss FROM moved;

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

  DELETE FROM student_class_enrolments WHERE student_id = p_duplicate_id;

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
    RAISE EXCEPTION 'Another record conflicts with the merged student details. Review the roster before retrying.';
  END;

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

CREATE FUNCTION public.student_merge_contact(
  p_survivor_id uuid, p_duplicate_id uuid, p_action text, p_version text DEFAULT '', p_phone text DEFAULT ''
) RETURNS TABLE(review_version text, inherited_phone text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_inherit boolean;
BEGIN
  PERFORM private.lock_student_merge(p_survivor_id,p_duplicate_id);
  PERFORM student_id FROM parent_students WHERE student_id IN (p_survivor_id,p_duplicate_id)
    ORDER BY student_id,parent_id FOR UPDATE;
  PERFORM id FROM student_claims WHERE student_id IN (p_survivor_id,p_duplicate_id) ORDER BY id FOR UPDATE;
  SELECT s.provisional_contact_phone IS NULL AND d.provisional_contact_phone IS NOT NULL,
         CASE WHEN s.provisional_contact_phone IS NULL THEN d.provisional_contact_phone END,
         concat_ws('/',s.id,s.xmin,s.ctid,d.id,d.xmin,d.ctid,
           (SELECT string_agg(concat_ws(':',ps.xmin,ps.ctid),',' ORDER BY ps.student_id,ps.parent_id)
              FROM parent_students ps WHERE ps.student_id IN (s.id,d.id)))
    INTO STRICT v_inherit,inherited_phone,review_version
    FROM students s JOIN students d ON d.id=p_duplicate_id WHERE s.id=p_survivor_id;

  IF v_inherit AND EXISTS (SELECT FROM student_claims WHERE student_id IN (p_survivor_id,p_duplicate_id)
                             AND status='pending') THEN
    RAISE EXCEPTION 'Resolve the pending parent request before merging.' USING ERRCODE='PM003';
  END IF;
  IF p_action='review' THEN
    RETURN NEXT;
    RETURN;
  END IF;
  IF p_version IS DISTINCT FROM review_version THEN
    RAISE EXCEPTION 'The records changed. Close and review them again.' USING ERRCODE='PM002';
  END IF;
  IF p_action='merge' THEN
    PERFORM public.merge_students(p_survivor_id,p_duplicate_id);
  ELSIF v_inherit AND p_action IN ('correct','clear') THEN
    IF p_action='correct' AND private.contact_shape(p_phone) IS NOT TRUE THEN
      RAISE EXCEPTION 'Enter a valid international phone number.' USING ERRCODE='PM001';
    END IF;
    UPDATE students SET provisional_contact_phone=CASE WHEN p_action='correct' THEN p_phone END
      WHERE id=p_duplicate_id AND provisional_contact_phone=inherited_phone;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The duplicate changed. Review it again.' USING ERRCODE='PM002';
    END IF;
  ELSE
    RAISE EXCEPTION 'No provisional phone to resolve or unknown action.';
  END IF;
END
$$;
REVOKE ALL ON FUNCTION public.student_merge_contact(uuid,uuid,text,text,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.student_merge_contact(uuid,uuid,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_parent_contact(p_parent_id uuid, p_full_name text, p_phone text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public, pg_temp
AS $function$
DECLARE
  v_actor  UUID := auth.uid();
  v_tenant UUID := current_tenant_id();
  v_prof   profiles%ROWTYPE;
  v_name   TEXT := btrim(COALESCE(p_full_name, ''));
  v_phone  TEXT := NULLIF(btrim(COALESCE(p_phone, '')), '');
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  IF v_tenant IS NULL OR NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only a business''s admin may correct a parent''s details';
  END IF;

  SELECT pr.* INTO v_prof FROM parents p JOIN profiles pr ON pr.id = p.profile_id WHERE p.id = p_parent_id;
  IF v_prof.id IS NULL THEN
    RAISE EXCEPTION 'parent not found';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM parent_tenants WHERE parent_id = p_parent_id AND tenant_id = v_tenant)
     AND NOT EXISTS (SELECT 1 FROM parent_students ps JOIN students s ON s.id = ps.student_id
                      WHERE ps.parent_id = p_parent_id AND s.tenant_id = v_tenant) THEN
    RAISE EXCEPTION 'this parent is not a family of your business';
  END IF;

  IF v_prof.role <> 'parent' THEN
    RAISE EXCEPTION 'only a parent''s details can be corrected here';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'a name is required' USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (SELECT 1 FROM student_claims WHERE parent_id = p_parent_id AND tenant_id = v_tenant
                AND status = 'pending') THEN
    RAISE EXCEPTION 'This parent has a claim waiting in Parent Requests. Approve or decline it first.';
  END IF;

  SELECT pr.* INTO STRICT v_prof FROM profiles pr WHERE pr.id=v_prof.id FOR UPDATE;
  IF p_phone IS NOT DISTINCT FROM v_prof.phone THEN
    v_phone := v_prof.phone;
  END IF;

  IF v_name = btrim(v_prof.full_name) AND v_phone IS NOT DISTINCT FROM v_prof.phone THEN
    RETURN;
  END IF;

  UPDATE profiles SET full_name = v_name, phone = v_phone, updated_at = app_now() WHERE id = v_prof.id;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, old_value, new_value)
  VALUES (
    v_tenant, v_actor, 'parent_contact_corrected', 'ParentTenant', p_parent_id,
    jsonb_build_object('full_name', v_prof.full_name, 'phone', v_prof.phone),
    jsonb_build_object('full_name', v_name, 'phone', v_phone)
  );
END;
$function$;
