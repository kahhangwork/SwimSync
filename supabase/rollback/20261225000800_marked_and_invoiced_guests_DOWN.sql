DROP TRIGGER guard_invoiced_mark_trg ON attendance;
DROP FUNCTION guard_invoiced_mark();

CREATE OR REPLACE FUNCTION public.cancel_trial_booking(p_booking_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor  UUID := auth.uid();
  v_tenant UUID;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;

  SELECT tenant_id INTO v_tenant FROM trial_bookings WHERE id = p_booking_id;
  IF v_tenant IS NULL THEN RAISE EXCEPTION 'booking not found'; END IF;
  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may cancel a trial';
  END IF;

  UPDATE trial_bookings
     SET cancelled_at = NOW(), cancelled_by = v_actor
   WHERE id = p_booking_id AND cancelled_at IS NULL;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (v_actor, 'trial_booking_cancelled', 'Student',
          (SELECT student_id FROM trial_bookings WHERE id = p_booking_id),
          jsonb_build_object('booking_id', p_booking_id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_makeup_booking(p_booking_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor  UUID := auth.uid();
  v_tenant UUID;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;

  SELECT tenant_id INTO v_tenant FROM makeup_bookings WHERE id = p_booking_id;
  IF v_tenant IS NULL THEN RAISE EXCEPTION 'booking not found'; END IF;
  IF NOT has_admin_area(v_tenant, 'operations', 'edit') THEN
    RAISE EXCEPTION 'only this business''s admin may cancel a make-up';
  END IF;

  UPDATE makeup_bookings
     SET cancelled_at = NOW(), cancelled_by = v_actor
   WHERE id = p_booking_id AND cancelled_at IS NULL;

  INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
  VALUES (v_actor, 'makeup_booking_cancelled', 'Student',
          (SELECT student_id FROM makeup_bookings WHERE id = p_booking_id),
          jsonb_build_object('booking_id', p_booking_id));
END;
$function$;

DROP FUNCTION refuse_marked_guest(UUID, UUID, DATE);
