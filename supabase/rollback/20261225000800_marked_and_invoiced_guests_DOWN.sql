DROP TRIGGER guard_invoiced_mark_trg ON attendance;
DROP FUNCTION guard_invoiced_mark();
DROP TRIGGER guard_cancelled_guest_trg ON attendance;
DROP FUNCTION guard_cancelled_guest();

CREATE OR REPLACE FUNCTION public.guard_invoice_item_not_drawn()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.lesson_session_id IS NULL OR NEW.student_id IS NULL THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM attendance a
    WHERE a.lesson_session_id = NEW.lesson_session_id AND a.student_id = NEW.student_id
    FOR SHARE;
  IF EXISTS (SELECT 1 FROM package_applications pa
              WHERE pa.lesson_session_id = NEW.lesson_session_id
                AND pa.student_id = NEW.student_id
                AND pa.reversed_at IS NULL) THEN
    RAISE EXCEPTION 'lesson % for student % is already paid by a package and cannot also be invoiced',
      NEW.lesson_session_id, NEW.student_id
      USING ERRCODE = 'PK002';
  END IF;
  RETURN NEW;
END;
$function$;

GRANT UPDATE ON trial_bookings, makeup_bookings TO authenticated;
CREATE POLICY trial_bookings_update ON trial_bookings
  FOR UPDATE TO authenticated
  USING (is_platform_admin() OR has_admin_area(tenant_id, 'operations'::admin_area, 'edit'::admin_level))
  WITH CHECK (is_platform_admin() OR has_admin_area(tenant_id, 'operations'::admin_area, 'edit'::admin_level));
CREATE POLICY makeup_bookings_update ON makeup_bookings
  FOR UPDATE TO authenticated
  USING (is_platform_admin() OR has_admin_area(tenant_id, 'operations'::admin_area, 'edit'::admin_level))
  WITH CHECK (is_platform_admin() OR has_admin_area(tenant_id, 'operations'::admin_area, 'edit'::admin_level));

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
