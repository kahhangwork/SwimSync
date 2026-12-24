CREATE TABLE public.student_grade_history (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id      uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id     uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  skill_id       uuid NOT NULL,
  skill_label    text,
  level_id       uuid,
  level_label    text,
  from_grade_id  uuid,
  from_label     text,
  from_rank      integer,
  to_grade_id    uuid,
  to_label       text,
  to_rank        integer,
  source         text NOT NULL CHECK (source IN ('graded', 'merge', 'copied')),
  changed_at     timestamptz NOT NULL,
  changed_by     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT student_grade_history_names_a_grade CHECK (from_grade_id IS NOT NULL OR to_grade_id IS NOT NULL)
);
CREATE INDEX student_grade_history_student ON public.student_grade_history (student_id, id);
CREATE INDEX student_grade_history_tenant ON public.student_grade_history (tenant_id);

CREATE TABLE public.student_level_history (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id      uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id     uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  from_level_id  uuid,
  from_label     text,
  to_level_id    uuid,
  to_label       text,
  source         text NOT NULL CHECK (source IN ('changed', 'school_move', 'level_deleted', 'merge', 'copied', 'known_since')),
  changed_at     timestamptz,
  changed_by     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT student_level_history_undated_only_when_unknown CHECK ((changed_at IS NULL) = (source = 'known_since'))
);
CREATE INDEX student_level_history_student ON public.student_level_history (student_id, id);
CREATE INDEX student_level_history_tenant ON public.student_level_history (tenant_id);

ALTER TABLE public.student_grade_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_level_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.student_grade_history, public.student_level_history FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.add_grade_history(p_tenant_id uuid, p_student_id uuid, p_skill_id uuid, p_from uuid, p_to uuid, p_source text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$
  INSERT INTO student_grade_history (tenant_id, student_id, skill_id, skill_label, level_id, level_label,
                                     from_grade_id, from_label, from_rank, to_grade_id, to_label, to_rank,
                                     source, changed_at, changed_by)
  SELECT p_tenant_id, p_student_id, p_skill_id, s.label, l.id, l.label,
         p_from, f.label, f.rank, p_to, t.label, t.rank,
         p_source, app_now(), (SELECT p.id FROM profiles p WHERE p.id = auth.uid())
    FROM (SELECT 1) one
    LEFT JOIN tenant_level_skills s ON s.id = p_skill_id
    LEFT JOIN tenant_levels l ON l.id = s.level_id
    LEFT JOIN skill_grade_levels f ON f.id = p_from
    LEFT JOIN skill_grade_levels t ON t.id = p_to;
$function$;
REVOKE ALL ON FUNCTION private.add_grade_history(uuid, uuid, uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.newest_grade_in_history(p_student_id uuid, p_skill_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT to_grade_id FROM student_grade_history
   WHERE student_id = p_student_id AND skill_id = p_skill_id
   ORDER BY id DESC LIMIT 1;
$function$;
REVOKE ALL ON FUNCTION private.newest_grade_in_history(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.record_grade_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_newest uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.add_grade_history(NEW.tenant_id, NEW.student_id, NEW.skill_id, NULL, NEW.grade_level_id, 'graded');
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM students WHERE id = OLD.student_id) AND EXISTS (SELECT 1 FROM tenants WHERE id = OLD.tenant_id) THEN
      PERFORM private.add_grade_history(OLD.tenant_id, OLD.student_id, OLD.skill_id, OLD.grade_level_id, NULL, 'graded');
    END IF;
    RETURN NULL;
  END IF;

  IF (NEW.student_id, NEW.skill_id) IS DISTINCT FROM (OLD.student_id, OLD.skill_id) THEN
    IF private.newest_grade_in_history(OLD.student_id, OLD.skill_id) IS NOT NULL THEN
      PERFORM private.add_grade_history(OLD.tenant_id, OLD.student_id, OLD.skill_id, OLD.grade_level_id, NULL, 'graded');
    END IF;
    v_newest := private.newest_grade_in_history(NEW.student_id, NEW.skill_id);
    IF v_newest IS DISTINCT FROM NEW.grade_level_id THEN
      PERFORM private.add_grade_history(NEW.tenant_id, NEW.student_id, NEW.skill_id, v_newest, NEW.grade_level_id, 'graded');
    END IF;
    RETURN NULL;
  END IF;

  IF NEW.grade_level_id = OLD.grade_level_id AND OLD.graded_by IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM profiles WHERE id = OLD.graded_by) THEN
    RETURN NULL;
  END IF;

  PERFORM private.add_grade_history(NEW.tenant_id, NEW.student_id, NEW.skill_id, OLD.grade_level_id, NEW.grade_level_id, 'graded');
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.record_grade_history() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.record_level_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_from   text;
  v_to     text;
  v_source text := 'changed';
BEGIN
  SELECT label INTO v_from FROM tenant_levels WHERE id = OLD.level_id;
  IF OLD.level_id IS NOT NULL AND NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
    v_source := 'school_move';
  ELSE
    SELECT label INTO v_to FROM tenant_levels WHERE id = NEW.level_id;
  END IF;

  INSERT INTO student_level_history (tenant_id, student_id, from_level_id, from_label, to_level_id, to_label,
                                     source, changed_at, changed_by)
  VALUES (OLD.tenant_id, NEW.id, OLD.level_id, v_from,
          CASE WHEN v_source <> 'school_move' THEN NEW.level_id END, v_to,
          v_source, app_now(), (SELECT p.id FROM profiles p WHERE p.id = auth.uid()));
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.record_level_history() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.record_level_deletion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO student_level_history (tenant_id, student_id, from_level_id, from_label, source, changed_at, changed_by)
  SELECT OLD.tenant_id, s.id, OLD.id, OLD.label, 'level_deleted', app_now(), (SELECT p.id FROM profiles p WHERE p.id = auth.uid())
    FROM students s
   WHERE s.level_id = OLD.id AND EXISTS (SELECT 1 FROM tenants WHERE id = OLD.tenant_id)
     FOR NO KEY UPDATE OF s;
  RETURN OLD;
END;
$function$;
REVOKE ALL ON FUNCTION public.record_level_deletion() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_record_grade_history
  AFTER INSERT OR UPDATE OR DELETE ON public.student_skill_progress
  FOR EACH ROW EXECUTE FUNCTION public.record_grade_history();

CREATE TRIGGER trg_record_level_history
  AFTER UPDATE OF level_id ON public.students
  FOR EACH ROW WHEN (OLD.level_id IS DISTINCT FROM NEW.level_id)
  EXECUTE FUNCTION public.record_level_history();

CREATE TRIGGER trg_record_level_deletion
  BEFORE DELETE ON public.tenant_levels
  FOR EACH ROW EXECUTE FUNCTION public.record_level_deletion();

INSERT INTO public.student_grade_history (tenant_id, student_id, skill_id, skill_label, level_id, level_label,
                                          to_grade_id, to_label, to_rank, source, changed_at, changed_by)
SELECT p.tenant_id, p.student_id, p.skill_id, s.label, l.id, l.label, p.grade_level_id, g.label, g.rank,
       'copied', p.graded_at, p.graded_by
  FROM public.student_skill_progress p
  LEFT JOIN public.tenant_level_skills s ON s.id = p.skill_id
  LEFT JOIN public.tenant_levels l ON l.id = s.level_id
  LEFT JOIN public.skill_grade_levels g ON g.id = p.grade_level_id
 ORDER BY p.graded_at, p.student_id, s.sort_order, p.id;

INSERT INTO public.student_level_history (tenant_id, student_id, from_level_id, from_label, to_level_id, to_label,
                                          source, changed_at, changed_by)
SELECT (a.new_value->>'tenant_id')::uuid, s.id, (a.old_value->>'level_id')::uuid, f.label,
       (a.new_value->>'level_id')::uuid, t.label, 'copied', a.created_at, a.actor_id
  FROM public.audit_log a
  JOIN public.students s ON s.id = a.entity_id
  JOIN public.tenants sch ON sch.id = (a.new_value->>'tenant_id')::uuid
  LEFT JOIN public.tenant_levels f ON f.id = (a.old_value->>'level_id')::uuid
  LEFT JOIN public.tenant_levels t ON t.id = (a.new_value->>'level_id')::uuid
 WHERE a.entity_type = 'Student'
   AND a.action = 'student_updated'
   AND a.old_value->>'level_id' IS DISTINCT FROM a.new_value->>'level_id'
   AND a.old_value->>'tenant_id' = a.new_value->>'tenant_id'
   AND NOT EXISTS (SELECT 1 FROM public.audit_log m
                    WHERE m.action = 'students_merged' AND m.entity_id = a.entity_id AND m.created_at = a.created_at)
 ORDER BY a.created_at, a.id;

INSERT INTO public.student_level_history (tenant_id, student_id, to_level_id, to_label, source)
SELECT s.tenant_id, s.id, s.level_id, l.label, 'known_since'
  FROM public.students s
  LEFT JOIN public.tenant_levels l ON l.id = s.level_id
  LEFT JOIN LATERAL (SELECT h.tenant_id, h.to_level_id FROM public.student_level_history h
                      WHERE h.student_id = s.id ORDER BY h.id DESC LIMIT 1) newest ON true
 WHERE s.level_id IS DISTINCT FROM newest.to_level_id
    OR (s.level_id IS NOT NULL AND s.tenant_id IS DISTINCT FROM newest.tenant_id)
 ORDER BY s.created_at, s.id;

DO $check$
DECLARE
  v_wrong integer;
BEGIN
  SELECT count(*) INTO v_wrong
    FROM public.student_skill_progress p
    FULL JOIN public.student_grade_history h ON h.student_id = p.student_id AND h.skill_id = p.skill_id
   WHERE p.id IS NULL OR h.id IS NULL OR h.to_grade_id <> p.grade_level_id OR h.changed_at <> p.graded_at;
  IF v_wrong > 0 THEN
    RAISE EXCEPTION 'student history: % copied grade(s) do not match the grades they came from', v_wrong;
  END IF;

  SELECT count(*) INTO v_wrong
    FROM public.students s
    LEFT JOIN LATERAL (SELECT h.to_level_id FROM public.student_level_history h
                        WHERE h.student_id = s.id ORDER BY h.id DESC LIMIT 1) newest ON true
   WHERE s.level_id IS DISTINCT FROM newest.to_level_id;
  IF v_wrong > 0 THEN
    RAISE EXCEPTION 'student history: % child(ren) do not end at the level they are on today', v_wrong;
  END IF;
END;
$check$;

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

  LOCK TABLE student_skill_progress IN SHARE ROW EXCLUSIVE MODE;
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
          'student_claims', 'makeup_bookings', 'student_skill_progress', 'student_payment_tags',
          'student_grade_history', 'student_level_history');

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

CREATE OR REPLACE FUNCTION public.merge_students(p_survivor_id uuid, p_duplicate_id uuid)
 RETURNS TABLE(moved_parent_links integer, moved_trial_bookings integer, moved_makeup_bookings integer, moved_settlements integer, moved_claims integer, moved_skill_progress integer, dropped_collisions integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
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
  v_last_level BIGINT; v_last_grade BIGINT;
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

  UPDATE absence_notices n
     SET withdrawn_at = app_now(), withdrawn_by = v_actor
   WHERE n.student_id IN (p_survivor_id, p_duplicate_id)
     AND n.withdrawn_at IS NULL
     AND EXISTS (
       SELECT 1 FROM absence_notices x
        WHERE x.student_id IN (p_survivor_id, p_duplicate_id)
          AND x.student_id <> n.student_id
          AND x.class_id = n.class_id
          AND x.session_date = n.session_date
          AND x.withdrawn_at IS NULL
          AND (x.received_at, x.id) < (n.received_at, n.id)
     );
  UPDATE absence_notices SET student_id = p_survivor_id WHERE student_id = p_duplicate_id;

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

  UPDATE student_grade_history SET student_id = p_survivor_id WHERE student_id = p_duplicate_id;
  UPDATE student_level_history SET student_id = p_survivor_id WHERE student_id = p_duplicate_id;
  SELECT COALESCE(max(id), 0) INTO v_last_grade FROM student_grade_history WHERE student_id = p_survivor_id;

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

  SELECT COALESCE(max(id), 0) INTO v_last_level FROM student_level_history WHERE student_id = p_survivor_id;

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

  UPDATE student_grade_history SET source = 'merge' WHERE student_id = p_survivor_id AND id > v_last_grade;
  PERFORM private.add_grade_history(COALESCE(p.tenant_id, h.tenant_id), p_survivor_id, COALESCE(p.skill_id, h.skill_id),
                                    h.to_grade_id, p.grade_level_id, 'merge')
    FROM (SELECT DISTINCT ON (skill_id) tenant_id, skill_id, to_grade_id FROM student_grade_history
           WHERE student_id = p_survivor_id ORDER BY skill_id, id DESC) h
    FULL JOIN (SELECT tenant_id, skill_id, grade_level_id FROM student_skill_progress
                WHERE student_id = p_survivor_id) p ON p.skill_id = h.skill_id
   WHERE h.to_grade_id IS DISTINCT FROM p.grade_level_id;

  UPDATE student_level_history SET source = 'merge' WHERE student_id = p_survivor_id AND id > v_last_level;
  INSERT INTO student_level_history (tenant_id, student_id, from_level_id, from_label, to_level_id, to_label,
                                     source, changed_at, changed_by)
  SELECT s.tenant_id, s.id, newest.to_level_id, newest.to_label, s.level_id, l.label, 'merge', app_now(), v_actor
    FROM students s
    LEFT JOIN tenant_levels l ON l.id = s.level_id
    LEFT JOIN LATERAL (SELECT h.to_level_id, h.to_label FROM student_level_history h
                        WHERE h.student_id = s.id ORDER BY h.id DESC LIMIT 1) newest ON true
   WHERE s.id = p_survivor_id AND s.level_id IS DISTINCT FROM newest.to_level_id;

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
