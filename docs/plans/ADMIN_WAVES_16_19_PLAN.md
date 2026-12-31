# Waves 16–19 execution plan

2026-12-20 · Status in [plan index](README.md). Product decisions and scope live in [BACKLOG](../../BACKLOG.md#decisions-settled-2026-12-20). Wave 16 shipped in v1.2.0, Wave 17 B1 by v1.2.4 and Wave 18 in v1.3.2 and v1.4.0. B2, B3 and Wave 19 remain.

## Start or resume

Use `$session-start`. Read CLAUDE.md, HANDOVER §9, the current backlog item and matching maps from `features/INDEX.tsv`, including Gotchas. Inspect status, worktrees, HEAD, `origin/main`, open migration, latest scheduled nightly and issue #29. Check code and tests for prior work. Preserve local commits and inspect the complete outgoing range before any push. Reading this plan grants no deployment authority.

Start at T0 on a new wave sequence. Otherwise reconcile the cursor with Git first. At close record the cursor in HANDOVER §9 with completed IDs, commits, evidence, unfinished owner and branch, remaining gates, next ready ID and pending decisions. On resume verify against Git and deployed behaviour. A missing backlog row alone cannot establish delivery.

## Dispatch protocol

For explicitly requested parallel implementation use [parallel-build](../../.claude/skills/parallel-build/SKILL.md) with one coordinator and up to three concurrent workers within client capacity. Treat A, B and C as responsibilities. Keep stable engineers across the wave. Renew ownership for each assignment and overlap independent UI pages using [isolated candidates](../../.claude/skills/parallel-build/candidates.md). Handle trivial work directly. Follow [verification](../../01_SESSION_WORKFLOW.md#verification) for solo and parallel work. Keep `plan-reviewer` for plans.

Use a short local branch per integration batch. Keep each page independently tested, reviewed and committed. Group typically 3–5 similar low-risk UI conversions on stable interfaces. Separate shared components, permission changes, billing and root migrations for focused review. Each brief names ID, base SHA, exclusive files, forbidden paths, dependencies, acceptance tests and stop conditions. Agents return changed files, test evidence and unresolved decisions. Root owns shared interfaces, routes, manifests, fixtures, shared drivers, generated files, docs, Git and releases.

**⚠ RISK 5 MITIGATION** Pin interfaces before parallel edits. Separate test and implementation files. Stop on overlap, foreign edits, unexpected HEAD or a shared change. When isolation is uncertain, have agents return proposed diffs read-only. Freeze each candidate during its review. Other isolated candidates may progress. Join batch writers, inspect the combined diff and freeze integration through verification. Keep future changes out of the release tree.

Use `$worktree-start` and `$worktree-close` for separate sessions. Keep shared browser and database operations exclusive. When required by [Local UAT](../../01_SESSION_WORKFLOW.md#local-uat), driver runs reset the database and require no sibling worktree. Coordinate any existing sibling with its owner. Never force-remove, bypass or reset beside one. Assign one owner for DB, ports, Mailpit and drivers. An overnight worktree blocks DB work, servers and drivers until user-directed morning cleanup.

For each ID take the smallest end-to-end slice. Prove regression tests fail without the fix and pass with it. When blocked take another eligible task. H, P0 and the B0 extension inspection can start independently of T0. Follow [project constraints](../../.claude/skills/parallel-build/project.md) for local checkpoints and recovery. Release and verify one change before shipping another unless the user explicitly authorises a grouped release. Preserve wave stop points.

## T0–T3 · Wave 16

Shipped on 2026-12-21. See the [archived inventory](archive/ADMIN_TABLES_T0.md) and HANDOVER §9 for regression follow-up.

### T0 · Inventory and query contract

Inventory all admin data tables, including nested and platform lists. Record source, role scope, row identity, displayed sort semantics, filters, limits, totals and exports. Trace `Table.tsx`, `tableSearch.ts`, `tableSort.ts` and `csv.ts`. Pilot Students. Root fixes query and result types and decides any RPC before UI. A owns the query adapter, B pager and filters, C parity tests. Preserve unmigrated consumers.

**⚠ RISK 2 MITIGATION** Enforce scope in SQL for rows, counts, choices and exports. Allowlist query fields and exercise literal search punctuation. Test direct requests across two tenants, distinct families, platform and tenant roles, None/View/Edit and revoked access. Include authorised matching rows so denial tests cannot pass on an empty fixture.

### T1 · Students pilot

Keep search and field selectors. Combine search with Excel-style filters on every data column. Match any selected value within a column and all filtered columns. Show active state and Clear all. Resolve choices across authorised matches, distinguishing namesakes by ID. Keep frequent shortcuts and consolidate duplicate controls.

**⚠ RISK 4 MITIGATION** Filter and sort in the database before paging. Keep the 1,000-row API limit. Use a unique tie-breaker and disable client re-sorting of server pages. Compare both directions against blank-last, numeric, label, weekday and SGT semantics. Assert exact ordered IDs, range and count past 1,000. Reset on changes, ignore stale responses and test empty results, failed loads and deletion of the last row on a page.

### T2 · Rollout and CSV

Migrate one page per slice. A owns page DAO, B domain and UI, C tests. Preserve role shortcuts and existing totals’ scopes. Match invoice IDs by child separately, then hydrate all siblings for reminders and exports. Include invoices, credit notes and attendance.

**⚠ RISK 4 MITIGATION** Reuse the ordered query for batched CSV. Keep existing single-response truncation protection for legacy callers. Add a complete-export path retaining `toCsv` quoting, formula protection and UTF-8 download. Test 999, 1,000, 1,001 and multiple full batches, duplicate labels, ties, missing embeds and overlapping parents. Compare exact IDs and totals against independent expectations. Use a consistent snapshot or detect source changes and abort. A failed batch, incomplete hydration or lost access must produce no partial file.

### T3 · Defaults and layout · H independent

**⚠ RISK 7 MITIGATION** After catalogue filters land, default to active packages and offer Show retired. Fit Credit Notes and Packages held at 1280px with filters visible and actions reachable. H moves Remove and Clear into Holidays and Substitutes menus, retaining one primary action. Run geometry and `rowAction` coverage across role states. Inspect hidden details through `cellDetails`. Close T3 when the inventory has no gaps.

## B0–B3 · Wave 17

### B0 · Decisions and extension review

Inspect Packages held → Extend, discoverability, optional reason and audit trail. A traces marking and corrections, B ad-hoc billing, credits and wages, C parent notice and make-ups.

**⚠ RISK 1 MITIGATION** Before money changes document examples and resolve only open decisions around business defaults, activation date, notice evidence and correction rights, sealed months, trial and make-up no-shows, wages, exhausted or competing purchases and cancellation/rebooking. Trace PRD §§7.6–8, 7.13, 7.16 and 7.20 and tests assuming absence always reverses a charge.

#### B0 decisions settled 2026-12-22

Agreed with the user.

| Topic | Decision |
|---|---|
| Setting | One on/off setting per business, off by default, with the notice period in hours. A popup confirms each change. Keep every change with its time and actor. Changing it needs both Billing edit and Packages edit (settled 2026-12-22). |
| When it applies | Charge a miss only if the setting was on from that lesson's notice deadline until its start. Turning it on after the deadline or off before the start means no charge. |
| Recording notice | Notice means the child will not attend. Parents and admins with Operations edit may record it. The user removed the lesson's coach on 2026-12-23. |
| Undoing a charge | Billing edit for ad-hoc, Packages edit for a credit. A reason is required. Once a miss is charged, adding or backdating notice so that it was in time counts as undoing the charge and needs the same permission. Late notice keeps the charge. |
| Package used up or expired | A no-show is free. If the child attends without a new package, that lesson bills as ad-hoc and the normal rule applies from then on. |
| Trials and make-ups | Trial no-shows are never charged. Make-up no-shows follow the normal rule. |
| Coach pay | Separate from family charges. When nobody attended because all were absent or it rained, ask the coach "Were you there for this lesson?" Yes means paid and No means unpaid, for rain too. The answer replaces the business's *rain pays coach* setting. Do not ask when the admin or coach cancelled. Wages edit may change the answer. |
| Lesson moved after notice | Changed by the user 2026-12-22 to keep it simple. Notice covers one lesson on one date and does not move. Nobody is charged for the cancelled date, and the new date needs its own notice. Judge notice against the start scheduled when it was given. |
| Charge excused later | An invoiced ad-hoc miss gets a credit note. A package miss returns its credit to that package. Never both. |
| Chargeable after the month closed | Do not bill it automatically. Show it in the unbilled lessons report. |
| No parent account | Do not charge. A charge would hold the month open. |
| Set all to Absent | No extra confirmation. |
| Notice period changed | A lesson uses the shortest period in force between its earliest deadline under any of those periods and its start, so no change or series of changes makes a family late. |
| Repeated misses without notice | Changed by the user 2026-12-22 to keep it simple. After 2 in a row, only alert the admin, on the to-do list and beside the student with a filter. Keep charging every miss by the normal rule until the admin acts, such as removing the child from the class. A miss with notice never counts. |
| Marked absent early | A child marked absent before the notice deadline counts as notice given in time. |
| Shared last credit | Lesson time decides, not marking order. The earlier lesson uses it, even when that is a charged miss and a sibling's later lesson then bills ad-hoc. At the same start time, the child who attended uses it and the miss is free. |
| Used up packages | Judge per class category. A Private lesson attended ad-hoc does not make a Group no-show chargeable. |
| Credit returned by a correction | Do not redraw a later lesson automatically. Say the credit was returned and point to *Check marked lessons*, which can use it for a later lesson not yet invoiced. **Changed by the user 2026-12-25 for schools that charge for missed lessons:** the next lesson in order uses it by itself. See [Lesson order](LESSON_ORDER_PLAN.md). |

**Alert details, agreed 2026-12-22**

- Count misses per child and class. The alert clears by itself when the child attends, the family gives notice, even late, or the child leaves the class. A rained off or cancelled lesson neither adds to the count nor restarts it.
- The to-do line names the children and opens Students showing only them.
- Show the alert only for businesses with the setting on.
- The coach question ships separately, after the family charges.

**Findings to build on**

- Lessons before the coach question launches keep the pay rule they had, including *rain pays coach*. Never read a missing answer as No. Show unanswered lessons on Wages so they are settled before paying.
- Notice corrected later may make a charged miss free, but must never charge a miss that was free.
- Bind the coach's answer to the coach it pays. If a substitute is added or removed afterwards, ask again.
- Siblings can share one last credit. Mark a 9am absence at 8am, then a sibling present at 11am, and check the bill is the same in either order.
- Test the notice period with an increase, a decrease and several increases in a row.
- Today's lesson can be marked before it starts. Decide the charge again if the setting changes before the lesson starts.
- Marks can arrive out of order. When an earlier mark changes what would pay for a later miss, re-decide the later misses in lesson order in months still open. Include siblings who share the package. Test both directions. Returning a credit does not redraw a later attended lesson already marked ad-hoc (settled above, and changed 2026-12-25 for schools that charge). Aim for the same balances and invoices whichever lesson is marked first. Closed months follow the table above.
- No absence stores a charge decision or its package today. B2 needs one saved decision per absence. B3 needs its package.
- Draw and credit note triggers act on a changed attendance status. Correcting a notice time leaves the status unchanged, so it needs its own path.
- An active package must have an expiry, and comparisons with a null expiry drop the row. Check all 20 database functions that read `expires_on`.
- `session_pay_overrides` already stores a pay decision per lesson and `session_pays_coach()` reads it. No screen writes it. It allows Wages edit only, so the coach's answer needs its own route. Keep that answer separate from an admin override and use it only while nobody attended, so correcting a child to present restores normal pay.
- `billableStatuses.drift.test.ts` and `package_draw_at_marking.test.sql` (16) pin that an absence never charges or blocks.

### B1 · Compatible coverage

Follow the reviewed [B1 plan](WAVE17_B1_PACKAGE_EXPIRY_PLAN.md).

**⚠ RISK 3 MITIGATION** Root lands compatible coverage first. Preserve existing dated purchases, starts, categories, child eligibility, balances and locked rates. Select earliest eligible expiry then undated, with deterministic ties. Test mixed purchases, holiday, cancellation, renewal and refund paths. Update readers including `familyLessonsByParent`, which currently drops null expiry. Verify positive balances through authenticated parent reads and both apps. Skip expiry reminders for undated purchases. Keep new products disabled until B2 works.

After expiry rules land, offer whole weeks or an exact later end date for a dated purchase. Assert only that purchase changes and the audit records the change. Show the saved reason and the database's refusal. After extending, ask about lessons already marked that the new end date covers. Limit both the preview and the draw to dates after the old expiry up to the new one. The existing *Check marked lessons* draw covers every eligible lesson since the package started, including ones the admin chose to keep ad-hoc, so do not reuse it unchanged.

### B2 · Notice and charging

Follow the approved [B2 plan](WAVE17_B2_ABSENCE_CHARGES_PLAN.md). The cases below are its test list.

A owns parent self-service, B staff entry, C tests. Root owns shared rules. Show consequences at package creation. Enable only after both inputs work. Record child, lesson, actor, receipt time including contact recorded by staff, recording time and applicable terms. Notice never marks attendance.

Identify a scheduled occurrence by business, child, class and Singapore lesson date. Verify eligibility without requiring or creating a lesson session. Test next week's regular lesson before attendance exists and a scheduled extra lesson. Capture the scheduled start when notice is received. Notice does not move to a rescheduled date (settled above). Test that case.

**⚠ RISK 1 MITIGATION** Resolve lesson-date coverage and apply one business threshold in hours against scheduled start. Test immediately before, at and after cutoff in SGT. At cutoff is timely. A dated absence always keeps credit. Timely notice avoids undated and ad-hoc charges. Late or missing notice costs exactly one undated credit or one ad-hoc charge unless a B0 rule makes the miss free, such as a used up package. Repeated misses are never free. Keep the mark absent and school cancellations separate.

Use the same charge decision in `orderingGuard.ts` and `domain/tally.ts` under `supabase/functions/generate-invoices/`. Never make all absences billable. With only late chargeable ad-hoc absences in month M, assert M+1 is blocked until M is billed, then verify exactly one charge per qualifying miss. Repeat with only excused absences and assert no block or charge.

Inspect current DB bodies before changing billability. Test `unbilled_sealed_lessons` for a missing charge in a sealed month, `guard_package_draw_order` for an undated debit, and the credit-note trigger for a billed present corrected to chargeable versus excused absence. Test both apps’ `mayHaveIssuedCreditNote` helpers and update `billableStatuses.drift.test.ts` to guard the shared decision.

Persist the decision atomically with any immediate financial effect and have monthly billing consume that decision once. Race repeated saves and corrections. Assert balances, invoices, credit notes, payouts and prior months after each transition. Later settings changes cannot reprice past lessons. Preserve marking, completed-month and seal guards with no bypass. Pause activation on any mismatch.

### B3 · Post-expiry make-up

[Round 2, report D](README.md#round-2--product-readiness) compares one form with three steps.
Check both billing modes and preserve ordinary expiry and protected history.

**Decided by the owner, 31 December 2026:**
- **Booking:** three steps, check the miss, pick a lesson, confirm. Keep a short summary on every step with the child,
  the missed lesson, the old package's lessons left and its expiry.
- **Who:** an admin with Edit on both Operations and Packages. Tell anyone else to ask one. Normal make-ups don't change.
- **Credit gone before the child swims:** save Present and pay the coach. Block that month's billing until an admin chooses the
  new package, a normal charge or the school. Never take from the new package or charge automatically. Don't reserve the credit at booking.
  A closed month can't be blocked. If a late correction to Present lands in one, never reopen it. Prove the lesson reaches
  *Recorded after billing*. Also cover a family already invoiced while the month is still open, because a retry skips them.
- **No-show:** the credit isn't used. An admin can approve another booking by the same deadline. If the school cancels the
  make-up, the admin can also set a new deadline.

**Ask the owner before building:**
- Does choosing a normal charge or the school also need Billing Edit? The rule above covers booking only.
- In a school that charges for missed lessons, does a no-show at the make-up cost the family anything?

**⚠ RISK 3 MITIGATION** After B2 link one admin-approved booking to the miss, original dated purchase and deadline. Enforce unique use and check lesson date against deadline. Draw one remaining original credit atomically on attendance even with a renewal. Leave expiry and other credits unchanged. Test simultaneous bookings, exhausted balance, deadline boundaries, cancellation and rebooking. A charged absence requires admin waiver or restoration for free replacement. Otherwise charge separately. On failure pause new exceptions and reconcile existing obligations.

## P0–P2 · Wave 18

P0 traces assessment, Students, roster and child-profile writers. Resolve correction visibility and publication workflow before writes.

**⚠ RISK 6 MITIGATION** P1 root records official dated changes early, preserving current grades and admin control of grades, promotions and corrections. Keep coach observations separate. Distinguish effective date from recording time. Test corrections, same-day changes and later promotions against earlier dates. Never invent historical dates.

P2 assigns A coach observations, B admin timeline and review, C parent timeline. Integrate separately after P1. Serialize Students with T1 and child-profile with B2.

**⚠ RISK 2 MITIGATION** Admins see dated coach updates immediately. Require admin review before parent publication. Test direct reads and writes across roles, families, businesses and revoked access with a coach who is not also admin. Prove published results visible and drafts inaccessible. Compare assessments and level changes over time before enabling publication.

## E · Wave 19

After T2 Attendance, B rules and P1 history stabilise, reuse the shared export path.
[Round 2, report D](README.md#round-2--product-readiness) includes a fictional 14-column sample.
Payment model means how that lesson was actually paid (owner, 31 December). See the [backlog item](../../BACKLOG.md#attendance-log-csv-by-student-and-lesson--m-2026-12-20).
Verify field access and reject incomplete exports.

**⚠ RISK 4 MITIGATION** Assert one row per student ID and lesson identity, preserving filters and order. Retain Class title and Coach including cover and shadows. Include Student name, Payment model, Class type, Swimming level, `classId`, Location, Lesson day, Start time, End time, Date, Attendance and Remarks. Use official lesson-date level, blank when unknown. Compare exact IDs, marks, payment models, remarks and totals across boundaries, same-day lessons, namesakes and later promotions.

## Integration and release

**⚠ RISK 5 MITIGATION** Root alone authors one migration at a time on `db/…`. Read current database function bodies, preserve deployed signatures, use expand/contract, explicit grants, RLS and generated types. Verify pending migrations before deployment. Land schema before dependent code. Keep pgTAP, grant checks, type drift checks and consecutive Deno runs where applicable. Wave 16 completion is an explicitly requested [integrated milestone](../../01_SESSION_WORKFLOW.md#release-and-milestone-verification). Check all 35 tables and their interactions, including T3 geometry and action visibility. These are explicit visual acceptance criteria under [Local UAT](../../01_SESSION_WORKFLOW.md#local-uat). Reuse existing evidence where valid.

Follow HANDOVER §9 and `$deploy` with trusted active hooks. Apply migrations, named functions then apps. Verify served changes, function versions and remote grant dump where relevant. After an authorised wave release follow the [full regression procedure](../../01_SESSION_WORKFLOW.md#post-deploy-nightly). No full nightly without explicit request. Stop on regression, preserve data and use reviewed forward fixes. Update PRD, both backlog locations and cursor via `$update-docs`.

The user moved the freeze to 2027-01-01 on 2026-12-22. [Standing rule S1](COMMENT_PURGE_PLAN.md) holds the limits. Only the user changes the freeze file. Never bypass the automated freeze. Preserve December verification and continue eligible work.

Classify the entire outgoing diff with `scripts/lib/billing-paths.txt` and `scripts/check-billing-freeze.sh`. The freeze includes every migration (even T0/T1 query work and P1 history), T2 Invoices, Credit Notes, Packages and Attendance, T3 package and credit note changes, B1–B3 billing paths and E Attendance. Check shared dependencies and lockfiles too. Continue read-only T0, B0 and P0 discovery or eligible changes such as H while releases are blocked.

## Pre-commit gate

Block on any unmet applicable box.

- [ ] **Money** — exact charges, balances, corrections, concurrency and seals proven.
- [ ] **Access** — authorised results present and forbidden rows, drafts and actions denied.
- [ ] **Completeness** — independent ordered IDs and totals match, failed export produces no file.
- [ ] Exclusive paths, prerequisites, integrated diff, red/green evidence and recovery verified.
- [ ] No unresolved business decision affects this slice. Review and release checks assigned.
