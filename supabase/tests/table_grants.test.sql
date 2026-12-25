
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(7);

SELECT is(
  (SELECT COALESCE(string_agg(relname || ':' || cmd, ', ' ORDER BY relname, cmd), '')
     FROM (
       SELECT c.relname, x.cmd
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE')) AS x(cmd)
        WHERE n.nspname = 'public' AND c.relkind = 'r'
          AND EXISTS (SELECT 1 FROM pg_policies p
                       WHERE p.schemaname = 'public' AND p.tablename = c.relname
                         AND (p.cmd = x.cmd OR p.cmd = 'ALL')
                         AND ('authenticated' = ANY(p.roles) OR 'public' = ANY(p.roles)))
          AND NOT has_table_privilege('authenticated', c.oid, x.cmd)
          AND NOT ((c.relname, x.cmd) IN (('classes', 'SELECT'), ('classes', 'UPDATE'), ('absence_decisions', 'SELECT')) AND has_any_column_privilege('authenticated', c.oid, x.cmd))
     ) q),
  '',
  'every command a policy permits is backed by a grant to authenticated');

SELECT is(
  (SELECT COALESCE(string_agg(relname || ':' || cmd, ', ' ORDER BY relname, cmd), '')
     FROM (
       SELECT c.relname, x.cmd
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),
                           ('TRUNCATE'),('REFERENCES'),('TRIGGER')) AS x(cmd)
        WHERE n.nspname = 'public' AND c.relkind = 'r'
          AND has_table_privilege('authenticated', c.oid, x.cmd)
          AND NOT EXISTS (SELECT 1 FROM pg_policies p
                           WHERE p.schemaname = 'public' AND p.tablename = c.relname
                             AND (p.cmd = x.cmd OR p.cmd = 'ALL')
                             AND ('authenticated' = ANY(p.roles) OR 'public' = ANY(p.roles)))
     ) q),
  '',
  'authenticated holds no table privilege that no policy could permit');

SELECT is(
  (SELECT COALESCE(string_agg(c.relname || ':' || x.cmd, ', ' ORDER BY c.relname, x.cmd), '')
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN (VALUES ('TRUNCATE'),('REFERENCES'),('TRIGGER')) AS x(cmd)
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND has_table_privilege('authenticated', c.oid, x.cmd)),
  '',
  'authenticated holds no TRUNCATE, REFERENCES or TRIGGER on any table');

SELECT is(
  (SELECT COALESCE(string_agg(c.relname || ':' || x.cmd, ', ' ORDER BY c.relname, x.cmd), '')
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),
                       ('TRUNCATE'),('REFERENCES'),('TRIGGER')) AS x(cmd)
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND has_table_privilege('anon', c.oid, x.cmd)),
  '',
  'anon holds no privilege on any table in public');

SELECT is(
  (SELECT COALESCE(string_agg(DISTINCT
            CASE WHEN d.defaclnamespace = 0 THEN 'global' ELSE 'public' END || ':' || d.defaclobjtype::text
            || '→' || CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END, ', '), '')
     FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE pg_get_userbyid(d.defaclrole) = 'postgres'
      AND d.defaclnamespace IN (0, 'public'::regnamespace)
      AND (a.grantee = 0 OR pg_get_userbyid(a.grantee) IN ('anon', 'authenticated'))),
  '',
  'no postgres-owned default privilege, in public or global, grants PUBLIC, anon or authenticated (§7.85, §7.89)');

SELECT ok(
  EXISTS (SELECT 1 FROM pg_default_acl d
           WHERE pg_get_userbyid(d.defaclrole) = 'postgres'
             AND d.defaclnamespace = 0
             AND d.defaclobjtype = 'f'),
  'postgres has a global function default ACL — without one a new function is EXECUTE TO PUBLIC (§7.85)');

SELECT is(
  (SELECT COALESCE(
     (SELECT string_agg(c.relname || '(' || c.relkind::text || ')', ', ' ORDER BY c.relname)
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind IN ('v','m','p','f')
         AND NOT EXISTS (SELECT 1 FROM pg_depend d
                          WHERE d.objid = c.oid AND d.deptype = 'e')), '')
   || COALESCE(
     (SELECT string_agg(' col:' || c.relname || '.' || a.attname, ', ')
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND a.attacl IS NOT NULL
         AND EXISTS (SELECT 1 FROM aclexplode(a.attacl) g
                      WHERE g.grantee IN (0, 'anon'::regrole) OR (g.grantee = 'authenticated'::regrole AND c.relname NOT IN ('classes', 'absence_decisions')))), '')),
  '',
  'no view, partition, foreign table or column-level grant escapes the invariant (for signed-in logins, classes: class_price_access.test.sql, absence_decisions: absence_charging.test.sql)');

SELECT * FROM finish();
ROLLBACK;
