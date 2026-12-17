# A class can retire once every child has ALREADY left — plan

_Written 2026-12-11 via `/plan-with-confidence`, hardened by `/plan-review` the same day. BACKLOG Build order Wave 10, item 10. Status: see `docs/plans/README.md`._

## 1. The problem (found on prod, 2026-12-11)

*Tanglin View Sun 1100am* stopped running weeks ago (last `present` mark 4 Oct; every lesson since is
`cancelled_*` or `absent`). The admin removed its last three children on 11 Dec, then pressed **Retire**. Refused:

> Tanglin View Sun 1100am still has children on its roster: Anya Gundecha, Ruhaan Dhara, Tavishi. Remove each of
> them from the class first …

They had just been removed. Refusal 1 of `assert_class_retirable()` counts every enrolment whose leave date is
`>= markable_floor(tenant)`. `markable_floor = LEAST(1st of last month, month after the last sealed month)`, so a
class emptied on 11 Dec cannot retire before **1 Feb 2027** (and only if December is sealed by then). Meanwhile
it stays in the admin Classes list, sorted by day and time among the classes that really run.

## 2. Why the strict form is no longer needed

- **The user's original decision (2026-08-09, `WAVE_1_PLAN.md` Step 4.2):** *"Refuse while any **active
  enrolment** exists."* The floor-span form came from that plan's RISK 1b mitigation: *"An enrolment closed
  yesterday still has unmarked lessons this month, and deactivating the class hides them."*
- **The same mitigation added refusal 3** (`class_unmarked_lesson_dates` → `class_unmarked_lesson_pairs`), described
  there as *"the refusal that makes the deadlock unreachable by construction rather than by the admin remembering to
  close enrolments first."* It reads enrolment spans (open AND closed), guest bookings and recorded sessions from the
  floor to today, excluding cancelled-session dates. So any unmarked lesson of a child who left inside the window is
  already refused by refusal 3, by name and date.
- **`classes.deactivated_at`** stops the engine expecting lessons after the retire date
  (`20260809000300`), so a retired class cannot generate a new expectation.
- **A mark that needs fixing later** stays reachable: *Show retired classes* → **Restore** (`reactivate_class()`,
  never refusable by standing prohibition) → fix → retire again. At the DB level `guard_attendance_date` already
  allows corrections to an existing mark regardless of class state.

> **⚠ RISK 1 MITIGATION — correct the record before relying on it (fact verified 2026-12-11, `tally.ts:264`).**
> The engine does **not** independently protect a departed child's lessons: `expectedDates` is built only when
> `activeStudentIds.length > 0`, so a class whose enrolments are **all closed** gets **no weekday projection** — an
> in-span lesson with no `lesson_sessions` row never blocks the month (`classCoverage.ts:112`, the Generate pre-flight,
> has the same shape). After this change **refusal 3 is the ONLY gate** for those pairs at retire time, and nothing
> re-checks them afterwards except `tenant_unmarked_lesson_count` (a count, not a block).
> - **Named prohibition:** do NOT write or repeat "the engine catches it" for departed children anywhere in this
>   plan, the migration comment, PRD or HANDOVER.
> - **Step:** file a BACKLOG item: *"Engine weekday projection ignores closed spans — a class with zero active
>   enrolments never expects an untouched in-span lesson (tally.ts:264, classCoverage.ts:112). Pre-existing for active
>   classes; reachable for retired classes since Wave 10 item 10."* Pointer to this plan.

So refusal 1 only needs to answer *"is anyone still in this class?"*.

## 3. Decisions (user, 2026-12-11)

| # | Question | Answer |
|---|---|---|
| D1 | Relax refusal 1 to children who have not left yet? | **Yes** ("a good fix") |
| D2 | A child removed TODAY: counts as left the same day? | **Yes, same day.** Today's lesson unmarked is still refused by refusal 3 |
| D3 | Add a note to the Retire dialog about recent leavers? | **No.** Migration only, no app change |
| D4 | Restore → fix → retire for a later mark correction is acceptable? | **Yes** (accepted with D1) |
| D5 | After a retire, `unmark_day_holiday()` can re-open an expected pair on the retired class that the engine cannot see. Accept + file in BACKLOG, or make `unmark_day_holiday()` refuse? | **(A) Accept + file in BACKLOG** (user: "very rare" — needs void → retire → un-void in that order; 0 holidays ever voided on prod). Step 4.3's probe still runs, to make the BACKLOG item accurate |
| D6 | Keep `e.is_active OR …` in refusal 1, so an enrolment flagged active always refuses even if a leave date is set? | **Yes** |

## 4. The change

**One migration**, `supabase/migrations/20261211000100_retire_after_children_left.sql`, on a `db/retire-after-left`
branch from the root checkout (CLAUDE.md: one schema change in flight at a time).

### Step 4.0 — Preflight (before writing a line)

> **⚠ RISK 8 MITIGATION — nothing else in flight.**
> - **Assertion:** `git worktree list` shows only the root checkout; `git branch --list 'db/*'` is empty;
>   `supabase migration list --remote` (read the `Target:` line — it must name the SwimSync project, not
>   `local stack`) shows local == remote, both ending at `20261118000400`. If not, STOP.
> - **Named prohibition:** Wave 10 items 11 and 12 do not start a migration until Step 6.4 has passed on prod.

> **⚠ RISK 2 MITIGATION — prove the local body IS the prod body before copying it.**
> - **Step:** local `supabase db query "select md5(prosrc) as m, proacl::text as a from pg_proc where oid='public.assert_class_retirable'::regproc"`;
>   prod (BARE): `scripts/prod-query-ro.sh "select md5(prosrc) as m, proacl::text as a from pg_proc where oid='public.assert_class_retirable'::regproc"`.
>   Repeat for `class_unmarked_lesson_pairs`, `class_unmarked_lesson_dates`, `markable_floor`, `today_sg`.
> - **Assertion:** every `md5` and `proacl` equal local vs prod. Record the five md5 pairs and the
>   `assert_class_retirable` proacl here. **Any mismatch → STOP.**
> - **Named prohibition:** do NOT copy the body from any migration file. Copy it only from local
>   `pg_get_functiondef('public.assert_class_retirable'::regproc)`, after the md5 equality above.

> **⚠ RISK 3 MITIGATION — simulate the real case on prod, read-only, BEFORE writing the fix.**
> Each command BARE (`scripts/prod-query-ro.sh "<one SELECT>"`). Record every output here.
> - **P1 (class id):** `select id, tenant_id, title, is_active, day_of_week from classes where title ilike 'Tanglin View Sun%'` — pick the 1100am row.
> - **P2 (new refusal 1):** every enrolment row for that class with `is_active`, `enrolled_at`, `unenrolled_at`,
>   `(unenrolled_at at time zone 'Asia/Singapore')::date`. **Assertion:** no row has `is_active = true`, a NULL
>   `unenrolled_at`, or an SGT leave date after today (SGT).
> - **P3 (refusal 2):** `trial_bookings` ∪ `makeup_bookings` for the class, `cancelled_at is null and session_date >= today`. **Assertion: zero rows.**
> - **P4 (refusal 3):** try `select class_unmarked_lesson_dates('<id>')`; if `42501`, inline the live
>   `class_unmarked_lesson_pairs` body (prod `pg_get_functiondef`, §7.40) as one SELECT. **Assertion: empty.** If not,
>   tell the user which dates need marking or cancelling before Step 6.5.
> - **P5 (RISK 7):** `select count(*) from student_class_enrolments where is_active and unenrolled_at is not null`. Expected 0.

> **Baseline (RISK 5):** `supabase test db` on the unchanged local DB — record file count and total passed;
> `class_deactivation.test.sql` plan count (24); `app_clock.test.sql` green.

> **Step 4.0 RECORD (2026-12-11):** no worktree, no `db/*` branch; `migration list --remote` local == remote, ending
> `20261118000400`. md5(prosrc) local == prod for all five: `assert_class_retirable` cda05737…687d (proacl
> `{postgres=X/postgres}`), `class_unmarked_lesson_dates` 4a24a371…6d82, `class_unmarked_lesson_pairs` b125e07d…035e,
> `markable_floor` f280898a…abc3, `today_sg` 28c6b1e0…4c43. Prod P1: class `3b1ce9d6-7d74-4970-9ab6-3eeb457101cf`,
> active, sunday. P2 still-on-roster under the NEW rule = 0. P3 future bookings = 0. P4 (inlined pairs, floor
> 2026-11-01) = 18 expected pairs, **0 unmarked**. P5 = 0.

### Step 4.1 — The body

`CREATE OR REPLACE FUNCTION public.assert_class_retirable(uuid)`: the **current prod body copied verbatim**
(§7.40). Change only refusal 1's predicate:

```sql
-- before
AND (e.unenrolled_at IS NULL
     OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date >= v_floor)
-- after  (D1 + D2: a leave date of TODAY counts as left; D6: an active flag always refuses)
AND (e.is_active
     OR e.unenrolled_at IS NULL
     OR (e.unenrolled_at AT TIME ZONE 'Asia/Singapore')::date > today_sg())
```

- `today_sg()` reads `app_now()` (G2-safe; already used by refusal 2).
- **Still reads the span** (§7.66): a future leave date refuses even when `is_active` is false. `is_active` is an
  extra OR, never a replacement.
- Remove `v_floor` and its `markable_floor()` call (used by nothing else; refusal 3 has its own floor).
- Rewrite the refusal-1 comment (§2, pointer to this plan, and the ⚠ RISK 1 fact that refusal 3 is now the only
  gate for departed children's lessons). Refusal 1's **message text unchanged** — it is accurate again.
  `verify-class-deactivation.mjs` keys on `/still has children/` for an OPEN enrolment and stays green.

> **⚠ RISK 4 MITIGATION — the predicate is the whole fix; pin its three axes.**
> - **Named prohibition:** no `e.unenrolled_at::date` (UTC date, §7.7 third axis); no `>=` (breaks D2); no
>   `markable_floor`, `session_window_start` or raw clock in refusal 1.
> - **Assertion:** the sabotage runs in §5 each turn exactly the named assertion red.

> **⚠ RISK 6 MITIGATION — the census reads comments.** `app_clock.test.sql`'s frozen census runs over
> `pg_proc.prosrc`, **including `--` comments in the body**; G2 strips comments and passes anyway.
> - **Named prohibition:** no raw-clock token anywhere in the body, comments included: `now()`, `current_date`,
>   `current_timestamp`, `localtimestamp`, `clock_timestamp`, `statement_timestamp`, `transaction_timestamp`,
>   `'now'`, `'today'`. Write "the app clock" or `today_sg()`.
> - **Assertion:** `grep -niE "(^|[^a-z0-9_])now *\( *\)|current_date|current_timestamp|localtimestamp|clock_timestamp|statement_timestamp|transaction_timestamp|'now'|'today'" supabase/migrations/20261211000100_retire_after_children_left.sql`
>   prints nothing, AND `scripts/check-migration-clock.sh supabase/migrations/20261211000100_retire_after_children_left.sql` exits 0.

> **⚠ RISK 2 MITIGATION — only refusal 1 changes.**
> - **Assertion:** `diff` of the DOWN file vs the migration shows ONLY the `v_floor` declaration, the
>   `v_floor := markable_floor(...)` line, the refusal-1 comment and predicate (+ the migration header). Refusals 2
>   and 3, both other messages, `SECURITY DEFINER`, `SET search_path`, signature `(uuid) RETURNS void`: byte-identical.
> - **Named prohibition:** no override, no `p_force`, no new parameter (CLAUDE.md).

- **Grants unchanged** (`CREATE OR REPLACE` keeps the ACL). **Assertion:** local `proacl::text` after the migration ==
  Step 4.0's value; `table_grants.test.sql` green.
- Signature unchanged → run `scripts/gen-db-types.sh` and `scripts/check-db-types.sh` (§7.350). **Assertion:**
  `git diff --stat -- '*database.types.ts'` empty; non-empty → STOP and find out why.
- **Rollback:** `supabase/rollback/20261211000100_retire_after_children_left_DOWN.sql` = current prod body, verbatim.
  > **⚠ RISK 2/9 MITIGATION.** **Assertion:** after DOWN, local `md5(prosrc)` == prod md5 from Step 4.0; after UP
  > again, == the post-migration md5 (record it; Step 6.4 compares prod against it). DOWN header: *"Rolling back does
  > not un-retire classes retired under the relaxed rule. That is harmless: by construction they hold only closed
  > enrolments with every in-window lesson marked."*

Single source: prod has exactly one function containing this refusal (checked 2026-12-11).

### Step 4.2 — D6 confirmation (RISK 7)

> **⚠ RISK 7 MITIGATION — keep "a retired class holds zero active enrolments" (§7.201) structural.**
> Every writer today sets `is_active = FALSE` and `unenrolled_at` together, but no CHECK ties them; without the
> `e.is_active OR` arm an inconsistent row would let a class with a live child retire.
> - **Step:** confirm D6 with the user. If P5 = 0 the arm changes no prod outcome today.
> - **Assertion:** pgTAP 5e is red with the arm deleted.

### Step 4.3 — D5 decision (RISK 1, post-retire re-exposure)

> **⚠ RISK 1 MITIGATION — prove the re-exposure path, then let the user choose.**
> - **Step (scratch probe, not committed):** `BEGIN … ROLLBACK` on local, clock pinned: a Saturday class, one
>   enrolment spanning exactly one in-window Saturday X, closed. Mark X `holiday` as postgres; `deactivate_class()` as
>   admin (lives); `unmark_day_holiday(tenant, X)` as admin; then `class_unmarked_lesson_dates(class)` as postgres.
>   **Record:** returns `{X}`? Does X's `lesson_sessions` row still exist?
> - **If `{X}` and no session row:** present D5 — (A) accept, file in BACKLOG beside the engine-projection item
>   (recovery: Lessons count → Restore → mark → orphan report); (C) in this migration, `unmark_day_holiday()` raises
>   *"<title> is retired — restore it before un-voiding <date>"* when it would touch an inactive class whose spans cover
>   the date, pinned by a throws_like case and its lives_ok partner (class restored).
> - **Named prohibition:** do NOT widen scope to (C) or the engine fix without the user's answer.

> **BUILD RECORD (2026-12-11, branch `db/retire-after-left`):**
> - Baseline `supabase test db`: 100 files, 2279 PASS. After: 100 files, **2286** PASS (+7, all in
>   `class_deactivation.test.sql`, plan 24 → 31; assertion 20 now `+5`).
> - Post-migration local md5 `515e5bedb65f84e9b5d8db8f5c1a505e`, proacl `{postgres=X/postgres}` (unchanged).
>   Rollback rehearsed: DOWN → `cda05737…687d` (== prod) → UP → `515e5bed…505e`.
> - DOWN vs UP diff: `v_floor` declaration + assignment, refusal-1 comment and predicate only.
> - Sabotage matrix (test numbers as the runner counts them): **S1 old body** → red 7–9, 11, 12, 14, 31 (5, its
>   retired check, 5a, 5c, 5d, 5f, count); **S2 `>=`** → 9, 12, 31 (5a, and 5d because refusal 1 now answers first);
>   **S3 UTC `::date`** → 10, 31 (5b); **S4 no `is_active` arm** → 13, 31 (5e); **S5 refusal 1 off** → 10, 13, 31
>   (5b, 5e — assertion 3 stays green because refusal 3 also refuses an open enrolment with nothing marked). Restored
>   → 31/31, md5 back to `515e5bed…`.
> - One test-pattern fix during the build: `sg_date_label` renders September as **`Sept`** (20261009000100), so 5d
>   matches `15 Sept 2026`.
> - Clock-token grep clean; `check-migration-clock.sh`, `check-pgtap-clock.sh`, `check-test-dates.sh` exit 0.
> - `gen-db-types.sh` + `check-db-types.sh`: no diff.
> - Deno: new case proven red (billable set without `attendedStudentIds` → FAILED), restored green; `test.sh` ×2 →
>   **364 passed** both runs (363 + 1).
> - Step 4.3: `unmark_day_holiday()`'s live body has no `is_active`/`deactivated_at` filter (read, not probed —
>   D5 = A made the probe informational only). Filed with the engine-projection item in BACKLOG.

## 5. Tests (pgTAP, `supabase/tests/class_deactivation.test.sql`)

Assertion 5 pins the old behaviour. **Rewritten, not deleted**; new cases beside it. Clock already pinned
(`2026-09-15 10:00+08`, a **Tuesday**; `d_past` = `2026-08-08`, a Saturday; existing classes run Saturday).

| Case | Fixture (own class each) | Expect | Proves |
|---|---|---|---|
| 5 (rewritten) RECENT | existing class 2: span exactly `d_past`, marked `present` | **lives_ok** + `ok(NOT is_active AND deactivated_at IS NOT NULL)` | the fix |
| 5a TODAY | **Tuesday** class; enrolled `'2026-09-15 08:00+08'`, unenrolled `'2026-09-15 09:30+08'`, `is_active FALSE`; session 2026-09-15 marked `absent` | **lives_ok** | D2, with the prod mark |
| 5b FUTURE | Saturday class; enrolled `'2026-09-14 08:00+08'`, unenrolled **`'2026-09-16 07:30+08'`** (= 15 Sep 23:30 UTC), `is_active FALSE` | **throws_like** `'%still has children on its roster%'` | span not flag (§7.66) **and** the SGT cast |
| 5c RECENT + UNMARKED | Saturday class; span exactly `d_past`, no session | **throws_like** `'%lessons still waiting to be marked%08 Aug 2026%'` | refusal 3 really carries it |
| 5d TODAY + UNMARKED | Tuesday class; same span as 5a, no session | **throws_like** `'%lessons still waiting to be marked%15 Sep 2026%'` | D2 cannot strand today |
| 5e ACTIVE FLAG | Saturday class; span exactly `d_past` marked `present`, `is_active TRUE` | **throws_like** `'%still has children on its roster%'` | D6 / RISK 7 |
| 5f EXTRA LESSON | Saturday class; span exactly one in-window **Wednesday**; a `lesson_sessions` row written as `schedule_extra_lesson()` writes it, unmarked | **throws_like** `'%lessons still waiting to be marked%<date label>%'` | refusal 3's session arm reaches departed children |
| 6 OLD (unchanged) | left below the floor | lives_ok | unchanged |

> **⚠ RISK 5 MITIGATION — the file must stay discriminating and self-consistent.**
> - **Named prohibition:** no new `throws_ok(…, 'P0001', NULL, …)`; every throw uses `throws_like` on its refusal's
>   message (§7.112).
> - **Step:** new fixtures inserted as postgres **before** the first `SET LOCAL ROLE`; new assertions right after 5.
> - **Step:** `plan(24)` → `plan(24 + N)`. **Assertion:** runner reports exactly that, no "Bad plan" (§7.116).
> - **Step:** assertion 20 `inactive + 3` → `inactive + 5` (class 2 and the 5a class); rewrite its comment.
> - **Step:** rewrite the header's "ASSERTION 5 IS THE §7.66 CASE" paragraph (now 5b) and the class table; update
>   `docs/TESTING.md` §5's `class_deactivation.test.sql` row and its sabotage note.
> - **Assertion:** `scripts/check-pgtap-clock.sh supabase/tests/class_deactivation.test.sql` and
>   `scripts/check-test-dates.sh` exit 0.

**Proven to fail without the fix (§7.25) — sabotage matrix**, recorded in the commit message:

| Run | Body under test | Must be RED | Everything else |
|---|---|---|---|
| S1 | OLD body (apply DOWN) | 5, 5a, 5c, 5d, 5f (refusal 1 answers first, wrong message) | green |
| S2 | new, `>` → `>=` | 5a only | green |
| S3 | new, SGT cast → `e.unenrolled_at::date` | 5b | green |
| S4 | new, `e.is_active OR` removed | 5e | green |
| S5 | new, refusal 1 deleted | 3, 5b, 5e | green |
| — | new body | none | all green |

> **Assertion (end of matrix):** local `md5(prosrc)` == post-migration md5. Restore by re-running the migration's
> `CREATE OR REPLACE`, never `db reset` while a sibling runs.

**Engine characterisation (RISK 1).** One Deno case in
`supabase/functions/generate-invoices/test/classDeactivation.test.ts`: *"a retired class whose only enrolment closed
mid-month still bills the lesson its child attended, and the month seals"* — one `present` + one `absent` in span,
enrolment closed, class retired. **Assertion:** gross = one lesson, `sealed === true`. **Proven red:** temporarily drop
`...attendedStudentIds` from `billableStudentIds` in `tally.ts`; restore; `git diff supabase/functions/generate-invoices/domain`
empty. `test.sh` **twice** (§7.15), both green, same count.

Also run: `class_retirement_guard.test.sql`, `enrolment_retire_race.test.sql`, `app_clock.test.sql`,
`table_grants.test.sql`, full `supabase test db`. Driver: `run-all-drivers.sh --only verify-class-deactivation`.

> **⚠ RISK 5 MITIGATION — other files may lean on the strict rule.**
> - **Assertion:** full `supabase test db` = baseline file count, all green; only `class_deactivation.test.sql`'s plan count changes.
> - **Named prohibition:** if another file goes red (`class_capacity_limit`, `class_retirement_guard`,
>   `package_draw_at_marking`, `tenant_unmarked_lesson_count` are candidates), do NOT edit its expectation — find
>   the fixture that relied on refusal 1 and report it.
> - **Assertion:** `app_clock.test.sql` green; `assert_class_retirable` not in the census.
> - **Step:** driver only in the root checkout with no sibling (it resets the DB); `--only` only.

## 6. Ship sequence (`/deploy`, migration only)

1. `db/retire-after-left` → migration + rollback + tests (+ Deno case) → `supabase test db` green, Deno ×2 green,
   driver green, `scripts/check-db-types.sh` clean.
2. `/commit-review` → merge to `main`.
3. `/deploy`: `db push --remote` → `supabase migration list --remote` shows it → push `main` (docs + tests, no app
   code). No Edge Function change.
   > **⚠ RISK 8 MITIGATION.** **Named prohibition:** no `db push` / `functions deploy` / push to `main` outside
   > `/deploy`; never its `mark` by hand; no `--yes` outside its two forms. **Assertion:** every `Target:` line names
   > the SwimSync project; `20261211000100` on remote **before** `main` is pushed.
4. **Prod probe (read-only):** `pg_get_functiondef('public.assert_class_retirable'::regproc)` contains `> today_sg()`.
   > **⚠ RISK 2 MITIGATION.** **Assertion:** prod `md5(prosrc)` == local post-migration md5, and `proacl` == Step
   > 4.0's. Either differs → STOP, roll back with the DOWN file via `/deploy`.
5. **Real proof:** the user retires *Tanglin View Sun 1100am* from the admin panel.
   > **⚠ RISK 3 MITIGATION.** **Step:** re-run P2–P4 on prod just before. **Assertion:** all empty; else give the
   > user the exact dates first. **Assertion (after):** `select is_active, deactivated_at from classes where id = '<P1 id>'`
   > → `false`, `deactivated_at` on/after 2026-12-11 (SGT).
6. Docs: PRD (class retirement rule), BACKLOG (strike item 10 in both places; add the ⚠ RISK 1 engine-projection item
   + D5's outcome), plans README row, HANDOVER §9, `docs/TESTING.md` §5.
   > **⚠ RISK 9 MITIGATION.** **Step:** PRD retirement section (≈ lines 925–945) says: *"A child removed today counts
   > as having left. If their class runs today, today's lesson must be marked — or cancelled if it won't run — before
   > the class can retire. Correcting a mark on a retired class takes Restore first."* **Named prohibition:** no
   > admin-app change (D3).

## 7. Accepted consequences

- A retired class can hold closed enrolments whose span reaches into the open billing window. **Corrected
  (⚠ RISK 1):** the engine and the Generate pre-flight do NOT project weekday dates for a class with no active
  enrolment; refusal 3 at retire time is the only gate that those pairs were marked. `tenant_unmarked_lesson_count`
  does read these spans, and stays zero only because refusal 3 left nothing unmarked. The engine bills the marked
  lessons through attendance rows (`attendedStudentIds`), pinned by the new Deno case. Calendar and roster reason over
  active enrolments, which a retired class cannot hold (D6 keeps that structural).
- Correcting a mark on a retired class takes Restore first (D4).
- After a retire, `unmark_day_holiday` can re-open an expected pair on the retired class: handled per D5 (Step 4.3).
- **Out of scope:** Wave 10 items 11 and 12 (separate migrations after this lands); the engine's closed-span
  projection gap (BACKLOG, ⚠ RISK 1).

## 8. Pre-commit gate

**Highest value — any unticked box is a blocker:**
- [ ] **RISK 2:** local md5(prosrc) + proacl of `assert_class_retirable` (+ the four refusal-3/clock functions) == prod, recorded *before* writing.
- [ ] **RISK 5/4:** sabotage matrix S1–S5 recorded, each red exactly where the table says; all green on the migration body; md5 restored.
- [ ] **RISK 3:** P1–P5 run on prod (read-only, bare), outputs recorded; P4 empty or the user told which dates.
- [x] D5 = A (user). - [ ] **RISK 1:** BACKLOG engine-projection item drafted; Deno case proven red by sabotage, `test.sh` twice green.

**The rest:**
- [ ] 4.0: no worktree, no other `db/*` branch, `migration list --remote` local == remote.
- [x] D6 confirmed (yes). - [ ] P5 = 0.
- [ ] DOWN vs UP diff touches refusal 1, `v_floor` and comments only; no override; signature unchanged.
- [ ] RISK 6: clock-token grep prints nothing; `check-migration-clock.sh` exits 0; `app_clock.test.sql` green.
- [ ] proacl unchanged locally; `table_grants.test.sql` green.
- [ ] Rollback: apply → DOWN (md5 == prod) → UP (md5 == post) executed locally; DOWN header notes retired classes stay retired.
- [ ] `class_deactivation.test.sql`: plan count matches; assertion 20 = `+5`; every new throw is `throws_like`; header + TESTING.md updated.
- [ ] Full `supabase test db`: baseline file count, all green; no other file's expectation edited.
- [ ] `check-pgtap-clock.sh`, `check-test-dates.sh` exit 0.
- [ ] `gen-db-types.sh` + `check-db-types.sh`: no diff.
- [ ] Driver `--only verify-class-deactivation` green (root checkout, no sibling).
- [ ] Deploy via `/deploy` only: `Target:` lines read; migration on remote before `main`; prod md5 + proacl probe (6.4); P2–P4 re-run before the user's retire (6.5).
