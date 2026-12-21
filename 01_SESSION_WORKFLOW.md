# SwimSync — Session Workflow

**What to type, and when.** This is a cheat sheet for the *skills*, nothing else — it is
deliberately the shortest document in the repo. What each skill does in detail lives in
`AVAIL_SKILLS.md`; how the product works lives in `PRD.md`.

_Last updated: 2026-12-19_

---

## Using Claude or Codex

For explicit [parallel-build](.claude/skills/parallel-build/SKILL.md) the local loop stops
after each reviewed atomic commit until integrated verification. Shipping steps below
apply only with release authority. Only explicit user approval groups releases.

The loop below shows Claude syntax. In Codex use `$session-start`, `$commit-review`,
`$update-docs` and the same prefix for each project skill. Both agents use the same
handover and rules. When switching mid-task, tell the next agent the branch, author,
outstanding checks and uncommitted work. Keep one writer per checkout.

Start Codex in the intended checkout. On first use or after hook changes, open `/hooks`
in Codex CLI, inspect and trust the four project Bash checks. Untrusted hooks are skipped.
Run `bash scripts/test-agent-setup.sh` to check the files independently of runtime trust.

The author uses the other CLI for review. Sign in to both CLIs for cross-model review.
Keep overnight runs in Claude.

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
  ┌── build it ───────────────────────────────────────┐
  │                                                   │
  │   /run-ui-playwright   ← if it touches a screen   │
  │         │                                         │
  │         ▼                                         │
  │   /commit-review       ← reviews, commits,        │   ⟲ repeat this block
  │                          AND pushes to main          once per change
  │                                                   │
  └───────────────────────────────────────────────────┘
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
| **`/run-ui-playwright`** | To see a change working in the real UI, not just in tests | As needed |
| **`/commit-review`** | Every time a change is finished. Reviews it and commits it, **then hands the push to `main` to `/deploy`** (hook-enforced, §7.409). Already worktree-safe — there is no separate worktree-commit step | **Per change** |
| **`/worktree-close`** | When the worktree's work is done — **before `/update-docs`** | Per worktree |
| **`/update-docs`** | Near the end, after the code has shipped. **From the root checkout** | Once |
| **`/session-close`** | Last thing before you close the terminal | Once |

---

## Four things that are easy to get wrong

**① Shipping is per change, not per session.** `/commit-review` carries each change all the
way to `main`. Do not save up three changes and push them together — `main` moves under you
when other worktrees are running, and a big rebase is far worse than three small ones.

**② `/update-docs` is not the same as documenting a feature.** If a change alters *what a
user can do*, its `PRD.md` and `BACKLOG.md` updates go out **in the same push as the code**
— `/commit-review` asks you about this. `/update-docs` at the end is the *reconciliation*:
the session log, next steps, test counts, drift between documents.

> This is the one that has actually bitten. A feature once went live while `BACKLOG.md`
> still listed it as unbuilt, because its docs were deferred to "later" and later never
> came.

**③ `/session-close` does not write documentation.** It shuts things down: fixtures torn
out of the shared database, dev servers stopped, nothing left unpushed, worktree settled.
Run `/update-docs` *before* it.

**④ `/worktree-close` runs BEFORE `/update-docs`, not after.** `WORKTREE.md` is gitignored,
so it dies with the worktree — and it holds the *graduate list*, the findings that still have
to reach a check, `BACKLOG.md`, the plan and the PRD. `/worktree-close` carries
that list out; `/update-docs` then writes it, **from the root checkout on `main`** — by ONE
session: the root session if it is live (it will already have written the session entry from
your commits), else you, after `ExitWorktree` and `git pull --ff-only`, writing only what its
pass missed (`docs/WORKTREES.md` Phase 6) — because no
worktree edits the living documents. Reverse the two and you are documenting from a list that
no longer exists.

---

## Skipping steps

`/plan-with-confidence` and `/plan-review` are optional and you should skip them for small,
obvious changes — running them on a one-line fix is theatre.

`/commit-review` is **not** optional: it is the only gate between a change and production,
because a push to `main` deploys both web apps.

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
4. **Push per change, fast-forward only, `<branch>:main`.**
5. **Prefix your fixture rows and tear them down.**

Default to working in the **root checkout** on a short-lived branch. Use a worktree only
when you deliberately want a second session running at the same time.

---

## The documents, and who they are for

| Document | For | Rule |
|---|---|---|
| `01_SESSION_WORKFLOW.md` | **You** | What to type, and when. This file |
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
