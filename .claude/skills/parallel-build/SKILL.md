---
name: parallel-build
description: On explicit request, coordinate reusable engineers, atomic reviews and independent integration verification.
disable-model-invocation: true
---

# Parallel build

One session coordinator owns the queue through recovery. Read project instructions and
[constraints](project.md) first. Stop if unavailable. No additional Git or release authority.

## Choose the work

Orient once. Keep a small private checkpoint outside tracked files. Record branch, HEAD,
tree, staged, unstaged and untracked changes, owners, applicable rules and map paths.
Check live status, changed dependencies, rules and assumptions before each assignment.
Refresh affected sources only. Keep sensitive data out of briefs, logs and reviews.

- Trivial, isolated fix → coordinator alone writes and tests. Keep individual checks and
  independent outside review. Add integration verification for interaction risk or if required.
- Default → group typically 3–5 similar independent low-risk slices with stable contracts,
  common checks and one local integration target. Shrink for dependencies, uncertain
  coverage, contention or expensive failure recovery. Never pad a batch.
- Strict → one change with full independent verification. Use on request, doubt, risk
  escalation or any project exclusion. Stop grouping immediately on new risk.

## Dispatch

Use the fewest useful engineers. Pin interfaces first. Parallelize disjoint code and test
paths within one atomic slice, respecting red proof before the fix. For independent future
slices prepare requirements, test cases and dependency traces read-only while checks or
reviews run. Keep proposals outside the checkout. Never mix pending slices in a review.
Coordinator owns shared files and integration. Serialize when capacity or isolation is limited.

Send one bounded brief per assignment, reusing verified knowledge by reference.

- ID, role, goal, exact base SHA, existing edits and owner
- Exclusive paths including tests, exclusions, resources, dependencies and pinned interfaces
- Applicable rules and map sections, acceptance and negative cases, permitted checks
- Stop conditions and requested evidence, changes since last assignment and open decisions

Require acknowledgement of role and scope. Keep the same engineer per responsibility.
Claude Code can resume by agent ID when available. Codex can use followup_task on an
idle agent when exposed. Confirm completion before reassignment. Never assume persistence
across sessions. If unavailable, start a fresh named engineer with a compact handoff.
Replace on material domain change, lost context, repeated stale assumptions or overload.
For independence always start fresh. Codex uses fork_turns=none for fresh roles. In Claude
use a new isolated Agent with the named role. If missing, report fallback and provide
the corresponding .claude/agents Markdown body without frontmatter to a fresh isolated
generic worker. Stop if constraints or independence cannot be honoured. Engineers and verifiers never delegate.
Reserve plan-reviewer for planning.

## Accept and recover

On overlap, unexpected edits, HEAD drift or changed contracts, pause affected work,
preserve edits, reconcile and renew ownership. Join writers, inspect full staged, unstaged
and new files against baseline, then freeze writes through checks and review. Follow the
project's per-slice commit and integrated verification sequence. No partial batch landing.

Give a fresh read-only verifier requirements by ID, base, final HEAD and tree, full changes
including new files and screened evidence. Supply the diff directly without shell access.
Verify interactions and every criterion. Missing evidence, FAIL or BLOCKED prevents
acceptance. Fix in a new reviewed slice after commit. After a full review, a fresh verifier
may target a contained low-risk correction only with prior results mapped to unchanged
criteria, proof of unchanged dependencies and checks for the delta and its interactions.
Any doubt, strict work, rebase, new behaviour or broader change requires full fresh review.
Require a supported PASS for every criterion on the final tree.

Checkpoint after each gate and before pauses. Record ID, owner and paths, base → commit
and tree, red/green commands and results, outside model and findings, verifier decisions,
driver record, scores and screenshot paths, blockers, remaining gates and next action.
On resume compare live branch, history, diff, ownership, resources, rules and evidence.
Reconcile drift and repeat stale or missing gates before continuing. Never infer success
from a checkpoint. Report milestones, failures and decisions concisely. Resolve routine
choices and continue eligible work. Escalate business decisions, destructive actions,
unresolved risk or concrete blockers while pursuing independent safe work.
