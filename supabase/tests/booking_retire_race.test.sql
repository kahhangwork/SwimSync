
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(8);

SELECT ok(
  pg_get_functiondef('public.book_makeup(uuid,date,uuid,uuid)'::regprocedure) LIKE '%FROM classes WHERE id%FOR UPDATE%',
  'book_makeup holds a FOR UPDATE class-row lock (§7.198)');

SELECT ok(
  pg_get_functiondef('public.book_trial(uuid,date,uuid)'::regprocedure) LIKE '%FROM classes WHERE id%FOR UPDATE%',
  'book_trial holds a FOR UPDATE class-row lock (§7.198)');

SELECT ok(
  pg_get_functiondef('public.book_makeup(uuid,date,uuid,uuid)'::regprocedure) LIKE '%WHERE id = p_class_id AND is_active%',
  'book_makeup re-reads is_active after locking — a class retired in the gap is refused (§7.200)');

SELECT ok(
  pg_get_functiondef('public.book_trial(uuid,date,uuid)'::regprocedure) LIKE '%WHERE id = p_class_id AND is_active%',
  'book_trial re-reads is_active after locking — a class retired in the gap is refused (§7.200)');

SELECT ok(
  strpos(pg_get_functiondef('public.book_makeup(uuid,date,uuid,uuid)'::regprocedure), 'FROM classes WHERE id = p_class_id FOR UPDATE')
    < strpos(pg_get_functiondef('public.book_makeup(uuid,date,uuid,uuid)'::regprocedure), 'class_effective_capacity(p_class_id)'),
  'book_makeup locks BEFORE reading capacity — the lock is unconditional, not gated by v_cap (§7.200)');

SELECT ok(
  strpos(pg_get_functiondef('public.book_trial(uuid,date,uuid)'::regprocedure), 'FROM classes WHERE id = p_class_id FOR UPDATE')
    < strpos(pg_get_functiondef('public.book_trial(uuid,date,uuid)'::regprocedure), 'class_effective_capacity(p_class_id)'),
  'book_trial locks BEFORE reading capacity — the lock is unconditional, not gated by v_cap (§7.200)');

SELECT ok(
  strpos(pg_get_functiondef('public.book_makeup(uuid,date,uuid,uuid)'::regprocedure), 'FROM classes WHERE id = p_class_id FOR UPDATE')
    < strpos(pg_get_functiondef('public.book_makeup(uuid,date,uuid,uuid)'::regprocedure), 'WHERE id = p_class_id AND is_active')
  AND strpos(pg_get_functiondef('public.book_makeup(uuid,date,uuid,uuid)'::regprocedure), 'WHERE id = p_class_id AND is_active')
    < strpos(pg_get_functiondef('public.book_makeup(uuid,date,uuid,uuid)'::regprocedure), 'INSERT INTO makeup_bookings'),
  'book_makeup: lock -> is_active re-check -> INSERT, in that order (§7.200)');

SELECT ok(
  strpos(pg_get_functiondef('public.book_trial(uuid,date,uuid)'::regprocedure), 'FROM classes WHERE id = p_class_id FOR UPDATE')
    < strpos(pg_get_functiondef('public.book_trial(uuid,date,uuid)'::regprocedure), 'WHERE id = p_class_id AND is_active')
  AND strpos(pg_get_functiondef('public.book_trial(uuid,date,uuid)'::regprocedure), 'WHERE id = p_class_id AND is_active')
    < strpos(pg_get_functiondef('public.book_trial(uuid,date,uuid)'::regprocedure), 'INSERT INTO trial_bookings'),
  'book_trial: lock -> is_active re-check -> INSERT, in that order (§7.200)');

SELECT * FROM finish();
ROLLBACK;
