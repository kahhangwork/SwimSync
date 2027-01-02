---
name: worktree-start
description: Start a SwimSync worktree safely — check what siblings own, settle the migration question (and land the migration on main FIRST if there is one), create the worktree, copy the env files it does not have, claim a port, and write its WORKTREE.md ownership brief. Use when the user asks to start a worktree, work in a worktree, or run a second session in parallel.
---

# Starting a worktree

**Read `docs/WORKTREES.md` if you have not.** This skill runs its Phases 0–3; that document
carries the reasoning and two full worked examples.

> **First, check a worktree is even the right tool.** It is for when the user deliberately
> wants a **second session running at the same time**. One person working in one
> session should use the root checkout on a short-lived branch — a worktree buys nothing and
> costs the whole protocol below. **Say so and stop** if that is the situation.

**Plan first.** `/plan-with-confidence` and `/plan-review` belong *before* this skill, not
after. Their output answers the one hard question here — does this task need a migration —
and supplies the file list for the ownership brief. §8.15 is the cautionary case: a backlog
item sized **S** with no schema implied turned out, on planning, to need two DB triggers.

---

## 1. What else is running?

Check active root ownership and pending driver checks too. Even an idle sibling blocks
the selected runner. Defer creation if it would interfere. Parallel-build engineers
within one session share the coordinator checkout under exclusive path assignments.

```bash
cd <repo-root>
git worktree list
cat .claude/worktrees/*/WORKTREE.md 2>/dev/null     # gitignored — read them directly
```

Report what you find to the user before doing anything. If a sibling exists, its
`WORKTREE.md` tells you which paths are already claimed; you must not take those.

---

## 2. Settle the migration question — this decides everything else

Ask it explicitly, from the plan: **does this task change the schema?**

### If NO

Proceed to step 3. Record `supabase/` — **NO** in the brief anyway, so the next session can
see the slot is free.

### If YES — do the migration in the ROOT checkout, and land it BEFORE creating the worktree

**A worktree never authors a migration.** Not a preference. Every worktree's `config.toml`
says `project_id = "SwimSync"`, so N checkouts address **one** `supabase_db_SwimSync`. A
migration living only on a feature branch does not exist in that database the moment anyone
runs `db reset` — the file is still there, the code still looks right, the schema is gone.
That is how the shared DB came to hold 75 applied migrations while `main` had 74 files
(`features/worktrees.md` #1, §7.55).

First check nothing else is mid-flight:

```bash
grep -l 'supabase/. — \*\*YES\*\*' .claude/worktrees/*/WORKTREE.md 2>/dev/null
```

If that finds anything, **stop and wait** — one schema change in flight at a time. Parallel
migrations apply in **filename order** locally and **merge order** on production, and most
here are `CREATE OR REPLACE` / `DROP POLICY; CREATE POLICY`: last writer wins, silently, and
differently in the two environments.

Otherwise, in the root checkout:

```bash
git checkout -b db/<short-name>
# name the file YYYYMMDD + a 6-digit sequence, matching the existing ones,
# and give it the HIGHEST timestamp in the batch (§7.49)
$EDITOR supabase/migrations/<YYYYMMDD><NNNNNN>_<description>.sql
```

**Announce before `scripts/db-reset.sh`** — it rebuilds the one database every worktree
shares, from whichever branch runs it, and a sibling mid-flight loses their state with no
clue why. Then:

```bash
scripts/db-reset.sh
supabase test db                      # green before it leaves your machine
git add supabase/migrations/<file> supabase/tests/<test>
# Use /commit-review and complete independent migration verification.
```

The root owner lands the verified migration alone by fast-forward on clean local
`main` before any dependent checkout. Confirm the applied migration list and
generated types match. If releasing, follow /deploy including its remote checks.

## 3. Create it

Pin the verified base with the root owner. For local work use the full local
`main` SHA including all schema dependencies. Never substitute a stale remote
tip. Use plain Git in Codex and whenever Claude's default base differs.

```bash
git worktree add .claude/worktrees/<name> -b <branch> <verified-sha>
git -C .claude/worktrees/<name> rev-parse HEAD
```

Claude may use `EnterWorktree` when its base matches. Confirm HEAD matches
before editing. Target the checkout explicitly and start there before shipping.

## 4. Set it up — it has no `.env` and no `node_modules`

This is the failure that wastes the most time (`features/local-stack.md` #1, §7.56): the admin fails
loudly, but **the Expo app starts fine and serves a 200** while unable to reach Supabase, so
a driver dies on a missing login field and it reads exactly like "my change broke the app."

```bash
WT=.claude/worktrees/<name>
cp SwimChapterAdmin/.env.local      $WT/SwimChapterAdmin/
cp SwimChapterApp/.env              $WT/SwimChapterApp/
cp supabase/functions/.env       $WT/supabase/functions/     # gitignored too — `functions serve` dies without it
mkdir -p $WT/supabase/.temp && cp supabase/.temp/*-version supabase/.temp/storage-migration $WT/supabase/.temp/   # or a reset there rebuilds storage with another version, and every upload fails (42P10)
grep -c '127.0.0.1:54321' $WT/SwimChapterApp/.env    # MUST be ≥1
```

Three env files, not two: `supabase functions serve --env-file supabase/functions/.env` from
the worktree fails with `ENOENT` until the third is copied (2026-09-12), and the drivers'
preflight then reports "edge functions not served".

**Check that grep.** Copying a cloud-pointed env into a worktree aims your drivers at
**production**.

```bash
cd $WT/SwimChapterAdmin && npm install
cd $WT/SwimChapterApp   && npm install
cd $WT/.claude/skills/run-ui-playwright/drivers && npm install    # playwright-core — the drivers dir has its own package.json
npm ci --prefix $WT/tools/eslint    # the pre-commit comment check refuses every commit without it
```

Four installs, not two. Run them in the background — the app's takes minutes — and do
DB-free work meanwhile.

**Claim a non-default port** if a sibling may hold 3000 / 8081:

```bash
npm run dev -- -p 3100                       # admin
npx expo start --web --port 8082 < /dev/null   # app — </dev/null stops the keypress wait. NOT CI=1: that also turns
                                               # Metro's file watcher OFF, so every driver run tests a frozen bundle (§7.253)
supabase functions serve --env-file supabase/functions/.env --no-verify-jwt   # only ONE of these can run per stack
```

At startup record each owned listener's port, PID, command, start time and exact
physical app directory in the private checkpoint or WORKTREE.md. Use `lsof -nP -iTCP -sTCP:LISTEN`,
`ps -p <pid> -o lstart=,command=` and `lsof -a -p <pid> -d cwd`. Exclude secrets.
Never claim an existing listener. Recheck all fields at shutdown.

**`verify-app-auth` cannot run on 8082 at all** — its auth links only redirect to `localhost:8081`
(§7.268). Run it when you can hold :8081.

`drivers/lib.mjs` already reads `ADMIN_URL` / `EXPO_URL`, so **no driver needs editing** —
and do not edit it; it is shared with every worktree.

**The shared database has ONE owner at a time, and ownership is a sentence, not a state.**
Write in the brief which session owns it. Do not run a driver (each one `db reset`s) until
the user has said the DB is yours; say plainly when you are done with it, so it can go back.
**While a driver runs against your dev server, do not edit the files it serves** — Next
hot-reloads a half-applied cut straight into the test. Prepare the next stage's new files
(nothing imports them yet) while you wait; touch the page after.

**Inside a worktree session the sandbox refuses** `git -C <root> …`, `git push … :main`, and
any compound shell line it cannot prove is not git (a `$var` before `sed`, a `docker` format
string, a heredoc that mentions git). Keep shell lines plain and single-purpose; put
multi-step edits in a script file and run that.

**Do NOT give the worktree its own database** by editing `project_id` or the ports.
`config.toml` is **tracked**: per-folder values are one `git add -A` from being committed and
one `git checkout` from being clobbered.

**If a plan doc exists**, copy it in so the worktree can commit it with the work:
`cp docs/plans/<PLAN>.md $WT/docs/plans/`.

---

## 5. Write `WORKTREE.md` — the ownership brief

At the worktree root. **Gitignored on purpose**: two worktrees cannot own one tracked path,
and committing it makes every sibling's `git merge main` fail with *"untracked working tree
files would be overwritten"*.

Fill the **I own** list from the plan, and **I must NOT touch** from the siblings' briefs
plus the always-shared files.

```markdown
# Worktree — <short task name>

**Branch:** <branch> · **Base:** main @ <sha> · **Started:** <date>
**Plan:** docs/plans/<PLAN>.md · **Backlog:** <section> → <item>

## I own
- `supabase/` — **NO** / **YES**    ← YES only if a migration is genuinely in flight here
- <paths only this worktree may edit>

## I must NOT touch
- `HANDOVER.md`, `PRD.md`, `BACKLOG.md` — written from the root checkout at close
- `drivers/lib.mjs`, `supabase/config.toml` — shared with every worktree
- `lib/lessonDates.ts`, the three copies of `attendanceCompleteness.ts` — duplicated
  byte-identical across projects (`docs/ARCHITECTURE.md` §6)
- <anything a sibling's WORKTREE.md claims>

## Fixture prefix
`wt-<name>-` — every row I insert uses it; the teardown deletes by it.

## To graduate at session close (from the ROOT checkout, on main)
- (add findings here as you hit them — trap → a check, consequence → the plan,
   unbuilt idea → BACKLOG, behaviour → PRD)
```

That last section is why a worktree can safely be forbidden from editing the living
documents: findings are **collected here and written later, from `main`**. `/worktree-close`
copies this file to **`docs/handoff/<name>.md` and pushes it to `main`** before the worktree
is removed; `/update-docs` reads and deletes it. Keep the section current as you go — it is
the only thing that crosses to the root session.

---

## 6. Tell the user where they stand

- Which worktree, which branch, which base.
- **Whether a migration was landed first**, and its filename if so.
- Which ports are theirs.
- What the brief says they own, and what a sibling already owns.
- Use `/commit-review` per local commit. Release only through `/deploy` when authorised.

---

## While the worktree is running

Not this skill's job, but say it once at the end so it is not discovered late:

- **Never reset the database** while a sibling is running. Announce first if truly needed.
- **`git status` BEFORE `git commit`** — a sibling can move `HEAD` between your checkout and
  your commit (§7.56).
- **Stage explicitly, never `git add -A`** — sibling worktrees and the user's editor leave
  changes that are not yours.
- **New fixture? Write its teardown in the same commit** (`drivers/check-teardowns.sh`).

Close with **`/worktree-close`**, which must run *before* `/update-docs`.
