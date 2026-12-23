
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code, paynow_uen)
VALUES ('a10c0000-0000-0000-0000-000000000001','admin-look','Look Swim','SWIM-LOOK','201900001A')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
VALUES
  ('00000000-0000-0000-0000-000000000000','a10c0000-0000-0000-0000-00000000a001',
   'authenticated','authenticated','look-owner@swimsync.test', crypt('password123', gen_salt('bf')), app_now(),
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Look Owner","role":"tenant_admin","is_coach":"true","tenant_id":"a10c0000-0000-0000-0000-000000000001"}',
   app_now(), app_now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000','a10c0000-0000-0000-0000-00000000b001',
   'authenticated','authenticated','look-parent@swimsync.test', crypt('password123', gen_salt('bf')), app_now(),
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Look Parent","role":"parent"}',
   app_now(), app_now(), '', '', '', '')
ON CONFLICT (id) DO NOTHING;

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT p.id, 'a10c0000-0000-0000-0000-000000000001' FROM parents p
 WHERE p.profile_id = 'a10c0000-0000-0000-0000-00000000b001'
ON CONFLICT DO NOTHING;

INSERT INTO locations (id, tenant_id, name)
VALUES ('a10c0000-0000-0000-0000-00000000c001','a10c0000-0000-0000-0000-000000000001','Look Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO class_categories (id, tenant_id, name, default_capacity)
VALUES ('a10c0000-0000-0000-0000-00000000d001','a10c0000-0000-0000-0000-000000000001','Look Group',4)
ON CONFLICT (id) DO NOTHING;

INSERT INTO trial_rates (tenant_id, category_id, rate, effective_from)
SELECT 'a10c0000-0000-0000-0000-000000000001','a10c0000-0000-0000-0000-00000000d001', 25.00, app_today() - 60
 WHERE NOT EXISTS (SELECT 1 FROM trial_rates WHERE category_id = 'a10c0000-0000-0000-0000-00000000d001');

INSERT INTO tenant_levels (id, tenant_id, label, sort_order)
VALUES ('a10c0000-0000-0000-0000-00000000e001','a10c0000-0000-0000-0000-000000000001','Look Level',1)
ON CONFLICT (id) DO NOTHING;
INSERT INTO tenant_level_skills (id, level_id, label, sort_order)
VALUES ('a10c0000-0000-0000-0000-00000000e101','a10c0000-0000-0000-0000-00000000e001','Look Skill',1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time,
                     location_id, price_per_lesson, category_id, colour)
SELECT v.id, co.id, v.title, lower(trim(to_char(app_today(), 'FMDay')))::day_of_week, v.t1::time, v.t2::time,
       'a10c0000-0000-0000-0000-00000000c001', 25.00, 'a10c0000-0000-0000-0000-00000000d001', v.colour
FROM coaches co,
     (VALUES
       ('a10c0000-0000-0000-0000-00000000f001'::uuid, 'Maple View Sun 1130am Private 1', '11:00', '11:30', 'lime'),
       ('a10c0000-0000-0000-0000-00000000f002'::uuid, 'Maple View Sun 1130am Private 2', '11:00', '11:30', 'blue'),
       ('a10c0000-0000-0000-0000-00000000f003'::uuid, 'Maple View Sun 1130am Private 3', '11:30', '12:00', 'rose')
     ) AS v(id, title, t1, t2, colour)
WHERE co.profile_id = 'a10c0000-0000-0000-0000-00000000a001'
ON CONFLICT (id) DO NOTHING;
UPDATE classes SET day_of_week = lower(trim(to_char(app_today(), 'FMDay')))::day_of_week
 WHERE id::text LIKE 'a10c0000-%' AND day_of_week <> lower(trim(to_char(app_today(), 'FMDay')))::day_of_week;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active)
VALUES ('a10c0000-0000-0000-0000-000000005001','Look Kid','a10c0000-0000-0000-0000-000000000001','assigned', TRUE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO student_class_enrolments (id, student_id, class_id, is_active, enrolled_at)
VALUES ('a10c0000-0000-0000-0000-000000005101','a10c0000-0000-0000-0000-000000005001',
        'a10c0000-0000-0000-0000-00000000f001', TRUE, app_now())
ON CONFLICT (id) DO NOTHING;

UPDATE tenants SET setup_not_used = '{}' WHERE id = 'a10c0000-0000-0000-0000-000000000001';

DO $$
BEGIN
  IF (SELECT count(*) FROM classes WHERE id::text LIKE 'a10c0000-%' AND length(title) = 31) <> 3 THEN
    RAISE EXCEPTION 'fixtures-admin-look: the class names are not 31 characters, so the cut-off check proves nothing';
  END IF;
  IF EXISTS (SELECT 1 FROM package_products WHERE tenant_id = 'a10c0000-0000-0000-0000-000000000001') THEN
    RAISE EXCEPTION 'fixtures-admin-look: a package is on sale, so the setup step is already done';
  END IF;
END $$;

COMMIT;
