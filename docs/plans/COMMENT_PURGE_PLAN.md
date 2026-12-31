# Comment purge — retire the gotcha system, Lauren Tan style

_Drafted 2026-12-13. Status: REVIEWED TWICE — /plan-review (Opus, 2026-12-13) as ⚠ RISK n, then an independent
second review (Fable, 2026-12-13) as ⚠ R2-n; every mitigation is inlined under the step it governs.
Billing window: option B (user, 2026-12-13). Phase 0 SHIPPED 2026-12-13 (`cb9f1a11`)._

**Execution order: 0 → 1 → 2 → 5 → 3 → 4 → 6** (user, 2026-12-13: Phase 5 runs straight after the tooling so its
billing batch lands before the December run). Phase numbers are kept as identifiers.

## Goal

Remove ~99% of PROSE comments from every editable file, and retire `docs/GOTCHAS.md` (415 entries),
by turning each gotcha — and each fence comment in code — into enforcement on Tan's `/correct` ladder
**before** deleting the prose that described it:

1. architecture (the mistake cannot be written) → 2. types → 3. lint / CI check whose error names
the replacement → 4. test → 5. last resort: the feature map's **Gotchas** section.

Rules taken from her pstack skills: a class counts once it has happened twice; **prove each
check fails on a real past mistake**; keep operational/risk guardrails until the enforcing code
exists and passes.

## Decisions (user, 2026-12-13)

| Question | Decision |
|---|---|
| Code scope | **Everything editable**: SwimSyncApp, SwimSyncAdmin, supabase/functions, supabase/tests, UI drivers, scripts, `.claude` hooks — and SQL function bodies via new migrations. Applied migration files are immutable and stay as they are. |
| Out of scope (no proof exists) | ⚠ R2-13 PROHIBITION: do NOT strip comments from `.github/workflows/*.yml`, `supabase/config.toml`, `deno.jsonc`, `*.css`, `*.py`, `supabase/templates/*.html`, or anything under `supabase/rollback/`. |
| SQL function bodies | **Batch them all**: new migrations re-create every commented function (117 of 244 public functions locally) without comments. Runs right after Phase 2. |
| Unenforceable leftovers | **Feature maps**: `features/<feature>.md` (repo root — not `SwimSyncApp/features/`, which is code), four sections — what it is, how to reach it, how to drive it, Gotchas. ⚠ R2 (scope): at most 10 Gotchas entries per map; an 11th means the feature needs a check, not more prose. |
| Lint tool | **ESLint, installed as a package** (user re-confirmed 2026-12-13, over the TypeScript-API alternative) in SwimSyncApp + SwimSyncAdmin. `deno lint` (built in, with a JS plugin) for supabase/functions. Grep checks for SQL and shell, which ESLint can't read. |
| The 1% kept | **Exceptions only**: a lint/check suppression on the offending line with a reason, an expiry date and an approver; plus what a tool requires (shebangs, `@ts-expect-error <reason>`, generated-file headers) — and the existing check-marker grammars (registered, see Phase 2.2). |
| Prose docs | Recommendation below (user asked for Tan's view). |
| Order | Wave 11 #15 ships first (done). Parallel agents OK (under 10). Nightlies: the minimum, pipelined (below). |
| December billing | **Not paused**; option B. Billing-path deploys follow Standing rule S1. |
| Nightly gate | **Proven comment-only commits are exempt** from HANDOVER §9's "read the next nightly before the next APP unit merges" (user, 2026-12-13). See *Nightlies*. |

### Prose docs — recommendation (what Tan would do)

Tan's `/no-prose` targets **agent-instruction prose**: "Delete claims that restate code, types,
package scripts, or rules an existing linter or compiler check already enforces." It is not
aimed at product records.

| Docs | Recommendation |
|---|---|
| **Agent docs**: CLAUDE.md, GOTCHAS, ARCHITECTURE, TESTING, DEPLOYMENT, WORKTREES, LOCAL_DEV_GUIDE, `.claude/skills/*` | **In scope.** `/no-prose` pass: delete what a check now enforces; keep a rule-table in CLAUDE.md pairing each rule with its enforcement (her `/correct` format). |
| **Product docs**: PRD, BACKLOG, DESIGN, INVOICE_RUNBOOK | **Keep.** Human-facing records of behaviour and intent. Only strip gotcha `§7.x` pointers (never `PRD §7.N` — see R2-14). |
| **Session history**: HANDOVER §8, docs/SESSIONS.md, docs/plans, docs/design | **Freeze, don't delete.** Git log is the history; agents stop reading these by default (session-start no longer points at §8 ledgers). |

## Standing rules — apply to EVERY push in this plan

**S1. The December billing window (option B).** Closed on 1 January 2027. December was billed and the owner deleted
the freeze file. The environment and mode checks below still apply before activating reviewed billing.
⚠ RISK 4 + R2-1 + R2-2 MITIGATION (structural + assertion + prohibition). The December run is in early January 2027.
- For billing paths use [the shared list](../../scripts/lib/billing-paths.txt) and the anchored
  expression in `scripts/check-billing-freeze.sh`. Include every function in Phase 5's batch B6.
- **Structural (R2-1):** `scripts/check-billing-freeze.sh`, added to CI's `repo-invariants` job in Phase 2 so
  `/deploy` Step 0 runs it on every push. It reads a tracked `scripts/billing-freeze.txt` holding a start date (SGT).
  On or after that date, a push touching a listed billing path fails. Only the owner deletes the file
  after generation, [December delivery](../../INVOICE_RUNBOOK.md#december-2026-delivery) and
  [After generating](../../INVOICE_RUNBOOK.md#after-generating). For December 2026 only, verified
  WhatsApp delivery with exceptions reconciled satisfies S1 in place of email
  (owner, 31 December). Keep automatic invoice email off. All other checks still apply.
  Prove the freeze red on a scratch
  commit touching `SwimSyncAdmin/app/api/generate-invoices/route.ts` with a past date.
  - File contents: freeze start **2027-01-01**. The user moved it from 2026-12-28 on 2026-12-22.
  - Prohibition: from the start date until the user deletes the file, no `supabase functions deploy` and no
    `supabase db push --remote`, unless the push is a revert and the user said yes to it.
- **Cut-off (R2-2, changed by the user 2026-12-22):** no fixed day. The last billing-path push lands before the freeze and
  before the nightly below. The redesigned Invoices page is live by 2026-12-30 or waits until December is billed.
  - Assertion: before the user bills December, a `ui-drivers.yml` run exists with `conclusion=success` whose `headSha`
    contains the last billing-path commit (`git merge-base --is-ancestor <commit> <headSha>`). A full
    sweep the user asked for by hand (`only` left blank, every driver reported) counts as well as a scheduled one. A
    single-driver run never counts. If it is red, billing waits.
  - Prohibition: nothing on the billing path ships between that run and the end of the December run, except a revert with
    the user's yes.
- The hold starts with the 31 December full run. Do not activate reviewed billing during
  the hold. User approval for a revert does not override the automated freeze. See
  [deployment 205](../DEPLOYMENT.md) for the limits on restoring the recovery apps.
- **Check the revision first.** Confirm which commit and migrations are live. For v1.5.3,
  verify the product tree against `7162819f`, engine v56 and migrations through `20261228001800`
  ([deployments 205–206](../DEPLOYMENT.md)). Account for any later documentation commits.
- **Use the development database only after checking it** (29 December decision). Keep billing code and
  schema aligned with production until December is billed. On 31 December verify the checkout against
  the live revision, compare the applied local and remote migrations and check billing mode on both.
  Before the engine and database tests, run `scripts/clock-unpin.sh --check` locally. Use read-only
  catalog queries on both sides (`scripts/prod-query-ro.sh` for production). Compare the two installed
  inventories of SwimSync objects across all schemas, including `public`, `private`, `admin_tables`
  and app-owned objects on hosted tables. Include additions and omissions. B6 is historical.
  Match functions by schema, name and argument types and compare `md5(pg_get_functiondef(oid))`.
  Compare billing schema objects, including columns, constraints, trigger definitions
  and enabled states, RLS flags and policies, and effective app role privileges. Check index definitions,
  uniqueness and validity in `pg_index` too. Standalone unique indexes guard package draws and credits.
  Record expected hosting differences and stop on unexplained differences. Use synthetic test data only.
  Stop using the shared stack if any check fails or is inconclusive, another session needs it
  or its data must survive the resets. Never reset the shared database to make it match.
- **Fallback if needed.** The advance rehearsal is deferred. For a mismatch or when the development
  stack cannot be used, verify a clean machine or disposable VM with its own Docker daemon,
  loopback network and checkout of the live revision. Run the CLI, apps, browser and tests
  inside that environment. Do not mount the development Docker socket or forward development
  ports into it. A second checkout on the same Docker host shares the database that the drivers reset.
  Leave `project_id` and the standard ports unchanged.
  Check that the guest has no existing SwimSync containers or listeners. Start the local stack
  from the live checkout using test data only. Confirm `supabase_db_SwimSync` belongs to that guest,
  the API answers on its own `127.0.0.1:54321` and the migration list matches the verified release.
  Confirm the development stack is unaffected. Stop and report a blocker if any check fails.
  Keep the separate authorisation below for browser resets.
- **Check the billing mode.** Confirm the production switch via the read-only operator.
  The ordinary browser sweep and reset drivers start with the switch off. They cannot prove
  reviewed billing. Before any activation for December, verify the reviewed workflows on
  an isolated disposable stack at the intended revision. Follow the [two-mode checks](../TESTING.md#three-months-of-family-billing)
  for the family calendars and two consecutive engine runs with `BILLING_TEST_MODE=reviewed`
  and the switch on. Verify the affected admin and family screens in that mode too.
  If that evidence is missing, defer activation until December is billed.
- **Step, after that nightly and before billing (R2-2):** on the verified revision, run `supabase/functions/generate-invoices/test.sh` **twice** and
  `supabase test db`, then **ask the user to confirm** `run-all-drivers.sh --only` (each resets the local DB, R2-15)
  for verify-invoice-admin, verify-invoice-controls, verify-invoice-overdue, verify-attendance-guard, verify-packages,
  verify-package-draw-at-marking, verify-carried-over-package, verify-coach-wages. All green, or report to the user
  before they run billing. Record the SHA and mode checked. If production uses reviewed billing,
  also repeat the isolated reviewed checks above on the verified revision before billing.
  Never enable the switch on the shared development database. Hold billing on any unverified result.
- On run day fetch origin and verify the tested commit is an ancestor of `origin/main`.
  Inspect the entire output of `git diff --no-renames --name-only <verified-sha>..origin/main`.
  Check the shared list and review all unlisted paths for billing effects. The freeze now covers
  Admin holidays and classes, dashboard payments, the public invoice feature, `BillingRoutes.tsx`,
  `LessonReview.tsx`, `lessonReview.ts` and `holidayClasses.ts`. Still check indirect changes
  such as child claims, school transfers and enrolment or booking changes. Include shared student
  requests (`students.rpc.ts`), table reads (`readTableRows.ts`, `tableQuery.ts`) and schedule helpers
  (`scheduleWeek.ts`, `timeOfDay.ts`) even if the freeze checker passes.
  Stop if the comparison fails, a change affects billing or its effect
  is unclear. Verify the actual live revision before proceeding.
- Do NOT deploy an Edge Function for a comment-only change before the December run is complete. It rides the next
  behavioural deploy.

**S2. Every push** goes through `/deploy` (hook-enforced). `scripts/check-repo-invariants.sh` exits 0 first (§7.411). Deploy order is migrations → engine → apps.

**S3. Shared database.**
⚠ RISK 13 MITIGATION (prohibitions).
- Do NOT `supabase db reset` while a sibling worktree runs. Under auto mode a reset needs the user's yes (R2-15).
- Do NOT run `simulate-date.sh` during a Phase 5 generation.
- Every DB-level mutation proof runs inside `BEGIN … ROLLBACK`, never as a committed statement.
- One schema change in flight. Phase 5 runs before Phase 3, so no Phase 3 migration is authored until Phase 5 B1–B5
  are on prod and B6 is either on prod or deferred past the December run. If B6 is deferred, it is re-snapshotted
  from scratch after any Phase 3 migration that touches its functions.

## The proof that makes this fast: comment-only deletions are machine-checked

Deleting a comment can't change behaviour — **if** only comments were deleted, and **if** no check, tool
or test reads that comment. The first is proven per commit below; the second is Phase 2.2's marker
registry plus the check runs in each folder step.

⚠ RISK 7 MITIGATION (structural — reuse the proven engine; no second implementation).
- **TS/TSX/JS/MJS:** do NOT write a new `prove-comment-only.mjs`. Extend `scripts/check-runtime-identical.sh` + `scripts/lib/runtime-identical.mjs` (AST comparison, wired into CI for `types(…)` commits) with a **`comments` mode**, run by CI for every `comments(…)` commit:
  (a) test files (`*.test.ts[x]`) and `.mjs`/`.js` under drivers/ and scripts/ are compared, not ignored;
  (b) normalisation 2 (`fromJson`) is OFF;
  (c) any changed path that is not TS/JS/MJS/SQL/SH (or `.md`) makes it exit 1;
  (d) any ADDED or DELETED file makes it exit 1;
  (e) ⚠ R2-6: TSX is transpiled with `jsx: ReactJSX`, not `Preserve` (`runtime-identical.mjs:78`). Under `Preserve`
      all 303 own-line `{/* */}` deletions go falsely red and an inline `Hello{/* c */}` + newline + `World`
      deletion goes falsely green, though the rendered text changes. Canaries: the inline case must be red, the
      own-line case green;
  (f) ⚠ R2-3 (scope fix): the script's path filter (`check-runtime-identical.sh:62`) is widened to drivers/, scripts/
      and `.claude/hooks/`.
- **Tailwind reads comments (R2-6).** Blanking every comment drops 10 selectors in Admin and 13 in the App, none used
  by code today; the AST proof, typecheck and tests cannot see this channel.
  - Assertion per app `comments(…)` commit: Tailwind CSS built at base and at head differs only by removed selectors,
    and each removed selector has zero non-comment occurrences in that app. Prototype:
    `/private/tmp/claude-501/s/370267560483/scratchpad/tw/strip.cjs` (scratch; move it into `scripts/` in Phase 2).
- **Shell:** the proof is bash's own canonical form, with no new dependency. Wrap the file as a function body and compare `declare -f` output before and after. This drops comments, keeps heredoc bodies and string `#`; the wrapper parses all 36 tracked `.sh` files on the local bash 3.2.57. Two separate assertions alongside it:
  - line 1 is byte-identical when it starts with `#!`;
  - `--help` output is byte-identical for every script that prints its own header. ⚠ R2 fix: derive the list by grepping for the `awk 'NR>1 && /^#/` idiom, never by hand — today it is four (`scripts/clock-unpin.sh`, `drivers/check-fixture-roundtrip.sh`, `drivers/simulate-date.sh`, `drivers/run-all-drivers.sh`). Convert each to a `usage()` heredoc in Phase 2 before its header is deleted.
- **SQL files and SQL function bodies:** one shared lexer (`scripts/lib/sql-strip.mjs`) that understands `'…'`, `E'…'` with backslash escapes, `"…"`, `$tag$…$tag$`, nested `/* /* */ */` and `--`. It compares TOKEN streams; whitespace is ignored only between tokens, never inside a literal.
  - ⚠ R2-3 PROHIBITION: the lexer **never strips inside a nested dollar-quoted literal** — it is data (e.g. the regex
    in `$re$…$re$` at `supabase/tests/sg_date_label.test.sql:45`, where a truncated regex makes `is_empty` pass
    vacuously). Only 5 of the 117 functions have one.
  - ⚠ R2-3 independent check (does not share code with the lexer): a plain line diff of old and new text shows
    deletions only; every deleted span starts at `--` and runs to end of line. Any line whose kept prefix contains
    `'` or `$` is shown to the user for a yes (4 functions today).
- Every proof tool carries a self-test canary on every run, and exits 2 if a canary is missed (§7.230). The canaries: a deleted shebang; a deleted heredoc `#` line; `'a--b'`; `E'\'--'`; `$x$--$x$`; a JSX inline text edit; a template-literal `// ` edit; a deleted `-- clock: stamp`.
- **Before the push, not after (R2-7):** CI runs after Vercel deploys. `check-repo-invariants.sh` runs the
  `comments`-mode proof (and the CSS assertion) for every `comments(…)` and `types(…)` commit in `origin/main..HEAD`,
  so `/deploy` Step 0 gates on it.
- Assertion per folder step: the test runner's pass count is the same before and after (jest-expo, vitest, Deno, pgTAP). A changed count means a test was lost.

**Consequence:** pure comment deletion needs **no manual nightly**, and is exempt from the nightly gate (see *Nightlies*).

## Phases

### Phase 0 — Wave 11 #15 (enable_signup rename) — SHIPPED 2026-12-13, `cb9f1a11`
⚠ RISK 14 — closed. The deprecated `auth.email.enable_signup` / `auth.sms.enable_signup` ARE the provider switches
(they feed `GOTRUE_EXTERNAL_EMAIL_ENABLED` / `GOTRUE_EXTERNAL_PHONE_ENABLED`), so renaming to `enabled` with the same
values is equivalent. BACKLOG.md:1723's "NOT a rename" note conflated them with `[auth] enable_signup` (the sign-up
switch, line 217, not deprecated, untouched). Evidence:
- the auth container's GOTRUE env (incl. `GOTRUE_DISABLE_SIGNUP=false`) was byte-identical before and after the restart;
- the deprecation warnings went from 2 to 0;
- pgTAP passed 102 files / 2311 tests;
- a real email/password login of the seed coach succeeded;
- the diff touches `supabase/config.toml` only, CI pins CLI 3.6.0, and CI went green on it (run 49081562137).

Fix BACKLOG.md:1723 at `/update-docs`.

### Phase 1 — Triage (one session, workflow of ≤8 agents)

⚠ R2-10 PROHIBITION (isolation — required before Phase 1 starts).
- Sub-agents make no working-tree edits in the shared checkout; any reproduction happens in the agent's own worktree.
- Sub-agents do not run the Deno suite, a UI driver, or `supabase db reset`.
- DB proofs run only inside `BEGIN … ROLLBACK`, serialised by the orchestrator (one at a time).

Each agent takes ~55 gotchas. For each entry, output one row:

`§ | title | status (fixed-and-obsolete / already-enforced / live) | rung 1–5 | proposed check
(file, rule name, error text) | real past mistake to prove it against (commit sha or diff) |
code locations whose comments cite it | class id`

⚠ RISK 2 MITIGATION (assertion — status is proven, not asserted).
- An **already-enforced** row records the command that ran the named check against the past mistake today, with its red output. No red output = the row is **live**.
- A **fixed-and-obsolete** row records a `git grep` showing the construct it guarded no longer exists. A non-empty grep = **live**.
- Prohibition: do NOT mark a billing, grant or date gotcha obsolete without the user's yes on that row.

**Phase 1b — fence comments (same session).**
⚠ RISK 2 + R2-9 MITIGATION (step + structural).
- Collect every comment line that EITHER matches `\b(do not|don.t|never|must not|deliberately|on purpose|intentional|DO NOT|NEVER|keep in sync|TWIN|load-bearing)\b` OR cites a gotcha `§7.N` (not `PRD §7.N`). That was ~2,180 fence lines (App 445, Admin 766, functions 315, tests 247, drivers 385, scripts 22) plus ~1,230 `§7.N`-citing lines that the regex misses.
- **Key each fence by file + a hash of its normalised comment text**, never by `file:line` — line numbers drift between Phase 1 and Phase 4.
- Group them by file and class into `docs/plans/FENCE_TRIAGE.md`, each with a rung 1–5 and a status of `open` or `closed`.
- A fence is `closed` only when one of these is true:
  - a check exists and was shown red on a fence violation;
  - it was moved to a feature map;
  - the user marked it "restates the code".
- ⚠ R2 (cost): close by CLASS where a class is homogeneous, with a sampled audit of 5 rows per class shown to the user; never 2,000 individual rulings.

**Phase 1c — numbers Phase 5 and the Definition of done need (R2-4, RISK 12 row).**
- **B6 by SQL, not by eye:** the closure of (trigger functions on billing tables) ∪ (every RPC named in a
  billing-path file, incl. `has_admin_area` from `SwimSyncAdmin/app/api/generate-invoices/route.ts:54`) ∪ (every
  function named in their `prosrc`, recursively). Record the list and the real B1–B6 sizes in the plan.
- **Baseline:** record PROSE-comment line counts per folder with the sha they were taken at (≈37,900 today). This is
  the denominator of the 1% target.

Then a consolidation pass groups rows into **classes** (one check can retire many gotchas —
§7.7 alone has several). Output: `docs/plans/GOTCHA_TRIAGE.md` + `docs/plans/FENCE_TRIAGE.md`.
**User reviews the class summary before Phase 3.**

**Phase 1 results (2026-12-13, at `899fe0a5`; branch `docs/comment-purge-phase1`).**
- **Gotchas:** `GOTCHA_TRIAGE.md` (+ `.json`) — 415/415 rows: live 360 · already-enforced 49 (each with its red
  command + output) · fixed-and-obsolete 6 (§7.8, §7.12, §7.128, §7.410 retired with the user's yes 2026-12-13, struck in place in GOTCHAS; §7.213, §7.369 needed no yes).
  259 raw class ids consolidated into 18 families (F01–F17, F19; F18 folded into F04). 106 live rows may already be enforced by a pgTAP / Deno
  test that sub-agents could not run (R2-10): each is proven when its family's check is written in Phase 3, not before.
- **Fences:** `FENCE_TRIAGE.md` (+ `.json`) — 3,411 fence lines in 2,495 blocks; 1,092 blocks cite a gotcha and take
  its family, 1,403 are keyword-classed (567 of them `R4`, plain rationale). All `open`.
- **Reproduce:** `docs/plans/comment-purge-phase1/` — `run.sh` regenerates every number and both triage files
  from a checkout + the local DB; the fence keys Phase 4 matches against are computed by `fences.py`.
- **Baseline (the 1% denominator):** 36,082 prose comment lines at `899fe0a5` — App 6,703 · Admin 10,721 ·
  functions 4,252 · tests 5,484 · drivers 8,226 · scripts 648 · hooks 48 — plus 176 tool-required lines (shebangs,
  suppressions, `clock:` / `db-any-ok:` / `sleep-ok:` markers). String-aware scanner, generated types excluded;
  the ≈37,900 above was a line grep.
- **B6 by SQL** (local DB, `BEGIN READ ONLY`): seeds = triggers on the 35 tables the engine queries ∪ the 40 RPCs named
  in billing-path files; closed over `prosrc` word-matches. **156 functions, 77 of them commented** → B6 = 77.
  B1–B5 share the other **40** (117 − 77). B6 is two-thirds of the SQL work and is the batch with the 2026-12-25
  deadline; whether to split it (e.g. the engine-reachable core first) is open for the user. Commented B6 functions:
  add_unclaimed_student, app_now, apply_cancel_reconcile, apply_credit_to_invoice, apply_holiday_reconcile, apply_referral_reward, assert_class_retirable, assert_class_runs_on, assign_parent_package_reference, assign_session_coach, audit_log_tenant_of, audit_student_update, book_makeup, book_trial, cancel_lesson, cancel_package_reconcile, check_admin_role_present, claim_credit_note_email, claim_invoice_email, claim_invoice_paid, class_unmarked_lesson_dates, class_unmarked_lesson_pairs, confirm_invoice_paid, create_package_offer, deactivate_admin, deactivate_class, delete_role, disable_coach, enforce_category_default_product, enforce_class_capacity, enforce_enrolment_schedule, enforce_enrolment_tenant, enforce_holiday_admin_only, enforce_parent_package_lifecycle, enforce_skill_progress_tenant, enrolment_start_at, guard_attendance_date, guard_class_retirement, guard_package_draw_order, guard_parent_offboard_balance, guard_session_date, guard_tenant_columns, handle_attendance_update, holiday_reconcile, holiday_reconcile_on_activation, markable_floor, merge_students, package_candidates_for, package_draw_for, package_live_balances, package_renewal_candidates, package_usage, pin_student_tenant, platform_reassign_owner, profiles_admin_role_shape, reactivate_coach, reassign_package_child, reassign_student_tenant, record_carried_over_package, record_package_refund, remove_admin_role, restore_lesson, schedule_extra_lesson, set_audit_log_tenant, set_class_terms, settle_referral_reward, student_package_coverage, suggest_package_start, supersede_open_package_offer, suspend_tenant, sync_class_display_price, unbilled_sealed_lessons, unsuspend_tenant, void_credit_note, void_referral, void_referral_reward, write_off_parent_balance.

### Phase 2 — Tooling foundation (one session)

1. **ESLint and deno lint.** ESLint flat config in both apps; `deno lint` plugin config for supabase/functions; root ESLint for drivers + scripts `.mjs`.
   ⚠ RISK 6 MITIGATION (step + assertion + prohibitions).
   - In the SAME commit, set `eslint: { ignoreDuringBuilds: true }` in `SwimSyncAdmin/next.config.ts`. Next 15.5 lints inside `next build`, so a `no-comments` error would fail the Vercel admin build.
   - Assertion: `cd SwimSyncAdmin && npm run build` exits 0 locally before the push.
   - Assertion: `cd SwimSyncApp && npx expo export -p web` exits 0 locally before the push.
   - The config enables ONLY `swimsync/no-comments`. The plugins named by the existing 24 `eslint-disable` directives (in 22 files: react-hooks, import, @typescript-eslint) are registered with every rule `off`, so the directives resolve. Otherwise the directives are deleted in Phase 4 with the comment proof.
   - Do NOT enable any `recommended` config.
   - Do NOT enable `react-hooks/exhaustive-deps`. Its 14 disabled sites are deliberate fetch-once effects; "fixing" them changes runtime.
   - Do NOT run `eslint --fix` with any rule other than `swimsync/no-comments`.
   - ⚠ R2 fix (lockfile, pass/fail): `npm ls --omit=dev --all` output is byte-identical before and after in both apps — ESLint must add dev dependencies only.
   - This commit touches `package-lock.json`, which is billing path under S1: it lands before 2026-12-25.
2. **`swimsync/no-comments` and the marker registry.** Custom rule `swimsync/no-comments`: allows only the exception format and the registry below. Its **fixer is the deletion tool** for TS/JS/MJS: AST-aware, removes `{/* */}` JSX containers whole, never touches strings or templates.
   ⚠ RISK 5 MITIGATION (structural).
   - Create `scripts/comment-markers.txt`: one row per existing marker grammar → owning check. Rows:
     `// clock: pinnable`, `// clock: own-literal`, `clock-real:`, `-- clock: stamp`, `-- clock-free:`, `sg-date-ok:`, `utc-date-ok:`, `# grep-q-ok:`, `sept-ok:`, `-- date-literal-ok:`, `date-label-ok:`, `sleep-ok:`, `-- roundtrip-exempt:`, `g6-exempt: fromJson`, **`db-any-ok:`** (R2: 10 uses, missing from the first list), `@ts-expect-error`, `@ts-ignore`, `@ts-nocheck`, `/// <reference`, `deno-lint-ignore`, `eslint-disable*`, `# shellcheck`, `#!`, generated-file headers.
   - `no-comments`, the ratchet and the SQL/shell strippers all READ this file. They are not three hand-copied lists.
   - Prohibition: do NOT change a marker grammar to fit the new exception format. The existing checks match exact regexes (e.g. `check-driver-clock.sh:65` `^// clock: (pinnable|own-literal)$`). A grammar change is a check change: update the check, re-run its self-test, and prove it red, in its own commit.
   - ⚠ R2 fix (assertion): per-grammar marker counts from `comment-markers.txt` are EQUAL at base and head on every `comments(…)` commit. ("Invariants exit 0" is not enough: `-- roundtrip-exempt:` is checked only with a DB, and G6 does not notice a removed `db-any-ok:`.)
3. **Ratchet.**
   ⚠ RISK 12 MITIGATION (structural).
   - No baseline JSON. Like G6's `$G6_BASE`, the ratchet compares each changed file's PROSE-comment count at HEAD against the merge-base (CI: the push's `before`). It fails only if a changed file's count rose, or a new file has any.
   - Marker and registry lines are counted separately: their total may not rise.
   - The ratchet uses the same lexers as the proofs, and self-tests on every run.
   - Same ratchet for SQL in NEW migrations and for shell. `supabase/rollback/` is outside the ratchet and is never purged (R2-12).
4. **Exception format.**
   ⚠ RISK 10 MITIGATION (structural + prohibition).
   - Format: `// comment-ok: <reason> — until YYYY-MM-DD — approved <user's git handle>`.
   - An expired exception FAILS only when its file is in the push's diff. Untouched files only print a summary line. A date alone can never turn main red or block `/deploy`.
   - No expiry may fall between 2026-12-25 and 2027-01-15.
   - The approver must be on the allowlist (the user's handle only).
   - Do NOT write the approver field without the user's explicit yes in the conversation, per exception.
5. **Comment proofs.** `comments` mode of `check-runtime-identical.sh` (with the R2-6 `ReactJSX` change and the widened path filter), the Tailwind CSS assertion, the shell `declare -f` proof, `scripts/lib/sql-strip.mjs` and the independent SQL line-diff check, as described in the proof section. Each is proven red on its canaries before it is wired. Convert the four `--help` scripts to `usage()` heredocs here.
6. **Hook test in CI.**
   ⚠ RISK 9 + R2-11 MITIGATION (step).
   - Add `.claude/hooks/test-require-deploy-skill.sh` to CI's `repo-invariants` job, so `check-repo-invariants.sh` and `/deploy` run it.
   - ⚠ R2-11: first change the test to run against a scratch clone's git dir. Today it runs `mark HEAD` on the real repo (`test-require-deploy-skill.sh:44`); a killed invariants run would leave a valid 2-hour unlock, because the EXIT trap does not fire on a kill. Assertion: after the test, the real repo's mark file is byte-identical to before.
   - Prove it red by breaking the hook in a scratch copy.
   - Prohibition: no edit to any `.claude/hooks/*.sh` or `scripts/prod-query-ro.sh` before this step is on main; after it, any such edit is a guardrail change needing the hook test green and the user's review.
7. **SECURITY DEFINER search_path invariant.**
   ⚠ RISK 1 MITIGATION (structural, in advance of Phase 5).
   - Add a pgTAP invariant: `is_empty` over public `prosecdef` functions whose `proconfig` lacks `search_path` (0 of 192 on 2026-12-13).
   - Prove it red inside `BEGIN; ALTER FUNCTION <one> RESET search_path; … ROLLBACK;`.
8. **Billing freeze check (S1, R2-1).** `scripts/check-billing-freeze.sh` + `scripts/billing-freeze.txt` (start 2026-12-28), into `repo-invariants`, proven red.
9. Wire all into CI **and** into `check-repo-invariants.sh` (pre-push, R2-7); run `npm run typecheck` + `npm test` in both apps.

**Phase 2 results (2026-12-13; `39155667`…).** Steps 2.1–2.9 built, each proven red before it was wired.
- **Deviation, 2.1 (packages):** the plan's set, by the user's choice — but SwimSyncApp's lint lives in
  `tools/eslint/` (own `package.json`, config for App + drivers + scripts + itself), not in the App: installing into
  the App bumped `js-yaml`/`es-object-atoms`/`is-core-module` that its prod deps share (R2 lockfile rule). A
  repo-root `package.json` was rejected: Deno 2 reads it, and the billing engine's resolution must not move.
  SwimSyncAdmin has its own install (prod tree byte-identical). Both configs load `tools/eslint/plugin.mjs`.
- **Deletion tool (2.2) dry run:** all of SwimSyncAdmin, 8,494 comments → 0, proven comment-only (642 files, tests
  included) and Tailwind-identical but for the 10 predicted selectors. Units: the ratchet and rule count COMMENTS
  (a `/* */` block is one; a bare `//` separator counts) — Phase 1's 36,082 counted LINES.
- **Proofs (2.5):** `check-runtime-identical.sh --comments`. SQL: 102 pgTAP files stripped → suite still 103/2312.
  Shell: all 37 scripts stripped → canon-identical (the proof caught two lexer bugs first). Comments inside a
  pgTAP query literal (`is_empty($$ … -- x … $$)`) are DATA to the lexer and are never stripped (R2-3) — Phase 4
  decides those by hand (2 in `app_clock.test.sql` today).
- **Ratchet (2.3) interpretation:** "markers may not rise" applies to OPT-OUT markers (`clock-real`, `sg-date-ok`,
  `sleep-ok` …). Markers a check REQUIRES (`#!`, `// clock: pinnable` / `own-literal` on every driver) and new
  migrations' G2 markers (Phase 5 step 5 adds them) are not counted — otherwise no new driver or Phase 5 batch could
  land. `comment-ok` exceptions are validated, not counted.
- **Help (2.5):** the four header-`--help` scripts print a `usage()` heredoc, byte-identical, except
  `clock-unpin.sh`'s one line reworded so driver-clock R3 stops reading help text as an `ALTER DATABASE`.

### Phase 5 — SQL function bodies (6 batches; runs straight after Phase 2)
Per batch, on a `db/…` branch in the root checkout:
- one migration re-creating the functions verbatim minus comments;
- body comparator → `supabase test db` → `scripts/gen-db-types.sh` (expect no diff) → land through `/deploy`.

One schema change in flight at a time.
Batch order: B1–B5 non-billing; **B6 = the billing closure from Phase 1c**, landing under S1.
**B6 is SPLIT (user, 2026-12-13): B6a** = what a billing run can reach (triggers on the engine's tables + what Generate
and the engine call, closed over `prosrc`) first, **B6b** = the rest (admin-page RPCs such as `book_trial`,
`suspend_tenant`, `merge_students`). Each needs its own green scheduled nightly before 2026-12-28 (S1).

**Phase 5 results (2026-12-13).** Tooling: `docs/plans/comment-purge-phase5/` — `snapshot.sh` (step 1; commented
functions only, or an oid list for the after-snapshot), `build.mjs` (step 4–6: UP + DOWN from the snapshot, raw clocks
marked only from an explicit `stamps-<batch>.txt`), `compare.mjs` (step 7). `track_functions` needs `supabase_admin`.
- **B1** = the 8 claim/roster functions — `20261213000100`, `0f54e549`, on prod; md5 + `proacl` == local after.
- **B2–B5 landed as ONE batch** (user, 2026-12-13) — the other 32 non-B6 functions (coach pay + shadows, student /
  parent edits, tenant / admin, the rest) in `20261213000200`. 11 raw clocks marked: 9 STAMP, `handle_new_user`'s two
  invitation lines `clock-real:` (WAVE7 Appendix A, line 327). `set_parent_tenant_active` has 0 pgTAP calls — its
  diff (5 comment lines, one marker) was shown to the user.
- **B6a / B6b split, by SQL:** seeds = triggers on the tables `generate-invoices`, `_shared` and the Generate route
  read ∪ the RPCs they call (`app_now`, `claim_invoice_email`, `has_admin_area`, `package_live_balances`), closed over
  `prosrc` **with comments removed** — matching names inside comments put 68 of the 77 in B6a. **B6a = 46**, **B6b =
  31** (the rest of B6). **`app_now` is excluded for good:** re-creating it trips `check-driver-clock.sh` R1 (only the
  `*_api_clock_pin.sql` migration may name `clock_api_pin_enabled`); its three trailing comments stay. B6a in
  `20261213000300` = 45 functions: 20 raw clocks marked (`handle_attendance_update`, `disable_coach`,
  `suspend_tenant` STAMP; `claim_invoice_email` `clock-real:`); Deno 374 ×2 before and after.
- **B6b** = the other 31 in `20261213000400`: 22 raw clocks marked, all STAMP but `claim_credit_note_email`
  (`clock-real:`); `confirm_invoice_paid.paid_at` re-checked STAMP (no DB reader decides on it; Admin only shows it).
  Every function called by pgTAP; Deno 374 ×2. **Phase 5 is complete except `app_now`** (kept, above).

⚠ R2-4 DEADLINE (user, 2026-12-13): **B6 is on prod by 2026-12-25 SGT**, so a scheduled nightly can pass on it
before the freeze. If B6 is not on prod by then, it is deferred until after the December run is complete — no
last-minute push. B1–B5 are not billing path and may land at any time.

⚠ RISK 1 MITIGATION (step — the source of truth is the DB, proven equal to prod).
1. **Snapshot.** Write `snapshot-<batch>.json` from the local DB, per function oid (never per name — `session_pay_amount` is overloaded):
   - `pg_get_functiondef`, `prosrc`;
   - `prosecdef`, `proconfig`, `provolatile`, `proisstrict`, `proleakproof`, `proparallel`, `procost`, `prorows`, `prorettype`, `pg_get_function_identity_arguments`, `pg_get_function_arguments`;
   - `proacl`, `proowner`, `obj_description`, and the dependent `pg_trigger` rows.
2. **Assertion: local == prod.** `md5(pg_get_functiondef(oid))` for every function in the batch is equal locally and on prod. ⚠ R2-4 fix: also record **prod `proacl` per function** here; step 8 compares against it. Prod is read with the bare `scripts/prod-query-ro.sh` command, with no cd, `&&` or `||` around it. Any mismatch: STOP and report. Possible causes: a sibling's migration in the shared DB, a simulate-date leftover, or drift.
3. **Assertion: migration sets match.** `supabase migration list --remote` (read the `Target:` line) and the local applied set both equal the migration files on main.
4. **Generate the migration FROM THE SNAPSHOT** with `scripts/lib/sql-strip.mjs`. Prohibitions:
   - do NOT copy any body from a migration file (§7.40);
   - do NOT use `DROP FUNCTION`, `ALTER … OWNER`, or touch `COMMENT ON` (85 functions carry one; `enrolment_start_date.test.sql:231-233` asserts two);
   - do NOT strip inside a nested dollar-quoted literal (R2-3).
   `CREATE OR REPLACE` keeps ACL, owner, comment and triggers.
5. **G2 markers.** The stripper KEEPS `-- clock: stamp` / `-- clock-real:` markers. Every raw-clock line of a re-created function gets one, classified from WAVE7_DB_CLOCK_PLAN Appendix A: 34 of the 117 have raw clock reads in code, and only 8 carry markers today. Prohibitions: do NOT add to `check-migration-clock.sh`'s EXEMPT list, and do NOT raise CUTOFF.
6. **Write the DOWN file.** `supabase/rollback/<ts>_<name>_DOWN.sql` holds the old bodies verbatim from the snapshot. This is the rollback.
   ⚠ R2-15 (no reset needed): rehearse without `db reset` — apply UP, apply DOWN, assert every function's
   `md5(pg_get_functiondef)` equals the snapshot, apply UP again. Multi-statement files via `docker exec … psql`.
7. **Apply and compare.** Apply locally (no `db reset` while a sibling runs), re-snapshot, and assert:
   - every attribute in step 1 is identical except `prosrc`;
   - `prosrc` is token-equal after the strip;
   - ⚠ R2-3: the independent line-diff check passes (deletions only, each from `--` to end of line); every flagged line had the user's yes;
   - ⚠ R2-3: with `track_functions = all`, every function in the batch has `calls > 0` after `supabase test db`; zero-call functions have their diff shown to the user;
   - the frozen clock census in `app_clock.test.sql` is unchanged (44 functions / 77 reads; delta from comment removal measured 0 on 2026-12-13);
   - `supabase test db` pass count is the same as before;
   - `check-migration-clock.sh` exits 0;
   - `gen-db-types.sh` produces no diff, and `check-db-types.sh` exits 0;
   - the Phase 2.7 search_path invariant, `function_grants.test.sql` and `table_grants.test.sql` are green.
8. **After `/deploy`.** Prod `md5(pg_get_functiondef)` for the batch equals local, and prod `proacl` per function is unchanged from step 2 (a remote grant read; DEPLOYMENT §11.7).

### Phase 3 — Enforcement batches (the bulk; ~10 checks per batch)
Order: billing and dates → grants/RLS → deploy/CLI → apps → drivers/tests.

**Phase 3 decisions (user, 2026-12-13) — the class-summary review is DONE; these bind the build.**
The 19-row sample red-proof pass was skipped on purpose: every Phase 3 check is proven red as it is written (below).

| # | Decision | What it means for the build |
|---|---|---|
| D1 | **Billing families F08 + F10 (51 rows) NOW, before the freeze** (option B) | First batches. Every billing-path push lands by **2026-12-25 SGT** on `purge/phase3-billing`, after its own N1, with a green scheduled nightly over it before 2026-12-28 (S1). If a batch cannot make 12-25, it waits until the December run is complete — no last-minute push, no override. Billing rows not landed by then move to January unchanged. |
| D2 | **F11's 22 rung-5 rows: split across maps, drop the duplicates** (A) | Spread over `features/testing.md`, `features/drivers.md`, `features/pgtap.md` (≤10 each). Rows that only restate "prove a test red first" (e.g. §7.110, §7.299 — CLAUDE.md already holds the rule) are retired, not mapped; list each retired § in GOTCHA_TRIAGE with "restates §7.25". |
| D3 | **§7.208 (`invoices.kind`) and §7.144 (`is_month_settled()`) → BACKLOG, not Phase 3** (A) | File both as BACKLOG items (Billing). Phase 3 writes only a pgTAP/Deno test pinning TODAY's behaviour for each, proven red, so the prose retires. No billing schema redesign inside the purge. |
| D4 | **Yes to §7.133, §7.365, §7.279** (A) | §7.133 shared Admin reload-guard hook + `swimsync/no-unguarded-reload` (apps batch, `purge/phase3-runtime`); §7.365 `pressByText` throws on a miss (`{optional:true}` opts out) and §7.279 `launch()` stops auto-accepting dialogs (`expectDialog`) — drivers batch. All three are runtime: N1 before main. |
| D5 | **§7.44: `scripts/db-reset.sh` wrapper + a hook refusing a bare `supabase db reset`, for Claude only** (A) | Wrapper = reset → `docker restart` kong → auth probe. The hook blocks Claude's bare command; the user's `!` commands are never gated. Update CLAUDE.md's commands table and `run-all-drivers.sh` to call the wrapper. Prove: hook refuses the bare form, allows the wrapper. |

Also open from the review: BACKLOG *An invoice email shows the child's CURRENT name* (§7.155, filed 2026-12-13) — billing
path, after the December run; not part of Phase 3.
Per check: write it → **revert to / reintroduce the real past mistake and watch it fail** → fix
→ green. Rung 5 rows go to `features/<feature>.md`.

⚠ RISK 13 MITIGATION (prohibitions).
- App or engine mistake reintroductions happen on a throwaway branch in a worktree, and are never committed.
- DB-level reintroductions happen only inside `BEGIN … ROLLBACK`.
- The proof is recorded in GOTCHA_TRIAGE as command plus red output.
- Assertion: `git log -p origin/main..HEAD` of the batch contains no reintroduced mistake.

⚠ RISK 5 MITIGATION (step — twins before any twin comment is deleted).
- Create `scripts/twins.txt`: every twin set with its declared differences. Today these are the 14 `TWIN FILE` headers, attendanceSave's 5 pairs, attendanceCompleteness ×3 (incl. supabase/functions) and lessonDates. ⚠ R2 fix: enumerate **all 22 source-reading test files**, not four families — `skillProgress.drift.test.ts:60` and `studentStatus.drift.test.ts:55` also carry `> 500` floors.
- Add one check that compares each set comment-insensitively, using the Phase 2 lexers.
- Replace `sgDisplay.drift.test.ts:330-344`'s "drop line index 2" rule (both apps' copies) with that comparison.
- Re-assert every length floor against comment-stripped text.
- Prove each red on a one-character divergence.
- Prohibition: no TWIN header comment is deleted before its pair is in `twins.txt` and the check is green.

⚠ RISK 3 + R2-5 MITIGATION (step + assertion + prohibition — no deadlock).
- Every Phase 3 commit is classified by `check-runtime-identical.sh` (widened path filter, R2-3), not by eye. Exit 0 means `ci(…)`/`test(…)`; anything else is a runtime commit.
- **A check travels on the same branch as the fix it depends on** (R2-5). Assertion: `check-repo-invariants.sh` exits 0 on `origin/main` + that one commit alone — a check that would turn main red cannot land ahead of its fix and block every `/deploy`.
- Runtime commits collect on TWO branches (R2-5): `purge/phase3-billing` (anything matching the S1 regex) and `purge/phase3-runtime` (everything else). Neither goes to main until N1 is green on it. The billing branch also obeys S1: if it is not green and on main by 2026-12-25, it waits for the December run.
- Assertion at merge: N1's `gh run view <id> --json headSha` equals the sha pushed, and the push is fast-forward only, so what N1 tested is what lands.
- Before asking for N1, Claude runs the Deno suite **twice** if anything under `supabase/functions/` changed, and asks the user to confirm `run-all-drivers.sh --only <driver>` for every driver covering a changed area (each resets the local DB, R2-15). N1 should confirm, not discover.
- Prohibition: do NOT add an override to the unmarked-attendance block or the completed-month guard while "architecting" a gotcha away.

⚠ RISK 13 + R2-8 MITIGATION (step + assertion + prohibition — free-tier prod, assume no point-in-time recovery, `INVOICE_RUNBOOK.md:22`).
- Any Phase 3 schema change is a `db/…` branch in the root checkout, applied, then `supabase test db`.
- ⚠ R2-8 assertion: before a new constraint or trigger is written, a bare `scripts/prod-query-ro.sh` count of existing prod rows that would violate it is **0**. Non-zero: stop and ask the user.
- ⚠ R2-8 prohibition: no `UPDATE` or `DELETE` of existing prod rows without the user's yes and a data dump of that table first.
- ⚠ R2-12: a Phase 3 migration that re-creates a commented function runs Phase 5 step 7's comparison on that function.
- Types are regenerated in the same commit if the public schema changed, then `scripts/check-db-types.sh`.
- It lands on main before the next schema change starts.

**Phase 3 results — D1 billing, in progress (§8.187, 2026-12-13).** F08+F10: 47 live → 11. Status per row, with the
command and red output, in `GOTCHA_TRIAGE.json` (new statuses `feature-map`, `backlog`).
- *Proof method (reusable):* engine — copy the mistake into a detached scratch worktree (`git worktree add --detach`)
  and run one `deno test` file from it with `supabase status -o env` exported (the tests import `core.ts`, not the
  served function); SQL — prepend the sabotage DDL (`CREATE OR REPLACE` / `DROP …`) to the test file's own
  transaction and run it with `supabase test db <path>`, reading `Result:` and the failed test's name (raw `psql`
  is vacuous after a driver reset: no pgTAP, so 0 `not ok` — §7.393); apps — edit, run one jest/vitest file, `git checkout`
  the file. Read every proof's leak afterwards (§7.418).
- *Landed on `main`:* 23 rows proven already enforced, 7 closed by new checks (incl. migration `20261213000500`),
  3 → `features/billing.md`, §7.208 → BACKLOG.
- *On `purge/phase3-billing` (runtime):* §7.324 (+ bug ledger #1) and §7.257. N1 `49116825691` GREEN on `293fcce8`.
  **N1 exception (user, 2026-12-13):** rebased onto `main` `1431eb7d` WITHOUT a fresh N1 — `main`'s 26 commits since
  the fork touched only tests, docs, CI checks, hooks and scripts, so the apps and engine N1 ran are identical. Instead:
  pgTAP, Deno ×2, vitest, jest and both typechecks green on the rebased tip. The scheduled nightly before 12-28 is the
  backstop. A rebase that brings in app or engine code still needs a fresh N1.
- *Non-runtime rows, done on `purge/phase3-nonruntime`:* §7.14 and §7.325 proven already enforced; §7.22, §7.97,
  §7.152, §7.166, §7.259, §7.293 closed by new tests (each proven red); §7.103 → `features/drivers.md` (D2). The
  proposed ESLint rules were replaced by tests: `Number(` has 209 call sites, so a blanket ban would be noise, and each
  rule's past mistake is pinned directly. *Deferred past December:* §7.415, §7.155 (BACKLOG).
- *Dates family (F01/F02), 2026-12-13:* §7.95, §7.227 (G3-apps rules), §7.195 (G2 `::date` rule), §7.313 (jest
  clock-pin scan), §7.310 (`check-sg-tz-assert.sh`) closed; §7.357 proven already enforced. §7.313 and §7.310 each
  found a live instance (an unpinned jest test; the S1 freeze check's unasserted SGT date). §7.315 (both runners pin
  `TZ=UTC`) is on `purge/phase3-runtime` — `jest.config.js` classifies as runtime, so it waits for N1. Then §7.356
  and §7.396 proven already enforced; §7.122, §7.175 → feature maps; §7.395 closed on `purge/phase3-bench` (its
  `compare.py` sits under `supabase/functions/`, so it is runtime and billing-path: N1, and `main` by 2026-12-25).
  Dates family done.
- *Grants/RLS (F03+F04), F05, deploy/CLI (F15–F17), 2026-12-13:* all settled — 303 live → 187. New maps
  `features/rls.md`, `triggers.md`, `deploy.md`, `local-stack.md`, `worktrees.md`, `shell.md`. New status
  **`skill-step`** (user, 2026-12-13): the rule is a measuring step inside a skill, not a proven check — §7.119 only
  (`/update-docs` doc budget; the CI ratchet stays declined). Phase 6 gives it a rule-table row, not a check.
- *Apps batch — F06 + F07, 2026-12-14 (§8.190):* both families settled, 187 live → 144. `purge/phase3-billing`
  landed (above). F06 15/15, F07 28/28 on `main` except §7.11/§7.24 (admin typecheck clears the Next stubs:
  `package.json` is runtime, so `5cc92aed` sits on `purge/phase3-runtime` with §7.315). The proposed ESLint rules
  became source scans or tests again (precedent above); `function_bodies_resolve.test.sql` covers the
  dropped-object rows (§7.21 §7.145 §7.211 §7.335). Retired with the user's yes: §7.3, §7.40/§7.83/§7.115
  (restate CLAUDE.md or the code), §7.50/§7.256 (superseded by §8.52's admin-delete refusal). Obsolete: §7.37,
  §7.114 (PostgREST 14.5 answers `in.()` with 200 `[]`, prod confirmed). New map `features/migrations.md`. Found:
  `add_unclaimed_student` has no NULL-safe duplicate probe → BACKLOG.
- *F09 single source / twin drift, 2026-12-14:* 10/10 settled, 144 live → 134, all test-only (no N1, no engine
  deploy). Proven already enforced by existing tests: §7.18 (engine AND admin gate), §7.36, §7.165 (test + the
  `one_live_package_per_reward` EXCLUDE), §7.298, §7.319. Closed by new checks, each proven red: §7.266 (a typed
  `Record<EarlyReturnStatus, …>` table in `email.test.ts` — a new status without a retry decision is a compile
  error), §7.380 (`weekdayOrder.drift.test.ts`: one order, not one list), §7.250 (`libImports.drift.test.ts`), §7.5
  (`billableStatuses.drift.test.ts` + `billable_statuses.test.sql`: 11 copies across three projects and the DB).
  **Found:** `class_shadow_coaches.test.sql` CASE 13 — the §7.144 case — was a FALSE GREEN: Coach N had a paid
  payout row, so a per-coach seal refused N too; fixed with a payout-less Coach P, a precondition and `throws_like`.
- *F14 RN-web / Expo screens & routing, 2026-12-14:* 29/29 settled, 134 live → 105, all test-only (no N1). Proven
  already enforced by existing tests: §7.65, §7.146, §7.390. Closed by new checks, each proven red — most against the
  real past file (`git show <fix>^:…`): `SwimSyncApp/lib/rnWebScreens.drift.test.ts` (§7.9, §7.19, §7.64, §7.80,
  §7.254, §7.274, §7.366, §7.367, §7.383), `useScheduleSections.test.ts` (§7.96), `RequiresTenant.test.tsx` (§7.91,
  the gate's first render test), `useSubstitutes.test.ts` (§7.133), `classColours.test.ts` frozen keys (§7.364 — the
  old count-only test stayed green on a rename), `tailwind.drift.test.ts` (§7.191, §7.181, both apps),
  `adminMarkup.drift.test.ts` (§7.291, §7.399, §7.249), `setStateUpdaters.drift.test.ts` (§7.331, both apps).
  → `features/drivers.md`: §7.10, §7.98, §7.74, §7.237 (driver half). **Found:** §7.141 looks obsolete —
  `verify-coach-marking` marks through an attendance deep link (nightly `49139038156`, 31/31), fixed by §7.254;
  coach-classes + schedule `LocationChips` lack §7.9's classes but sit inside a vertical ScrollView (inert; exempted
  by name, BACKLOG). Retired with the user's yes: §7.99 (a disproven fear), §7.141 (obsolete), §7.252 (stub of §7.58).
  D4's shared reload-guard hook → BACKLOG (one generation counter today; the new test pins the risk).
- *F12 UI driver waits & locators, 2026-12-14:* 27/27 settled, 105 live → 78. Driver-code changes on
  `purge/phase3-drivers`, landing after ONE N1 (user, 2026-12-14: one nightly covers F12 + F13's runner changes; the
  owed `main` nightly is the scheduled `49245486080`). New `check-driver-locators.sh` (CI): 9 rules over a RATCHET
  (`driver-locator-baseline.tsv`, `--write` refuses to raise a count; marker `locator-ok:` registered). The user chose
  fix-the-risky-26 + ratchet-the-rest; the ratcheted ~414 → BACKLOG. `lib.mjs`: `fieldSelect`/`pickOption`,
  `expectDialog` (§7.279), persona-safe `loginExpo` (§7.107), a sign-in budget (§7.282); `selftest-lib.mjs` runs before
  every batch. `run-all-drivers.sh`: warm /login (§7.108), refuse on battery (§7.370). Hook rule §7.261. Rung 1:
  §7.178 reads `adminNav.ts`. → `features/drivers.md` #8–#10, new `features/driver-text.md`. §7.71 assert → BACKLOG.
- *F13 UI driver fixtures, 2026-12-14:* 15/15 settled, 78 live → 63. Static checks (`check-teardowns.sh` lone teardown,
  `check-fixture-ids.sh` pgTAP-shared ids over a 15-row ratchet, `check-driver-dates.sh` typed month names and computed
  months) and a second load per fixture in `check-fixture-roundtrip.sh`; `run-all-drivers.sh` refuses a local run
  across SGT midnight (on `purge/phase3-drivers`, rides the same N1). Re-proven: §7.62, §7.63, §7.304, §7.33 (scratch
  worktree; its leaked tenant deleted, §7.418). New map `features/driver-fixtures.md`. → BACKLOG: 15 shared ids, 6
  fixtures that refuse a re-load.
- *F11 tests and guards, 2026-12-14:* 55/55 settled (60 live → 5), on `purge/f11`, stacked on `purge/phase3-drivers`
  (all test/CI/docs: no N1). Batch 1: 20 rows → maps (new `features/pgtap.md`, `features/testing.md`), §7.110 and
  §7.299 retired as restating §7.25 (D2). Batch 2: `check-pgtap-traps.sh` (8 rules, ratchet) + `recurring_gotchas` #14
  (§7.258); found and fixed three message-blind probes that caught 42501 on their own temp table. Batch 3:
  `check-test-traps.sh` (9 rules over every test file — ESLint runs nowhere in CI) + `sgDisplay`/`tierBoundaries`
  coverage tests; found `app/(admin)/roles` unfenced and `SwimSyncApp/store`, `/constants` unscanned, and a §7.312-shaped
  assertion in `useMarking.test.ts`. Batch 4: `check-script-traps.sh` (incl. range rules §7.25 red-proof and §7.276),
  `check-driver-routes.sh` + `driver-routes.tsv`, `scripts/mutate.sh`, a checkout-rev hook rule. Every row proven red
  (`GOTCHA_TRIAGE.json`). Ratchets frozen, not fixed: 281 message-blind throws_ok, 20 unscoped counts, 18 post-throws
  state checks, 49 zero-check driver exits, 10 gate-helper names, 7 spy clears, 6 `.parent` walks, 7 guards without a
  floor, 4 unread cleanup writes.
  **Still live in F11 (5):** §7.118 §7.263 §7.322 §7.358 §7.365 — driver code, a NEW branch with its own N1.
- *Phase 3 COMPLETE, 2026-12-14 (§8.194):* the last 8 rows settled on `purge/billing-fixes` (one N1 for all, user's
  choice): §7.415 and §7.155 FIXED in the engine (user chose fix over BACKLOG), each with a Deno test proven red;
  §7.365 §7.322 §7.358 §7.263 §7.118 closed by `lib.mjs` architecture and checks (TESTING §5); §7.222 obsolete
  (`a9cc4400`'s drawer). **0 live** — 315 enforced, 20 obsolete, 78 mapped, 1 skill-step, 1 backlog. Same branch: the
  fixture-id and reload BACKLOG items and the click-then-sleep extension (129 sites). Next: Phase 4.

### Phase 4 — Comment deletion: TS / JS / shell / SQL files (no manual nightly)
Folder by folder: SwimSyncApp → SwimSyncAdmin → drivers/scripts → supabase/functions → **supabase/tests last** (R2:
15% of all comment lines, weakest proof). Each folder:
1. Delete with the `no-comments` fixer (TS/JS) or `scripts/lib/sql-strip.mjs` / the shell stripper (SQL/shell — R2 fix: ~5,600 SQL and ~1,200 shell lines are too many by hand; the lexer is the tool, with the independent line-diff check).
2. Run the `comments` proof + Tailwind CSS assertion (app folders) + marker-count assertion → typecheck + unit tests (pass count unchanged) → `check-repo-invariants.sh` **and** the checks outside it (R2 fix): `drivers/check-fixture-roundtrip.sh`, `scripts/check-db-types.sh` (with `check-db-overrides.sh`), `scripts/check-runtime-identical.sh`, `scripts/check-visual-only.sh`.
3. `/commit-review`, as a `comments(<folder>)` commit.

⚠ RISK 2 + R2-9 MITIGATION (structural).
- The fixer refuses to delete a comment whose file + text hash is a fence that is not `closed` in FENCE_TRIAGE, and any comment citing a gotcha `§7.N` whose row is not closed in GOTCHA_TRIAGE.
- Assertion: zero refusals left in the folder before its commit.

⚠ RISK 7 MITIGATION (prohibition).
- Do NOT delete source comments with `sed`, regex or an ad-hoc script. Only the AST fixer (TS/JS) or the proven lexers (SQL/shell), always followed by the proof.

⚠ RISK 5 MITIGATION (step + assertion).
- A twin set is purged in ONE commit across every folder that holds a copy (App + Admin + supabase/functions), not split by folder.
- Assertion: per-grammar marker counts equal at base and head (Phase 2.2).

⚠ RISK 9 MITIGATION (assertion).
- `.claude/hooks/*.sh` edits: the shell proof is identical, and `test-require-deploy-skill.sh` exits 0.

⚠ RISK 4 MITIGATION (prohibition).
- Do NOT run a standalone `functions deploy` for the comment-only engine change before the December run is complete (S1). The proof shows it is identical; it ships with the next behavioural engine deploy through `/deploy`. Comment-only commits under billing-path files still obey the S1 freeze from 2026-12-28.

**Phase 4 results — prerequisites (2026-12-15; branch `purge/phase4-fences`, NOT on main — the user's call).**
- **The gap found:** the fixer had no refusal and all 2,495 FENCE_TRIAGE blocks were `open`. Built instead of the
  hash list: `scripts/lib/fences.mjs` recomputes fences from source (regex now case-insensitive, `§7.N` cites), so
  an edited or new fence is open by default. Fixer offers no fix on an open block; `scripts/check-fence-guard.sh`
  (CI repo-invariants) fails any push that removes or edits one, for every language (moved text is kept).
- **Closing rules (the user):** a block citing only closed gotchas is closed by inheritance (D-F1). Uncited blocks
  close only by a row in `FENCE_RULINGS.tsv`: `restates` (class ruling on 5 samples, PLAIN blocks only — classes mix
  real rules, so LOUD blocks and small classes go per block), `enforced` (a named check proven red by a mutation),
  `mapped`. Commands: `node scripts/lib/fence-guard.mjs open|classes|rule|loud|close`.
- **SwimSyncApp: 134 open → 57.** Ruled restates 199 (null-empty, billing-guard, other); enforced 77, each row's
  note names its mutation. Sub-agents' "enforced" claims were wrong 7 times in 66 — **prove every claim; never
  record one unproven.** Runners: `comment-purge-phase4/{mut,pgmut,drvmut}.sh` (jest/vitest · pgTAP in a rolled-back
  transaction · `--only` driver with the bundle checked for a marker; drivers refuse on battery, §7.370).
- **The 57 still open:** `comment-purge-phase4/APP_TRIAGE.tsv` — 41 need a check, 14 proposed restates and 2 keep
  (both await the user). The 41 by group: G3 twin identity (designTokens tests, invoiceTag, lessonDates tests);
  G4 fixtures that cannot fail (two-week scheduleRows, a second coach's payout, multi_class message, profileHarness,
  PayNow 1260, three sgDisplay parser cases, SummaryCard net); G5 mocked-client lib helpers (markableFloor ×3,
  sessionMainCoach ×2, useCoachHasPayouts ×2); G6 hook error paths (11); G7 render checks (9). G1 (12 source rules,
  `lib/fenceRules.drift.test.ts`) and G2 (non-UTC CI legs) are done.
- **Decisions (the user, 2026-12-15):** both apps' full unit suites also run under `TEST_TZ=Pacific/Auckland` and
  `America/Los_Angeles` in CI (native builds are coming; each zone catches what the other misses); the coach app
  never touches money; `Alert.alert` only in `lib/confirm.ts` + `useCoachSettings.ts`; `packageCoverage`'s two
  copies are NOT twins (their "MIRROR" line is false — it goes with the purge).

**Phase 4 results — both apps (2026-12-16; `purge/phase4-fences`, landed on `main` via `/deploy`).**
- **Fences: SwimSyncApp 57 → 0, SwimSyncAdmin 576 → 0.** Admin: class rulings (318 restates), 203 enforced (each
  proven red by `comment-purge-phase4/admut.sh`, the vitest twin of `mut.sh`), 47 restates + 7 mapped by the user
  (`features/billing.md` #6 widened to both apps, `features/rls.md` #4). Triage record: `comment-purge-phase4/ADMIN_TRIAGE.tsv`.
- **Deleted:** SwimSyncApp 380 files, SwimSyncAdmin 611, the 32 two-app twin paths in one `comments(twins)` commit;
  each commit `check-runtime-identical.sh --comments` green; unit counts unchanged (1,001 / 1,650).
- **Fixer fix (`819dd88d`):** ESLint skips a fix that touches the previous one, so a block lost every other line and
  the rest became a new, unruled fence the refusal kept. Touching whole-line removals now merge into one fix.
- **Kept on purpose:** `SwimSyncApp/nativewind-env.d.ts`'s generated-file header (NativeWind's "do not edit").
- **Deferred to the `supabase/functions` commit (RISK 5, three copies byte-identical):** both apps'
  `lib/attendanceCompleteness.ts` and `lib/database.overrides.ts` still carry their comments.
- **A twin check that read a comment:** `statusTone`'s twin test matched a pointer comment line; it now requires the
  copies byte-identical (`a5e9c2d8`). Check the other twin tests before stripping a twin set.
- **New tests trip the trap checks:** sub-agents' tests broke `check-test-traps.sh` 15 times (spy cleared in
  `beforeEach`, `.parent` host walk, unscoped count, NULL `throws_ok`). Run `check-repo-invariants.sh` after a
  check-writing round, not only at push.
- **Next (as of 2026-12-16 morning):** drivers/scripts → `supabase/functions` (with the two deferred twin files) → `supabase/tests` last.

**Phase 4 results — drivers/scripts/hooks (2026-12-16; `ba5ad036` on `main` via `/deploy`, CI green).**
- **Fences 172 → 0** (drivers 160, scripts 7, hooks 5; none cited a gotcha). The user's rulings: 134 PLAIN by class,
  25 LOUD restates, 9 mapped, 4 enforced (two hook guards via `test-require-deploy-skill.sh`, `check-click-sleep.sh`,
  the off-weekday guard via `session_coach_roster.test.sql`). Record: `comment-purge-phase4/DRIVERS_TRIAGE.tsv`.
  Mapped homes written first: `features/drivers.md` 11–13, `shell.md` 6, `testing.md` 11, TESTING §5 (CUTOFF).
- **Deleted:** 213 files (80 JS by the fixer, 100 SQL + 33 shell by `sql-strip.mjs strip|strip-sh`); proof green,
  `--help` identical for the four `usage()` scripts, fixture round trip 49/49. `tools/eslint/*.mjs` left out (R2-13).
- **`strip` / `strip-sh` have no fence refusal** (only the ESLint fixer does): close every fence BEFORE running them.
  The push-time `fence-guard diff` still catches a miss.
- **Next:** `supabase/functions` (202 open fences, with the two deferred twin files; billing-path, so by 2026-12-25)
  → `supabase/tests` last.

**Phase 4 results — supabase/functions (2026-12-16; `0a2e0d16` on `main` via `/deploy`, CI green).**
- **Fences 202 → 0:** 97 enforced, 92 restates and 13 mapped (the user's rulings). Record:
  `comment-purge-phase4/FUNCTIONS_TRIAGE.tsv`. Mapped homes: `features/billing.md` 6–8, `features/testing.md` 12.
- **Runner:** `comment-purge-phase4/femut.mjs functions-mutations.mjs` (103 mutations, all red). It mutates a COPY of
  `supabase/functions`, requires each edit to apply exactly once, and runs the baseline first.
- **Tests that could not fail, repaired:** manual run before the run day (passed `force`), retired make-up home class
  (the CHECK refused the fixture's update and nobody read the error), sibling-tenant credit note (the newest note, so
  FIFO never reached it), run-log error text (500 `x`s hid the stack).
- **Bug ledger #3** found and fixed on the way (`create_invoice_with_items()`).
- **Deleted:** 95 files, including both apps' copies of `attendanceCompleteness.ts` and `database.overrides.ts`.
- **Next:** `supabase/tests` (last folder).

**Phase 4 results — supabase/tests (2026-12-16; `4c6b4b27` on `main` via `/deploy`).** The last folder.
- **Fences 170 → 0:** 124 enforced, 37 restates and 9 mapped (the user's rulings). Record:
  `comment-purge-phase4/TESTS_TRIAGE.tsv`. Mapped homes: `features/pgtap.md` 3, 7, 9 (new), `features/rls.md` 3.
- **Runner:** `comment-purge-phase4/pgtapmut.mjs tests-mutations.mjs` (129 mutations, all red before and after the
  deletion). It edits the LIVE function body inside a rolled-back transaction and requires each edit to apply.
- **Tests that could not fail, repaired:** a second Retire press (both stamps equal under the pinned clock), holiday
  case 11 (asserted after the cleanup), coach A's own classes (no colleague's class in the fixture).
- **Deleted:** 104 files; token streams identical, pgTAP 2,394 before and after (2,392 + 2 new assertions).
- **Next:** Phase 6.

### Phase 6 — Retire the gotcha system
⚠ RISK 8 MITIGATION (ordering + structural). Do the steps in this order.
1. **Change the skills that read or regrow it FIRST**, before any GOTCHAS deletion:
   - ✅ 2026-12-15 (`purge/locators`): `/update-docs` stops appending gotchas; a repeated mistake becomes a check (her `/correct`).
   - ✅ 2026-12-16 (`purge/phase6-skills`): `/session-start` stops reading GOTCHAS and reads the `features/` maps instead.
   - ✅ Same branch: also `worktree-close`, `worktree-start`, `commit-review`, `session-close`, `plan-review/SKILL.md` and `.claude/agents/plan-reviewer.md` ("Graduate to GOTCHAS §7" → "Promote to a check").
   - ⚠ R2 fix (assertion scoped so it can pass): `grep -rn --include='*.md' GOTCHAS .claude/skills .claude/agents CLAUDE.md 01_SESSION_WORKFLOW.md` prints nothing. The full `.claude` grep (three driver check scripts cite GOTCHAS too) runs after step 5.
2. ✅ 2026-12-16 (`scripts/check-feature-maps.sh`; `--show [<base>]` prints, no argument checks, CI's `repo-invariants`). **Make feature maps readable.** `features/INDEX.tsv` maps globs → map file. `/commit-review` prints the Gotchas section of every map whose globs match the commit's paths. Check: every map is indexed, and every glob matches ≥1 file.
3. ✅ 2026-12-16. Delete every GOTCHAS.md entry whose row is enforced or obsolete; move rung-5 rows to feature maps.
   - Every one of the 418 resolves to a tracked file, a map entry that cites it, or `obsolete`. The file was deleted and step 4's table written together, so no number was ever without a row.
   - Sub-rules no check covered went to maps (§7.37, §7.100, §7.177, §7.186, §7.188, §7.195, §7.210, §7.226, §7.228, §7.344, §7.368, §7.418). `drivers.md` and `testing.md` are down to 10; moved entries leave their number unused, because `FENCE_RULINGS.tsv` cites entries by number.
   - New checks, each proven red: `scripts/check-clock-getters.sh` (§7.7's time-of-day half, §7.12) and a hook rule refusing `git config user.*` (§7.416). §7.417 was already held by `verify-app-auth`.
4. ✅ 2026-12-16 — result below the list. **Replace `docs/GOTCHAS.md` with a frozen redirect table** `docs/GOTCHA_INDEX.md`: one line per §7.1–§7.418 → check path / feature map / `obsolete@<sha>`. This is not a gotcha system: no prose, no new rows. ~140 immutable migration files, ~19 check error messages and ~42 pgTAP descriptions cite §7.N and can only resolve through it. Then run a section-reference check ONCE, at the end of Phase 6, and record its output here. It is NOT added to CI (user, 2026-12-16): the table and the migrations are both frozen, so one pass proves they match. It asserts:
   - every gotcha `§7.N` cited anywhere resolves to a row;
   - ⚠ R2-14: `PRD §7.N` references (369 today, PRD's own section 7, max 24) are ignored by the resolver, and their count is equal before and after Phase 6;
   - the row count is exactly 418 (§7.416–§7.418 have no `GOTCHA_TRIAGE.json` row; settled in step 3);
   - any `§7.419+` anywhere fails.
   - **Result, 2026-12-16 (after step 5):** 418 rows, exactly 1–418, every target path exists. 416 of those numbers are cited, and each resolves. `PRD §7.N`: 316 before and after (this plan excluded). One real miss, fixed: `OVERDUE_INVOICES_PLAN.md` cited §7.106 with a stray digit. The only higher numbers left are this plan's own `§7.419` and the `§7.99999` probe in `scripts/lib/fences.mjs`.
5. ✅ 2026-12-16: every living doc, skill and check names the check or the map instead of `GOTCHAS.md`. A bare `§7.N` stays where it is, because the table resolves it. Closed plans are left as written (note in `docs/plans/README.md`). Rewrite gotcha `§7.x` pointers in agent docs, skills and check error messages to name the check instead. Never touch `PRD §7.N` (R2-14). Then run the full `.claude` GOTCHAS grep.
6. ✅ 2026-12-16: CLAUDE.md (rule table) and eight skills; the user approved the CLAUDE.md and `/deploy` changes. ARCHITECTURE, TESTING and DEPLOYMENT stay as they are (user, 2026-12-16): records and reasons, opened only when a task needs them. **`/no-prose` pass over the agent docs.**
   ⚠ RISK 11 MITIGATION (prohibition + assertion).
   - Do NOT delete a step from `/deploy`, `/worktree-*`, `/session-start`, INVOICE_RUNBOOK, or a CLAUDE.md "Rules that bite" line, unless the rule-table row names a check that now performs it.
   - A rule with no check stays, with `enforcement: none — vigilance` (e.g. the `--remote` `Target:` line, deploy order, `Alert.alert` on RN-web, zsh word-splitting).
   - The user reviews the `/deploy` and CLAUDE.md diffs before commit.

**After Phase 6 (2026-12-16, §8.203):** the lint rung this plan named is now real. `scripts/check-no-comments.sh` requires
zero prose comments over the whole tree, with `swimsync/no-comments` doing the JS/TS half, at commit, in `/deploy` and in
CI. The ratchet stays, for opt-out markers. The `deno lint` plugin of Phase 2.1 was not built: the same ESLint config
covers `supabase/functions`.

**Phase 6 CLOSED 2026-12-16.** Closing nightly: run `49731703311`, GREEN on `a54397a9`, after the final Phase 4 push and
containing engine v49 (`45524088`). It was a full sweep the user asked for, not the scheduled run that N2 and the
Definition of done name; it runs the same drivers. Still open: the checks before billing and the December run (S1).

## Nightlies — the minimum: 1 manual sweep

⚠ RISK 3 MITIGATION. The scheduled nightly already runs every day on main (cron `17 19 * * *`,
`.github/workflows/ui-drivers.yml:26` — ⚠ R2: it actually starts 1–20 h after the cron, so never plan on "tomorrow
morning"). It covers every comment-only batch for free. A manual sweep is needed only to prove runtime changes BEFORE
they reach main, because a push to main is the deploy.

**The HANDOVER §9 gate** ("read the next nightly before the next APP unit merges", `HANDOVER.md:460`):
- **Proven comment-only commits are EXEMPT** (user, 2026-12-13). Exempt means: the `comments`-mode proof, the Tailwind
  CSS assertion and the marker-count assertion all pass in `check-repo-invariants.sh` for that commit.
- Safeguard, mirroring the visual-only exception: **a red nightly freezes `comments(…)` landings** until it is
  triaged; a red attributed to one is reverted in the same session.
- Runtime commits (Phase 3) are NOT exempt; they go through N1.
- Write this exception into HANDOVER §9 at the first `/update-docs` after Phase 2 lands.

| Run | Triggered by | When | While it runs, work on |
|---|---|---|---|
| **Scheduled** (daily) | cron — nobody | every day, on main | ⚠ R2 fix (assertion, replaces "read it each morning"): before each push, the latest scheduled run is `success`; if it is red, stop pushes in that area |
| **N1** (manual) | **the user**: `gh workflow run ui-drivers.yml --ref <branch>` for `purge/phase3-runtime` and, separately, `purge/phase3-billing` | after the last Phase 3 runtime batch on that branch, BEFORE it merges to main | Phase 4 folders whose files Phase 3 did not touch |
| ~~N2~~ | replaced by the first scheduled run after the final Phase 4 push | — | Phase 6 (docs only) |

- Assertion: N1's `gh run view <id> --json headSha` equals the branch tip. Otherwise it tested the wrong code.
- If N1 is red: fix, then `--only` re-runs of the red drivers (user confirms each, R2-15). A second full sweep only if the user asks.
- A red scheduled run after Phase 4 blocks closing Phase 6.
- Claude **never dispatches or re-runs** a nightly. It asks the user (CLAUDE.md).

## Bug ledger

A real bug found while writing a Phase 3 check. **BLOCKER** if it touches December's amounts, billed lessons, seal
or recipients (S1).

| # | Found | What | Fix | Blocker? |
|---|---|---|---|---|
| 1 | §7.324 census, 2026-12-13 | `handle_attendance_update` raises **CN002** (a voided note's charge already billed or written off), but neither app's `lib/attendanceSaveError.ts` mapped it: the coach saw "Failed to save attendance. Please try again." on a batch that rolled back every change and can never succeed. Dormant on prod (0 credit notes). | `77ebacad` on `purge/phase3-billing` — both twins map CN002; `ATTENDANCE_GUARD_SQLSTATES` + `attendance_guard_sqlstates.test.sql` pin the set. | No |
| 2 | §7.206 migration, 2026-12-13 | `void_credit_note` subtracts from `credit_balance` before its friendly "would drive the credit balance negative" RAISE, so the new CHECK (`20261213000500`) fires first with a raw 23514. Only reachable when the balance invariant is already broken; the refusal is unchanged, only its wording. | Move the check before the UPDATE when the function is next touched. | No |
| 3 | fence 71 proof, 2026-12-16 | A failed `invoice_items` insert leaves the invoice row committed. That run stays open, but the NEXT run skips the parent as `already_exists`, has no failed write, and **seals the month over an invoice with no line items** (and any credit undrawn). Reproduced on the local engine; needs a write to fail mid-run. | `create_invoice_with_items()` (`20261216000100`) writes the invoice, its items and the credit draw in one transaction; the engine makes that one call. The credit step had the same hole (an estimated `credit_applied` never drawn). Prod on 2026-12-16: 41 invoices, 0 affected. Live 2026-12-16: migration, then engine v48 (DEPLOYMENT #140). | **Yes** by the definition above (it touches the seal) |

## Definition of done
- PROSE comment lines in editable in-scope files ≤ 1% of the Phase 1c baseline (≈37,900 at the recorded sha), measured by the ratchet script. Registered markers and tool directives (Phase 2.2) are counted separately: they may not rise, and every one maps to its owning check. Out-of-scope files (Decisions, R2-13) are excluded and named.
- Every live gotcha and every Phase 1b fence is either a check proven to fail on its past mistake, or a feature-map entry (≤10 per map).
- `docs/GOTCHAS.md` replaced by the frozen `docs/GOTCHA_INDEX.md`, and the one-time section-reference check passed, its output recorded.
- CI green. N1 green on each branch. The first scheduled nightly after the final push green.
- The December run is completed under S1, the S1 checks before billing were green, and `scripts/billing-freeze.txt` deleted by the user afterwards.

## Pre-commit gate (walk per commit; a box that cannot be ticked is a blocker)

**Highest value — never skip:**
- [ ] (RISK 1) Phase 5 batch: local == prod md5 and prod `proacl` recorded before; attribute snapshot identical except prosrc; prosrc token-equal; independent line-diff check passed; every function `calls > 0` or reviewed; prod md5 + `proacl` == recorded after; DOWN file written and rehearsed.
- [ ] (RISK 7, R2-6) `comments(…)` commit: the `comments`-mode proof (ReactJSX) exits 0 over tests and `.mjs` too; Tailwind CSS assertion passes; the shell `declare -f` proof is identical; shebang and `--help` unchanged — all run by `check-repo-invariants.sh` before the push (R2-7).
- [ ] (RISK 4, R2-1) `check-billing-freeze.sh` green; billing-path pushes within the S1 cut-off; B6 and `purge/phase3-billing` on prod by then or deferred.
- [ ] (RISK 2, R2-9) No fence or `§7.N`-citing comment deleted unless closed in triage (fixer refusals = 0).
- [ ] (RISK 6) The commit that adds ESLint: `SwimSyncAdmin npm run build` and `expo export -p web` exit 0; `npm ls --omit=dev --all` unchanged.

**Also:**
- [ ] (RISK 3, R2-5) Runtime commit: on `purge/phase3-runtime` or `purge/phase3-billing`, not main, until N1 is green on that exact sha; its check travels with it; invariants green on main + that commit alone; Deno ×2 if functions changed.
- [ ] (RISK 5) Per-grammar marker counts equal at base and head; no marker grammar edited in a `comments(…)` commit; twin sets purged atomically and `twins.txt` check green.
- [ ] (RISK 5) Phase 5: `check-migration-clock.sh` exits 0; EXEMPT and CUTOFF unchanged; census unchanged.
- [ ] (R2-8) Phase 3 constraint/trigger: prod violating-row count was 0; no prod row UPDATE/DELETE without the user's yes and a dump.
- [ ] (R2-10) Phase 1: no sub-agent edited the shared checkout, ran Deno/drivers/reset, or committed a DB change.
- [ ] (RISK 8, R2-14) Phase 6: skills changed before GOTCHAS content was deleted; the one-time section-reference check passed; `PRD §7` count unchanged; `features/INDEX.tsv` check green.
- [ ] (RISK 9, R2-11) A hook touched: `test-require-deploy-skill.sh` exits 0, runs against a scratch clone, and is in CI.
- [ ] (RISK 10) No exception expires 2026-12-25 → 2027-01-15; every approver written with the user's yes.
- [ ] (RISK 11) No unenforced step removed from `/deploy`, `/worktree-*`, INVOICE_RUNBOOK or CLAUDE.md.
- [ ] (RISK 12) Ratchet is merge-base relative, and its self-test passed.
- [ ] (RISK 13) No committed reintroduced mistake; DB proofs were in `BEGIN … ROLLBACK`; no other schema change in flight.
- [ ] (R2-13) No comment stripped from an out-of-scope file.
- [ ] Test pass counts (jest-expo, vitest, Deno ×2, pgTAP) equal before and after, for every comment-only commit.
