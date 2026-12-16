
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(15);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code, holiday_extension_days) VALUES
  ('da000000-0000-0000-0000-000000000001','hx','Holiday Ext','SWIM-HXT', 7);

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','db000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','hx-admin@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}',
   '{"full_name":"HX Admin","role":"tenant_admin","is_coach":true,"tenant_id":"da000000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','dc000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','hx-parent@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}','{"full_name":"HX Parent","role":"parent"}',
   app_now(), app_now(), '','','','');

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'da000000-0000-0000-0000-000000000001'
FROM parents p JOIN profiles pr ON pr.id = p.profile_id WHERE pr.email='hx-parent@test.local';

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('de000000-0000-0000-0000-000000000001','da000000-0000-0000-0000-000000000001','Group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT 'df000000-0000-0000-0000-000000000001', co.id, 'Mon', 'monday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = co.tenant_id AND lower(trim(l.name)) = 'default location'), 50.00, 'de000000-0000-0000-0000-000000000001'
FROM coaches co JOIN profiles pr ON pr.id=co.profile_id WHERE pr.email='hx-admin@test.local';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, created_by) VALUES
  ('55000000-0000-0000-0000-0000000000d1','HX Kid1','2018-05-05','assigned',
   'da000000-0000-0000-0000-000000000001','dc000000-0000-0000-0000-000000000001'),
  ('55000000-0000-0000-0000-0000000000d2','HX Kid2','2019-06-06','assigned',
   'da000000-0000-0000-0000-000000000001','dc000000-0000-0000-0000-000000000001');
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, s.id
FROM parents p JOIN profiles pr ON pr.id=p.profile_id AND pr.email='hx-parent@test.local'
CROSS JOIN (VALUES ('55000000-0000-0000-0000-0000000000d1'::uuid),
                   ('55000000-0000-0000-0000-0000000000d2'::uuid)) s(id);
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at) VALUES
  ('55000000-0000-0000-0000-0000000000d1','df000000-0000-0000-0000-000000000001', true, '2026-03-01'),
  ('55000000-0000-0000-0000-0000000000d2','df000000-0000-0000-0000-000000000001', true, '2026-03-01');

INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson, validity_weeks)
VALUES ('d0000000-0000-0000-0000-000000000001','da000000-0000-0000-0000-000000000001',
        '20 lessons', 20, 30.00, 10);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date)
SELECT 'd1000000-0000-0000-0000-000000000001','da000000-0000-0000-0000-000000000001',
       p.id,'d0000000-0000-0000-0000-000000000001','active','2026-03-01'
FROM parents p JOIN profiles pr ON pr.id=p.profile_id WHERE pr.email='hx-parent@test.local';

INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time) VALUES
  ('12000000-0000-0000-0000-000000000302','df000000-0000-0000-0000-000000000001','2026-03-02','10:00','11:00'),
  ('12000000-0000-0000-0000-000000000309','df000000-0000-0000-0000-000000000001','2026-03-09','10:00','11:00'),
  ('12000000-0000-0000-0000-000000000316','df000000-0000-0000-0000-000000000001','2026-03-16','10:00','11:00'),
  ('12000000-0000-0000-0000-000000000323','df000000-0000-0000-0000-000000000001','2026-03-23','10:00','11:00'),
  ('12000000-0000-0000-0000-000000000511','df000000-0000-0000-0000-000000000001','2026-05-11','10:00','11:00');


SELECT is((SELECT expires_on FROM parent_packages WHERE id='d1000000-0000-0000-0000-000000000001'),
  DATE '2026-05-10', 'baseline expiry is the nominal end');

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('12000000-0000-0000-0000-000000000302','55000000-0000-0000-0000-0000000000d1','holiday',
        'db000000-0000-0000-0000-000000000001');
SELECT is((SELECT holiday_extension_days FROM parent_packages WHERE id='d1000000-0000-0000-0000-000000000001'),
  7, 'one holiday ⇒ +7 days accumulator');
SELECT is((SELECT expires_on FROM parent_packages WHERE id='d1000000-0000-0000-0000-000000000001'),
  DATE '2026-05-17', 'expiry pushed 7 days (2026-05-10 + 7)');
SELECT is((SELECT count(*)::int FROM package_holiday_extensions
            WHERE parent_package_id='d1000000-0000-0000-0000-000000000001'),
  1, 'exactly one state row');

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('12000000-0000-0000-0000-000000000302','55000000-0000-0000-0000-0000000000d2','holiday',
        'db000000-0000-0000-0000-000000000001');
SELECT is((SELECT holiday_extension_days FROM parent_packages WHERE id='d1000000-0000-0000-0000-000000000001'),
  7, 'two siblings sharing one package, same holiday ⇒ +7 ONCE (dedup per package,date)');
SELECT is((SELECT count(*)::int FROM package_holiday_extensions
            WHERE parent_package_id='d1000000-0000-0000-0000-000000000001'),
  1, 'still exactly one state row for that date');

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('12000000-0000-0000-0000-000000000309','55000000-0000-0000-0000-0000000000d1','holiday',
        'db000000-0000-0000-0000-000000000001');
SELECT is((SELECT holiday_extension_days FROM parent_packages WHERE id='d1000000-0000-0000-0000-000000000001'),
  14, 'a second distinct holiday date ⇒ +7 more (per-date)');
SELECT is((SELECT expires_on FROM parent_packages WHERE id='d1000000-0000-0000-0000-000000000001'),
  DATE '2026-05-24', 'expiry now +14');

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('12000000-0000-0000-0000-000000000511','55000000-0000-0000-0000-0000000000d1','holiday',
        'db000000-0000-0000-0000-000000000001');
SELECT is((SELECT holiday_extension_days FROM parent_packages WHERE id='d1000000-0000-0000-0000-000000000001'),
  14, 'a holiday after the nominal end never extends (no cascade)');

DELETE FROM attendance
WHERE lesson_session_id='12000000-0000-0000-0000-000000000309'
  AND student_id='55000000-0000-0000-0000-0000000000d1';
SELECT is((SELECT holiday_extension_days FROM parent_packages WHERE id='d1000000-0000-0000-0000-000000000001'),
  7, 'un-marking a holiday retracts exactly its days');
SELECT is((SELECT expires_on FROM parent_packages WHERE id='d1000000-0000-0000-0000-000000000001'),
  DATE '2026-05-17', 'expiry back to +7');

UPDATE tenants SET holiday_extension_days = 10 WHERE id='da000000-0000-0000-0000-000000000001';
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('12000000-0000-0000-0000-000000000316','55000000-0000-0000-0000-0000000000d1','holiday',
        'db000000-0000-0000-0000-000000000001');
SELECT is((SELECT holiday_extension_days FROM parent_packages WHERE id='d1000000-0000-0000-0000-000000000001'),
  17, 'a new holiday uses the CURRENT setting (7 already applied + 10 new = 17)');

UPDATE tenants SET holiday_extension_days = 0 WHERE id='da000000-0000-0000-0000-000000000001';
DELETE FROM attendance WHERE lesson_session_id='12000000-0000-0000-0000-000000000302';
SELECT is((SELECT holiday_extension_days FROM parent_packages WHERE id='d1000000-0000-0000-0000-000000000001'),
  10, 'un-marking a holiday applied at 7 removes 7 even after the setting changed to 0');

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('12000000-0000-0000-0000-000000000323','55000000-0000-0000-0000-0000000000d1','holiday',
        'db000000-0000-0000-0000-000000000001');
SELECT is((SELECT holiday_extension_days FROM parent_packages WHERE id='d1000000-0000-0000-0000-000000000001')
          || '/' ||
          (SELECT count(*)::text FROM package_holiday_extensions
            WHERE parent_package_id='d1000000-0000-0000-0000-000000000001' AND holiday_date='2026-03-23'),
  '10/0', 'a holiday under a 0-day setting extends nothing and writes no state row');

SELECT * FROM finish();
ROLLBACK;
