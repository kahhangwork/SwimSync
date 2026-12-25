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

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES ('00000000-0000-0000-0000-000000000000', 'a10e0000-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated',
  'phone-tests-coach@swimsync.test', crypt('password123', gen_salt('bf')), now(), '{"provider":"email"}',
  '{"full_name":"Phone Test Coach","role":"coach","tenant_id":"a10e0000-0000-0000-7000-000000000001"}', now(), now(), '', '', '', '');

INSERT INTO locations (id, tenant_id, name)
VALUES ('a10e0000-0000-0000-0000-0000000000e1', 'a10e0000-0000-0000-7000-000000000001', 'Phone Test Pool');

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('a10e0000-0000-0000-0000-0000000000e2', 'a10e0000-0000-0000-7000-000000000001', 'Phone Test Group');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id, tenant_id)
SELECT v.id, c.id, v.title, lower(trim(to_char(app_today() - v.days_ago, 'day')))::day_of_week, v.starts::time, v.ends::time,
       'a10e0000-0000-0000-0000-0000000000e1', 40.00, 'a10e0000-0000-0000-0000-0000000000e2', 'a10e0000-0000-0000-7000-000000000001'
  FROM coaches c,
       (VALUES ('a10e0000-0000-0000-0000-0000000000f1'::uuid, 'Phone Yesterday', 1, '16:30', '17:15'),
               ('a10e0000-0000-0000-0000-0000000000f2'::uuid, 'Phone Today', 0, '10:15', '11:00')) AS v(id, title, days_ago, starts, ends)
 WHERE c.profile_id = 'a10e0000-0000-0000-0000-0000000000b2';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, is_active, tenant_id)
VALUES ('a10e0000-0000-0000-0000-0000000000d2', 'Kim Phone', '2017-03-03', 'assigned', TRUE, 'a10e0000-0000-0000-7000-000000000001'),
       ('a10e0000-0000-0000-0000-0000000000d3', 'Lee Phone', '2017-04-04', 'assigned', TRUE, 'a10e0000-0000-0000-7000-000000000001'),
       ('a10e0000-0000-0000-0000-0000000000d4', 'Sam Phone', '2017-05-05', 'assigned', TRUE, 'a10e0000-0000-0000-7000-000000000001');

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at)
VALUES ('a10e0000-0000-0000-0000-0000000000d2', 'a10e0000-0000-0000-0000-0000000000f1', app_now() - interval '3 days'),
       ('a10e0000-0000-0000-0000-0000000000d3', 'a10e0000-0000-0000-0000-0000000000f1', app_now() - interval '3 days'),
       ('a10e0000-0000-0000-0000-0000000000d4', 'a10e0000-0000-0000-0000-0000000000f2', app_now() - interval '3 days');

COMMIT;
