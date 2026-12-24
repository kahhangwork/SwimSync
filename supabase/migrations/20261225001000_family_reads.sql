CREATE FUNCTION public.my_class_prices()
 RETURNS TABLE(class_id uuid, price_per_lesson numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH mine AS (
    SELECT ps.student_id FROM parent_students ps WHERE ps.parent_id = current_parent_id()
  ), visited AS (
    SELECT e.class_id FROM student_class_enrolments e JOIN mine USING (student_id)
    UNION SELECT t.class_id FROM trial_bookings t JOIN mine USING (student_id)
    UNION SELECT m.class_id FROM makeup_bookings m JOIN mine USING (student_id)
  )
  SELECT c.id, c.price_per_lesson
    FROM visited v JOIN classes c ON c.id = v.class_id
   WHERE parent_has_child_in_class(c.id);
$function$;

CREATE FUNCTION public.my_lesson_coaches(p_session_ids uuid[])
 RETURNS TABLE(lesson_session_id uuid, coach_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT ls.id, p.full_name
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
    JOIN coaches k ON k.id = COALESCE(
           (SELECT sc.coach_id FROM session_coaches sc WHERE sc.lesson_session_id = ls.id),
           (SELECT r.paid_coach_id FROM class_rate_on(ls.class_id, ls.session_date) r),
           c.coach_id)
    JOIN profiles p ON p.id = k.profile_id
   WHERE ls.id = ANY (p_session_ids)
     AND ls.session_date <= app_today()
     AND parent_has_child_in_class(ls.class_id)
     AND EXISTS (SELECT 1 FROM attendance a
                  WHERE a.lesson_session_id = ls.id
                    AND a.student_id IN (SELECT ps.student_id FROM parent_students ps
                                          WHERE ps.parent_id = current_parent_id() AND parent_owns_student(ps.student_id)));
$function$;

REVOKE ALL ON FUNCTION public.my_class_prices(), public.my_lesson_coaches(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_class_prices(), public.my_lesson_coaches(uuid[]) TO authenticated;
