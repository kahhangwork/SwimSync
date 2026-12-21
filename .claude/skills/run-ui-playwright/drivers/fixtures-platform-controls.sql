
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('d5000000-0000-0000-0000-000000000001','platform-ctl-a','PlatCtl Alpha Swim','SWIM-PCTA'),
  ('d5000000-0000-0000-0000-000000000002','platform-ctl-b','PlatCtl Bravo Swim','SWIM-PCTB')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', v.id::uuid, 'authenticated','authenticated',
       v.email, crypt('password123', gen_salt('bf')), now(),  -- clock-real: auth.users stamps are real time
       '{"provider":"email","providers":["email"]}', v.meta::jsonb, now(), now(), '','','',''  -- clock-real: auth.users stamps are real time
  FROM (VALUES
    ('d5000000-0000-0000-0000-0000000000a1','platform-ctl-a-owner@swimsync.test',
     '{"full_name":"PlatCtl Alpha Owner","role":"tenant_admin","is_coach":true,"tenant_id":"d5000000-0000-0000-0000-000000000001"}'),
    ('d5000000-0000-0000-0000-0000000000a2','platform-ctl-a-coadmin@swimsync.test',
     '{"full_name":"PlatCtl Alpha Coadmin","role":"tenant_admin","tenant_id":"d5000000-0000-0000-0000-000000000001"}'),
    ('d5000000-0000-0000-0000-0000000000a3','platform-ctl-a-staff@swimsync.test',
     '{"full_name":"PlatCtl Alpha Staff","role":"coach","tenant_id":"d5000000-0000-0000-0000-000000000001"}'),
    ('d5000000-0000-0000-0000-0000000000a4','platform-ctl-a-rated@swimsync.test',
     '{"full_name":"PlatCtl Alpha Rated","role":"coach","tenant_id":"d5000000-0000-0000-0000-000000000001"}'),
    ('d5000000-0000-0000-0000-0000000000b1','platform-ctl-b-lead@swimsync.test',
     '{"full_name":"PlatCtl Bravo Lead","role":"tenant_admin","is_coach":true,"tenant_id":"d5000000-0000-0000-0000-000000000002"}'),
    ('d5000000-0000-0000-0000-0000000000b2','platform-ctl-b-deputy@swimsync.test',
     '{"full_name":"PlatCtl Bravo Deputy","role":"tenant_admin","tenant_id":"d5000000-0000-0000-0000-000000000002"}'),
    ('d5000000-0000-0000-0000-0000000000f1','platform-ctl-stranded@swimsync.test',
     '{"full_name":"PlatCtl Stranded Parent"}'),
    ('d5000000-0000-0000-0000-0000000000f2','platform-ctl-credit-mum@swimsync.test',
     '{"full_name":"PlatCtl Credit Mum"}'),
    ('d5000000-0000-0000-0000-0000000000f3','platform-ctl-credit-dad@swimsync.test',
     '{"full_name":"PlatCtl Credit Dad"}'),
    ('d5000000-0000-0000-0000-0000000000f4','platform-ctl-twofam@swimsync.test',
     '{"full_name":"PlatCtl Twofam Parent"}')
  ) AS v(id, email, meta)
ON CONFLICT (id) DO NOTHING;

UPDATE tenants SET owner_profile_id = 'd5000000-0000-0000-0000-0000000000a1'
 WHERE id = 'd5000000-0000-0000-0000-000000000001'
   AND owner_profile_id IS DISTINCT FROM 'd5000000-0000-0000-0000-0000000000a1';
UPDATE profiles p SET admin_role_id = r.id
  FROM tenant_roles r
 WHERE p.tenant_id = 'd5000000-0000-0000-0000-000000000002'
   AND p.role = 'tenant_admin' AND p.admin_role_id IS NULL
   AND r.tenant_id = p.tenant_id AND r.standard_key = 'co_admin_as_before';
UPDATE tenants SET owner_profile_id = NULL
 WHERE id = 'd5000000-0000-0000-0000-000000000002' AND owner_profile_id IS NOT NULL;

INSERT INTO coach_rates (id, coach_id, amount, effective_from)
SELECT 'd5000000-0000-0000-0000-0000000007a4', co.id, 40.00, DATE '2026-01-01'
  FROM coaches co WHERE co.profile_id = 'd5000000-0000-0000-0000-0000000000a4'
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active)
VALUES
  ('d5000000-0000-0000-0000-0000000000e1','PlatCtl Creditkid','d5000000-0000-0000-0000-000000000001','unassigned',TRUE),
  ('d5000000-0000-0000-0000-0000000000e2','PlatCtl Checkkid','d5000000-0000-0000-0000-000000000001','unassigned',TRUE),
  ('d5000000-0000-0000-0000-0000000000e3','PlatCtl Kid Alpha','d5000000-0000-0000-0000-000000000001','unassigned',TRUE),
  ('d5000000-0000-0000-0000-0000000000e5','PlatCtl Kid Sibling','d5000000-0000-0000-0000-000000000001','unassigned',TRUE),
  ('d5000000-0000-0000-0000-0000000000e4','PlatCtl Kid Bravo','d5000000-0000-0000-0000-000000000002','unassigned',TRUE)
ON CONFLICT (id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id,
                               assignment_status = EXCLUDED.assignment_status,
                               is_active = EXCLUDED.is_active;

INSERT INTO locations (id, tenant_id, name) VALUES
  ('d5000000-0000-0000-0000-0000000010c1','d5000000-0000-0000-0000-000000000001','PlatCtl Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('d5000000-0000-0000-0000-00000000cc01','d5000000-0000-0000-0000-000000000001','PlatCtl Group')
ON CONFLICT (id) DO NOTHING;

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time,
                     end_time, location_id, price_per_lesson, category_id, is_active)
SELECT 'd5000000-0000-0000-0000-0000000000c1', co.tenant_id, co.id, 'PlatCtl Squad',
       'wednesday', '10:00', '11:00', 'd5000000-0000-0000-0000-0000000010c1', 40.00,
       'd5000000-0000-0000-0000-00000000cc01', TRUE
  FROM coaches co WHERE co.profile_id = 'd5000000-0000-0000-0000-0000000000a4'
ON CONFLICT (id) DO NOTHING;

INSERT INTO student_class_enrolments (student_id, class_id)
SELECT 'd5000000-0000-0000-0000-0000000000e2', 'd5000000-0000-0000-0000-0000000000c1'
 WHERE NOT EXISTS (SELECT 1 FROM student_class_enrolments
                    WHERE student_id = 'd5000000-0000-0000-0000-0000000000e2' AND is_active);

DELETE FROM parent_students ps USING parents p
 WHERE ps.parent_id=p.id AND ps.student_id='d5000000-0000-0000-0000-0000000000e1'
   AND p.profile_id='d5000000-0000-0000-0000-0000000000f3';

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, v.sid
  FROM (VALUES
    ('d5000000-0000-0000-0000-0000000000f2'::uuid,'d5000000-0000-0000-0000-0000000000e1'::uuid),
    ('d5000000-0000-0000-0000-0000000000f4'::uuid,'d5000000-0000-0000-0000-0000000000e3'::uuid),
    ('d5000000-0000-0000-0000-0000000000f4'::uuid,'d5000000-0000-0000-0000-0000000000e5'::uuid),
    ('d5000000-0000-0000-0000-0000000000f4'::uuid,'d5000000-0000-0000-0000-0000000000e4'::uuid)
  ) AS v(pid, sid)
  JOIN parents p ON p.profile_id = v.pid
 WHERE NOT EXISTS (SELECT 1 FROM parent_students ps
                    WHERE ps.parent_id = p.id AND ps.student_id = v.sid);

DELETE FROM parent_tenants pt USING parents p
 WHERE pt.parent_id = p.id
   AND p.profile_id IN ('d5000000-0000-0000-0000-0000000000f2','d5000000-0000-0000-0000-0000000000f3')
   AND pt.tenant_id = 'd5000000-0000-0000-0000-000000000002';

INSERT INTO parent_tenants (parent_id, tenant_id, is_active, inactivated_at)
SELECT p.id, v.tid, v.active, CASE WHEN v.active THEN NULL ELSE now() END  -- clock-real: inactivated_at is a real stamp (set_parent_tenant_active writes NOW())
  FROM (VALUES
    ('d5000000-0000-0000-0000-0000000000f2'::uuid,'d5000000-0000-0000-0000-000000000001'::uuid,TRUE),
    ('d5000000-0000-0000-0000-0000000000f3'::uuid,'d5000000-0000-0000-0000-000000000001'::uuid,TRUE),
    ('d5000000-0000-0000-0000-0000000000f4'::uuid,'d5000000-0000-0000-0000-000000000001'::uuid,TRUE),
    ('d5000000-0000-0000-0000-0000000000f4'::uuid,'d5000000-0000-0000-0000-000000000002'::uuid,FALSE)
  ) AS v(pid, tid, active)
  JOIN parents p ON p.profile_id = v.pid
ON CONFLICT (parent_id, tenant_id) DO NOTHING;

INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
SELECT p.id, 'd5000000-0000-0000-0000-000000000001', v.amt
  FROM (VALUES
    ('d5000000-0000-0000-0000-0000000000f2'::uuid, 100.00),
    ('d5000000-0000-0000-0000-0000000000f3'::uuid,  37.50),
    ('d5000000-0000-0000-0000-0000000000f4'::uuid,  50.00)
  ) AS v(pid, amt)
  JOIN parents p ON p.profile_id = v.pid
ON CONFLICT (parent_id, tenant_id) DO UPDATE SET credit_balance = EXCLUDED.credit_balance;

DELETE FROM audit_log
 WHERE entity_id::text LIKE 'd5000000-%'
    OR tenant_id IN ('d5000000-0000-0000-0000-000000000001','d5000000-0000-0000-0000-000000000002');

DO $$
DECLARE v_stranded int; v_bravo_admins int; v_credit numeric; v_alpha_owner uuid;
        v_bravo_owner uuid; v_twofam int; v_kid uuid;
BEGIN
  SELECT count(*) INTO v_stranded FROM parent_tenants pt JOIN parents p ON p.id = pt.parent_id
   WHERE p.profile_id = 'd5000000-0000-0000-0000-0000000000f1';
  SELECT count(*) INTO v_bravo_admins FROM profiles
   WHERE tenant_id = 'd5000000-0000-0000-0000-000000000002' AND role = 'tenant_admin';
  SELECT sum(b.credit_balance) INTO v_credit FROM parent_tenant_balances b
    JOIN parent_students ps ON ps.parent_id = b.parent_id
   WHERE ps.student_id = 'd5000000-0000-0000-0000-0000000000e1'
     AND b.tenant_id = 'd5000000-0000-0000-0000-000000000001';
  SELECT owner_profile_id INTO v_alpha_owner FROM tenants WHERE id = 'd5000000-0000-0000-0000-000000000001';
  SELECT owner_profile_id INTO v_bravo_owner FROM tenants WHERE id = 'd5000000-0000-0000-0000-000000000002';
  SELECT count(*) INTO v_twofam FROM parent_tenants pt JOIN parents p ON p.id = pt.parent_id
   WHERE p.profile_id = 'd5000000-0000-0000-0000-0000000000f4';
  SELECT tenant_id INTO v_kid FROM students WHERE id = 'd5000000-0000-0000-0000-0000000000e1';
  IF v_stranded <> 0 OR v_bravo_admins <> 2 OR v_credit IS DISTINCT FROM 100.00
     OR v_alpha_owner IS DISTINCT FROM 'd5000000-0000-0000-0000-0000000000a1'
     OR v_bravo_owner IS NOT NULL OR v_twofam <> 2
     OR v_kid IS DISTINCT FROM 'd5000000-0000-0000-0000-000000000001' THEN
    RAISE EXCEPTION 'fixture: stranded memberships % (want 0), Bravo admins % (2), credit % (100.00), '
                    'Alpha owner % (a1), Bravo owner % (NULL), Twofam memberships % (2), Creditkid at %',
      v_stranded, v_bravo_admins, v_credit, v_alpha_owner, v_bravo_owner, v_twofam, v_kid;
  END IF;
END $$;

COMMIT;
