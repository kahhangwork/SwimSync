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

supabase test db                                    # pgTAP
supabase/functions/generate-invoices/test.sh        # Deno — RUN IT TWICE (see below)
cd SwimSyncAdmin && npm test                        # vitest
cd SwimSyncApp   && npm test                        # jest-expo
cd <app> && npm run typecheck                       # tsc --noEmit, enforced in CI
.claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh  # UI fixtures, in CI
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
781 references cite them by bare number, including from applied migrations. Never renumber.

## Rules that bite

These are the few worth carrying always. The rest are checks, or the *Gotchas* section of a
`features/<area>.md` map; read the matching map before touching an unfamiliar subsystem.

**Deploying**
- **`git push … :main` IS the app deploy** — Vercel builds both web apps from `main`. For a
  backend-first change the order is **migrations → engine → apps**, so land on `main`
  *last*. (§7.60 — got wrong twice.)
- **A git push does NOT deploy Edge Functions.** `supabase functions deploy <name>`, one at
  a time. Confirm with `supabase functions list`, never assume.
- **A 200 proves nothing.** Grep the served bundle for a user-visible string only the new
  build has. (§7.31, §7.51)
- **Supabase CLI v3 (since 2026-12-11): a database command with no target hits the LOCAL stack**
  and still exits 0 — `db push`, `migration list`, `db dump`, `db query` need `--remote`. Read
  the `Target:` line. Changes to prod prompt (default No); `--yes` only in the deploy skill's two
  forms, never on a nameless `functions deploy`. (§7.405, §7.406)
- **Every push to `main`, `functions deploy` and `db push --remote` goes through `/deploy`** —
  a PreToolUse hook (`.claude/hooks/require-deploy-skill.sh`) blocks them unless `/deploy`
  marked the commit. Never run its `mark` by hand. (User's rule, 2026-12-11; §7.409.)

**Dates — this shipped a real double-billing bug**
- **`new Date().toISOString().split("T")[0]` is wrong in SGT** — that's the UTC date, a day
  behind before 08:00. Pairing it with a local `getDay()` lets weekday and date disagree.
  Use `todayInSg()` + `dayOfWeekOf()`. (§7.7)
- **`getHours()` is the same bug on a different axis**, and it was live until 2026-07-26.
  Time of day comes from `nowMinutesInSg()` (`SwimSyncApp/lib/timeOfDay.ts`); functions that
  compare times take a plain number so they cannot read a clock at all. (§7.7)
- **A THIRD axis: comparing an SGT date to a `timestamptz` through a zoneless
  `` `${date}T00:00:00` ``** puts the boundary at the *viewer's* midnight. Spell the offset —
  `+08:00` — or use `toSgDate()`. (§7.227 — shipped live in the assessment round.)
- **To DISPLAY any date, `formatSgStamp(x, opts)`** — it pins Asia/Singapore, takes a `timestamptz`
  or a `YYYY-MM-DD`, and degrades instead of throwing. **Never "harden" `toSgDate()` to match it**:
  34 call sites compare its output *lexically*, so a degrade there turns a crash into a silently
  wrong attendance backlog. Display and logic are different helpers on purpose. (§7.229, §7.230.)
- **In SQL, a date DECISION reads `app_now()` / `app_today()`, never `now()`;** a pgTAP file pins it as its first
  statement (`set_config('swimsync.now', '… +08', true)`, copy any pinned file's header). G1, G2 and the frozen census
  in `app_clock.test.sql` go red otherwise. Never insert the flag row on prod. (ARCHITECTURE §6af.)

**Billing — the guards are load-bearing, not friction**
- **Never add an override** to the unmarked-attendance block or the completed-month guard.
  Both were considered and refused; an override can only ever produce a permanent underbill.
  A lesson that didn't run is marked *cancelled*, not skipped.
- **Run the Deno suite twice.** A completing run *seals* its billing month, so leaked state
  makes the second run short-circuit — passing once proves nothing. (§7.15)

**Database**
- **Never take a role from sign-up metadata.** A public `signUp()` sets `raw_user_meta_data`; trusting it made
  anyone a platform admin until 2026-09-27. Staff accounts exist only via a server-minted `staff_invitations` row
  (`lib/staffInvitation.ts`); every staff-creating route mints one. (§7.289, ARCHITECTURE §6aa.)
- Expand/contract, **one schema change in flight at a time**. Write migrations on a short
  `db/…` branch, apply, `supabase test db`, merge before anything depends on them.
- **A new function or table is callable by NOBODY until its own migration grants it**, and
  a migration that adds a **policy** must add the matching `GRANT` or the app throws
  `permission denied` in dev. Deliberate, since 2026-08-04: `authenticated` holds a table
  privilege only where a policy could permit it. **Never "fix" that with a blanket
  re-grant** — `supabase/tests/table_grants.test.sql` goes red on any privilege no policy
  permits. (§7.87)
- **Still take a remote grant dump after touching privileges.** Local and cloud disagree by
  construction, and three migrations in one day each closed a different cell of the
  role × object-type grid while every probe passed. (§7.39, §7.89, `docs/DEPLOYMENT.md` §11.7)
- A `BEFORE INSERT` trigger **also fires for rows that resolve to an UPDATE** via
  `.upsert()`. Detect the update inside the trigger. (§7.57)
- **Read a function's body from the database, never from a migration file** — `CREATE OR
  REPLACE` means the newest body can be in any later migration, and grep finds the oldest:
  `SELECT pg_get_functiondef('public.<fn>'::regproc);`. Filed three times. (§7.40)
- **A migration that changes the public schema regenerates the app types IN THE SAME COMMIT** —
  `scripts/gen-db-types.sh` (root checkout only; it refuses on a worktree or when the shared DB's
  migrations ≠ yours), committing both `lib/database.types.ts`. G5 fails CI otherwise, but CI runs
  after Vercel deploys, so run `scripts/check-db-types.sh` before the push. Never hand-edit the
  generated file; widen in `lib/database.overrides.ts`. (§7.350, `docs/plans/WAVE8_GENERATED_TYPES_PLAN.md`.)

**React Native web**
- **`Alert.alert` is a no-op on RN-web** — it silently does nothing on the deployed app.
  Use `confirmAction` / the global Toast / inline errors.
- A previous screen stays mounted and can physically overlay the current one, so
  `click({force:true})` presses the wrong element. (§7.10, §7.58)

**Shell (the session shell is zsh)**
- **`$CMD` with spaces runs as ONE command name, and `for x in $LIST` does not split** — put multi-word commands in a
  `bash` script or spell them out. **Monitor commands are zsh too** — watch a CI/nightly run with
  `scripts/watch-run.sh <id>…`, never an inline loop. (§7.340 — bitten six times.) `.claude/hooks/block-shell-traps.sh`
  refuses both shapes (the loop, and `$CMD` run as a command) and a few other known traps; its block message names the fix.

## Conventions

- **The nightly runs only when the user explicitly asks for it.** Never dispatch or re-run the CI nightly
  (`ui-drivers.yml` — `gh workflow run`, `gh run rerun`) and never start the full local sweep
  (`run-all-drivers.sh` with no `--only`) on your own initiative — not to clear a gate, not after a red. Propose it
  and wait for a yes. Reading a run (`gh run view`, logs, artifacts) is fine, and so is verifying a change with
  single drivers (`run-all-drivers.sh --only <driver>`). (User's rule, 2026-09-24.)
- **Single `main` branch.** Feature branch → implement → verify → merge → push → delete the
  branch. No PRs unless asked.
- **Worktrees share one database and one set of documents.** A worktree **never authors a
  migration** — write it in the root checkout on a `db/…` branch, land it on `main`, then
  merge to consume it. No worktree edits `HANDOVER.md` / `PRD.md` / `BACKLOG.md`; findings
  are collected and written from `main` at close. Never `supabase db reset` while a sibling
  is running. Full sequence and two worked examples: `docs/WORKTREES.md`.
- **Tests must be proven to fail without the fix** before they count as coverage. (§7.25)
- **New code carries no prose comments** — the comment ratchet in repo-invariants refuses a push that adds one; a
  rule worth writing down becomes a check (`docs/plans/COMMENT_PURGE_PLAN.md`). **Billing-path pushes freeze from
  2026-12-28** until the user deletes `scripts/billing-freeze.txt`.
- The **test runner is the fact**; any count written in prose is a hint that has drifted.
- Documentation lanes: `PRD.md` = what exists · `BACKLOG.md` = what doesn't yet ·
  `HANDOVER.md` = the state you're inheriting. A feature idea goes in `BACKLOG.md`, never
  in the PRD or in HANDOVER §9.
- Run `/session-start` to orient, `/commit-review` to ship each change, `/update-docs` near
  the end. Running two sessions in parallel: `/worktree-start` (after planning) and
  `/worktree-close` (**before** `/update-docs`). See `01_SESSION_WORKFLOW.md`.
