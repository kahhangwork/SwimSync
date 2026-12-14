# SwimSync — Gotchas (§7)

_Split out of `HANDOVER.md` on 2026-07-26. Read this when you are about to touch a
subsystem, not cover-to-cover — it is a reference, not a narrative._

> **Compressed 2026-09-25 (347 KB → 186 KB).** Every item kept its number, bold title, rule, prohibitions,
> commands and cross-references; the discovery story was cut. The full original text of any item is at
> `git show 82dbdb0:docs/GOTCHAS.md`.

> **The section numbers here are load-bearing.** They are cited by bare number
> (`§7.41`, `§6`) from **781 places** across this repo — including inside **applied
> migrations** and Playwright drivers, where they can never be corrected. So: items keep
> their numbers forever. Append new ones at the end, never renumber, never reuse a retired
> number, and strike a dead item in place rather than deleting it.

> Items **59** and **60** were out of numeric order in `HANDOVER.md` and are now in order.
> Their numbers and content are unchanged.

> **Resolving a section number you see cited anywhere:**
> §3 → `HANDOVER.md` · §5 → `docs/TESTING.md` · §6 → `docs/ARCHITECTURE.md` ·
> §7 → `docs/GOTCHAS.md` · §8 → `HANDOVER.md` (session log) · §9 → `HANDOVER.md` ·
> §10, §12 → `docs/ARCHITECTURE.md` · §11 → `docs/DEPLOYMENT.md`.
> A bare `§11.6`-style number inside a PRD sentence means the **PRD's** §11 (edge cases) —
> check which document the sentence is about before following it.

### Topic index — scan THIS, not the file

Read the line for the area you are touching, then only those items. A new gotcha adds its
number to a line here; a trap that bit again goes on its existing item as a **Hit again**
bullet, not a new number (`/update-docs` Step 5). Items marked **↪** are one-line stubs folded
into the item that carries the lesson. Built 2026-09-25 from the headlines; an item may fit two lines.

| Area | Items |
|---|---|
| SGT dates, clocks, date literals | 7, 94, 95, 100, 121, 122, 175, 177, 194↪, 195, 215, 227, 229, 260, 302, 303, 304, 305, 306, 308, 310, 313, 315, 337, 338, 355, 356, 357, 360, 374, 396 |
| Grants, function privileges | 35, 39, 78, 82, 85, 87, 89, 150, 168↪, 172, 255, 287, 289, 292, 318, 328, 342, 349 |
| `SECURITY DEFINER`, triggers under RLS | 38, 42, 57, 104↪, 120, 125, 149, 156↪, 158, 160, 164, 165, 167, 288, 290, 293, 342 |
| PostgREST / supabase-js query traps | 28, 52, 70, 76, 90, 106, 114, 176↪, 212, 216, 217, 314, 344, 345, 346, 348, 349, 391 |
| Changing schema breaks something far away | 21, 29, 40, 83↪, 115↪, 123, 124, 127, 145, 185, 189, 211, 213, 214, 335, 336, 345, 347, 350, 361, 380, 386, 402 |
| Billing engine, completeness, seals | 13, 17, 18, 32, 68, 97, 103, 109, 203, 208, 219, 257, 259, 265, 266, 319, 323, 324, 325, 326, 395, 413, 414, 415 |
| A test green for the wrong reason | 15, 16, 25, 33, 59, 105, 110, 111, 112, 117, 147, 153, 220, 231, 294, 295, 309, 311, 312, 314, 315, 317, 319, 320, 321, 329, 330, 333, 338, 358, 369, 373, 379, 393, 401, 403, 412 |
| UI drivers and fixtures | 62, 63, 73, 75, 79, 98, 101, 102, 107, 113, 118, 163, 196, 224↪, 225, 226, 234, 244, 246, 263, 272, 276–282, 291, 302, 304, 307, 321, 322, 360, 362, 365, 374, 375, 376, 377, 379, 381, 382, 388, 397, 399, 400, 411 |
| RN-web / Expo screens, deep links | 9, 10, 58, 64, 65, 74, 80, 81, 99, 141, 146, 237, 252↪, 254, 270, 274, 275, 312, 331, 363, 364, 366, 367, 368, 372, 378, 383, 390, 417 |
| Deploying; proving what is served | 23, 27↪, 30, 31, 49, 51, 60, 72, 187, 238, 253, 271, 354, 363, 368, 385, 389, 392, 398, 409, 411 |
| Worktrees, the shared local stack | 44, 55, 56, 84, 135, 136, 239, 261, 268, 269, 316, 332, 334, 343, 347, 351, 352, 355, 356, 370, 371, 387, 404, 416, 418 |
| Source-scanning guards, shell | 230, 231, 233, 241, 247, 248, 302, 305, 309, 339, 340, 341, 348, 353, 354, 358, 359, 384, 394 |

**Promoted to checks** (these fire without anyone reading): §7.38 and §7.90 →
`supabase/tests/recurring_gotchas.test.sql` · §7.163 → `drivers/check-fixture-ids.sh` · §7.302 → `drivers/check-driver-dates.sh` + `scripts/check-sept.sh` + `sg_date_label.test.sql` · §7.303/§7.305 → `scripts/check-test-dates.sh` · §7.7 (functions) → `scripts/check-functions-sg-date.sh` · §7.7 (apps) → `scripts/check-apps-sg-date.sh` · raw clock reads → `scripts/check-migration-clock.sh` + the frozen census in `app_clock.test.sql` · driver/fixture clock reads → `drivers/check-driver-clock.sh` ·
§7.87 → `table_grants.test.sql` · §7.35/§7.82 → `function_grants.test.sql` · §7.60 → `/deploy` (a skill you run, not automatic) · §7.350/§7.347 → G5 `scripts/check-db-types.sh` · §7.346 → `scripts/check-db-overrides.sh` · §7.348 → `scripts/check-runtime-identical.sh` (CI, per `types(…)` commit) · casts regrowing → G6 `scripts/check-db-any.sh` · §7.339 → `scripts/check-grep-q-pipefail.sh`.

---

## 7. Gotchas already hit (don't re-introduce)

1. `insert().select()` under RLS needs the row to pass the SELECT policy immediately
   (see `students.created_by`).

2. Attendance uses `lesson_session_id` (not `session_id`); `marked_by` is a **profile**
   id, not a `coaches.id`. Resolve a coach from an invoice via the item's
   `lesson_session_id` → `classes.coach_id` (a bug used the invoice_item id by mistake).

3. **RETIRED 2026-12-14 with the user's yes — restates the code (the generated Insert type marks start_time/end_time optional; the trigger fills them) (`docs/plans/GOTCHA_TRIAGE.md`).** `lesson_sessions.start_time/end_time` are NOT NULL — filled by a BEFORE INSERT
   trigger from the class (`20260309000900`).

4. `useFocusEffect` must get a sync callback, not `async`.

5. `absent` is NOT billable (only `present` + `trial_paid` are — PRD 5.4).

6. When applying credit, draw down notes by the **actual consumed amount** and write a
   `credit_applications` row; only flip a note to `applied` once fully consumed
   (regression-tested in `core.test.ts`).

7. **`new Date().toISOString().split("T")[0]` is a bug in SGT** — the UTC date, a day
   behind before 08:00; with a **local** `getDay()`, weekday and date disagree (bit:
   double-billed everyone). Use `todayInSg()` + `dayOfWeekOf()` (§6). Pinned by
   `verify-tz-saturday.mjs`; audit with
   `grep -rn --include="*.ts" --include="*.tsx" -e "toISOString()\.split" -e "toISOString()\.slice" SwimSyncApp SwimSyncAdmin`.
   **THIS FAMILY INCLUDES TIME OF DAY** (a device-clock `now.getHours()` badge, live until
   2026-07-26; driving status, the coach would never be told to mark a lesson — §8i). Use
   `lib/timeOfDay.ts`: only `nowMinutesInSg()` reads the clock; comparisons take a plain
   `nowMinutes: number`. **Extend the audit:**
   `grep -rn "getHours()\|getMinutes()\|getDay()" SwimSyncApp/app SwimSyncAdmin/app`
   — every hit is either a bug or needs a comment saying why not.
   - **Hit again (2026-10-06, §8.138) — in the EDGE FUNCTIONS, which the audit above never scans.**
     `String(<timestamptz>).slice(0, 10)` is the same UTC date: the engine floored its expected-lesson window with
     `enrolled_at` sliced (core.ts, orderingGuard.ts) while the per-child spans beside it used the SGT date (fixed →
     `dates.ts earliestEnrolmentDate`, engine v32), and `package-emails` printed a referral reward's *Valid until* a
     day early (→ `sgDateOfStamp`). Audit: `grep -rn "slice(0, *10)" supabase/functions --include=*.ts | grep -v test`
     — only UTC-midnight date arithmetic may remain. **Bitten in a new place again → promote to a check:** BACKLOG
     *Promote §7.7 to a check over supabase/functions*.
   - **Hit again (2026-10-06, §8.141) — in BOTH APPS, through a PostgREST string.** PostgREST returns every
     `timestamptz` in UTC (`"2026-10-05T23:30:00+00:00"` for 07:30 SGT — recorded on the Wave 8 credit-notes probe), so
     `.split("T")[0]` / `.slice(0, 10)` on a `*_at` field is the UTC date: Credit Notes list + CSV, the admin Claims
     cards and the parent's "Waiting since" all showed the previous day 00:00–07:59 SGT (Bug ledger #3–#5). The
     parent-side test had passed for the WRONG reason (§7.25) — its fixture wrote `+08:00`, a shape PostgREST never
     sends. **Write fixtures in the shape the API returns.** Both apps are now guarded too — G3-apps
     (`scripts/check-apps-sg-date.sh`), which matches any receiver: the parent-side bug read `createdAtIso`, no `_at`.

8. **~~The engine's completeness gate never fires on the admin path.~~ FIXED 2026-07-18
   (§8a). RETIRED 2026-12-13 — obsolete, the guarded construct is gone (`docs/plans/GOTCHA_TRIAGE.md`).** `SwimSyncAdmin/app/api/generate-invoices/route.ts` hardcoded `force: true`,
   bypassing gate, auto switch and seal; unmarked attendance now **blocks** in every mode.
   **A safety gate that the only live caller bypasses is not a gate.** `force` only means
   "skip the sealed-month guard" (the reopen path) — don't re-add it to the route to "make
   generation work"; if generation refuses, mark the lesson.

9. **`react-native-web` gives EVERY ScrollView `flexGrow: 1`** — horizontal ones
   included (`commonStyle` in its `ScrollView/index.js`); children stretch to leftover
   height (bit: ~180px Attendance chips, web only; §12a family). **Any horizontal ScrollView
   needs both:** `className="flex-grow-0"` on the ScrollView *and* `items-start` on
   `contentContainerClassName`. Audit: `grep -rn --include="*.tsx" "horizontal" SwimSyncApp/app`.
   Pinned by `verify-parent-attendance.mjs`.

10. **A screen you navigate *away* from stays mounted underneath.** `document.body.innerText`
    contains both (a false-passing test matched the home screen's copy). Assert only on
    strings unique to the target screen. (`run-ui-playwright` gotcha #6.)

11. **A frontend `tsc` that passes locally can fail in CI — the Next/Expo type stubs are
    git-ignored.** (`next-env.d.ts`, `.next/types/**`, `expo-env.d.ts`, `.expo/types`.)
    Reproduce CI first: `mv .next .next__x; mv next-env.d.ts next-env.d.ts__x`, re-run (§8d).

12. **~~The invoice engine's DEFAULT billing month was UTC-derived~~ RETIRED 2026-12-13 — obsolete, the guarded construct is gone (`docs/plans/GOTCHA_TRIAGE.md`).** — same family as #7.
    `new Date().getMonth()` in `core.ts` is UTC on Edge Functions; the 1am SGT cron would bill
    June on 1 Aug. **Fixed** (§8a) via `APP_TIMEZONE` in `generate-invoices/dates.ts`. Don't
    reintroduce a `new Date()`-field month derivation in the engine. Audit:
    `grep -rn "getMonth\|getFullYear\|new Date()" supabase/functions/generate-invoices/core.ts`.

13. **Billing must follow ATTENDANCE ROWS, not active enrolments.** Billing from
    `student_class_enrolments … is_active` dropped attended lessons once "Remove from
    class" (§8a) closed an enrolment. **Active enrolments answer "who must be marked";
    attendance rows answer "who gets billed."** Don't collapse them back together. Audit:
    `grep -n "activeStudentIds" supabase/functions/generate-invoices/core.ts`.

14. **`Number(null)` is `0`, so a "missing setting" can clamp to the *most aggressive*
    value.** `clampRunDay` made an unset `invoice_run_day` **day 1**. Missing/unparseable/low
    now falls back to the default; only too-*high* clamps (29–31 → 28, else never fires in
    February). Decide separately what "absent" and "out of range" mean.

15. **A test suite that seals state can pass once and fail on the second run.** A leaked
    `billing_periods` seal (§8a) short-circuits the next run on `already_complete`;
    `teardown()` clears its months. **Run the Deno suite twice** after touching the engine.

16. **`SET LOCAL ROLE` outside a transaction is a no-op, and psql will not stop you.** The
    probe runs as `postgres`, **bypassing RLS entirely**, so every case "passes". Wrap RLS
    probes in `BEGIN`/`COMMIT`, and make at least one case expected to FAIL.

17. **A guard made of "nothing went wrong" conditions fires hardest when nothing happened.**
    The month seal's negatives were vacuously true on an empty run, sealing an unmarked month
    in production (§8a.1). **Require a positive: that the work actually occurred** (≥1 class
    reckoned with). Same shape as §7.14.

18. **The engine's completeness gate could not see a lesson nobody touched.** FIXED
    2026-07-18 (phase 0 of tenanting). Sessions are created lazily (PRD §7.5) and `core.ts`
    checked only existing `lesson_sessions` rows, so an untouched lesson could never be billed
    (the hole §8aD was written to close); the admin's `computeClassCoverage()` saw it, the
    engine never did (§7.8 inverted). **Two implementations of one safety rule is one
    implementation and one liability.** Now shared — see §6. Pinned by four Deno tests, one
    failing pre-fix with `"complete — billing month sealed"` instead of `"incomplete_attendance"`.

19. **A type union is not a code path.** `tenant_admin` joined `Role` but login branched on
    `role === "coach"`, locking the real coach out of production. Route on **which extension
    rows exist**, not the enum; grep every consumer when widening a type. Now `lib/landing.ts`.

20. **A new table does NOT inherit RLS.** With RLS off, policies read as though they were
    never written (three tenancy tables left every join code world-readable in dev). Always
    `ALTER TABLE … ENABLE ROW LEVEL SECURITY` explicitly. Audit:
    `SELECT relname FROM pg_class WHERE relkind='r' AND relnamespace='public'::regnamespace AND NOT relrowsecurity;`

21. **Postgres does not track function bodies as dependencies.** Dropping
    `is_superadmin()` flagged policies but not `close_student_enrolment()` /
    `handle_attendance_update()`, which would fail at **runtime**. Grep bodies too:
    `grep -rn "<name>" supabase/migrations/`.

22. **`Number("")` is 0 — again.** A blank wage-rate passed `>= 0` and saved a **$0 rate**
    (coach "on payroll", earns nothing). Same shape as §7.14. Check for empty *before*
    coercing, every time.

23. **Watching one app's deploy tells you nothing about the other's.** They are **separate
    Vercel projects**. Compare a known-good route with a known-bad one ("not deployed yet" vs
    "broken build"), and wait on the surface you changed.

24. **A deleted Next.js route leaves a stale generated type behind, so the admin typecheck
    fails *after* you clean up.** `.next/types/app/<route>` lingers and is `include`d, giving
    `TS2307: Cannot find module '…/app/logocheck/page.js'`. §7.11 in reverse; it never
    reaches a commit or CI. Fix: `rm -rf SwimSyncAdmin/.next/types/app/<route>`. Next treats
    `_`-prefixed folders as **private**, so a scratch route named `_logocheck` silently 404s.

25. **A test can pass for the WRONG REASON, and a green suite hides it.** The repricing
    test (§8) dated the price change in the future, so `classes.price_per_lesson` never moved
    and the pre-fix engine passed — found only by deliberately reverting the fix. **Every
    test written for a known bug must be run against the unfixed code before you trust it.**
    Five of the nine wages tests do *not* discriminate (noted beside them).

26. **A guard that fires correctly can look like a broken fix.** `set_class_terms()`'s
    settled-money guard refused a test over the shared fixture's paid December 2026 payout.
    Don't weaken the guard — **move the test instead** (`class_terms.test.sql` got its own
    tenant). A fixture is not a reason to loosen a real rule.

27. **↪ Folded into §7.60 (2026-09-25)** — a repeat of that lesson; its unique detail now lives there.

28. **A `.select()` result is `any`, so reading a column off the WRONG JOINED TABLE
    typechecks.** `s.is_active` on `students(… student_class_enrolments(is_active …))` was
    undefined — every child "Inactive", `tsc` clean. Read the select's shape, not the
    mapping. Audit: `grep -n "is_active" <the select block>` and check the nesting level.

29. **Removing a value from an enum silently changes what OTHER screens say.** Dropping
    `inactive` from `assignment_status` showed departed children as "Unassigned" to parents
    and in the admin queue. Find every screen that *rendered* the value, not just every
    branch that compared to it (§7.19 is the compile-time half).

30. **`supabase db push` APPLIES EVERY PENDING MIGRATION, and auto-confirms when it is not
    on a terminal.** §7.27's successor: a contract migration renumbered to sort last still
    dropped `students.swimming_ability` under live bundles. **Renumbering is a convention the
    tool does not read.** To hold one back it must not be in the directory:
    `mv supabase/migrations/<contract>.sql /tmp/hold/` → push → deploy apps → move it back
    → push again. Recovery is usually **forward**, not a rollback.
    Recovery is usually **forward** (deploy the app that stopped querying the column), not a rollback.

31. **An HTTP 200 does not tell you which BUNDLE is being served.** Both SPAs return 200
    with old JS (§7.23 isn't enough). Grep the deployed asset for a new-build-only string:
    `B=$(curl -s https://swimsync.sg | grep -oE '/_expo/static/js/web/[^"]+\.js' | head -1); curl -s "https://swimsync.sg$B" | grep -c "<new-string>"`

32. **A CLAMP THAT MAKES A CHECK FAIR CAN ALSO MAKE IT VACUOUS.** The completeness gate clamps its window to
    today (`windowTo = todayDate < monthEnd ? todayDate : monthEnd`), so a run on an **in-progress** month judged it
    **COMPLETE** and **sealed** it — the rest permanently unbillable. Nothing checked the month had **ended**.
    Fixed 2026-07-19: the engine refuses
    `billingMonth > previousBillingMonth(now)` before anything can seal, and `force` cannot reach it. **When a rule is
    relaxed to be fair to incomplete input, ask what it says about *entirely* incomplete input.** See §7.17.

33. **A test suite that reads the real clock changes meaning as the calendar advances.** Hardcoded months
    (`2026-07`, `2027-11`, `2028-02`) in the test clock's future made the completeness gate pass vacuously; two
    fixtures were never actually complete. Fix: `monthEnded()` in `test-helpers.ts`; `newScenario()` **throws** on
    zero expected lessons. **Never date a test's fixture relative to the wall clock**; prefer a helper that cannot
    construct the vacuous case over a comment.

34. **An absolutely-positioned element with NO `left`/`top` is placed at its STATIC position,
    which is not necessarily the corner.** A toggle knob (`absolute top-0.5`, no `left`, `translate-x-5`) in a
    content-centring `<button>` landed 18px outside the track. Always anchor a transform-driven knob (`left-0`).
    **Measure rects from the DOM**, not a screenshot (`verify-invoice-controls.mjs`, as §7.9), and **run a driver
    against the unfixed code first**.

35. **`CREATE FUNCTION` GRANTS `EXECUTE` TO `PUBLIC` BY DEFAULT — including `anon`.** A `SECURITY DEFINER`
    function **bypasses RLS**, so its body is the whole boundary. Always **`REVOKE ALL … FROM PUBLIC`** *and* gate
    the body; test **every caller shape** (for `platform_tenant_overview()`: anon, parent, coach, tenant admin).
    Audit: `grep -n "SECURITY DEFINER" -A 12 supabase/migrations/*.sql` and check each has both.
    **AND THAT IS STILL NOT ENOUGH IN PRODUCTION — see §7.39.**

36. **A shared table component that does not emit its own `<tr>` splits the convention, and
    the losing half is INVALID HTML.** `<th>` under `<thead>` is a runtime **hydration error**; `/wages`, `/levels`,
    `/platform` threw in production unnoticed. Fixed: `Thead` owns the `<tr>`. **When a shared component leaves part
    of a required structure to its callers, the callers will diverge** — put it inside. Audit: the Next dev
    overlay's issue count and the browser console on a touched page; a hydration error is silent otherwise.

37. **A STORED COLUMN THAT NOTHING MAINTAINS IS NOT A FACT — don't display it, derive it.**
    `tenants.kind` reads `'private'` only as its **DEFAULT**; the "no rate" warning fired on a private coach, whose
    absent rate PRD §7.13 calls **correct** (noise that never goes away). Both now derive from *is this coach also the
    tenant's admin*. **Before putting a column on a screen, find its writer**; if none, derive it or don't show it.
    Audit: `grep -rn "<column>" supabase/migrations/ | grep -i "update\|insert\|set "` — no hits beyond the DDL means
    nothing maintains it.

38. **A `SECURITY DEFINER` trigger cannot see who the client is — `current_user` inside it
    is `postgres`, so every current_user-seam check waves everyone through.** A DEFINER package-lifecycle draft let a
    parent insert as `active`. `pin_student_tenant()` works because it is NOT definer (client = `authenticated`,
    definer = `postgres`, engine = `service_role`). Seam plus privileged reads = two functions. Audit:
    `grep -B3 "current_user" supabase/migrations/*.sql | grep -i "definer"` — any hit is this bug.
    - **Folded in from §7.104 (2026-08-09):** `assign_parent_package_reference()` (DEFINER) never fired its seam
      check, so a parent could squat the next number. **Rule: a DEFINER function may not ask who is calling** — make
      the rule unconditional, or put the role check in a separate plain trigger. **Opposite direction:** a trigger
      that WRITES to an RLS-protected table must BE DEFINER (§7.120; the `students` audit trigger, `20260809000200`;
      the plain-function seam is explained at `20260720000100`). Test as the writing role — a pgTAP write as
      `postgres` passes against the broken build (`students_audit.test.sql`).
    - **Folded in from §7.156 (2026-08-15):** `recompute_package_extensions` (`20260815000200`) tested `current_user IN
      ('postgres','service_role')`, so every caller took the service branch. **The service seam is `auth.uid() IS NULL`;
      authorise with `auth.uid()` / `can_admin_tenant()` / `current_parent_id()`, never `current_user`.**
    - **Now a CHECK:** `supabase/tests/recurring_gotchas.test.sql` #2 goes red on any DEFINER body that reads `current_user` (2026-09-25).

39. **`REVOKE ALL … FROM PUBLIC` DOES NOT REMOVE ROLE GRANTS, AND THE LOCAL STACK WILL NOT
    SHOW YOU THE DIFFERENCE.** `provision_tenant()` (§7.35 recipe) looked right locally but the remote dump showed
    `GRANT ALL` to `"anon"`, `"authenticated"`, `"service_role"`: **`PUBLIC` is its own grantee, not an umbrella**, and
    **Supabase cloud's `ALTER DEFAULT PRIVILEGES` grants EXECUTE on new `public` functions to all three** (the local
    stack does not; `20260309000800_grants.sql` covers tables/sequences only). A local grant assertion is
    **vacuous**; **the only honest check is a dump of the remote after pushing**. Write
    `REVOKE ALL … FROM anon, service_role` next to the PUBLIC revoke. **Still outstanding:** `regenerate_join_code()`,
    `close_student_enrolment()`. Audit:
    `supabase db dump --file /tmp/p.sql && grep -E '(GRANT|REVOKE).*ON FUNCTION' /tmp/p.sql | grep '"anon"'`.
    Nothing leaked only because the body gate refused both roles (`auth.uid()` is NULL for each) — the grant layer was absent while a comment claimed it held.

40. **RETIRED 2026-12-14 with the user's yes — restates CLAUDE.md's rule "read a function's body from the database, never from a migration file" (`docs/plans/GOTCHA_TRIAGE.md`).** **GET A FUNCTION'S CURRENT DEFINITION FROM THE DATABASE, NOT FROM THE MIGRATION FILE YOU
    FOUND FIRST.** Copying from `20260719002300_platform_tenant_overview.sql` silently reverted `20260719002400`
    (and the diff check used the same wrong file). Filenames and `tail -1` are heuristics; the database is the fact:
    `SELECT pg_get_functiondef('public.<fn>()'::regprocedure);` — diff your new body against **that**.
    - **Folded in from §7.83 (2026-08-04):** the reverse — a session trusted a migration file over the live RPC and
      wrote a false claim into four documents incl. PRD §4.4 (removed `e03cba6`). The function's own header warning
      (`20260721000200`) said exactly this, and was not read. **Three oracles, any one settles it:**
      `pg_get_functiondef` · the pgTAP file asserting the real columns · the RPC's JSON keys over PostgREST.
    - **Folded in from §7.115 (2026-08-10):** a review of `20260725000800_book_trial.sql` nearly re-added a guard
      `20260806000200` already had. Command:
      `docker exec supabase_db_SwimSync psql -U postgres -d postgres -At -c "SELECT pg_get_functiondef('public.<fn>'::regproc);"`
      — the same one is the §7.93 rollback check.
    - **Now a standing rule:** CLAUDE.md → *Rules that bite* → Database (2026-09-25). A habit, so no check can see it.

41. **AN UNLISTED AUTH REDIRECT IS NOT REJECTED — IT IS SILENTLY REPLACED WITH `site_url`.**
    A URL missing from `[auth].additional_redirect_urls` just lands the user on the wrong page. **If an auth email
    lands somewhere unexpected, suspect the allow-list before the code.** Matching is **exact** (`localhost:3000` ≠
    `127.0.0.1:3000`) and read only at **boot** (§4): `supabase stop && supabase start`.
    - Live for weeks until 2026-07-27: `https://admin.swimsync.sg/reset-password` was missing from production;
      `https://swimsync.sg/reset-password` from `config.toml`.
    - **PRODUCTION AND `config.toml` ARE TWO SEPARATE LISTS AND NOTHING KEEPS THEM IN STEP** (production's is in the
      Supabase dashboard; no migration, test or `supabase db push` touches it). **Fixing the file does not fix production, and fixing
      production does not fix the file — do both, every time.** Audit:
      `grep -rn "redirectTo\|resetRedirectTo" SwimSyncAdmin/app SwimSyncApp/app` — each URL must be in both lists.

42. **A `SECURITY DEFINER` WRITER IS EXEMPT FROM `pin_student_tenant()` — AND FROM EVERY
    TRIGGER THAT USES THE `current_user` SEAM.** §6's inherited exemption is a **hole**: such a function can write a
    student into any tenant. **So every SECURITY DEFINER function that writes a tenanted row must derive `tenant_id`
    itself and must NOT accept it as a parameter** — copy `add_unclaimed_student()` / `link_invited_parent()`
    (`20260725000200`/`000300`). Inside it `auth.uid()` is the caller; `current_user` is `postgres`.

43. **~~`lesson_sessions` HAS A SECOND WRITER NOW.~~ RETIRED 2026-07-25.** Trials became BOOKINGS (§8.11); the
    attendance save is again the only writer (§6). A duplicate `(class_id, session_date)` double-bills a class
    (§7.7), so any future second writer needs `ON CONFLICT … DO NOTHING` and a date **parameter**, never `now()`.

44. **`supabase db reset` LEAVES KONG POINTING AT A DEAD AUTH CONTAINER.** Every `/auth/v1` call returns **502**
    while `docker ps` says healthy; Deno shows `createUser(coach) failed: {}` on every test — not a regression.
    Diagnose by curling the auth endpoint.
    **Fix: `docker restart supabase_kong_SwimSync` after any `db reset`.** Failed runs also leak tenants (thrown
    after insert by `newScenario()`), eventually colliding on `tenants_join_code_key`.

45. **`classes.category_id` IS MUTABLE, AND MONEY NOW DEPENDS ON IT.** Unlike effective-dated rates, re-tagging a
    class would re-value its unbilled trials — §7.7 again, and against §6: *a fact about a past lesson is never a
    live lookup.* **So anything that prices by category must SNAPSHOT it at the moment of sale**
    (`trial_bookings.category_id`); the engine is prohibited from joining `classes` to price a trial.

46. **THE LIST OF WHAT CASCADES FROM A TABLE IS NOT STATIC, AND A STALE COPY OF IT IS A
    DATA-LOSS BUG.** `BACKLOG.md` said only `parent_students` cascaded from `students`; `student_settlements`
    (`20260725000100`), `trial_bookings` (`20260725000700`) and `student_claims` did too. **A comment cannot be the
    mitigation, because the person who adds the next cascading FK will not read it.** Any function that DELETEs a
    tenanted row must ask the catalogue and refuse on anything it has not been taught to move:
    ```sql
    SELECT string_agg(conrelid::regclass::text, ', ') FROM pg_constraint
     WHERE confrelid = 'students'::regclass AND contype='f' AND confdeltype='c'
       AND conrelid::regclass::text NOT IN (<the ones it handles>);
    ```
    `merge_students()` does; `student_merge.test.sql` adds a cascading FK at runtime and asserts refusal. Audit:
    `SELECT conrelid::regclass, confdeltype FROM pg_constraint WHERE confrelid='<t>'::regclass AND contype='f';`

47. **A BUSINESS'S OWN ADMIN CANNOT UNLINK A PARENT FROM A CHILD — SO ANY FEATURE THAT
    CREATES A FAMILY LINK MUST SHIP ITS OWN REVERSAL.** `undo_student_claim()` (`20260726000400`) ships in the
    **same migration** as approve. **Do NOT "fix" this by widening `parent_students_delete` to tenant admins** — a
    blanket delete over every family link; RLS cannot say "only the link you just made".
    - **UPDATE 2026-08-04 — the policy is GONE (`20260804000800`)**: `undo_student_claim()` is the **only** unlink
      path. **`parent_students` is SELECT-only for clients**; the DEFINER deleters (`undo_student_claim`,
      `merge_students`) were never affected, and INVOKER readers (`package_live_balances`,
      `student_package_coverage`) keep SELECT. The grant had to go with the policy —
      `table_grants.test.sql` assertion 2 (§7.87) goes red naming `parent_students:DELETE` otherwise.

48. **A PARENT WHO HAS JOINED BY CODE BUT HAS NO CHILD YET IS INVISIBLE TO THE BUSINESS'S
    ADMIN.** `tenant_serves_parent()` goes via the children's enrolments, so the claim queue showed blanks. **A join
    that works under `service_role` in a REST probe can return NULL under the caller's own RLS; test the read path as
    the actual role.** Fix: a narrow DEFINER reader (`list_student_claims()`), not a new policy branch.
    **A POLICY GAP IS INDISTINGUISHABLE FROM A FEATURE NOBODY WROTE** (again in `trial_bookings_select` and
    `parent_has_child_in_class()`). **So: when a new screen reads a table its audience has never read before, probe
    the policy AS THAT ROLE before writing the UI** —
    `SET LOCAL ROLE authenticated; SET LOCAL "request.jwt.claims" TO '{"sub":"<id>"}'; SELECT count(*) FROM <table>;`
    A count of 0 there is the whole bug.
    Why: `current_tenant_id()` is NULL for a parent (they are not a coach), and `parent_has_child_in_class()` only knew about ENROLMENTS — a trial is a booking.

49. **NUMBER A CONTRACT MIGRATION *LAST*, OR STAGING THE DEPLOY LEAVES IT OUT OF ORDER.** `supabase db push` pushes
    everything, so a contract is held back by moving it out of `supabase/migrations/`. If it is older than a pushed
    file (`20260726000600` vs `20260726000700`) the CLI demands `--include-all` (safe if independent — `--dry-run`
    first). **Give the contract migration the highest timestamp in the batch**, so holding it back never creates a
    gap (§6).

50. **RETIRED 2026-12-14 with the user's yes — superseded by the admin-delete refusal design (§8.52, HANDOVER §3: an admin's audit trail refuses their deletion; Deactivate is the route) (`docs/plans/GOTCHA_TRIAGE.md`).** **`audit_log.actor_id` STOPS YOU DELETING A PROFILE, AND CANNOT BE CASCADED OR
    BLANKED.** `NOT NULL`, `NO ACTION`: delete audit rows **authored by** the doomed accounts first; keep rows by
    others *about* them (`entity_id` has no FK). **An account can never be fully deleted without losing part of the
    audit trail.** Audit:
    `SELECT count(*) FROM audit_log al JOIN profiles p ON p.id = al.actor_id WHERE p.email = '<addr>';`

51. **A MINIFIED BUNDLE ONLY PROVES WHAT USER-VISIBLE STRINGS SURVIVE — GREPPING FOR AN
    IDENTIFIER OR A SPLIT LITERAL PROVES NOTHING.** Bundle grepping (§7.23) lies: identifiers are renamed
    (`upcomingTrials` returns 0), and JSX
    splits literals (`Trial{n === 1 ? "" : "s"} coming up` never appears as `"Trials coming up"`). **Grep only for a
    contiguous user-visible string you can see verbatim in the source**, and sanity-check one already live.

52. **A NEW EMBED ON A PAGE'S PRIMARY LIST QUERY PUTS THE WHOLE PAGE AT RISK — ADD A
    SECOND QUERY INSTEAD.** One failed PostgREST embed nulls the **entire** select. Fetch supplementary data in its
    own query defaulted to empty (`loadRoster()` beside `loadClasses()`, 2026-07-26 — verified by breaking the
    roster query on purpose), and a failed supplementary read must say so — an empty list is
    indistinguishable from a class with nobody in it.

53. **`ON CONFLICT DO NOTHING` DOES NOT MAKE A FIXTURE IDEMPOTENT WHEN THE ONLY UNIQUE
    INDEX IS PARTIAL.** `one_active_enrolment_per_student_class` (`WHERE is_active`, `20260811000100`) and
    `trial_bookings_live_slot_uniq` are deliberately partial, so inactive/cancelled rows re-insert every run. Use
    `WHERE NOT EXISTS`; run any new fixture twice and diff the row counts.

54. **WHEN A SHARED COMPONENT STARTS EMITTING AN ELEMENT ITS CALLERS USED TO EMIT, THE
    SWEEP IS NOT THE FIX — A TEST IS.** `42803db`'s sweep missed `levels/page.tsx` (broken in production a week).
    Prose cannot enforce a call-site contract: land a scan test in the same commit —
    `SwimSyncAdmin/components/Table.test.tsx` walks every `app/(admin)/**/page.tsx`.
    - **Every text assertion passes on a table whose columns are misaligned** — measure geometry (§7.34):
      `verify-levels-table.mjs` compares each `th`'s rect against its column's `td`.
    - **React's own `validateDOMNesting` warning is NOT a usable signal here — tested**: it logged nothing on the
      broken page. Count `thead tr tr` off the DOM. A check that passes on known-broken code is worse than none.
    - **A driver that has never been seen to fail proves nothing.** Calibrate tolerance on the unfixed tree, never
      guess it.

55. **GIT WORKTREES SPLIT THE CODE AND SHARE THE DATABASE — SO MIGRATIONS LAND ON `main`,
    ALONE, ONE AT A TIME.** Every worktree's `config.toml` has `project_id = "SwimSync"`,
    so all address one `supabase_db_SwimSync`. `supabase db reset` rebuilds it from
    whichever worktree ran it (a branch-only migration vanishes), and parallel migrations apply in **FILENAME order
    locally, MERGE order on production** — last-writer-wins objects silently differ.

56. **A FRESH WORKTREE HAS NO `.env` FILES, AND THE FAILURE LOOKS LIKE YOUR CHANGE.** `SwimSyncApp/.env`,
    `SwimSyncAdmin/.env.local` and `node_modules` are git-ignored. The Expo app still serves a 200 but login never
    renders its fields — drivers time out on `getByPlaceholder('you@email.com')`, reading like a regression (bit
    `verify-levels.mjs`). **Run the driver against the *unfixed* code first.**
    - Setup for a new worktree, before any driver:
      `cp <root>/SwimSyncAdmin/.env.local <wt>/SwimSyncAdmin/ && cp <root>/SwimSyncApp/.env <wt>/SwimSyncApp/`
      then `npm install` in both. **Check the copied file points at `127.0.0.1:54321`** — a cloud-pointed env aims
      your drivers at production.
    - Run the admin on a **non-default port** (`npm run dev -- -p 3100`); `drivers/lib.mjs` reads
      `ADMIN_URL`/`EXPO_URL` — do not edit it, it is shared with every worktree.
    - **The rule:** write migrations in the `main` worktree on a short `db/…` branch, apply, `supabase test db`,
      merge to `main` **before** anything depends on them; feature branches `git merge main` to *consume* the schema
      and never carry it. One in flight at a time. Announce before `db reset` — it wipes every other worktree's
      fixtures.
    - **Do NOT give each worktree its own stack** by editing `project_id`/ports: `config.toml` is **tracked**.
    - **`WORKTREE.md` is per-worktree scratch and must stay gitignored** — committing it makes every sibling's
      `git merge main` fail. Move anything durable here or to `BACKLOG.md` **before** retiring the worktree. If your
      branch predates `12cf553`, check before you commit (`git rm --cached`).
    - **`git status` BEFORE `git commit`, not after — a sibling session can move `HEAD` between your checkout and
      your commit.** 2026-07-16: `3e1270c` landed on `main` with no CI run of its own (green run is `b89ca52`'s) —
      a commit that never ran CI is invisible to later "CI was green" claims. **Check `git log` before assuming an
      uncommitted file is yours** (promoted from §8g/§8h).

57. **A `BEFORE INSERT` TRIGGER ALSO FIRES FOR ROWS THAT RESOLVE TO AN *UPDATE*.** `.upsert(rows, { onConflict })`
    is `INSERT … ON CONFLICT DO UPDATE`, and BEFORE INSERT runs for every candidate row before the conflict is
    detected. The attendance guard (`20260727000100`) nearly refused every correction to an invoiced lesson (credit
    notes, PRD §7.8) — and one refused row fails the whole class's save. **Detect the update inside the trigger**: if
    a row exists for the conflict key, return early. A client-side split would not do — it leaves direct REST calls
    unguarded. Audit: `grep -rn "BEFORE INSERT" supabase/migrations/` — ask whether each table is ever written by
    `.upsert()`.

58. **A DEEP-LINKED RN-WEB SCREEN CAN BE PHYSICALLY OVERLAID BY THE ONE YOU LEFT, SO
    `click({force:true})` PRESSES THE WRONG ELEMENT.** Worse than §7.10: the stale screen is laid out on top, the
    press lands on it, nothing errors and the state never changes (bit `verify-attendance-guard.mjs`). **Diagnose by
    asking the DOM, not by screenshot:**
    ```js
    const r = el.getBoundingClientRect();
    document.elementFromPoint(r.left + r.width/2, r.top + r.height/2) // is it your element?
    ```
    Fix: dispatch `pointerdown`/`pointerup`/`click` on the element itself (`pressByText()`). Prefer in-app
    navigation; use this when a deep link is the point of the test.
    - **Folded in from §7.252 (2026-09-21, §8.114):** a force-click opened a DIFFERENT lesson on the Schedule screen
      underneath (root cause §7.254). In a hand-check click the element itself: `locator.evaluate((e) => e.click())`.
      The Toast lives **3000 ms** — `waitFor` its text right after the action.

59. **A `COUNT(*)` BASELINE IS ROLE-DEPENDENT UNDER RLS, SO "NOTHING WAS WRITTEN" CAN
    FAIL WHILE BEING TRUE.** A pgTAP count of `lesson_sessions` as `postgres`, compared under `SET LOCAL ROLE
    authenticated`, fails whatever the code does — and looks like a leaked write. **Scope both sides to the same
    rows** (`WHERE class_id = …`), or take both counts as the same role. Sibling of §7.16.

60. **`git push … :main` IS A DEPLOY STEP. IT IS THE *APP* DEPLOY.** Vercel builds both web apps from `main`, so
    landing there ships the frontend ahead of any pending `db push` / `functions deploy`. Got wrong 2026-07-27
    (§8.15) despite §7.27 and a written plan: "merge my branch" and "deploy the frontend" are the same action.
    **So: for a backend-first change, do `db push` and `functions deploy` BEFORE the push to `main`.** Landing on
    `main` is the last step, not the first.
    - **Folded in from §7.27 (first filing):** the rule is directional — **adding? migrate first. dropping?
      deploy the app first** — and it governs the *push*, not just the migration command. Nothing is atomic here.
    - **Now a gated skill (run it — it is not automatic):** `/deploy` refuses the app push while migrations are pending.

61. **FAMILY/CHILD STATUS PROPAGATION IS DELIBERATELY *NOT* A TRIGGER, AND MUST NOT BE
    "TIDIED" INTO ONE.** Deactivating a family's last active child marks the family inactive (PRD §7.14) in the
    **write path**, one-way:
    - **A trigger fires after the write and cannot ask** — the UI's sibling-effect prompt would be a lie.
    - **A trigger maintaining `no active children ⇔ family inactive` BREAKS RE-ACTIVATION** — a returning family has
      zero active children by design, so the join code (the only re-entry route, PRD §5.1) would silently stop working.
    A family **can** be inactive while holding an active child; nothing reconciles them. That is the design, not a
    gap. (Promoted from §8.4, 2026-07-19.)

62. **A SCHEMA CHANGE CAN SILENTLY BREAK A UI FIXTURE, BECAUSE NO FIXTURE RUNS IN CI.**
    `20260719000600_students_tenant_not_null.sql` made `students.tenant_id` NOT NULL and two fixtures silently stopped
    loading; CI has never applied a fixture. A `psql` fixture runs past the failed statement (the children do not
    land), leaves orphans, and the low score reads like a product regression — the real cause of
    `verify-attendance-window.mjs` scoring 0/4 for a week. **A wrong diagnosis in the backlog is worse than none.**
    **When a migration adds a NOT NULL column or a constraint, grep the fixtures:**
    `grep -l "INSERT INTO <table>" .claude/skills/run-ui-playwright/drivers/fixtures-*.sql`
    — and run each one it names. Until fixtures run in CI, that grep is the only guard. (Surfaced 2026-07-26 by the
    round-trip harness, `docs/WORKTREES.md` Phase 4.)

63. **A FIXTURE MUST SCOPE EVERY WRITE TO ITS OWN ROWS — `FROM students` WITH NO FILTER
    COLLIDES WITH EVERY OTHER FIXTURE, AND THE COLLISION ABORTS THE STATEMENT.**
    `fixtures-unmarked-lessons.sql`'s unfiltered `CROSS JOIN`s enrolled and marked present every student; with a
    sibling loaded first, `one_active_enrolment_per_student` aborted the `INSERT`, so its own children were **never
    enrolled at all**.
    **⚠ THAT ABORT NO LONGER HAPPENS FOR THE GENERAL CASE, AND THE ABORT WAS THE DETECTOR.** Wave 2
    (`20260811000100`) made the index `(student_id, class_id)`, so a stray enrolment inserts **silently**.
    `check-fixture-roundtrip.sh` (delta divergence) is now the *only* guard — the pre-commit gate for any change to a
    fixture's write scope. A stray attendance `present`
    is a **billable lesson attributed to someone else's child**.
    **The rule: every `INSERT … SELECT` in a fixture must be scoped to identifiers the fixture owns** — its own
    parent's family links, or its own UUID prefix. Never a bare `FROM <table>`. Audit:
    `grep -n "CROSS JOIN\|FROM students\|FROM classes" .claude/skills/run-ui-playwright/drivers/fixtures-*.sql`
    and ask "would this pick up a row another fixture created?" Sibling of §7.62: psql aborts the statement, the
    script continues, the fixture half-loads silently. (Fixed 2026-07-26.)
    - **Same rule for DELETEs, on a table with no class axis (2026-10-10).** `fixtures-trial-onboarding.sql` and its
      teardown deleted `billing_runs` by tenant + month, so they also took a manual engine proof's run (the roundtrip
      read `billing_runs −1`, 2026-10-09). When a table has no column the fixture owns, find an ownership marker
      in the row: the driver's runs are now the ones whose `unclaimed_students` names `Fixture Walkin`. Proven: a
      stranger run survives setup + teardown, the old code deleted it.

64. **EXPO ROUTER REUSES A MOUNTED SCREEN WHEN ONLY A SEARCH PARAM CHANGES, SO A
    MOUNT-ONLY `useEffect` NEVER RELOADS — AND THIS WROTE ATTENDANCE TO THE WRONG DAY.**
    `/(coach)/classes/[id]/attendance` is identified only by `?date=`; its loader was `useEffect(() => { load() },
    [])`, running once per mount and never again, so the header followed the new `date` while `resolvedSessionId`,
    `students` and `attendance` stayed on the previous lesson. Bit production 2026-07-26: 19 Jul marks landed on
    26 Jul with a green toast (tell: **no `lesson_sessions` POST**).
    **`[]` deps are not a style choice on a screen whose identity is a search param.** Depend on the params or use
    `useFocusEffect`. Audit:
    `grep -rn -A3 "useLocalSearchParams" SwimSyncApp/app --include=*.tsx | grep -B1 "}, \[\])"`
    Two more layers: `lib/attendanceSession.ts` ties a session id to the date it was resolved FOR (else `stale`),
    and the save re-resolves from `(class_id, date)`; a spinner covers the gap between param change and reload.
    **Only an in-app-navigation driver can catch this** — a deep link mounts fresh. `verify-stale-screen.mjs`
    clicks Today's card then the backlog row (with §7.65). (Fixed 2026-07-26.)
    - **Same trap, admin side — caught at plan-review, before it shipped (2026-10-05, §8.135).** Next.js App Router
      can reuse a page across a PATH-param change too. The admin lesson page's save reads `classId`/`date` from the
      URL each render but `roster`/`draft` from state, and `saveAdminAttendance` resolves the session from
      `(classId, date)` — so once the prev/next strip navigated in place, one render could write lesson A's marks
      onto lesson B. **A page whose identity is a path param keys its stateful body on it:**
      `<LessonBody key={`${classId}|${date}`} />` (`lessons/[classId]/[date]/page.tsx`), pinned by a mount-count
      test (`page.test.tsx`) and the in-app driver `verify-admin-lesson-nav.mjs`. Do not rely on the router to
      remount, and do not replace the key with per-slice reset effects.

65. **`router.back()` ON THE ATTENDANCE SCREEN POPPED INTO A *DIFFERENT LESSON*, BECAUSE
    THE SCREEN LIVES IN A TAB IT IS NOT ALWAYS PUSHED FROM.**
    `classes/_layout.tsx` puts attendance in the **Classes** tab's `Stack`, but Today's card and Unmarked Lessons
    push it from **Today**; switching tabs only hides the stack, so it accumulates `[classes-index, att(845),
    att(930)]` and saving 9:30 popped to 8:45 (repro: press the back chevron first).
    **The fix: stop asking "what is underneath?".** The caller passes `&from=today` / `&from=roster` and the screen
    leaves with **`replace`, not `back`**, dropping it from history.
    Easy to confuse with §7.64 (rows on the wrong lesson vs *screen* the wrong lesson): with only §7.64 fixed,
    "class A's lesson is untouched" passes while the navigation check fails. (Fixed 2026-07-26.)

66. **A DUPLICATE IN ONE UPSERT MAKES POSTGRES REFUSE THE WHOLE STATEMENT, SO A
    DOUBLY-ENROLLED CHILD WOULD BLOCK ATTENDANCE FOR AN ENTIRE CLASS.**
    `.upsert(rows, { onConflict: "lesson_session_id,student_id" })` with two rows sharing a key errors:
    `ON CONFLICT DO UPDATE command cannot affect row a second time` — shown only as "Failed to save attendance".
    The roster is built from enrolment ROWS matched by DATE SPAN (not `is_active`), and unenrol/re-enrol keeps
    history (PRD §11.5), so overlapping spans list a child twice. `mergeRoster` now dedupes `activeStudents`;
    `attendanceCompleteness.ts` (`studentsEnrolledOn`) always did — the §7.18 asymmetry.
    **THIS IS A LATENT HAZARD, NOT AN OBSERVED INCIDENT** — `group by student_id, class_id having count(*) > 1`
    returned zero rows on production (the real cause was §7.67); only a hand-written data fix could create
    overlapping spans.
    `is_active` readers cannot hit it (`one_active_enrolment_per_student` partial unique index); only span readers
    can, so the guard belongs in `mergeRoster`, not the call site. Audit:
    `grep -rn "enrolled_at" SwimSyncApp/app SwimSyncAdmin/app | grep -v is_active`
    (Fixed 2026-07-26.)

67. **A `.upsert()` WHOSE ROWS HAVE DIFFERENT KEYS SENDS `NULL` FOR THE MISSING ONES — NOT
    THE COLUMN DEFAULT — SO ONE PARTIALLY-MARKED LESSON BECAME PERMANENTLY UNSAVEABLE.**
    supabase-js builds `columns=` from the **union** of keys; PostgREST's `json_populate_recordset` gives an omitted
    key **NULL** — the DEFAULT never applies. `...(state.existingId ? { id: state.existingId } : {})` on a
    partially-marked lesson inserted `id = NULL`: `23502 null value in column "id" of relation "attendance" violates
    not-null constraint`, failing the whole one-upsert save, so the lesson could never be completed, and stranding the coach
    (`handleSave` returns early).
    **If one date fails and its neighbours do not, compare what already exists on those dates** (see §7.66).
    **`id` was never needed** — the UNIQUE `onConflict: "lesson_session_id,student_id"` matches; existing rows keep
    their id, new rows take the default. `existingId` plumbing removed, incl. `attendanceBulk.ts` (its "update in
    place" comment — it never did).
    **The rule: build every upsert row from one object literal with no conditional keys.** A genuinely optional
    column is sent as explicit `null`. `lib/attendancePayload.ts` owns this; `hasUniformKeys()` asserts it.
    (Fixed 2026-07-26.)

68. **"FULLY MARKED" MEANS TWO DIFFERENT THINGS TO INVOICING AND TO A COACH'S SCREEN, AND
    ONE OF THEM IS LOAD-BEARING FOR MONEY.**
    `isLessonFullyMarked([], undefined)` returns **true** — correct for billing, which must not block a month on a
    lesson nobody was expected at; `unmarkedDates()` (§8.15) and the engine's month seal (§8a) rely on it. On a card
    it is a lie: an empty roster shows green "Marked".
    **The tempting fix is to change the shared helper. Do not.** It is duplicated in `SwimSyncAdmin` and the Deno
    engine, has a drift test, and changes which months invoice for every tenant.
    **The rule: a display concern gets solved in the display layer.** `lib/attendanceSummary.ts` returns a distinct
    `no-students` state checked FIRST; `attendanceCompleteness.test.ts` pins the vacuous `true` and says why.
    **The button:** only `complete` may quieten "Mark Attendance" — written `kind === "complete"`, never
    `kind !== "unmarked"` — so new states inherit the LOUD button; a lesson that never gets marked blocks the
    month with no override. Encode an asymmetric-cost default; don't rely on the next reader noticing it. (2026-07-26.)

69. **A DISPLAY FILTER MUST NOT BE REUSED AS A DESTRUCTIVE-ACTION GUARD.**
    The Swimming Levels *Students* column rightly counts only **active** children, but the level's **removal
    warning** must count everyone: `students.level_id` is `ON DELETE SET NULL`
    (`20260719001800_tenant_levels.sql:70`), so removal never errors — it silently blanks the level for departed children too.
    **The rule: the filter that answers "what should I show?" is not the filter that answers "what will this
    destroy?"** Check what the CONSTRAINT reads. `lib/studentCounts.ts` keeps both numbers. Caught one line from
    shipping by a before/after diff of the modal text. (2026-07-26.)

70. **A CLIENT-SIDE `.length` IS SILENTLY CAPPED AT `max_rows = 1000`, SO IT IS THE WRONG WAY
    TO COUNT ANYTHING.**
    PostgREST returns fewer rows with no error. Use `.select("id", { count: "exact", head: true })`. The admin
    Dashboard does; **the Students page deliberately inherits the ceiling** (an unpaginated client-side list), so
    the two must not be "tidied" into consistency. (2026-07-26.)
    - **Do not talk yourself out of it with a steady-state argument.** `markable_floor` follows `billing_periods`
      only once a business has billed; otherwise it falls back to tenant **`created_at`** (`20260806000200`), so a
      never-billed school carries months of lessons. Where a head count will not do, use an explicit `.limit()`
      BELOW the cap and render something loud when a result hits exactly that length — a silently short
      "still needs marking" list reads as *up to date*. (2026-08-08.)

71. **`w-full` ON A TABLE CELL IS A *PREFERRED* WIDTH, NOT A FLOOR — SO THE COLUMN YOU GROW
    IS THE COLUMN THAT GETS CRUSHED.**
    When `w-px whitespace-nowrap` columns over-subscribe the table, the `w-full` column absorbs the entire shortage
    (admin Classes at 1600px: `Class Name` at 110px, narrower than `Day`). Keep such a column `nowrap` so its
    min-content is a floor and the card scrolls; prefer one `[&_th:last-child]:w-full` on the table over a
    per-table prop (which needs a call-site test for tables nominating none). Only measurement finds this —
    `getBoundingClientRect()` per column in Playwright; the markup was correct. (2026-07-26.)

72. **§7.31 REFINED: NEXT.JS CODE-SPLITS PER ROUTE, SO GREPPING THE WRONG PAGE'S CHUNKS
    REPORTS "NOT DEPLOYED" FOR A BUILD THAT IS ALREADY LIVE.**
    `/login`'s HTML never references `/attendance`'s chunk (tell: the chunk hash never changed).
    - Fetch **the route you changed** and grep
      `_next/static/chunks/app/(admin)/<route>/page-*.js`.
    - A **shared** component/lib lands in a common chunk (`582-*.js`, `789-*.js`) — search every chunk the page
      references.
    - A compiled **CSS** rule (`th:last-child{width:100%}`) in the stylesheet is stronger evidence than a class name
      in markup.
    The Expo app serves one `entry-*.js` bundle, so §7.31's original recipe works there. (2026-07-26.)

73. **AN UNORDERED `LIMIT 1` OVER A SHARED TABLE IS A BUG THAT CANNOT FIRE UNTIL A SECOND ROW
    EXISTS — AND THEN IT PICKS THE WRONG TENANT.**
    `fixtures-student-identity.sql` did `SELECT id INTO v_tenant FROM tenants LIMIT 1` then took the class by
    title; once `fixtures-phase4-billing.sql` added 'Harbour Swim Club', `enforce_enrolment_tenant()` refused with
    `cross-tenant enrolment refused`. Tell: nothing changed in the failing file — another fixture started working, which is why it had never been seen
    before.
    - **`LIMIT 1` with no `ORDER BY` has no defined row**, and can change after vacuum/index/plan changes.
    - **Derive, don't re-look-up:** `SELECT id, tenant_id INTO v_class, v_tenant FROM classes WHERE title = …`.
      Adding `ORDER BY` only makes the wrong answer *stable*.
    - Same shape as §8.19's `.order("id").limit(500)`. Audit with
      `grep -rn "LIMIT 1" .claude/skills/run-ui-playwright/drivers/fixtures-*.sql` — "is there more than one row
      this could match, ever?"
    Caught by the pass-2 stacked check. (Fixed 2026-08-01.)

74. **AN "EMPTY STATE" ASSERTION MUST CLAIM THE SIBLING STATE IS *ABSENT*, NOT ONLY THAT ITS
    OWN STRING IS PRESENT — THE PREVIOUS SCREEN IS STILL MOUNTED UNDERNEATH.**
    Parent Attendance's *"No lessons marked yet"* vs *"No lessons have taken place yet"* mean opposite things (PRD
    §5.1). `/No lessons marked yet/.test(text)` can pass on the other child's still-mounted panel (§7.10/§7.58) —
    the §8.19 vacuous-pass shape.
    - **Assert presence AND sibling-absence** for any mutually exclusive pair.
    - Assert the **selected entity's name** is on screen first, so a mis-tap fails loudly.
    - Failure detail should distinguish "expected sentence absent" from "BOTH sentences on screen".
    Applied in `verify-attendance-guard.mjs` (absorbed `verify-attendance-window.mjs`). (2026-08-01.)

75. **A DRIVER THAT DOES `.first()` ON A LIST IT DOES NOT CONTROL SCHEDULES AGAINST THE WRONG
    ROW — AND THE CHECK NEXT TO IT KEEPS PASSING WHILE THREE OTHERS GO RED.**
    `verify-attendance-guard.mjs`'s `getByText("Extra lesson").first()` hit another class once the fixture had two
    (14/14 → 10/14). *"admin can schedule an extra lesson"* still passed (it only checked `Scheduled for`); the DB
    checks by `class_id` failed. A UI assertion that does not name its entity cannot tell "worked on something else".
    - **Scope to the row**: `locator("tr", { hasText: <title> }).getByText("Extra lesson")`.
    - **Assert the dialog names the entity** (`Extra lesson — <class>`).
    - §7.73 in the UI layer: never index into a list whose length you do not control.
    Change the fixture FIRST and re-run the **unchanged** driver to isolate the suspect. (2026-08-01.)

76. **A BARE `as SomeType[]` ON AN RPC RESULT DOES NOT CHECK ANYTHING — RENAME A COLUMN AND
    THE UI RENDERS NOTHING, FOREVER, WITH NO ERROR.**
    `platform_tenant_overview()` returns `kind`/`coaches_without_rate`; the page declared `shape`/`staff_without_rate`
    via `setTenants((data ?? []) as TenantRow[])`, so the Shape column was blank and the unpaid-staff-coach badge
    (`undefined > 0`) had **never rendered once** (found 2026-08-01). Both failures look like "nothing to report".
    - **Never `as` an RPC result.** Match the migration's `RETURNS TABLE` names, or map field-by-field so a rename
      is a compile error.
    - Durable fix: generated types (`BACKLOG.md` → *Generate real Supabase `Database` types*).
    - **Durable fix shipped (Wave 8, 2026-10-06, §8.141):** both clients are `createClient<Database>`; a dao's row type
      is derived from its own select (`DataOf<typeof fetchX>`), so a renamed column is a compile error; `jsonb` RPC/
      column results narrow once through `fromJson` (ARCHITECTURE §6ag). G6 keeps the casts from growing back.
    - **Audit:** `grep -n "as [A-Z][A-Za-z]*\[\]" **/*.tsx` and check every hit against its RPC.
    - Sibling: **supabase-js infers a to-one embed as an ARRAY while PostgREST returns an OBJECT**
      (`profiles!inner(role)` → `"profiles": {"role": "tenant_admin"}`). Avoid `as unknown as T`; accept both shapes
      and normalise.
    (2026-08-01.)

77. **A TENANT ADMIN READS A PARENT'S PROFILE (NAME, PHONE) ONLY IF THAT PARENT HAS A CHILD
    IN THE TENANT — `parent_tenants` MEMBERSHIP ALONE IS NOT ENOUGH.** `profiles_select`'s admin arm goes through
    `tenant_serves_parent()`, requiring a `parent_students` → `students` chain into the caller's tenant. A
    membership with no child renders "—" and no phone everywhere, silently (found 2026-08-02 by
    `verify-payment-collection.mjs`).
    - When an admin page shows "—" for a parent who exists, check the CHILD link before suspecting the fetch.
    (2026-08-02.)
    - **PARTLY SUPERSEDED 2026-09-26 (`20260926000100`):** an ADMIN now also reads a member's `parents` +
      `profiles` rows through the membership alone (`tenant_admin_has_member()`). Still true: a COACH needs the
      child, and `parent_students` is NOT widened — a screen that reaches the parent THROUGH the child link
      (e.g. the parent-contact modal) still shows nothing for a childless member.

78. **A FUNCTION CALLED ONLY BY A `SECURITY DEFINER` TRIGGER SHOULD BE REVOKED FROM
    *EVERYONE* — INCLUDING `service_role` — AND THE TRIGGER FUNCTION ITSELF MUST STAY
    DEFINER, OR PRODUCTION BILLING DIES AT FIRST INSERT.** `next_invoice_ref()` is executable by nobody; it is reached only
    via DEFINER `assign_invoice_public_fields()` (no EXECUTE check when *firing* a trigger). Two standing prohibitions (20260802000600): do NOT "clean up" the DEFINER on the trigger
    function, and do NOT "fix" a future permission error on `next_invoice_ref` by granting — that error means the
    DEFINER hop was flattened. pgTAP's service_role INSERT is the tripwire. (2026-08-02.)

79. **A DRIVER WITH NO `check()` CALLS AND A SWALLOWING `catch` IS A SCREENSHOT SCRIPT,
    NOT A TEST — IT REPORTS GREEN FOREVER.** `verify-coach-billing.mjs` had zero assertions, a swallowing
    `catch`, and no exit code (deleted 2026-08-02).
    ⚠ **THE FIRST DETECTOR WRITTEN FOR THIS WAS WRONG** — grepping for `check(` falsely flagged
    `verify-tz-saturday.mjs` (filed in `BACKLOG.md` as "can never fail"; it ran 5/5 with a correct exit code,
    2026-08-03). Grep for the *property*, never for a naming convention:
    ```bash
    cd .claude/skills/run-ui-playwright/drivers
    # A driver with no non-zero exit path cannot report failure, whatever it prints.
    for f in verify-*.mjs; do grep -q "process.exit" "$f" || echo "CANNOT FAIL: $f"; done
    ```
    **A heuristic about test quality must be confirmed by running the test.**
    **The subtler half:** `finally { … process.exit(passed === results.length) }` hides a crash — four checks in
    `verify-stale-screen.mjs` threw, never entered `results` (a counter cannot report an assertion never made), and the run printed "18/18" and exited 0. **`catch`
    the exception and record it AS A FAILED CHECK** (pattern in `verify-stale-screen.mjs` and
    `verify-tz-saturday.mjs`; copy it). Also, both mutation-proven 2026-08-03: **close the browser in `finally`**,
    and **treat a run that asserted *nothing* as a failure** — `process.exit(results.length > 0 && passed ===
    results.length ? 0 : 1)`. See §8.20–§8.22. (2026-08-02, corrected 2026-08-03.)

80. **SWITCHING TABS DOES NOT UNWIND A TAB'S STACK, AND THREE OF THE FOUR OBVIOUS WAYS TO
    UNWIND IT YOURSELF SILENTLY DO NOTHING.** After §7.65, **Classes** still landed on the last marked lesson. Fixed in `(coach)/_layout.tsx` with a `tabPress`
    listener. What did NOT work:
    - `navigation.navigate("classes", { screen: "index" })` — no-op.
    - `StackActions.popToTop()` on the child stack — never fires: expo-router leaves nested navigator `state:
      undefined` in `navigation.getState().routes` (expo-router 4 / RN 0.76).
    - `router.dismissAll()` — `router.canDismiss()` is **`false`** for a tab's nested stack.
    - ✅ `router.replace("/(coach)/classes")`, **deferred by a macrotask** — at `tabPress` you are still on the
      outgoing tab.
    **Two standing prohibitions.** Do NOT move this to `useFocusEffect` or `unmountOnBlur`: both fire on
    programmatic entry and would kill Today's "Mark Attendance" push. Do NOT verify by unit test or deep link —
    only in-app navigation reaches router state (§7.65). `verify-stale-screen.mjs` covers both directions.
    (2026-08-02.)

81. **EXPO'S DEV SERVER CACHES THE ROUTE MANIFEST, SO A RENAMED ROUTE FOLDER LEAVES A GHOST
    TAB AND EVERY DRIVER AGAINST IT IS MEASURING THE OLD APP.** After `git mv app/(coach)/billing app/(coach)/pay`
    the tab bar held a ghost `/billing` beside `/pay`. **Whenever you add, delete or
    rename a file under `app/`, restart Metro with `npx expo start --clear`** (full restart, not refresh) before
    trusting any driver; if a route behaves as though your change never landed, check the manifest:
    `page.evaluate(() => [...document.querySelectorAll("a")].map(a => a.getAttribute("href")))`.
    (2026-08-02.)

82. **`GRANT … TO authenticated` WITHOUT `REVOKE … FROM PUBLIC` LEAVES `PUBLIC` UNDERNEATH,
    AND THE MIGRATION READS AS THOUGH IT DIDN'T.** `CREATE FUNCTION` grants `EXECUTE` to `PUBLIC` by default; an
    explicit grant only adds beside it. §7.39's sibling, but visible locally in `pg_proc`.
    - **It was live:** `next_credit_note_ref(uuid)` (SECURITY DEFINER, WRITES the counter) had no ACL; an anon
      `POST /rest/v1/rpc/next_credit_note_ref` returned `CN-2026-0001`. Fixed 2026-08-04 (`20260804000200`):
      granted to **nobody** (callers are definer functions).
    - **Copying a function does not copy its ACL** — `next_invoice_ref` (20260802000600) had correct grants; the
      original never did.
    - Named-function grant tests cannot catch unnamed functions. `supabase/tests/function_grants.test.sql` asserts
      over `pg_proc` — *"no function in `public` grants EXECUTE to anon"* — and caught `package_live_balances`.
    - Prod 2026-08-04: 49 anon-executable functions before, 18 after — all trigger/event-trigger functions (Postgres
      never privilege-checks them against the writing role; PostgREST does not expose them). (2026-08-04.)

83. **RETIRED 2026-12-14 with the user's yes — restates CLAUDE.md's rule "read a function's body from the database" (stub of §7.40) (`docs/plans/GOTCHA_TRIAGE.md`).** **↪ Folded into §7.40 (2026-09-25)** — a repeat of that lesson; its unique detail now lives there.

84. **`supabase start` DOES NOT START THE EDGE RUNTIME HERE, SO ANY DRIVER TOUCHING THE
    PUBLIC INVOICE PAGE FAILS LOOKING EXACTLY LIKE A PRODUCT BUG.** `supabase_edge_runtime_SwimSync` sits under
    **Stopped services**; `verify-payment-collection.mjs` failed four public-page checks on a **503** from
    `/functions/v1/public-invoice` (same shape as §7.56).
    - Confirm: `curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:54321/functions/v1/public-invoice?token=<any>"`
      — **503** means nothing is served.
    - Fix: `supabase functions serve public-invoice --env-file supabase/functions/.env
      --no-verify-jwt`, then re-run (19/19).
    - The driver's setup notes do not mention the edge function. (2026-08-04.)
    - **Hit again (2026-11-11, §8.159) — in CI, intermittently.** Five nightlies (2026-10-30 → 11-08) on ONE
      unchanged commit answered 503 on `/functions/v1` for the whole sweep; the same five drivers went red each
      time (`app-money`, `payment-collection`, `referrals`, `smoke-app`, `trial-onboarding`) and read as product
      bugs ("Package not found"). Not the Docker rate limit (two reds had none). The workflow started
      `functions serve` in the background and never checked it, and `functions.log` was not uploaded, so the
      cause left no trace. **Promoted to a CHECK:** `ui-drivers.yml` *Wait for the edge runtime* probes
      `public-package` with a dummy token (its own `404 not_found` = serving), restarts once, else fails with
      `edge runtime never came up`; *Keep the edge-runtime log* uploads `functions.log` + an end-of-run probe.
      Root cause still unknown — read that log on the next occurrence.

85. **`ALTER DEFAULT PRIVILEGES … IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`
    SUCCEEDS AND DOES NOTHING.** Two mechanisms hand a new function to `anon`:
    - **(a) an explicit `pg_default_acl` grant** (cloud: `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA
      public GRANT ALL ON FUNCTIONS TO anon`). A per-schema revoke works.
    - **(b) Postgres' built-in `EXECUTE TO PUBLIC`** — **GLOBAL and not stored anywhere**, so a schema-scoped
      REVOKE changes no row. (b) made `next_credit_note_ref` reachable **locally** (§7.82).
    - **Measured, local (2026-08-04):**
      ```
      IN SCHEMA public REVOKE … FROM PUBLIC → default row UNCHANGED, new fn anon_can = true
      (no IN SCHEMA)   REVOKE … FROM PUBLIC → new row (global)={postgres=X/postgres},
                                               new fn acl={postgres=X/postgres}, anon_can = false
      ```
    - **Use the global form, scoped by ROLE:** `ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON
      FUNCTIONS FROM PUBLIC` (`20260804000400`); `supabase_admin`'s `extensions` functions keep their defaults.
    - **Mutation-test a probe before believing it** (the migration's `DO` blocks `RAISE` if `anon` can reach a
      throwaway object). A self-check you have never seen fail is a decoration.
    - **Consequence:** a new function in `public` is callable by **nobody** until its migration grants it — a
      forgotten `GRANT EXECUTE … TO authenticated` is a loud `permission denied for function`. (2026-08-04.)

86. **A `WITH CHECK` THAT ONLY ASKS "IS THIS ROW MINE?" IS NOT AN AUTHORISATION CHECK — IT
    MUST ALSO ASK "AM I ENTITLED TO THE THING IT POINTS AT?"** Both halves of a join table are a claim; it shipped
    twice in `20260718000900`.
    - **Reproduced 2026-08-04 with a real anon-key session**, closed by `20260804000500`:
      ```
      POST /rest/v1/parent_tenants  {parent_id: <own>, tenant_id: <any>}  → 201
      POST /rest/v1/parent_students {parent_id: <own>, student_id: <any>} → 201
      PATCH /rest/v1/students?id=eq.<uuid> {full_name, is_active}         → 200
      ```
      Signup is open: anyone could join a business without a join code, attach to any child (bypassing §8.12's
      claim flow), then edit it via `parent_owns_student()`.
    - The original comment assumed the app resolves the code first. **RLS never sees your UI.**
    - Forged membership exposed the business row **including its `join_code`**, PayNow details and coach contacts;
      `stranger_isolation.test.sql` sweeps the catalogue rather than naming tables.
    - Mitigating: student UUIDs are **not enumerable**.
    - **Correct pattern — copy `parent_packages_insert`:** `can_admin_tenant(tenant_id) OR (parent_id =
      current_parent_id() AND parent_in_tenant(tenant_id))`. Both halves.
    - **The fix was to DELETE the policies.** Clients only SELECT; writers are SECURITY DEFINER functions owned by
      `postgres` (`join_tenant_by_code`, `add_child_or_claim`, `link_invited_parent`, `merge_students`,
      `undo_student_claim`) that bypass RLS and never consult `authenticated`'s grants. **Check for a definer RPC
      before narrowing a policy.** (2026-08-04.)

87. **`authenticated` NOW HOLDS A TABLE PRIVILEGE ONLY WHERE A POLICY COULD PERMIT IT, AND
    THE SHORTCUT ROUND THAT RULE IS THE ONE THING CI IS WATCHING FOR.** `20260804000600` revoked everything and
    granted back a whitelist derived from `pg_policies` (50 of 148 pairs had no policy).
    - **Deliberate consequence:** a new table is reachable by **nobody** until its migration grants it, and **a
      migration that adds a policy must add the matching `GRANT`**. `GRANT ALL ON ALL TABLES … TO authenticated`
      is the failure mode: `table_grants.test.sql` assertion 2 goes red on any privilege no policy permits.
    - **Scope the invariant to `authenticated` and `anon` ONLY** — `service_role` bypasses RLS (grants are its
      gate), `postgres` owns the tables; a test red against a correct DB gets disabled.
    - **The §7.85 trap does NOT apply to tables. Do not add `… REVOKE … FROM PUBLIC` here** — a new table carries
      **no** PUBLIC grant, so `FROM authenticated` suffices.
    - **`REVOKE ALL ON ALL TABLES` also hits views/matviews, which a policy-derived whitelist cannot see** —
      stripped of every grant and never granted back; the
      migration `RAISE`s if one appears in `public` — extend the derivation then.
    - The migration proves its whitelist both ways, so a typo'd `GRANT` aborts `db push` on **production**.
      (2026-08-04.)

88. **A WRITE THAT RLS USED TO DENY *SILENTLY* NOW RAISES `42501`, AND THAT CHANGES
    OBSERVABLE BEHAVIOUR — INCLUDING IN TESTS THAT WERE ASSERTING THE SILENCE.** With no policy an `UPDATE` matches
    zero rows; with the *grant* gone too (`20260804000600`) it throws.
    - An error aborts the transaction, so read-it-back tests (`constraints.test.sql`) must be rewritten; the loud
      form is better — a zero-row `UPDATE` looks like success.
    - **Before shipping a grant narrowing, cross-check every client write verb against the whitelist** (unit tests
      run as `postgres`):
      ```bash
      grep -rn 'from("<table>")' -A 4 --include="*.ts" --include="*.tsx" SwimSyncApp SwimSyncAdmin
      ```
      (`.delete()` on `tenants` is `createAdminClient()` = `service_role`, untouched.) **The UI drivers are the
      real proof** — only real signed-in users through PostgREST exercise a grant. (2026-08-04.)

89. **DEFAULT PRIVILEGES ARE A GRID — ROLE × OBJECT TYPE — AND CLOSING IT IN PIECES LEAVES
    A CELL OPEN THAT NO PROBE IS LOOKING AT.** Found only by dumping production after deploy:

    | migration | closed | left open |
    |---|---|---|
    | `20260804000400` | functions ← `anon`, and `PUBLIC` globally | **functions ← `authenticated`** |
    | `20260804000600` | tables, sequences ← `authenticated` | **functions ← `authenticated`** |
    | `20260804000700` | functions ← `authenticated` | — |

    - Each probe tested only its own diff, so all passed while cloud kept
      `ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON
      FUNCTIONS TO "authenticated"`.
    - **The dangerous direction of the §7.39 split:** local has no such row (loud), prod silently EXECUTE-able by
      every signed-in user — §7.82 with `authenticated` for `anon`, and **signup is open**.
    - Nothing was over-granted: diff remote vs local authenticated-executable functions (only `rls_auto_enable`
      differed):
      ```bash
      supabase db dump --linked -f /tmp/prod.sql
      grep -E '^GRANT ALL ON FUNCTION "public"' /tmp/prod.sql | grep '"authenticated"'
      ```
    - **Run after any migration that touches privileges** — expect **zero rows**:
      ```sql
      SELECT pg_get_userbyid(defaclrole), defaclnamespace::regnamespace, defaclobjtype, defaclacl
        FROM pg_default_acl
       WHERE pg_get_userbyid(defaclrole) = 'postgres'
         AND (defaclacl::text LIKE '%anon=%' OR defaclacl::text LIKE '%authenticated=%');
      ```
      `table_grants.test.sql` assertion 5 runs locally, where the row never existed; as with
      `function_grants.test.sql` (§7.39), only the remote dump or an apply-time probe checks production. (2026-08-04.)

90. **A SECOND FOREIGN KEY BETWEEN TWO TABLES BREAKS EVERY *BARE* POSTGREST EMBED BETWEEN
    THEM — IN BOTH DIRECTIONS, EVERYWHERE, THE MOMENT THE MIGRATION APPLIES.**
    `tenants.owner_profile_id → profiles` (`20260806000100`) made `.from("profiles").select("tenants(display_name)")`
    ambiguous ("more than one relationship"); `maybeSingle()` read the error as no row, and `/accept-invite` lost
    the business name.
    - Failure at a distance: nothing fails at apply time; only PostgREST reads between that pair break.
    - **Fix with a hint by column**: `tenants!tenant_id(display_name)` (survives constraint renames).
    - Sweep: grep both apps for embeds of either table whose `.from(...)` is the other table of the pair.
    - Found by `verify-tenant-provisioning.mjs` — run drivers before deploying an FK migration. (2026-08-06.)
    - **Folded in from §7.176 (§8.65):** `20260815000600` added two FKs onto `package_products`; PostgREST answers
      **PGRST201 on the WHOLE query**, and two `?? []` call sites rendered empty lists for two days. The blast radius is
      invisible until the data exists. After any FK migration run the ambiguity check (`pg_constraint` grouped by table
      pair, `HAVING count(*) > 1`) and qualify **every** pair at once — PostgREST reports only the first. Check
      `.error` wherever emptiness is a plausible real state.
    - **Now a CHECK:** `supabase/tests/recurring_gotchas.test.sql` #1 goes red on any new table pair joined by two FKs (2026-09-25).
    - **Not every second PATH is a second FK (measured 2026-10-11, §8.146):** `parent_packages.student_id → students`
      plus the many-to-many through `package_applications` did NOT give PGRST201 — a signed-in bare
      `parent_packages?select=students(full_name)` resolved to the direct FK (admin and parent JWT, 200). recurring_gotchas
      #1 stays green (one direct FK per pair). Qualify anyway (`students!student_id`): a later second direct FK flips it.

91. **"NEVER GATE ON ROLE" (§7.19) NOW HAS EXACTLY ONE DELIBERATE EXCEPTION — ADMIN-PANEL
    *ENTRY* — AND ITS SHAPE IS WHAT KEEPS IT FROM RECREATING §7.19. DO NOT "FIX" IT BACK.**
    Since `20260806000100`, login and `RequiresTenant` refuse `coach`/`parent` (a created coach also has a
    `tenant_id`). "Ask *does this account have a business*, never the
    role" still governs **which pages** an admin sees.
    - **Refuse ONLY a resolved profile whose role is affirmatively `coach` or `parent`.** Loading, fetch errors
      and unknown roles must never refuse (that locked the real coach out of production once).
    - Head comments in `lib/adminNav.ts` and `components/RequiresTenant.tsx` carry the two-question split; if
      either says "never role" again, the gate was reverted. `verify-admins.mjs` pins the refusal;
      `verify-tenant-admin.mjs` pins that the production admin shape still enters. (2026-08-06.)
    The private coach passes both gates: their role IS `tenant_admin`.

92. **POSTGRES DECIDES REGEX GREEDINESS FOR THE *WHOLE* EXPRESSION FROM ITS **FIRST**
    QUANTIFIER — SO A `.*?` AFTER A GREEDY `\s*` IS GREEDY, AND IT WILL EAT YOUR WHOLE
    FUNCTION BODY.** Unlike PCRE/JS/Python/Perl.
    - In `20260806_markable_floor_DOWN.sql`,
      `regexp_replace(def, '\s*IF p_session_date < markable_floor\(v_tenant\) THEN.*?END IF;', '', 'ns')` ran to the
      **LAST** `END IF;` and deleted all three of `book_trial()`'s other refusals.
    - **Do not fix it by making the first quantifier lazy** (`\s*?`) — a one-character difference nobody reviews.
      Prefer an exact literal `replace()` or line-wise removal anchored on a marker (both used in that file).
    - Second-order trap: the literal `replace()` failed because box characters (`──`) do not survive retyping —
      loudly, which is why it did not ship. (2026-08-07.)

93. **A ROLLBACK FILE THAT HAS NEVER BEEN EXECUTED IS NOT A ROLLBACK PLAN. RUN IT, AGAINST
    A REAL APPLY, BEFORE YOU SHIP THE THING IT ROLLS BACK.** §7.92 and its sequel were only findable this way.
    - The committed-rollback pattern (`20260804_authenticated_grants_DOWN.sql`) is right; **Committed ≠ verified.**
    - After `supabase db reset`, run the DOWN file, then diff `pg_get_functiondef()` for every function it touches
      against pre-migration definitions. `20260806_markable_floor_DOWN.sql` restores all five **byte-identically** —
      which surfaced lost comments (the §7.38 seam note, §7.57's upsert-fires-BEFORE-INSERT warning).
    - Then re-run the **pre-migration** test file under the rolled-back schema (`attendance_window.test.sql` still
      31; the new feature's file fails wholesale).
    - Budget: three `supabase db reset` cycles, ~ten minutes. (2026-08-07.)
    - **A DATA-only DOWN (a re-INSERT of a deleted row) must restore PROD's value — read it with
      `supabase db query --linked` BEFORE the push — not the seed's.** The local rehearsal cannot catch this:
      local holds the seed, so a DOWN that re-inserts the seed goes red/green/red/green perfectly. Found in
      review on `20260925000200` (prod held `false`, the seed `true`). (2026-09-25, §8.124.)

    - **Hit again (2026-10-11, §8.146) — the DOWN was unrunnable by construction.** Single-child packages' DOWN, written to
      the plan, refused "while any `student_id IS NOT NULL` row exists" — but the UP pins shared↔one-child for every role,
      so a cancelled one-child row can never be cleared and the rollback could never run after the first sale. The
      rehearsal with rows held caught it; it now refuses on active/pending only. Rule: **a DOWN's refusal must be
      satisfiable under the UP's own pins** — rehearse it with the blocking rows present, then removed.
94. **`CURRENT_DATE` IN A FUNCTION IS THE *SESSION'S* TIME ZONE — UTC ON THIS SERVER — SO IT
    IS §7.7 WITH THE DATABASE HOLDING THE WRONG CLOCK. USE `today_sg()`.** Clients are already
    correct (`todayInSg()`); the database end was never audited.
    - **Where it bit (live three weeks):** `set_class_terms()` refused `v_from > CURRENT_DATE`;
      00:00–08:00 SGT **every class edit failed** with `P0001: terms cannot start in the future`.
      `sync_class_display_price()` showed today's rate only from 08:00. Both fixed in `20260807000100`.
    - **Why 14 tests missed it:** the RPC, `class_terms.test.sql` and `verify-class-terms.mjs` all
      said `CURRENT_DATE`, so they agreed with the bug. When a date is involved, ask whether the
      test computes it INDEPENDENTLY.
    - **Test date guards AT the boundary (`today_sg()`, `today_sg() + 1`), never at a comfortable
      distance from it** — the old test used `CURRENT_DATE + 30`, future under any clock.
    - `class_terms.test.sql` asserts over `pg_proc` that **no** function in `public` matches
      `CURRENT_DATE` or `now()::date` — the only deterministic one of the three checks.
    - **A green suite proves the code worked AT THE TIME IT RAN.** The 04:00 SGT nightly found it;
      evening manual runs were green and §8.30 recorded the pipeline healthy. (2026-08-07.)

95. **A SCREEN THAT STORES AN ABSOLUTE DATE IN `useState` AT MOUNT GOES STALE ON A
    LONG-LIVED PWA — HOLD AN OFFSET FROM TODAY, NOT A DATE.** A new axis on §7.7: a **frozen**
    clock. `useState(startOfWeek(todayInSg()))` evaluates once; across Sunday→Monday on the coach
    PWA the TODAY section vanishes and the header reads "Last week".
    - Fix: store `weekOffset: number` and derive `addDays(startOfWeek(todayDate), weekOffset * 7)`
      every render from the screen's `todayDate`; `weekOffset === 0` always means "this week".
    - Looks like "nothing today" and no Playwright run crosses midnight, so coverage is
      `lib/scheduleWeek.test.ts`'s "offset 0 self-corrects across a Sunday->Monday boundary".
      Found in plan review. (2026-08-08.)

96. **DE-DUPLICATING BETWEEN TWO SECTIONS MUST HAPPEN WHERE BOTH ARE *RENDERED*, NEVER
    WHERE ONE IS *FETCHED*.** Filtering today's unmarked lesson out of NEEDS MARKING inside async
    `loadData` couples it to render-time `showsTodaySection`: a week-arrow re-render left today's
    lesson in neither TODAY nor NEEDS MARKING — unmarkable, and the month blocks at invoice time.
    - Derive both in one render — `needsMarking.filter(i => !(showsTodaySection && i.date === todayDate))`.
    - Same rule, second instance: an unmarked past lesson showed under both NEEDS MARKING and DONE
      because week buckets didn't subtract the nag list. (2026-08-08.)

97. **A PERFORMANCE FIX THAT ADDS A DATE FILTER TO A QUERY FEEDING A COMPLETENESS CHECK IS
    A BILLING CHANGE.** §7.18's sibling. Bounding the coach screen's `trial_bookings`/
    `makeup_bookings` queries to the **visible week** is wrong: they feed `expectedStudentsOn()`
    for the **floor-scoped** backlog, so a trial-only lesson drops out of needs-marking while the
    engine still refuses to close the month.
    - Bound such queries to the **union** of every range they serve, say so in a comment at the
      query, and prove it by narrowing on purpose and watching a trial-only past lesson vanish (§7.25).
    - `bookedHere.size` also keeps a class with **no enrolments but a booking** in the loop; an
      over-narrow bound drops the class too. (2026-08-08.)

98. **A DRIVER HELPER THAT WALKS UP THE DOM MUST PRESS ONLY ON A *UNIQUE* MATCH, AND TWO
    DRIVERS' COPIES OF "THE SAME" HELPER MAY NOT BE THE SAME.**
    - **The walk.** `pressClassButton` climbing too far reaches the section wrapper, where `find`
      returns another card's button. Collect **all** matches per level; press only on exactly one.
      On Schedule a class appears twice (NEEDS MARKING and TODAY), so try **every** occurrence.
    - **The consolidation.** `verify-stale-screen.mjs` filtered `pressByText` to the VISIBLE
      screen; `verify-attendance-guard.mjs` deliberately did **not** — it deep-links, and session
      restore leaves the screen under test inside an `aria-hidden` subtree. Merging to visible-only
      turned two checks red. The shared helper takes `includeHidden`, defaulting to filtered.
    - **`document.body.innerText` contains the screens you left** — use `visibleText()`.
      `verify-stale-screen.mjs:437`'s `/today\s*·/i` on Classes was satisfied by the mounted
      Schedule screen's `TODAY · <date>`. (2026-08-08.)

99. **RETIRED 2026-12-14 with the user's yes — a correction, nothing to enforce: nested touchables do not double-fire on RN-web (verify-parent-pay-claim 16/16 re-nested) (`docs/plans/GOTCHA_TRIAGE.md`).** **A NESTED `TouchableOpacity` DOES NOT DOUBLE-FIRE ON RN-WEB — THE PRESS STOPS AT THE
    INNERMOST VIEW.** A correction: plan review predicted PayNow / "I've paid" buttons inside the
    invoice card's touchable would also fire its `router.push` after `confirmAction`'s blocking
    `window.confirm` (`lib/confirm.ts`).
    - **Tested:** buttons deliberately re-nested, `verify-parent-pay-claim.mjs` still 16/16. The
      responder goes to the **innermost** view and does not propagate to ancestor Touchables, so the second handler never runs.
    - The action row stays a SIBLING of the touchable (robust to RN-web upgrades), but comments no
      longer claim double-fire, and the "one dialog / no navigation" checks are **outcome guards,
      not the nesting guard** — re-nesting can't turn them red, so per §7.25 they aren't that coverage.
    - §7.83's lesson: run one cheap experiment before designing around a filed mechanism. (2026-08-08.)

100. **A DRIVER THAT SELF-SKIPS ON A DATE CONDITION REPORTS *PASS* WHILE ASSERTING NOTHING —
    AND `new Date()` IN CI IS UTC, SO IT SKIPS ON THE WRONG DAYS.** `verify-trials.mjs` exited
    **0** ("SKIP  today is not a lesson day") off Saturdays, reading the day via
    `new Date().toLocaleDateString("en-SG", …)` with **no `timeZone`**.
    - **§7.7 on the DRIVER's side** (clients use `todayInSg()`, `today_sg()` after §7.94); drivers were never audited. The
      nightly cron `0 20 * * *` (04:00 SGT) runs on the **PREVIOUS UTC day**, so any driver asking
      "what day is it" is wrong for the whole run.
    - **The skip hid a two-week break:** since §8.12 made a parent's phone mandatory (2026-07-26),
      the driver never filled the phone or reached `book_trial()`, yet every sweep counted `trials` PASS. **A driver
      that can skip must say what it skipped; a sweep's PASS is only worth the checks it ran.**
    - **Fix the axis:** compare **ISO option values** against
      `toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" })` — never rendered labels.
      Better: remove the condition — it now marks via floor-scoped NEEDS MARKING, every day.
    - **Related:** the class ROSTER gates "Mark Attendance" on `activeStudentIds.length > 0`
      (**enrolments only**), so a guest-only lesson shows no button there; the Schedule tab uses
      `expectedStudentsOn()` (counts bookings). Test guest-only lessons via Schedule. (2026-08-09.)
    - **A `/g` RegExp reused across elements carries `lastIndex` between `.test()` calls**, so the second
      element can fail to match text the first one matched. Caught in review of this fix; build the RegExp
      per call, or drop `g` for a boolean test. (Promoted from the §8.35 ledger row, 2026-09-27.)

101. **ON A SHARED DATABASE, `nth(n)` IS A DATA-CORRUPTION BUG, NOT A BRITTLE-SELECTOR
    NIT — IT WRITES TO A ROW YOU DO NOT OWN, AND THE TEARDOWN THEN DESTROYS THAT ROW'S
    DATA.** `verify-levels.mjs`'s `page.locator("select").nth(2)` assumed seed ordering;
    `fixtures-levels-table.sql`'s `LvlTbl Child …` rows shifted it, the driver set and then
    deleted a level on another child, and `ON DELETE SET NULL` (§7.69) blanked it silently —
    `LvlTbl` children with a level went 3 → 2 while the driver stayed green.
    - **The dependency is the bug:** `nth(n)` over a fixture-dependent list is §7.55 in a locator.
    - **Fix:** `page.getByRole("row").filter({ hasText: "Maya Tan" }).locator("select")` and
      assert match count is exactly 1 before writing. No name to match on is **the** finding.
    - Applies to every driver — the count is `ls drivers/verify-*.mjs`. (2026-08-09.)

102. **A `fixtures-*-teardown.sql` WITH NO `fixtures-*.sql` BESIDE IT IS INVISIBLE TO BOTH
    CI GUARDS.** `check-teardowns.sh` and `check-fixture-roundtrip.sh` both open with
    `for f in fixtures-*.sql; do case "$f" in *-teardown.sql) continue ;; esac` — a teardown is
    only reached as a fixture's sibling, so a lone one is neither required, loaded nor round-tripped.
    - Prefer a driver undoing its own writes **through the UI it already drives**, also run at
      *setup* so a crashed run self-heals — `verify-levels.mjs`'s `cleanupOwnLevels()`.
    - A paired `fixtures-<name>.sql` does buy coverage, but check `run-all-drivers.sh`'s
      `fixture_for()`: its default branch resolves `fixtures-<driver>.sql` by name, silently
      changing what the nightly loads. (2026-08-09.)

103. **A FIXTURE THAT BACK-DATES AN ENROLMENT INVENTS UNMARKED LESSONS, AND UNMARKED
    ATTENDANCE BLOCKS BILLING WITH NO OVERRIDE.** `fixtures-admin-table-geometry.sql` enrolled
    from `markable_floor(tenant)` on a weekly class but marked one lesson; `expectedLessonDates()`
    (`core.ts`) then left the **seed tenant unbillable** on the shared database (§7.55).
    - Neither `run-all-drivers.sh` (resets per driver) nor `check-fixture-roundtrip.sh` (compares
      row counts) catches it.
    - **Rule:** enrol on the date of the lesson the fixture marks, so expected == marked; use the
      marking floor only when the fixture is *about* the floor. Check `is_active` and lesson dates
      in any fixture touching a weekly class. (2026-08-09.)

104. **↪ Folded into §7.38 (2026-09-25)** — a repeat of that lesson; its unique detail now lives there.

105. **A BOUNDARY TEST IS ONLY WORTH THE CASES WHERE THE TWO ANSWERS DISAGREE.**
    `WAVE_1_PLAN.md`'s RISK 6 case `'2025-12-31 23:30:00+08'` → `PKG-2025-…` **passes under the
    bug** — SGT and UTC both say 2025.
    - Discriminating case: **`'2026-01-01 00:30:00+08'`** — red on
      `to_char(NEW.requested_at, 'YYYY')`, green on
      `to_char(NEW.requested_at AT TIME ZONE 'Asia/Singapore', 'YYYY')`, verified both ways.
    - Same lesson as §7.94. Before writing a boundary case, ask **which value would differ if the
      guard were wrong** — if none, it is decoration.
    - SGT family (§7.7): 00:00–08:00 SGT disagrees on the **date**; on 1 January, the **year**.
      (2026-08-09.)

106. **`.select("a, " + "b")` SILENTLY UNTYPES A SUPABASE QUERY — the error names the
    wrong thing.** supabase-js parses the select at the type level and needs a string
    **literal**; `+` widens to `string`, giving
    `Property 'total_value' does not exist on type 'GenericStringError'`.
    - **Rule:** keep a `.select()` on one line, or use a template literal with no interpolation.
      Do not "fix" a `GenericStringError` by casting the row — that is §7.76 (a renamed field
      reads blank forever). (2026-08-09.)
    - **Hit again (2026-11-12, §8.163):** `package-emails/index.ts`'s referral-reward select was `+`-joined — 10
      errors, unseen since it shipped, because no test imports an Edge Function `index.ts`, so nothing type-checked
      it. **Promoted to a CHECK:** CI `backend-tests` runs `deno check ../*/index.ts` (TESTING §5, Wave 8 list).

107. **`loginExpo` SHORT-CIRCUITS WHEN THE PAGE IS ALREADY SIGNED IN, SO A DRIVER THAT
    CHANGES PERSONA KEEPS THE PREVIOUS USER AND REPORTS SUCCESS.** `authed()` checks only "on
    the app and off /login" (§7.62's fix); it logs `loginExpo -> <current url>` and returns.
    - Symptom is a missing element later — `verify-paynow-fallback.mjs` timed out on
      `waitFor Settings` still logged in as a parent.
    - **Fix:** `page.goto(EXPO + "/login"); page.evaluate(() => window.localStorage.clear());`
      then `loginExpo` (cf. `verify-admins.mjs`'s `freshLogin()`).
    - **Do NOT "fix" this in `lib.mjs`** by comparing the signed-in email: it is shared with every
      worktree (§7.56) and the short-circuit is load-bearing for §7.62's race. (2026-08-09.)

108. **A DRIVER THAT DIES ON `page.goto(admin/login)` WITH A 30s `networkidle` TIMEOUT IS A
    COLD NEXT.JS COMPILE — NOT DRIVER ROT, AND NOT A PRODUCT BUG.** Neither moved (§7.73's
    question): the dev server had never compiled the route and `networkidle` gives it 30 s.
    - **Where it bit (2026-08-09):** `verify-trial-visibility.mjs` check 9, `loginAdmin`
      (`lib.mjs:77`); 11/11 after one curl. Worst on a short `--only` run against a fresh
      `npm run dev` — `run-all-drivers.sh` doesn't restart servers, so sweeps warm themselves.
    - **Fix (before triaging anything):** `curl -s -o /dev/null http://localhost:3000/login`
      and re-run. If it passes, it was this. Only then reach for §7.73.
    - **Do NOT "fix" it by raising the timeout in `lib.mjs`** — shared with every worktree
      (§7.56), and CI starts cold anyway. (2026-08-09.)

109. **WIDENING WHAT THE INVOICE ENGINE *SCANS* WIDENS WHAT *BLOCKS* IT — AND THE CLASS IT
    BLOCKS ON MAY BE INVISIBLE TO EVERY SCREEN THAT COULD CLEAR IT.** `core.ts`'s classes query
    decides which classes enter the **completeness gate** (RISK 1 in `docs/plans/WAVE_1_PLAN.md`).
    - **Chain:** widen scan → inactive class with `student_class_enrolments.is_active = true`
      re-enters → every weekly date expected → no `lesson_sessions` → month blocks, with **no
      override, by design** (§8a).
    - **Deadlock:** coach class list, Schedule and admin Classes all filtered `is_active`, so no
      one could mark it; `markable_floor()` is a date gate, not visibility. §8.32's deadlock on a
      new axis.
    - **Rule: before changing what the engine ENUMERATES, find every screen that could clear the
      resulting block** — `grep -rn 'is_active' <both apps>`; if "no screen", the UI change ships
      in the SAME deploy or the engine change does not ship.
    - **Closed three ways (2026-08-09):** `classes.deactivated_at` **date** clamps expected
      lessons so the unclearable one is never generated (a boolean can't); the RPC refuses the state; admin gained *Show retired*.

110. **RETIRED 2026-12-14 — restates §7.25 (Phase 3 D2, the user's choice 2026-12-13; `docs/plans/GOTCHA_TRIAGE.md`).** **A TEST CAN BE MADE VACUOUS BY THE FIX IT WAS WRITTEN TO SURVIVE.** §7.25 pointed
    forward: re-prove a test red after any change to the mechanism it depends on.
    - **Where it bit (2026-08-09):** `makeups.test.ts:370` pinned the `home_class_id` arm of the
      `class_rates` union only because deactivation dropped the class from the scan; after §7.109
      it passed **12/12** with the arm deleted.
    - **Tell:** a test whose setup includes the condition a change removes.
    - **When it fires:** ask if the guarded code is now *unreachable*. Here it was (`book_makeup()`
      derives `home_class_id` same-tenant), so it was **deleted** — its failure mode was a LOUD
      throw (`rateOn()` has no fallback), never a silent underbill.

111. **A TEST HELPER THAT SATISFIES THE GATE ALSO SATISFIES YOUR ASSERTION ABOUT THE GATE.**
    `completeMonth()` marks due lessons `cancelled_rain`, passing the completeness gate.
    - **Where it bit (2026-08-09):** both `classDeactivation.test.ts` `deactivated_at` clamp cases
      called it and stayed green under sabotage; removing it made one fail.
    - **Rule:** in a test about *what the gate demands*, the fixture may not contain anything that
      satisfies the gate — watch helpers named "complete…", "settle…", "seal…". Tests about billing
      AMOUNTS may use them freely. Any helper producing the asserted state is a vacuity risk.

112. **`throws_ok(…, 'P0001', NULL, …)` ASSERTS ONLY THAT *SOMETHING* RAISED — SO POINT IT AT
    A SUBJECT WHERE ONLY THE GUARD UNDER TEST CAN RAISE.** `NULL` matches any message and every
    `RAISE EXCEPTION` is `P0001`.
    - **Where it bit (2026-08-09):** `class_deactivation.test.sql`'s cross-tenant
      `deactivate_class()` target also had a live enrolment; with `is_tenant_admin()` deleted the
      enrolment refusal kept it green. Found by sabotage.
    - **Fix the SUBJECT:** use an already-retired class, where only the tenant refusal or the
      idempotent `RETURN` is reachable, so removing the check flips it to `lives_ok`. Better than
      matching message text.
    - Give permission tests a subject that is otherwise **perfectly valid**.

113. **A DRIVER WHOSE MAIN ACT MUTATES STATE MUST HAVE THAT STATE RESET BY ITS FIXTURE, NOT
    ONLY BY ITS OWN HAPPY PATH.** Killed mid-run, it leaves the mutation behind.
    - **Where it bit (2026-08-09):** a sabotage run of `verify-class-deactivation.mjs` died between
      retire and restore; next run failed *"Fixture is not in place"*. `ON CONFLICT (id) DO NOTHING`
      can't repair existing rows.
    - **Fix:** `ON CONFLICT (id) DO UPDATE SET <the mutated columns only>` — re-applying the fixture
      is the reset. A `finally` block doesn't survive a hard kill. Same family as §8.36.

114. **`.in("col", [])` IS NOT AN EMPTY FILTER — IT IS A REJECTED REQUEST, AND `?? []`
    SWALLOWS IT.** It renders `col=in.()`, the server refuses, supabase-js returns `data: null`,
    and `(data ?? [])` reads it as "nothing matched".
    - **Where it nearly bit (2026-08-10):** widened `core.ts` guards let a guest-only class reach
      `.in("student_id", billableStudentIds)` and `.in("id", billableStudentIds)` — no visible symptom.
    - **Fix:** `const { data } = ids.length ? await supabase… : { data: [] as Row[] }`. Do not "fix"
      it by defaulting the array to a sentinel id; that is a real query returning real nothing.
    - Check any `.in()` whose array is built by filtering.

115. **RETIRED 2026-12-14 with the user's yes — restates CLAUDE.md's rule "read a function's body from the database" (stub of §7.40) (`docs/plans/GOTCHA_TRIAGE.md`).** **↪ Folded into §7.40 (2026-09-25)** — a repeat of that lesson; its unique detail now lives there.

116. **`service_role` BYPASSES RLS, NOT CHECK CONSTRAINTS — AND A NEW CONSTRAINT WILL KILL
    ANY FIXTURE THAT BUILDS A STATE THE PRODUCT CANNOT.**
    - **Where it bit (2026-08-10):** `20260810000100` added
      `CHECK (is_active = true OR deactivated_at IS NOT NULL)` to `classes`;
      `makeup_bookings.test.sql`'s retired class without `deactivated_at` raised `23514` →
      **"You planned 26 tests but ran 0"**.
    - `Bad plan. You planned N but ran 0` = died before the first assertion (usually the fixture).
      Run the file through `psql` and read the first `ERROR:`; `supabase test db` hides it.
    - Build the state the way a user would (add the date), not by dropping the constraint for tests.

117. **A `throws_ok` / `lives_ok` PAIR CAN BE POISONED BY A UNIQUE INDEX WHEN YOU SABOTAGE
    IT.** §7.112's pair: if the guarded call WRITES on success, sabotage makes `throws_ok` insert
    a row and the partner dies on a duplicate key.
    - **Where it bit (2026-08-10):** `booking_class_active.test.sql`'s `book_trial()` pair vs
      `trial_bookings_live_slot_uniq` (`UNIQUE (student_id, class_id, session_date) WHERE
      cancelled_at IS NULL`) — both red.
    - **Fix:** give the partner its own key (same class/weekday one week later).
    - Idempotent (`ON CONFLICT DO NOTHING`) functions are immune. **Record the measured sabotage
      signature in the file header** (which assertions go red).

118. **A UI DRIVER THAT LEAVES A ROW BEHIND WILL BREAK ITS OWN NEXT RUN — AND THE FAILURE
    WILL LOOK LIKE A PRODUCT BUG.** §7.113 for a driver with no fixture.
    - **Where it bit (2026-08-10):** `verify-trials.mjs` never removes its trial; run 2's
      `getByText(/^Present$/).first()` marked one of two guests, and **attendance refuses to save
      until every student has a status**.
    - **Fixes:** use the **"Set all" menu**, and assert on a **count** (`NEEDS MARKING (N)`
      before vs after).
    - **Vacuity:** `!afterSave.includes(KID)` — NEEDS MARKING never renders the child's name.
      Before asserting a string is absent, confirm it was ever present.

119. **A RULE WRITTEN AS A *SHAPE* HAS NO SIZE, AND WILL BE OBEYED PERFECTLY WHILE THE THING
    IT GOVERNS GROWS TEN-FOLD.** `HANDOVER.md` hit **3,972 lines / 290 KB** before the
    2026-07-26 trim, then **1,001 lines / 91 KB** by 2026-08-10, nine days after a cut to 38 KB.
    - Rules like "a ledger **line**", "a **one-line** summary", "prefer **deleting a stale
      line**" bound nothing: rows grew to **1,446 characters**. "Delete what's stale" is an
      unbounded judgement call; §3's in-file note was read past (410 → 469 lines).
    - **Fix: a size, countable in one command.** Ledger row ≤200 chars (`perl -CSD -nle 'print if length>200'` — *not* `awk`, which counts bytes, §7.283),
      ≤1 `_Previously,_` (`grep -c`), file ≤45,000 bytes (`wc -c`). **Measure at the START of
      the write, not the end.**
    - **Graduating a fact means MOVING it, not copying it.**
    - **A CI byte-ratchet was built, proven, then deliberately reverted** (`cb70808`). If it
      regrows a third time, restore `scripts/check-doc-budget.sh` from that commit rather than
      re-wording the rule again. (2026-08-10.)

120. **AN AUDIT TRIGGER THAT WRITES THROUGH AN RLS-PROTECTED TABLE MUST BE `SECURITY
    DEFINER`, OR IT TAKES THE WRITE IT WAS OBSERVING DOWN WITH IT.** A refused trigger INSERT
    raises and kills the host UPDATE.
    - **Where it bit (2026-08-09, §8.38):** the `students` `AFTER UPDATE … WHEN (OLD.* IS DISTINCT
      FROM NEW.*)` trigger with invoker rights: `audit_log`'s policy refuses → **every student edit
      stops working**.
    - **Accepted, on purpose:** a write with no JWT actor (migration, `psql`, seed, edge function)
      records **nothing and is allowed through**; readers render "system", not blank.
    - §8.38's row pointed at §7.108 (unrelated). **Verify a pointer resolves before you write it**
      (`grep` the target). See **§7.119**. (2026-08-10.)

121. **A UI LOCATOR BUILT FROM A DATABASE DATE FORMATTER AGREES WITH THE SCREEN FOR ELEVEN
    MONTHS OF THE YEAR AND THEN MATCHES NOTHING — AND UNDER `exact: true` THAT IS A THROWN
    DRIVER, NOT A FAILED CHECK.** Postgres `to_char(d,'Mon')` gives `Sep`; the app's
    `formatSgDate` → `toLocaleDateString("en-SG",{month:"short"})` gives ICU **`Sept`**.
    - **Nearly bit (2026-08-10):** an SQL-built label in `verify-schedule-week.mjs` would match
      zero elements 2026-08-25 to 2026-09-23 and throw; the remaining checks never execute. Caught in review, never shipped.
    - `PREV_LABEL` and `floorWeek` are safe **only by luck** (`t.includes(...)`; `Sep` ⊂ `Sept`);
      moving them to `exact:` arms it.
    - **Rule: never cross formatter families for a comparison.** Build the expected string with the
      app's call — `new Date(iso+"T00:00:00Z").toLocaleDateString("en-SG", {...,
      timeZone:"UTC"})`, mirroring `SwimSyncApp/lib/lessonDates.ts` (Node/Chrome agree on all 12
      months) — or better, match an ISO `testID`, `value` or URL. §7.100's "never rendered labels" in a new place.
    **Enforced in CI since 2026-10-01 → §7.302** (`lib.mjs` `sgLabel`, `check-driver-dates.sh`).

122. **A NIGHTLY CI RUN IS LABELLED IN UTC AND EXECUTES IN SGT, SO THE WEEKDAY IT ACTUALLY
    SAW IS THE DAY AFTER ITS NAME.** `ui-drivers.yml` `0 20 * * *` = **04:00 SGT next day**
    (run `2026-08-08` ran Sunday 2026-08-09 SGT).
    - Drivers compute dates in SGT; reading the UTC label inverted the 2026-08-10
      `verify-schedule-week` triage by one day.
    - **Date a nightly by its SGT execution day, with the UTC label in brackets**, in issue
      comments and `HANDOVER.md`. §7.7 family: the bug is never the timezone, it is two clocks
      disagreeing. (2026-08-10.)

123. **DROPPING A FUNCTION SIGNATURE BREAKS THE CURRENTLY-DEPLOYED APP FROM THE MOMENT THE
    MIGRATION LANDS, AND §7.60's "MIGRATIONS FIRST" IS WHAT PUTS YOU THERE.** §7.60's order is
    right only for **backward-compatible** changes. Wave 2 replaced `close_student_enrolment(uuid,
    boolean)` with a 3-arg form (no default); between `supabase db push` and `main`, "Remove from
    class" was broken in production (2026-08-11).
    - `book_makeup` survived: its new param *has* a default. **A dropped signature is only safe
      across the window if the surviving one can be called with the OLD argument list.**
    - **Decide order by compatibility:** (a) keep the old signature as a shim and drop it in a
      follow-up migration (expand/contract, per `CLAUDE.md`), or (b) apps FIRST, as §8's tenancy
      phase 4 did.
    - Plan, review and pre-flight all checked against the *database*, none against the *deployed
      client*.

124. **ADDING A DEFAULTED PARAMETER DOES NOT REPLACE A POSTGRES FUNCTION — IT CREATES A
    SECOND ONE, AND POSTGREST MAY GO ON CALLING THE OLD BODY.** `CREATE OR REPLACE FUNCTION
    f(a, b, c DEFAULT NULL)` leaves `f(a, b)`; PostgREST resolves by parameter **name**, so old
    callers hit the old body. **Nothing errors.** In Wave 2 that would have kept `book_makeup`'s
    old non-deterministic home-class `SELECT INTO` live — both derived values are money (`core.ts`
    `rateOn` price, package category).
    - **Always `DROP FUNCTION <old exact signature>` before creating the new one**; assert `\df
      <name>` shows exactly one row (in the Wave 2 pre-commit gate).
    - **Then re-`GRANT`** — new `pg_proc` row, §7.87 applies.
    - A `has_function_privilege()` probe naming the OLD signature **errors**, aborting the pgTAP
      file; grep grant probes for the old signature when you change it. (2026-08-11.)

125. **A TRIGGER FUNCTION THAT ENFORCES A CROSS-ROW RULE MUST BE `SECURITY DEFINER`, OR RLS
    CAN HIDE THE ROW THAT WOULD HAVE FAILED IT.** A plain `LANGUAGE plpgsql` trigger runs with the caller's privileges,
    so its `SELECT` over sibling rows is RLS-filtered and the check **silently passes**. Wave 2's
    `enforce_enrolment_schedule()` scans a child's other enrolments, some hidden by `enrolments_select`; it is
    `SECURITY DEFINER SET search_path = public`, reason stated in the migration.
    - Invisible in local testing (superuser, or the policy permits the read). Same family as §7.16.
    - `SET search_path` is not optional on a `SECURITY DEFINER` function. (2026-08-11.)
    - **Hit again (2026-12-12, §8.182):** the weekday lock `guard_class_weekday_locked()` (`20261212000200`) shipped
      invoker-rights; its `EXISTS` over `lesson_sessions` obeyed the caller's RLS. Unreachable on today's policies,
      caught in review, fixed by `20261212000300`. pgTAP shape that proves it: a rolled-back `RESTRICTIVE … USING
      (false)` policy hiding the rows, then the refused write (`class_weekday_lock.test.sql` check 10).

126. **A `BEFORE INSERT` TRIGGER THAT COMPARES A ROW AGAINST ITS SIBLINGS MUST EXCLUDE THE
    ROW'S OWN NATURAL KEY, OR A DUPLICATE REPORTS A NONSENSE CLASH *AND* MASKS THE UNIQUE
    VIOLATION.** It runs **before** the unique index is checked. Excluding only `e2.id <> NEW.id` made a re-enrolment
    raise *"Mon 5pm clashes with Mon 5pm"* instead of `23505`. Add `e2.class_id <> NEW.class_id`: **the trigger owns
    "two different rows conflict", the index owns "the same row twice"**. Smoke-test cases before pgTAP. (2026-08-11.)

127. **BEFORE YOU DROP A CONSTRAINT, ASK WHAT WAS RELYING ON IT TO *FAIL*.** Dropping a detector turns no test red. §7.63's unscoped `CROSS JOIN` was caught by
    `one_active_enrolment_per_student` aborting; Wave 2's `(student_id, class_id)` index lets it insert.
    - **Re-prove the dependent guard, do not reason about it.** Sabotage a fixture with an unscoped `CROSS JOIN` and
      re-run `check-fixture-roundtrip.sh`: it still catches it on **delta divergence** (exit 1, naming the fixture).
    - The sabotage must be the shape the *new* schema cannot catch — target a class no sibling fixture touches, or
      the new unique index fires and proves nothing about the detector. (2026-08-11.)

128. **~~macOS `date -j` CANNOT CONVERT BETWEEN TIMEZONES — IT IS A FORMATTER, AND IT ANSWERS A
    UTC→SGT QUESTION WITH THE INPUT HOUR AND A STRAIGHT FACE.~~ RETIRED 2026-12-13 — obsolete, the guarded construct is gone (`docs/plans/GOTCHA_TRIAGE.md`).** It parses and formats in one zone, so `TZ=` and `-u`
    move both halves and the conversion never happens; the trailing `Z` is a literal, not UTC. Verified on 2026-08-11:
    ```bash
    TZ=Asia/Singapore date -jf "%Y-%m-%dT%H:%M:%SZ" "2026-08-10T20:49:39Z" "+%A %F %H:%M"
    #   -> Monday 2026-08-10 20:49          ← WRONG, and -u gives the same answer
    python3 -c "import datetime;d=datetime.datetime.fromisoformat('2026-08-10T20:49:39').replace(tzinfo=datetime.timezone.utc);print(d.astimezone(datetime.timezone(datetime.timedelta(hours=8))))"
    #   -> Tuesday 2026-08-11 04:49 SGT     ← the truth
    ```
    - **The tell: output hour equals input hour** — no conversion happened. `gdate` is not installed; **use
      `python3`**.
    - **§7.122's twin**: bit reading a nightly's SGT weekday for `HANDOVER.md` §9.
    - **When a cross-check disagrees with your arithmetic, suspect the tool before the arithmetic.** (2026-08-11.)

129. **A FUNCTION THAT ANSWERS "WHAT WOULD THIS ACTOR'S RATE PRODUCE" CANNOT DRIVE A
    CLAWBACK — IT MUST ANSWER "WHAT IS THIS ACTOR OWED".** Wave 3's `session_pay_amount(session, coach)` ignored
    attribution, so the adjustment loop paid a replaced coach in full (**A 30.00 + B 50.00 on one 50.00 lesson**).
    - Fix: one predicate (`coach_attributed_to_session`) shared by the pay function **and** the selection query, so
      they cannot disagree.
    - **A "what is owed" function must encode entitlement, not arithmetic** — callers asking about past state
      (corrections, reversals, audits) expose it; forward-only callers never will. (2026-08-11.)

130. **REWRITING AN AGGREGATE CAN DELETE A GUARD WHOSE ENTIRE PURPOSE IS TO REFUSE, AND
    NOTHING LOOKS DIFFERENT.** `generate_coach_payouts` pre-flight raises if a lesson has no class terms — "must not be
    reintroduced by a quiet skip". Wave 3's draft moved attribution into a `WHERE`, so a NULL `paid_coach_id` silently
    left payroll.
    - **Read the WHOLE function before replacing it** — scroll `pg_get_functiondef` to the top.
    - Caught by `coach_wages.test.sql` 33 asserting the *refusal*. **A test that asserts an error is the one that
      survives a rewrite.** (2026-08-11.)

131. **THE SEED COACH IS ALSO THE TENANT ADMIN, SO NO RLS *NARROWING* CAN BE DEMONSTRATED ON
    SEED DATA.** `coach@swimsync.test` is deliberately both (`LOCAL_DEV_GUIDE.md`), so `coach_branch OR
    can_admin_tenant(...)` always passes via admin
    - **To test a coach narrowing you must create a NON-admin coach.** pgTAP does; the seed cannot.
    - Production is a private coach-admin, so the Wave 3 narrowing can never lock them out; it only bites businesses with
      non-admin coaches. (2026-08-11.)

132. **A RESOLVE-OR-CREATE RPC MAKES A FIXTURE TEARDOWN INCOMPLETE BY CONSTRUCTION.**
    `assign_session_coach()` creates `lesson_sessions` rows the fixture never named; an id-keyed teardown left two
    orphan lesson rows.
    - **Scope the teardown to `(class, month)`, not to ids, whenever the surface under test
      calls an RPC that can create rows.**
    - **`check-fixture-roundtrip.sh` does NOT catch this** — orphans come from the *driver*. (2026-08-11, wt-admin.)

133. **A REFETCH THAT RUNS OUTSIDE ITS EFFECT'S STALENESS GUARD CAN ROUTE THE NEXT *WRITE* TO
    THE WRONG ENTITY.** A post-save `reload()` repainted class X's dates after the picker moved to Y, so the next write
    was `assign_session_coach(Y, X's date)` — same weekday passes `assert_class_runs_on`, lands **silently**.
    - **One generation counter must cover every load path, not one per effect.** (2026-08-11, wt-admin.)

134. **A POLICY THAT NARROWS A TABLE TO "YOUR OWN ROWS" SILENTLY REMOVES THE ABILITY TO DETECT
    THE ABSENCE YOU CARE ABOUT.** `session_coaches_select` (`admin OR coach_id = current_coach_id()`) means a replaced
    coach can never derive "somebody else has my Tuesday", yet their screen must stop nagging them.
    - Only answer: a `SECURITY DEFINER` probe (`coach_is_main_on_session()`) — one round trip per session; bound the
      set before looping.
    - Ask at design time: *whose screen needs to know about a row they cannot see?* (2026-08-11, wt-coach.)

135. **A HAND-INSERTED *DRAFT* `coach_payouts` ROW DOES NOT SURVIVE A SIBLING WORKTREE.**
    `generate_coach_payouts` rebuilds draft items and worktrees share one `supabase_db_SwimSync` (§7.55). **Any fixture
    standing in for generated pay must be `status = 'paid'`**, or be re-inserted right before the assertion.
    (2026-08-11, wt-coach.)

136. **`WORKTREE.md`'S GRADUATE LIST DIES WITH THE WORKTREE, AND NOTHING FORWARDS IT — BUT IT
    IS RECOVERABLE FROM THE SESSION TRANSCRIPT.** It is gitignored on purpose (no commit, no reflog), and sessions
    do not share context.
    - **Recovery:** transcripts at `~/.claude/projects/<path-mangled-repo>/<session-uuid>.jsonl`. A `/worktree-start`
      session writes to the **root** project directory — identify it by the first user message, extract assistant
      messages containing "graduate list".
    - **Prevention: `/worktree-close` step 4, done literally** — paste the list into the root session or a file
      *outside* the worktree before `ExitWorktree`. (2026-08-11.)

137. **A PRE-CHECK THAT GUARDS AN UPSERT IS TOCTOU BY CONSTRUCTION — THE GUARD BELONGS INSIDE
    THE STATEMENT THAT TAKES THE LOCK.** In `assign_session_coach`'s shadow branch, `IF EXISTS (… role='main') THEN
    RAISE` cannot see a concurrent uncommitted promotion, so `DO UPDATE` demotes the new main.
    - Race-free: `ON CONFLICT … DO UPDATE SET … WHERE session_coaches.role <> 'main'` (waits on the row **lock**, so
      `WHERE` sees the committed row), then `IF NOT FOUND THEN RAISE`.
    - **Measured:** fresh/over `shadow` → `FOUND`; over `main` → **`NOT FOUND`**, row unchanged.
    - **Nothing may sit between the INSERT and the `IF NOT FOUND`**: the next `SELECT`/`PERFORM` clobbers `FOUND`.
    - Without `IF NOT FOUND` the RPC returns success having done nothing (`set_session_main_coach` refuses that). (2026-08-12.)

138. **WHEN A PER-ITEM PROBE BECOMES A BATCH, THE FAIL-LOUD DIRECTION INVERTS — AND "ABSENT
    FROM THE ANSWER" SILENTLY BECOMES THE UNSAFE VERDICT.** `fetchIsMainOnSession` failed towards TRUE; batched
    `sessions_i_am_main_on(uuid[])` computes *covered out = asked minus returned*, so any short/reshaped response HIDES
    a lesson from NEEDS MARKING — and unmarked attendance blocks billing with no override (§8i).
    - Wrong shapes: objects (`RETURNS TABLE` vs `RETURNS SETOF`); `max-rows` truncation (1000); an id never asked
      about; a null element.
    - **Validate that the answer is about exactly what was asked BEFORE subtracting anything from it**; collapse
      anything unvouchable to the empty set. Do not "filter out" bad elements — that yields a *confident* wrong answer.
    - Deleting `CHUNK = 8` hands the bound to PostgREST truncation; replace it with a caller-side cap that refuses to
      send. (2026-08-12.)

139. **A CLIENT-SIDE FILTER THAT REMOVES AN OPTION MAKES THE CORRESPONDING DRIVER CHECK
    UNREACHABLE — AND AN UNREACHABLE CHECK REPORTS PASS.** `assignableShadows()` drops the effective main from the
    shadow dropdown; a driver can pass by ordinal (§7.101).
    - Assert the **absence from the options**, and reach the server guard via a real **stale-tab race** in a second
      page (§7.133).
    - **Both stale selections must be armed BEFORE the state changes.**
    - Assert the **server's own sentence**, never the shared `Could not assign:` prefix. (2026-08-12.)

140. **A DRIVER'S ABSENCE CHECK CAN PASS FOR A SECOND REASON, AND ORDER IS WHAT DECIDES IT.**
    `verify-coach-roster`'s NEEDS MARKING absence check passed with `sessions_i_am_main_on` dropped, because the lesson
    was already marked.
    - **Run the absence check while the lesson is still unmarked.** Reordering was the whole fix.
    - Sibling: Schedule only PROBES lessons with a `lesson_sessions` row; without one, sabotage scored full marks.
    - **Found only by measuring the sabotage signature.** Name the sabotages, run them, paste the scores into the
      header. (2026-08-12.)

141. **RETIRED 2026-12-14 with the user's yes — obsolete since §7.254 (2026-09-24): verify-coach-marking marks and saves through an attendance deep link, nightly 49139038156 31/31 (`docs/plans/GOTCHA_TRIAGE.md`).** **A DEEP-LINKED RN-WEB SCREEN CAN RENDER PERFECTLY AND STILL NOT BE OPERABLE.** Coach attendance via
    `page.goto(.../attendance?date=…)` renders, but status presses do nothing (click, forced, `dispatchEvent`). Navigate
    in-app (tap the NEEDS MARKING row), as every marking driver does.
    - **`pressByText`, not a Playwright click** — `getByText` hits the Text CHILD, not the Pressable.
    - **The default 1280×900 viewport, not `mobile: true`.**
    - **`handleSave()` refuses the whole save if ANY student is unmarked** (easy-to-miss toast)
    - A bare `page.reload()` of a nested route bounces to `/login`; `gotoAuthed` retries it. (2026-08-12.)

142. **A GREP NARROWER THAN THE CALL FORM MISSES EXACTLY THE CALL SITES THAT MATTER, AND
    "I GREPPED FOR IT" THEN READS AS PROOF.** `grep -rn 'supabase.rpc(' SwimSyncApp` returned 9 hits and **missed 6**
    including `close_student_enrolment()` (§7.123).
    - **The pattern is `\.rpc(`.** 13 distinct RPCs, 15 call sites, as of 2026-08-12.
    - **Grep for the METHOD, not for the receiver** — injected/wrapped clients defeat it silently.
    - **Sanity-check a "complete" grep against one call site you already know exists.** (2026-08-12.)

143. **A SEAL IS ONLY A SEAL IF EVERY WRITER THAT CAN CHANGE THE ANSWER IS BEHIND IT — AND
    "EVERY WRITER" INCLUDES POSTGREST.** `20260812000200` made pay depend on `class_shadow_coaches` and
    `session_coach_absences`, but the former's seal, own-coach refusal and never-`DELETE` rule lived only in
    `assign_class_shadow()` / `end_class_shadow()` while the table had `FOR ALL … can_admin_tenant(tenant_id)` + DML
    grants.
    - **Measured:** a seed admin's direct `INSERT`/`DELETE` bypassed both in a sealed month.
    - The sibling table's seal is a **trigger** for this reason.
    - **Whenever a payment becomes a function of two tables, the freeze belongs on BOTH, as a trigger, not in the RPC
      that happens to be the polite way in.** Found by `/commit-review`, in the migration that graduated this rule to §7. (2026-08-12.)

144. **TWO DEFINITIONS OF "SETTLED" IN ONE ENGINE IS A HOLE, NOT A DUPLICATION.** The backdate guard tested
    `coach_payouts … coach_id = <this coach> AND status = 'paid'`; Adjustments B (`20260811000200`) has **no
    `coach_id` filter**. A coach with no payout row falls between them — silent
    permanent underpayment. **Write the new guard against the engine's existing definition, not a
    reasonable-looking narrower one** — if you must narrow it, change both together. (2026-08-12.)

145. **DROPPING A COLUMN SILENTLY BREAKS EVERY CLASSIC STRING-BODY FUNCTION THAT READS IT, AND
    POSTGRES WILL NOT STOP YOU.** `ALTER TABLE session_coaches DROP COLUMN role` succeeded with six bodies still
    reading `sc.role` (no dependency recorded); via
    `attendance_write`, no coach could save attendance — billing blocked with no override (§8i).
    - **Enumerate mechanically, before and after:**
      `SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname='public' AND p.prosrc ~ '<table>';` — the after-list must not mention
      the dropped column.
    - **`npm run typecheck` cannot see the client half** — `.select("… role …")` returns PostgREST **400**. Grep the
      call sites. (2026-08-12.)

146. **`me` IS NULL ON A DEEP-LINKED SCREEN, SO A CLIENT-SIDE `coach_id = me.id` FILTER
    MATCHES NOTHING — AND THE SCREEN THEN FAILS *OPEN*.** Sibling of §7.141. Zero rows resolved a shadow to
    *"Another coach is teaching this lesson"*; unit tests pass `me`.
    - **Ask the SERVER who you are:** `coach_is_active_class_shadow()` reads `current_coach_id()`.
    - **Precedence rule:** `attendance.tsx`'s `ownsClass` (`!me?.id || cls.coach_id === me.id`) is deliberately
      fail-OPEN; checking it before `isClassShadow` in `lessonRole()` broke driver check 18. **When two inputs
      disagree, trust the one answered server-side over the one that fails open.**
    - A test named `keeps the OWNER role` asserted `"shadow"` — read test names and assertions together. (2026-08-12.)

147. **A pgTAP GATE PROBE UNDER `SET LOCAL ROLE authenticated` CAN TEST THE WRONG REFUSAL
    TWO WAYS, AND A MESSAGE-BLIND `throws_ok` CALLS BOTH A PASS.** Found in `coach_disable.test.sql` (2026-08-13);
    latent in older suites.
    - **An inline subselect resolves under the CALLER's RLS** — `disable_coach((SELECT id FROM coaches WHERE …))` as a
      parent passes NULL → `no such coach`; the gate is never reached. Capture probe ids in a TEMP TABLE **while still postgres** (`_foreign_coach`,
      `class_shadow_coaches.test.sql`) and add a non-NULL control.
    - **A postgres-owned temp table is unreadable by `authenticated`** → `42501: permission denied for table _c`, which
      `throws_ok(…, NULL, NULL, …)` calls a PASS. `GRANT SELECT ON <temp> TO authenticated`. `_foreign_coach` has this hole.
    - **Pin the refusal MESSAGE, not just `P0001`.**

148. **THE PARENT SIDE HAS NO SINGLE CHOKE POINT, AND A TEXT GREP UNDER-COUNTS IT TWO
    WAYS.** Wave 5 chunk 3 (2026-08-13): **21 policy arms plus 2 RPC gates**, plus a family grep could never see.
    - **Enumerate from `pg_policies` on the LIVE database, never from migration files** (`20260804000500` had
      silently removed a path the plan listed).
    - **A grep for `current_parent_id` misses arms composed through OTHER helpers** — `parent_in_tenant()` hid seven
      arms and two RPC gates (`add_child_or_claim`, `find_student_candidates`). Audit parent-only helpers' callers.
    - Method and matrix: `supabase/tests/tenant_suspension.test.sql` — a missed arm fails silent; the grep could never
      see it.

149. **INSIDE A POLICY OR AN INVOKER-RIGHTS TRIGGER, EVERY SUBQUERY RUNS UNDER THE
    CALLER'S OWN RLS — AND A ROW YOUR OWN CHANGE JUST HID READS AS NULL, WHICH CAN PASS
    THE CHECK.** (2026-08-13.)
    - `parent_students_select`'s `(SELECT s.tenant_id FROM students s WHERE s.id = student_id)` returned NULL once
      `students_select` hid the row; `tenant_suspended(NULL)` is deliberately FALSE, so the arm PASSED. Fixed via
      `SECURITY DEFINER` `parent_owns_student()`: **a policy arm that needs a fact from another RLS'd table must get it
      through a DEFINER helper, never an inline subselect.**
    - It moves refusals too (`parent_packages`: 23514 before 42501). Pin the error you actually get; re-ask which wall
      fired near an invoker trigger.

150. **A FUNCTION WHOSE RETURN TYPE MUST CHANGE CANNOT GO THROUGH `CREATE OR REPLACE` —
    IT MUST BE DROPPED, AND THE DROP DESTROYS ITS GRANTS *AND ITS COMMENT*.** Hit by `platform_tenant_overview()`
    (2026-08-13). Restate the full grant triple **adjacent to the DROP in the same migration** (post-`20260804000400` a
    forgotten regrant fails CLOSED), and restate `COMMENT ON FUNCTION`. Proof: the grant dump (§7.39).
    - **Folded in from §7.168 (§8.61, `join_tenant_by_code`):** on Supabase cloud the recreated function is re-granted
      to `anon` by project default privileges, so "works locally" is the failure mode. Next to the DROP: re-`REVOKE`
      from PUBLIC/anon/service_role, `GRANT` to authenticated, restore the COMMENT; the remote dump must show no `anon` row.
    - **Partly checked:** `function_grants.test.sql` #1 catches a function left open to `anon` LOCALLY; the cloud half is still the remote grant dump (§7.39).

151. **CUTTING AN IDENTITY HELPER DOES NOT CUT THE MEMBERSHIP-SCOPED ARMS — the
    `current_tenant_id()` residue is ACCEPTED, TWICE, and the auth-layer ban is the
    enforcement.** A disabled coach (`20260813000200`) and suspended tenant's staff (`20260813000300`) keep every
    `tenant_id = current_tenant_id()` read for their token's lifetime. Its call sites
    include audit stamping (`20260804000300`), deliberately not audited in Wave 5. **Both pgTAP suites pin the residue
    as EXPECTED.** Don't "fix" it by editing the helper without auditing those call sites.

152. **`classes.coach_id` IS THE WRONG ANSWER TO "WHO TAUGHT THIS LESSON" — IT IS THE
    ACCESS AXIS, AND ANYTHING ABOUT MONEY MUST USE THE DATED ONE.** It is mutable, undated. ACCESS follows roster +
    `classes.coach_id`; MONEY follows `class_rate_on().paid_coach_id` + "was I a shadow ON THAT DATE?"
    (`20260812000200` L23-24, `sessionRoster.ts:16-24`;
    `20260719000800`). The Attendance page's Coach column uses access, so a handover shows B beside A's pay. Filed 2026-08-13, fixed 2026-08-14 (`f2fd7bcf`, `lib/lessonAttribution.ts`);
    `lib/moneyAxis.drift.test.ts` refuses the access-axis read in money modules. **A display-only change reaches money the moment it names a person next to an
    amount.** Copy `wages/domain/payoutItems.ts`, which reads `classes.coach_id` nowhere.
    Why `20260719000800` exists: handing a class over **re-priced its entire unpaid history** when money read `classes.coach_id`.

153. **A SUITE CAN BE GREEN BECAUSE IT ONLY EVER TESTS THE ONE RECORD THE RULE CANNOT
    REACH.** Before `20260813000400`, pgTAP and `verify-admins.mjs` (`admindelete@swimsync.test`) only deleted a profile
    that had never acted; it was
    never used as an actor — structurally blind to rules about history. Tell: a fixture described
    by what it **lacks** ("unreferenced", "never signs in"). **The fix is a second persona
    differing in exactly the one attribute** — `adminhistory@` (a005), a003 plus an audit row naming it ACTOR. It also
    caught the modal needing a *sentence* and the compensating unban (it bans **before** the RPC).

154. **`students_identity_uniq` DOES NOT FIRE ON A NULL DATE OF BIRTH — so the unique index
    alone is NOT a duplicate guard for any code that writes `students.full_name`.** `(tenant_id, lower(trim(full_name)),
    date_of_birth)` treats NULLs as distinct (see `20260719001400`). `rename_student` (`20260814000100`) must **probe**
    — `lower(btrim(full_name)) = v_name AND date_of_birth IS NOT DISTINCT FROM … AND is_active AND id <> self` — as
    `add_child_or_claim` does; the index is only the backstop. **Any new write to `full_name` (or a new same-identity
    insert path) needs its own NULL-safe probe; do not trust the index.** pgTAP goes red without the probe.

155. **THE INVOICE EMAIL READS LIVE `students.full_name`, unlike every other invoice surface —
    so a future RESEND would diverge from the issued document.** `invoice_items.student_name` is snapshotted, so a
    rename never rewrites a sent invoice/credit note (§7.7), but `supabase/functions/generate-invoices/email.ts`
    (~L323-330) reads live `students.full_name`; harmless only while there is **no resend path**. **If an invoice-resend feature is ever built, it MUST read
    `invoice_items.student_name`, not `students.full_name`.**
    - **Superseded in part (2026-12-13):** a resend and a retry now exist and read LIVE on purpose
      (`INVOICE_EMAIL_RETRY_PLAN.md` RISK 7). Reconciling the two rules is BACKLOG *An invoice email shows the child's
      CURRENT name*.
    - **Fixed 2026-12-14 (§8.194):** every invoice email path reads `invoice_items.student_name`; Deno `emailRetry.test.ts` pins it.

156. **↪ Folded into §7.38 (2026-09-25)** — a repeat of that lesson; its unique detail now lives there.

157. **A new column on a table whose UPDATE policy is ROW-scoped is client-writable the moment
    it exists — the policy authorises the ROW, the trigger must pin the COLUMN.**
    `parent_packages_update` allows `parent_id = current_parent_id()`. The `20260815*` columns (`start_date`, `validity_weeks`, `ph_extension_weeks`,
    `manual_extension_days`, `ph_ack_weeks_*`) had to be named in `enforce_parent_package_lifecycle`'s
    authenticated-DML branch. `start_date` must be pinned on a **pending** row too (the admin's confirm would adopt
    it; definer RPCs, as `postgres`, still write these — same seam as §7.156). **The rule: every new
    `parent_packages`-family column gets a pin clause in the same migration that adds it, and a pgTAP that proves a
    parent's direct UPDATE of it fails (shown red first).**

158. **A trigger that must UPDATE a SIBLING row on behalf of a parent-initiated INSERT has to
    be SECURITY DEFINER — and then it MUST carry explicit tenant/parent scoping, because
    DEFINER bypasses RLS.** `supersede_open_package_offer` (AFTER INSERT on `parent_packages`) as INVOKER is
    rejected by the §7.157 pin on `superseded_by`. As DEFINER the UPDATE is filtered `tenant_id = NEW.tenant_id AND
    parent_id = NEW.parent_id AND id <> NEW.id AND status='pending' AND offered_by IS NOT NULL AND paid_claimed_at IS
    NULL`, never a bare "same reference". Same shape as §7.156.

159. **NEVER auto-cancel a row that carries a payment CLAIM (`paid_claimed_at`). Cancelled is
    terminal, and the `PKG-`/`INV-` reference on the bank statement then points at a dead row.**
    The supersede trigger (§7.158) deliberately excludes `paid_claimed_at IS NOT NULL`. An offer with a payment claim is cancelled ONLY by the admin's
    explicit Decline — no trigger, RPC or supersede touches it.

160. **Minting a secret from `extensions.gen_random_bytes` inside a SECURITY INVOKER trigger
    fails for the client role (`permission denied for gen_random_bytes`); mint it from a DEFINER
    trigger, and mint UNCONDITIONALLY on any table a parent can INSERT into.** `public_token` on `parent_packages`
    is minted in `assign_parent_package_reference` (DEFINER, unconditional) — NOT in the invoker lifecycle trigger,
    and NOT with an `IS NULL` guard (the parent supplies the value and the guard skips).

161. **`student_package_coverage().lessons_remaining` is a per-student, category-scoped FAMILY
    SUM — "the covering package" is a DIFFERENT question, and the FIFO skips exhausted ones.**
    "Left" reads the sum; "Package"/"Expires" read ONE — earliest-expiring with `live_lessons_remaining > 0`
    (fallback earliest). Don't conflate them. The coverage function must contain NO affordability comparison (`coverage.test.sql` greps for it) — the engine owns "can this package pay".

162. **Parents link to a tenant via `parent_tenants` (many-to-many), NOT `profiles.tenant_id` —
    that column is NULL for a parent (it names a STAFF member's home tenant).** A check written as
    `profiles.tenant_id = <tenant>` refuses every real parent (bit `create_package_offer`).
    Use `EXISTS (SELECT 1 FROM parent_tenants WHERE parent_id = … AND tenant_id = …)`.

163. **A Playwright driver that HARDCODES a seed row's id (a class, a coach) breaks the day the
    DB is reset — `seed.sql` regenerates those UUIDs (`gen_random_uuid`) on every reset.** Bit
    `verify-package-renewal` (§7.73 family). A driver OWNS its fixtures: create the class (coach by
    `coach@swimsync.test`; Default-category ids `7c000000…` ARE stable) with a fixed id, and tear it down. Only
    borrow ids fixed in `seed.sql`.
    - **Folded in from §7.224 (2026-08-30, `fixtures-assessment.sql`):** resolve a seed row by stable identity —
      `SELECT id INTO v FROM classes WHERE title = 'Saturday Beginners' ORDER BY created_at, id LIMIT 1;` + `RAISE`
      when NULL (the `ORDER BY` is §7.73). A `<NULL>` tenant in `cross-tenant enrolment refused` means a MISSING ROW,
      not a tenancy fault. `check-fixture-roundtrip.sh` cannot catch this — it never resets; only a reset-first run can.
    - **Now a CHECK:** `drivers/check-fixture-ids.sh` (CI, repo-invariants) goes red on any UUID literal without `0000` in a fixture or driver (2026-09-25).

164. **An FK written from inside a BEFORE INSERT trigger points at a row that does not exist
    yet — the RI check fires at the end of the INNER statement, not the outer INSERT.** Make it
    `DEFERRABLE INITIALLY DEFERRED` or don't write it there. `apply_referral_reward` (BEFORE INSERT on
    `parent_packages`) does `UPDATE referral_rewards SET reserved_package_id = NEW.id`, killing every purchase. `referral_rewards.reserved_package_id` and `used_package_id` are
    `DEFERRABLE INITIALLY DEFERRED`; pgTAP pins it. (REFERRAL_PLAN.md RISK 2 · §8.61)
    pgTAP pins it: a bare parent INSERT with a reward available inserts one row and reserves the reward with no FK error.

165. **A resource reserved by a BEFORE INSERT trigger is invisible to the AFTER INSERT trigger
    that would free it — the same-statement handoff must resolve inside the BEFORE trigger's own
    predicate.** `apply_referral_reward` (BEFORE) re-uses a reward reserved by an open admin offer
    (`create_package_offer` never supersedes; `supersede_open_package_offer` (AFTER) is too late): candidate set is `available` OR `reserved` by a to-be-superseded offer of the same family, re-pointing `reserved_package_id`. `settle_referral_reward`'s release arm is guarded `AND reserved_package_id = OLD.id`, so
    the supersede-cancel does NOT release the new row's reward. (RISK 4 · §8.61)
    - **The two predicates are ONE (found at plan-review 2026-10-10, single-child packages).**
      `supersede_open_package_offer`'s "which open offer does this purchase cancel" and `apply_referral_reward`'s
      "reserved by a to-be-superseded offer" arm must stay identical. Narrow either alone (e.g. scope supersede to the
      same child) and one reward discounts TWO packages: the new purchase takes the reward the offer held, the offer
      is no longer cancelled and keeps it. Change them together, with a pgTAP that one reward has at most one
      non-cancelled package.

166. **A discount is a PRICE concept, not a VALUE concept** — `total_value` / `value_remaining` / invoice
    `package_applied` never move; only `amount_payable` (= `total_value − discount_amount`) does. The in-app PayNow QR (`SwimSyncApp/app/(parent)/billing/paynow.tsx`) and the
    `/package/[token]` pay page both must lock `amount_payable`; the "N lessons · S$r each" line is VALUE, so an
    explicit "− discount" line is mandatory beside it. Never re-price a row that carries `paid_claimed_at` (§7.159,
    amount axis). (RISK 3/6/11 · §8.61)
    Audit: grep every `total_value` render and classify it PRICE vs VALUE — the in-app PayNow QR (`SwimSyncApp/app/(parent)/billing/paynow.tsx`) is a second price surface.

167. **Two BEFORE INSERT triggers on one table run in ALPHABETICAL order by trigger name — a
    trigger that reads another's `NEW.*` must sort after it, and a pgTAP assertion should pin
    that.** `trg_zz_apply_referral_reward` reads `NEW.total_value`, so sorts after `trg_parent_package_lifecycle`.
    Same rule as `20260815000500`'s reference trigger (§6, ARCHITECTURE). (§8.61)

168. **↪ Folded into §7.150 (2026-09-25)** — a repeat of that lesson; its unique detail now lives there.

169. **RLS on `parents`/`parent_tenants` hides OTHER families' rows from a role-scoped pgTAP
    probe, so a driver/test that resolves another family's code under `SET LOCAL ROLE
    authenticated` reads NULL and the RPC then reports the wrong error.** Bit `referrals.test.sql`
    (`join_tenant_by_code(NULL)` → "enter a join code"). Fix: capture needed codes into a NON-RLS temp table as
    `postgres` BEFORE switching roles, and `GRANT SELECT` the temp helpers to `authenticated`. (§8.61)

170. **A re-run of `generate-invoices` on a SEALED month is no longer a no-op — it RE-SENDS any
    invoice email that never went out.** Since 2026-08-16 `retryUnsentInvoiceEmails` runs per (tenant, month) after
    generation, `already_complete` path too. Never double-sends (atomic claim then stamp); skips
    suspended/auto-disabled tenants. Plan: `docs/plans/INVOICE_EMAIL_RETRY_PLAN.md`.
    (§8.63)

171. **A completeness backfill on a best-effort DELIVERY column can permanently seal genuine
    misses — scope it against real data, never blanket by reflex.** Back-stamping `invoice_email_sent_at` would seal
    silent send failures since 2026-07-16. Blanket was correct only because prod's 7 invoices were all PAID. For any
    delivery-tracking column: run the count, decide the WHERE clause against it. Plan ⚠ RISK 2. (§8.63)

172. **`service_role` holds EXECUTE on almost every RPC — but NOT all of them, and a
    `svc.rpc()` whose `error` you discard FAILS OPEN.** Live bug 2026-08-17: `credit-note-emails` gated on
    `const { data: suspended } = await svc.rpc('tenant_suspended'…)`; `proacl` lacks `service_role`, so `data` was
    `null` and the gate read "not suspended" every time.
    **Two rules.** (a) **Prefer reading the COLUMN** — `tenants.suspended_at`, as `generate-invoices/core.ts:275-285`
    does — and **fail CLOSED** on an unreadable row. **Do NOT fix it by granting EXECUTE to `service_role`** (§7.87);
    the 2026-08-17 grant dump confirmed the absence is correct. (b) **Never destructure only `data` off an RPC that
    gates a decision** — for `data === true`, null means *allow*. Check `error`, or don't use an RPC.
    **A guard inside the `Deno.serve` closure is untestable** — never leave one there; the per-note loop moved to
    `core.ts`. **A mitigation only a reviewer can read is not a mitigation.** Plan ⚠ RISK 10. (§8.64)

173. **`can_admin_tenant()` includes `is_platform_admin()`, so it is the WRONG check for
    anything that acts, or sends mail, in a single tenant's name.** It is
    `SELECT is_platform_admin() OR is_tenant_admin(p_tenant_id)`. Use **`is_tenant_admin()`** for per-business actions; it also requires `role = 'tenant_admin'`,
    `admin_disabled_at IS NULL` and a non-suspended tenant, so a UI check on `tenant_id` alone renders a button that
    403s. `can_admin_tenant` is correct where a POLICY already uses it (`attendance_write`). **Do not widen a
    per-tenant check to make a platform admin's 403 go away — that 403 is the feature.** Plan ⚠ RISK 4. (§8.64)

174. **A test fixture that creates shared-database state and then throws BEFORE returning
    leaks it, and the damage surfaces as an unrelated pgTAP failure.** 2026-08-17: a Deno helper threw on its own
    guard before returning, so `try/finally { teardown() }` never ran; the leaked 2026-05 invoice broke
    `supabase/tests/tenant_isolation.test.sql` **test 18** (global `COUNT(*) FROM invoices` = 2). **Rule: everything
    after the fixture is created goes inside a `try` that tears down before rethrowing**, folding a teardown failure
    into the original error.  Tear down multiple scenarios with `Promise.allSettled`. **If
    pgTAP reddens on a global COUNT, suspect Deno-suite debris** —
    `SELECT count(*) FROM tenants WHERE display_name LIKE 'Test Tenant%'` is the check. (§8.64)

175. **`psql` renders `timestamptz` in the SESSION timezone, which is UTC here — reading it
    as SGT is 8 hours of wrong diagnosis.** 2026-08-17: `10:10` was read as old debris; it was 18:10 SGT, this
    session's own (§7.174). §7.7 on the diagnostic side. **When a timestamp decides a
    conclusion, render it explicitly in both zones** — `to_char(x AT TIME ZONE 'UTC', ...)` and
    `to_char(x AT TIME ZONE 'Asia/Singapore', ...)` — and sanity-check against `now()` in the same query. (§8.64)

176. **↪ Folded into §7.90 (2026-09-25)** — a repeat of that lesson; its unique detail now lives there.

177. **A fixture date that means "in the future" must be COMPUTED, never typed.**
    `coach_disable.test.sql` dated a "FUTURE" lesson `'2026-08-15'` against `disable_coach()`'s
    `session_date > today_sg()`; it expired and reddened every push for 20 commits (2026-08-14 → 08-17). Derive
    date-relative-to-today from `today_sg()`; pin a literal only for a fixed past month. ⚠ `6 - dow` returns 0 on
    Saturday — use an offset that cannot be zero and sweep all seven weekdays. Distinct from §7.122. (§8.65)
    - **Folded in from §7.194 (2026-08-20):** `markable_floor()` rolls forward monthly, so literal booking dates
      (`class_capacity_limit`, `tenant_unmarked_lesson_count`) fall below it and `supabase test db` reddens with no
      code change. House style: `today_sg() - 14`. Smell: a literal `'2026-` inside a `.test.sql` booking or span.

178. **"Designed to redden" only pays if someone bumps it the next morning.**
    `verify-platform-admin-scope.mjs` pins the sidebar page count and reddens when a page is added (17 → 18 → 19); left red,
    it hid the `packages` regression (§7.176). **When the nightly reddens, triage it that day even if
    you are certain which check it is** — the sweep reports several. (§8.65)

179. **A CSV export of user-entered text has TWO ways to lie, and quoting fixes neither.**
    `lib/csv.ts`: (a) **Formula injection** — Excel evaluates quoted formulas; `toCsv` prefixes `'` to any STRING
    field starting `= + - @ TAB CR`. **Numbers are passed through untouched** (guarding `-5` breaks SUM).
    (b) **Silent truncation** — pages cap fetch (~1000 rows); `exportCsv` refuses when capped, keyed on the
    **unfiltered fetch count (`sourceCount`), NOT the filtered `visible` length**. UTF-8 BOM for unicode names. (§8.66)
    A blocked download is recoverable; a wrong revenue figure is not.

180. **"Skip the guard, it can't apply here" — CHECK what the guard actually queries first.**
    Convert-a-trial reuses the enrolment two-press guard, which queries only *future* trials
    (`.gte("session_date", today).is("cancelled_at", null)`), so it never fires on the converted past trial; it
    catches a rebooked upcoming trial whose unmarked booking would block the tenant's billing month with **no override** (§7.15). Ported into the convert handler; the
    past trial deliberately STAYS on the needs-marking list — converting is not marking. Read a guard's predicate before dropping it. (`trials/domain/trialConvert.ts`, was `lib/` until Admin L-D; §8.66)

181. **A `*/` inside a CSS comment closes it — Tailwind class patterns are booby-trapped.**
    `h-*/w-*` in a `globals.css` comment broke parsing; `tsc` and dev passed, only `npm run build` caught it. Never
    write `*/` (nor a bare `*` before `/`) inside a CSS comment: say "height/width", not `h-*/w-*`. Build, not
    typecheck, is the check. (§8.67)

182. **`next build` while `next dev` is running corrupts the shared `.next` — the dev server
    then serves 200 with an empty page.** Fix:
    `pkill -f 'next dev'; rm -rf .next; npm run dev`, then re-poll for the actual form
    (`curl … | grep 'type="email"'`), not merely the 200. Don't run `build` and `dev` against one checkout at once.
    (§8.67)

183. **The admin sidebar's grouping is PRESENTATIONAL — never nest `NAV` to build it.**
    `scopeForPath()` (RequiresTenant gating) prefix-matches the FLAT `NAV` in `lib/adminNav.ts`; groups are a separate
    `NAV_GROUPS` + `groupedNavFor` referencing hrefs. Nesting `NAV` (e.g. via `/simplify`) would break the gate
    silently. The unchanged `navFor`/`scopeForPath` unit tests prove scope didn't move; keep them that way. (§8.67)

184. **A one-time dedup that marks rows and a NON-partial `UNIQUE` index in the same
    migration collide — and a 0-row local DB hides it completely.** `20260818000100` first marked duplicate credit
    notes `status='reversed'` then `CREATE UNIQUE INDEX ON credit_notes(invoice_item_id)` — would ABORT on prod;
    `db reset` passed (0 local rows). Fix: the dedup **DELETEs** duplicates.
    Do NOT "fix" it with a partial index instead — the trigger's `SELECT … WHERE invoice_item_id = …` would match
    1-live + N-reversed and re-activate the wrong row. A migration whose repair path is unreachable locally must be
    tested on hand-built dirty data before it ships. (§8.68)
    Deleting the duplicates is safe only because they were undrawn (no `credit_applications` FK).

185. **A column can exist on the running DB but be created by NO migration — schema DRIFT —
    so a bare `DROP COLUMN` breaks `db reset` and would error on prod.** `tenants.suspend` existed locally, created by
    no migration, absent on prod. Use `DROP COLUMN IF EXISTS`. Local and cloud disagree by construction (§7.39,
    §7.89) — verify in `information_schema`, never assume the running DB equals the migration history. (§8.68)

186. **A `FOR EACH ROW` trigger that RAISEs aborts the WHOLE batch upsert, not just its row —
    and the app shows a useless generic toast unless it decodes the SQLSTATE.** Bit the coach attendance `.upsert(rows)` on
    credit-note `CN001`.
    Fix: raise with a distinct `ERRCODE` and map `error.code` (`SwimSyncApp/lib/attendanceSaveError.ts`). Any refusing
    trigger on a batch-written table needs this pairing. (§8.68)

187. **To prove an EDGE FUNCTION deploy actually shipped your code, `supabase functions download <slug>` then check
    `git status` is clean.** No public bundle to grep (§7.31/§7.51); `functions download` **overwrites the local
    directory with the DEPLOYED source**, so clean = live matches branch, a diff = it does not. Pair with `supabase
    functions list` (`version` bumps). It mutates your tree — run on a clean tree, not mid-edit. (`generate-invoices`
    v24, `credit-note-emails` v2, 2026-08-18; §8.69)
    - **⚠ The clean-`git status` check STOPPED WORKING (2026-10-14, CLI v2.119, §8.154):** `functions download` now
      returns TYPE-STRIPPED, re-formatted source, so every `.ts` file diffs by hundreds of lines with no real change.
      Use instead — BEFORE: `git diff --stat <last deploy sha> HEAD -- supabase/functions/<name>/` plus every
      `../<other-fn>/` file it imports (the deploy sha is in `docs/DEPLOYMENT.md` §11); AFTER: `functions list`
      (version bumped) + `grep` the downloaded file for a string only the new build has, then
      `git checkout -- supabase/functions/` to restore the tree.

188. **Transition tables are SINGLE-EVENT only — a trigger with `REFERENCING ... TABLE` and more than one event is
    rejected** (`ERROR: transition tables cannot be specified for triggers with more than one event`). Use **three
    triggers sharing one function**, branching on `TG_OP` over `newtab`/`oldtab`. Make it idempotent: one `.upsert`
    fires INSERT and UPDATE triggers together. (`20260818000700`; §8.70.)

189. **`CREATE OR REPLACE FUNCTION` cannot rename an input parameter** (`ERROR: cannot change name of input
    parameter`), nor change the result type (§7.150). Do **`DROP FUNCTION` + `CREATE` + re-`GRANT` in the same
    migration** — callable by nobody until granted (§7.87); a missing grant broke every package sale. Census callers
    and re-run their suites: a same-typed arg whose *meaning* changed (weeks→days) is a silent ×7 error.
    (`package_effective_end`, `p_ph_ext_weeks`→`p_holiday_days`, `20260818000600`; §8.70.)
    - **Adding a DEFAULTed parameter is the same trap in disguise (found at plan-review 2026-10-10, single-child
      packages).** `CREATE OR REPLACE f(a, b, c DEFAULT NULL)` does not replace `f(a, b)` — it creates a SECOND
      overload, and every existing 2-argument call then fails in PostgREST with **PGRST203** ("could not choose the
      best candidate function"). DROP the old signature, CREATE the new one, re-apply the captured ACL (a new
      function grants EXECUTE to PUBLIC — `anon` on a DEFINER function), and assert **one `pg_proc` row per name**.

190. **A coverage/attribution resolver lifted from the billing engine must carry the engine's TENANT filter, or it
    leaks across businesses.** The engine filters `.eq("tenant_id", …)` FIRST; without it a two-tenant parent gets a
    package extended that the engine would never draw. Any reuse of the draw predicate (extension, credit, report)
    needs the tenant clause; `holiday_covering_package` takes `p_tenant_id`. (§8.70.)

191. **Tailwind only generates classes it can SEE in `content` — and `SwimSyncAdmin`'s globs scanned `app/` and
    `components/` only, so literal class strings in `lib/` were purged.** `lib/classColours.ts` swatches rendered
    blank. Fix: `./lib/**/*.{ts,tsx}` in `tailwind.config.ts`; **a `content` change needs a dev-server restart** (`rm
    -rf .next`) — HMR does not re-scan. (§8.71.)

192. **`audit_log_insert` was COACH-SHAPED** (`actor_id = auth.uid() AND entity_type = 'lesson_session' AND
    coach_owns_session(entity_id)`, `20260804000300`); the admin lesson page's audit write got **42501**. Widened by
    `can_admin_tenant(session_tenant(entity_id))` (`20260819000100`), red-first. Any NEW client audit writer needs its
    own disjunct — the INSERT grant exists, so `table_grants` stays green and no grant check sees it. The coach app's
    `await supabase.from("audit_log").insert(…)` is UNCHECKED (silent); the admin save reports step `"audit"`.
    (§8.71.)

193. **The admin panel auto-scales its ROOT FONT-SIZE below 1536px wide** (`globals.css`, `43bef0c`: 16 → 15 → 14 →
    13px at 1536/1280/1152); Tailwind is rem, so **a driver pinning pixels pins the viewport**.
    `verify-invoice-controls`' `44x24` was red 2026-08-17..19 at 1280px. Read
    `getComputedStyle(document.documentElement).fontSize` in the same `evaluate`, assert in rem (±0.5px). (§8.72.)
    - **It also bends DESIGN.md's px type scale (2026-10-11).** `DESIGN.md`'s sizes are px (`text-body` 14px…), so as
      tokens they do NOT scale with the shell while every rem class around them does — at 1152px a 14px label sits in a
      13px-rem layout. Pick px-or-rem for admin `fontSize` tokens before the admin shell restyle (UI_RESTYLE_PLAN 1.6)
      and screenshot every admin restyle at 1440, 1280 and 1152px.
    - **The 13px step is gone (2026-10-14, the user's call):** it put Body at 11.4px and Label at 9.75px. The root now
      stops at 14px (≤1280px); `designTokens.drift.test.ts` fails on any root size under 14px. Scale everything
      together — never floor text alone (the controls would no longer fit their text).

194. **↪ Folded into §7.177 (2026-09-25)** — a repeat of that lesson; its unique detail now lives there.

195. **A TIMESTAMPTZ BOUNDARY HAS TWO AXES — TIMEZONE *AND* INCLUSIVITY — AND A PREDICATE CAN DRIFT ON BOTH WHILE ITS
    SIBLING SIX LINES AWAY IS RIGHT.** `mark_day_holiday`'s `deactivated_at::date > p_date` used the UTC date (§7.7)
    and exclusive `>`, while the engine clamps **inclusive** at the SGT date (`core.ts` `expectedTo =
    lastScheduledDate`, `dates.ts` `ms <= end`). Check BOTH the `::date` zone and `>`/`>=`; one alone still passes
    most tests. Fixed in `20260820000100`. (2026-08-20.)

196. **A UI FIXTURE WRITTEN WITH `ON CONFLICT … DO NOTHING` DOES NOT RESTORE A COLUMN A DRIVER MUTATED — SO A DRIVER
    THAT WRITES TO FIXTURE ROWS MUST RESTORE THEM ITSELF.** `verify-admin-lesson-detail` raises `capacity`;
    `fixtures-admin-calendar.sql`'s re-load kept it and `verify-admin-calendar` failed. Both fixes: `DO UPDATE SET
    capacity = EXCLUDED.capacity` (SELECT asserts it), and the driver restores the column and deletes its booked row
    in a `finally`. A re-load is not a reset. (2026-08-20.)

197. **A "NO-OP SUBSTITUTE" REFUSAL COMPARES THE PAID COACH (`class_rate_on().paid_coach_id`), NEVER
    `classes.coach_id` — BECAUSE `is_cover` DOES.** Assigning a lesson's own coach (`assign_session_coach`) records no
    cover (`lessonAttribution.is_cover` is `subCoach != termsCoach`); `20260821000100` refuses it on the MONEY axis.
    After a handover the axes diverge on past dates, so `classes.coach_id` would refuse a legitimate correction and
    allow the no-op. Pickers: lesson-detail `termsCoachOn(rates,…)`; Substitutes `classes.coach_id` (it never loads
    rates; DB is backstop). Guard runs **before** resolve-or-create (no `lesson_sessions` row on refusal). To revert,
    REMOVE the substitute, never assign them. (2026-08-21.)

198. **A "HARD" CAPACITY LIMIT IS A CHECK-THEN-INSERT, SO IT NEEDS A CLASS-ROW LOCK OR IT IS NOT HARD.**
    `book_makeup`, `book_trial`, `enforce_class_capacity`: under READ COMMITTED two last-seat writers → cap+1.
    `20260821000200`: `PERFORM 1 FROM classes WHERE id = <class> FOR UPDATE` before every count, in the `v_cap IS NOT
    NULL` branch (uncapped classes never lock). ⚠ Races are NOT provable in single-session pgTAP;
    `class_capacity_lock.test.sql` pins the lock STATEMENT per path. Any read-then-write limit needs the row locked
    first. (2026-08-21.)

199. **A `FOR ALL` RLS WRITE POLICY + A TABLE `UPDATE` GRANT MEANS AN RPC'S REFUSALS ARE BYPASSABLE BY A RAW PostgREST
    UPDATE — CLOSE IT WITH A `BEFORE UPDATE` TRIGGER, NOT BY NARROWING THE POLICY.** A raw `UPDATE classes SET
    is_active=false, deactivated_at=now()` skipped `deactivate_class()` (`classes_write` `FOR ALL`, `20260804000600`
    grant); refusals: roster children, future guests, unmarked lessons. The `20260810000100` header's claim otherwise
    was WRONG. You CANNOT fix it in the policy: `WITH CHECK` sees NEW, never OLD. `20260821000300`:
    `assert_class_retirable()` (SECURITY DEFINER, callable by nobody) from a `BEFORE UPDATE` trigger on true→false. ⚠
    Enforced only when `auth.uid() IS NOT NULL`; service_role (edge functions, Deno `retire()`) and superuser are
    exempt. ⚠ `RESET ROLE` does NOT clear `SET LOCAL request.jwt.claims` — also `SET LOCAL "request.jwt.claims" TO
    ''`. reactivate_class() is never guarded, by standing prohibition. It also refuses a false→false UPDATE that MOVES
    `deactivated_at`; a first date is accepted. (2026-08-21.)
    Once set, `deactivated_at` must not move — the engine reads that date as how far the class ran, so shifting it widens the expectation window.

200. **A BOOKING MUST RE-READ `is_active` UNDER THE CLASS-ROW LOCK, AND THE LOCK MUST BE UNCONDITIONAL — OR IT RACES A
    CONCURRENT RETIRE AND LANDS A GUEST IN A DEAD CLASS.** §7.198's lock missed it: uncapped classes took none (the
    FK's FOR KEY SHARE does NOT serialise against `is_active`) and is_active was never re-read. `20260821000400` locks
    UNCONDITIONALLY, re-reads `is_active` and `class_effective_capacity()` under it. Reverse race:
    `trg_class_retirement_guard` (§7.199). ⚠ Drops "uncapped never locks" and widens the 40P01 deadlock to every class
    — deliberate. ⚠ Roster axis (`enforce_enrolment_schedule` + `enforce_class_capacity`, which never re-checks
    is_active) NOT fixed here — `BACKLOG.md`. Structural pin `booking_retire_race.test.sql`, red-first. (2026-08-21.)

201. **THE ENROLMENT AXIS HAS THE SAME RETIRE RACE AS §7.200 — LOCK THE ENTERED CLASS BEFORE READING `is_active`.**
    Else an active enrolment lands in a retired class (§7.109). §7.198's lock missed it: `trg_class_capacity` returns
    early unlocked on uncapped classes. `20260821000500`: `… WHERE c.id = NEW.class_id FOR UPDATE`. ⚠ `NEW.class_id`
    ONLY — `c2` stays lock-free and `is_active`-BLIND (standing prohibition, HANDOVER §3): must not consult
    `c2.is_active`. Reverse race: `trg_class_retirement_guard` (§7.199). Pin `enrolment_retire_race.test.sql`. One row
    locked, so no new deadlock. (2026-08-21.)

202. **`add_unclaimed_student`'s ONGOING arm is ADMIN-ONLY — do NOT re-add the coach arm.** `20260821000600` requires
    `is_tenant_admin()` (was also `c.coach_id = current_coach_id()`, a §7.17 carve-out: "coaches must not add
    students"). A DECISION, not a bug fix (every new child goes through the admin; `BACKLOG.md` → *Deliberately not
    doing*; PRD §7.17). Callers: `SwimSyncAdmin/app/(admin)/{trials,students}/page.tsx`. ⚠ Don't rediscover the coach
    arm and re-add it. Tests: `trial_onboarding`, `class_capacity_limit` 16a (AUTH gate, never capacity). DOWN:
    `supabase/rollback/20260821000600…DOWN.sql`. (2026-08-21.)

203. **A cancelled-date subtraction is the `bookingsByDate` clamp under a new name — subtract from `expectedDates`
    ONLY, never from the union.** (`cancel_lesson`, `20260821000700`.) Dropping it from `datesToCheck` is §7.18: a
    cancelled date that also carries a live make-up/trial booking, OR real attendance rows, must still reach the gate,
    or the month SEALS (underbill, §11.6). `unmarkedOn()` calls
    `expectedStudentsOn(date, [], bookingsByDate)`; the row stays in `sessionIds`/`sessionByDate`. Same rule in
    `class_unmarked_lesson_dates`, `tenant_unmarked_lesson_count`, admin calendar, coach screens. Pin
    `cancelledLessons.test.ts`. `cancel_lesson()` refuses today/past, a marked session, live guests;
    `book_makeup`/`book_trial`/`schedule_extra_lesson` refuse a cancelled date — all under the §7.198/§7.200 lock.
    `restore_lesson()` refuses a sealed month — the marking floor does NOT (§8.48). (2026-08-21.)

204. **A cancelled-session mark-refusal belongs in `guard_attendance_date()`, not the UI** — §7.199 on attendance;
    hiding it is COSMETIC. `20260821000700`: after the correction carve-out (an existing row is always editable — the
    credit-note flow must never be closed by a flag), a NEW row on a `cancelled_at` session is refused, before
    `assert_markable_date`. `guard_session_date` refuses client set AND clear (a raw clear would bypass
    `restore_lesson()`'s sealed-month refusal); a CHECK ties `status = 'cancelled'` to `cancelled_at`. Pin
    `advance_cancel_lesson.test.sql` 19. (2026-08-21.)

205. **A reconcile that reads TIME-VARYING state must be scoped to the ONE unit whose change fired it — never to a
    shared key.** Date scope was sound for `20260818000700` (immutable input) but not `20260821000800` (live
    enrolments). **Key per (package, cancelled LESSON), scope `apply_cancel_reconcile(class, date)` to it**; a
    3-trigger fan (ins/upd/**del**) retracts a raw-deleted session (§7.199). Pin `cancel_package_extension.test.sql`
    14 (must NOT move another package). NO enrolment trigger, no re-fire on activation — deliberate. (2026-08-22.)
    - **Changing WHO a package covers must re-run both reconcilers for that package (found at plan-review
      2026-10-10, single-child packages).** Holiday and advance-cancel extensions are keyed (package, date) through
      `holiday_covering_package`, and nothing re-derives them when coverage changes — so a package moved to another
      child (or re-scoped) keeps extension days its previous holder earned. Any coverage-changing write (e.g.
      `reassign_package_child`) recomputes that package's extensions in the same transaction.

206. **A post-payment DEBIT is a SEPARATE `debit_balance` column, NEVER a signed `credit_balance`.**
    (`20260822000100`, §8.83.) The ledger assumes `pool = Σ(note amount − live draws)`, `pool ≥ 0`; negative consumes
    a note **with no `credit_applications` row** and **overcharges the parent**. They **NET at invoice-application
    time**, never in the balance. So `parent_tenant_balances.debit_balance` (CHECK ≥ 0) is separate and
    `credit_balance` keeps its ≥ 0 guard. `partial_payment.test.sql`: a void against a **paid** invoice sets
    `debited_at` ONLY (not `reversed_at`); **re-correcting is REFUSED (`CN002`)** (`BACKLOG.md`). **Don't "simplify"
    this to one signed column.** (2026-08-22.) *(§7.206's blanket `CN002` was later refined: the PENDING case
    auto-unwinds — §7.207, §8.84.)*
    The two coexist and NET at invoice-application time: `apply` folds the debit into the cash base (`gross − package + debit`), never in the balance.

207. **The auto-unwind of a pending debit MUST take the balance row `FOR UPDATE` BEFORE it reads whether the draw is
    still pending — reading first is a silent DOUBLE REFUND.** (`20260822000200`, §8.84, §7.206.) Fix: `PERFORM 1 FROM
    parent_tenant_balances … FOR UPDATE` first. The clearing UPDATE must carry `AND folded_at IS NULL AND
    written_off_at IS NULL` so it can never strip a settled draw. A concurrent `apply_credit_to_invoice` /
    `write_off_parent_balance` between check and SUM re-credits IN FULL; the `debit_balance ≥ 0` CHECK does NOT save
    you. Pin `partial_payment_followups.test.sql`. (2026-08-23.)

208. **A standalone/adjustment invoice in the CURRENT month collides with `UNIQUE(parent_id, tenant_id,
    billing_month)` and makes the engine SKIP the whole month — a silent permanent underbill.** One invoice per parent
    per month (`20260718001100`); `core.ts` ~:1266 `already_exists` skips, seals, and will never reprocess.) Needs
    `invoices.kind` (`'lessons'`/`'adjustment'`), a partial unique index per kind, and the guard filtered to
    `kind='lessons'` — an ENGINE change. (§8.84; 2026-08-23.)
    Decision: collect-now was dropped in favour of a write-off ramp.

209. **To block an action several RPCs can trigger, guard the shared TABLE write, not each RPC.** (§8.84.) First
    scoped to `set_parent_tenant_active`, but `set_students_active` (`20260719001200`) and `close_student_enrolment`
    also flip `parent_tenants.is_active`, so use a `BEFORE UPDATE` trigger (WHEN true→false), balance read `FOR
    UPDATE`. DEBIT-ONLY — credit preserved by design. Pin `partial_payment_followups.test.sql`. (2026-08-23.)

210. **`mailer_otp_exp` is ONE global knob for EVERY email-link lifetime — there is no invite-only expiry.**
    (`generateLink({type:'invite'})`, `provision-tenant/route.ts`; `otp_expiry` in `config.toml`.) **Change it on PROD
    via** `PATCH /v1/projects/{ref}/config/auth` with `{"mailer_otp_exp": N}`, **NOT `supabase config push`** — it
    overwrites the WHOLE remote auth config from local `config.toml`. Invites, magic-links and password recovery all
    share it. The CLI cannot READ it; use GET or the dashboard. `inviteEmail.ts` copy is COUPLED — change both. 86400
    since 2026-08-23. (§8.85.)

211. **Dropping a column breaks every SECURITY DEFINER function BODY that writes it and every `SELECT t.* INTO rec`
    that later reads a field of it — NOT just the client `.select()` lists.** (§7.123/§7.145.) `set_class_terms`,
    `disable_coach` (`SELECT c.* INTO v_class`) failed at RUNTIME only (plpgsql binds record fields at execution)
    (`record "v_class" has no field "location_name"`). Sweep with `grep -rn location_name supabase/migrations` (bodies
    and record-field reads); redefine writers in the same migration. (§8.88, `..._contract.sql.hold`.)

212. **A PostgREST embedded-to-one join hidden by RLS returns `null`, not an error — a policy/grant gap ships as
    silently blank UI, invisible in testing.** `classes.select("…, locations(name)")` gave `location: null` (§7.16,
    §7.125). Assert **non-null as coach AND parent** (`locations.test.sql`); policy + GRANT in one migration. (§8.88.)

213. **An expand/contract sync trigger for a column→FK promotion must choose its direction by WHAT CHANGED (OLD vs
    NEW), not by "is the FK set" — and be created AFTER the backfill, not before.** Key on `NEW.location_id IS NOT
    DISTINCT FROM OLD.location_id AND NEW.location_name IS DISTINCT FROM OLD.location_name`, else a rename SILENTLY
    REVERTS (after backfill every row has an id). Created before the backfill, the backfill fires the mirror path and
    rewrites free text, breaking the DOWN's "columns untouched" guarantee — create it AFTER. (§8.88.)

214. **An expand/contract column DROP must sweep the UI DRIVER fixtures too — not only `supabase/tests`.** The 14
    `.claude/skills/run-ui-playwright/drivers/fixtures-*.sql` + three `verify-*.mjs`; the teardown never deleted a
    leaked `locations` row (EXPAND); on CONTRACT the INSERT hard-errors. Insert an explicit `locations` row →
    `location_id`, teardown deletes it AFTER classes (ON DELETE RESTRICT); translate driver UPDATEs of the dropped
    column to another non-schedule attribute (`colour`). Check: `grep -rln location_name .claude`. (§8.89.)

215. **A UI driver that builds a date-header regex from Node's `toLocaleDateString` will silently stop matching the
    app's rendering the month it disagrees — and for September it DOES: Node's en-US short month is "Sep", the
    browser's CLDR is "Sept".** The driver (Node) and app (browser) can format one date differently;
    `verify-cancel-lesson.mjs`'s card never entered the DOM (red 2026-08-24..27, looked like an app regression). Match
    prefixes (`${weekday}\w*`, `${month}\w*`). §7.122. (2026-08-27.)

216. **A PostgREST filter on an EMBEDDED column restricts the parent rows ONLY when the embed is `!inner` — over a
    plain (left) embed it returns EVERY parent row with the embed nulled, a silent wrong answer worse than the cap.**
    (§7.70.) Use `parent_students!inner(parents!inner(profiles!inner(…)))` **only while that field is searched**. A
    permanent `!inner` drops parentless rows; a base column needs no change. **A to-MANY embed NARROWS too**
    (`invoice_items!inner` strips non-matching items, misstating the WhatsApp reminder + CSV) — push to-many only
    where the display does not need the full set; invoices keep STUDENT search client-side (parent search is to-ONE).
    Sibling of §7's "PostgREST returns null for the ENTIRE select when one embed fails". (§8.91.)

217. **In a PostgREST `.or()` quoted value, a single-backslash wildcard escape (`\%`) still matches EVERYTHING — the
    backslash must be DOUBLED (`\\%`) to survive the parser's unquoting.** Values are quoted so `,()` stay literal,
    but PostgREST unescapes `\x`→`x` before `*`→`%`. `"*\%*"` matched all; `"*\\%*"` none. Use `orValue`
    (`SwimSyncAdmin/lib/tableSearch.ts`); the unit test checks string SHAPE only — the DB probe is the proof. (§8.91.)

218. **A `SECURITY DEFINER` RPC does NOT skip triggers, so changing `tenant_id` while a cross-tenant FK (`level_id`)
    is still set trips the tenant-guard trigger — this SHIPPED a live production bug.** `reassign_student_tenant()`
    left `level_id` set, so `trg_student_level_tenant` (`UPDATE OF level_id, tenant_id`) raised `check_violation` —
    every move of a levelled student failed silently in prod. SECURITY DEFINER changes the ROLE (bypassing RLS), never
    trigger firing. Rule: whenever an RPC moves a row across the tenant boundary, null every cross-tenant FK it carries
    in the SAME update. (2026-08-28, §8.91.)

219. **A completeness count over an EMPTY list is vacuously COMPLETE — `done === total` is true at `0 === 0`, and it
    reports "finished" for exactly the records nobody can act on.** Bit the Assessment tab (§8.93): a child with no
    level / no skills showed **fully assessed**, and "every skill at top grade" (vacuous over `[]`) offered a
    promotion out of a level they are not in. Now explicit refusals (`!noSkills && …`), the empty case is its OWN
    state ("Needs a level"), vitest pins both. **Rule: before writing `done === total`, ask what the predicate means
    when the list is empty**, and make it a distinguishable third answer. Cousin of §7.100. (2026-08-29, §8.93.)

220. **A `NOW()`-stamping trigger cannot be tested for "the timestamp advanced" inside a pgTAP transaction — and the
    naive test passes against the unfixed code.** `NOW()` is the TRANSACTION timestamp and the suite is one
    `BEGIN…ROLLBACK` (§7.16), so comparing them can never observe an advance; backdating with a plain `UPDATE` is clobbered by the trigger
    under test. Plant the old timestamp under a disabled trigger:
    `ALTER TABLE … DISABLE TRIGGER <name>; UPDATE … SET graded_at = NOW() - interval '90 days'; ALTER TABLE … ENABLE
    TRIGGER <name>;`. Examples: `skill_progress.test.sql`, `student_merge.test.sql`, `drivers/fixtures-assessment.sql`.
    **Corollary:** a future `service_role` backfill of that column must `DISABLE TRIGGER` too — recorded in the
    migration's comment, since nothing structural enforces it. (2026-08-29, §8.93.)

221. **An `ON CONFLICT DO UPDATE` array upsert REFUSES THE WHOLE STATEMENT if the array names one conflict key twice**
    ("cannot affect row a second time"), so batching an optimistic UI's gesture must DEDUPE before it sends. Bit the
    Assessment grid's paint mode (a stroke crossing one cell twice). **(a)** the failure is atomic: restore the
    WHOLE-stroke snapshot and refetch, never just the last cell; **(b)** "clear" is a DELETE and cannot ride in the
    batch — hence the prohibition that **paint mode never paints "not set"**. (2026-08-29, §8.93.)

222. **The admin panel's sidebar is a hard `w-64` with no breakpoint, so EVERY admin page has ~70px of content at
    390px portrait.** Found by `verify-assessment.mjs`, which runs at a phone viewport deliberately; panel-wide (`components/Sidebar.tsx`,
    `app/(admin)/layout.tsx`'s `p-8`). **RESOLVED BY DECISION, not a fix: the admin panel is a desktop/tablet surface
    BY INTENT** (user: *"I don't intend on making the admin webapp a mobile app"*; Assessment is done on a tablet). **Not a latent bug; a boundary.** **(a) do not "fix" it
    page-by-page**; **(b)** no horizontal-overflow assertion catches a squeezed layout — to test a narrow viewport,
    assert the content column's width, not `scrollWidth`. `BACKLOG.md` → *Deliberately not doing* holds the decision.
    (2026-08-29, §8.93.)
    - **Obsolete 2026-12-14 (§8.194):** `a9cc4400` hides the sidebar behind a drawer below 800px.

223. **A UI copy change silently breaks any Playwright driver asserting that string — and PLURALISING A VERB is
    the case a substring regex misses.** "1 child **needs** a level" broke `verify-assessment.mjs`'s `/need a level/i`
    (the red names the driver, not the copy — §8.65). **Before changing any user-visible string, grep the whole repo
    for it** (`grep -rn "<string>" . --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=.git`) — it had four
    call sites. **(a) Write the driver's regex to tolerate the inflection it is not asserting** — `/needs? a level/`.
    **(b) A deploy record is NOT a call site to update:** DEPLOYMENT §11.46 quotes the old string as what was grepped
    that day; rewriting it falsifies the record — a re-verifier would check a string that was never served. (2026-08-29, §8.94.)

224. **↪ Folded into §7.163 (2026-09-25)** — a repeat of that lesson; its unique detail now lives there.

225. **A driver must never RESTATE a date its fixture computes from `now()` — ask the database what it
    inserted.** `verify-trial-visibility.mjs` asserted `/\d{1,2}\s+Aug/` against a fixture booking the next Saturday
    in SGT; red on 2026-08-30 when that fell in Sep — the calendar moved (§7.122's question via a month boundary).
    Fix: the driver's `sql()` helper reads `to_char(session_date,'FMDD')`/`'Mon'` off the fixture row. Keep `\w*` on
    the month — 'Sep' and 'Sept' must both pass (§8.90). ⚠ **When auditing, ask whether the FIXTURE's date is absolute
    or relative, not whether the DRIVER's assertion looks hardcoded** — `verify-bulk-setall`'s `11 Jul` and
    `verify-class-students`' `4 May 2026` are safe (fixtures insert literal `'2026-07-04'` /
    `'2026-05-04 12:00:00+08'`). A fact written down twice drifts (§7.223, §7.224): keep ONE copy, derive the other.
    (2026-08-30, §8.95.)

226. **A Playwright `clock.install()` CANNOT fake `markable_floor` — it is client-side, and the floor is Postgres
    reading the real clock.** `verify-bulk-setall` / `verify-unmarked-lessons` froze the browser at 15 Jul 2026 with
    July lessons; on 2026-09-01 `markable_floor` (1st of LAST month) dropped them. Proven by pinning
    `session_window_start()` to `2026-08-01` (control `2026-07-01` passes). **Invisible in a screenshot**: an empty
    backlog is a normal screen.
    ⚠ **THE FIX IS "LAST MONTH", NOT "THE LAST FEW DAYS", AND THE REASON IS A SECOND CONSTRAINT.** The fixture also
    drives invoice generation and **a billing month must have ENDED to be billable** (PRD §7.7). Use the last two
    Saturdays of the PREVIOUS month (last Saturday is ≥ the 22nd, so minus seven stays in-month).
    ⚠ **Also watch the ENROLMENT date.** The bound is `max(server floor, earliest enrolment)`; back-dating enrolment
    drags extra unmarked Saturdays in and "the backlog clears" can never pass. Put it just before the marked lesson (`missing_sat - 10`).
    ⚠ **When auditing, grep ISO dates too, not just month names** (missed `/date=2026-07-11/`). A correctly derived
    fixture cannot be validated by the floor-override trick (floor and `now()` disagree by construction); test those
    against the real clock. (2026-08-30, §8.95.)

227. **A Singapore calendar date compared against a `timestamptz` through a ZONELESS `T00:00:00` puts the
    boundary at the VIEWER's midnight, not Singapore's** — §7.7's axis. `isFreshGrade(gradedAt, since)`
    (`SwimSyncAdmin/lib/assessment.ts`) parsed `` `${since}T00:00:00` ``, so west of Singapore fresh grades read as a
    previous round's. Fix: `` `${since}T00:00:00+08:00` `` (no DST). Nightly 2026-08-29: `verify-assessment` 21/27.
    ⚠ **THE REPRODUCTION IS A TIMEZONE, NOT A CLOCK.** The condition is "the device's date differs from Singapore's":
    `TZ=Pacific/Midway node verify-assessment.mjs` reproduces 19 h/day. **Reach for a zone before reaching for
    `clock.install()`** (which cannot fake a server timestamp — §7.226). A `TZ=UTC` run alone proves nothing.
    ⚠ **DO NOT "FIX" THIS BY PINNING `timezoneId` IN THE DRIVER.** 43 of 50 drivers do not pin it; the unpinned driver
    on a UTC runner caught this bug. Pinning would have hidden it.
    ⚠ **The display half is the same axis and needs the house helpers.** `toLocaleDateString("en-SG", …)` with no
    `timeZone` renders the DEVICE's date; use `toSgDate()` then `formatSgDate()` (`lib/lessonDates.ts`).
    ⚠ **The driver is TIME-DEPENDENT coverage; the deterministic pin belongs in vitest.** `assessment.test.ts` asserts
    the boundary across five zones via `process.env.TZ` (as `lessonDates.test.ts` / `tableSort.test.ts`). A zoneless
    literal like `"2026-09-01T00:00:00"` (which the database never produces) in a test pins nothing — both sides move together. (2026-08-30.)

228. **The nightly uploads its SCREENSHOTS, and nobody had ever opened them — do that FIRST when a UI driver
    reddens.** `gh run download <run-id> -n ui-driver-run -D <dir>` pulls logs *and* `shots-<driver>/` PNGs.
    `verify-tenant-provisioning`: two wrong hypotheses, settled by `prov-created.png` showing "Creating…". **Run this
    before forming any hypothesis about a driver red.**
    ⚠ **THE CAUSE: a fixed `waitForTimeout` after an action that round-trips an API route.** **A fixed sleep converts a
    slower machine into a fake PRODUCT failure.** Wait for the OUTCOME — `page.waitForFunction` on success *or* error
    copy, generous timeout — never for a duration.
    ⚠ **DO NOT READ TOTAL WALL TIME AS RUNNER SPEED.** CI ran 8 checks vs local 15 (the red bailed out of a
    sleep-heavy block). **Compare like segments, or compare nothing.**
    ⚠ **A whole-body regex can PASS on a row the driver does not own.** `/SWIM-[A-Z2-9]{4}/` over `innerText("body")`
    matched the seed's `SWIM-TEST` in the table (§7.75, §7.101). Scope an assertion to the element the action produced.
    ⚠ **A detail string must not print the failure case as a success branch.** `noKey ? "warned + link shown" :
    "sent"` printed `sent` on failure. Print what was observed; give the neither-branch case its own words.
    ⚠ **A fallback that reads an attribute the app never renders is DEAD CODE that silently disables the
    driver.** `data-tenant-id` exists nowhere in the admin panel, so the `/api/resend-invite` fallback never ran and
    checks inside `if (inviteLink)` went unrun (§7.100's shape). Replaced with a named precondition (`RESEND_API_KEY`
    must be UNSET) and a loud skip: **a shrinking denominator is not a signal anyone reads.**
    ⚠ **When auditing for the dead-attribute shape:** `grep -o 'getAttribute("data-[a-z-]*"' drivers/*.mjs`,
    then grep the app for each name (`data-status` in `verify-admin-lesson-detail` is real). (2026-08-30.)
    - **Hit again (2026-11-24, §8.177):** `verify-admins` slept 3 s after Deactivate; the cold `/api/deactivate-admin`
      outlasted it, the next step's `goto` aborted the request, and the deactivate NEVER LANDED (row still busy in
      `admins-03-deactivated.png`) — nightly `45325262634`. Fixed `0296e88` + `e4c53c7` (all five row actions wait for
      the outcome). The note did not stop it: 28 click-then-sleep (≥2 s) sites remain in 10 drivers.
      **Promotion → BACKLOG** *A CI grep for click-then-sleep in UI drivers*.
    - **Promoted (2026-12-13, §8.184, `4c5edcce`):** `drivers/check-click-sleep.sh` (CI `repo-invariants`) refuses a
      `.click(…);` followed by `waitForTimeout(≥2000)`; opt out with `// sleep-ok: <why>`. Replace with `lib.mjs`
      `untilText` / `settles` (page) or `pollUntil` (DB). The real count was **37 sites in 18 drivers + `appLoginDies`** —
      the BACKLOG's regex matched only a variable named `page`. ⚠ **Leaving `/login` is not landing:** the admin panel
      reads "Loading…" until it knows the role, so an outcome-wait on the URL alone let `verify-admins` read a loading
      page (red), and would have let `verify-tenant-provisioning`'s *absence* check pass on one (silent). Wait out
      "Loading…" too. Not covered: clicks through `tap()` / `pressByText()` (126 sites, mostly Expo — direct Supabase
      writes, no cold API route) → BACKLOG *Extend the click-then-sleep check to `tap()` / `pressByText()`*.

229. **`toSgDate()` THROWS on a malformed value ON PURPOSE — display and logic need DIFFERENT helpers, and
    "hardening" the shared one is how a loud crash becomes a silently wrong answer.** Its 34 call sites are mostly
    LOGIC compared **lexically** (`attendanceCompleteness.ts` backlog, `classCoverage.ts` bounds, `AssessmentGrid.tsx` →
    `isFreshGrade`, §7.227). A degrade → `parseDate` `NaN` → `expectedLessonDates` `[]` → "nothing expected", grades
    misclassify, billing silently blocked (caught by `/plan-review`, 2026-08-30). ⚠ **PROHIBITION: never add a NaN
    guard, a try/catch, or any degrade path to `toSgDate`, `todayInSg`, or `parseDate`.** For display use
    **`formatSgStamp(iso, opts)`** — degrades, never throws, DISPLAY ONLY, correct for a `timestamptz` **and** a bare
    `"YYYY-MM-DD"` (UTC midnight is 08:00 SGT the same day; east of Greenwich it never wraps). Use it for every
    rendered date; `formatSgDate` still takes a `"YYYY-MM-DD"` you already hold.
    (2026-08-30.)
    - **Edges, measured 2026-10-06 (Wave 8 credit-notes fix):** `toSgDate(null)` does NOT throw — it silently returns
      `"1970-01-01"`; `undefined` and `""` throw "Invalid time value". On a nullable column guard with a truthy check
      first (`x ? toSgDate(x) : "—"`).

230. **A source-scanning guard is only as good as its PARSER, and all three of its ways to lie are silent** —
    from `sgDisplay.drift.test.ts` (both apps). Enumerate and classify the reds before fixing anything.
    ⚠ **Blanking a comment must PRESERVE LENGTH** (overwrite with spaces), or every later match offset shifts.
    ⚠ **A template literal's `${…}` is CODE, not text.** Blank the literal segments; step over the substitutions.
    ⚠ **An allowlist matched by PROXIMITY is not an allowlist.** A flat 400-char window reached into a neighbouring
    function. Bound the window to the enclosing block. Pin every entry to file **and** content snippet, never
    file-level.
    ⚠ **Presence of an option is not correctness.** `timeZone: "UTC"` on a `timestamptz` is wrong 8 h/day (§7.227);
    the guard rejects UTC except where the `Date` was built as UTC. **And add a vacuity test**: assert the scanner
    finds call sites at all. (2026-08-30.)

231. **A guard lies in TWO directions, and testing it only one way proves half of it.** §7.230 is the parser; this
    is verdicts: a false RED and an invisible HOLE; §7.25's RED-proof only exercises the hole. From
    `authEmailConfig.drift.test.ts`:
    ⚠ **The false red lands on the line most likely to be EDITED.** `enable_confirmations = false # do not change`
    failed a raw-TOML compare (§8.65: a red nobody believes stops being an alarm). **Strip inline comments
    quote-aware, before unquoting.**
    ⚠ **The hole hides where the pattern's ANCHOR does not appear.** `/\{\{\s*\.(\w+)/` misses `{{ if .Emial }}` and
    double-captures `{{ .Data.foo }}`. **Find the enclosing constructs first, then the roots inside them**
    (`(?<![\w.])\.(\w+)`).
    ⚠ **A file that DOCUMENTS the rule it is scanned for trips its own guard** (email templates' "email clients strip
    `<style>`" comment). **Strip comments before scanning.**
    ⚠ **So: for every assertion, mutate BOTH ways** — break it and watch it redden, then make a plausible benign edit
    and watch it stay green. The second half is not optional. (2026-08-30.)

232. **A Supabase AUTH email template cannot be rendered through the live path without its own feature flag —
    there is no admin backdoor.** (`confirmation.html`, while `enable_confirmations` stays deliberately false — see
    `BACKLOG.md`.) **`auth.admin.generateLink()` mints a link and sends NOTHING** (hence
    `SwimSyncAdmin/lib/inviteEmail.ts`); `auth.resend({type:'signup'})` needs the flag; `admin.createUser()` does not
    send. ⚠ **Do not read "the template shipped" as "the template was sent."** Substitute: a structural diff against
    a production-proven template (`confirmation.html` markup is byte-identical to `recovery.html`) plus an offline
    render — and state that limit wherever the work is recorded.
    ⚠ **The hosted FLAG can be read back; the hosted TEMPLATE cannot.** `supabase config` has only `push`:
    `curl -s https://<ref>.supabase.co/auth/v1/settings -H "apikey: <anon>"`. ⚠⚠ **The field is INVERTED and
    the inversion is the trap: `"mailer_autoconfirm": true` means confirmations are OFF** — `true` is the safe state
    (confirmed on prod 2026-08-30). The template body stays a dashboard check, and a `config push` would carry the
    whole local config, toggle included. (2026-08-30.)
    `enable_confirmations` stays deliberately false — it stranded web parents (see `BACKLOG.md` → the shipped email-confirmation item).

233. **A source-scanning guard silently NARROWS when code moves to a new top-level folder — it does not fail,
    it just stops looking.** `SwimSyncAdmin` has no ESLint; structural rules are vitest source scans over a fixed path
    list. Hence the Students refactor's tiers live UNDER `app/(admin)/students/`, not top-level `ui/`/`domain/`/`dao/`,
    inheriting `sgDisplay.drift.test.ts`. When you add a guard OR relocate code, ask what each scan's path list still
    covers. Pattern: `tierBoundaries.drift.test.ts` — shrinking allowlist pinned by file AND content snippet, never
    file-level. (2026-09-12, the admin refactor.)

234. **Making a fixture now()-derived is only HALF the fix — the PAIRED DRIVER's own hardcoded dates rot the
    same day, and a hardcoded month can stay GREEN by matching UNRELATED dated data (green for the wrong
    reason).** `verify-unmarked-lessons.mjs` kept a hardcoded "2026-07" month picker (red from 2026-09-01);
    `verify-trial-visibility.mjs`'s coach-side `/\d{1,2}\s+Aug/` stayed green on an unrelated August date (§7.225).
    Rule: when a fixture goes now()-derived, grep the WHOLE driver for every date literal — form-fills AND assertions,
    on BOTH role-sides — and derive each from the fixture row. Weekday-dependent drivers: a booking `<= today` lands on
    TODAY, not NEEDS MARKING (§7.122); book strictly-past. (2026-09-12, nightly triage.)

235. **A `lib/` helper that takes the supabase client AS AN ARGUMENT is still a network reach from the caller —
    moving every `.from()` and `.rpc()` off a page does not get the client off it.** Students `page.tsx` still
    imported `@/lib/supabase` for `lib/studentStatus` helpers (`familyActiveChildren(supabase, …)`) that call
    `db.rpc()`, breaking "only `dao/` touches the client". Fix: bind them in `dao/<feature>.rpc.ts`
    (`export const familyActiveChildren = (id) => studentStatus.familyActiveChildren(supabase, id)`); the lib module
    does not move (drift-pinned to SwimSyncApp). The coach app's screens will hit this harder.
    (`docs/refactor/FEATURE_TIER_REFACTOR_PLAYBOOK.md` §1. 2026-09-12.)

236. **Grep a UI driver for the page's URL before crediting it with coverage — a driver's NAME says what it
    tests, not WHERE.** `verify-student-identity` was credited with admin Students coverage but is a coach-app driver
    that never opens `/students`; NO driver covers Merge or Rename there (queued in `BACKLOG.md`). Rule:
    `grep -lE '/<route>"' drivers/verify-*.mjs` is the coverage map; a table written from memory is a guess. Three
    such drivers hardcode ports and need a port-substituted copy for a worktree (BACKLOG). (2026-09-12.)

237. **A deep link into the Expo app is REPLACED by the landing tab, so the screen you asked for is mounted
    but hidden — assert its render by polling, and reach a nested-stack screen by PRESSING from the tab bar.**
    `app/_layout.tsx` does `router.replace(landing)`; the deep-linked screen survives `aria-hidden` (lib.mjs
    `includeHidden`) unless it is on the landing tab's stack, where it is popped (`/home/child/<id>`). Poll up to
    ~10 s (session-keyed effects); hidden = unpressable. Press the always-visible tab-bar label, then into the stack.
    (`verify-smoke-app.mjs`; `docs/TESTING.md` §5. 2026-09-13.)
    **Product half FIXED 2026-09-24 (§8.120)** — see §7.254: a deep link inside your own area is no longer
    replaced, so the requested screen is the visible one. `/login`, `/` and the other role's screens still redirect.

238. **Metro can serve a STALE bundle after an edit — grep the served bundle for a marker before believing a
    fix "didn't work".** The `…&unstable_transformProfile=hermes-stable` variant lacked the edit while `lazy=true` had
    it; `npx expo start --web --clear` fixed it. §7.31's rule: `curl` the bundle URL from the page's `<script src>`
    and grep for a string only the new code has. (2026-09-13.)

239. **Running a UI driver needs Docker + the Supabase stack + BOTH dev servers + Playwright at once, and on
    a tight machine that OOM-kills the Postgres container mid-run (exit 137) — recover with `supabase stop &&
    supabase start`, never a bare re-`start`.** Symptom: `supabase_db_SwimSync container is not running: exited`,
    and `supabase start` says "supabase start is already running" (stale lock). The runner hard-requires :3000 AND
    :8081; dev servers get reclaimed too — close what you don't use. Prefer `run-all-drivers.sh --only
    <name>` (~90 s) to the full sweep for one page. (2026-09-15.)

240. **A Playwright `waitFor({ state: "detached" })` (or an `exact:true` `getByRole`) on a button whose LABEL
    CHANGES on click resolves INSTANTLY — the relabel makes the locator match nothing, and "matches nothing"
    is reported as "detached".** A following `page.goto()` then aborted the in-flight POST and the mutation never landed. Wait on the RESULT:
    register `page.waitForResponse(r => r.url().includes("/api/x"))` BEFORE the click, `await` it, then read state.
    Bit `verify-tenant-suspension` (2026-09-16), whose nightly flake was a fixed `waitForTimeout(4000)` (§7.228).
    (`docs/TESTING.md` §5. 2026-09-16.)

241. **`sgDisplay.drift.test.ts` has a TWIN in each app, and BOTH scan `SwimSyncAdmin/app` — so a `toLocaleDateString`
    that MOVES between admin files must be repointed in the app twin's allowlist too, in the same commit, and you must
    run BOTH `npm test` suites.** Moving `formatBillingMonth` to `invoices/domain/invoiceRows.ts` went red on `main`
    (CI `frontend-tests (SwimSyncApp)`, run 35108878874). Playbook §2 gate: `cd SwimSyncAdmin && npm test` **AND**
    `cd SwimSyncApp && npm test` at every stage. Fix: repoint `SwimSyncApp/lib/sgDisplay.drift.test.ts` (`6fe19e6`).
    See the playbook §1-table "both twins" note. (`docs/refactor/FEATURE_TIER_REFACTOR_PLAYBOOK.md`.
    2026-09-16.)

242. **A `git add <pathspec>` that names a file `git mv` already moved fails the WHOLE `add`, and staging nothing
    else — so a stage commits only the rename and strands its real content on disk, where every gate still passes.**
    Classes refactor: `git add -A '<page>/' lib/tierBoundaries.drift.test.ts lib/locationOptions.ts
    lib/locationOptions.test.ts 2>/dev/null` after `git mv` of `locationOptions.*`. **The `2>/dev/null` is the trap.**
    Rules: after a `git mv`, do NOT re-list the moved paths in a later `git add`; never pipe a `git add` to
    `/dev/null`; **`git status` must be clean after every commit**. Recovered by fixup `7b19d8d`. (Classes refactor,
    2026-09-17.)

243. **A plan's grep assertion of the form "X must appear 0 times" MATCHES ITS OWN PROHIBITION COMMENT, forever.**
    E.g. `// Do NOT check strandedRes.error` matches `grep strandedRes.error` (`PLATFORM_REFACTOR_PLAN.md`) — a
    phantom violation. **Count over comment-stripped source**: `stripComments()` in
    `SwimSyncAdmin/lib/tierBoundaries.drift.test.ts` (why the fence's own checks never had this problem). Write plan assertions as "N in CODE" and name the tool that
    produced the number. (Platform refactor, 2026-09-18.)

244. **A bare `page.selectOption("select", …)` in a driver is a ONE-`<select>` DOM CONTRACT on the page under test,
    and nothing at either end says so.** `verify-platform-admin` relies on `@/components/Modal` rendering `null` when
    closed. A second unconditional `<select>` makes it silently drive the wrong control (strict mode does not fire for
    `selectOption`'s string form). Recorded in `platform/ui/StudentMoveSection.tsx`'s header. Its two "Search" buttons
    use `.first()`, so the student-move / family-status card DOM ORDER is a contract too. (Platform refactor,
    2026-09-18.)

245. **`verify-smoke-admin`'s exact-`h1` check cannot tell a page's REFUSAL branch from its content when both render
    `PageHeader` with the same title — so it is never evidence that an access gate works.** `/platform` renders
    `<h1>Platform</h1>` for both. The gate is asserted by `verify-platform-admin-scope` and `verify-platform-admin`
    (refusal TEXT). Don't count a smoke pass toward a gate change. (Platform refactor, 2026-09-18.)

246. **On a page that renders tenant names in TWO tables, `locator("tr", { hasText: <tenant name> })` is ambiguous
    and silently resolves to the FIRST one.** The platform page's Businesses overview matched first, and the failure
    read like broken tenant-narrowing. Scope with a second `hasText` (the parent's name) or a container locator.
    §7.75/§7.101. (Platform refactor, 2026-09-18.)

247. **Adding a route's PARENT directory to `SCOPE_DIRS` does not fence its nested `[param]/page.tsx` — each route
    unit needs its OWN entry, and nothing tells you it is missing.** `sources()` in `tierBoundaries.drift.test.ts`
    deliberately skips subdirectories holding their own `page.tsx`; the vacuity test cannot notice (`PAGES` derives
    from `SCOPE_DIRS`). Caught by `/plan-review`. Prove a nested scope is live with a breaker INSIDE it
    (`assessment/[classId]/ui/Break` → `../dao`). (Admin L-D, 2026-09-18.)

248. **A source-scanning test keyed on `page.tsx` loses coverage every time the tier refactor decomposes a page —
    silently, and while staying green.** `components/Table.test.tsx`'s §7.54 guard missed 24 tables moved to
    `<page>/ui/*.tsx`; widened to every non-test `.tsx` under `app/(admin)` (`b3bf04b`), RED-proven. §7.233's family.
    Before a refactor unit, `git grep -n 'page\.tsx' -- '*.test.ts*'` for any other. (2026-09-18.)

249. **Anything held in a component that renders BELOW a page's loading switch is destroyed on every reload, not
    just the first load.** Where `load()` flips `loading` on RELOAD (`makeups`, `trials`, `levels`,
    `assessment/[classId]`), `if (loading) return …` unmounts the child: keep `useTableSort` in the `domain/` hook,
    not a `ui/` table; `AssessmentGrid`'s "moved up to" flash never shows (BACKLOG). Before moving state into a
    child, check whether its parent unmounts it on reload. (Admin L-D, 2026-09-18.)

250. **A sole-importer `lib/` PAIR must move in ONE commit — moving half of it makes `lib/` import a route folder,
    and nothing stops it.** (`lib/adminAttendanceSave.ts` + `lib/adminAttendanceSaveDeps.ts`.) `tsc` forces the
    import and the fence never scans `lib/`. When the sole-importer grep (playbook §2) names a `lib/` sibling, move
    both together (Deps half into `dao/`). Assert every stage:
    `git grep -nE "from ['\"](@/app/|.*\(admin\)/)" -- 'SwimSyncAdmin/lib/*.ts'` → 0. (Lesson detail, 2026-09-18.)

251. **A hand-check that reports a product failure is wrong about as often as the product is — verify the
    CHECK before you believe it, and make its fixture writes THROW.** Both Admin L-E "failures" were the check:
    **service-role** counts span every tenant (scope by the page's `tenant_id`), and a fixture error never read
    (`is_active = false` without `deactivated_at`). `if (error) throw` on every fixture write, so a refused write can
    never be read as a product one. Shape: `docs/refactor/batch-e-handchecks.mjs`. (Admin L-E, 2026-09-21.)

252. **RETIRED 2026-12-14 with the user's yes — a stub of §7.58 (`docs/plans/GOTCHA_TRIAGE.md`).** **↪ Folded into §7.58 (2026-09-25)** — a repeat of that lesson; its unique detail now lives there.

253. **`CI=1 npx expo start` serves a FROZEN bundle — Metro does not watch files in CI mode — so every local
    driver run after an edit tests the code as it was at startup, and passes.** Found when a temp log never printed
    (§8.115). **Start Expo WITHOUT `CI=1`:** `npx expo start --web --port 8081 < /dev/null`. **Prove the bundle is
    current:** `curl` `/node_modules/expo-router/entry.bundle?platform=web&dev=true&…` and grep for a string only
    the new code has (§7.31). (Coach attendance, 2026-09-22.)
    A throwaway edit that appears and disappears within seconds proves the watcher.
    - **Refined 2026-09-26 (driver backlog, U5/U11):** grep for the CHANGED CODE, never a `// MUTATION-PROOF`
      marker — SWC/Babel strip comments (inside an object literal too), so the marker reads absent when the edit
      HAS arrived. And the default lazy web bundle does not contain the coach screens: fetch it with `lazy=false`.

254. **A coach's full-page load of ANY coach URL ends on Schedule, with the requested screen mounted HIDDEN
    beneath it — the root of §7.252.** `routeForSession` (`app/_layout.tsx`) replaced to `landingFor(…)`:
    `el.click()` works, but `page.url()` reads `/schedule`, `innerText` is empty (use `textContent`), and anything
    VISUAL is Schedule — reach the screen by an in-app tap. (2026-09-22.)
    **Product half FIXED 2026-09-24:** `isInsideLanding` (`lib/landing.ts`) skips the replace inside the user's own
    area; `/login`, `/` and the other role's screens still redirect. The tap advice is now caution only.

255. **A new table the ENGINE writes needs an explicit `GRANT … TO service_role` — its default privileges on new
    tables were revoked in `20260814000300`, and `table_grants.test.sql` deliberately does not cover service_role.**
    With a never-throwing log write it is a silent no-op everywhere. Grant in the migration, pin with
    `has_table_privilege('service_role', …, 'INSERT')`, make the Deno test read the row BACK, check the remote
    grant dump. (2026-09-22; `billing_runs.test.sql`, `runLog.test.ts`.)

256. **RETIRED 2026-12-14 with the user's yes — superseded by the admin-delete refusal design (§8.52): 33 actor FKs onto profiles are NO ACTION on purpose (`docs/plans/GOTCHA_TRIAGE.md`).** **Any FK onto `profiles(id)` must be `ON DELETE SET NULL` (or `CASCADE`) — a plain FK makes that admin
    undeletable.** `delete-admin` relies on the `auth.users → profiles` cascade; the schema does not enforce it.
    `billing_runs.ran_by` is SET NULL, pinned by a pgTAP delete. (2026-09-22.)

257. **The billing engine's early returns are REFUSALS TO ATTEMPT, not attempts** — `before_run_day`,
    `auto_disabled`, `tenant_suspended`, `month_not_ended`, `already_complete`. Run logs / metrics / "last run" must
    skip them (daily cron would bury real runs). One list: `NON_ATTEMPT_STATUSES` in `generate-invoices/runLog.ts`
    — new early-return statuses join it. (2026-09-22.)

258. **A table with an FK onto `tenants` breaks the Deno suite's teardown unless the FK cascades.** The
    service_role tenant delete fails, the tenant LEAKS, and the second `test.sh` pass runs on leaked state (§7.15).
    Append-only tables have no DELETE grant — use `ON DELETE CASCADE`, as `billing_runs.tenant_id`. (2026-09-22.)

259. **`billing_periods.invoices_issued` counts only the invoices the SEALING run created — not the month's
    total.** (Aug 2026 sealed on prod with 0 beside 9.) Never display it as "N invoices for the month"; count
    `invoices`. (2026-09-22.)

260. **`advance_cancel_lesson.test.sql` #21 fails when CI starts between 00:00 and 00:01 SGT.** (CI
    `35751015146`.) **FIXED 2026-09-25:** expectation now derives from `now()`; a red on #21 is always real. **Rule:**
    a pgTAP check whose answer depends on the time of day must compute its expectation from `now()`, not hardcode
    the answer for "most of the day".

261. **On the Expo WEB build, moving or deleting ANY imported file while a UI driver runs breaks EVERY screen, not
    just yours.** (A mid-run `git mv lib/referralShare.ts` overlaid the error screen; drivers died at login.)
    **Never move, delete or break-import any imported module while a driver runs** ("never edit the page" is too
    narrow). Not-yet-imported files are
    safe; hold them OUT of the tree until their commit. (2026-09-23; playbook §4.)

262. **The nightly's "tenant-suspension flake" is its FIRST parent-login control, not the admin checks.**
    `appLoginDies()` (`verify-tenant-suspension.mjs:58`) returned `null` when the form never appeared, read as FAIL
    (nightly `35753594101`) — §7.108's shape. **Triage:** one red on those two controls is a re-run; a red on the POST-suspend parent checks is never a flake
    (§7.263). (2026-09-23.) **Hardened 2026-09-24:** `appLoginDies(page, email)` in `drivers/lib.mjs` waits 45 s,
    ONE press; a form that never appears prints `CANNOT SAY — the login form never appeared` via
    `loginVerdictDetail()`. A red WITHOUT that text is a real verdict.

263. **`loginExpo` HIDES a broken post-login redirect — ~25 drivers pass through a login regression.** Its retries
    (`lib.mjs:40-72`) restore the session via `routeForSession`. **After touching `app/(auth)/login.tsx` or
    `features/login/`, prove it with a ONE-SHOT login** (fresh context, one press, no reload; URL leaves `/login` within 10 s) — `verify-app-auth.mjs`
    check 1, from `docs/refactor/app-fgh-handchecks-fence.mjs`. (2026-09-23.)
    - **Red once (2026-09-25, nightly `36071084202`):** parent check 1 sat 10019 ms on `/login`, no error on screen; coach
      168 ms, the parent's later logins fine; local re-run 191 ms, 25/25 — accepted as a cold-load flake by the user. The
      first nightly carrying `75aaa82` (the `isInsideLanding` redirect change). **A second check-1 red is a real verdict.**

264. **The `public-invoice` / `public-package` Edge Functions allow ONLY `content-type` — an added header breaks
    the page silently.** (`index.ts:27`.) A failed preflight renders "Invoice/Package not found", so
    `verify-smoke-app` stays green. Keep the bare `fetch`, `content-type` only, `FUNCTIONS_URL` as literal
    `process.env.EXPO_PUBLIC_SUPABASE_URL`, QR build inside the `try`. Local runtime answers preflight itself —
    `verify-app-money`'s header-NAME check is the only guard. (2026-09-23.)
    **Probed against prod 2026-09-26, both functions:** a preflight asking for `x-client-info` (or, on `public-package`,
    `authorization, apikey`) gets `Allow-Headers: content-type` back, so a browser refuses the request. The local gateway
    answers the same preflight with `Allow-Origin: *` and echoes every requested header, so a local run cannot fail this
    way. Re-probe only if `corsHeaders` changes.
    **Still true on CLI 3.6.0 (2026-12-11):** the local gateway kept answering preflight with `Allow-Origin: *`,
    so a local run still cannot fail this way. The JWT-called email functions use `_shared/cors.ts` instead (§7.408).

265. **Moving a setting from a global row to a per-tenant row, a read that swallows its `error` becomes a hidden
    DEFAULT — and on a billing schedule a default is an early bill that then seals the month.** Auto mode now
    FAILS CLOSED (`tenant_unreadable`, `generate-invoices/core.ts`); it RETURNS, never throws — one throw stops every
    business's billing. (2026-09-24; `docs/plans/ENGINE_TENANT_RUN_DAY_PLAN.md`.)

266. **A new engine early-return status has TWO registries, and the second one sends email.**
    `NON_ATTEMPT_STATUSES` (`runLog.ts`) and `shouldRetryTenantEmails` (`email.ts`, defaults to resend). Adding a
    status → decide it in both, with a test in `email.test.ts`. (2026-09-24.)
    `shouldRetryTenantEmails` runs on EVERY per-tenant status, defaulting to *yes* — an unreadable tenant may be suspended, so a new status must opt out explicitly.

267. **On the coach Schedule, NEEDS MARKING repeats DONE's text — scope any DONE-section press to after the
    "DONE" heading.** Use `pressAfterDone()` (`verify-cancel-lesson.mjs`, `compareDocumentPosition`, returns the
    COUNT; §7.101 — never a bare `.last()`/`nth`). (2026-09-24.)

268. **Auth links cannot be driven from an Expo on a non-default port.** Only `localhost:8081` is in
    `additional_redirect_urls`; GoTrue silently swaps an unlisted `redirect_to` for `site_url` (§7.41). `verify-app-auth.mjs` needs **exactly :8081** (`docs/WORKTREES.md`).
    (2026-09-24.)

269. **Mailpit is shared by every session on the stack — never `DELETE /api/v1/messages`.** Filter by recipient
    AND `Created` after your send, as `verify-app-auth.mjs` does. (2026-09-24.)

270. **Every early-return branch of a screen's load hook must set what the route's render guard checks.**
    `useAttendanceLoad`'s cancelled branch skipped `resolved`, so its notice never rendered (since §8.81). In
    `load()`, pass `cls.title`, not state `classTitle`. Test:
    `features/mark-attendance/domain/useAttendanceLoad.test.ts`. (2026-09-24.)

271. **Vercel deploys EVERY commit of a multi-commit push, so a bundle-grep "before" control can already be
    after.** (`c4f8173`; §7.31, §7.51.) Grep for a string only the LAST commit adds, confirm the old source never
    held it (`git grep <old-sha>`), read `gh api repos/…/commits/<sha>/status`. (2026-09-25.)

272. **A driver fixture left loaded breaks `supabase test db`.** `fixtures-packages.sql` and `makeup_bookings.test.sql`
    share student `c5000000-…01` → §7.116, on a file never touched. Tear down every fixture you loaded (its
    `-teardown.sql`) before `supabase test db`. (2026-09-25.)
    - **A second shape (2026-09-26):** not an id collision but a GLOBAL count — `tenant_isolation.test.sql` #18
      counts every invoice and expects 2, so ANY invoice-bearing fixture left loaded reds it (`admin-table-geometry`
      did before this was noticed). **Fixed 2026-09-27:** #18 now counts only its own two tenants. Also note `run-all-drivers.sh --only X`
      leaves X's fixture AND its writes loaded — the next full `check-fixture-roundtrip.sh` then reports X as a
      leftover ("loaded but changed no rows"); run X's teardown and re-run.
    - **Hit again, third shape (2026-10-05, §8.138):** `makeup_bookings.test.sql` #19 counted EVERY make-up, so a
      sibling lane's `fixtures-front-desk-role` booking turned it red mid-session. **Fixed** the way #18 was: it now
      counts only its own classes (`cf000000-%`) — proven: with a sibling make-up loaded the scoped count passes and
      the old one fails. **Rule for any new pgTAP count: scope it to the file's own ids.**
    - **Hit again (2026-10-09, pin-clock lane 2):** after `run-all-drivers.sh --only attendance-guard`, the next
      `check-fixture-roundtrip.sh` failed that fixture on `users_pkey` (d0…aa) and its teardown silently cleaned up;
      twice in one session. Re-run = green. BACKLOG → *`--only` tears its own fixture down*.
    - **Fixed for the fixture half (2026-10-10):** `run-all-drivers.sh --only` now runs the fixture's
      `-teardown.sql` after a PASS (skipped after a failure, so the state stays inspectable; a teardown error is a
      warning). The driver's UI writes still stay until a reset — a teardown cannot undo those.

273. **To simulate a slow cold hydrate in a driver, never rewrite the Expo bundle, and don't delay it with
    `page.route` alone.** `domcontentloaded` absorbs it, so the helper never sees it; `setTimeout`-wrapping
    **crashes Metro** — restart Expo after. Admin races: slow `_rsc`. (2026-09-24.)
    The `setTimeout` wrap makes Expo's HMR register a bogus `./login` entry and Metro dies with `UnableToResolveError` — every later driver fails. Use it once for a proof, then restart Expo.

274. **`router.replace` to the route ALREADY showing re-mounts it — every `useState` on the screen is wiped.** A
    recovery link mounted `/reset-password` FOUR times; `routeForSession`'s replace lands only after its `profiles`
    read, so on CI or a slow phone it cleared the typed password (nightlies `36006182210`, `36071084202`) — and the
    invite form's name + password too. Fix: `showAuthScreen()` (`app/_layout.tsx`) skips a replace to the current
    path; one mount ~30 ms in (before `PASSWORD_RECOVERY`, before the form renders) remains and is harmless. Locally the read wins the race, so a driver must HOLD it: `holdProfilesRead()` (`verify-app-auth.mjs`,
    GETs only). A refill loop in a driver HIDES this — assert the typed value survived. (2026-09-26.)

275. **NativeWind's `darkMode` must be `"class"` — under the default `"media"` the web runtime throws on EVERY page
    load.** `global.css` sets the darkMode flag after `react-native-css-interop`'s `color-scheme.js` has loaded; the
    MutationObserver that notices it calls `colorScheme.set()`, which refuses under `"media"` ("Cannot manually set
    color scheme…"). Drivers allowlisted it from 2026-09-13. Fixed `7f969cb`; `lib/darkMode.drift.test.ts` pins it.
    ⚠ Under `"class"` a `dark:` variant applies only with `<html class="dark">` — i.e. never. Adding dark mode means
    toggling that class, not just writing `dark:` classes. Prod proof: served CSS holds `--css-interop-darkMode:class dark`. (2026-09-26.)

276. **A driver-only push to `main` still rebuilds BOTH prod apps — so a mutation proof left in app code ships.**
    Neither Vercel project has an ignore step (`SwimSyncApp/vercel.json` has no `ignoreCommand`; the admin has no
    `vercel.json`). "Driver-only, no deploy" is true only if the commit holds no app code. Before merging a test
    branch: `git diff --name-only main...HEAD` must list only `drivers/`, `docs/`, `BACKLOG.md`; after every
    mutation revert, `git diff --exit-code -- SwimSyncAdmin SwimSyncApp` must exit 0. Run the proofs BEFORE the
    final green runs, never after. (`docs/plans/DRIVER_BACKLOG_PLAN.md` ship steps 3, 6; 2026-09-26.)

277. **Pinning `session_window_start()` to a FUTURE month simulates nothing past next month's 1st.** Callers go
    through `markable_floor(tenant) = LEAST(session_window_start(), <month after last seal, else created_at>)`, and
    after `db reset` the seed tenant's `created_at` IS today with no `billing_periods` — so any floor later than
    today clamps to today. Only D = the 1st of NEXT month moves the effective floor. Assert
    `markable_floor(<tenant>)` equals the pinned floor, or refuse. Relative-date fixtures redden by construction
    under a pin (§7.226) — that is not a finding. (2026-09-26.)

278. **Anything that `CREATE OR REPLACE`s a function in the SHARED DB must restore it in an EXIT trap.** "The next
    `db reset` wipes it" fails after the LAST run, on Ctrl-C, and on a crash — every later driver, `supabase test
    db` and manual check then runs against the sabotaged body. Capture `pg_get_functiondef()` first,
    `trap restore EXIT INT TERM`, and assert the live value after. (§7.55; 2026-09-26.)
    **For a single pgTAP file, pin inside its own transaction instead → §7.307.**

279. **`launch()` (`drivers/lib.mjs`) AUTO-ACCEPTS every dialog — a "Cancel" check is vacuous unless it also
    asserts the DB row is unchanged.** RN-web `confirmAction` is `window.confirm`; under the auto-accept a driver
    that "presses Cancel" actually confirms, and a UI-only assertion can still pass. `page.removeAllListeners(
    "dialog")` before answering, and pair every Cancel/refusal check with a scoped DB-unchanged assert. (2026-09-26.)

280. **A new fixture's UUID prefix must be checked against `supabase/tests/`, not only `drivers/`.** On 2026-09-26
    nine "free" prefixes (`b2`, `b5`–`bc`) turned out to be used by pgTAP files — a fixture left loaded with a
    same-table id breaks `supabase test db` (§7.272). Check with
    `git grep -nE '<pp>[0-9a-f]{6}-0000' -- '*.sql' '*.mjs' '*.ts'` → 0 hits. And a teardown matches the FULL
    `'<pp>000000-%'` block, never `'<pp>%'`: random seed ids share any 2 hex chars 1 time in 256. (2026-09-26.)
    **Join codes and slugs too** — `SWIM-PKGA` was already `lesson_packages.test.sql`'s (U5). `git grep` them.

281. **A fixture must RESET every row its driver's "after" check counts — `audit_log` included — or a re-run's
    check passes on the PREVIOUS run's row.** `verify-coach-remove-student`'s "one audit row" stayed green under a
    mutation that wrote none, because run 1's row was still there; only the mutation proof exposed it. Loading the
    fixture is the reset: delete the driver's own writes (by entity id, never a seed `actor_id`), and assert a
    PRECONDITION count before every write. (Driver backlog U3, 2026-09-26.)

282. **Local GoTrue allows 30 sign-ins per 5 minutes per IP (`config.toml [auth.rate_limit] sign_in_sign_ups`),
    and the nightly's drivers share that budget.** A driver that proves "password unchanged" by signing in again
    after every refusal walks toward a 429 that reads as a product failure. Prove it from the `auth.users`
    `encrypted_password` hash instead, and keep sign-ins to the ones the check is about. (U9, 2026-09-26.)

283. **macOS `awk` counts BYTES, not characters — `length($0)` over-reports any line with `·`, `§` or `—`.**
    The ledger cap is 200 *characters*, but the documented measure was `awk 'length($0)>200'`: BSD awk
    (20200816) ignores the UTF-8 locale, so `§` and `·` count 2 and `—` counts 3. On 2026-09-27 it reported
    **33** over-cap `docs/SESSIONS.md` rows where **30** were, and read the three rows compressed on 2026-08-30
    (197/181/199 chars) as 204. **Measure characters with `perl -CSD -nle 'print length if …'`** (present on macOS
    and the Linux CI images alike). Every copy of the command — HANDOVER §9, `/update-docs`, BACKLOG, §7.119 —
    was switched the same day. (2026-09-27.)
    - **Same family, another tool (2026-10-07, §8.142): macOS `paste -d '\001'` does NOT mean byte 0x01** — `-d`
      takes `\0` as "empty delimiter", so the list became `"", "0", "1"` and an `awk -F '\001'` split never fired.
      A guard built on it read every file clean — caught only by the red proof (§7.25). Don't pipe two views of a
      file through `paste`; do both in one `awk` pass (`scripts/check-apps-sg-date.sh`), and give a scanner a canary.

284. **Postgres `LPAD` TRUNCATES input longer than the target width — `lpad('10000', 4, '0')` is `'1000'`.** A
    reference counter padded with a fixed width silently reuses an old number past 9,999 (wrong on a bank
    statement, then a `UNIQUE` violation = a failed billing run). A tenant billing ~800 families a month reaches it
    in ~13 months. Pad with `LPAD(v::TEXT, GREATEST(4, length(v::TEXT)), '0')` — all three live counters
    (`next_invoice_ref`, `next_credit_note_ref`, `next_package_ref`) do, checked from `pg_get_functiondef`
    2026-09-27. Found 2026-08-02 (`20260802000800_reference_overflow.sql`, §8.26); promoted from a ledger row.

285. **Under jest-expo, NativeWind `className` is NOT converted to styles** — the class string reaches the element
    as a raw `className` prop and `style` is empty. In a component test assert on `props.className`
    (`/\btext-white\b/`), never on `StyleSheet.flatten(style)`, which is always empty and passes a "not red" check
    vacuously. Recorded in `SwimSyncApp/jest.config.js` too. (2026-09-27, first component-render pass.)
    - A blur-save test on a CONTROLLED input with static props snaps back to the prop after `fireEvent.change`;
      pass the value in the blur itself: `fireEvent.blur(el, { target: { value } })`.

286. **A component test that presses nested text proves nothing about the Playwright drivers.** RNTL's
    `fireEvent.press` on a `Text` inside a `TouchableOpacity` bubbles to the handler; on RN-web a real click on the
    Text child does not always reach the Pressable (§7.10, §7.58 — why drivers use `pressByText`). Green here and
    red in a driver is the platform, not a contradiction. (2026-09-27.)

287. **A table's admin arm is not its only money arm — `invoices` is writable by any coach who serves the family.**
    `invoices_update` is `can_admin_tenant(tenant_id) OR coach_serves_parent(parent_id)`, `authenticated` holds
    **table-level UPDATE** on `invoices`, and the only column pin (`pin_invoice_public_fields`) covers
    `reference_number`/`public_token` — so a coach can rewrite `net_amount`/`status` directly. `confirm_invoice_paid`
    and `payment_records_insert` also admit the coach arm. The coach app shows no invoices (PRD §7.9), so the arm
    serves nothing. Dormant on prod (the only coach is the owner). **When auditing "who can move money", read every
    arm of every policy and the table's GRANTs, not just the admin helper.** Closed by Roles P11
    (`docs/plans/ROLES_PERMISSIONS_PLAN.md`). Same review: `app/api/create-coach` and `app/api/generate-invoices`
    check `role` only, so a **deactivated** admin passes (Roles P9). (Found by plan review, 2026-09-27.)
    - **Closed 2026-09-27 (§8.131):** migration C (`20260927000500`) removed `coach_serves_parent` from every money
      policy and `confirm_invoice_paid`; the two routes now ask `has_admin_area` (P9). A column grant was NOT the fix
      — §7.292.

288. **An owner-only RPC protects the owner only BECAUSE the caller is the owner.** The admin-management RPCs
    (`deactivate_admin`, `prepare_admin_delete`, `remove_admin_role`) refuse `p_profile_id = auth.uid()` and nothing
    else; `reactivate_admin` has no target check at all. That is safe only while `is_tenant_owner()` gates them —
    **widening who may call a function widens who it can target.** Before relaxing any caller gate, add the target
    rule explicitly (`p_profile_id <> tenants.owner_profile_id`) and pin it per RPC. Roles §5.4 does this.
    (Found by plan review, 2026-09-27.)
    - **Closed 2026-09-27 (§8.131):** migration D added the owner-target refusal to all four RPCs
      (`roles_admins.test.sql`). The ROUTES needed it too — §7.293.

289. **`handle_new_user` must NEVER take a privileged role from `raw_user_meta_data` — a public `signUp()` sets it.**
    Until `20260927000200` it read `role` / `tenant_id` from user metadata, and public sign-up is open (parents
    register), so `signUp({…, options:{data:{role:'platform_admin'}}})` produced a PLATFORM ADMIN and
    `{role:'tenant_admin', tenant_id}` an active co-admin of any business — confirmed on the local stack, live on prod
    until that migration. `generateLink({type:'invite'})` cannot set `app_metadata`, so trust comes from a
    server-minted row instead: `staff_invitations` (service_role only), keyed by a random nonce the route passes in
    metadata; a GoTrue insert is a PARENT unless it presents a valid unconsumed nonce for the same email, and
    `platform_admin` is never granted that way. Direct SQL (`session_user` postgres / supabase_admin — seed, tests,
    fixtures) stays trusted, fail-closed for everything else. **Any new staff-creating route mints an invitation**
    (`SwimSyncAdmin/lib/staffInvitation.ts`). Pinned by `supabase/tests/http/signup_trust.sh` in CI — HTTP, because
    of §7.295. Sibling of §7.86's "signup is open" RLS lesson. (§8.131.)

290. **PL/pgSQL resolves EVERY record field in an expression, so one trigger function shared by two tables cannot
    read `OLD.<col_of_table_B>` inside a `CASE` — even in the arm that is never taken.**
    `check_admin_role_present()` (on `profiles` AND `tenants`) did
    `CASE WHEN TG_TABLE_NAME = 'tenants' THEN OLD.owner_profile_id ELSE NEW.id END`; on `profiles` it raised
    `record "old" has no field "owner_profile_id"` — on EVERY profile insert, i.e. every sign-up. Use separate
    `IF` branches (a statement is planned only when reached). Caught before commit by `signup_trust.sh`'s parent
    check. Related runtime-binding trap: §7.211. (§8.131.)

291. **HTML radio groups are PAGE-wide by `name` — two grids on one page with the same names are ONE group.** The
    Roles page rendered every role's read-only grid and the editor with `name="area-<area>"`, so checking a radio
    in the editor unchecked the displayed grids (and a driver's `getByLabel` hit five matches). Give each grid
    instance its own prefix (`useId()` in `roles/ui/RoleGrid.tsx`). Caught by `verify-roles.mjs`. (§8.131.)

292. **`authenticated` may hold NO column-level grant and `public` may hold NO view — `table_grants.test.sql`
    assertion 6.** So "narrow `invoices` UPDATE to a column list" and "expose state through a view" are both
    refused by the suite, even though each is the textbook fix. Instead: pin columns against `authenticated` in a
    BEFORE UPDATE trigger (`pin_invoice_public_fields` now also pins the invoice email columns), close a whole arm
    in the policy (P11), and expose derived state as a PostgREST COMPUTED COLUMN — a function taking the row
    type, `select=*,credit_note_email_state` — whose read gate is the table's RLS. (§8.131, `20260927000100`.)

293. **A route that performs an auth side effect BEFORE the RPC that gates it can harm a target the RPC would
    refuse.** `delete-admin` bans the account, THEN calls `prepare_admin_delete`; once a co-admin could call it
    (roles), a co-admin targeting a pure-admin OWNER would ban the owner before the RPC refused. Every
    management route now calls `refuseOwnerTarget()` (`lib/adminManagementGate.ts`) before any ban / delete /
    invite link. The database stays the authority; the route only must not act first. Sibling of §7.288. (§8.131.)

294. **A commit-time (DEFERRED) constraint never fires in a rolled-back pgTAP test — so a test can build a shape
    production would refuse, and pass.** `trg_profiles_admin_role_present` requires every non-owner tenant_admin
    to hold a role AT COMMIT; `audit_log_tenant.test.sql` flipped a parent to `tenant_admin` of an ownerless
    business with no role, and nothing complained until migration B asked that (impossible) role. When a test
    constructs staff by direct UPDATE, make it the owner or give it a role; to TEST a deferred check, use
    `SET CONSTRAINTS <name> IMMEDIATE` (`roles_permissions.test.sql`). (§8.131.)

295. **pgTAP cannot act as GoTrue's database role — `SET SESSION AUTHORIZATION supabase_auth_admin` is refused to
    `postgres` (not a superuser locally).** Anything that branches on `session_user` (the §7.289 trust test) can
    only be exercised on its GoTrue side over HTTP: `supabase/tests/http/signup_trust.sh` drives `/auth/v1/signup`
    and `/auth/v1/admin/generate_link` against the running stack and cleans up after itself. (§8.131.)

296. **Resend `Idempotency-Key` semantics (confirmed from Resend's docs 2026-09-27, lane 2):** ≤256 chars, 24 h
    retention; same key + same payload replays the original response without re-sending; 409
    `invalid_idempotent_request` = key used with a DIFFERENT payload (the email WAS sent — settle as sent);
    409 `concurrent_idempotent_requests` = same key in flight (keep the claim); 400 `invalid_idempotency_key`.
    Tell the 409s apart by the body's `name`. **Unverified:** whether a 4xx-refused request uses up its key for
    24 h (harmless here — the claim keeps releasing). One key per email, reused by a human resend too
    (`CRASH_SAFE_EMAIL_CLAIM_PLAN.md` §2). (§8.131, `docs/handoff` email-claim.)

297. **`audit_log_tenant_of()` RAISES for any `entity_type` it has no arm for — including from a `SECURITY DEFINER`
    RPC.** A new audited entity type needs its arm in the SAME migration, plus a pgTAP asserting the audit row's
    `tenant_id`. Never dodge the raise by auditing under `'Tenant'` or passing a tenant — both lose the link to the
    entity. Definer-side sibling of §7.192. (`PACKAGE_REVENUE_REFUNDS_PLAN.md`, §8.132.)
    - **Hit again (2026-11-18, §8.168):** `set_parent_contact` audited under a new `'Parent'` type and raised. The
      correct arm already existed: **`'ParentTenant'`** — entity_id is the parent, the RPC supplies the tenant
      (a parent spans businesses, so it is not derivable). That is the one sanctioned "passing a tenant" case. The
      raise IS the check (any pgTAP that calls the RPC goes red), so no further promotion is needed.
    - **Hit again (2026-11-19, §8.173 — caught at /plan-review, before any code):** the plan said "copy the audit
      shape of `record_carried_over_package`" for `void_referral` under a NEW type `'referral'`. Copying an audit
      INSERT never carries the arm. A plan that names a new `entity_type` must name the arm in the same migration
      (`20261118000400` added `'referral'`). If it bites a fourth time, promote: a repo-invariants grep comparing
      `entity_type` literals in new migrations with the arms in the live body.

298. **`accounting_summary` used to repeat its revenue expression inside `RETURN QUERY`'s `net` CASE** — a new
    revenue component added to one copy only gives a silently wrong Net. Every component now flows through ONE
    `v_revenue` assignment. And assert `net` only on a wages-FINAL month: on `run_payouts` it is NULL, so a net
    check there passes on anything. (§8.132.)

299. **RETIRED 2026-12-14 — restates §7.25 (Phase 3 D2, the user's choice 2026-12-13; `docs/plans/GOTCHA_TRIAGE.md`).** **A red-first proof "against the old function" is vacuous when the test reads a column the old function
    lacks** — it errors on the missing column, not on the rule. Prove red by mutating the NEW body, one guard at a
    time, and record each mutation in the test header (§7.25 family). (§8.132.)

300. **`enforce_parent_package_lifecycle` resets `discount_amount` / `amount_payable` (and more) on EVERY insert,
    for every role, superuser included.** A fixture that needs a discounted or otherwise non-default package must
    superuser-`UPDATE` it after the insert, and assert that precondition before the assertion it enables — or the
    "payable, not total" check is vacuous. Since §8.132 `confirmed_at` is also pinned to `now()` for
    `authenticated`; write a fixture's past `confirmed_at` as superuser. (§8.132.)

301. **A driver cannot see current-month money on Accounting — the current month is never sealed.** An Accounting
    driver needs its OWN tenant with a superuser-written past month and a `billing_periods` row for that tenant
    only. Never seal the seed tenant: `markable_floor` follows `billing_periods`, and other drivers break.
    (`verify-accounting-packages.mjs`, §8.132.)
    - **Corrected (2026-12-13, §8.187):** "never seal the seed tenant" is too strong — `fixtures-attendance-guard.sql`
      seals a seed-tenant month on purpose and its teardown deletes it by `notes`. The enforced harm is a seal LEFT
      BEHIND, which `check-fixture-roundtrip.sh` pass 1 catches (`billing_periods +1`, proven red).

302. **The `Sep`/`Sept` trap came back a FOURTH time — so it is now a CI guard, not a gotcha.** Nightly
    `36791874903` (2026-10-01, the first run whose "last month" was September) went red on `invoice-admin` and
    `orphan-report`: both built `'Mon YYYY'` in SQL ("Sep 2026") against the admin's en-SG "Sept 2026" — a
    whole-token compare, so no `Sep ⊂ Sept` luck to hide behind. An audit found five more drivers passing only by
    that substring luck, and four carrying private copies of the right formatter. Three written warnings (§7.121,
    §7.215, §7.225) had not stopped any of them. **Every driver date label now comes from `lib.mjs`'s `sgLabel()` /
    `sgMonthLabel()`, and `check-driver-dates.sh` (CI) refuses `to_char(…'Mon|Dy|Day…')` and any
    `toLocale*String` / `Intl.DateTimeFormat` call outside `lib.mjs`** (en-CA ISO excepted; a non-label line opts out
    with a trailing `// date-label-ok: <why>`). Proven: red on `main`'s drivers (21 lines), red with the old
    `orphan-report` line restored, green fixed. **The lesson beyond dates: a trap that recurs after being written
    down is a missing guard** — `check-driver-ports.sh` is the same move. (2026-10-01.)
    - **Hit again (2026-10-06, §8.139) — in PRODUCT text this time:** the Wave 6 guard (PK001) builds "Mark 27 Sep
      first" with `to_char(…,'FMDD Mon')` in Postgres and the apps show it verbatim beside en-SG "27 Sept". The CI
      guard covers drivers only. Not a bug (September only, cosmetic) — filed as BACKLOG *The guard message says
      "Sep" where the apps say "Sept"*; the promotion for DB-built user text is that item, not a new check.
    - **Closed on every PRODUCT surface (2026-10-09) — two guards, one per half.** That item turned out to be 13
      DB functions (31 `to_char 'Mon'` calls: booking, cancel/restore, refund, enrolment start, both attendance
      guards), plus five hand-typed month lists (the invoice, credit-note and package emails, the admin's Billing
      months label, the public package page). All now say "Sept". **DB:** migration `20261009000100` adds
      `sg_date_label(date, format)` — `to_char` with "Sep" widened, every other token untouched — and
      `supabase/tests/sg_date_label.test.sql` scans `pg_proc` for any function still formatting `'Mon'` through
      `to_char` (red on the old bodies: it named all 13). **Source:** `scripts/check-sept.sh` (CI, G-Sept) refuses
      the word `Sep` on a code line in either app or any edge function, an `"en-US"` Intl (whose short month is
      "Sep"), and `to_char(…'Mon')` in any migration from `20261009000100` on; marker `// sept-ok: <why>`.
      `YYYY-MM` billing-month keys are not display and stay `to_char`. **For a date inside a DB message, reach for
      `sg_date_label`; in TS, `formatSgStamp` or spell it "Sept".**
    - **Hit a FIFTH time (2026-10-11) — from the DESIGN DOC this time.** `DESIGN.md`'s One Date Style wrote `Sep 2026`
      / `22 Sep 2026`, so the coach Schedule restyle hand-typed a `MONTHS` list with "Sep" (`scheduleFormat.ts`). G-Sept
      caught it before commit — the guard works. **"Sept" is the answer, and it is settled:** the DB (`sg_date_label`,
      13 functions), the emails and en-SG `Intl` all say it. `DESIGN.md` is corrected to match; a design doc example is
      not licence to add a `// sept-ok` marker.
    - **Hit a SIXTH time (2026-12-11, §8.179) — in a pgTAP expectation.** A new `throws_like` pattern matched
      `'%15 Sep 2026%'` against `sg_date_label`'s `15 Sept 2026`; the assertion went red on the first run, so it cost
      one re-run and nothing shipped. No new check: a wrong expectation fails loudly by itself, unlike product text.

303. **A pgTAP file that writes a LITERAL date through a guarded path is a time bomb with a date on it.** On
    2026-10-01 `main` CI went red on `trial_onboarding` (10/35), `session_coach_roster` (3/41) and
    `class_shadow_coaches` (1/49) with no code change: each wrote `'2026-08-…'` as `authenticated` through
    `book_trial` / an attendance insert, and `markable_floor()` — at most `session_window_start()`, the 1st of LAST
    month — passed August that morning. The product was right; the tests had expired. CI runs on push only, so the
    first push of the month found it. Fix: a `td` temp table at the top of each file derives every date from
    `session_window_start()` (first Saturday on/after it, offsets for the rest, payroll months via `to_char`), with
    `GRANT SELECT ON td TO authenticated` because the probes run as that role. Literal dates are still fine where
    nothing guards them (superuser inserts, `trial_rate_on`, rate `effective_from`). ⚠ **Pinning
    `session_window_start()` to a FUTURE month cannot validate a file whose lessons must also be in the past** —
    `now()` does not move, so the dates land in the future and fail by construction (the `simulate-date.sh` caveat,
    §7.226). A pinned PAST floor is a fair check. (2026-10-01.)
    **Now enforced in CI → §7.305** (`scripts/check-test-dates.sh`).

304. **Two fixtures that each derive "a Saturday" for the SAME seed class will land on the same one, some days of
    every month.** `fixtures-packages.sql` used "most recent Saturday − 7"; `fixtures-unmarked-lessons.sql` owns L (last
    Saturday of last month, left unmarked on purpose) and L−7. From the 1st to the month's first Saturday they are the
    same date → duplicate `(class_id, session_date)` in `check-fixture-roundtrip.sh`'s co-load pass (red on 2026-10-01,
    hidden until §7.303's pgTAP fix let the job reach that step). The week after, packages lands on L itself and
    silently fills the lesson the other driver needs MISSING — no error at all. 247 of 730 days in 2026–27. The
    nightly never sees it: it resets per driver. Fix: packages takes the latest of recent−7/−14/−21 not in {L−7, L},
    proven over every day of 2026–27 by a one-off SQL sweep. **When a fixture writes into the SEED class, enumerate
    the other fixtures that do (`grep -l "Saturday Beginners" fixtures-*.sql`) and check every day of the year, not
    today.** (2026-10-01.)
    - **Hit again (2026-10-10, §8.144):** `fixtures-admin-table-geometry.sql` takes "the latest Saturday in the
      window", which on a SATURDAY is today — and its package, confirmed today, then covers that lesson, so marking
      attendance drew it (Wave 6 draw-at-marking) and the fixture's own invoice line was refused. Latent from 6 Oct;
      CI went red at 00:47 SGT on the first Saturday after. Found in minutes by replaying
      `check-fixture-roundtrip.sh --now '2026-10-0N 12:00+08'` for N = 1…9 (only Sat 3 Oct failed). Fixed `3d8adb0`
      (mark the lesson before the package exists). **Promotion:** the replay is the check — run the pinned roundtrip
      over seven consecutive days in CI (BACKLOG → *Pinned roundtrip over a whole week*).
    - **Promoted (2026-10-10):** CI's `backend-tests` now runs the pinned roundtrip at noon SGT on 2026-10-03 … 09.
      Proven against the pre-`3d8adb0` fixture: red on 10-03 (Sat), green on 10-04/05. A new weekday-dependent fixture is red on its own
      push (TESTING §5).
    - **Hit again (2026-11-21, §8.177) — on a driver ASSERTION, which the roundtrip cannot see:** `verify-admin-calendar`'s
      1440px week-fill check failed EVERY SATURDAY: the seed class joins the two fixture classes on today → 3 lanes →
      the week overflows by design (PRD: lanes keep a min width, the grid scrolls) and band read −78 at scrollLeft 0.
      Reproduced with `run-all-drivers.sh --only admin-calendar --now '2026-11-21T10:00+08:00'`; fixed `0296e88`
      (overflow is measured scrolled fully right). **A driver that asserts LAYOUT over today's lessons: replay it on a
      pinned Saturday before trusting it** — no automatic check; a 7-day pinned UI replay costs too much for one
      assertion class.

305. **A literal test date the floor has not passed now fails CI — `scripts/check-test-dates.sh`.** Scans pgTAP +
    UI fixtures for quoted `'YYYY-MM-DD'` / `'YYYY-MM'` at or after the floor (1st of last month, SGT); each must be
    DERIVED from `session_window_start()` (the `td` pattern, `trial_onboarding.test.sql`) or carry
    `-- date-literal-ok: <the gate that makes it safe>` on its own line. Below the floor is ignored (it would already
    be red if guarded); the floor only rises, so the check never reddens on its own. ⚠ **It models ONE clock.** An
    annotation is a claim that nothing on the path decides on ANY clock — prove it by reading every trigger and
    function from `pg_get_functiondef` (§7.40) and classifying each `now()`/`today_sg()` read as stamp or decision
    (§7.308), not by a pin experiment alone. 2026-10-01 triage: 47 lines in `coach_wages`, `package_weeks_start_date`,
    `partial_payment_followups`, all unguarded (superuser/service_role writes past role-gated guards; payroll reads
    no clock). The real fix is BACKLOG *Inject the database clock*. (2026-10-01.)

306. **Bash arithmetic on a zero-padded month is OCTAL — `$((09 - 1))` errors.** A date script works ten months of the
    year and dies in August and September (`08`, `09` are invalid octal). Always `$((10#$m))`. A date guard should
    self-test its own month arithmetic on every run (Jan → Dec of the year before, Aug, Sep) —
    `scripts/check-test-dates.sh`'s `floor_of()` does. (2026-10-01.)

307. **To pin `session_window_start()` for one pgTAP file, pin it INSIDE that file's transaction.** Copy the file,
    insert the `CREATE OR REPLACE` right after its `BEGIN;`, run the copy; the file's own `ROLLBACK;` restores the
    body and no sibling session ever sees the pin. Strictly safer than §7.278's EXIT-trap restore, which still leaves
    a window where the shared DB is sabotaged. Assert the file starts `BEGIN;` / ends `ROLLBACK;`, and compare
    `md5(pg_get_functiondef(...))` before and after. (2026-10-01.)

308. **"Unguarded" cannot be proven by experiment while `now()` cannot move.** Pinning `session_window_start()`
    moves the floor only; `today_sg()` / `now()` horizons ("has not happened yet", future-booking checks, a display
    sync's `effective_from <= today_sg()`) stay on the real clock, so a green pinned run proves nothing about them.
    The verdict is a static audit: every function and trigger on the path, read from the database, each clock read
    classified stamp (written to `*_at`) or decision (compared) — and whether a role gate skips it for the role the
    test uses. Pinning only confirms. (2026-10-01.)

309. **A static CI guard must print and floor-check its own scan count.** A wrong path, an unmatched glob or an
    awk/regex difference on the CI runner (mawk ≠ BSD awk) makes a scan match nothing — and "found nothing" is the
    green path, so it looks enforced forever. Print `scanned P files, L items` and exit 2 below a sane minimum.
    A guard that cannot fail is not one — §7.302's "a recurring trap is a missing guard", one level up. (2026-10-01.)

310. **`TZ=Asia/Singapore date` silently means UTC when zoneinfo is missing** (bare containers: `ubuntu:24.04` has no
    tzdata). No error, just a date up to 8 hours — and on the 1st, a month — wrong. Any shell code computing an SGT date
    must assert `TZ=Asia/Singapore date +%z` = `+0800` and refuse otherwise. The fourth axis of §7.7. (2026-10-01.)

311. **`git checkout <rev> -- <path>` STAGES the old file, so the usual restore and check both lie.** A red-first
    proof against an old revision done this way puts the old content in the index too; `git checkout -- <path>`
    then restores *from that index*, and `git diff --exit-code` (working tree vs index) reads clean — while the
    regression sits staged for the next commit, and a push to `main` is the deploy. Write to the working tree only
    (`git show <rev>:<path> > <path>`), restore with `git checkout HEAD -- <path>`, check with
    `git diff HEAD --exit-code`. Better: a trap-restoring script — `docs/plans/ATTENDANCE_SAVE_TESTS_PLAN.md`
    Step 0's `mutate.sh` (refuses a dirty file, restores from HEAD on EXIT, and demands the red output name the
    expected test, so a passing `✓` line cannot satisfy it). Found by `/plan-review` before it ran. (2026-10-02.)
    - **Hit again (2026-10-05, §8.137) — that last claim was FALSE.** The Wave 2 script's `grep -qF "$want"` scans
      the whole output, and jest run on ONE file is verbose: it prints `✓ <name>` for every PASSING test. So a red
      caused by a different test still printed "RED as required". Require the name in the FAILURE header —
      jest: `grep -F "● " out | grep -qF "› $want"`; vitest: `grep -F " > $want" out | grep -q "^ *FAIL "` — and
      self-test it with a mutation that reddens a DIFFERENT test (must be rejected). Caught by Wave 3 lane 2.

312. **"Skip these ids" in a map-rebuilding helper can DELETE them — and `not.toBe(x)` cannot tell.**
    `applyBulkStatus` (`SwimSyncApp/lib/attendanceBulk.ts`) took `current` but built its result from the listed ids
    only; `useMarking` filtered the public-holiday void OUT of that list and replaced the whole map with the result,
    so Set all erased the holiday row and Save refused the lesson ("Please mark attendance for <child>") until it
    was reopened. Live 2026-08-19 → 2026-10-04 (`03b25e3` → fixed `d45e84d`). An assertion that passes when the
    key is ABSENT (`expect(m[h]?.top).not.toBe("present")`, `?.top !== x`) cannot pin "preserved" — assert
    `toEqual` on the whole entry. Any helper that filters some keys out of an update must carry the rest over
    (`{ ...current }`). (2026-10-02.)

313. **A jest test that renders through `useAttendanceLoad.load()` reads the REAL clock** — `todayInSg()` feeds
    `checkMarkableDate`, so a literal `DATE` renders the blocked screen ("hasn't happened yet") before it and
    expires into "That lesson is closed" after. `scripts/check-test-dates.sh` scans pgTAP and UI fixtures, NOT
    jest, so nothing would flag it. Pin it: `jest.mock("@/lib/lessonDates", () => ({ ...jest.requireActual(...),
    todayInSg: () => DATE }))` — not fake timers, which fight RNTL's `findBy`/`waitFor`
    (`features/mark-attendance/MarkAttendanceScreen.test.tsx`). §7.303's lesson on a new surface. (2026-10-02.)

314. **A query change in a parent-app MONEY read is invisible to every mocked test, and fails as S$0.00, not as an
    error.** `useChildProfile` / `useParentHome` read only `data`, and `outstandingOf(null)` / `creditOf(null)` /
    `totalOutstandingOf(null)` are 0 — so a malformed filter, an `undefined` tenant id or a PostgREST 400 shows every
    parent a clean S$0.00. A hook test with the dao mocked cannot see it, and cannot even see a filter added INSIDE
    the dao (delete the dao's `.eq` and the hook test stays green). Two layers, both needed: (1) a **chain-recorder**
    test of the repo function — mock `@/lib/supabase` with a proxy that logs `[method, ...args]`, assert `toEqual` on
    the WHOLE log (`features/child-profile/dao/childProfile.repo.test.ts`, admin `invoices/dao/invoices.repo.test.ts`);
    make the hook's fake filter by its arguments so a red comes from the missing argument (§7.110); (2) a
    **real-PostgREST probe** before shipping — a parent JWT `curl` against local PostgREST over a fixture whose SQL
    ground truth is > 0. No UI driver asserts these amounts. (Wave 3, 2026-10-05, §8.137.)

315. **The dev Mac runs at +08 and CI at UTC, so a mutation proof against an SG-pinned formatter cannot go red
    locally.** Swapping `formatSgStamp(x, DMY)` for viewer-local `toLocaleDateString` changes nothing at +08. Use a
    fixture stamp that straddles SGT midnight (`2026-09-30T17:30:00Z` = 01/10 SGT, 30/09 UTC) and run the proof with
    `TZ=UTC` (Wave 3's `mutate.sh` forces it). A proof recorded from a plain run on the Mac is not a proof. The
    reverse of §7.227 (there a `TZ=UTC` run alone proved nothing for a driver). (2026-10-05, §8.137.)

316. **When the ROOT checkout is on a feature branch, `git -C <root> merge --ff-only origin/main` (WORKTREES Phase 5,
    `/commit-review` Step 5) advances THAT branch, not `main`.** And a worktree's `ExitWorktree remove` then flags the
    worktree's merged commits as unmerged, because the root's local `main` ref is stale. While a root session is
    live, a worktree never runs git in the root; the root session fast-forwards its own `main` (or
    `git fetch origin main:main` updates the ref without a checkout). Hit by Wave 3's two lanes. (2026-10-05, §8.137.)

317. **RNTL: `getByText(x).parent` is not the host `View`** — composite wrappers sit between, so `within(el.parent)`
    scopes to the wrong node. Walk host ancestors (`typeof node.type === "string"`) to find the box to scope. And
    `react-test-renderer` has no types here: type nodes as `ReturnType<typeof screen.getByText>`. (Wave 3 lane 2,
    `features/child-profile/ui/BalancesCard.test.tsx`, 2026-10-05.)

318. **A MONEY table can carry an OPERATIONS fact — gate the table and the fact disappears for operations roles,
    silently.** `class_rates` holds `price_per_lesson` AND `paid_coach_id` (who taught). `class_rates_admin_select`
    needs `pricing:view` (20260927000500), so a Front-desk co-admin (pricing none) read ZERO rows and the Calendar,
    lesson page, nav strip and Attendance Coach column all named nobody — RLS filters, it never errors. Found by
    `verify-front-desk-role` before the hire, 2026-10-05. **Fix shape:** a narrow `SECURITY DEFINER` read of the
    non-money columns gated on `operations:view` (`class_coach_terms`, 20261005000200) — never loosen the money
    policy. `SwimSyncAdmin/lib/whoTaught.drift.test.ts` fails on any direct `.from("class_rates")`. **Before gating a
    table to a money area, list its non-money columns and who reads them.** (§8.138.)

319. **`markable_floor()` for a business that has NEVER billed is its CREATION date — months back, not the 1st of
    last month.** It is `LEAST(session_window_start(), <month after last seal, else created_at SGT>)`. Prod
    2026-10-05: Little Orcas 2026-08-03, Epic Swim 2026-07-21. A pgTAP case assuming "below the floor = the day before
    `session_window_start()`" passed nothing (Wave 4); a date picker built on the floor reaches into months that are
    unbilled, not sealed, where a backdate creates unmarked lessons that block that month and — via the ordering
    guard — every later one. Read the floor from `markable_floor()`/`enrolment_start_bounds()`; warn for EVERY past
    month, not only sealed ones (`lib/enrolmentStart.ts bucketStart`). (§8.138.)

320. **vitest 4: clearing a spy re-raises a promise rejection it already returned — even one the code handled.**
    `beforeEach(() => spy.mockReset())` (or `mockClear()`) on a `vi.fn` whose earlier call returned
    `Promise.reject(...)` failed the NEXT test with that rejection, stack pointing at the mock line, while the hook's
    `.then(ok, err)` had handled it. Bisected 2026-10-06: no clear → green. **Don't clear such spies; count calls as a
    delta** (`const n = spy.mock.calls.length` … `slice(n)`), as `components/StartsOnField.test.tsx` and the Wave 4
    hook tests do. (§8.138.)

321. **A mutation proof run against files a LIVE dev server is serving hot-reloads the mutant into the app.** The
    Wave 4 UI mutation script edited `useAddClass.ts` (Add sends "change") while `next dev` served :3000; the very next
    driver run hit the mutant and went red ("FD Cara is not in FD Monday Squad" — change mode's refusal), reading as
    a product regression. **Run source mutations with no driver aimed at that server, and after restoring, `touch` the
    file and confirm the served build before trusting a driver result.** Prefer a copy-and-restore over `git stash`
    when a sibling session shares the stash stack. (§8.138.)

322. **Two ways a role driver's red-proof lies.** (1) The admin sidebar renders NO links inside a collapsed group,
    so "no money page in the sidebar" passes vacuously — open every `navgroup-*` first. (2) Under a refused role the
    FIRST failing click times out and aborts the run, hiding every later check — wrap each section's UI actions so a
    failure becomes that section's FAIL detail (`act()` in `verify-front-desk-role.mjs`), then a red-proof reports
    every check it breaks. (Wave 4 lane 2, 2026-10-05, §8.138.)


323. **`UPDATE OF <col>` triggers fire for EVERY row a supabase-js upsert touches — even when the value is
    unchanged — and a BEFORE ROW trigger in a batch sees NONE of the same statement's AFTER ROW effects** (AFTER
    ROW triggers are queued to the end of the statement). Any trigger on `attendance` that has side effects or can
    refuse must compare `OLD` with `NEW`, act only on a real transition, and be idempotent. Pin it with an
    "unchanged re-save writes nothing and is not refused" test. (Wave 6 plan, RISK 2, 2026-10-06.)

324. **One refused attendance row refuses the WHOLE class, and the coach app will not save while any child is
    unmarked** (`useSaveAttendance.ts`; sibling of §7.67). A new attendance guard must therefore fail OPEN on doubt,
    refuse with its own SQLSTATE that both save paths map to a message naming child, date and class, and ship that
    mapping BEFORE the guard is switched on. The workaround a stuck coach reaches for — marking the child absent —
    is a silent underbill. (Wave 6 plan, RISK 2, 2026-10-06.)

325. **A feature with two switches that must agree (a flag plus disabled triggers, or a flag in two places) is a
    double-billing window.** Use ONE switch that every consumer reads (trigger body, engine, readers), fail CLOSED
    when it cannot be read (never `?? false`, §7.172), and keep it out of anything an admin can write —
    `app_settings` is UPDATE-able by platform admins, and a `tenants` column needs a `guard_tenant_columns`
    "nobody" mapping. (Wave 6 plan, RISK 1, 2026-10-06.)

326. **"No run needed" means "never sealed" — and the seal is load-bearing.** It drives `markable_floor` (§7.319),
    arm 1 of the ordering guard (`orderingGuard.ts` — any present row in an unsealed month counts as unbilled, and
    that arm lives in TypeScript, not SQL), and `accounting_summary`'s refusal of unsealed months. There is no
    billing cron. Any path that removes the need to press Generate must say what closes the month, or list these
    effects. (Wave 6 plan, RISK 3, 2026-10-06; extends §7.319.)

327. **A new FK onto `students` with `ON DELETE CASCADE` makes `merge_students` RAISE on every merge** — its
    cascade census refuses any cascade it has not been taught to move. Use `NO ACTION`, or teach `merge_students`
    in the same migration. (Wave 6 plan, RISK 9, 2026-10-06.)

328. **An access gate written `IF … OR NOT (a OR b OR (x = current_parent_id() AND …)) THEN RAISE` does NOT
    raise for a non-parent — `current_parent_id()` is NULL, the arm is NULL, `NOT (false OR NULL)` is NULL, and
    an `IF` on NULL takes the else.** Wave 6's `package_usage` let a coach, another business's admin and a
    Front-desk co-admin read a family's package; caught only because pgTAP tried every caller shape. Wrap the
    whole predicate: `NOT COALESCE(…, false)`, and test each refused caller, not just the allowed ones.
    (2026-10-06, §8.139.)

329. **A mutant that fails type-checking runs NOTHING — `deno test` aborts before the first test, so a grep for
    `FAILED` finds none and the mutation reads "still green".** Wave 6's fail-closed mutant (`drawnRows` maybe
    null) did exactly that. Run mutants with `deno test --no-check`, and judge a mutation by the run's own
    `N passed | M failed` line, never by the absence of failures. (2026-10-06, §8.139; sibling of §7.25, §7.311.)

330. **A check passes vacuously when its precondition never held — or held and was erased by an earlier step.**
    Three in one day (Wave 6): a holiday void on `d0` deleted the very marks two later pgTAP cases re-saved, so
    both passed on rows that no longer existed; a driver's "nothing bad shown" was read after the toast had
    faded; a "balance came back" check passed when the balance never left. **Assert the precondition as its
    own check** (`package_draw_at_marking.test.sql` 26b), poll for EITHER outcome and judge the one that
    appeared, and gate "came back to X" on having left X. Found by mutation, not by reading. (2026-10-06, §8.139.)

331. **Never decide "fetch or not" from a variable assigned INSIDE a `setState` updater** — React may run the
    updater after the next line, so the variable still holds its old value. Read a ref instead
    (`SwimSyncApp/features/billing/domain/usePackageUsage.ts`). (Wave 6 lane 2, 2026-10-06, §8.139.)

332. **`next dev` dies after hours of hot reloads — a V8 heap dump with no error line.** It took a long `--only`
    driver batch down mid-run (Wave 6 lane 2); restarted with `NODE_OPTIONS=--max-old-space-size=8192`, every
    driver passed. Restart the admin dev server before a long batch rather than trusting a day-old one.
    (2026-10-06, §8.139.)

333. **pgTAP cannot prove a lock that keys on `session_user` — the proof is vacuous.** Locally `postgres` is NOT a
    superuser, so `SET SESSION AUTHORIZATION authenticator` is refused, and `SET [LOCAL] ROLE` changes only
    `current_user` (`session_user` stays `postgres`). Prove such a lock from a REAL login as that role:
    `docker exec -e PGPASSWORD=postgres <db> psql -h 127.0.0.1 -U authenticator`, in a `supabase/tests/http/`
    script wired into CI that exits non-zero if the login fails (model: `signup_trust.sh`). (Wave 7 plan-review,
    2026-10-06.)
    - **Also (2026-10-06, §8.140):** `authenticator` ITSELF holds no EXECUTE on anything — it only switches roles —
      so a check that calls the function as plain `authenticator` fails with `permission denied`, not on the lock.
      Every check does what PostgREST does: `SET ROLE authenticated` / `service_role` first (`app_clock_locks.sh`).

334. **`supabase migration up` never runs `seed.sql`.** On the shared DB, anything switched on by a seed-only row
    (Wave 7's clock-override flag) is OFF after a no-reset apply until the row is inserted by hand. Make the
    feature fail LOUD when its switch is missing, so a skipped step raises instead of silently degrading to the
    real behaviour while tests stay green. (Wave 7 plan-review, 2026-10-06.)

335. **`DROP FUNCTION` succeeds while other functions still call it.** `sql`/`plpgsql` bodies (without `BEGIN
    ATOMIC`) are not dependency-tracked, so a DOWN that drops a shared helper leaves every caller failing at
    RUNTIME — on prod, not at deploy. DOWN files never drop a callee; census the callers first with
    `prosrc ~ '<fn>\('`. (Wave 7 plan-review, 2026-10-06; sibling of §7.40.)

336. **A re-bodied function is proven by a normalized diff, not by "I copied the live body".** Capture
    `pg_get_functiondef` + `proacl`/`provolatile`/`prosecdef`/`proconfig` before, normalize the intended token
    swap out of the after-capture, and require an empty diff. Also compare an md5 of each body on PROD with local
    BEFORE the push (`scripts/prod-query-ro.sh`): prod may hold a body local does not, and `CREATE OR REPLACE`
    reverts it silently. (Wave 7 plan-review, 2026-10-06; extends §7.40.)

337. **An injected test clock must refuse a timestamp without an offset.** The DB server runs at UTC, so a pin of
    `'2026-10-01 07:59'` means 15:59 SGT and the "07:59 SGT is still yesterday in UTC" edge silently stops being
    tested. Pins carry `+08` and the clock RAISEs on an offset-less value. (Wave 7 plan-review, 2026-10-06; the
    §7.7 family.)

338. **Literalizing a clock call can turn an assertion into a tautology — and "names identical" cannot see it.** A
    converter that swaps every `session_window_start()` for its pinned value also rewrites the ACTUAL side:
    `is(session_window_start(), d_floor)` → `is('2026-08-01', '2026-08-01')`, green forever (`attendance_window`
    #1–2, Wave 7, caught in lane1 review). A literal may replace fixture data or the EXPECTED value (the stronger
    form: `is(markable_floor(x), '2026-08-01')`), never the subject of an `is/isnt/ok/cmp_ok/results_eq` that was a
    clock function. Audit both ways: diff-scan for statements where a clock call disappeared, and a structural scan
    for an assertion whose first argument has no call, no `FROM`, no column. A regex literalizer must also mask
    string literals (descriptions name `today_sg()`) and stop a `± N` chain before `N * 7` (precedence).
    (Wave 7, 2026-10-06, §8.140.)

339. **`cmd | grep -q` under `set -o pipefail` reports a MATCH as no-match.** `grep -q` exits on the first hit, the
    producer takes SIGPIPE (141), and the pipeline's status is the failure. G1's first draft called 2 of 82 dated
    pgTAP files date-free that way. Use `grep -q PAT <(cmd)`, `grep -m1`, or let awk limit. (Wave 7 lane2,
    2026-10-06, §8.140; `scripts/lib/pgtap-pin.sh`.)
    - **Hit again (2026-11-16, §8.165):** `scripts/watch-deploy.sh`'s first draft did `curl "$js" | grep -qF` and
      reported a 2 MB bundle that DID carry the string as "not this build". Found only because the string had been
      grepped by hand minutes earlier. Fix: download into a variable, then grep a here-string. **Promotion filed** as a
      BACKLOG S-item (a CI grep for `| grep -q` in pipefail scripts) — bitten twice, the note alone has failed.
    - **Promoted (2026-11-18):** `scripts/check-grep-q-pipefail.sh` in CI `repo-invariants` — every tracked `*.sh` that
      sets pipefail. Its first run found two live instances (`check-visual-only.sh` (e), `block-git-stash.sh`), both fixed.

340. **The session shell is zsh: `for x in $LIST` does NOT word-split, and `echo` eats backslash escapes.** A loop
    over a space-separated variable ran ONCE with the whole string as `x` (three times in one session — a census,
    a file map, a migration builder), and `echo "\echo …"` became `cho …` (zsh `echo` turns `\e` into ESC), which
    aborted a psql rehearsal mid-transaction. Put multi-step shell in a `bash` script file, or use `${=LIST}` /
    `printf '%s\n'`. (Wave 7, 2026-10-06, §8.140.)
    - **Hit again (2026-11-16, §8.165):** `P="docker exec … psql …"; $P < fixture.sql` — zsh ran the whole string as
      ONE command name (`command not found`), so the fixture never applied and the driver's first check failed on
      setup, not product. **Promoted** to a CLAUDE.md *Rules that bite* line (a habit no check can see).
    - **Hit again (2026-11-17, §8.167):** a bench loop `for sz in "4 2" …; do set -- $sz` — zsh did not split
      `$sz`, so `CLASSES="4 2"` and all four "sizes" ran the default seed and compared IDENTICAL. Caught only because
      every size reported the same 1 invoice. The CLAUDE.md line did not stop it in a scratch script: anything that
      loops goes in a `bash` file, written before it is run.
    - **Hit again (2026-11-18, §8.171):** an inline **Monitor** watcher, `left="id1 id2"; for id in $left; do gh run
      view $id … || echo query-failed` — zsh passed both ids as ONE argument, every query failed, the fallback read
      as "still running", and it sat silent while both CI runs went green (the user asked why CI took so long).
      **Promoted** to `scripts/watch-run.sh` (bash; one id per argv, a joined string refused as BROKEN; 3 failed
      queries → BROKEN; a deadline) and named in `/deploy` Step 4 and `/commit-review` — Monitor commands are zsh too.
    - **Hit again (2026-12-12, §8.182):** `P="docker exec … psql …"` in a rollback rehearsal — the very shape the
      2026-11-16 line names; every step printed `command not found` and nothing ran. Cost one re-run as a bash script.
      The CLAUDE.md line held as a reminder only; a multi-step psql sequence goes in a scratch `bash` file from the start.
    - **Hit again (2026-12-13, §8.189):** `CHK="bash scripts/…"; $CHK` and `set -- $x` in a proof loop — zsh ran
      the string as one command name; the proof printed nothing and had to be rerun from a bash file. **Promoted
      (loop half):** `.claude/hooks/block-shell-traps.sh` refuses `for x in $VAR` / `for path in`; the `$CMD args`
      single-name shape is still unguarded — write it as a bash file.
    - **Hit again (2026-12-14, §8.190):** `Q='docker exec … psql -Atc'; $Q "…"` in a STRICT-function proof — five
      `command not found`, nothing changed, rerun under `bash -c`. **Promoted (single-name half):** the hook now
      refuses a `$VAR` / `${VAR}` at command position when the same command assigned VAR a quoted multi-word string
      (`test-block-shell-traps.sh`, 6 new cases). Both shapes of §7.340 are now checks.

341. **`name::text` carries collation `"C"` — `results_eq` against a literal `VALUES` raises "could not determine which
    collation to use".** Catalog columns (`pg_proc.proname`) are type `name`. Emit `proname::text COLLATE "default"`
    and `ORDER BY` the raw `name` (C order) so the rows line up with a literal generated by `ORDER BY proname`.
    (Wave 7 clock census, 2026-10-06, §8.140.)

342. **A trigger function's EXECUTE is never checked at fire time, and a SECURITY INVOKER trigger runs as the WRITING
    role.** So (1) `has_function_privilege('anon', <trigger fn>)` is TRUE through the default PUBLIC grant and means
    nothing — an ACL check over invoker functions must skip `prorettype = 'trigger'` (it falsely flagged anon on
    `enforce_parent_package_lifecycle`); and (2) whatever such a trigger calls (`app_now()`) must be granted to every
    role that can INSERT/UPDATE its TABLE — the same holds for a column `DEFAULT`. Both are asserted in
    `app_clock.test.sql`. (Wave 7 M3, 2026-10-06, §8.140; sibling of §7.42.)

343. **Rewriting a branch with `git reset --hard` also discards the uncommitted work in that tree.** lane2 rebuilt its
    branch to fold a fix into an earlier commit and lost a whole batch of un-committed conversions (regenerated from
    its script). WIP-commit before any reset — the same rule as the stash hook. (Wave 7 lane2, 2026-10-06, §8.140.)

344. **Generated `Database` types do not know about RLS.** A to-one embed over a NOT NULL foreign key is typed
    non-null, yet PostgREST returns `null` for it whenever RLS hides the embedded row (§7.212). Never delete a `?.`,
    a `?? fallback` or an array/object normaliser on an embed because the type says it is unnecessary — the type
    describes the schema, not what this role may see. Where type and access code disagree, record the real JSON
    (role JWT, row present AND RLS-hidden) before changing either. (Wave 8 plan-review, 2026-10-06;
    `docs/plans/WAVE8_GENERATED_TYPES_PLAN.md`.)
    - **Hit again — the bare-access face, a LIVE bug (2026-10-06, Bug ledger #2, §8.141):** RLS on the EMBEDDED table
      can be narrower than on the parent row. A coach saw every enrolment of their class (`coach_owns_class`) but a
      student only through an ACTIVE enrolment, so a removed child's past-lesson enrolment embedded `students: null`
      and the marking screen crashed on `e.students.id` (fixed: `20261006000600`, ARCHITECTURE §6ag). **A bare embed
      access (no `?.`) is safe only with a POLICY proof** — compare both tables' `pg_policies` — and that proof is
      written beside the row type.

345. **Generated RPC `Args` make every defaulted parameter OPTIONAL.** `end_class_shadow(p_effective_to date DEFAULT
    NULL)` generates `p_effective_to?: string`. Swapping a hand-written required-key args type (the `*.rpc.ts`
    wrappers, e.g. `classes.rpc.ts`, `accounting.rpc.ts`) for `Rpc<'fn'>['Args']` silently reopens "dropping the key
    is a DIFFERENT call". Keep the hand-written type and assert it extends the generated one, so a renamed param is a
    compile error while every key stays required. (Wave 8 plan-review, 2026-10-06; sibling of §7.123.)

346. **A NULL-widening type override on a `STRICT` function is a silent no-op.** A STRICT function returns NULL
    without running its body when any argument is NULL, so typing an arg as `T | null` "because the SQL handles
    NULL" makes that call do nothing at all. 0 of 229 public functions are STRICT today; nothing stops the next one.
    The overrides check reads `proisstrict` (`scripts/check-db-overrides.sh`). (Wave 8 plan-review, 2026-10-06.)

347. **Types generated from the shared local DB can be ahead of your checkout — and of prod.** A sibling's `db/…`
    migration applied locally lands in `supabase gen types` output, so code compiles against a column prod lacks;
    Vercel deploys on push, before CI's staleness check (G5) can go red → PostgREST 400s live. The generator
    refuses unless the local `schema_migrations` set equals the checkout's `supabase/migrations/*` set, and only the
    root checkout regenerates. (Wave 8 plan-review, 2026-10-06; sibling of §7.60.)

348. **"Type-only" is proven by a transpile diff, not by eye.** `as`, `: T`, `!` and `import`→`import type` are
    stripped at build; `?.`, `??`, `|| ""`, a dropped payload key and a select-string edit are not — each changes what
    users see while looking like a type fix. `scripts/check-runtime-identical.sh` compares transpiled output at base
    and HEAD; a `types(…)` commit must exit 0 on it. (Wave 8 plan-review, 2026-10-06.)

349. **A correctly typed call can still be `permission denied`.** Generated types encode the schema's shape, not
    grants or RLS — a call that compiles cleanly against `Database` fails at runtime if the role lacks the privilege
    (§7.87). Typing is not evidence that a surface works; a signed-in call through PostgREST is. (Wave 8
    plan-review, 2026-10-06.)

350. **A migration that changes the public schema without regenerating the types leaves both apps compiling
    against a schema that no longer exists.** Since Wave 8 every client is `createClient<Database>`; the
    generated `lib/database.types.ts` (both apps, byte-identical) is the compiler's only knowledge of the
    schema, so a stale one is the §7.76 lie again — a renamed column still typechecks. **Rule:** the migration
    and its regen land in ONE commit — `scripts/gen-db-types.sh` from the ROOT checkout (it refuses in a
    worktree, on a CLI ≠ the ci.yml pin, and when the shared DB's applied migrations ≠ the checkout's, §7.347).
    G5 (`scripts/check-db-types.sh`, CI backend-tests) fails a stale file, but CI runs after Vercel has
    deployed the push — run it locally first. Never hand-edit the generated file: narrowing and widening live in
    `lib/database.overrides.ts` (`NULLABLE_RPC_ARGS`, `TRIGGER_FILLED_COLUMNS`, both proven against `pg_proc`/
    `pg_trigger` by `scripts/check-db-overrides.sh`). A CLI bump is its own commit, pinned in both workflows, with
    a regen. (Wave 8 F0, 2026-10-06.)

351. **A worktree shares its refs with the root, so `origin/main` moves under it when the root pushes.** 2026-10-06
    (Wave 8 lane2): a branch cut from `origin/main` landed on the root's fresh push, yet the WIP commit that followed
    staged the PRE-merge versions of another lane's 5 files — it would have reverted a merged commit. Other faces:
    `G6_BASE=origin/main scripts/check-db-any.sh` suddenly "raises" folders the root just merged; a branch's base is
    silently stale. Rules: `git diff --cached --name-only` before EVERY commit (WIP too); never `git add` a folder you
    do not own; on a G6 "raise" of someone else's folder, `git fetch` + rebase and regenerate the allowance with
    `--update`, never hand-edit it. (Caught before it left the worktree.)

352. **Deleting `SwimSyncAdmin/.next` (or running `npm run build`) under a live `next dev` 500s every page.** 2026-10-06:
    the root ran `rm -rf .next` + `npm run build` while the driver dev server served from it; the dev log showed ENOENT on
    `.next/server/vendor-chunks/…` and six UI drivers failed "0/44" — read as six product regressions. Stop `next dev`
    first, or restart it after. A half-written `.next/types` makes `tsc` report "routes.d.ts is not a module" /
    `LayoutProps`: delete `.next/types` only, with no dev server running (sibling of the §7 `.next/types` items).

353. **`grep -c` exits 1 when it counts ZERO**, so `npx tsc … | grep -c "error TS" && git push …` never pushes on a CLEAN
    typecheck — a merge silently did not land (2026-10-06; caught by `git log origin/main`). Capture counts with
    `N=$(… | grep -c …; true)` and compare the text; confirm every push with `git log -1 origin/main`.

354. **A migration that re-bodies functions from `pg_get_functiondef` carries their raw `now()` stamps UNMARKED — and
    G2 sees it only on `main`, after prod already has it.** `20261009000100` (Sept labels) copied 13 live bodies;
    three held pre-Wave-7 audit stamps (`cancel_lesson`'s insert + `cancelled_at`, `set_enrolment_start`'s
    `updated_at`). The local check was `supabase test db` + the app suites — repo-invariants never ran — and CI runs
    after the push, so `main` went red with the migration already applied and unfixable (applied ⇒ never edited; G2's
    CUTOFF ⇒ never raised). Fixed by an exact `file:line` EXEMPT list in `check-migration-clock.sh` (user's call).
    **Before pushing any migration, run every `repo-invariants` step from `ci.yml` locally** — `/deploy` Step 0 now
    says so. When re-bodying, mark each copied stamp `-- clock: stamp` in the NEW file before applying it.
    (2026-10-09, §8.143.)


355. **`postgres` cannot set `swimsync.now` at database level; only `supabase_admin` can.** `ALTER DATABASE postgres
    SET swimsync.now = …` as `postgres` → `permission denied to set parameter "swimsync.now"` (PG 17.6: a custom
    placeholder needs a superuser, and `postgres` is not one). `docker exec <db> psql -U supabase_admin` IS a superuser
    and succeeds; every new session — `postgres`, and `authenticator` logging in over TCP — then inherits the value as
    its default, and pgTAP's per-transaction `set_config(…, true)` still overrides it. ⛔ Never "fix" the refusal with
    `GRANT SET ON PARAMETER`, `ALTER ROLE … SET` or a seed line: those ship to CI/prod, and §6af allows one switch only.
    The database-level carrier is local tooling, set by `run-all-drivers.sh --now` alone. (Step 0 of
    `docs/plans/PIN_DRIVER_CLOCK_PLAN.md`, 2026-10-09.)

356. **A database-level pin reaches PostgREST only through a FRESH pool, and `supabase db reset` erases it.** Pooled
    `authenticator` connections keep the defaults they logged in with, so after `ALTER DATABASE … SET` restart
    `supabase_rest_*` then `supabase_kong_*` (§7.44 — kong caches the upstream IP) and wait for auth; Step 0 saw both
    `authenticator` backends born after the restart. Don't `pg_terminate_backend` the pool instead — it can keep dead
    connections that fail a later request at random. `supabase db reset` recreates the database: a pin set before it is
    gone after it (`pg_db_role_setting` empty, and a reset run WITH a pin set still exits 0 — the pin never reaches
    the migrations), so a runner must **pin after every reset**. Unpin before it anyway: the reset alone leaves the
    live PostgREST pool and any open session on the old default. (2026-10-09, Step 0.)

357. **V8 rejects `"2026-10-01T07:59+08"` — Invalid Date — while Postgres accepts it.** Node parses the space form
    (`"2026-10-01 07:59+08"`) and the full `"…T07:59:00+08:00"`, but the `T` with a short offset is `NaN`, and
    `new Date("junk") instanceof Date` is still `true`, so an `instanceof` guard waves it through. Canonicalise a
    user-typed moment in Postgres once (`to_char(x::timestamptz AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`) and
    pass only the `…Z` string onward; any JS that parses a time checks `Number.isFinite(d.getTime())`. PostgREST's
    `"…T23:59:00.123456+00:00"` does parse (truncated to ms). (Node v25.8.0, 2026-10-09.)

358. **A red proof against a fake `docker`/`psql` proves the shell, never the SQL.** 2026-10-09 (pin-clock T1/T2): 81
    red proofs passed in a scratch mirror with fakes on `PATH`, and two SQL strings were still wrong — the first live
    pinned run found both. `clock-unpin.sh`'s `extract(epoch FROM (:'v')::jsonb #>> '{}')::timestamptz - …` closed
    `extract()` before the cast (syntax error → the "real clock" check always failed → every pinned run aborted
    "could not unpin" with a false `STACK LEFT PINNED`); `lib.mjs` concatenated a boolean into text (`'true'`) and
    compared it with psql's `'t'` (`-At` prints `t` only for a bare boolean column) → it always counted 0 API rows.
    Rule: every SQL string a script or lib adds is executed once by the real Postgres before the change counts as
    proven — read-only against the shared DB is enough. In SQL that is concatenated, spell booleans
    (`CASE WHEN … THEN 't' ELSE 'f' END`).

359. **macOS ships bash 3.2: `"${A[@]}"` on an EMPTY array is `unbound variable` under `set -u`.** CI's bash 5 accepts
    it, so CI stays green while the same script crashes on the dev machine. `check-driver-clock.sh` would have died
    locally the day its `UNSWEPT` list emptied (fixed `173df14`). Expand an optional array as `${A[@]+"${A[@]}"}`;
    there is no `mapfile` and no `declare -A` either. Sibling of §7.340 (zsh), which covers the other local shell.
    (2026-10-09, pin-clock lane 2.)

360. **Under a past `--now`, a fixture that backdates a REAL stamp from the real clock builds a world that never
    existed.** `fixtures-assessment.sql` set `graded_at = now() - 90 days`, and the admin calls a grade fresh against
    the browser's (pinned) SGT today — so under any pin older than 90 days the "stale" grade read as fresh. Rule: a
    fixture backdates from the scenario's now (`app_now() - …`); the product's own stamp stays real (`now()`, marked
    `-- clock-real:`). The reverse holds too: a column the product writes with `app_now()` (`enrolled_at`,
    `confirmed_at`, `requested_at`, `deactivated_at`) is written with `app_now()` in a fixture. Read the writer from
    `pg_get_functiondef`, not the migration (§7.40). (2026-10-09, pin-clock sweep; `fixtures-grading-admin` too.)

361. **An ORDER BY inside a set-returning function is not a contract — every caller re-sorts.** `package_draw_for`,
    `guard_package_draw_order` and `package_backlog_preview` each sort `package_candidates_for`'s rows AGAIN by
    `expires_on, confirmed_at, id`, so changing the matcher's ORDER BY reaches none of them, and the return table had
    no column the new order could be sorted on. Found at plan-review 2026-10-10 (single-child packages' "own package
    first"): the draw would have picked the shared package, PK001 would have judged it and refused a whole-class save
    over a sibling's lesson. Rule: **expose the order as a returned column (`draw_rank`) and have every caller sort by
    it**, pinned by a catalogue census (`pg_get_functiondef` of each caller references `draw_rank`). Read callers with
    `pg_get_functiondef`, never the migration (§7.40).

362. **`innerText` applies CSS `text-transform`: an admin `<Th>` reads "WHO CAN USE IT", not "Who can use it".** The
    admin `Table` header is `uppercase`, so a driver regex copied from the JSX source fails on a page that is correct —
    `verify-single-child-packages` lost a run to it (2026-10-11, §8.146). Match headers case-insensitively (`/…/i`) or
    read `textContent`, which returns the source text. Body cells are not transformed.

363. **A file under a "UI" path can hold access logic, so "it only touched UI files" proves nothing about risk.** The
    app's `_layout.tsx` and `(auth)` routes run the session/recovery-hash routing; the admin's `AuthGuard`,
    `RequiresTenant`, `PermissionsProvider`, `Sidebar` and `lib/adminNav.ts` decide who sees which page; public token
    pages and email templates are what a parent receives. All sit beside pure-styling files. Found planning the UI
    restyle (2026-10-11), whose relaxed landing gate keys off "visual-only": that check carries a **never-visual list**
    that overrides the path rule (`docs/plans/UI_RESTYLE_PLAN.md` §6). Rule: classify a change by what the file
    DOES, not where it lives.

364. **`classes.colour` holds Tailwind palette KEYS, and they are tenant data, not chrome.** Rows store `sky`, `rose`,
    `violet`, `teal`, `orange`… (CHECK `^[a-z]{3,12}$`) and `SwimSyncAdmin/lib/classColours.ts` maps each to swatch
    classes; **an unknown key renders NEUTRAL with no error.** So a restyle or "retire the default palette" sweep that
    renames, removes or remaps a key silently greys out every class a tenant coloured with it — no test goes red.
    `classColours.ts` is permanently allowlisted from palette bans; never rename a key without a migration that
    rewrites the rows. (2026-10-11, UI restyle plan.)

365. **`pressByText` returns `false` on a miss and only logs `(NOT FOUND)` — about 50 drivers `await` it bare.** A
    renamed or restructured button is then silently never pressed, and the driver can still pass if its later
    assertions happen to hold. Before changing any string a driver presses, record each driver's
    `grep -c "(NOT FOUND)"` on its log; after the change the count must not rise. A press the rest of the run depends
    on is written `if (!(await pressByText(page, X))) throw new Error(…)`. Related: `pressByText` needs the label as a
    **leaf** text node whose parent bubbles to the handler — a wrapper or icon inside the label `Text` breaks it.
    (2026-10-11, coach Schedule restyle.)

366. **`RootLayout` (app `_layout.tsx`) must render `<Stack/>` from the first frame — never gate it on font loading.**
    Its auth effect reads `window.location.hash` (recovery/invite links) synchronously on first mount and calls
    `router.replace`, which throws before the navigator mounts. Returning `null` or a splash while `useFonts` loads
    either loses the hash or throws. Load fonts in a sibling hook; on web block nothing (fallback font until the swap);
    on native hold the splash on `loaded || error` or a 3s timeout. (2026-10-11, UI restyle plan step 1.1 — not yet
    hit; written ahead because the failure is a broken password reset.)

367. **On RN-web, `accessibilityRole="button"` + `disabled` renders a real `<button disabled>` — and a driver cannot
    click a disabled button at all.** The coach Schedule's week arrows gained the role in the restyle (2026-10-11);
    `verify-schedule-week` then timed out pressing `week-next` past the last week, because Chrome never dispatches a
    click to a disabled `<button>` — the driver's whole point there is that the press does nothing. Without the role, a
    disabled `TouchableOpacity` renders a `div`: the press reaches it and correctly does nothing. Fix taken
    (`WeekSelector.tsx`): keep the `accessibilityLabel`, drop the role on controls a driver presses at their bound. Before adding a
    role to an existing control, grep the drivers for its `testID`.
    - **Hit again (2026-10-13, §8.151) — without `disabled`.** The role alone renders a `<button>`, and a `<button>` has no
      `tabindex` attribute. Parent Home's declined-claim ✕ gained the role in UI restyle 3.4; `verify-app-home-writes`
      finds that ✕ as its header row's `[tabindex="0"]` and timed out (1/2 vs 10/10). One `--only` run and one revert of
      the role. **Promoted:** a rule in `docs/plans/UI_RESTYLE_PLAN.md` §5 step 3 — before giving an existing control
      `accessibilityRole="button"`, grep the drivers for a `tabindex` / `getByRole` locator near it, not only its `testID`.

368. **RN-web's class names differ between dev and production — never select one by name.** A classic class is
    `css-text-<hash>` under `expo start` but a bare `css-<hash>` in an `expo export` build (`createIdentifier`,
    `react-native-web/dist/exports/StyleSheet/compiler`). The Geist rule `[class*="css-text-"]` passed every dev check
    and a 74-driver sweep and would have matched nothing on swimsync.sg; caught at `/commit-review`. Select a stable
    attribute instead (`html [dir]` — RN-web sets `dir` on every root Text and TextInput), pinned by
    `SwimSyncApp/lib/geistCss.test.ts`. **A change meant to reach RN-web elements through CSS is proven on a local
    `npx expo export -p web` served statically, never on the dev server.** (2026-10-12, UI restyle 1.1.)

369. **`SwimSyncApp` jest only runs tests under `lib/` and `features/`** (`testMatch` in `jest.config.js`). A
    `components/*.test.ts` is silently never run — "75 suites passed" before and after adding it was the tell. Put
    the pure logic in `lib/` and test it there. (2026-10-12, UI restyle 1.1.)
    **Fixed 2026-10-13 (UI restyle 1.3):** `testMatch` now includes `components/**`, so a component test there runs.

370. **A closed lid (clamshell sleep) stalls a local driver batch for hours, with no error.** `caffeinate -dims` does
    not stop a lid-close sleep on battery. Symptoms: one driver's seconds balloon (608 vs 112), a reset takes 17 min,
    a driver logs `17/17 checks passed` and its process never exits — `run-all-drivers.sh`'s timeout counts loop
    turns, so it stalls too. Check `pmset -g log | grep Sleep` before suspecting the product; re-run every driver
    whose window overlapped a sleep. Keep the lid open (or plug in) for any batch. (2026-10-12, UI restyle 1.2.)

371. **A Tailwind config change does not reach a running `next dev` — not even after a restart.** The served
    `layout.css` kept the old `fontFamily` while `npx tailwindcss -i app/globals.css` printed the new one; only
    stopping the server and `rm -rf SwimSyncAdmin/.next` fixed it. Compare against a fresh `npx tailwindcss` build
    before debugging the config. The cleared cache then makes the first post-login page compile cold, which
    once outlasted `verify-tenant-provisioning`'s fixed 3 s sign-in wait (14/15; 15/15 on re-run). (2026-10-12.)

372. **The admin's `cn()` (tailwind-merge) silently DROPPED DESIGN.md's type-size tokens.** tailwind-merge knows only
    Tailwind's default scale names; an unknown `text-*` is filed as a colour, so `cn("text-body", "text-ink")` returned
    `"text-ink"` — the 14px size gone with no error. Same for `rounded-tag/-control/-card` (never merged) and
    `shadow-float`. Latent until UI restyle 1.3 (no admin screen used a token through `cn()` yet). Fix:
    `extendTailwindMerge` in `lib/utils.ts` with the token names; `lib/utils.test.ts` reads them from the config, so a
    new token missing from `cn()` goes red. A new `fontSize`/`borderRadius`/`boxShadow` token must be added to both.
    The app has no `cn()` — a NativeWind class string is not merged. (2026-10-12, UI restyle 1.3.)

373. **A jest `expect(instanceA).toBe(instanceB)` on two `@testing-library/react-native` nodes HANGS when it fails.**
    The failure message pretty-prints both test instances, whose `parent`/`children` links make the diff walk the
    whole tree for minutes; the run never reports, and `--forceExit` does not help (the test is still running). It
    passes instantly when the two ARE the same node, so it only bites the mutation proof (§7.25) — which is exactly
    when you need the verdict. Compare a label instead: `hostParent(n) === button ? "the button" : \`a ${type}\``.
    macOS also has no `timeout(1)` (`timeout 100 npx jest …` prints nothing and exits) — guard a proof with a
    background `sleep N; pkill` watchdog. (2026-10-12, UI restyle 1.3.)

374. **A real-clock `--only` run that straddles SGT midnight fails a date-relative check, on an unchanged build.**
    `verify-coach-schedule-roles` loaded its fixture at 23:59:52 and asserted at 00:00:28: *"DB: opening the lesson
    wrote nothing"* went 27/28 on plain `main`, and 28/28 on the immediate re-run. The fixture's "today" and the
    app's "today" were different days. Before blaming a change, compare the log's mtime with its fixture log's —
    if they sit either side of 00:00 SGT, re-run, or pin the clock (`--now '<day> <time>+08'`) for batches that may
    run late. (2026-10-13, UI restyle 1.3 baseline.)

375. **A driver that finds an element by its COLOUR class goes blind when a restyle changes the class — and reads
    as a product failure.** `verify-admin-reset-password` located the error line as `p.text-red-600`; UI restyle 4.7
    made it `text-status-danger-text`, and two checks reported *"(no error shown)"* while the page refused both
    passwords correctly (its own hash-unchanged check still passed). Cost: one 18-driver batch read as a regression.
    Fix: give the element a role (`role="alert"` on an error line) and select by role — `p[role="alert"]`, the `p`
    because Next's route announcer is also `role=alert`. Before restyling a screen, grep its drivers for `locator("<tag>.`
    with a colour class. Both Phase 5 cases (`verify-class-admin` `p.bg-red-50`, `verify-packages-admin` `div.border-red-200.bg-red-50`)
    were moved to roles in Phase 5. (2026-10-14, UI restyle 4.7; recipe note in `UI_RESTYLE_PLAN.md` §5.)

376. **A popup that CLOSES on scroll is unclickable by Playwright — its item vanishes before the press lands.**
    `click()` scrolls the target into view first; the admin row "…" menu (`components/ui/RowMenu.tsx`, a
    `position: fixed` panel) closed on any `scroll`, so the auto-scroll closed it and `money-admin` went 9/44 on an
    unchanged handler. A screen reader or a user scrolling to an item hits the same thing. Fix: a scroll or resize
    MOVES the panel with its trigger (re-place from `getBoundingClientRect()`); only an outside press or Escape closes
    it. Any new floating panel: follow, don't close. (2026-10-14, UI restyle Phase 5.)

377. **A class-name codemod run over the whole tree rewrites the TESTS that pin the old names.** The Phase 5 colour
    codemod rewrote a `classColours.ts` assertion in its *test* (RISK 9: that file and its values are frozen) to the
    new token — the suite would then have pinned the wrong thing. Caught before landing, reverted. Exclude `**/*.test.*`, `__tests__/` and `drivers/` from any codemod; a test is edited by hand,
    on purpose, or not at all. (2026-10-14, UI restyle Phase 5.)

378. **RN-web ignores `accessibilityState` — only `aria-*` props reach the DOM.** `accessibilityState={{ selected }}`
    on a chip, tab or segment told no screen reader (and no driver) which option was chosen on the deployed web app;
    13 controls shipped that way, and a driver asserting "none selected" via `aria-selected` passed VACUOUSLY because
    the attribute never existed. Add the ARIA state the role defines: `aria-pressed` on a button, `aria-checked` on a
    radio (`aria-selected` is only announced on tab/option/gridcell). **A driver check for an absent attribute needs a
    positive control** — assert it appears once selected. Promoted to a CHECK: `SwimSyncApp/lib/ariaState.drift.test.ts`.
    (2026-10-16, UI restyle leftovers.)

379. **A driver check that state "resets when you come back" passes vacuously through `page.goto`.** A goto is a full
    reload: every `useState` starts over whatever the code does, so the check is green on a page that persists its
    filter. Leave and return by CLIENT-SIDE navigation — the sidebar links (`aside a[href="/dashboard"]`, then
    `aside a[href="/students"]`) — and first assert a control: the state really changed before leaving. A helper that
    reads an attribute must return a sentinel ("missing") when the element is absent, or `getAttribute`'s 30 s wait
    crashes the driver and hides every check after it — which is how the first RED proof of this one read.
    (2026-10-16, Students opens on Active; `verify-active-inactive` §3c.)

380. **There is ONE weekday order — Monday-first, `dayOfWeekOrder()` in `SwimSyncAdmin/lib/tableSort.ts`.** Until
    2026-10-16 it was Sunday-first while the Students page kept its own Monday-first `WEEKDAY_ORDER`, so one week
    sorted two ways in one app. The user chose Monday-first everywhere (it matches the `day_of_week` enum, the app's
    week view and the coach screens). Import it; never add another array for ordering. (`lessonDates`' Sunday-indexed
    `DAY_NAMES` is a `getDay()` mapping, not an order.) A composite sort key built from it is tested THROUGH
    `sortRows()` — the comparator is `localeCompare(numeric, base)`, not `<`. (2026-10-16.)

381. **§7.101 again, on a driver it had already named: a positional `nth()` survived because the fixture happened to
    sort that way.** `verify-level-skills` wrote a level onto `table select` nth(2) — Maya Tan only because the
    children shared one class and so kept name order — for two months after §7.101 said "every driver". Any change
    to a list page's DEFAULT sort or filter: grep its drivers for `nth(`/`.first()` on rows, and grep for the route
    WITHOUT its slash too (`verify-admin-table-geometry` lists `"students"` in `ROUTES`). (2026-10-16.)

382. **`pressByText` presses the leaf's PARENT — an expo-router `<Link>` is the leaf, so the click misses it.** A
    `Link` renders its text straight into the `<a>`, so the `children.length === 0` match IS the anchor and the
    synthetic click lands on its container: "pressed", nothing navigates, and the URL check fails as if the route
    were broken. For a link, click the role — `page.getByRole("link", { name }).click()` — which is also what a user
    does. **Second time:** `verify-smoke-app`'s bad-token link hit it on 2026-10-14 and the lesson stayed in
    `docs/TESTING.md` §5 only; `verify-app-money` C3 re-found it 2026-11-11. **FIXED IN THE HELPER 2026-11-19:**
    `pressByText`/`pressByTextMatch` now dispatch on the leaf itself when it IS an `<a>`, else on its parent as before
    — proven red→green on `/package/<bad token>`'s *Sign in to SwimSync*. Deliberately NOT `closest("a")`: that would
    re-target every Pressable nested inside a link and skip its own pointer events. No sweep was run: events fired on
    the anchor still bubble to the old target (only an anchor handler calling `stopPropagation` could differ), and on
    2026-11-19 no driver pressed an anchor leaf through the helper — the app's three `<Link>`s were role-clicked
    only; `verify-smoke-app` 85/85 on the change. The two
    `getByRole("link")` call sites stay — a role click is what a user does.

383. **An in-app push to a signed-in route while signed OUT is redirected nowhere.** `app/_layout.tsx` routes on
    launch and on auth events only, so a public page (`/package/…`, `/invoice/…`) that links into `/(parent)/…` drops
    a signed-out visitor on a screen with no session and no data. A public page's link into the app picks its target
    from the session — `features/public-package/ui/Footer.tsx` sends signed-out visitors to `/(auth)/login`. The
    driver, not the unit test, found it (`verify-app-money` C3, 2026-11-11).

384. **The Bash tool's shell is zsh: `path` is not a free variable name, and `=word` expands.** zsh ties the `path`
    array to `PATH`, so `for path in …` empties the command search path and the next line reads `command not found:
    curl`. A bare `====` (or any word starting `=`) is `=cmd` expansion and aborts the whole command line — which
    silently skipped the rest of a chained branch-fixing command (2026-11-12). Use another name; quote separators.
    - **Hit again (2026-11-12, §8.164):** `echo =====` between two psql reads aborted the line (`==== not found`) —
      the day the item was filed. Not promotable to a check (nothing scans a Bash command line); the habit is
      `echo '---'`.

385. **A red `backend-tests` reading "Integrity check failed for remote specifier" is the CDN, not the commit.** CI run
    43051135249 (on `3adfced`, an admin-only restyle) failed in *Engine tests (Deno)* because a fetched `jsr.io/@std/…`
    file did not match `deno.lock`'s hash; the next four runs on the same lock file were green. Read the failing STEP
    before the diff: if it is this error and the commit touches no Deno code, re-run that job — never "fix" it by
    regenerating the lock file, which would accept whatever the CDN served. (2026-11-11, noticed only at /update-docs.)
    - **Hit again (2026-11-12, §8.163):** CI 43067273482 on `03256d8` (docs only) — `esm.sh/tslib@2.8.1` this time.
      esm.sh REBUILDS its bundles, so one URL can serve new bytes; jsr/npm files never change (a miss there is a bad
      download). **Promoted to a fix** (`a4bf508`, DEPLOYMENT #103): Edge Functions import
      `npm:@supabase/supabase-js@2.110.2` — **never go back to `esm.sh`**; an upgrade edits all 14 imports + the lock —
      and `setup-deno` `cache: true` (keyed on `deno.lock`), so a run only downloads after a lock change or a 7-day-idle
      eviction. Vendoring (zero downloads) was weighed and refused (BACKLOG *Deliberately not doing*).

386. **A new `tenants` column an admin edits is REFUSED until `guard_tenant_columns()` maps it.** The guard is an
    allowlist (`v_map`): any changed column with no entry raises `tenants.<col> is not mapped to an area` for every
    `authenticated` caller, so a settings field ships broken while service-role tests and the migration itself pass.
    Map it to its area (never `"any"`), re-bodied from `pg_get_functiondef` (§7.40), and pin one pgTAP save for the
    allowed role AND one refusal for a role without it. Caught at plan review, not in prod — `invoice_payment_days`
    (20261112000100); §7.325 covers the `"nobody"` side of the same guard.

387. **`supabase functions serve` restarts on ANY file written under `supabase/functions/`.** A throwaway probe script
    saved in a function folder triggered "File change detected … Setting up Edge Functions runtime", and the probe's
    own request got `503 {"message":"name resolution failed"}` — reading like a broken function. Put probe scripts in
    the scratchpad and import helpers by absolute path. (2026-11-12, the public-invoice local probe.)

388. **A driver's ABSENCE check must look for the phrase, never a bare word a fixture name can carry.** The overdue
    driver's "a claimed invoice never reads Overdue" failed on a correct page because the fixture business is named
    "Overdue Driver Swim". Assert the absence of the rendered phrase (`was due`), and name fixture rows so they cannot
    contain the words under test. Costs one 100-second run each time; §7.140 is the opposite failure (a false PASS).

389. **`gh run list --commit <SHORT sha>` matches NOTHING — `[]`, exit 0.** It needs the full 40-char sha. A post-push
    watcher looping "until the CI run completes" therefore never fires, and from outside it looks exactly like a slow
    CI run. Pass `"$(git rev-parse <sha>)"`. More generally: **a watcher must treat "query found nothing" as a failure
    after a short grace, never as "not done yet"** — `scripts/watch-deploy.sh` does both (it is what `/deploy` Step 4
    and `/commit-review` Step 5 run). The same session's other watcher gated the Vercel report behind CI, so the user
    heard "deployed" long after the apps were live. (2026-11-16, §8.165.)

390. **A button whose handler checks a permission loaded in an effect must be disabled until that load settles.**
    `canEditQr` started `false`, the coach Settings upload was pressable at once, and an early press refused with the
    WRONG reason ("Your school manages the payment QR code") to a private coach — opening no picker. Invisible on a fast
    machine; the nightly hit it once (run 43533390943, a `filechooser` timeout, same sha green the nights around it).
    Fix pattern: a `ready` flag set in the load's `finally` (also on failure), the button disabled + "Loading…" until
    then, and the "load failed" guard ordered before the "not permitted" guard. `useCoachSettings.ts`, `a3d2fd6`.
    A timing-only red on an unchanged sha is a race in the PRODUCT until shown otherwise, not a flake to re-run.


391. **A long `.in()` list fails on the URL, not the database: PostgREST answers HTTP 414.** supabase-js puts
    `.in("id", ids)` in the query string. Locally 200 uuids pass and 300 fail; prod's limit is unknown. A caller that
    ignores `error` reads the 414 as "no rows". The bench teardown did, and it leaked 2 tenants and 181 users in
    silence. **Chunk at 100** (`readAllIn` in `generate-invoices/core.ts`). Pair it with §7.70: page a chunk
    by **keyset** (`.gt(key, last).order(key).limit(n)`) against `count: "exact"`, never "stop at a short page". A
    lower `max_rows` returns a short page that looks like the end, and offset paging skips a row inserted mid-read.
    (2026-11-16, §8.166.)

392. **Vercel runs API routes in `iad1` (Washington) unless told otherwise. The DB is in Singapore, so every
    Supabase call from a route costs ~300 ms.** An Edge Function runs in the region nearest its caller, so the
    billing engine inherited the same distance: October's 7 invoices took 30+ s. Both projects are now **`sin1`**.
    **This is a dashboard-only setting** (Project → Settings → Functions → Region). No file in git records it, and a
    new or re-created project falls back to the default. Check it with `curl -sI https://admin.swimsync.sg/api/<route>
    | grep x-vercel-id`, which must read `sin1::sin1::…` (the first hop is the edge, the second is the function).
    (2026-11-16, §8.166, DEPLOYMENT #106.)

393. **A check's printed summary is not its verdict — read the EXIT CODE.** A stage-gate script printed
    `scripts/check-db-any.sh | tail -1`; G6 failed from B2 to B12a of the Edge refactor while every stage reported
    GREEN, because G6's last line is a per-app count, not its `✓`/`✗`. The same shape, inverted: a mutant
    (`if (false) return …`) that broke TypeScript narrowing made `deno test` fail to COMPILE, its summary line was
    empty, and the script reported "NOTHING CAUGHT IT" — a type error read as an uncaught mutant. Gate on `$?`
    (`cmd >log && echo ok || { echo ✗; rc=1; }`), and run behaviour mutants with `deno test --no-check`.
    (2026-11-18, §8.167.)
    - **Hit again (2026-12-13, §8.188), twice in one session, both as a SETUP error read as a verdict.** (a) A
      `deno test` with no `SERVICE_ROLE_KEY` exported printed `FAILED | 0 passed | 1 failed` from an uncaught module
      error, which reads exactly like the sabotage going red. (b) A pgTAP file piped to raw `psql -At` after a
      driver reset: pgTAP was not installed, `plan()` raised, every assertion was skipped, and `grep -c 'not ok'` = 0
      read as GREEN for both the control and the sabotage. Rule: a proof is a named failing assertion, with a green
      control from the same command. Run pgTAP files through `supabase test db <path>` (it installs pgTAP) and read
      `Result:`. **Promotion:** the plan's documented proof method said "pipe to psql, count `not ok`"; it now says
      `supabase test db <path>` (COMMENT_PURGE_PLAN *Phase 3 results*). A check is filed as BACKLOG *A proof runner
      that refuses a red with no failing assertion*.
    - **Hit again (2026-12-13, §8.189) — a third face: a `throws_ok(…, '<code>', NULL, …)` passes on ANY raise of that
      code.** Two sabotage proofs stayed green because a LATER gate raised the same SQLSTATE: `roles_money`'s coach
      `confirm_invoice_paid` (the invoice was already paid → P0001) and `roles_admins` test 11 (the escalation check
      → 42501). Both now pin the refusal MESSAGE. Rule: when a function has two refusals with one SQLSTATE, the
      test names the message; a NULL message is only safe when the code is unique to the gate under test.
394. **Path-keyed tooling misreads a MOVED file.** G6's allowance is per path, so moving the one `any` from
    `core.ts` to `dao/paging.ts` read as "core.ts below allowance, paging.ts ABOVE" — and rule 3 (never higher than
    the push base) would have failed CI however the allowance was edited. Every tool that excluded test helpers by
    the name `test-helpers.ts` (the tier fence, G6, the B-gate census) silently started counting
    `test/helpers.ts` as source the moment B13 moved it. Before a move, grep `scripts/` and the tests for the old
    path; for G6, remove the cast instead of moving it. (Edge refactor, 2026-11-18, §8.167.)

395. **A before/after bench pair must run on ONE SGT date.** `invoices.due_date` is the generation date + the
    tenant's days-to-pay, and the email prints it, so a pair straddling midnight reads DIFFERENT on every invoice and
    every Resend payload with no code change. Normalise `due_date` to check (every row matched), then rerun on one
    date; `bench4.sh`-style loops should rerun a pair whose date changed. (2026-11-18, §8.167.)

396. **The frozen clock census counts `now()` in a function's COMMENTS.** It regex-scans `pg_proc.prosrc`, which
    keeps comments, so `-- app_today(), never now()` inside a body changes the count and turns `app_clock.test.sql`
    red exactly like a real raw clock read. Word a comment without the token ("never the raw clock"). Also: a write
    stamp in an RPC (`updated_at = …`) uses `app_now()`, not `now()`, or it joins the census. (2026-11-18, §8.168.)

397. **`innerText` does not include an `<input>`'s value.** A driver that asserted a read-only `<dl>` with
    `body.innerText.includes(…)` fails the moment that screen becomes a form, though every value is on screen.
    Read `locator('input').evaluateAll(els => els.map(e => e.value))` (`verify-contact-details.mjs` `modalValues`).
    Locate an input by its position or label, not `input[value=…]` — React does not keep the attribute in step
    with typing. (2026-11-18, §8.168.)

398. **`watch-deploy.sh --expect <url>` greps only the scripts THAT page loads.** Next.js splits per route, so
    `--expect https://admin.swimsync.sg/ '<string>'` reported FAIL for a string that lived in the `/packages` chunk —
    the deploy was live. Point `--expect` at the route whose page renders the new string
    (`https://admin.swimsync.sg/packages`). A FAIL from the root URL on a route-local change proves nothing.
    (2026-11-18, §8.169, DEPLOYMENT #110.)

399. **An `sr-only` label inside a table header escapes the table's scroll box.** `sr-only` is `position:absolute`;
    in a `<th>` inside `<Table>`'s `overflow-x-auto` wrapper (no positioned ancestor) it is placed at its static spot
    past the clip, and the WHOLE page scrolls sideways — Platform measured 1573 px wide at 1440 after a menu column got
    `<Th><span className="sr-only">Actions</span></Th>`. Use a visible header (`<Th>Actions</Th>`, as Levels does).
    Check `document.documentElement.scrollWidth === clientWidth` after adding a column. (2026-11-18, §8.171.)

400. **Adding a second line to a table cell breaks a driver's exact `getByText` on the cell's value.** Playwright
    matches the smallest element whose OWN text is the string; a `<Td>` reading `18 Dec` + a child `<div>moved from …`
    no longer has `18 Dec` as an exact text anywhere, and `verify-invoice-overdue` failed on a date that was on
    screen. Wrap the value in its own `<span>` when a cell gains a sub-line. (2026-11-18, §8.171.)

401. **Moving buttons into a `RowMenu` makes a "for every button: disabled" test pass on nothing.** The menu's
    items are not in the DOM until it opens, so `getAllByRole(…).forEach(expect disabled)` iterates over only the
    buttons still inline — or none — and stays green. When an action moves into a menu, open the menu in the test
    AND assert the count it loops over (`HeldTable` / `PendingPanel` "busy" tests; drivers use `rowActionCount`).
    (2026-11-18, §8.171.)

402. **A refusal that sends the admin to an IRREVERSIBLE action must be the LAST check — after the INSERT when
    other refusals fire inside it.** `record_carried_over_package` refuses a referred family and tells the admin
    to *Void referral* (cannot be undone). Placed early, an expired start or a missing child would still have
    failed after the admin destroyed a real entitlement. Refusals raised by the INSERT's own triggers (which child,
    already brought in) answer only at INSERT time, so the check sits AFTER it — the raise rolls the INSERT and its
    trigger work back (safe there: all in-database, and the `PKG-` counter is a row, not a sequence). Pin the order
    with a pgTAP case where the refused family also fails a later check and gets THAT message
    (`carried_over_referral_block.test.sql` 5–7, mutation M2). (2026-11-19, §8.173.)

403. **After `throws_ok`, "state unchanged" is true by construction** — pgTAP runs the call in a subtransaction
    that rolls back, so asserting the row is still `pending` proves nothing about atomicity. Prove "X is never done
    while Y survives" by a MUTATION that swallows the inner exception (`BEGIN … EXCEPTION WHEN OTHERS THEN NULL`)
    and turns the `throws_ok` red (`carried_over_referral_block.test.sql` 30, M4). (2026-11-19, §8.173.)

404. **`supabase db query -f <file>` runs ONE statement** — a multi-statement file (a DOWN, a fixture) fails with
    `cannot insert multiple commands into a prepared statement` and changes nothing, which a rollback rehearsal
    reads as "DOWN broken". Run such files through psql:
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -v ON_ERROR_STOP=1 < file.sql`. (2026-11-19, §8.173.)
    - **Hit again (2026-12-12, §8.181):** the weekday-lock rehearsal ran its 2-statement DOWN through `db query -f`; the
      error scrolled past inside a chained command and the "rolled-back" test run silently ran on the UP schema. The note
      did not stop it because `/deploy`'s rehearsal step never named the command. **Promoted:** `/deploy` Step 3a now
      spells the psql form and says to assert the DOWN's effect (a `pg_get_functiondef` md5, a `pg_trigger` count).

405. **On Supabase CLI v3, a database command with no target runs against the LOCAL stack — and "succeeds".**
    `db push`, `migration list`, `db dump`, `db query`, `gen types` all default to local; a bare `supabase db push`
    migrates your local DB and leaves prod unmigrated, exit 0. Every command meant for prod spells `--remote`
    (`--linked` still works until v4 but warns). The proof is the stderr `Target:` line ("project SwimSync
    (cdmjeyauhxcgulhbxmsb) · production" vs "local stack"), never the exit code. Hosted-only commands —
    `functions deploy/list`, `secrets` — target prod either way (proven 2026-12-11). (2026-12-11, CLI 2.119 → 3.6.)

406. **v3 asks before every change to prod, the default answer is No, and a non-interactive shell cannot answer**
    — Claude's Bash and a `!` command both refuse. `--yes` is confined to the deploy skill's two forms:
    `db push --yes --remote` (after `db push --remote --dry-run`) and `functions deploy <name> --yes`. **Never** a
    nameless `functions deploy` (it ships EVERY function from the tree, the billing engine included); never `--yes`
    on `db reset`, `migration repair` or `secrets` (run `secrets set/unset` in your own terminal and type `y`); never
    a permission allow rule that matches `--yes`. A piped `y` and `SUPABASE_YES` in a `.env` file no longer count.
    (2026-12-11.)

407. **`db query --read-only` refuses anything but SELECT/WITH/VALUES/TABLE/SHOW/EXPLAIN — including a leading
    `SET TRANSACTION READ ONLY`.** It is the stronger guard anyway: it connects as `supabase_read_only_user` in a
    read-only transaction (`transaction_read_only = on`, `rolbypassrls = true`, so RLS cannot undercount).
    `scripts/prod-query-ro.sh` is `db query --read-only "<sql>" --remote` since 2026-12-11. Never "fix" a refusal
    by dropping `--read-only` or adding `--yes` — that runs as `postgres` with writes allowed. (2026-12-11.)

408. **A CORS failure in a fire-and-forget caller is invisible — `credit-note-emails` and `package-emails` failed
    every browser call from launch until 2026-12-11.** Neither answered the preflight: prod passed the `OPTIONS`
    to the handler, `req.json()` failed, 400 with no CORS headers, and every caller's `.catch(() => {})` swallowed
    it. The local gateway answers preflight itself with `Allow-Origin: *` and overwrites `Allow-Origin` on responses
    — still true on CLI 3.6.0, despite the v3.1 notes — so **no local run can prove CORS.** A function the apps
    call with `functions.invoke` wraps its handler in `_shared/cors.ts` `withCors` (OPTIONS → 204 null body; headers
    merged on every response; header list = supabase-js `dist/cors.mjs` SUPABASE_HEADERS). Prove it on prod with a
    preflight AND a harmless authenticated POST (`{}` → 400 carrying `Access-Control-Allow-Origin`). (2026-12-11.)

409. **A push to `main` that copies `/deploy`'s steps is not `/deploy`** — on 2026-12-11 a session shipped a CLI
    upgrade + function deploy by following its plan's own Stage 7 (same order, same checks) and never invoked the
    skill. Now structural: `.claude/hooks/require-deploy-skill.sh` (PreToolUse, Bash) blocks Claude's `git push …
    main`, `supabase functions deploy` and `supabase db push --remote/--linked/--db-url` unless
    `<git-dir>/swimsync-deploy-ok` names the pushed commit (or a descendant of it) and is < 2 h old. `/deploy`
    writes it at Step 3 with `require-deploy-skill.sh mark`; never run `mark` outside the skill. The user's own `!`
    commands are not gated. Quoted text and heredoc bodies are stripped first, so commit messages that mention a
    push never block. The hook is bash 3.2-safe (macOS `/bin/bash`): no `mapfile`, empty arrays guarded under
    `set -u`, and a final line without a newline still read — each of those made an earlier draft silently allow
    or block everything. `git push origin :main` (delete) is never unlockable; `--all`/`--mirror` count as a push
    to main. Table test: `bash .claude/hooks/test-require-deploy-skill.sh` (34 cases). (2026-12-11.)
    - **Two practical edges (2026-12-12, §8.180):** `mark … && git push …` in ONE command is blocked — the hook
      reads the whole command before `mark` has run; run `mark`, then push, as two calls. And auto mode refuses
      `mark` itself unless `/deploy` was invoked as a skill in that turn — re-invoke the skill for each new tip
      rather than re-typing its steps.
    - **Hit again (2026-12-12, §8.181):** `mark f5bf38f7 && git push …` was blocked once more. **Promoted:** the hook's
      block message now says to run `mark` as its own call.
    - **Hit again (2026-12-13, §8.189):** `mark` for a second tip, typed without re-invoking `/deploy`, was refused
      by auto mode — the §8.180 edge. Cost one retry: each new tip is a fresh `/deploy` invocation.

410. **~~The invoice engine's weekday projection only covers ACTIVE enrolments, so it cannot see a departed child's
    untouched lesson — never cite "the engine will catch it" to relax a database guard.~~ RETIRED 2026-12-13 — obsolete, the guarded construct is gone (`docs/plans/GOTCHA_TRIAGE.md`).** `tally.ts` builds
    `expectedDates` only when `activeStudentIds.length > 0`, and `SwimSyncAdmin/lib/classCoverage.ts` (the Generate
    pre-flight) has the same shape. So a lesson inside a CLOSED enrolment span with no `lesson_sessions` row never
    blocks the month and would be sealed over (§11.6), while `class_unmarked_lesson_pairs` and
    `tenant_unmarked_lesson_count` DO project over closed spans: the database knows, the engine does not. It is the
    flip side of §7.13 (attendance rows decide who is BILLED; here, active enrolments decide who is EXPECTED).
    Found by `/plan-review` on 2026-12-11 after the first draft of the retire relaxation (§8.179) leaned on the
    engine; since `20261211000100` refusal 3 of `assert_class_retirable()` is the only gate for a departed child's
    unmarked lesson, and its comment says so. **Same family:** `unmark_day_holiday()` is tenant-wide and ignores class
    state, so un-voiding a holiday after a class retired re-opens pairs on a class no screen renders (accepted, user
    D5 = A). The fix for both is BACKLOG *The engine's weekday projection ignores CLOSED enrolment spans*. Audit:
    `grep -n "activeStudentIds.length" supabase/functions/generate-invoices/domain/tally.ts SwimSyncAdmin/lib/classCoverage.ts`.
    - **FIXED 2026-12-12 (§8.183):** engine v45 (`tally.ts`, `orderingGuard.ts`) and `classCoverage.ts` project over
      every span, closed ones included; a departed child's untouched lesson now BLOCKS. Pins:
      `generate-invoices/test/closedSpans.test.ts`, `SwimSyncAdmin/lib/classCoverage.test.ts`. The audit grep above now
      finds only the deferral/billable uses of `activeStudentIds`.

411. **An app-only `/deploy` runs no repo-invariant checks — but a driver edit in the same push is checked by CI
    after the apps are already live.** 2026-12-12 (§8.180): `2b4fbf5` shipped an admin change plus a driver line
    `sql("SELECT clock_timestamp()")`; Vercel deployed, then CI's `check-driver-clock.sh` went red (a raw clock read
    outside the pinnable path), and a second push (`3d03aa4`) was needed to mark it `// clock-real:`. The product
    was never wrong, but `main` sat red. Rule: **any change under `drivers/` runs the five `drivers/check-*.sh`
    (or every `repo-invariants` step in `ci.yml`) before the push**, whatever the deploy class. A real-time read in
    a driver is legitimate when the product stamps with real `now()` (here `audit_log.created_at`) — mark it, and
    prove the driver once under `--now` (§7.360).
    - **Hit again (2026-12-12, §8.182):** `verify-class-edit`'s new `to_char(d, 'FMDay')` (an enum match, not a
      label) went red in `check-driver-dates.sh` after `db95cc0` was live; fixed by `36351f7` (match by ISO day
      number). The invariants HAD been run — on the migration branch, not on the app branch that was pushed.
      **Promoted:** `scripts/check-repo-invariants.sh` runs every `run:` step of the `repo-invariants` job, read from
      `ci.yml` (no second list), and `/deploy` Step 0 runs it on **every** push. Proven red on the `db95cc0` driver.

412. **A Deno fixture that closes an enrolment from the WALL CLOCK builds an inverted span.** Fixture months run
    2027–2029 while the wall clock is 2026, so `unenrolled_at: new Date().toISOString()` closes a span BEFORE it
    opened (`until < from`): an empty span that passes for the wrong reason, and — once a reader projects over closed
    spans — a CI red on the day the wall clock crosses into the fixture month. Four sites existed
    (`seal`/`billing`/`completeness`/`makeups.test.ts`), found by `/plan-review` 2026-12-12 (§8.183). Rule: pin a
    `YYYY-MM-DDTHH:MM:SS+08:00` literal inside or before the scenario's month. **Promoted:** `fixtureGuard.test.ts`
    "no test closes an enrolment from the WALL CLOCK" fails on the pattern (proven red on the four sites).

413. **`is_active = false` with `unenrolled_at IS NULL` is an OPEN span to every reader.** `class_unmarked_lesson_pairs`,
    `studentsEnrolledOn()` (engine, admin pre-check, coach app) and the coach roster all read the DATES, never
    `is_active`; a missing end date means "still enrolled", so such a row expects the child at every lesson for ever
    and blocks every month. **Never repair it in one reader** (treating inactive as closed) — that re-opens §7.18's
    divergence. **Promoted:** CHECK `student_class_enrolments_inactive_requires_unenrolled_at` (`20261212000400`,
    pgTAP `enrolment_end_date_check`) refuses the shape — including a tenant admin's bare PostgREST UPDATE, which the
    table grant had allowed. A violator found later is a data decision (the real last day), never a back-fill guess.

414. **A term that lets a class INTO the completeness gate must name a date someone is owed a mark — never a count
    of enrolments.** `tally.ts` skip guard 2's third term is
    `expectedDates.some((d) => studentsEnrolledOn(d, enrolmentSpans).length > 0)`. The tempting
    `!enrolmentSpans.length` admits classes whose spans ended months ago: they reach the gate with nothing to check,
    pass trivially, `classesComplete++` runs, and a month that reckoned with nothing SEALS — §7.17/§7.32's vacuous
    seal by a new door. Pinned by `closedSpans.test.ts` T4 (`nothing_to_bill`, `sealed === false`), proven red with
    the naive term (§8.183). The same rule binds `orderingGuard.ts`, which mirrors the guard.

415. **`orderingGuard.ts` ARM 2 ignores advance-cancelled (`cancel_lesson`) dates.** `readGuardSessions` does not
    select `cancelled_at` and nothing subtracts cancelled dates, so §7.203's rule never reached the guard: an
    advance-cancelled lesson in an earlier UNSEALED month reads as unmarked and wrongly refuses a later month
    ("Bill <month> first"). The engine itself subtracts them. Wave 11 #13 (§8.183) widened the guard's projection to
    closed spans, which enlarges that surface. Only out-of-order billing can reach it — in-order billing leaves the
    guard no candidates (prod: Kah Hang sealed 2026-07 → 11 contiguously). Fix filed in BACKLOG
    (*The ordering guard ignores advance-cancelled lessons*).
    - **Fixed 2026-12-14 (§8.194):** the guard reads `cancelled_at` and mirrors `tally.ts`; Deno `orderingGuard.test.ts` pins it.

416. **`git config <key> <value>` inside a `git worktree` writes the SHARED repo config, not the worktree's.** A
    scratch worktree's `git config user.email x@x` (meant for throwaway commits) set it for the root checkout and every
    sibling — the next real commit would have been authored as `x@x`. Caught by checking `git config --local
    --get user.email` before committing (2026-12-13, §8.185). **Never set identity with `git config` in a worktree:
    pass it per command — `git -c user.name=… -c user.email=… commit`.** If it was set, `git config --local --unset
    user.email` (confirm the commits before it used the global identity first).

417. **A web auth link's `type=recovery|invite` must be read at MODULE LOAD, never in a `useEffect`.** supabase-js
    (`detectSessionInUrl`) clears the `#…type=…` hash ~0.2–0.6 s after load and fires `PASSWORD_RECOVERY` once; on a
    slow CPU both happen before the root layout's effect runs, so the flag reads false, the event has no listener,
    and `routeForSession` replaces a reset/invite link to `/home`. Red twice on CI after the CLI v3 upgrade
    (`48956644893`, `49084515671`); never locally until throttled. Fix: `launchAuthType` in `app/_layout.tsx`
    (`d653a5b1`). **Promoted:** `verify-app-auth` runs steps 4–5 at 6× CPU — red 2/2 without the fix — and prints a
    `DIAG` navigation trail on failure (TESTING §5). Sibling of §7.274 (same flow, a re-mount rather than a lost flag).

418. **A sabotage proof that breaks a CLEANUP leaves the very leak it proves in the shared local DB.** Removing the
    Deno `teardown()` month-clear (to prove §7.15) left 10 scenario tenants + their `billing_periods`; removing a
    fixture teardown's seal DELETE (to prove §7.301) left a seed-tenant seal that moves `markable_floor` for every
    later driver. Neither run said so beyond its red. After any proof that disables cleanup: read the ids the
    failure names (`teardown left tenant <id>`, the leaked table in the roundtrip diff), delete exactly those, and
    re-check (`select count(*) from tenants where slug like 'test-%'` = 0). (Comment purge Phase 3, §8.187.)

