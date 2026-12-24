ALTER TABLE public.tenants
  ADD COLUMN progress_update_every smallint,
  ADD COLUMN progress_update_unit text,
  ADD CONSTRAINT tenants_progress_schedule CHECK (
    (progress_update_every IS NULL AND progress_update_unit IS NULL)
    OR (progress_update_every IS NOT NULL AND progress_update_unit IS NOT NULL
        AND ((progress_update_unit = 'week' AND progress_update_every BETWEEN 1 AND 52)
             OR (progress_update_unit = 'month' AND progress_update_every BETWEEN 1 AND 12))));

CREATE TABLE public.progress_updates (
  id             uuid PRIMARY KEY,
  tenant_id      uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id     uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  coach_id       uuid REFERENCES public.coaches(id) ON DELETE SET NULL,
  coach_name     text NOT NULL,
  written_by     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  written_at     timestamptz NOT NULL,
  original_words text NOT NULL CHECK (length(original_words) BETWEEN 1 AND 1000),
  shared_words   text CHECK (length(shared_words) BETWEEN 1 AND 1000),
  status         text NOT NULL CHECK (status IN ('waiting', 'shared', 'not_shared', 'taken_back', 'deleted')),
  version        integer NOT NULL DEFAULT 1,
  CONSTRAINT progress_updates_shared_has_words CHECK (status <> 'shared' OR shared_words IS NOT NULL)
);
CREATE INDEX progress_updates_student ON public.progress_updates (student_id, written_at);
CREATE INDEX progress_updates_waiting ON public.progress_updates (tenant_id) WHERE status = 'waiting';

CREATE TABLE public.progress_update_versions (
  update_id   uuid NOT NULL REFERENCES public.progress_updates(id) ON DELETE CASCADE,
  version     integer NOT NULL,
  status      text NOT NULL,
  words       text NOT NULL,
  changed_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  changed_at  timestamptz NOT NULL,
  PRIMARY KEY (update_id, version)
);

CREATE TABLE public.progress_update_views (
  update_id  uuid NOT NULL REFERENCES public.progress_updates(id) ON DELETE CASCADE,
  parent_id  uuid NOT NULL REFERENCES public.parents(id) ON DELETE CASCADE,
  seen_at    timestamptz NOT NULL,
  PRIMARY KEY (update_id, parent_id)
);

CREATE TABLE public.progress_spread_dates (
  student_id  uuid PRIMARY KEY REFERENCES public.students(id) ON DELETE CASCADE,
  tenant_id   uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  due_on      date NOT NULL,
  set_at      timestamptz NOT NULL
);
CREATE INDEX progress_spread_dates_tenant ON public.progress_spread_dates (tenant_id);

ALTER TABLE public.progress_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.progress_update_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.progress_update_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.progress_spread_dates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.progress_updates, public.progress_update_versions, public.progress_update_views, public.progress_spread_dates
  FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.student_grade_history DROP CONSTRAINT student_grade_history_source_check;
ALTER TABLE public.student_grade_history ADD CONSTRAINT student_grade_history_source_check
  CHECK (source IN ('graded', 'merge', 'copied', 'duplicate'));
ALTER TABLE public.student_level_history DROP CONSTRAINT student_level_history_source_check;
ALTER TABLE public.student_level_history ADD CONSTRAINT student_level_history_source_check
  CHECK (source IN ('changed', 'school_move', 'level_deleted', 'merge', 'copied', 'known_since', 'duplicate'));

CREATE FUNCTION private.record_progress_version()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO progress_update_versions (update_id, version, status, words, changed_by, changed_at)
  VALUES (NEW.id, NEW.version, NEW.status, COALESCE(NEW.shared_words, NEW.original_words),
          (SELECT p.id FROM profiles p WHERE p.id = auth.uid()), app_now());
  RETURN NULL;
END;
$function$;
CREATE TRIGGER trg_record_progress_version_insert
  AFTER INSERT ON public.progress_updates
  FOR EACH ROW EXECUTE FUNCTION private.record_progress_version();
CREATE TRIGGER trg_record_progress_version_update
  AFTER UPDATE OF version ON public.progress_updates
  FOR EACH ROW WHEN (OLD.version IS DISTINCT FROM NEW.version)
  EXECUTE FUNCTION private.record_progress_version();

CREATE FUNCTION private.progress_due(p_tenant uuid)
 RETURNS TABLE(student_id uuid, coach_id uuid, last_update_on date, due_on date)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH home AS (
    SELECT DISTINCT ON (e.student_id) e.student_id, c.coach_id, e.enrolled_at
      FROM student_class_enrolments e
      JOIN classes c ON c.id = e.class_id
      JOIN coaches co ON co.id = c.coach_id
      JOIN students s ON s.id = e.student_id
     WHERE c.tenant_id = p_tenant AND s.tenant_id = p_tenant
       AND c.is_active AND e.is_active AND s.is_active AND co.disabled_at IS NULL
       AND e.enrolled_at <= app_now()
     ORDER BY e.student_id, e.enrolled_at, e.id
  ), based AS (
    SELECT h.student_id, h.coach_id, w.last_at, GREATEST(w.last_at, h.enrolled_at) AS base_at
      FROM home h
      LEFT JOIN LATERAL (SELECT max(u.written_at) AS last_at FROM progress_updates u
                          WHERE u.student_id = h.student_id AND u.tenant_id = p_tenant AND u.status <> 'deleted') w ON true
  )
  SELECT b.student_id, b.coach_id, (b.last_at AT TIME ZONE 'Asia/Singapore')::date,
         CASE WHEN t.progress_update_every IS NULL THEN NULL
              WHEN d.set_at >= b.base_at THEN d.due_on
              ELSE ((b.base_at AT TIME ZONE 'Asia/Singapore')::date
                    + (t.progress_update_every || ' ' || t.progress_update_unit)::interval)::date END
    FROM based b
    JOIN tenants t ON t.id = p_tenant
    LEFT JOIN progress_spread_dates d ON d.student_id = b.student_id AND d.tenant_id = p_tenant;
$function$;

CREATE FUNCTION private.coaches_child(p_student_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM student_class_enrolments e
    JOIN classes c ON c.id = e.class_id
    JOIN students s ON s.id = e.student_id
    WHERE e.student_id = p_student_id AND e.is_active AND c.is_active AND s.is_active
      AND s.tenant_id = c.tenant_id AND c.coach_id = current_coach_id());
$function$;

CREATE FUNCTION private.progress_words(p_words text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_words text := btrim(COALESCE(p_words, ''), E' \t\n\r');
BEGIN
  IF v_words = '' THEN
    RAISE EXCEPTION 'Write something first.' USING ERRCODE = 'check_violation';
  END IF;
  IF length(v_words) > 1000 THEN
    RAISE EXCEPTION 'Keep it under 1,000 characters.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN v_words;
END;
$function$;

CREATE FUNCTION public.write_progress_update(p_save_key uuid, p_student_id uuid, p_words text)
 RETURNS TABLE(update_id uuid, update_status text, update_version integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  v_words  text := private.progress_words(p_words);
  v_id     uuid := md5(p_student_id::text || auth.uid()::text || p_save_key::text)::uuid;
  v_tenant uuid;
  v_shares boolean;
BEGIN
  SELECT s.tenant_id INTO v_tenant FROM students s WHERE s.id = p_student_id FOR SHARE;
  IF v_id IS NULL OR v_tenant IS NULL OR NOT private.coaches_child(p_student_id) THEN
    RAISE EXCEPTION 'Only the coach of this child''s class can write an update.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_shares := has_admin_area(v_tenant, 'operations', 'edit');

  INSERT INTO progress_updates (id, tenant_id, student_id, coach_id, coach_name, written_by, written_at,
                                original_words, shared_words, status)
  SELECT v_id, v_tenant, p_student_id, current_coach_id(), p.full_name, p.id, app_now(),
         v_words, CASE WHEN v_shares THEN v_words END, CASE WHEN v_shares THEN 'shared' ELSE 'waiting' END
    FROM profiles p WHERE p.id = auth.uid()
  ON CONFLICT (id) DO NOTHING;

  IF NOT EXISTS (SELECT 1 FROM progress_updates u WHERE u.id = v_id AND u.status <> 'deleted' AND u.original_words = v_words) THEN
    RAISE EXCEPTION 'An earlier version of this was already saved. Close this and look at it before you send more.' USING ERRCODE = 'PU001';
  END IF;
  RETURN QUERY SELECT u.id, u.status, u.version FROM progress_updates u WHERE u.id = v_id;
END;
$function$;

CREATE FUNCTION private.my_waiting_update(p_update_id uuid, p_version integer)
 RETURNS progress_updates
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_row progress_updates%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM progress_updates
   WHERE id = p_update_id AND written_by = auth.uid() FOR UPDATE;
  IF v_row.id IS NULL OR v_row.status = 'deleted' OR NOT private.coaches_child(v_row.student_id) THEN
    RAISE EXCEPTION 'That update is not yours to change.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_row.status <> 'waiting' THEN
    RAISE EXCEPTION 'The school has already checked this update, so it can''t be changed here.' USING ERRCODE = 'PU001';
  END IF;
  IF v_row.version IS DISTINCT FROM p_version THEN
    RAISE EXCEPTION 'This update changed since you opened it. Look at it again.' USING ERRCODE = 'PU001';
  END IF;
  RETURN v_row;
END;
$function$;

CREATE FUNCTION public.change_my_progress_update(p_update_id uuid, p_version integer, p_words text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_words text := private.progress_words(p_words);
  v_new   integer;
BEGIN
  PERFORM private.my_waiting_update(p_update_id, p_version);
  UPDATE progress_updates SET original_words = v_words, version = version + 1
   WHERE id = p_update_id RETURNING version INTO v_new;
  RETURN v_new;
END;
$function$;

CREATE FUNCTION public.delete_my_progress_update(p_update_id uuid, p_version integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_row progress_updates%ROWTYPE;
BEGIN
  v_row := private.my_waiting_update(p_update_id, p_version);
  UPDATE progress_updates SET status = 'deleted', original_words = '(deleted)', version = version + 1 WHERE id = p_update_id;
  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, old_value)
  VALUES (v_row.tenant_id, auth.uid(), 'progress_update_deleted', 'Student', v_row.student_id,
          jsonb_build_object('update_id', v_row.id, 'coach', v_row.coach_name));
END;
$function$;

CREATE FUNCTION private.review_progress_update(p_update_id uuid, p_version integer, p_action text, p_words text)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_row progress_updates%ROWTYPE;
  v_new text;
BEGIN
  SELECT * INTO v_row FROM progress_updates WHERE id = p_update_id FOR UPDATE;
  IF v_row.id IS NULL OR v_row.status = 'deleted' OR NOT has_admin_area(v_row.tenant_id, 'operations', 'edit') THEN
    RAISE EXCEPTION 'That update could not be found. The coach may have deleted it.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM students WHERE id = v_row.student_id AND tenant_id = v_row.tenant_id) THEN
    RAISE EXCEPTION 'This child has moved to another school.' USING ERRCODE = 'PU001';
  END IF;
  IF v_row.version IS DISTINCT FROM p_version
     OR (p_action = 'share' AND v_row.status = 'shared')
     OR (p_action = 'dont_share' AND v_row.status <> 'waiting')
     OR (p_action IN ('edit', 'take_back') AND v_row.status <> 'shared') THEN
    RAISE EXCEPTION 'This update changed since you opened it. Look at it again.' USING ERRCODE = 'PU001';
  END IF;

  v_new := CASE p_action WHEN 'dont_share' THEN 'not_shared' WHEN 'take_back' THEN 'taken_back' ELSE 'shared' END;
  UPDATE progress_updates
     SET status = v_new, version = version + 1,
         shared_words = CASE WHEN p_action IN ('share', 'edit') THEN private.progress_words(p_words) ELSE shared_words END
   WHERE id = p_update_id;
  IF p_action = 'share' THEN
    DELETE FROM progress_update_views WHERE update_id = p_update_id;
  END IF;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, old_value, new_value)
  VALUES (v_row.tenant_id, auth.uid(),
          CASE p_action WHEN 'share' THEN 'progress_update_shared' WHEN 'dont_share' THEN 'progress_update_not_shared'
                        WHEN 'edit' THEN 'progress_update_edited' ELSE 'progress_update_taken_back' END,
          'Student', v_row.student_id,
          jsonb_build_object('update_id', v_row.id, 'status', v_row.status),
          jsonb_build_object('update_id', v_row.id, 'status', v_new, 'coach', v_row.coach_name));
  RETURN v_row.version + 1;
END;
$function$;

CREATE FUNCTION public.share_progress_update(p_update_id uuid, p_version integer, p_words text)
 RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT private.review_progress_update(p_update_id, p_version, 'share', p_words) $function$;

CREATE FUNCTION public.dont_share_progress_update(p_update_id uuid, p_version integer)
 RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT private.review_progress_update(p_update_id, p_version, 'dont_share', NULL) $function$;

CREATE FUNCTION public.edit_shared_progress_update(p_update_id uuid, p_version integer, p_words text)
 RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT private.review_progress_update(p_update_id, p_version, 'edit', p_words) $function$;

CREATE FUNCTION public.take_back_progress_update(p_update_id uuid, p_version integer)
 RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT private.review_progress_update(p_update_id, p_version, 'take_back', NULL) $function$;

CREATE FUNCTION public.set_progress_schedule(p_every integer, p_unit text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := current_tenant_id();
  v_old    tenants%ROWTYPE;
  v_days   integer;
BEGIN
  IF NOT COALESCE(has_admin_area(v_tenant, 'operations', 'edit'), false) THEN
    RAISE EXCEPTION 'Your role cannot change this setting.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT ((p_every IS NULL AND p_unit IS NULL)
          OR COALESCE((p_unit = 'week' AND p_every BETWEEN 1 AND 52) OR (p_unit = 'month' AND p_every BETWEEN 1 AND 12), false)) THEN
    RAISE EXCEPTION 'Choose 1 to 52 weeks, or 1 to 12 months.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO STRICT v_old FROM tenants WHERE id = v_tenant FOR NO KEY UPDATE;
  IF v_old.progress_update_every IS NOT DISTINCT FROM p_every AND v_old.progress_update_unit IS NOT DISTINCT FROM p_unit THEN
    RETURN;
  END IF;

  UPDATE tenants SET progress_update_every = p_every, progress_update_unit = p_unit WHERE id = v_tenant;
  DELETE FROM progress_spread_dates WHERE tenant_id = v_tenant;
  IF p_every IS NOT NULL THEN
    v_days := (app_today() + (p_every || ' ' || p_unit)::interval)::date - app_today();
    INSERT INTO progress_spread_dates (student_id, tenant_id, due_on, set_at)
    SELECT o.student_id, v_tenant, CASE WHEN o.due_on > app_today() THEN o.due_on
                                        ELSE app_today() + ceil(o.place * v_days::numeric / o.total)::integer END, app_now()
      FROM (SELECT d.student_id, d.due_on,
                   row_number() OVER (PARTITION BY d.coach_id ORDER BY d.due_on, d.student_id) AS place,
                   count(*) OVER (PARTITION BY d.coach_id) AS total
              FROM private.progress_due(v_tenant) d) o
    ON CONFLICT (student_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, due_on = EXCLUDED.due_on, set_at = EXCLUDED.set_at;
  END IF;

  INSERT INTO audit_log (tenant_id, actor_id, action, entity_type, entity_id, old_value, new_value)
  VALUES (v_tenant, auth.uid(), 'progress_schedule_changed', 'Tenant', v_tenant,
          jsonb_build_object('every', v_old.progress_update_every, 'unit', v_old.progress_update_unit),
          jsonb_build_object('every', p_every, 'unit', p_unit));
END;
$function$;

CREATE FUNCTION public.progress_settings()
 RETURNS TABLE(update_every integer, update_unit text, coaches jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT t.progress_update_every::integer, t.progress_update_unit,
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('name', x.name, 'children', x.n) ORDER BY x.n DESC, x.name), '[]'::jsonb)
            FROM (SELECT p.full_name AS name, count(*) AS n
                    FROM private.progress_due(t.id) d
                    JOIN coaches co ON co.id = d.coach_id JOIN profiles p ON p.id = co.profile_id
                   GROUP BY co.id, p.full_name) x)
    FROM tenants t
   WHERE t.id = current_tenant_id() AND has_admin_area(t.id, 'operations', 'view');
$function$;

CREATE FUNCTION public.coach_progress_list()
 RETURNS TABLE(student_id uuid, full_name text, date_of_birth date, level_label text, classes jsonb,
               last_update_on date, due_on date, days_late integer, can_write boolean, needs_review boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH me AS MATERIALIZED (
    SELECT co.id, co.tenant_id, NOT has_admin_area(co.tenant_id, 'operations', 'edit') AS needs_review
      FROM coaches co WHERE co.id = current_coach_id()
  ), taught AS MATERIALIZED (
    SELECT c.id, c.title, c.day_of_week, c.start_time, c.coach_id = me.id AS own
      FROM me JOIN classes c ON c.tenant_id = me.tenant_id AND c.is_active
     WHERE c.coach_id = me.id OR coach_is_active_class_shadow(c.id)
        OR EXISTS (SELECT 1 FROM lesson_sessions ls JOIN session_coaches sc ON sc.lesson_session_id = ls.id
                    WHERE ls.class_id = c.id AND sc.coach_id = me.id
                      AND ls.session_date BETWEEN app_today() - 7 AND app_today() + 7)
  ), kids AS MATERIALIZED (
    SELECT e.student_id, bool_or(t.own) AS own,
           jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'day_of_week', t.day_of_week, 'start_time', t.start_time)
                     ORDER BY t.day_of_week, t.start_time, t.id) AS classes
      FROM taught t JOIN student_class_enrolments e ON e.class_id = t.id AND e.is_active
     GROUP BY e.student_id
  ), due AS MATERIALIZED (
    SELECT d.* FROM me CROSS JOIN LATERAL private.progress_due(me.tenant_id) d
  )
  SELECT s.id, s.full_name, s.date_of_birth, l.label, k.classes, d.last_update_on, d.due_on, app_today() - d.due_on, k.own, me.needs_review
    FROM me JOIN kids k ON true
    JOIN students s ON s.id = k.student_id AND s.is_active AND s.tenant_id = me.tenant_id
    LEFT JOIN tenant_levels l ON l.id = s.level_id
    LEFT JOIN due d ON d.student_id = s.id AND k.own
   ORDER BY (d.due_on <= app_today()) DESC NULLS LAST, CASE WHEN d.due_on <= app_today() THEN d.due_on END, s.full_name, s.id;
$function$;

CREATE FUNCTION public.coach_progress_due_count()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT count(*)::integer FROM coach_progress_list() WHERE days_late >= 0 $function$;

CREATE FUNCTION public.progress_review_queue()
 RETURNS TABLE(update_id uuid, update_version integer, student_id uuid, student_name text, coach_name text,
               words text, written_at timestamptz)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT u.id, u.version, s.id, s.full_name, u.coach_name, u.original_words, u.written_at
    FROM progress_updates u
    JOIN students s ON s.id = u.student_id AND s.tenant_id = u.tenant_id
   WHERE u.tenant_id = current_tenant_id() AND u.status = 'waiting' AND has_admin_area(u.tenant_id, 'operations', 'view')
   ORDER BY u.written_at, u.id;
$function$;

CREATE FUNCTION public.progress_review_count()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT count(*)::integer FROM progress_review_queue() $function$;

CREATE FUNCTION public.progress_overdue()
 RETURNS TABLE(student_id uuid, student_name text, coach_id uuid, coach_name text, last_update_on date, due_on date, days_late integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT s.id, s.full_name, d.coach_id, p.full_name, d.last_update_on, d.due_on, app_today() - d.due_on
    FROM private.progress_due(current_tenant_id()) d
    JOIN students s ON s.id = d.student_id
    JOIN coaches co ON co.id = d.coach_id
    JOIN profiles p ON p.id = co.profile_id
   WHERE d.due_on < app_today() AND has_admin_area(current_tenant_id(), 'operations', 'view')
   ORDER BY p.full_name, d.coach_id, d.due_on, s.full_name, s.id;
$function$;

CREATE FUNCTION public.progress_update_history(p_update_id uuid)
 RETURNS TABLE(update_version integer, update_status text, words text, changed_by_name text, changed_at timestamptz)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT v.version, v.status, v.words, p.full_name, v.changed_at
    FROM progress_updates u
    JOIN progress_update_versions v ON v.update_id = u.id
    LEFT JOIN profiles p ON p.id = v.changed_by
   WHERE u.id = p_update_id AND has_admin_area(u.tenant_id, 'operations', 'view')
     AND EXISTS (SELECT 1 FROM students s WHERE s.id = u.student_id AND s.tenant_id = u.tenant_id)
   ORDER BY v.version;
$function$;

CREATE FUNCTION public.student_timeline(p_student_id uuid)
 RETURNS TABLE(entry_key text, kind text, happened_on date, words text, coach_name text, update_id uuid, update_status text,
               update_version integer, is_mine boolean, can_change boolean, original_words text, grade_changes jsonb,
               from_level text, to_level text, level_move text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  v_tenant uuid;
  v_admin  boolean;
  v_coach  boolean;
  v_mine   boolean;
BEGIN
  SELECT s.tenant_id INTO v_tenant FROM students s WHERE s.id = p_student_id;
  v_admin := COALESCE(is_platform_admin() OR has_admin_area(v_tenant, 'operations', 'view'), false);
  v_coach := COALESCE(EXISTS (SELECT 1 FROM coaches co WHERE co.id = current_coach_id() AND co.tenant_id = v_tenant)
                      AND (coach_serves_student(p_student_id) OR coach_rostered_with_student(p_student_id)
                           OR coach_taught_student(p_student_id)), false);
  v_mine := private.coaches_child(p_student_id);
  IF v_tenant IS NULL OR NOT (v_admin OR v_coach OR parent_owns_student(p_student_id)) THEN
    RAISE EXCEPTION 'You can''t see this child''s progress.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH entries AS (
    SELECT 'update:' || u.id AS entry_key, 'update'::text AS kind, (u.written_at AT TIME ZONE 'Asia/Singapore')::date AS happened_on,
           CASE WHEN v_admin OR v_coach THEN COALESCE(u.shared_words, u.original_words) ELSE u.shared_words END AS words,
           u.coach_name, u.id AS update_id,
           CASE WHEN v_admin OR v_coach THEN u.status END AS update_status,
           CASE WHEN v_admin OR v_coach THEN u.version END AS update_version,
           COALESCE((v_admin OR v_coach) AND u.written_by = auth.uid(), false) AS is_mine,
           COALESCE(v_mine AND u.status = 'waiting' AND u.written_by = auth.uid(), false) AS can_change,
           CASE WHEN v_admin THEN u.original_words END AS original_words,
           NULL::jsonb AS grade_changes, NULL::text AS from_level, NULL::text AS to_level, NULL::text AS level_move,
           1 AS place, extract(epoch FROM u.written_at)::numeric AS seq
      FROM progress_updates u
     WHERE u.student_id = p_student_id AND u.tenant_id = v_tenant AND u.status <> 'deleted'
       AND (u.status = 'shared' OR v_admin OR v_mine OR (v_coach AND u.written_by = auth.uid()))
    UNION ALL
    SELECT 'grades:' || g.day, 'grades', g.day, NULL, NULL, NULL, NULL, NULL, false, false, NULL,
           jsonb_agg(jsonb_build_object('skill', g.skill, 'from', g.from_label, 'to', g.to_label) ORDER BY g.first_id),
           NULL, NULL, NULL, 2, max(g.first_id)
      FROM (SELECT (h.changed_at AT TIME ZONE 'Asia/Singapore')::date AS day, h.skill_id, min(h.id) AS first_id,
                   (array_agg(h.skill_label ORDER BY h.id DESC))[1] AS skill,
                   (array_agg(h.from_grade_id ORDER BY h.id))[1] AS from_id, (array_agg(h.from_label ORDER BY h.id))[1] AS from_label,
                   (array_agg(h.to_grade_id ORDER BY h.id DESC))[1] AS to_id, (array_agg(h.to_label ORDER BY h.id DESC))[1] AS to_label
              FROM student_grade_history h
             WHERE h.student_id = p_student_id AND h.tenant_id = v_tenant AND h.source IN ('graded', 'copied')
             GROUP BY 1, 2) g
     WHERE g.from_id IS DISTINCT FROM g.to_id AND (g.to_id IS NOT NULL OR v_admin)
     GROUP BY g.day
    UNION ALL
    SELECT 'level:' || l.day, 'level', l.day, NULL, NULL, NULL, NULL, NULL, false, false, NULL, NULL, l.from_label, l.to_label,
           CASE WHEN l.to_id IS NULL THEN 'removed' WHEN l.from_id IS NULL THEN 'placed'
                WHEN a.sort_order IS NULL OR b.sort_order IS NULL OR a.sort_order = b.sort_order THEN 'moved'
                WHEN b.sort_order > a.sort_order THEN 'up' ELSE 'down' END, 3, l.first_id
      FROM (SELECT (h.changed_at AT TIME ZONE 'Asia/Singapore')::date AS day, min(h.id) AS first_id,
                   (array_agg(h.from_level_id ORDER BY h.id))[1] AS from_id, (array_agg(h.from_label ORDER BY h.id))[1] AS from_label,
                   (array_agg(h.to_level_id ORDER BY h.id DESC))[1] AS to_id, (array_agg(h.to_label ORDER BY h.id DESC))[1] AS to_label
              FROM student_level_history h
             WHERE h.student_id = p_student_id AND h.tenant_id = v_tenant AND h.source IN ('changed', 'copied')
             GROUP BY 1) l
      LEFT JOIN tenant_levels a ON a.id = l.from_id
      LEFT JOIN tenant_levels b ON b.id = l.to_id
     WHERE l.from_id IS DISTINCT FROM l.to_id AND (l.to_id IS NOT NULL OR v_admin)
    UNION ALL
    SELECT 'level-row:' || h.id, 'level', (h.changed_at AT TIME ZONE 'Asia/Singapore')::date, NULL, NULL, NULL, NULL, NULL, false, false, NULL, NULL,
           h.from_label, h.to_label, h.source, 3, h.id
      FROM student_level_history h
     WHERE v_admin AND h.student_id = p_student_id AND h.tenant_id = v_tenant AND h.source IN ('level_deleted', 'merge')
  )
  SELECT e.entry_key, e.kind, e.happened_on, e.words, e.coach_name, e.update_id, e.update_status, e.update_version, e.is_mine, e.can_change,
         e.original_words, e.grade_changes, e.from_level, e.to_level, e.level_move
    FROM entries e
   ORDER BY e.happened_on DESC, e.place, e.seq DESC;
END;
$function$;

CREATE FUNCTION public.my_new_progress()
 RETURNS TABLE(student_id uuid, new_updates integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT u.student_id, count(*)::integer
    FROM parent_students ps
    JOIN students s ON s.id = ps.student_id AND s.is_active
    JOIN progress_updates u ON u.student_id = s.id AND u.tenant_id = s.tenant_id AND u.status = 'shared'
   WHERE ps.parent_id = current_parent_id() AND parent_owns_student(s.id)
     AND NOT EXISTS (SELECT 1 FROM progress_update_views v WHERE v.update_id = u.id AND v.parent_id = ps.parent_id)
   GROUP BY u.student_id;
$function$;

CREATE FUNCTION public.mark_progress_seen(p_student_id uuid, p_update_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT parent_owns_student(p_student_id) THEN
    RAISE EXCEPTION 'You can''t see this child''s progress.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO progress_update_views (update_id, parent_id, seen_at)
  SELECT u.id, current_parent_id(), app_now()
    FROM progress_updates u JOIN students s ON s.id = u.student_id AND s.tenant_id = u.tenant_id
   WHERE u.student_id = p_student_id AND u.status = 'shared' AND u.id = ANY (p_update_ids)
  ON CONFLICT DO NOTHING;
END;
$function$;

REVOKE ALL ON FUNCTION private.record_progress_version() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.progress_due(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.coaches_child(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.progress_words(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.my_waiting_update(uuid, integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.review_progress_update(uuid, integer, text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.write_progress_update(uuid, uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.write_progress_update(uuid, uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.change_my_progress_update(uuid, integer, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.change_my_progress_update(uuid, integer, text) TO authenticated;
REVOKE ALL ON FUNCTION public.delete_my_progress_update(uuid, integer) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.delete_my_progress_update(uuid, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.share_progress_update(uuid, integer, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.share_progress_update(uuid, integer, text) TO authenticated;
REVOKE ALL ON FUNCTION public.dont_share_progress_update(uuid, integer) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.dont_share_progress_update(uuid, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.edit_shared_progress_update(uuid, integer, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.edit_shared_progress_update(uuid, integer, text) TO authenticated;
REVOKE ALL ON FUNCTION public.take_back_progress_update(uuid, integer) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.take_back_progress_update(uuid, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.set_progress_schedule(integer, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_progress_schedule(integer, text) TO authenticated;
REVOKE ALL ON FUNCTION public.progress_settings() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.progress_settings() TO authenticated;
REVOKE ALL ON FUNCTION public.coach_progress_list() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.coach_progress_list() TO authenticated;
REVOKE ALL ON FUNCTION public.coach_progress_due_count() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.coach_progress_due_count() TO authenticated;
REVOKE ALL ON FUNCTION public.progress_review_queue() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.progress_review_queue() TO authenticated;
REVOKE ALL ON FUNCTION public.progress_review_count() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.progress_review_count() TO authenticated;
REVOKE ALL ON FUNCTION public.progress_overdue() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.progress_overdue() TO authenticated;
REVOKE ALL ON FUNCTION public.progress_update_history(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.progress_update_history(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.student_timeline(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.student_timeline(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.my_new_progress() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.my_new_progress() TO authenticated;
REVOKE ALL ON FUNCTION public.mark_progress_seen(uuid, uuid[]) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.mark_progress_seen(uuid, uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_tenant_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_map CONSTANT JSONB := '{
    "display_name":"profile","slug":"profile","logo_url":"profile","join_code":"profile",
    "setup_not_used":"profile","contact_phone":"profile",
    "paynow_qr_url":"billing","paynow_uen":"billing","paynow_mobile":"billing",
    "auto_invoice_enabled":"billing","invoice_run_day":"billing","invoice_payment_days":"billing",
    "rain_pays_coach":"wages","wage_run_day":"wages",
    "low_package_lessons":"packages","package_expiry_warning_days":"packages",
    "default_package_product_id":"packages","holiday_extension_days":"packages",
    "referral_enabled":"packages","referral_discount_type":"packages",
    "referral_discount_value":"packages","referral_reward_expiry_days":"packages",
    "updated_at":"any",
    "id":"nobody","created_at":"nobody","owner_profile_id":"nobody","suspended_at":"nobody",
    "credit_note_counter":"nobody","invoice_counter":"nobody","package_counter":"nobody",
    "progress_update_every":"nobody","progress_update_unit":"nobody"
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
      RAISE EXCEPTION 'tenants.% cannot be changed directly', v_col USING ERRCODE = 'insufficient_privilege';
    ELSIF NOT is_platform_admin() AND NOT has_admin_area(NEW.id, v_area::admin_area, 'edit') THEN
      RAISE EXCEPTION 'your role cannot change % settings (tenants.%)', v_area, v_col
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$function$;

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
          'student_grade_history', 'student_level_history',
          'progress_updates', 'progress_spread_dates');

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

  UPDATE progress_updates SET student_id = p_survivor_id, version = version + 1 WHERE student_id = p_duplicate_id;
  UPDATE student_grade_history h
     SET student_id = p_survivor_id,
         source = CASE WHEN h.source <> 'merge' AND EXISTS (SELECT 1 FROM student_skill_progress x
                                                             WHERE x.student_id = p_survivor_id AND x.skill_id = h.skill_id)
                       THEN 'duplicate' ELSE h.source END
   WHERE h.student_id = p_duplicate_id;
  UPDATE student_level_history h
     SET student_id = p_survivor_id,
         source = CASE WHEN h.source IN ('changed', 'copied', 'level_deleted') AND v_surv.level_id IS NOT NULL
                       THEN 'duplicate' ELSE h.source END
   WHERE h.student_id = p_duplicate_id;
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
