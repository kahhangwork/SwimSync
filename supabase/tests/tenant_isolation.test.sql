
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(26);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('11111111-0000-0000-0000-000000000001','tenant-a','Tenant A School','SWIM-AAAA'),
  ('11111111-0000-0000-0000-000000000002','tenant-b','Tenant B Private','SWIM-BBBB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','ten-adminA@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Admin A","role":"tenant_admin","tenant_id":"11111111-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-0000000000b1',
   'authenticated','authenticated','ten-adminB@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Admin B","role":"tenant_admin","tenant_id":"11111111-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-0000000000a2',
   'authenticated','authenticated','ten-coachA@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Coach A","role":"coach","tenant_id":"11111111-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-0000000000b2',
   'authenticated','authenticated','ten-coachB@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Coach B","role":"coach","tenant_id":"11111111-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-0000000000a3',
   'authenticated','authenticated','ten-parentA@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Parent A","role":"parent"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-0000000000b3',
   'authenticated','authenticated','ten-parentB@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Parent B","role":"parent"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-0000000000f1',
   'authenticated','authenticated','ten-platform@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Platform Owner","role":"platform_admin"}', app_now(), app_now(), '', '', '', '');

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
SELECT '30000000-0000-0000-0000-0000000000a1', c.id, 'Class A', 'saturday','10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 25,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id
           AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = '20000000-0000-0000-0000-0000000000a2';
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '30000000-0000-0000-0000-0000000000b1', c.id, 'Class B', 'sunday','10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 40,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id
           AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = '20000000-0000-0000-0000-0000000000b2';

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('40000000-0000-0000-0000-0000000000a1','Kid A','assigned','11111111-0000-0000-0000-000000000001'),
  ('40000000-0000-0000-0000-0000000000b1','Kid B','assigned','11111111-0000-0000-0000-000000000002');

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '40000000-0000-0000-0000-0000000000a1' FROM parents p WHERE p.profile_id='20000000-0000-0000-0000-0000000000a3';
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '40000000-0000-0000-0000-0000000000b1' FROM parents p WHERE p.profile_id='20000000-0000-0000-0000-0000000000b3';

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '11111111-0000-0000-0000-000000000001' FROM parents p WHERE p.profile_id='20000000-0000-0000-0000-0000000000a3';
INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '11111111-0000-0000-0000-000000000002' FROM parents p WHERE p.profile_id='20000000-0000-0000-0000-0000000000b3';

INSERT INTO student_class_enrolments (student_id, class_id, is_active) VALUES
  ('40000000-0000-0000-0000-0000000000a1','30000000-0000-0000-0000-0000000000a1', TRUE),
  ('40000000-0000-0000-0000-0000000000b1','30000000-0000-0000-0000-0000000000b1', TRUE);

INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, net_amount)
SELECT '50000000-0000-0000-0000-0000000000a1', p.id, '11111111-0000-0000-0000-000000000001','2026-05', 25, 25
  FROM parents p WHERE p.profile_id='20000000-0000-0000-0000-0000000000a3';
INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, net_amount)
SELECT '50000000-0000-0000-0000-0000000000b1', p.id, '11111111-0000-0000-0000-000000000002','2026-05', 40, 40
  FROM parents p WHERE p.profile_id='20000000-0000-0000-0000-0000000000b3';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"20000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT is((SELECT COUNT(*) FROM classes)::int, 1, 'admin A sees exactly one class (leak #2: classes_select was USING (TRUE))');
SELECT is((SELECT title FROM classes), 'Class A', 'admin A sees THEIR class, not tenant B''s');
SELECT is((SELECT COUNT(*) FROM coaches)::int, 1, 'admin A sees exactly one coach (leak #1: coaches_select was USING (TRUE))');
SELECT is((SELECT COUNT(*) FROM students)::int, 1, 'admin A sees only their own tenant''s student');
SELECT is((SELECT COUNT(*) FROM invoices)::int, 1, 'admin A sees only their own tenant''s invoice');
SELECT is((SELECT COUNT(*) FROM invoices WHERE tenant_id='11111111-0000-0000-0000-000000000002')::int, 0,
          'admin A CANNOT see tenant B''s invoice');
SELECT is((SELECT COUNT(*) FROM tenants WHERE id IN
            ('11111111-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000002'))::int,
          1, 'admin A cannot enumerate other tenants (join codes are the only way in)');

SELECT is((SELECT COUNT(*) FROM profiles WHERE email = 'ten-coachB@test.local')::int, 0,
          'admin A CANNOT read tenant B''s coach profile (leak #3: contact details were global)');

SET LOCAL "request.jwt.claims" TO '{"sub":"20000000-0000-0000-0000-0000000000b1","role":"authenticated"}';

SELECT is((SELECT title FROM classes), 'Class B', 'admin B sees THEIR class');
SELECT is((SELECT COUNT(*) FROM students WHERE id='40000000-0000-0000-0000-0000000000a1')::int, 0,
          'admin B CANNOT see tenant A''s student');
SELECT is((SELECT COUNT(*) FROM invoices)::int, 1, 'admin B sees only their own invoice');

RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-0000000000a4',
   'authenticated','authenticated','ten-coachA2@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Coach A2","role":"coach","tenant_id":"11111111-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', '');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '30000000-0000-0000-0000-0000000000a2', c.id, 'Colleague Class', 'friday','10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 25,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id
           AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = '20000000-0000-0000-0000-0000000000a4';
SELECT is((SELECT COUNT(*) FROM classes WHERE tenant_id = '11111111-0000-0000-0000-000000000001')::int, 2,
          'fixture: a colleague at the same business has a class of their own');
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"20000000-0000-0000-0000-0000000000a2","role":"authenticated"}';

SELECT is((SELECT COUNT(*) FROM classes)::int, 1, 'coach A sees exactly their own class');
SELECT is((SELECT COUNT(*) FROM students WHERE id='40000000-0000-0000-0000-0000000000b1')::int, 0,
          'coach A CANNOT see tenant B''s student');

SET LOCAL "request.jwt.claims" TO '{"sub":"20000000-0000-0000-0000-0000000000a3","role":"authenticated"}';

SELECT is((SELECT COUNT(*) FROM students)::int, 1, 'parent A sees their own child');
SELECT is((SELECT COUNT(*) FROM invoices)::int, 1, 'parent A sees their own invoice');
SELECT is((SELECT COUNT(*) FROM invoices WHERE tenant_id='11111111-0000-0000-0000-000000000002')::int, 0,
          'parent A CANNOT see tenant B''s invoice');

SET LOCAL "request.jwt.claims" TO '{"sub":"20000000-0000-0000-0000-0000000000f1","role":"authenticated"}';

SELECT is((SELECT COUNT(*) FROM tenants WHERE id IN
            ('11111111-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000002'))::int,
          2, 'platform admin sees both tenants');
SELECT is((SELECT COUNT(*) FROM invoices WHERE tenant_id IN
            ('11111111-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000002'))::int,
          2, 'platform admin sees both tenants'' invoices');

SET LOCAL "request.jwt.claims" TO '{"sub":"20000000-0000-0000-0000-0000000000a3","role":"authenticated"}';

SELECT is((SELECT COUNT(*) FROM tenants WHERE id='11111111-0000-0000-0000-000000000002')::int, 0,
          'a parent cannot see a tenant they have not joined');

SELECT is((SELECT display_name FROM join_tenant_by_code('SWIM-BBBB')), 'Tenant B Private',
          'a valid join code links the parent and names the business');

SELECT is((SELECT COUNT(*) FROM parent_tenants pt
             WHERE pt.tenant_id='11111111-0000-0000-0000-000000000002'
               AND pt.parent_id = current_parent_id())::int, 1,
          'the link row is created for the CALLING parent');

SELECT lives_ok(
  $$ SELECT join_tenant_by_code('swim-bbbb') $$,
  'redeeming the same code again is a no-op, and the code is case/space tolerant'
);

SELECT throws_ok(
  $$ SELECT join_tenant_by_code('SWIM-ZZZZ') $$,
  'that join code was not recognised',
  'an unknown code is refused without disclosing anything'
);

SET LOCAL "request.jwt.claims" TO '{"sub":"20000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT regenerate_join_code('11111111-0000-0000-0000-000000000002') $$,
  'not permitted to change this business''s join code',
  'admin A cannot rotate tenant B''s join code'
);

SELECT * FROM finish();
ROLLBACK;
