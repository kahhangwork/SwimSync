# SwimChapter — Test catalog and UI drivers (§5)

Follow [verification](../01_SESSION_WORKFLOW.md#verification), [Local UAT](../01_SESSION_WORKFLOW.md#local-uat) and [post-deploy regression](../01_SESSION_WORKFLOW.md#post-deploy-nightly).

_Split out of `HANDOVER.md` on 2026-07-26. This is the **catalog**: what each suite covers
and which UI driver proves what. The **commands** for running them live in
`LOCAL_DEV_GUIDE.md`._

> **The test runner is the fact; the counts below are the hint.** Any number here is true
> as of the date beside it and drifts the moment a suite is added. `supabase test db`,
> `supabase/functions/generate-invoices/test.sh`, and `npm test` in each app are the
> authority.

> **The section numbers here are load-bearing.** They are cited by bare number
> (`§7.41`, `§6`) from **781 places** across this repo — including inside **applied
> migrations** and Playwright drivers, where they can never be corrected. So: items keep
> their numbers forever. Append new ones at the end, never renumber, never reuse a retired
> number, and strike a dead item in place rather than deleting it.


> **Resolving a section number you see cited anywhere:**
> §3 → `HANDOVER.md` · §5 → `docs/TESTING.md` · §6 → `docs/ARCHITECTURE.md` ·
> §7 → `docs/GOTCHA_INDEX.md` · §8 → `HANDOVER.md` (session log) · §9 → `HANDOVER.md` ·
> §10, §12 → `docs/ARCHITECTURE.md` · §11 → `docs/DEPLOYMENT.md`.
> A bare `§11.6`-style number inside a PRD sentence means the **PRD's** §11 (edge cases) —
> check which document the sentence is about before following it.

---

> **Old screen names in this file.** Entries before 2026-12-24 describe the apps as they were. Coach: *Schedule* and *Needs marking* are now **Today** and
> **Week**, *Classes* and *My Pay* lost their tabs, *Settings* is **Me**, and *Set all* is **All present / All absent / Rained out**. Parent: *Attendance* is
> **Lessons**, *Billing* is **Payments**, *Profile* is **Account**, and paying or opening an invoice is a popup. The drivers named here were rewritten for the
> new screens with their check counts kept; `driver-check-floors.tsv` holds today's counts and the driver itself is the fact.

## 5. Running the tests

Backend integration tests run against the **local** stack (prereq:
`supabase start`) and are hermetic (self-seed + roll back / tear down). Frontend
tests are plain unit/component tests (no stack needed). All four suites — plus a
`tsc --noEmit` typecheck of **both** apps — run in CI on push/PR to `main`
(`.github/workflows/ci.yml`).

```bash
# Backend — Database tests (pgTAP): triggers, RLS, constraints, §11 edge cases
supabase test db                                  # 397 tests across 22 files

# Backend — Function tests (Deno): billing math, credit + package ledgers, emails
supabase/functions/generate-invoices/test.sh      # 108 tests; needs deno (brew install deno)

# Frontend — Admin (Next/React) component + logic tests (vitest)
cd SwimChapterAdmin && npm test                       # 151 tests

# Frontend — Mobile (Expo/RN) unit tests (jest-expo)
cd SwimChapterApp && npm test                         # 91 tests

# Either frontend suite in another zone — CI runs both apps under these two as well as UTC
TEST_TZ=Pacific/Auckland npm test                  # ahead of UTC
TEST_TZ=America/Los_Angeles npm test               # behind UTC
```

**Time zones (2026-12-15).** The unit suites pin `TZ=UTC` unless `TEST_TZ` is set; CI's `frontend-tests` runs each suite
three times (UTC, Auckland, Los Angeles), the admin one on a runner per zone. Each zone catches a different date bug: Auckland a formatter that gained
an SGT `timeZone`, Los Angeles one that lost its `timeZone: "UTC"`. `lib/testTimezone.drift.test.ts` (both apps)
asserts the runtime zone is the pinned one.

**React slowed down (2026-12-24).** `npm run test:slow` in `SwimChapterAdmin` runs the same suite with React's work 25 ms late
(`lib/slowEffects.ts`), and CI runs it as its own job. A test that fails only there acts before the page has sent its request:
wait for the request, not the text.

**Starting the database in CI (2026-12-22).** Push CI starts it through `scripts/ci-supabase-start.sh`, which retries only a
busy port, up to three attempts, and prints the sockets holding it. Any other start failure is red at once.
**Testing a change to `ci.yml`:** open a draft pull request. CI runs there without a push to `main`. Do not press Merge on
GitHub, because that deploys the apps without `/deploy`.

**Fence rules (2026-12-15).** `SwimChapterApp/lib/fenceRules.drift.test.ts` holds source rules that used to be comments
(coach app never touches money, `Alert.alert` allowlist, no cross-feature imports, dao repos return the builder, …).
`scripts/check-fence-guard.sh` (repo-invariants) refuses a push that deletes or edits a fence comment that is not
closed in `docs/plans/FENCE_RULINGS.tsv` (`COMMENT_PURGE_PLAN.md`, Phase 4 results). Each `enforced` row names the
test and the mutation that turns it red (2026-12-16: 321 enforced rows across both apps and pgTAP, incl.
`supabase/tests/link_invited_parent.test.sql`).

**Full test catalog** (all suites are hermetic — self-seed + roll back / tear down):

_pgTAP DB tests — `supabase/tests/*.test.sql` (run by `supabase test db`):_

| File | Covers |
|------|--------|
| `level_table.test.sql` | Level and skill choices, ordered skill details, equal order numbers resolved by Assessment label order then ID, current and former students, global next order and tenant isolation |
| `location_table.test.sql` | Location filters, active and retired class counts, archive exclusion, next order, tenant isolation and paging beyond 1,000 |
| `wrong_person_refused.test.sql` (177) | 34 admin functions called as another school's admin, a view-only admin, the class's own coach, another coach and a parent, each checked by its refusal message. Three calls are left out because that person may make them: `preview_package_price` for the view-only admin, `close_student_enrolment` and `set_students_active` for the class's own coach. Plus five table rules (invoices, packages, settlements, make-up and trial bookings) |
| `history_table.test.sql` | SGT date boundaries, hidden actors, changed fields, tenant access, exact order across 1,001 tied timestamps |
| `holiday_table.test.sql` | Holiday dates, namesakes and voided attendance counts across pages, roles and tenants, including 1,001 dates |
| `coach_table.test.sql` | Coach access, disabled status, namesakes, complete active class lists, filter choices and page boundaries |
| `class_table.test.sql` (73) | A role without Pricing gets no class price and can't sort or filter by it. Active and retired scope, coach and location choices, weekday and numeric sorts, enrolments, upcoming trials and 1,001 tied classes |
| `one_parent_per_child.test.sql` | Reject second parent links by insert, update or merge. Allow unclaimed students, siblings, repeated invitations and relinking after unlinking |
| `parent_table.test.sql` | Family visibility, inactive scope, linked children, payment permissions and 1,002 ordered rows. Refreshes statistics after the bulk insert, or the query can stall (DEPLOYMENT #168) |
| `unassigned_table.test.sql` | Trial exclusions at 00:30 SGT, namesakes, shared sibling balances, access changes and 1,001 tied students. Refreshes statistics after the bulk insert (DEPLOYMENT #169) |
| `package_product_table.test.sql` | Package permissions, non-cancelled holder counts, active scope, named choices and 1,002 tied products |
| `package_purchase_table.test.sql` | Pending and superseded ordering, 1,001 held ties, scoped student and parent choices, discounted prices, carried-over dates and refund reversal |
| `constraints.test.sql` (12) | one-invoice-per-parent-per-month, one active enrolment per student **PER CLASS** (plus the positive case — a second, non-overlapping class is allowed — and the overlap refusal; the old wording said "two active class enrolments" and would have gone on passing while describing a rule Wave 2 deleted, because the statement re-inserts the SAME class), positive-only credit applications, **never-negative credit notes** (3a/3b; 3c pins that correcting a S$0 lesson still issues a S$0 note — the reason the check is `>= 0`, 2026-11-18), credit notes immutable to app roles — that last one asserts a **`42501`** now, not a silent zero-row UPDATE: since `20260804000600` the grant is gone as well as the policy, so the privilege check fails first (§7.88) |
| `credit_note_trigger.test.sql` (11) | the `handle_attendance_update` auto credit-note trigger (billable→non-billable on an invoiced lesson); **11.6** the correction leaves the original invoice intact (not modified/deleted) and the note links back to it |
| `credit_note_double_credit.test.sql` (15) | the symmetric ledger (`20260818000100`, §8.68): a re-toggled correction reuses ONE note (never a second, so no doubled credit), `absent→present` voids an undrawn note and returns the balance, un-correcting an already-DRAWN credit RAISEs `CN001`, and `UNIQUE(invoice_item_id)` rejects a manual duplicate. RED-proven against the pre-fix trigger (tests 5-7); the raw $60 double was reproduced separately (pre-fix trigger + no index) |
| `credit_drawdown.test.sql` (§8.69) | `apply_credit_to_invoice` (`20260818000200`): FIFO order across notes, partial draw leaves the note `available` with the remainder, full draw flips `applied` + stamps, cap by balance and by `p_max`, a `reversed` note is never drawn, the self-heal branch, tenant scoping, balance never negative, and **idempotency** — a second call for the same invoice draws $0 and moves the balance once (RED against a non-idempotent body) |
| `create_invoice_with_items.test.sql` (§8.200) | the atomic invoice write (`20261216000100`): one bad line item or a failing credit step leaves no invoice row, empty and NULL item lists refused, gross = sum of items, credit backed by real draws, second invoice for the month refused, `service_role` only. The engine half is `seal.test.ts` "a failed invoice write leaves NOTHING behind" |
| `void_credit_note.test.sql` (§8.69, updated §8.83) | the admin void (`20260818000300`): undrawn void, drawn void, partial draw, refusals, the **`CN001` exit end-to-end**, **re-toggle after void**, `payment_records` unchanged, `credit_applied == SUM(non-reversed applications)`. **Updated for partial-payment (`20260822000100`):** a void against a PAID invoice now POSTS A DEBIT (`debit_balance += amount`, application `debited_at`, invoice left paid) instead of reopening it |
| `partial_payment.test.sql` (17, §8.83; scenario 4 updated §8.84) | partial-payment via `debit_balance` (`20260822000100`, §7.206): `apply_credit_to_invoice` folds a pure debit (`net = gross + debit`), NETS credit against debit (50 credit + 30 debit on a 20 invoice → net 0, both cleared), idempotency (a second apply never re-folds / drives `debit_balance` negative), re-correcting a voided-and-debited note is refused (`CN002`), the `debit_balance ≥ 0` CHECK, and the outstanding-invoice identity `net = gross − package − credit + adjustment`. Also `core.test.ts` +2 (engine folds a debit onto the next invoice; credit+debit net) and `email.test.ts` +2 (the +Adjustment line renders and the total reconciles). **§8.84:** scenario 4's draw is now `folded_at`-stamped so it stays a valid `CN002` (already-billed) case under the auto-unwind behaviour |
| `partial_payment_followups.test.sql` (33, §8.84) | the follow-ups (`20260822000200`, §7.207–§7.209): re-correcting a voided-and-debited note whose debit is still PENDING **auto-unwinds** it — partial draw → note back to `available`, remainder SPENDABLE (draws exactly 8.00 on the next invoice, RISK 1); subtract the DRAWN sum not the note amount (two debits 12+10 → 10.00, RISK 2); full draw → `applied` with `applied_to_invoice_id` restored (RISK 8); a FOLDED or WRITTEN-OFF debit still refuses (`CN002`) and touches no balance (RISK 7); `apply_credit_to_invoice` stamps `folded_at` + reconciles, and a stamped≠consumed drift RAISEs (RISK 5); the offboard guard refuses set-inactive on a debit (incl. via `set_students_active`'s last-child flip, RISK 3) but NOT on credit, and is per-tenant scoped; `write_off_parent_balance` zeroes + stamps `written_off_at` + reconciles + is admin-only (coach and foreign-tenant admin RAISE) |
| `accounting_summary.test.sql` (38, §8.87) | the owner-only accounting RPCs (`20260823000100`, PRD §7.23): the gate — co-admin, cross-tenant owner and platform admin all refused on BOTH fns (RED against a `can_admin_tenant` gate, which proves the template's gate was NOT copied); an unsealed month is absent from `accounting_months` and `accounting_summary` RAISEs on it; revenue = `net_amount − balance_adjustment` + live `paid_outside` settlements (reversed excluded, multi-month counted once), components reconcile; wages = period items **+** `original_period`-reallocated adjustments; `wages_state` per-rated-coach coverage — `run_payouts` (wages NULL) when a coach is unrun, `draft` when any feeding payout is draft (incl. a later draft holding the month's adjustment — RED against a period-scoped draft check), `final`/0 for a rate-less tenant (tenant-scoped rate lookup). The three wrong-number guards proven RED against their draft definitions |
| `rls_isolation.test.sql` (10) | RLS parent/parent isolation + superadmin sees all; **11.3** a parent sees all their children across coaches while each coach sees only students in their own classes |
| `edge_cases.test.sql` (9) | PRD §11: **11.2** a child created before assignment defaults to unassigned with an empty (not error) class view, **11.4** no bare `trial` status, **11.5** re-enrol after unenrol keeps history, **11.8** unenrol leaves `credit_balance` untouched |
| `tenant_isolation.test.sql` (26) | an active coach sees only their own class beside a colleague's at the same business (§8.201); cross-tenant isolation across **two full tenants** — neither can see the other's families, classes, coaches, invoices, credit notes or attendance (§8.1) |
| `coach_wages.test.sql` (36) | effective-dated wage rates, the pay-decision table (§7.13), pro-rata duration maths, flat rates, draft→frozen payouts, and next-period adjustments carried **once** (see (c)) |
| `class_terms.test.sql` (25; 19–25 added 2026-12-12) | effective-dated class terms — a lesson priced and attributed by **its own date**, correct-vs-change, and the settled-money guard. Runs on **its own tenant** (see §7.26) **19–25 (`20261212000100`):** a Correction whose rewritten row covers a sealed billing month or a paid payout month is refused ("since the class was created" for the 2000-01-01 seed row); a typo fix on a row started after the last sealed month still works |
| `class_weekday_lock.test.sql` (10, 2026-12-12) | the weekday lock (`20261212000200`): before any lesson the weekday is editable; once a `lesson_sessions` row exists (a cancelled one too) both `set_class_terms` and a bare UPDATE are refused; time + price stay editable; **SQL with no JWT subject is NOT blocked** — UI-driver fixtures re-upsert `day_of_week` as postgres, so never widen the trigger to every role; **check 10** hides every lesson from the caller with a rolled-back `RESTRICTIVE` policy and the change is still refused (`20261212000300`, §7.125) |
| `enrolment_end_date_check.test.sql` (8, 2026-12-12) | CHECK `student_class_enrolments_inactive_requires_unenrolled_at` (`20261212000400`, §7.413): an inactive enrolment with no end date is refused on INSERT, on UPDATE, and as a **tenant admin's bare PostgREST UPDATE** (the table grant allowed it); with an end date, or active with none, it lives. Matches the constraint NAME, not just 23514. The three ending functions are proven by `multi_class`/`active_inactive`/`reassign_student_tenant` staying green |
| `active_inactive.test.sql` (20) | per-business active/inactive for families and children (§7.14), incl. the load-bearing one: **reactivating is not undone by the family having no active children** (§8) |
| `student_identity.test.sql` (9) | name + DOB identifies a child within a business; whitespace/case cannot defeat the expression index; NULL DOB is exempt (what made it safe on live data); `age` is gone |
| `student_tenant_pin.test.sql` (6) | a parent or admin **cannot move a child to another business** (§8a), while ordinary edits and the platform admin's RPC still work |
| `document_name_snapshot.test.sql` (7) | renaming a child does not rewrite an issued invoice or an immutable credit note; the note carries the name from the item it credits |
| `tenant_levels.test.sql` (9) | per-business level ladders: RLS is **enabled** (not merely written), cross-tenant writes refused, a student cannot take another business's level, deleting a level unlevels rather than deletes |
| `locations.test.sql` (18) | per-business location entity: RLS enabled + tenant isolation, parent sees its locations & stranger sees none, cross-tenant FK refused, archive blocked while an active class uses it but allowed with only retired ones, `RESTRICT` backstop, partial-unique name reuse, the bidirectional sync trigger BOTH ways (name→id create, id→name mirror), and an old-app rename re-resolving rather than reverting (§7.213) |
| `level_skills.test.sql` (11) | the skills taught at a level: order preserved, no duplicate skill within one level (ignoring case/whitespace), the tenant boundary, `CASCADE` on the level but `SET NULL` on the student, and the fix to the level-name constraint |
| `skill_progress.test.sql` (23) | per-child swim-skill grading (Piece 4, `20260828000100`): the seed trigger gives a new tenant the 3 default grade levels; the coach who **serves** a child grades them (per-student predicate) but one who doesn't cannot, and a parent is read-only; the cross-tenant trigger refuses another business's grade level **or** skill even for an authorised writer; the `(student_id, skill_id)` upsert key makes a re-grade REPLACE; the two `ON DELETE RESTRICT` FKs refuse deleting an in-use skill/level/grade while unused ones still delete; a level change keeps the record; and "done" tracks the **top rank** — adding a higher grade re-opens a skill. RED-proven (tables absent) |
| `platform_overview.test.sql` (24) | the platform admin's overview RPCs: FOUR caller shapes get zero rows (anon-equivalent, parent, coach, **and a tenant admin — even for their own tenant**), counts never leak across the tenant boundary, and `last_attendance_date` is **NULL, not a date and not 0**, for a business that has never marked anything |
| `parent_address.test.sql` (8) | a family maintains their own address only; `postal_code` is TEXT so leading zeros survive; `profile_id` cannot be reassigned |
| `lesson_packages.test.sql` (30) | prepaid packages: RLS on all four tables, $0-rate/0-lesson products refused, product money terms immutable, request snapshots come from the PRODUCT (a parent cannot claim a price or an active status), only non-client roles move a balance, `package_live_balances()` draws locked-rate/in-scope/FIFO and leaves the stored balance alone |
| `package_weeks_start_date.test.sql` (15) | weeks/start-date phase A (`20260814000400`/`000500`): the months⇆weeks derive trigger, weeks-based expiry (`start + validity_weeks*7`), `suggest_package_start` = coverage-end + 1, and the **⚠ RISK 1 pins** — a parent cannot edit `validity_weeks`/`holiday_extension_days`/`manual_extension_days`, nor `start_date` on a pending OR active package (§7.157); an admin cannot move `start_date` once active; the active-row CHECK forbids a NULL `start_date` |
| `tenant_public_holidays.test.sql` (8) | the per-business holiday calendar (`20260815000100`): RLS on, `authenticated` holds all four verbs, admin writes only their own tenant, a duplicate date is refused, a parent reads them, another tenant's admin sees/deletes none |
| `package_holiday_extension.test.sql` (14) | **event-driven** holiday extension (`20260818000700`, replacing the retired calendar-scan): marking a lesson `'holiday'` extends the covering package by the tenant's `holiday_extension_days`, **deduped per (package,date)** so two siblings sharing one package extend +7 ONCE, a second date accumulates, no-cascade (a tail-window holiday adds nothing), **reversal is exact** — un-marking removes the stored `applied_days` even after the tenant setting changed (RISK 3), and a `holiday_extension_days=0` tenant writes no state row |
| `cancel_package_extension.test.sql` (17) | advance-cancel extends the covering package (`20260821000800`), the holiday twin sourced from CANCELLED lessons + enrolments (reuses `holiday_extension_days`, `holiday_covering_package`, `package_effective_end`'s new cancel term): a cancel adds, restore retracts exactly, deduped **per cancelled LESSON**, no-cascade, holiday+cancel **sum** in `expires_on` (neither reconcile clobbers), configurable + `0` writes nothing. The three that pin the §7.205 redesign, red-first: **14** an unrelated same-date cancel does NOT retro-extend a late joiner (fails on the date-scoped version); **15** a raw DELETE of a cancelled session retracts (the del-arm); **16** a package activated after a cancel is NOT retro-extended (snapshot) |
| `holiday_admin_guard.test.sql` (6) | only a tenant admin may set/clear/**delete** a `'holiday'` mark (`20260818000800`, the `current_user` seam): a non-admin coach is refused all three, an admin does all three; dates derive from `today_sg()` so the marking-window guard is always satisfied and this guard is the only gate |
| `holiday_day_rpc.test.sql` (11) | `mark_day_holiday`/`unmark_day_holiday` (`20260818000900`, retirement predicate `20260820000100`): a non-admin is refused, a non-calendar date is refused, voiding materializes a `'holiday'` row for **enrolled + trial guest** (expected-set parity), the covering package extends, re-voiding is idempotent, and unmark retracts the extension AND deletes the emptied session; plus the **SGT retirement boundary** — a class retired the day AFTER (SGT) is voided (row flips `present`→`holiday`, package extends), one retired ON the day materializes an empty harmless session, and one retired the day before is excluded |
| `holiday_late_buyer.test.sql` (2) | a package sold AFTER a day was voided still picks up the extension on activation (`20260818001000`) — the convergence the retired calendar-scan had and the pure event model would otherwise lose (RISK 5) |
| `package_manual_extend.test.sql` (9) | `extend_package` (`20260815000300`): admin adds days, moves expiry, audits, stacks; bounds 1..365 (0/negative/400 refused); a parent cannot extend |
| `payment_tags.test.sql` (41) | the payment tag (`20261222000500`): who can see and set it, a first package tags the right children on all three sale paths, a tag that can't be saved never stops the sale, a school move clears it, a merge keeps the survivor's, and no draw or billing code reads it |
| `overview_table.test.sql` (45) | Billing → Overview: what everyone owes equals Total outstanding on Monthly invoices; package columns and Doesn't match refused without Packages; search, filters, sort and paging; other schools see nothing |
| `package_no_expiry.test.sql` (48) | `no_expiry` (`20261222000100`): copied from the product, never the request; an admin, a parent and a platform admin cannot set it; an active package has an end date unless it is set; extension days are locked while it is set, and removing then restoring returns the exact package, carried-over ones included |
| `package_no_expiry_readers.test.sql` (87) | packages without an end date (`20261222000200`): own before shared, then dated before undated; low and renewal by lesson count; holidays and cancellations never extend one and survive removal and restore; `extend_package_to` refuses a moved end date; `draw_previewed_lessons` draws only the lessons shown; tables say No end date |
| `package_expiry_readers.test.sql` (3) | census: every function reading a package end date is listed with what it does for a package without one. A new reader fails until it is added |
| `package_offers.test.sql` (21) | renewal OFFERS (`20260815000500`): **RISK 4** — `public_token` is DEFINER-minted, unconditional, non-spoofable (parent's supplied token discarded, `offered_by` forced null, five parent-UPDATE pins raise §7.160); **RISK 12** — `create_package_offer` is admin-only, one open offer per family, refuses a retired product / a foreign-tenant parent (parents link via `parent_tenants`, §7.162); **RISK 1** — supersede cancels ONLY an open UNCLAIMED offer (a paid one survives; a parent-role request cancels via the DEFINER hop §7.158; an admin active sale supersedes; a parent's own request is untouched §7.159); **RISK 2** — a family low by expiry is a candidate, one with an open row is not; anon holds EXECUTE on neither new RPC |
| `referrals.test.sql` (57) | parent REFERRAL codes (`20260815000700`): `REF-` code minted per membership + backfilled; join by `REF-` records a referral + friend's-first reward, by `SWIM-` does not; every join failure speaks the ONE generic message (self / inactive / disabled / suspended); `referral_discount_for` inherit/override/`0`/master-switch-off; **RISK 7** preview = insert; reserve on INSERT (**RISK 2** — bare parent insert, deferred FK), FIFO, release on cancel, expired skipped at reserve AND settle (**RISK 13** — unclaimed zeroed, claimed kept); convert once + referrer reward with expiry; **RISK 1** same-household void; **RISK 11** parent UPDATE of the three discount columns raises; **RISK 6** void refused on a claimed package; **RISK 5** referrer sees 0 of the referee's `profiles`, `my_referrals` first-name-only; admin RPCs refuse a parent; no cross-family reservation |
| `package_default_products.test.sql` (9) | the category / all-classes DEFAULT slots (`20260815000600`): a category default accepts an all-classes or same-category product, rejects a different-category / other-tenant / retired one; the tenant default rejects another business's product; **retiring a product clears any default pointing at it** (the is_active half the FK's DELETE rule misses) |
| `tenant_provisioning.test.sql` (21) | creating a business: parent, coach, **tenant admin** and anon all REFUSED (each in an explicit transaction, 7.16) and `tenants` does not grow after any of them; slug derivation incl. a **non-ASCII name** that would otherwise violate NOT NULL; join-code shape + uniqueness; a fresh tenant reports `admin_status = none`. The two ACL assertions are near-vacuous locally by construction (7.39) |
| `package_corrections.test.sql` (12) | a correction on a package-funded line restores the package (even expired) and mints NO cash credit note; flip-flops refund at most once; ad-hoc lines keep the credit-note path byte-identical |
| `session_coach_roster.test.sql` (40) | Wave 3's roster, in the order the risks were ranked. **Mechanics:** `assign_session_coach()` resolve-or-creates the lesson row and is idempotent (twice ⇒ one row), the partial unique index holds one main, `set_session_main_coach()` swaps without a raw 23505, an off-pattern date is refused, and a **cross-tenant coach is refused with a REAL foreign id** — resolved as superuser on purpose, because fetching it under RLS returns NULL and the refusal would then be a null check proving nothing. **The substitute walk** (any single missing policy fails it): class row, session, enrolments, child, **trial guest, make-up guest, both guest children**, then writes attendance. **The gates that must stay shut:** `coach_serves_student()` is FALSE for a substitute and `set_students_active()` refuses them (the door decision 2 does not guard); a shadow reads and cannot mark; the class's own coach loses write while covered. **Pay:** three deliberately unequal rates give three different amounts on one lesson (equal ones would let the coach argument be ignored), the replaced coach is owed **nothing**, the 1-arg form still exists and delegates to the roster main (§7.123), and a lesson with no roster row still pays the class's own coach. **The money assertion:** a cover recorded after the month was PAID claws the replaced coach back and pays the substitute in a period they had no payout in — **carried once** across three re-runs and a later period (`SUM` per coach per session is exactly `0.00` and `50.00`). **Proven red by running the DOWN file**: 0 of 40 pass, the gates do not exist |
| `multi_class.test.sql` (16) | Wave 2's refusals: `book_makeup()` asks WHICH class is home once a child has two and snapshots the NAMED one (the money assertion — it prices the make-up line and decides package coverage), refuses **every** class the child is in as a host (the silent-void case: billing stays right, the make-up is worthless), and still derives silently for a one-class child; `close_student_enrolment()` closes one named class, refuses a NULL, leaves the other enrolments alone, keeps the child `assigned` until the LAST class goes, and — the discriminating one — refuses a coach who genuinely teaches the child but does **not** own the class being closed; the classes trigger refuses a clashing time move and ignores a non-schedule edit. **Proven red by running the DOWN file**: it dies at the fixture, because the two-enrolment state cannot be built without the migration |
| `student_package_coverage.test.sql` (22) | the per-child payment-method verdict: the **discriminating case** (a Private-package family's Group-only child is `ad_hoc`, not "10 left"), NULL-category covers all, an **inactive** enrolment never covers, the no-enrolment tenant-scoped fallback, date-expired active packages excluded **in SQL**, a **future-start package does not cover yet** (`20260815000400` — a real regression when start dates became explicit), an **exhausted package is `package · 0`, never `ad_hoc`** (the affordability rule pinned OUT of the predicate by a `pg_proc`-source grep), **RLS parity** (parent-role verdict == admin-role verdict for the same child — the silent-mislabel catcher), sibling counts shared, a coach gets no package verdict at all, anon refused, and — since Wave 2 — a real **`'mixed'`** assertion (a child in a covered category AND an uncovered one) with its counter-case (two classes in the SAME category is one category, so `ad_hoc`, never `'mixed'`). That slot used to hold a pin asserting `one_active_enrolment_per_student` still existed, deliberately, so the day it was dropped would be loud; it worked — the index drop turned this file red on the first run |
| `scripts/test-contact-contract.sh` | Exercises the installed triggers with shared app cases, legacy edits, upserts, mixed writes and rollback. The local seed helper plants historical values in isolation. `contact_enforcement.test.sql` covers role restrictions, stale writes and retries. |
| `student_contacts.test.sql` | International and Singapore forms, malformed values and foreign numbers sharing a suffix. `referrals.test.sql` checks two spellings of one number at activation. `contactPhone.test.ts` checks both clients and country search without Intl.DisplayNames. |
| `student_claims.test.sql` (50) | parents claiming their own child: the disclosure surface (a surname-only overlap returns **nothing**; an unjoined tenant is **refused**, not handed an empty set; a claimed child is never a candidate; masking happens in SQL), the phone signal matching across `+65` vs 8 digits, the **tripwire** that a non-matching child is created exactly as before, Confirm **not** linking, the pending block **with a NULL dob on both sides** (fails on `=`), claim RLS both ways, approve auto-declining competing claims, the dob enrichment, **undo**, `list_student_claims()` seeing a parent `profiles_select` hides (§7.48), and the contract: since `20261223000300` nobody signed in can INSERT a student directly, admins included; children are added only through the checked functions |
| `student_history.test.sql` | every grade and level change kept in `student_grade_history` / `student_level_history`: no role can read or write them, a five-grade stroke, a confirmed and a cleared grade, a deleted level, a school move, a deleted child, and a merge of two children who both have history. Merges, moves and deletions are marked as what they are, never as an assessment or a promotion |
| `student_protected_columns.test.sql` | who may change a child's record directly: a parent only the name, birthday, gender and notes; Operations edit also the level and contact details; active and class status nobody, only the functions. A new column is refused until it is classified |
| `package_order_membership.test.sql` | a family that left a school can't order its packages, but still sees, pays for and cancels what it had, and can order again after rejoining |
| `student_merge.test.sql` | Provisional phone review, stale edits, claim locks, explicit clearing, correction and atomic retry. Also covers folding a duplicate into the row with the history: five refusals (cross-tenant, both-marked, **wrong direction**, invoiced duplicate, same row) each asserting `students` did not shrink; the move of parent links, trial bookings and settlements with **global counts unchanged** — a merge moves rows, never destroys them; and §7.46's guard, proved by **creating a cascading FK at runtime** and asserting the merge refuses |
| `trial_onboarding.test.sql` (35) | a child before their parent: FOUR refusal shapes for `add_unclaimed_student()` (parent, cross-tenant coach, **the class's own coach** — the ONGOING arm is admin-only since §7.202 — and anon) each asserting `students` did not grow, the **tenant derived from the class** (nothing downstream would catch a wrong one — §7.42), `created_by` = the calling **admin** (who now does the add), a trial enrolment closed on its own date, **session idempotency** (two walk-ins on one date share ONE session — §7.43), the plain-English duplicate name+DOB error, settlement RLS, and `link_invited_parent()` incl. same-parent idempotency vs a different parent refused |
| `rename_student.test.sql` (13) | the admin's `rename_student()`: anon/parent/other-tenant-admin all refused (the **parent-on-their-own-child** refusal is the one that matters — §7.42), empty name rejected, the happy path + an audit row, and the collision heart — a NULL-DOB same-name active duplicate is **refused by the probe** (proven red by removing it — §7.154), a non-NULL and an inactive-row collision refused (probe + index backstop), a same-name **different-DOB** child allowed, and the snapshot boundary: a rename leaves `invoice_items.student_name` untouched (§7.7) |
| `find_roster_duplicates.test.sql` (23) | Saved column choices and postcode isolation for a parent across two businesses. Also covers the admin's Add-student duplicate lookup: anon/coach/foreign-tenant-admin all **refused** (the gate is `is_tenant_admin`, and it is a SECURITY DEFINER disclosure surface returning unmasked names); the signals — phone-via-child, phone-via-**claiming-parent's-account**, name-only, and a **known-different DOB disqualifying** a name-only match; a **CLAIMED** child returned with the claiming parent's name; and the two mitigation probes each proven red — an **INACTIVE** returning-family row is still flagged (remove `AND s.is_active` → red) and a two-tenant parent's OTHER-business child is **not leaked** (remove the tenant scope → red); plus phone sorts before name |

| `attendance_window.test.sql` (31) | the marking window as a RULE: a coach refused off-weekday, below the floor and in the future (each asserting `lesson_sessions` did not grow), `off_schedule_reason` unwritable by a client, the **seam** (`service_role` and `postgres` exempt — they build the past the rule is about), the FOUR upsert assertions of §7.57 incl. a mixed multi-row statement proving the existing row is **unchanged**, and `schedule_extra_lesson()` refused for parent / coach / cross-tenant admin, idempotent on a second call, and markable by the coach afterwards |
| `markable_floor.test.sql` (18) | the marking floor as `LEAST(calendar, month after the latest seal, else `created_at`)` — four tenants, one per state the function can be in, plus **assertion 8: the SAFETY PROPERTY over every tenant at once** (`markable_floor(t) <= session_window_start()`), which is the whole argument that the change can only ever widen the window and is the assertion to watch when editing it. Also `markable_floor(NULL)` = the calendar floor (both guards pass their tenant lookup straight through, so this is what an unresolvable class does — it must fail OPEN), tenant isolation (one business's seal must not move another's), the deadlock end to end (a coach inserts a session **and** attendance below the calendar floor as `authenticated`), and all three admin RPCs refused below the floor **and accepted above it** — both directions, because a floor that refuses everything would satisfy the refusals alone. Proven red two ways: 18/18 without the migration, 12/18 against a deliberately inverted `GREATEST` build |
| `payment_collection.test.sql` (10) | Phase 0 of fee-free payment collection: the **RISK 1 engine tripwire** (a service_role-shaped INSERT gets reference + token from the trigger — the assertion that goes red if the DEFINER hop is ever flattened), `INV-YYYY-NNNN` with the year from the invoice's **own billing_month** (§7.7) and per-tenant numbering (both tenants start 0001), the pin on `reference_number`/`public_token` against client writes while `reminded_at` deliberately stays admin-writable, parent RLS both sides (§7.59), and `next_invoice_ref` callable by nobody external (the anon layer is §7.39's remote dump, not asserted here) |
| `package_references.test.sql` (12) | `PKG-YYYY-NNNN` on `parent_packages` (20260809000100). **Assertion 1 is the file's reason to exist**: it inserts *as the parent role, supplying no `tenant_id`*, which is what the app actually sends — because the reference trigger must fire AFTER `trg_parent_package_lifecycle` (the one that fills `tenant_id` from the product) and Postgres decides that by ALPHABETICAL TRIGGER NAME. A test that inserted as admin would pass against a broken name and prove nothing. Also: the year comes from the row's own `requested_at` **in SGT**, asserted at the discriminating boundary (00:30 SGT on 1 Jan is still 2025 in UTC — the plan's own suggested case, 23:30 on 31 Dec, passes under the broken version); per-tenant numbering restarting at 0001; the counter NOT resetting per year; `LPAD` growing past 9999 (§7.77); a client-supplied reference DISCARDED on insert (a squatted number would break the next request on the unique constraint) and pinned against UPDATE; the trigger order re-asserted from `pg_trigger`; and `next_package_ref` callable by nobody |
| `sg_date_label.test.sql` (10) | DB messages say "Sept" (`20261009000100`, §7.302): `sg_date_label()` in each format the bodies use, `Month` untouched, NULL → NULL; `assert_markable_date`'s message end to end; **a `pg_proc` census naming any `public` function still formatting `'Mon'` through `to_char`** (red on the old bodies: all 13); grants authenticated-only |
| `function_grants.test.sql` (4) | **The general rule, asserted over `pg_proc` rather than over a list of names:** *no function in `public` grants EXECUTE to `anon`* — failures name the offenders. Written this way because every earlier grant assertion here pins ONE function, so none of them could fail for a function nobody thought to name, which is exactly how `next_credit_note_ref` sat on the bare `PUBLIC` default with an unauthenticated write path (§7.82). Plus all three reference counters pinned callable-by-**nobody** (`next_credit_note_ref`, `next_invoice_ref`, `next_package_ref`). Catches the LOCAL half only; the cloud half is still §7.39's remote dump |
| `recurring_gotchas.test.sql` | **Repeated traps, checked over the catalog.** No NEW `SECURITY INVOKER` trigger reads an RLS table, or it is allowlisted (§7.125; re-proven red 2026-12-16 on `guard_class_weekday_locked()`); the other later sweeps are listed further down. The first two (2026-09-25): no NEW table pair joined by two foreign keys (§7.90 — ambiguous PostgREST embeds; the 16 known pairs are allowlisted, and a stale entry also fails) · no `SECURITY DEFINER` body reads `current_user` (§7.38 — comments stripped first). Proven red for all three |
| `audit_log_tenant.test.sql` (8) | every audit row knows its business: the stamp follows the **entity** across a tenant boundary (a `Student` row takes the student's business, not the actor's), `lesson_session` resolves through its class, a **supplied `tenant_id` is overwritten** by the derived one, an unknown `entity_type` **RAISES** rather than writing an invisible row, a writer that sets no `tenant_id` (`schedule_extra_lesson`) comes out stamped anyway, and the narrowed INSERT policy **both ways** — a coach may audit a session they own and may **not** fabricate a row about a student |
| `students_audit.test.sql` (11) | the `students` audit trigger (`20260809000200`). **The "still succeeds" half is the point** — this trigger's failure mode is not a missing audit row, it is a REFUSED STUDENT EDIT, so every write here is made as the role that actually makes it: a test that only writes as `postgres` passes against the broken build, because the owner is exempt from the policy the bug trips over. Assertion 1 (the admin level picker) dies with **42501** the moment the function is `ALTER`ed to `SECURITY INVOKER`, taking the whole transaction and assertions 2–11 with it — which is the honest picture of that bug: not one broken screen, every student edit in the product. Assertions 9–10 (a `postgres` and a `service_role` UPDATE with no JWT) die with **23502** if the NULL-actor guard is removed, which is what would fail the next data-fix migration against production. Also: the parent's own edit-child path asserted separately from the admin's (§7.86 — different RLS route), `to_jsonb(OLD)` carrying **what the phone number used to be**, `tenant_id` arriving from `set_audit_log_tenant`'s derivation rather than from the trigger, and a no-op UPDATE recording nothing |
| `class_deactivation.test.sql` (31) | retiring a class (`20260809000300`; refusal 1 relaxed by `20261211000100` — a child who has LEFT no longer blocks, assertion 5 flipped to lives_ok, cases 5a–5f added, every new throw a `throws_like`. Sabotage matrix 2026-12-11: old body reds 5/5a/5c/5d/5f; `>`→`>=` reds 5a/5d; a UTC `::date` reds 5b; dropping the `is_active` arm reds 5e) — `deactivate_class()` / `reactivate_class()` and the `class_unmarked_lesson_dates()` helper. **Every refusal is tested in BOTH directions, and that is the file's structure, not padding**: a guard that refuses everything satisfies all three refusal assertions on its own (`markable_floor.test.sql` is the precedent). Each of the three was proven red by **breaking it in the database and re-running** — enrolment refusal rewritten as `WHERE is_active` (§7.66) kills assertion 5b (was 5 before `20261211000100`), dropping the `makeup_bookings` arm kills 9, deleting refusal 3 kills 11. Two assertions had to be re-aimed to get there and the reasons are §7.111 and §7.112: assertion 5's fixture enrolment spans **exactly one marked date**, because a wider span let refusal 3 do the refusing and the §7.66 bug went undetected; and the cross-tenant assertion targets the **already-retired** class, because pointed at an enrolled one it went green from the enrolment refusal's own `P0001`. Assertion 2 pins the deliberate decision that an **EMPTY class IS retired** (§7.17 — all three refusals are "nothing went wrong" negatives). Assertions 14–15 reach the helper's enrolment and make-up arms directly, since neither is reachable through `deactivate_class()` once refusals 1 and 2 have passed. Also: `deactivated_at` recorded and cleared, a second press NOT moving it (it is what the engine bills against), and `reactivate_class()` tenant-scoped — its only barrier, since it has no refusals |
| `booking_class_active.test.sql` (14) | nothing new can be put into a RETIRED class (`20260810000100`) — `book_trial()` and `schedule_extra_lesson()` refuse one, plus the `classes` CHECK that makes `deactivate_class()` the only way to retire. **Every refusal is paired with a `lives_ok` on the same subject after `reactivate_class()`**, because `book_trial()` carries six other refusals and `throws_ok(…, 'P0001', NULL, …)` matches any of them (§7.112); the message is asserted, and assertions 1–2 pin that the subject date is above the floor and IS the class's weekday, so neither of those guards can be what fires. The fixture retires its subjects through `deactivate_class()` rather than a raw UPDATE — the product's own path, and the only one the new constraint permits. **The measured sabotage signature is in the file header** (red: 4, 5, 7, 8, 10, 11, 13; green: 6, 9, 12, 14) so a change producing a different set is visibly not this change. The trial partner books **one week later** on purpose: on a sabotage run the refusal does not fire, the call succeeds, and an identical re-run dies on `trial_bookings_live_slot_uniq` instead of passing — §7.117 |
| `parent_link_forgery.test.sql` (9) | the two forged links closed by `20260804000500`, reproduced as HTTP 201/201/200 before the fix: a self-registered **stranger** cannot insert their own `parent_tenants` row naming an arbitrary business (so the `join_code` stays invisible), cannot attach themselves to an arbitrary child, and therefore cannot modify that child — `students_update` is untouched and correct, it was ownership that was forgeable (§7.86). Assertion 1 is the positive control that makes a silently-superuser run visible (§7.16); 7–9 are the **green guard** that the join code and Add Child still work, because the failure this file must not hide is an onboarding outage |
| `table_grants.test.sql` (6) | the standing invariant behind `20260804000600`, over `pg_class`/`pg_policies` so a table added next month is covered on the day it is created: `authenticated` holds a table privilege **if and only if** a policy could permit it (both directions, failures named), no TRUNCATE/REFERENCES/TRIGGER anywhere, `anon` holds nothing, no postgres-owned default privilege names either role, and nothing escapes the invariant's reach (views/partitions/foreign tables, plus **column-level** ACLs, which `has_table_privilege()` cannot see and a table-level REVOKE does not remove). **Scoped to `authenticated` + `anon` deliberately** — it is false for `service_role` (bypasses RLS) and meaningless for `postgres` (owns the tables), and a test that is red against a correct database gets disabled (§7.87). Excludes extension-owned relations, or pgTAP's own views fail it inside its own harness |
| `stranger_isolation.test.sql` (4) | the persona no other isolation file covers — a self-registered parent belonging to **nothing**, which is what an attacker is, since signup is open. Sweeps **all 37 tables at once** and asserts they see only their own `profiles` and `parents` row; assertion 1 pins what a real member sees across 17 tables (skill_grade_levels joined the list when Piece 4 seeded a scale per tenant) so "sees nothing" can never pass vacuously, assertion 3 proves the sweep covered every table rather than a subset, and assertion 4 proves the one profile they read is *theirs*. One forged link takes it red naming **six** tables, two of which were not on the list when it was written — which is the argument for sweeping rather than naming |
| `admin_management.test.sql` (40) | co-admins (`20260806000100`): the **first** tenant_admin claims `tenants.owner_profile_id` (per tenant, a later one never steals it) and a plain empty-metadata parent signup still works — the control that matters, since `handle_new_user` fires on **every** signup; the escalation guards (`role` / `tenant_id` / `admin_disabled_at` / `owner_profile_id` unwritable by a client while `full_name` stays editable — without them assertion 6's self-promotion **lands**, and 13 assertions fall over downstream of the corruption); deactivation through the one `is_tenant_admin()` clause (writes 0 rows, `audit_log` dark) while a coach-admin's `current_coach_id()` survives, **plus the deliberate residue pinned as chosen**: membership reads via `current_tenant_id()` persist (the ban that ends them is auth-layer, covered by `verify-admins.mjs`); the four owner-gated RPCs (owner-immune, tenant-scoped, deactivate/reactivate **idempotent** because the API route's retry is the recovery for a half-failed ban pair); `prepare_admin_delete` refusing coach-admins and referenced admins via the **catalogue-derived** reference map (pinned to see `students.created_by` — a column the first hardcoded draft missed — **and since `20260813000400` also `audit_log.actor_id`, which had been its one deliberate exclusion**), **REFUSING rather than purging** when the target has any audit history: checks 30-33 pin the refusal **with the row present** and its message, that the row survives the refusal, and that a genuinely traceless admin can still be deleted; and writing an owner-attributed `admin_deleted` row whose `tenant_id` proves the `'Profile'` derivation arm; anon EXECUTE on none of the four; the overview reporting the **owner column**, not the oldest admin |
| `owner_transfer.test.sql` (27) | owner transfer (`20260813000100`) — the platform-admin-only gate on **both** RPCs: every other role (owner included — no self-service, by decision) refused with the message **pinned**, and the dropdown feed returns them 0 rows; the transfer moves `owner_profile_id`, audited through the new `'Tenant'` arm (the INSERT reaching the table at all proves the arm — the ELSE RAISES, §7.37) with an idempotent re-run writing no second row; refused targets (cross-tenant, deactivated, non-admin, unknown tenant); the **lost-owner** NULL column recovering through the same RPC; `platform_tenant_overview()` following the column (the same keying `resend-invite` uses); anon EXECUTE on neither. Four measured sabotages recorded in the header; the gate probes for the remaining roles are APPENDED (25–27) so the sabotage records' assertion numbers stay true |
| `unbilled_sealed_lessons.test.sql` | the Wave 4 orphan-lesson report (`20260812000400`) — billable attendance inside a SEALED month that no `invoice_items` row covers and no live settlement clears. The fixture seals **last month**, deliberately inside §8.32's reopened marking window (the real trigger shape: July billed on 2 August, July still recordable). Every WHERE clause is pinned by an assertion a targeted sabotage turns red — **seven sabotages, each measured**: drop the billable-status filter, make the seal check tenant-blind or month-blind, match invoices per-student instead of per-(student, lesson), ignore invoices entirely, ignore settlements, demote the authorisation RAISE to a NOTICE. The per-(student, lesson) case is the one that matters most: a child billed for the month who gained ONE extra lesson afterwards reports that lesson alone. Settlement coverage in three acts — full clear, **partial** (`settled_through` mid-range leaves the later lesson reporting), and reversal restoring both. Since 2026-12-25 it also pins that a settlement covers only the lessons it settled: an earlier lesson marked later, another month, a mark saved again, a corrected note and one of two settlements undone. Grants: `authenticated` EXECUTE, `anon` none |
| `coach_disable.test.sql` (55) | disable a coach (`20260813000200`, Wave 5 chunk 2) — the gate on both RPCs (coach, parent, CROSS-TENANT admin, disabled coach's self-rescue, all messages **pinned** — probe ids come from a `GRANT`ed temp table, §7.147); pre-write refusals naming only ACTIVE classes; the sole-owner-coach guard (extension-rows-decided, tenant B's owner is its only coach); THE DISABLE by a co-admin with the previous month sealed (⚠ RISK 7a — the normal arrears state): effective-dated `class_rates` handover, retired class untouched, shadow rows END-DATED by the actor, future substitute overrides deleted with past kept, audit through the new `'Coach'` arm, idempotent re-run rowless; authority dark (helper NULL, 0 classes/lessons, attendance refused) **with the `current_tenant_id()` residue pinned as EXPECTED** (⚠ RISK 5 — ban enforces); the guard's load-bearing case (a disabled coach's own `UPDATE` clearing `disabled_at`, proven red by dropping the trigger); ⚠ RISK 8 (replacement cannot mark the override lesson, admin can, month completes); July payroll still paying the disabled coach's taught lesson; admin-who-coaches keeping their admin half and reactivating their own coach half; reactivation taking no refusals and NOT handing classes back; ⚠ RISK 7b (a PAID current-month payout aborts ATOMICALLY — nothing moved, no audit row); the staff-shape invariant chunk 3's bulk ban leans on; anon EXECUTE none. **Five measured sabotages in the header** |
| `tenant_suspension.test.sql` (88) | tenant suspension (`20260813000300`, Wave 5 chunk 3) — the ⚠ RISK 1 dark matrix: **one case per live parent policy arm** (21 arms from `pg_policies` + the `parent_in_tenant` family, §7.148 — the test list IS the enumeration), each positive-controlled first with a TWO-TENANT parent who keeps every read on their other business; the predicate's ⚠ RISK 10 NULL/unknown = FALSE; the closed `parent_tenants` INSERT path pinned; write probes (students owns-arm AND created_by arm, package cancel) verified from outside RLS (§7.149); `claim_invoice_paid` refused on S / alive on K; the ⚠ RISK 6 rejoin refused with the generic wording and the membership left INACTIVE; staff dark through both helper cuts with the ⚠ RISK 5 residue pinned as EXPECTED (§7.151); platform admin retaining everything incl. the overview's new column; unsuspend restoring all three roles; idempotency both ways with audit-row counts; chunk 2's disabled-coach case re-run (⚠ RISK 2 — both `current_coach_id` clauses); anon EXECUTE none. **TEN measured sabotages in the header** |
**Total: 923 across 44 files** — verified by `supabase test db` 2026-08-13 (the previous
"total" line here had been stale for several sessions while §3 was right; per §7.37,
the command is the fact and this sentence is the hint). If you add a suite, add a row.

> **Layout since 2026-11-18 (EDGE_FUNCTIONS_REFACTOR_PLAN.md B13):** every Deno test lives in its
> function's `test/` folder. `generate-invoices/core.test.ts` was split VERBATIM by subject into
> `test/{billing, credit, createdEmails, multiClass, guards, seal, completeness, isolation, rates,
> emailRetry, fixtureGuard}.test.ts`; `test-helpers.ts` is now `test/helpers.ts` (the old
> re-export path was deleted 2026-11-18). Below, a bare `core.test.ts` / `email.test.ts` means the file it was in before
> the move. `test.sh` refuses to run if its list ≠ the test files on disk (P1), and
> `supabase/functions/tierBoundaries.test.ts` is the tier fence.
> **`generate-invoices/test/closedSpans.test.ts`** (2026-12-12, 9 tests, Wave 11 #13, §7.410/§7.414): a lesson inside
> a departed child's ENDED span blocks — active class (T1), no attendance at all (T1b, pins skip guard 2's third
> term), retired class (T2); a fully marked ended span seals (T3); spans ended in an earlier month leave the month
> `nothing_to_bill`, never sealed (T4 — the vacuous-seal pin, red with `!enrolmentSpans.length`); the ordering
> guard refuses a later month over the gap (T5); `until` is the inclusive SGT date (T6a/b). Each red on its own
> revert. **`fixtureGuard.test.ts`** also scans every test file for `unenrolled_at: new Date(` (§7.412).
> **`supabase/functions/_shared/cors.test.ts`** (2026-12-11, 18 tests) pins `withCors`: OPTIONS → 204 null body
> without calling the handler, headers merged onto every response, origins parsed (never prefix-matched), loopback on
> any port, no Origin → no refusal. Proven red by 3 mutations. It is the ONLY local proof — the local gateway answers
> preflight itself (§7.408). **`.claude/hooks/test-require-deploy-skill.sh`** runs in CI against a scratch
> clone with simulated migration listings (§7.409). On 2026-12-31 the Codex hook also blocked an unmarked
> dry-run push to a temporary local remote's `main` in the root checkout.

_Deno tests (run by `generate-invoices/test.sh`, which also carries
`../package-emails/email.test.ts`, `../public-invoice/core.test.ts` and (added 2026-08-15)
`../public-package/core.test.ts` — the invoice one pins the public serializer's EXACT key
set, first-names-only students, uniform null-for-every-failure, and claim idempotency; the
**package** one mirrors it for renewal offers: the pinned key set (no parent/child/UUID
leak), `valid_until_preview` math, claim only on a PENDING offer, and a SUSPENDED business
→ not-found (RISK 5/9). `package-emails/email.test.ts` also pins the `offered`-email
authorization matrix (`authorizePackageEmail` — a coach or parent is refused, only an admin
of the offer's tenant with a real offer row passes — RISK 6):_

_**Added 2026-08-17 — the credit-note email pair** (`../credit-note-emails/email.test.ts` and
`../credit-note-emails/core.test.ts`, both carried by the same `test.sh`):_ the **email** file is
pure — builders, the authorization matrix (`authorizeCreditNoteEmail`: the NOTE path refuses
session authority, because `can_admin_tenant` includes `is_platform_admin()` — §7.173),
`isSendableNote` (a **partly** drawn-down note is refused though its `status` is still
`'available'`), `canEmailForTenant`, and `shouldResetClaim` over **every** `SendOutcome` (a thrown
`fetch` or a 5xx KEEPS the claim — releasing it is how a parent gets a duplicate). The **core**
file is integration and answers what only Postgres can: the tenant filter on the session-path
select, the atomic claim (two racing claims → exactly **one** winner), release/re-discovery, the
one-email-per-invoice-line dedupe, and the `try/finally` release — a **throwing send leaves
`email_sent_at` NULL**, which is the assertion whose absence let §7.172 ship.
**⚠ Every credit note in `core.test.ts` is created by driving the `handle_attendance_update`
TRIGGER** (mark an invoiced lesson absent), never by INSERTing one — a hand-inserted fixture skips
the package-application early return, the reference-number generation and the balance update at
once, and `credit_notes` is EMPTY locally so it would prove nothing. `requireNote()` raises a
named "vacuous fixture" error rather than passing on an empty set, and
`scenarioWithCreditNote()` tears its own scenario down before rethrowing (**§7.174** — the
version that did not cost 9 leaked tenants and a mystery `tenant_isolation` red)._
**The clock is part of every fixture** — `monthEnded()` in `test/helpers.ts` supplies the
billing month, an instant at which it is billable, and an early-enough enrolment as ONE fact,
and `newScenario()` **throws** on a scenario expecting zero lessons (§7.33). The
completed-month guard is pinned by five tests including the SGT boundary (23:59 on 31 Jul
refuses July; 00:00 on 1 Aug allows it) and the year rollover. **Engine**
(`core.test.ts`): billable-only summing, paid vs free trial, no double-billing, the
auto/manual completeness gate, the `auto_invoice_enabled` switch, FIFO credit application,
**11.1** leap-year last-day / month-boundary billing, **11.7** credit-exceeds-invoice
carry-forward (+ ledger invariants via `checkInvariants`), plus `result.created` shape and
two **stack-backed invoice-email orchestration** tests (recipients resolved from the DB;
no-op without a key), and (added 2026-08-16 §8.63) **invoice-email retry** — a successful send
stamps `invoice_email_sent_at`; a dropped send self-heals on a sealed-month re-run exactly once
(no duplicate); a failed retry resets to unsent (retryable); a pre-stamped/backfilled row is
never re-emailed; two concurrent retries send each invoice at most once (atomic claim);
`excludeIds` holds this run's fresh invoices out. **Email** (`email.test.ts`): pure HTML builder
+ `sendInvoiceEmail` (no-op without key, mocked-fetch success/failure, HTML escaping), plus
`shouldRetryTenantEmails` (suspended never retried; auto-disabled skipped on auto, allowed on
manual). **Dates**
(`dates.test.ts`, 5): `previousBillingMonth`/`dateInTimeZone` — the SGT day-boundary
regression (1 Aug 00:30 SGT bills July, **fails on the old UTC path**), year rollover, and
the `APP_TIMEZONE` seam (UTC vs SGT diverge at the boundary).

_Also in `core.test.ts` (added §8a):_ **multi-class** (one parent, two children, two
classes → ONE invoice with both classes' items; the credit case proving credit draws
against the *combined* gross), **auto-mode deferral** and its recovery, the **hard block**
(unmarked attendance stops both auto and manual; marking it *cancelled* clears it), the
**run day** (before/on/after, manual ignores it, SGT decides the day), **sealing** (a
manual run that finishes the month seals it; a forced run on an incomplete month seals
nothing; sealing twice is a no-op), and **billing-vs-enrolment** (a child unenrolled
mid-month is still billed for what they attended; unenrolling clears the block they caused).

_Also in the Deno suite (added 2026-07-20, extended 2026-08-15):_ **`packages.test.ts`** (13) — the
no-package TRIPWIRE (a parent with no package produces the pre-package invoice,
byte-for-byte), locked-rate coverage both ways, chronological exhaustion cutover,
FIFO-by-expiry, the expiry boundary ON `expires_on`, coverage starting at confirmation,
category scope, package-then-credit precedence, and the ⚠RISK-4 pin:
`package_live_balances()`'s prediction equals the engine's settled result, and the
fault-injection test (a failed ledger write holds the month open). The 2026-08-15 cases
pin the weeks/start-date/holiday work: a package **started after confirmation** does not
fund a lesson in the confirm→start gap (engine and RPC agree), a **holiday extension
funds a tail lesson** that would otherwise bill ad-hoc, and extending a package after a
month is **sealed** changes no invoice and no balance. All verified failing on the
pre-package engine or a mutated flag. Plus **`../package-emails/email.test.ts`**
(7) — purchase-email builders (escaping, no-key no-op), run by the same `test.sh`.

_Also in the Deno suite (added 2026-08-09):_ **`classDeactivation.test.ts`** (5) —
`classes.is_active` means scheduling, never billing. The file's shape is two
assertions pulling in **opposite directions**, and both are needed: a retired class
with nothing recorded must NOT block (§7.109's deadlock), and a lesson unmarked
*before* it was retired must STILL block (the permanent underbill). Proven red **both
ways** — a naive `.eq("is_active", true)` deletion fails the first pair, a blanket
exemption instead of a `deactivated_at` date clamp fails the second. Also: a class
retired at month end still bills what it taught (the BACKLOG item's actual complaint),
dates after deactivation not expected, and — since 2026-08-10 — the legacy row
(inactive, no date) asserted as **unconstructible** rather than as an engine behaviour:
`classes_inactive_requires_deactivated_at` refuses that shape, so the case now proves the
UPDATE raises `23514` and the class is untouched. **`service_role` does not bypass a CHECK
constraint** (§7.116), and the old version performed the same write without checking its
error, so it would have gone on believing the class was retired. **No `completeMonth()` in the two gate
cases, deliberately** — §7.111: it satisfies the gate under test and both cases were
vacuous until the call was removed.

_And (added 2026-08-10):_ **`guestOnlyClass.test.ts`** (4) — the unmarked-booking
underbill. A class with no ACTIVE enrolments but an unmarked trial or make-up booking was
skipped by both of `core.ts`'s early guards, so the guest was neither billed nor blocking
and any other class billing **sealed** the month over them. **Only cases 1 and 2 are
evidence the bug existed** (proven red by reverting both guards; case 1 fails with
`sealed === true`, which is the bug itself). Cases 3 and 4 pass without the fix and that is
correct: 3 is the counterweight — an entirely empty class must still not block, the
mirror-image failure WAVE_1_PLAN ranked first overall — and 4 pins that a MARKED guest
still bills, which a naive "widen `billableStudentIds`" fix would have put at risk. Do not
"strengthen" 3 or 4 into failing cases. Case 1 uses `completeMonth()` on the **other**
class deliberately: without it that class blocks too and `sealed === false` would be true
whatever the guest class did (§7.111 applies only to the class under test).

_And (added 2026-08-18, §8.69):_ **`orderingGuard.test.ts`** — the engine ordering-guard.
The P1–P4 property matrix over three months × {billable, empty, all-absent} content in all six
billing orders (blocks the earliest unbilled earlier month, skips empty/all-absent, releases
once it bills, no unsealed billable month left below the floor), plus `force` does not bypass,
cron shape hits it identically, two-tenant isolation, the RISK-3 prod-shape replay (one sealed
month → next in order → no block), a below-floor skip that pins `computeMarkableFloor`'s
seal-term (RED against dropping it), and two §7.18 cross-checks that the guard's verdict matches
the engine's own complete/incomplete verdict. RED-proven: neutralising the guard fails exactly
the seven block-assertions.

_And (added 2026-08-21, §7.203):_ **`cancelledLessons.test.ts`** (3) — advance-cancelled lessons
and the completeness gate. (1) A cancelled date with nothing on it neither blocks nor bills
(control first: the untouched date blocks, then the cancel clears it and the month seals at the
three marked lessons). (2) **⚠ RISK 1 — the prohibition pin:** a cancelled date that ALSO holds a
live make-up booking is `incomplete_attendance`, NOT sealed, and the block names exactly the
guest (the enrolled child is not expected at a cancelled lesson) — this is what proves the
subtraction touched `expectedDates` only, never the `sessionByDate`/`bookingsByDate` union.
(3) `present` rows written onto a cancelled session (impossible through the product — the
trigger refuses — written here as service_role) still bill: the engine does not depend on the
RPC's refusals. Sessions are inserted directly with `status: 'cancelled'` + `cancelled_at` (the
CHECK requires both); the home class in (2) is completed with `completeMonth()` so only the host
can be what blocks (§7.111's shape).

_PRD §11 edge cases are now all individually tested_ — 11.1 & 11.7 (Deno),
11.2/11.4/11.5/11.8 (`edge_cases`), 11.3 (`rls_isolation`), 11.6 (`credit_note_trigger`).

_Frontend tests:_
`SwimChapterAdmin` uses **vitest** + Testing Library (`vitest.config.ts`) — **27 files, 350
tests** (2026-08-14; the runner is the fact, this number is a hint that drifts). **2026-08-17
(Wave C)** added four pure libs, each with its risk-mitigation proven red first:
`lib/csv.test.ts` (serialisation + the §7.179 formula-injection
guard; `completeCsv.test.ts` holds the refusal of a partial export), `lib/trialConvert.test.ts` (the §7.180 two-press guard — now `app/(admin)/trials/domain/`, Admin L-D), `lib/makeupFromAttendance.test.ts`
(the own-enrolled-class gate + the "exclude EVERY own class" host-choice filter) and
`app/(admin)/history/domain/auditDiff.test.ts` (the snapshot diff + the "an unresolved actor is *unknown user*, never
*system*" label). `lib/adminNav.test.ts`'s page-count assertion moved 19 → 20 for `/history`.
**2026-08-17 added `credit-notes/domain/creditNoteEmailState.test.ts`** — the Credit Notes page's Resend gate, pure: it mirrors
`is_tenant_admin()` **term for term** (role `tenant_admin`, `admin_disabled_at IS NULL`, tenant
match), so a platform admin, a coach whose `tenant_id` happens to match, and a disabled admin all
get **no button** rather than a 403 rendered as "Edge Function returned a non-2xx status code"
(§7.173); plus the `hasApplications` term, which is the only thing that sees a **partly** spent
note. **2026-08-18 added `credit-notes/domain/creditNoteVoidState.test.ts`** (§8.69) — the Credit Notes page's Void
gate + confirm label, pure: the button shows only for the viewer's own tenant's **non-reversed**
notes (a voided note reads reversed via `reversed_at`, not as still-spent), and a **drawn** note's
confirm names the amount and the invoice(s) that return to outstanding. The student
rename (2026-08-14) added `lib/claimNaming.test.ts` — the claim-approval naming decisions,
pure: the certainty-dependent picker default (parent's name for a confirmed claim, current for
`unsure`, proven red by defaulting to the parent's always) and that a post-approve rename
failure reads "linked, name not applied", never an approval failure (§7.154). The
Attendance money-axis fix (2026-08-14) added `lib/lessonAttribution.test.ts` — who was PAID
for a lesson (substitute → dated terms coach → shadow), pinning that a class handed over
still pays the July coach, that substitute beats shadow (and the coach is not double-listed),
and the production-shape invariant (zero roster + no handover renders identically to the old
access-axis output). Proven red by three sabotages (drop the date bound, ignore the
substitute, skip the absence check → 6 of 13 fail). Wave 5
chunk 3's login rule now lives in `lib/staffLogins.test.ts`: who should be able to sign in, the
50-call limit at 23 and 24 staff, interrupted runs, failed reads and decisions that change part way.
`app/api/staffAccessRoutes.test.ts` runs the suspend, unsuspend, staff login, coach and admin routes
against the same fake school (`lib/testing/staffWorld.ts`). Wave 5
chunk 2 added `lib/coachDisableImpact.test.ts` — the disable dialog's ⚠ RISK 8 list
(unmarked override-carrying lessons up to TODAY, future ones excluded because the RPC
deletes their overrides), reusing the shared completeness rule so guests count as expected
(§7.18); proven red by removing the future clamp and by blinding it to bookings. Wave 4 added
`lib/settlementPayload.test.ts` — the settlement INSERT payload, extracted so the unclaimed
modal and the orphan-lesson report build it through ONE function; it pins the DB CHECK
`settlement_amount_matches_kind` client-side (paid_outside carries the amount, written_off
strips it even when one was passed) and that `settled_through` is the line's latest lesson
passed through untouched. Proven red by sabotaging the builder. Wave 3 added
`lib/sessionRoster.test.ts` and `wages/domain/payoutItems.test.ts` — the two pure modules behind the
Lesson Coaches page and the Coach Wages breakdown, which **disagree on purpose**: the roster
module resolves access and uses `classes.coach_id`, the payout module resolves money and never
mentions it. Earlier: the eleven above plus `lib/tableSort.test.ts`,
`lib/studentCounts.test.ts`, `components/Table.test.tsx` extended for sorting, and the
payment-method pair `lib/packageCoverage.test.ts` + `components/PackageChip.test.tsx`
(the null-input fail-safe, the never-flag-ad-hoc and exhausted-is-low rules of
`isRunningLow`, the family-grain expiry filter, and the chip's three states incl.
"Package · 0 left" tinted, never "Ad-hoc").
`tableSort.test.ts` includes a case that runs in **four timezones**, pinning that sorting
never constructs a `Date` (§7.7 by construction). `studentCounts.test.ts` has one named for
the bug it prevents — *"NEVER says nobody when only inactive children hold the level"*
(§7.69). `Table.test.tsx` gained sortable-header render tests (click, reverse, `firstDir`,
`aria-sort`, non-sortable columns) plus width assertions, and keeps its `<Thead>`-owns-its-
`<tr>` call-site scan.
`SwimChapterApp` uses **jest-expo** (`jest.config.js`) — **19 files, 348 tests** (2026-08-11).
**2026-08-17 (Wave C)** added `lib/upcomingLessons.test.ts` — the parent upcoming-lessons
projection (weekday walk over ~4 weeks, per-`(class,date)` dedup), with the **public-holiday
exclusion proven red** (§7.179-era Wave C): a date on `tenant_public_holidays` is dropped, so
the app never lists a lesson on a day the pool is closed. **2026-08-21** extended it for
make-ups + extra lessons (§8.80): explicit rows tagged `kind`, pushed before the projection so
they **win a same-`(class,date)` collision** (asserted by kind), are **not** holiday-subtracted,
and the horizon bounds are inclusive at both ends. **2026-08-17
added `lib/creditNoteEmail.test.ts`** — two things. (a) The **ordering** pin: the credit-note email
request is `await`ed (bounded 3s) BEFORE `leaveScreen()`, because that is a `router.replace` which
unmounts the screen — an unawaited fetch is issued milliseconds before its own destruction, and a
coach locking their phone kills it. The test asserts the promise does **not** settle before the
invoke does; a fire-and-forget implementation turns it red while the neighbouring
"resolves once settled" test passes **vacuously**, which is why both exist. (b)
`mayHaveIssuedCreditNote` — the guard that keeps the COMMON save free: only a lesson **leaving**
`present`/`trial_paid` can issue a note, so every other save skips the round trip entirely.
Wave 3 added `lib/coachRoster.test.ts` (+23, pure role resolution: main / shadow / covered /
mine) and `lib/payoutBreakdown.test.ts` (+17, lessons vs corrections — a clawback-only line is
not a lesson taught). Historically **14 files, 188 tests**, scoped to
`lib/**` unit tests: `attendanceBulk`, `attendanceCompleteness`, `attendancePayload`,
`attendanceRoster`, `attendanceSession`, `attendanceSummary`, `attendanceWindow`,
`authErrors`, `claimCandidates`, `invoiceFunding` (which invoice lines a package funded —
a **reversed** draw is not funding, and garbage input yields no tags, never a crash),
`landing`, `lessonDates`, `packageCoverage` (the
mapper's fail-safe and `describeCoverage`'s exact Balances-line copy), `timeOfDay`.

**Component-render tests — first pass 2026-09-27, billing-critical surfaces.** The app uses
`@testing-library/react-native` ^13.3.3, with `react-test-renderer` pinned to **exactly 18.3.1** (unpinned,
npm picks 19.x and fails ERESOLVE against react 18.3.1). App: `features/mark-attendance/ui/*.test.tsx` —
`BlockedLesson` (says why, offers only leaving, no status control), `StudentMarkList` (each press reports the
right child and status/sub-type; the current mark shows; a make-up guest is never offered Trial; a holiday void
and a read-only view cannot be marked), `SetAllMenu` (applies exactly the option pressed; the backdrop applies
nothing), `AttendanceHeader` (no Set all when read-only), `CoachesPresent` (a tick flips only that shadow).
Admin (vitest + RTL): `invoices/page.test.tsx` (*Generate is greyed out for two reasons only*: 19 awkward states leave it
pressable, and only an unended month or a run going greys it; the card, button, confirm box and request name one month,
also across midnight and with a box open; nothing that needs attention folds into Past months; its reads and calls are mocked), `packages/ui/PendingPanel` + `HeldTable` (reference and
`amount_payable` per row; oldest request first; row actions act on THAT row and only on active packages; busy
locks; live balance; three distinct empty states; the capped notice). The others are props-only — no Supabase mock. Each
file records its mutation proofs in its header (§7.25). Traps: §7.285, §7.286.

**The attendance SAVE flow — second pass 2026-10-02** (`docs/plans/archive/ATTENDANCE_SAVE_TESTS_PLAN.md`), mocked at the dao
seam via `features/mark-attendance/testing/saveHarness.ts` (one ordered call log; dao mocks typed over the dao
modules' exports, so a new export without a default fails `tsc`; a tripwire throws if anything reaches the real
client). `domain/useSaveAttendance.test.ts` — nothing written while a child is unmarked or lacks a sub-type; a holiday
void never in the payload; uniform row keys (§7.67); a session resolved for another date never sent (§7.64);
CN001 stops; a failed coaches-present write is named but the save stands; the credit-note call only when a lesson
LEFT a billable status, and awaited before leaving; call order. `domain/useMarking.test.ts` — Set all confirms
before overwriting and never re-marks or deletes a holiday void (§7.312). `MarkAttendanceScreen.test.tsx` — the
route rendered whole: happy save, incomplete blocked, Set all → save; clock pinned (§7.313).
`domain/useAttendanceLoad.test.ts` now runs under `renderHook` (re-proven red against `61426c8^`). Mutations M1–M13,
U1–U3, S1–S4 in the file headers.

**Starts on and who-taught — Wave 4, 2026-10-05/06** (`docs/plans/archive/WAVE4_START_DATE_FRONT_DESK_PLAN.md`). pgTAP:
`enrolment_start_date.test.sql` (41 — explicit add/change mode, no coach arm, SGT=UTC noon storage, floor/future/
previous-window bounds with equality allowed, a later move refused past a mark + `dropped_dates`, `add_unclaimed_
student`'s old call shape; 13 mutations listed in its header) and `class_coach_terms.test.sql` (11 — operations:view
sees who taught, never a price; `class_rates` stays closed). Admin vitest: `lib/enrolmentStart.test.ts` (sealed /
unbilled / this-month buckets at both boundaries, the second press, today-only fallback, dropped dates),
`components/StartsOnField.test.tsx` (RISK 14 fallback; note §7.320 — no spy clearing), `students/domain/
useAddClass.test.ts`, `trials/domain/useTrialsConvert.test.ts` (RISK 13: the future-trial guard precedes the RPC),
`classes/ui/ChangeStartModal.test.tsx`, `lib/whoTaught.drift.test.ts` (no direct `class_rates` read, §7.318). Deno:
`dates.test.ts` `earliestEnrolmentDate` (07:00 SGT is that day); `package-emails/email.test.ts` `sgDateOfStamp`.

**The money screens — third pass 2026-10-05** (`docs/plans/archive/WAVE3_RENDER_TESTS_PLAN.md`, two lanes). Admin
(vitest, `app/(admin)/invoices/`): `ui/InvoiceTable.test.tsx` — Package and Credit each a `−S$` deduction in its own
column; Mark paid only on outstanding rows and on THAT row; per-row busy; the "Parent says paid" / "chat opened"
stamps behind the info button are SGT dates (proven under `TZ=UTC`, §7.315) and absent on paid rows; load-error / capped / no-number states.
The *Pending charges* two-tenant test (`PARTIAL_PAYMENT_FOLLOWUPS_PLAN.md` RISK 6, deferred since 2026-08-22):
`dao/invoices.repo.test.ts` pins `fetchPendingDebits`' whole query chain incl. the tenant filter (a chain recorder,
§7.314); `domain/usePendingDebits.test.ts` — the RPC gets the ROW's tenant, the reload the HOOK's; cancel or a blank
reason sends nothing; busy key `parent:tenant`; `ui/PendingDebits.test.tsx` — one parent at two businesses is two
rows; `page.test.tsx` — the page loads debits for its own tenant, and none for no tenant. Parent app (jest,
`features/`): `parent-home/ui/MoneySummary`, `child-profile/ui/BalancesCard` (incl. `describeCoverage`'s four
verdicts), `parent-home/domain/useParentHome` (home stays family-wide), `child-profile/domain/useChildProfile` +
`dao/childProfile.repo.test.ts` (the child card is THIS business only — PRD §5.6), on
`child-profile/testing/profileHarness.ts` (saveHarness's shape; fakes filter by their arguments). The D5 fix was
also probed against real local PostgREST (§7.314). 28 + 30 mutation proofs, recorded in the file headers.

Four of the app's suites exist because of bugs that reached production on 2026-07-26, and
what each one *pins* is the point:
- **`timeOfDay`** — `nowMinutesInSg()` returns the same number under four process
  timezones. 12 of its 21 assertions fail against the `getHours()` expression it replaced
  (§7.7).
- **`attendanceSession`** — a session id is inseparable from the date it was resolved for;
  anything else is `stale` and must be re-resolved (§7.64).
- **`attendancePayload`** — every row of an upsert carries an identical key set, and
  `hasUniformKeys()` catches the exact body shape that broke (§7.67).
- **`attendanceSummary`** — an empty roster is `no-students`, never `complete`, and only
  `complete` may quieten the Mark Attendance button. One test enumerates the whole state
  union, so **adding a state fails it** until someone decides where it belongs (§7.68).
- **`attendanceCompleteness`** also now pins the *opposite* rule deliberately: an empty
  expected set IS vacuously marked, because invoicing depends on it. The comment above that
  test explains why not to "fix" it.

> *This list had gone stale by six files before 2026-07-26 — it named five admin suites
> when eleven existed. Per §7.37 the runner is the fact and this paragraph is the hint:
> `find components lib -name "*.test.ts*"` in either app is the answer.*

_Note:_ both apps now **typecheck clean** and CI enforces it — a **Typecheck (tsc)**
step runs `tsc --noEmit` for `SwimChapterApp` and `SwimChapterAdmin` in the `frontend-tests`
matrix (§8d). The app's 5 long-standing `tsc` errors in
`app/(parent)/home/child/[id].tsx` (Supabase join typing) were cleared with an `any`
cast. Run `npm run typecheck` in either app locally — but see §7.11: a local pass can
still be a CI fail because the Next/Expo type stubs it leans on are git-ignored.

> **Every fixture has a `-teardown.sql`, and CI enforces it** (2026-07-26). `fixtures-*.sql`
> seed the **one** local database that every worktree shares, and `/session-close` forbids
> `supabase db reset` as the cleanup — so a fixture without a teardown leaves a session no
> safe way to clean up. `drivers/check-teardowns.sh` fails the build if a new fixture arrives
> without one; run it locally any time. Each teardown ends with a SELECT printing **0** for
> what it removed and **1** for each seed identity that had to survive — read that output.
>
> **No fixture or driver carries a captured UUID** (2026-09-25). `drivers/check-fixture-ids.sh`
> (CI, `repo-invariants`) fails on any UUID literal without `0000` in it — a hand-made id is mostly
> zeros, one copied out of a live database is random and breaks on the first `db reset` (§7.163).
>
> **No driver hardcodes a port** (2026-09-25). `drivers/check-driver-ports.sh` (CI, `repo-invariants`)
> fails on any `localhost:<port>` in a driver outside `lib.mjs`: import `ADMIN` / `EXPO` from `lib.mjs`,
> which read `ADMIN_URL` / `EXPO_URL`, so a worktree on its own ports drives its OWN build. The backlog
> item counted three offenders; the grep found eight.
>
> **No driver builds a date label outside `lib.mjs`** (2026-10-01). `drivers/check-driver-dates.sh` (CI,
> `repo-invariants`) refuses `to_char(…'Mon|Dy|Day…')` and any `toLocale*String` / `Intl.DateTimeFormat` call outside
> `lib.mjs` — labels come from `sgLabel()` / `sgMonthLabel()`, the apps' own en-SG formatter ("Sept", not "Sep").
> The coach Schedule's day labels drop the comma (`Sat 26 Sept`, scheduleFormat.ts `dayHeading`); match them with
> `sgDayLabel()`, and ONLY on Schedule text — every other screen still reads `sgLabel()`'s `Sat, 26 Sept` (2026-10-12).
>
> **An admin row action may live in the row's "…" menu** (UI restyle Phase 5, 2026-10-14). Reach it with
> `(await rowAction(row, "Void")).click()` from `lib.mjs` — it returns the inline button if there is one, else opens
> the menu and returns the item (items are plain `<button>`s inside the row, so `row.getByRole("button")` still sees them once open).
> Count with `rowActionCount(row, name)`, which opens the menu first — a bare `count()` on a closed menu is 0, and an
> "absent" check written that way passes vacuously.
> A non-label line opts out with `// date-label-ok: <why>` (§7.302).
>
> **No driver clicks and then sleeps for the outcome** (2026-12-13). `drivers/check-click-sleep.sh` (CI,
> `repo-invariants`) refuses `.click(…);` followed by `await <page>.waitForTimeout(N)` with N ≥ 2000 — a cold API route
> outlasts the sleep and the next `goto` aborts the write (§7.228). Wait with `lib.mjs`: `untilText(page, "Saved")`,
> `settles(page, () => …)`, or `pollUntil(() => sql(q) === "t")` for a DB outcome — all ≤30 s, none throws, so the
> check below reports what it saw. Opt out with `// sleep-ok: <why>` on the sleep line. Self-tests on every run.
>
> **No pgTAP test or fixture holds an expiring literal date** (2026-10-01). `scripts/check-test-dates.sh` (CI,
> `repo-invariants`) fails on a quoted `'YYYY-MM-DD'` / `'YYYY-MM'` at or after the marking floor (1st of last month,
> SGT) unless that line ends `-- date-literal-ok: <the gate that makes it safe>`. Derive instead where you can (the
> `td` table in `trial_onboarding.test.sql`). It prints `scanned P pgTAP + F fixture files, L literals, E exemptions`
> and exits 2 if it scanned too little. Local proofs only: `CHECK_TEST_DATES_FLOOR=YYYY-MM-DD` or file arguments
> (refused under `CI`). An annotation needs a static clock audit, not a pin run (§7.305, §7.308).
>
> **Since Wave 7 (2026-10-06) a pinned pgTAP file is SKIPPED here** — its literals are relative to the pinned clock
> and cannot expire. "Pinned" is decided only by G1's predicate (`scripts/lib/pgtap-pin.sh`, RISK 9), so a pin in a
> comment / with `false` / before `BEGIN` / without the `clock pinned` assertion is still scanned. It now prints
> `scanned P pgTAP (K clock-pinned, skipped) + …`.
>
> **Every dated pgTAP file pins the clock — G1** (`scripts/check-pgtap-clock.sh`, required since Wave 7 T5). The
> exact header: `BEGIN;` → `SELECT set_config('swimsync.now', 'YYYY-MM-DD hh:mm+08', true);` → [`CREATE EXTENSION IF
> NOT EXISTS pgtap;`] → `SELECT plan(N);` → `SELECT is(app_today(), '<pin date>'::date, 'clock pinned');`, and no raw
> `now()` / `CURRENT_*` / `'today'` / `session_window_start()` arithmetic outside a line marked `-- clock: stamp`. A
> file that tests the clock itself opts out with `-- clock-free: <reason>` (only `app_clock.test.sql`). A NEW
> dated test copies that header; read `app_now()`/`app_today()` or literals, never the wall clock. Never literalize
> the subject of an assertion (§7.338). 2026-10-06: 92 files = 83 pinned, 1 clock-free, 8 date-free.
>
> **No migration reads a raw clock — G2** (`scripts/check-migration-clock.sh`, required). Migrations newer than its
> CUTOFF (M3, `20261006000500` — never raised; a later migration marks its stamps instead) may not hold `now()`/`CURRENT_*`/`clock_timestamp`/… except on a line marked
> `-- clock: stamp` or `-- clock-real: <why>` — plus an `EXEMPT` list of exact `file:line` pairs for an applied
migration that carried pre-Wave-7 stamps verbatim (today: three lines of `20261009000100`, §7.354). Since 2026-12-13 it
> also refuses `<x>_at::date` / `app_now()::date` (the UTC date, §7.195) unless the line ends `-- sg-date-ok: <why>`;
> it does not check `>` vs `>=`. The backstop it cannot route around is the **frozen clock census** in
> `app_clock.test.sql` (below). **No edge function takes the UTC date of a timestamp — G3**
> (`scripts/check-functions-sg-date.sh`, required): `slice(0, 10)` / `split("T")[0]` in `supabase/functions/**`,
> allowlist file + function exact, or `// utc-date-ok: <why>`. Blind to `.substring(0, 10)` and Intl (script header).
> Since 2026-12-17 it also refuses `[zoneless-midnight]` (§7.227), which the allowlist never excuses; canary on every run.
> Its comment-stripper is not the lexer G3-apps has: a `//` inside a string (a URL) hides the rest of that line.
> **Neither app does either — G3-apps** (`scripts/check-apps-sg-date.sh`, repo-invariants): every tracked non-test
> source file in `SwimChapterApp/` + `SwimChapterAdmin/`; `slice`/`substring`/`substr(0, 10)` on ANY receiver and any
> `split("T")`; per-line `// sg-date-ok: <why>` only, no allowlist. Its comment-stripper is a lexer (strings, templates
> with `${…}` as code, regex literals) and matched TypeScript's scanner on all 815 files. Proven red on the old bodies
> of Wave 8 Bug ledger #3–#5 and green on benign edits, on macOS awk and Ubuntu mawk (§7.231). Two more rules since
> 2026-12-13, each hit tagged: `[zoneless-midnight]` a string ending `T00:00:00`/`T23:59` with no offset (§7.227) and
> `[week-in-useState]` `useState(startOfWeek|mondayForOffset|addDays(…))` (§7.95).
> **Every SGT shell date asserts +0800** (`scripts/check-sg-tz-assert.sh`, repo-invariants, §7.310): a tracked `.sh`
> running `TZ=Asia/Singapore date` must also check `date +%z` is `+0800`. Self-canary both ways.
> **Test-runner clock pins** (jest + vitest, 2026-12-13): both configs set `TZ=UTC` (on `purge/phase3-runtime` until
> its N1; `testTimezone.drift.test.ts`, §7.315), and `lib/attendanceClock.drift.test.ts` makes any jest test that
> reaches `useAttendanceLoad` mock `todayInSg` (§7.313).
> **September reads "Sept" — G-Sept** (`scripts/check-sept.sh`, repo-invariants, §7.302): the word `Sep` on a code
> line in either app or any edge function, an `"en-US"` Intl, or `to_char(…'Mon')` in a migration from
> `20261009000100` on; per-line `// sept-ok: <why>`. Canary + scan-count floor exit 2. Proven red on the pre-fix month
> lists and the 13 pre-migration bodies (32 hits). Its DB half is `sg_date_label.test.sql` (pgTAP table).
>
> **Every fixture is now LOADED by CI too** (2026-08-01), by
> `drivers/check-fixture-roundtrip.sh` — its own CI job, `fixture-roundtrip`, split over two
> runners (2026-12-22). It runs **two passes**:
>
> - **Pass 1, isolated** — snapshot every base-table row count in `public`/`auth`/`storage`,
>   apply the fixture with **`ON_ERROR_STOP=1`**, apply its teardown, assert the counts came
>   back identical. This is the round-trip from `docs/WORKTREES.md` Phase 4, automated.
> - **Pass 2, stacked** — apply all 14 in sequence *without* tearing down between them, then
>   unwind in reverse. Each fixture's per-table footprint is compared against its isolated
>   one: a fixture that touches only its own rows behaves identically on top of thirteen
>   siblings, so **a divergence is §7.63's signature** and fails the build.
>
> **`ON_ERROR_STOP=1` is the load-bearing part.** Measured 2026-08-01 by re-introducing
> §7.62 (dropping `tenant_id` from a fixture's insert): plain `psql` **exits 0**, buries one
> `ERROR` line in its output, and creates **1 of 3** students. The fixture half-loads, the
> driver then scores low, and the low score reads as a *product* regression. With
> `ON_ERROR_STOP=1` it exits 1 and names the constraint. Re-introducing §7.63's unscoped
> `CROSS JOIN` reproduced its documented second-order failure — the
> `one_active_enrolment_per_student` violation that means the fixture's **own** children
> never enrol. Both detectors were proven to fail without the fix (§7.25) before shipping.
>
> Run it locally any time (the stack must be up); it restores what it found, so it is safe
> beside a sibling worktree. `--only <name>` checks one fixture, `--isolated-only` skips
> pass 2.
>
> **Two rules for writing a new fixture, both learned by this check refusing to run:**
> 1. **It must load against a bare seeded database.** `fixtures-phase4-billing.sql` used to
>    `RAISE` unless a human had registered its parent through a browser first, which made it
>    the one fixture nothing automated could ever check. A fixture that needs an account
>    seeds it itself (insert `auth.users`; `handle_new_user` fans out to profiles/parents),
>    guarded by an existence test **on the email**, since a UI registration mints a random id.
> 2. **Scope every write to rows you own** (§7.63), and never reach for an unordered
>    `LIMIT 1` (§7.73). If a fixture genuinely must write beyond its own rows, declare it with
>    `-- roundtrip-exempt: cross-fixture-writes — <why>` and make the teardown compensate; the
>    declaration is echoed on every run and exempts pass 2 only, never pass 1. **Nothing
>    declares it today.** The one fixture that did — `fixtures-trial-onboarding.sql`, which
>    marks every child enrolled in its class to build a *complete* month — stopped needing it
>    on 2026-08-01 by owning its class instead of borrowing one. Prefer that fix: an exemption
>    is a compensated hazard, and this one broke CI before it was removed (§7.73).

> **Every driver runs NIGHTLY in CI as of 2026-08-05** (`.github/workflows/ui-drivers.yml`,
> 03:17 SGT daily — GitHub starts it hours late, so read the run's own time — + a manual Run-workflow button), via
> `drivers/run-all-drivers.sh` — which is also the way to run the whole set locally. Since 2026-12-22 CI splits it over
> five runners (`--shard 1/5` … `5/5`), and the `report` job combines them with `scripts/merge-driver-parts.mjs`. That job
> is red if any driver was not reported exactly once: `NOT RUN` in the summary means a part died, so read that part's job log.
> **A few chosen drivers: `scripts/browser-tests.sh <name>…`** (1 to 15, since 2026-12-24), on GitHub or this Mac. On GitHub it pushes the branch and the `plan` job
> shares the names over up to five runners.
> The protocol per driver is uniform, deliberately: `supabase db reset` → kong restart
> (§7.44) → load its fixture → run it under a hard timeout. The next reset is the cleanup,
> so teardowns are not run — which is why this must NEVER run beside a sibling worktree
> (§7.55). An `--only` run has no next reset, so it does tear down, and since 2026-12-17 a teardown that fails
> makes the run exit 4; the driver's own row stays PASS. Exceptions and the fixture map live in the script header. On failure the
> workflow updates ONE rolling `ui-driver-rot` issue (green closes it); triage rule:
> product changed → real regression; driver/calendar assumption moved (§7.73) → fix the
> driver. Its first full sweep found and repaired SEVEN rotted drivers and one flake —
> none of them a product bug.

_UI drivers (`.claude/skills/run-ui-playwright/drivers/`, each also runnable by hand):_
`verify-unmarked-lessons.mjs` + `fixtures-unmarked-lessons.sql` drive the whole
unmarked-lesson loop (admin gap report → coach backlog → mark → both go green);
`verify-parent-attendance.mjs` covers the parent Attendance screen — chip geometry read
from the DOM, plus all three empty states (unassigned / nothing marked / filtered out);
`verify-tz-saturday.mjs` pins the SGT-vs-UTC regression (§7.7) using Playwright's clock
API — it **fails on the pre-fix code**, which is the point. **5 checks**, needing only
seed data and no fixture: pinned to 2026-07-18 07:30 SGT (= Friday 23:30 **UTC**), it
asserts the header, the class list *and* the date the attendance screen actually targets,
because the list can be right while the target is wrong — and that disagreement *is* the
bug. Hardened 2026-08-03 after a bad heuristic wrongly filed it as assertion-less: it now
carries `detail` on every check, records a crash as a **failed check**, closes the browser
in `finally`, and **exits non-zero on a run that asserted nothing**. All three guards
proven by mutation;
`verify-smoke-admin.mjs` + `verify-smoke-app.mjs` (added 2026-09-13, playbook §7.3) open **every**
route in each app once — 32 admin routes as tenant admin / platform admin / logged out; every app
screen as coach / parent / logged out (Register and Forgot password by deep link since 2026-09-25) — and assert the page's own `<h1>` (admin, exact; a lesson and a class being assessed also carry their details there) or a
screen-unique literal (app), plus no `pageerror` and no `console.error` while it loaded (failed
request URLs attached; `IGNORED_ERRORS` is EMPTY since 2026-09-26, §7.275 — keep it so). The app twin reaches nested-stack screens by PRESSING from the landing tab,
not by deep link: the root layout's session restore replaces a deep link with the landing tab, so the
target is mounted-but-hidden (lib.mjs, `includeHidden`) and its buttons are unpressable — a one-read
render assertion on such a screen was green, then red, with no change. No content assertions: they are the net for the pages **no other driver
opens** (seven admin pages and most small app screens on the 2026-09-12 map), and the once-per-batch
gate of the feature-tier lite track. `smoke-app` reuses `fixtures-payment-collection.sql`; the admin
one runs on bare seed. **One content check, added 2026-10-14 (UI restyle 4.6):** the bad-token `/package` page
offers *Sign in to SwimChapter* and it opens `/login` (a Playwright click on the link; `pressByText` also presses an
`<a>` leaf itself since 2026-11-19, §7.382). **And (2026-11-11):** Profile → *Add Child Profile* → *+ Add another coach or
school* asserts the URL stays in the Profile stack AND the selected tab is Profile (`[role="tab"][aria-selected]`;
innerText carries icon glyphs first, so compare the last line). They replaced `smoke-admin-screens.mjs` (four routes, no exit code — it
could not fail, so it never ran in the nightly). First run found one product wart on
`/profile/contact` (two `eq.undefined` queries before the session restores) — fixed the same day;
`verify-bulk-setall.mjs` (+ reuses `fixtures-unmarked-lessons.sql`) drives the bulk
"Set all" menu — the RN-web dropdown renders, the confirm guard fires only when a student
is already marked, and a bulk save persists `cancelled_rain` to the DB;
`verify-class-edit.mjs` drives the admin Classes page — the create form no longer defaults
the day (required choice), an existing class edits Saturday→Sunday and persists, and once the class has a
lesson (inserted by the driver, deleted in a `finally`) the Day field is disabled with its "Fixed — …" line (7 checks,
2026-12-12; the lesson's weekday is matched by ISO number, never `to_char` — §7.411);
`verify-packages.mjs` (+ `fixtures-packages.sql`) drives prepaid packages across both
UIs — the parent card shows the LIVE count (9 of 10, the un-invoiced lesson already
subtracted), request → PayNow (the requested package's price, not the held one's) →
pending → admin confirm → Active, the students "running low" filter obeys its
per-tenant threshold in both directions (since 2026-09-24 the threshold is SET, now on Settings → Packages for sale, and
Students is re-loaded, so the check reads the stored value — typing on Students never refreshed the verdict,
so the old check could not go red; it also asserts Students' read-only line), and the **payment-method chip is asserted BY
NAME on the discriminating siblings** (§7.75): Pablo (Group class, covered) wears
"Package · 9 left" on the parent home / "· 14 left" on the admin Students row after the
second purchase, while Pia (Private-only, same family) wears "Ad-hoc" on both — the pair
the old by-parent sum labelled identically — plus the child profile's family-shared
Balances line, and — since 2026-08-09 — that the package's PayNow screen carries its
`PKG-YYYY-NNNN` reference (22 checks);
`verify-package-renewal.mjs` (self-seeding into the seed tenant, own teardown; added
2026-08-15) — the renewal-offer loop on the admin UI (7 checks): a low family surfaces in
the *Generate all* preview → Confirm calls `create_package_offer` → a PENDING offer with
`offered_by` + a minted `public_token` appears → *Payment received* shows the OFFERED start
read-only (RISK 3) and activates the package **with that start date**. The public `/package`
page half is proven separately against the served function (the Deno suite + the deploy
curl). **It OWNS its class** (created here, coach looked up by email) — a hardcoded seed id
would break on the next reset (§7.163). The Actions-drawer move (2026-08-15) also updated
**`verify-active-inactive`, `verify-contact-details`, `verify-multi-class`**: each opens the
per-row **Actions** drawer. Account holds Set inactive, Family holds Contact details, and Swimming holds Add class, Remove and Grade skills.
`verify-referrals.mjs` (self-seeding into the seed tenant — it OWNS its class/product/families,
own teardown that restores the tenant's referral programme; added 2026-08-15) — the referral
discount on the admin UI (13 checks): the Referrals page shows a family's `REF-` code; and above
all the **RISK 7 three-way byte-identity** — a referred low family's *Generate all* preview, the
created offer's `amount_payable`, the WhatsApp queue price and the `/package/<token>` pay-page
headline are ALL `S$288.00` (the discounted price, from ONE source). Then *Payment received*
converts the referral and earns the referrer a reward (double-sided); void is refused on a claimed
package (RISK 6, called AS the admin so `can_admin_tenant` passes); a same-household referee mints
no reward (RISK 1). The pgTAP owns the reserve/expiry rules; this proves the price surfaces agree;
`verify-class-deactivation.mjs` (+ `fixtures-class-deactivation.sql` and its
`-teardown.sql`) — **21 checks, and check 7 is a DEPLOY GATE, not a regression test.**
§7.109's whole mitigation is that the retire → reload → restore round trip completes
**through the UI alone, touching no SQL**; if it cannot be made green, the engine change
must not ship, because the alternative is a month blocking on a class nobody can see.
Proven red by restoring `loadClasses()`'s `.eq("is_active", true)` — it fails on exactly
that check. Check 3 is the §7.28 control (a **known-ACTIVE** class carries no *Retired*
badge): assert only on the retired one and a page that badges everything passes. Checks
8–11 drive both refusals and assert the message NAMES the child or the guest, plus that
nothing was written. Its fixture uses `ON CONFLICT DO UPDATE` to reset `is_active` /
`deactivated_at` — §7.113, learned when a sabotage run died mid-way and the next run
blamed the fixture. Three consecutive clean runs.

`verify-paynow-fallback.mjs` (+ `fixtures-paynow-fallback.sql` and its `-teardown.sql`)
drives the PayNow chain through **all three states a business can be in** (22 checks). It sets the
seed tenant's `paynow_uen`/`paynow_mobile` between cases and **restores them in a `finally`** (plus
again in its teardown), because those are rows it does not own. **Case B is the one that earns the
file**: a number that can't make a QR — `912345678`, nine digits. The database refuses it since
2027-01-01, so the driver puts it in the parent's network reply. There `selectPayNowProxy` says
*configured* while `buildPayNowPayload` throws, so the parent must still get a payable PayNow ID,
amount and reference rather than a grey placeholder. The coach's PayNow popup says whether a number
is set, names the admin page that adds one, and offers no picture upload (removed 2027-01-01).
Proven red (§7.25): restoring the `packageId` early return turned 7 checks red;
`verify-tenant-provisioning.mjs` drives creating a business end to end across the platform
panel and a second browser context - mismatched confirmation email refused, join code shown,
the delivery outcome stated explicitly, `invited` -> accept -> **the new admin signs in** ->
`active` (15 checks; the sign-in is the load-bearing one, per 7.19).
⚠ **It needs `RESEND_API_KEY` UNSET** — with a key the invite link is emailed rather than shown, and the
last seven checks cannot run; the driver now says that and fails instead of skipping. **A short run is the
thing to notice here: `5/8` is not a small failure, it is seven unrun checks** (§7.228, which also carries
why its waits are outcome-based and why its assertions are scoped to the success panel);
`verify-invoice-controls.mjs` drives the admin invoice controls — it MEASURES the toggle's
track and knob rects from the DOM (§7.34) **in rem, not pixels** (§7.193 — the admin root
font-size shrinks with viewport width), asserts the knob stays inside the track and the
switch is locked, and that the billing month defaults to and is
capped at the last completed month;
`verify-trial-onboarding.mjs` (+ `fixtures-trial-onboarding.sql`) drives the case of a
**billable lesson with nobody to bill** (15 checks since 2026-09-22 — the five new ones: the engine
WROTE a `billing_runs` row; after a **reload** the Close (month) card shows the month *Open* with
its reason and "as of last run"; the card's *Unclaimed* button reopens the modal; and after settling,
the card **does not offer the child again** (RISK 6). It never re-generates after settling — that
would seal the seed tenant's month (plan RISK 4). Red with the card removed): generation names the unclaimed child,
explains it as a *missing parent account* rather than unmarked attendance, offers the settle
actions inline, and **does not seal the month** — sealing would strand those lessons the
moment the parent finally registered, the permanent-underbill shape of §7.8/§7.13/§7.32.
It refuses to run at all (**exit 1**) when its fixture is absent, rather than scoring on an
empty database — §7.62's lesson applied at the driver.
> **Rewritten 2026-08-01 after a week broken, and how it broke is the lesson.** It used to
> open by adding a walk-in through the coach's attendance screen; `912bd11` deleted that
> control **two hours after the driver was written**, when a trial became a booking the admin
> arranges ahead of time. From then it failed check 1 and then *crashed* on the tap, so the
> six billing checks behind it were unreachable and it guarded nothing. The repair was to
> change the **subject** — every surviving assertion now points at the fixture's
> `Fixture Walkin` and reaches the screens by URL — not to rebuild a deleted flow. Two checks
> were dropped deliberately, and the reasoning is in the driver's own header.
> Its roster check is **defence in depth** (the walk-in arrives via either the
> both-ends-inclusive enrolment span or the attendance union), so one regression will not turn
> it red; `lib/attendanceRoster.test.ts` pins the two mechanisms separately;

`verify-invoice-overdue.mjs` (+ `fixtures-invoice-overdue.sql` and its `-teardown.sql`;
`docs/plans/archive/OVERDUE_INVOICES_PLAN.md` Unit 5, 34 checks — +6 on 2026-12-23: each row's main button, and the
rows behind each money card add up to it; +2 on 2026-11-18: the moved row's every move,
in its details since 2026-12-20, for the editor and a Billing: View admin) drives due dates and Overdue end to end:
the admin's Due column and tag from the database's verdict — Overdue, **Claimed beats Overdue**, and
a **due-today** invoice that is NOT overdue (the boundary at the UI layer) —, *Days to pay* saved
through the real tenants PATCH and re-read after a reload, *Change due date* (row menu → modal →
the DB moved, one audit row, the row re-reads Outstanding), a Billing: **View** admin offered no
Change due date, the dashboard's to-do item for one overdue invoice, the parent's Billing list, and the
sessionless public page (overdue, and a claimed one reading Due). **Overdue comes from the fixture,
never from a pinned future clock**: `--now` replays only the past, so each invoice's `generated_at`
is backdated from `app_now()` and the trigger derives its due date (§7.360). The fixture's business
is named "Overdue Driver Swim" — so a check for the ABSENCE of overdue text looks for "was due",
never the word "Overdue". Proven red: Claimed/Overdue order swapped in the admin's
`lib/invoiceTag` → 25/26. Requires `supabase functions serve` beside both dev servers.

`verify-payment-collection.mjs` (+ `fixtures-payment-collection.sql` and its
`-teardown.sql`) drives fee-free payment collection (PRD §7.21) end to end (20 checks):
the admin's PayNow settings round-trip incl. `+65` normalization, the WhatsApp button's
**popup is caught, never Sent** — asserting the right number and that the message
carries the tokenized link and reference (wa.me 302s to `api.whatsapp.com/send`, so the
number, not the host, is the assertion), the "chat opened" stamp wording (never
"reminded" — RISK 7), the tokenized page rendering **sessionless** (amount, reference,
computed QR, Save-QR; the amount asserted as `S$88.00` since UI restyle 4.5 — a bare `$88.00` matched both), a bad token's
"Invoice not found" offering *Sign in to SwimChapter* (4.5), the RISK 4 auth-gate pair (sessionless `/billing` still bounces
to login; a SIGNED-IN parent opening the public link is not stolen from it), the
sessionless "I've paid" claim, the admin's "parent says paid" badge + Claimed filter,
the converged RPC Mark Paid, and the public page's paid state. **The fixture resets its
invoice on every load** — re-load before each run. Requires `supabase functions serve
public-invoice` alongside both dev servers. What it deliberately does NOT prove: a real
bank app accepting the QR (that is the manual release gate);
`verify-admin-calendar.mjs` (+ `fixtures-admin-calendar.sql` / `-teardown.sql`, 22 checks) drives
the admin **Calendar**: two overlapping fixture classes land in two lanes, cards read `3/3 FULL` and
`1+1/6` (enrolled + make-up guest / capacity), the substitute reads `(Sub)`, hover lists the roster
with the MAKE-UP chip, click pins, Today/‹/› move the URL date, the time gutter stays at x=0 after a
horizontal scroll, month/agenda render, the coach filter keeps the substitute's lesson, double-click
lands on `/lessons/…`, the Week view at 1440px has no blank band right of Sunday (2026-11-18; red on the old
fixed-width columns, band=50px; an overflowing week — every Saturday, 3 lanes — is measured scrolled fully right,
§7.304) — and, read through psql, **the `lesson_sessions` count is unchanged after the
whole run** (the calendar is read-only by construction; ADMIN_CALENDAR_PLAN RISK 4). Every URL-driven check (›, Today,
day number, coach filter) WAITS for the URL / re-rendered grid rather than a fixed 400 ms (2026-09-24 — the
fixed timers failed 5 checks with router fetches slowed 1.5 s).
`verify-admin-lesson-detail.mjs` (same fixture — it is mapped in `run-all-drivers.sh`; 32 checks;
needs Expo too) drives the **lesson page** and the **Lessons** list: the **Schedule section's badge
equals the `mode=needs` page-row count** (§7.18 parity — the `tenant_unmarked_lesson_count` RPC vs the
page's own predicate; proven red by breaking the SQL's "ended" `OR`→`AND`); Needs-marking lists the
partial lesson and a row opens it; an admin save lands as attendance rows AND an `audit_log`
`attendance_saved` row (psql); `/attendance` shows the mark; a per-lesson Holiday confirms with the
count; a below-floor lesson shows the closed banner with the billed row still editable as a
correction, and re-marking a row whose credit is applied is refused with the CN001 message (the
fixture builds a billed lesson + applied credit); an off-weekday date is "not a lesson" (no Save);
assign/remove a substitute; booking a make-up into the FULL lesson is **REFUSED by the database**
(capacity is a hard limit since `20260820000200` — no "Book anyway"; the refusal sentence shows and
the guest is not added), and after **raising the class's maximum** the guest appears as `3+1/4`; then
the **coach app** opens the same lesson, saves, and the admin's holiday row survives (RISK 7). The
`finally` restores Rose to capacity 3 and removes the driver-booked guest; the fixture's
`ON CONFLICT DO UPDATE` re-asserts `rose_cap = 3` (plan RISK 4). **A re-run needs a full `db reset`,
not just a fixture re-load** — the driver books and marks through the UI.
`verify-cancel-lesson.mjs` (same fixture — mapped in `run-all-drivers.sh`; 17 checks; needs Expo too;
§7.203/§7.204) drives **advance-cancel**: NEXT WEEK's Rose lesson (Rose runs on today's weekday, so
today+7 is always a real future lesson) offers *Cancel this lesson*; the confirm is disabled until a
reason is typed; after confirming, the cancelled banner shows the reason, Save/Set-all/booking are
disabled, *Restore* replaces *Cancel*, and psql reads `status=cancelled` + `cancelled_at` + the reason;
the read-only calendar's day view shows the Rose card with the **Cancelled** chip; the Classes page's
*Cancel a lesson* entry used on a PAST date renders the RPC's own "has not happened yet" refusal and
writes nothing (RISK 2, §7.32); the **coach app's** Schedule → next week → the fixture's COMING UP day
expanded BY NAME (§7.101) shows the Rose card struck "Cancelled by your admin"; Restore clears the
banner, re-offers Cancel, and the row is a plain scheduled session with one `lesson_cancelled` + one
`lesson_restored` audit row. **Re-runnable**: the `finally` deletes the bare session row the cancel
created (restore keeps the row, flag cleared), so the fixture's session count is unchanged.
Unit: `lib/calendarLessons.test.ts` (33 — incl. the advance-cancel pair: a cancelled session is
progress `cancelled` with nobody enrolled and the reason carried, and a live guest on it is still an
expected unmarked guest; the SGT retirement cut-off pair and the
`enrolled+guests === expectedStudentsOn` parity assertion), `lessons/[classId]/[date]/domain/adminAttendanceSave.test.ts` (11 —
mock deps: only changed rows sent, holiday kept, each step's error surfaced by name, no
`session_coach_absences` call), `lessons/[classId]/[date]/domain/lessonMarking.test.ts`, `lib/classColours.test.ts`,
`lib/timeOfDay.test.ts`, `components/calendar/LessonCard.test.tsx`, and
`lib/attendanceSave.drift.test.ts` (five coach-app helper copies byte-identical). pgTAP:
`class_capacity_colour.test.sql` (12) and `admin_marks_attendance.test.sql` (22 — a PURE tenant admin
creates the session, upserts incl. holiday, writes the audit row, is refused below the floor / off
weekday / ahead of today / on another tenant, mints exactly one credit note and meets CN001).
`class_capacity_limit.test.sql` (29 — capacity as a HARD limit, `20260820000200`): the two axes of
Decision 3 — a **roster** trigger refuses the over-cap enrolment (own cap / inherited default /
unlimited / closed-span frees a seat / reactivation / same-statement multi-row / the raise-the-max
escape), and the **booking** RPCs refuse the over-cap guest by span (a duplicate child hits the
unique index not "full" — RISK 1; an already-booked child hears "already booked"; a coach is
admin-refused on every direct path; `add_unclaimed_student`'s now-**closed** coach arm is covered (16a: the
class's own coach hits the AUTH gate, never capacity — §7.202); the
closed-today-still-covers and future-guest asymmetries are pinned — RISK 6).
`tenant_unmarked_lesson_count.test.sql` (13 — the Lessons-badge count, `20260820000300`, a scalar
copy of `/lessons?mode=needs`): built up one class at a time so each assertion pins one behaviour —
a past untouched lesson and a partial one count; fully-marked / fully-holiday / today-not-ended /
before-the-floor do not; a guest-only trial lesson counts; a retired class's post-retirement pattern
date is skipped unless a session row exists; plus the authz gate (stranger / other tenant's admin /
coach refused, platform admin allowed).
`class_capacity_lock.test.sql` (3 — the last-seat lock, `20260821000200`, §7.198): a **structural pin** that
`book_makeup` / `book_trial` / `enforce_class_capacity` each hold a `FROM classes WHERE id … FOR UPDATE`
before the count — a true two-writer race is not provable in single-session pgTAP (one transaction, rolled
back), so this asserts the lock statement is present, matched by the whole `FROM classes WHERE id … FOR
UPDATE` shape (not a bare `FOR UPDATE` a comment could satisfy), proven red against the pre-lock build.
`class_retirement_guard.test.sql` (12 — the raw-`UPDATE` retirement guard, `20260821000300`, §7.199): an
**authenticated** raw retire of a class with an open enrolment / a future guest is refused by
`trg_class_retirement_guard`, and nothing is written; a clean class retires and reactivates; a false→false
move of `deactivated_at` on an already-retired class is refused (the date-move sibling); an ordinary edit of
an obstructed **active** class and reactivation of an obstructed **inactive** one are NOT blocked (the §7.112
partners); and the `auth.uid()` trust boundary is pinned — a no-user (superuser/service_role) context is
exempt, which is what lets the Deno engine tests and the pgTAP fixtures force retired states (they clear
`request.jwt.claims`, since `RESET ROLE` alone leaves the LOCAL claim set). Red-first proven.
`booking_retire_race.test.sql` (8 — the booking-vs-concurrent-retire close, `20260821000400`, §7.200): a
**structural pin**, same limitation as `class_capacity_lock` (a two-writer interleave is not provable in
single-session pgTAP). Asserts on both `book_makeup`/`book_trial` bodies that the `FOR UPDATE` class-row lock
is present, that an under-lock `is_active` re-check (`WHERE id = p_class_id AND is_active`) follows it, that
the lock now precedes the `class_effective_capacity` read (so it is UNCONDITIONAL, no longer gated by
`v_cap` — the discriminator against the pre-`20260821000400` body), and that the order is
lock→re-check→INSERT. Red-first proven: restore the `20260821000200` bodies and assertions 3–8 go red while
1–2 (the lock string, already present for the capped path) stay green — that split is the file's signature.
`advance_cancel_lesson.test.sql` (35 — advance-cancel a lesson, `20260821000700`, §7.203/§7.204): the
`cancel_lesson`/`restore_lesson` RPCs and every guard the migration touches. Authz (stranger refused on both);
RISK 2 (past and TODAY refused — the coach's `cancelled_rain` mark is that path; a session with attendance rows
refused; restore into a month sealed in `billing_periods` refused); RISK 3 (a live trial guest on the date is
refused BY NAME; `book_trial` and `schedule_extra_lesson` refuse a cancelled date); RISK 4 (a raw `attendance`
INSERT on a cancelled session is refused by `guard_attendance_date()` — 14 for a future date, where the message
must say "cancelled" not "has not happened yet", and **19 for a PAST one**, the stale-screen shape); the client
cannot set or clear the cancel columns (`guard_session_date`); the CHECK ties `status` to `cancelled_at` even
for a superuser; the two SQL copies of "owed a mark" skip the cancelled date and count it again after restore;
`mark_day_holiday` voids nothing on it and `unmark_day_holiday` does not delete it; audit rows; grants. Dates
are `today_sg()`-relative (§7.7) — Class A runs on TODAY's weekday with 00:00–00:01 times so today's lesson
always counts as ended for the badge count. **Red-first, measured two ways:** with the FIVE pre-migration bodies
(guard + the two unmarked functions + the two holiday functions) 14, 19, 26, 27, 32, 33-pre, 33 go red — and 20/21
stay green ONLY because the old guard let 19's mark leak, so a second probe with just the two old unmarked
bodies turns 20 and 21 red. That two-step is the file's signature.
`enrolment_retire_race.test.sql` (2 — the roster-axis twin, `20260821000500`, §7.201): the same STRUCTURAL
pin on `enforce_enrolment_schedule`, asserting its class read carries `FOR UPDATE` and that the lock is on the
ENTERED class (`WHERE c.id = NEW.class_id … FOR UPDATE`) so `is_active` is read under it. Red-first proven:
both go red on the pre-`20260821000500` body (unlocked read). A count-of-`FOR UPDATE` assertion was dropped
on purpose — the token also appears in the function's explanatory comment, so a text count can't separate the
SQL lock from the prose (fragile, not protective); the "lock the entered class only" prohibition is carried by
the migration header and the function comment instead.
`verify-makeups.mjs` (+ `fixtures-makeups.sql` and its `-teardown.sql`) drives a make-up —
an enrolled child guesting one lesson of another same-category class — end to end through
both real UIs (15 checks): the admin's booking form is child-first via **one search box
matched against the child's name OR their class's title** (`lib/makeupSearch.ts`; the
driver exercises both paths — found by class name first, by child name on the second
pass), the class list is the same category **minus the child's own class**, the date list is the host's real lesson
days **plus the fixture's off-schedule extra session on today's date** (which is what lets
the coach marking-screen checks run whatever weekday it is), the duplicate-slot refusal
surfaces the RPC's own sentence (§7.32), the host coach's roster shows a "Make-ups coming
up" panel **naming the guest** (the widened `coach_serves_student()` at work — an RLS gap
here silently `.filter(Boolean)`s the child away rather than erroring), the guest is NOT
counted a member (`Students (0)`), the marking screen lists them with a "Make-up" chip,
and the parent's Lessons page lists the make-up **in addition to** the weekly class
block. The test host ends at `24:00` because the parent list drops a lesson at its end minute.
`SwimChapterApp/lib/makeupFixture.drift.test.ts` checks every minute from 23:45 through 23:59 SGT
and the following midnight. The original end time lost all 15 minutes. A 23:59 end lost the last one.
Coach screens are reached by fixed-id deep links (§7.58 — tab taps force-click the
overlaying screen). **Re-load the fixture between runs** — the driver books through the
real UI, so a second run against the same state trips its own duplicate refusal;
`verify-trial-visibility.mjs` (+ `fixtures-trial-visibility.sql`) drives a booked trial from
all three sides — the parent is told WHEN, the coach's roster lists trials coming up, and
Unassigned Children **excludes** an upcoming trial while **keeping** a past one; its last
two checks book a trial *while the admin page is already open* and prove the enrolment
guard refuses the first press **and wrote nothing** (11 checks). **It found two RLS gaps
that would have shipped the parent card completely dead** — see §7.48;
`verify-trials.mjs` (no fixture — it drives the seed's one class and writes through the
UI, so a reset is its cleanup) covers the admin half: the unpriced-category reminder
disappearing **per category**, the trial price saving as a new effective-dated row, the
lesson picker offering only that class's weekday, the booking landing on the Trials page,
and then the coach half — the trial child is **not** on the class roster (a booking is not
an enrolment) but **is** on the attendance screen for their own lesson, labelled *Trial*.
The driver saves a paid trial and checks that it clears from the unmarked list.
Its minimum is 18 checks. A log reporting 17/17 must fail `check-driver-floors.sh --verdict trials`.
> **It had been asserting nothing for two weeks, and the sweep called it PASS — §7.100.**
> Two independent defects. It never filled the booking form's **phone**, mandatory since
> §8.12, so the form refused before `book_trial()` was reached; and it skipped itself
> unless today was the class's weekday, computed from `new Date()` in the **runner's** zone,
> which is UTC. The nightly's cron is 20:00 UTC — already the next SGT day — so the skip
> fired on the wrong days and the driver only truly ran when the UTC date was a Saturday.
> Every scheduled sweep in between counted it PASS without reaching the first coach check.
> **Two changes made it run daily rather than one day in seven.** The target lesson is now
> the most recent that has fallen due, chosen by comparing ISO option **values** against
> today-in-SGT (never rendered labels). And marking is reached through the Schedule tab's
> **NEEDS MARKING**, not the class roster: at the time, the roster gated its button on
> `activeStudentIds.length > 0` — enrolments only — so a lesson whose only attendee is a
> guest was invisible there, and the seed has zero enrolments, meaning that route could
> never have worked from a clean reset.
> **That gate was removed on 2026-08-10 and the driver now covers BOTH surfaces** (11 → 16
> checks). The roster half asserts it no longer reads *"No lessons to mark yet"*, offers
> *Mark Attendance*, and that pressing it lands on the **guest's own** lesson; the Schedule
> half is unchanged. Checking one surface alone cannot see a regression on the other, which
> is the whole point of the pair — the bug was the two disagreeing. Proven red by restoring
> the enrolment gate: both roster checks fail, the Schedule checks stay green.
> The last check closes the loop the engine opened — **marking the guest CLEARS the lesson
> from NEEDS MARKING**, because as of 2026-08-10 an unmarked booking blocks the billing
> month with no override, and a block with no exit strands a whole business. It is asserted
> as a **count** (`NEEDS MARKING (N)` before vs after) with the baseline captured first, and
> marking goes through **Set all** rather than one row's Present — both for reasons that
> cost real time and are written up as §7.118.
> Assertions read `visibleText()`, and the unreachable SKIP is now a **FAIL** — exiting 0
> without asserting is the whole lesson. Scores **6/10 → 11/11**; the phone fix alone is
> 7/10, so both halves are proven load-bearing (§7.25).
> `lib.mjs` gained **`pressByTextMatch(page, /re/)`** for it — visible-only like
> `pressByText`, but regex, and it presses **only on a unique match** (§7.98's walk rule),
> because a label carrying a date has no exact string to match on;
`verify-parent-claim.mjs` (+ `fixtures-parent-claim.sql`) drives the whole claim + merge
loop across both real UIs — the popup OPENS (slice 1 shipped an invisible modal, §8.10),
the candidate is masked, Confirm is inert until one is chosen, the parent is **blocked**
from re-adding, the admin queue shows who is asking, approve is a two-step confirm, undo
is offered, and the "no, different child" branch produces a duplicate that the Students
page flags and merges (21 checks). **It found two bugs no unit test could reach** — both
read paths rather than RPCs (§7.48, and duplicate detection hiding same-parent pairs).
**It was itself red from 58 minutes after it was written until 2026-08-04**: `handleSave()`
gained an *"Is this right?"* review modal (`bad1294`, 01:59) an hour after the driver was
committed (`0cf8036`, 01:01), so it waited for a candidates popup the app would never show
and aborted at check 1 — 0/5 for months, while the product was correct the whole time.
Repaired by tapping the modal after each of the three saves. **Two things to know before
running it:** it needs a full `supabase db reset` **and** `docker restart
supabase_kong_SwimSync` first, and a second run without one fails at check 1 *identically*
to the staleness bug above — the run files a claim, approves it and merges a duplicate, and
re-loading the fixture does not undo those rows;
`verify-class-students.mjs` (+ `fixtures-class-students.sql` and its
`-teardown.sql`) drives the admin Classes page's **"See students" drawer** — the badge
reads `2+1` (and is asserted *not* to read 3 / 2+2 / 2+3 / 3+1, each a specific way the
rule could have been got wrong), the drawer lists the two enrolled children with level and
joined date plus the one upcoming trial. The visible warning in the trial section must
explain the weekly commitment and the effect of unmarked lessons on billing. The three
negative controls — a **closed**
enrolment, a **past** trial and a **cancelled** future trial — appear nowhere. **Its first
six checks are database checks that those three rows EXIST**, because an absence assertion
against a row that was never created passes while proving nothing. **Since 2026-12-12 it
also WRITES** (44 checks): each enrolled row's level picker and "…" menu (Rename… / Change
start date… / Remove from this class…; none on the trial row; Escape closes the menu, not
the drawer), then round-trips a level change on Ben, a rename of Anna and Ben's removal
(enrolment closed, not deleted) — `finally` restores all three and deletes the run's
`audit_log` rows from a real-clock `runStart` (§7.411), so it stays re-runnable. Admin-only:
no Expo server needed. Run it on **port 3100**, not 3000 — the stack and ports are shared
with other worktrees: `ADMIN_URL=http://localhost:3100 node drivers/verify-class-students.mjs`;
`verify-coach-roster.mjs` (+ `fixtures-coach-roster.sql` and its `-teardown.sql`) drives
**Wave 3's lesson-level coach roster** end to end — **25 checks**, across the admin panel and
the coach app, as three personas. Wave 3 shipped with none of this: 40 pgTAP, 40 vitest, 40
jest and a manual walk, and nothing in the nightly sweep. What only a browser can reach is the
**substitute's RLS path** — the class title rendering at all, the enrolled child, and above all
the **trial guest**, whose invisibility is a billing month that will not close with no override
and nothing on any screen saying why. The two coaches are deliberately NOT admins (§7.131 — the
seed coach is also the tenant admin, so no narrowing can be observed on him), and the teardown
is CLASS-scoped across every month, because `assign_session_coach()` creates lesson rows the
fixture never named (§7.132) and a lesson at `today - 7` straddles two months near the 1st. **Its sabotage signature is measured, and measuring it found two checks
that were decorative**: with the client sabotaged to hide every lesson it still scored 25/25
until the fixture gave the second class's lesson a `lesson_sessions` row (the Schedule tab only
probes a lesson that has one), and with `sessions_i_am_main_on` dropped entirely it scored
25/25 until the replaced-coach checks were moved BEFORE the substitute marks the lesson — a
fully marked lesson leaves the backlog whatever its roster says (§7.140). The signature now
reads: revert the guard → abort at 6b; delete only the absence branch → 6c; hide everything →
17; drop the RPC → 16. ⚠ **Not re-runnable by hand** — check 14 marks the lesson and check 0
needs it unmarked; apply the teardown and the fixture between runs. Log in as
`coach@swimsync.test` for the admin half; the two roster coaches are `roster-sub@` and
`roster-shadow@swimsync.test`, `password123`;
`verify-orphan-report.mjs` (+ `fixtures-orphan-report.sql` and its `-teardown.sql`) drives
**Wave 4's standing orphan-lesson report** through 14 checks. It distinguishes the titled badge from the link label, verifies the lesson line count on the Billing section and the Invoices tab and checks both have cleared after settlement. It also checks both report lines, counts and the sealed month, **Write off**
clearing one line while the other **survives** (the per-line persistence claim), **Paid
outside** with an amount emptying the section, and the settlement rows checked in the DB —
`written_off:NULL` and `paid_outside:60.00` dated at the line's **latest lesson**, never
today. The fixture builds a **dedicated tenant** (`orphan-admin@swimsync.test`) because the
report needs a SEALED month and sealing one for the seed tenant would short-circuit
`verify-invoice-controls`' generation flow on a hand-run. Its DB-side RPC probes impersonate
the fixture admin via the JWT-claims GUC — the RPC refuses psql's superuser (no JWT), which
is correct and is pinned by pgTAP. ⚠ **Not re-runnable by hand** — settling is the driver's
whole act and a live settlement is exactly what empties the report; the fixture guard names
the leftover settlements and says to apply the teardown first;
`verify-tenant-suspension.mjs` (+ `fixtures-tenant-suspension.sql` and its `-teardown.sql`)
drives **Wave 5 chunk 3's suspend/unsuspend** — 20 checks across BOTH apps. Its school has five staff, one more than a
batch, so it waits for the final confirmation and reads each person's state in the staff login list. It proves the part
pgTAP cannot see (the bulk ban/unban is auth-layer): the Platform-page confirm dialog
carrying the accepted-consequence copy; the suspend badging the row, KILLING the fixture
admin's login, while the two-tenant parent still logs in (never banned) and sees their
OTHER business's child but not the suspended one's; the unsuspend restoring the admin —
and ⚠ RISK 3 in a real browser: a coach individually disabled+banned BEFORE the suspend
stays dead after it. **It suspends its own fixture tenant, never the seed one**, and its
`finally` block unsuspends via SQL even when a check throws (⚠ RISK 9 — a suspended tenant
left on the shared DB breaks every sibling that logs in as its staff);
`verify-coach-disable.mjs` (+ `fixtures-coach-disable.sql` and its `-teardown.sql`) drives
**Wave 5 chunk 2's disable/reactivate** — 13 checks across BOTH apps: the dialog demanding
a replacement (confirm dead until chosen) and naming the ⚠ RISK 8 marking-backlog lesson;
the disable moving the class to the replacement's row; then the part only a browser can
prove (bans live in auth, not the database, the `verify-admins` precedent) — the disabled
coach's **Expo login dying**, the replacement's week showing the inherited class, and after
reactivation the login returning while the class deliberately does NOT. The two fixture
coaches are non-admin for the §7.131 reason and the fixture refuses to apply if one has
become an admin, or if a prior run left the target disabled. ⚠ **Not re-runnable by
hand** — the class stays with the replacement; apply the teardown and fixture between runs.
Both share ONE one-shot Expo login, `appLoginDies(page, email)` in `lib.mjs` (2026-09-24): it waits up
to 45 s for the email field (not a fixed 7 s), presses Sign In ONCE, and returns `null` when the form never
loaded — which the checks print as `CANNOT SAY — the login form never appeared` (§7.262).
Personas: `dc-target@` / `dc-replace@swimsync.test`, `password123`, actor `coach@swimsync.test`;
`verify-multi-class.mjs` (+ `fixtures-multi-class.sql` and its `-teardown.sql`) drives
**a child in two classes** (Wave 2) across admin, database and parent app — 17 checks. The
one that carries the weight is the **reveal guard**: it counts remove-buttons *inside
Amelia's own row* (2) against Ben's (1), because asserting "Mon" and "Wed" are both on the
Students page proves nothing when the page renders every child and a sibling fixture could
supply either string. Ben is the single-class control, so "show every class" cannot pass by
being indistinguishable from "show everything". It also proves the write path is per-class:
removing one chip leaves the other enrolment ACTIVE, leaves the child `assigned`, and closes
rather than deletes. **Its sabotage signature is measured, not predicted** — truncating the
Students page to the first class makes the run *abort* (the removal step has no Wednesday
chip to click), and dropping `trg_enrolment_schedule` gives 15/17. That measurement caught a
**vacuous check of its own**: the coach-deduplication check counted a hardcoded name this
seed does not use, matched zero times, and passed while testing nothing — it now reads the
name from the database. ⚠ It **mutates state and is not re-runnable alone**: apply the
teardown before a second hand-run. Log in as `coach@swimsync.test`, not the seed
superadmin — the platform admin is refused every single-business page by design (PRD §4.4)
and renders zero rows, which reads exactly like a broken query;
`verify-locations.mjs` (no fixture — hermetic, runs on seed) drives the admin **Locations**
page for the UI-only concerns pgTAP and the unit tests cannot see: the page renders, create /
duplicate-refused / remove-archives actually work through the modal, the list renders in
sort_order with the address shown, and the **class form's Location `<select>` is wired to the
entity** (a nested-select §7.28 bug typechecks clean and renders an empty dropdown). Every
location it makes carries the `LocDrv ` prefix and is archived off on exit, so it is
self-healing (the `verify-levels.mjs` shape). 6 checks, admin-only. The filter *derivation* and
the archive-while-active refusal are covered by `lib/locationOptions.test.ts` (vitest) /
`lib/locationFilter.test.ts` (jest) and `locations.test.sql` instead.

`verify-assessment.mjs` (+ `fixtures-assessment.sql` / `-teardown.sql`) drives the admin
**Assessment** tab — 29 checks, admin-only. **It runs at 390×844, and the viewport is a CHECK,
not a setting:** production's one real assessor is a private coach whose grading surface was the
phone app that §8.93 made read-only, so an Assessment tab that is unusable on a phone has
regressed the only person who uses it — and no unit test can see that. It earned this on its first
run, catching a sticky name column that sat on top of the first grade cell and made the first
skill of every row untappable. It also found §7.222 (the panel-wide `w-64` sidebar), which
**no horizontal-overflow assertion can catch** — the page does not scroll, the content is squeezed.

Most of its checks are ways the skipped-child failure could return: a child graded 90 days ago
must count **zero** for the round and be offered **no** promotion; an unlevelled child must not
read as assessed (0 of 0 is vacuously complete, §7.219); the grid must split by level, because a
class carries none. **Its sharpest check paints the STALE child's row with the grades they already
held** — nothing changes but `graded_at`, and the row goes from 0/2-no-promotion to
2/2-with-promotion, which proves the `20260829000100` trigger fix end to end through the real UI
rather than only in pgTAP. Its fixture must backdate under a **disabled trigger** for the same
reason the pgTAP suite does (§7.220). The pure logic is `lib/assessment.test.ts` (vitest), whose
vacuity and freshness blocks are RED-proven against the obvious implementation.

⚠ **This driver's result depends on the machine's TIMEZONE, and that is deliberate — do not pin it.**
Like 43 of the 50 drivers it sets no `timezoneId`, so the browser inherits the runner's zone. On
2026-08-30 that is what caught a real product bug (§7.227, §8.96): the round boundary was the
*viewer's* midnight, so six checks reddened on the UTC nightly while every SGT-local run passed
27/27. **Pinning `Asia/Singapore` here would hide that whole class of defect.** The consequence to
know when hand-running: **a green run in Singapore proves less than a green run elsewhere.** To
exercise the zone axis on demand, run it from a far-western zone —
`TZ=Pacific/Midway node verify-assessment.mjs` — which puts the device's date a day behind
Singapore's for 19 hours out of 24, and needs no clock faking. The deterministic version of the
same assertion lives in `lib/assessment.test.ts`, which pins the boundary across five zones in both
directions; the driver is time-dependent coverage and would have gone green by itself the next night.

`verify-admin-table-geometry.mjs` (+ `fixtures-admin-table-geometry.sql` and its
`-teardown.sql`) applies that same measurement to the **other admin tables** — 14 tenant admin
routes that render a `<Table>`, via `lib.mjs`'s `measureTableGeometry()` /
`TABLE_GEOMETRY_TOLERANCE`. `/platform` is excluded because it is a *platform-admin* page
and renders nothing for a tenant admin — a missing role, not missing data. Four checks per
route: header row not nested, cell count matches the header, every header within 2px of
its column, and no crushed column. The dashboard no longer has a table. Four Students checks cover the 13 default headers, horizontal scrolling at 960px, the pinned name and a reachable Actions button. `/levels` keeps its own measurement, separate from `lib.mjs`'s, and its opened skills row is checked. The floor is 73. **Proven load-bearing by injecting
§7.54's nesting into `/parents`: 675px, two checks red.** Two rules it is built around —
**an empty table is SKIPPED and listed, never counted as a pass**, and a run that measures
zero tables FAILS; and **a route that THROWS is a failure, not a skip**, because collapsing
"empty" and "blew up" into one non-failing bucket is how a half-dead sweep exits 0 (§7.100).
A crushed column (§7.71) is text that spills out of its cell, or wraps in a cell under 10rem;
it found the Reason column on `/credit-notes`. **Only the first `<table>` on a page is measured**, a known gap.
Its fixture supplies data for routes that the bare seed leaves empty.
`verify-contact-details.mjs` (+ `fixtures-contact-details.sql` and its `-teardown.sql`)
opens Family and checks that corrected contacts save international numbers, blank fields clear to NULL, only the linked parent is shown and unlinking restores the unclaimed form and pending claims lock editing. It also checks a family with no enrolment. An incomplete existing number warns. A new student with `964` is refused until the admin supplies a valid number. The trial form shows the same warning.

`verify-attendance-guard.mjs` (+ `fixtures-attendance-guard.sql`) drives the marking window
across both UIs — the admin schedules an extra lesson off the class's weekday (and a second
identical press leaves exactly ONE session, §7.7), the coach is told it is coming and cannot
mark it before the day, a past in-window lesson opens with **only the children enrolled on
that date** (the late joiner is absent — the whole point), an out-of-window date and a
non-lesson day are each refused **in English with no markable roster**, and a save followed
by a correction round-trips through the real upsert path that §7.57 governs. Since
2026-08-07 its fixture also **seals a billing month four back**, so the business's floor
sits earlier than the calendar rule and the driver can prove the half that pgTAP cannot:
a lesson below the CALENDAR floor **opens and offers a markable roster** because its month
was never billed (§7.6). The database was never the hard part there — the coach's screen
simply never OFFERED the date. Both checks were proven red by stubbing `fetchMarkableFloor`
to `null`: they fail and **the other 20 still pass**, which demonstrates the degradation
guarantee in the real UI rather than arguing for it. The driver **asserts its own premise**
before launching a browser (business floor < calendar floor, and `D_REOPEN` between them)
so an unloaded fixture fails saying so instead of looking like a product regression.
**Scores 6/12 on the pre-fix screen**, which is what makes it worth having. Its fixture
derives every date from ONE clock anchor rather than hardcoding — deliberately the opposite
of §7.33's rule for unit suites, because the behaviour under test IS relative to now(). It
uses `pressByText()` for §7.58 and needs both servers.

> **`verify-attendance-guard.mjs` absorbed `verify-attendance-window.mjs` on 2026-08-01.** That
> driver had rotted to **2/5** with the product correct in every case: its fixture pinned a
> child's enrolment to `2026-07-16` and needed "no Sunday since", true for three days in
> July 2026. Two drivers over one rule is why nobody noticed. The three behaviours nothing
> else guarded were rebuilt on this fixture's anchor:
> - the coach roster's **"No lessons to mark yet"** placeholder, on a class whose weekday is
>   *tomorrow's* so its first lesson is always still ahead;
> - the parent's **"No lessons marked yet"** (a lesson happened, the coach is behind), on a
>   second class whose weekday is *yesterday's* so a lesson is always overdue;
> - the parent's **"No lessons have taken place yet"** (nothing happened, nobody is behind).
>
> **Each parent check asserts its sibling sentence is ABSENT, not merely that its own is
> present.** A previous screen stays mounted under the current one (§7.10, §7.58), so a
> present-only assertion can pass on the *other* child's panel — and these two sentences are
> the entire behaviour: saying the first when the second is true accuses a coach of being
> late when they are not (PRD §5.1). Both weekdays are derived away from Saturday, and the
> driver **asserts the new class's `day_of_week` is not `saturday`** — a collision would make
> the "nothing has happened yet" premise false silently, and only on Fridays.
> All three were observed RED (by flipping the enrolment dates) before being accepted (§7.25).

`verify-stale-screen.mjs` (+ `fixtures-stale-screen.sql`) is the only driver that can reach
the three 2026-07-26 attendance bugs, **because all three live in the router or the wire
format rather than in any function**. It navigates **in-app** — Today's card, then the
backlog row — which is the whole reason it exists: a deep link mounts a fresh screen and
passes cleanly, which is exactly how `verify-attendance-guard.mjs` scored 14/14 against a
build that was silently writing attendance to the wrong day. **22 checks**: rows land on
the lesson the coach is looking at (§7.64), saving leaves the attendance screen instead of
popping into a different lesson (§7.65), a *partially* marked lesson can be completed at all
(§7.67 — a fully marked or fully unmarked one cannot reproduce it), and the status chips read
correctly with no empty roster ever labelled *Marked* (§7.68). Scores **4/8 → 18/18** across
the three fixes;
> **+4 checks on 2026-08-02 for §7.80**, the other half of §7.65: pressing the **Classes**
> tab must land on the class list rather than the leftover attendance screen the Schedule tab
> pushed into that stack, today's classes must be grouped under a *Today* heading, and —
> the regression the fix could itself cause — Today's *Mark Attendance* must still push
> through. Scored **18/22 → 22/22**. The same change made the driver **record a crash as a
> failed check**: four checks appended below the last `check()` threw on their first line
> and the run still printed *18/18 passed* and exited 0, because `finally` reached
> `process.exit` first (§7.79). the two-class fixture is required because one class cannot express "marked
two lessons in one sitting". Its fixture derives dates from one clock anchor, like the guard
driver's. **It selects buttons by the card for a named class, never by page index** — an
index broke the moment a finished class started saying *Edit attendance* — and its
`pressByText` filters on `aria-hidden` so a press cannot land on a screen React Navigation
has left mounted. Coach app only; no admin server needed.
> **2026-08-08, the Today tab became the Schedule tab.** Still **22 checks** — the label
> diff against `main` is two renames and nothing lost. Two of them were rewired: the
> backlog heading is now `NEEDS MARKING (N)` (**keep the count in the regex** — it is the
> only assertion that the floor-scoped set is neither larger nor smaller than it should
> be), and the tab press is `"Schedule"`. The important change is that the
> weekday-grouping check now reads **`visibleText()`**, not `dumpText()`: the Schedule
> screen renders its own `TODAY · <date>` heading and stays mounted under the Classes tab,
> so the old assertion would have matched the screen it had navigated *away from* and the
> Classes tab's grouping could have been deleted outright while it stayed green (§7.98).

`verify-schedule-week.mjs` (reuses `fixtures-stale-screen.sql`) owns the **Schedule tab's
week selector**, split out of the driver above because driving the selector inside it
destabilised seven downstream checks — that driver needs the screen left where it starts.
**21 checks.** The load-bearing one is *"a straggler from ANOTHER week still appears under
NEEDS MARKING"*: that list is **floor-scoped, not week-scoped**, so a lesson from three
weeks back stays visible whatever the selector shows. Week-scoping it would hide a lesson
the coach has no reason to go looking for, and unmarked attendance blocks billing with no
override. **Proven RED** by scoping the query to the week (§7.25). Also pins: TODAY renders
only in the current week, the *Back to this week* escape appears exactly when needed, the
arrows stop at the marking floor and at the end of next week, and a COMING UP row never
reaches the attendance screen (a future date is refused there, so it would be a dead tap).
**Not** covered here: the week surviving a Sunday→Monday boundary with the app mounted —
that is why the screen holds an offset rather than a date (§7.95), and only
`lib/scheduleWeek.test.ts` can move the clock far enough to prove it.

> **Two of the 21 exist because the COMING UP tap silently stopped testing COMING UP**
> (2026-08-10, `287142b`). The driver expanded a day with `.last()` over a bare day-header
> regex, which takes whichever day sorts latest — the **seed's** Saturday class, not the
> fixture's. The lesson was never revealed, the following tap fell through to the NEEDS
> MARKING straggler, and the two COMING UP checks failed against a correct product on every
> weekday except Sat/Sun. It now addresses its own day by name (`TODAY + 7`) and asserts
> **the header matches exactly 1 element** and **that expanding it reveals the lesson** —
> so a missed expand is a legible FAIL instead of two checks quietly asserting nothing.
> Labels come from the app's own `toLocaleDateString` call, never SQL (**§7.121**).
> Sabotage signature is in the file header: restore the old locator → **18/21**, guard
> reporting `2 -> 2`. §7.75, §7.101.

`verify-parent-pay-claim.mjs` (reuses `fixtures-payment-collection.sql`) covers **Pay via
PayNow and I've paid on the parent's invoice LIST** (PRD §7.21), which no other driver
walks. **16 checks**: both controls render on an outstanding card, Pay opens the PayNow
screen carrying `invoiceId` without routing via the detail screen, the claim raises exactly
one confirm dialog and does not navigate, the claimed line replaces the button in place and
survives a reload, and the invoice stays **outstanding** — a claim is a statement, never a
status change. ⚠ Its "one dialog / no navigation" pair are OUTCOME guards only: the nesting
they were written to catch was tested by deliberately re-nesting the buttons and the driver
still scored 16/16, because RN's responder system does not propagate a press to ancestor
Touchables. Do not cite them as the nesting guard.

**⚠ Hand-run caveats, collected (the sweep resets per driver, so these bite ONLY a
hand-run).** Five drivers are **not re-runnable without their teardown**:
`verify-tenant-suspension` (consumes ban/unban and audit state; its fixture refuses to
apply over a still-suspended tenant and names the teardown — and if a run crashed hard
enough to skip its own `finally`, the teardown's FIRST statement is the unsuspend),
`verify-coach-disable` (moves the class to the replacement and reactivation does not hand
it back; its fixture refuses to apply over the leftovers and names the teardown),
`verify-coach-roster` (marks the lesson; its shadow assignment is refused a second time by
a unique index — it also **collides with `verify-schedule-week`**, same weekday last week,
leaving that driver 20/21 if its fixture stays in place), `verify-multi-class` (removes a
class through the UI; the fixture's `NOT EXISTS` guard is keyed regardless of `is_active`,
so a second run finds the row present-but-closed and does not restore it), and
`verify-orphan-report` (settling is its whole act). Three more **mutate SHARED seed
state**: `verify-paynow-fallback` writes the seed tenant's PayNow columns,
`verify-class-deactivation` retires a seed-adjacent class, and `verify-trials` **leaves a
booking behind on every run** — it has no fixture at all, hence its *Set all* marking step
and a final assertion that counts rather than tests presence (§7.118).

#### Admin roster and permissions

`verify-admins.mjs` (§8.31) runs 24 checks with
`fixtures-admins.sql`. On the owner's first visit it waits up to 15 seconds for the expected
row in the table with the Email column before checking the Owner badge, both co-admin types
and management buttons. A 2.4-second delay reproduced the four failures from the
[scheduled run](https://github.com/kahhangwork/SwimSync/actions/runs/52183900426) with the old fixed wait.
The delayed roster now passes. A missing row or Deactivate button still produces a named failure.

- Without a local email key, the invite warning includes the handover link. The driver checks the invitation and resend.
- Deactivating an admin who only has that role blocks sign-in. Reactivation restores access.
  A coach who loses admin access can still sign in and sees the suspension screen.
- A co-admin without Admins & roles sees a role refusal and no management buttons.
  A plain coach is directed to the SwimChapter app.
- Deletion requires typing DELETE. The driver checks the audit warning, removal of an admin
  without history and loss of login. For an admin with history (§7.153), it checks the
  refusal message, waits for the row after reload and verifies sign-in still works. The route
  bans before calling the RPC and must undo the ban on refusal.

The driver deletes one admin and invites another. Use `fixtures-admins-teardown.sql` between
manual runs to remove the remaining fixture accounts and seeded audit row.

#### Tenant invitations (§7.90)

After the co-admin migration added a second foreign key between `profiles` and `tenants`,
`verify-tenant-provisioning` caught a missing business name on the invite page.
Specifying `!tenant_id` in both affected queries resolved the ambiguity.
`recurring_gotchas.test.sql` checks for new table pairs with multiple foreign keys.

### Class-level shadow coaches (2026-08-12)

- **`class_shadow_coaches.test.sql` (49; was 50 until `20260812000300` dropped the compat shim
  and its grant assertion with it)** — the assignment, the absence, the shadow rate, the
  seals, precedence, and the two RLS-hiding cases. Each proven red by *targeted* sabotage; the
  campaign is worth copying rather than re-inventing. **Three of its cases exist only because
  nothing on any screen would show them failing**: an absence restored after a month is paid,
  the tenant-wide vs per-coach seal, and Adjustments B's class-shadow arm — the last is
  reachable only by disabling the seal trigger inside the transaction, which the file does
  deliberately and puts back.
- **`sessions_i_am_main_on.test.sql` (9)** — split out of `session_roster_guard.test.sql`,
  which was **deleted** with the guard it tested. Only 7 of that file's 16 checks were about
  the guard; these nine were the batch roster gate's only coverage, in the migration that
  rewrote its sole dependency. **When a suite tests two things and one is retired, split
  before deleting** — a per-file count that drops has lost a test, not passed one.
- **`verify-coach-roster.mjs` — now 33 checks** (2026-12-23 added three for the covered-lessons list on Substitutes), rewritten for the split model: substitutes on
  Lesson Coaches, shadows on the Classes drawer, and the *Coaches present* tick. Its measured
  sabotage table is in its header and includes one case that was **green over nothing** on the
  first run — the assignment was left at today's default date and covered none of the
  fixture's past lessons, so the list under test was correctly empty. ⚠ It **collides with
  `verify-schedule-week` on a hand-run**: both put their lesson on the same weekday last week,
  and leaving this fixture in place scores that driver 20/21. The sweep resets per driver.

### Wave C S-pool — scoped search + move-student (2026-08-28)

- **`reassign_student_tenant.test.sql`** — the platform rescue RPC's two closed ends: a LEVELLED
  student moves and lands unlevelled (RED against the old body by construction — it threw on the level
  trigger), only the linked parent gets a membership at the destination (unclaimed, claimed and inactive-reactivation
  cases), and isolation at the old business holds. 6 of 13 fail on the pre-fix body — the RED proof (§7.218).
- **`tableSearch.test.ts` + `app/(admin)/platform/domain/moveStudentWarning.test.ts` (vitest)** — the search helpers (`ilikeContains`,
  `orIlike` incl. hostile-term cases) and the credit sum. ⚠ These assert the `.or()`
  string SHAPE only; the wildcard-escaping bug (§7.217) and the `!inner` requirement (§7.216) are DB
  behaviours a vitest cannot see — both were proven with a live-DB probe, not a unit test.
- **2026-12-23, from the test audit:** `lessonDetail.save.test.ts` (admin: a save never deletes the coaches' absences) and
  `ReferralSection.test.tsx` (app: one referral card per business, with its own code, rewards and friends).
- **`app/(admin)/platform/domain/familyRows.test.ts` (vitest, 13 cases)** — the platform page's first unit
  coverage, added by the full-track refactor (§8.110). **Characterisation**, so §7.25's prove-it-red rule does
  not apply. Two halves: `buildFamilyRows` (the double narrowing — a child belongs to a row only when BOTH
  `parent_id` AND `students.tenant_id` match; the two-business case is what proves it) and `familyMessage`
  (the precedence). **The precedence cases are the ones that earn their keep**: inline, the children-failed
  message was assigned first and OVERWRITTEN by the count branches, so "No families matched." wins — and the
  natural extraction inverts that. Two cases pin it. Nothing else can: typecheck, the fence and every driver
  pass either way (playbook §5).
- **`verify-level-skills.mjs`** — its `/students` level-picker selector moved from `page.locator("select").nth(2)`
  to `table select` nth(2): the new scoped-search toolbar `<select>` shifted the bare position index. A
  position-based selector over a page whose toolbar can grow a control is the recurring driver trap.
  **2026-10-16:** now Maya Tan's row BY NAME, with a count-is-1 check before `selectOption` — nth(2) had only
  stayed on her by fixture coincidence, and the Students page opening in class order is that coincidence's end
  (§7.381).
- **`verify-active-inactive.mjs`** (2026-10-16) — §3a–3c: Students opens on **Active** and Class-ascending (read
  from `aria-pressed` / `aria-sort`, with All="false" as the control); Set inactive names the child and they leave
  the Active list but show under Inactive; leaving and returning via the SIDEBAR (never `page.goto`, §7.379)
  resets both. Proven RED on the pre-change build: 7 new checks FAIL, 18 existing PASS.
  **2026-12-16:** re-adding an inactive child with no birthday is refused (through *Add anyway*) and *Set active*
  restores that child alone. Red without `20261216000200`: 3 of the 5 new checks FAIL.
- **`verify-generate-invoices.mjs`** (2026-12-16, own tenant + fixture) — page → route → served engine: one lesson left
  unmarked refuses Generate; marking it on the lesson page unlocks it; one invoice, its exact line items, the sealed
  month, and a second press that bills nobody twice. Red with absences made billable (2 FAIL) and with
  `create_invoice_with_items()` raising (10 FAIL); passes pinned at 2026-10-01 07:59 SGT.

### Wave C Piece 4 — swim-skill grading (2026-08-28)

- **`skill_progress.test.sql` (23, pgTAP)** — see the table above (seed trigger, coach/parent/admin policies,
  cross-tenant trigger, upsert-key REPLACE, the two `ON DELETE RESTRICT` refusals, keep-records, top-rank-is-done).
- **`skillProgress.test.ts` (16, jest — `SwimChapterApp/lib`)** — the pure read/write helpers shared by the coach
  and parent screens: `summariseSkillProgress` (n-of-m at the top grade, ignoring stale rows, empty scale) and
  `cycleGrade` (ungraded → lowest → top → ungraded, keyed on rank not array order). No screen render test exists
  (jest.config restricts to `lib/**`), so the tested layer is these helpers; the screens stay thin.
- **`skillScale.test.ts` (8, vitest — `SwimChapterAdmin/app/(admin)/levels/domain`, was `lib/` until Admin L-D)** — `nextRank` and `describeDeleteError`, which turns
  the FK-refusal (23503) on an in-use skill/level/grade into the friendly "records are kept" message the Levels
  page shows, and falls back to a generic message for any other error.
- **`stranger_isolation.test.sql`** — its member-sees pin bumped 16→17 tables (skill_grade_levels is seeded per
  tenant and readable); the stranger still sees only their own two rows.

See LOCAL_DEV_GUIDE §"Running the tests".

---

### Admins record a child's gender (2026-10-16)

**`supabase/tests/student_gender_admin.test.sql` (15).** `add_unclaimed_student` stores `p_gender` (ongoing + trial),
the old call shape (no `p_gender`) is REFUSED since `20261111000100` (probe 4; it was the expand guard), one
function (no overload), and `set_student_gender` admits only the
row's operations/edit admin, refuses NULL, is audited. Red before the migration; 2 mutations red. Admin vitest:
`useAddStudent`, `useTrialsGender`, `useGender`, `GenderField`. `verify-contact-details` (26) adds: Add disabled
until a gender, the stored gender, and *Set gender (not recorded)* on a child with none; `verify-trials` taps one.

**`supabase/tests/no_birthday_duplicate.test.sql` (14)** — `add_unclaimed_student()` refuses a same-name child when
neither has a birthday: active, inactive (names *Set active*), trial, and any case or outer spaces; a birthday on either
one, or another business, lets it through. Red on the old body: 2–7, 11, 14.

**`supabase/tests/student_gender_required.test.sql` (13)** — the contract step `20261111000100`. Both functions
refuse a missing gender (admin ongoing + trial; parent create, check with a BLANK gender, claim) and the refusals
add no student and no claim; the admin check sits AFTER the permission gates (a coach is told "not permitted", probe
10); a gender given still works; `students.gender` stays nullable. Red on the old bodies (probes 2–8, rollback
applied in-transaction); mutation — the gender `IF` moved above the gates → red 10 only.

### Admins correct a linked family's details (2026-11-18)

**`supabase/tests/admin_edit_family_details.test.sql`.** `set_parent_contact` (name + phone on the profile, email
untouched, own business's families only, locked under a pending claim, audited under `'ParentTenant'`);
`unlink_parent_from_student` (refused once invoiced OR package-drawn for that pair, a claim-made link routed through
`undo_student_claim` — claim declined, filled DOB reverted); `set_student_date_of_birth` (future, duplicate, pending
claim refused; audited). Each refuses another business's admin, a view-only role, a coach, a parent. Red with the
functions dropped; 4 body mutations red (listed in the file). Admin vitest covers `useMerge.test.ts`, `useContact.test.ts` and `useDob.test.ts`
(4), 4 mutations red. `verify-contact-details` checks rejection of a stale payload, refresh and retry. It reads input VALUES (§7.397), edits Devi's phone, unlinks
her from Xavier, and sets Wanda's DOB; it re-seeds all three at its top, so it re-runs green.

### Carried-over packages (2026-11-18)

**`supabase/tests/carried_over_packages.test.sql` (52).** `record_carried_over_package` row values (S$0 paid, value =
lessons × rate, coverage today, expiry = original start + weeks) and audit; double-submit refused; a pre-today lesson
does not draw, today's does; expiry anchored through holiday, Extend, cancel, covering-package and Change child; no
referral discount/reward/settlement; an open offer superseded; refund cap = value left; Accounting revenue S$0; 16
refusals; the census lint over every function body (test 12); grants. Mutations M1–M6 red. Admin vitest
`domain/carriedOver.test.tsx` (7, mutations 1–4 red). Driver **`verify-carried-over-package`** (11; fixture prefix
`cop`, `c0a00000-`): bring in via the modal, the held note, today's mark draws, the parent card reads as an ordinary
package, cancel → refund up to the value left.

### A selected state reaches the DOM (2026-10-16)

**`SwimChapterApp/lib/ariaState.drift.test.ts` (2 checks).** Scans `app/`, `features/`, `components/` source: every JSX
tag whose `accessibilityState` carries `selected` must also carry `aria-pressed`/`aria-checked` (RN-web drops
`accessibilityState`, §7.378). A second check requires ≥11 such tags, so the scan cannot go vacuous. Proven red by
deleting `Tabs.tsx`'s `aria-pressed`. Alongside it: `lib/money.test.ts` (`formatSgd`), `components/Toast.test.tsx`
(token + 4.5:1 contrast) and hook tests for Add / Edit Child (gender required); `verify-edit-child` asserts a child
with no gender opens with none selected and Save is refused.

### DESIGN.md tokens match the Tailwind configs (2026-10-11)

**`lib/designTokens.drift.test.ts` — twins in BOTH apps (29 checks each).** Parses `DESIGN.md`'s front matter and
asserts every colour, radius and font size equals the app's Tailwind config. Proven red on a mutated config. Change a
token in `DESIGN.md` and both configs in one commit.

### SGT-correct date display (2026-08-30)

**`lib/sgDisplay.drift.test.ts` — in BOTH apps, 4 checks each, and it scans BOTH apps' source
either way.** A structural guard, not a unit test: it reads real `.ts`/`.tsx` files and fails any
`toLocale{Date,Time}String` call that (a) omits `timeZone`, or (b) pins `timeZone: "UTC"` outside
`lessonDates.ts`. Rule (b) is the one worth keeping: presence of `timeZone` is not correctness —
UTC on a `timestamptz` passes a naive check while rendering the wrong date 8 hours out of 24
(§7.227's bug with a green light over it). It also pins the two `lessonDates.ts` copies
byte-identical apart from line 3 (the TWIN FILE pointer) — that file is the foundation of the whole
date system and was the ONLY shared copy with no identity test, carrying just a "Keep in sync"
comment. A fourth check asserts the scanner finds call sites **at all**, so a parser bug cannot
empty the list and turn the other three into no-ops. The allowlist is pinned by file **and content
snippet**, never file-level; its parser traps are §7.230.

**`lib/lessonDates.test.ts` — five `formatSgStamp` cases, in both apps**, each asserted across five
zones via `process.env.TZ` (the pattern those files already used): a 23:30 SGT and an 02:15 SGT
`timestamptz`, a single-digit day (`"05/08/2026"` — pinning the ICU default the fix claims to match
byte-for-byte), a bare `"YYYY-MM-DD"`, and the degrade-not-throw case, which also asserts
`toSgDate()` still **throws** on the same input (§7.229). RED-proven: given the buggy body all five
fail.

---

### Auth email config (2026-08-30)

**`SwimChapterAdmin/lib/authEmailConfig.drift.test.ts` — 7 checks.** The second structural guard of
this shape (after `sgDisplay.drift.test.ts`): it reads `supabase/config.toml` and the two branded
templates it points at, none of which any app test could previously see. It exists for **one**
assertion — `enable_confirmations` must stay `false` — because signup confirmation stranded web
parents once and nothing else holds that toggle down: it sits on the same dashboard page as the
email templates, and `supabase config push` would carry a local flip to production. The other six
stop a branded template becoming a non-template (a renamed file leaves `content_path` dangling and
Supabase silently sends its stock default), reject vars outside the Supabase set, and reject
external assets — `<style>`, `<link>`, remote `src` — which email clients strip.

It reads TOML with a small **section-aware** parser: `enable_confirmations = false` appears under
both `[auth.email]` and `[auth.sms]`, and only the first is the stranding toggle.

**Both directions were proven, which is the point** (§7.231): each check mutated RED, *and* the two
plausible FALSE reds proven to stay green — an inline `# comment` beside the toggle, and a
legitimate `{{ .Data.x }}` dotted path. Two holes the first draft had: a var inside `{{ if .Emial }}`
was invisible to the naive regex, and both templates' own header comments describe the
external-asset rule, so a scan that reads comments flags the warning as the offence (1 hit raw,
0 stripped, in both files).

**Known limit, deliberate:** the guard covers the LOCAL config only. The hosted project's template
and flag cannot be read from the CLI — `supabase config` has only `push`, no pull — so that half
stays a manual dashboard check (§7.232).

---

### Feature-tier boundaries (admin refactor, 2026-09-12)

**`SwimChapterAdmin/lib/tierBoundaries.drift.test.ts` — 6 tests, 4 checks.** The third structural guard of
the `sgDisplay.drift.test.ts` shape, and the boundary rule for every feature decomposed by
`docs/refactor/FEATURE_TIER_REFACTOR_PLAYBOOK.md`. It scans `SCOPE_DIRS` (today: `students` + the five
Admin L-A "people" pages `coaches`/`admins`/`parents`/`unassigned`/`claims`, added 2026-09-13; `PAGE` is
now `PAGES`, one per scoped dir) and asserts the tier contract: (1) `ui/` never imports `dao/`; (2) `dao/` never imports React, `ui/` or
`@/components`; (3) nothing outside `dao/` uses the supabase client or calls `fetch(`; (4) the page file
imports only its own tiers, React, Next and `@/components/*` — never `@/lib/*`. `SwimChapterAdmin` has no
ESLint on purpose (§10 *Deliberately not doing*); this is how the one rule that matters is enforced, in
the idiom the repo already uses. Each check was proven RED by breaking it on purpose (§7.25).

**Both allowlists are EMPTY and must stay so.** Checks 3 and 4 started with 29 and 14 pinned violations
(file AND content snippet, never file-level) and a sixth test that fails on any entry which no longer
matches — the ledger could only shrink. Check 3 reached zero at Stage 3 (§7.235), check 4 at Stage 11.
Admin L-A re-opened them with 40 + 17 violations across the five people-pages (2026-09-13) and shrank
both back to empty. Converting the next page (`packages/`) re-opens them again: append its folder to
`SCOPE_DIRS`, pin its violations, and shrink again. **Never add an entry outside a Stage 0b.**

**The tiers are feature-scoped (under `students/`)** precisely so this and `sgDisplay.drift.test.ts` keep
scanning them; a new top-level folder would silently narrow both (§7.233). The coach app is the case
where that bites: Expo Router routes every file under `app/`, so its tiers must live in
`SwimChapterApp/features/`, and **both** `sgDisplay` twins' `SCAN_DIRS` plus jest's `testMatch` (which only
sees `lib/`) must widen in the same commit (playbook §1).

**`app/(admin)/students/domain/*.test.ts` — 3 files.** `studentRows.test.ts` (11 characterisation tests
pinning the row → `StudentRow` mapping, the §7.28 nesting reads, `statusLabel` and the filters) plus
`duplicateStudents.test.ts` and `rosterDuplicates.test.ts`, which moved from `lib/` with their modules.
Characterisation tests, not proofs — the behaviour pre-dates them, so §7.25 cannot apply; their headers say so.

**The five Admin L-A pages each added a `domain/<page>Rows.test.ts`** (2026-09-13, characterisation) —
`parentsRows` (4), `unassignedRows` (6), `claimsRows` (3), `adminsRows` (2), `coachesRows` (3): the pure
row→entity mappings, filters and derivations. `claimNaming.test.ts` and `coachDisableImpact.test.ts` moved
from `lib/` into `claims/domain/` and `coaches/domain/` with their modules (sole importers). **Local-run
caveat:** `run-all-drivers.sh` across many drivers at once can OOM-kill the box (Supabase + functions +
admin dev + Expo + Chrome + per-driver node); run the net one at a time via `--only`, and stop Expo before
the admin-only drivers.

**Admin L-D (2026-09-18) added the fence's first single-FILE scope and the first test of a shared
component's writes.** `SCOPE_FILES = ["components/AssessmentGrid.tsx"]` scans that one file for check 3 only
(never walk `components/` — AuthGuard/RequiresTenant/Sidebar hold the client legitimately), and `assessment/[classId]`
is its own `SCOPE_DIRS` entry (§7.247). **`components/AssessmentGrid.test.tsx` (5)** drives the grid with a fake
injected `writes`: a cycle upserts ONE cell carrying `tenant_id`; cycling past the top grade CLEARS (a delete); a
paint stroke is ONE deduped upsert (§7.221); a failed stroke restores every painted cell and reloads once; promote
calls `promoteStudent(studentId, nextLevelId, currentLevel)` — each proven red by breaking the grid. Characterisation files
`assessmentRows` (5), `assessClassRows` (5), `makeupRows` (11), `trialRows` (5), each proven red by
a planted break; `skillScale.test.ts` and `trialConvert.test.ts` moved into their page's `domain/`.
**Wave 16 Coaches.** `coaches.repo.test.ts` checks complete paged reads, invalid IDs, calendar dates, enrolment times and booking ranges. `coachesRows.test.ts` checks missing or ambiguous lesson details. `useCoaches.test.ts` verifies that an incomplete check blocks disabling until retry succeeds. Valid unmarked lessons remain an admin warning. `CoachesTable.test.tsx` covers search, filters and paging.

Levels now uses `level_table.test.sql`, `levels.repo.test.ts`, `useLevels.test.ts` and `LevelsTable.test.tsx` for ordering, counts, paging and edits.
**`components/Table.test.tsx`'s Thead guard now scans every non-test `.tsx` under `app/(admin)`**, not only
`page.tsx` — it had lost 24 tables to the refactor (§7.248).

**The lesson-detail full track (2026-09-18, §8.112) scoped `lessons/[classId]/[date]` as its own `SCOPE_DIRS` entry**
(§7.247) and added **`lessons/[classId]/[date]/domain/lessonDetailRows.test.ts` (13, characterisation)** — the load's
roster mapping (the billing gate's `expectedStudentsOn` union; an enrolled child who also holds a guest booking is
`enrolled` with no booking id; a guest's name overwrites the enrolment's; "Former student" rows) and the two kid
filters that look alike (`trialKidsFrom` does NOT consult the `classes` join). `lessonMarking.test.ts` and
`adminAttendanceSave.test.ts` moved into the same `domain/` with their modules.
**Hand-check setup traps met there:** `psql -Atc "A; B; C"` is ONE transaction — an error in C rolls back A while A's
`INSERT 0 1` echo still prints; and a child a hand-check creates must be VISIBLE to the logged-in admin under RLS —
an enrolment-less child is not, so the trial picker read "(0)" on unchanged code. An inactive enrolment in one of
the admin's classes makes it visible and still trial-eligible.

**Admin L-E + the admin FENCE commit (2026-09-21, §8.113) closed the admin half of the fence.** All seven
remaining route units are in `SCOPE_DIRS` — `dashboard`, `locations`, `history`, and the four auth pages
`login`, `accept-invite`, `reset-password`, `forgot-password`, which are the **first scoped routes outside
`app/(admin)`**. L0's prove-red therefore included a breaker inside `app/login/`: a walk that never reached
them would stay green while checking nothing. **Both ledgers are now EMPTY for every admin route.**
Characterisation file added: **`history/domain/historyRows.test.ts` (6)**, whose
load-bearing half pins the audit filter's `+08:00` day bounds so neither can silently become zoneless
(§7.227); they live in `history/constants.ts` because `dao/` may import the feature root but never `domain/`.
`auditDiff.ts` and its test moved into `history/domain/` as a pair (§7.250). 819 → 828 vitest.

**What no driver presses on these pages, and how it was proved:** the 18 hand-checks in
**`docs/refactor/batch-e-handchecks.mjs`** — the dashboard's Rename and join-code rotation (both DB-verified),
the six metric cards against tenant-scoped SQL, both locations removal paths, the history filters, and
**`reset-password`'s entire valid path**, which then had NO driver: the check generated a real recovery link with
`auth.admin.generateLink`, set a password and proved `signInWithPassword` succeeded with it, then restored the
seed password. **That check (7) is now the nightly driver `verify-admin-reset-password`** (own admin, per-run
password; the Foundations table below) and was deleted from the script on 2026-09-26; checks 1–6 remain. `accept-invite`'s valid path IS covered — `verify-tenant-provisioning` opens the real invite
link and presses through it; `verify-admins` only asserts the string appears in an error panel, and
`verify-smoke-app`'s `/reset-password` and `/accept-invite` are the **Expo app's** screens, built from
`${EXPO}`. Read that script before writing the next batch's: §7.251 is the two ways its first run lied.

**The app half of the fence began with the coach roster (2026-09-21, §8.114).**
`SwimChapterApp/lib/tierBoundaries.drift.test.ts` (7 tests — the runner, 2026-09-22) is the app's fence — how it differs from the admin twin
is playbook §3. Characterisation files: **`features/roster/domain/rosterFormat.test.ts` (5)** and
**`features/roster/domain/rosterRows.test.ts` (21)**, whose load-bearing half pins the coach's backlog — the
union that must agree with `generate-invoices`: the Mark target is last-write-wins over ASCENDING dates even
when that date is recorded, a cancelled lesson substitutes `[]` for enrolments while its bookings still count,
the guest-only zero-enrolment class (20260810), and the mid-month joiner's denominator (§8.15). 429 → 462 jest.
**The roster's driver net** (by grep of rendered strings AND the entry tap, then read for role): `trials` (the
only end-to-end check of the Mark target), `student-identity` (ages, the two-Ethan-Tans birthday, the Remove
label), `levels`, `level-skills` (expands the curriculum), `attendance-guard`, `makeups`, `trial-visibility`,
`smoke-app`; `schedule-week` lands on it by URL only. **Not** `verify-class-students` (admin-only) nor
`verify-coach-roster` (it opens `/attendance`). **Remove and the curriculum's Hide are pressed by
`verify-coach-remove-student`** (2026-09-26), which promoted and replaced the roster refactor's hand-check script.

**The coach attendance (marking) screen joined the app fence 2026-09-22 (§8.115)** — `SCOPE_DIRS` +
`features/mark-attendance`, ledgers pinned at 20 sites / 14 imports, both empty at Stage 6. Characterisation
files under `features/mark-attendance/domain/`: `attendanceStatus.test.ts` (7), `exitHref.test.ts` (2),
`attendanceRows.test.ts` (9 — the roster-as-of-date span, SG-date ends, the credit-note guard's null map, and the
cancelled notice's stale title, pinned), `screenState.test.ts` (4). 462 → 484 jest. **Its driver net** (11):
`attendance-guard`, `stale-screen`, `coach-roster`, `bulk-setall`, `admin-lesson-detail` (the coach leg), `trials`,
`makeups`, `trial-onboarding`, `schedule-week` (URL only), `tz-saturday`, `smoke-app`. **Not** `verify-cancel-lesson`
(its coach leg is Schedule only). **No driver asserts the credit-note email path, the first-save session create, or
the read-only title** — until `verify-coach-marking` (2026-09-26), which promoted and replaced the refactor's
hand-check script and asserts all three. Before trusting any local run, read §7.253 (a `CI=1`
Expo serves a frozen bundle) and §7.254 (a deep link lands on Schedule).

**The coach Schedule tab joined the app fence 2026-09-22 (§8.116)** — `SCOPE_DIRS` + `features/schedule`, ledgers
pinned at 12 sites / 12 imports (24 pins, each proven to match exactly one site), both empty at Stage 5.
Characterisation files under `features/schedule/domain/`: `scheduleFormat.test.ts` (4), `scheduleIndex.test.ts` (6)
and **`scheduleRows.test.ts` (11) — the NEEDS MARKING loop that feeds billing**: owned / covered / shadowed date
sources, a substitute on a shadowed class still nagged (3b), the §7.97 trial-before-enrolment case, cancelled
lessons, the raw duplicated probe list. **Five mutations of the loop were each caught** (plan §11a). 484 → 505 jest.
**Its driver net is all 17 coach-login drivers** — every coach login and deep link lands on this screen (§7.254):
`schedule-week`, `unmarked-lessons`, `cancel-lesson`, `coach-roster`, `stale-screen`, `tz-saturday`, `trials` (the
§7.97 runtime proof), `bulk-setall`, `smoke-app`, `attendance-guard`, `makeups`, `trial-onboarding`,
`trial-visibility`, `levels`, `level-skills`, `student-identity`, `admin-lesson-detail`. **No driver asserts the role
badges / `View lesson`, the location chips and their clamp, or a DONE tap** — until `verify-coach-schedule-roles`
(2026-09-26), which promoted and replaced the refactor's hand-check script and asserts all three.

**Which UI drivers actually exercise the admin Students page** (verified by running each after the slice
it covers, and all of them after Stage 11 — §7.236 is why this list exists): `contact-details` (Actions
drawer → Contact modal in both modes, the claim lock, **Add student**), `active-inactive` (Set inactive and
the sibling choice), `multi-class` (class chips, add-to-class, remove), `parent-claim` (invite/claim
outcome), `levels` and `level-skills` (the inline level picker), `class-students` (roster ↔ Students).
`verify-assessment` covers the shared `AssessmentGrid`, not this page's grading modal. **`verify-student-
identity` is a coach-app driver and never opens the page.** Merge and Rename have no driver (BACKLOG).
`active-inactive`, `levels` and `level-skills` hardcode ports and need a port-substituted copy to run
against a worktree (playbook §4).

### App L-F/G/H + the app fence (2026-09-23)

**The app fence now covers every route** (`SwimChapterApp/lib/tierBoundaries.drift.test.ts`, 8 tests): `PAGES` is
`{page, feature|null}`, `SCOPE_DIRS` the set of features, and a NEW test fails on any `features/` folder no route
names. Both ledgers EMPTY. **Characterisation tests added** (headers say so; §7.25 cannot apply; each guarded line
was mutated once and a named case went red): `parent-home/domain/homeRows` (8), `child-profile/domain/childFormat`
(5), `billing/domain/billingFormat` (5), `invoice-detail/domain/invoiceDetailFormat` (2),
`paynow/domain/embeddedTenant` (1), `public-invoice/domain/monthLabel` (1), `public-package/domain/formatDate` (1),
`parent-attendance/domain/attendanceFormat` (6), `coach-classes/domain/classesFormat` (2). **Moved with their
modules** (sole importers): `referralShare`, `invoiceFunding`, `upcomingLessons`, `weekOrder` tests →
`features/*/domain/`. jest 505 → **537 / 47 suites**.

### Package revenue + in-app refunds (2026-09-27, §8.132)

- **pgTAP** `accounting_package_revenue` (17: payable not total, the 07:30-SGT month boundary pair, cancelled-after-
  paid counted, no double count, net on a wages-final month, the `confirmed_at` pin, the `parent_package` audit arm,
  grants) and `package_refunds` (39: who may act incl. a real view-only role, which packages, the cap, SGT date
  boundaries, closed months, one live refund as P0001, reverse/re-record, accounting incl. negative revenue, audit
  rows). Every guard proven red by mutating the NEW body (§7.299); the mutations are listed in each file's header.
- **vitest** `packageRows.test.ts` (`refundState` matrix, fails closed), `HeldTable.test.tsx` (refund cell),
  `RefundModal.test.tsx` (no suggested amount, server refusal verbatim + stays open, canEdit fails closed),
  accounting `summaryRow` / `page` (both new lines, negative revenue). Admin vitest 975.
- **Drivers** `verify-accounting-packages` (new, 6) and `verify-packages-admin` (49 → 56) — table above. 69 drivers.

**The App L-F/G/H hand-checks are NIGHTLY DRIVERS since 2026-09-24** (`3ff558a`) — four `verify-app-*.mjs`, each
with its own fixture + teardown (UUID prefix `ac{1,2,3}00000-…`, emails `app-{auth,home,money}-*@swimsync.test`):

| driver | fixture | checks | covers |
|---|---|---|---|
| `verify-privacy` | `fixtures-privacy` | 24 | `/privacy` stays open signed out, as a parent and as a coach; sign-up starts with the policy; an account made by an old copy of the website, or an invite that skips the step, is asked before Home; a failed save says so; Home opens when the check fails; an older family's note stays until OK is saved, then never comes back. Needs :8081 |
| `verify-app-auth` | `fixtures-app-auth` | 30 | ONE-SHOT login ×2 roles (§7.263), change password, forgot → Mailpit, reset + accept-invite through real `generateLink` links, parent Sign Out. Steps 4 and 5 HOLD the layout's `profiles` read 4 s and assert the typed form survives the late session restore (§7.274 — proven red without `showAuthScreen`, 7 checks). Steps 4–5 also run at **6× CPU** (`SLOW_CPU`; `CPU_THROTTLE=<n>` raises every step): slow enough that supabase-js clears the `#…type=recovery` hash before the layout's effect — proven red 2/2 without the module-load `launchAuthType` read (2026-12-13; the nightly red on CLI v3). A failing step 4/5 prints `DIAG` lines: navigation trail, final URL, visible text, a `-failure` screenshot. **Needs Expo on exactly :8081** (§7.268) |
| `verify-app-home-writes` | `fixtures-app-home-writes` | 10 | dismiss a declined claim; register WITH a join code → the first Home load joins once |
| `verify-app-money` | `fixtures-app-money` (its OWN tenant) | 34 | Invoice Detail's *I've paid*; referral Copy; `/package/<token>` in and out, request-header NAMES only (§7.264); that page's own *I've paid* logged OUT (one bare POST, `paid_claimed_at` stamped, stays `pending`, survives reload); C3 that page's *different package?* link (signed out → Sign In, signed in → Billing on Packages, real link clicks §7.382); cancel a package request, which asks first (exactly one *Discard* confirm) |
| `verify-app-coach-settings` | none | 5 | coach PayNow popup names the admin page and offers no upload; coach Sign Out; a throw saves `app-coach-settings-FAIL.png` |
| `verify-child-profile` | `fixtures-parent-detail` (its OWN tenant, `ac900000-`) | 21 | The parent's Child Profile: details and age, level card and skill grades, two classes (one with an address and *Open in Maps*), balances and package line, both quick links; an unassigned and an inactive child; another family is refused |
| `verify-invoice-detail` | `fixtures-parent-detail` (shared with the row above) | 19 | Invoice Detail's contents: summary sums, overdue line, lesson order, package-paid line, credit note, the PayNow link; a paid invoice offers no payment; another family is refused. *I've paid* itself is `verify-app-money`'s |

Mutation-proven (§7.25) except auth's "old password no longer works" (needs a GoTrue change); the package page's
*I've paid* was proven red by sending `action: "claimX"` (5 checks fail). The source scripts stay in `docs/refactor/` as
provenance (`app-fgh-handchecks-{F,G,H,fence}.mjs`), like every sibling refactor's; `app-fgh-idle.mjs` still
counts each screen's requests (load / idle).

**The Foundations driver backlog is being built as nightly drivers** (`docs/plans/archive/DRIVER_BACKLOG_PLAN.md`, from
2026-09-26). Each has its own fixture + teardown under its own UUID prefix (checked against `supabase/tests/` too,
§7.280), declares `EXPECTED_CHECKS` (a skipped check fails the run), asserts every write in the DB before AND after,
and carries its mutation proofs in its header:

| driver | fixture | checks | covers |
|---|---|---|---|
| `verify-grading-admin` | `fixtures-grading-admin` (its OWN tenant, `c3000000-`) | 27 | Trials Convert's two-press guard (0 enrolments after press 1) + Cancel; the multi-class make-up's home-class select → `home_class_id` on the booking, Change, Cancel; grading-scale add / rename / remove + the held-grade refusal; skill Move down / Remove; level Edit; Assessment Move up offered WITHOUT a reload after re-painting (6abe8c2) and pressed; a grade from the Students drawer's modal |
| `verify-coach-schedule-roles` | `fixtures-coach-schedule-roles` (its OWN tenant + PLAIN owner / substitute / shadow coaches, two locations, `d8000000-`) | 28 | The coach Schedule tab under a browser clock pinned to today 12:00 SGT: the substitute's TODAY card reads *Covering* + *Mark Attendance* (and no chips — one location), the class shadow's *Shadowing* + *View lesson*, the owner's covered lesson *Covered* + *View lesson* beside an unbadged *Mark Attendance*; the location chips render, South / North each filter TODAY; THE CLAMP — North's only class retired mid-run (psql, restored in `finally`, asserted) while North is selected → chips gone and the week renders UNFILTERED; restored → still filtered to North until *All locations*; last week's marked lesson under DONE → the tap opens exactly `/classes/<id>/attendance?date=<d>&from=schedule`, writing nothing |
| `verify-coach-marking` | `fixtures-coach-marking` (its OWN tenant + a PLAIN coach + its own class shadow, `d7000000-`) | 31 | The coach marking screen: Present → Absent on an INVOICED, unsealed lesson (D = the 1st of this month − 5, always LAST month) issues exactly ONE credit note (scoped to the fixture's invoice item; S$30 present→absent, the parent's balance +30) and exactly ONE `credit-note-emails` POST naming the lesson; a no-change re-save → +0 notes and ZERO requests (the `mayHaveIssuedCreditNote` guard); the first save of a lesson with no session row → exactly one `lesson_sessions` row on D, the attendance attached, one `attendance_saved` audit row by entity id, no request; exits to roster / Schedule per `from`; the main coach sees *Mark Attendance* + Save on the shadowed class, the class shadow sees *Lesson Attendance*, no Save, the shadowing notice, and writes nothing |
| `verify-money-admin` | `fixtures-money-admin` (its OWN tenant, `c4000000-`) | 44 | Credit Notes: Void on a DRAWN note — the "OUTSTANDING again" warning, Cancel and the blank-reason refusal (DB unchanged), the confirmed void reverses the draw and REOPENS the invoice (credit 0, net 60) + audit row; scoped Student/Parent/Reference search (in the DB query); the status filter; Export CSV's download. Referrals: Save settings, Disable/Enable a code, Grant (on the new expiry), Void via its `window.prompt` (dismissed = unchanged, then answered). Wages: rain toggle both ways, pay-day clamp 40→28 / 0→1, the Shadow re-prefill saved WITHOUT retyping (→ `role='shadow'` at 15.00), a payout's breakdown expand. Fails on ANY `credit-note-emails` call (Resend) and aborts any non-local Supabase call |
| `verify-lesson-detail-guests` | `fixtures-lesson-detail-guests` (its OWN tenant, `b3000000-`) | 29 | Book and cancel guests. Check the make-up prompt and ordered label/ID pairs with reversed enrolment IDs, no write without a choice and persisted host and home IDs. Also check full lessons, invalid routes, Keep the lesson, substitute errors and saved attendance toggles. All classes run on today’s weekday. Admin Vitest covers repeated titles, ambiguous reloads and the two-category case. |
| `verify-admin-lesson-nav` | `fixtures-admin-lesson-nav` (seed tenant, Coach Marcus's day on today's weekday + a substitute coach, `e9000000-`) | 23 | The lesson page's prev/next strip, driven IN-APP on last week's date (§7.64): Next walks the coach's lessons once each in time order, incl. a same-time same-title pair (class-id tiebreak), each on its own roster; unsaved marks → the leave confirm (Stay, backdrop, Leave anyway) with psql proving the abandoned lesson has 0 rows and the saved mark lands on the NEW lesson only; Next/Prev coach → earliest lesson, disabled at the ends; a covered lesson in the substitute's sequence; assign/remove a substitute regroups the strip to match *Teaching:*; no strip on a not-a-lesson date. Expected sequences derived from psql. The body's remount `key` is pinned by `page.test.tsx`, not here |
| `verify-front-desk-role` | `fixtures-front-desk-role` (seed tenant; persona `frontdesk@` on the STANDARD Front desk role by `standard_key`, a DO block RAISEs unless Operations=Edit + all else None; a paid coach, two classes, three kids, `f0de0000-`) | 16 | The Front-desk hire's day, as the hire (Wave 4 lane 2): every sidebar group opened → operations pages, no money/admins page, no Billing group; a typed `/invoices` → the role refusal; the Calendar card and the lesson page's *Teaching:* + prev/next coach strip NAME the paid coach (red before `20261005000200` `class_coach_terms` — `class_rates` needs `pricing:view`); mark both kids + reload read-back; a make-up into another class with Packages=None; Students → *+ Add class* (class picker + button only, any date field left at default — RISK 11). Red-proofs: Operations=None → 1a + 2–6 red; Billing=View → 1a/1b only |
| `verify-enrolment-start` | `fixtures-enrolment-start` (seed tenant; owner `coach@`; a paid coach, ES Squad on TODAY's weekday, ES Dana in no class, `e5e50000-`) | 10 | *Starts on* + *Change start date* (Wave 4 lane 1, `20261005000100`): Add class with Starts on = 7 days ago → enrolment starts that day, SGT and UTC alike (D10 noon storage), audited; that lesson lists her → marked; Change to today past the mark → the DB's refusal, start unchanged; Change one week earlier → saved + audited; both marked → nothing unmarked before today (RISK 12). Presses Save twice iff the second-press prompt shows (depends on the seed's billing state). Red-proof: Starts on ignored → 4/10 |
| `verify-package-draw-at-marking` | `fixtures-package-draw-at-marking` (+ teardown; TWO owned businesses, `e6d00000-` / `w6pd`; refuses to load unless migration B made the switch default on) | 39 | Wave 6 end to end (lane 2): coach marks → stored balance and the parent's "lessons remaining" drop, absent → both return; backdated confirm → dialog lists 2 → *Draw* → Held shows 8, *Keep as ad-hoc* → 0; Extend an ended package → asks about the one newly covered lesson and draws only that; PK001 verbatim on the coach screen, nothing saved, then the named lesson saves; usage list live + returned lines; another family sees none (and `package_usage` → 42501); Billing months *Nothing to bill*. Red-proof: 2 batches of mutants (mapper, dialog wiring, returned label, isPackageFunded, the draw trigger disabled) — 5 sections red, section 1 the control |
| `verify-coach-remove-student` | `fixtures-coach-remove-student` (its OWN tenant + a PLAIN coach, `b4000000-`) | 20 | The coach roster's Remove on a child in TWO classes: Cancel (the `window.confirm` text asserted, DB unchanged) and OK (toast; THIS enrolment closed, the other class's still open, the child still active + `assigned`, the classmate untouched, the audit row names THIS class; the list re-reads to 1); the level curriculum's expand (note, skills in `sort_order`) and Hide. Reached by Classes-tab taps; promotes the deleted `docs/refactor/coach-roster-handchecks` |
| `verify-overview` | `fixtures-overview` (+ teardown; its OWN tenant, `c9800000-` / `overview-tag`) | 18 | Overview's total equals Monthly invoices; amounts, lessons left, tags and labels per family; a tag change saves, is in Change history and survives a reload; Doesn't match; confirming a first package tags the child; the Students column; Billing without Packages sees nothing about packages; Home's money collected |
| `verify-packages-admin` | `fixtures-packages-admin` (its OWN tenant, `c8000000-`) | 66 | Active defaults, retirement confirmation, held actions at 1280px and full details. The eleven Packages actions, plus a childless family's NAME on Awaiting and in Record a sale's Parent select (`20260926000100`; only Alder has a child): Show/Hide superseded (a real `supersede_open_package_offer` offer, revealed by reference, DB unchanged); Record a sale → ONE `status='active'` package confirmed by the admin, listed as held not Awaiting; the held search by parent / reference / no-match; Extend's 0-week refusal, then 2 weeks → `extend_package` (+14 manual days, `expires_on` start+98, the event row); Cancel of an ACTIVE package and Decline of a PENDING request (same handler) — Keep it = DB unchanged, then each row's DB status; Retire / Reoffer (a retired product leaves the category Default list); Add package (blank-name refusal, then the row's terms); Add category (+ the any-case duplicate refusal); a category's Default and Max (+ the Max-0 refusal); **Record refund** on the paid, cancelled package (the declined request offers none), refused in a closed month (this month sealed for the fixture tenant only, then unsealed), then Reverse (Keep it = unchanged) — each on `package_refunds`. Aborts any non-local Supabase call |
| `verify-accounting-packages` | `fixtures-accounting-packages` (its OWN tenant, `ac700000-`, last month SEALED for it only — §7.301) | 6 | Accounting shows *+ Packages sold* at `amount_payable` (S$270, not the S$300 face), *− Package refunds* S$50, Revenue S$360 = 140 + 270 − 50, *− Packages applied* still its own line, and the basis note. Read-only; red with `total_value` summed, and with refunds not subtracted |
| `verify-admin-look` | `fixtures-admin-look` (its OWN tenant, `a10c0000-`) | 10 | At 1280px: Day, Week and Month show a 31-character class name of a 30-minute lesson whole, the calendar's controls sit on one row, Classes draws its places bar, and Home's setup card goes away once a step is marked "We don't use this" and returns on Undo |
| `verify-package-no-expiry` | `fixtures-package-no-expiry` (+ teardown; its OWN tenant, `e7d00000-` / `nxpk`; the packages are written straight to the database, because no screen can sell one yet) | 17 | A package sold with no end date and one whose end date was removed: No end date on admin Packages, Retire, Confirm payment, Students, the student panel, parent Billing and the pay page, never the placeholder weeks. No Extend. *Check marked lessons* draws without dates. Make-ups warns a family whose only package ends first, and not one that also holds a package with no end date. |
| `verify-single-child-packages` | `fixtures-single-child-packages` (+ teardown; its OWN tenant, `a5c00000-` / `scp`; refuses to load unless draw-at-marking is on and Ava drew / Ben did not) | 19 | Single-child packages (PRD §7.16), both apps. PRECONDITIONS first as their own checks (RISK 11): Ava's own package active and covering T−8, Ben's T−8 present inside it — then Ava drew, Ben did not. Parent: chips *Package · 4 left* / *Ad-hoc*, profile *Ava's own*, card *For Ava Scp only*, *Which child is this for?*, a SHARED request refused inline with the D11 sentence, Ben's request tied to Ben. Admin: *Who can use it*, *Ava Scp only* / *Ben Scp only*, Change child on a USED package refused inline (nothing moved), a one-child sale shown-not-asked and tied to Cai, the kind flip confirmed *Applies to new sales only*. Proven red: per-child coverage reverted → Ben's chip check; the matcher filter reverted → the fixture's own starting-state guard. Pinned + unpinned 19/19 |
| `verify-invoice-admin` | `fixtures-invoice-admin` (its OWN tenant, `d3000000-`) | 36 | PayNow: a wrong UEN or a 7-digit mobile is refused; a saved number shows its test QR and waits in `paynow_checks` while `tenants` keeps the old one; **The name is right** moves it; `+65 9123 4567` stores `91234567`; removing the UEN says bills will use the mobile; discarding changes nothing; run day 31 → 28 and 0 → 1 (DB + input), 15 → the schedule line; a REFUSED run-day save (the tenants PATCH `page.route`d to a 400, then to an empty 204) shows the stored 15 and says so; Export CSV downloads the three real rows (header + references in the file), then the list GET is `page.route`d (GET-only, hit once, unrouted) to the real rows repeated to 1000 → the export is REFUSED with no download and the cap banner, and clears on the real list; Write off on a S$40 pending debit — Cancel and a blank reason leave the DB unchanged (refusal by name), a real reason → `debit_balance` 0, the debited application stamped by the admin, one `parent_debit_written_off` audit row. Aborts any non-local Supabase call |
| `verify-class-admin` | `fixtures-class-admin` (its OWN tenant, `d4000000-`) | 18 | The Classes roster drawer's shadow-coach actions: the drawer's `class_shadow_coaches` GET `page.route`d → 500 (GET-only, hit once, unrouted before End) shows the error, never an empty "nobody shadows" list; ongoing AND ended assignments both listed; the rate warning — a coach with a TEACHING rate only warns "no shadow rate yet", a rate starting in 30 days warns "only starts on …" and an assignment starting ON that day clears it, picking writes nothing; End on an ongoing shadow → `effective_to` = the DB's `today_sg()`, `ended_by` = the admin, row COUNT unchanged (END, never DELETE), the drawer shows it ended and re-offers the coach with no warning. Aborts any non-local Supabase call |
| `verify-platform-controls` | `fixtures-platform-controls` (TWO own tenants, `d5000000-`, slugs `platform-ctl-a/-b`) | 42 | The five Platform surfaces, as the seed platform admin, asserting its OWN rows by name (the surfaces are cross-tenant): the stranded-parents panel lists a parent with zero memberships and not one with a membership; the `N unpaid` chip reads `1 unpaid` for one rate-less STAFF coach (a rated one and the rate-less ADMIN coaches not counted, §7.131); Set owner on an ownerless business and Change owner (current owner listed but disabled) → `owner_profile_id` + the `owner_reassigned` audit row; the owner modal's STALE-RESPONSE guard — business A's admin list HELD by a promise gate in `page.route` until B's modal shows B's admins, then released and awaited to `requestfinished` — never lands in B's modal; the credit advisory's BOTH `checkFailed` sites (the parent-link read and the balance read each `page.route`d → 500, GET-only, hit once, unrouted) still prompt with the couldn't-check copy, only the linked family’s credit (S$100.00), Cancel and × move nothing and reset the picker, Move anyway moves the child, gives only the linked parent a membership at B and leaves both families’ credit at A; a child with NO credit still gets a confirm naming the child, the new business and the class that closes; a sibling still at A → the credit "stays there" and is never called unspendable; Family status — one row per business, each with all of THAT business's children and no other's, Active/Inactive, found by email, and "No families matched.". Aborts any non-local Supabase call |
| `verify-admin-reset-password` | `fixtures-admin-reset-password` (its OWN tenant + tenant_admin, `d6000000-`; every load resets `password123`) | 19 | The page names the account (the recovery session's email, 2026-11-11). The admin panel's RECOVERY path through a real `generateLink({type:"recovery"})` link: the verify redirect must land on `${ADMIN}/reset-password` (else "redirect not allow-listed", §7.41); the valid link renders the form; a mismatch and a 7-character password (GoTrue's own minimum is 6) are refused by name (the error line read as `p[role="alert"]` since 2026-10-14 — by colour class it went blind on the 4.7 restyle, §7.375) with the `auth.users` hash UNCHANGED; Update → "Password updated", the hash changes, a PER-RUN password (asserted refused beforehand) signs in on a fresh anon client and `password123` no longer does; the recovery session is signed out; the used link reads "Link expired" on re-open; an `#error=` link reads "Link expired" in a browser ALREADY SIGNED IN (the hash check is what stops the form being offered for the live session). Promotes `batch-e-handchecks.mjs` check 7 |
| `verify-two-step` | `fixtures-two-step` (its OWN school, owner, admin and platform admin, `d9200000-`) | 30 | Admin two-step sign-in with the switch turned on while an admin is signed in: setup, backup, a new sign-in, the password reset link, an invited admin and the lost phone reset. Calls every server route and the logo storage with a password-only sign-in. Turns the switch off at the end, whatever happened. |

**`simulate-date.sh <YYYY-MM-DD> --only a,b` (2026-09-26, a tool — not in the nightly, no CI job).** Runs the named
drivers with the SERVER marking floor pinned to what it would be on that date: per driver it calls
`AFTER_RESET_SQL=<pin.sql> run-all-drivers.sh --only <name>` (the one opt-in hook in that script; unset, the nightly's
path is unchanged), so each gets the usual reset → pin → `fixture_for()` fixture → run. It prints a table labelling
each fixture `literal` (`'YYYY-MM-DD'` in non-comment SQL) or `relative`. **Only a red on a `literal` fixture is a
finding** — a relative fixture reddens by construction under a pin (§7.226). It refuses: without `--only` (unless
`--all`, which only the user asks for), beside a sibling worktree, and any date whose floor the seed tenant's
`markable_floor()` clamps — in practice anything past the 1st of NEXT month (§7.277). It restores
`session_window_start()` from the captured live definition in an EXIT/INT/TERM trap and asserts it (§7.278). Blind to
`now()` and the browser clock (§7.225). First run: 2026-10-01 over `unmarked-lessons`, `trial-visibility`,
`schedule-week`, `class-students` — only `unmarked-lessons` (relative) red, 10/12, expected; no literal-date finding.

**`verify-cancel-lesson.mjs` step 5b (2026-09-24)** — the admin's UI cancel is AGED two weeks back as postgres
(`cancel_lesson` refuses today and earlier), the coach taps it from Schedule's DONE list, and the driver asserts
*This lesson was cancelled*, the class name + reason, and *Back to class*. 29 checks; on the pre-fix hook the four
notice checks go RED (permanent spinner). Presses are scoped to after the DONE heading (§7.267).

**Deno, 2026-09-24:** 251 tests. The run-day guard is pinned from BOTH sides (a business run day later AND
earlier than the global one — together they fail the old code for any global value), plus `tenant_unreadable`
in auto mode and its email-retry skip (§7.265, §7.266). No run-day test writes `app_settings` any more.

### Wave 6 — packages draw at marking (2026-10-06, §8.139)

- **pgTAP** `package_draw_at_marking` (61: switch, draw/return/re-draw on a real crossing only, funded-at-most-once
  both ways — unique index + PK002 backstop, the matcher's category/window/make-up/settlement/FIFO/tenant rules, the
  D6 guard as the coach incl. a sibling in another coach's class, below-floor / deactivated / cancelled not counted,
  re-save never refused, FAILS OPEN under sabotage; holiday void + un-void (CASCADE), backlog preview = draw,
  `package_usage` caller shapes, readers, grants, FK delete actions) and `package_draw_at_marking_b` (8: the
  backfill — order, sealed/invoiced/settled/absent/exhausted skipped, idempotent, switch-off tenant untouched).
  17 of 18 migration-A mutations red (the 18th, the candidate ORDER BY, is cosmetic — every consumer re-sorts);
  backfill filters red-proven. **Legacy invoice-time tests now set their tenant's switch OFF explicitly**
  (`lesson_packages`, `package_corrections`, the Deno helper's `drawAtMarking ?? false`) — the default is on.
- **Wave 9 item 9 (2026-10-13, `20261013000100`) removed the switch, so all of the above changed:** `_b` is deleted;
  `package_draw_at_marking` keeps 62 (case 1 is now "an absent mark draws nothing", 30 gone, 44/44b assert the column
  and functions are dropped); `single_child_packages` 70 (2h, 13a/13b and tenant T3 gone); `lesson_packages` pins
  stored = live after a marking draw (red with the draw trigger disabled); `package_corrections` marks AFTER its hand-built
  invoice lines — marked first, the lesson draws and PK002 then refuses the line. Deno: `packages.test.ts` converted
  10 engine-matcher tests to marking-time assertions (draw + balance + invoice; expiry boundary and holiday tail red
  with `<=` → `<` in `package_candidates_for`) and dropped 2; `makeups.test.ts` dropped its 2 invoice-time snapshot
  tests (pgTAP case 13 holds the rule); W6-5 pins ad-hoc figures; the helper's `drawAtMarking` option is gone.
- **Deno** `wave6.test.ts` (W6-1..7: package-only month = no invoice + seals, mixed = ad-hoc lines only, ordering
  guard both ways, ad-hoc parity on vs off, fail closed, no engine matching). Mutants run with `--no-check` (§7.329).
  `checkInvariants` refuses a lesson both invoiced and drawn; `teardown()` deletes package draws first.
- **Apps** (lane 2): the PK001 mapper (both apps, byte-identical), Billing months `package_funded`, the Held footnote,
  the D5 dialog on sale + confirm, the parent usage list. Driver above.

### Wave 7 — the injectable database clock (2026-10-06, §8.140)

- **pgTAP** `app_clock` (27, `-- clock-free`): flag row present; unpinned `app_now()` = `now()`; pinned `app_now`/
  `app_today`/`today_sg`/`session_window_start` follow the pin incl. 07:59 SGT on the 1st and a `Z` pin; offset-less
  pin RAISEs (§7.337); lock 1 (no flag row) RAISEs — red-proven; the invoker chain under `authenticated`; ACL parity
  for `today_sg`, for every invoker function and every invoker TRIGGER's table writers, and for column defaults
  (§7.342); no API role on `private`; nothing but `app_now` mentions `swimsync.now` or calls `set_config`; and the
  **frozen clock census** (#27): `(proname, raw clock tokens)` for every public function, 44 rows / 77 tokens — red
  on any new raw read or changed count. Updating it is a deliberate act: say in the commit whether the new read is a
  stamp or real-time.
- **pgTAP** `app_clock_edges` (24): own tenants, `SET LOCAL TimeZone = 'UTC'`; E1 07:59 SGT on 1 Oct (UTC still
  30 Sep), E2 31 Oct 23:59 → 1 Nov 00:00 SGT, E3 2028-02-29, E4 the day before a month's first Saturday — over
  `markable_floor`, `assert_markable_date`, `class_unmarked_lesson_pairs`, `enrolment_start_bounds`,
  `student_package_coverage`. Red-proven: helpers re-bodied to the UTC date → E1/E2 red (9 tests).
- **HTTP** `supabase/tests/http/app_clock_locks.sh` (4, CI step "App clock locks (authenticator login)"): a REAL
  `authenticator` login sets a 2001 pin, then as `service_role` / `authenticated` `app_now()` and `today_sg()` stay
  real — lock 2. pgTAP cannot prove it (§7.333). Red-proven by removing the `session_user` line.
- **Pin-shift proof** (conversion, scratch only): every converted file re-run with the pin +3 months; a file that
  writes through a date guard as `authenticated` must go red. 21 red / 21 guarded after 16 text-scan false
  positives were re-marked — per-batch table in `docs/plans/archive/WAVE7_DB_CLOCK_PLAN.md` *Known consequences*.

### Wave 8 — generated types and their guards (2026-10-06, §8.141)

- **G5** `scripts/check-db-types.sh` (CI backend-tests, after `supabase start`): regenerates and diffs both
  `database.types.ts`, then `scripts/check-db-overrides.sh` (NULLABLE_RPC_ARGS: function exists, none STRICT, params
  real; TRIGGER_FILLED_COLUMNS: NOT NULL + an enabled BEFORE INSERT ROW trigger with no WHEN assigns it, comments/
  strings/`:= NULL` ignored; strict block grammar). **Run it locally before a push** — CI runs after Vercel.
- **Edge Function entry points** (CI backend-tests, before `supabase start`, 2026-11-12): `deno check ../*/index.ts`
  from `generate-invoices/`. The Deno suite only checks what tests import, and none imports an `index.ts` (§7.106).
  The glob covers a new function. Proven red on the pre-fix `package-emails/index.ts`.
- **`cmp`** of the two types files and **G6** `scripts/check-db-any.sh` (repo-invariants): per-file `any` count =
  allowance; never above the push base; `database.types` imported as types only; ts-directives counted on raw text.
- **Runtime identity** `scripts/check-runtime-identical.sh` (CI job `runtime-identity`): every `types(…)` commit in a
  push must transpile to the same program (syntax trees, two stated normalisations incl. `fromJson`). Added files are
  runtime unless pure-type (or the overrides file); `.d.ts` ignored. A `fix(…)` commit is exempt and carries its own
  failing-first test instead.
- **Comment purge checks (2026-12-13, `COMMENT_PURGE_PLAN.md` Phase 2)**, all in repo-invariants so `/deploy` Step 0
  runs them: the **comment ratchet** `scripts/check-comment-ratchet.sh` (a changed file may not gain a prose comment, a
  new file has none, opt-out markers may not rise; `comment-ok` exceptions validated); **`--comments` mode** of
  `check-runtime-identical.sh` for every `comments(…)` commit (TS/JS under ReactJSX, SQL token streams, bash
  `declare -f`, marker census, Tailwind selectors — CI job `runtime-identity`, and `check-labelled-commits.sh`
  locally); `check-billing-freeze.sh`; the `/deploy` hook table test (scratch clone); and pgTAP
  `secdef_search_path.test.sql`. One lexer for all: `scripts/lib/comments.mjs` (canaries every run); markers in
  `scripts/comment-markers.txt`. Red proofs in commits `39155667`…`24df5a8b`.
- **No prose comments, whole tree (2026-12-16)** `scripts/check-no-comments.sh`, in repo-invariants and (`--staged`) the
  `.githooks/pre-commit` hook: ESLint `swimsync/no-comments` over every JS/TS file in both apps, the Edge Functions,
  drivers and scripts, with inline disables ignored; the shared lexer over SQL and shell. Absolute, where the ratchet is
  relative to the last push. Migrations count from `20261213000100`, and a clock marker there must sit on a line that
  reads a raw clock. It refuses to run locally while the hook is off (`git config core.hooksPath .githooks`, once per
  clone; worktrees share it). CSS, YAML, TOML and Python stay out of scope. Two limits: a
  directive (`shellcheck`, `deno-lint-ignore`) can carry prose, capped only by the ratchet's opt-out count; and `comment-ok`
  checks the approver's handle, not that the user really approved.
- **Lint, whole tree (2026-12-16)** `scripts/check-lint.sh`, last in repo-invariants and (`--staged`) the pre-commit hook.
  Config `tools/eslint/lint.config.mjs`, separate from `no-comments`; inline disables are ignored; canaries run every time.
  - Everywhere: `rules-of-hooks` and `no-unused-vars` (a name starting `_` is exempt).
  - Apps, Edge Functions and drivers: `no-floating-promises` with `checkThenables` (a Supabase query is a thenable that is
    never sent un-awaited). In the Edge Functions and drivers `void` does not silence it.
  - Apps: `swimsync/no-void-save` refuses `void` on a call whose body, followed through our own code, writes (insert,
    update, an RPC not in its read list, a non-GET fetch), or whose body it cannot see. `void load()` stays legal.
  - Apps: `swimsync/no-swallowed-save` refuses a handler that does nothing (`.catch(() => {})`, a constant return, an empty
    `catch {}`) on a call that writes, found the same way. The old hits are in the baseline.
  - Edge Functions and drivers: `swimsync/await-untyped-step` refuses an un-awaited query or Playwright step on an untyped
    value (a driver's `page` is untyped: `launch()` wraps the browser in a Proxy).
  - Types for the last two areas come from `tools/eslint/tsconfig.{functions,drivers}.json` and `deno-shim.d.ts`. They live
    there so that no tsconfig sits beside the code Deno deploys. A new std assert helper needs a line in the shim.
  - `scripts/lint-baseline.tsv` holds each file's old hits: a count may not rise above the push base (a rename keeps its
    allowance), and a fall must be locked in with `--write`.
  - It loads one area's types at a time: CI's Node 20 has a 2 GB heap. `scripts/check-repo-invariants.sh` sets `CI=true` and
    that heap, because both red CI runs of 2026-12-16 were green locally without them.
  - Limits: a save that reads its `{ error }` and then ignores it passes; a `--staged` run cannot see a hit that a type change causes
    in an unstaged file (the full run does).
- Every guard's red proofs are in its commit message (`9d53df4`, `fe0547d`, `0f26dd0`, `8ef1ad0`, `8545551`,
  `f937c65`) — two independent reviews found holes each time; the remaining known blind spots are in the scripts'
  headers. Don't trust a guard you have not seen fail.
- **Money reads** now have chain-recorder repo tests (`toEqual` on the whole call log, §7.314): app
  `invoice-detail`, `billing`, `parent-home`, `coach-pay` (+ the existing `child-profile`); admin `invoices`,
  `credit-notes`, `accounting`, `packages`, `wages`. Each was mutation-proven red; each unit's commit records a
  real-PostgREST probe (role JWT, SQL ground truth > 0, row present AND RLS-hidden).
- **pgTAP** `coach_past_pupils` (5): an owning coach and a rostered substitute see a REMOVED child; another class's
  coach does not; `set_students_active` still refuses the coach. Red before `20261006000600` (1, 2).
- **Fixture shape (§7.7 *Hit again*):** a test of a `timestamptz` value must use the shape PostgREST sends
  (`…+00:00`). The pre-existing `waitingSince` test used `+08:00` and passed for the wrong reason.

### Pin the clock for UI drivers — `--now` (2026-10-09, `docs/plans/PIN_DRIVER_CLOCK_PLAN.md`)

- **Replay a moment:** `run-all-drivers.sh --only <driver> --now '2026-10-01 07:59+08'` runs one driver with the
  browser, PostgREST, driver SQL, fixtures and the billing engine all at that instant. The pin must carry an offset and
  be in the PAST (a future pin makes gotrue refresh-loop); Postgres canonicalises it to `…Z`. Per driver: unpin → `db
  reset` → pin (`ALTER DATABASE` as `supabase_admin` + the API row) → restart rest, kong → 3 consecutive service-key
  `rpc/app_now` proofs → fixture → `DRIVER_NOW=<…Z>`. A failed proof is **CANNOT SAY**, never PASS. Without `--now`
  the runner is unchanged apart from the `Real clock` line (proven: unpinned `--only attendance-guard` 22/22 before
  and after).
- **Markers:** a driver header carries `// clock: pinnable` (reads time only via `lib.mjs` `nowSg`/`todaySg`/
  `addDaysIso`/`sql`) or `// clock: own-literal` (closed list of three); anything else is **SKIPPED (not pinnable)**
  under `--now`, a pinned run with any skip exits 3, and `--only <unmarked> --now` exits 2 before any reset.
  **All 73 are marked** (70 pinnable; `edit-child`, `student-identity`, `tz-saturday` own-literal, each proven pinned
  and listed in the runner's `OWN_LITERAL_PROVEN`). `check-driver-clock.sh` (repo-invariants, no ratchet) fails CI on
  a driver with no marker — canary 2026-10-10: no marker → red, marker + `new Date()` → red, a copy of
  `_TEMPLATE.mjs` → green; guard red-proofs 39/39. Opt-outs, each with a reason: `// clock-real:` (JS),
  `-- clock-real:` (fixture), `/* clock-real: */` inside a driver's SQL string (some `sql()` helpers collapse
  newlines, so `--` would swallow the query). A driver that needs a browser moment derived from the DB uses
  `installDerivedClock(ctx, time)`, never a bare `clock.install`.
- **Proven (2026-10-09/10):** 5 pilots + the 10 drivers with semantic sweep edits, each unpinned AND pinned (pins
  `2026-09-01 07:59+08`, `2026-06-01 07:59+08`); the 3 own-literal pinned; withholding the API row → CANNOT SAY.
  A full pinned sweep has NOT been run (user's call).
- **`lib.mjs` refuses half-pinned** at import: `DRIVER_NOW` set but the stack not pinned, or a stale pin with no
  `DRIVER_NOW` → throw. Every context on `launch()`'s wrapped browser is fixed to the pin and asserted.
- **Stale pin** (a killed `--now` run): `scripts/clock-unpin.sh` clears it (API row first, then RESET);
  `--check` is read-only and is called by the runner, `check-fixture-roundtrip.sh`, `generate-invoices/test.sh` and
  `app_clock_locks.sh`, which all refuse (exit 2) on a pinned stack. pgTAP `app_clock` (31) is red on a leftover API
  row or a database/role-level pin.
- **CI:** the fixture roundtrip runs unpinned, at `--now '2026-10-01 07:59+08'`, and **at noon SGT on each of
  2026-10-03 … 09 — one of every weekday** (2026-10-10, §7.304's promotion), the pin carried by `PGOPTIONS`
  (session-only; never `ALTER DATABASE`, so it stays sibling-safe). The week step is proven: the pre-`3d8adb0`
  `admin-table-geometry` fixture fails it on 10-03 (Sat) and passes 10-04/05 (§8.144's 1–9 Oct replay: Sat only);
  the single Thursday pin missed it. ~50 s a day. A red names the day; replay with `check-fixture-roundtrip.sh --now '<day> 12:00+08'`. `app_clock_locks.sh` grew checks 4–6
  (API row → pinned; row without lock 1 → RAISE; row without pin → real) — check 4 red-proven on the old body.
- **Engine:** `generate-invoices/clock.test.ts` (12, stubbed RPC) — Invalid Date, prod-URL skew, retry; each guard
  red-proven. HTTP proof: pinned at `2026-08-01 00:30+08` the default billing month is `2026-07`, unpinned `2026-09`.
- A **new driver's first commit includes one pinned `--only` run** at a past moment (vigilance — CI makes the code
  right; this makes the behaviour proven).

### Reading a RED nightly sweep — the four triage rules

*(Graduated from `HANDOVER.md` §9 on 2026-09-18. They had sat inside "Next steps", which is
where reference material goes to be re-read by nobody and re-written every session. They are
durable and they belong beside the drivers they describe.)*

**First, download the run's screenshots** — `gh run download <id> -n ui-driver-run -D <dir>`.
They are already collected and were never once opened; on 2026-08-30 a two-night red that had
survived two wrong hypotheses was settled in one look by a button still reading *"Creating…"*
(§7.228). **Then read §7.108** — a driver dying on `page.goto(admin/login)` with a 30s
`networkidle` timeout is a cold Next.js compile, not rot and not a product bug; `curl` the route
and re-run first. **Then ask which weekday the run actually saw** (§7.122), and whether the
driver takes an ordinal over a list it does not own (§7.75, §7.101, §7.246) or skips itself on a
date condition and reports PASS (§7.100).

**Two driver messages are verdicts ABOUT the run, not the product** (2026-09-24): `CANNOT SAY — the login
form never appeared` (tenant-suspension, coach-disable) is a page that never loaded — §7.108's shape, re-run;
a red on those checks WITHOUT it is a real login verdict (§7.263). A red on `app-auth`'s *typed form survives*
(step 4 or 5) is a real re-mount verdict (§7.274), not a flake.

**`FAIL (check total: …)`, since 2026-12-16,** is a driver that exited 0 but ran fewer checks than its floor
(`drivers/driver-check-floors.tsv`): a block was skipped, or a check was deleted. Find which one is missing by comparing
its log with the last green run's. Lower the floor only when the check was removed on purpose.

**A third, since 2026-11-11:** a run that fails at *Wait for the edge runtime* with `edge runtime never came up`
never reached the drivers — it is the CI functions server, not the product (§7.84). Read `functions.log` in the
`ui-driver-run` artifact (one section per part, each ending with an END-OF-RUN PROBE line). A yellow *restarting functions serve* warning on a
GREEN run means the restart saved it — read the same log for the first failure.

Then the four rules, all bought with real time:

- **A sweep left red stops being an alarm.** A deliberate page-count pin nobody bumped (§7.178)
  once sat on top of a LIVE regression (§7.176) in the same rot issue, unread, while CI was red on
  every push. **Triage the day it reddens even when you are sure which check it is** — you are sure
  about one driver; it reports several. §8.65. *(Wave-5 suspect→commit map if one of those areas
  reddens: `verify-admins`→`ee15814`; `platform-admin-scope`/Platform page→`9c1279c`; Coaches
  page→`f5d91aa`. The Attendance money-axis change, §8.53, registered NO driver — vitest + a one-off
  8/8 browser run cover it.)*
- **A job that dies before checkout is not your code.** Three CI runs on 2026-08-06 failed
  in *"Set up job"* during a GitHub Actions major outage. Check `githubstatus.com` before
  reading a diff.
- **When the sweep reddens, ask which moved — the product or the driver's assumption.**
  §7.73 is the assumption case (**its family, not its literal text** — §7.73 is the unordered-`LIMIT 1`
  fixture bug and contains no calendar content, but it is cited across the repo as the shorthand for
  "an assumption that held until the data changed"); §8.33 is the product case, and it was a live bug
  that four green *manual* runs had missed because they ran outside the broken window.
- **The change that shipped yesterday is the SUSPECT, never the verdict** (§8.35). The
  2026-08-08 red looked exactly like §7.98 — written the day before, about the same screen
  — and was in fact a driver that had been broken for two weeks and had been skipping
  itself into a green PASS. Check when the driver last actually asserted anything.
  **2026-08-10 made the same point twice over** (§8.42): `schedule-week`'s red looked exactly
  like the §8.40 deploy hours earlier, and was a locator that had never worked on a weekday.
  **The cheap way to settle it is to check the driver out at the suspect's parent and re-run**
  — byte-identical driver, identical failure, suspect exonerated in one run.

**One more, learned 2026-08-30:** `check-fixture-roundtrip.sh` run straight after a UI driver
reports failures that are just the driver's own UI writes — reset before believing it.
*Since 2026-10-10* `run-all-drivers.sh --only` runs the fixture's teardown after a PASS (not after a
failure), so the fixture's fixed ids no longer collide (§7.272) — but the driver's UI WRITES still stay
until a reset, so this caution stands.

### Save-on-leave, signed-out deep links, the dead run-day row (2026-09-25, §8.123)

- **vitest `packages/ui/LowSettingsCard.test.tsx`** (6) — the running-low fields save on blur/Enter only, once
  per changed value; empty never saves 0 (§7.22); a second save queues behind the first; a failed OR thrown write
  shows the error and does not wedge the queue. 5 red on the per-keystroke hook.
- **jest `lib/publicRoutes.test.ts`** (23) — `/register` + `/forgot-password` open signed-out (exact match, no
  prefix smuggling); `/reset-password` + `/accept-invite` stay gated; a signed-in user is not kept on them.
- **pgTAP `app_settings_dead_keys.test.sql`** (2) — the dead global `invoice_run_day` row stays gone; the
  `tenants` column it was replaced by exists. Red before `20260925000100` and after its DOWN.
- **Drivers:** `smoke-app` now DEEP-LINKS `/register` and `/forgot-password` signed out (69/71 on the old layout,
  exactly those two red); `verify-packages` blurs after `fill()` so its PATCH wait sees the one save.

### Billing months + the run log (2026-09-22)

- **pgTAP `billing_runs.test.sql`** (14) — service_role INSERT/SELECT granted, UPDATE/DELETE not (§7.255); the
  audience (owner, co-admin, platform admin read; another business, coach, parent don't); deleting an admin who
  ran billing succeeds with `ran_by` NULL (§7.256). Red with the grant revoked and with a plain FK.
- **Deno `runLog.test.ts`** (11, in `test.sh`) — the pure row mapping, the five non-attempt statuses write zero
  rows (§7.257), error rows truncated; integration: the row is READ BACK naming the child, a failed insert never
  throws and leaves the invoice, the tenant delete cascades the log (§7.258). Red under each of RISK 1/3/5.
- **vitest `lib/billingMonths.test.ts`** (27) — the month states, the D2 cap (an open month is never hidden, even
  behind 20 closed), the D6 run-day flip, RISK 6/7/8, the fail-safe raw status. 8 deliberate mutations, each caught.
- **Added 2026-11-16 (billing engine speed, `docs/plans/archive/BILLING_ENGINE_SPEED.md`):** `billing_runs.test.sql` +4
  (`duration_ms` exists, integer, nullable, negative refused — red with the column dropped); `runLog.test.ts` +1 and
  the RISK 1 read-back now checks `duration_ms` (scoped = handler time, cron = each tenant's own); **Deno
  `speed.test.ts`** (6, in `test.sh`) — engine reads do not grow with classes/parents (counted per table, 1 vs 4
  classes), Resend starts spaced to the cap, five workers on one invoice send once, `readPaged` complete under a
  server row cap and fail-closed on error/missing count, keyset paging against real PostgREST. Byte-identical
  before/after is the **manual** harness `generate-invoices/bench/` (`bench.sh` + `compare.py`), not part of CI. Example:
  `LATENCY_MS=300 CLASSES=6 PER_CLASS=2 ./bench/bench.sh`; the knobs are in `run.ts`.
- **No driver covers the Dashboard alert or "Show all"** — hand-checked (tenant admin sees the alert, platform
  admin does not; 4 → 7 → 4 rows). Plan: `docs/plans/archive/BILLING_MONTHS_PLAN.md` §11.

### Staff invitations, crash-safe email claim, roles & permissions (2026-09-27, §8.131)

- **Deno `test/monthlyRun.test.ts`** runs `index.ts` itself for one school: billed, on record before the first email, a refused email sent by the next run, once.
- **HTTP `supabase/tests/http/signup_trust.sh`** (13, CI step "Sign-up trust (HTTP)") — a public `signUp` with a
  `platform_admin` / `tenant_admin` / forged-nonce payload creates nothing privileged; a parent still signs up; a
  real invitation yields the ROW's role (metadata ignored), is consumed, and cannot be reused. Drives real GoTrue
  because pgTAP cannot act as its DB role (§7.295). Red on the pre-`20260927000200` trigger (3 fail).
- **HTTP `supabase/tests/http/package_draw_race.sh`** (16, CI) — two real sessions at once: a draw against a correction
  and against an invoice line, in both orders. The second waits, then a correction refunds the credit, a double charge is
  refused (`PK002`), or the draw refuses because the lessons changed (`PK004`). Red on the old `draw_package_backlog` (11 fail), locked by `20261222000300`.
- **HTTP `supabase/tests/http/student_history_race.sh`** (11, CI) — two real sessions: a level is deleted while a child is moved off it, and
  a child is merged while two grades are being saved. One waits for the other, both save, and the newest history row is the truth. Red without
  the row lock in `record_level_deletion()` and without the table lock in `lock_student_merge()` (deadlock).
- **HTTP `supabase/tests/http/price_invoice_race.sh`** (8, CI) — two real sessions: a class price is saved while an invoice for that class is
  written, in both orders. One waits for the other, and the second is refused. Red without the class lock and price check in
  `create_invoice_with_items()`. The engine's half is *price saved mid-run* in `seal.test.ts`.
- **HTTP `supabase/tests/http/rare_billing_races.sh`** (5, CI) — two real sessions: Restore against an invoice in both orders, a disabled coach's cover against a
  moved lesson in both orders, and a shadow's start edited during a disable. Red without `20270101000100`. Restore is proven to wait, not to restore marks: its
  holiday has no lesson.
- **pgTAP `email_claim.test.sql`** (26) — the five delivery states + boundaries, both claim RPCs (SENDING refuses,
  MAY_HAVE_SENT only when manual), re-issue clears the claim, the invoice email-column pin, grants. Red without the
  pin / re-issue trigger (5 fail).
- **Deno `emailClaim.test.ts`** (lane 2, in `test.sh`; Deno 251 → 278) — lease, keys, token-conditional settle,
  concurrency, the MAY_HAVE_SENT resend reusing the one key. **Known gap (§7.25):** its DB-backed cases were not
  mutation-proven red (each proof needs a shared-DB run); the pure ones were. vitest `undeliveredEmails.test.ts` +
  `BillingMonthsCard.test.tsx` cover the "may not have arrived" list.
- **pgTAP roles** — `roles_permissions` (54: seeding, the gate's truth table, grid validation, owner-only CRUD,
  escalation, P6, the commit-time check via `SET CONSTRAINTS … IMMEDIATE`), `roles_operations` (24),
  `roles_money` (43 — incl. the coach money arm gone, the tenants column map, the price/schedule split, class prices hidden without Pricing),
  `roles_admins` (26 — delegation, owner protection, P12). Each proven red against its migration's DOWN (or, for
  D, against the old RPC bodies alone: 10 fail). `payment_collection` #20–22 now pin the coach's REFUSAL (P11);
  `admin_management` #7 pins the outcome, not the guard's exception (§7.294's neighbour: RLS now hides the row).
- **Deno** `email.test.ts` + `blockedNoticeRecipients` (X4) — Deno 279.
- **vitest** `lib/permissions.test.ts`, `admins/domain/adminRoles.test.ts`, `roles/domain/rolesRows.test.ts`,
  `adminNav.test.ts` (role filtering, `areaForPath` fails closed, 26 pages), accounting page (role grants access;
  nothing fires while the role loads). Admin vitest 956.
- **Driver `verify-roles.mjs`** (12, fixture `fixtures-roles.sql`) — checks 9–12 (2026-11-18): deleting an unheld
  role asks first, Cancel keeps it, confirming deletes it (red with the old direct delete). The owner creates a role through the grid,
  moves a co-admin onto it; their sidebar hides Invoices/Admins, a typed `/invoices` refuses in words, `/classes`
  shows "View only"; after an upgrade the page renders. Red with `RequiresTenant` question 4 disabled (7/8). It
  found §7.291. `verify-admins` (24) now expects the role refusal for a co-admin without Admins & roles;
  `verify-platform-admin-scope` pins 26 pages.
- **Flake to watch:** one unnamed admin vitest failure in 5 full runs on `d98cc46` + lane 2 (929 tests), not
  reproduced in 4 reruns (lane 2). If it recurs, capture the name before rerunning.

### 2026-12-18 — the stale move confirm, the bounded close, opt-outs at commit (§8.226)

- **`supabase/tests/move_student_confirm.test.sql` (26)** — a class, credit, stranded part or business that differs from `p_shown` refuses the
  move and changes nothing; unknown (`null`) values are not compared; no `p_shown` is refused. Red on the two-argument function, and 7,
  11–13 red on the body where `p_shown` was optional. The parents lock was proven by a two-session run, not by this file.
- **Deno `credit.test.ts`** — a moved child's last lessons are still invoiced by the old business, and the credit left there pays them.
- **`verify-platform-controls` (42)** adds: a class closed behind the open confirm refuses the move; the credit wording. Red with `p_shown`
  dropped from the call: the child moved.
- **`drivers/selftest-lib.mjs`** — a `browser.close()` that never settles is given up after 15 s (`lib.mjs`), and one that fails still throws.
  `check-driver-floors.sh` refuses a driver with no `process.exit()`. The hang is real (`locations`, 2026-12-18); its cause is unknown.
- **`scripts/test-check-comment-ratchet.sh` (CI)** — the pre-commit hook runs `check-comment-ratchet.sh --staged`, which refuses a new opt-out
  marker or prose comment in the staged tree.

### 2026-12-23 — price and coach apart, and the S$0 stop (§8.253)

- **pgTAP** `class_price_coach_split.test.sql`: who may change each, what settled money refuses, how far a dated change reaches, and that unpaid payouts are cleared.
  `front_desk_prices_not_wages.test.sql`: which roles changed, and that no role without Wages can read coach pay by table, function or rule.
- **pgTAP** repaired: the five tests that couldn't fail (`docs/plans/TEST_AUDIT_DATABASE.md`, section 2).
- **Deno** `unpriced.test.ts`: a S$0 class makes no invoices and closes nothing, `force` included. Trials, packages and families already invoiced don't trigger it.
- **vitest (admin):** `useTermChange`, `periods` and `ClassFormWindow` (an open change never carries over to another class); `useUnpriced` and the Invoices page (setting a price on the spot).
- **Driver** `verify-class-terms.mjs` rewritten for the two Change boxes. It covers Edit Class, not the S$0 message: no driver covers that.

### 2026-12-23 — Accounting's paid and outstanding bar (§8.251)

- **`accounting/domain/accounting.test.ts`** `invoicePayments`: earlier debt counts on both sides, cents are rounded, and there is no split when a figure is unknown or nothing was payable.
  **`accounting/page.test.tsx`**: the solid part's width, both amounts, the debt note and the empty bar. Each went red with its rule removed.
- The "loading and a failed read" test there now waits for the request before failing it. The old version went red when React's effects were delayed 25 ms.

### 2026-12-21 — local UAT and optional driver diagnostics

- `scripts/test-drivers-for-change.mjs` checks uncapped local suggestions and coverage warnings. Unattended work still stops on unmapped changes.
- `scripts/test-run-change-drivers.mjs` uses a scratch repository and stand-ins to verify skips, full-sweep protection, stale bundles, sibling worktrees, failures and per-run reports.
- `.claude/hooks/test-require-deploy-skill.sh` verifies deployment authorisation independently of driver records. It rejects the retired waiver flag. Earlier driver requirements below are historical.

### 2026-12-18 — the visit map and the flipped gate (§8.224)

- **`drivers/selftest-lib.mjs`** (every sweep): the recorder logs goto, pushState and a popup as `app<TAB>path`; no query, hash or long
  path token reaches the log. Red with the recorder unhooked, and with the query kept.
- **`scripts/test-drivers-for-change.mjs`** gained: the visit map resolves a page no URL names, the importer's pass/keep/drop rule, the
  cap at 15 (over it: only the nightly's reds), an unvisited screen still refuses.
- **`.claude/hooks/test-require-deploy-skill.sh`** gained: `mark` refuses an app change without a record, `--waived` logs the user's words,
  and refuses an offline, older-base, nightly-less or red-since record, an ancestor push without one, and a run from a subfolder.
- `run-change-drivers.sh` still has no test of its own; its offline and online records were seen once each by hand.

### 2026-12-18 — the lesson page's pay line, per-change drivers, prototypes, plan links (§8.221)

- **vitest** `CoachesPanel.test.tsx` (2): the pay line shows once a substitute is chosen and not before. Red with the line removed.
- **`scripts/test-drivers-for-change.mjs`** (CI): imports → screens → drivers, the refusals, the cap, the red-nightly reader (also run by hand on
  two real red nightlies). `scripts/run-change-drivers.sh` and `lib/bundle-proof.mjs` have no test of their own; the stale-server refusal was seen once.
- **`.claude/hooks/test-require-deploy-skill.sh`** gained: driver evidence printed by `mark`, `prototype/` refs refused, a quoted ref read.
- **`scripts/check-plan-links.sh`** (CI): every `docs/plans` link opens, and the plan index equals the files.
- `driver-routes.tsv` has a `named` column: drivers that mention a path without opening it.

### 2026-12-17 — no explanatory subtitles (§8.216)

- **`lib/studentCounts.test.ts`**: `inactiveLabel` stands alone, with no leading separator. Red with the separator left in.
- **`accounting/page.test.tsx`** no longer reads the sum line under Revenue (removed); the breakdown lines still carry each amount.

### 2026-12-17 — the four "any time" items

- **`swimsync/no-bare-fetch`** (canaries in `scripts/lib/lint.mjs`): no `fetch(` in an admin `dao/`; call `lib/apiFetch.ts`. Red on the old
  `invoices.api.ts` and `students.api.ts`. No old hits: the last four calls moved to `apiFetch`.
- **`SwimChapterAdmin/lib/apiFetch.test.ts`**: a lost connection while inviting a parent, generating a month or resending an invoice
  email; and a 200 whose body is cut off counts as a lost connection, not a success. Red on the old code.
- **`components/useGuardedLoad.ts`** owns the load counter for nine admin hooks: it runs the newest load with the newest inputs and
  hands it `isStale`. `swimsync/one-load-guard` refuses a hand-rolled counter or an optional `isStale` in the admin, and
  `no-late-answer` checks the load given to the hook.
- **`usePayroll.late`** and a case in **`useSubstitutes`**: a save that finishes after the month or class was changed reloads what is on
  screen now. Both red on the old hooks: payroll showed the old month's payouts under the new month.
- **Open in Maps** (parent, child detail): `lib/maps.test.ts` (an address with `#` and `&`), `ClassAssignmentCard.test.tsx` (each class
  opens its own address, no address means no link, a failure is said), and `verify-student-identity` presses it in a browser.
- **No old hits left for `fixture-write-error` and `no-sleep-after-load`**: 54 engine-test writes now throw on an error, and 77 fixed
  sleeps in 31 drivers became waits for what the next check reads. `gotoAuthed` waits up to 6 s for a bounce to `/login`.

### 2026-12-18 — the overnight loop's fences (§8.222)

All three in CI; every case was red on the code before its fix.
- **`.claude/hooks/test-block-unattended.sh`**: with `SWIMSYNC_UNATTENDED=1` the hook refuses push, `--no-verify`, `core.hooksPath`,
  `mark`, Supabase cloud subcommands (global options and redirects included), prod queries, `vercel`, CI dispatch, the full sweep or an
  empty `--only`, and new packages; commands inside `bash -c`, `eval` and `$(…)` too. Unset, it allows all. It refuses when it cannot run.
- **`scripts/test-check-unattended-scope.sh`**: billing paths and billing-mapped screens, `supabase/`, lockfiles, living docs, fences
  and baselines refused; a NEW `scripts/check-*`, `test-*`, `scripts/lib/` or `tools/eslint/` file allowed; `--staged` with a
  non-ASCII name.
- **`scripts/test-overnight.sh`**: the 07:00 SGT stop, the queue cap, the env check reading the active URL line, and `--morning`
  using main's copy of the scope check, nested branches, and a worktree left with uncommitted work.
- **Live, by hand (not repeatable in CI):** a headless unattended `claude -p` was refused at every fence (WORKFLOW_IMPROVEMENT_PLAN Unit 4).
- **`scripts/test-check-red-proof.sh`** (CI; built by the overnight loop's first night): the `commit-msg` check refuses a commit adding a
  test with no "proven red" in its message; merges pass; it stops (exit 2) when `mktemp` fails. Proven live on a real commit.
- **`tools/eslint/subtitle-literal.test.mjs`** (CI, `node --test`): a plain sentence as the `subtitle` of `PageHeader`, `MetricCard` or
  `Drawer` is refused, a computed value passes, and every admin `.tsx` is scanned with no hit. `lint.mjs` canaries the rule on the
  Parents page, so switching it off breaks lint's self-test.

### 2026-12-17 — the outside review (§8.219)

- **`scripts/test-codex-review.sh`** exercises both reviewer CLIs in CI with test doubles. It checks the protocol and data guards, not review quality. Nested runs and invalid bases return 2. A signed-out CLI returns 3. A clean review must return only `NO FINDINGS` and `REVIEW COMPLETE` on separate lines. Extra prose on a clean reply, a failed command or an incomplete review returns 4. The data check returns 5 for a flagged email or Singapore number in a changed line, path or diff heading without printing it. Tests also check the merge base and 190-word brief limit. Removing individual guards made their tests fail.

### 2026-12-17 — `showNotice` (§8.215)

- **`SwimChapterApp/lib/confirm.test.ts`**: `confirmAction` and `showNotice`, each on web and on a phone. The `Alert.alert` fence rule now
  allows `lib/confirm.ts` alone. `useCoachSettings.test` gains the refused photo permission: message shown, picker shut.

### 2026-12-17 — four small fixes (§8.213)

- **`SwimChapterAdmin/lib/apiFetch.test.ts`**: the real Admins, Coaches and Platform hooks with a `fetch` that throws; the button is
  freed and the message shown. Also a 502 HTML page, which `coaches.api.ts` used to throw on. All 4 red on the old code.
- **`useInvoiceDetail.late`** (a late claim) and **`useGenerateOffers`** (a late price): one new case each, red on the old hook.
- **`scripts/test-watch-deploy.sh`**: 7 cases for a cancelled build, red on the old script: replaced by a newer or an older commit,
  still building, stuck, newer also failed, no newer commit, diverged. An eighth pins that a real failure is still a `FAIL`.

### 2026-12-17 — five small tooling checks (§8.212)

- **`scripts/check-doc-commands.sh`** (CI): every `bash` block in the skills, `CLAUDE.md`, `LOCAL_DEV_GUIDE.md` and three `docs/`
  guides goes through `block-shell-traps.sh` and `block-git-stash.sh`. Red on `/worktree-start` as it was before `a54397a9`.
- **`block-shell-traps.sh`** refuses a tab-IFS `read` into two or more names, or an array: empty columns collapse.
- **`scripts/watch-deploy.sh`** says "cannot say: GitHub API unreachable" after 300 s of silence, and silence no longer uses up
  the wait for Vercel or CI. `scripts/test-watch-deploy.sh` (CI) runs it on a fake `gh` and clock; 5 cases red on the old script.
  Rewritten for the Cloudflare move: it now reads each site's `/build.txt` and downloads its page scripts. CI's `cloudflare-build` job builds the admin site for Cloudflare.
- **`swimsync/no-late-answer`** (`tools/eslint/late-answer.mjs`): a load that re-runs on an input may not set state after a wait
  without asking whether it is stale. Red on `useSale.ts` and `usePurchaseActions.ts` at `bf023d10`. It follows a
  loader or helper into any file of the app through the type checker; `SwimChapterAdmin/lib/lateAnswer.fixture.ts` is its cross-file
  canary. No old hits: 17 hooks were fixed. It covers loads only, not a save started by a press.
- **Late-answer tests**, each red on the old hook: `usePayNow.late`, `useStudentGrades.late`, `useInvoiceDetail.late`,
  `useChildProfile.late`, `useAssessClass.late`, and cases in `useRosterData`, `useAttendanceLoad.errors` and `useClassDrawer`.
- **`scripts/prove.sh`** judges a red proof (`features/testing.md`). It cannot see a pgTAP `throws_ok` code that a later gate also
  raises: pin the message there.

### 2026-12-17 — Wave 14: six lint rules for the tests, three driver repairs (§8.210)

- **`tools/eslint/tests.mjs`** (run by `scripts/check-lint.sh`, canary per rule). Deno tests: `fixture-write-error`, an awaited
  insert/update/delete/upsert whose error nobody reads. Drivers:
  - `no-absence-wait`: a wait whose whole predicate is "it is gone"; a page still loading satisfies that too.
  - `count-on-top`: a raw `.count()` or visible filter on an app page, which counts aria-hidden copies. Admin pages are exempt.
  - `placeholder-in-app`: an exact `[placeholder="…"]` that neither app has.
  - `wait-after-save`: a `goto` after a save press with no wait between, which races the app's own redirect.
  - `no-sleep-after-load`: a sleep of 2 s or more after a load, or after a driver's own helper that ends in a press.
  - Opt out with `// locator-ok: <why>` or `// sleep-ok: <why>`. No old hits: the last 54
    fixture writes and 77 sleeps were cleared later that day (above).
- **`pressByText` / `pressByTextMatch`** wait up to 12 s for the target to be enabled, then throw "disabled — not pressed
  (§7.58)". To press a disabled control on purpose, dispatch it by hand as `verify-parent-claim` does.
- **`verify-join-code`** (9) confirms "Yes, add this child" and reads the saved row; before, it never saved one.
  **`verify-assessment`** (29) scrolls a seven-skill level to its last column at 390px.
- **`verify-admin-table-geometry`** (61) asserts each column: no text spills out of its cell, and none wraps in under 10rem.
  Since 2026-12-23 it waits up to 10 s for a table's rows. A fixed pause once skipped Admins on a slow load, and the check total caught it.

### 2026-12-16 — comment purge Phase 6: two source checks and a hook rule (§8.202)

- **repo-invariants:** `scripts/check-feature-maps.sh` (every `features/` map is indexed and every `INDEX.tsv` glob matches
  a file; red for a dropped map and for a dead glob), `scripts/check-clock-getters.sh` (no local `getHours()`, `getDay()`,
  `getMonth()`… in the apps or edge functions, §7.7 §7.12; red in `timeOfDay.ts` and in `generate-invoices/core.ts`).
- **Hook:** `block-shell-traps.sh` refuses `git config user.*` writes (§7.416); `test-block-shell-traps.sh` is at 67 cases,
  4 of them red without the rule.

### 2026-12-15 — locator rewrite: strict tap, scoped helpers, a checker with no baseline (§8.195)

- **`lib.mjs`:** `tap(locator, label)` presses only when exactly ONE visible, enabled match holds for two polls
  (throws "has N visible matches" / "disabled" / "not stable"); a native control is pressed itself. `onTop(locator)`
  drops aria-hidden copies (Playwright `count()` and `filter({ visible })` do not). `waitForAny` / `waitForNone({ scope })`,
  `rowIn(scope, text)`, `inputHolding(scope, value)` (reads `.value`), `inRowOf(page, name, label)` (a student's
  Present/Absent by name).
- **`drivers/check-lib-press.mjs` (new, runner preflight):** ~30 cases on synthetic pages, each guard proven red by mutation.
- **`check-driver-locators.sh`:** no baseline — any hit fails; `.nth(` with any argument, `pressByText(…, N≠0)`,
  `.all()[i]`, `nth=`, `:nth-*`, `elementHandles`, `evaluateAll(…)[0]`, a `tr` lookup split across lines; exits 2 under
  70 drivers. Gap left: `pressByText` on its first match.
- **Judge a refactored driver by N/M against its pre-refactor M, not its exit code** (`LOCATOR_REWRITE_PLAN.md` ledger).
  Since 2026-12-16 the runner does this: a driver that exits 0 with fewer passed checks than its row in
  `drivers/driver-check-floors.tsv`, or with no total or no row, is a FAIL; more is a ⚠ to raise the floor.
  `drivers/check-driver-floors.sh` (CI) self-tests the reading and requires one row per driver. A driver's own `EXPECTED_CHECKS` must equal its
  floor (2026-12-22). It does not read a sum such as `(EXPECTED_CHECKS) + 1`; that driver still fails when run.

### 2026-12-14 — comment purge Phase 3 complete; billing fixes, driver batch (§8.194)

- **Deno:** `orderingGuard.test.ts` — an advance-cancelled lesson in an earlier unsealed month does not refuse a later
  month (§7.415); `emailRetry.test.ts` — first send, retry and Resend all name the child as the invoice does (§7.155).
- **`supabase/tests/http/script_sql_real.sh` (new, CI `backend-tests`):** pins the stack, runs `lib.mjs`'s clock-state
  SQL (`drivers/clockState.mjs`) and the real `clock-unpin.sh`, asserts unpinned (§7.358). Restores the stack on exit.
- **`drivers/selftest-lib.mjs`** adds: `pressByText` throws on a miss, `{ optional: true }` returns false (§7.365);
  `sidebarLinks` reads every section's tabs, and the Settings side list, skips a link that leaves the app (Help), and throws when a school admin has none (§7.322); `loginExpo` throws when a sign-in lands on `/login` (§7.263, ~40 s).
- **`drivers/check-sidebar-reads.sh` (new, CI):** refuses a raw `aside a` href read — use `sidebarLinks()` (§7.322).
- **`lib.mjs` refuses a hand `node verify-*.mjs`** unless `DRIVER_RUNNER=1` (the runner) or `DRIVER_HAND_RUN=1` (§7.118).
- **`check-click-sleep.sh`** now also covers `tap`, `pressByText`, `pressByTextMatch`, `pressClassButton`; 0 sites left.
  A sleep after a page load or a driver's own press helper is `no-sleep-after-load`'s (2026-12-17 above).
- **`check-fixture-roundtrip.sh`** now FAILS on a fixture that refuses a second load; `fixture-id-collisions.txt` is
  empty (every fixture id is distinct from `supabase/tests`).
- **jest:** `rnWebScreens.drift.test.ts` lost its LocationChips exemption (both fixed, §7.9).

### 2026-12-14 — comment purge Phase 3: F11, tests and guards (§8.193)

- **`scripts/check-pgtap-traps.sh` (new, `repo-invariants`):** over every `supabase/tests` file — `SET LOCAL` before
  any `BEGIN` (§7.16), a postgres temp table read under a role with no GRANT (§7.147), a `tenant_admin` flip with no
  later `SET CONSTRAINTS ALL IMMEDIATE` (§7.294), a literal assertion subject (§7.338), a `*_at >` check with no
  `DISABLE TRIGGER` (§7.220); RATCHETED in `pgtap-trap-baseline.tsv`: message-blind `throws_ok` (§7.112), unscoped
  `count(*)` (§7.272), "unchanged" right after `throws_ok` (§7.403), and `bulk-analyze` (2026-12-23): 1,000 or more rows queried with no
  `ANALYZE`. That one is a heuristic and lets a plain join in `CREATE TABLE AS` through. `recurring_gotchas` #14: a table service_role
  cannot DELETE cascades from tenants or another parent (§7.258).
- **`scripts/check-test-traps.sh` (new):** over every `*.test.ts(x)` in both apps and the Edge Functions — ESLint runs
  nowhere in CI, so lint-shaped rules live here: a `page.tsx`-keyed scan (§7.248), `expect(x?.y).not.toBe` (§7.312),
  a `getAll*` loop with no count (§7.401), `StyleSheet.flatten` / node `toBe` in App tests (§7.285 §7.373), a Deno
  fixture outside `try/finally` (§7.174); ratcheted: `completeMonth()` in a gate test (§7.111), `.parent` walks
  (§7.317), spy clears in `beforeEach` (§7.320).
- **`scripts/check-script-traps.sh` (new):** drivers with no non-zero exit or an empty catch (§7.79), `appLoginDies`
  without `loginVerdictDetail` (§7.262), a check piped to `tail`/`head` (§7.393); ratcheted: exits that pass on zero
  checks (§7.79), unread fixture writes (§7.251), guards with no exit-2 floor (§7.309). Over `RATCHET_BASE..HEAD`: a
  commit adding a test must say how it went red (§7.25), and a `test`/`ci`/`docs` commit may not change shipped code
  (§7.276).
- **`scripts/check-driver-routes.sh` (new):** `drivers/driver-routes.tsv` (route → drivers) must match the drivers
  (§7.236). **`scripts/mutate.sh` (new):** the mutation harness — refuses a dirty file or a live dev port, restores
  from HEAD, Deno with `--no-check`, a load failure is no verdict (§7.311 §7.321 §7.329).
- **Coverage tests:** `tierBoundaries` — every admin `page.tsx` is fenced or named (§7.247; `roles` was not);
  both `sgDisplay` twins — every app source file is under a scanned root (§7.233; `store/`, `constants/` were not)
  and the scanner's own parser is self-tested (§7.230). Hook: `git checkout <rev> -- <path>` refused (§7.311).
- **Fixed false greens:** `class_shadow_coaches` #5, `session_coach_roster` #11, `lesson_packages` #11 (caught 42501
  on their own temp table), `useMarking` "never writes the option onto a holiday row" (§7.312's shape).
- Each proven red against its past mistake or a re-introduction; command and output per row in `GOTCHA_TRIAGE.json`.

### 2026-12-14 — comment purge Phase 3: F12 + F13, UI drivers (§8.192)

- **`drivers/check-driver-locators.sh` (new, CI `repo-invariants`):** 9 rules — `force: true` (§7.58), `.nth(N)`
  (§7.101 §7.381), `.first()`/`.last()` (§7.75 §7.267), a page-wide `select` (§7.244), a page-wide `tr` lookup
  (§7.246), `input[value=` (§7.397), a colour-class locator (§7.375), waiting for a NAMED button to detach (§7.240),
  an admin size pinned in px (§7.193). Since the locator rewrite (2026-12-15) there is no baseline: any hit fails,
  `.nth(` takes any argument, `pressByText(…, N≠0)` and the other positional forms (`.all()[i]`, `nth=`, `:nth-*`,
  `elementHandles`, `evaluateAll(…)[0]`) are refused, and it exits 2 when it scans fewer than 70 drivers.
  `// locator-ok:` is ratcheted at 0 by the comment ratchet, so fix the line.
- **`drivers/selftest-lib.mjs` (new):** `run-all-drivers.sh` runs it before every batch (~4 s) and refuses to start
  when it fails — `fieldSelect`, `pickOption`, `pressByText` on a link (§7.382), `expectDialog`, the sign-in budget.
- **`lib.mjs`:** `fieldSelect(scope, label)` / `pickOption(select, text)` name a dropdown by its label; an undeclared
  dialog, or an `expectDialog` that never fires, fails the driver at exit (§7.279); `loginExpo` signs in again when
  the email changes (§7.107); over 12 sign-ins fails the driver (§7.282).
- **`run-all-drivers.sh`:** compiles admin and Expo `/login` first (§7.108); refuses a local start on battery
  (`ALLOW_BATTERY=1`, §7.370) or after 23:44 SGT on the real clock (`ALLOW_MIDNIGHT=1` or `--now`, §7.374), and flags
  a run that crossed SGT midnight in `summary.md`.
- **Fixture checks:** `check-teardowns.sh` refuses a lone teardown (§7.102); `check-fixture-ids.sh` refuses a fixture
  id or join code a `supabase/tests` file also uses, (0 known since §8.194), and a short
  `LIKE '<hex>%'` (§7.280); `check-driver-dates.sh` refuses a typed month name and a typed computed month (§7.225
  §7.234); `check-fixture-roundtrip.sh` loads each fixture twice and fails if the second load adds rows (§7.53) or
  is refused (since §8.194).
- **Hook:** `block-shell-traps.sh` refuses `mv`/`rm` under an app while a driver batch runs (§7.261). Its test filters `pgrep`
  to the stand-in batch it starts, so a real batch beside it changes nothing (§8.227).
- **Driver:** `verify-platform-admin-scope` compares the menu and its tabs to `adminNav.ts`'s tenant rows as a set, not 26.
- Each proven red against its past mistake or a re-introduction; command and output per row in `GOTCHA_TRIAGE.json`.

### 2026-12-14 — comment purge Phase 3: F09 + F14 (§8.191)

- **pgTAP:** `billable_statuses` (new — every SQL billable list is `'present','trial_paid'`; coach pay may add
  `trial_free`, §7.5); `class_shadow_coaches` CASE 13 was a FALSE GREEN (its coach had a paid payout) — now a
  payout-less Coach P with a precondition and `throws_like` (§7.144).
- **Deno:** `email.test.ts` — a `Record<EarlyReturnStatus, …>` retry table, so a new status without a decision is a
  compile error (§7.266).
- **jest (app):** `lib/rnWebScreens.drift.test.ts` — source scans for horizontal ScrollViews (§7.9), role routing only
  in `lib/landing.ts` (§7.19), mount-only effects beside `useLocalSearchParams` (§7.64), the Classes `tabPress`
  unwind (§7.80), the own-screen web load (§7.254), auth-screen self-replace (§7.274), RootLayout's first frame
  (§7.366), a driver-pressed role=button never `disabled` (§7.367), public-page links (§7.383);
  `useScheduleSections.test.ts` (one section per lesson, §7.96).
- **vitest (admin):** `weekdayOrder` (§7.380), `libImports` (§7.250), `billableStatuses` (all three code trees, §7.5),
  `tailwind` (content globs + CSS comments, both apps, §7.191 §7.181), `adminMarkup` (radio names, `sr-only` headers,
  self-sorting tables below a loading switch, §7.291 §7.399 §7.249; it follows both sort hooks, but only knows a flag with "loading" in its name), `setStateUpdaters` (both apps, §7.331) drift
  tests; `RequiresTenant.test.tsx` (first render test of the entry gate, §7.91); `useSubstitutes.test.ts` (a stale
  reload never repaints, §7.133); `classColours.test.ts` frozen key list (§7.364);
  `RolesSection.test.tsx` (a role list keeps its sort after a save, and editing stays locked until the new roles arrive).
- Each proven red against its past mistake, most against the real pre-fix file; command and output per row in
  `GOTCHA_TRIAGE.json`.

### 2026-12-14 — comment purge Phase 3 apps: F06 + F07 (§8.190)

- **pgTAP:** `function_bodies_resolve` (new) — `plpgsql_check` over every public plpgsql function (once per trigger,
  with its table and transition tables; flagged only if every context errors) and every SQL-language body re-created
  from its own `pg_get_functiondef` inside the rolled-back transaction; a dropped column, table or callee goes red
  (§7.21 §7.145 §7.211; also the `/deploy` rollback rehearsal, §7.335). `recurring_gotchas` +2: one `pg_proc` row per
  public name (allowlist `session_pay_amount`, §7.124 §7.189) and every `tenants` column mapped in
  `guard_tenant_columns` (§7.386). `locations` +1: a coach's class embeds its location (§7.212).
- **HTTP (CI):** `supabase/tests/http/or_value_probe.sh` — `orIlike`'s real output keeps `% _ * \` literal against
  PostgREST, with a non-vacuous control (§7.217).
- **Deno:** `speed.test.ts` +1 — `readAllIn` over 350 ids is not a 414 (local refuses 300; §7.391).
- **vitest (admin):** `lib/embedFilter.drift.test.ts` (every dotted-path filter inner-joins each embed, §7.216),
  `lib/rpcDiscardedError.drift.test.ts` (a data-only `.rpc(` destructure compares `!== true`, all three code trees,
  §7.172), `dashboard/dao/dashboard.repo.test.ts` (every dashboard figure is a server count, §7.70), `classes/domain/useRoster.test.tsx`
  (a failed roster read says so, §7.52).
- **repo-invariants:** `drivers/check-fixture-limit.sh` (fixture `LIMIT 1` needs `ORDER BY`, §7.73),
  `scripts/check-migration-drop-column.sh` (a migration newer than `20261213000500` writes `DROP COLUMN IF EXISTS`,
  §7.185). **tsc (app):** `assignment_status` is `Enums<"assignment_status">` in both feature types (§7.29).
- Each proven red against its past mistake; command and output per row in `GOTCHA_TRIAGE.json`.

### 2026-12-13 — comment purge Phase 3: catalog checks, hooks and tooling traps (§8.189)

- **pgTAP:** `insert_select_visibility` (new — INSERT … RETURNING as each writing role, §7.1). Catalog sweeps added to
  `table_grants` (default ACLs incl. PUBLIC and global), `recurring_gotchas` (RLS on, inline RLS reads, invoker
  triggers, DEFINER tenant authorisation, NULL-gate, family-status triggers), `tenant_suspension` (parent-arm census),
  `audit_log_tenant`, `lesson_packages`; role cases in `stranger_isolation`, `roles_money`, `roles_admins`,
  `multi_class`, `package_offers`. Each proven red against its past mistake (`GOTCHA_TRIAGE.json`).
- **HTTP (CI):** `supabase/tests/http/app_rpc_grants.sh` — every RPC either app calls is EXECUTE-able by `authenticated`.
- **repo-invariants:** `scripts/check-migration-drop-fn.sh` (§7.150), `scripts/check-tooling-traps.sh` (seven rules),
  `bash .claude/hooks/test-block-shell-traps.sh` (36 cases).
- **jest:** `features/public-invoice/dao/publicFetch.headers.test.ts` — the public pages send only `content-type`.

### 2026-11-19 — a referred family cannot be brought in; Void referral (CARRIED_OVER_REFERRAL_BLOCK_PLAN)

- **Deno** `public-package/core.test.ts` +1 (2026-11-18 late, §8.173): a carried package's `start_date` and
  `valid_until_preview` count from `carried_over_start`; red before the fix. Suite 342/342 ×2.

- **pgTAP** new `carried_over_referral_block.test.sql` (36): the bring-in refusal and that it is the LAST check
  (expired / lessons / which-child answer first); converted / void / referrer-only families allowed; `void_referral`
  authorization (parent, coach, packages:view staff, other business, anon), pending-only, voids the referral + its
  unused referee_first reward together, price restore on an unpaid offer, refusal on a paid-claimed one, an
  already-void reward skipped, referrer + manual rewards untouched, the audit row's tenant, no conversion afterwards.
  Red on the pre-migration schema; mutations M1–M5 each red. `carried_over_packages.test.sql` 20–23 rewritten
  (Fay: converted referral + manual reward; still 52; its M5 re-proven red).
- **vitest** `referralRows.test.ts` (+1 `canVoidReferral`), new `ui/ReferralsSection.test.tsx` (3),
  new `domain/useReferrals.voidReferral.test.ts` (3); five mutations each red.
- **Driver** `verify-carried-over-package` +9 (20): a referred family refused inline → Void referral on `/referrals`
  (prompt dismissed = nothing; accepted = referral + discount void) → bring-in succeeds. Fixture adds COP Referred +
  a pending referral. `verify-referrals` (13) and `verify-money-admin` (44) re-run green.

### 2026-11-18 (later) — grep -q guard, spacing test, engine facades, calendar fill (§8.172)

- **CI `repo-invariants`** runs `scripts/check-grep-q-pipefail.sh` (§7.339 promoted): every tracked `*.sh` setting
  pipefail; self-tests its matcher each run; `# grep-q-ok: <why>` opts a line out. Red on the two live instances.
- **Deno** `test/speed.test.ts` spacing test asserts the gate's SCHEDULE (send i ≥ t0 + (i−1)×spacing, 4 sends),
  not the gap between fetch starts — red 3/3 with the gate disabled. `tierBoundaries.test.ts` fence 4 no longer
  allows `./email.ts` (red on a re-added facade import). Suite 341/341 ×2. Bench IDENTICAL vs `7f3295d` at 4×2, 12×5.
- **Driver** `verify-admin-calendar` +1 (22): the 1440px week fill.

### 2026-12-20 — one row height and one text size (§8.229)

- **`components/tableCells.drift.test.ts`** scans every admin file with a table cell. It refuses small or mono text, a second line, muted cell
  text and a `<table>` that sets a small size, and asserts `Td`'s row height. `RoleGrid` is the one named exception.
- **vitest (admin):** `ui/CellDetails.test.tsx`; `HistoryTable.test.tsx` (an entry with no field changes names its action); `HeldTable` and
  `PendingPanel` (a name holding a comma is one child; a one-child package says so).
- **Drivers:** `drivers/cell-details.mjs` `cellDetails(row)` opens each info button and "+N more" and returns the text. `verify-admin-table-geometry` expects six
  columns; `verify-locations` reads the address from its own cell.

### 2026-12-19 — the title bar, list counts and the to-do dashboard (§8.228)

- **vitest (admin):** `components/PageHeader.test.tsx` (no button or link inside the bar), `ListCount`, `usePageCount` (a failed load is never 0),
  `students/ui/StudentCount`, `invoices/ui/OutstandingCards` (an unknown amount reads "—"), `invoiceRows` `coversSearch`. Dashboard: `todos` (a
  failed check is named; a role sees only its areas), `todayLessons`, `billingAlert`, `useFreshness`. `business/domain/useBusiness` (a slow
  rename does not bring back the replaced code).
- **Drivers:** `verify-join-code` reads the business name on `/business`; `verify-invoice-overdue` reads the dashboard's `todo-overdue`;
  `verify-smoke-admin` floor 66. No driver presses Rename or *Generate a new code* (`batch-e-handchecks.mjs` did, on the old dashboard).

### 2026-11-18 — admin row menus, due-date trail, modal X (§8.171)

- **vitest** new `components/Modal.test.tsx` (the X is named "Dismiss", one "close" match) and
  `platform/ui/TenantsTable.test.tsx` (4: menu items act on THAT row, Unsuspend, Resend / Set owner inline); the
  `InvoiceTable`, `HeldTable`, `PendingPanel` tests open the row menu, and every "busy locks" test asserts its count
  (§7.401). `packageRows` gains `lessonsLeft` (cents; red on plain float division). Admin vitest 1374.
- **Drivers** press menu items through `lib.mjs` `rowAction` / count with `rowActionCount`: `verify-levels`,
  `-payment-collection`, `-packages-admin`, `-single-child-packages`, `-carried-over-package`,
  `-tenant-suspension`, `-platform-controls`. Register's phone field is found by the substring `"9123 4567"`
  (`-app-home-writes`, `-join-code`, `-parent-address`, `-tenant-branding`).

### 2026-12-24 — the new apps, parents' messages, and tests that could not fail (§8.254)

- **`verify-today-marks`** (own fixture, `9a000000-`): the coach marks four lessons on Today. All present, the trial question, *Same for my later lessons*, an admin's
  mark that must survive, and a parent's message that arrives after the lesson was opened. Every check reads the stored rows.
- **`verify-notices-payments`** (own fixture, `b5010000-`): the admin's *Parent informed* label, the filled-in Absent, *Not received* on an invoice and a package, and packages on Home.
- **pgTAP:** absence notices, *Not received*, the package claim and the contact number. `multi_class` and `wrong_person_refused` now expect a class's own coach to be
  **refused** when removing a child or setting one inactive.
- **App:** `features/family/ParentScreens.test.tsx` renders the parent screens whole, with the dao mocked. `MarkAttendanceScreen.test.tsx` covers the message check before a save.
- **Deno:** `supabase/functions/entryPoints.test.ts` covers who the five functions answer and refuse. `test/fakeDb.ts` runs the engine's real queries without a database. The clean-up now deletes
  closed months of the test's own school only.
- **Drivers:** 19 admin checks that passed on a wrong screen now fail on one. `verify-tenant-suspension` reads each child's own card: Home shows short names, so its
  "the child is gone" check could not fail.

### 2026-12-24 — coach updates and timelines (Wave 18, §8.256)

- **`verify-progress-flow`** (own fixture, `a7f10000-`): the whole path in three browsers. A coach writes, an admin rewords and shares, the parent reads it, then it is edited and taken back. It reads
  every database answer the parent's page got: the coach's own words must be in none of them. A coach who is also an admin shares straight away.
- **`verify-progress-coach`** (`17000000-`), **`-admin`** (`e6a10000-`), **`-parent`** (`ae500000-`): one app each. The coach's loses a save's answer after the server has stored it, and must end with one update. The parent's
  family owes S$160.00, which must still show when progress fails or never answers.
- **`progress_updates.test.sql`** (pgTAP) and **`supabase/tests/http/progress_privacy.sh`** (over HTTP, in CI): who may read, write and share, due dates, merges and school moves.
- **Unit:** `features/family/ParentProgress.test.tsx` puts five kinds of failure behind the money pages.

### 2026-12-25 — coach pay, family billing and prices (batches 3 to 5)

- **Coach pay (pgTAP):** `coach_pay_start_dates` (length, rain, late marks, *Mark paid*, a late lesson that changes coach), `shadow_and_disabled_coaches`,
  `disabled_coach_everywhere`, `paid_lesson_stays`, `stale_screens`.
- **Family billing (pgTAP):** `holiday_restore`, `holiday_restore_pays`, `substitute_history`, `marked_guests`, `attendance_screen_saw`. **Deno:** `unclaimed.test.ts` (settled lessons, a
  child who changed school), `seal.test.ts` (*mark saved mid-run*), `rates.test.ts` (over 1,000 prices).
- **Who sees what (pgTAP):** `class_price_access` (who may read or write a class price, and in Change history), `family_reads` (the parent's own prices and the name of the coach who taught), `history_table`, `class_table`. `historyLabels.drift.test.ts` keeps the words
  Change history searches equal to the words it shows.
- **Two sessions at once** were run by hand for the locks: disable against Generate, *Mark paid* against a payroll run, Restore against voiding a credit note, cancel against a mark.

### 2026-12-25 — phone tests

- **`scripts/phone-tests.sh android|ios`** (Maestro flows in `SwimChapterApp/.maestro/`, own school `a10e0000-`): the first tests of the app outside a browser. `add-child` picks 14 March
  in the phone's own picker and reads the birthday back from the database, in any `--zone` (the script stops if the phone does not take the zone). `pay` scans the QR on the screen and the one saved to Photos. Commands: `LOCAL_DEV_GUIDE.md`.
- **`coach-mark` and `coach-week`** (2026-12-25): a coach marks yesterday's lesson and the script reads the marks back from the database. Cancel on *Change marks already made?* and on *Sign out* changes nothing, and
  the other button does it. After the app is closed and opened again, a signed-in coach is still signed in (`coach-mark`) and a signed-out one still signed out (`coach-week`). Today and Week show the lesson on Singapore's date with the phone on another day (`--zone another-day`). Each was seen to fail with the code behind it broken.
- **Not covered on a phone:** a lesson the coach opens from Classes, writing progress updates, and "I've paid". Only `Screen.test.tsx` and `Sheet.test.tsx` hold the space around the clock and the bottom buttons. A real store build is not covered either: Expo Go asks for photo access under its own name.
- **Unit:** `PhonePay.test.tsx` and `DateField.test.tsx` run as iPhone, Android and web. `lib/qrPicture.test.ts` unpacks the drawn QR and compares every square with the QR library's.

### 2026-12-25 — missed lessons, referral discounts and the coach question (§8.259)

- **pgTAP:** `absence_charging` (who is charged, and by what), `referral_invoices`, `coach_question`. Each switches its setting on for its own school. So do `package_no_expiry`, `package_no_expiry_readers` and `tenant_suspension`. The rest run with them off.
- **Over HTTP, in CI:** `missed_lesson_race`, `referral_reward_race` and `presence_payroll_race` run two sessions at once. `missed_lesson_billing` takes a charged miss from the mark to the invoice and back as credit.
- **Browser:** `verify-coach-question` (own fixture, `9b000000-`): a coach answers Yes to one lesson and No to another on Today, then the admin's pay counts only the Yes and can be marked paid. It moves `coach_question_from`
  while it runs and puts it back.
- **Browser:** `verify-package-no-expiry` covers packages with no end date. No driver opens Settings → Missed lessons.
- [Lesson order](plans/LESSON_ORDER_PLAN.md) has two sets of 60 repeatable database histories in `absence_charging`.
  The first compares 12 marks and two corrections with marking the final answers in order. The second checks
  forecasts, changes to earlier answers, package totals and closed months. Each of eight promises must be exercised at least 20 times.

### Three months of family billing

Run `BILLING_TEST_MODE=legacy supabase/tests/http/missed_lesson_billing.sh` on the ordinary local stack.
The mode checks which billing model is active. It never changes the model. With the variable unset,
the calendars use the database setting and print it. The script keeps the five billing tests and runs
the [six family calendars](../supabase/tests/http/family_billing.ts) twice, with 102 lessons per pass.

CI repeats this with `BILLING_TEST_MODE=reviewed` on its disposable runner. Only there, after the
legacy checks, it inserts the release row. The job stops the stack afterwards. For an isolated
rehearsal, start from fresh migrations and synthetic data and discard the test stack afterwards.
Never insert that row on a shared development stack or remove it to undo financial writes. The
database tests assume an empty release table and exercise the switch inside their own transactions.
These runs start with new families. The switch alone leaves earlier allocations in place.
For an authorised changeover, block competing writes, inspect both result sets of the
[impact report](plans/billing-simplification/open-lesson-impact.sql) and stop on any unresolved row.

For live checks use the [restricted operator reports](plans/BILLING_SIMPLIFICATION_PLAN.md#required-release-sequence).
The closure report distinguishes classes with identical attendance but different cancellation scope.
The billing report compares gross lesson charges and funding. Check net family invoices separately.

The engine suite uses finished calendar months so both the engine and database can verify the dates.
Set `BILLING_TEST_MODE` explicitly to the same value for `supabase/functions/generate-invoices/test.sh`
as for the calendars. The engine test expects legacy behaviour when unset and does not check the switch first.
CI runs the engine twice before activation and twice after it on its disposable stack.

The switch covers all schools. A stop in any school means defer the entire changeover and keep
billing under the current rules. An owner should check the original invoice, attendance, waiver
history and credit notes against the family's account. Use existing financial correction procedures
only for a confirmed mistake. Never change attendance to clear a warning. The new family review
screen is unavailable before activation. If the evidence conflicts or a correct history still
triggers `BW001` for an invoice or `BW002` for a protected package deduction, leave it in place. A reviewed, case-specific migration and a new rehearsal
on a copy are required before another attempt. There is no operator override.

In one transaction enable the release and run `private.redistribute_open_lessons` for each school
with every affected student. Reconcile actual results against the approved preview before committing.
After new financial writes, use the approved recovery procedure instead of clearing the switch.

1. Seed 27 keeps the original September to November 2026 pilot calendars.
2. A fresh seed varies the dates and event counts within each family’s monthly schedule. Copy the printed command,
   for example `BILLING_TEST_MODE=legacy FAMILY_SEED=158293585 supabase/tests/http/missed_lesson_billing.sh`, to repeat the variable pass alongside seed 27 on the same model.
   A seed identifies the calendar at that revision. The old `--pilot` flag also runs both passes.

Each pass covers monthly billing, dated and open packages, siblings sharing, one child taking two classes and
a mid-month join at a school with missed lesson charges off. Charges are S$25 per package lesson or S$30 per monthly lesson.
Before each absence the parent asks what it would cost. The test checks the forecast including timely notice against
the initial decision, then checks draws, returns, invoices, credits and monthly totals. It gives the invoice engine the
start of the next month. Each lesson uses a transaction-local Singapore clock.

Both passes require at least four timely notices, six misses without notice, three rain cancellations, four waivers,
three attendance corrections, a waiver and a correction after invoicing, a waiver followed by correction, an extension
and a renewal. Counts can overlap. Each calendar reserves events before shuffling. Optional changes preserve enough
lessons to reach renewal. The frequencies are coverage choices, not estimates from customer data.

Limit new scenarios to two unusual changes affecting one decision. Separate events in different weeks are fine.
See the [review of existing scenarios](plans/MISSED_LESSON_TEST_PLAN.md) for exceptions and
[historical comparisons](plans/LESSON_ORDER_PLAN.md#how-to-run-the-comparison) for archived replay and benchmarks.

### Customer guides and release notes

Run `npm --prefix SwimChapterDocs test`, `npm --prefix SwimChapterDocs run check` and
`npm --prefix SwimChapterDocs run build`. The tests check section menus, newest dates first,
duplicate entries and same-role guide targets. The Markdown checker validates bold
labels and internal links. [Check the built pages and search](../SwimChapterDocs/WRITING.md#whats-new)
for each audience. A label can match another screen.

`bash scripts/test-agent-setup.sh` also tests the [review checkpoint](../.claude/skills/update-guides/SKILL.md)
against missing private drafts, changed release identities and an empty history.

### Billing freeze coverage

`bash scripts/test-check-billing-freeze.sh` runs the real checker in a temporary Git repository.
It sets the freeze date there and changes one path at a time. A refusal must name the protected
path and exit 1. An unavailable comparison or invalid pattern must exit 2. The tests include a
rename out of scope, a tab in a filename and an earlier billing change followed by a docs commit.
Docs alone and similar unrelated names must pass. The original guard failed 81 of 106 cases.

The same command uses the YAML reader installed by `npm ci --prefix tools/eslint`.
It reads the checkout and freeze steps from `ci.yml` and tests their push and pull request
inputs in the temporary repository. Each event must reject a missing base even with a valid
`origin/main`, catch a protected change before a docs edit and allow the docs edit alone.
The test accepts only the direct checker command. Restoring the old `HEAD~1` fallback fails it.

The [path list](../scripts/lib/billing-paths.txt) also controls unattended changes and which
candidates need strict verification. Run `bash scripts/test-check-unattended-scope.sh` and
`node scripts/test-wave.mjs` after editing it. Today and Week can save attendance and require
strict verification. Keep [S1’s manual comparison](plans/COMMENT_PURGE_PLAN.md) for indirect effects.


### Release billing comparison

Run `scripts/compare-billing.sh` on a clean, published release branch after fetching origin.
The command dispatches `compare-billing.yml` on that branch, waits, downloads the four
synthetic snapshots and recomputes the differences locally. It does not push code. For a
run already started on that commit use `scripts/compare-billing.sh --run <run-id>`.
A reviewed push to a dedicated `billing-check/` branch also runs the workflow.
The test branch is public. Obtain permission before publishing it.

Four disposable GitHub-hosted runners each start a new Supabase stack. Both the verified
remote `swimsync-live` commit and the release candidate run with reviewed billing off and
on separately. They share the candidate's synthetic school generator. Each runs its own
migrations and invoice engine. No school, payment service or email provider is contacted.

The sample bills September and October 2026. It includes carried credit, prior debt,
a package, a rate change, rain, paid and free trials and a make-up. The comparison
counts duplicate rows and ignores ordering and generated IDs. It checks individual
invoices, items, credit notes and applications, balances, packages and draws before
and after three payments and three corrections, plus month closure, payments, coach
pay and Accounting. Both sides must finish on one Singapore date with matching marks.
The report checks each credit note’s owner and school against its invoice. It also compares
the October bills and line items returned by the engine. A missing or duplicate invoice in the
response blocks release. The tests catch offsetting family changes even if the total stays equal.

Each mode is compared against itself across revisions. A match cannot clear a mode switch
or detect a mistake shared by both revisions. Test UI changes, backfills, new financial fields,
referral discounts and missed-lesson charges separately. Keep the migration rehearsal.

| Command result | Release decision |
|---|---|
| 0 | Continue with the remaining checks. |
| 1 | Show the complete differences. Stop on unexpected changes. Only after explicit user approval of all intended changes run `scripts/compare-billing.sh --approve <digest>`. |
| 2 | Incomplete or stale. Fix and rerun. No approval can turn missing evidence into a pass. |

Approval records a user decision in the current checkout. It cannot authorise a release.
The comparison job remains red for differences. The deploy hook rechecks the report
against the same GitHub run, attempt, main, live tag and candidate before unlocking
a billing release. Evidence must be less than 24 hours old then and at each production command,
and must be the comparison the mark verified. The hook detects listed paths and common indirect
changes. Review the entire release for other billing effects and mark those with `--billing`. See [deploy](../.claude/skills/deploy/SKILL.md).
Run the local evidence and difference tests with `python3 -B -m unittest discover -s scripts/billing`.
