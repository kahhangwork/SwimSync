
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(34);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE TEMP TABLE f AS
SELECT
  '2026-08'::text           AS m_seal,
  '2026-08-01'::date        AS d0,
  '2026-08-08'::date        AS d1,
  '2026-08-15'::date        AS d2,
  '2026-09-01'::date        AS dN;
GRANT SELECT ON f TO PUBLIC;

INSERT INTO tenants (id, slug, display_name, join_code, created_at) VALUES
  ('84777777-0000-0000-0000-000000000001','wv4a','WV4 Business A','SWIM-WV4A', app_now()),
  ('84777777-0000-0000-0000-000000000002','wv4b','WV4 Business B','SWIM-WV4B', app_now());

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','84100000-0000-0000-0000-0000000000a1',
   'authenticated','authenticated','wv4-admin-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"WV4 Admin A","role":"tenant_admin","tenant_id":"84777777-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','84100000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','wv4-coach-a@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"WV4 Coach A","role":"coach","tenant_id":"84777777-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','84100000-0000-0000-0000-0000000000b1',
   'authenticated','authenticated','wv4-admin-b@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"WV4 Admin B","role":"tenant_admin","tenant_id":"84777777-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','84100000-0000-0000-0000-0000000000c2',
   'authenticated','authenticated','wv4-coach-b@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"WV4 Coach B","role":"coach","tenant_id":"84777777-0000-0000-0000-000000000002"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','84100000-0000-0000-0000-000000000091',
   'authenticated','authenticated','wv4-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"WV4 Parent","role":"parent"}', app_now(), app_now(), '', '', '', '');

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE t.id IN ('84777777-0000-0000-0000-000000000001',
                '84777777-0000-0000-0000-000000000002')
   AND NOT EXISTS (
     SELECT 1 FROM class_categories c
      WHERE c.tenant_id = t.id AND lower(trim(c.name)) = 'default group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id)
SELECT
  v.id, v.tenant, (SELECT id FROM coaches WHERE profile_id = v.coach),
  v.title,
  (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
    )[EXTRACT(DOW FROM (SELECT d1 FROM f))::int + 1]::day_of_week,
  '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = v.tenant AND lower(trim(l.name)) = 'default location'), 30,
  (SELECT id FROM class_categories
    WHERE tenant_id = v.tenant AND lower(trim(name)) = 'default group')
FROM (VALUES
  ('84777777-1111-0000-0000-000000000001'::UUID,
   '84777777-0000-0000-0000-000000000001'::UUID,
   '84100000-0000-0000-0000-0000000000c1'::UUID, 'WV4 Class A'),
  ('84777777-1111-0000-0000-000000000002'::UUID,
   '84777777-0000-0000-0000-000000000002'::UUID,
   '84100000-0000-0000-0000-0000000000c2'::UUID, 'WV4 Class B')
) AS v(id, tenant, coach, title);

INSERT INTO students (id, full_name, tenant_id) VALUES
  ('84500000-0000-0000-0000-000000000001','WV4 Billed Child','84777777-0000-0000-0000-000000000001'),
  ('84500000-0000-0000-0000-000000000002','WV4 Backdated Child','84777777-0000-0000-0000-000000000001'),
  ('84500000-0000-0000-0000-000000000003','WV4 Trial Child','84777777-0000-0000-0000-000000000001'),
  ('84500000-0000-0000-0000-000000000004','WV4 Unsealed Child','84777777-0000-0000-0000-000000000002');

INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time)
SELECT v.id, v.class_id, v.d, '10:00', '11:00'
FROM f, (VALUES
  ('84400000-0000-0000-0000-00000000000a'::UUID,'84777777-1111-0000-0000-000000000001'::UUID,'d0'),
  ('84400000-0000-0000-0000-00000000000b'::UUID,'84777777-1111-0000-0000-000000000001'::UUID,'d1'),
  ('84400000-0000-0000-0000-00000000000c'::UUID,'84777777-1111-0000-0000-000000000001'::UUID,'d2'),
  ('84400000-0000-0000-0000-00000000000d'::UUID,'84777777-1111-0000-0000-000000000001'::UUID,'dN'),
  ('84400000-0000-0000-0000-00000000000e'::UUID,'84777777-1111-0000-0000-000000000002'::UUID,'d1')
) AS w(id, class_id, key)
CROSS JOIN LATERAL (
  SELECT w.id, w.class_id,
         CASE w.key WHEN 'd0' THEN f.d0 WHEN 'd1' THEN f.d1
                    WHEN 'd2' THEN f.d2 ELSE f.dN END AS d
) v;

INSERT INTO billing_periods (billing_month, tenant_id, invoices_issued)
SELECT f.m_seal, '84777777-0000-0000-0000-000000000001', 1 FROM f;

INSERT INTO invoices (id, parent_id, billing_month, gross_amount, credit_applied,
                      net_amount, status, tenant_id, reference_number, public_token)
SELECT '84600000-0000-0000-0000-000000000001',
       (SELECT id FROM parents WHERE profile_id = '84100000-0000-0000-0000-000000000091'),
       f.m_seal, 30, 0, 30, 'outstanding',
       '84777777-0000-0000-0000-000000000001', 'INV-8400-0001', 'wv4-test-token-0001'
FROM f;

INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id,
                           attendance_status, amount, class_title, session_date)
SELECT '84600000-0000-0000-0000-000000000001',
       '84500000-0000-0000-0000-000000000001',
       '84400000-0000-0000-0000-00000000000a', 'present', 30, 'WV4 Class A', f.d0
FROM f;

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('84400000-0000-0000-0000-00000000000a','84500000-0000-0000-0000-000000000001','present','84100000-0000-0000-0000-0000000000c1'),
  ('84400000-0000-0000-0000-00000000000b','84500000-0000-0000-0000-000000000001','present','84100000-0000-0000-0000-0000000000c1'),
  ('84400000-0000-0000-0000-00000000000a','84500000-0000-0000-0000-000000000002','absent','84100000-0000-0000-0000-0000000000c1'),
  ('84400000-0000-0000-0000-00000000000b','84500000-0000-0000-0000-000000000002','present','84100000-0000-0000-0000-0000000000c1'),
  ('84400000-0000-0000-0000-00000000000c','84500000-0000-0000-0000-000000000002','present','84100000-0000-0000-0000-0000000000c1'),
  ('84400000-0000-0000-0000-00000000000d','84500000-0000-0000-0000-000000000002','present','84100000-0000-0000-0000-0000000000c1'),
  ('84400000-0000-0000-0000-00000000000b','84500000-0000-0000-0000-000000000003','trial_paid','84100000-0000-0000-0000-0000000000c1'),
  ('84400000-0000-0000-0000-00000000000e','84500000-0000-0000-0000-000000000004','present','84100000-0000-0000-0000-0000000000c2');

SELECT ok(
  has_function_privilege('authenticated','public.unbilled_sealed_lessons(uuid)','EXECUTE'),
  'authenticated holds EXECUTE on unbilled_sealed_lessons');
SELECT ok(
  NOT has_function_privilege('anon','public.unbilled_sealed_lessons(uuid)','EXECUTE'),
  'anon holds no EXECUTE on unbilled_sealed_lessons');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"84100000-0000-0000-0000-0000000000c1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001') $$,
  'not authorised to read this business''s billing reports',
  'a coach cannot read the orphan-lesson report');

SET LOCAL "request.jwt.claims" TO '{"sub":"84100000-0000-0000-0000-0000000000b1","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001') $$,
  'not authorised to read this business''s billing reports',
  'another business''s admin cannot read tenant A''s report');

SET LOCAL "request.jwt.claims" TO '{"sub":"84100000-0000-0000-0000-0000000000a1","role":"authenticated"}';

SELECT is(
  (SELECT count(*) FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001'))::int,
  3, 'three students have orphan lessons — billed absent + unsealed rows never appear');

SELECT is(
  (SELECT lessons FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001')
    WHERE student_id = '84500000-0000-0000-0000-000000000002'),
  2::bigint, 's2: two orphan lessons — the absent d0 and the unsealed dN both excluded');

SELECT is(
  (SELECT earliest_session_date FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001')
    WHERE student_id = '84500000-0000-0000-0000-000000000002'),
  (SELECT d1 FROM f), 's2: earliest orphan is d1');

SELECT is(
  (SELECT latest_session_date FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001')
    WHERE student_id = '84500000-0000-0000-0000-000000000002'),
  (SELECT d2 FROM f), 's2: latest orphan is d2');

SELECT is(
  (SELECT lessons FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001')
    WHERE student_id = '84500000-0000-0000-0000-000000000001'),
  1::bigint,
  's1 (billed for d0): only the extra d1 lesson reports — invoice_items matches per (student, lesson), not per invoice');

SELECT is(
  (SELECT lessons FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001')
    WHERE student_id = '84500000-0000-0000-0000-000000000003'),
  1::bigint, 's3: trial_paid is billable and reports');

SELECT is(
  (SELECT DISTINCT billing_month FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001')),
  (SELECT m_seal FROM f), 'every line names the sealed month it sits in');

SET LOCAL "request.jwt.claims" TO '{"sub":"84100000-0000-0000-0000-0000000000b1","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000002'))::int,
  0, 'a business that has sealed nothing has no orphans — s4''s lesson holds its month open instead');

RESET ROLE;
INSERT INTO student_settlements (id, tenant_id, student_id, settled_through,
                                 kind, amount, recorded_by)
SELECT '84700000-0000-0000-0000-000000000001',
       '84777777-0000-0000-0000-000000000001',
       '84500000-0000-0000-0000-000000000002', f.d2, 'paid_outside', 60,
       '84100000-0000-0000-0000-0000000000a1'
FROM f;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"84100000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001')
    WHERE student_id = '84500000-0000-0000-0000-000000000002')::int,
  0, 'a settlement through d2 clears s2''s line entirely');
SELECT is(
  (SELECT count(*) FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001'))::int,
  2, 'the other students'' lines survive s2''s settlement');

RESET ROLE;
UPDATE student_settlements
   SET settled_through = (SELECT d1 FROM f)
 WHERE id = '84700000-0000-0000-0000-000000000001';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"84100000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT is(
  (SELECT lessons FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001')
    WHERE student_id = '84500000-0000-0000-0000-000000000002'),
  1::bigint, 'a settlement through d1 is PARTIAL: d2''s lesson still reports (effective-dating, §8.15 idiom)');
SELECT is(
  (SELECT earliest_session_date FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001')
    WHERE student_id = '84500000-0000-0000-0000-000000000002'),
  (SELECT d2 FROM f), 'the surviving orphan is d2, not d1');

RESET ROLE;
UPDATE student_settlements
   SET settled_through = (SELECT d2 FROM f),
       reversed_at = app_now(), reversed_by = '84100000-0000-0000-0000-0000000000a1'
 WHERE id = '84700000-0000-0000-0000-000000000001';

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"84100000-0000-0000-0000-0000000000a1","role":"authenticated"}';
SELECT is(
  (SELECT lessons FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001')
    WHERE student_id = '84500000-0000-0000-0000-000000000002'),
  2::bigint, 'a REVERSED settlement stops covering: both orphans return');
SELECT is(
  (SELECT count(*) FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001'))::int,
  3, 'the report is back to three lines after the reversal');

RESET ROLE;
CREATE FUNCTION pg_temp.settle(p_through date) RETURNS void LANGUAGE sql AS $$
  INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by)
  VALUES ('84777777-0000-0000-0000-000000000001','84500000-0000-0000-0000-000000000002', p_through, 'written_off', NULL, '84100000-0000-0000-0000-0000000000a1')
$$;
CREATE FUNCTION pg_temp.mark(p_session text, p_status attendance_status) RETURNS void LANGUAGE sql AS $$
  UPDATE attendance SET status = p_status
   WHERE student_id = '84500000-0000-0000-0000-000000000002' AND lesson_session_id = ('84400000-0000-0000-0000-0000000000' || p_session)::uuid
$$;
CREATE FUNCTION pg_temp.listed() RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(concat_ws(' ', billing_month, lessons, earliest_session_date, latest_session_date), ', ' ORDER BY billing_month), 'none')
    FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001') WHERE student_id = '84500000-0000-0000-0000-000000000002'
$$;
GRANT EXECUTE ON FUNCTION pg_temp.settle(date), pg_temp.listed() TO authenticated;
SET LOCAL ROLE authenticated;

SELECT pg_temp.settle('2026-08-15');
SELECT is(pg_temp.listed(), 'none', 'an admin settles both lessons');
RESET ROLE;
SELECT pg_temp.mark('0a', 'present');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.listed(), '2026-08 1 2026-08-01 2026-08-01', 'an EARLIER lesson marked Present after the settlement is listed for the admin to decide');
RESET ROLE;
SELECT pg_temp.mark('0b', 'absent');
SELECT pg_temp.mark('0b', 'present');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.listed(), '2026-08 1 2026-08-01 2026-08-01', 'a settled lesson marked again stays settled');
SELECT pg_temp.settle('2026-08-01');
SELECT is(pg_temp.listed(), 'none', 'settling the listed lesson clears it');

RESET ROLE;
INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time) VALUES
  ('84400000-0000-0000-0000-000000000010','84777777-1111-0000-0000-000000000001','2026-07-25','10:00','11:00'),
  ('84400000-0000-0000-0000-000000000011','84777777-1111-0000-0000-000000000001','2026-06-27','10:00','11:00');
INSERT INTO billing_periods (billing_month, tenant_id, invoices_issued) VALUES ('2026-07','84777777-0000-0000-0000-000000000001',0);
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('84400000-0000-0000-0000-000000000010','84500000-0000-0000-0000-000000000002','present','84100000-0000-0000-0000-0000000000c1'),
  ('84400000-0000-0000-0000-000000000011','84500000-0000-0000-0000-000000000002','present','84100000-0000-0000-0000-0000000000c1');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.listed(), '2026-07 1 2026-07-25 2026-07-25', 'a lesson added to an earlier billed month is listed too');
SELECT pg_temp.settle('2026-08-15');
SELECT is(pg_temp.listed(), '2026-07 1 2026-07-25 2026-07-25', 'settling August does not clear July''s line without a word');
RESET ROLE;
INSERT INTO billing_periods (billing_month, tenant_id, invoices_issued) VALUES ('2026-06','84777777-0000-0000-0000-000000000001',0);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.listed(), '2026-07 1 2026-07-25 2026-07-25', 'a lesson in a month still open when it was settled stays settled once that month is billed');
SELECT pg_temp.settle('2026-07-25');
SELECT is(pg_temp.listed(), 'none', 'and July is settled by its own line');
RESET ROLE;
SELECT pg_temp.mark('0c', 'absent');
UPDATE student_settlements SET reversed_at = app_now(), reversed_by = '84100000-0000-0000-0000-0000000000a1'
 WHERE student_id = '84500000-0000-0000-0000-000000000002' AND reversed_at IS NULL;
DELETE FROM attendance WHERE student_id = '84500000-0000-0000-0000-000000000002'
   AND lesson_session_id IN ('84400000-0000-0000-0000-000000000010','84400000-0000-0000-0000-000000000011');
SELECT pg_temp.mark('0b', 'absent');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.listed(), '2026-08 1 2026-08-01 2026-08-01', 'only 1 August is left to decide');
SELECT pg_temp.settle('2026-08-01');
RESET ROLE;
SELECT pg_temp.mark('0c', 'present');
SET LOCAL ROLE authenticated;
SELECT pg_temp.settle('2026-08-15');
UPDATE student_settlements SET reversed_at = app_now(), reversed_by = '84100000-0000-0000-0000-0000000000a1'
 WHERE student_id = '84500000-0000-0000-0000-000000000002' AND reversed_at IS NULL AND settled_through = '2026-08-01';
SELECT is(pg_temp.listed(), '2026-08 1 2026-08-01 2026-08-01', 'undoing the first of two settlements lists its lesson again, though the second reaches further');
UPDATE student_settlements SET settled_through = '2026-08-15', note = 'corrected'
 WHERE student_id = '84500000-0000-0000-0000-000000000002' AND reversed_at IS NULL;
SELECT is(pg_temp.listed(), '2026-08 1 2026-08-01 2026-08-01', 'correcting a settlement''s note does not take in a lesson nobody decided');
RESET ROLE;
DELETE FROM attendance WHERE student_id = '84500000-0000-0000-0000-000000000002' AND lesson_session_id = '84400000-0000-0000-0000-00000000000c';
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
  ('84400000-0000-0000-0000-00000000000c','84500000-0000-0000-0000-000000000002','present','84100000-0000-0000-0000-0000000000c1');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.listed(), '2026-08 1 2026-08-01 2026-08-01', 'a settled lesson whose mark was removed and saved again stays settled');
SELECT is((SELECT waiting_lessons FROM package_month_funding('84777777-0000-0000-0000-000000000001') WHERE billing_month = '2026-08'),
  (SELECT sum(lessons)::int FROM unbilled_sealed_lessons('84777777-0000-0000-0000-000000000001')), 'the month card counts the same lessons as the list');
UPDATE student_settlements SET settled_through = '2026-08-08'
 WHERE student_id = '84500000-0000-0000-0000-000000000002' AND reversed_at IS NULL;
SELECT is(pg_temp.listed(), '2026-08 2 2026-08-01 2026-08-15', 'moving a settlement to an earlier date lists what it no longer covers');
SELECT throws_ok('SELECT * FROM private.settlement_lessons', '42501', 'permission denied for schema private', 'nobody reads or changes which lessons a settlement covers');

SELECT * FROM finish();
ROLLBACK;
