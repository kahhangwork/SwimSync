
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(12);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('99999999-0000-0000-0000-000000000001', 'tap-constraints', 'TAP Constraints', 'SWIM-TC01');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','a0000000-0000-0000-0000-0000000000c2',
   'authenticated','authenticated','con-coach@test.local', crypt('x', gen_salt('bf')),
   app_now(), '{"provider":"email"}','{"full_name":"Con Coach","role":"coach","tenant_id":"99999999-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','a0000000-0000-0000-0000-0000000000d2',
   'authenticated','authenticated','con-parent@test.local', crypt('x', gen_salt('bf')),
   app_now(), '{"provider":"email"}','{"full_name":"Con Parent","role":"parent"}', app_now(), app_now(), '', '', '', '');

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
SELECT 'b0000000-0000-0000-0000-000000000002', co.id, 'Con Class', 'saturday','10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 30,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = co.tenant_id
           AND lower(trim(cc.name)) = 'default group')
FROM coaches co WHERE co.profile_id='a0000000-0000-0000-0000-0000000000c2';

INSERT INTO students (id, full_name, assignment_status, tenant_id)
VALUES ('c0000000-0000-0000-0000-000000000002','Con Kid','assigned','99999999-0000-0000-0000-000000000001');

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'c0000000-0000-0000-0000-000000000002' FROM parents p WHERE p.profile_id='a0000000-0000-0000-0000-0000000000d2';

INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES ('c0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002', TRUE);

INSERT INTO lesson_sessions (id, class_id, session_date, status)
VALUES ('d0000000-0000-0000-0000-000000000003','b0000000-0000-0000-0000-000000000002','2026-01-03','completed');

INSERT INTO invoices (tenant_id, id, parent_id, billing_month, gross_amount, credit_applied, net_amount, status)
SELECT '99999999-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000002', p.id, '2026-01', 30, 0, 30, 'outstanding'
FROM parents p WHERE p.profile_id='a0000000-0000-0000-0000-0000000000d2';

INSERT INTO invoice_items (id, invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
VALUES ('f0000000-0000-0000-0000-000000000002','e0000000-0000-0000-0000-000000000002',
        'c0000000-0000-0000-0000-000000000002','d0000000-0000-0000-0000-000000000003','present',30,'Con Class','2026-01-03');

INSERT INTO credit_notes (tenant_id, id, reference_number, parent_id, student_id, invoice_id, invoice_item_id,
  lesson_session_id, amount, original_status, corrected_status, status)
SELECT '99999999-0000-0000-0000-000000000001', '0c000000-0000-0000-0000-000000000001','CN-TEST-0001', p.id,
       'c0000000-0000-0000-0000-000000000002','e0000000-0000-0000-0000-000000000002',
       'f0000000-0000-0000-0000-000000000002','d0000000-0000-0000-0000-000000000003',
       30,'present','absent','available'
FROM parents p WHERE p.profile_id='a0000000-0000-0000-0000-0000000000d2';

SELECT throws_ok($$
  INSERT INTO invoices (tenant_id, parent_id, billing_month, gross_amount, credit_applied, net_amount, status)
  SELECT '99999999-0000-0000-0000-000000000001', p.id, '2026-01', 99, 0, 99, 'outstanding' FROM parents p WHERE p.profile_id='a0000000-0000-0000-0000-0000000000d2'
$$, '23505', NULL, 'a parent cannot have two invoices for the same billing month');

SELECT throws_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active)
  VALUES ('c0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002', TRUE)
$$, '23505', NULL, 'a student cannot be enrolled in the SAME class twice');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'b0000000-0000-0000-0000-00000000000c', co.id, 'Con Class Two', 'saturday','14:00','15:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 30,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = co.tenant_id
           AND lower(trim(cc.name)) = 'default group')
FROM coaches co WHERE co.profile_id='a0000000-0000-0000-0000-0000000000c2';

SELECT lives_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active)
  VALUES ('c0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-00000000000c', TRUE)
$$, 'a student CAN hold a second active enrolment in a different class');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'b0000000-0000-0000-0000-00000000000d', co.id, 'Con Class Clash', 'saturday','10:30','11:30',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 30,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = co.tenant_id
           AND lower(trim(cc.name)) = 'default group')
FROM coaches co WHERE co.profile_id='a0000000-0000-0000-0000-0000000000c2';

SELECT throws_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, is_active)
  VALUES ('c0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-00000000000d', TRUE)
$$, 'P0001', NULL, 'a student cannot be in two classes at the same time');

SELECT throws_ok($$
  INSERT INTO credit_applications (credit_note_id, invoice_id, amount)
  VALUES ('0c000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000002', 0)
$$, '23514', NULL, 'credit_applications.amount must be > 0');

INSERT INTO lesson_sessions (id, class_id, session_date, status)
VALUES ('d0000000-0000-0000-0000-000000000005','b0000000-0000-0000-0000-000000000002','2026-01-17','completed');
INSERT INTO invoice_items (id, invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
VALUES ('f0000000-0000-0000-0000-000000000005','e0000000-0000-0000-0000-000000000002',
        'c0000000-0000-0000-0000-000000000002','d0000000-0000-0000-0000-000000000005','present',30,'Con Class','2026-01-17');

SELECT throws_ok($$
  INSERT INTO credit_notes (tenant_id, reference_number, parent_id, student_id, invoice_id, invoice_item_id,
    lesson_session_id, amount, original_status, corrected_status, status)
  SELECT '99999999-0000-0000-0000-000000000001', 'CN-TEST-NEG', p.id,
         'c0000000-0000-0000-0000-000000000002','e0000000-0000-0000-0000-000000000002',
         'f0000000-0000-0000-0000-000000000005','d0000000-0000-0000-0000-000000000005',
         -5,'present','absent','available'
  FROM parents p WHERE p.profile_id='a0000000-0000-0000-0000-0000000000d2'
$$, '23514', 'new row for relation "credit_notes" violates check constraint "credit_notes_amount_nonnegative"',
   'a credit note cannot be issued for a negative amount');

SELECT throws_ok($$
  UPDATE credit_notes SET amount = -0.01 WHERE id = '0c000000-0000-0000-0000-000000000001'
$$, '23514', 'new row for relation "credit_notes" violates check constraint "credit_notes_amount_nonnegative"',
   'an existing credit note cannot be changed to a negative amount');

INSERT INTO lesson_sessions (id, class_id, session_date, status)
VALUES ('d0000000-0000-0000-0000-000000000004','b0000000-0000-0000-0000-000000000002','2026-01-10','completed');

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('d0000000-0000-0000-0000-000000000004','c0000000-0000-0000-0000-000000000002','present',
        'a0000000-0000-0000-0000-0000000000c2');

INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
VALUES ('e0000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-000000000002',
        'd0000000-0000-0000-0000-000000000004','present',0,'Con Class','2026-01-10');

SELECT lives_ok($$
  UPDATE attendance SET status = 'absent', edit_reason = 'free lesson corrected'
   WHERE lesson_session_id = 'd0000000-0000-0000-0000-000000000004'
     AND student_id = 'c0000000-0000-0000-0000-000000000002'
$$, 'correcting a billed S$0 lesson is not blocked by the credit-note amount check');

SELECT is(
  (SELECT amount FROM credit_notes WHERE lesson_session_id = 'd0000000-0000-0000-0000-000000000004'),
  0.00::numeric, 'the S$0 correction issues a S$0 credit note');

SET LOCAL role authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"a0000000-0000-0000-0000-0000000000d2","role":"authenticated"}', true);
SELECT throws_ok($$
  UPDATE credit_notes SET reason='tampered'
    WHERE id='0c000000-0000-0000-0000-000000000001'
$$, '42501', NULL, 'an authenticated user cannot modify a credit note');

SELECT throws_ok($$
  UPDATE credit_notes SET email_sent_at=NULL
    WHERE id='0c000000-0000-0000-0000-000000000001'
$$, '42501', NULL,
   'an authenticated user cannot clear a credit note''s email_sent_at claim');

SELECT * FROM finish();
ROLLBACK;
