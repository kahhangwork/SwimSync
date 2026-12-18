-- Rollback for 20261218000100_move_student_checks_what_was_shown.sql: restores the two-argument function captured by
-- pg_get_functiondef() BEFORE the migration (md5 dad6df2a…). Ship the previous admin app first: the new one sends p_shown. After running:
-- DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261218000100';

BEGIN;

DROP FUNCTION public.reassign_student_tenant(uuid, uuid, jsonb);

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

REVOKE ALL ON FUNCTION public.reassign_student_tenant(uuid, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.reassign_student_tenant(uuid, uuid) TO authenticated;

COMMIT;
