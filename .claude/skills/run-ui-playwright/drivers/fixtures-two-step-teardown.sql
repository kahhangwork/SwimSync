\set ON_ERROR_STOP on
BEGIN;

DELETE FROM private.two_step_required;
DELETE FROM audit_log          WHERE tenant_id = 'd9200000-0000-0000-0000-000000000001' OR actor_id::text LIKE 'd9200000-%';
DELETE FROM students           WHERE tenant_id = 'd9200000-0000-0000-0000-000000000001';
DELETE FROM skill_grade_levels WHERE tenant_id = 'd9200000-0000-0000-0000-000000000001';
DELETE FROM staff_invitations  WHERE tenant_id = 'd9200000-0000-0000-0000-000000000001';
UPDATE tenants SET owner_profile_id = NULL WHERE id = 'd9200000-0000-0000-0000-000000000001';
CREATE TEMP TABLE two_step_people AS
  SELECT id FROM profiles WHERE id::text LIKE 'd9200000-%' OR tenant_id = 'd9200000-0000-0000-0000-000000000001';
DELETE FROM coaches    WHERE profile_id IN (SELECT id FROM two_step_people);
DELETE FROM profiles   WHERE id IN (SELECT id FROM two_step_people);
DELETE FROM auth.users WHERE id IN (SELECT id FROM two_step_people);
DELETE FROM tenants    WHERE id = 'd9200000-0000-0000-0000-000000000001';

COMMIT;

SELECT (SELECT count(*) FROM tenants            WHERE id::text LIKE 'd9200000-%') AS tenants,
       (SELECT count(*) FROM auth.users         WHERE email LIKE 'two-step-%@swimsync.test') AS users,
       (SELECT count(*) FROM private.two_step_required) AS switch_on;
