# SwimChapter — Working in parallel worktrees

_How to run two sessions at once without them destroying each other's work._

Git gives each worktree its own files. **Nothing else is separated.** One database, one set
of living documents, one `main`, one set of ports. Every clash that has actually happened
here came from two sessions writing the same shared thing without deciding who owned it.

> **Default to the root checkout on a short-lived branch.** A worktree is for when you
> deliberately want a *second Claude session running at the same time*. If you are working
> alone in one session, a worktree buys you nothing and costs you the whole protocol below.

> **Two skills run this for you:** **`/worktree-start`** (Phases 0–3) and
> **`/worktree-close`** (Phase 6). This document is the reasoning behind them and the two
> worked examples; the skills are the steps. Between them, ship with `/commit-review` as
> normal — there is no separate worktree-commit step, its push is already the worktree-safe
> form. And run planning **before** `/worktree-start`: the plan is what answers the migration
> question.

---

## The model: one writer per shared resource

That is the entire idea. Everything in this guide follows from it.

| Shared resource | Who may write it | How everyone else gets it |
|---|---|---|
| **Database schema** (`supabase/migrations/`) | **The root checkout, on a short `db/…` branch — not a worktree at all.** One in flight at a time | `git merge main` to *consume* the schema; a worktree never authors a migration |
| **Database rows** (fixtures) | Anyone, under a **unique prefix**, with a teardown script | Not shared — you clean up your own |
| **Living documents** (`HANDOVER.md`, `PRD.md`, `BACKLOG.md`) | **No worktree.** Written from the **root checkout on `main`**, after the code lands | The worktree collects findings and *graduates* them at close |
| **`main`** | Everyone, **one small change at a time**, fast-forward only | `git fetch && git rebase origin/main`, then recheck affected work before release |
| **Ports** (54321-4, 3000, 8081) | First to claim them | Run on a non-default port |

**Why the schema rule is absolute:** every worktree's `supabase/config.toml` says
`project_id = "SwimSync"`, and the CLI names its containers from that — so N checkouts
address **one** `supabase_db_SwimSync`. A migration that lives only on a feature branch
ceases to exist in the running database the moment anyone else runs `db reset`. Observed
live on 2026-07-26: the shared DB held **75** applied migrations while `main` had **74
files**. The short form: `features/worktrees.md` #1 (§7.55).

**Why no worktree writes the living documents:** they are single files that every session
wants to append to, so two sessions writing them means a merge conflict in the one place a
conflict is most expensive to resolve — you cannot tell which half is true without re-reading
both sessions. Serialising them on `main` costs nothing, because the documentation pass
happens *after* the code has landed anyway.

> ### ⚠ THE CASE THIS GUIDE DOES NOT COVER: TWO SESSIONS IN THE **ROOT** CHECKOUT
>
> Everything above assumes the second session took a worktree. On **2026-08-10** two ran in
> the root checkout at once (§8.42), and every protection here was silently absent — there is
> no `WORKTREE.md` declaring ownership, no port claim, and nothing to read before writing.
> What actually happened, none of it caught by tooling:
> - One session ran **`supabase db reset` three times** while the other was setting up. No
>   damage, and only by luck — the other had loaded no fixtures yet.
> - `HEAD` moved **four times** under an in-progress session, twice mid-`/update-docs`,
>   including a branch switch that made an edited file look reverted on disk.
> - Both sessions wrote `HANDOVER.md` §9 within minutes of each other, and one committed
>   while the other's edits sat uncommitted in the same file.
>
> **The tells, since nothing announces this:** `git worktree list` shows a sibling; `git log
> --oneline -1` differs from what you last saw; `git status` lists files you did not touch.
> Check all three **before** `supabase db reset`, before `git checkout`, and before writing a
> living document. If you find a sibling in the root checkout, say so and agree who writes
> what — `docs/SESSIONS.md` and `HANDOVER.md` §8 both serialise badly.
>
> **A worktree is strictly safer than sharing the root**, which is the argument for
> `/worktree-start` even when the task looks small enough not to need one.

---

## Phase 0 — Before you create anything

**Ask whether the task needs a migration.** This is the single question that determines
whether parallel work is safe.

```bash
git worktree list                      # who already exists
cat .claude/worktrees/*/WORKTREE.md    # what do they own? (gitignored, so read them directly)
```

- **Your task needs a migration, and no `db/…` branch is in flight** → **write it in the
  root checkout first and land it on `main`**, *then* create the worktree, which will branch
  from the verified main commit containing the schema. Worked example B below. Declare
  `supabase/` — **NO** in your `WORKTREE.md` anyway, so the next session can see the slot is
  free again.
- **Your task needs a migration, and one is already in flight** → **stop and wait.** Do not
  write a second in parallel: locally they apply in **filename order**, on production in
  **merge order**, and most migrations here are `CREATE OR REPLACE` / `DROP POLICY; CREATE
  POLICY` — last writer wins, silently, and *differently in the two environments*.
- **Your task needs no migration** → proceed. Worked example A below.

> **A worktree never authors a migration.** Not "preferably not" — a migration on a feature
> branch does not exist in the shared database, so the moment anyone runs `db reset` the file
> is still there, the code still looks right, and the schema it needs is gone. That is how
> the shared DB came to hold **75** applied migrations while `main` had **74 files**
> (`features/worktrees.md` #1, §7.55).

---

## Phase 1 — Create it

Claude Code has this built in, and it puts worktrees exactly where this repo expects them
(`.claude/worktrees/`, already gitignored):

- **`EnterWorktree`** — creates a worktree on a new branch and moves this session into it.
  With no `worktree.baseRef` configured it defaults to **`fresh`**, i.e. it branches from
  **`origin/main`**. Use plain Git when verified local main is ahead.
- **`ExitWorktree`** — leaves it, with `keep` or `remove`. It refuses to `remove` a worktree
  holding uncommitted or unmerged work unless you explicitly discard. It only touches
  worktrees *this session* created.
- **Subagents** can take `isolation: "worktree"` to get their own copy — useful when several
  agents would otherwise fight over the same files. The same database caveat applies: they
  are isolated on disk, not in Postgres.

If the session ends while still inside a worktree, you are prompted to keep or remove it.

Use [worktree-start](../.claude/skills/worktree-start/SKILL.md) to pin a
verified base with all local dependencies and confirm the new HEAD.

---

## Phase 2 — Set it up (three things, all of which have bitten)

**A fresh worktree has no `.env` files and no `node_modules`.** The admin fails loudly; the
Expo app **starts fine and serves a 200** while being unable to reach Supabase, so a driver
dies on a missing login field and it reads exactly like "my change broke the app"
(`features/local-stack.md` #1, §7.56).

```bash
cp SwimChapterAdmin/.env.local .claude/worktrees/<name>/SwimChapterAdmin/
cp SwimChapterApp/.env        .claude/worktrees/<name>/SwimChapterApp/
# CHECK the copied file points at 127.0.0.1:54321 — copying a cloud-pointed env
# aims your drivers at PRODUCTION
cd .claude/worktrees/<name>/SwimChapterAdmin && npm install
cd ../SwimChapterApp && npm install
```

Record server identity at startup and follow the exact PID and directory checks in `/worktree-close` at shutdown.

**Take a non-default port** if a sibling may hold 3000:

```bash
npm run dev -- -p 3100        # admin
ADMIN_URL=http://localhost:3100 node <driver>.mjs
```

`drivers/lib.mjs` already reads `ADMIN_URL` / `EXPO_URL`, so **no driver needs editing** —
and do not edit it, because it is shared with every worktree.

**Do NOT give each worktree its own database** by editing `project_id` or the ports in
`config.toml`. That file is **tracked**: per-folder values are one `git add -A` from being
committed and one `git checkout` from being clobbered.

---

## Phase 3 — Write `WORKTREE.md` before you write code

This file is the coordination mechanism. It is **gitignored on purpose** — two worktrees
cannot own one tracked path, and committing it makes every sibling's `git merge main` fail
with *"untracked working tree files would be overwritten."*

Create it at the root of your worktree:

```markdown
# Worktree — <short task name>

**Branch:** <branch> · **Base:** main @ <sha> · **Started:** <date>
**Plan:** docs/plans/<PLAN>.md · **Backlog item:** <section> → <item>

## I own
- `supabase/` — YES / NO   ← only one worktree may say YES
- <paths only this worktree may edit, e.g. SwimChapterAdmin/app/(admin)/students/>

## I must NOT touch
- `HANDOVER.md`, `PRD.md`, `BACKLOG.md` — written from the root checkout at session close
- `drivers/lib.mjs`, `supabase/config.toml` — shared with every worktree
- `lib/lessonDates.ts` and the three copies of `attendanceCompleteness.ts` — duplicated
  byte-identical across projects (`docs/ARCHITECTURE.md` §6); a sibling may own them
- <anything a sibling's WORKTREE.md claims>

## Fixture prefix
`wt-<name>-` — every row I insert uses it, and my teardown deletes by it.

## To graduate at session close (from the ROOT checkout, on main)
- <gotcha worth a §7 entry>
- <backlog item raised>
- <consequence for the plan's §10>
```

That last section is the important one, and it is why a worktree can safely be forbidden
from editing the living documents: findings are **collected here and written later**, from
`main`. Anything durable left in `WORKTREE.md` when the worktree is retired is lost.

---

## While the overnight loop runs

A `.claude/worktrees/overnight-*` worktree means `scripts/overnight.sh` is running, or ran and awaits `scripts/overnight.sh --morning`
(`git worktree list`). It owns the shared database and :3000 / :8081 until `--morning` removes it. A parallel session may edit, commit,
run `npm test` / typecheck / lint and push through `/deploy`. It must not run `scripts/db-reset.sh`, UI drivers, the Deno `test.sh`
or `supabase test db`, start dev servers on any port, or touch or remove that worktree. `run-change-drivers.sh` already refuses beside it.

## Phase 4 — While you work

**Browser tests need no turn on GitHub.** Commit, then `scripts/browser-tests.sh --on github <name>…` pushes your branch and tests it
there, on a database built from that branch. Several worktrees can do it at once. `--on mac` still needs an agreed turn, and `--my-turn` to say so.

**Never reset the database.** It rebuilds the one database every worktree shares, from
whichever branch happens to be running it — a sibling mid-flight loses their state and will
not know why. If you genuinely need one, **announce it first**, and expect to re-seed
afterwards.

> ### ⚠ THIS RULE IS AIMED AT THE ROOT CHECKOUT TOO, AND THAT IS WHERE IT WAS BROKEN
>
> **Observed 2026-07-26, ~18:45:** `supabase db reset` ran **twice** from the root checkout
> while a live worktree was driving the UI. The worktree caught it mid-flight — `public` had
> 0 tables for a moment. It cost nothing that time, only because that worktree's fixture was
> already torn down and its tests do not touch the database.
>
> **The root checkout is the one participant with no `WORKTREE.md`**, so it has no brief
> telling it what a sibling owns, and `git worktree list` is the only thing that would have
> said one existed. The session that did it *had* checked — early, before the worktree was
> created — and never checked again.
>
> **So: `git worktree list` immediately before `db reset`, every time, from any checkout.**
> Not once at session start. A worktree can appear while you work, and the root checkout is
> exactly the participant least likely to notice.
>
> If a sibling IS live, the alternative is a scoped teardown of your own fixture by prefix.
> A reset is never the cheapest way to clean up — see Phase 6.

**The DB owner's "go" is not the USER's approval — and a Claude session will not treat it as one.**
*(Observed 2026-09-27, §8.131: two Claude sessions coordinating over cross-session messages.)* The worktree
session's permission check refused `test.sh` and `supabase test db` against the shared database ("modify shared
resources") even after the root session — the DB owner — said go; the user had to approve (or run the suites with
`!`) in the worktree's own terminal, and the root session correctly would not run them on its behalf (that would
launder the refusal). **Plan for it:** when a worktree will need DB-backed runs, tell the user up front that each
one needs their click in that terminal. The DB-ownership handshake still matters — it decides *when*; the user
decides *whether*.

**Prefix every fixture row**, and have a teardown that deletes by that prefix. Without a
prefix, two worktrees seeding "Test Parent" produce a passing test that should have failed.

**Every fixture has a teardown, and CI keeps it that way.** All 13 are paired as of
2026-07-26, and `drivers/check-teardowns.sh` fails the build if a new fixture arrives
without one. Run it locally any time:

```bash
.claude/skills/run-ui-playwright/drivers/check-teardowns.sh
```

**If you write a new fixture**, prove its teardown round-trips rather than eyeballing it:
snapshot every table's row count, apply the fixture, apply the teardown, and assert the
counts are byte-identical. That harness is what caught two real defects in the first pass —
a teardown that left a `parent_tenants` row behind, and one that could not reach a session
the fixture deliberately left unmarked. Both looked correct by reading.

**`git status` before `git commit`, not after.** A sibling merging to `main` can move `HEAD`
between your checkout and your commit — it has put a commit on `main` that was meant for a
branch, and that commit had no CI run of its own (`features/worktrees.md` #4).

**Stage explicitly. Never `git add -A`.** Sibling worktrees and the user's editor leave
changes that are not yours.

---

## Phase 5 — Land the reviewed change

Follow [verification](../01_SESSION_WORKFLOW.md#verification) and
[worktree-close Step 1](../.claude/skills/worktree-close/SKILL.md) for local
fast-forward and handoff. Only release with authority through `/deploy`.
The release examples below assume that authority and a current remote base.

## Phase 6 — Close it down, in this order

The order matters: documentation is written from `main` *after* the code has landed, so the
worktree has to be finished with before `/update-docs` runs.

1. **Land all your code** (Phase 5). Nothing may still be sitting on the branch.
2. **Tear down your fixtures** — by prefix, from the shared database. **Not `db reset`.**
   ```bash
   docker exec -i supabase_db_SwimSync psql -U postgres -d postgres \
     < .claude/skills/run-ui-playwright/drivers/fixtures-<name>-teardown.sql
   ```
   Verify: `SELECT count(*) … WHERE full_name LIKE 'wt-<name>-%'` → expect 0.
3. **Release the ports** — stop only server PIDs owned by this session after confirming their working directories.
4. **Review, commit and land `docs/handoff/<name>.md` on main as in Phase 5** — a
   copy of `WORKTREE.md` plus anything the session turned up since. This is the hand-off
   artefact for step 6, and the only one: a chat message does not reach the root session.
   `/update-docs` Step 0 reads the file and `git rm`s it in the same commit as the documents
   it fed; `/session-start` and `/session-close` both flag a file left behind. (Also paste the
   section into your reply, for the user.)
5. Settle the checkout using [worktree-close](../.claude/skills/worktree-close/SKILL.md).
   Verify the branch and handoff are on local main before removal. Preserve unmerged work.
6. **`/update-docs` — ONE pass, from the root checkout on `main`.** Who runs it:
   - the **root session, if it is live** — it writes the session entry from the commits and
     folds in your graduate list. Hand the list over and stop. (2026-09-12: the root session's
     pass already carried §8.100 for the worktree's 14 commits before the worktree had closed.)
   - **you, only afterwards** — once `git status` is clean and the root is on `main` and
     pulled. Write only what the earlier pass missed: grep each destination for each item
     first. Two sessions writing `HANDOVER.md` at once conflict on the push.
7. **`/session-close`** to shut the shared environment down.

**The DB hand-off is explicit, both ways.** The session that owns the database says so; the
worktree asks before its first driver run (each run `db reset`s), and says "I am done with the
DB" the moment its last driver finishes — the sibling is blocked until that sentence. What a
driver sweep leaves behind is the last driver's fixture: run that teardown.

A merged worktree left lying around is the one that quietly rots: it drifts behind `main`,
and its next occupant branches from a stale base.

---

## Worked example A — a task with NO migration

Task: **Upcoming lessons view for parents** (`docs/BACKLOG_SHIPPED.md`, **S**).
Frontend only — it points the existing `lib/lessonDates.ts` derivation at the future instead
of the past. No schema change, so this is the easy shape.

**1. Check what else is running** *(Phase 0)*

```bash
cd /Users/kahhang/Documents/Code/SwimSync
git worktree list
cat .claude/worktrees/*/WORKTREE.md 2>/dev/null   # may be empty — that's fine
```

Nothing to negotiate: this task needs no migration, so the `supabase/` slot is irrelevant.

**2. Create the worktree**

Use Phase 1 with the verified local main SHA for `feat/upcoming-lessons`.
Confirm HEAD in `.claude/worktrees/upcoming-lessons/` before setup.

**3. Set it up — it has no `.env` and no `node_modules`** *(Phase 2)*

```bash
WT=.claude/worktrees/upcoming-lessons
cp SwimChapterApp/.env        $WT/SwimChapterApp/
cp SwimChapterAdmin/.env.local $WT/SwimChapterAdmin/
grep -c '127.0.0.1:54321' $WT/SwimChapterApp/.env   # MUST be ≥1 — a cloud-pointed env
                                                 # aims your drivers at production
cd $WT/SwimChapterApp && npm install
```

**4. Write `WORKTREE.md`** at `.claude/worktrees/upcoming-lessons/WORKTREE.md`

```markdown
# Worktree — upcoming lessons for parents

**Branch:** feat/upcoming-lessons · **Base:** main @ 229b984 · **Started:** 2026-07-27
**Backlog:** Parent experience → Upcoming lessons view for parents (S)

## I own
- `supabase/` — **NO** (slot is free for someone else)
- `SwimChapterApp/app/(parent)/`, `SwimChapterApp/lib/upcomingLessons.ts`

## I must NOT touch
- `HANDOVER.md`, `PRD.md`, `BACKLOG.md` — written from the root at close
- `SwimChapterApp/lib/lessonDates.ts` — duplicated byte-identical in both apps
  (`docs/ARCHITECTURE.md` §6). READ it, extend alongside it, do not edit it.
- `drivers/lib.mjs`, `supabase/config.toml` — shared with every worktree

## Fixture prefix
`wt-upcoming-` — every row I insert uses it; teardown deletes by it.

## To graduate at session close (from the ROOT checkout, on main)
- (findings go here as I hit them)
```

**5. Build and run focused tests.** Use non-default ports only for required [browser checks](../01_SESSION_WORKFLOW.md#local-uat).

```bash
cd $WT/SwimChapterApp && npx expo start --port 8082
# if you need the admin too:
cd $WT/SwimChapterAdmin && npm run dev -- -p 3100
EXPO_URL=http://localhost:8082 node .claude/skills/run-ui-playwright/drivers/<driver>.mjs
```

**Except auth-link drivers** (`verify-app-auth`): GoTrue redirects only to `localhost:8081`, so on 8082 the
recovery / invite link lands on `127.0.0.1:3000` (§7.268). Run those while holding :8081.

If you add a fixture, write its teardown **in the same commit** — CI enforces it
(`drivers/check-teardowns.sh`).

**6. Review and land the local commit** following Phase 5.

**7. Close down** following Phase 6. Preserve the handoff on local main.

---

## Worked example B — a task that NEEDS a migration

Task: **A business cannot read its own audit trail** (shipped 2026-08-04, **S**).
13 of the 19 `audit_log` writers never set `tenant_id`, so a business cannot read its own
rows. Needs a migration **and** changes across those writers.

> **The migration does NOT go in the worktree.** This is the one thing worth getting right,
> and it is not obvious. Write it in the **root checkout** on a short `db/…` branch, land it
> on local `main`, then create the worktree using that verified commit (§7.55). A
> migration living only on a feature branch ceases to exist in the shared database the
> moment anyone runs `db reset`, and parallel migrations apply in **filename order** locally
> but **merge order** on production.

**1. Claim the slot before writing anything** *(Phase 0)*

```bash
git worktree list
grep -l 'supabase/. — \*\*YES\*\*' .claude/worktrees/*/WORKTREE.md 2>/dev/null
```

If that finds a worktree, **stop and wait** — one schema change in flight at a time. If it
finds nothing, the slot is yours.

**2. Do the migration FIRST, in the root checkout**

```bash
cd /Users/kahhang/Documents/Code/SwimSync
git checkout -b db/audit-log-tenant-id

# Name it YYYYMMDD + a 6-digit sequence, matching the existing files, and give it
# the HIGHEST timestamp in the batch (§7.49).
$EDITOR supabase/migrations/20260728000100_audit_log_tenant_id.sql
```

Apply it. **Announce before `db reset`** — it rebuilds the one database every worktree
shares, and a sibling mid-flight loses their state:

```bash
scripts/db-reset.sh        # ← tell anyone else running a session FIRST
supabase test db           # pgTAP must be green before this leaves your machine
```

Review and verify the migration using [worktree-start](../.claude/skills/worktree-start/SKILL.md).
The root owner fast-forwards local main before dependent work.

**3. Create the code worktree**

Use Phase 1 with the verified SHA for `feat/audit-trail`. Confirm the migration
and generated types are present before using the shared database.

**4. Set up + `WORKTREE.md`** — as in example A, but the ownership line differs:

```markdown
## I own
- `supabase/` — **NO.** The migration (20260728000100) already landed on `main`
  before this worktree existed. If this task turns out to need a SECOND schema
  change, STOP: go back to the root checkout and repeat step 2 there. Do not
  write a migration here.
- the 13 writers listed in the backlog item
```

**5. Build the code half** as in example A.

**6. If a second migration is needed**, preserve worktree changes. The root
owner follows the same isolated migration procedure. Merge the resulting
verified local main commit into the worktree and recheck affected work.

**7. Close down** following Phase 6. For authorised releases follow
[deploy](../.claude/skills/deploy/SKILL.md) in backend-first order.

---

## If two worktrees finish at once

They serialise on `main`, and the second one simply rebases and re-reads. The documentation
pass is cheap to redo because `HANDOVER.md` is now an index: a session adds **one §8 entry
plus one ledger row**, not an edit buried in a 4,000-line file. If you do hit a conflict in
`HANDOVER.md`, take *both* sides — two sessions happened — and renumber the newer entry.

## The five rules, if you remember nothing else

1. **A worktree never authors a migration.** Write it in the root checkout on a `db/…`
   branch, land it on `main`, then merge `main` to consume it. One in flight at a time.
2. **Never `supabase db reset`** while a sibling is running.
3. **No worktree edits `HANDOVER.md` / `PRD.md` / `BACKLOG.md`** — collect findings, write
   them from `main` at close.
4. **Push per change, fast-forward only, `<branch>:main`.**
5. **Prefix your fixture rows and tear them down.**

See also: `features/worktrees.md` (shared database, refs and documents), `features/local-stack.md`
(fresh-worktree setup), `/deploy` (a push to `main` is a deploy); `01_SESSION_WORKFLOW.md` for the skill order.
