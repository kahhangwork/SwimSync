# Fence-comment triage — Phase 1b of `COMMENT_PURGE_PLAN.md`

_Generated 2026-12-13 at `899fe0a5`. Every block is `open`. Full list (one entry per block: key, file, start line at this sha, family, rung, source, text): `FENCE_TRIAGE.json`._

## What was collected

- **3411 fence lines** — prose comment lines matching the plan's fence regex OR citing a gotcha `§7.N` (never `PRD §7.N`). Comments found by a string-aware scanner (TS/JS/SQL/shell), not a line grep.
- Grouped into **2495 blocks** (contiguous comment lines in one file); 1092 cite a gotcha, 1403 do not.
- **Key** = `file#sha1(normalised block text)[:10]`; per-line keys are kept too. Never `file:line`.
- **Family:** a cited block takes the family of the gotcha(s) it cites; an uncited block is classed by keyword (`R1`–`R4` where no gotcha family fits). **Rung** is the family's modal rung.

## Closing rule (unchanged from the plan)

A block is `closed` only when a check exists and was shown red on a violation, it moved to a feature map, or the user marked its class "restates the code". Close by class with a 5-row audit sample (below), never row by row.

## Class × folder

| Family | Blocks | Lines | Rung | SwimSyncApp | SwimSyncAdmin | functions | tests | drivers | scripts | hooks |
|---|---|---|---|---|---|---|---|---|---|---|
| **R4** Uncited: rationale (why-comment, no rule keyword) | 567 | 609 | 5 | 149 | 215 | 42 | 72 | 77 | 8 | 4 |
| **F08** Billing guards, completeness & seals | 458 | 606 | 4 | 87 | 143 | 128 | 50 | 49 | 1 | 0 |
| **F11** Tests green for the wrong reason | 283 | 474 | 3 | 58 | 60 | 21 | 96 | 43 | 5 | 0 |
| **F01** SGT dates & clocks (JS) | 184 | 279 | 3 | 34 | 56 | 30 | 13 | 38 | 13 | 0 |
| **F14** RN-web / Expo screens & routing | 117 | 193 | 4 | 51 | 23 | 1 | 2 | 39 | 1 | 0 |
| **R3** Uncited: ordering / sequencing | 111 | 122 | 5 | 21 | 50 | 4 | 10 | 23 | 2 | 1 |
| **R2** Uncited: null / empty handling | 99 | 116 | 5 | 24 | 56 | 5 | 6 | 5 | 3 | 0 |
| **R1** Uncited: tenant scoping | 92 | 105 | 4 | 4 | 33 | 12 | 32 | 11 | 0 | 0 |
| **F04** RLS policy shape, visibility and roles | 92 | 124 | 4 | 17 | 43 | 3 | 22 | 7 | 0 | 0 |
| **F06** PostgREST / supabase-js query traps | 80 | 111 | 4 | 24 | 20 | 6 | 7 | 23 | 0 | 0 |
| **F12** UI driver waits & locators | 76 | 106 | 3 | 2 | 5 | 1 | 1 | 67 | 0 | 0 |
| **F13** UI driver fixtures | 75 | 115 | 3 | 0 | 0 | 1 | 6 | 68 | 0 | 0 |
| **F09** Single source of truth / twin drift | 74 | 133 | 4 | 17 | 29 | 13 | 7 | 8 | 0 | 0 |
| **F07** Schema change ripples (types, callers, FKs) | 46 | 104 | 4 | 1 | 17 | 2 | 4 | 15 | 7 | 0 |
| **F05** SECURITY DEFINER & trigger semantics | 30 | 41 | 4 | 0 | 3 | 0 | 24 | 3 | 0 | 0 |
| **F16** Worktrees & the shared local stack | 29 | 40 | 3 | 0 | 0 | 0 | 2 | 27 | 0 | 0 |
| **F03** Grants & privileges on new objects | 27 | 43 | 4 | 0 | 3 | 2 | 22 | 0 | 0 | 0 |
| **F15** Deploying & proving what is served | 20 | 29 | 3 | 1 | 3 | 1 | 3 | 6 | 5 | 1 |
| **F02** SQL clock: app_now / pinned test clock | 15 | 26 | 3 | 0 | 0 | 0 | 5 | 9 | 1 | 0 |
| **F10** Billing arithmetic & money semantics | 14 | 29 | 4 | 1 | 6 | 5 | 2 | 0 | 0 | 0 |
| **F17** Shell & source-scanning tooling | 6 | 6 | 3 | 0 | 0 | 1 | 0 | 2 | 3 | 0 |

## Audit samples — 5 blocks per family

### R4 — Uncited: rationale (why-comment, no rule keyword) (567)

- `.claude/hooks/require-deploy-skill.sh:66` — corrupt marker → no unlock (never fail open)
- `SwimSyncAdmin/app/(admin)/classes/ui/ClassFormModal.tsx:12` — Create / edit a class. Takes the useClassForm hook's state as one prop (playbook §2) plus the shared `coaches` spine for the coach dropdown. Markup verbatim; the money-moved correction/change radio is the load-bearing i…
- `SwimSyncAdmin/components/Modal.tsx:15` — The panel never exceeds the viewport: it is capped at 90vh and scrolls INSIDE, so a tall form on a short laptop screen scrolls its own body with the title and the page behind it fixed, instead of overflowing the window …
- `SwimSyncApp/features/mark-attendance/dao/markAttendance.repo.ts:1` — Every PostgREST read/write of the marking screen (COACH_ATTENDANCE_REFACTOR_PLAN.md, Stages 3–4). Each returns the RAW builder — { data, error } when awaited — with no mapping, no unwrap and no error handling: the hook'…
- `scripts/clock-unpin.sh:24` — LOCAL ONLY, BY CONSTRUCTION: it reaches Postgres only through `docker exec` on the local supabase_db_* container and refuses an API_URL that is not http://127.0.0.1:* / http://localhost:*. It never reads SUPABASE_DB_URL…

### F08 — Billing guards, completeness & seals (458)

- `.claude/skills/run-ui-playwright/drivers/check-driver-clock.sh:12` — THE RULES (comment lines ignored; exit 1 on any): M every verify-*.mjs carries, in its first 40 lines, EXACTLY one of // clock: pinnable reads now only through lib.mjs // clock: own-literal pins its own literal world, i…
- `SwimSyncAdmin/app/(admin)/invoices/ui/BillingSettingsCard.tsx:136` — Days to pay (OVERDUE_INVOICES_PLAN.md D2). Applies to every invoice, automatic or manual — so, unlike the run day, never greyed out.
- `SwimSyncAdmin/lib/markableFloor.ts:1` — The business's own marking floor, fetched from the database. WHY THIS EXISTS AS ITS OWN FILE. Since 20260806000200 the floor follows `billing_periods` rather than the calendar, so it can no longer be computed on the dev…
- `SwimSyncApp/lib/markableFloor.ts:1` — The business's own marking floor, fetched from the database. WHY THIS EXISTS AS ITS OWN FILE. Since 20260806000200 the floor follows `billing_periods` rather than the calendar, so it can no longer be computed on the dev…
- `supabase/functions/generate-invoices/test/guards.test.ts:233` — declined to bill -> must not seal

### F11 — Tests green for the wrong reason (283)

- `.claude/skills/run-ui-playwright/drivers/_TEMPLATE.mjs:63` — §7.79 — a crash is a failed check, so it goes through the same tally.
- `SwimSyncAdmin/app/(admin)/invoices/domain/usePendingDebits.test.ts:4` — usePendingDebits — the Pending charges slice (WAVE3_RENDER_TESTS_PLAN.md 1.2.2). What is load-bearing: • it reads with the tenant it is GIVEN (RISK 6 — the page passes its own); • a write-off forgives THE ROW's (parent,…
- `SwimSyncApp/features/child-profile/domain/useChildProfile.test.ts:1` — useChildProfile — the money half of the Child Profile load (WAVE3_RENDER_TESTS_PLAN.md D5). The card shows ONE child, who belongs to ONE business, so Outstanding and Credit are that business's figures — never the family…
- `supabase/functions/generate-invoices/test/classDeactivation.test.ts:232` — ── A class retired after its last child LEFT still bills what they attended ─ 20261211000100 (docs/plans/archive/RETIRE_AFTER_CHILDREN_LEFT_PLAN.md) lets a class retire once every child has left, even mid-month. Such a class re…
- `supabase/tests/credit_drawdown.test.sql:8` — RED PROOF (§7.25): the function does not exist before 20260818000200, so the whole file is red pre-migration. The behavioural pins below are what guard the JS→SQL port; the idempotency test (12-14) is red against any bo…

### F01 — SGT dates & clocks (JS) (184)

- `.claude/skills/run-ui-playwright/drivers/_TEMPLATE-fixture.sql:8` — ⚠ THE CLOCK CONTRACT. Every date is derived from app_today() / app_now(), never now() / CURRENT_DATE / a typed literal. Under `run-all-drivers.sh --now` the database-level pin moves app_today() and the fixture follows; …
- `.claude/skills/run-ui-playwright/drivers/verify-tz-saturday.mjs:2` — §7.7 — THE SGT/UTC SPLIT THAT SHIPPED A REAL DOUBLE-BILLING BUG. A coach opening the app at 07:30 SGT on a Saturday. Before the fix the screen listed SATURDAY's classes (a local `getDay()`) but handed the attendance scr…
- `SwimSyncAdmin/lib/assessment.ts:108` — That reddened the nightly sweep on 2026-08-29 (UTC runner, 22:42Z = 06:42 the next morning SGT). It is §7.7's axis — a date derived in SGT compared against an instant parsed in the device's zone — reached through a surf…
- `SwimSyncApp/lib/lessonDates.test.ts:304` — The §7.227 axis on a DISPLAY surface: a timestamptz rendered through a zoneless toLocaleDateString shows the VIEWER's calendar date, so anything stamped between 00:00 and 08:00 SGT reads as the previous day west of Sing…
- `supabase/functions/generate-invoices/clock.ts:1` — The engine's clock — read from the DATABASE, not the edge runtime. Plan: docs/plans/PIN_DRIVER_CLOCK_PLAN.md (D3, "The engine reads the DB clock"). The handler asks Postgres for app_now() over RPC and hands that instant…

### F14 — RN-web / Expo screens & routing (117)

- `.claude/skills/run-ui-playwright/drivers/fixtures-paynow-fallback.sql:42` — clock-real: auth.users stamps are real time A PLAIN coach — not an admin. The persona for "the admin-panel link must be ABSENT, not merely disabled": a disabled link still leaks that the panel exists to a role that cann…
- `.claude/skills/run-ui-playwright/drivers/verify-parent-pay-claim.mjs:151` — ── 4. It survives a reload, so the claim reached the database ─────────── ⚠ A RELOAD LANDS THE PARENT ON /home, NOT BACK ON /billing — the root layout restores the session and routes to the landing tab. Navigate back be…
- `SwimSyncAdmin/app/(admin)/lessons/[classId]/[date]/page.tsx:3` — One lesson, for the tenant admin: mark attendance (incl. a per-lesson public-holiday void), assign/remove a substitute, and book a make-up or trial INTO this lesson. Reached from the Calendar (double-click) and the Less…
- `SwimSyncApp/components/GeistFonts.tsx:20` — Rendered BESIDE the root <Stack/>, never around it: RootLayout's auth effect reads window.location.hash on first mount and router.replace throws before the navigator exists (UI_RESTYLE_PLAN 1.1, RISK 1). Web blocks noth…
- `SwimSyncApp/features/mark-attendance/ui/AttendanceActions.tsx:38` — ⚠ NOT `disabled` while saving: what enables Save is useSaveAttendance's business (plan 2.2 — the restyle must not change it), and a disabled Button is a real <button disabled> the drivers cannot press (§7.367).

### R3 — Uncited: ordering / sequencing (111)

- `.claude/hooks/block-git-stash.sh:5` — Matches only a REAL invocation: `git [-C <path>] stash …` in command position (start of the command, or after ; && \|\| \| ( or a newline). Text that merely MENTIONS it — inside '…' / "…" quotes or a heredoc body (commi…
- `.claude/skills/run-ui-playwright/drivers/verify-student-identity.mjs:125` — handleSave() shows an "Is this right?" review modal before anything fires (added 2026-07-26 — the same change that silently killed verify-parent- claim for months, §8.29). Confirm it or the save never happens.
- `SwimSyncAdmin/app/(admin)/students/domain/studentRows.test.ts:146` — PROOF — the default sort (user, 2026-10-16): earliest class by weekday Mon→Sun, then start time, then name; no class last in BOTH directions. Ordered THROUGH sortRows (localeCompare, numeric, base) — the comparator the …
- `SwimSyncAdmin/lib/csv.ts:67` — `rows` is what gets written (already filtered/sorted for display). The cap is tested against `opts.sourceCount` — the size of the UNFILTERED fetch — because a client-side filter that shrinks 1000 capped rows to 50 does …
- `SwimSyncApp/lib/attendanceWindow.ts:74` — The business's own floor from markable_window_start(). Optional on purpose: a screen that has not fetched it yet, or whose fetch failed, gets the calendar rule and refuses only what the database refused before 202608060…

### R2 — Uncited: null / empty handling (99)

- `.claude/skills/run-ui-playwright/drivers/lib.mjs:273` — A check's detail for an appLoginDies result: names a null as "cannot say", so a form that never loaded doesn't read as a login verdict.
- `SwimSyncAdmin/app/(admin)/packages/domain/packageOffers.ts:20` — Decision 5 precedence for pre-selecting the product on a renewal offer: the family's ORIGINAL product (if still active) → the CATEGORY default → the ALL-CLASSES default → nothing (the row is skipped in Generate-all unti…
- `SwimSyncAdmin/components/Sidebar.tsx:69` — undefined = not resolved yet. Distinct from null (= no business, i.e. a platform admin): rendering the business nav while we still don't know flashes eleven links at a platform admin before removing them.
- `SwimSyncAdmin/lib/sgPhone.ts:58` — An empty value is `ok` with no message: clearing a number the business never had is a legitimate correction, not an error.
- `SwimSyncApp/lib/attendanceSummary.ts:55` — ⚠ THE BRANCH ORDER IS LOAD-BEARING. `no-students` is tested FIRST so an empty expected set can never fall through to `complete` — see the header.

### R1 — Uncited: tenant scoping (92)

- `.claude/skills/run-ui-playwright/drivers/fixtures-admins.sql:3` — The seed tenant's admin (coach@swimsync.test) claimed ownership when the seed ran, so everyone below is deliberately a NON-owner: two co-admins in every shape the feature distinguishes (pure, and admin-who-coaches), one…
- `SwimSyncAdmin/app/(admin)/packages/domain/useCategories.ts:24` — No business: say so and send nothing — never a NULL tenant (Wave 8).
- `SwimSyncAdmin/app/api/create-coach/route.ts:78` — `!` (Wave 8): has_admin_area() returned true above, which it never does for a NULL tenant (is_tenant_admin opens `p_tenant_id IS NOT NULL`).
- `supabase/functions/generate-invoices/domain/emailTemplates.ts:166` — DESIGN.md, inline: email clients strip <style> and never load Geist, so the family always ends in a system fallback. Ground page, flat white card with a 1px border, the tenant's name in Ink (never a SwimSync colour band…
- `supabase/tests/edge_cases.test.sql:38` — classes.category_id is NOT NULL (20260725000400). A test creates its own tenants inside this transaction, so they have none of the categories the migration backfilled onto pre-existing ones — give every tenant a Default…

### F04 — RLS policy shape, visibility and roles (92)

- `.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh:130` — Some drivers seed through the service role (verify-platform-admin.mjs). Export the stack's own keys so a driver never needs a hand-exported secret.
- `SwimSyncAdmin/app/(admin)/lessons/[classId]/[date]/dao/lessonDetail.repo.ts:51` — The rows each read returns, by its position in loadLessonReads. Every to-one embed is widened to `\| null` — RLS nulls a hidden embed whatever the generated type says (§7.344) — and the domain keeps its `?.` / `??` / fi…
- `SwimSyncAdmin/app/api/provision-tenant/route.ts:110` — ── 1. Create the tenant, AS THE CALLER ─────────────────────────────────── DO NOT switch this to adminClient. provision_tenant() is SECURITY DEFINER and its is_platform_admin() gate is the entire boundary; called with t…
- `SwimSyncApp/features/child-profile/dao/childProfile.repo.ts:89` — ── Row types, derived from the selects above (Wave 8) ────────────────────── Every to-one embed here is a LEFT join RLS can null (§7.344): tenant_levels, an enrolment's classes, the class's locations and coaches, the co…
- `supabase/tests/audit_log_tenant.test.sql:107` — ══ 3. A SUPPLIED tenant_id does not win over a derivable one ═══════════════ The whole point of deriving. audit_log's INSERT policy never constrained tenant_id, so a supplied value was always the client's word for it.

### F06 — PostgREST / supabase-js query traps (80)

- `.claude/skills/run-ui-playwright/drivers/fixtures-admin-table-geometry.sql:23` — ⚠ THE LESSON DATE IS COMPUTED, NEVER HARD-CODED — and the reason is WORSE than "it would fail to load". The attendance-window triggers (§8.15) short- circuit on `current_user <> 'authenticated'`, and every loader here r…
- `.claude/skills/run-ui-playwright/drivers/verify-package-renewal.mjs:2` — Drives the package RENEWAL-OFFER loop end to end on the admin UI (PACKAGE_RENEWAL_AUTOMATION_PLAN.md, Phase 4). pgTAP owns the offer/supersede/candidate rules and the Deno suite owns the public-package function; this ex…
- `SwimSyncAdmin/app/(admin)/classes/types.ts:25` — ⚠ THE CLASS's OWN FLAG — NOT the enrolment's. `is_active` exists on `students`, on `student_class_enrolments` AND on `classes`, and this page embeds `student_class_enrolments(id, is_active)`. Reading the flag off the wr…
- `SwimSyncApp/features/grade/dao/grade.repo.ts:31` — ── Row types, derived from the selects above (Wave 8) ────────────────────── `tenant_levels` is a LEFT to-one embed: an object, or null when the child has no level or RLS hides it (§7.344) — never an array (the old §7.2…
- `SwimSyncApp/lib/attendanceRoster.test.ts:140` — ── A CHILD WITH TWO ENROLMENT ROWS IN ONE CLASS ──────────────────────────── The caller builds `activeStudents` from enrolment ROWS, and unenrol/re-enrol keeps history (PRD §11.5), so two spans can both cover one date. …

### F12 — UI driver waits & locators (76)

- `.claude/skills/run-ui-playwright/drivers/check-click-sleep.sh:11` — THE RULE. A `.click(…);` followed by `await <page>.waitForTimeout(N)` with N ≥ 2000 is refused (only blank or `//` comment lines may sit between them). Wait for the OUTCOME instead — lib.mjs `untilText` / `settles` (the…
- `.claude/skills/run-ui-playwright/drivers/verify-admins.mjs:52` — Outcome, not a timer (§7.228): the page leaves /login, or the form shows its error.
- `.claude/skills/run-ui-playwright/drivers/verify-coach-remove-student.mjs:76` — Poll the VISIBLE screen's text until `ok` — never a bare sleep (rule 13).
- `.claude/skills/run-ui-playwright/drivers/verify-levels-table.mjs:2` — verify-levels-table.mjs — the Swimming Levels table's COLUMN GEOMETRY. WHY GEOMETRY AND NOT TEXT. levels/page.tsx wrapped its <Th>s in a <Tr> while <Thead> already emits its own, producing <tr> inside <tr>. The five hea…
- `.claude/skills/run-ui-playwright/drivers/verify-schedule-week.mjs:178` — ⚠ EXPAND THE FIXTURE'S OWN DAY BY NAME. NEVER `.last()` OVER A BARE DAY-HEADER REGEX — that picks the LATEST day rendered in the week, and the seed hands this coach a SATURDAY class ("Saturday Beginners") the fixture kn…

### F13 — UI driver fixtures (75)

- `.claude/skills/run-ui-playwright/drivers/check-driver-dates.sh:5` — WHY THIS IS A CI GUARD AND NOT A NOTE. Postgres `to_char(d,'Mon')` and Node's en-US both render September "Sep"; the apps render en-SG, whose CLDR month is "Sept". The other eleven months agree, so a driver comparing a …
- `.claude/skills/run-ui-playwright/drivers/fixtures-admin-reset-password-teardown.sql:9` — Scoped by exact ids and the full 'd6000000-' block, never a 2-char prefix (§7.280).
- `.claude/skills/run-ui-playwright/drivers/fixtures-front-desk-role.sql:15` — Lesson data, all fixture-owned (uuid block f0de0000-…; 0 hits on `git grep f0de0000-` when written — §7.280):
- `.claude/skills/run-ui-playwright/drivers/fixtures-unmarked-lessons-teardown.sql:13` — HISTORICAL NOTE, because the teardown is the thing that found it. Until 2026-07-26 this fixture wrote `FROM students st CROSS JOIN classes c` and `FROM sess CROSS JOIN students st` with no filter on `st`, so it enrolled…
- `.claude/skills/run-ui-playwright/drivers/verify-schedule-week.mjs:241` — Fail all four, not one. A shrinking denominator is how a driver reports a healthier score for testing less (§7.100).

### F09 — Single source of truth / twin drift (74)

- `.claude/skills/run-ui-playwright/drivers/fixtures-admin-table-geometry.sql:3` — WHY IT EXISTS, AND THE NUMBER THAT JUSTIFIES IT. That driver measures each <th>'s rect against its column's <td>, because the Levels table once shipped with its header row nested inside another row and every TEXT assert…
- `SwimSyncAdmin/app/(admin)/invoices/domain/useGenerate.ts:84` — Every query's error is checked: an unchecked failure would leave the row set empty, which reads as "nothing missing" — the exact false reassurance this dialog exists to prevent. (The deliberate NO-`is_active` filter and…
- `SwimSyncAdmin/lib/classCoverage.test.ts:340` — ───────────────────────────────────────────────────────────────────────────── THE PRE-FLIGHT AND THE ENGINE MUST NAME THE SAME LESSONS (§7.18). classCoverage.ts and generate-invoices/core.ts are two copies of one rule, …
- `SwimSyncApp/features/schedule/domain/scheduleRows.ts:132` — One (class, date) -> one card. Exactly ONE expectedStudentsOn call per pair in this file: two derivations of "who was expected here" is how the client became the only effective billing gate once before (§7.18).
- `supabase/functions/generate-invoices/domain/tally.ts:400` — Per DATE now, not per month: a trial booking is expected at exactly one lesson, and an enrolment covers only the span it covers — a child who joined on the 20th was never expected on the 6th. expectedStudentsOn() is the…

### F07 — Schema change ripples (types, callers, FKs) (46)

- `.claude/skills/run-ui-playwright/drivers/fixtures-active-inactive-teardown.sql:32` — audit_log.actor_id is NOT NULL and NO ACTION, so it can be neither cascaded nor blanked — rows AUTHORED BY this parent must go before the profile (§7.50). The driver deactivates and reactivates children, and each of tho…
- `.claude/skills/run-ui-playwright/drivers/fixtures-paynow-fallback-teardown.sql:24` — Audit rows written by or about these profiles, before the users they reference: audit_log.actor_id is a NOT NULL FK with no cascade (§7.50).
- `SwimSyncAdmin/app/(admin)/packages/dao/packages.rpc.ts:88` — p_student_id is REQUIRED (null = a shared/family offer): dropping it would silently turn a child's offer into a family one (RISK 4, §7.345).
- `SwimSyncAdmin/app/(admin)/trials/dao/trials.rpc.ts:1` — Postgres function calls for the Trials page. ⚠ ORCHESTRATE, NEVER REPLACE: each wrapper passes its argument object THROUGH to supabase.rpc and computes nothing. book_trial() returns plain sentences for its refusals (alr…
- `scripts/check-runtime-identical.sh:2` — "Type-only" is PROVEN, never judged by eye (§7.348). Wave 8 (docs/plans/archive/WAVE8_GENERATED_TYPES_PLAN.md, RISK 1).

### F05 — SECURITY DEFINER & trigger semantics (30)

- `.claude/skills/run-ui-playwright/drivers/fixtures-accounting-packages.sql:62` — The discount is set AFTER the insert — the lifecycle trigger resets it on every INSERT (§7.300).
- `supabase/tests/accounting_package_revenue.test.sql:181` — 11. The audit arm U2's refund RPCs rely on (§7.297).
- `supabase/tests/booking_retire_race.test.sql:39` — ── 1-2. The lock statement is present on both booking paths (§7.198). ────── Match the whole `FROM classes WHERE id … FOR UPDATE` shape, not a bare 'FOR UPDATE' a comment could satisfy.
- `supabase/tests/class_retirement_guard.test.sql:1` — pgTAP: A RAW PostgREST UPDATE CANNOT RETIRE A CLASS PAST ITS REFUSALS. trg_class_retirement_guard / assert_class_retirable() (20260821000300, §7.199).
- `supabase/tests/package_refunds.test.sql:3` — WHAT THIS FILE PROTECTS. A refund is money leaving the business, recorded after the fact: (1) only packages:edit (or the platform admin) records or reverses one — a view-only role, another business, a coach, a parent ar…

### F16 — Worktrees & the shared local stack (29)

- `.claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh:57` — It leaves the database exactly as it found it, so it is safe to run against the shared local Postgres while a sibling worktree is working (docs/GOTCHAS.md §7.55) — that is the property pass 1 asserts, not merely assumes.
- `.claude/skills/run-ui-playwright/drivers/fixtures-admin-table-geometry.sql:12` — ⚠ SHARED STACK. Namespaced 'AdmGeo', UUID prefix a6000000-, guarded inserts. Do NOT add a TRUNCATE and do NOT run `supabase db reset` — one Postgres serves every worktree on the machine (§7.55). Teardown: fixtures-admin…
- `.claude/skills/run-ui-playwright/drivers/fixtures-packages-teardown.sql:6` — Run this instead of `supabase db reset` — one database serves every worktree (§7.55), and a reset rebuilds it from whichever branch is running.
- `.claude/skills/run-ui-playwright/drivers/fixtures-trial-onboarding-teardown.sql:6` — Run this instead of `supabase db reset` — one database serves every worktree (§7.55).
- `.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh:425` — PIN, then a fresh PostgREST pool (its connections predate the database default), then kong, whose upstream may have moved (§7.44).

### F03 — Grants & privileges on new objects (27)

- `SwimSyncAdmin/app/(admin)/packages/dao/packages.repo.ts:93` — Live refunds — a SEPARATE query, never an embed on loadPurchases: if this read fails (a grant drift, §7.39) the purchases list must still load, and the page hides every refund control rather than offer one that might do…
- `supabase/tests/accounting_package_revenue.test.sql:185` — 12–16. Grants after the DROP + CREATE (§7.87, §7.39) — one function, EXECUTE for authenticated only.
- `supabase/tests/class_capacity_limit.test.sql:230` — ══ Case 16: add_unclaimed_student('ongoing') — the coach arm is CLOSED ══════ K is full (3 active), but the coach never reaches the capacity trigger: the ONGOING arm became admin-only on 2026-08-21 (§7.202), so the clas…
- `supabase/tests/lesson_packages.test.sql:3` — What is pinned here, in order of blast radius: • RLS is ENABLED on all four new tables (§7.20 — three tables once shipped with policies written but RLS off, world-readable). • The DB refuses the money states that engine…
- `supabase/tests/package_offers.test.sql:297` — ── Grants: anon holds EXECUTE on neither new callable (§7.39/§7.82) ───────── (create_package_offer gained p_student_id in 20261010000100; the 3-arg form was dropped.)

### F15 — Deploying & proving what is served (20)

- `.claude/hooks/require-deploy-skill.sh:7` — HOW: /deploy runs `require-deploy-skill.sh mark` once its plan is printed (Step 3). That writes <git-dir>/swimsync-deploy-ok = "<sha> <epoch>" for the commit being deployed. This hook then allows, for 2 hours: • git pus…
- `.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh:363` — Refuse a half-up environment BEFORE any reset (§7.84). Defined since the first nightly (d98a873) but never called until 2026-10-09 — a missing server read as 73 product regressions instead of one named line.
- `SwimSyncAdmin/app/forgot-password/dao/forgotPassword.repo.ts:4` — ⚠ `redirectTo` is passed IN by the caller, computed at call time (RISK 2/§7.41). Nothing here may read `window` at module scope — these pages prerender at `next build` — and the value itself must not be changed: Supabas…
- `scripts/check-visual-only.sh:4` — WHY. A visual-only restyle may land without waiting for the next nightly (the relaxed HANDOVER §9 GATE). "It only touched UI files" is not enough to say so: login routing, permission gates and the admin nav live under U…
- `supabase/functions/_shared/cors.ts:1` — withCors — CORS for the Edge Functions the apps call from a BROWSER with `supabase.functions.invoke` (credit-note-emails, package-emails). WHY (2026-12-11, docs/plans/archive/SUPABASE_CLI_V3_PLAN.md F5): neither function answer…

### F02 — SQL clock: app_now / pinned test clock (15)

- `.claude/skills/run-ui-playwright/drivers/_TEMPLATE.mjs:37` — Dates are DERIVED from the (possibly pinned) clock, never typed in: a literal date expires the day the marking floor passes it (§7.303).
- `.claude/skills/run-ui-playwright/drivers/fixtures-enrolment-start.sql:16` — Dates are derived (no literals, §7.305). D2 = today − 14 is always ≥ the 1st of last month (session_window_start), so both lessons are markable.
- `.claude/skills/run-ui-playwright/drivers/fixtures-package-draw-at-marking.sql:27` — Dates: every one derived from now() in SGT (§7.94, §7.305 — no literals). The earliest, T−20, is a package START date only; the earliest LESSON, T−16, is always ≥ the 1st of last month = markable_floor for a business cr…
- `scripts/check-test-dates.sh:5` — WHY THIS IS A CI GUARD AND NOT A NOTE. On 2026-10-01 main went red with no code change: three pgTAP files wrote '2026-08-…' through guarded paths, and the floor (markable_floor() ≤ session_window_start() = the 1st of LA…
- `supabase/tests/package_references.test.sql:21` — 2. THE YEAR SOURCE (plan RISK 6). The year is this ROW's requested_at in SGT — not today_sg(), not CURRENT_DATE/NOW() (the SESSION's zone, UTC here — §7.94). Assertion 6 is the discriminating case: 00:30 SGT on 1 Jan is…

### F10 — Billing arithmetic & money semantics (14)

- `SwimSyncAdmin/app/(admin)/attendance/types.ts:14` — The MONEY axis (§7.152): who was PAID for this lesson, never classes.coach_id. Ids, not names — the filter and sort key on these so two coaches sharing a name cannot collapse (RISK 9). Null main = the cell shows "—", ei…
- `SwimSyncAdmin/app/(admin)/packages/domain/useProductForm.ts:48` — Empty BEFORE coercing — Number("") is 0, which has saved a $0 wage rate and an invoice run day of 1 in this codebase (§7.22, §7.14). The DB CHECKs would refuse anyway; validating here gives a usable message.
- `SwimSyncAdmin/lib/calendarData.ts:1` — Loads everything the admin calendar needs for a date range, as READS ONLY. ⚠ NO WRITE OF ANY KIND LIVES IN THIS FILE, and none may be added. The calendar never creates a `lesson_sessions` row — that row is the billing e…
- `SwimSyncApp/lib/paynow.ts:59` — Refuse, never guess (§7.22's Number("") family: NaN and 0 must not become a scannable QR).
- `supabase/functions/credit-note-emails/test/email.test.ts:93` — ⚠ RISK 6 IS NOT TESTED HERE — deliberately. This file once asserted that buildCreditNoteHtml({...base, studentName: "old name"}) renders "old name". That is true regardless of the implementation — it only proves the bui…

### F17 — Shell & source-scanning tooling (6)

- `.claude/skills/run-ui-playwright/drivers/check-driver-clock.sh:146` — ── canary: a scanner that sees too little is broken, not green (§7.283) ──
- `.claude/skills/run-ui-playwright/drivers/check-driver-clock.sh:48` — Run locally: .claude/skills/run-ui-playwright/drivers/check-driver-clock.sh Exit: 0 clean · 1 a rule is broken · 2 the check itself is broken. Bash, run with bash (§7.340); no `cmd \| grep -q` under pipefail (§7.339).
- `scripts/check-grep-q-pipefail.sh:2` — check-grep-q-pipefail — no `cmd \| grep -q` in a script that sets pipefail (§7.339).
- `scripts/clock-unpin.sh:30` — Exit: 0 unpinned · 1 the stack is still pinned after the unpin · 2 refused (not local, no stack, or — with --check — a pin is present). Bash, run with bash (§7.340).
- `scripts/watch-run.sh:5` — WHY. On 2026-11-18 an inline Monitor loop watched two CI runs: left="44314472661 44315618958"; for id in $left; do gh run view $id … The Monitor shell is zsh, which does NOT word-split `$left` (§7.340), so `gh run view`…

