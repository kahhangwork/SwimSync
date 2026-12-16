
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
SELECT plan(10);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('a0d17000-0000-0000-0000-000000000001','audit-a','AUDIT Business A','SWIM-ADTA'),
  ('a0d17000-0000-0000-0000-000000000002','audit-b','AUDIT Business B','SWIM-ADTB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','a0d17000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','admin-a@audit.test','x',app_now(),'{}','{}',app_now(),app_now(),'','','',''),
  ('00000000-0000-0000-0000-000000000000','a0d17000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','coach-a@audit.test','x',app_now(),'{}','{}',app_now(),app_now(),'','','','');

UPDATE profiles SET role = 'tenant_admin', tenant_id = 'a0d17000-0000-0000-0000-000000000001'
 WHERE id = 'a0d17000-0000-0000-0000-0000000000a1';
UPDATE profiles SET role = 'coach', tenant_id = 'a0d17000-0000-0000-0000-000000000001'
 WHERE id = 'a0d17000-0000-0000-0000-0000000000c1';
UPDATE tenants SET owner_profile_id = 'a0d17000-0000-0000-0000-0000000000a1'
 WHERE id = 'a0d17000-0000-0000-0000-000000000001';

INSERT INTO coaches (id, tenant_id, profile_id)
VALUES ('a0d17000-0000-0000-0000-0000000000f1','a0d17000-0000-0000-0000-000000000001',
        'a0d17000-0000-0000-0000-0000000000c1');

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('a0d17000-0000-0000-0000-0000000000e1','a0d17000-0000-0000-0000-000000000001','Group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, tenant_id, category_id, coach_id, title, day_of_week,
                     start_time, end_time, location_id, price_per_lesson)
VALUES ('a0d17000-0000-0000-0000-0000000000b1','a0d17000-0000-0000-0000-000000000001',
        'a0d17000-0000-0000-0000-0000000000e1','a0d17000-0000-0000-0000-0000000000f1',
        'AUDIT Class','monday','09:00','10:00',
        (SELECT l.id FROM locations l WHERE l.tenant_id = 'a0d17000-0000-0000-0000-000000000001'
            AND lower(trim(l.name)) = 'default location'),40);

INSERT INTO students (id, tenant_id, full_name, date_of_birth)
VALUES ('a0d17000-0000-0000-0000-0000000000d1','a0d17000-0000-0000-0000-000000000002',
        'AUDIT Child B','2016-04-01');

INSERT INTO students (id, tenant_id, full_name, date_of_birth)
VALUES ('a0d17000-0000-0000-0000-0000000000d2','a0d17000-0000-0000-0000-000000000001',
        'AUDIT Child A','2016-05-01');

INSERT INTO lesson_sessions (id, class_id, session_date)
VALUES ('a0d17000-0000-0000-0000-0000000000c9','a0d17000-0000-0000-0000-0000000000b1','2026-08-03');

INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
VALUES ('a0d17000-0000-0000-0000-0000000000a1','test_student','Student',
        'a0d17000-0000-0000-0000-0000000000d1','{}'::jsonb);

SELECT is(
  (SELECT tenant_id FROM audit_log WHERE action = 'test_student'),
  'a0d17000-0000-0000-0000-000000000002'::uuid,
  'a Student row is stamped from the student''s own business, not the actor''s');

INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
VALUES ('a0d17000-0000-0000-0000-0000000000c1','test_session','lesson_session',
        'a0d17000-0000-0000-0000-0000000000c9','{}'::jsonb);

SELECT is(
  (SELECT tenant_id FROM audit_log WHERE action = 'test_session'),
  'a0d17000-0000-0000-0000-000000000001'::uuid,
  'a lesson_session row resolves through its class to the class''s business');

INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value, tenant_id)
VALUES ('a0d17000-0000-0000-0000-0000000000a1','test_override','Student',
        'a0d17000-0000-0000-0000-0000000000d1','{}'::jsonb,
        'a0d17000-0000-0000-0000-000000000001');

SELECT is(
  (SELECT tenant_id FROM audit_log WHERE action = 'test_override'),
  'a0d17000-0000-0000-0000-000000000002'::uuid,
  'a supplied tenant_id is OVERWRITTEN by the derived one');

SELECT throws_ok(
  $$ INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
     VALUES ('a0d17000-0000-0000-0000-0000000000a1','test_unknown','Invoice',
             'a0d17000-0000-0000-0000-0000000000d1','{}'::jsonb) $$,
  NULL,
  'an entity_type with no derivation is refused, not silently left NULL');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a0d17000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT schedule_extra_lesson('a0d17000-0000-0000-0000-0000000000b1',
                                  '2026-09-22'::date, 'audit test') $$,
  'schedule_extra_lesson still runs');

RESET ROLE;

SELECT is(
  (SELECT a.tenant_id FROM audit_log a
     JOIN lesson_sessions ls ON ls.id = a.entity_id
    WHERE a.entity_type = 'lesson_session'
      AND ls.class_id = 'a0d17000-0000-0000-0000-0000000000b1'
      AND ls.off_schedule_reason = 'audit test'),
  'a0d17000-0000-0000-0000-000000000001'::uuid,
  'a writer that does NOT set tenant_id now produces a correctly stamped row');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"a0d17000-0000-0000-0000-0000000000c1","role":"authenticated"}';

SELECT lives_ok(
  $$ INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
     VALUES ('a0d17000-0000-0000-0000-0000000000c1','attendance_saved','lesson_session',
             'a0d17000-0000-0000-0000-0000000000c9','{}'::jsonb) $$,
  'the coach CAN audit a session they own — the one real client write path');

SELECT throws_ok(
  $$ INSERT INTO audit_log (actor_id, action, entity_type, entity_id, new_value)
     VALUES ('a0d17000-0000-0000-0000-0000000000c1','fabricated','Student',
             'a0d17000-0000-0000-0000-0000000000d1','{}'::jsonb) $$,
  NULL,
  'the coach CANNOT fabricate an audit row about a student');

RESET ROLE;

SELECT is(
  (WITH arms AS (
     SELECT array_agg(m[1]) AS a FROM pg_proc, regexp_matches(prosrc, 'WHEN ''([A-Za-z_]+)''', 'g') m
      WHERE proname = 'audit_log_tenant_of' AND pronamespace = 'public'::regnamespace),
   ins AS (
     SELECT p.proname, m[1] AS stmt
       FROM pg_proc p, regexp_matches(p.prosrc, '(INSERT\s+INTO\s+(?:public\.)?audit_log\M[^;]*)', 'gi') m
      WHERE p.pronamespace = 'public'::regnamespace)
   SELECT COALESCE(string_agg(DISTINCT proname, ', '), '') FROM ins, arms
    WHERE NOT EXISTS (SELECT 1 FROM regexp_matches(stmt, '''([A-Za-z_]+)''', 'g') l WHERE l[1] = ANY(arms.a))),
  '',
  'every function writing audit_log names an entity_type audit_log_tenant_of has an arm for — add the arm in the same migration (§7.297)');

SET CONSTRAINTS ALL IMMEDIATE;
SELECT * FROM finish();
ROLLBACK;
