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

  IF TG_OP = 'UPDATE'
     AND OLD.graded_by IS NOT NULL
     AND NEW.graded_by IS NULL
     AND NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = OLD.graded_by) THEN
    RETURN NEW;
  END IF;

  IF NOT (TG_OP = 'UPDATE'
          AND NEW.student_id     IS DISTINCT FROM     OLD.student_id
          AND NEW.grade_level_id IS NOT DISTINCT FROM OLD.grade_level_id) THEN
    NEW.graded_by := auth.uid();
    NEW.graded_at := NOW(); -- clock: stamp
  END IF;

  RETURN NEW;
END;
$function$;
