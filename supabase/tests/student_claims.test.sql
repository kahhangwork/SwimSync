
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(50);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('c1a11111-0000-0000-0000-000000000001','claim-a','CLAIM Business A','SWIM-CLMA'),
  ('c1a11111-0000-0000-0000-000000000002','claim-b','CLAIM Business B','SWIM-CLMB');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','c1000000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','claim-admin-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"CLAIM Admin A","role":"tenant_admin","tenant_id":"c1a11111-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','c1000000-0000-0000-0000-0000000000a2',
   'authenticated','authenticated','claim-admin-b@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"CLAIM Admin B","role":"tenant_admin","tenant_id":"c1a11111-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','c1000000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','claim-coach-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"CLAIM Coach A","role":"coach","tenant_id":"c1a11111-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','c1000000-0000-0000-0000-0000000000d1',
   'authenticated','authenticated','claim-p1@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"CLAIM Parent One","role":"parent"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','c1000000-0000-0000-0000-0000000000d2',
   'authenticated','authenticated','claim-p2@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"CLAIM Parent Two","role":"parent"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','c1000000-0000-0000-0000-0000000000d3',
   'authenticated','authenticated','claim-p3@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"CLAIM Parent Three","role":"parent"}', app_now(), app_now(), '', '', '', '');

UPDATE profiles SET phone = '+6591112222' WHERE id = 'c1000000-0000-0000-0000-0000000000d1';


INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'c1a11111-0000-0000-0000-000000000001'
  FROM parents p JOIN profiles pr ON pr.id = p.profile_id
 WHERE pr.email IN ('claim-p1@test.local','claim-p2@test.local');

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE t.id IN ('c1a11111-0000-0000-0000-000000000001','c1a11111-0000-0000-0000-000000000002')
   AND NOT EXISTS (SELECT 1 FROM class_categories c
                    WHERE c.tenant_id = t.id AND lower(trim(c.name)) = 'default group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
VALUES ('c1a55555-0000-0000-0000-000000000001','c1a11111-0000-0000-0000-000000000001',
  (SELECT id FROM coaches WHERE profile_id='c1000000-0000-0000-0000-0000000000c1'),
  'CLAIM Class A','saturday','10:00','11:00',
  (SELECT l.id FROM locations l WHERE l.tenant_id = 'c1a11111-0000-0000-0000-000000000001'
      AND lower(trim(l.name)) = 'default location'), 30,
  (SELECT id FROM class_categories WHERE tenant_id='c1a11111-0000-0000-0000-000000000001'
      AND lower(trim(name))='default group'));

INSERT INTO students (id, full_name, date_of_birth, tenant_id, assignment_status,
                      is_active, provisional_contact_phone)
VALUES
  ('c1a99999-0000-0000-0000-000000000001','Ethan Tan Wei Ming', NULL,
   'c1a11111-0000-0000-0000-000000000001','unassigned', TRUE, '+6591112222'),
  ('c1a99999-0000-0000-0000-000000000002','Sophia Lim','2019-03-04',
   'c1a11111-0000-0000-0000-000000000001','unassigned', TRUE, NULL),
  ('c1a99999-0000-0000-0000-000000000003','Bernice Tan','2018-05-06',
   'c1a11111-0000-0000-0000-000000000001','unassigned', TRUE, NULL),
  ('c1a99999-0000-0000-0000-000000000004','Claimed Child','2017-01-02',
   'c1a11111-0000-0000-0000-000000000001','unassigned', TRUE, NULL);

UPDATE students SET provisional_contact_email = 'CLAIM-P1@Test.Local'
 WHERE id = 'c1a99999-0000-0000-0000-000000000002';

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, 'c1a99999-0000-0000-0000-000000000004'
  FROM parents p JOIN profiles pr ON pr.id = p.profile_id
 WHERE pr.email = 'claim-p1@test.local';

INSERT INTO lesson_sessions (id, class_id, session_date)
VALUES ('c1a77777-0000-0000-0000-000000000001','c1a55555-0000-0000-0000-000000000001','2026-07-11');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('c1a77777-0000-0000-0000-000000000001','c1a99999-0000-0000-0000-000000000001',
        'trial_free','c1000000-0000-0000-0000-0000000000c1');

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM find_student_candidates('c1a11111-0000-0000-0000-000000000001','Ethan',NULL) $$,
  '42501', NULL, 'anon has no EXECUTE on find_student_candidates');
RESET ROLE;

SET LOCAL ROLE authenticated;

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000d3","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM find_student_candidates('c1a11111-0000-0000-0000-000000000001','Ethan',NULL) $$,
  'you have not joined that business',
  'a parent who has NOT joined the business is refused outright');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM find_student_candidates('c1a11111-0000-0000-0000-000000000001','Ethan',NULL) $$,
  'only a parent can look for their own child',
  'an admin cannot use the parent-facing candidate lookup');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000d1","role":"authenticated"}';

SELECT is(
  (SELECT count(*)::INT FROM find_student_candidates(
     'c1a11111-0000-0000-0000-000000000001','Ethan',NULL)
    WHERE student_id = 'c1a99999-0000-0000-0000-000000000001'),
  1, '"Ethan" finds "Ethan Tan Wei Ming" — first-token match');

SELECT is(
  (SELECT masked_name FROM find_student_candidates(
     'c1a11111-0000-0000-0000-000000000001','Ethan',NULL)
    WHERE student_id = 'c1a99999-0000-0000-0000-000000000001'),
  'Ethan T. W. M.',
  'the candidate is masked — the family name never leaves the database');

SELECT is(
  (SELECT match_reason FROM find_student_candidates(
     'c1a11111-0000-0000-0000-000000000001','Completely Different Name',NULL)
    WHERE student_id = 'c1a99999-0000-0000-0000-000000000001'),
  'phone', 'a matching phone number finds the child even when the name does not');

SELECT is(
  (SELECT match_reason FROM find_student_candidates(
     'c1a11111-0000-0000-0000-000000000001','Nothing Like The Name', NULL)
    WHERE student_id = 'c1a99999-0000-0000-0000-000000000002'),
  'email', 'a matching parent EMAIL finds the child whatever the name says');

SELECT is(
  (SELECT last_lesson FROM find_student_candidates(
     'c1a11111-0000-0000-0000-000000000001','Ethan',NULL)
    WHERE student_id = 'c1a99999-0000-0000-0000-000000000001'),
  '2026-07-11'::date, 'the candidate card shows when they last attended');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000d2","role":"authenticated"}';

SELECT is(
  (SELECT count(*)::INT FROM find_student_candidates(
     'c1a11111-0000-0000-0000-000000000001','Tan',NULL)),
  0, 'a SURNAME-ONLY overlap returns nothing — not a directory');

SELECT is(
  (SELECT count(*)::INT FROM find_student_candidates(
     'c1a11111-0000-0000-0000-000000000001','Bernice Tan','2011-11-11')),
  0, '⚠ a name match is refused when both dates of birth are known and differ');

SELECT is(
  (SELECT count(*)::INT FROM find_student_candidates(
     'c1a11111-0000-0000-0000-000000000001','Bernice Tan', NULL)),
  1, 'a MISSING date of birth still matches — it is not a disagreement');

UPDATE profiles SET phone = '+6590000001' WHERE id = 'c1000000-0000-0000-0000-0000000000d2';

SELECT is(
  (SELECT match_reason FROM find_student_candidates(
     'c1a11111-0000-0000-0000-000000000001','Ethan', NULL)
    WHERE student_id = 'c1a99999-0000-0000-0000-000000000001'),
  'name_only_phone_differs',
  '⚠ a name match with a DIFFERENT phone is still offered, but marked');

SELECT is(
  (SELECT count(*)::INT FROM find_student_candidates(
     'c1a11111-0000-0000-0000-000000000001','Claimed Child','2017-01-02')),
  0, 'a child who already has a parent is never a candidate');

SELECT is(
  (SELECT outcome FROM add_child_or_claim(
     'c1a11111-0000-0000-0000-000000000001','Brand New Child','2020-08-08','male',NULL,'check',NULL)),
  'created', 'a child matching nothing is created, exactly as before');

SELECT is(
  (SELECT (s.assignment_status::text, s.is_active, s.tenant_id, s.created_by)
     FROM students s WHERE s.full_name = 'Brand New Child'),
  ('unassigned'::text, TRUE, 'c1a11111-0000-0000-0000-000000000001'::uuid,
   'c1000000-0000-0000-0000-0000000000d2'::uuid),
  'the created row has the same shape the app used to insert');

SELECT is(
  (SELECT count(*)::INT FROM parent_students ps
     JOIN students s ON s.id = ps.student_id
    WHERE s.full_name = 'Brand New Child'),
  1, 'and it is linked to the parent who created it');

SELECT is(
  (SELECT outcome FROM add_child_or_claim(
     'c1a11111-0000-0000-0000-000000000001','Ethan','2019-01-01','female',NULL,'check',NULL)),
  'candidates', 'a matching name returns candidates instead of creating');

SELECT is(
  (SELECT count(*)::INT FROM students WHERE full_name = 'Ethan'),
  0, 'and INSERTS NOTHING — the parent has not answered yet');

SELECT throws_ok(
  $$ SELECT * FROM add_child_or_claim(
       'c1a11111-0000-0000-0000-000000000001','Ethan','2019-01-01','female',NULL,
       'claim_confirmed','c1a99999-0000-0000-0000-000000000004') $$,
  'that child is not one you can claim',
  'a parent cannot claim an arbitrary student id they guessed');

SELECT is(
  (SELECT outcome FROM add_child_or_claim(
     'c1a11111-0000-0000-0000-000000000001','No Dob Child',NULL,'female',NULL,'check',NULL)),
  'created', 'a NULL-dob child with no match is created');

SELECT is(
  (SELECT outcome FROM add_child_or_claim(
     'c1a11111-0000-0000-0000-000000000001','Sophia','2019-03-04','female',NULL,
     'claim_unsure','c1a99999-0000-0000-0000-000000000002')),
  'pending', 'Not Sure files a claim for the admin to decide');

SELECT is(
  (SELECT outcome FROM add_child_or_claim(
     'c1a11111-0000-0000-0000-000000000001','Sophia','2019-03-04','female',NULL,'check',NULL)),
  'already_pending', 'while a claim is pending the parent cannot re-add that child');

SELECT is(
  (SELECT outcome FROM add_child_or_claim(
     'c1a11111-0000-0000-0000-000000000001','Ethan Tan',NULL,'female',NULL,
     'claim_confirmed','c1a99999-0000-0000-0000-000000000001')),
  'pending', 'a claim can be filed with NO date of birth');

SELECT is(
  (SELECT outcome FROM add_child_or_claim(
     'c1a11111-0000-0000-0000-000000000001','Ethan Tan',NULL,'female',NULL,'check',NULL)),
  'already_pending', '⚠ and the block still fires when the dob is NULL on both sides');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT is(
  (SELECT outcome FROM add_child_or_claim(
     'c1a11111-0000-0000-0000-000000000001','Ethan','2019-01-01','female',NULL,
     'claim_confirmed','c1a99999-0000-0000-0000-000000000001')),
  'pending', 'a SECOND parent can also file a claim on the same child');

SELECT is(
  (SELECT count(*)::INT FROM parent_students
    WHERE student_id = 'c1a99999-0000-0000-0000-000000000001'),
  0, '⚠ Confirm does NOT attach the child — the admin decides every link');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000d2","role":"authenticated"}';
SELECT is(
  (SELECT count(*)::INT FROM student_claims
    WHERE student_id = 'c1a99999-0000-0000-0000-000000000001'),
  1, 'a parent sees only their OWN claim on a child two parents have claimed');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT is(
  (SELECT count(*)::INT FROM student_claims),
  0, 'another business''s admin cannot see this business''s claims');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT is(
  (SELECT count(*)::INT FROM student_claims WHERE status = 'pending'),
  3, 'the business''s own admin sees every pending claim');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000d1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM approve_student_claim(
       (SELECT sc.id FROM student_claims sc
         JOIN parents p ON p.id = sc.parent_id
         JOIN profiles pr ON pr.id = p.profile_id
        WHERE sc.student_id='c1a99999-0000-0000-0000-000000000001'
          AND pr.email='claim-p1@test.local')) $$,
  'only this business''s admin may decide a claim',
  'a parent cannot approve their own claim');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT is(
  (SELECT others_declined FROM approve_student_claim(
     (SELECT sc.id FROM student_claims sc
       JOIN parents p ON p.id = sc.parent_id
       JOIN profiles pr ON pr.id = p.profile_id
      WHERE sc.student_id='c1a99999-0000-0000-0000-000000000001'
        AND pr.email='claim-p1@test.local'))),
  1, 'approving one claim auto-declines the other claim on that child');

SELECT is(
  (SELECT count(*)::INT FROM parent_students
    WHERE student_id = 'c1a99999-0000-0000-0000-000000000001'),
  1, 'the child is now attached to exactly one parent');

SELECT is(
  (SELECT date_of_birth FROM students WHERE id = 'c1a99999-0000-0000-0000-000000000001'),
  '2019-01-01'::date, 'approval fills the child''s MISSING date of birth');

SELECT lives_ok(
  $$ SELECT undo_student_claim(
       (SELECT id FROM student_claims
         WHERE student_id='c1a99999-0000-0000-0000-000000000001'
           AND status='approved')) $$,
  'the admin can undo an approval they got wrong');

SELECT is(
  (SELECT count(*)::INT FROM parent_students
    WHERE student_id = 'c1a99999-0000-0000-0000-000000000001'),
  0, 'undo detaches the child again');

SELECT is(
  (SELECT date_of_birth FROM students WHERE id = 'c1a99999-0000-0000-0000-000000000001'),
  NULL::date,
  '⚠ undo also REVERSES the date of birth the approval wrote');

SELECT is(
  (SELECT filled_dob FROM student_claims
    WHERE student_id = 'c1a99999-0000-0000-0000-000000000001'
      AND status = 'declined' AND decided_by IS NOT NULL),
  FALSE, 'and the claim no longer claims to have filled anything');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT is(
  (SELECT parent_email FROM list_student_claims()
    WHERE student_id = 'c1a99999-0000-0000-0000-000000000002'),
  'claim-p2@test.local',
  '⚠ the admin can see WHO is asking — a plain profiles join returns NULL here');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT is(
  (SELECT count(*)::INT FROM list_student_claims()),
  0, 'another business''s admin gets no rows from the queue reader');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT is(
  (SELECT lsc.parent_id FROM list_student_claims() lsc
    WHERE lsc.student_id = 'c1a99999-0000-0000-0000-000000000002'),
  (SELECT sc.parent_id FROM student_claims sc
    WHERE sc.student_id = 'c1a99999-0000-0000-0000-000000000002'),
  'the queue reader returns the claimant''s parent_id, matching the claim row');

RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM list_student_claims() $$,
  '42501', NULL, 'anon has no EXECUTE on the re-created list_student_claims');
RESET ROLE;
SET LOCAL ROLE authenticated;

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000d2","role":"authenticated"}';
SELECT throws_ok(
  $$ INSERT INTO students (full_name, date_of_birth, tenant_id, assignment_status, is_active)
     VALUES ('Sneaked Past The Check','2020-01-01',
             'c1a11111-0000-0000-0000-000000000001','unassigned', TRUE) $$,
  '42501', NULL,
  '⚠ a parent can no longer INSERT a child directly — the check cannot be skipped');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT throws_ok(
  $$ INSERT INTO students (full_name, date_of_birth, tenant_id, assignment_status, is_active)
     VALUES ('Admin Added Child','2020-02-02',
             'c1a11111-0000-0000-0000-000000000001','unassigned', TRUE) $$,
  '42501', 'permission denied for table students',
  'an admin cannot INSERT a child directly either — gender and the duplicate check cannot be skipped');

SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000d2","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT dismiss_student_claim(
       (SELECT id FROM student_claims WHERE status = 'pending' LIMIT 1)) $$,
  'that request is still being checked by your coach',
  'a PENDING claim cannot be dismissed — it is what explains the block');

RESET ROLE;
CREATE TEMP TABLE p1_claim AS
SELECT sc.id FROM student_claims sc
  JOIN parents p ON p.id = sc.parent_id
  JOIN profiles pr ON pr.id = p.profile_id
 WHERE pr.email = 'claim-p1@test.local' LIMIT 1;
GRANT SELECT ON p1_claim TO authenticated;
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$ SELECT dismiss_student_claim((SELECT id FROM p1_claim)) $$,
  'that is not your request',
  'a parent cannot dismiss someone else''s request');

SELECT lives_ok(
  $$ SELECT dismiss_student_claim(
       (SELECT sc.id FROM student_claims sc
         JOIN parents p ON p.id = sc.parent_id
         JOIN profiles pr ON pr.id = p.profile_id
        WHERE pr.email = 'claim-p2@test.local'
          AND sc.status = 'declined' LIMIT 1)) $$,
  'a parent can clear their own decided notice');

RESET ROLE;
INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date,
                            category_id, booked_by)
VALUES
  ('c1a11111-0000-0000-0000-000000000001','c1a99999-0000-0000-0000-000000000004',
   'c1a55555-0000-0000-0000-000000000001','2026-08-01',
   (SELECT id FROM class_categories WHERE tenant_id='c1a11111-0000-0000-0000-000000000001'
     AND lower(trim(name))='default group'),
   'c1000000-0000-0000-0000-0000000000a1'),
  ('c1a11111-0000-0000-0000-000000000001','c1a99999-0000-0000-0000-000000000003',
   'c1a55555-0000-0000-0000-000000000001','2026-08-08',
   (SELECT id FROM class_categories WHERE tenant_id='c1a11111-0000-0000-0000-000000000001'
     AND lower(trim(name))='default group'),
   'c1000000-0000-0000-0000-0000000000a1');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"c1000000-0000-0000-0000-0000000000d1","role":"authenticated"}';

SELECT is(
  (SELECT count(*)::INT FROM trial_bookings),
  1, '⚠ a parent sees their OWN child''s trial booking (not the other family''s)');

SELECT is(
  (SELECT student_id FROM trial_bookings),
  'c1a99999-0000-0000-0000-000000000004'::uuid,
  'and it is the right one — their child, not somebody else''s');

SELECT is(
  (SELECT count(*)::INT FROM classes
    WHERE id = 'c1a55555-0000-0000-0000-000000000001'),
  1, '⚠ ...and can read the CLASS their child is trialling in');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
