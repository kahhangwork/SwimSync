
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(26);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');


INSERT INTO tenants (id, slug, display_name, join_code, paynow_mobile) VALUES
  ('fa000000-0000-0000-0000-00000000000a','pay-a','Pay Swim A','SWIM-PAYA','91234567'),
  ('fa000000-0000-0000-0000-00000000000b','pay-b','Pay Swim B','SWIM-PAYB',NULL);

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','fd000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','pay-admin-a@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Pay Admin A","role":"tenant_admin","tenant_id":"fa000000-0000-0000-0000-00000000000a"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','fd000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','pay-parent-a@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Pay Parent A","role":"parent"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','fd000000-0000-0000-0000-000000000003',
   'authenticated','authenticated','pay-parent-b@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Pay Parent B","role":"parent"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','fd000000-0000-0000-0000-000000000004',
   'authenticated','authenticated','pay-coach-serving@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Pay Serving Coach","role":"coach","tenant_id":"fa000000-0000-0000-0000-00000000000a"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','fd000000-0000-0000-0000-000000000005',
   'authenticated','authenticated','pay-coach-other@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Pay Unrelated Coach","role":"coach","tenant_id":"fa000000-0000-0000-0000-00000000000a"}',
   app_now(), app_now(), '','','','');

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM class_categories c
    WHERE c.tenant_id = t.id AND lower(trim(c.name)) = 'default group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'f3000000-0000-0000-0000-000000000001', c.id, 'Pay Class', 'sunday','10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 30,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = 'fa000000-0000-0000-0000-00000000000a'
           AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = 'fd000000-0000-0000-0000-000000000004';

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('f4000000-0000-0000-0000-000000000001','Pay Kid','assigned','fa000000-0000-0000-0000-00000000000a');

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'f4000000-0000-0000-0000-000000000001' FROM parents p
 WHERE p.profile_id = 'fd000000-0000-0000-0000-000000000002';

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'fa000000-0000-0000-0000-00000000000a' FROM parents p
 WHERE p.profile_id = 'fd000000-0000-0000-0000-000000000002';

INSERT INTO student_class_enrolments (student_id, class_id, is_active) VALUES
  ('f4000000-0000-0000-0000-000000000001','f3000000-0000-0000-0000-000000000001', TRUE);


SET LOCAL ROLE service_role;

INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, net_amount)
SELECT 'f5000000-0000-0000-0000-0000000000a1', p.id,
       'fa000000-0000-0000-0000-00000000000a','2026-06', 100, 100
  FROM parents p WHERE p.profile_id='fd000000-0000-0000-0000-000000000002';

INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, net_amount)
SELECT 'f5000000-0000-0000-0000-0000000000a2', p.id,
       'fa000000-0000-0000-0000-00000000000a','2025-12', 80, 80
  FROM parents p WHERE p.profile_id='fd000000-0000-0000-0000-000000000002';

INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, net_amount)
SELECT 'f5000000-0000-0000-0000-0000000000b1', p.id,
       'fa000000-0000-0000-0000-00000000000b','2026-06', 40, 40
  FROM parents p WHERE p.profile_id='fd000000-0000-0000-0000-000000000003';

INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, net_amount)
SELECT 'f5000000-0000-0000-0000-0000000000a4', p.id,
       'fa000000-0000-0000-0000-00000000000a','2026-05', 60, 60
  FROM parents p WHERE p.profile_id='fd000000-0000-0000-0000-000000000002';

RESET ROLE;

SELECT is(
  (SELECT reference_number FROM invoices WHERE id='f5000000-0000-0000-0000-0000000000a1'),
  'INV-2026-0001',
  'service_role insert gets a reference assigned by the trigger (RISK 1 tripwire)');

SELECT matches(
  (SELECT public_token FROM invoices WHERE id='f5000000-0000-0000-0000-0000000000a1'),
  '^[0-9a-f]{32}$',
  'public_token is 32 hex chars (128 bits)');

SELECT is(
  (SELECT reference_number FROM invoices WHERE id='f5000000-0000-0000-0000-0000000000b1'),
  'INV-2026-0001',
  'each tenant numbers from 0001 — counters are per tenant');

SELECT is(
  (SELECT reference_number FROM invoices WHERE id='f5000000-0000-0000-0000-0000000000a2'),
  'INV-2025-0002',
  'year comes from the invoice''s own billing_month, never the clock (§7.7); counter continues within the tenant');


UPDATE tenants SET invoice_counter = 9999
 WHERE id = 'fa000000-0000-0000-0000-00000000000b';

SET LOCAL ROLE service_role;
INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, net_amount)
SELECT 'f5000000-0000-0000-0000-0000000000b2', p.id,
       'fa000000-0000-0000-0000-00000000000b','2026-07', 40, 40
  FROM parents p WHERE p.profile_id='fd000000-0000-0000-0000-000000000003';
RESET ROLE;

SELECT is(
  (SELECT reference_number FROM invoices WHERE id='f5000000-0000-0000-0000-0000000000b2'),
  'INV-2026-10000',
  'the 10,000th invoice reads 10000, not a truncated 1000');

UPDATE tenants SET credit_note_counter = 9999
 WHERE id = 'fa000000-0000-0000-0000-00000000000b';
SELECT is(
  next_credit_note_ref('fa000000-0000-0000-0000-00000000000b'),
  'CN-2026-10000',
  'the 10,000th credit note reads 10000, not a truncated 1000 (§7.284)');


SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"fd000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT throws_ok(
  $$ UPDATE invoices SET reference_number = 'INV-2026-9999'
      WHERE id='f5000000-0000-0000-0000-0000000000a1' $$,
  '23514', NULL,
  'reference_number is pinned against client writes');

SELECT throws_ok(
  $$ UPDATE invoices SET public_token = repeat('0', 32)
      WHERE id='f5000000-0000-0000-0000-0000000000a1' $$,
  '23514', NULL,
  'public_token is pinned against client writes');

UPDATE invoices SET reminded_at = app_now()
 WHERE id='f5000000-0000-0000-0000-0000000000a1';

SELECT isnt(
  (SELECT reminded_at FROM invoices WHERE id='f5000000-0000-0000-0000-0000000000a1'),
  NULL,
  'tenant admin stamps reminded_at by direct UPDATE');

RESET ROLE;


SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"fd000000-0000-0000-0000-000000000002","role":"authenticated"}';

SELECT is(
  (SELECT count(*)::int FROM invoices
    WHERE id='f5000000-0000-0000-0000-0000000000a1' AND public_token IS NOT NULL),
  1,
  'a parent reads their own invoice''s token');

SELECT is(
  (SELECT count(*)::int FROM invoices
    WHERE id='f5000000-0000-0000-0000-0000000000b1'),
  0,
  'a parent counts ZERO on another family''s invoice — counted as the same role');


SELECT throws_ok(
  $$ SELECT next_invoice_ref('fa000000-0000-0000-0000-00000000000a', '2026') $$,
  '42501', NULL,
  'authenticated has no EXECUTE on next_invoice_ref — only the DEFINER trigger reaches it');

RESET ROLE;


SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"fd000000-0000-0000-0000-000000000002","role":"authenticated"}';

SELECT isnt(
  claim_invoice_paid('f5000000-0000-0000-0000-0000000000a1'),
  NULL,
  'a parent claims their own invoice — timestamp returned');

SELECT is(
  claim_invoice_paid('f5000000-0000-0000-0000-0000000000a1'),
  (SELECT paid_claimed_at FROM invoices WHERE id='f5000000-0000-0000-0000-0000000000a1'),
  'claiming twice keeps the FIRST timestamp — when the parent first said paid is the fact');

RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"fd000000-0000-0000-0000-000000000003","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT claim_invoice_paid('f5000000-0000-0000-0000-0000000000a1') $$,
  'P0001', 'invoice not found',
  'another family''s claim is refused — and reads exactly like a missing invoice');

RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"fd000000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT confirm_invoice_paid('f5000000-0000-0000-0000-0000000000a1', 'bank checked') $$,
  'the tenant admin confirms a claimed invoice');

SELECT is(
  (SELECT status::text FROM invoices WHERE id='f5000000-0000-0000-0000-0000000000a1'),
  'paid', 'confirm flips status to paid');

SELECT is(
  (SELECT paid_marked_by FROM invoices WHERE id='f5000000-0000-0000-0000-0000000000a1'),
  'fd000000-0000-0000-0000-000000000001'::uuid,
  'confirm records WHO confirmed');

SELECT is(
  (SELECT count(*)::int FROM payment_records
    WHERE invoice_id='f5000000-0000-0000-0000-0000000000a1'
      AND marked_by='fd000000-0000-0000-0000-000000000001'),
  1, 'confirm leaves exactly one payment_records audit row');

SELECT throws_ok(
  $$ SELECT confirm_invoice_paid('f5000000-0000-0000-0000-0000000000a1') $$,
  'P0001', 'invoice is already paid',
  'confirming twice is refused — a second audit row would claim a second payment');

RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"fd000000-0000-0000-0000-000000000004","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT confirm_invoice_paid('f5000000-0000-0000-0000-0000000000a2') $$,
  'P0001', 'not allowed to confirm this invoice',
  'the serving coach can no longer confirm an invoice paid (P11)');

SELECT is(
  (SELECT count(*)::int FROM invoices WHERE id = 'f5000000-0000-0000-0000-0000000000a2'),
  0, 'the serving coach no longer reads the family''s invoices (X3)');

RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"fd000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT confirm_invoice_paid('f5000000-0000-0000-0000-0000000000a2');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"fd000000-0000-0000-0000-000000000002","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT claim_invoice_paid('f5000000-0000-0000-0000-0000000000a2') $$,
  'P0001', 'invoice is not outstanding',
  'a paid, never-claimed invoice cannot be claimed');

RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"fd000000-0000-0000-0000-000000000005","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT confirm_invoice_paid('f5000000-0000-0000-0000-0000000000a4') $$,
  'P0001', 'not allowed to confirm this invoice',
  'a coach who does not serve the family cannot confirm — counted as the same role that CAN');

RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"fd000000-0000-0000-0000-000000000002","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT confirm_invoice_paid('f5000000-0000-0000-0000-0000000000a4') $$,
  'P0001', 'not allowed to confirm this invoice',
  'a parent cannot confirm their own invoice paid');

RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
