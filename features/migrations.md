# Migrations

## What it is

`supabase/migrations/` is the schema's source of truth, applied in timestamp order and never edited once applied.
Expand/contract, one schema change in flight at a time, written on a `db/…` branch in the root checkout (CLAUDE.md).
Rollbacks live in `supabase/rollback/*_DOWN.sql` and are rehearsed before the push (`/deploy` Step 3a).

## How to reach it

- What prod holds: `supabase migration list --remote` (bare = local on CLI v3, §7.405).
- A function's live body: `SELECT pg_get_functiondef('public.<fn>'::regproc);` — never a migration file (§7.40).
- Prod, read-only: `scripts/prod-query-ro.sh "<one statement>"`.

## How to drive it

- `scripts/db-reset.sh`, then `supabase test db`. `function_bodies_resolve.test.sql` re-checks every function body
  against the schema; `recurring_gotchas.test.sql` holds the catalogue censuses.
- Lints on new migrations: `check-migration-clock.sh`, `check-migration-drop-fn.sh`, `check-migration-drop-column.sh`.

## Gotchas

1. **A repair path that is unreachable on an empty local DB is untested (§7.184).** A dedup that marks rows and a
   non-partial `UNIQUE` index in one migration passed `db reset` on 0 rows and would have aborted on prod. Before
   shipping such a migration, run it on hand-built dirty data. Count the prod rows it touches first
   (`scripts/prod-query-ro.sh`).
2. **Prove a re-bodied function with a normalized diff, not "I copied the live body" (§7.336).** Capture
   `pg_get_functiondef` plus `proacl`/`provolatile`/`prosecdef`/`proconfig` before and after, normalize out the
   intended change, and require an empty diff. Compare the body's md5 on prod with local before the push: prod may
   hold a body local does not, and `CREATE OR REPLACE` reverts it silently.
3. **Generated RPC `Args` make every defaulted parameter optional (§7.345).** Keep the hand-written required-key
   args type in each `*.rpc.ts` wrapper and assert it extends the generated one, so a renamed parameter is a compile
   error while every key stays required. `Rpc<'fn'>['Args']` alone reopens "a dropped key is a different call".
4. **Before showing a stored column, find its writer (§7.37).** `tenants.kind` held only its DEFAULT, so a screen that
   read it was wrong for every private coach. If nothing writes the column, derive the fact or do not show it.
5. **A new function that changes what a menu badge counts must be listed in `SwimChapterAdmin/lib/countChanges.ts`.** The badges
   read again only after a save named there. Leave it out and the badge is stale until the page changes. No check sees it.
