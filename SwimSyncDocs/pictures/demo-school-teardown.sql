\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE demo_people ON COMMIT DROP AS
SELECT id FROM auth.users WHERE id::text LIKE 'de300000-0000-0000-0000-0000000000__' AND email LIKE '%@example.com';

DO $$
DECLARE
  t CONSTANT uuid := 'de300000-0000-0000-0000-000000000001';
BEGIN
  DELETE FROM package_applications WHERE student_id IN (SELECT id FROM students WHERE tenant_id = t);
  DELETE FROM credit_applications WHERE credit_note_id IN (SELECT id FROM credit_notes WHERE tenant_id = t);
  DELETE FROM credit_notes WHERE tenant_id = t;
  DELETE FROM payment_records WHERE invoice_id IN (SELECT id FROM invoices WHERE tenant_id = t);
  DELETE FROM invoice_due_date_changes WHERE tenant_id = t;
  DELETE FROM invoices WHERE tenant_id = t;
  DELETE FROM billing_periods WHERE tenant_id = t;
  DELETE FROM billing_runs WHERE tenant_id = t;
  DELETE FROM coach_payouts WHERE tenant_id = t;
  DELETE FROM absence_notices WHERE tenant_id = t;
  DELETE FROM attendance WHERE lesson_session_id IN (SELECT ls.id FROM lesson_sessions ls JOIN classes c ON c.id = ls.class_id WHERE c.tenant_id = t);
  DELETE FROM lesson_sessions WHERE class_id IN (SELECT id FROM classes WHERE tenant_id = t);
  DELETE FROM trial_bookings WHERE tenant_id = t;
  DELETE FROM makeup_bookings WHERE tenant_id = t;
  DELETE FROM student_class_enrolments WHERE class_id IN (SELECT id FROM classes WHERE tenant_id = t);
  UPDATE parent_packages SET referral_reward_id = NULL, superseded_by = NULL WHERE tenant_id = t AND (referral_reward_id IS NOT NULL OR superseded_by IS NOT NULL);
  DELETE FROM referral_rewards WHERE tenant_id = t;
  DELETE FROM referrals WHERE tenant_id = t;
  DELETE FROM parent_packages WHERE tenant_id = t;
  DELETE FROM student_claims WHERE tenant_id = t;
  DELETE FROM student_skill_progress WHERE tenant_id = t;
  DELETE FROM students WHERE tenant_id = t;
  DELETE FROM class_rates WHERE class_id IN (SELECT id FROM classes WHERE tenant_id = t);
  DELETE FROM classes WHERE tenant_id = t;
  DELETE FROM trial_rates WHERE tenant_id = t;
  UPDATE tenants SET default_package_product_id = NULL WHERE id = t;
  DELETE FROM package_products WHERE tenant_id = t;
  DELETE FROM class_categories WHERE tenant_id = t;
  DELETE FROM audit_log WHERE tenant_id = t OR actor_id IN (SELECT id FROM demo_people);
  DELETE FROM parent_tenants WHERE tenant_id = t;
  DELETE FROM parents WHERE profile_id IN (SELECT id FROM demo_people);
  DELETE FROM coaches WHERE tenant_id = t;
  DELETE FROM profiles WHERE id IN (SELECT id FROM demo_people);
  DELETE FROM auth.users WHERE id IN (SELECT id FROM demo_people);
  DELETE FROM tenants WHERE id = t;
END $$;

COMMIT;
