\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('b5010000-0000-0000-0000-000000000001', 'notices-payments', 'Splash Swim School', 'SWIM-NTPY')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
 ('00000000-0000-0000-0000-000000000000','b5010000-0000-0000-0000-0000000000a1','authenticated','authenticated','notices-owner@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}', '{"full_name":"Marcus Lee","role":"tenant_admin","is_coach":true,"tenant_id":"b5010000-0000-0000-0000-000000000001"}',
  app_now(), app_now(), '', '', '', ''),
 ('00000000-0000-0000-0000-000000000000','b5010000-0000-0000-0000-0000000000f1','authenticated','authenticated','notices-mei@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}', '{"full_name":"Mei Ling Tan","role":"parent"}',
  app_now(), app_now(), '', '', '', ''),
 ('00000000-0000-0000-0000-000000000000','b5010000-0000-0000-0000-0000000000f2','authenticated','authenticated','notices-grace@swimsync.test',
  crypt('password123', gen_salt('bf')), app_now(),
  '{"provider":"email","providers":["email"]}', '{"full_name":"Grace Ong","role":"parent"}',
  app_now(), app_now(), '', '', '', '')
ON CONFLICT (id) DO NOTHING;

UPDATE tenants SET owner_profile_id = 'b5010000-0000-0000-0000-0000000000a1' WHERE id = 'b5010000-0000-0000-0000-000000000001';

INSERT INTO class_categories (id, tenant_id, name) VALUES ('b5010000-0000-0000-0000-000000000021', 'b5010000-0000-0000-0000-000000000001', 'Group') ON CONFLICT (id) DO NOTHING;
INSERT INTO locations (id, tenant_id, name) VALUES ('b5010000-0000-0000-0000-000000000022', 'b5010000-0000-0000-0000-000000000001', 'Bishan Pool') ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id, capacity, colour)
SELECT v.id, 'b5010000-0000-0000-0000-000000000001', co.id, v.title, lower(trim(to_char(app_today() + v.ahead, 'FMDay')))::day_of_week, '16:30', '17:15',
       'b5010000-0000-0000-0000-000000000022', 40.00, 'b5010000-0000-0000-0000-000000000021', 6, v.colour
  FROM coaches co,
       (VALUES ('b5010000-0000-0000-0000-000000000031'::uuid, 'Dolphins', 0, 'teal'), ('b5010000-0000-0000-0000-000000000032'::uuid, 'Starfish', 3, 'amber')) v(id, title, ahead, colour)
 WHERE co.profile_id = 'b5010000-0000-0000-0000-0000000000a1'
ON CONFLICT (id) DO UPDATE SET day_of_week = EXCLUDED.day_of_week;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active)
VALUES ('b5010000-0000-0000-0000-000000000041', 'Ava Tan', 'b5010000-0000-0000-0000-000000000001', 'assigned', TRUE),
       ('b5010000-0000-0000-0000-000000000042', 'Ben Tan', 'b5010000-0000-0000-0000-000000000001', 'assigned', TRUE),
       ('b5010000-0000-0000-0000-000000000043', 'Nora Ong', 'b5010000-0000-0000-0000-000000000001', 'assigned', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT id, 'b5010000-0000-0000-0000-000000000001' FROM parents WHERE profile_id IN ('b5010000-0000-0000-0000-0000000000f1', 'b5010000-0000-0000-0000-0000000000f2')
ON CONFLICT (parent_id, tenant_id) DO UPDATE SET is_active = TRUE;

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, v.kid
  FROM (VALUES ('b5010000-0000-0000-0000-0000000000f1'::uuid, 'b5010000-0000-0000-0000-000000000041'::uuid), ('b5010000-0000-0000-0000-0000000000f1', 'b5010000-0000-0000-0000-000000000042'), ('b5010000-0000-0000-0000-0000000000f2', 'b5010000-0000-0000-0000-000000000043')) v(who, kid)
  JOIN parents p ON p.profile_id = v.who
 WHERE NOT EXISTS (SELECT 1 FROM parent_students ps WHERE ps.parent_id = p.id AND ps.student_id = v.kid);

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
SELECT k.id, c.id, TRUE, app_now() - interval '2 days'
  FROM students k, classes c
 WHERE k.tenant_id = 'b5010000-0000-0000-0000-000000000001' AND c.tenant_id = 'b5010000-0000-0000-0000-000000000001'
   AND NOT EXISTS (SELECT 1 FROM student_class_enrolments e WHERE e.student_id = k.id AND e.class_id = c.id);

DELETE FROM payment_not_received WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM payment_records      WHERE invoice_id IN (SELECT id FROM invoices WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001');
DELETE FROM invoices             WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM parent_packages      WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM absence_notices      WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001';
DELETE FROM attendance           WHERE lesson_session_id IN (SELECT id FROM lesson_sessions WHERE class_id::text LIKE 'b5010000-%');
DELETE FROM lesson_sessions      WHERE class_id::text LIKE 'b5010000-%';
UPDATE tenants SET contact_phone = NULL WHERE id = 'b5010000-0000-0000-0000-000000000001';

INSERT INTO absence_notices (id, tenant_id, student_id, class_id, session_date, scheduled_start, source, received_at, recorded_by)
VALUES ('b5010000-0000-0000-0000-000000000051', 'b5010000-0000-0000-0000-000000000001', 'b5010000-0000-0000-0000-000000000041', 'b5010000-0000-0000-0000-000000000031', app_today(), (app_today() + time '16:30') AT TIME ZONE 'Asia/Singapore', 'parent', app_now() - interval '20 hours', 'b5010000-0000-0000-0000-0000000000f1'),
       ('b5010000-0000-0000-0000-000000000052', 'b5010000-0000-0000-0000-000000000001', 'b5010000-0000-0000-0000-000000000041', 'b5010000-0000-0000-0000-000000000032', app_today() + 3, (app_today() + 3 + time '16:30') AT TIME ZONE 'Asia/Singapore', 'parent', app_now() - interval '20 hours', 'b5010000-0000-0000-0000-0000000000f1')
ON CONFLICT (id) DO NOTHING;

INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, net_amount, status, reference_number)
SELECT v.id, p.id, 'b5010000-0000-0000-0000-000000000001', to_char(app_today() - interval '1 month', 'YYYY-MM'), v.amount, v.amount, 'outstanding', v.ref
  FROM (VALUES ('b5010000-0000-0000-0000-000000000061'::uuid, 'b5010000-0000-0000-0000-0000000000f1'::uuid, 160.00, 'INV-NP-0001'), ('b5010000-0000-0000-0000-000000000062', 'b5010000-0000-0000-0000-0000000000f2', 120.00, 'INV-NP-0002')) v(id, who, amount, ref)
  JOIN parents p ON p.profile_id = v.who
ON CONFLICT (id) DO NOTHING;
UPDATE invoices SET paid_claimed_at = app_now() - interval '2 hours' WHERE id = 'b5010000-0000-0000-0000-000000000061';

INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_months, validity_weeks)
VALUES ('b5010000-0000-0000-0000-000000000071', 'b5010000-0000-0000-0000-000000000001', '10 lessons', 'b5010000-0000-0000-0000-000000000021', 10, 35.00, 4, 16)
ON CONFLICT (id) DO NOTHING;
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, requested_at)
SELECT 'b5010000-0000-0000-0000-000000000072', 'b5010000-0000-0000-0000-000000000001', id, 'b5010000-0000-0000-0000-000000000071', app_now() - interval '3 hours' FROM parents WHERE profile_id = 'b5010000-0000-0000-0000-0000000000f1'
ON CONFLICT (id) DO NOTHING;
UPDATE parent_packages SET paid_claimed_at = app_now() - interval '1 hour' WHERE id = 'b5010000-0000-0000-0000-000000000072';

DO $$
DECLARE v text;
BEGIN
  SELECT (SELECT count(*) FROM student_class_enrolments e JOIN classes c ON c.id = e.class_id WHERE c.tenant_id = 'b5010000-0000-0000-0000-000000000001') || '/' ||
         (SELECT count(*) FROM absence_notices WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001' AND withdrawn_at IS NULL) || '/' ||
         (SELECT count(*) FROM invoices WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001' AND paid_claimed_at IS NOT NULL) || '/' ||
         (SELECT count(*) FROM parent_packages WHERE tenant_id = 'b5010000-0000-0000-0000-000000000001' AND paid_claimed_at IS NOT NULL AND status = 'pending') INTO v;
  IF v <> '6/2/1/1' THEN
    RAISE EXCEPTION 'fixture: expected enrolments/notices/claimed invoices/claimed packages 6/2/1/1, got %', v;
  END IF;
END $$;

COMMIT;
