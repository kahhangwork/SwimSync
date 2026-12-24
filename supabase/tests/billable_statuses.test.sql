BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(3);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE TEMP TABLE billable_lists ON COMMIT DROP AS
SELECT p.proname::text AS fn,
       regexp_replace(m[1], '\s', '', 'g') AS list
FROM pg_proc p,
     LATERAL regexp_matches(pg_get_functiondef(p.oid), '\(([^()]*''trial_paid''[^()]*)\)', 'g') m
WHERE p.pronamespace = 'public'::regnamespace
  AND p.prokind = 'f'
  AND m[1] NOT LIKE '%''holiday''%';

SELECT cmp_ok((SELECT count(*)::int FROM billable_lists), '>=', 6,
  'the check sees the billable status lists it guards');

SELECT is(
  (SELECT string_agg(fn || ': (' || list || ')', '; ' ORDER BY fn) FROM billable_lists
    WHERE list <> '''present'',''trial_paid'''
      AND NOT (fn IN ('session_pays_coach', 'my_presence_questions') AND list = '''present'',''trial_paid'',''trial_free''')),
  NULL,
  'one billable set: every SQL copy is (present, trial_paid) — absent, trial_free and the cancellations are never billed; only session_pays_coach and my_presence_questions add trial_free (a coach is paid for a free trial) (§7.5)');

SELECT * FROM finish();
ROLLBACK;
