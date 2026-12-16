
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(18);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code, holiday_extension_days) VALUES
  ('ca000000-0000-0000-0000-000000000001','cpx','Cancel Ext','SWIM-CPX1', 7);

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','ca100000-0000-0000-0000-000000000001',
   'authenticated','authenticated','cpx-admin@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"CPX Admin","role":"tenant_admin","is_coach":true,"tenant_id":"ca000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','ca200000-0000-0000-0000-000000000001',
   'authenticated','authenticated','cpx-parent1@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}','{"full_name":"CPX Parent1","role":"parent"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','ca200000-0000-0000-0000-000000000002',
   'authenticated','authenticated','cpx-parent2@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}','{"full_name":"CPX Parent2","role":"parent"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','ca200000-0000-0000-0000-000000000003',
   'authenticated','authenticated','cpx-parent3@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}','{"full_name":"CPX Parent3","role":"parent"}',
   app_now(), app_now(), '','','','');

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'ca000000-0000-0000-0000-000000000001'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
WHERE pr.email IN ('cpx-parent1@test.local','cpx-parent2@test.local','cpx-parent3@test.local');

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('ca300000-0000-0000-0000-000000000001','ca000000-0000-0000-0000-000000000001','G');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT x.id, co.id, x.title, x.dow::day_of_week, '00:00', '00:01', (SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 50.00,
       'ca300000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id = co.profile_id
CROSS JOIN (VALUES
  ('ca400000-0000-0000-0000-00000000000a'::uuid, 'Class A',
   (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-09-15'::date)::int + 1]),
  ('ca400000-0000-0000-0000-00000000000c'::uuid, 'Class A2',
   (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-09-15'::date)::int + 1]),
  ('ca400000-0000-0000-0000-00000000000f'::uuid, 'Class Z',
   (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM '2026-09-16'::date)::int + 1])
) AS x(id, title, dow)
WHERE pr.email = 'cpx-admin@test.local';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, created_by) VALUES
  ('ca500000-0000-0000-0000-0000000000a1','CPX Kid1a','2018-05-05','assigned',
   'ca000000-0000-0000-0000-000000000001','ca100000-0000-0000-0000-000000000001'),
  ('ca500000-0000-0000-0000-0000000000a2','CPX Kid1b','2019-06-06','assigned',
   'ca000000-0000-0000-0000-000000000001','ca100000-0000-0000-0000-000000000001'),
  ('ca500000-0000-0000-0000-0000000000b1','CPX Kid2','2019-07-07','assigned',
   'ca000000-0000-0000-0000-000000000001','ca100000-0000-0000-0000-000000000001'),
  ('ca500000-0000-0000-0000-0000000000c1','CPX Kid3','2019-08-08','assigned',
   'ca000000-0000-0000-0000-000000000001','ca100000-0000-0000-0000-000000000001');

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, m.sid
FROM parents p JOIN profiles pr ON pr.id = p.profile_id
JOIN (VALUES
  ('cpx-parent1@test.local','ca500000-0000-0000-0000-0000000000a1'::uuid),
  ('cpx-parent1@test.local','ca500000-0000-0000-0000-0000000000a2'::uuid),
  ('cpx-parent2@test.local','ca500000-0000-0000-0000-0000000000b1'::uuid),
  ('cpx-parent3@test.local','ca500000-0000-0000-0000-0000000000c1'::uuid)
) AS m(email, sid) ON m.email = pr.email;

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at) VALUES
  ('ca500000-0000-0000-0000-0000000000a1','ca400000-0000-0000-0000-00000000000a', true, '2026-09-15'::date),
  ('ca500000-0000-0000-0000-0000000000a2','ca400000-0000-0000-0000-00000000000a', true, '2026-09-15'::date),
  ('ca500000-0000-0000-0000-0000000000c1','ca400000-0000-0000-0000-00000000000a', true, '2026-09-15'::date);

INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson, validity_weeks) VALUES
  ('ca600000-0000-0000-0000-000000000001','ca000000-0000-0000-0000-000000000001','P1 20', 20, 30.00, 10),
  ('ca600000-0000-0000-0000-000000000002','ca000000-0000-0000-0000-000000000001','P2 20', 20, 30.00, 10),
  ('ca600000-0000-0000-0000-000000000003','ca000000-0000-0000-0000-000000000001','P3 20', 20, 30.00, 10);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date)
SELECT 'ca700000-0000-0000-0000-000000000001','ca000000-0000-0000-0000-000000000001',
       p.id,'ca600000-0000-0000-0000-000000000001','active', '2026-09-15'::date
FROM parents p JOIN profiles pr ON pr.id=p.profile_id WHERE pr.email='cpx-parent1@test.local';
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date)
SELECT 'ca700000-0000-0000-0000-000000000002','ca000000-0000-0000-0000-000000000001',
       p.id,'ca600000-0000-0000-0000-000000000002','active', '2026-09-15'::date
FROM parents p JOIN profiles pr ON pr.id=p.profile_id WHERE pr.email='cpx-parent2@test.local';
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status)
SELECT 'ca700000-0000-0000-0000-000000000003','ca000000-0000-0000-0000-000000000001',
       p.id,'ca600000-0000-0000-0000-000000000003','pending'
FROM parents p JOIN profiles pr ON pr.id=p.profile_id WHERE pr.email='cpx-parent3@test.local';


SELECT is(
  (SELECT expires_on::text || '/' || cancel_extension_days::text
     FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000001'),
  ('2026-11-24'::date)::text || '/0',
  '1. baseline P1: expiry is the nominal end, cancel accumulator 0');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT isnt(cancel_lesson('ca400000-0000-0000-0000-00000000000a', '2026-09-22'::date, 'rain'),
  NULL, '2-pre. admin cancels today+7');
RESET ROLE;
SELECT is((SELECT cancel_extension_days FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000001'),
  7, '2. a cancel covered by the package ⇒ +7 days');
SELECT is((SELECT expires_on FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000001'),
  '2026-12-01'::date, '3. expiry pushed 7 days');
SELECT is((SELECT count(*)::int FROM package_cancel_extensions WHERE parent_package_id='ca700000-0000-0000-0000-000000000001'),
  1, '4. two siblings sharing one package on ONE cancelled lesson ⇒ exactly ONE state row (dedup per lesson)');

INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name)
VALUES ('ca000000-0000-0000-0000-000000000001', '2026-09-29'::date, 'CPX Holiday');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT mark_day_holiday('ca000000-0000-0000-0000-000000000001', '2026-09-29'::date);
RESET ROLE;
SELECT is(
  (SELECT holiday_extension_days::text || '/' || cancel_extension_days::text || '/' || expires_on::text
     FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000001'),
  '7/7/' || ('2026-12-08'::date)::text,
  '5. holiday (+7) and cancel (+7) SUM in expires_on — neither reconcile clobbers the other');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT cancel_lesson('ca400000-0000-0000-0000-00000000000a', '2026-10-06'::date, 'coach away');
RESET ROLE;
SELECT is((SELECT cancel_extension_days FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000001'),
  14, '6. a second distinct cancelled date ⇒ +7 more (per-date accumulation)');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT cancel_lesson('ca400000-0000-0000-0000-00000000000a', '2026-12-01'::date, 'rain');
RESET ROLE;
SELECT is((SELECT cancel_extension_days FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000001'),
  14, '7. a cancel after the nominal end extends nothing (no cascade)');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT restore_lesson('ca400000-0000-0000-0000-00000000000a', '2026-10-06'::date);
RESET ROLE;
SELECT is((SELECT cancel_extension_days::text || '/' || expires_on::text
             FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000001'),
  '7/' || ('2026-12-08'::date)::text, '8. restoring a cancelled lesson retracts exactly its days (holiday +7 remains)');

UPDATE tenants SET holiday_extension_days = 10 WHERE id='ca000000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT cancel_lesson('ca400000-0000-0000-0000-00000000000a', '2026-10-13'::date, 'rain');
RESET ROLE;
SELECT is((SELECT cancel_extension_days FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000001'),
  17, '9. a new cancel uses the CURRENT setting (7 already applied + 10 = 17)');

UPDATE tenants SET holiday_extension_days = 0 WHERE id='ca000000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT restore_lesson('ca400000-0000-0000-0000-00000000000a', '2026-09-22'::date);
RESET ROLE;
SELECT is((SELECT cancel_extension_days FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000001'),
  10, '10. restoring a row applied at 7 removes 7 even after the setting changed to 0');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT cancel_lesson('ca400000-0000-0000-0000-00000000000a', '2026-10-20'::date, 'rain');
RESET ROLE;
SELECT is(
  (SELECT cancel_extension_days FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000001')::text
  || '/' ||
  (SELECT count(*)::text FROM package_cancel_extensions
     WHERE parent_package_id='ca700000-0000-0000-0000-000000000001' AND session_date = '2026-10-20'::date),
  '10/0', '11. a cancel under a 0-day setting extends nothing and writes no state row');

UPDATE tenants SET holiday_extension_days = 7 WHERE id='ca000000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT cancel_lesson('ca400000-0000-0000-0000-00000000000f', '2026-09-23'::date, 'rain');
RESET ROLE;
SELECT is((SELECT cancel_extension_days FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000002'),
  0, '12. cancelling a lesson with NO covered enrolment extends nothing');

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
VALUES ('ca500000-0000-0000-0000-0000000000b1','ca400000-0000-0000-0000-00000000000f', true, '2026-09-15'::date);
SELECT is((SELECT cancel_extension_days FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000002'),
  0, '13. a family enrolling AFTER the cancel is NOT retro-extended (snapshot — no enrolment trigger)');

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
VALUES ('ca500000-0000-0000-0000-0000000000b1','ca400000-0000-0000-0000-00000000000a', true, '2026-09-15'::date);
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT cancel_lesson('ca400000-0000-0000-0000-00000000000c', '2026-10-13'::date, 'rain');
RESET ROLE;
SELECT is((SELECT cancel_extension_days FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000002'),
  0, '14. FINDING 1: an unrelated same-date cancel does NOT retro-extend a late joiner in another already-cancelled class');

DELETE FROM lesson_sessions
 WHERE class_id = 'ca400000-0000-0000-0000-00000000000a' AND session_date = '2026-10-13'::date;
SELECT is((SELECT cancel_extension_days FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000001'),
  0, '15. deleting a cancelled session raw retracts its extension (the DELETE arm)');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"ca100000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT cancel_lesson('ca400000-0000-0000-0000-00000000000a', '2026-10-27'::date, 'rain');
RESET ROLE;
UPDATE parent_packages SET status = 'active' WHERE id = 'ca700000-0000-0000-0000-000000000003';
SELECT is((SELECT cancel_extension_days FROM parent_packages WHERE id='ca700000-0000-0000-0000-000000000003'),
  0, '16. a package activated AFTER a cancel is NOT retro-extended (snapshot excludes late activation)');

SELECT * FROM finish();
ROLLBACK;
