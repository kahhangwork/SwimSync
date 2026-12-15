# Billing

## What it is

Monthly invoicing per tenant. The engine (`supabase/functions/generate-invoices/`) bills a finished calendar month
from attendance rows, refuses while any expected lesson is unmarked, and seals the month in `billing_periods` once
nothing is left to bill. Behaviour: `PRD.md` §7. Running a real month: `INVOICE_RUNBOOK.md`.

## How to reach it

- Admin → Invoices → **Billing months**: every open month, why it is open, its last runs, and Generate.
- Route: `SwimSyncAdmin/app/api/generate-invoices/route.ts` → the `generate-invoices` Edge Function.
- Data: `invoices`, `invoice_items`, `billing_periods`, `billing_runs`, `parent_tenant_balances`, `credit_notes`.

## How to drive it

- Engine: `supabase/functions/generate-invoices/test.sh`, run twice.
- SQL: `supabase test db`.
- UI: `run-all-drivers.sh --only` with `verify-invoice-admin`, `verify-invoice-controls`, `verify-invoice-overdue`,
  `verify-attendance-guard`, `verify-packages`, `verify-coach-wages`. Each resets the local DB.

## Gotchas

1. **The seal is load-bearing (§7.326).** It drives `markable_floor`, arm 1 of the ordering guard (in TypeScript,
   `orderingGuard.ts`) and `accounting_summary`'s refusal of unsealed months. There is no billing cron, so any path
   that removes the need to press Generate must say what closes the month instead.
2. **An empty list is not "complete" (§7.219).** `done === total` is true at `0 === 0`. Before writing a
   completeness predicate, decide what it answers for an empty list and make that a third, distinct state.
3. **Never blanket-backfill a delivery column (§7.171).** Stamping `invoice_email_sent_at` (or any `*_sent_at`)
   for old rows seals genuine misses. Count the rows first and choose the WHERE clause against that count.
4. **psql shows a `timestamptz` in the session's zone, which is UTC here (§7.175).** `10:10` read as SGT is eight hours
   wrong: it was 18:10 SGT. When a timestamp decides a conclusion, select it in both zones,
   `to_char(x AT TIME ZONE 'UTC', …)` and `to_char(x AT TIME ZONE 'Asia/Singapore', …)`, beside `now()` in the same
   query.
5. **A parent money read that breaks shows S$0.00, not an error (§7.314).** `outstandingOf(null)` is 0, so a bad
   filter or a PostgREST 400 reads as a clean balance. The repo chain tests (`parentHome.repo.test.ts`,
   `childProfile.repo.test.ts`) pin the query; before shipping a change to one, also `curl` local PostgREST with a
   parent's JWT over a fixture whose SQL total is above 0. No UI driver asserts these amounts.
6. **An RPC binding orchestrates, never replaces (both apps).** The rule lives in the database; a client copy of a
   predicate (a pre-filter, a guessed `canMark`, an owner-means-everything shortcut) drifts from it silently, and no
   check can see the duplicate. App: `markAttendance.rpc.ts` (`coach_is_active_class_shadow()`,
   `session_shadow_coaches()`, the save RPCs). Admin: `invoices.rpc.ts` (mark-paid, settlement, write-off),
   `creditNotes.rpc.ts` (`void_credit_note`), `packages.rpc.ts`, and `backlogDraw.ts`, where only
   `package_backlog_preview` decides who pays a backlog lesson and TypeScript only counts and words the rows. A dao also
   passes the answer through untouched: returning `[]` for an error (`lessonDetail.repo.ts`) hides the failure from
   the first-load error state. Call the RPC and render its answer.
