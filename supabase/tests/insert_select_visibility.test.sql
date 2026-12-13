BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(6);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('1e000000-0000-0000-0000-000000000001', 'tap-insel', 'TAP Insert Select', 'SWIM-INSL');

CREATE OR REPLACE FUNCTION pg_temp.mkuser(p_id UUID, p_email TEXT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
    updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated',
    p_email, crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', p_meta,
    app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;

SELECT pg_temp.mkuser('1e000000-0000-0000-0000-0000000000a1', 'tap-insel-admin@test.local',
  '{"full_name":"IS Admin","role":"tenant_admin","tenant_id":"1e000000-0000-0000-0000-000000000001"}');
SELECT pg_temp.mkuser('1e000000-0000-0000-0000-0000000000c1', 'tap-insel-coach@test.local',
  '{"full_name":"IS Coach","role":"coach","tenant_id":"1e000000-0000-0000-0000-000000000001"}');
SELECT pg_temp.mkuser('1e000000-0000-0000-0000-0000000000b1', 'tap-insel-parent@test.local',
  '{"full_name":"IS Parent","role":"parent"}');

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('1e000000-0000-0000-0000-0000000000f1', '1e000000-0000-0000-0000-000000000001', 'IS Group');
INSERT INTO locations (id, tenant_id, name)
VALUES ('1e000000-0000-0000-0000-0000000000f2', '1e000000-0000-0000-0000-000000000001', 'IS Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT '1e000000-0000-0000-0000-0000000000f3', co.id, 'IS Class', 'saturday', '10:00', '11:00',
       '1e000000-0000-0000-0000-0000000000f2', 30.00, '1e000000-0000-0000-0000-0000000000f1'
  FROM coaches co WHERE co.profile_id = '1e000000-0000-0000-0000-0000000000c1';
INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id)
VALUES ('1e000000-0000-0000-0000-0000000000f4', 'IS Kid', 'assigned', TRUE, '1e000000-0000-0000-0000-000000000001');
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '1e000000-0000-0000-0000-0000000000f4' FROM parents p WHERE p.profile_id = '1e000000-0000-0000-0000-0000000000b1';
INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '1e000000-0000-0000-0000-000000000001' FROM parents p WHERE p.profile_id = '1e000000-0000-0000-0000-0000000000b1';
INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES ('1e000000-0000-0000-0000-0000000000f4', '1e000000-0000-0000-0000-0000000000f3', TRUE);
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_months)
VALUES ('1e000000-0000-0000-0000-0000000000f5', '1e000000-0000-0000-0000-000000000001', 'IS 10 Lessons',
        '1e000000-0000-0000-0000-0000000000f1', 10, 30.00, 12);

CREATE TEMP TABLE _returned (who TEXT, tbl TEXT, n INT) ON COMMIT DROP;
GRANT INSERT ON _returned TO authenticated;

SET LOCAL ROLE authenticated;

SELECT set_config('request.jwt.claims', '{"sub":"1e000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
SELECT lives_ok($$
WITH r AS (
  INSERT INTO parent_packages (parent_id, product_id)
  SELECT p.id, '1e000000-0000-0000-0000-0000000000f5' FROM parents p
   WHERE p.profile_id = '1e000000-0000-0000-0000-0000000000b1'
  RETURNING id)
INSERT INTO _returned SELECT 'parent', 'parent_packages', count(*) FROM r
$$, 'a parent''s package request is visible to its own SELECT policy — insertPackageRequest .insert().select() (§7.1)');

SELECT set_config('request.jwt.claims', '{"sub":"1e000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
SELECT lives_ok($$
WITH r AS (
  INSERT INTO parent_packages (parent_id, product_id, status)
  SELECT p.id, '1e000000-0000-0000-0000-0000000000f5', 'active' FROM parents p
   WHERE p.profile_id = '1e000000-0000-0000-0000-0000000000b1'
  RETURNING id)
INSERT INTO _returned SELECT 'admin', 'parent_packages', count(*) FROM r
$$, 'an admin''s package sale is visible to its own SELECT policy — insertPurchase .insert().select() (§7.1)');
SELECT lives_ok($$
WITH r AS (
  INSERT INTO lesson_sessions (class_id, session_date, status)
  VALUES ('1e000000-0000-0000-0000-0000000000f3', '2026-09-05', 'scheduled')
  RETURNING id)
INSERT INTO _returned SELECT 'admin', 'lesson_sessions', count(*) FROM r
$$, 'an admin''s new lesson is visible to its own SELECT policy — lessonDetail insertSession .insert().select() (§7.1)');

SELECT set_config('request.jwt.claims', '{"sub":"1e000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
SELECT lives_ok($$
WITH r AS (
  INSERT INTO lesson_sessions (class_id, session_date, status)
  VALUES ('1e000000-0000-0000-0000-0000000000f3', '2026-09-12', 'scheduled')
  RETURNING id)
INSERT INTO _returned SELECT 'coach', 'lesson_sessions', count(*) FROM r
$$, 'a coach''s new lesson is visible to its own SELECT policy — createSession .insert().select() (§7.1)');

RESET ROLE;

SELECT is((SELECT string_agg(who || ':' || tbl || ':' || n, ', ' ORDER BY who, tbl) FROM _returned),
  'admin:lesson_sessions:1, admin:parent_packages:1, coach:lesson_sessions:1, parent:parent_packages:1',
  'each insert returned its own row (§7.1)');

SELECT * FROM finish();
ROLLBACK;
