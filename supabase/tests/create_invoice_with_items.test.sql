BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(28);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('99999999-0000-0000-0000-0000000000f1', 'tap-mkinv',  'TAP Draw',  'SWIM-MKI1'),
  ('99999999-0000-0000-0000-0000000000f2', 'tap-mkinv2', 'TAP Draw2', 'SWIM-MKI2');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','tap-mkinv-coach@test.local', crypt('x', gen_salt('bf')),
   app_now(), '{"provider":"email"}','{"full_name":"Draw Coach","role":"coach","tenant_id":"99999999-0000-0000-0000-0000000000f1"}',
   app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-0000000000b1',
   'authenticated','authenticated','tap-mkinv-p1@test.local', crypt('x', gen_salt('bf')),
   app_now(), '{"provider":"email"}','{"full_name":"Draw P1","role":"parent"}',
   app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-0000000000b2',
   'authenticated','authenticated','tap-mkinv-p2@test.local', crypt('x', gen_salt('bf')),
   app_now(), '{"provider":"email"}','{"full_name":"Draw P2","role":"parent"}',
   app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-0000000000b3',
   'authenticated','authenticated','tap-mkinv-p3@test.local', crypt('x', gen_salt('bf')),
   app_now(), '{"provider":"email"}','{"full_name":"Draw P3","role":"parent"}',
   app_now(), app_now(), '', '', '', '');

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE NOT EXISTS (SELECT 1 FROM class_categories c
    WHERE c.tenant_id = t.id AND lower(trim(c.name)) = 'default group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'b2000000-0000-0000-0000-000000000001', co.id, 'Draw Class', 'saturday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 30.00,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = co.tenant_id AND lower(trim(cc.name)) = 'default group')
FROM coaches co WHERE co.profile_id = 'a2000000-0000-0000-0000-0000000000c1';

INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id) VALUES
  ('c2000000-0000-0000-0000-000000000001', 'Draw Kid 1', 'assigned', TRUE, '99999999-0000-0000-0000-0000000000f1'),
  ('c2000000-0000-0000-0000-000000000002', 'Draw Kid 2', 'assigned', TRUE, '99999999-0000-0000-0000-0000000000f1'),
  ('c2000000-0000-0000-0000-000000000003', 'Draw Kid 3', 'assigned', TRUE, '99999999-0000-0000-0000-0000000000f1');

INSERT INTO lesson_sessions (id, class_id, session_date, status)
SELECT ('d2000000-0000-0000-0000-00000000000' || g)::uuid,
       'b2000000-0000-0000-0000-000000000001',
       ('2026-01-0' || g)::date, 'completed'
FROM generate_series(1,6) g;

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
SELECT ('d2000000-0000-0000-0000-00000000000' || g)::uuid, 'c2000000-0000-0000-0000-000000000001', 'present', 'a2000000-0000-0000-0000-0000000000c1'
FROM generate_series(1,6) g;

INSERT INTO invoices (tenant_id, id, parent_id, billing_month, gross_amount, credit_applied, net_amount, status)
SELECT '99999999-0000-0000-0000-0000000000f1', 'e2000000-0000-0000-0000-0000000000f0',
       p.id, '2026-01', 180.00, 0.00, 180.00, 'outstanding'
FROM parents p WHERE p.profile_id = 'a2000000-0000-0000-0000-0000000000b1';

INSERT INTO invoice_items (id, invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
SELECT ('f2000000-0000-0000-0000-00000000000' || g)::uuid,
       'e2000000-0000-0000-0000-0000000000f0',
       'c2000000-0000-0000-0000-000000000001',
       ('d2000000-0000-0000-0000-00000000000' || g)::uuid,
       'present', 30.00, 'Draw Class', ('2026-01-0' || g)::date
FROM generate_series(1,6) g;

INSERT INTO credit_notes (id, reference_number, tenant_id, parent_id, student_id, invoice_id,
  invoice_item_id, lesson_session_id, amount, original_status, corrected_status,
  issued_at, status)
SELECT v.id, v.ref, v.tenant::uuid,
       (SELECT p.id FROM parents p WHERE p.profile_id = v.prof::uuid),
       v.student::uuid, 'e2000000-0000-0000-0000-0000000000f0', v.item::uuid, v.sess::uuid,
       v.amount, 'present', 'absent', v.issued, v.status
FROM (VALUES
  ('11110000-0000-0000-0000-000000000001'::uuid,'CN-MKI-0001','99999999-0000-0000-0000-0000000000f1','a2000000-0000-0000-0000-0000000000b1',
     'c2000000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001',
     20.00,'2026-01-10 00:00+00'::timestamptz,'available'),
  ('11110000-0000-0000-0000-000000000002'::uuid,'CN-MKI-0002','99999999-0000-0000-0000-0000000000f1','a2000000-0000-0000-0000-0000000000b1',
     'c2000000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000002','d2000000-0000-0000-0000-000000000002',
     30.00,'2026-01-11 00:00+00'::timestamptz,'available'),
  ('11110000-0000-0000-0000-000000000063'::uuid,'CN-MKI-00T2','99999999-0000-0000-0000-0000000000f2','a2000000-0000-0000-0000-0000000000b1',
     'c2000000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000003','d2000000-0000-0000-0000-000000000003',
     50.00,'2026-01-09 00:00+00'::timestamptz,'available'),
  ('11110000-0000-0000-0000-000000000003'::uuid,'CN-MKI-0003','99999999-0000-0000-0000-0000000000f1','a2000000-0000-0000-0000-0000000000b2',
     'c2000000-0000-0000-0000-000000000002','f2000000-0000-0000-0000-000000000004','d2000000-0000-0000-0000-000000000004',
     40.00,'2026-01-13 00:00+00'::timestamptz,'available'),
  ('11110000-0000-0000-0000-000000000004'::uuid,'CN-MKI-0004','99999999-0000-0000-0000-0000000000f1','a2000000-0000-0000-0000-0000000000b3',
     'c2000000-0000-0000-0000-000000000003','f2000000-0000-0000-0000-000000000005','d2000000-0000-0000-0000-000000000005',
     20.00,'2026-01-14 00:00+00'::timestamptz,'reversed'),
  ('11110000-0000-0000-0000-000000000005'::uuid,'CN-MKI-0005','99999999-0000-0000-0000-0000000000f1','a2000000-0000-0000-0000-0000000000b3',
     'c2000000-0000-0000-0000-000000000003','f2000000-0000-0000-0000-000000000006','d2000000-0000-0000-0000-000000000006',
     10.00,'2026-01-15 00:00+00'::timestamptz,'available')
) AS v(id, ref, tenant, prof, student, item, sess, amount, issued, status);

INSERT INTO credit_applications (credit_note_id, invoice_id, amount)
  VALUES ('11110000-0000-0000-0000-000000000005','e2000000-0000-0000-0000-0000000000f0', 10.00);

INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
SELECT p.id, '99999999-0000-0000-0000-0000000000f1', v.bal
FROM (VALUES
  ('a2000000-0000-0000-0000-0000000000b1', 50.00),
  ('a2000000-0000-0000-0000-0000000000b2', 40.00),
  ('a2000000-0000-0000-0000-0000000000b3', 30.00)
) AS v(prof, bal)
JOIN parents p ON p.profile_id = v.prof::uuid;
INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
SELECT p.id, '99999999-0000-0000-0000-0000000000f2', 50.00
FROM parents p WHERE p.profile_id = 'a2000000-0000-0000-0000-0000000000b1';

CREATE FUNCTION pg_temp.parent(p_prof TEXT) RETURNS UUID LANGUAGE sql SECURITY DEFINER AS
  $$ SELECT id FROM public.parents WHERE profile_id = p_prof::uuid $$;
CREATE FUNCTION pg_temp.item(p_amount NUMERIC, p_student TEXT DEFAULT 'c2000000-0000-0000-0000-000000000001')
RETURNS JSONB LANGUAGE sql AS
  $$ SELECT jsonb_build_object('student_id', p_student, 'lesson_session_id', 'd2000000-0000-0000-0000-000000000001',
       'attendance_status', 'present', 'amount', p_amount, 'class_title', 'Squad', 'session_date', '2026-03-07',
       'student_name', 'As Invoiced') $$;
CREATE FUNCTION pg_temp.make(p_month TEXT, p_items JSONB) RETURNS TEXT LANGUAGE sql AS
  $$ SELECT format('SELECT * FROM create_invoice_with_items(%L, %L, %L, %L)',
       pg_temp.parent('a2000000-0000-0000-0000-0000000000b1'), '99999999-0000-0000-0000-0000000000f1', p_month, p_items) $$;

CREATE FUNCTION pg_temp.priced(p_amount NUMERIC, p_date DATE, p_class TEXT DEFAULT 'b2000000-0000-0000-0000-000000000001')
RETURNS JSONB LANGUAGE sql AS
  $$ SELECT pg_temp.item(p_amount) || jsonb_build_object('session_date', p_date, 'price_class_id', p_class) $$;

INSERT INTO class_rates (class_id, price_per_lesson, paid_coach_id, effective_from)
SELECT id, 40.00, coach_id, '2026-05-15' FROM classes WHERE id = 'b2000000-0000-0000-0000-000000000001';

GRANT EXECUTE ON FUNCTION pg_temp.parent(TEXT)        TO service_role;
GRANT EXECUTE ON FUNCTION pg_temp.priced(NUMERIC, DATE, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION pg_temp.item(NUMERIC, TEXT)  TO service_role;
GRANT EXECUTE ON FUNCTION pg_temp.make(TEXT, JSONB)    TO service_role;

SELECT ok(
  has_function_privilege('service_role', 'public.create_invoice_with_items(uuid,uuid,text,jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.create_invoice_with_items(uuid,uuid,text,jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.create_invoice_with_items(uuid,uuid,text,jsonb)', 'EXECUTE'),
  'create_invoice_with_items is callable by service_role ONLY');

SET LOCAL ROLE service_role;

SELECT throws_ok(
  pg_temp.make('2026-03', jsonb_build_array(pg_temp.item(30), pg_temp.item(45.50, 'c2000000-0000-0000-0000-000000000002'))),
  'MK001', 'a mark changed after this invoice was worked out', 'a line whose mark was deleted refuses the whole invoice');
SELECT is((SELECT count(*)::int FROM invoices WHERE billing_month = '2026-03'
             AND tenant_id = '99999999-0000-0000-0000-0000000000f1'), 0, 'and leaves no invoice row behind');
SELECT throws_ok(pg_temp.make('2026-03', '[]'::jsonb), 'P0001',
  'create_invoice_with_items: an invoice needs at least one line item', 'an invoice with no line items is refused');
SELECT throws_ok(pg_temp.make('2026-03', NULL), 'P0001',
  'create_invoice_with_items: an invoice needs at least one line item', 'a NULL item list is refused');

CREATE TEMP TABLE made AS
  SELECT * FROM create_invoice_with_items(
    pg_temp.parent('a2000000-0000-0000-0000-0000000000b1'), '99999999-0000-0000-0000-0000000000f1', '2026-03',
    jsonb_build_array(pg_temp.item(30), pg_temp.item(45.50)));

SELECT is((SELECT count(*)::int FROM made), 1, 'returns one row');
SELECT is((SELECT gross_amount FROM invoices WHERE id = (SELECT invoice_id FROM made)), 75.50,
  'gross is the sum of the line items');
SELECT is((SELECT count(*)::int FROM invoice_items WHERE invoice_id = (SELECT invoice_id FROM made)
             AND student_name = 'As Invoiced'), 2, 'both line items are written, with the name as invoiced');
SELECT is((SELECT credit_applied FROM made), 50.00, 'the parent''s $50 credit is drawn');
SELECT is((SELECT net_amount FROM made), 25.50, 'net = gross - credit');
SELECT is((SELECT COALESCE(sum(amount), 0) FROM credit_applications WHERE invoice_id = (SELECT invoice_id FROM made)),
  50.00, 'credit_applied is backed by real draws');
SELECT is((SELECT credit_balance FROM parent_tenant_balances WHERE tenant_id = '99999999-0000-0000-0000-0000000000f1'
             AND parent_id = pg_temp.parent('a2000000-0000-0000-0000-0000000000b1')), 0.00, 'and the balance moved with it');
SELECT is((SELECT due_date FROM made), (SELECT due_date FROM invoices WHERE id = (SELECT invoice_id FROM made)),
  'returns the due date the trigger set');
SELECT throws_ok(pg_temp.make('2026-03', jsonb_build_array(pg_temp.item(30))), '23505',
  'duplicate key value violates unique constraint "invoices_parent_tenant_month_key"',
  'a second invoice for the same parent and month is refused');

RESET ROLE;
UPDATE parent_tenant_balances SET debit_balance = 5.00
 WHERE tenant_id = '99999999-0000-0000-0000-0000000000f1'
   AND parent_id = pg_temp.parent('a2000000-0000-0000-0000-0000000000b1');
INSERT INTO credit_applications (credit_note_id, invoice_id, amount, reversed_at, debited_at)
  VALUES ('11110000-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-0000000000f0', 1.00, app_now(), app_now());
SET LOCAL ROLE service_role;
SELECT throws_ok(pg_temp.make('2026-04', jsonb_build_array(pg_temp.item(30))), 'P0001',
  'debit fold reconciliation failed: stamped 1.00 but consumed 5.00 (folded/pending invariant drift)',
  'a credit step that fails refuses the whole invoice');
SELECT is((SELECT count(*)::int FROM invoices WHERE billing_month = '2026-04'
             AND tenant_id = '99999999-0000-0000-0000-0000000000f1'), 0, 'and leaves no invoice row behind either');

RESET ROLE;
UPDATE parent_tenant_balances SET debit_balance = 0
 WHERE tenant_id = '99999999-0000-0000-0000-0000000000f1';
DELETE FROM credit_applications WHERE credit_note_id = '11110000-0000-0000-0000-000000000001' AND debited_at IS NOT NULL;
SET LOCAL ROLE service_role;
SELECT throws_ok(pg_temp.make('2026-05', jsonb_build_array(pg_temp.priced(30, '2026-05-14'), pg_temp.priced(30, '2026-05-15'))),
  'PR001', 'a class price changed after this invoice was worked out', 'one lesson at an old price refuses the whole invoice');
SELECT is((SELECT count(*)::int FROM invoices WHERE billing_month = '2026-05'
             AND tenant_id = '99999999-0000-0000-0000-0000000000f1'), 0, 'and leaves no invoice row behind');
SELECT throws_ok(pg_temp.make('2026-05', jsonb_build_array(pg_temp.priced(30, '2026-05-14', '00000000-0000-4000-8000-000000000000'))),
  'PR001', 'a class price changed after this invoice was worked out', 'a line priced by a class that is gone is refused');
SELECT lives_ok(pg_temp.make('2026-05', jsonb_build_array(pg_temp.priced(30, '2026-05-14'), pg_temp.priced(40, '2026-05-15'))),
  'each lesson is checked against the price on its own date');
SELECT lives_ok(pg_temp.make('2026-06', jsonb_build_array(pg_temp.item(18) || '{"price_class_id": null}'::jsonb)),
  'a line at a trial price is not checked against the class price');
SELECT lives_ok(pg_temp.make('2026-07', jsonb_build_array(pg_temp.item(18))),
  'lines from the engine version before this one are still accepted');

RESET ROLE;
INSERT INTO parent_students (parent_id, student_id) VALUES (pg_temp.parent('a2000000-0000-0000-0000-0000000000b1'), 'c2000000-0000-0000-0000-000000000003');
INSERT INTO lesson_sessions (id, class_id, session_date, status) VALUES
  ('d2000000-0000-0000-0000-000000000081', 'b2000000-0000-0000-0000-000000000001', '2026-08-01', 'completed'),
  ('d2000000-0000-0000-0000-000000000082', 'b2000000-0000-0000-0000-000000000001', '2026-08-08', 'completed');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
SELECT ('d2000000-0000-0000-0000-00000000008' || g)::uuid, 'c2000000-0000-0000-0000-000000000003', 'present', 'a2000000-0000-0000-0000-0000000000c1' FROM generate_series(1,2) g;
CREATE FUNCTION pg_temp.august(p_lesson INT) RETURNS JSONB LANGUAGE sql AS
  $$ SELECT pg_temp.item(30, 'c2000000-0000-0000-0000-000000000003') || jsonb_build_object('lesson_session_id', 'd2000000-0000-0000-0000-00000000008' || p_lesson) $$;
GRANT EXECUTE ON FUNCTION pg_temp.august(INT) TO service_role;
SET LOCAL ROLE service_role;
SELECT throws_ok(pg_temp.make('2026-08', jsonb_build_array(pg_temp.august(1))),
  'MK001', 'a mark changed after this invoice was worked out', 'an invoice that leaves out a lesson marked meanwhile is refused');
SELECT throws_ok($$ INSERT INTO billing_periods (tenant_id, billing_month) VALUES ('99999999-0000-0000-0000-0000000000f1', '2026-08') $$,
  'MK001', 'a lesson in this month changed while the invoices were being made', 'and the month stays open while a lesson has no invoice');
SELECT lives_ok(pg_temp.make('2026-08', jsonb_build_array(pg_temp.august(1), pg_temp.august(2))), 'the full list is accepted');
RESET ROLE;
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES ('99999999-0000-0000-0000-0000000000f1', '2026-08-15', 'Restored');
INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, unenrolled_at, is_active)
VALUES ('c2000000-0000-0000-0000-000000000003', 'b2000000-0000-0000-0000-000000000001', '2026-08-15 08:00+08', '2026-08-15 20:00+08', false);
SET LOCAL ROLE service_role;
SELECT throws_ok($$ INSERT INTO billing_periods (tenant_id, billing_month) VALUES ('99999999-0000-0000-0000-0000000000f1', '2026-08') $$,
  'MK001', 'a lesson in this month changed while the invoices were being made', 'a day restored meanwhile keeps the month open until it is marked');
RESET ROLE;
DELETE FROM student_class_enrolments WHERE student_id = 'c2000000-0000-0000-0000-000000000003';
SET LOCAL ROLE service_role;
SELECT lives_ok($$ INSERT INTO billing_periods (tenant_id, billing_month) VALUES ('99999999-0000-0000-0000-0000000000f1', '2026-08') $$,
  'and then the month closes');

SELECT * FROM finish();
ROLLBACK;
