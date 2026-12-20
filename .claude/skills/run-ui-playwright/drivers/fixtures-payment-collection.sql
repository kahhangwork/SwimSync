
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code, paynow_mobile)
VALUES ('da100000-0000-0000-0000-000000000001','pay-driver','Pay Driver Swim',
        'SWIM-PAYD','91234567')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','da100000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','pay-driver-admin@swimsync.test',
   crypt('password123', gen_salt('bf')), now(), '{"provider":"email"}',  -- clock-real: auth.users stamps are real time
   '{"full_name":"Pay Driver Admin","role":"tenant_admin","tenant_id":"da100000-0000-0000-0000-000000000001"}',
   now(), now(), '','','',''),  -- clock-real: auth.users stamps are real time
  ('00000000-0000-0000-0000-000000000000','da100000-0000-0000-0000-0000000000b1',
   'authenticated','authenticated','pay-driver-parent@swimsync.test',
   crypt('password123', gen_salt('bf')), now(), '{"provider":"email"}',  -- clock-real: auth.users stamps are real time
   '{"full_name":"Pay Driver Parent","role":"parent"}',
   now(), now(), '','','','')  -- clock-real: auth.users stamps are real time
ON CONFLICT (id) DO NOTHING;

UPDATE profiles SET phone = '+6591112222'
 WHERE id = 'da100000-0000-0000-0000-0000000000b1';

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'da100000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id = 'da100000-0000-0000-0000-0000000000b1'
ON CONFLICT DO NOTHING;

INSERT INTO students (id, full_name, assignment_status, tenant_id)
VALUES ('da100000-0000-0000-0000-0000000000d1','Pay Driver Kid','assigned',
        'da100000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'da100000-0000-0000-0000-0000000000d1'
  FROM parents p WHERE p.profile_id = 'da100000-0000-0000-0000-0000000000b1'
ON CONFLICT DO NOTHING;

INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount,
                      net_amount, reference_number, public_token)
SELECT 'da100000-0000-0000-0000-0000000000c1', p.id,
       'da100000-0000-0000-0000-000000000001', '2026-06', 88.00, 88.00,
       'INV-2026-9901', 'da100000c0ffee00da100000c0ffee00'
  FROM parents p WHERE p.profile_id = 'da100000-0000-0000-0000-0000000000b1'
ON CONFLICT (id) DO NOTHING;

DELETE FROM payment_records
 WHERE invoice_id = 'da100000-0000-0000-0000-0000000000c1';
UPDATE invoices
   SET status = 'outstanding', paid_at = NULL, paid_marked_by = NULL,
       paid_claimed_at = NULL, reminded_at = NULL
 WHERE id = 'da100000-0000-0000-0000-0000000000c1';

COMMIT;
