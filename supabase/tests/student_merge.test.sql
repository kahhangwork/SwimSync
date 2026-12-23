
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(45);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('4e211111-0000-0000-0000-000000000001','merge-a','MERGE Business A','SWIM-MRGA'),
  ('4e211111-0000-0000-0000-000000000002','merge-b','MERGE Business B','SWIM-MRGB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','4e200000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','merge-admin-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"MERGE Admin A","role":"tenant_admin","tenant_id":"4e211111-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','4e200000-0000-0000-0000-0000000000a2',
   'authenticated','authenticated','merge-admin-b@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"MERGE Admin B","role":"tenant_admin","tenant_id":"4e211111-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','4e200000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','merge-coach-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"MERGE Coach A","role":"coach","tenant_id":"4e211111-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','4e200000-0000-0000-0000-0000000000d1',
   'authenticated','authenticated','merge-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"MERGE Parent","role":"parent"}', app_now(), app_now(), '', '', '', '');

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '4e211111-0000-0000-0000-000000000001'
  FROM parents p JOIN profiles pr ON pr.id = p.profile_id
 WHERE pr.email = 'merge-parent@test.local';

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('4e2cccc0-0000-0000-0000-000000000001','4e211111-0000-0000-0000-000000000001','Default Group'),
  ('4e2cccc0-0000-0000-0000-000000000002','4e211111-0000-0000-0000-000000000002','Default Group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
VALUES ('4e255555-0000-0000-0000-000000000001','4e211111-0000-0000-0000-000000000001',
  (SELECT id FROM coaches WHERE profile_id='4e200000-0000-0000-0000-0000000000c1'),
  'MERGE Class A','saturday','10:00','11:00',
  (SELECT l.id FROM locations l WHERE l.tenant_id = '4e211111-0000-0000-0000-000000000001'
      AND lower(trim(l.name)) = 'default location'), 30,
  '4e2cccc0-0000-0000-0000-000000000001');

INSERT INTO students (id, full_name, date_of_birth, gender, notes, tenant_id,
                      assignment_status, is_active)
VALUES
  ('4e299999-0000-0000-0000-000000000001','Ethan Tan', NULL, NULL, 'Coach note kept',
   '4e211111-0000-0000-0000-000000000001','unassigned', TRUE),
  ('4e299999-0000-0000-0000-000000000002','Ethan Tan Wei Ming','2019-01-01','male','Parent note',
   '4e211111-0000-0000-0000-000000000001','unassigned', TRUE),
  ('4e299999-0000-0000-0000-000000000003','Both Marked One','2018-02-02', NULL, NULL,
   '4e211111-0000-0000-0000-000000000001','unassigned', TRUE),
  ('4e299999-0000-0000-0000-000000000004','Both Marked Two','2018-03-03', NULL, NULL,
   '4e211111-0000-0000-0000-000000000001','unassigned', TRUE),
  ('4e299999-0000-0000-0000-000000000005','Invoiced Dup','2018-04-04', NULL, NULL,
   '4e211111-0000-0000-0000-000000000001','unassigned', TRUE),
  ('4e299999-0000-0000-0000-000000000006','Other Business Kid','2018-05-05', NULL, NULL,
   '4e211111-0000-0000-0000-000000000002','unassigned', TRUE);

INSERT INTO lesson_sessions (id, class_id, session_date) VALUES
  ('4e277777-0000-0000-0000-000000000001','4e255555-0000-0000-0000-000000000001','2026-07-04'),
  ('4e277777-0000-0000-0000-000000000002','4e255555-0000-0000-0000-000000000001','2026-07-11');

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('4e277777-0000-0000-0000-000000000001','4e299999-0000-0000-0000-000000000001',
   'present','4e200000-0000-0000-0000-0000000000c1'),
  ('4e277777-0000-0000-0000-000000000001','4e299999-0000-0000-0000-000000000003',
   'present','4e200000-0000-0000-0000-0000000000c1'),
  ('4e277777-0000-0000-0000-000000000002','4e299999-0000-0000-0000-000000000004',
   'present','4e200000-0000-0000-0000-0000000000c1');

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '4e299999-0000-0000-0000-000000000002'
  FROM parents p JOIN profiles pr ON pr.id = p.profile_id
 WHERE pr.email = 'merge-parent@test.local';

INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by)
VALUES ('4e211111-0000-0000-0000-000000000001','4e299999-0000-0000-0000-000000000002',
        '4e255555-0000-0000-0000-000000000001','2026-08-01',
        '4e2cccc0-0000-0000-0000-000000000001','4e200000-0000-0000-0000-0000000000a1');

INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by)
VALUES ('4e211111-0000-0000-0000-000000000001','4e299999-0000-0000-0000-000000000002',
        '2026-07-31','paid_outside', 40.00,'4e200000-0000-0000-0000-0000000000a1');

INSERT INTO tenant_levels (id, tenant_id, label, sort_order) VALUES
  ('4e2aaaa0-0000-0000-0000-000000000001','4e211111-0000-0000-0000-000000000001','MERGE Level 1', 1);

INSERT INTO tenant_level_skills (id, level_id, label, sort_order) VALUES
  ('4e2bbbb0-0000-0000-0000-000000000001','4e2aaaa0-0000-0000-0000-000000000001','MERGE Skill One', 1);

INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
VALUES ('4e211111-0000-0000-0000-000000000001','4e299999-0000-0000-0000-000000000002',
        '4e2bbbb0-0000-0000-0000-000000000001',
        (SELECT id FROM skill_grade_levels
          WHERE tenant_id='4e211111-0000-0000-0000-000000000001' AND rank=2));

ALTER TABLE student_skill_progress DISABLE TRIGGER trg_skill_progress_tenant;
UPDATE student_skill_progress
   SET graded_at = app_now() - interval '90 days',
       graded_by = '4e200000-0000-0000-0000-0000000000c1'
 WHERE student_id = '4e299999-0000-0000-0000-000000000002';
ALTER TABLE student_skill_progress ENABLE TRIGGER trg_skill_progress_tenant;

INSERT INTO invoices (id, parent_id, billing_month, gross_amount, credit_applied, net_amount, tenant_id)
SELECT '4e2ffff0-0000-0000-0000-000000000001', p.id, '2026-06', 30, 0, 30,
       '4e211111-0000-0000-0000-000000000001'
  FROM parents p JOIN profiles pr ON pr.id = p.profile_id
 WHERE pr.email = 'merge-parent@test.local';

INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status,
                           amount, class_title, session_date)
VALUES ('4e2ffff0-0000-0000-0000-000000000001','4e299999-0000-0000-0000-000000000005',
        '4e277777-0000-0000-0000-000000000001','present', 30,'MERGE Class A','2026-07-04');

CREATE TEMP TABLE merge_baseline AS
SELECT (SELECT count(*)::INT FROM students
         WHERE tenant_id = '4e211111-0000-0000-0000-000000000001')            AS students,
       (SELECT count(*)::INT FROM trial_bookings
         WHERE tenant_id = '4e211111-0000-0000-0000-000000000001')            AS bookings,
       (SELECT count(*)::INT FROM student_settlements
         WHERE tenant_id = '4e211111-0000-0000-0000-000000000001')            AS settlements;

GRANT SELECT ON merge_baseline TO authenticated;

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM merge_students('4e299999-0000-0000-0000-000000000001',
                                  '4e299999-0000-0000-0000-000000000002') $$,
  '42501', NULL, 'anon has no EXECUTE on merge_students');
RESET ROLE;

SET LOCAL ROLE authenticated;

SET LOCAL "request.jwt.claims" TO '{"sub":"4e200000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM merge_students('4e299999-0000-0000-0000-000000000001',
                                  '4e299999-0000-0000-0000-000000000002') $$,
  'only this business''s admin may merge two children',
  'a PARENT cannot merge two children');

SET LOCAL "request.jwt.claims" TO '{"sub":"4e200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM merge_students('4e299999-0000-0000-0000-000000000001',
                                  '4e299999-0000-0000-0000-000000000002') $$,
  'only this business''s admin may merge two children',
  'another business''s admin cannot merge this business''s children');

SET LOCAL "request.jwt.claims" TO '{"sub":"4e200000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT * FROM merge_students('4e299999-0000-0000-0000-000000000001',
                                  '4e299999-0000-0000-0000-000000000001') $$,
  'those are the same child', 'a child cannot be merged into themselves');

SELECT throws_ok(
  $$ SELECT * FROM merge_students('4e299999-0000-0000-0000-000000000001',
                                  '4e299999-0000-0000-0000-000000000006') $$,
  'those two children belong to different businesses',
  'two children of DIFFERENT businesses cannot be merged');

SELECT throws_ok(
  $$ SELECT * FROM merge_students('4e299999-0000-0000-0000-000000000003',
                                  '4e299999-0000-0000-0000-000000000004') $$,
  'Both children have lessons recorded (1 and 1). Merging would move attendance off a real record — this one needs to be sorted out by hand.',
  'two children who BOTH have lessons recorded cannot be merged');

SELECT throws_ok(
  $$ SELECT * FROM merge_students('4e299999-0000-0000-0000-000000000002',
                                  '4e299999-0000-0000-0000-000000000001') $$,
  'The child you marked as the duplicate is the one with 1 lessons recorded. Swap them: the record with the history must be the one that survives.',
  'the survivor must be the row holding the history — the wrong direction is refused');

SELECT throws_ok(
  $$ SELECT * FROM merge_students('4e299999-0000-0000-0000-000000000001',
                                  '4e299999-0000-0000-0000-000000000005') $$,
  'The duplicate record already appears on an invoice or credit note, so it cannot be deleted. Sort this one out by hand.',
  'a duplicate that appears on an invoice cannot be deleted');

SELECT is(
  (SELECT count(*)::INT FROM students), (SELECT students FROM merge_baseline),
  'after SEVEN refusals, students has not shrunk');

RESET ROLE;
CREATE TABLE zz_future_cascade (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE
);
SET LOCAL ROLE authenticated;

SELECT throws_like(
  $$ SELECT * FROM merge_students('4e299999-0000-0000-0000-000000000001',
                                  '4e299999-0000-0000-0000-000000000002') $$,
  '%has not been taught to move zz_future_cascade%',
  '⚠ an UNKNOWN cascading foreign key makes the merge refuse, not eat the rows');

RESET ROLE;
DROP TABLE zz_future_cascade;
SAVEPOINT legacy_contact;
UPDATE students SET full_name='Ethan Tan' WHERE id='4e299999-0000-0000-0000-000000000002';
SELECT private.seed_legacy_phone('public.students','4e299999-0000-0000-0000-000000000002','964');
CREATE TEMP TABLE before_contact AS
SELECT (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM students s WHERE s.tenant_id='4e211111-0000-0000-0000-000000000001') AS kids,
       (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM profiles p WHERE email='merge-parent@test.local') AS family;
GRANT SELECT ON before_contact TO authenticated;
CREATE FUNCTION pg_temp.contact(act text, ver text DEFAULT '', phone text DEFAULT '') RETURNS text
LANGUAGE sql AS $$
  SELECT review_version FROM student_merge_contact('4e299999-0000-0000-0000-000000000001',
    '4e299999-0000-0000-0000-000000000002',act,ver,phone)
$$;
GRANT EXECUTE ON FUNCTION pg_temp.contact(text,text,text) TO authenticated;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"4e200000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT throws_like($$ SELECT pg_temp.contact('review') $$,'%only this business%', 'parent cannot inspect merge contact');
SET LOCAL "request.jwt.claims" TO '{"sub":"4e200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT throws_like($$ SELECT pg_temp.contact('review') $$,'%only this business%', 'unrelated admin cannot inspect merge contact');
SET LOCAL "request.jwt.claims" TO '{"sub":"4e200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM merge_students('4e299999-0000-0000-0000-000000000001',
 '4e299999-0000-0000-0000-000000000002') $$,'PM001','Correct or clear the duplicate provisional phone before merging.','original RPC refuses an invalid inherited phone');
SELECT throws_ok($$ SELECT pg_temp.contact('merge',pg_temp.contact('review')) $$,'PM001','Correct or clear the duplicate provisional phone before merging.','reviewed merge also refuses');
RESET ROLE;
SELECT is((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM students s WHERE s.tenant_id='4e211111-0000-0000-0000-000000000001'),
  (SELECT kids FROM before_contact),'failed merge preserves both records');
SELECT ok(EXISTS(SELECT FROM parent_students WHERE student_id='4e299999-0000-0000-0000-000000000002')
  AND EXISTS(SELECT FROM student_settlements WHERE student_id='4e299999-0000-0000-0000-000000000002')
  AND EXISTS(SELECT FROM trial_bookings WHERE student_id='4e299999-0000-0000-0000-000000000002')
  AND EXISTS(SELECT FROM student_skill_progress WHERE student_id='4e299999-0000-0000-0000-000000000002')
  AND NOT EXISTS(SELECT FROM audit_log WHERE action='students_merged' AND entity_id='4e299999-0000-0000-0000-000000000001'),
  'failed merge moves no links, settlements, bookings or grades and leaves no merge audit');
SET LOCAL ROLE authenticated;
SELECT set_config('test.review',pg_temp.contact('review'),true);
SELECT throws_ok($$ SELECT pg_temp.contact('correct',current_setting('test.review'),'964') $$,'PM001','Enter a valid international phone number.','bad correction refused');
SAVEPOINT edited;
RESET ROLE;
UPDATE students SET notes='later edit' WHERE id='4e299999-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT pg_temp.contact('clear',current_setting('test.review')) $$,'PM002','The records changed. Close and review them again.','stale clear refused');
SELECT throws_ok($$ SELECT pg_temp.contact('merge',current_setting('test.review')) $$,'PM002','The records changed. Close and review them again.','stale merge refused');
ROLLBACK TO edited;
SAVEPOINT pending;
RESET ROLE;
INSERT INTO student_claims(tenant_id,student_id,parent_id,claimed_name,certainty,match_reason)
SELECT '4e211111-0000-0000-0000-000000000001',student_id,parent_id,'Pending','unsure','name'
FROM parent_students WHERE student_id='4e299999-0000-0000-0000-000000000002';
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT pg_temp.contact('clear',current_setting('test.review')) $$,'PM003','Resolve the pending parent request before merging.','pending claim blocks repair');
ROLLBACK TO pending;
SAVEPOINT cleared;
SELECT lives_ok($$ SELECT pg_temp.contact('clear',current_setting('test.review')) $$,'explicit clear allowed');
SELECT is((SELECT provisional_contact_phone FROM students WHERE id='4e299999-0000-0000-0000-000000000002'),NULL,'only the duplicate phone clears');
ROLLBACK TO cleared;
SELECT lives_ok($$ SELECT pg_temp.contact('correct',current_setting('test.review'),'+61491234567') $$,'correct a linked provisional contact');
SELECT throws_ok($$ SELECT pg_temp.contact('merge',current_setting('test.review')) $$,'PM002','The records changed. Close and review them again.','correction requires fresh review');
SELECT lives_ok($$ SELECT pg_temp.contact('merge',pg_temp.contact('review')) $$,'retry after correction succeeds');
RESET ROLE;
SELECT is((SELECT provisional_contact_phone FROM students WHERE id='4e299999-0000-0000-0000-000000000001'),'+61491234567','corrected number inherited');
SELECT is((SELECT (date_of_birth,gender::text,notes) FROM students WHERE id='4e299999-0000-0000-0000-000000000001'),
  ('2019-01-01'::date,'male'::text,'Coach note kept'::text),'same-name merge fills identity fields without overwriting notes');
SELECT is((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM profiles p WHERE email='merge-parent@test.local'),
  (SELECT family FROM before_contact),'the linked parent profile is unchanged');
SELECT is((SELECT count(*) FROM audit_log WHERE action='students_merged' AND entity_id='4e299999-0000-0000-0000-000000000001'),1::bigint,'exactly one merge');
ROLLBACK TO legacy_contact;

INSERT INTO absence_notices (tenant_id, student_id, class_id, session_date, scheduled_start, source, received_at, recorded_by, withdrawn_at, withdrawn_by)
SELECT '4e211111-0000-0000-0000-000000000001', ('4e299999-0000-0000-0000-00000000000' || kid)::uuid, '4e255555-0000-0000-0000-000000000001',
       d::date, (d || ' 10:00+08')::timestamptz, 'parent', at::timestamptz, '4e200000-0000-0000-0000-0000000000d1',
       back::timestamptz, CASE WHEN back IS NOT NULL THEN '4e200000-0000-0000-0000-0000000000d1'::uuid END
  FROM (VALUES (1, '2026-09-19', '2026-09-14 09:00+08', NULL), (2, '2026-09-19', '2026-09-13 09:00+08', NULL),
               (2, '2026-09-26', '2026-09-12 09:00+08', NULL), (2, '2026-09-26', '2026-09-10 09:00+08', '2026-09-11 09:00+08')) v(kid, d, at, back);

SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT (moved_parent_links, moved_trial_bookings, moved_settlements, moved_skill_progress)
     FROM merge_students('4e299999-0000-0000-0000-000000000001',
                         '4e299999-0000-0000-0000-000000000002')),
  (1, 1, 1, 1),
  'the merge reports moving the link, the booking, the settlement and the skill grade');

SELECT is(
  (SELECT count(*)::INT FROM parent_students
    WHERE student_id = '4e299999-0000-0000-0000-000000000001'),
  1, 'the parent link now points at the survivor');

SELECT is(
  (SELECT count(*)::INT FROM trial_bookings
    WHERE student_id = '4e299999-0000-0000-0000-000000000001'),
  1, 'the trial booking moved to the survivor');

SELECT is(
  (SELECT count(*)::INT FROM student_settlements
    WHERE student_id = '4e299999-0000-0000-0000-000000000001'),
  1, 'the settlement moved to the survivor');

SELECT is(
  (SELECT count(*)::INT FROM student_skill_progress
    WHERE student_id = '4e299999-0000-0000-0000-000000000001'),
  1, 'the earned skill grade moved to the survivor');

SELECT ok(
  (SELECT graded_at < app_now() - interval '89 days' FROM student_skill_progress
    WHERE student_id = '4e299999-0000-0000-0000-000000000001'),
  '⚠ the merge PRESERVED graded_at — it did not re-stamp the record to merge time');

SELECT is(
  (SELECT graded_by FROM student_skill_progress
    WHERE student_id = '4e299999-0000-0000-0000-000000000001'),
  '4e200000-0000-0000-0000-0000000000c1'::uuid,
  '⚠ the merge PRESERVED the original grader — not the admin who ran the merge');

SELECT is(
  (SELECT count(*)::INT FROM trial_bookings), (SELECT bookings FROM merge_baseline),
  '⚠ the trial booking was MOVED, not destroyed — global count unchanged');

SELECT is(
  (SELECT count(*)::INT FROM student_settlements), (SELECT settlements FROM merge_baseline),
  '⚠ the settlement was MOVED, not destroyed — a settlement is recorded revenue');

SELECT is(
  (SELECT (date_of_birth, gender::text, notes) FROM students
    WHERE id = '4e299999-0000-0000-0000-000000000001'),
  ('2019-01-01'::date, 'male'::text, 'Coach note kept'::text),
  'the survivor gains the missing dob and gender, and KEEPS its own note');

SELECT is(
  (SELECT count(*)::INT FROM students WHERE id = '4e299999-0000-0000-0000-000000000002'),
  0, 'the emptied duplicate is gone');

RESET ROLE;
SELECT is(
  (SELECT string_agg(to_char(session_date, 'DD') || ' from ' || to_char(received_at AT TIME ZONE 'Asia/Singapore', 'DD')
            || CASE WHEN withdrawn_at IS NULL THEN '' ELSE ' back' END, ', ' ORDER BY session_date, received_at)
     FROM absence_notices WHERE student_id = '4e299999-0000-0000-0000-000000000001'),
  '19 from 13, 19 from 14 back, 26 from 10 back, 26 from 12',
  'every absence notice moved to the survivor, and of two for one lesson the EARLIER one stands');
SELECT is(
  (SELECT withdrawn_by FROM absence_notices WHERE session_date = '2026-09-19' AND withdrawn_at IS NOT NULL),
  '4e200000-0000-0000-0000-0000000000a1'::uuid, 'the later one is kept on record as taken back by the admin who merged');
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT (old_value->>'full_name') FROM audit_log
    WHERE action = 'students_merged'
      AND entity_id = '4e299999-0000-0000-0000-000000000001'),
  'Ethan Tan Wei Ming',
  'the deleted duplicate''s contents are written to audit_log before the delete');

SELECT is(
  (SELECT count(*)::INT FROM attendance
    WHERE student_id = '4e299999-0000-0000-0000-000000000001'),
  1, 'the survivor''s attendance is untouched');

SELECT * FROM finish();
ROLLBACK;
