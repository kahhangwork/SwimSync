
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(15);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('8d000000-0000-0000-0000-000000000001','rsa-home','Reassign Home Swim','SWIM-RSAH'),
  ('8d000000-0000-0000-0000-000000000002','rsa-dest','Reassign Dest Swim','SWIM-RSAD');

INSERT INTO tenant_levels (id, tenant_id, label, sort_order) VALUES
  ('90000000-0000-0000-0000-0000000000a1','8d000000-0000-0000-0000-000000000001','Seahorse',1);

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','7d000000-0000-0000-0000-000000000001',
   'authenticated','authenticated','rsa-p1@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}', '{"full_name":"RSA Parent One","role":"parent"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','7d000000-0000-0000-0000-000000000002',
   'authenticated','authenticated','rsa-p2@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}', '{"full_name":"RSA Parent Two","role":"parent"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','7d000000-0000-0000-0000-000000000003',
   'authenticated','authenticated','rsa-p3@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}', '{"full_name":"RSA Parent Three","role":"parent"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','7d000000-0000-0000-0000-000000000004',
   'authenticated','authenticated','rsa-p4@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}', '{"full_name":"RSA Parent Four","role":"parent"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','7d000000-0000-0000-0000-0000000000ff',
   'authenticated','authenticated','rsa-plat@test.local', crypt('x', gen_salt('bf')), app_now(),
   '{"provider":"email"}', '{"full_name":"RSA Platform","role":"platform_admin"}', app_now(), app_now(), '','','','');

INSERT INTO students (id, full_name, assignment_status, tenant_id, is_active, level_id) VALUES
  ('5d000000-0000-0000-0000-000000000001','RSA Levelled Child','unassigned','8d000000-0000-0000-0000-000000000001',TRUE,'90000000-0000-0000-0000-0000000000a1'),
  ('5d000000-0000-0000-0000-000000000002','RSA Linked Child','unassigned','8d000000-0000-0000-0000-000000000001',TRUE,NULL),
  ('5d000000-0000-0000-0000-000000000003','RSA Orphan Child','unassigned','8d000000-0000-0000-0000-000000000001',TRUE,NULL),
  ('5d000000-0000-0000-0000-000000000004','RSA Rejoin Child','unassigned','8d000000-0000-0000-0000-000000000001',TRUE,NULL);

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '5d000000-0000-0000-0000-000000000001' FROM parents p WHERE p.profile_id='7d000000-0000-0000-0000-000000000001';
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '5d000000-0000-0000-0000-000000000002' FROM parents p WHERE p.profile_id='7d000000-0000-0000-0000-000000000002';
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '5d000000-0000-0000-0000-000000000004' FROM parents p WHERE p.profile_id='7d000000-0000-0000-0000-000000000004';

INSERT INTO parent_tenants (parent_id, tenant_id, is_active)
SELECT p.id, '8d000000-0000-0000-0000-000000000001', TRUE FROM parents p
 WHERE p.profile_id IN ('7d000000-0000-0000-0000-000000000001','7d000000-0000-0000-0000-000000000002','7d000000-0000-0000-0000-000000000003','7d000000-0000-0000-0000-000000000004');
INSERT INTO parent_tenants (parent_id, tenant_id, is_active)
SELECT p.id, '8d000000-0000-0000-0000-000000000002', TRUE FROM parents p WHERE p.profile_id='7d000000-0000-0000-0000-000000000001';
INSERT INTO parent_tenants (parent_id, tenant_id, is_active)
SELECT p.id, '8d000000-0000-0000-0000-000000000002', FALSE FROM parents p WHERE p.profile_id='7d000000-0000-0000-0000-000000000004';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"7d000000-0000-0000-0000-0000000000ff","role":"authenticated"}';

SELECT lives_ok($$
  SELECT reassign_student_tenant('5d000000-0000-0000-0000-000000000001','8d000000-0000-0000-0000-000000000002',
    jsonb_build_object('from_tenant_id','8d000000-0000-0000-0000-000000000001','enrolment_ids',NULL,'credit',NULL,'stranded_credit',NULL))
$$, 'a LEVELLED student can be moved (the old body threw on the level trigger)');

SELECT is((SELECT tenant_id FROM students WHERE id='5d000000-0000-0000-0000-000000000001'),
  '8d000000-0000-0000-0000-000000000002'::uuid, 'the levelled child is now at business B');
SELECT is((SELECT level_id FROM students WHERE id='5d000000-0000-0000-0000-000000000001'),
  NULL, 'the moved child lands UNLEVELLED — B''s admin re-levels them');

SELECT is((SELECT count(*) FROM parent_tenants pt JOIN parents p ON p.id=pt.parent_id
  WHERE p.profile_id='7d000000-0000-0000-0000-000000000001' AND pt.tenant_id='8d000000-0000-0000-0000-000000000002'),
  1::bigint, 'an already-joined parent gets no duplicate membership at B');
SELECT is((SELECT bool_and(pt.is_active) FROM parent_tenants pt JOIN parents p ON p.id=pt.parent_id
  WHERE p.profile_id='7d000000-0000-0000-0000-000000000001' AND pt.tenant_id='8d000000-0000-0000-0000-000000000002'),
  TRUE, 'the already-joined membership at B stays active');

SELECT ok((SELECT EXISTS(SELECT 1 FROM parent_tenants pt JOIN parents p ON p.id=pt.parent_id
  WHERE p.profile_id='7d000000-0000-0000-0000-000000000001'
    AND pt.tenant_id='8d000000-0000-0000-0000-000000000001' AND pt.is_active)),
  'the parent''s membership at the OLD business A is left intact');

SELECT lives_ok($$
  SELECT reassign_student_tenant('5d000000-0000-0000-0000-000000000002','8d000000-0000-0000-0000-000000000002',
    jsonb_build_object('from_tenant_id','8d000000-0000-0000-0000-000000000001','enrolment_ids',NULL,'credit',NULL,'stranded_credit',NULL))
$$, 'a child whose parent has never joined B moves without error');
SELECT is((SELECT count(*) FROM parent_tenants pt JOIN parents p ON p.id=pt.parent_id
  WHERE p.profile_id='7d000000-0000-0000-0000-000000000002'
    AND pt.tenant_id='8d000000-0000-0000-0000-000000000002' AND pt.is_active),
  1::bigint, 'the linked parent gets an active membership at B');
SELECT is((SELECT count(*) FROM parent_tenants pt JOIN parents p ON p.id=pt.parent_id
  WHERE p.profile_id='7d000000-0000-0000-0000-000000000003'
    AND pt.tenant_id='8d000000-0000-0000-0000-000000000002'),
  0::bigint, 'an unrelated parent at A gets no membership at B');

SELECT lives_ok($$
  SELECT reassign_student_tenant('5d000000-0000-0000-0000-000000000003','8d000000-0000-0000-0000-000000000002',
    jsonb_build_object('from_tenant_id','8d000000-0000-0000-0000-000000000001','enrolment_ids',NULL,'credit',NULL,'stranded_credit',NULL))
$$, 'an admin-created child with NO parent moves cleanly (no membership to write)');
SELECT is((SELECT tenant_id FROM students WHERE id='5d000000-0000-0000-0000-000000000003'),
  '8d000000-0000-0000-0000-000000000002'::uuid, 'the parentless child is now at B');

SELECT is((SELECT count(*) FROM parent_tenants WHERE tenant_id='8d000000-0000-0000-0000-000000000002'),
  3::bigint, 'B has exactly three memberships — the parentless move created none');

SELECT lives_ok($$
  SELECT reassign_student_tenant('5d000000-0000-0000-0000-000000000004','8d000000-0000-0000-0000-000000000002',
    jsonb_build_object('from_tenant_id','8d000000-0000-0000-0000-000000000001','enrolment_ids',NULL,'credit',NULL,'stranded_credit',NULL))
$$, 'a child whose parent was previously offboarded at B moves');
SELECT is((SELECT pt.is_active FROM parent_tenants pt JOIN parents p ON p.id=pt.parent_id
  WHERE p.profile_id='7d000000-0000-0000-0000-000000000004' AND pt.tenant_id='8d000000-0000-0000-0000-000000000002'),
  TRUE, 'a previously-offboarded membership at B is REACTIVATED on move');

SELECT * FROM finish();
ROLLBACK;
