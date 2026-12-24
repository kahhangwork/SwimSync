# SwimSync — Session Workflow

**What to type, when to run each skill and how to retire subagents.** Skill details live in
`AVAIL_SKILLS.md`; how the product works lives in `PRD.md`.

_Last updated: 2026-12-21_

---

## Using Claude or Codex

The loop below shows Claude syntax. In Codex use `$session-start`, `$commit-review`,
`$update-docs` and the same prefix for each project skill. Both agents use the same
handover and rules. When switching mid-task, tell the next agent the branch, author,
outstanding checks and uncommitted work. Keep one writer per checkout.

Start Codex in the intended checkout. On first use or after hook changes, open `/hooks`
in Codex CLI, inspect and trust the four project Bash checks. Untrusted hooks are skipped.
Run `bash scripts/test-agent-setup.sh` to check the files independently of runtime trust.

The author uses the other CLI for review. Sign in to both CLIs for cross-model review.
Keep overnight runs in Claude.

## Verification

Claude and Codex use the same checks for solo and delegated work. Prefer architecture, types, lint and automated tests, in that order.
Use instructions as a last resort for rules those controls cannot enforce.

### Development

- For each behavioural change, show the focused test failing without the change
  and passing with it. Run the relevant checks for other changes.
- Use [commit-review](.claude/skills/commit-review/SKILL.md) for independent cross-model
  review of every commit. Keep Git hooks and applicable specialist checks in place.
  Commit locally and continue. Ordinary changes need no full application suite,
  repository invariant sweep or additional integration verifier.
- Billing, migrations, authentication, security, permissions and data integrity
  require additional independent verification before acceptance. Use a fresh
  [read-only verifier](.claude/agents/verifier.md) on the frozen result. Retain the
  existing specialist requirements, including the billing freeze, consecutive Deno
  runs, pgTAP, grants, rollback rehearsal, type checks and migration sequencing
  where applicable. Delegation and batch size never add verification requirements.

### Release and milestone verification

Run comprehensive integrated verification once against the complete intended
release candidate or an explicitly requested milestone. Freeze the combined tree,
inspect the whole range and interactions, run applicable full suites, typechecks,
lint, repository invariants and specialist checks. Final wave integration also
requires a fresh independent verifier. A local milestone confers no release authority.

Reuse valid results. After a correction, merge or dependency change, repeat checks
whose evidence was invalidated, including affected interactions. A changed patch
needs review. Keep all mandatory pre-deployment checks, including every check that
[deploy](.claude/skills/deploy/SKILL.md) requires on the actual outgoing revision.
Only ship with authority. Report local results, production smoke checks and CI separately.

## Local UAT

By user decision on 2026-12-21, the local machine remains the development and UAT
environment. This replaces routine browser testing for changed flows. Run local
browser tests **only** when one of these conditions applies.

- an explicit user request
- reproducing or verifying a browser-specific defect
- explicit visual acceptance criteria
- a new interaction pattern without automated coverage, once per pattern
- a change to a browser driver
- an existing mandatory specialist milestone

Otherwise skip the browser, including at release or milestone verification.
No routine temporary Playwright scripts, screenshots, receipts or waivers.
Missing browser evidence outside these cases cannot block acceptance.
Run chosen tests with `scripts/browser-tests.sh <name>…`, on GitHub or this Mac as the user set it
(`--default`). Commit first: GitHub tests only what is committed. Keep an unreleased security fix on the Mac.
For required checks on the Mac use the [local browser procedure](.claude/skills/run-ui-playwright/SKILL.md#integrated-local-checks).
Keep shared-resource restrictions, driver fixture checks and assertion floors.
Production regression smoke checks remain non-destructive. Full browser regression
runs on the isolated GitHub Actions stack under the policy below.

## Post-deploy nightly

| Release | Browser regression |
|---|---|
| Documentation only | No extra run |
| Small fix or minor UI change | Use the scheduled nightly |
| Large feature or completed wave | Request a full manual nightly if not already authorised |
| Significant billing or security change | Also verify affected paths before release and request a full manual nightly |

- Never dispatch or rerun without explicit user authority. After deployment,
  confirm remote main still matches the deployed SHA. For an authorised full
  run use `gh workflow run ui-drivers.yml --ref main` once with `only` empty.
  **One full run per release:** if one passed beside the release's pull request on the exact deployed SHA, it is this run. Don't dispatch another.
  Identify the new run by ID, event, branch, time and full headSha. If main
  moved or dispatch is uncertain, reconcile before retrying. A later scheduled
  run can cover a descendant. Verify ancestry and report its actual SHA.
- Track the run URL, ID, deployed SHA, tested SHA, status and owner. Use
  `scripts/watch-run.sh <id> --deadline 360` in a background terminal.
  Other work can continue. Record pending checks at handoff. Missing, partial,
  cancelled or timed-out runs cannot prove a full pass.
- Inspect failed screenshots and logs. Separate product regressions from driver
  or infrastructure faults. Prioritise live regressions immediately and retest
  affected paths. Unrelated nightly failures do not block routine releases.
  This supersedes the completed restyle plan's driver rules. Keep the
  [December billing hold](docs/plans/COMMENT_PURGE_PLAN.md) and HANDOVER §9.
  A full manual sweep the user asked for satisfies its nightly. A single-driver run never does.

## Subagent cleanup

The main session coordinator deletes completed subagents by default once their work is accepted
and their evidence is saved outside the child thread. Keep the main chat. Respect
explicit retention requests. This policy applies only to children the coordinator
created for this session, including general-purpose agents. It grants no permission to delegate or to clean up older sessions.

| Role | Earliest cleanup point |
|---|---|
| Explorer | Useful findings and source references are incorporated. |
| Engineer | Changes are accepted, checks recorded and no further assignment is planned. Reuse available engineers during the wave. |
| Independent verifier or commit review fallback | Record the reviewed revision, verdict, supporting checks and disposition of findings. Resolve failures first. Use a fresh verifier for each required independent pass. |
| Plan reviewer | Incorporate the revised plan and preserve risks and recommendations. |

Keep failed or blocked agents until resolution. For complex billing, security or
migration investigations, wait for verification of the whole change. Recheck
retained agents at batch boundaries and session close. Cleanup never waives a gate.

1. At dispatch record the role, task and exact child ID in the coordinator's private
   session checkpoint outside the repo. Revalidate after resuming. If Codex returns only an agent path, resolve it through read-only session
   metadata using the current parent ID and exact path. Require a unique match.
2. Immediately before deletion, confirm the ID still belongs directly to this
   coordinator and the child has finished. Check for outstanding work, uncollected
   edits, running processes and pending follow-ups. **Require zero descendants**
   including archived children. Deletion cascades. Never target a parent, sibling
   session, name, wildcard or ID supplied only by a worker.
   In Codex check the current session index read-only (locally `~/.codex/state_5.sqlite`).
   Match `threads.source` spawn metadata and `thread_spawn_edges` to the parent
   and child UUIDs. Require no edges with the child as `parent_thread_id` and
   no threads naming it as spawn parent, regardless of archive status. If the
   index is incomplete, unavailable or ambiguous, retain the child.
3. Use only a supported per-child operation. In Codex check `codex delete --help`
   for UUID support, then run `codex delete <child-uuid>` only with a TTY (Codex `tty: true`).
   Confirm only if the prompt names that exact UUID. Never bypass the prompt or
   approval controls. In Claude Code or any client without a verified individual
   operation, retain the child and report that limitation once at handoff.
   Never edit session storage directly or purge a project.
4. Verify the saved record is gone and the parent remains active. Absence from the
   live list alone can also mean archived. If identity, safety, permission, tooling
   or verification is uncertain, retain the thread where possible and report the
   reason. Report deleted, retained and unconfirmed outcomes separately.

## The loop

```
  /session-start                      ← once, at the start
        │
        ▼
  pick what to build
        │
        ▼
  /plan-with-confidence               ← optional; for anything non-trivial
        │
        ▼
  /plan-review                        ← optional; for anything risky
        │
        ▼
  /worktree-start                     ← ONLY if running a second session in
        │                                parallel. Plan FIRST — the plan is what
        │                                answers "does this need a migration?"
        ▼
  build → focused checks → /commit-review → local commit → repeat
        │
        ▼
  integrated verification             ← release candidate or requested milestone
        │
        ▼
  /deploy                             ← only when authorised. Opens the release's one
        │                                pull request and waits for its checks first
        │
        ▼
  /worktree-close                     ← if you started one. MUST precede
        │                                /update-docs — it carries the graduate
        │                                list out before the worktree is destroyed
        ▼
  /update-docs                        ← ONCE, near the end, FROM THE ROOT on main —
        │                                by whichever session holds the root. A worktree
        │                                session hands over its graduate list, or runs a
        │                                scoped pass AFTER the root's has landed
        │
        ▼
  /session-close                      ← last thing. Then close the terminal.
```

**Not using a worktree?** Skip both worktree steps — the loop is unchanged. Most sessions
should: a worktree is for deliberately running two sessions at once, and buys a solo
session nothing.

---

## When to use each

| Skill | When | Runs |
|---|---|---|
| **`/session-start`** | Beginning of a session, or picking the repo back up | Once |
| **`/plan-with-confidence`** | Before building anything non-trivial. It asks questions until it understands the task, *then* plans | Per change |
| **`/plan-review`** | After a plan exists, before building. Ranks the plan's risks and folds mitigations into it | Per plan |
| **`/prototype-ui`** | When a plan hinges on how a screen should look: 2-3 variants, side by side, you pick | Per question |
| **`/worktree-start`** | Only when running a second session in parallel. **After** planning — the plan answers its migration question | Per worktree |
| **`/run-ui-playwright`** | Follow [Local UAT](#local-uat) | Only when required |
| **`/commit-review`** | Review and commit locally | Per commit |
| **`/deploy`** | All authorised pushes to main and production deployments | Per release |
| **`/worktree-close`** | When the worktree's work is done — **before `/update-docs`** | Per worktree |
| **`/update-docs`** | Near the end, distinguishing local work from shipped changes. **From the root checkout** | Once |
| **`/session-close`** | Last thing before you close the terminal | Once |

---

## Four things that are easy to get wrong

**① A local commit leaves shipping pending.** Follow the user's release scope.
Ship per change unless a grouped release is authorised. Always use `/deploy`.

**② `/update-docs` is not the same as documenting a feature.** If a change alters *what a
user can do*, its `PRD.md` and `BACKLOG.md` updates go out **in the same push as the code**
— `/commit-review` asks you about this. `/update-docs` at the end is the *reconciliation*:
the session log, next steps, test counts, drift between documents.

> This is the one that has actually bitten. A feature once went live while `BACKLOG.md`
> still listed it as unbuilt, because its docs were deferred to "later" and later never
> came.

**③ `/session-close` does not write documentation.** It shuts things down: fixtures torn
out of the shared database, dev servers stopped, local-only commits recorded, worktree settled.
Run `/update-docs` *before* it.

**④ `/worktree-close` runs BEFORE `/update-docs`, not after.** `WORKTREE.md` is gitignored,
so it dies with the worktree — and it holds the *graduate list*, the findings that still have
to reach a check, `BACKLOG.md`, the plan and the PRD. `/worktree-close` carries
that list out; `/update-docs` then writes it, **from the root checkout on `main`** — by ONE
session: the root session if it is live (it will already have written the session entry from
your commits), else you, after leaving the worktree and confirming the verified local main, writing only what its
pass missed (`docs/WORKTREES.md` Phase 6) — because no
worktree edits the living documents. Reverse the two and you are documenting from a list that
no longer exists.

---

## Skipping steps

`/plan-with-confidence` and `/plan-review` are optional and you should skip them for small,
obvious changes — running them on a one-line fix is theatre.

Every commit goes through `/commit-review`. Every push to main goes through `/deploy`.
Never press GitHub's Merge button: it puts the sites live without the database going first.

`/update-docs` and `/session-close` are not optional either, and they are the two most
often skipped. Both are quick when the session was small.

---

## If you are working in a worktree

**Use `/worktree-start` and `/worktree-close`** — they run the sequence for you.
**[docs/WORKTREES.md](docs/WORKTREES.md)** carries the reasoning and two full worked
examples (one with a migration, one without). It exists because git separates your *files*
and nothing else: one database, one set of living documents, one `main`, one set of ports.

The five rules it comes down to:

1. **A worktree never authors a migration.** Write it in the root checkout on a `db/…`
   branch, land it on `main`, then `git merge main` to consume it. One in flight at a time.
2. **Never `supabase db reset`** while a sibling is running.
3. **No worktree edits `HANDOVER.md` / `PRD.md` / `BACKLOG.md`** — collect findings in
   `WORKTREE.md`, write them from `main` at close.
4. **When authorised, push fast-forward only, `<branch>:main`, through `/deploy`.**
5. **Prefix your fixture rows and tear them down.**

Default to working in the **root checkout** on a short-lived branch. Use a worktree only
when you deliberately want a second session running at the same time.

---

## The documents, and who they are for

| Document | For | Rule |
|---|---|---|
| `01_SESSION_WORKFLOW.md` | **You** | Skill order and subagent cleanup |
| `AVAIL_SKILLS.md` | You + both agents | What each skill does in detail |
| `CLAUDE.md` | Both agents | Claude loads it directly and Codex follows `AGENTS.md` — commands, boundaries, the rules that bite. Under 200 lines |
| `HANDOVER.md` | Both agents | The state the next session inherits — **and the index to everything below** |
| `PRD.md` | Both agents | What the product **does** — only what is built |
| `BACKLOG.md` | Both agents | What it **doesn't do yet** — nothing here exists |
| `features/<area>.md` | Both agents | One map per area; its *Gotchas* section is read before touching an unfamiliar area |
| `docs/ARCHITECTURE.md` · `docs/TESTING.md` · `docs/DEPLOYMENT.md` | Both agents | §6/§10/§12, §5, §11 — reference, read on demand |
| `docs/design/` · `docs/plans/` | Both agents | Designs of record, and per-feature plans. Read the one for the area you're changing |
| `LOCAL_DEV_GUIDE.md` | Both | How to run and test it; seed logins |

> **Read on demand, not up front.** `/session-start` reads `HANDOVER.md` and stops; it
> fetches the rest only when the task needs them. Before 2026-07-26 it read four documents
> cover to cover — ~131,000 tokens before any work began. It is now ~12,000.
