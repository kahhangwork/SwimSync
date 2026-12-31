# docs/plans — index

**A finished plan moves to `archive/`** (user, 2026-12-18; until then plans never moved). It stays here while a step is open, or while a live rule,
script or the next billing run cites it. Its row moves with it, in the same commit.

**A path that no longer resolves here is in `archive/` under the same name.** 38 applied migrations cite plans and can never be edited, so that is
the rule instead of a fix. `scripts/check-plan-links.sh` (CI) refuses any other link that names no file.

**`archive/` is history, not reading.** Open a file there when a pointer leads to it.

**The rule:** a new plan gets a row here **the day it is written** (status `NOT STARTED`). A plan's own header line has often drifted;
this table, checked against `docs/SESSIONS.md`, is the fact.

**Naming:** `WAVE_1_PLAN.md` / `WAVE_2_PLAN.md` are the *August 2026* waves (done). The 2026-09-27 build order's
"Wave 1 / Wave 2" are different — their files are named for the feature (`ROLES_…`, `CRASH_SAFE_…`, `WAVE_2_PACKAGES_BRIEF`).

**Old plans name `docs/GOTCHAS.md`.** It was retired on 2026-12-16 and they are left as written: look the number up in
`docs/GOTCHA_INDEX.md`.

Statuses: `NOT STARTED` · `IN PROGRESS` · `DONE` · `DONE (partly superseded)` · `SUPERSEDED` · `REFERENCE`.

## Parallel planning results

Both rounds are dated 31 December 2026. On the owner’s Mac, use the private SwimChapter
index to find the dated folders. The report letters restart in each round.

### Round 2 · Product readiness

Open `2026-12-31-product-readiness/README.md` for the review guide, two interactive offline
previews, fictional CSV and four reports. **The owner settled all five choices on 31 December.**
`Decisions.md` in that folder records them and wins where a report differs. Don't ask them again.
Only the previews were exercised. No application, store, school or billing change was authorised.

| Private report | Resume here |
|---|---|
| A · Deletion, retention and admin sign-in | [Account deletion](STORE_BUILD_PLAN.md) and [two-step sign-in](../../BACKLOG.md#two-step-sign-in-for-school-admins--m-2026-12-25-privacy-check). Lost-device handling is decided and stays private. |
| B · Stores and first school | [Store readiness](STORE_BUILD_PLAN.md#readiness-review) and [school rehearsal](../../BACKLOG.md#rehearse-the-first-external-school-onboarding--s-2026-12-31). |
| C · Eight billing cases and Phase 7 | [Case list](../../BACKLOG.md#rare-billing-cases-left-after-batches-3-to-5--m-2026-12-25) and [activation checks](BILLING_SIMPLIFICATION_PLAN.md#required-release-sequence). |
| D · Expired packages, family balances and CSV | [Make-up booking](ADMIN_WAVES_16_19_PLAN.md#b3--post-expiry-make-up) and [export](ADMIN_WAVES_16_19_PLAN.md#e--wave-19). |

### Round 1 · Six owner decisions

For the first review, open `2026-12-31-parallel-planning/README.md` in the
owner’s private SwimChapter folder on the Mac. It indexes the six decisions and the reports
below. Read the relevant report before reopening a question. Keep private material outside Git.
If unavailable, request just the missing notes. Implementation and releases need separate approval.

| Private report | Shared instructions and outstanding work |
|---|---|
| A · Hosting and billing | [December delivery](../../INVOICE_RUNBOOK.md#december-2026-delivery) and [staff access recovery](../../BACKLOG.md#finish-interrupted-school-suspensions-and-reactivations--m-2026-12-31-hosting-rehearsal). Confirm host eligibility and fallback. |
| B · Rename and offline previews | [Rename §§2–5](SWIMCHAPTER_RENAME_PLAN.md) and [approved artwork](assets/swimchapter-b2/README.md). Prove recovery before link replacement. |
| C · Engineering | [Browser audit](TEST_AUDIT_ENGINE_BROWSER.md) and [release checks](../../BACKLOG.md#foundations-and-engineering-debt). Static findings need targeted verification. |
| D · Privacy, recovery and sign-in | [Store plan](STORE_BUILD_PLAN.md) and [platform backlog](../../BACKLOG.md#platform-and-reach). Verify retention and account recovery before rollout. |

## Open, or still cited by a live rule

| Plan | Status | What it is |
|---|---|---|
| SWIMCHAPTER_RENAME_PLAN.md | NOT STARTED | [SwimChapter rename](SWIMCHAPTER_RENAME_PLAN.md) · B2 “Current” chosen in §2. Follow the [execution order](../../HANDOVER.md#pending-execution) after billing clearance and infrastructure checks. Replace public payment links at launch |
| STORE_BUILD_PLAN.md | IN PROGRESS — only steps 5, 6 and 7 are approved (user, 2026-12-25), without a release | [App stores](STORE_BUILD_PLAN.md) · put the parent and coach app on the App Store and Google Play as SwimChapter |
| PARALLEL_BUILD_PLAN.md | REFERENCE | Wave 15.1 · [Shared agent workflow](../../.claude/skills/parallel-build/SKILL.md) and verification gates |
| ADMIN_WAVES_16_19_PLAN.md | IN PROGRESS | [Parallel execution guide](ADMIN_WAVES_16_19_PLAN.md) for admin tables, absence charges, student progress and reporting |
| ADMIN_REDESIGN_PLAN.md | IN PROGRESS — approved 2026-12-22; 3 pull requests, one full GitHub run each. PR 1 (releases 1 and 2) live 2026-12-22 as v1.2.5, PR 2 (releases 3a and 3b) as v1.2.6, PR 3 (release 4) 2026-12-23 as v1.2.8. Release 5 live 2026-12-23 as v1.2.10. Open until December is billed | [Admin redesign](ADMIN_REDESIGN_PLAN.md) · 27 menu links to 8 sections, one Settings area, new look. 6 releases, by 2026-12-30 where they touch billing pages |
| TEST_AUDIT_ADMIN.md | IN PROGRESS — most fixes merged 2026-12-23. Left: unused billing code, after December is billed | [Admin test audit](TEST_AUDIT_ADMIN.md) · which of the 3,321 admin tests can't fail, repeat another or cover unused code |
| TEST_AUDIT_APP.md | DONE 2026-12-23; kept here while BACKLOG cites it | [App test audit](TEST_AUDIT_APP.md) · the same for the 1,047 app tests |
| TEST_AUDIT_DATABASE.md | IN PROGRESS — approved fixes live 2026-12-23. Left: section 4, not approved | [Database test audit](TEST_AUDIT_DATABASE.md) · which of the 3,543 pgTAP tests can't fail or repeat another, and which permission rules nothing tests |
| TEST_AUDIT_ENGINE_BROWSER.md | DONE — reported 2026-12-23; most fixes merged 2026-12-24, the rest are in BACKLOG | [Engine and browser test audit](TEST_AUDIT_ENGINE_BROWSER.md) · which breaks the 389 billing and email tests and the 82 browser drivers miss |
| WAVE17_B1_PACKAGE_EXPIRY_PLAN.md | DONE 2026-12-22 (v1.2.2 to v1.2.4), nightly green; kept here while the B2 plan cites it | [Wave 17 B1](WAVE17_B1_PACKAGE_EXPIRY_PLAN.md) · Extend fixes, then packages with no end date, switched off until B2 |
| WAVE17_B2_ABSENCE_CHARGES_PLAN.md | IN PROGRESS — live 2026-12-25 (v1.4.6, v1.4.7), switched off for every school. Left: which lesson pays for a miss, and the coach question's start date | [Wave 17 B2](WAVE17_B2_ABSENCE_CHARGES_PLAN.md) · absence notice, charging for missed lessons, and selling packages with no end date. 4 releases |
| MISSED_LESSON_TEST_PLAN.md | REFERENCE | [Family simulations and coverage decisions](MISSED_LESSON_TEST_PLAN.md) · cited by the billing test guide |
| BILLING_SIMPLIFICATION_PLAN.md | IN PROGRESS | [Simplifying lesson billing and package allocation](BILLING_SIMPLIFICATION_PLAN.md) · v1.5.3 deployed, Phase 7 reconciliation and activation pending |
| LESSON_ORDER_PLAN.md | DONE — live as v1.5.1, 2026-12-26 | [Which lesson pays for a missed lesson](LESSON_ORDER_PLAN.md) · the family's lessons are paid for in date order, whatever order they are marked in |
| REFERRAL_INVOICE_DISCOUNT_PLAN.md | IN PROGRESS — live 2026-12-25 (v1.4.6), switched off for every school. Left: the checks before a school switches it on | [Referral discount on invoices](REFERRAL_INVOICE_DISCOUNT_PLAN.md) · a friend's or referrer's discount on a monthly invoice, with its own amount |
| COMMENT_PURGE_PLAN.md | IN PROGRESS — all phases on `main`, Phase 6 closed 2026-12-16 (nightly `49731703311` green); open until the checks before billing and the December run | Remove ~99% of prose comments and retire the gotcha list by turning each gotcha into a check (Lauren Tan's /correct ladder); billing freeze 2027-01-01 |
| EDGE_FUNCTIONS_REFACTOR_PLAN.md | DONE — kept here: the December run uses its O2/O4 lines | Tiered Edge Functions (engine v41 on) |
| FENCE_TRIAGE.md | REFERENCE — with `FENCE_RULINGS.tsv`, read by `scripts/lib/fences.mjs` | The comment purge's fence ledger |
| GOTCHA_TRIAGE.md | REFERENCE — its `.json` is read by `scripts/lib/fences.mjs`; `features/pgtap.md` runs `comment-purge-phase4/` | The comment purge's gotcha ledger |
| PIN_DRIVER_CLOCK_PLAN.md | DONE except step 5 — engine v35 on prod (deploy #81), proof = the next real Generate (§8.144) | Pin the clock for UI drivers — `run-all-drivers.sh --now`: browser + PostgREST (local-only lock-2 row) + engine reads `app_now()`; full driver sweep |
| ROLES_ENFORCEMENT_MAP.md | CURRENT | Step 0 of the roles plan — every admin-gated policy/function/route → area + level |
| UI_RESTYLE_PLAN.md | DONE 2026-10-14 — retained as the DESIGN.md reference. The current UAT policy supersedes its release rules | Every surface to `DESIGN.md` |
| WAVE11_CLOSED_SPAN_PROJECTION_PLAN.md | DONE — kept here: the December run uses its prod queries 0.2 / 0.3 | Closed enrolment spans in the engine's weekday projection (§8.183) |
| WORKFLOW_IMPROVEMENT_PLAN.md | IN PROGRESS — all units built; Unit 2 closed, Unit 4 closed not proven, Unit 3 not yet used on a real question | Outside review, conditional browser checks and post-deploy regression, prototypes, overnight loop, this prune |

## Archived — all finished

_The first 2026-09-27 audit checked these against SESSIONS / BACKLOG / git / migrations; later rows were filed as each one shipped._

| Plan | Status | Shipped |
|---|---|---|
| BATCHES_1_5_PLAN.md | DONE 2026-12-25 | [Backlog batches 1 to 5](archive/BATCHES_1_5_PLAN.md) · small screen fixes, stronger tests, coach pay, family billing and who can see prices · v1.4.2 to v1.4.4 · §8.259 |
| WAVE18_PROGRESS_PLAN.md | DONE 2026-12-24 | [Wave 18](archive/WAVE18_PROGRESS_PLAN.md) · dated grades and levels, coach updates an admin reviews, one timeline for parents · v1.3.2, v1.4.0 · §8.256 |
| APP_REDESIGN_BUILD_PLAN.md | DONE 2026-12-24 | [App redesign](archive/APP_REDESIGN_BUILD_PLAN.md) · Expo 58, new coach app, new parent app · v1.2.17, v1.2.18, v1.3.0 · §8.254 |
| ADMIN_NOTICE_PAYMENTS_PLAN.md | DONE 2026-12-24 | [Admin and database half](archive/ADMIN_NOTICE_PAYMENTS_PLAN.md) · parents' messages, "Not received", contact number, only admins remove a child · v1.2.18, v1.3.0 · §8.254 |
| MATCH_MOCKUP_PLAN.md | DONE 2026-12-23 | [Match the mock-up](archive/MATCH_MOCKUP_PLAN.md) · v1.2.12 and v1.2.14 · §8.249, §8.250 |
| ADMIN_TABLES_T0.md | DONE | [35 Admin tables](archive/ADMIN_TABLES_T0.md) · v1.2.0 · §8.238 |
| RELEASE_VERSIONING.md | DONE | [Verified product releases](archive/RELEASE_VERSIONING.md) · [runbook](../RELEASES.md) |
| INFORMATION_TOOLTIP_PLAN.md | DONE | [Contextual help](archive/INFORMATION_TOOLTIP_PLAN.md) · [audit](INFORMATION_TOOLTIP_INVENTORY.csv) · [coverage](INFORMATION_TOOLTIP_COVERAGE.csv) |
| CONTACT_VALIDATION_PLAN.md | DONE | §§8.231–232 |
| STUDENT_DETAILS_AND_PHONE_PLAN.md | DONE | §§8.230–232 |
| ACCOUNTING_PAGE_PLAN.md | DONE | §8.87 |
| ADD_STUDENT_DUP_WARNING_PLAN.md | DONE | §8.56, `20260814000200` |
| ADMIN_CALENDAR_PLAN.md | DONE (partly superseded) | §8.71 — "Book anyway" replaced by the capacity hard limit |
| ATTENDANCE_SAVE_TESTS_PLAN.md | DONE (§8.134, deploy #60) | Wave 2 lane 2 — the attendance save path's hook + screen tests |
| ATTENDANCE_WINDOW_DRIVER_FOLD_PLAN.md | DONE | §8.21 |
| ATTENDANCE_WINDOW_PLAN.md | DONE | §8.15, `20260727000100` |
| BILLING_ENGINE_SPEED.md | DONE — deployed 2026-11-17 (engine v40, DEPLOYMENT #106) | Measured the 30 s October run (≈300 ms/round trip, iad1 ↔ SG), batched engine reads, Resend rate cap, `billing_runs.duration_ms`; byte-identical proof |
| BILLING_MONTHS_PLAN.md | DONE | §8.117, `20260922000100` |
| CAPACITY_HOLIDAY_BADGE_PLAN.md | DONE | §8.73, `20260820000100`–`300` |
| CARRIED_OVER_PACKAGES_PLAN.md | DONE — live 2026-11-18 (§8.169, DEPLOYMENT #110) | Bring in a package bought before SwimSync — lessons remaining as of today, original start → expiry, S$0 revenue, refundable to value left (Little Orcas feedback #2) |
| CARRIED_OVER_REFERRAL_BLOCK_PLAN.md | DONE — 2026-11-19 (migration 20261118000400 + admin Void referral) | Refuse a bring-in for a family with a pending referral; a **Void referral** admin action as the exit |
| CLASS_SHADOW_COACHES_PLAN.md | DONE | §8.46, `20260812000200` |
| COACH_ATTENDANCE_STATUS_PLAN.md | DONE | §8.19 |
| CONTACT_DETAILS_PLAN.md | DONE | §8.14 |
| CRASH_SAFE_EMAIL_CLAIM_PLAN.md | DONE (§8.131, deploy #57) | Wave 1 lane 2 — claim lease + Resend idempotency key; no auto-retry after 24 h |
| CREDIT_NOTE_AND_MARKABLE_FLOOR_PLAN.md | DONE | §8.69, `20260818000200`/`300` |
| CREDIT_NOTE_EMAIL_PLAN.md | DONE | §8.64, `20260817000100` |
| DRIVER_BACKLOG_PLAN.md | DONE | §8.128 |
| ENGINE_TENANT_RUN_DAY_PLAN.md | DONE | §8.119 |
| GRADING_ADMIN_ONLY_PLAN.md | DONE | §8.93/§8.94, `20260829000100` |
| HOLIDAY_ATTENDANCE_RUNBOOK.md | REFERENCE (historical) | a one-shot deploy runbook, executed in §8.70 |
| INVOICE_EMAIL_RETRY_PLAN.md | DONE | §8.63 — its ⚠ RISK 1 residual is the *Crash-safe email claim* backlog item |
| LOCATION_ENTITY_PLAN.md | DONE | §8.88 expand + §8.89 contract |
| LOCATOR_REWRITE_PLAN.md | DONE | §8.195, §8.196 — on `main` `1490a256`; second N1 waived (ledger) |
| OVERDUE_INVOICES_PLAN.md | DONE | 2026-11-12, `20261112000100` (PRD, overdue invoices) |
| PACKAGE_RENEWAL_AUTOMATION_PLAN.md | DONE | §8.60 |
| PACKAGE_REVENUE_REFUNDS_PLAN.md | DONE (§8.132, deploy #59) | Wave 2 — package revenue on Accounting (cash basis) + in-app refunds |
| PACKAGE_WEEKS_HOLIDAYS_PLAN.md | DONE (partly superseded) | §8.59 — calendar-scan holiday extension replaced by event-driven marking (§8.70) |
| PARENT_CLAIM_PLAN.md | DONE | §8.12 |
| PARTIAL_PAYMENT_FOLLOWUPS_PLAN.md | DONE | §8.84, `20260822000200` — RISK 6 two-tenant component test never written (see note) |
| PARTIAL_PAYMENT_PLAN.md | DONE | `20260822000100`; folded re-correction refused (*Deliberately not doing*) |
| REFERRAL_PLAN.md | DONE | §8.61, `20260815000700` |
| RETIRE_AFTER_CHILDREN_LEFT_PLAN.md | DONE — 2026-12-11 (migration `20261211000100`); D5 = A, D6 = yes | Wave 10 item 10 — retire refusal 1 counts only children who have not left yet; refusal 3 carries the rest |
| ROLES_PERMISSIONS_PLAN.md | DONE (§8.131, deploy #58; P5 half — see BACKLOG) | Wave 1 lane 1 — owner-defined roles × 8 areas × None/View/Edit |
| SGT_DISPLAY_PLAN.md | DONE | §8.98 |
| SINGLE_CHILD_PACKAGES_PLAN.md | DONE | 2026-10-11 (PRD §7.16) |
| SMALL_ITEMS_PLAN.md | DONE | §8.53 |
| STUDENT_RENAME_PLAN.md | DONE | §8.54, `20260814000100` |
| SUPABASE_CLI_V3_PLAN.md | DONE | 2026-12-11 |
| TENANCY_PLAN.md | DONE | §8.1 |
| TENANT_PROVISIONING_PLAN.md | DONE | §8.9, `20260721000100` |
| TEST_DATE_EXPIRY_ALARM_PLAN.md | DONE (2026-10-01; clock → BACKLOG) | CI alarm for literal test dates the marking floor will pass (§7.303); injected clock → BACKLOG |
| TRIAL_BOOKINGS_PLAN.md | DONE | §8.11 |
| TRIAL_ONBOARDING_PLAN.md | DONE (partly superseded) | §8.10 — trial half replaced by TRIAL_BOOKINGS |
| UNMARKED_BOOKING_PLAN.md | DONE | §8.57 |
| UPCOMING_LESSONS_COMPLETE_PLAN.md | DONE | `20260821000700` |
| WAVE3_RENDER_TESTS_PLAN.md | DONE (§8.137, deploy #63) | Wave 3 — two lanes: admin invoice/Pending-charges tests; parent money cards + the D5 child-card fix |
| WAVE4_START_DATE_FRONT_DESK_PLAN.md | DONE | §8.138 |
| WAVE6_PACKAGE_DRAW_AT_MARKING_PLAN.md | DONE | §8.139 |
| WAVE7_DB_CLOCK_PLAN.md | DONE (§8.140, deploys #74–#76) | Wave 7 — the injectable DB clock (`app_now()`/`app_today()`), 83 pgTAP files pinned, guards G1–G4 |
| WAVE8_GENERATED_TYPES_PLAN.md | DONE (§8.141, deploys #77–#78) | Wave 8 — generated Supabase `Database` types in both apps, DB `any`s removed, guards G5/G6 + runtime-identity; Bug ledger #1–#5 |
| WAVE_1_PLAN.md | DONE | §8.36–§8.38 |
| WAVE_2_PACKAGES_BRIEF.md | SUPERSEDED by PACKAGE_REVENUE_REFUNDS_PLAN.md | Wave 2's decisions W1–W6 (still the source for those) |
| WAVE_2_PLAN.md | DONE | §8.43, `20260811000100` |
| WAVE_3_FOLLOWUP_PLAN.md | SUPERSEDED | §8.45 shipped, guard deleted a day later by §8.46 |
| WAVE_3_PLAN.md | DONE | §8.44, `20260811000200` |
| WAVE_5_PLAN.md | DONE | §8.49–§8.51 |
| WAVE_C_PLAN.md | DONE | §8.66 |
| WAVE_C_SPOOL_PLAN.md | DONE | Pieces 1–5, 2026-08-28 → 2026-08-30 |
| WAVE_D_PLAN.md | DONE | §8.68/§8.69; Track 4 (HANDOVER §3 graduation) done 2026-08-22 per BACKLOG |

**One loose end found by the audit:** PARTIAL_PAYMENT_FOLLOWUPS' RISK 6 (a two-tenant render test of the *Pending
charges* panel) was deferred for lack of a component-render harness. The harness now exists (`2961999`); the test
does not. It belongs to *Deeper component-render tests* (Wave 3). **Closed 2026-10-05** by
WAVE3_RENDER_TESTS_PLAN (§8.137).
