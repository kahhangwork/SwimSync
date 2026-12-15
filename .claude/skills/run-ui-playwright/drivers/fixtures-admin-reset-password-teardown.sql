
\set ON_ERROR_STOP on
BEGIN;

DELETE FROM audit_log          WHERE tenant_id = 'd6000000-0000-0000-0000-000000000001';
DELETE FROM skill_grade_levels WHERE tenant_id = 'd6000000-0000-0000-0000-000000000001';
UPDATE tenants SET owner_profile_id = NULL WHERE id = 'd6000000-0000-0000-0000-000000000001';
DELETE FROM coaches            WHERE profile_id::text LIKE 'd6000000-%';
DELETE FROM profiles           WHERE id::text LIKE 'd6000000-%';
DELETE FROM auth.users         WHERE id::text LIKE 'd6000000-%';
DELETE FROM tenants            WHERE id = 'd6000000-0000-0000-0000-000000000001';

COMMIT;

SELECT (SELECT count(*) FROM tenants    WHERE id::text LIKE 'd6000000-%') AS tenants,
       (SELECT count(*) FROM profiles   WHERE id::text LIKE 'd6000000-%') AS profiles,
       (SELECT count(*) FROM auth.users WHERE id::text LIKE 'd6000000-%') AS users;
