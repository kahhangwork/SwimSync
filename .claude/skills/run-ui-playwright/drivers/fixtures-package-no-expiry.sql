
\set ON_ERROR_STOP on
BEGIN;

DELETE FROM attendance            WHERE student_id::text LIKE 'e7d00000-%';
DELETE FROM package_extension_events WHERE parent_package_id::text LIKE 'e7d00000-%';
DELETE FROM package_applications  WHERE parent_package_id::text LIKE 'e7d00000-%';
DELETE FROM lesson_sessions       WHERE class_id::text LIKE 'e7d00000-%';
DELETE FROM student_class_enrolments WHERE student_id::text LIKE 'e7d00000-%';
DELETE FROM parent_packages       WHERE tenant_id::text LIKE 'e7d00000-%';
UPDATE tenants SET owner_profile_id = NULL WHERE id::text LIKE 'e7d00000-%';
DELETE FROM package_products      WHERE tenant_id::text LIKE 'e7d00000-%';
DELETE FROM parent_students       WHERE student_id::text LIKE 'e7d00000-%';
DELETE FROM students              WHERE id::text LIKE 'e7d00000-%';
DELETE FROM classes               WHERE tenant_id::text LIKE 'e7d00000-%';
DELETE FROM locations             WHERE tenant_id::text LIKE 'e7d00000-%';
DELETE FROM class_categories      WHERE tenant_id::text LIKE 'e7d00000-%';
DELETE FROM parent_tenant_balances WHERE tenant_id::text LIKE 'e7d00000-%';
DELETE FROM parent_tenants        WHERE tenant_id::text LIKE 'e7d00000-%';
DELETE FROM absence_charge_terms  WHERE tenant_id::text LIKE 'e7d00000-%';
DELETE FROM audit_log             WHERE tenant_id::text LIKE 'e7d00000-%' OR actor_id::text LIKE 'e7d00000-%';
DELETE FROM coaches               WHERE profile_id::text LIKE 'e7d00000-%';
DELETE FROM parents               WHERE profile_id::text LIKE 'e7d00000-%';
DELETE FROM profiles              WHERE id::text LIKE 'e7d00000-%';
DELETE FROM auth.users            WHERE id::text LIKE 'e7d00000-%';
DELETE FROM tenants               WHERE id::text LIKE 'e7d00000-%';

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('e7d00000-0000-0000-0000-000000000001', 'nxpk-swim', 'NXPK Swim', 'SWIM-NXPK');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', u.id::uuid, 'authenticated', 'authenticated', u.email,
       crypt('password123', gen_salt('bf')), app_now(),
       '{"provider":"email","providers":["email"]}', u.meta::jsonb, app_now(), app_now(), '', '', '', ''
  FROM (VALUES
    ('e7d00000-0000-0000-0000-0000000000a1', 'nxpk-owner@swimsync.test',
     '{"full_name":"NXPK Owner","role":"tenant_admin","is_coach":true,"tenant_id":"e7d00000-0000-0000-0000-000000000001"}'),
    ('e7d00000-0000-0000-0000-0000000000f1', 'nxpk-parent-nia@swimsync.test', '{"full_name":"NXPK Nia Parent","role":"parent"}'),
    ('e7d00000-0000-0000-0000-0000000000f2', 'nxpk-parent-oli@swimsync.test', '{"full_name":"NXPK Oli Parent","role":"parent"}'),
    ('e7d00000-0000-0000-0000-0000000000f3', 'nxpk-parent-pia@swimsync.test', '{"full_name":"NXPK Pia Parent","role":"parent"}'),
    ('e7d00000-0000-0000-0000-0000000000f4', 'nxpk-parent-quin@swimsync.test', '{"full_name":"NXPK Quin Parent","role":"parent"}')
  ) AS u(id, email, meta);

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT id, 'e7d00000-0000-0000-0000-000000000001' FROM parents WHERE profile_id::text LIKE 'e7d00000-%';
INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('e7d00000-0000-0000-0000-00000000c001', 'e7d00000-0000-0000-0000-000000000001', 'NXPK Group');
INSERT INTO locations (id, tenant_id, name) VALUES
  ('e7d00000-0000-0000-0000-0000000010c1', 'e7d00000-0000-0000-0000-000000000001', 'NXPK Pool');
INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT v.cid::uuid, 'e7d00000-0000-0000-0000-000000000001', id, v.title,
       ((ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])
         [EXTRACT(DOW FROM app_today() - 3)::int + 1])::day_of_week,
       v.starts::time, v.ends::time, 'e7d00000-0000-0000-0000-0000000010c1', 30.00, 'e7d00000-0000-0000-0000-00000000c001'
  FROM coaches, (VALUES ('e7d00000-0000-0000-0000-00000000c1a0', 'NXPK Class', '16:00', '16:45'),
                        ('e7d00000-0000-0000-0000-00000000c1b0', 'NXPK Other', '17:00', '17:45')) AS v(cid, title, starts, ends)
 WHERE profile_id = 'e7d00000-0000-0000-0000-0000000000a1';

INSERT INTO students (id, full_name, date_of_birth, assignment_status, is_active, tenant_id)
SELECT ('e7d00000-0000-0000-0000-0000000005' || k)::uuid, n, (app_now() - INTERVAL '8 years')::date, 'assigned', true,
       'e7d00000-0000-0000-0000-000000000001'
  FROM (VALUES ('a1', 'Nia Nxpk'), ('a2', 'Oli Nxpk'), ('a3', 'Pia Nxpk'), ('a4', 'Quin Nxpk')) AS s(k, n);
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, ('e7d00000-0000-0000-0000-0000000005a' || right(p.profile_id::text, 1))::uuid
  FROM parents p WHERE p.profile_id::text LIKE 'e7d00000-%';
INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT id, 'e7d00000-0000-0000-0000-00000000c1a0', (app_today() - 3)::timestamp AT TIME ZONE 'Asia/Singapore', true
  FROM students WHERE id::text LIKE 'e7d00000-%';

INSERT INTO lesson_sessions (class_id, session_date, status) VALUES
  ('e7d00000-0000-0000-0000-00000000c1a0', app_today() - 3, 'completed');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
SELECT id, 'e7d00000-0000-0000-0000-0000000005a1', 'present', 'e7d00000-0000-0000-0000-0000000000a1'
  FROM lesson_sessions WHERE class_id = 'e7d00000-0000-0000-0000-00000000c1a0';

INSERT INTO absence_charge_terms (tenant_id, enabled, notice_hours, changed_by) VALUES ('e7d00000-0000-0000-0000-000000000001', true, 4, 'e7d00000-0000-0000-0000-0000000000a1');
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_months, validity_weeks, no_expiry) VALUES
  ('e7d00000-0000-0000-0000-00000000d0a0', 'e7d00000-0000-0000-0000-000000000001', 'NXPK Open',
   'e7d00000-0000-0000-0000-00000000c001', 10, 30.00, 9, 37, true),
  ('e7d00000-0000-0000-0000-00000000d0b0', 'e7d00000-0000-0000-0000-000000000001', 'NXPK Dated',
   'e7d00000-0000-0000-0000-00000000c001', 10, 30.00, 3, 12, false),
  ('e7d00000-0000-0000-0000-00000000d0d0', 'e7d00000-0000-0000-0000-000000000001', 'NXPK Short',
   'e7d00000-0000-0000-0000-00000000c001', 1, 30.00, 1, 3, false);

INSERT INTO parent_packages (id, parent_id, product_id, status, start_date, confirmed_at)
SELECT x.id::uuid, p.id, x.product::uuid, 'active', app_today() - 14, (app_today() - 14)::timestamp AT TIME ZONE 'Asia/Singapore'
  FROM (VALUES
    ('e7d00000-0000-0000-0000-00000000e0a0', 'e7d00000-0000-0000-0000-00000000d0a0', 'e7d00000-0000-0000-0000-0000000000f1'),
    ('e7d00000-0000-0000-0000-00000000e0b0', 'e7d00000-0000-0000-0000-00000000d0b0', 'e7d00000-0000-0000-0000-0000000000f2'),
    ('e7d00000-0000-0000-0000-00000000e0d0', 'e7d00000-0000-0000-0000-00000000d0d0', 'e7d00000-0000-0000-0000-0000000000f3'),
    ('e7d00000-0000-0000-0000-00000000e0f0', 'e7d00000-0000-0000-0000-00000000d0d0', 'e7d00000-0000-0000-0000-0000000000f4'),
    ('e7d00000-0000-0000-0000-00000000e0e0', 'e7d00000-0000-0000-0000-00000000d0a0', 'e7d00000-0000-0000-0000-0000000000f3')
  ) AS x(id, product, par) JOIN parents p ON p.profile_id = x.par::uuid;
SELECT set_config('request.jwt.claims', '{"sub":"e7d00000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
SELECT extend_package('e7d00000-0000-0000-0000-00000000e0b0', 5, 'NXPK goodwill');
UPDATE parent_packages SET no_expiry = true WHERE id = 'e7d00000-0000-0000-0000-00000000e0b0';

INSERT INTO parent_packages (id, parent_id, product_id, status, start_date, offered_by, offered_at)
SELECT 'e7d00000-0000-0000-0000-00000000e0c0', id, 'e7d00000-0000-0000-0000-00000000d0a0', 'pending', app_today(),
       'e7d00000-0000-0000-0000-0000000000a1', app_now()
  FROM parents WHERE profile_id = 'e7d00000-0000-0000-0000-0000000000f3';

DO $$
DECLARE v TEXT;
BEGIN
  SELECT string_agg(concat_ws('/', right(id::text, 2), status, no_expiry, coalesce(expires_on::text, '-'), validity_weeks, manual_extension_days,
                              public_token IS NOT NULL), ' ' ORDER BY id)
    INTO v FROM parent_packages WHERE id::text LIKE 'e7d00000-%';
  IF v IS DISTINCT FROM ('a0/active/t/-/37/0/t b0/active/t/-/12/5/t c0/pending/t/-/37/0/t d0/active/f/' || (app_today() + 7) || '/3/0/t e0/active/t/-/37/0/t f0/active/f/' || (app_today() + 7) || '/3/0/t') THEN
    RAISE EXCEPTION 'nxpk fixture: unexpected starting state %', v;
  END IF;
END $$;

COMMIT;
