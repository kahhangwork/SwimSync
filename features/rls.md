# Row-level security and grants

## What it is

Every table in `public` has RLS on; `authenticated` holds a table privilege only where a policy could permit it, and
a new function is callable by nobody until its own migration grants it (§7.87). Admin areas: `docs/ARCHITECTURE.md`
§6ab.

## How to reach it

- Live policies: `SELECT tablename, policyname, cmd, qual, with_check FROM pg_policies WHERE schemaname = 'public';`
- Live function body: `SELECT pg_get_functiondef('public.<fn>'::regproc);` — never a migration file (§7.40).
- Prod grants: `scripts/prod-query-ro.sh "<one statement>"`; the remote grant dump in `docs/DEPLOYMENT.md` §11.7.

## How to drive it

- Catalog checks: `supabase/tests/table_grants.test.sql`, `function_grants.test.sql`, `recurring_gotchas.test.sql`,
  `insert_select_visibility.test.sql`, the parent-arm census in `tenant_suspension.test.sql`.
- Strangers and roles: `stranger_isolation.test.sql`, `roles_*.test.sql`.
- Over HTTP: `supabase/tests/http/signup_trust.sh`, `supabase/tests/http/app_rpc_grants.sh`.
- Migrations: `scripts/check-migration-drop-fn.sh`.

## Gotchas

1. **A policy gap looks exactly like a feature nobody wrote (§7.48).** Before building a screen that reads a table
   its audience has never read, probe the policy as that role:
   `SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claims" TO '{"sub":"<id>"}'; SELECT count(*) FROM <table>;`
   A count of 0 is the whole bug. A REST probe under `service_role` proves nothing.
2. **An own-rows policy removes the ability to see an absence (§7.134).** At design time, ask whose screen needs to
   know about a row they cannot read. The answer is a narrow `SECURITY DEFINER` probe
   (`coach_is_main_on_session()`), not a wider policy.
3. **A role-scoped pgTAP probe cannot read another family (§7.169).** Under `SET LOCAL ROLE authenticated`, RLS on
   `parents` / `parent_tenants` turns another family's join code into NULL, and the RPC then reports the wrong
   error. Capture such values into a temp table as `postgres` before switching roles, and grant the temp helpers to
   `authenticated`.
4. **Who may see or do what is decided in SQL only.** `lib/permissions.ts` reads `has_admin_area()`; it must never
   re-derive it in TypeScript (for example "owner means edit everything"), because a copy that agrees today is
   invisible to every test. The same holds for `find_roster_duplicates()`: it alone sees phones and claim links, so
   duplicate MATCHING stays there and `rosterDuplicates.ts` only groups what it returns.
5. **Generated types do not know RLS: an embed typed non-null can be `null` (§7.344).** PostgREST returns `null` when
   RLS hides the embedded row. Never delete a `?.` or a fallback on an embed because the type says so. A bare access
   needs a policy proof: compare both tables' `pg_policies`.
