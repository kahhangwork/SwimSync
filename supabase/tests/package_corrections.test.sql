
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(15);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');


INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('ba000000-0000-0000-0000-000000000001','pkc-a','Pkg Corrections Swim','SWIM-PKCA');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','bd000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','pkc-coach@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Pkc Coach","role":"tenant_admin","is_coach":true,"tenant_id":"ba000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','bb000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','pkc-parent@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"Pkc Parent","role":"parent"}',
   app_now(), app_now(), '','','','');

CREATE TEMP TABLE pkc AS
SELECT
  (SELECT p.id FROM parents p JOIN profiles pr ON pr.id = p.profile_id
    WHERE pr.email = 'pkc-parent@test.local') AS parent_id,
  (SELECT co.id FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
    WHERE pr.email = 'pkc-coach@test.local') AS coach_id;

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT parent_id, 'ba000000-0000-0000-0000-000000000001' FROM pkc;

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

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT 'be000000-0000-0000-0000-000000000001', coach_id, 'Corr Class', 'saturday',
       '10:00','11:00',
       (SELECT l.id FROM locations l
          JOIN coaches co ON co.tenant_id = l.tenant_id
         WHERE co.id = pkc.coach_id
           AND lower(trim(l.name)) = 'default location'), 50.00,
       (SELECT cc.id FROM class_categories cc
          JOIN coaches co ON co.tenant_id = cc.tenant_id
         WHERE co.id = pkc.coach_id
           AND lower(trim(cc.name)) = 'default group')
  FROM pkc;

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id)
VALUES ('b5000000-0000-0000-0000-000000000001','Corr Kid','2018-01-01','assigned',
        'ba000000-0000-0000-0000-000000000001');
INSERT INTO parent_students (parent_id, student_id)
SELECT parent_id, 'b5000000-0000-0000-0000-000000000001' FROM pkc;

INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson, validity_months)
VALUES ('bd100000-0000-0000-0000-000000000001','ba000000-0000-0000-0000-000000000001',
        'Corr 10-pack', 10, 40.00, 12);

INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, confirmed_at)
SELECT 'bf000000-0000-0000-0000-000000000001','ba000000-0000-0000-0000-000000000001',
       parent_id, 'bd100000-0000-0000-0000-000000000001', 'active',
       app_now() - interval '30 days'
FROM pkc;
UPDATE parent_packages SET value_remaining = 360.00
 WHERE id = 'bf000000-0000-0000-0000-000000000001';

INSERT INTO lesson_sessions (id, class_id, session_date) VALUES
  ('b6000000-0000-0000-0000-000000000001','be000000-0000-0000-0000-000000000001',
   '2026-09-01'::date),
  ('b6000000-0000-0000-0000-000000000002','be000000-0000-0000-0000-000000000001',
   '2026-09-08'::date);

INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount,
                      package_applied, credit_applied, net_amount, status)
SELECT 'b7000000-0000-0000-0000-000000000001', parent_id,
       'ba000000-0000-0000-0000-000000000001',
       '2026-08',
       90.00, 40.00, 0.00, 50.00, 'outstanding'
FROM pkc;

INSERT INTO invoice_items (id, invoice_id, student_id, lesson_session_id,
                           attendance_status, amount, class_title, session_date, student_name)
VALUES
  ('b8000000-0000-0000-0000-000000000001','b7000000-0000-0000-0000-000000000001',
   'b5000000-0000-0000-0000-000000000001','b6000000-0000-0000-0000-000000000001',
   'present', 40.00, 'Corr Class',
   '2026-09-01'::date, 'Corr Kid'),
  ('b8000000-0000-0000-0000-000000000002','b7000000-0000-0000-0000-000000000001',
   'b5000000-0000-0000-0000-000000000001','b6000000-0000-0000-0000-000000000002',
   'present', 50.00, 'Corr Class',
   '2026-09-08'::date, 'Corr Kid');

INSERT INTO package_applications (id, parent_package_id, invoice_item_id, amount)
VALUES ('b9000000-0000-0000-0000-000000000001','bf000000-0000-0000-0000-000000000001',
        'b8000000-0000-0000-0000-000000000001', 40.00);

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('b6000000-0000-0000-0000-000000000001','b5000000-0000-0000-0000-000000000001',
   'present','bd000000-0000-0000-0000-000000000001'),
  ('b6000000-0000-0000-0000-000000000002','b5000000-0000-0000-0000-000000000001',
   'present','bd000000-0000-0000-0000-000000000001');
SELECT is((SELECT count(*)::int FROM package_applications WHERE parent_package_id = 'bf000000-0000-0000-0000-000000000001')
          || '/' || (SELECT value_remaining FROM parent_packages WHERE id = 'bf000000-0000-0000-0000-000000000001'),
  '1/360.00', '(fixture) marking an invoiced lesson draws nothing — the invoice-time row is the only draw');


UPDATE attendance SET status = 'absent', edit_reason = 'was away'
 WHERE lesson_session_id = 'b6000000-0000-0000-0000-000000000001'
   AND student_id = 'b5000000-0000-0000-0000-000000000001';

SELECT is(
  (SELECT value_remaining FROM parent_packages
    WHERE id = 'bf000000-0000-0000-0000-000000000001'),
  400.00::numeric, 'the drawn value goes BACK on the package');

SELECT isnt(
  (SELECT reversed_at FROM package_applications
    WHERE id = 'b9000000-0000-0000-0000-000000000001'),
  NULL, 'the ledger row is REVERSED, not deleted — append-only history');

SELECT is(
  (SELECT count(*)::int FROM credit_notes
    WHERE tenant_id = 'ba000000-0000-0000-0000-000000000001'),
  0, 'NO cash credit note for a package-funded line (the double-refund hole)');

SELECT is(
  (SELECT count(*)::int FROM parent_tenant_balances
    WHERE tenant_id = 'ba000000-0000-0000-0000-000000000001'
      AND credit_balance <> 0),
  0, 'the tenant cash-credit balance is untouched');


UPDATE attendance SET status = 'present'
 WHERE lesson_session_id = 'b6000000-0000-0000-0000-000000000001'
   AND student_id = 'b5000000-0000-0000-0000-000000000001';
SELECT is(
  (SELECT value_remaining || '/' || (SELECT count(*) FROM package_applications pa
     WHERE pa.invoice_item_id = 'b8000000-0000-0000-0000-000000000001' AND pa.reversed_at IS NULL)
     FROM parent_packages WHERE id = 'bf000000-0000-0000-0000-000000000001'),
  '360.00/1', 'going back to Present takes the package lesson again, once');
UPDATE attendance SET status = 'absent', edit_reason = 'flip-flop'
 WHERE lesson_session_id = 'b6000000-0000-0000-0000-000000000001'
   AND student_id = 'b5000000-0000-0000-0000-000000000001';

SELECT is(
  (SELECT value_remaining FROM parent_packages
    WHERE id = 'bf000000-0000-0000-0000-000000000001'),
  400.00::numeric, 'a second correction of the same line does NOT restore twice');

SELECT is(
  (SELECT count(*)::int FROM credit_notes
    WHERE tenant_id = 'ba000000-0000-0000-0000-000000000001'),
  0, '…and does NOT fall through to a cash credit note either');

SELECT is(
  (SELECT count(*)::int FROM package_applications
    WHERE invoice_item_id = 'b8000000-0000-0000-0000-000000000001' AND reversed_at IS NULL),
  0, 'no package use is left on the line after the last Absent');


UPDATE attendance SET status = 'cancelled_rain', edit_reason = 'storm'
 WHERE lesson_session_id = 'b6000000-0000-0000-0000-000000000002'
   AND student_id = 'b5000000-0000-0000-0000-000000000001';

SELECT is(
  (SELECT count(*)::int FROM credit_notes
    WHERE tenant_id = 'ba000000-0000-0000-0000-000000000001'
      AND invoice_item_id = 'b8000000-0000-0000-0000-000000000002'),
  1, 'an AD-HOC line still gets its cash credit note exactly as before');

SELECT is(
  (SELECT amount FROM credit_notes
    WHERE invoice_item_id = 'b8000000-0000-0000-0000-000000000002'),
  50.00::numeric, '…for the invoiced amount');

SELECT is(
  (SELECT credit_balance FROM parent_tenant_balances ptb
    WHERE ptb.tenant_id = 'ba000000-0000-0000-0000-000000000001'
      AND ptb.parent_id = (SELECT parent_id FROM pkc)),
  50.00::numeric, '…accruing to the tenant cash balance');

SELECT is(
  (SELECT value_remaining FROM parent_packages
    WHERE id = 'bf000000-0000-0000-0000-000000000001'),
  400.00::numeric, '…and the package is not involved at all');


UPDATE parent_packages SET value_remaining = 360.00
 WHERE id = 'bf000000-0000-0000-0000-000000000001';

INSERT INTO lesson_sessions (id, class_id, session_date) VALUES
  ('b6000000-0000-0000-0000-000000000003','be000000-0000-0000-0000-000000000001',
   '2026-08-25'::date);
INSERT INTO invoice_items (id, invoice_id, student_id, lesson_session_id,
                           attendance_status, amount, class_title, session_date, student_name)
VALUES ('b8000000-0000-0000-0000-000000000003','b7000000-0000-0000-0000-000000000001',
        'b5000000-0000-0000-0000-000000000001','b6000000-0000-0000-0000-000000000003',
        'present', 40.00, 'Corr Class',
        '2026-08-25'::date, 'Corr Kid');
INSERT INTO package_applications (parent_package_id, invoice_item_id, amount)
VALUES ('bf000000-0000-0000-0000-000000000001','b8000000-0000-0000-0000-000000000003', 40.00);
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('b6000000-0000-0000-0000-000000000003','b5000000-0000-0000-0000-000000000001',
   'present','bd000000-0000-0000-0000-000000000001');

UPDATE parent_packages
   SET expires_on = '2026-09-14'::date
 WHERE id = 'bf000000-0000-0000-0000-000000000001';

UPDATE attendance SET status = 'absent', edit_reason = 'late correction'
 WHERE lesson_session_id = 'b6000000-0000-0000-0000-000000000003'
   AND student_id = 'b5000000-0000-0000-0000-000000000001';

SELECT is(
  (SELECT value_remaining FROM parent_packages
    WHERE id = 'bf000000-0000-0000-0000-000000000001'),
  400.00::numeric,
  'value wrongly taken is returned even to an EXPIRED package');

SELECT * FROM finish();
ROLLBACK;
