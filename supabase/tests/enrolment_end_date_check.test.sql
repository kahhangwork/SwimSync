-- pgTAP: an INACTIVE enrolment must record WHEN it ended
-- (20261212000400, docs/plans/WAVE11_CLOSED_SPAN_PROJECTION_PLAN.md Unit M).
--
-- Every reader of an enrolment span — class_unmarked_lesson_pairs, the shared
-- studentsEnrolledOn(), the coach roster, and (Wave 11 #13) the billing engine's
-- weekday projection — takes a NULL unenrolled_at as "still enrolled". A row with
-- is_active = false and no end date is therefore an OPEN span: it would expect
-- the child at every lesson for ever and block every billing month. The CHECK
-- makes that row unwritable — including by a tenant admin's bare PostgREST
-- UPDATE, which the table grant allows.
--
-- The three functions that end an enrolment (close_student_enrolment,
-- set_students_active, reassign_student_tenant) all write both fields together;
-- they are exercised by multi_class, active_inactive and reassign_student_tenant
-- .test.sql, which staying green is the proof they still work under the rule.

BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(8);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code)
VALUES ('88888888-0000-0000-0000-000000000014','enddate','EndDate Swim','SWIM-ENDD');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','79200000-0000-0000-0000-000000000001',
   'authenticated','authenticated','ed-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"EndDate Admin","role":"tenant_admin","tenant_id":"88888888-0000-0000-0000-000000000014"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','79200000-0000-0000-0000-000000000002',
   'authenticated','authenticated','ed-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"EndDate Coach","role":"coach","tenant_id":"88888888-0000-0000-0000-000000000014"}', app_now(), app_now(), '', '', '', '');

-- classes.category_id / location_id are NOT NULL — the shared tenant-agnostic
-- blocks every fixture carries (20260725000400, 20260824000200).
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
                     location_id, price_per_lesson, tenant_id, category_id)
SELECT '67200000-0000-0000-0000-000000000001', c.id, 'EndDate Test', 'monday',
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 30, '88888888-0000-0000-0000-000000000014',
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id
           AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id='79200000-0000-0000-0000-000000000002';

INSERT INTO students (id, full_name, assignment_status, tenant_id) VALUES
  ('79600000-0000-0000-0000-000000000001','ED Kid One','assigned','88888888-0000-0000-0000-000000000014'),
  ('79600000-0000-0000-0000-000000000002','ED Kid Two','assigned','88888888-0000-0000-0000-000000000014'),
  ('79600000-0000-0000-0000-000000000003','ED Kid Three','assigned','88888888-0000-0000-0000-000000000014'),
  ('79600000-0000-0000-0000-000000000004','ED Kid Four','assigned','88888888-0000-0000-0000-000000000014');

-- 2. The forbidden shape, written directly: refused.
SELECT throws_like($$
  INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
  VALUES ('79600000-0000-0000-0000-000000000001','67200000-0000-0000-0000-000000000001',
          '2026-09-01 09:00+08', FALSE) $$,
  '%student_class_enrolments_inactive_requires_unenrolled_at%',
  'an inactive enrolment with no end date is refused (it would be an open span)');

-- 3. Inactive WITH an end date: the normal "child left" row.
SELECT lives_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, unenrolled_at, is_active)
  VALUES ('79600000-0000-0000-0000-000000000001','67200000-0000-0000-0000-000000000001',
          '2026-09-01 09:00+08', '2026-09-10 12:00+08', FALSE) $$,
  'an inactive enrolment with an end date is accepted');

-- 4. Active, no end date: the normal "still in class" row.
SELECT lives_ok($$
  INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
  VALUES ('79600000-0000-0000-0000-000000000002','67200000-0000-0000-0000-000000000001',
          '2026-09-01 09:00+08', TRUE) $$,
  'an active enrolment with no end date is accepted');

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active) VALUES
  ('79600000-0000-0000-0000-000000000003','67200000-0000-0000-0000-000000000001', '2026-09-01 09:00+08', TRUE),
  ('79600000-0000-0000-0000-000000000004','67200000-0000-0000-0000-000000000001', '2026-09-01 09:00+08', TRUE);

-- 5. Flipping an active row to inactive without the date: refused.
SELECT throws_like($$
  UPDATE student_class_enrolments SET is_active = FALSE
   WHERE student_id = '79600000-0000-0000-0000-000000000002' $$,
  '%student_class_enrolments_inactive_requires_unenrolled_at%',
  'an UPDATE that deactivates without an end date is refused');

-- 6. The same UPDATE as a TENANT ADMIN over PostgREST (the table grant allows
--    UPDATE; RLS lets an admin reach their own tenant's rows). Before this rule
--    only the screens kept this shape out (§7.32) — now the database does.
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"79200000-0000-0000-0000-000000000001","role":"authenticated"}';

SELECT throws_like($$
  UPDATE student_class_enrolments SET is_active = FALSE
   WHERE student_id = '79600000-0000-0000-0000-000000000003' $$,
  '%student_class_enrolments_inactive_requires_unenrolled_at%',
  'a tenant admin cannot deactivate an enrolment without an end date over PostgREST');

-- 7. ...and the correct UPDATE, both fields together, still works for them.
SELECT lives_ok($$
  UPDATE student_class_enrolments SET is_active = FALSE, unenrolled_at = app_now()
   WHERE student_id = '79600000-0000-0000-0000-000000000004' $$,
  'deactivating WITH an end date still works for a tenant admin');

RESET ROLE;

-- 8. The constraint exists and is VALIDATED (not left NOT VALID).
SELECT ok(
  (SELECT convalidated FROM pg_constraint
    WHERE conname = 'student_class_enrolments_inactive_requires_unenrolled_at'
      AND conrelid = 'public.student_class_enrolments'::regclass),
  'the CHECK is present and validated');

SELECT * FROM finish();
ROLLBACK;
