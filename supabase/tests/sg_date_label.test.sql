
BEGIN;
SELECT set_config('swimsync.now', '2026-09-01 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(10);
SELECT is(app_today(), '2026-09-01'::date, 'clock pinned');

SELECT is(sg_date_label('2026-09-06', 'DD Mon YYYY'), '06 Sept 2026', 'DD Mon YYYY → Sept');
SELECT is(sg_date_label('2026-09-06', 'FMDD Mon'),    '6 Sept',       'FMDD Mon → Sept');
SELECT is(sg_date_label('2026-09-06', 'Mon YYYY'),    'Sept 2026',    'Mon YYYY → Sept');
SELECT is(sg_date_label('2026-09-06', 'FMDD Month'),  '6 September',  'a Month token is not widened twice');
SELECT is(sg_date_label('2026-05-06', 'DD Mon YYYY'), '06 May 2026',  'every other month is plain to_char');
SELECT is(sg_date_label(NULL, 'DD Mon YYYY'),         NULL,           'NULL in, NULL out');

SELECT throws_ok(
  $$SELECT assert_markable_date('2026-09-15', gen_random_uuid())$$,
  'P0001',
  'That lesson (15 Sept 2026) has not happened yet — attendance cannot be marked ahead of time.',
  'assert_markable_date names the month the way the apps do');

SELECT is(
  (SELECT COALESCE(string_agg(DISTINCT p.proname, ', ' ORDER BY p.proname), '')
     FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.prosrc ~ $re$\mto_char\((?:[^()';]|'[^']*'|\([^()]*\))*'[^']*\mMon\M[^']*'\)$re$),
  '',
  'no public function formats a display date with to_char(…, ''Mon'') — use sg_date_label');

SELECT ok(
  has_function_privilege('authenticated', 'public.sg_date_label(date,text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.sg_date_label(date,text)', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'public.sg_date_label(date,text)', 'EXECUTE'),
  'sg_date_label: authenticated only');

SELECT * FROM finish();
ROLLBACK;
