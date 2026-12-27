BEGIN;
LOCK TABLE private.billing_release IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF private.use_open_lessons() THEN
    RAISE EXCEPTION 'Keep the compatible billing version after activation.';
  END IF;
END;
$$;
CREATE OR REPLACE FUNCTION public.school_coverage_gaps(p_school uuid)
 RETURNS TABLE(parent_id uuid, family text, student_id uuid, child text, class_id uuid, title text, category_id uuid, next_day date, held uuid, expired boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT private.use_open_lessons() OR has_admin_area(p_school,'packages','edit') IS NOT TRUE
     OR tenant_suspended(p_school) IS NOT FALSE THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY
  WITH enrolled AS (
    SELECT s.id AS learner,s.full_name AS name,c.id AS grp,c.title,c.category_id,c.day_of_week,c.start_time,
           ps.parent_id AS payer,greatest(app_today(),(e.enrolled_at AT TIME ZONE 'Asia/Singapore')::date) AS first_day
      FROM students s JOIN student_class_enrolments e ON e.student_id=s.id AND e.is_active
      JOIN classes c ON c.id=e.class_id AND c.is_active AND c.tenant_id=p_school
      JOIN parent_students ps ON ps.student_id=s.id
      JOIN parent_tenants pt ON pt.parent_id=ps.parent_id AND pt.tenant_id=p_school AND pt.is_active
     WHERE s.tenant_id=p_school AND s.is_active
  ), upcoming AS (
    SELECT e.*,n.day FROM enrolled e CROSS JOIN LATERAL (
      SELECT dates.day FROM (
        SELECT e.first_day+i AS day FROM generate_series(0,90) i
          WHERE lower(to_char(e.first_day+i,'FMDay'))=e.day_of_week::text
        UNION SELECT ls.session_date FROM lesson_sessions ls WHERE ls.class_id=e.grp AND ls.session_date>=e.first_day
      ) dates
      LEFT JOIN lesson_sessions ls ON ls.class_id=e.grp AND ls.session_date=dates.day
      WHERE ls.cancelled_at IS NULL AND (dates.day+coalesce(ls.start_time,e.start_time)) AT TIME ZONE 'Asia/Singapore'>app_now()
        AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.student_id=e.learner AND a.lesson_session_id=ls.id)
        AND (ls.id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM tenant_public_holidays h WHERE h.tenant_id=p_school AND h.holiday_date=dates.day))
      ORDER BY dates.day LIMIT 1
    ) n
  ), first_lessons AS (
    SELECT DISTINCT ON (u.learner,u.category_id) u.* FROM upcoming u ORDER BY u.learner,u.category_id,u.day,u.start_time,u.grp
  )
  SELECT u.payer,pr.full_name,u.learner,u.name,u.grp,u.title,u.category_id,u.day,last_pack.id,last_pack.expired
    FROM first_lessons u JOIN parents p ON p.id=u.payer JOIN profiles pr ON pr.id=p.profile_id
    CROSS JOIN LATERAL (
      SELECT pp.id,coalesce(pp.expires_on<u.day,false) AS expired
      FROM parent_packages pp
      WHERE pp.tenant_id=p_school AND pp.parent_id=u.payer AND pp.status='active'
        AND (pp.student_id IS NULL OR pp.student_id=u.learner) AND (pp.category_id IS NULL OR pp.category_id=u.category_id)
        AND pp.start_date<=u.day
      ORDER BY (pp.value_remaining>=pp.rate_per_lesson AND (pp.no_expiry OR pp.expires_on>=u.day)) DESC NULLS LAST,
               pp.confirmed_at DESC,pp.id DESC LIMIT 1
    ) last_pack
    JOIN parent_packages chosen ON chosen.id=last_pack.id
   WHERE (last_pack.expired OR chosen.value_remaining<chosen.rate_per_lesson)
     AND NOT EXISTS (SELECT 1 FROM private.individual_payment_choices a
       WHERE a.school=p_school AND a.held=last_pack.id AND a.student=u.learner AND a.category IS NOT DISTINCT FROM u.category_id)
   ORDER BY u.payer,u.learner,u.grp;
END;
$function$;
COMMIT;
