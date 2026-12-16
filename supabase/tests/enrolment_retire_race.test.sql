
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(2);

SELECT ok(
  pg_get_functiondef('public.enforce_enrolment_schedule()'::regprocedure) LIKE '%FROM classes c%FOR UPDATE%',
  'enforce_enrolment_schedule locks the class row it reads (§7.201)');

SELECT ok(
  pg_get_functiondef('public.enforce_enrolment_schedule()'::regprocedure) LIKE '%WHERE c.id = NEW.class_id%FOR UPDATE%',
  'the lock is on the entered class NEW.class_id, so is_active is re-read under it (§7.201)');

SELECT * FROM finish();
ROLLBACK;
