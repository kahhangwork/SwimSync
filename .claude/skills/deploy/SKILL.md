---
name: deploy
description: Verify the SwimSync deploy SEQUENCE before shipping, then ship in order. Use whenever you are about to deploy a change to production — a migration, the billing engine / an edge function, the web apps, or any mix. It classifies what is changing, derives the correct order (migrations → engine/functions → apps, apps to main LAST), and HARD-GATES the app push behind "the backend it depends on is already live on prod". Built to prevent the recurring mistake of pushing apps to main before their migration is on prod (§7.60, §11.9).
---

# deploy — check the sequence, then ship

**One rule, and it is the whole point of this skill:**

> **Backend goes to prod FIRST (migrations → engine → edge functions), the web
> apps go to `main` LAST.** `git push … :main` **IS** the app deploy — the web
> host builds all three sites from `main` the moment you push. So if the new UI reads a
> column, RPC, or table the production database does not have yet, pushing apps
> first breaks production for every user until the migration catches up.

This has gone wrong more than once (§11.9). The hook checks migration versions before the app push.
You still need to verify functions, grants and release CI. **Walk the steps in order.**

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
- **EVERY push, whatever the deploy class: `scripts/check-repo-invariants.sh` on the branch being pushed — exit 0 or
  stop.** CI runs the same steps only after the push, when the apps are already live (§7.411), and a migration
  applied by `db push` can never be edited to fix a red (§7.354). Run it on the branch you push, not a sibling.
- **A schema change is in the set? Also run `scripts/check-db-types.sh`** — it is not in that script, and CI runs it
  after the sites have deployed (§7.350).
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
| **Web apps** | `SwimChapterApp/`, `SwimChapterAdmin/`, `SwimChapterDocs/` | **`git push origin <branch>:main`** ([web hosts](../../../features/deploy.md#the-two-web-hosts)) | `/build.txt`, then a served-bundle grep on the live URL |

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
git diff origin/main..HEAD -- Swim{Chapter,Sync}{App,Admin} | grep -iE '\+.*(<name1>|<name2>|\.rpc\(|\.select\()'
```

If the answer is **yes** (e.g. the Billing page now selects a new column), then
the migration is a **hard predecessor**: it MUST be confirmed on prod before the
app push, no exceptions. This is the exact dependency the recurring mistake
ignores. Write it down as the first gate.

---

## Step 2a — Preview the product release

Use [the release runbook](../../../docs/RELEASES.md) for setup and recovery.
Run `node scripts/release.mjs` at the candidate HEAD before unlocking the deploy.
It reads remote tags without writing. Default to patch. Recommend minor for a new
capability or major for an incompatible change and explain why in the deploy plan.
Only pass `minor` or `major` instead when the user selects it. Retain the preview
JSON for Step 5 in a private temporary file. Print and retain its absolute path. A skip still goes through all applicable deployment gates.

If uninitialised, stop for the explicit baseline procedure. For an urgent fix
before activation, follow the runbook’s deferral procedure only with explicit
user approval. Every existing deployment and verification gate still applies.
Compare the listed surfaces with Step 1. Include every change since the last
release in verification, even when it was deployed in an earlier partial attempt.
Include dependent bundles and changed function settings in Step 3. For example,
`package-emails` imports `generate-invoices/dates.ts`. Check changed JWT settings
against production. Reconcile differences first. Never redeploy unchanged functions
just to get a tag.

Before marking, confirm [release verification](../../../01_SESSION_WORKFLOW.md#release-and-milestone-verification)
for the complete candidate and all mandatory checks in this skill. Include the
post-deployment regression plan and any dispatch authority in the ordered plan.

## Step 2b — The release's pull request: green BEFORE anything goes live

One per release (user, 2026-12-24). GitHub's checks on `main` only start once the sites are deploying, so this is where a red
still costs nothing. Skip it only for a documents-only push, or for an urgent fix when the user says so. State the skip.

```bash
git fetch origin && git merge-base --is-ancestor origin/main <sha>    # exit 0, or merge main in first and start again
git push origin <branch>                                              # the release branch, never main
gh pr create --base main --head <branch> --title "<release>" --body-file <notes>
gh run list --commit <sha> --workflow CI --event pull_request --json databaseId,conclusion
scripts/watch-run.sh <id>                                             # background terminal
gh pr view <n> --json headRefOid,mergeStateStatus                     # headRefOid must be <sha>
```

- **Stop unless that CI run succeeded on `<sha>`, the exact commit going live.** A new commit means a new run.
- **Run the first line again right before the first production change** (`db push` or `functions deploy`). If `main` moved
  meanwhile, the final push would be refused with the backend already live. Merge `main` in and start again.
- An authorised full browser run goes beside it: `gh workflow run ui-drivers.yml --ref <branch>`. It still needs the user's yes.
- **Never merge it on GitHub**, by button or `gh pr merge`: that deploys the apps before the database and lands a commit nobody
  tested. Step 3d's push lands `<sha>` itself, and GitHub then marks the pull request merged.
- An unreleased security fix is public from the moment its branch is pushed. Ask the user how to ship it first.

## Step 2c — Compare bills before a billing release

Before any production change, classify the full range from the verified live release,
including pending backend changes. Check [the billing paths](../../../scripts/lib/billing-paths.txt)
and [S1](../../../docs/plans/COMMENT_PURGE_PLAN.md) for indirect effects. Include changes to
attendance, assignments, claims, bookings, prices, payments, packages, credits, pay or
Accounting even if a path is missing from the list. Treat uncertainty as billing work.

For every billing release run `scripts/compare-billing.sh` on the published, reviewed branch
in a background terminal and poll it to completion. Save the printed run ID. Resume or
collect the same result with `scripts/compare-billing.sh --run <run-id>` in the deploying
checkout at that exact commit. For a migration staged on local main, collect it this
way from the root. Record any approved differences there too. Each checkout has its own evidence.
[Comparison procedure](../../../docs/TESTING.md#release-billing-comparison).
Confirm the remote live tag represents the installed billing code and migrations first.
Stop on an unverified baseline or a partial deployment. A PR waiver never waives this check.
An unpublished security fix must stay private. Hold deployment until an authorised comparison
is possible.

- Identical results allow the remaining checks to continue.
- Show every difference to the user. Stop on any unexpected result. For intentional changes
  only, obtain explicit user approval of this exact report before recording it with
  `scripts/compare-billing.sh --approve <digest>`. Approval does not authorise release.
- A missing, incomplete, expired or stale comparison blocks deployment. Repeat after any
  change to the candidate, main or live release. No manual acceptance of a failed run.

Keep both engine runs, database checks, independent verification and targeted coverage.
Follow a billing freeze while `scripts/billing-freeze.txt` exists. The December 2026 freeze ended on 1 January 2027. The comparison covers a sample school.
Require separate evidence for scenarios outside the sample, especially missed-lesson
charges and referral discounts.

The runner compares like modes across releases. It cannot clear a switch between
modes. Compare the modes separately before activation. Review new financial fields
and supply separate checks when the snapshot does not cover them.

## Step 3 — Print the ordered plan, then execute top-down

State the plan back before running it — the order is the deliverable:

```
1. Migration(s) → prod        (if any)   [db push → migration list --remote]
2. Engine / edge functions → prod (if any) [functions deploy → bundle grep]
3. ── GATE: backend confirmed live on prod ──
4. Apps → main                (the git push that deploys the sites)
5. Post-deploy verification   (served-bundle grep on the live URL)
```

Skip any step whose surface is not in the change set. If ONLY apps changed (no
migration, no engine, no function), there is no backend to wait on — steps 1–3
are empty and you go straight to the app push. Say that explicitly so "no gate
needed" is a decision, not an omission.

**Then unlock the deploy hook — once, after the plan is printed:**

```bash
.claude/hooks/require-deploy-skill.sh mark <sha>    # <sha> = the tip being deployed (default HEAD)
.claude/hooks/require-deploy-skill.sh mark --billing <sha>    # a release you classed as billing by hand in Step 2c
```

The active hook blocks the agent's push to `main`, `functions deploy` and `db push --remote` without this mark. It lasts 2 hours
and covers the marked commit. A billing release must land as the exact tested tip in one push.
Use `--billing` whenever Step 2c found billing work, even if no listed path matched. The mark then needs a comparison.
Only a non-billing release can push an ancestor on its mark. A changed main requires a fresh mark.
Before each production command the hook reads the remote again. It refuses if main or the
`swimsync-live` tag moved since the mark, if the marked billing comparison expired or was
replaced or if the remote cannot be read. Fetch, reassess the release and mark again. Output redirection such as `2>&1` is
accepted to a plain path outside `supabase/`. Pipes and chained commands are refused.
Keep logs outside the checkout: an untracked file blocks the next billing command.
Put the literal function name straight after `functions deploy`.
For a newer tip repeat the applicable checks and mark the new tip.
Run production commands directly from the verified checkout without `cd` or
`--workdir`. For emergency recovery use a fresh, approved revert commit with all
checks. If main has already moved, reconcile live state and repeat verification
before a separately authorised redeploy. Never unlock an older checkout.
**Run `mark` as its own call, and never outside this skill.**

### 3a. Migrations → prod (if any)

Each migration must already be committed on local main in the root checkout (§7.55).
A Git push deploys apps. Never push a mixed range to publish the migration first.
For an authorised grouped release, compare the dry run against **every** pending
migration in timestamp order. Rehearse the sequence and rollback and confirm
compatibility with the live apps and functions at each step. Stop on an unexpected
migration or a required intermediate release. Keep expand and contract separate.
Only push apps after all backend steps and the zero-pending check.
If production advances but the Git push fails, preserve the reviewed commits,
report the deployed versions and pause dependent releases. Fetch and reconcile
the remote tip, recheck the actual production state and repeat affected checks
before resuming under release authority. Never force-push or edit applied migrations.

- **Rehearse the rollback FIRST** (§7.93): apply UP, apply the committed `DOWN`,
  diff every touched function with `pg_get_functiondef()` **byte-identical**, re-run
  the pre-migration test file under the rolled-back schema, re-apply UP. A committed
  DOWN that has never run has hidden bugs (§7.92). Budget ~10 min / 3 `scripts/db-reset.sh`.
  Run a multi-statement file through psql:
  `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -v ON_ERROR_STOP=1 < <file>.sql`,
  then ASSERT the DOWN's effect (a `pg_get_functiondef` md5, a `pg_trigger` count) before trusting a test run.
- Then push to prod. **You may need to run this yourself** — the sandbox often
  blocks `supabase db push`; run it with a leading `!` in the prompt, or via a
  terminal, and paste the output back. A `!` shell cannot answer v3's confirmation
  prompt, which is why the push carries `--yes`.

  ```
  supabase db push --remote --dry-run     # must match the approved pending set exactly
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
  only after the user approved THIS deploy in chat.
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

- **A 200 proves nothing.** Grep the served bundle for a user-visible string only
  the new build has (§7.31/§7.51).
- A transient TLS / bundling error on the first deploy has happened — **retry once
  before diagnosing** (§11.37).

### 3c. ── THE GATE ── (do not cross until this is true)

Before pushing apps to `main`, assert **all** of:

- [ ] **Zero pending migrations.** Before each push to `main`, the hook checks every outgoing migration
      version against the [production project](../../../docs/DEPLOYMENT.md) with a ten-second deadline.
      If it stops, inspect `supabase migration list --remote=cdmjeyauhxcgulhbxmsb` and resolve pending
      migrations through Step 3a. Update the hook and its test if the production project changes.
- [ ] Any engine/function this app change depends on is deployed and bundle-grep
      confirmed.
- [ ] Grant dump clean (if privileges changed).
- [ ] The release's pull request is green on this exact commit, or its skip was stated (Step 2b).

If any box is unchecked, **STOP** — deploying the apps now breaks prod. Finish the
backend steps first.

### 3d. Apps → main (LAST)

```bash
git push origin <branch>:main      # fast-forward only — REJECTS if a sibling pushed first
```

Only the root owner may fast-forward a clean root checkout on main after
confirming the remote SHA. Preserve any local commits ahead of the release.
If the histories diverge, stop and reconcile ownership and changes.

Push **branch-to-branch** (`<branch>:main`), never by checking out `main`. The
fast-forward-only push is the safety property — it fails loudly instead of merging
work you have not seen.

**Separate non-billing releases? One push per command, and prove each one
moved `main` before the next:**

```bash
git push origin <sha-or-branch>:refs/heads/main      # never -q — the error is the evidence
git ls-remote origin refs/heads/main                 # must now print <sha>
```

- Refresh the release preview, checks and mark between pushes as each push changes main.
- Chained pushes once all failed with `failed to push some refs` although each was a valid fast-forward; cause
  unknown. If it recurs, keep the full error and turn the cause into a check.
- **Never delete a branch until its tip is proven on `main`:**

  ```bash
  git fetch origin && git merge-base --is-ancestor <branch> origin/main && git branch -d <branch>
  ```

  Use `-d`, not `-D`: `-d` refuses an unmerged branch, which is the check you want.

---

## Step 4 — Post-deploy verification

- **Web apps: run `scripts/watch-deploy.sh` in a background terminal (Claude Monitor) — never a
  hand-written polling loop.** Each output line is one event, so the user hears
  "deployed" the moment all three sites serve the commit and CI as a separate, later line:

  ```
  Monitor  command: scripts/watch-deploy.sh <sha> --expect https://app.swimchapter.com/ '<string only the new build has>'
           timeout_ms: 1800000
  ```

  `--expect` refuses text an earlier commit of the same push already had. For a grouped release leave it out, and grep both served bundles for the
  full commit SHA plus one new string yourself (on the admin site the SHA is in the `(admin)/layout` chunk, which the login page doesn't load).

  **Tell the user the moment the `DEPLOY`/`LIVE` lines arrive** — do not wait for
  `CI`. Lines start `DEPLOY · LIVE · CI · FAIL`; every exit prints one. Then, for a
  data-reading change, load the affected page against prod: a green build is not
  proof it works against prod data.

  **If you must watch something the script does not cover, run the query once in the foreground first and make empty
  output exit the loop.**
- **Any OTHER run, by id — a nightly, a later CI run, a re-run: `scripts/watch-run.sh
  <id> [<id>…]`. Never an inline loop in a Monitor command** — Monitor runs zsh, and no hook reads its commands
  (§7.340). A nightly (about 20 min on five runners) can outlive Monitor's 30-min cap — run it with **Bash `run_in_background`**.
- **Migrations:** `supabase migration list --remote` remote filled, 0 pending (again,
  from the linked project, not memory).
- **Engine/functions:** served-bundle grep.

## Step 5 — Record the verified release

For an approved deferral, report activation pending and leave all tags untouched.
For a non-skipped, non-deferred product deployment, complete the preview with evidence from
Step 4 and draft the customer summary and guide impact as described in
[the release runbook](../../../docs/RELEASES.md). Run
`node scripts/release.mjs publish "<retained absolute proof path>"` once after all affected surfaces
are verified and origin/main is the exact candidate. This includes backend-only
releases. A partial, superseded or unverified deploy must remain untagged.
Recheck the version endpoint after the cache interval. Report any mismatch
separately from deployment success. Never bump again to repair a failed check.

Check critical affected routes and services without mutating production data.
Follow the [post-deploy nightly policy](../../../01_SESSION_WORKFLOW.md#post-deploy-nightly).
Track regression separately from deployment and push CI.

Report: what deployed, in what order, each verification that passed, and anything
left (a follow-up deploy, a manual step).

---

## Relationship to the other skills

`/commit-review` reviews and commits, then hands the push to **this** skill — every
push to `main` goes through `/deploy` since 2026-12-11 (hook-enforced, §7.409), app-only
and docs-only included. For those the plan is short: no backend, no gate, the push.
With a **backend** piece it wraps the git push in the migration/engine sequencing and
the gate. When both apply, commit first (`/commit-review` lands the
migration commit on `main`), then run `/deploy` to push the migration to prod and
sequence the rest. `docs/DEPLOYMENT.md` §11 holds the worked deploy records; this
skill is the checklist those records follow.
