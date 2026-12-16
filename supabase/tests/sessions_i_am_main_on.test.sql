

BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(10);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code, rain_pays_coach)
VALUES ('98888888-0000-0000-0000-000000000001','guard','Guard Swim','SWIM-GRD1', FALSE),
       ('98888888-0000-0000-0000-000000000002','guardx','Other Swim','SWIM-GRD2', FALSE);

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','72000000-0000-0000-0000-000000000001','authenticated','authenticated','g-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"G Admin","role":"tenant_admin","tenant_id":"98888888-0000-0000-0000-000000000001"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','72000000-0000-0000-0000-000000000002','authenticated','authenticated','g-coachA@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"Guard A","role":"coach","tenant_id":"98888888-0000-0000-0000-000000000001"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','72000000-0000-0000-0000-000000000003','authenticated','authenticated','g-coachB@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"Guard B","role":"coach","tenant_id":"98888888-0000-0000-0000-000000000001"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','72000000-0000-0000-0000-000000000004','authenticated','authenticated','g-coachC@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"Guard C","role":"coach","tenant_id":"98888888-0000-0000-0000-000000000001"}', app_now(), app_now(), '','','',''),
  ('00000000-0000-0000-0000-000000000000','72000000-0000-0000-0000-000000000005','authenticated','authenticated','g-coachX@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}','{"full_name":"Guard X","role":"coach","tenant_id":"98888888-0000-0000-0000-000000000002"}', app_now(), app_now(), '','','','');

INSERT INTO class_categories (tenant_id, name)
SELECT t.id, 'Default Group' FROM tenants t
 WHERE t.id IN ('98888888-0000-0000-0000-000000000001','98888888-0000-0000-0000-000000000002')
   AND NOT EXISTS (SELECT 1 FROM class_categories c
                    WHERE c.tenant_id = t.id AND lower(trim(c.name)) = 'default group');

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '68000000-0000-0000-0000-000000000001', c.id, 'Guard Lane', 'saturday','10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 40,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = '72000000-0000-0000-0000-000000000002';

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '68000000-0000-0000-0000-000000000009', c.id, 'Foreign Lane', 'saturday','10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 40,
       (SELECT cc.id FROM class_categories cc
         WHERE cc.tenant_id = c.tenant_id AND lower(trim(cc.name)) = 'default group')
  FROM coaches c WHERE c.profile_id = '72000000-0000-0000-0000-000000000005';

INSERT INTO students (id, full_name, assignment_status, tenant_id)
VALUES ('57000000-0000-0000-0000-000000000001','Guard Kid','assigned','98888888-0000-0000-0000-000000000001');
INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES ('57000000-0000-0000-0000-000000000001','68000000-0000-0000-0000-000000000001', TRUE);

INSERT INTO lesson_sessions (id, class_id, session_date)
VALUES ('46000000-0000-0000-0000-000000000001','68000000-0000-0000-0000-000000000001','2026-08-08');
INSERT INTO lesson_sessions (id, class_id, session_date)
VALUES ('46000000-0000-0000-0000-000000000002','68000000-0000-0000-0000-000000000001','2026-08-15');
INSERT INTO lesson_sessions (id, class_id, session_date)
VALUES ('46000000-0000-0000-0000-000000000009','68000000-0000-0000-0000-000000000009','2026-08-08');


SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"72000000-0000-0000-0000-000000000001","role":"authenticated"}';
SELECT set_session_main_coach('46000000-0000-0000-0000-000000000001',
  (SELECT id FROM coaches WHERE profile_id='72000000-0000-0000-0000-000000000003'));


SET LOCAL "request.jwt.claims" TO '{"sub":"72000000-0000-0000-0000-000000000002","role":"authenticated"}';

SELECT is(
  (SELECT count(*)::INT FROM sessions_i_am_main_on(ARRAY[
     '46000000-0000-0000-0000-000000000001',
     '46000000-0000-0000-0000-000000000002']::uuid[])
    WHERE sessions_i_am_main_on = '46000000-0000-0000-0000-000000000002'),
  1,
  'the replaced coach IS still main on the lesson nobody covered — by the absence rule, with no roster row');

SELECT is(
  (SELECT count(*)::INT FROM session_coaches
    WHERE lesson_session_id='46000000-0000-0000-0000-000000000002'),
  0,
  'and that answer really is the ABSENCE rule — S2 has no session_coaches row of any kind');

SELECT is(
  (SELECT count(*)::INT FROM sessions_i_am_main_on(ARRAY[
     '46000000-0000-0000-0000-000000000001',
     '46000000-0000-0000-0000-000000000002']::uuid[])
    WHERE sessions_i_am_main_on = '46000000-0000-0000-0000-000000000001'),
  0,
  '§7.134 — and the lesson another coach covers is EXCLUDED, which is the whole reason the probe exists');

SELECT is(
  (SELECT count(*)::INT FROM sessions_i_am_main_on(ARRAY[]::uuid[])),
  0,
  'an EMPTY array returns zero rows rather than erroring — the client stops calling, it does not stop working');

SELECT is(
  (SELECT count(*)::INT FROM sessions_i_am_main_on(ARRAY[
     '46000000-0000-0000-0000-000000000009']::uuid[])),
  0,
  'a FOREIGN tenant''s session is not returned — SECURITY DEFINER does not leak across the boundary');

SELECT set_eq(
  $$ SELECT s FROM sessions_i_am_main_on(ARRAY[
       NULL,
       '46000000-0000-0000-0000-000000000009',
       '46000000-0000-0000-0000-000000000002',
       '46000000-0000-0000-0000-0000000000ff']::uuid[]) s $$,
  ARRAY['46000000-0000-0000-0000-000000000002']::uuid[],
  'a NULL, a foreign tenant''s id and an id that does not exist are ALL absent from the answer — never a NULL the client would subtract');

SELECT is(
  (SELECT count(*)::INT FROM sessions_i_am_main_on(ARRAY[
     '46000000-0000-0000-0000-000000000001',
     '46000000-0000-0000-0000-000000000002']::uuid[]) s
    WHERE s NOT IN ('46000000-0000-0000-0000-000000000001',
                    '46000000-0000-0000-0000-000000000002')),
  0,
  'NEVER returns an id that was not asked about — the client treats an unasked id as proof the whole answer is untrustworthy');

SELECT is(
  (SELECT count(*)::INT FROM sessions_i_am_main_on(ARRAY[
     '46000000-0000-0000-0000-000000000002',
     '46000000-0000-0000-0000-000000000002']::uuid[])),
  1,
  'a DUPLICATED id comes back at most once — the server must not be the thing that makes the counts disagree');

SELECT is(
  (SELECT count(*)::INT FROM unnest(ARRAY[
     '46000000-0000-0000-0000-000000000001',
     '46000000-0000-0000-0000-000000000002',
     '46000000-0000-0000-0000-000000000009']::uuid[]) AS a(id)
    WHERE coach_is_main_on_session(a.id)
       <> (a.id IN (SELECT s FROM sessions_i_am_main_on(ARRAY[
             '46000000-0000-0000-0000-000000000001',
             '46000000-0000-0000-0000-000000000002',
             '46000000-0000-0000-0000-000000000009']::uuid[]) s))),
  0,
  'the batch and the single-session gate AGREE on every id — one rule, two call shapes, never two rules');

SELECT * FROM finish();
ROLLBACK;
