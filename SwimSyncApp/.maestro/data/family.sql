BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code, paynow_mobile)
VALUES ('a10e0000-0000-0000-7000-000000000001', 'phone-tests', 'Phone Test Swim', 'SWIM-PHNE', '91234567');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES ('00000000-0000-0000-0000-000000000000', 'a10e0000-0000-0000-0000-0000000000b1', 'authenticated', 'authenticated',
  'phone-tests-parent@swimsync.test', crypt('password123', gen_salt('bf')), now(), '{"provider":"email"}',
  '{"full_name":"Phone Test Parent","role":"parent"}', now(), now(), '', '', '', '');

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT id, 'a10e0000-0000-0000-7000-000000000001' FROM parents WHERE profile_id = 'a10e0000-0000-0000-0000-0000000000b1';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, is_active, tenant_id)
VALUES ('a10e0000-0000-0000-0000-0000000000d1', 'Pat Phone', '2018-07-07', 'assigned', TRUE, 'a10e0000-0000-0000-7000-000000000001');

INSERT INTO parent_students (parent_id, student_id)
SELECT id, 'a10e0000-0000-0000-0000-0000000000d1' FROM parents WHERE profile_id = 'a10e0000-0000-0000-0000-0000000000b1';

INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, net_amount, reference_number, public_token)
SELECT 'a10e0000-0000-0000-0000-0000000000c1', id, 'a10e0000-0000-0000-7000-000000000001', '2026-06', 88.00, 88.00,
       'INV-2026-9941', 'a10e0000c0ffee00a10e0000c0ffee00'
  FROM parents WHERE profile_id = 'a10e0000-0000-0000-0000-0000000000b1';

COMMIT;
