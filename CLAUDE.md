# SwimSync

Swim-coach attendance & billing app for Singapore. **Multi-tenant** — a tenant is a
business; a private coach is a tenant of one. Three roles: **parent** (mobile),
**coach** (mobile), **tenant admin** (web), plus a cross-tenant **platform admin**.

Live: app **https://swimsync.sg** · admin **https://admin.swimsync.sg** (Vercel),
backend on Supabase, email via Resend.

## Where the code is

| Path | What |
|---|---|
| `SwimSyncApp/` | Expo / React Native — parent + coach. Runs on web too (RN-web). |
| `SwimSyncAdmin/` | Next.js admin panel — tenant admin + platform admin |
| `SwimSyncDocs/` | The guide website, docs.swimsync.sg. Rename a button and its guide changes too (CI). Rules: its `WRITING.md` |
| `supabase/migrations/` | **The schema's source of truth.** Never edit an applied migration. |
| `supabase/functions/generate-invoices/` | The billing engine, tiered (2026-11-18): `dao/` holds every query, `domain/` the logic (pure but for the injected client), `core.ts` composes them; `index.ts` is the handler. |
| `.claude/skills/run-ui-playwright/drivers/` | End-to-end UI drivers |

## Commands

```bash
supabase start                    # Docker must be running
scripts/db-reset.sh               # migrations + seed + kong restart — WIPES test data (a bare reset is hook-blocked, §7.44)
supabase functions serve generate-invoices --env-file supabase/functions/.env --no-verify-jwt

cd SwimSyncAdmin && npm run dev    # :3000
cd SwimSyncApp   && npx expo start # press w for web

scripts/compare-billing.sh                          # before billing releases, published candidate, /deploy Step 2c
supabase test db                                    # pgTAP
supabase/functions/generate-invoices/test.sh        # Deno — RUN IT TWICE (see below)
cd SwimSyncAdmin && npm test                        # vitest
cd SwimSyncApp   && npm test                        # jest-expo
cd <app> && npm run typecheck                       # tsc --noEmit, enforced in CI
.claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh  # UI fixtures, in CI
scripts/browser-tests.sh <name>...                           # 1-15 chosen UI drivers, on GitHub or this Mac (--on, --default)
.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh  # ALL UI drivers (nightly CI) — resets the DB per driver; never beside a worktree
                                                              # ⚠ full sweep = USER-REQUESTED ONLY (see Conventions)
```

Full setup, seed logins and test flows: **`LOCAL_DEV_GUIDE.md`**.

## Documentation map

Read `HANDOVER.md` first — it is the index, and it points at everything else. Fetch a
document when the task touches it; don't read them all up front.

| Question | File |
|---|---|
| What state am I inheriting? What's next? | `HANDOVER.md` |
| What does the product do today? | `PRD.md` |
| What's queued but unbuilt, and why? | `BACKLOG.md` |
| **What trap is waiting for me here?** | **`features/<area>.md`**, *Gotchas* section |
| Why is it built this way? | `docs/ARCHITECTURE.md` (§6, §10, §12) |
| **What should a screen look like?** (visual system — not code design) | **`DESIGN.md`** |
| What do the tests cover? | `docs/TESTING.md` (§5) |
| What's live, and how? | `docs/DEPLOYMENT.md` (§11) |
| What shipped in an older session (`§8a`, `§8.n`)? | `docs/SESSIONS.md` |
| **Working in a worktree / two sessions at once** | **`docs/WORKTREES.md`** |
| **Decomposing an oversized page or screen (both apps)** | **`docs/refactor/FEATURE_TIER_REFACTOR_PLAYBOOK.md`** |
| How do I bill a month? | `INVOICE_RUNBOOK.md` |

**Section numbers are permanent identifiers.** `§7.41` means gotcha 41 wherever it lives —
§7 is frozen, and an old number resolves through `docs/GOTCHA_INDEX.md`. Never renumber.

## Rules that bite

Prefer simple safeguards. Add or expand a hook only for a recurring mistake or a credible risk of data loss,
financial harm or unintended production changes. Prefer an existing check and skip speculative edge cases.
See `/update-docs` Step 4. Read the matching `features/<area>.md` map before touching an unfamiliar subsystem.

### Enforced — the check names the fix when it refuses

| Rule | Do this | Enforced by |
|---|---|---|
| Every push to `main`, `functions deploy` and `db push --remote` goes through `/deploy` (user's rule, 2026-12-11) | Invoke `/deploy` | `.claude/hooks/require-deploy-skill.sh` |
| No bare `supabase db reset`, nameless `functions deploy`, `git stash`, zsh `for x in $LIST` or `$CMD` with spaces | `scripts/db-reset.sh`; name the function; WIP commit; a `bash` script | `.claude/hooks/block-shell-traps.sh`, `block-git-stash.sh` |
| A UTC date cut is the wrong day in SGT (shipped a double-billing bug), and so is a zoneless `T00:00:00` | `todayInSg()`, `toSgDate()`, `+08:00` | `scripts/check-apps-sg-date.sh`, `check-functions-sg-date.sh` |
| `getHours()`, `getDay()` read the device's clock | `nowMinutesInSg()`, `dayOfWeekOf()` | `scripts/check-clock-getters.sh` |
| Display a date with `formatSgStamp(x, opts)`; `toSgDate()` must keep throwing on a bad value, never degrade | Two helpers on purpose: callers compare `toSgDate()` lexically | both apps' `lib/sgDisplay.drift.test.ts`, `lib/lessonDates.test.ts` |
| A date decision in SQL reads `app_now()` / `app_today()`; a pgTAP file that needs it pins the clock first | Copy a pinned file's header | `scripts/check-migration-clock.sh`, `check-pgtap-clock.sh`, `app_clock.test.sql` |
| The Deno suite passes twice in a row (a run seals its month) | Run `test.sh` twice | `ci.yml` |
| A role never comes from sign-up metadata; staff come from a server-minted `staff_invitations` row | `lib/staffInvitation.ts` | `supabase/tests/http/signup_trust.sh` |
| A new function or table is callable by nobody until its migration grants it; `authenticated` holds a table privilege only where a policy permits it | Grant in the same migration; never a blanket re-grant | `table_grants.test.sql`, `function_grants.test.sql`, `app_rpc_grants.sh` |
| The generated `lib/database.types.ts` matches the schema; widen in `database.overrides.ts` | `scripts/gen-db-types.sh`, same commit as the migration | `scripts/check-db-types.sh` |
| `Alert.alert` does nothing on RN-web | `confirmAction`, the global Toast, inline errors | `SwimSyncApp/lib/fenceRules.drift.test.ts` |
| `click({ force: true })` in a driver presses the stale screen on top | `pressByText()` | `drivers/check-driver-locators.sh` |
| A save is awaited and its error is shown: no un-awaited promise, `void save()` or empty `.catch` on a write | Await it and read `error`; after fixing an old hit, `scripts/check-lint.sh --write` | `scripts/check-lint.sh` (pre-commit hook, `/deploy`, CI) |
| Code carries no prose comments | Turn the rule into a check. A clone needs `git config core.hooksPath .githooks` once | `scripts/check-no-comments.sh` (pre-commit hook, `/deploy`, CI); `check-comment-ratchet.sh` caps opt-outs |

### Enforcement: none — vigilance

**Deploying**
- **`git push … :main` IS the app deploy** — Vercel builds both web apps from `main`. For a
  backend-first change the order is **migrations → engine → apps**, so land on `main`
  *last*. The hook checks migration versions before the push. Verify deployed functions separately. (§7.60)
- **A git push does NOT deploy Edge Functions.** `supabase functions deploy <name>`, one at
  a time. Confirm with `supabase functions list`, never assume.
- **A 200 proves nothing.** Grep the served bundle for a user-visible string only the new
  build has: `scripts/watch-deploy.sh --expect` for the apps, by hand for a function. (§7.31, §7.51)
- **Supabase CLI v3: a database command with no target hits the LOCAL stack** and still exits 0 —
  `db push`, `migration list`, `db dump`, `db query` need `--remote`. Read the `Target:` line. `--yes` only in the
  deploy skill's two forms. (§7.405, §7.406; repo scripts are checked, what you type is not.)
- **Never run the deploy hook's `mark` by hand** — only `/deploy` does. (§7.409)
- **Run `scripts/check-db-types.sh` before pushing a schema change** — CI runs it after Vercel has deployed. (§7.350)

**Billing — the guards are load-bearing, not friction**
- **Never add an override** to the unmarked-attendance block or the completed-month guard.
  Both were considered and refused; an override can only ever produce a permanent underbill.
  A lesson that didn't run is marked *cancelled*, not skipped. (Tests prove `force` does not bypass them;
  nothing stops a new bypass being added.)

**Database**
- Expand/contract, **one schema change in flight at a time**. Write migrations on a short
  `db/…` branch, apply, `supabase test db`, merge before anything depends on them.
- **Still take a remote grant dump after touching privileges.** Local and cloud disagree by
  construction, and three migrations in one day each closed a different cell of the
  role × object-type grid while every probe passed. (§7.39, §7.89, `docs/DEPLOYMENT.md` §11.7)
- **Never insert the app-clock flag row on prod.** (ARCHITECTURE §6af.)
- A `BEFORE INSERT` trigger **also fires for rows that resolve to an UPDATE** via
  `.upsert()`. Detect the update inside the trigger. (§7.57 — tested for attendance only.)
- **Read a function's body from the database, never from a migration file** — `CREATE OR
  REPLACE` means the newest body can be in any later migration, and grep finds the oldest:
  `SELECT pg_get_functiondef('public.<fn>'::regproc);`. Filed three times. (§7.40)

**React Native web**
- A previous screen stays mounted and can physically overlay the current one, so a press can land on the wrong
  screen even without `force`. (§7.10, §7.58)

**Shell (the session shell is zsh, and so are Monitor commands)**
- Watch a CI/nightly run with `scripts/watch-run.sh <id>…`, never an inline loop: the hook reads Bash calls only,
  not Monitor's. (§7.340 — bitten six times.)

## Conventions

- Follow [verification](01_SESSION_WORKFLOW.md#verification) and [local UAT](01_SESSION_WORKFLOW.md#local-uat)
  for every change, including parallel work. Keep the overnight restrictions.
- **The nightly runs only when the user explicitly asks for it.** Never dispatch or re-run the CI nightly
  (`ui-drivers.yml` — `gh workflow run`, `gh run rerun`) and never start the full local sweep
  (`run-all-drivers.sh` with no `--only`) on your own initiative — not to clear a gate, not after a red. Propose it
  and wait for a yes. Reading a run (`gh run view`, logs, artifacts) is fine. (User's rule, 2026-09-24.)
- **Chosen browser tests need no yes: `scripts/browser-tests.sh <name>…`, up to 15, when Local UAT applies** (user, 2026-12-24).
  The user picks where: `--default github|mac` for every session, `--on` for one run. On GitHub it pushes your own branch,
  which is public, so an unreleased security fix always runs `--on mac`. If GitHub is down, say so and ask. Never switch place yourself.
- **`scripts/overnight.sh` starts only on the user's word, never to fill idle time** (user, 2026-12-18). While its
  `.claude/worktrees/overnight-*` worktree exists, no database work, dev servers or drivers: `docs/WORKTREES.md`.
- **Single `main` branch.** Feature branch → implement → review and commit → merge locally → when authorised deploy → delete the
  branch. **One pull request per release**, opened and landed by `/deploy` (user, 2026-12-24). No others unless asked.
- **Worktrees share one database and one set of documents.** A worktree **never authors a
  migration** — write it in the root checkout on a `db/…` branch, land it on `main`, then
  merge to consume it. No worktree edits `HANDOVER.md` / `PRD.md` / `BACKLOG.md`; findings
  are collected and written from `main` at close. Never `supabase db reset` while a sibling
  is running. Full sequence and two worked examples: `docs/WORKTREES.md`.
- **Missed lesson billing tests** — use real school workflows. Limit new simulations to two interacting unusual
  events per billing decision. Independent issues in other weeks do not count together. Keep useful regression
  cases. For more complex combinations, justify new work with a real incident, material financial harm, data loss
  or a lack of recovery. Never weaken a money or access safeguard to meet an event limit.
  See [family billing tests](docs/TESTING.md#three-months-of-family-billing).
- **Tests must be proven to fail without the fix** before they count as coverage. (§7.25)
- **Billing-path pushes freeze from 2027-01-01** (user, 2026-12-22) until the user deletes `scripts/billing-freeze.txt`
  (`scripts/check-billing-freeze.sh`).
- The **test runner is the fact**; any count written in prose is a hint that has drifted.
- Documentation lanes: `PRD.md` = what exists · `BACKLOG.md` = what doesn't yet ·
  `HANDOVER.md` = the state you're inheriting. A feature idea goes in `BACKLOG.md`, never
  in the PRD or in HANDOVER §9.
- Run `/session-start` to orient, `/commit-review` for each commit, `/update-docs` near
  the end. Running two sessions in parallel: `/worktree-start` (after planning) and
  `/worktree-close` (**before** `/update-docs`). See `01_SESSION_WORKFLOW.md`.

Explicit /parallel-build uses [shared orchestration](.claude/skills/parallel-build/SKILL.md). Review every atomic commit. Shipping instructions apply within the user’s release authority. Report local-only checkpoints as unshipped with all pending gates. Local batches confer no release authority. Keep local and production evidence separate.

Coordinators follow [subagent cleanup](01_SESSION_WORKFLOW.md#subagent-cleanup) from dispatch through session close. Only the main session coordinator may delete its own completed children.
