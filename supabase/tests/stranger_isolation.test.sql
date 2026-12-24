
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(7);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('1b000000-0000-0000-0000-000000000001','stranger-school','Stranger Test School','SWIM-STRG');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','2b000000-0000-0000-0000-0000000000c1',
   'authenticated','authenticated','strg-admin@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Strg Admin","role":"tenant_admin","tenant_id":"1b000000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','2b000000-0000-0000-0000-0000000000c2',
   'authenticated','authenticated','strg-coach@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Strg Coach","role":"coach","tenant_id":"1b000000-0000-0000-0000-000000000001"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','2b000000-0000-0000-0000-0000000000d1',
   'authenticated','authenticated','strg-parent@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Real Parent","role":"parent"}', app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','2b000000-0000-0000-0000-0000000000e1',
   'authenticated','authenticated','strg-mallory@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
   '{"full_name":"Mallory Stranger","role":"parent"}', app_now(), app_now(), '', '', '', '');

INSERT INTO class_categories (id, tenant_id, name)
VALUES ('3b000000-0000-0000-0000-000000000001','1b000000-0000-0000-0000-000000000001','Default Group');

INSERT INTO tenant_levels (id, tenant_id, label, sort_order)
VALUES ('3b000000-0000-0000-0000-000000000002','1b000000-0000-0000-0000-000000000001','Level 1', 1);

INSERT INTO locations (tenant_id, name)
SELECT t.id, 'Default location' FROM tenants t
 WHERE NOT EXISTS (
   SELECT 1 FROM locations l
    WHERE l.tenant_id = t.id AND lower(trim(l.name)) = 'default location');

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id)
SELECT '3b000000-0000-0000-0000-000000000003', c.id, 'Stranger Class',
       lower(to_char('2026-09-15'::date,'FMday'))::day_of_week,
       '10:00','11:00',(SELECT l.id FROM locations l WHERE l.tenant_id = c.tenant_id AND lower(trim(l.name)) = 'default location'), 25, '3b000000-0000-0000-0000-000000000001'
  FROM coaches c WHERE c.profile_id = '2b000000-0000-0000-0000-0000000000c2';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id, level_id)
VALUES ('4b000000-0000-0000-0000-000000000001','Real Child','2017-03-03','assigned',
        '1b000000-0000-0000-0000-000000000001','3b000000-0000-0000-0000-000000000002');

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '4b000000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id = '2b000000-0000-0000-0000-0000000000d1';
INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, '1b000000-0000-0000-0000-000000000001'
  FROM parents p WHERE p.profile_id = '2b000000-0000-0000-0000-0000000000d1';

INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES ('4b000000-0000-0000-0000-000000000001','3b000000-0000-0000-0000-000000000003', TRUE);

INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time)
VALUES ('5b000000-0000-0000-0000-000000000001','3b000000-0000-0000-0000-000000000003',
        '2026-09-15'::date,'10:00','11:00');

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
VALUES ('5b000000-0000-0000-0000-000000000001','4b000000-0000-0000-0000-000000000001',
        'present','2b000000-0000-0000-0000-0000000000c2');

INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, net_amount)
SELECT '6b000000-0000-0000-0000-000000000001', p.id,'1b000000-0000-0000-0000-000000000001',
       to_char('2026-09-15'::date - INTERVAL '1 month','YYYY-MM'), 25, 25
  FROM parents p WHERE p.profile_id = '2b000000-0000-0000-0000-0000000000d1';

INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status,
                           amount, class_title, session_date)
VALUES ('6b000000-0000-0000-0000-000000000001','4b000000-0000-0000-0000-000000000001',
        '5b000000-0000-0000-0000-000000000001','present',25,'Stranger Class', '2026-09-15'::date);

CREATE FUNCTION public.__visible_counts() RETURNS TABLE(tbl text, n bigint)
LANGUAGE plpgsql SECURITY INVOKER AS $fn$
DECLARE r record; c bigint;
BEGIN
  FOR r IN SELECT cl.relname FROM pg_class cl
             JOIN pg_namespace ns ON ns.oid = cl.relnamespace
            WHERE ns.nspname = 'public' AND cl.relkind = 'r'
              AND cl.relname NOT LIKE '\_\_%'
            ORDER BY cl.relname
  LOOP
    IF has_any_column_privilege(format('public.%I', r.relname), 'SELECT') THEN
      EXECUTE format('SELECT count(*) FROM public.%I', r.relname) INTO c;
    ELSE
      c := 0;
    END IF;
    tbl := r.relname; n := c; RETURN NEXT;
  END LOOP;
END $fn$;

CREATE TABLE public.__probe_counts (persona text, tbl text, n bigint);
ALTER TABLE public.__probe_counts DISABLE ROW LEVEL SECURITY;

GRANT EXECUTE ON FUNCTION public.__visible_counts() TO authenticated;
GRANT INSERT   ON TABLE    public.__probe_counts     TO authenticated;

SET LOCAL ROLE authenticated;

SET LOCAL "request.jwt.claims" TO '{"sub":"2b000000-0000-0000-0000-0000000000d1","role":"authenticated"}';
INSERT INTO public.__probe_counts SELECT 'member', tbl, n FROM public.__visible_counts();

SET LOCAL "request.jwt.claims" TO '{"sub":"2b000000-0000-0000-0000-0000000000e1","role":"authenticated"}';
INSERT INTO public.__probe_counts SELECT 'stranger', tbl, n FROM public.__visible_counts();

RESET ROLE;

SELECT is(
  (SELECT string_agg(tbl, ', ' ORDER BY tbl) FROM public.__probe_counts
    WHERE persona = 'member' AND n > 0),
  'attendance, class_categories, classes, coaches, invoice_items, invoices, '
  'lesson_sessions, locations, parent_students, parent_tenants, parents, profiles, '
  'skill_grade_levels, student_class_enrolments, students, tenant_levels, tenants',
  'control: a real member of the business sees their own family across 17 tables');

SELECT is(
  (SELECT COALESCE(string_agg(tbl || ':' || n, ', ' ORDER BY tbl), '')
     FROM public.__probe_counts WHERE persona = 'stranger' AND n > 0),
  'parents:1, profiles:1',
  'a self-registered stranger sees only their own profile and parent row');

SELECT is(
  (SELECT count(DISTINCT tbl)::int FROM public.__probe_counts WHERE persona = 'stranger'),
  (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname NOT LIKE '\_\_%'),
  'the sweep covered every base table in public, not a subset');

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"2b000000-0000-0000-0000-0000000000e1","role":"authenticated"}';
SELECT is(
  (SELECT string_agg(full_name, ', ') FROM profiles),
  'Mallory Stranger',
  'the one profile a stranger can read is their own, not the family''s');
SELECT throws_ok(
  $$ INSERT INTO parent_tenants (parent_id, tenant_id)
     SELECT p.id, '1b000000-0000-0000-0000-000000000001' FROM parents p
      WHERE p.profile_id = '2b000000-0000-0000-0000-0000000000e1' $$,
  '42501', NULL,
  'a stranger cannot link themselves into a business without its join code (§7.86)');
SELECT throws_ok(
  $$ INSERT INTO parent_students (parent_id, student_id)
     SELECT p.id, '4b000000-0000-0000-0000-000000000001' FROM parents p
      WHERE p.profile_id = '2b000000-0000-0000-0000-0000000000e1' $$,
  '42501', NULL,
  'a stranger cannot link themselves onto another family''s child (§7.86)');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
