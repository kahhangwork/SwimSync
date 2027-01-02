# Billing

## Reviewed billing · deployed, off

The [activation and recovery steps](../docs/plans/BILLING_SIMPLIFICATION_PLAN.md#required-release-sequence)
cover the shared `private.billing_release` switch. It is separate from each school’s missed-lesson setting.
Keep the previous rules until the quiet-window checks pass and the user approves activation.
The v1.5.2 recovery apps share the live invoice engine. Their holiday and family screens
cannot support normal use after activation.

Admin always sends the displayed lesson count and dates with a settlement. The database
checks these against the linked lessons on a new admin settlement only with review enabled.
Reload Admin tabs before activation. The open month uses the settlement date. After closure,
attendance requires a link to the actual lesson at the same school. An absence already classified
as `settled_outside` keeps its exemption while covered by an active settlement through that date.
The exemption alone cannot settle a later correction to Present. See the [rehearsal and known
limitations](../docs/plans/BILLING_SIMPLIFICATION_PLAN.md#release-rehearsal-on-27-december-2026).

With review active, check recorded class closures as well as individual holiday marks. A date on the
calendar alone cannot hide a continuing class from a family or package reminder.
The [28 December checks](../docs/plans/BILLING_SIMPLIFICATION_PLAN.md#release-rehearsal-on-28-december-2026)
cover scoped changes, the operator report, timeouts and the compatible recovery point.

## What it is

Monthly invoicing per tenant. The engine (`supabase/functions/generate-invoices/`) bills a finished calendar month
from attendance rows, refuses while any expected lesson is unmarked, and seals the month in `billing_periods` once
nothing is left to bill. Behaviour: `PRD.md` §7. Running a real month: `INVOICE_RUNBOOK.md`.

## How to reach it

- Admin → Monthly invoices → **Close (month)** card: every open month, why it is open, its last runs, and Generate.
- Route: `SwimChapterAdmin/app/api/generate-invoices/route.ts` → the `generate-invoices` Edge Function.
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
6. **An RPC binding orchestrates, never replaces (both apps and the Edge Functions).** The rule lives in the database; a client copy of a
   predicate (a pre-filter, a guessed `canMark`, an owner-means-everything shortcut) drifts from it silently, and no
   check can see the duplicate. App: `markAttendance.rpc.ts` (`coach_is_active_class_shadow()`,
   `session_shadow_coaches()`, the save RPCs). Admin: `invoices.rpc.ts` (mark-paid, settlement, write-off),
   `creditNotes.rpc.ts` (`void_credit_note`), `packages.rpc.ts`, and `backlogDraw.ts`, where only
   `admin_tables.backlog_source` simulates funding for both preview RPCs. Filtering never changes the draw. A dao also
   passes the answer through untouched: returning `[]` for an error (`lessonDetail.repo.ts`) hides the failure from
   the first-load error state. Call the RPC and render its answer.
   Engine: `create_invoice_with_items()` writes an invoice, its line items and its credit draw together;
   `claim_invoice_email()` / `claim_credit_note_email()` alone decide whether an email may be sent. Email functions:
   `session_tenant`, `coach_is_main_on_session`, `is_platform_admin` and `has_admin_area` are asked as the caller.
7. **No test reaches an Edge Function's handler (`index.ts`); read these by eye when editing one.** Anything that can
   be got wrong belongs in `domain/`, where tests run it. What each handler must keep:
   - `generate-invoices`: `recordRuns()` runs before any email, so a slow email step cannot lose the run's record; the
     retry pass runs even on a sealed month, and only where `shouldRetryTenantEmails()` allows; `requested_by` is for
     the run log only, never for authorisation.
   - `credit-note-emails`: the resend path asks `has_admin_area(…, 'billing', 'edit')`, never `can_admin_tenant()`,
     which lets a platform admin send mail in another business's name. Their 403 is correct. Only that path passes
     `manual: true`; the coach's path must never claim a note that may already have been sent.
8. **To make an unmarked guest or departed child block a month, widen the GUARD, never `billableStudentIds`
   (`tally.ts`, `orderingGuard.ts`).** That set means "who can appear on an invoice line", and four things read it.
   Widening it is harmless today only because the item loop walks `parentStudents`, and no test pins that. The
   guard's own three terms are pinned by `guestOnlyClass.test.ts` and `closedSpans.test.ts`.
9. **Engine fixture steps that look like padding are not.** In `credit-note-emails/test/core.test.ts`, two scenarios
   are torn down with `allSettled`: sequential awaits skip the second when the first throws, and the leaked tenant
   breaks `tenant_isolation`. In `guestOnlyClass.test.ts`, class 2 is completed so that only the guest class can
   block; assert WHICH class is in `blocking`, not just `sealed === false`. `teardown()` in `helpers.ts` deletes
   billing rows first, bookings before classes, and by tenant: a leaked tenant is billed by every later all-tenant run.
10. **Billing and pay go by the lesson's date, never by today's columns.** Coach pay reads `class_lengths` and `rain_pay_settings`, not the times on `lesson_sessions` (a coach can write them) or on `classes` and
    `tenants`. `private.settlement_lessons` holds the lessons each settlement covers, and *Recorded after billing* and the month card read it. The engine, Restore and missed lesson charges still read
    `student_settlements.settled_through`, one date per child, which also covers lessons a package had already paid. Restore therefore asks whether the settlement was recorded after the
    void, and everything that reads settlements must also match the school.
