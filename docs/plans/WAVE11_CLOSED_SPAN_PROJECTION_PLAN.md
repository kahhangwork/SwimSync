# Wave 11 #13 — the weekday projection must see CLOSED enrolment spans

> **SHIPPED 2026-12-12 (HANDOVER §8.183, DEPLOYMENT #125):** Unit M `052d9efd`, Commit A `a018e269` (engine v45), Commit B
> `2f880e4c` (pushed before the nightly, on the user's `/deploy`). Baselines: pgTAP 2303 → 2311, Deno 364 → 374, vitest
> 1396 → 1401. The January check (0.2 / 0.3 + Billing months) is in `INVOICE_RUNBOOK.md` and HANDOVER §9.

_Planned 2026-12-12 (`/plan-with-confidence`), hardened by `/plan-review` the same day. BACKLOG: *The engine's weekday
projection ignores CLOSED enrolment spans* (S/M). Land before December billing (early January)._

## The defect

Three hand-written copies of "which lesson dates should have run" project the class's weekday **only when someone is
enrolled TODAY** (`activeStudentIds.length`). A lesson inside a departed child's span that has no `lesson_sessions`
row is therefore invisible: the engine bills the rest, seals the month, and that lesson can never be billed (§11.6,
permanent underbill). The database (`class_unmarked_lesson_pairs`, `tenant_unmarked_lesson_count`) already projects
over closed spans, so the Billing months page and the engine disagree (§7.18's divergence, §7.410).

| Copy | Line | Projection gate | Early skip that also drops it |
|---|---|---|---|
| `supabase/functions/generate-invoices/domain/tally.ts` | ~264 | `activeStudentIds.length && expectedTo !== null` | ~347: `!billableStudentIds.length && !bookingsByDate.size` |
| `supabase/functions/generate-invoices/orderingGuard.ts` | ~188 | `activeStudentIds.size && expectedTo !== null` | ~217: same shape |
| `SwimSyncAdmin/lib/classCoverage.ts` | ~139 | (skip) `activeStudentIds.length === 0 && bookedByDate.size === 0` | — |

Out of scope, pinned byte-identical: `attendanceCompleteness.ts` (all three copies), the DB functions. One migration,
for the CHECK rule only (Unit M) — no function body changes.

## Prod state (read 2026-12-12, `scripts/prod-query-ro.sh`)

40 enrolments, 10 closed spans, 1 retired class. **0 unmarked lessons inside any closed span since 2026-07-01.**
Kah Hang sealed 2026-07 → 2026-11 contiguous; December billed early January. Little Orcas / Epic Swim are test tenants
owned by others. The defect is latent on prod; the fix will not newly block December *as of today*.

## Decisions (user, 2026-12-12) — settled

- **D1 — fix all three copies**, not the engine alone (§7.18).
- **D2 — loud block, no new UI.** A closed-span child's unmarked lesson blocks Generate exactly like an active child's.
  For a RETIRED class the recovery is: Lessons count → Restore → mark → retire. No override (CLAUDE.md, billing guards).

## Step 0 — baselines and prod pre-checks (before any edit)

0.1 Record baselines: `supabase/functions/generate-invoices/test.sh` passed/failed counts (run twice; both must match)
and `cd SwimSyncAdmin && npm test` counts. Write both numbers here: Deno ___ / ___ · vitest ___.

0.2 ⚠ RISK 2 MITIGATION — **DONE 2026-12-12, PASS.**
`scripts/prod-query-ro.sh "select e.is_active, (e.unenrolled_at is null) as open_until, count(*) from student_class_enrolments e group by 1, 2 order by 1, 2"`
→ `(false,false) 10`, `(true,true) 30`. No `(false, true)` row (an inactive enrolment with no end date would be an
OPEN span to every reader and block every month), no `(true, false)` row.
**Do NOT "fix" such a row in the engine by treating inactive as closed** — that diverges from
`class_unmarked_lesson_pairs` (§7.18). Remediating data is the user's call. Re-run at January's Generate (below).

0.3 ⚠ RISK 1 MITIGATION (step + assertion). Superset query (no `deactivated_at` clamp, no floor) — run bare:
`scripts/prod-query-ro.sh "select c.tenant_id, c.title, d::date as session_date, count(*) as unmarked from classes c join generate_series(date '2026-07-01', (now() at time zone 'Asia/Singapore')::date, interval '1 day') d on (array['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[extract(dow from d)::int + 1] = c.day_of_week::text join student_class_enrolments e on e.class_id = c.id and (e.enrolled_at at time zone 'Asia/Singapore')::date <= d::date and (e.unenrolled_at is null or (e.unenrolled_at at time zone 'Asia/Singapore')::date >= d::date) where not exists (select 1 from student_class_enrolments a where a.class_id = c.id and a.is_active) and not exists (select 1 from lesson_sessions ls where ls.class_id = c.id and ls.session_date = d::date and ls.cancelled_at is not null) and not exists (select 1 from lesson_sessions ls join attendance att on att.lesson_session_id = ls.id and att.student_id = e.student_id where ls.class_id = c.id and ls.session_date = d::date) group by 1, 2, 3 order by 1, 3"`
**PASS = 0 rows.** Any row: classify (retired after the date? below the floor?) and tell the user before shipping.
(The closed-span variant of this already returned 0 rows on 2026-12-12.)

0.4 ⚠ RISK 7 MITIGATION — **DONE 2026-12-12, PASS.** `billing_periods`: Kah Hang (`73c243a8…`) sealed 2026-07, -08,
-09, -10, -11 contiguous → the ordering guard has no candidates for December on prod, so ARM 2's cancelled-date
blindness (Risk 7) cannot fire there.

## Unit M — the database rule: an inactive enrolment must record WHEN it ended (user, 2026-12-12)

_Added after plan-review at the user's request. Closes Risk 2 structurally instead of by re-checking: after this, the
"inactive + no end date" row — an OPEN span to every reader — cannot be written at all._

**The rule.** `student_class_enrolments_inactive_requires_unenrolled_at`:
`CHECK (is_active = true OR unenrolled_at IS NOT NULL)`. One-directional, the exact twin of
`classes_inactive_requires_deactivated_at` (`20260810000100`, §3) — copy its shape: `ADD … NOT VALID`, then
`VALIDATE CONSTRAINT`, then a `COMMENT ON CONSTRAINT` saying why (every reader takes a NULL end as "still enrolled";
the engine now projects over spans, so this row would block every month).

The reverse direction (`is_active = true` with an end date) is **not** in this rule: it is not an open span (the dates
close it), prod has 0 such rows, and adding it widens the set of writes that could start failing. Out of scope.

**Why it is safe on prod.** Read 2026-12-12: 0 violating rows (`(false, true)` absent). Every write path found sets
both fields together — `SET is_active = FALSE, unenrolled_at = app_now()` in four database functions
(`20261006000500` ×3, `20261010000100`); no app code writes `is_active: false` to an enrolment; no path re-activates
a row. So no live write path should start failing.

M.1 **Branch and file.** Root checkout, short `db/enrolment-end-date-check` branch (CLAUDE.md: a worktree never authors
a migration; one schema change in flight). File `supabase/migrations/20261212000400_enrolment_inactive_requires_end.sql`
(next after `…0300`; confirm with `ls supabase/migrations | tail -3`).

⚠ RISK 10 MITIGATION (step + apply-time probe). The migration **RAISEs before adding the constraint** if any violating
row exists, naming the count — the `20260810000100` §4 "apply-time probes RAISE rather than warn" pattern — so a
violator on prod fails the push loudly instead of half-applying. **Do NOT add an UPDATE that back-fills `unenrolled_at`
in the migration.** A guessed end date moves a child's span and therefore what is billable; a real violator is a
data decision for the user (Risk 2's rule).

M.2 ⚠ RISK 10 MITIGATION (step — fixtures that would now be refused). Before applying, scan every fixture that writes
enrolments for the forbidden shape: `grep -rn -i "student_class_enrolments" .claude/skills/run-ui-playwright/drivers/*.sql
supabase/tests supabase/functions/generate-invoices/test SwimSyncAdmin SwimSyncApp --include=*.sql --include=*.ts` and
read each INSERT/UPDATE that sets `is_active` false (36 files hold an enrolment insert and a `false` somewhere —
read, don't count). **PASS = every such write also sets `unenrolled_at`.** Fix any that don't with a pinned
`+08:00` literal (Risk 3's rule). A driver fixture fails only when that driver runs, so the scan — not a test run —
is the proof for drivers.

M.3 **pgTAP** `supabase/tests/enrolment_end_date_check.test.sql` — first statement pins the clock (copy a pinned
header; G1). Asserts:
- `is_active=false, unenrolled_at=NULL` insert → `throws_ok … '23514'`;
- the same as an UPDATE of an active row → `23514`;
- `is_active=false` with an end date → `lives_ok`; `is_active=true`, no end date → `lives_ok`;
- each of the four removal functions still succeeds (call one representative per migration — at least the admin
  remove-from-class path and the coach close-enrolment path) → `lives_ok`.
Proven RED by running it before the migration is applied (the two `throws_ok` fail).

M.4 Apply locally (`supabase migration up`, NOT `db reset` if a sibling worktree is running), then:
`supabase test db` all green (count = baseline + new file's tests), `scripts/gen-db-types.sh` → **PASS = no diff**
(a CHECK does not appear in generated types; if it does produce a diff, commit both `lib/database.types.ts` in the
same commit, §7.350), `scripts/check-db-types.sh` green, `.claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh`
green, Deno `test.sh` once (fixtures write enrolments).

M.5 ⚠ RISK 10 MITIGATION (assertion). Immediately before `db push --remote`, re-run step 0.2's query.
**PASS = still no `(false, true)` row.** Then `/deploy` → `db push --remote`; confirm with
`scripts/prod-query-ro.sh "select conname, convalidated from pg_constraint where conname = 'student_class_enrolments_inactive_requires_unenrolled_at'"`
→ one row, `convalidated = true`.

M.6 Merge `db/…` to `main` (via `/deploy`) **before** the engine branch merges it in. The engine change does not depend
on the rule, but CLAUDE.md's order is migrations → engine → apps and one schema change in flight.

Rollback: `ALTER TABLE public.student_class_enrolments DROP CONSTRAINT student_class_enrolments_inactive_requires_unenrolled_at;`
in a new forward migration (never edit the applied one). Only needed if a real write path turns out to write the
forbidden shape — the error (23514) would name the constraint.

## The change

### tally.ts
1. Projection: `activeStudentIds.length` → `enrolmentSpans.length`. The window floor (`earliestEnrolment`), the
   `lastScheduledDate` clamp and the cancelled-date subtraction are unchanged. The per-date `unmarkedOn()` already
   asks `expectedStudentsOn(date, enrolmentSpans, …)`, so projected dates outside every span expect nobody.
2. Skip guard 2: widen the **guard**, not the set (the NAMED PROHIBITION at that line forbids widening
   `billableStudentIds`). Add a third term — continue only if
   `!expectedDates.some((d) => studentsEnrolledOn(d, enrolmentSpans).length > 0)`.

   ⚠ RISK 4 MITIGATION (named prohibition). **Do NOT simplify this term to `!enrolmentSpans.length`, and do NOT use
   `expectedStudentsOn` (with bookings) here.** The term must name a date a span child is owed a mark; that is why
   every class it newly admits is always `complete=false` (a span child is expected, no attendance rows — else the old
   term would already have admitted it). A count of enrolments admits long-closed classes that pass the gate with
   nothing to check → `classesComplete++` → an empty month SEALS. T4 / T4-naive pin this.

   ⚠ RISK 4 MITIGATION (named prohibition). **Do NOT touch `billableStudentIds`, `deferrableParentIds` or the item
   loop.** Deferral stays on active children; `parents_deferred` must not change in any existing test.
3. ⚠ RISK 9 MITIGATION (step). Update the comments that name `activeStudentIds` as the projection's gate — the
   three-question block (~160) and the classCoverage reference (~287–292, which quotes classCoverage's old skip) — to
   say the projection follows spans and `activeStudentIds` keeps only its deferral/billable meanings.

### orderingGuard.ts
Mirror steps 1 and 2 exactly (its header says it MIRRORS the engine). Import `studentsEnrolledOn` from
`./attendanceCompleteness.ts`.

Verified 2026-12-12 reading ARM 2: it **does** use spans per date (`expectedStudentsOn(date, enrolmentSpans,
bookingsByDate)`). It does **NOT** subtract cancelled dates — `readGuardSessions` does not select `cancelled_at`, so an
advance-cancelled date reads as unmarked. Pre-existing for active classes.

⚠ RISK 7 MITIGATION (named prohibition + step). **Do NOT fix the cancelled-date gap in this unit** — it is a separate
predicate change with its own fail-skippable analysis. At `/update-docs`, file a BACKLOG item: *orderingGuard ARM 2
ignores `cancel_lesson` dates (§7.203 not applied); closed-span widening enlarges its false-"unbilled" surface.
Out-of-order billing only.* Step 0.4 is what makes shipping without it safe.

⚠ RISK 9 MITIGATION (step). Fix the stale `core.ts:616-673` / `core.ts:715` / `core.ts:758` references in its comments
to point at `domain/tally.ts`.

### classCoverage.ts
Keep the existing omission, but only for classes that were newly admitted. Line ~139 → skip when
`classEnrolments.length === 0 && bookedByDate.size === 0`. Then, after `countedDates` is computed and before
`coverage.push`: `if (activeStudentIds.length === 0 && bookedByDate.size === 0 && countedDates.length === 0) continue;`
`countedDates` / `missingDates` are already per-span.

⚠ RISK 5 MITIGATION (pass/fail assertion). A class whose spans all closed before the month returns **no row**, not
`{expected: 0, marked: 0}`. The existing test "omits a class with no active students rather than calling it complete"
**still asserts `toEqual([])`** — change only its fixture: `unenrolled_at: null` → a pre-July date
(`"2026-06-20T04:00:00Z"`), because that shape is now an OPEN span (Risk 2); comment why. **Do NOT delete that test.**

⚠ RISK 5 MITIGATION (assertion). A class whose last child left mid-month with every lesson marked **does** now
appear ("N of N") — correct and visible; record in the PRD line at `/update-docs`. `activeStudentIds` stays used, so
`npm run typecheck` stays green.

`coachDisableImpact.ts` imports only types from classCoverage (verified) — no change.

⚠ RISK 9 MITIGATION (step). Rewrite the header's "Classes with no active enrolments are omitted" to the new rule.

## Tests — each proven RED without the fix first (§7.25)

⚠ RISK 3 MITIGATION (named prohibition). **No fixture in this unit sets `unenrolled_at` from the wall clock.** Every
`unenrolled_at` is a literal `YYYY-MM-DDTHH:MM:SS+08:00` inside or before the scenario's billing month (`addJoiner`
in enrolmentSpans.test.ts, or an explicit update).

⚠ RISK 3 MITIGATION (structural step). Add to `test/fixtureGuard.test.ts` a check that reads every `test/*.test.ts`
and fails on `/unenrolled_at:\s*new Date\(/`. It goes RED on today's four sites (the proof), then fix them with pinned
timestamps that keep each test's intent:
- `seal.test.ts:189` "nothing due" → close `2027-03-01T12:00:00+08:00` (a Monday; the class meets Saturdays, so no
  span covers a lesson).
- `billing.test.ts:159` → close `2027-10-10T12:00:00+08:00` (after the two marked lessons; nothing after the 9th is
  expected).
- `completeness.test.ts:92` → close `2027-11-10T12:00:00+08:00`, **before** the unmarked 13th, so its claim ("closing
  the enrolment means nobody is expected") is true for the right reason. T1 is the opposite case.
- `makeups.test.ts:313` → close inside 2029-09 after the guest's lesson; also check `classes.update({is_active:false})`
  returning 23514 stays unchanged (the class stays active, as today).

**PASS = those four tests stay green and `grep -rn "unenrolled_at: new Date()" supabase/functions/generate-invoices/test` prints nothing.**

Deno (`test/enrolmentSpans.test.ts` / `test/classDeactivation.test.ts`; helpers `newScenario`, `addJoiner`, `retire`):
- **T1** ACTIVE class, only child enrolled from the 1st, left the 20th (`…T12:00:00+08:00`); 6th marked `present`,
  13th no session → `incomplete_attendance`, **not sealed**, `blocking` names **exactly** the 13th (not the 27th). RED
  with tally.ts step 1 reverted.
- **T1b** (⚠ RISK 3 MITIGATION — pins the guard-2 term). Same shape with **zero attendance rows in the month** (no
  sessions) → block naming the 6th and 13th. **Proven RED with step 1 applied and the step 2 term removed** —
  without it the term is untested.
- **T2** RETIRED class: child left the 20th, `retire(s, "<month>-22")`, 6th marked, 13th unmarked → block, **not
  sealed**, no entry for dates after the 22nd. Fixture writes directly (`deactivate_class()` refusal 3 refuses this
  state).
- **T3** (negative) closed span fully marked → bills and seals; `gross` = attended lessons only; `parents_deferred` = 0.
- **T4** (⚠ RISK 4 MITIGATION — the vacuous-seal pin). **Single-class tenant**, only enrolment closed in an EARLIER
  month (`2029-05-20T12:00:00+08:00`), no sessions. **PASS = `status === "nothing_to_bill"`, `sealed === false`,
  `classes_still_incomplete === 0`.** Variant with a second class that bills: seals, `classes_still_incomplete === 0`,
  no log entry for the emptied class.
- **T4-naive** (discrimination proof, never committed). Temporarily replace the step 2 term with
  `!enrolmentSpans.length`, run T4 — **must go RED** (seals or reports the class complete). Record, restore.
- **T5** (⚠ RISK 3 MITIGATION — ARM 1 must not fire). Earlier unsealed month M1 ≥ floor holding a closed-span gap with
  **zero billable rows** (no attendance, or `absent` only); later month M2 billable. Billing M2 is refused naming M1.
  Cross-check: engine on M1 → `incomplete_attendance`. **Proven RED with ONLY orderingGuard.ts reverted** (engine
  fixed), so it proves the guard, not the engine.
- **T6** (⚠ RISK 6 MITIGATION — the inclusive, SGT-dated `until`). (a) Last child unenrolled
  `<13th>T07:30:00+08:00` (the 12th in UTC) → the 13th, unmarked, **blocks**. (b) Unenrolled
  `<12th>T23:00:00+08:00` → the 13th is **not** expected; the month seals once earlier lessons are marked.
  Discrimination proof: temporarily change tally.ts's `until` conversion to `String(e.unenrolled_at).slice(0, 10)` —
  T6a must go RED. Restore.

⚠ RISK 4 MITIGATION (step). In the existing classDeactivation test "a class retired after its only child LEFT…",
update the stale comment ("`expectedDates` is empty…"). Its assertions (`sealed === true`, `gross === 40`) **must stay
green** — it is the positive control that a fully marked closed span still seals.

Vitest (`SwimSyncAdmin/lib/classCoverage.test.ts`): T1, T2, T4, T6a/b against `computeClassCoverage`; T4 asserts **no
row**. Each RED with the classCoverage change reverted, except T4 (green both ways — the Risk 5 pin).

Run: `test.sh` **twice** (§7.15), `npm test` + `npm run typecheck` in SwimSyncAdmin; `deno check` via test.sh.
**PASS = Deno passed = baseline + new tests, identical across both runs, 0 failed; vitest passed = baseline + new
tests.** An unexplained count change means a test was lost.

⚠ RISK 3 MITIGATION (step). Engine-path UI drivers singly, against `supabase functions serve`:
`run-all-drivers.sh --only verify-trial-onboarding`, `--only verify-trials`, `--only verify-unmarked-lessons` — each
PASS. **Do NOT run the full sweep or dispatch the nightly** (user-only).

## Ship

**Unit M ships first, on its own `db/…` branch** (steps M.1–M.6 above): migration → prod → `main`. Then
`fix/closed-span-projection` branches from that `main`. **Two commits on `fix/closed-span-projection`:**
- **Commit A (engine):** tally.ts, orderingGuard.ts, Deno tests, fixtureGuard check.
- **Commit B (admin):** classCoverage.ts + its vitest.

⚠ RISK 8 MITIGATION (named prohibition). **Do NOT put classCoverage.ts in Commit A.** A push to `main` is the admin
deploy, and HANDOVER §9 requires the next nightly be READ before the next APP unit merges. Commit A touches no app code.

Order, all via `/deploy` (the hook blocks anything else):
1. ⚠ RISK 8 MITIGATION (step). Record the deployed `generate-invoices` version from `supabase functions list` — that
   commit's function is the rollback target.
2. `/deploy` → `supabase functions deploy generate-invoices` from Commit A. **PASS = `functions list` version
   incremented** and `supabase functions download generate-invoices` into the scratchpad contains
   `studentsEnrolledOn(d, enrolmentSpans)` in `domain/tally.ts`. A 200 proves nothing (§7.31).
3. `/deploy` → merge Commit A to `main` and push (`/deploy` Step 0 runs `scripts/check-repo-invariants.sh`).
4. ⚠ RISK 1 MITIGATION (assertion). Engine-only is a safe state: if an unmarked closed-span lesson exists, the dialog
   may show green, but the server's `incomplete_attendance` reply is authoritative (`useGenerate.ts` →
   `setBlockedLessons`) and names class and date. No underbill is possible; Commit B is the dialog catching up.
5. Commit B: **ask the user** to dispatch the nightly (or wait for the scheduled one); read it; then `/deploy`
   Commit B. If January's Generate comes first, nothing extra is needed — step 4 is why.
6. Rollback: revert Commit A, `/deploy` the function from the reverted tree, confirm the version in `functions list`.

⚠ RISK 1 MITIGATION (step — write into HANDOVER §9 as a dated action). **On the day of December's Generate (early
January):** re-run 0.2 and 0.3's queries and read Billing months' unmarked count for 2026-12 (it already counts closed
spans). **PASS = 0 / 0 / 0.** Any hit on a retired class → D2's recovery before pressing Generate.

## Docs (`/update-docs`, from main)

- Remove the BACKLOG item and the accepted `unmark_day_holiday` risk note it closes (now a loud block); add the Risk 7
  BACKLOG item.
- PRD: the gate covers closed spans; the Generate dialog shows emptied classes that had lessons in the month.
- ⚠ RISK 1 MITIGATION (step). INVOICE_RUNBOOK.md: add the pre-Generate check (Billing months unmarked = 0) and the
  retired-class recovery (Lessons count → Restore → mark → retire). The January operator reads the runbook, not this
  plan.
- ⚠ RISK 9 MITIGATION (step). Annotate §7.410 as fixed by this unit. **Do not renumber it; do not edit**
  `20261211000100`'s comment (applied migration).
- HANDOVER §8/§9, including the step 5 nightly gate and the January action.

## Estimate

About 4–4.5 hours: Unit M about 1 hour (migration 10 min, fixture scan 20 min, pgTAP 20 min, ship 10 min); then
30 min edits and fixture fixes, 1.5–2 h tests and red proofs (T2, T5, T6 are the slow fixtures), 30 min to ship
Commit A. Commit B waits on the nightly.

## Pre-commit gate

**Highest value — any unticked box is a blocker:**
- [x] 0.2: prod has no `is_active=false AND unenrolled_at IS NULL` row (2026-12-12).
- [ ] T4 asserts `nothing_to_bill` + `sealed === false`, and T4-naive went RED.
- [ ] T1b went RED with only the guard-2 term removed; T5 went RED with only orderingGuard.ts reverted.
- [ ] classCoverage.ts is NOT in Commit A.
- [ ] Unit M: the migration RAISEs on a violator and back-fills nothing; M.5's re-check showed 0 violators right
      before `db push --remote`; prod shows the constraint `convalidated = true`.
- [ ] Unit M: the M.2 fixture scan found every `is_active=false` enrolment write also setting `unenrolled_at`.

**The rest:**
- [ ] Unit M: pgTAP file pins the clock, went RED before the migration, green after; `supabase test db` all green;
      `gen-db-types.sh` no diff (or both type files committed); `check-fixture-roundtrip.sh` green.
- [ ] Unit M merged to `main` before `fix/closed-span-projection` is branched.
- [ ] 0.1 baselines recorded; Deno = baseline + new, identical across both runs; vitest = baseline + new.
- [ ] 0.3 = 0 rows (or each classified with the user). [x] 0.4 contiguous through 2026-11.
- [ ] Every new test recorded RED against its own revert (T1, T1b, T2, T5, T6a, vitest T1/T2/T6).
- [ ] fixtureGuard wall-clock check green; `grep "unenrolled_at: new Date()"` empty.
- [ ] Existing vitest "omits a class with no active students" still asserts `[]` (fixture changed only).
- [ ] Existing classDeactivation "retired after its only child LEFT" still seals at gross 40.
- [ ] `billableStudentIds`, deferral, `attendanceCompleteness.ts` untouched (`git diff --stat`).
- [ ] orderingGuard cancelled-date gap NOT fixed here; listed for BACKLOG.
- [ ] `npm run typecheck` (admin) green; test.sh's `deno check` green.
- [ ] Three single drivers passed; no nightly / full sweep started.
- [ ] Stale comments updated in tally.ts, orderingGuard.ts, classCoverage.ts, classDeactivation.test.ts.
- [ ] Deployed version recorded before deploy; downloaded source contains the new term after.
