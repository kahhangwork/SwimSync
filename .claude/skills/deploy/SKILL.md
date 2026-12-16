---
name: deploy
description: Verify the SwimSync deploy SEQUENCE before shipping, then ship in order. Use whenever you are about to deploy a change to production — a migration, the billing engine / an edge function, the web apps, or any mix. It classifies what is changing, derives the correct order (migrations → engine/functions → apps, apps to main LAST), and HARD-GATES the app push behind "the backend it depends on is already live on prod". Built to prevent the recurring mistake of pushing apps to main before their migration is on prod (§7.60, §11.9).
---

# deploy — check the sequence, then ship

**One rule, and it is the whole point of this skill:**

> **Backend goes to prod FIRST (migrations → engine → edge functions), the web
> apps go to `main` LAST.** `git push … :main` **IS** the app deploy — Vercel
> builds both sites from `main` the moment you push. So if the new UI reads a
> column, RPC, or table the production database does not have yet, pushing apps
> first breaks production for every user until the migration catches up.

This has gone wrong **more than once** (§11.9 — two worktrees shipped apps ahead
of their migration; and again when the parent Billing page shipped reading
`cancel_extension_days` before that column was on prod). The mistake is invisible
from inside the app deploy — a push succeeds, the bundle greps clean — and only
`supabase migration list --remote` reveals it. This skill runs that check as a
**gate**, not an afterthought.

**Do not skip to `git push`. Walk the steps. The gate before the app push is the
skill.**

---

## Step 0 — Preflight

```bash
git -C . fetch origin
git status --short                 # working tree state
git rev-parse --abbrev-ref HEAD    # which branch
git log --oneline origin/main..HEAD   # commits NOT yet on main (the app deploy set)
git log --oneline -5 origin/main      # what is already on main = live for web apps
scripts/check-repo-invariants.sh      # CI's repo-invariants, BEFORE the push — exit 0 or stop (§7.411)
```

- **`git log origin/main` is the honest answer to "what's live for the web apps"** —
  never a SHA written in prose (§7.60). Trust the command.
- **EVERY push, whatever the deploy class: `scripts/check-repo-invariants.sh` on the branch
  being pushed — exit 0 or stop.** It runs each `run:` step of CI's `repo-invariants` job, read
  from `ci.yml` itself. CI runs them only after the push, when the apps are already live — an
  app-only push with a driver edit went red that way twice in two days (§7.411); and once
  `db push` has applied a migration it can never be edited to fix a red (§7.354). Run it on the
  branch you push, not a sibling — 2026-12-12 ran it on the migration branch and pushed the other.
- If the working tree is dirty with changes that belong in this deploy, commit
  them first (`/commit-review`). This skill deploys **committed** work.
- **Worktree?** A worktree never authors a migration, and splitting one change
  across worktrees splits its deploy so no worktree sees the whole of it (§11.9).
  If a migration is part of this change, deploy it from the **root checkout** and
  land it on prod **before** the first app branch reaches `main`.

---

## Step 1 — Classify what is changing

Look at the change set you are about to ship (default range: `origin/main..HEAD`;
if those are already pushed, use the feature commits since the last deploy):

```bash
git diff --stat origin/main..HEAD
```

Sort the changed paths into the four surfaces — each has its **own** deploy
mechanism, and a `git push` carries only the last one:

| Surface | Paths | How it deploys | Verify it landed |
|---|---|---|---|
| **Migrations** | `supabase/migrations/*` | `supabase db push --yes --remote` (after `--dry-run`) | `supabase migration list --remote` → `remote` filled, **0 pending** |
| **Billing engine** | `supabase/functions/generate-invoices/core.ts` (behaviour) | `supabase functions deploy generate-invoices --yes` | grep the served bundle for a new string (§7.31/§7.51) |
| **Other edge functions** | `supabase/functions/<name>/` | `supabase functions deploy <name> --yes`, **one at a time** | `supabase functions list`, then bundle grep |
| **Web apps** | `SwimSyncApp/`, `SwimSyncAdmin/` | **`git push origin <branch>:main`** (Vercel) | served-bundle grep on the live URL |

Notes that decide whether a surface is really in play:
- **A comment-only `core.ts` change needs NO engine deploy** — the transpiled
  bundle is identical. Confirm the change is behavioural before planning an engine
  step. (Same logic for any function: no behaviour change ⇒ no deploy.)
- **A migration that only ADDS** (a column, a table, a new function) is far safer
  to have land late than one that DROPS or narrows — but "safe late" is a property
  of that migration, never of the mistake (§11.9). Order it first anyway.
- **A dropped/renamed column is the sharp case**: the still-deployed bundle's
  `.select()` calls name it and 400 for the whole window. Keep the window short and
  check the client `.select()` lists as carefully as the RPC signatures (§7.145, §11.10).

---

## Step 2 — The cross-check that catches THE bug

**Before anything ships, answer this explicitly:** does the **app** diff read any
DB object (column, RPC, table, policy) that **only exists after** a migration in
this same change set?

```bash
# List the new/changed DB identifiers in the pending migration(s):
git diff origin/main..HEAD -- supabase/migrations | grep -iE '^\+.*(ADD COLUMN|CREATE (TABLE|FUNCTION|POLICY)|CREATE OR REPLACE FUNCTION)'
# ...then grep the app diff for each new name (column / rpc / table):
git diff origin/main..HEAD -- SwimSyncApp SwimSyncAdmin | grep -iE '\+.*(<name1>|<name2>|\.rpc\(|\.select\()'
```

If the answer is **yes** (e.g. the Billing page now selects a new column), then
the migration is a **hard predecessor**: it MUST be confirmed on prod before the
app push, no exceptions. This is the exact dependency the recurring mistake
ignores. Write it down as the first gate.

---

## Step 3 — Print the ordered plan, then execute top-down

State the plan back before running it — the order is the deliverable:

```
1. Migration(s) → prod        (if any)   [db push → migration list --remote]
2. Engine / edge functions → prod (if any) [functions deploy → bundle grep]
3. ── GATE: backend confirmed live on prod ──
4. Apps → main                (the git push that Vercel deploys)
5. Post-deploy verification   (served-bundle grep on the live URL)
```

Skip any step whose surface is not in the change set. If ONLY apps changed (no
migration, no engine, no function), there is no backend to wait on — steps 1–3
are empty and you go straight to the app push. Say that explicitly so "no gate
needed" is a decision, not an omission.

**Then unlock the deploy hook — once, after the plan is printed:**

```bash
.claude/hooks/require-deploy-skill.sh mark <sha>    # <sha> = the tip being deployed (default HEAD)
```

`require-deploy-skill.sh` is a PreToolUse hook (user's rule, 2026-12-11): it blocks
Claude's `git push … main`, `supabase functions deploy` and `supabase db push
--remote` unless this skill marked the commit. The mark lasts 2 hours and covers the
marked commit and its ancestors (a migration commit pushed first is an ancestor).
Push a NEWER commit and the hook blocks again — re-run the skill's steps, then
`mark` the new tip. **Never run `mark` outside this skill**: the hook exists because
a session mirrored these steps instead of invoking `/deploy`. The user's own `!`
commands are never gated.

### 3a. Migrations → prod (if any)

Migrations do NOT ride a git push. Land the migration commit on `main` first
(it is the root checkout's to push — §7.55), then:

- **Rehearse the rollback FIRST** (§7.93): apply UP, apply the committed `DOWN`,
  diff every touched function with `pg_get_functiondef()` **byte-identical**, re-run
  the pre-migration test file under the rolled-back schema, re-apply UP. A committed
  DOWN that has never run has hidden bugs (§7.92). Budget ~10 min / 3 `db reset`.
  **Run a multi-statement file through psql, never `supabase db query -f`** (one statement only — §7.404):
  `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -v ON_ERROR_STOP=1 < <file>.sql`,
  then ASSERT the DOWN's effect (a `pg_get_functiondef` md5, a `pg_trigger` count) before trusting a test run.
- Then push to prod. **You may need to run this yourself** — the sandbox often
  blocks `supabase db push`; run it with a leading `!` in the prompt, or via a
  terminal, and paste the output back. A `!` shell cannot answer v3's confirmation
  prompt, which is why the push carries `--yes`.

  ```
  supabase db push --remote --dry-run     # lists ONLY this branch's new migrations, or do not push
  supabase db push --yes --remote
  supabase migration list --remote        # THE FACT: remote column filled, 0 pending
  ```

- **CLI v3 (2026-12-11): a bare `supabase db push` migrates the LOCAL database** and
  "succeeds" — prod is untouched. v3 targets the local stack unless `--remote` is given,
  for `db push`, `migration list`, `db dump`, `db query`. Read the stderr `Target:` line,
  never the exit code. `functions deploy/list` and `secrets` are hosted-only and target
  prod either way.
- **v3 asks before changing prod and the default answer is No**; a non-interactive shell
  cannot answer, so the commands here carry `--yes`. `--yes` is allowed ONLY in this
  skill's two forms — `db push --yes --remote` and `functions deploy <name> --yes` — and
  only after the user approved THIS deploy in chat. **Never** `--yes` on `db reset`,
  `migration repair` or `secrets`; never `db reset` with `--remote`/`--linked`/`--db-url`.
  Deploy only from a clean tree (`git status --short supabase/` empty).

- **The `pgdelta` certificate stack trace is NORMAL output**, printed alongside
  `Finished supabase db push` many times now — it is not an incident (§7.49). The
  proof is `migration list --remote`, never `db push`'s own output.
- **If the migration touched privileges (a new function/table/policy, a GRANT/REVOKE):
  take the remote grant dump** — the only honest check (§7.39, §11.7). Local and
  cloud disagree by construction (the cloud grants `anon` EXECUTE on new functions;
  local does not):

  ```
  supabase db dump --remote -f /tmp/remote_dump.sql
  # confirm no anon/PUBLIC EXECUTE on this change's new functions:
  grep -iE '<newfn>' /tmp/remote_dump.sql | grep -iE 'grant|revoke'
  ```

### 3b. Engine / edge functions → prod (if any)

```
supabase functions deploy generate-invoices --yes    # or <name>, ONE at a time
supabase functions list                               # confirm the new version
```

- **Never `functions deploy` without a function name** — a nameless deploy ships EVERY
  function from this tree, the billing engine included.

- **A 200 proves nothing.** Grep the served bundle for a user-visible string only
  the new build has (§7.31/§7.51).
- A transient TLS / bundling error on the first deploy has happened — **retry once
  before diagnosing** (§11.37).

### 3c. ── THE GATE ── (do not cross until this is true)

Before pushing apps to `main`, assert **all** of:

- [ ] `supabase migration list --remote` shows **0 pending** — every migration this
      app change depends on is already on prod. *(This one check would have caught
      the recurring mistake.)*
- [ ] Any engine/function this app change depends on is deployed and bundle-grep
      confirmed.
- [ ] Grant dump clean (if privileges changed).

If any box is unchecked, **STOP** — deploying the apps now breaks prod. Finish the
backend steps first.

### 3d. Apps → main (LAST)

```bash
git push origin <branch>:main      # fast-forward only — REJECTS if a sibling pushed first
git -C <root> merge --ff-only origin/main
```

Push **branch-to-branch** (`<branch>:main`), never by checking out `main`. The
fast-forward-only push is the safety property — it fails loudly instead of merging
work you have not seen.

**Several commits or branches to land? One push per command, and prove each one
moved `main` before the next** (2026-11-12):

```bash
git push origin <sha-or-branch>:refs/heads/main      # never -q — the error is the evidence
git ls-remote origin refs/heads/main                 # must now print <sha>
```

- On 2026-11-12, three pushes chained in one loop each returned `failed to push some
  refs` while every one was a valid fast-forward; the same pushes run one per command
  all succeeded. **Cause unknown** — `-q` hid the rejection reason, and no push hook
  exists. If it recurs, keep the full error and turn the cause into a check
  (`/update-docs` Step 4); do not guess one here.
- **Never delete a branch until its tip is proven on `main`.** The same run chained
  `git branch -D` after the failed pushes and deleted branches whose commits were on
  no remote (recovered by SHA). Delete only after:

  ```bash
  git fetch origin && git merge-base --is-ancestor <branch> origin/main && git branch -d <branch>
  ```

  Use `-d`, not `-D`: `-d` refuses an unmerged branch, which is the check you want.

---

## Step 4 — Post-deploy verification

- **Web apps: run `scripts/watch-deploy.sh` under the Monitor tool — never a
  hand-written polling loop.** Each output line is one event, so the user hears
  "deployed" the moment Vercel finishes and CI as a separate, later line:

  ```
  Monitor  command: scripts/watch-deploy.sh <sha> --expect https://swimsync.sg/ '<string only the new build has>'
           timeout_ms: 1800000
  ```

  **Tell the user the moment the `DEPLOY`/`LIVE` lines arrive** — do not wait for
  `CI`. Lines start `DEPLOY · LIVE · CI · FAIL`; every exit prints one. Then, for a
  data-reading change, load the affected page against prod: a green build is not
  proof it works against prod data.

  *Why a script (2026-11-16):* two improvised watchers failed silently in one
  session — one gated the deploy report behind CI (the user waited long after the
  apps were live), one passed a short sha to `gh run list --commit`, which returns
  `[]` with exit 0, so "query is broken" looked exactly like "still running". The
  script resolves the full sha, treats "found nothing" as a FAIL after a short
  grace period, and has a deadline on every phase. **If you must watch something it
  does not cover, run the query once in the foreground first and make empty output
  exit the loop.**
- **Any OTHER run, by id — a nightly, a later CI run, a re-run: `scripts/watch-run.sh
  <id> [<id>…]`. Never an inline loop in a Monitor command.** Monitor commands run in
  **zsh**, where `for id in $LIST` does not split (§7.340): on 2026-11-18 an inline
  watcher passed two ids as one argument, its `|| echo query-failed` fallback read as
  "still running", and it sat silent while both runs went green. The script is bash,
  takes one id per argument (a space-joined string is refused as `BROKEN`), prints
  `BROKEN` after 3 failed queries and `TIMEOUT` past `--deadline` (180 min). A nightly
  (~2 h) outlives Monitor's 30-min cap — run it with **Bash `run_in_background`**
  (one notification on exit).
- **Migrations:** `supabase migration list --remote` remote filled, 0 pending (again,
  from the linked project, not memory).
- **Engine/functions:** served-bundle grep.

Report: what deployed, in what order, each verification that passed, and anything
left (a follow-up deploy, a manual step).

---

## The failure modes this skill exists to stop

- **Apps before migration** (§11.9, and the `cancel_extension_days` repeat): the app
  push succeeds, the bundle greps clean, and prod breaks silently on a missing
  column/RPC. Only `migration list --remote` shows it. → Step 3c gate.
- **"A git push deployed everything."** It deploys the web apps ONLY. Not the
  migration (`db push`), not the edge function (`functions deploy`). → Step 1 table.
- **"`db push` said Finished, so it applied."** The `pgdelta` stack trace prints next
  to `Finished` and means nothing. → `migration list --remote` is the fact.
- **"200 / green build, so it's live."** Grep the served bundle for a new string. → Step 4.
- **A silent watcher.** A hand-rolled loop whose query matches nothing waits forever
  and says nothing, and one that waits for CI hides a deploy that finished long ago.
  → Step 4, `scripts/watch-deploy.sh` under Monitor; a run by id → `scripts/watch-run.sh`.
- **Privilege drift** local-vs-cloud: `anon` silently keeps EXECUTE on a new function
  on the cloud. → Step 3a grant dump.
- **Rollback that was never run:** a committed DOWN with valid-looking SQL that
  silently drops safety refusals (§7.92). → Step 3a rehearsal.

## Relationship to the other skills

`/commit-review` reviews and commits, then hands the push to **this** skill — every
push to `main` goes through `/deploy` since 2026-12-11 (hook-enforced, §7.409), app-only
and docs-only included. For those the plan is short: no backend, no gate, the push.
With a **backend** piece it wraps the git push in the migration/engine sequencing and
the gate. When both apply, commit first (`/commit-review` lands the
migration commit on `main`), then run `/deploy` to push the migration to prod and
sequence the rest. `docs/DEPLOYMENT.md` §11 holds the worked deploy records; this
skill is the checklist those records follow.
