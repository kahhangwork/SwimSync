CREATE TABLE public.absence_notices (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id      uuid NOT NULL REFERENCES public.students(id),
  class_id        uuid NOT NULL REFERENCES public.classes(id),
  session_date    date NOT NULL,
  scheduled_start timestamptz NOT NULL,
  source          text NOT NULL CHECK (source IN ('parent', 'school')),
  received_at     timestamptz NOT NULL,
  recorded_by     uuid NOT NULL REFERENCES public.profiles(id),
  withdrawn_at    timestamptz,
  withdrawn_by    uuid REFERENCES public.profiles(id),
  CONSTRAINT absence_notice_withdrawal_is_complete CHECK ((withdrawn_at IS NULL) = (withdrawn_by IS NULL))
);
CREATE UNIQUE INDEX absence_notices_one_active ON public.absence_notices (student_id, class_id, session_date) WHERE withdrawn_at IS NULL;
CREATE INDEX absence_notices_class_date ON public.absence_notices (class_id, session_date);
CREATE INDEX absence_notices_tenant ON public.absence_notices (tenant_id);

CREATE FUNCTION public.coach_covers_lesson(p_class_id uuid, p_date date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coach_owns_class(p_class_id) OR coach_is_active_class_shadow(p_class_id) OR EXISTS (
    SELECT 1 FROM session_coaches sc JOIN lesson_sessions ls ON ls.id = sc.lesson_session_id
     WHERE ls.class_id = p_class_id AND ls.session_date = p_date AND sc.coach_id = current_coach_id()
  )
$function$;
REVOKE ALL ON FUNCTION public.coach_covers_lesson(uuid, date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.coach_covers_lesson(uuid, date) TO authenticated;

ALTER TABLE public.absence_notices ENABLE ROW LEVEL SECURITY;
CREATE POLICY absence_notices_select ON public.absence_notices FOR SELECT TO authenticated
  USING (is_platform_admin()
      OR parent_owns_student(student_id)
      OR coach_covers_lesson(class_id, session_date)
      OR has_admin_area(tenant_id, 'operations', 'view'));
REVOKE ALL ON TABLE public.absence_notices FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.absence_notices TO authenticated;

CREATE FUNCTION private.lesson_starts_at(p_class_id uuid, p_date date)
 RETURNS timestamptz
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT (p_date + COALESCE(ls.start_time, c.start_time)) AT TIME ZONE 'Asia/Singapore'
    FROM public.classes c
    LEFT JOIN public.lesson_sessions ls ON ls.class_id = c.id AND ls.session_date = p_date
   WHERE c.id = p_class_id
$function$;
REVOKE ALL ON FUNCTION private.lesson_starts_at(uuid, date) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.record_absence_notice(p_student_id uuid, p_class_id uuid, p_session_date date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_class  classes%ROWTYPE;
  v_lesson lesson_sessions%ROWTYPE;
  v_parent boolean := parent_owns_student(p_student_id);
  v_start  timestamptz;
  v_id     uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT * INTO v_class FROM classes WHERE id = p_class_id;
  IF (v_parent OR has_admin_area(v_class.tenant_id, 'operations', 'edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'only this child''s parent or their school can say they will be absent' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM 1 FROM students WHERE id = p_student_id AND tenant_id = v_class.tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'that child is not at this school' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_lesson FROM lesson_sessions WHERE class_id = p_class_id AND session_date = p_session_date;
  v_start := private.lesson_starts_at(p_class_id, p_session_date);
  IF v_lesson.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'this lesson is already cancelled';
  END IF;
  IF v_lesson.id IS NULL THEN
    IF NOT v_class.is_active THEN
      RAISE EXCEPTION '% is no longer running', v_class.title;
    END IF;
    PERFORM assert_class_runs_on(p_class_id, p_session_date);
  END IF;

  IF NOT EXISTS (
       SELECT 1 FROM student_class_enrolments e
        WHERE e.student_id = p_student_id AND e.class_id = p_class_id
          AND (e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date <= p_session_date
          AND (e.unenrolled_at IS NULL OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= p_session_date))
     AND NOT EXISTS (
       SELECT 1 FROM trial_bookings t
        WHERE t.student_id = p_student_id AND t.class_id = p_class_id
          AND t.session_date = p_session_date AND t.cancelled_at IS NULL)
     AND NOT EXISTS (
       SELECT 1 FROM makeup_bookings m
        WHERE m.student_id = p_student_id AND m.class_id = p_class_id
          AND m.session_date = p_session_date AND m.cancelled_at IS NULL) THEN
    RAISE EXCEPTION 'this child is not expected at that lesson';
  END IF;

  IF EXISTS (SELECT 1 FROM attendance WHERE lesson_session_id = v_lesson.id AND student_id = p_student_id) THEN
    RAISE EXCEPTION 'attendance is already saved for this lesson';
  END IF;
  IF v_parent AND app_now() >= v_start THEN
    RAISE EXCEPTION 'this lesson has already started. Contact the school instead';
  END IF;

  INSERT INTO absence_notices (tenant_id, student_id, class_id, session_date, scheduled_start, source, received_at, recorded_by)
  VALUES (v_class.tenant_id, p_student_id, p_class_id, p_session_date, v_start,
          CASE WHEN v_parent THEN 'parent' ELSE 'school' END, app_now(), v_uid)
  ON CONFLICT (student_id, class_id, session_date) WHERE withdrawn_at IS NULL DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM absence_notices
     WHERE student_id = p_student_id AND class_id = p_class_id
       AND session_date = p_session_date AND withdrawn_at IS NULL;
  END IF;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'this changed while you were saving. Try again';
  END IF;
  RETURN v_id;
END;
$function$;

CREATE FUNCTION public.withdraw_absence_notice(p_notice_id uuid)
 RETURNS timestamptz
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_notice absence_notices%ROWTYPE;
  v_parent boolean;
  v_when   timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT * INTO v_notice FROM absence_notices WHERE id = p_notice_id;
  v_parent := parent_owns_student(v_notice.student_id);
  IF (v_parent OR has_admin_area(v_notice.tenant_id, 'operations', 'edit')) IS NOT TRUE THEN
    RAISE EXCEPTION 'only this child''s parent or their school can take this back' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM 1 FROM students WHERE id = v_notice.student_id FOR UPDATE;
  SELECT * INTO v_notice FROM absence_notices WHERE id = p_notice_id FOR UPDATE;
  IF v_notice.withdrawn_at IS NOT NULL THEN
    RAISE EXCEPTION 'this was already taken back';
  END IF;
  IF EXISTS (SELECT 1 FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
              WHERE ls.class_id = v_notice.class_id AND ls.session_date = v_notice.session_date
                AND a.student_id = v_notice.student_id) THEN
    RAISE EXCEPTION 'attendance is already saved for this lesson';
  END IF;
  IF v_parent AND app_now() >= private.lesson_starts_at(v_notice.class_id, v_notice.session_date) THEN
    RAISE EXCEPTION 'this lesson has already started. Contact the school instead';
  END IF;

  UPDATE absence_notices SET withdrawn_at = app_now(), withdrawn_by = v_uid
   WHERE id = p_notice_id
  RETURNING withdrawn_at INTO v_when;
  RETURN v_when;
END;
$function$;

REVOKE ALL ON FUNCTION public.record_absence_notice(uuid, uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.withdraw_absence_notice(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_absence_notice(uuid, uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.withdraw_absence_notice(uuid) TO authenticated;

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
