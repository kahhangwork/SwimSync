-- Rollback for 20261218000200_move_student_requires_what_was_shown.sql: restores the body captured by pg_get_functiondef() BEFORE the migration
-- (md5 27033119…). Same signature, so grants are kept. After running:
-- DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261218000200';

CREATE OR REPLACE FUNCTION public.reassign_student_tenant(p_student_id uuid, p_tenant_id uuid, p_shown jsonb DEFAULT NULL::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor    UUID := auth.uid();
  v_old      JSONB;
  v_from     UUID;
  v_parent   UUID;
  v_credit   NUMERIC := 0;
  v_stranded NUMERIC := 0;
BEGIN
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'only the platform admin may move a student between businesses';
  END IF;

  SELECT to_jsonb(s), s.tenant_id INTO v_old, v_from
    FROM students s WHERE s.id = p_student_id FOR UPDATE;
  IF v_old IS NULL THEN
    RAISE EXCEPTION 'student not found';
  END IF;

  IF p_shown IS NOT NULL THEN
    IF jsonb_typeof(p_shown) <> 'object'
       OR NOT p_shown ?& ARRAY['from_tenant_id', 'enrolment_ids', 'credit', 'stranded_credit'] THEN
      RAISE EXCEPTION 'p_shown must name from_tenant_id, enrolment_ids, credit and stranded_credit';
    END IF;

    IF (p_shown->>'from_tenant_id')::uuid IS DISTINCT FROM v_from THEN
      RAISE EXCEPTION 'this child is no longer at the business shown. Search for them again';
    END IF;

    IF p_shown->'enrolment_ids' <> 'null'::jsonb
       AND (SELECT COALESCE(array_agg(x::uuid ORDER BY x::uuid), '{}')
              FROM jsonb_array_elements_text(p_shown->'enrolment_ids') x)
           IS DISTINCT FROM
           (SELECT COALESCE(array_agg(e.id ORDER BY e.id), '{}')
              FROM student_class_enrolments e
             WHERE e.student_id = p_student_id AND e.is_active) THEN
      RAISE EXCEPTION 'their classes changed while this was open. Choose the business again to see what closes';
    END IF;

    IF p_shown->'credit' <> 'null'::jsonb THEN
      PERFORM 1
         FROM parents p
        WHERE p.id IN (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = p_student_id)
        ORDER BY p.id
          FOR UPDATE;

      PERFORM 1
         FROM parent_tenant_balances b
        WHERE b.tenant_id = v_from
          AND b.parent_id IN (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = p_student_id)
        ORDER BY b.parent_id
          FOR UPDATE;

      SELECT COALESCE(SUM(b.credit_balance), 0),
             COALESCE(SUM(b.credit_balance) FILTER (WHERE NOT EXISTS (
               SELECT 1
                 FROM parent_students sib
                 JOIN students s ON s.id = sib.student_id
                WHERE sib.parent_id = b.parent_id
                  AND sib.student_id <> p_student_id
                  AND s.tenant_id = v_from
                  AND s.is_active)), 0)
        INTO v_credit, v_stranded
        FROM parent_tenant_balances b
       WHERE b.tenant_id = v_from
         AND b.parent_id IN (SELECT ps.parent_id FROM parent_students ps WHERE ps.student_id = p_student_id);

      IF ROUND((p_shown->>'credit')::numeric, 2) <> ROUND(v_credit, 2)
         OR ROUND((p_shown->>'stranded_credit')::numeric, 2) IS DISTINCT FROM ROUND(v_stranded, 2) THEN
        RAISE EXCEPTION 'the family''s credit changed while this was open. Choose the business again to see it';
      END IF;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM parent_packages
              WHERE student_id = p_student_id AND status IN ('active', 'pending')) THEN
    RAISE EXCEPTION 'This child holds a one-child package — reassign, refund or cancel their package first';
  END IF;

  UPDATE student_class_enrolments
     SET is_active = FALSE, unenrolled_at = app_now()
   WHERE student_id = p_student_id AND is_active;

  UPDATE students
     SET tenant_id = p_tenant_id,
         assignment_status = 'unassigned',
         level_id = NULL,
         updated_at = NOW()  -- clock: stamp
   WHERE id = p_student_id;

  FOR v_parent IN
    SELECT parent_id FROM parent_students WHERE student_id = p_student_id
  LOOP
    IF EXISTS (
      SELECT 1 FROM parent_tenants
       WHERE parent_id = v_parent AND tenant_id = p_tenant_id
    ) THEN
      UPDATE parent_tenants
         SET is_active = TRUE, inactivated_at = NULL
       WHERE parent_id = v_parent
         AND tenant_id = p_tenant_id
         AND NOT is_active;
    ELSE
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
$function$
;
