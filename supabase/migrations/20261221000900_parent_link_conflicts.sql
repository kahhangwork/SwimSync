CREATE OR REPLACE FUNCTION private.lock_student_merge(p_survivor_id uuid, p_duplicate_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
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

  IF EXISTS (
    SELECT FROM parent_students a JOIN parent_students b ON a.parent_id <> b.parent_id
    WHERE a.student_id = p_survivor_id AND b.student_id = p_duplicate_id
  ) THEN
    RAISE EXCEPTION 'These students are linked to different parent accounts. Review their family details before merging.';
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

  SELECT s.tenant_id INTO v_tenant FROM students s WHERE s.id = p_student_id;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'student not found';
  END IF;

  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may link a parent to this child';
  END IF;

  PERFORM 1 FROM students WHERE id = p_student_id AND tenant_id = v_tenant FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The student record changed. Refresh the list and try again.';
  END IF;

  SELECT p.id INTO v_parent FROM parents p WHERE p.profile_id = p_profile_id;
  IF v_parent IS NULL THEN
    RAISE EXCEPTION 'that account is not a parent account';
  END IF;

  IF EXISTS (
    SELECT 1 FROM parent_students ps
     WHERE ps.student_id = p_student_id AND ps.parent_id = v_parent
  ) THEN
    RETURN;
  END IF;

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
