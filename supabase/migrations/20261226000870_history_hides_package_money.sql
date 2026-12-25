ALTER POLICY audit_log_select ON public.audit_log USING (is_platform_admin() OR (has_admin_area(tenant_id, 'operations'::admin_area, 'view'::admin_level)
  AND ((action <> ALL (ARRAY['payment_tag_changed'::text, 'payment_tag_failed'::text])) OR has_admin_area(tenant_id, 'billing'::admin_area, 'view'::admin_level) OR has_admin_area(tenant_id, 'packages'::admin_area, 'view'::admin_level))
  AND ((action <> ALL (ARRAY['rain_pay_changed'::text, 'coach_presence_answered'::text])) OR has_admin_area(tenant_id, 'wages'::admin_area, 'view'::admin_level))
  AND ((action <> ALL (ARRAY['credit_note_voided'::text, 'parent_debit_written_off'::text])) OR has_admin_area(tenant_id, 'billing'::admin_area, 'view'::admin_level))
  AND ((action <> ALL (ARRAY['package_refund'::text, 'package_refund_reversed'::text, 'package_carried_over'::text])) OR has_admin_area(tenant_id, 'billing'::admin_area, 'view'::admin_level) OR has_admin_area(tenant_id, 'packages'::admin_area, 'view'::admin_level))
  AND ((NOT admin_tables.holds_class_price(old_value, new_value)) OR has_admin_area(tenant_id, 'pricing'::admin_area, 'view'::admin_level))));
