CREATE FUNCTION private.keep_paid_lesson()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.class_id = OLD.class_id AND NEW.session_date = OLD.session_date THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM coach_payouts p
    WHERE p.id IN (SELECT i.payout_id FROM coach_payout_items i WHERE i.lesson_session_id = OLD.id)
    ORDER BY p.id FOR SHARE;
  IF EXISTS (SELECT 1 FROM coach_payout_items i JOIN coach_payouts p ON p.id = i.payout_id
              WHERE i.lesson_session_id = OLD.id AND p.status = 'paid') THEN
    RAISE EXCEPTION 'the lesson on % is in coach pay already marked as paid, so it can''t be %',
      sg_date_label(OLD.session_date, 'DD Mon YYYY'), CASE TG_OP WHEN 'DELETE' THEN 'deleted' ELSE 'moved' END;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.keep_paid_lesson() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_keep_paid_lesson BEFORE DELETE OR UPDATE OF class_id, session_date ON public.lesson_sessions
  FOR EACH ROW EXECUTE FUNCTION private.keep_paid_lesson();

CREATE OR REPLACE FUNCTION public.mark_payout_paid(p_payout_id uuid, p_expected numeric DEFAULT NULL)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant UUID;
  v_status payout_status;
  v_gross  NUMERIC;
BEGIN
  LOCK TABLE coach_payouts IN ROW EXCLUSIVE MODE;
  SELECT tenant_id INTO v_tenant
    FROM coach_payouts WHERE id = p_payout_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'payout not found';
  END IF;
  IF NOT (is_platform_admin() OR has_admin_area(v_tenant, 'wages', 'edit')) THEN
    RAISE EXCEPTION 'not permitted to mark this payout paid';
  END IF;

  SELECT status, gross_amount INTO v_status, v_gross
    FROM coach_payouts WHERE id = p_payout_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This pay was cleared because a class or setting changed. Calculate payroll again.';
  END IF;
  IF v_status = 'paid' THEN
    RETURN;
  END IF;
  IF v_gross <> p_expected THEN
    RAISE EXCEPTION 'The pay was calculated again. Check the new amount.';
  END IF;
  IF v_gross <> (SELECT COALESCE(sum(amount), 0) FROM coach_payout_items WHERE payout_id = p_payout_id) THEN
    RAISE EXCEPTION 'A lesson in this pay was deleted. Calculate payroll again.';
  END IF;

  UPDATE coach_payouts
     SET status = 'paid', paid_at = NOW(), paid_marked_by = auth.uid() -- clock: stamp
   WHERE id = p_payout_id;
END;
$function$
;
