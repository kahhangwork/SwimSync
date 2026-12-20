DROP FUNCTION public.package_backlog_table(uuid,jsonb,text);

DO $patch$
DECLARE
  body text := pg_get_functiondef('admin_tables.backlog_source(uuid)'::regprocedure);
  ordering text := 'ORDER BY ls.session_date, a.student_id';
BEGIN
  body := replace(body,'admin_tables.backlog_source(p_package uuid)','public.package_backlog_preview(p_package uuid)');
  body := replace(body,'RETURNS TABLE(lesson_session_id uuid, session_date date,','RETURNS TABLE(session_date date,');
  EXECUTE replace(body,'lesson_session_id := les.lesson_session_id; session_date := les.session_date;',
    'session_date := les.session_date;');
  body := pg_get_functiondef('public.package_backlog_lessons(uuid)'::regprocedure);
  IF strpos(body,ordering||', ls.start_time, ls.id')=0 THEN RAISE EXCEPTION 'Unexpected marked lesson order'; END IF;
  EXECUTE replace(body,ordering||', ls.start_time, ls.id',ordering);
END
$patch$;

DROP FUNCTION admin_tables.backlog_source(uuid);
