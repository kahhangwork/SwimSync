# Triggers and SECURITY DEFINER functions

## What it is

The database enforces most business rules itself: BEFORE triggers guard writes (attendance dates, package
lifecycle, class retirement), DEFINER functions carry the writes a client may not make directly, and the clock is
`app_now()` (`docs/ARCHITECTURE.md` §6af).

## How to reach it

- Triggers on a table: `SELECT tgname, tgfoid::regproc FROM pg_trigger WHERE tgrelid = '<table>'::regclass AND NOT tgisinternal;`
- A function's live body: `SELECT pg_get_functiondef('public.<fn>'::regproc);` — never a migration file (§7.40).

## How to drive it

- Catalog checks: `supabase/tests/recurring_gotchas.test.sql` (DEFINER and invoker-trigger rules),
  `audit_log_tenant.test.sql` (every audit writer has a tenant arm).
- Behaviour, per rule: the pgTAP file named after the feature (`package_draw_at_marking`, `attendance_window`,
  `class_retirement_guard`, …); `supabase test db <file>`.

## Gotchas

1. **A pre-check guarding an upsert is a race (§7.137).** `IF EXISTS (…) THEN RAISE` before `INSERT … ON CONFLICT`
   cannot see a concurrent uncommitted row. Put the guard in the locking statement —
   `ON CONFLICT … DO UPDATE … WHERE <allowed>` — then `IF NOT FOUND THEN RAISE`, with nothing in between (the next
   `SELECT`/`PERFORM` resets `FOUND`). Single-session pgTAP cannot show the race.
2. **One trigger function on two tables cannot name the other table's column, even in a dead `CASE` arm (§7.290).**
   PL/pgSQL binds every record field in an expression, so `OLD.<col_of_other_table>` raises on every write. Use
   separate `IF TG_TABLE_NAME = …` branches: a statement is planned only when reached.
3. **`enforce_parent_package_lifecycle` resets money fields on every insert, superuser included (§7.300).** A
   fixture that needs a discounted package, or a past `confirmed_at`, writes it with a superuser `UPDATE` after the
   insert, and asserts it before the check it enables — or that check is vacuous.
4. **`scripts/lib/trigger-fill.sql` proves an assignment exists, not that it is unconditional.** It counts only an
   enabled (`O`/`A`) `BEFORE INSERT` row trigger with no `WHEN`, after stripping comments and literals, and
   ignores `NEW.col := NULL`. An `IF TG_OP = 'UPDATE'` branch still matches, so the overrides entry's citation of
   the body is the real proof. Known false greens: `:= (NULL)`, `:= CAST(NULL …)`, text inside `E'…\'…'` or
   `$tag$…$tag$`, nested `/* /* */ */`. Known false reds: `NEW.c = 1`, `'--'` inside an earlier string. Fix the
   entry or the trigger, never the file.
5. **A row trigger that RAISEs aborts the whole batch upsert (§7.186, §7.188).** A new refusing trigger on a table
   written in batches needs its own `ERRCODE`, mapped in both apps' `lib/attendanceSaveError.ts` (or the caller's
   equivalent), or the user sees a generic failure. One `.upsert()` fires the INSERT and the UPDATE triggers together,
   so their shared function must be idempotent.
6. **A parent made by hand is never asked to accept the privacy policy.** `trg_record_privacy_at_sign_up` marks a `parents` row
   inserted as `postgres` or `supabase_admin` as `made_by_hand`, so fixtures and the seed skip the step. To test the step or the
   Home note, replace that row in `private.privacy_records`, as `fixtures-privacy.sql` does. On the live database, a parent you add
   with SQL has accepted nothing and nobody asks them.
