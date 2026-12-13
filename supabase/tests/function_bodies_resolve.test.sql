BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(5);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');
CREATE EXTENSION IF NOT EXISTS plpgsql_check;

SELECT cmp_ok(
  (SELECT count(*)::int FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang AND l.lanname = 'plpgsql'
    WHERE p.pronamespace = 'public'::regnamespace),
  '>=', 150, 'the check sees the public plpgsql functions it guards');

SELECT is(
(WITH ctx AS (
    SELECT p.oid AS fn, 0::oid AS relid, NULL::text AS newt, NULL::text AS oldt
      FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang AND l.lanname = 'plpgsql'
     WHERE p.pronamespace = 'public'::regnamespace AND p.prorettype <> 'trigger'::regtype
    UNION ALL
    SELECT t.tgfoid, t.tgrelid, t.tgnewtable::text, t.tgoldtable::text
      FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
     WHERE p.pronamespace = 'public'::regnamespace AND NOT t.tgisinternal
  ), per AS (
    SELECT c.fn, r.n, r.msg
      FROM ctx c
      CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE level = 'error') AS n, min(message) FILTER (WHERE level = 'error') AS msg
          FROM plpgsql_check_function_tb(c.fn, relid => c.relid, newtable => c.newt, oldtable => c.oldt)) r
  )
  SELECT COALESCE(string_agg(fn::regprocedure::text || ': ' || msg, '; ' ORDER BY fn::regprocedure::text), '')
    FROM (SELECT fn, min(n) AS n, min(msg) AS msg FROM per GROUP BY fn) x
   WHERE n > 0),
  '',
  'every public plpgsql body resolves — Postgres tracks no body dependencies, so a DROP of a column, table or function a body reads succeeds and the body fails at runtime (§7.21, §7.145, §7.211)');

CREATE TEMP TABLE _sql_body_errors (fn text, msg text) ON COMMIT DROP;
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang AND l.lanname = 'sql'
            WHERE p.pronamespace = 'public'::regnamespace
              AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e') LOOP
    BEGIN
      EXECUTE pg_get_functiondef(f);
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO _sql_body_errors VALUES (f::text, SQLERRM);
    END;
  END LOOP;
END $$;

SELECT cmp_ok(
  (SELECT count(*)::int FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang AND l.lanname = 'sql'
    WHERE p.pronamespace = 'public'::regnamespace),
  '>=', 50, 'the check sees the public SQL-language functions it guards');

SELECT is(
  (SELECT COALESCE(string_agg(fn || ': ' || msg, '; ' ORDER BY fn), '') FROM _sql_body_errors),
  '',
  'every public SQL-language body still compiles against today''s schema — re-created from its own definition (§7.21, §7.145)');

SELECT * FROM finish();
ROLLBACK;
