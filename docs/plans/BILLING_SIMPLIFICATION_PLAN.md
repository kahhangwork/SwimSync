# Simplifying lesson billing and package allocation

**Phase 7 · deployed 28 December 2026, activation pending.** The user approved the rules on
26 December and the staged release on 28 December. See [deployments 205–206](../DEPLOYMENT.md).
The production switch is off. Check every open month at every school, including schools that have
never charged for misses. Keep current billing for December if the checks below are incomplete.
The 31 December full run must cover the exact live build. Observe the [December hold](COMMENT_PURGE_PLAN.md)
from the start of that run. No change to individual schools’ missed-lesson settings is authorised.

**Enrolment reserves a place. A package pays for eligible lessons.** When a package ends, the enrolment
continues until the school closes it. When a lesson becomes free, its credit can pay for another eligible
lesson, even one already marked. The admin must be able to see who gains or loses a credit and who will pay more.

## The 13 decisions

The numbers match the business discussion. **Open** below means the school has not closed the month,
the family has no invoice for that month, and the lesson is neither invoiced nor settled outside SwimSync.
Reallocation applies only to eligible open lessons. Correcting an individual settled charge is a separate action.

| # | Decision | Agreed behaviour |
|---|---|---|
| 1 | Goodwill | Waive the selected lesson. Automatically redistribute any released package credit in lesson order. Show the consequences before confirmation. Another miss can use the credit. Waive that miss separately if intended. |
| 2 | Timely notice | The parent submits notice in the app, or a coach or admin marks the child absent by the deadline. Use the time SwimSync records, including exactly at the deadline. Remove staff entry and backdating of external message times. A WhatsApp message alone gives no automatic exemption. For an outage, oversight or emergency, an authorised admin can waive the charge. |
| 3 | Void a day | Return credits and recalculate open lessons just as for an attendance correction. Keep the holiday rules for extending eligible dated packages. |
| 4 | Restore an open day | Reinstate saved attendance and apply normal lesson order. Do not promise the original package assignment. Show all affected families before confirmation, including changes to other dates and siblings. |
| 5 | Restore after billing | Refuse the whole-day restore if the month is closed or any affected family has already been invoiced for that month. Leave the day intact. Identify the affected cases for individual, audited correction. |
| 6 | Extend a package | Show the consequences before confirmation. Automatically recalculate eligible open lessons in the extended period and any subsequent open allocations affected. No separate choice to keep earlier charges. |
| 7 | Backdate a purchase | Apply the chosen start date to eligible open lessons, including misses marked before purchase. Show the effects before confirming the sale or activation. The admin can choose a later start date to exclude earlier lessons. Preserve the special limits for carried-over packages. |
| 8 | Exhaustion and expiry | If no other package covers the lesson, charge the individual rate for attendance. Where missed-lesson charging applies, charge a miss without timely notice immediately, even before the child next attends. See the family safeguards below. |
| 9 | Expiry policy | Fix the type at purchase. A dated package can be extended. An undated one stays undated. Retire Remove end date and Restore end date for held packages. Choose a different type at renewal. |
| 10 | Waiver eligibility | An authorised admin can waive an attended or missed lesson. Require a reason and audit history. Keep attendance and coach pay unchanged. Return package value or reverse the individual charge through the appropriate financial route, exactly once. |
| 11 | Trials | After a child attends a regular lesson or a paid trial at this school, refuse future trials, even after they leave. Previous free trials alone impose no limit. Absence and cancellation do not count as attendance. Keep the existing enrolment and package restrictions. |
| 12 | Shared packages | Earlier starts have priority across siblings. At equal start times, attendance precedes a miss. Retain consistent tie-breaking. The order staff save attendance in must not change the outcome. |
| 13 | All schools | Use one allocation rule even where missed-lesson charging has never been enabled or has since been disabled. The setting determines whether misses can be charged. A correction redistributes credits at every school. |

## What families pay

Each example starts afresh. Dates are in 2026, Singapore time. A Group lesson costs S$35 individually
or one prepaid credit worth S$30. Unless stated otherwise, the month is open, charging applies, there is
no timely notice, and the package has no end date. Totals exclude the package purchase and unrelated lessons.
The agreed results apply **all 13 decisions together**.

| Ava's lessons | Rules in v1.5.1 | Agreed result |
|---|---|---|
| One credit. Ava misses 1 Sep and attends 8 Sep. On 10 Sep the admin waives 1 Sep. | S$35 for 8 Sep and 1 credit left until an explicit draw. | 8 Sep uses the credit. S$0 due, 0 left. |
| Same waiver, but Ava missed both days. | 8 Sep stays free. S$0 due, 1 left. | Before the waiver, 8 Sep would cost S$35 under decision 8. After the waiver it uses the credit. S$0 due, 0 left. Waiving both leaves 1 credit. |
| No package. For a 5 pm lesson on 8 Sep with four hours' notice, a parent sends WhatsApp at 8 am. Staff first mark Absent at 2 pm. | Staff can enter the 8 am receipt time and remove S$35. | S$35 unless waived. A parent app notice or Absent mark by 1 pm would cost S$0. |
| One shared credit. Ava attends 1 Sep, Ben attends 8 Sep. Both are marked before 1 Sep is voided. | After voiding, Ben owes S$35 and 1 credit remains. | Ben uses the credit, S$0 due, 0 left. Restoring the open day gives Ava the credit and puts S$35 on Ben's lesson. |
| Ava's 1 Sep lesson was voided and September then closed. One returned credit remains. | A safe restore may reclaim the credit, leaving 0 and S$0 due. | Refuse the whole day. S$0 added, 1 left pending individual resolution. |
| Dated package expires 7 Sep with 2 left. Ava attends 8 Sep and misses 15 Sep. On 16 Sep the admin extends to 30 Sep. | Extension alone leaves S$70 due and 2 credits. The admin can choose a draw. | 8 Sep uses 1. The valid dated package makes 15 Sep free. S$0 due, 1 left. |
| Ava attends 1 and 8 Sep and misses 15 Sep. On 16 Sep the school sells five credits starting 1 Sep. | After drawing the two attended lessons, the earlier miss costs S$35, 3 left. | Dated through 30 Sep, S$0 due and 3 left. Undated, S$0 due and 2 left. |
| Ava uses her last credit on 1 Sep and misses 8 Sep. | S$0 due, 0 left. | S$35 due, 0 left. If instead 2 unused credits expired 7 Sep, the same S$35 is due and those 2 remain expired. |
| Five dated credits through 30 Sep. Ava misses 1 Sep, attends 8 Sep and misses 15 Sep. | Removing the end date on 10 Sep makes 15 Sep consume a credit. S$0 due, 3 left. | Conversion is unavailable. Both misses are free. S$0 due, 4 left. |
| Ava attends 8 Sep and the admin excuses the fee for a shortened lesson. | No attended-lesson waiver. S$35 due, or 2 left from 3 credits. | S$0 due, or all 3 credits available if no other lesson needs them. With an illustrative S$45 session wage, the coach still earns S$45. |
| Ava attended regularly, left and returns without a package. | The school can offer a free trial for S$0. | No trial. An ordinary attended lesson costs S$35 unless waived. A child with only previous free trials can have another for S$0. |
| One shared credit. Ava misses at 9 am and Ben attends at 11 am on 8 Sep. Then consider both at 9 am instead. | Different times, Ben owes S$35. At equal times Ben uses the credit and Ava is free. | Different times, Ben owes S$35. At equal times Ava owes S$35. Both cases leave 0 credits. |
| School never charged for misses. One dated credit. Ava attends 1 and 8 Sep, then 1 Sep is corrected to rain. | S$35 for 8 Sep, 1 left. | 8 Sep uses the credit. S$0 due, 0 left. Misses remain free. |

## What staff and families need to see

- **Early absence** still respects the attendance window. Staff can mark Absent only from the lesson date
  in Singapore. For a 9 am lesson with 24 hours' notice, only the parent app can meet the previous day's
  deadline. If that fails, an authorised admin can waive the charge. Keep future attendance blocked.
- **Before confirming** a waiver, holiday void or restore, extension or backdated purchase, show each affected
  family, child and lesson date, how it was funded and how that changes, the invoice difference and the
  change in package balance. Include changes outside the selected day even when the family total is unchanged.
  Never let a school confirm a preview that has since become inaccurate.
- **Before voiding a day with attendance**, identify who recorded it, including coaches and admins, and ask
  the operator to verify with them that lessons did not take place. Keep the confirmation simple for an unmarked day.
- **Every 1 January**, put a reminder on Home to review and confirm that year's holidays. Link to Holidays.
  A school that operates on public holidays can confirm too. Confirmation alone changes no attendance or charges.
- **At purchase**, explain that the place stays reserved after coverage ends and how to stop. Keep the early
  renewal warning. Show the individual rate and missed-lesson consequences in the parent app. A forecast
  must agree with the billing rules on the same facts. An unreadable forecast must never appear free.
- **Admin follow-up** gets top priority when a previously covered enrolled child has no usable credit for
  their lessons. Contact the parent about renewal, paying individually or leaving. Group siblings on a shared
  package. No reply leaves enrolment and normal charges in place. The reminder never controls billing.
  Include this first-position reminder now. Defer only the [general priority system](../../BACKLOG.md#prioritise-homes-to-do-list).
- **If the child stops**, close the affected enrolment or set the child inactive if leaving the school.
  Preserve outstanding charges and history. The existing restriction on closing a family with a pending
  debit still applies. Use an authorised waiver for exceptional cases.

## Protections that remain

- Maintain school and family boundaries, child-specific packages, class type eligibility, make-up category,
  locked rates and whole credits. A child's own package goes first, then shared coverage. Within each group
  use earliest expiry first, undated last. Carried-over credits cover lessons from the date brought in.
- A miss is free if charging does not apply or notice was timely. Otherwise, when the first eligible package
  with credit has an end date, the miss is free and uses no credit. If that package has no end date, the miss
  uses one credit. Without coverage, decision 8 applies. Keep trial misses, cancellations and misses by
  children without a linked parent exempt.
  Keep the notice deadline inclusive and the existing safeguards when notice terms change.
- Never use both a package and an invoice for one lesson, or return both package value and a monetary credit.
  Keep reversals, credit notes, the audit trail, permissions, concurrent-save protections and protections for
  money already settled. Staff reasons stay private. A waived invoiced charge gets the appropriate credit
  against its original line. No automatic reopening of invoices or closed months.
- Keep the unmarked-attendance and billing-month guards. Preserve the existing reporting route for late
  charges. Family waivers leave coach pay alone. Correcting attendance can legitimately affect both calculations.
- Handle ordinary mistakes and foreseeable combinations automatically. Justify rare combinations individually.
  Prefer visible, auditable recovery for exceptional histories. Financial integrity, access controls and
  protection against irreversible loss apply regardless of likelihood.

## Earlier decisions affected

| Existing reference | What changes under these decisions |
|---|---|
| [Lesson order](LESSON_ORDER_PLAN.md), including *Accepted* and *Left out* | Decisions 1, 3–7 and 13 replace restricted reuse, special whole-day recovery, fixed eligibility after an extension or later purchase, and separate allocation for schools that never charged. Retain lesson order and financial boundaries. |
| [Wave 17 B2](WAVE17_B2_ABSENCE_CHARGES_PLAN.md) and [the B0 decisions](ADMIN_WAVES_16_19_PLAN.md#b0-decisions-settled-2026-12-22) | Decisions 2, 8–10 and 12 replace staff backdating, the post-package free period, expiry conversion, missed-only waivers and the free unfunded sibling miss. Keep the sibling tie-break and coach pay rules. |
| [PRD](../../PRD.md) §§7.6–7.8, 7.13, 7.16–7.17 | The live rules still apply until delivery. Decision 11 changes eligibility for returning students. Update the PRD with shipped behaviour only. |

## Decisions confirmed before planning

- Recalculate **all eligible open lessons** at the changeover. Honour existing waivers, valid notice evidence
  and prior financial settlements. Keep each package's current terms and its history.
  Earlier *Keep as ad-hoc* selections left no record. They give no exception under the new rule.
  Before activation the school's authorised admin reviews every change in both directions, including
  new individual charges, reductions, package transfers and changes that leave the family total unchanged.
- A waiver belongs to the child's lesson. If Ava's waived miss on 8 Sep becomes Present, her family still owes
  S$0 and the coach's pay follows attendance. Only an authorised admin can deliberately reverse that waiver,
  with a reason, preview and audit trail, while the lesson is open and uninvoiced. With no applicable package
  or other exemption that restores S$35. With one credit available it uses the credit and leaves zero.
  After billing use existing financial correction procedures.
- Use existing individual recovery tools after a refused whole-day restore, conditional on proving they work.
- Require relevant financial permissions for consequential admin actions. Ordinary coach marking stays independent.
- Include the exhausted and expired package reminder **first** on Home and the annual holiday review.
  Defer the general priority system in [BACKLOG](../../BACKLOG.md#prioritise-homes-to-do-list).

## Implementation plan

Risk numbers refer to (1) changing existing money, (2) incomplete invoices and seals, (3) waivers and payroll,
(4) permissions and concurrent writes, (5) holiday recovery, (6) inaccurate previews, (7) migration and test
coverage, (8) notices and trials, and (9) missed reminders.

### 1. Preserve the baseline and change tests first

Start from local main `91d9fc04`. Recheck HEAD, the testing session’s changes, installed function definitions, triggers, grants and callers. Coordinate use of the shared stack. Use disposable, separately named local copies for comparisons and migration rehearsal. No shared resets or production writes during development.

- ⚠ RISK 7 MITIGATION Keep the old revision, fixtures, seeds and commands runnable. Record its actual outcome for every example above and for schools with charging on, previously on and never on. Capture the three-month family results, package applications and reversals, credits, invoices, seals and payroll. Measure class saves, parent forecasts and whole-school holiday changes on identical data.
- ⚠ RISK 7 MITIGATION For each numbered decision, classify affected assertions as **keep**, **change** or **add**. Record the old and agreed expected outcomes independently of the implementation. First run the focused new expectation against current behaviour and show the intended failure. Implement the smallest coherent change, run the focused test again and get the relevant suites green before committing. Retain unchanged protections alongside each replacement. No mass rewrite of expected results.
- Start with `waiveThenCorrect` in `family_billing.ts`. The old calendar treats the corrected Present mark as chargeable. Require the waiver to survive, with no draw or invoice line and attendance still Present. Test deliberate reversal separately, both with and without a credit. Keep the calendar’s own S$25 and S$30 rates.
- Preserve [the family simulations](MISSED_LESSON_TEST_PLAN.md), five HTTP cases, six calendars at seed 27 and a printed, replayable variable seed. Retain all event minima and both sets of 60 database histories. Replace superseded promises individually, keeping eight meaningful promises exercised at least 20 times each. Assert preconditions and actual events. A missing observation fails.
- Cover ordinary workflows and foreseeable pairs of unusual events per decision. Retain useful regressions. Justify each more complex addition with an incident, material financial harm, data loss or missing recovery. Keep every money and access safeguard.

### 2. Establish one rule for open lessons

Use ordered expand/contract migrations, one at a time on root `db/…` branches. Keep existing clients compatible and the new behaviour inactive until all readers are ready. Capture installed bodies with `pg_get_functiondef`, compare grants and function attributes, and regenerate database types with each schema change.

- ⚠ RISK 1 MITIGATION Define eligibility once in SQL using the agreed meaning of open. Check school, original family, month seal, family invoice, individual invoice line and applicable unreversed settlement. Reconcile `settled_through` with `private.settlement_lessons` using fixtures for partial coverage, a package-funded lesson and a later correction. Preserve legitimate historical settlements. Never let a changed mark bypass these boundaries.
- Keep `private.take_in_marks` responsible for mark facts and notice evidence. Retain lesson-time school, family, start, category and make-up facts. Account for older marks with missing or null package snapshots, including schools that never used absence charging. Preserve cancelled-package history, existing terms and prior conversions. Report ambiguous ownership or financial history for audited recovery. Never transfer a charge on a parent or school change.
- Simplify `private.work_out_lessons` into one read-only calculation over eligible lessons, fixed uses and package balances. Add back only the live draws being reconsidered. Order by Singapore lesson start, attendance before misses, student and session. Choose eligible child-specific coverage first, then shared, earliest expiry first, undated last, retaining deterministic ties. Use whole credits at locked rates and the carried-over entry date.
- Apply waivers, notice and exemptions before allocating a miss. The first usable dated package leaves the miss free without consuming credit. An undated one pays one credit. Without coverage, charge immediately where applicable. Remove the subsequent-attendance search, save-order restrictions on returned credits and purchase-time exclusions superseded by decisions 6–8.
- ⚠ RISK 1 MITIGATION Keep `private.pay_in_lesson_order` applying differences only. Reverse displaced applications before redrawing. Assert opening value plus authorised returns less new draws equals closing value for each package, with no negative balance, duplicate live use or simultaneous invoice funding. Saving identical facts twice produces zero additional financial entries.
- Route mark batches, corrections, eligible notice changes, waivers, extensions, activations and holiday changes through the same calculation. Include all affected siblings and subsequent open months. Replace the `absence_settle` enabled-school filters and retire the separate `attendance_package_draw` branch together. Retain the earlier-unmarked guard. Remove returned-credit chains and obsolete package snapshots from active decisions only after parity, preserving historical evidence.

### 3. Separate waivers from attendance and payroll

- ⚠ RISK 3 MITIGATION Keep private waiver and reversal history keyed by school, student and lesson, with one active waiver, actor, time and mandatory reason. Import prior undos once, including corrected marks. Preserve the waiver across edits and holiday void/restore. Only an authorised, previewed reversal on an open uninvoiced lesson can remove it. Reject duplicate, stale, settled and post-billing reversal requests.
- Use the effective charge before and after each change in `handle_attendance_update` and `private.settle_absences`. Ensure exactly one path calls `private.settle_lesson_credit` for each financial transition. Return package value once or credit the original invoice line net of its referral discount. Cover fully discounted lines, existing invoice-linked package applications, applied notes, pending debit recovery and `CN001`/`CN002` refusals. Keep staff reasons out of parent-visible notes and email.
- Prove a waiver changes neither attendance, coach presence answers, `session_pays_coach`, draft wages nor adjustments to paid payouts. Prove a genuine attendance correction still changes pay where required. Include the S$45 example.

### 4. Keep invoice generation and closure consistent

- ⚠ RISK 2 MITIGATION Use the same effective billing decision in `phase1`, `tally`, `drawn`, `settled`, `unclaimed`, `orderingGuard` and both billing and ordering data readers. Keep actual marks for completeness, including guests and departed children. Exclude waived, settled and funded lessons from billable lines and unpriced or unclaimed charge lists. Apply the same rule to settlement recording, `unbilled_sealed_lessons`, monthly summaries and accounting.
- Require complete, paged reads with exact keys and counts. Exercise more than one response page, missing decisions, duplicate rows and failed reads. Any incomplete financial result stops generation or closure with a visible retry message.
- ⚠ RISK 2 MITIGATION Under the school lock, revalidate the complete expected family line set, amounts, statuses, lesson-time prices, make-up and trial rates in `create_invoice_with_items`. Reject omitted and additional lines. Keep `guard_invoice_item_not_drawn` and existing pricing protections. A retry preserves invoices already issued and picks up remaining eligible families.
- Replace the direct `billing_periods` upsert with a checked database operation. Revalidate attendance completeness, eligible unbilled families, earlier-month guards and outstanding failures under the same lock. Report a seal only after confirmed success. Test zero invoices, no lessons, unclaimed charges, partial runs, a late waiver and an omitted newly chargeable lesson. Preserve both billing guards even with `force`.

### 5. Make previews authoritative and restrict writes

- ⚠ RISK 6 MITIGATION Use one server calculation for preview and confirmation. Present every affected family, child, date, previous and proposed funding, package balance and invoice difference, including displaced siblings and unchanged family totals. Distinguish lesson amounts from projected net invoices using existing referral, credit and debit rules. Preview writes no financial, audit or email records.
- Bind confirmation to the action, school, arguments and complete reviewed result. Recalculate under deterministic locks and current permissions. Refuse changed, missing or incomplete results atomically. Test a changed sibling allocation with identical totals, a changed price and a repeated confirmation.
- ⚠ RISK 4 MITIGATION Extend `private.lock_absences` consistently across schools and participating writers. Establish a common acquisition order before competing row locks. Include attendance upserts, notices, package changes, refunds, settlements, invoice creation and sealing. Run two-session races for the last credit, waiver versus invoice, restore versus seal and activation versus marking. Assert one valid serial outcome, no partial writes and safe retries.
- Keep ordinary coach and Operations staff attendance marking, corrections and parent requests under their existing rights. For waivers, reversals, holiday changes and package actions require normal action rights plus Billing edit for invoice effects and Packages edit for package effects, both for mixed changes. Require a suitably authorised admin to confirm those actions. Enforce in SQL for preview and save. Test authenticated non-admin coaches, limited admins, parents, suspended schools and cross-school access. Keep private reasons and unauthorised financial details out of results, errors, audit views and notifications.
- Replace bypassing sale inserts and activation updates in `packages.repo.ts` with reviewed writes. Cover legacy RPCs and direct table permissions. Preserve legitimate pending package requests. Refuse obsolete consequential writes after activation. Keep grants narrow and verify both allowed and refused calls.

### 6. Connect school and parent workflows

- Retire all new staff message entries, including information-only entries in schools with charging off.
  Keep the Parent informed label for app notices and historical records. A new WhatsApp message alone
  cannot clear the two-misses alert. Preserve legitimate late app notice and existing attendance resets.
  Front desk can still correct ordinary attendance. A consequential holiday change goes to an admin
  with the required financial access, even when the operator has Operations edit.

- ⚠ RISK 8 MITIGATION Remove Message time, `record_absence_message` and the staff notice route in `record_absence_notice` for new exemptions. Keep authenticated parent submission and withdrawal, system-timed first Absent marks, valid historical evidence, changing notice terms, late alerts and make-up rules. Test exactly at the deadline and immediately after it using `app_now()` in Singapore time. Add waiver and reversal previews to Lessons.
- ⚠ RISK 8 MITIGATION Check earlier actual attendance at this school in `book_trial` and when marking an advance booking. Include waived regular attendance and paid trials after departure. Allow repeated free trials, absence and cancellation subject to existing restrictions. Cover a correction and concurrent booking. Retain a visible route to resolve an invalid advance booking so the month can still be completed.
- Packages previews backdated sales, activations and extensions, then automatically reallocates eligible open lessons. Preserve the original purchase and carried-over limits, referral handling and restrictions on selling undated packages. Retire expiry conversion in UI and SQL. Inventory Check marked lessons and `draw_previewed_lessons` callers. Retain useful reconciliation through the same preview and remove independent draw choices.
- ⚠ RISK 5 MITIGATION For holiday voids, show recorded attendance and who marked or edited it. Ask staff to verify with those people. Keep unmarked confirmation simple. Scope holiday extension reconciliation to the affected school and apply each package/date once. Include activation and extension removal in the calculation.
- Restore saved marks and remove generated holiday placeholders together. Check the seal and every affected family invoice before changing anything, including previously unmarked children. Honour settlement boundaries and reallocate eligible open lessons normally. A refusal identifies authorised individual cases and leaves attendance, balances, extensions, credits and payroll unchanged.
- ⚠ RISK 5 MITIGATION Prove individual recovery through the actual admin workflow after refusal, including an older billed mark, a spent credit requiring authorised correction, and Recorded after billing through Paid outside or Write off. Verify the resulting audit trail and balance. If a route fails, identify the specific missing recovery and resolve it before relying on that route. Never bypass credit protections.
- ⚠ RISK 6 MITIGATION Align `missed_lesson_costs`, `useMissCosts` and the parent attendance estimate in `lessons.ts` with the shared calculation. Evaluate each hypothetical miss independently. Compare the parent’s forecast, including `told_in_time`, with the initial mark on identical facts. Verify exact requested keys, including the 500-row limit. Missing, invalid or stale results show unavailable. Check a positive amount through authenticated local PostgREST. Show actual past funding, individual rate, deadline, continuing enrolment and how to stop at purchase and expiry.
- ⚠ RISK 9 MITIGATION Put exhausted or expired coverage first in Home’s existing `useTodos` and `todos.ts`. Check previously covered enrolled children by class type and next lesson, grouping siblings sharing coverage. Include contact options. A pending offer or no reply leaves the gap visible. Clear on restored coverage, departure or acknowledgement of individual payment. Keep early warnings separate and refresh counts after relevant writes. Preserve outstanding charges and pending-debit restrictions on departure.
- Add the annual Holidays link and school/year confirmation from 1 January Singapore time, including schools operating on holidays. Confirming changes no lessons, holidays or money. Test year rollover and independent schools. Defer general Home prioritisation.

### 7. Verify and change over safely

- Before any December release, prove a user-authorised revert can preserve and honour new waivers,
  audit history and posted money after new writes. Rehearse a failed 31 December run on a local copy
  with an attended waiver and displaced sibling credit. Require a compatible recovery version with
  matching balances, invoices and waivers. If recovery needs a forward deployment during the hold,
  defer activation and release until after December billing. Never assume an exception to the freeze.

- ⚠ RISK 7 MITIGATION Rehearse expansion, populated upgrade, rollback and reapplication on a private copy. Compare restored function bodies and privileges, rerun old tests and prove a second migration pass changes no financial records. Produce a read-only impact report for all eligible open lessons. Explain every increase and decrease by decision, family, child, lesson and funding source. Require zero unexplained differences and unchanged protected history.
- Run applicable pgTAP, grants, HTTP billing and races, fixed and replayed calendars, Deno twice consecutively, app tests, types, lint and selected browser drivers. Compare timings with baseline. Run integrated suites and repository invariants on the frozen candidate under [verification](../../01_SESSION_WORKFLOW.md#verification). Obtain fresh independent verification and review every commit.
- Respect the billing freeze and December hold. Only an authorised `$deploy` may ship compatible migrations, engine and apps in that order. Verify deployed behaviour and grants. During the authorised quiet window block competing writes, recheck the impact report and atomically apply all eligible open decisions. Keep missed-lesson settings unchanged. Roll back before new writes if required. After new decisions, pause affected writes and use only the rehearsed, authorised recovery during the hold.
- Retire unused interfaces separately. Update guides, feature maps, PRD, backlog and plan index with delivered behaviour. No unapproved nightly or production changes.

## Local verification on 26 December 2026

**Historical baseline.** On 26 December, v1.5.1 was live and the new schema was local.
[Deployments 205–206](../DEPLOYMENT.md) supersede this release status. The allocation
switch and each school’s missed-lesson setting remain separate.

- Ava’s attended waiver, Ben’s redistributed credit and a rejected stale December invoice are covered in
  `supabase/tests/absence_charging.test.sql`. The retry bills the single remaining S$35 lesson, seals the
  month and preserves both the waiver and the credit. This tests a failed invoice attempt using the new
  engine. A separate September rehearsal ran the previous engine (91d9fc04) against an
  attended waiver, Ben’s redistributed credit and an unpaid S$35 lesson. It refused the bill.
  The compatible engine at 1c9f4340 posted S$35, sealed the month and posted nothing on retry.
  The waiver, its audit entry and Ben’s one draw survived. Only the TypeScript engine was
  taken from those revisions. Both ran against the same synthetic database through migration
  `20261226001700`, before the two import guards. Repeat the rehearsal with the exact release
  and recovery builds and their intended database versions. No deployed rollback target is proven.
- On separate local databases the five HTTP cases and both sets of six three-month calendars passed in
  both modes at seeds 27 and 1310118701. The active run exercises the reviewed waiver, the correction
  to Present and a package extension. The existing two sets of 60 database histories remain compatibility
  checks. The active cases have separate assertions. Remote CI has not run on this branch.
  Check the 25-minute backend job limit on the first authorised run. It now includes two more engine passes.
- Four active two-session checks on synthetic families covered the last shared credit, a waiver racing an
  invoice, a seal racing a restore, and package activation racing attendance. A stale bill was refused,
  a sealed holiday stayed intact and the single-credit examples ended with one live draw each.
  These active concurrency checks and the report fixtures ran locally. CI does not repeat them.
  Repeat all four races on the frozen release candidate and retain the commands and outcomes before release.
- On the 350-child timing sample, saving ten marks took about 158 ms compared with 55 ms before.
  Forecasting 16 misses took 22 ms compared with 2 ms. A waiver preview took 66 ms, the coverage list
  360 ms and a whole-day void preview 3.46 s. The old void alone took 0.62 s. The new preview includes
  calculating and undoing the change. Confirmation repeats the calculation. Check larger histories and
  authenticated timeouts before enabling whole-day changes.
- Local checks passed across 5,601 database assertions in 162 files, permission checks for 170 app RPCs, both
  app type checks, Admin (4,550 including the slow test) and the parent and coach app (1,523).
  All 478 engine tests passed twice in each mode. Historical fixtures keep the same weekdays
  and the leap-day boundary while allowing the database to reject unfinished months.
- Five selected Mac browser tests passed with the switch off. Lesson detail passed 32 checks,
  package draws 38, package administration 66, parent attendance 9 and trials 18.
  The existing trials floor is 16. These checks do not exercise active recovery screens.
  A local backup preceded the tests and the stack was returned to its seeded state.

### Changeover procedure and evidence from 26 December

Use the [read-only open lesson report](billing-simplification/open-lesson-impact.sql) on an authorised
isolated local copy before changeover. Apply the candidate migrations to the copy first and
verify `private.billing_release` is empty. The old v1.5.1 schema lacked the required functions.
On the dedicated machine with the standard local container, run
`docker exec -i supabase_db_SwimSync psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres < docs/plans/billing-simplification/open-lesson-impact.sql`
from the candidate checkout. Confirm both result tables printed, even if either has zero rows.
The first returns identifiers and gross lesson amounts. Check projected discounts,
credits, debits and net invoices separately. Keep its output private. Any stop row, missing charge,
unexplained change or difference in protected records blocks activation.

The Docker command is for local rehearsal only. For production use the
[verified read-only method](#required-release-sequence) during the authorised quiet window.
Stop if the method is unavailable or results differ from the approved figures.

The ordinary local database had no eligible lessons. Four synthetic lessons totalled S$70 before and
S$105 afterwards. One uncovered missed lesson accounted for the S$35 increase. All four predictions
matched the allocations. In the never-enabled example all four stayed unchanged. A disputed family
kept its package deduction and showed zero returned value pending review.

The second result lists unresolved, unclaimed and late records, including those outside the
allocation list. A missing applicable absence decision stops review even without a parent link.
Review both outputs. A release row alone does not redistribute existing lessons. Follow the
[changeover checks](../TESTING.md#three-months-of-family-billing) in one quiet window.

The activation trigger rejects conflicting invoiced waivers with `BW001`. It also rejects
a protected package deduction with an old waiver using `BW002`. Both conflicts appear in the second
report. The old import labelled a closed package lesson waived and lost the deduction when
a rain correction was reversed. Resolve each conflict and rehearse on a copy before retrying.
A correct history may require a separate reviewed migration.

An authenticated synthetic administrator confirmed a holiday, received `HD004` on restoring
after closure, reviewed two individual corrections to Present and recorded one S$35 payment
outside SwimSync and one write-off. The two lessons read as settled with the confirmations
logged. This verified the API. The 27 December rehearsal below completed the corresponding active-screen walkthrough, including a spent credit.

Before release, demonstrate a compatible authorised revert after new writes, repeat the comparison for all schools and
obtain release approval. An unresolved family with no local parent cannot simply be reassigned.
A sealed lesson with a missing price cannot be repriced through ordinary class settings. Keep these
cases on hold for individual financial review. If the gates remain open, use the current release for
December billing. Follow [S1](COMMENT_PURGE_PLAN.md) for the environment checks and isolated
fallback. Never clear the switch to undo new financial history.

## Release rehearsal on 27 December 2026

**Historical rehearsal.** The 17 migrations tested here were part of the later expansion.
[Deployments 205–206](../DEPLOYMENT.md) supersede this release status and govern recovery.
Reload all open Admin tabs before activation. Older tabs can omit the lesson count and
earliest date. After activation that omission can cause a settlement refusal.

- On the approved isolated, de-identified billing snapshot, both report outputs and an independent
  comparison by school, family, child, date and lesson agreed. No funding or projected invoice
  changes and no unresolved rows. Discounts, credits and debits did not affect the open charges.
  The simulation applied redistribution in a transaction and rolled it back. The temporary records
  and database were removed. Later fixes affect settlement history and day reviews. The comparison found no missed-lesson decisions to migrate. This snapshot
  cannot stand in for a fresh comparison during the authorised changeover window.
- All seventeen migrations were applied, rolled back and reapplied on synthetic history. Function
  definitions and privileges matched both ways and protected financial records stayed unchanged.
  Concurrent tests covered the last credit, waiver against invoice, seal against holiday restore,
  package activation against attendance, duplicate outside payment and both refund directions.
- With the new rules active on synthetic data, an admin in Chrome voided a day and saw a whole-day
  restore refused. A spent credit blocked the individual correction until the admin voided the
  verified credit note. The paid invoice stayed paid, one debit remained pending for the next bill and the other
  two lessons were settled once through Paid outside SwimSync and Write off. Audit and balance
  checks followed. The tests also cover changes to the displayed lesson count and date range,
  an earlier settlement in an open month, privacy, extra lessons and waived attendance.
  In a closed month a later settlement only covers the lessons linked to it. A newly corrected
  earlier lesson still appears as recorded after billing for the parent and the school.
  A missed lesson covered by an outside payment keeps that exemption when voided and put back as
  a miss. An exemption alone never proves that a later correction to Present was paid. As agreed
  on 27 December, list that attendance separately for admin review unless the original payment
  explicitly covered it. Do not change a closed invoice or add the charge automatically to another.
- On a synthetic school with 450 students and 23,500 marks the old holiday review exceeded
  the eight-second authenticated timeout. Avoiding the large list of attendance IDs and excluding
  unrelated closed months from day reviews preserved all 1,581 preview changes and the original
  confirmation proof. **Timing risk remains open.** The final local preview took 7.05 seconds and
  confirmation took 7.33 against the eight-second limit. Other runs were faster. Hosted performance
  is unknown. Activation affects every school at once. Before relying on this at scale, test preview,
  confirmation and restore on comparable isolated hardware while coaches save marks. Retain the
  timeout and check that a cancelled request leaves no changes. Do not time writes on live families.
- The second report now also stops on an old absence that changed before activation, with a live
  outside payment through that date but no explicit lesson link. On synthetic data an old void
  erased a settled absence and a correction recreated a charge. Investigate before changeover.
  Do not infer attendance payment from a missed-lesson exemption. Do not override the stop.
- A simulated December close rejected a stale invoice. A separate completed-month engine rehearsal
  reproduced the live engine refusing an attended waiver. The engine from `1c9f4340` posted one
  S$35 invoice, kept the waiver, audit and sibling credit, and retries posted nothing. It has the
  same billing logic as this candidate. It is not a previous live version that can be restored.
  No authorised post-activation rollback to an already deployed version has been demonstrated.
- The two report queries can be returned as two JSON arrays in one read-only statement locally.
  The ordinary hosted read-only role lacks execution rights on required private functions.
  Rehearse the complete report using an authorised database operator in a read-only transaction
  before release. Do not broaden app permissions. Repeat in the live quiet window before committing.

**Before activation, resolve partial holidays.** The active roster hides the bulk holiday option and
requires a previous mark to correct a child individually. A class that has no marks cannot be
handled that way when other classes ran. Do not enter false attendance or void the entire day.
Keep the live holiday guide until activation. Before switching, verify a safe individual route
and update the guide to cover extra lessons in day reviews, individual recovery after refusal,
financial permissions and spent credits. The old instructions must remain available until then.

**Known limitation for manual reversals.** No Admin screen reverses a student settlement.
A synthetic direct database reversal of an earlier settlement left a missed lesson marked
as settled through a later, unrelated payment. Do not use a direct reversal for recovery.
Before any such operation, reconcile the individual lesson links and exemption history.
An open month still uses the payment date. The parent can see “Settled separately with the school”
based on the date alone. Check the original payment before relying on this wording.
After closure, check Recorded after billing for attendance missing from the payment. An impact-report stop is an operator gate. The switch
alone does not check every report row.

## Release rehearsal on 28 December 2026

**Local tests before deployment.** This supersedes the 27 December notes on partial holidays, parent
wording, the comparison method and local performance. Keep the shared switch off.

- With review enabled, Holidays offers **Choose classes** alongside the whole-day default.
  The server checks eligibility, staff and financial permissions again on confirmation.
  In Chrome, cancelling the unmarked 11 am class created four holiday marks. Restoring
  just that class removed them. Both 9 am marks stayed Present. Reviewing 9 am showed
  the two individual charges and S$70 invoice effect and required staff confirmation.
  Future classes still running appear for parents and package follow-up. The guide at
  `7162819f` covered both modes during rehearsal. A reviewed closure also hides the lesson from later joiners and
  package reminders. Admins must review the class again as soon as a child joins.
  Until that holiday mark is saved, the last-credit guard can block the next
  attendance save. Mark the closure through Holidays and retry the save. This includes a class with no students when the rest of the day was voided.
  A day with no lessons to mark cannot be confirmed. The class closure covers late
  joiners on whole days voided after the final migration, even before activation.
  No automatic package change follows from joining. The parent now sees a request to check payment for an unlisted
  attendance covered only by the open-month date. Closed months still list it separately.
  The manual database reversal restriction above remains.
- The first tests on 450 synthetic students and 23,500 marks exposed a timeout
  on restore, then a waiting coach timed out entering fresh attendance. Restricting
  the funding query to the family before checking lesson history preserved all 1,798
  eligible rows and the complete 1,171-change restore preview on the same school after
  another ten marks. In the repeat with simultaneous new coach marks, void took 2.83
  seconds to preview and 2.84 to confirm. Two restores and the waiting coach all
  finished in under 3.6 seconds per request. Forced 900 ms confirmation timeouts
  left attendance, closures, balances, credits, audit and review state unchanged.
  A coach committing first saved ten marks and invalidated an older confirmation.
  A separate stress run with the Admin suite, pgTAP and two billing suites competing
  for the same Mac still timed out on a restore preview. Do not infer peak capacity
  from the isolated run. Keep the eight-second limit. Hosted timing is unverified.
  Avoid a whole-school
  change at peak marking time. Check saved state before retrying.
- A local failure between posting and sealing left one invoice. With the expanded database
  retained, the engine from `e9a23653` sealed the completed test month without another
  invoice. Both retries recognised the seal. The invoice was S$35. One attended waiver,
  one audit and the sibling's one live deduction remained. The previous production engine
  refused the same family. In Chrome the earlier compatible Admin showed the one
  invoice, waiver and original audit reason. This used September through the engine and separate pinned
  December/January SQL checks for the unfinished month, stale invoice and retry.

### Required release sequence

Use [round 2, report C](README.md#round-2--product-readiness) to prepare the isolated rehearsal.
It reviews the eight backlog cases against existing evidence. A changed mark test does not cover
a newly payable or missing mark during invoicing. Recheck the two school-specific package readers.
The review grants no activation authority and cannot replace the operator checks below.

1. **Deployment complete.** The operator verified the expanded database, grants, compatible
   invoice engine and both app releases with the switch off. The release records identify both
   recovery builds. Continue with the activation checks below. The earlier rehearsal notes
   describe the state at the time of each test.
2. **Recovery limits.** [Deployment 205](../DEPLOYMENT.md) records a verified build, not a tested
   restore during the freeze. Unless a permitted recovery path has been demonstrated without
   a forward fix during the hold, defer activation until December billing is complete. After activation never revert to v1.5.1, clear the switch
   or remove the expanded schema. Pause affected writes, obtain explicit recovery approval
   and use only the verified recovery components. Both releases share engine v56. Reverting
   the apps cannot repair a shared engine defect. Keep holiday writes paused and isolate
   the older family schedule and estimates. They can hide running lessons or show cancelled
   classes. Reconcile invoices, seals, credits and waivers before retrying.
3. Before activation, follow the [guide checklist](../../SwimSyncDocs/WRITING.md#before-switching-on-reviewed-billing).
   Verify that the live guide covers class selection and recovery alongside the current
   instructions. Keep both routes available during the changeover.
   Check every school's upcoming holidays, including today in Singapore.
   For each date, confirm which classes will run and which have already been voided.
   A listed date alone will no longer hide a lesson. Arrange for the school to void
   confirmed closures in advance. Check for any holiday voided before migration
   `20261228001000`. Those dates have no reliable class scope. Verify their rosters
   and resolve any gaps before activation. Do not infer scope from individual marks. If only some classes will run, keep the date under
   review until the school can safely mark the right classes. Never cancel a whole day
   to resolve a partial closure. Hold activation for any unconfirmed date. Recheck
   the list under the write pause. No future dates were listed at the 28 December check.

   Check previously voided classes across all dates, including every open month and
   any newly scheduled lessons. On the expanded schema run this as the read-only
   operator in a private terminal. Keep identifiers out of logs. Repeat under the
   write pause. The billing report in step 4 does not check class closures.

   ```bash
   scripts/prod-query-ro.sh "SELECT c.tenant_id, s.session_date, s.start_time, s.class_id,
          h.session_id IS NOT NULL AS recorded,
          h.session_id IS NOT NULL AND (count(a.id) = 0 OR bool_or(a.status = 'holiday')) AS closed,
          count(a.id) FILTER (WHERE a.status = 'holiday') AS holiday_marks,
          count(a.id) FILTER (WHERE a.status <> 'holiday') AS other_marks
   FROM public.lesson_sessions s
   JOIN public.classes c ON c.id = s.class_id
   LEFT JOIN private.holiday_sessions h ON h.session_id = s.id
   LEFT JOIN public.attendance a ON a.lesson_session_id = s.id
   GROUP BY c.tenant_id, s.session_date, s.start_time, s.class_id, h.session_id, s.id
   HAVING h.session_id IS NOT NULL OR bool_or(a.status = 'holiday')
   ORDER BY c.tenant_id, s.session_date, s.start_time, s.class_id"
   ```

   Compare this list with each school's timetable, holiday records and coach
   confirmations. The query lists recorded closures and sessions with holiday marks.
   It cannot identify an unrecorded empty cancellation. Check those with the school.
   `recorded` indicates a stored closure. `closed` mirrors `private.holiday_session_closed`
   and determines whether a later joiner without a mark is covered. Check empty and
   mixed classes individually. A first save containing Present and Holiday together
   in a previously empty cancelled class keeps it closed. Saving only Present clears
   that empty closure. A later individual holiday does not reinstate it.

   **Before activation, Restore affects the whole day. Never use it to reopen one
   class.** Hold activation on missing access, incomplete results or conflicts.
   Never invent attendance, erase a valid individual holiday or edit closure rows
   directly. If a genuine holiday or an empty class prevents a safe reopening, defer
   activation and request a separately reviewed and authorised correction procedure
   or code change. Repeat the checks after any correction.
4. During a separately authorised quiet window stop competing writes. Run the fixed
   report once as the read-only operator on the expanded schema before activation.
   Use a private operator terminal and keep identifiers out of logs and source control.

   ```bash
   scripts/prod-query-ro.sh 'select private.billing_changeover_report() as report'
   ```

   Require one complete JSON result, all schools (including schools without eligible lessons),
   and both arrays. Match `lesson_count` to `lessons` and `issue_count` to `issues`.
   Stop on any issue, any stop decision in lessons, missing charges, incomplete output,
   unexplained difference or change to protected history. Compare family totals and net
   invoices as described above. The fixed report uses the two queries from
   `billing-simplification/open-lesson-impact.sql` in one snapshot. A local rehearsal as
   `supabase_read_only_user` succeeded before activation and refused afterwards. App roles
   cannot run it. Both production reads on 28 December succeeded. Repeat during the pause.
5. **Do not activate from the start of the 31 December full run until December is billed.**
   Before any earlier activation, verify recovery and reviewed mode under [S1](COMMENT_PURGE_PLAN.md).
   Obtain explicit activation approval and repeat the checks under the write pause.
   Follow the [single-transaction changeover](../TESTING.md#three-months-of-family-billing).
   Enabling the switch alone leaves earlier allocations unchanged. Redistribute open lessons for
   every affected student in every school and compare with the approved preview before committing.
   Roll back on any discrepancy. Reload all open tabs. Keep each school's missed-lesson setting unchanged.
   The full 31 December run must cover the exact live version.

### Known limits after activation

- On partial holidays, check a previously empty class once a child joins. Whole-day cancellation
  covers empty scheduled classes, but the picker needs a roster or an existing closure.
- An incomplete holiday response can trigger a warning even without a listed holiday. Costs
  remain unavailable until the check succeeds. For a blocked credit, use the class and date
  from the attendance error. Admin review shows general guidance.

### Pre-commit gate

**Highest-value checks**

- [ ] Agreed family outcomes reconcile exactly. No duplicate funding, lost credit, changed protected history or waiver-driven pay change.
- [ ] Stale confirmations, incomplete invoices, unsafe seals and unauthorised writes fail atomically. Individual recovery works.

**Remaining checks**

- [ ] Applicable decisions have focused failing-before and passing-after evidence, preserved coverage floors and green relevant suites.
- [ ] Applicable migration, permission, race, forecast, reminder and timing checks pass. Required independent verification and `$commit-review` findings are resolved.

An unchecked applicable item blocks the commit.
