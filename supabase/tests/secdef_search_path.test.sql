-- clock-free: reads only the catalog
BEGIN;
SELECT plan(1);

SELECT is(
  (SELECT COALESCE(string_agg(p.oid::regprocedure::text, ', ' ORDER BY p.oid::regprocedure::text), '')
     FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND NOT EXISTS (SELECT 1 FROM unnest(COALESCE(p.proconfig, '{}')) c WHERE c LIKE 'search_path=%')),
  '',
  'every SECURITY DEFINER function in public pins search_path (ALTER FUNCTION … SET search_path = public)');

SELECT * FROM finish();
ROLLBACK;
