
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(13);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('99999999-0000-0000-0000-000000000002', 'tap-creditnote', 'TAP CreditNote', 'SWIM-TC02');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','a0000000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','tap-coach@test.local', crypt('x', gen_salt('bf')),
   app_now(), '{"provider":"email"}','{"full_name":"TAP Coach","role":"coach","tenant_id":"99999999-0000-0000-0000-000000000002"}',
   app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','a0000000-0000-0000-0000-0000000000b2',
   'authenticated','authenticated','tap-parent@test.local', crypt('x', gen_salt('bf')),
   app_now(), '{"provider":"email"}','{"full_name":"TAP Parent","role":"parent"}',
   app_now(), app_now(), '', '', '', '');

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
SELECT 'b0000000-0000-0000-0000-000000000001', co.id, 'TAP Class', 'saturday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 30.00,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = co.tenant_id
           AND lower(trim(cc.name)) = 'default group')
FROM coaches co WHERE co.profile_id = 'a0000000-0000-0000-0000-0000000000c1';

INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id)
VALUES ('c0000000-0000-0000-0000-000000000001', 'TAP Kid', 'assigned', TRUE,'99999999-0000-0000-0000-000000000002');

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'c0000000-0000-0000-0000-000000000001'
FROM parents p WHERE p.profile_id = 'a0000000-0000-0000-0000-0000000000b2';

INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES ('c0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001', TRUE);

INSERT INTO lesson_sessions (id, class_id, session_date, status) VALUES
  ('d0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001','2026-01-03','completed'),
  ('d0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000001','2026-01-10','completed');

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('d0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001','present','a0000000-0000-0000-0000-0000000000c1'),
  ('d0000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-000000000001','present','a0000000-0000-0000-0000-0000000000c1');

INSERT INTO invoices (tenant_id, id, parent_id, billing_month, gross_amount, credit_applied, net_amount, status)
SELECT '99999999-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001', p.id, '2026-01', 30.00, 0.00, 30.00, 'outstanding'
FROM parents p WHERE p.profile_id = 'a0000000-0000-0000-0000-0000000000b2';

INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
VALUES ('e0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001',
        'd0000000-0000-0000-0000-000000000001','present', 30.00, 'TAP Class', '2026-01-03');

UPDATE attendance SET status = 'absent'
  WHERE lesson_session_id = 'd0000000-0000-0000-0000-000000000002';
SELECT is(
  (SELECT count(*)::int FROM credit_notes WHERE lesson_session_id = 'd0000000-0000-0000-0000-000000000002'),
  0, 'no credit note for an edit on a non-invoiced lesson');

SELECT throws_ok($$ UPDATE attendance SET status = 'trial_paid'
  WHERE lesson_session_id = 'd0000000-0000-0000-0000-000000000001' $$, 'TR001',
  'TAP Kid: this lesson is already on an invoice as Present, so it can''t be changed to a paid trial. None of your changes were saved. Mark TAP Kid Absent to credit the lesson in full, then collect the trial price separately.',
  'an invoiced lesson cannot become a paid trial');
SELECT is(
  (SELECT count(*)::int FROM credit_notes WHERE lesson_session_id = 'd0000000-0000-0000-0000-000000000001'),
  0, 'and the refused change makes no credit note');

UPDATE attendance SET status = 'absent', edit_reason = 'correction'
  WHERE lesson_session_id = 'd0000000-0000-0000-0000-000000000001';
SELECT is(
  (SELECT count(*)::int FROM credit_notes WHERE lesson_session_id = 'd0000000-0000-0000-0000-000000000001'),
  1, 'exactly one credit note issued on invoiced billable->non-billable');
SELECT is(
  (SELECT amount FROM credit_notes WHERE lesson_session_id = 'd0000000-0000-0000-0000-000000000001'),
  30.00, 'credit note amount equals the invoiced item amount');
SELECT is(
  (SELECT status FROM credit_notes WHERE lesson_session_id = 'd0000000-0000-0000-0000-000000000001'),
  'available', 'new credit note is available');
SELECT is(
  (SELECT b.credit_balance FROM parent_tenant_balances b
     JOIN parents p ON p.id = b.parent_id
    WHERE p.profile_id = 'a0000000-0000-0000-0000-0000000000b2'
      AND b.tenant_id = '99999999-0000-0000-0000-000000000002'),
  30.00, 'the ISSUING tenant''s balance is incremented by the credit amount');

SELECT is(
  (SELECT count(*)::int FROM invoices WHERE id = 'e0000000-0000-0000-0000-000000000001'),
  1, '11.6: the original invoice still exists (the correction did not delete it)');
SELECT is(
  (SELECT gross_amount FROM invoices WHERE id = 'e0000000-0000-0000-0000-000000000001'),
  30.00, '11.6: the original invoice gross_amount is unchanged (historical record)');
SELECT is(
  (SELECT status::text FROM invoices WHERE id = 'e0000000-0000-0000-0000-000000000001'),
  'outstanding', '11.6: the original invoice status is unchanged (not re-computed)');
SELECT is(
  (SELECT invoice_id FROM credit_notes WHERE lesson_session_id = 'd0000000-0000-0000-0000-000000000001'),
  'e0000000-0000-0000-0000-000000000001'::uuid,
  '11.6: the credit note links back to the original invoice');

UPDATE attendance SET edit_reason = 'noop'
  WHERE lesson_session_id = 'd0000000-0000-0000-0000-000000000001';
SELECT is(
  (SELECT count(*)::int FROM credit_notes WHERE lesson_session_id = 'd0000000-0000-0000-0000-000000000001'),
  1, 'a same-status update does not issue another credit note');

SELECT * FROM finish();
ROLLBACK;
