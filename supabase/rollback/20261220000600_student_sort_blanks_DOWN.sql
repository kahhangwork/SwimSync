DO $patch$
DECLARE
  body text := pg_get_functiondef('public.student_table_choices(jsonb,text)'::regprocedure);
  original text;
  corrected text;
BEGIN
  FOR original,corrected IN VALUES
    ($old$btrim(sort_text,U&'\0009\000a\000b\000c\000d\0020\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\2028\2029\202f\205f\3000\feff')$old$,$new$btrim(sort_text)$new$),
    ($old$jsonb_build_array(id,title,initcap(day)||' '||to_char(start_time,'FMHH12:MI AM'))) AS titles$old$,$new$jsonb_build_array(id,title)) AS titles$new$),
    ($old$jsonb_build_array(coach_id,coach_name,title))$old$,$new$jsonb_build_array(coach_id,coach_name))$new$),
    ($old$SELECT pair->>0 AS value,
           coalesce(string_agg(DISTINCT pair->>1,' / ' ORDER BY pair->>1),'(Blanks)') AS label,
           min(CASE p_column WHEN 'full_name' THEN concat_ws(' · ',nullif(m.parent_name,'—'),m.classes#>>'{0,title}')
                             WHEN 'parent_name' THEN m.full_name ELSE pair->>2 END) AS detail$old$,$new$SELECT DISTINCT pair->>0 AS value,coalesce(pair->>1,'(Blanks)') AS label$new$),
    ($old$pair WHERE p_column IS NOT NULL GROUP BY pair->>0$old$,$new$pair WHERE p_column IS NOT NULL$new$),
    ($old$SELECT value,label,detail,count(*) OVER (PARTITION BY label) AS occurrences,
           count(*) OVER (PARTITION BY label,detail) AS ties FROM choices$old$,$new$SELECT value,label, count(*) OVER (PARTITION BY label) AS occurrences FROM choices$new$),
    ($old$CASE WHEN occurrences>1 THEN concat_ws(' · ',label,nullif(detail,''),
        CASE WHEN ties>1 THEN coalesce(value,'(blank)') END) ELSE label END$old$,$new$CASE WHEN occurrences>1 THEN label||' · '||coalesce(value,'(blank)') ELSE label END$new$)
  LOOP
    IF strpos(body,original)=0 THEN
      RAISE EXCEPTION 'Unexpected student query expression %', original;
    END IF;
    body := replace(body,original,corrected);
  END LOOP;
  EXECUTE body;
END;
$patch$;
