
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(96);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('e5aa0000-0000-0000-0000-000000000001','ts-suspend','Suspend School','SWIM-TSSA'),
  ('e5bb0000-0000-0000-0000-000000000001','ts-keep','Keep School','SWIM-TSSB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','e5aa0000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','ts-s-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Suspend Admin","role":"tenant_admin","tenant_id":"e5aa0000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','e5aa0000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','ts-s-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Suspend Coach","role":"coach","tenant_id":"e5aa0000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','e5bb0000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','ts-k-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Keep Admin","role":"tenant_admin","tenant_id":"e5bb0000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','e5bb0000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','ts-k-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Keep Coach","role":"coach","tenant_id":"e5bb0000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','e5bb0000-0000-0000-0000-0000000000c2',
   'authenticated','authenticated','ts-k-coach2@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Keep Coach Two","role":"coach","tenant_id":"e5bb0000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','e5cc0000-0000-0000-0000-0000000000d1',
   'authenticated','authenticated','ts-parent2@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','e5cc0000-0000-0000-0000-0000000000d2',
   'authenticated','authenticated','ts-parent3@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','e5cc0000-0000-0000-0000-0000000000e1',
   'authenticated','authenticated','ts-platform@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Platform Pat","role":"platform_admin"}', app_now(), app_now(), '', '', '', '');

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE t.id IN ('e5aa0000-0000-0000-0000-000000000001','e5bb0000-0000-0000-0000-000000000001')
   AND NOT EXISTS (SELECT 1 FROM class_categories c
                    WHERE c.tenant_id = t.id AND lower(trim(c.name)) = 'default group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'e5aa0000-0000-0000-0000-000000000011', c.id, 'Suspend Lane','saturday','09:00','10:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'),40,
       (SELECT cc.id FROM class_categories cc WHERE cc.tenant_id=c.tenant_id AND lower(trim(cc.name))='default group')
  FROM coaches c WHERE c.profile_id='e5aa0000-0000-0000-0000-0000000000c1';
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'e5aa0000-0000-0000-0000-000000000012', c.id, 'Suspend Makeup Lane','saturday','11:00','12:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'),40,
       (SELECT cc.id FROM class_categories cc WHERE cc.tenant_id=c.tenant_id AND lower(trim(cc.name))='default group')
  FROM coaches c WHERE c.profile_id='e5aa0000-0000-0000-0000-0000000000c1';
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'e5bb0000-0000-0000-0000-000000000011', c.id, 'Keep Lane','saturday','09:00','10:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'),40,
       (SELECT cc.id FROM class_categories cc WHERE cc.tenant_id=c.tenant_id AND lower(trim(cc.name))='default group')
  FROM coaches c WHERE c.profile_id='e5bb0000-0000-0000-0000-0000000000c1';
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT 'e5bb0000-0000-0000-0000-000000000012', c.id, 'Keep Makeup Lane','saturday','11:00','12:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'),40,
       (SELECT cc.id FROM class_categories cc WHERE cc.tenant_id=c.tenant_id AND lower(trim(cc.name))='default group')
  FROM coaches c WHERE c.profile_id='e5bb0000-0000-0000-0000-0000000000c1';

INSERT INTO students (id, full_name, assignment_status, tenant_id, created_by) VALUES
  ('e5aa0000-0000-0000-0000-000000000021','Suspend Kid','assigned','e5aa0000-0000-0000-0000-000000000001',NULL),
  ('e5aa0000-0000-0000-0000-000000000022','Suspend Selfadd','unassigned','e5aa0000-0000-0000-0000-000000000001','e5cc0000-0000-0000-0000-0000000000d1'),
  ('e5bb0000-0000-0000-0000-000000000021','Keep Kid','assigned','e5bb0000-0000-0000-0000-000000000001',NULL);

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, s.sid FROM parents p,
  (VALUES ('e5aa0000-0000-0000-0000-000000000021'::uuid),
          ('e5bb0000-0000-0000-0000-000000000021'::uuid)) AS s(sid)
 WHERE p.profile_id='e5cc0000-0000-0000-0000-0000000000d1';

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, t.tid FROM parents p,
  (VALUES ('e5aa0000-0000-0000-0000-000000000001'::uuid),
          ('e5bb0000-0000-0000-0000-000000000001'::uuid)) AS t(tid)
 WHERE p.profile_id='e5cc0000-0000-0000-0000-0000000000d1';
INSERT INTO parent_tenants (parent_id, tenant_id, is_active, inactivated_at)
SELECT p.id, 'e5aa0000-0000-0000-0000-000000000001', FALSE, app_now()
  FROM parents p WHERE p.profile_id='e5cc0000-0000-0000-0000-0000000000d2';

INSERT INTO student_class_enrolments (student_id, class_id, is_active) VALUES
  ('e5aa0000-0000-0000-0000-000000000021','e5aa0000-0000-0000-0000-000000000011', TRUE),
  ('e5bb0000-0000-0000-0000-000000000021','e5bb0000-0000-0000-0000-000000000011', TRUE);

INSERT INTO lesson_sessions (id, class_id, session_date, status) VALUES
  ('e5aa0000-0000-0000-0000-000000000031','e5aa0000-0000-0000-0000-000000000011','2026-08-01','completed'),
  ('e5bb0000-0000-0000-0000-000000000031','e5bb0000-0000-0000-0000-000000000011','2026-08-01','completed');

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('e5aa0000-0000-0000-0000-000000000031','e5aa0000-0000-0000-0000-000000000021','present','e5aa0000-0000-0000-0000-0000000000c1'),
  ('e5bb0000-0000-0000-0000-000000000031','e5bb0000-0000-0000-0000-000000000021','present','e5bb0000-0000-0000-0000-0000000000c1');

INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by)
SELECT 'e5aa0000-0000-0000-0000-000000000001','e5aa0000-0000-0000-0000-000000000021',
       'e5aa0000-0000-0000-0000-000000000011','2026-08-15',
       (SELECT id FROM class_categories WHERE tenant_id='e5aa0000-0000-0000-0000-000000000001' AND lower(trim(name))='default group'),
       'e5aa0000-0000-0000-0000-0000000000a1';
INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by)
SELECT 'e5bb0000-0000-0000-0000-000000000001','e5bb0000-0000-0000-0000-000000000021',
       'e5bb0000-0000-0000-0000-000000000011','2026-08-15',
       (SELECT id FROM class_categories WHERE tenant_id='e5bb0000-0000-0000-0000-000000000001' AND lower(trim(name))='default group'),
       'e5bb0000-0000-0000-0000-0000000000a1';
INSERT INTO makeup_bookings (tenant_id, student_id, class_id, session_date, category_id, home_class_id, booked_by)
SELECT 'e5aa0000-0000-0000-0000-000000000001','e5aa0000-0000-0000-0000-000000000021',
       'e5aa0000-0000-0000-0000-000000000012','2026-08-15',
       (SELECT id FROM class_categories WHERE tenant_id='e5aa0000-0000-0000-0000-000000000001' AND lower(trim(name))='default group'),
       'e5aa0000-0000-0000-0000-000000000011','e5aa0000-0000-0000-0000-0000000000a1';
INSERT INTO makeup_bookings (tenant_id, student_id, class_id, session_date, category_id, home_class_id, booked_by)
SELECT 'e5bb0000-0000-0000-0000-000000000001','e5bb0000-0000-0000-0000-000000000021',
       'e5bb0000-0000-0000-0000-000000000012','2026-08-15',
       (SELECT id FROM class_categories WHERE tenant_id='e5bb0000-0000-0000-0000-000000000001' AND lower(trim(name))='default group'),
       'e5bb0000-0000-0000-0000-000000000011','e5bb0000-0000-0000-0000-0000000000a1';
INSERT INTO absence_notices (tenant_id, student_id, class_id, session_date, scheduled_start, source, received_at, recorded_by)
VALUES ('e5aa0000-0000-0000-0000-000000000001','e5aa0000-0000-0000-0000-000000000021','e5aa0000-0000-0000-0000-000000000011','2026-08-15',
       '2026-08-15 10:00+08','school', app_now(), 'e5aa0000-0000-0000-0000-0000000000a1');
INSERT INTO absence_notices (tenant_id, student_id, class_id, session_date, scheduled_start, source, received_at, recorded_by)
VALUES ('e5bb0000-0000-0000-0000-000000000001','e5bb0000-0000-0000-0000-000000000021','e5bb0000-0000-0000-0000-000000000011','2026-08-15',
       '2026-08-15 10:00+08','school', app_now(), 'e5bb0000-0000-0000-0000-0000000000a1');
INSERT INTO absence_charge_terms (tenant_id, enabled, notice_hours, changed_by)
VALUES ('e5aa0000-0000-0000-0000-000000000001', false, 4, 'e5aa0000-0000-0000-0000-0000000000a1'),
       ('e5bb0000-0000-0000-0000-000000000001', false, 4, 'e5bb0000-0000-0000-0000-0000000000a1');
INSERT INTO absence_decisions (attendance_id, tenant_id, lesson_session_id, student_id, starts_at, reason, first_marked_at)
SELECT a.id, s.tenant_id, a.lesson_session_id, a.student_id, app_now(), 'setting_off', app_now()
  FROM attendance a JOIN students s ON s.id = a.student_id
 WHERE s.tenant_id IN ('e5aa0000-0000-0000-0000-000000000001', 'e5bb0000-0000-0000-0000-000000000001');

INSERT INTO invoices (tenant_id, id, parent_id, billing_month, gross_amount, credit_applied, net_amount, status)
SELECT 'e5aa0000-0000-0000-0000-000000000001','e5aa0000-0000-0000-0000-000000000051', p.id,'2026-07',40,0,40,'outstanding'
  FROM parents p WHERE p.profile_id='e5cc0000-0000-0000-0000-0000000000d1';
INSERT INTO invoices (tenant_id, id, parent_id, billing_month, gross_amount, credit_applied, net_amount, status)
SELECT 'e5bb0000-0000-0000-0000-000000000001','e5bb0000-0000-0000-0000-000000000051', p.id,'2026-07',40,0,40,'outstanding'
  FROM parents p WHERE p.profile_id='e5cc0000-0000-0000-0000-0000000000d1';
INSERT INTO invoice_items (id, invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date) VALUES
  ('e5aa0000-0000-0000-0000-000000000061','e5aa0000-0000-0000-0000-000000000051',
   'e5aa0000-0000-0000-0000-000000000021','e5aa0000-0000-0000-0000-000000000031','present',40,'Suspend Lane','2026-08-01'),
  ('e5bb0000-0000-0000-0000-000000000061','e5bb0000-0000-0000-0000-000000000051',
   'e5bb0000-0000-0000-0000-000000000021','e5bb0000-0000-0000-0000-000000000031','present',40,'Keep Lane','2026-08-01');
INSERT INTO payment_records (invoice_id, marked_by) VALUES
  ('e5aa0000-0000-0000-0000-000000000051','e5aa0000-0000-0000-0000-0000000000a1'),
  ('e5bb0000-0000-0000-0000-000000000051','e5bb0000-0000-0000-0000-0000000000a1');
INSERT INTO credit_notes (tenant_id, id, reference_number, parent_id, student_id, invoice_id, invoice_item_id,
  lesson_session_id, amount, original_status, corrected_status, status)
SELECT 'e5aa0000-0000-0000-0000-000000000001','e5aa0000-0000-0000-0000-000000000071','CN-TS-0001', p.id,
       'e5aa0000-0000-0000-0000-000000000021','e5aa0000-0000-0000-0000-000000000051',
       'e5aa0000-0000-0000-0000-000000000061','e5aa0000-0000-0000-0000-000000000031',
       40,'present','absent','available'
  FROM parents p WHERE p.profile_id='e5cc0000-0000-0000-0000-0000000000d1';
INSERT INTO credit_notes (tenant_id, id, reference_number, parent_id, student_id, invoice_id, invoice_item_id,
  lesson_session_id, amount, original_status, corrected_status, status)
SELECT 'e5bb0000-0000-0000-0000-000000000001','e5bb0000-0000-0000-0000-000000000071','CN-TS-0002', p.id,
       'e5bb0000-0000-0000-0000-000000000021','e5bb0000-0000-0000-0000-000000000051',
       'e5bb0000-0000-0000-0000-000000000061','e5bb0000-0000-0000-0000-000000000031',
       40,'present','absent','available'
  FROM parents p WHERE p.profile_id='e5cc0000-0000-0000-0000-0000000000d1';
INSERT INTO credit_applications (credit_note_id, invoice_id, amount) VALUES
  ('e5aa0000-0000-0000-0000-000000000071','e5aa0000-0000-0000-0000-000000000051',10),
  ('e5bb0000-0000-0000-0000-000000000071','e5bb0000-0000-0000-0000-000000000051',10);
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_months)
SELECT 'e5aa0000-0000-0000-0000-000000000081','e5aa0000-0000-0000-0000-000000000001','10 Suspend Lessons',
       (SELECT id FROM class_categories WHERE tenant_id='e5aa0000-0000-0000-0000-000000000001' AND lower(trim(name))='default group'),10,40.00,12;
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_months)
SELECT 'e5bb0000-0000-0000-0000-000000000081','e5bb0000-0000-0000-0000-000000000001','10 Keep Lessons',
       (SELECT id FROM class_categories WHERE tenant_id='e5bb0000-0000-0000-0000-000000000001' AND lower(trim(name))='default group'),10,40.00,12;
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status)
SELECT 'e5aa0000-0000-0000-0000-000000000091','e5aa0000-0000-0000-0000-000000000001', p.id,
       'e5aa0000-0000-0000-0000-000000000081','active'
  FROM parents p WHERE p.profile_id='e5cc0000-0000-0000-0000-0000000000d1';
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status)
SELECT 'e5bb0000-0000-0000-0000-000000000091','e5bb0000-0000-0000-0000-000000000001', p.id,
       'e5bb0000-0000-0000-0000-000000000081','active'
  FROM parents p WHERE p.profile_id='e5cc0000-0000-0000-0000-0000000000d1';
INSERT INTO package_applications (parent_package_id, invoice_item_id, amount) VALUES
  ('e5aa0000-0000-0000-0000-000000000091','e5aa0000-0000-0000-0000-000000000061',10),
  ('e5bb0000-0000-0000-0000-000000000091','e5bb0000-0000-0000-0000-000000000061',10);
INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
SELECT p.id, t.tid, 5 FROM parents p,
  (VALUES ('e5aa0000-0000-0000-0000-000000000001'::uuid),
          ('e5bb0000-0000-0000-0000-000000000001'::uuid)) AS t(tid)
 WHERE p.profile_id='e5cc0000-0000-0000-0000-0000000000d1'
ON CONFLICT DO NOTHING;
INSERT INTO student_claims (tenant_id, student_id, parent_id, claimed_name, certainty, match_reason)
SELECT 'e5aa0000-0000-0000-0000-000000000001','e5aa0000-0000-0000-0000-000000000022', p.id,'Suspend Selfadd','unsure','name'
  FROM parents p WHERE p.profile_id='e5cc0000-0000-0000-0000-0000000000d1';
INSERT INTO student_claims (tenant_id, student_id, parent_id, claimed_name, certainty, match_reason)
SELECT 'e5bb0000-0000-0000-0000-000000000001','e5bb0000-0000-0000-0000-000000000021', p.id,'Keep Kid','unsure','name'
  FROM parents p WHERE p.profile_id='e5cc0000-0000-0000-0000-0000000000d1';

INSERT INTO billing_periods (tenant_id, billing_month, invoices_issued)
VALUES ('e5aa0000-0000-0000-0000-000000000001','2026-07',1);


SELECT is(
  (SELECT COUNT(*) FROM profiles WHERE id IN
    ('e5aa0000-0000-0000-0000-0000000000a1','e5aa0000-0000-0000-0000-0000000000c1',
     'e5bb0000-0000-0000-0000-0000000000a1','e5bb0000-0000-0000-0000-0000000000c1',
     'e5bb0000-0000-0000-0000-0000000000c2','e5cc0000-0000-0000-0000-0000000000d1',
     'e5cc0000-0000-0000-0000-0000000000d2','e5cc0000-0000-0000-0000-0000000000e1'))::int,
  8, 'control: handle_new_user built all eight fixture profiles');

SELECT is(
  (SELECT COUNT(*) FROM parents WHERE profile_id IN
    ('e5cc0000-0000-0000-0000-0000000000d1','e5cc0000-0000-0000-0000-0000000000d2'))::int,
  2, 'control: both parents hold parents rows');

SELECT ok(
  (SELECT owner_profile_id FROM tenants WHERE id='e5aa0000-0000-0000-0000-000000000001')
    = 'e5aa0000-0000-0000-0000-0000000000a1'::uuid
  AND (SELECT owner_profile_id FROM tenants WHERE id='e5bb0000-0000-0000-0000-000000000001')
    = 'e5bb0000-0000-0000-0000-0000000000a1'::uuid,
  'control: each tenant''s first admin claimed ownership');

SELECT ok(
  tenant_suspended(NULL) = FALSE
  AND tenant_suspended('00000000-0000-0000-0000-00000000dead') = FALSE,
  '⚠ RISK 10: tenant_suspended is FALSE (not NULL) for NULL and unknown ids');

SELECT is(tenant_suspended('e5aa0000-0000-0000-0000-000000000001'), FALSE,
  'control: S is not suspended yet');

SELECT ok(
  NOT has_table_privilege('authenticated','public.parent_tenants','INSERT')
  AND (SELECT COUNT(*) FROM pg_policies
        WHERE tablename='parent_tenants' AND cmd='INSERT') = 0,
  'the direct parent_tenants INSERT path stays closed — join_tenant_by_code is the only re-entry');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"e5cc0000-0000-0000-0000-0000000000d1","role":"authenticated"}';

SELECT is((SELECT COUNT(*)::int FROM students), 3,
  'control: the parent reads all three children (both tenants + the self-added one)');
SELECT is((SELECT COUNT(*)::int FROM attendance), 2,
  'control: attendance from both tenants');
SELECT is((SELECT COUNT(*)::int FROM student_class_enrolments), 2,
  'control: enrolments from both tenants');
SELECT is((SELECT COUNT(*)::int FROM trial_bookings), 2,
  'control: trial bookings from both tenants');
SELECT is((SELECT COUNT(*)::int FROM absence_notices), 2,
  'control: absence notices from both tenants');
SELECT is((SELECT COUNT(*)::int FROM absence_charge_terms), 2,
  'control: missed lesson settings from both tenants');
SELECT is((SELECT COUNT(*)::int FROM absence_decisions), 2,
  'control: missed lesson decisions from both tenants');
SELECT is((SELECT COUNT(*)::int FROM makeup_bookings), 2,
  'control: make-up bookings from both tenants');
SELECT is((SELECT COUNT(*)::int FROM classes), 4,
  'control: all four classes visible (enrolment + make-up arms, both tenants)');
SELECT is((SELECT COUNT(*)::int FROM lesson_sessions), 2,
  'control: sessions from both tenants');
SELECT is((SELECT COUNT(*)::int FROM invoices), 2,
  'control: invoices from both tenants');
SELECT is((SELECT COUNT(*)::int FROM invoice_items), 2,
  'control: invoice items from both tenants');
SELECT is((SELECT COUNT(*)::int FROM payment_records), 2,
  'control: payment records from both tenants');
SELECT is((SELECT COUNT(*)::int FROM credit_notes), 2,
  'control: credit notes from both tenants');
SELECT is((SELECT COUNT(*)::int FROM credit_applications), 2,
  'control: credit applications from both tenants');
SELECT is((SELECT COUNT(*)::int FROM parent_packages), 2,
  'control: packages from both tenants');
SELECT is((SELECT COUNT(*)::int FROM package_applications), 2,
  'control: package applications from both tenants');
SELECT is((SELECT COUNT(*)::int FROM parent_tenants), 2,
  'control: both of the parent''s own memberships');
SELECT is((SELECT COUNT(*)::int FROM parent_tenant_balances), 2,
  'control: balances from both tenants');
SELECT is((SELECT COUNT(*)::int FROM student_claims), 2,
  'control: claims from both tenants');
SELECT is((SELECT COUNT(*)::int FROM parent_students), 2,
  'control: both link rows');

UPDATE students SET notes = 'lit-probe'
 WHERE id IN ('e5aa0000-0000-0000-0000-000000000021','e5aa0000-0000-0000-0000-000000000022');

RESET ROLE;
SELECT is((SELECT COUNT(*)::int FROM students WHERE notes = 'lit-probe'), 2,
  'control: the parent''s UPDATE reached both S children (owns-arm and created_by arm)');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"e5aa0000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT is((SELECT COUNT(*)::int FROM students), 2,
  'control: S''s admin reads S''s two students');
SELECT is((SELECT COUNT(*)::int FROM billing_periods), 1,
  'control: S''s admin reads S''s billing period');

SELECT throws_ok(
  $$ UPDATE tenants SET suspended_at = app_now()
      WHERE id = 'e5aa0000-0000-0000-0000-000000000001' $$,
  'P0001',
  'tenants.owner_profile_id / suspended_at cannot be changed by a client — use platform_reassign_owner / suspend_tenant / unsuspend_tenant (20260813000300)',
  'the guard refuses a client write to suspended_at');

SELECT throws_ok(
  $$ SELECT suspend_tenant('e5aa0000-0000-0000-0000-000000000001') $$,
  'P0001', 'not permitted to suspend a business',
  'a tenant admin cannot suspend');

SELECT throws_ok(
  $$ SELECT unsuspend_tenant('e5aa0000-0000-0000-0000-000000000001') $$,
  'P0001', 'not permitted to unsuspend a business',
  'a tenant admin cannot unsuspend');

SET LOCAL "request.jwt.claims" TO '{"sub":"e5aa0000-0000-0000-0000-0000000000c1","role":"authenticated"}';
SELECT isnt((SELECT current_coach_id()), NULL,
  'control: S''s coach resolves as a coach');
SELECT is((SELECT COUNT(*)::int FROM classes), 2,
  'control: S''s coach reads their two classes');

SET LOCAL "request.jwt.claims" TO '{"sub":"e5cc0000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT suspend_tenant('e5aa0000-0000-0000-0000-000000000001') $$,
  'P0001', 'not permitted to suspend a business',
  'a parent cannot suspend');

SET LOCAL "request.jwt.claims" TO '{"sub":"e5cc0000-0000-0000-0000-0000000000e1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT suspend_tenant('00000000-0000-0000-0000-00000000dead') $$,
  'P0001', 'no such business',
  'an unknown tenant id is refused');


SELECT lives_ok(
  $$ SELECT suspend_tenant('e5aa0000-0000-0000-0000-000000000001') $$,
  'the platform admin suspends S');

RESET ROLE;
SELECT ok(
  (SELECT suspended_at IS NOT NULL FROM tenants WHERE id='e5aa0000-0000-0000-0000-000000000001')
  AND tenant_suspended('e5aa0000-0000-0000-0000-000000000001'),
  'suspended_at is set and the predicate answers TRUE');

SELECT is(
  (SELECT COUNT(*)::int FROM audit_log
    WHERE action='tenant_suspended' AND entity_type='Tenant'
      AND entity_id='e5aa0000-0000-0000-0000-000000000001'
      AND tenant_id='e5aa0000-0000-0000-0000-000000000001'),
  1, 'one tenant_suspended audit row, tenant-stamped by chunk 1''s Tenant arm');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"e5cc0000-0000-0000-0000-0000000000d1","role":"authenticated"}';

SELECT ok(
  (SELECT COUNT(*) FROM students) = 1
  AND EXISTS (SELECT 1 FROM students WHERE id='e5bb0000-0000-0000-0000-000000000021'),
  'students: only K''s child remains (owns-arm and created_by arm both dark)');
SELECT is((SELECT COUNT(*)::int FROM attendance), 1,
  'attendance: K only');
SELECT is((SELECT COUNT(*)::int FROM student_class_enrolments), 1,
  'enrolments: K only');
SELECT is((SELECT COUNT(*)::int FROM trial_bookings), 1,
  'trial bookings: K only');
SELECT is((SELECT COUNT(*)::int FROM absence_notices), 1,
  'absence notices: K only');
SELECT is((SELECT COUNT(*)::int FROM absence_charge_terms), 1,
  'missed lesson settings: K only');
SELECT is((SELECT COUNT(*)::int FROM absence_decisions), 1,
  'missed lesson decisions: K only');
SELECT is((SELECT COUNT(*)::int FROM makeup_bookings), 1,
  'make-up bookings: K only');
SELECT is((SELECT COUNT(*)::int FROM classes), 2,
  'classes: K''s two only');
SELECT is((SELECT COUNT(*)::int FROM lesson_sessions), 1,
  'sessions: K only');
SELECT is((SELECT COUNT(*)::int FROM invoices), 1,
  'invoices: K only');
SELECT is((SELECT COUNT(*)::int FROM invoice_items), 1,
  'invoice items: K only');
SELECT is((SELECT COUNT(*)::int FROM payment_records), 1,
  'payment records: K only');
SELECT is((SELECT COUNT(*)::int FROM credit_notes), 1,
  'credit notes: K only');
SELECT is((SELECT COUNT(*)::int FROM credit_applications), 1,
  'credit applications: K only');
SELECT is((SELECT COUNT(*)::int FROM parent_packages), 1,
  'packages: K only');
SELECT is((SELECT COUNT(*)::int FROM package_applications), 1,
  'package applications: K only');
SELECT is((SELECT COUNT(*)::int FROM parent_tenants), 1,
  'memberships: K only');
SELECT is((SELECT COUNT(*)::int FROM parent_tenant_balances), 1,
  'balances: K only');
SELECT is((SELECT COUNT(*)::int FROM student_claims), 1,
  'claims: K only');
SELECT is((SELECT COUNT(*)::int FROM parent_students), 1,
  'link rows: K only');

UPDATE students SET notes = 'dark-probe'
 WHERE id IN ('e5aa0000-0000-0000-0000-000000000021','e5aa0000-0000-0000-0000-000000000022');
UPDATE students SET notes = 'k-probe'
 WHERE id = 'e5bb0000-0000-0000-0000-000000000021';
UPDATE parent_packages SET status = 'cancelled'
 WHERE id = 'e5aa0000-0000-0000-0000-000000000091';

SELECT throws_ok(
  $$ INSERT INTO parent_packages (tenant_id, parent_id, product_id)
     VALUES ('e5aa0000-0000-0000-0000-000000000001',
             (SELECT current_parent_id()),
             'e5aa0000-0000-0000-0000-000000000081') $$,
  '23514', 'Unknown package product.',
  'a package request into the suspended tenant is refused');

SELECT lives_ok(
  $$ INSERT INTO parent_packages (tenant_id, parent_id, product_id)
     VALUES ('e5bb0000-0000-0000-0000-000000000001',
             (SELECT current_parent_id()),
             'e5bb0000-0000-0000-0000-000000000081') $$,
  'a package request into the OTHER tenant still lands');

SELECT throws_ok(
  $$ SELECT claim_invoice_paid('e5aa0000-0000-0000-0000-000000000051') $$,
  'P0001', 'this business is currently suspended',
  'claiming the suspended tenant''s invoice is refused');

SELECT lives_ok(
  $$ SELECT claim_invoice_paid('e5bb0000-0000-0000-0000-000000000051') $$,
  'claiming the other tenant''s invoice still works');

SELECT throws_ok(
  $$ SELECT * FROM add_child_or_claim('e5aa0000-0000-0000-0000-000000000001',
       'Blocked Kid', NULL, NULL, NULL, 'create_anyway', NULL) $$,
  'P0001', 'you have not joined that business',
  'a suspended tenant''s parent cannot add a child there (parent_in_tenant cut)');

SELECT ok(
  (SELECT COUNT(*) FROM tenants) = 1
  AND EXISTS (SELECT 1 FROM tenants WHERE id='e5bb0000-0000-0000-0000-000000000001'),
  'tenants_select: the suspended business vanishes from the parent''s tenant list');

SET LOCAL "request.jwt.claims" TO '{"sub":"e5cc0000-0000-0000-0000-0000000000d2","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT * FROM join_tenant_by_code('SWIM-TSSA') $$,
  'P0001', 'that join code was not recognised',
  '⚠ RISK 6: rejoining a suspended tenant is refused with the generic wording');

SELECT lives_ok(
  $$ SELECT * FROM join_tenant_by_code('SWIM-TSSB') $$,
  'the same parent can still join a different business');

RESET ROLE;
SELECT ok(
  (SELECT NOT pt.is_active FROM parent_tenants pt
     JOIN parents p ON p.id = pt.parent_id
    WHERE p.profile_id='e5cc0000-0000-0000-0000-0000000000d2'
      AND pt.tenant_id='e5aa0000-0000-0000-0000-000000000001'),
  '⚠ RISK 6: the refused rejoin left the S membership INACTIVE');

SELECT ok(
  (SELECT COUNT(*) FROM students WHERE notes='dark-probe') = 0
  AND (SELECT COUNT(*) FROM students WHERE notes='k-probe') = 1
  AND (SELECT status FROM parent_packages
        WHERE id='e5aa0000-0000-0000-0000-000000000091') = 'active',
  'write arms dark: no S student took the edit, K''s did, the S package was not cancelled');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"e5aa0000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT is((SELECT COUNT(*)::int FROM students), 0,
  'the suspended tenant''s admin reads ZERO students');
SELECT is((SELECT COUNT(*)::int FROM billing_periods), 0,
  'the suspended tenant''s admin reads ZERO billing periods');
SELECT is((SELECT COUNT(*)::int FROM parent_tenants
            WHERE tenant_id='e5aa0000-0000-0000-0000-000000000001'), 2,
  'EXPECTED residue (⚠ RISK 5): the admin still passes current_tenant_id()-scoped reads');

SET LOCAL "request.jwt.claims" TO '{"sub":"e5aa0000-0000-0000-0000-0000000000c1","role":"authenticated"}';
SELECT is((SELECT current_coach_id()), NULL,
  'current_coach_id() is NULL for a suspended tenant''s coach');
SELECT is((SELECT COUNT(*)::int FROM classes), 0,
  'the suspended tenant''s coach reads ZERO classes');
SELECT is((SELECT COUNT(*)::int FROM coaches
            WHERE tenant_id='e5aa0000-0000-0000-0000-000000000001'), 1,
  'EXPECTED residue (⚠ RISK 5): the coach still passes current_tenant_id()-scoped reads');

SET LOCAL "request.jwt.claims" TO '{"sub":"e5cc0000-0000-0000-0000-0000000000e1","role":"authenticated"}';

SELECT is((SELECT COUNT(*)::int FROM students
            WHERE tenant_id='e5aa0000-0000-0000-0000-000000000001'), 2,
  'the platform admin still reads the suspended tenant''s students');
SELECT ok(
  (SELECT suspended_at IS NOT NULL FROM platform_tenant_overview()
    WHERE tenant_id='e5aa0000-0000-0000-0000-000000000001')
  AND (SELECT suspended_at IS NULL FROM platform_tenant_overview()
        WHERE tenant_id='e5bb0000-0000-0000-0000-000000000001'),
  'the overview reports suspended_at for S and NULL for K');
SELECT lives_ok(
  $$ SELECT suspend_tenant('e5aa0000-0000-0000-0000-000000000001') $$,
  're-suspending is a silent no-op');

RESET ROLE;
SELECT is(
  (SELECT COUNT(*)::int FROM audit_log WHERE action='tenant_suspended'), 1,
  'the idempotent re-run wrote no second audit row');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"e5cc0000-0000-0000-0000-0000000000e1","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT unsuspend_tenant('e5aa0000-0000-0000-0000-000000000001') $$,
  'the platform admin unsuspends S');

RESET ROLE;
SELECT ok(
  (SELECT suspended_at IS NULL FROM tenants WHERE id='e5aa0000-0000-0000-0000-000000000001')
  AND NOT tenant_suspended('e5aa0000-0000-0000-0000-000000000001'),
  'suspended_at is cleared and the predicate answers FALSE');
SELECT is(
  (SELECT COUNT(*)::int FROM audit_log WHERE action='tenant_unsuspended'), 1,
  'one tenant_unsuspended audit row');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"e5cc0000-0000-0000-0000-0000000000e1","role":"authenticated"}';
SELECT lives_ok(
  $$ SELECT unsuspend_tenant('e5aa0000-0000-0000-0000-000000000001') $$,
  're-unsuspending is a silent no-op');

RESET ROLE;
SELECT is(
  (SELECT COUNT(*)::int FROM audit_log WHERE action='tenant_unsuspended'), 1,
  'the idempotent re-run wrote no second audit row');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"e5cc0000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT is((SELECT COUNT(*)::int FROM invoices), 2,
  'after unsuspend the parent reads both tenants'' invoices again');

SET LOCAL "request.jwt.claims" TO '{"sub":"e5aa0000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT is((SELECT COUNT(*)::int FROM students), 2,
  'after unsuspend the admin reads their students again');

SET LOCAL "request.jwt.claims" TO '{"sub":"e5aa0000-0000-0000-0000-0000000000c1","role":"authenticated"}';
SELECT isnt((SELECT current_coach_id()), NULL,
  'after unsuspend the coach resolves again');

SET LOCAL "request.jwt.claims" TO '{"sub":"e5bb0000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT disable_coach((SELECT id FROM coaches WHERE profile_id='e5bb0000-0000-0000-0000-0000000000c2')) $$,
  'K''s admin disables a coach (no classes, no replacement needed)');

SET LOCAL "request.jwt.claims" TO '{"sub":"e5bb0000-0000-0000-0000-0000000000c2","role":"authenticated"}';
SELECT is((SELECT current_coach_id()), NULL,
  '⚠ RISK 2: a DISABLED coach of a NON-suspended tenant still resolves NULL — the disabled_at clause survived this chunk''s edit');

SET LOCAL "request.jwt.claims" TO '{"sub":"e5bb0000-0000-0000-0000-0000000000c1","role":"authenticated"}';
SELECT isnt((SELECT current_coach_id()), NULL,
  'control: K''s other coach still resolves — the tenant is not suspended');

RESET ROLE;

SELECT is(
  (SELECT bool_or(has_function_privilege('anon', p.oid, 'EXECUTE'))
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname='public'
      AND p.proname IN ('tenant_suspended','suspend_tenant','unsuspend_tenant')),
  FALSE, 'anon holds EXECUTE on none of the three new functions');

SELECT is(
  (SELECT COUNT(*)::int FROM parent_packages
    WHERE tenant_id='e5bb0000-0000-0000-0000-000000000001'), 2,
  'control: the other-tenant package request from test 57 exists');

SELECT is(
  (WITH RECURSIVE helpers(proname) AS (
     SELECT 'current_parent_id'::name
     UNION
     SELECT f.proname FROM pg_proc f, helpers h
      WHERE f.pronamespace = 'public'::regnamespace AND f.prorettype <> 'trigger'::regtype
        AND f.prosrc ~ ('\m' || h.proname || '\(')),
   arms AS (
     SELECT DISTINCT p.tablename || '.' || p.policyname AS arm
       FROM pg_policies p, helpers h
      WHERE p.schemaname = 'public'
        AND (COALESCE(p.qual, '') || ' ' || COALESCE(p.with_check, '')) ~ ('\m' || h.proname || '\('))
   SELECT COALESCE(string_agg(arm, ', ' ORDER BY arm), '') FROM arms
    WHERE arm <> ALL (ARRAY[
    'absence_charge_terms.absence_charge_terms_select',
    'absence_decisions.absence_decisions_select',
    'absence_notices.absence_notices_select',
    'attendance.attendance_select',
    'class_categories.class_categories_select',
    'classes.classes_select',
    'coaches.coaches_select',
    'credit_applications.credit_applications_select',
    'credit_notes.credit_notes_select',
    'invoice_items.invoice_items_select',
    'invoices.invoices_select',
    'lesson_sessions.sessions_select',
    'locations.locations_select',
    'makeup_bookings.makeup_bookings_select',
    'package_applications.package_applications_select',
    'package_cancel_extensions.package_cancel_extensions_select',
    'package_extension_events.package_extension_events_select',
    'package_holiday_extensions.package_holiday_extensions_select',
    'package_products.package_products_select',
    'parent_packages.parent_packages_insert',
    'parent_packages.parent_packages_select',
    'parent_packages.parent_packages_update',
    'parent_students.parent_students_select',
    'parent_tenant_balances.parent_tenant_balances_select',
    'parent_tenants.parent_tenants_select',
    'payment_records.payment_records_select',
    'profiles.profiles_select',
    'referral_rewards.referral_rewards_select',
    'referrals.referrals_select',
    'skill_grade_levels.skill_grade_levels_select',
    'student_claims.student_claims_select',
    'student_class_enrolments.enrolments_select',
    'student_skill_progress.student_skill_progress_select',
    'students.students_select',
    'students.students_update',
    'tenant_levels.tenant_levels_select',
    'tenant_public_holidays.tenant_public_holidays_select',
    'tenants.tenants_select',
    'trial_bookings.trial_bookings_select'])),
  '',
  'every parent policy arm (direct or through a helper that calls current_parent_id) is in the suspension matrix — enumerate pg_policies, not migrations, then add the arm''s dark-matrix row (§7.148)');

SELECT * FROM finish();
ROLLBACK;
