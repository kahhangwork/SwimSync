BEGIN;

DELETE FROM audit_log WHERE actor_id IN
  (SELECT id FROM auth.users WHERE id = 'ac880000-0000-0000-0000-0000000000b1'
       OR email IN ('privacy-new@swimsync.test', 'privacy-old-site@swimsync.test', 'privacy-invited@swimsync.test'));
DELETE FROM parent_tenants WHERE parent_id IN
  (SELECT id FROM parents WHERE profile_id = 'ac880000-0000-0000-0000-0000000000b1');
DELETE FROM auth.users WHERE id = 'ac880000-0000-0000-0000-0000000000b1'
   OR email IN ('privacy-new@swimsync.test', 'privacy-old-site@swimsync.test', 'privacy-invited@swimsync.test');

COMMIT;
