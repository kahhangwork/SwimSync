
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(3);

SELECT ok(
  pg_get_functiondef('public.book_makeup(uuid,date,uuid,uuid)'::regprocedure) LIKE '%FROM classes WHERE id%FOR UPDATE%',
  'book_makeup locks the class row before counting the expected set (§7.198)');

SELECT ok(
  pg_get_functiondef('public.book_trial(uuid,date,uuid)'::regprocedure) LIKE '%FROM classes WHERE id%FOR UPDATE%',
  'book_trial locks the class row before counting the expected set (§7.198)');

SELECT ok(
  pg_get_functiondef('public.enforce_class_capacity()'::regprocedure) LIKE '%FROM classes WHERE id%FOR UPDATE%',
  'the enrolment trigger locks the class row before counting the active roster (§7.198)');

SELECT * FROM finish();
ROLLBACK;
