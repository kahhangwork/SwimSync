BEGIN;
SELECT set_config('swimsync.now', '2026-11-11 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(14);
SELECT is(app_today(), '2026-11-11'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code, created_at) VALUES
  ('6d000000-0000-0000-0000-0000000000a0','nb-a','NB A','SWIM-NBAA', app_now() - INTERVAL '200 days'),
  ('6d000000-0000-0000-0000-0000000000b0','nb-b','NB B','SWIM-NBBB', app_now() - INTERVAL '200 days');

CREATE OR REPLACE FUNCTION pg_temp.mkuser(p_id UUID, p_email TEXT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
    updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated',
    p_email, crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', p_meta,
    app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;

SELECT pg_temp.mkuser('6d100000-0000-0000-0000-0000000000a1','nb-owner@test.local',
  '{"full_name":"NB Owner","role":"tenant_admin","tenant_id":"6d000000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser('6d100000-0000-0000-0000-0000000000c1','nb-coach@test.local',
  '{"full_name":"NB Coach","role":"coach","tenant_id":"6d000000-0000-0000-0000-0000000000a0"}');
UPDATE tenants SET owner_profile_id = '6d100000-0000-0000-0000-0000000000a1' WHERE id = '6d000000-0000-0000-0000-0000000000a0';

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('6d400000-0000-0000-0000-000000000001','6d000000-0000-0000-0000-0000000000a0','NB Group');
INSERT INTO locations (id, tenant_id, name) VALUES
  ('6d800000-0000-0000-0000-000000000001','6d000000-0000-0000-0000-0000000000a0','NB Pool');
INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '6d500000-0000-0000-0000-000000000001','6d000000-0000-0000-0000-0000000000a0', c.id, 'NB Dolphins',
       'saturday', '09:00', '10:00', '6d800000-0000-0000-0000-000000000001', 30.00, '6d400000-0000-0000-0000-000000000001'
  FROM coaches c WHERE c.profile_id = '6d100000-0000-0000-0000-0000000000c1';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, is_active, tenant_id) VALUES
  ('6d300000-0000-0000-0000-000000000001','NB Active',    NULL,         'assigned',   TRUE,  '6d000000-0000-0000-0000-0000000000a0'),
  ('6d300000-0000-0000-0000-000000000002','NB Gone',      NULL,         'unassigned', FALSE, '6d000000-0000-0000-0000-0000000000a0'),
  ('6d300000-0000-0000-0000-000000000003','NB Both',      NULL,         'unassigned', FALSE, '6d000000-0000-0000-0000-0000000000a0'),
  ('6d300000-0000-0000-0000-000000000004','NB Both',      NULL,         'assigned',   TRUE,  '6d000000-0000-0000-0000-0000000000a0'),
  ('6d300000-0000-0000-0000-000000000005','NB Dated',     '2019-03-04', 'assigned',   TRUE,  '6d000000-0000-0000-0000-0000000000a0'),
  ('6d300000-0000-0000-0000-000000000006','NB Elsewhere', NULL,         'assigned',   TRUE,  '6d000000-0000-0000-0000-0000000000b0');

CREATE OR REPLACE FUNCTION pg_temp.add(p_name TEXT, p_dob DATE, p_kind TEXT) RETURNS UUID AS $$
  SELECT add_unclaimed_student(
    p_class_id => '6d500000-0000-0000-0000-000000000001', p_full_name => p_name,
    p_kind => p_kind::unclaimed_student_kind, p_date_of_birth => p_dob, p_gender => 'female',
    p_session_date => CASE WHEN p_kind = 'trial' THEN '2026-11-14'::date END) $$ LANGUAGE sql;
GRANT EXECUTE ON FUNCTION pg_temp.add(TEXT, DATE, TEXT) TO authenticated;

SELECT set_config('request.jwt.claims', '{"sub":"6d100000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_like($$ SELECT pg_temp.add('NB Active', NULL, 'ongoing') $$,
  '%already registered with this business. If this is the same child, find them on the Students page%',
  '2: no birthday, same name as an ACTIVE child with none → refused');
SELECT throws_ok($$ SELECT pg_temp.add('NB Active', NULL, 'ongoing') $$, '23505',
  'A child called NB Active with no date of birth is already registered with this business. If this is the same child, find them on the Students page instead of adding them again. If it is a different child, add a date of birth to one of them.',
  '3: …as a unique_violation, like the dated refusal');
SELECT throws_like($$ SELECT pg_temp.add('  nb ACTIVE ', NULL, 'ongoing') $$,
  '%already registered with this business. If%', '4: …whatever the case and outer spaces');
SELECT throws_like($$ SELECT pg_temp.add('NB Active', NULL, 'trial') $$,
  '%already registered with this business. If%', '5: …and when booking a trial');
SELECT throws_like($$ SELECT pg_temp.add('NB Gone', NULL, 'ongoing') $$,
  '%but is inactive.%press Set active%', '6: the same name on an INACTIVE child → refused, and says how to restore');
SELECT throws_like($$ SELECT pg_temp.add('NB Both', NULL, 'ongoing') $$,
  '%already registered with this business. If%', '7: one active and one inactive match → points at the active child');

SELECT lives_ok($$ SELECT pg_temp.add('NB Active', '2020-05-06', 'ongoing') $$,
  '8: the same name WITH a birthday is a different child → added');
SELECT lives_ok($$ SELECT pg_temp.add('NB Dated', NULL, 'ongoing') $$,
  '9: no birthday, but the namesake has one → added');
SELECT lives_ok($$ SELECT pg_temp.add('NB Elsewhere', NULL, 'ongoing') $$,
  '10: a namesake in ANOTHER business neither blocks nor shows');
SELECT throws_like($$ SELECT pg_temp.add('NB Elsewhere', NULL, 'ongoing') $$,
  '%already registered with this business. If%', '11: adding that child a second time → refused');
SELECT throws_like($$ SELECT pg_temp.add('NB Dated', '2019-03-04', 'ongoing') $$,
  '%with that date of birth is already registered%', '12: the dated refusal still comes from the unique index');

SELECT lives_ok($$ SELECT set_students_active(ARRAY['6d300000-0000-0000-0000-000000000002'::uuid], TRUE) $$,
  '13: the admin can do what refusal 6 tells them to');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM students WHERE tenant_id = '6d000000-0000-0000-0000-0000000000a0'
            AND lower(btrim(full_name)) = 'nb gone' AND is_active), 1, '14: one record of that child, active again');

SELECT * FROM finish();
ROLLBACK;
