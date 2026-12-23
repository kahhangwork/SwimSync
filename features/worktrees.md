# Worktrees and the shared database

## What it is

Two sessions can run at once in git worktrees. They split the code but share one `supabase_db_SwimSync`, one
Mailpit, one set of refs and one set of documents. The full sequence: `docs/WORKTREES.md`.

## How to reach it

- `/worktree-start` (after planning) and `/worktree-close` (before `/update-docs`).
- `WORKTREE.md` in the worktree is its ownership brief; `docs/handoff/` receives its graduate list.

## How to drive it

- `git worktree list`; in a worktree, `git diff --cached --name-only` before every commit.

## Gotchas

1. **Migrations land on `main`, alone, one at a time (§7.55).** A reset rebuilds the shared DB from whichever
   worktree ran it, and parallel migrations apply in filename order locally but merge order on prod. A worktree never
   authors a migration.
2. **`WORKTREE.md`'s graduate list dies with the worktree (§7.136).** `/worktree-close` copies it out to `docs/handoff/`
   before removal. If it was lost, the session transcript under `~/.claude/projects/` still holds it.
3. **`git -C <root> merge --ff-only` advances whatever the root has checked out (§7.316).** While a root session is
   live, a worktree never runs git in the root; use `git fetch origin main:main` to move the ref.
4. **A worktree shares refs with the root, so `origin/main` moves under it (§7.351).** Check
   `git diff --cached --name-only` before every commit; never `git add` a folder you do not own.
5. **A fixture standing in for generated pay must be `status = 'paid'` (§7.135).** `generate_coach_payouts` rebuilds
   draft rows, and a sibling may run it at any time.
6. **Mailpit is shared — never `DELETE /api/v1/messages` (§7.269).** Filter by recipient and by `Created` after your
   send, as `verify-app-auth.mjs` does.
7. **Sabotaging a function on the shared DB (§7.278, §7.307).** For one pgTAP file, put the `CREATE OR REPLACE` right
   after the file's `BEGIN;` so its `ROLLBACK;` restores it. Anything else must capture `pg_get_functiondef()` first,
   restore it in `trap … EXIT INT TERM`, and check the live body afterwards.
   A proof that disables a CLEANUP leaves its leak in the shared DB (§7.418): delete exactly the ids the failure names,
   then check `select count(*) from tenants where slug like 'test-%'` is 0.
8. **A second local database must not have containers named `supabase_*`.** The reset script, the driver runner and three
   drivers take the first `supabase_db_*` they find, so they can wipe or read a sibling's. Rename yours (`docker rename`).
