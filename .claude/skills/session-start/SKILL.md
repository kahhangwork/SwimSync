---
name: session-start
description: Get up to speed at the start of a SwimSync session — read HANDOVER.md (the index) for the state you're inheriting, then fetch only the documents the task actually needs. Use at the start of a working session, when picking the repo back up, or when the user says "get up to speed", "catch up", or "where were we".
---

# Starting a SwimSync session

**Read `HANDOVER.md`. Then stop, and fetch only what the task needs.**

`HANDOVER.md` is an index that points at everything else. Recall degrades as context grows, and stale material near
the right answer competes with it, so do not read the documentation up front.

Read `CLAUDE.md` if it is not already in context. Codex reaches it through `AGENTS.md`.

---

## Step 1 — `HANDOVER.md` — always, and usually the only thing you need

- Note `_Last updated:` so you know how fresh the state is.
- **§9 (Next steps)** is the payload: the 2–3 things to pick up next. That is usually where
  the session's work starts.
- **§3 (what works)** is the verified-state list — what actually runs end to end, as
  distinct from what the PRD *specifies*.
- **§8** holds the last two sessions in full and nothing else. Every older session is one
  row in **`docs/SESSIONS.md`** (`§8a` and `§8.n` still resolve there). Follow a row's pointer only
  if the task touches that area, and don't read the table top to bottom.
- The **"Where everything lives"** table at the top is the index. Use it in Step 2.

---

## Step 2 — Fetch what the task needs, and nothing else

Match the work to the document. Most sessions need one or two of these, not all.

| If the task involves… | Read |
|---|---|
| What the product does / a behaviour question | `PRD.md` — search it, don't read it all |
| Picking something to build, or an idea's history | `BACKLOG.md` — including **Deliberately not doing** |
| Running, testing, or seed logins | `LOCAL_DEV_GUIDE.md` |
| **Touching an unfamiliar subsystem** | **`features/INDEX.tsv` (code path → map), then that map** — its *Gotchas* section holds the traps no check can catch |
| Why something is built this way | `docs/ARCHITECTURE.md` (§6, §10, §12) |
| Adding or changing tests | `docs/TESTING.md` (§5) |
| Anything that will be deployed | `docs/DEPLOYMENT.md` (§11) |
| Billing a real month | `INVOICE_RUNBOOK.md` |
| A feature that already has a design or plan | `docs/design/`, `docs/plans/` |
| Why a shipped feature was built the way it was, and nothing else | `docs/plans/archive/`, `docs/BACKLOG_SHIPPED.md` |

**Section numbers are permanent identifiers.** An old `§7.41` resolves through `docs/GOTCHA_INDEX.md`. Never
renumber, and never add a new §7.N: a new trap becomes a check (`/update-docs` Step 4).

**Read the map before writing, not after debugging.** Several entries exist because something
shipped a real billing bug.

**The archive is history.** Open a file in `docs/plans/archive/` or `docs/BACKLOG_SHIPPED.md` only when a pointer or a question about the
past leads there, and skip both in a repo-wide search. A migration that names a plan missing from `docs/plans/` means the file of that name in the archive.

---

For a pending [post-deploy nightly](../../../01_SESSION_WORKFLOW.md#post-deploy-nightly),
recheck the recorded manual run by ID and deployed SHA. Report unresolved failures
or missing coverage separately from the scheduled nightly.

## Step 3 — Confirm you're oriented

Tell the user, in a few lines:

- **Where things stand** — the headline from §3 and the most recent §8 entry.
- **What §9 says to pick up next**, and which of those (if any) matches what they asked for.
- **Anything stale or contradictory** you noticed — a PRD line describing something unbuilt,
  a §9 "next step" that already shipped, a backlog item that now exists, a ledger pointer
  that leads nowhere. Surfacing drift at the start is cheap; it is expensive later.
- **`git worktree list | grep overnight-`**: a hit means the overnight loop is running, or awaits `scripts/overnight.sh --morning`.
  Say so FIRST. Until `--morning` removes it, no database work, no dev servers, no drivers: `docs/WORKTREES.md`, *While the overnight
  loop runs*.
- **`ls docs/handoff/`** — a file there is a closed worktree's graduate list that
  `/update-docs` has not yet consumed. Name it. It is the first thing `/update-docs` reads.

If the user already said what they want to work on, go straight to it. The reading above
exists to do that work *well*, not to delay it.

---

## The mirror

`/update-docs` writes these documents back near the end of a session, under the rule that
makes this one cheap: **nothing durable may stay in the session log** — a trap becomes
a check; an accepted consequence goes to its plan, an unbuilt idea to `BACKLOG.md`, a
behaviour to `PRD.md`. If you ever need to read old §8 entries to understand something, that
rule was broken somewhere: say so, and promote the fact rather than leaving it buried.

For the full order of skills, see `01_SESSION_WORKFLOW.md`.
