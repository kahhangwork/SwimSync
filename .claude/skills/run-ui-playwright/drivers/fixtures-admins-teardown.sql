
BEGIN;

CREATE TEMP TABLE _admins_profiles ON COMMIT DROP AS
SELECT unnest(ARRAY[
  'ad100000-0000-0000-0000-00000000a001',
  'ad100000-0000-0000-0000-00000000a002',
  'ad100000-0000-0000-0000-00000000a003',
  'ad100000-0000-0000-0000-00000000a004',
  'ad100000-0000-0000-0000-00000000a005'
]::uuid[]) AS id
UNION
SELECT id FROM profiles WHERE email = 'driver-invited@swimsync.test';

DELETE FROM audit_log
 WHERE (entity_type = 'Profile' AND entity_id IN (SELECT id FROM _admins_profiles))
    OR actor_id IN (SELECT id FROM _admins_profiles);

DELETE FROM auth.users WHERE id IN (SELECT id FROM _admins_profiles);

COMMIT;

SELECT
  (SELECT count(*) FROM auth.users
    WHERE id::text LIKE 'ad100000-%')                              AS fixture_users,
  (SELECT count(*) FROM auth.users
    WHERE email = 'driver-invited@swimsync.test')                  AS driver_invited,
  (SELECT count(*) FROM coaches
    WHERE profile_id::text LIKE 'ad100000-%')                      AS fixture_coaches,
  (SELECT count(*) FROM audit_log
    WHERE entity_type = 'Profile'
      AND entity_id::text LIKE 'ad100000-%')                       AS profile_audit_rows,
  (SELECT count(*) FROM tenants
    WHERE id = '70000000-0000-0000-0000-000000000001'
      AND owner_profile_id IS NOT NULL)                            AS seed_owner_survives;
