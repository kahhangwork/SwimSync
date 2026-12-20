-- ============================================================
-- Local dev seed — runs automatically after `supabase db reset`.
-- Creates the accounts you cannot self-register in the app:
--   superadmin@swimsync.test / password123   (admin panel)
--   coach@swimsync.test      / password123   (coach app)
-- ...plus one class owned by the coach, ready for assignment.
--
-- Register a PARENT yourself in the mobile app to test onboarding, then join
-- the tenant with the join code printed at the end of this file.
-- The handle_new_user trigger creates the profiles + coaches rows.
--
-- MULTI-TENANT SHAPE: the coach is a PRIVATE COACH — a tenant of one, holding
-- both tenant_admin and coach roles (TENANCY_DESIGN.md §1). That mirrors what
-- the production backfill produces, so local testing exercises the real shape
-- rather than a simplified one. The superadmin is the PLATFORM admin: no
-- tenant, sees everything, for support.
-- ============================================================

-- ---- The tenant (one business) ----
INSERT INTO tenants (id, slug, display_name, join_code, paynow_qr_url)
VALUES (
  '70000000-0000-0000-0000-000000000001',
  'marcus-swim',
  'Coach Marcus Swim School',
  'SWIM-TEST',
  NULL
);

-- ---- Superadmin auth user ----
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  'a0000000-0000-0000-0000-000000000001',
  'authenticated', 'authenticated', 'superadmin@swimsync.test',
  crypt('password123', gen_salt('bf')),
  NOW(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Site Admin","role":"platform_admin"}',
  NOW(), NOW(), '', '', '', ''
);

-- ---- Coach auth user ----
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  'c0000000-0000-0000-0000-000000000001',
  'authenticated', 'authenticated', 'coach@swimsync.test',
  crypt('password123', gen_salt('bf')),
  NOW(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Coach Marcus","role":"tenant_admin","is_coach":true,"tenant_id":"70000000-0000-0000-0000-000000000001"}',
  NOW(), NOW(), '', '', '', ''
);

-- ---- The seed tenant's starting categories ----
-- Every business has these: provision_tenant() creates them for a new one
-- (20260725000500) and a migration backfilled every existing one
-- (20260725000400). classes.category_id is NOT NULL, so a tenant without them
-- cannot create a class at all.
INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('7c000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001', 'Default Private'),
  ('7c000000-0000-0000-0000-000000000002', '70000000-0000-0000-0000-000000000001', 'Default Group');

-- ---- The seed tenant's location ----
-- The free-text classes.location_name/location_address were promoted to the
-- per-tenant locations entity (20260824000100 expand / 20260824000200 contract);
-- classes.location_id is NOT NULL after the contract migration.
INSERT INTO locations (id, tenant_id, name, address) VALUES
  ('71000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001',
   'Buona Vista Swimming Complex', '76 Holland Dr, Singapore');

-- ---- A class owned by the coach (Saturday 10-11am) ----
-- tenant_id is filled by the class_tenant_fill trigger from the coach.
INSERT INTO classes (
  coach_id, title, day_of_week, start_time, end_time,
  location_id, price_per_lesson, category_id
)
SELECT co.id, 'Saturday Beginners', 'saturday', '10:00', '11:00',
       '71000000-0000-0000-0000-000000000001', 25.00,
       '7c000000-0000-0000-0000-000000000002'
FROM coaches co
WHERE co.profile_id = 'c0000000-0000-0000-0000-000000000001';

-- ---- The test-clock switch (Wave 7, 20261006000300_app_clock) ----
-- Lets a pgTAP file pin "now" with set_config('swimsync.now', …, true). LOCAL + CI ONLY: seed never runs on prod,
-- so prod's table stays empty and a pin there RAISEs (lock 1). `supabase migration up` does NOT run this file —
-- after a no-reset apply, insert the row by hand (§7.334).
INSERT INTO private.clock_override_enabled VALUES (true) ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION private.seed_legacy_phone(target regclass, row_id uuid, raw text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user <> 'postgres' OR NOT EXISTS (SELECT FROM private.clock_override_enabled) THEN
    RAISE EXCEPTION 'Local seed stack required';
  END IF;
  IF target='public.profiles'::regclass THEN
    ALTER TABLE public.profiles DISABLE TRIGGER require_profile_contact_number;
    UPDATE public.profiles SET phone=raw WHERE id=row_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing synthetic profile'; END IF;
    ALTER TABLE public.profiles ENABLE TRIGGER require_profile_contact_number;
  ELSIF target='public.students'::regclass THEN
    ALTER TABLE public.students DISABLE TRIGGER require_student_contact_number;
    UPDATE public.students SET provisional_contact_phone=raw WHERE id=row_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing synthetic student'; END IF;
    ALTER TABLE public.students ENABLE TRIGGER require_student_contact_number;
  ELSE
    RAISE EXCEPTION 'Unexpected fixture table';
  END IF;
END
$$;
REVOKE ALL ON FUNCTION private.seed_legacy_phone(regclass,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
