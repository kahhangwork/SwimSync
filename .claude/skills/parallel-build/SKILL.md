---
name: parallel-build
description: On explicit request, coordinate reusable engineers, atomic reviews and independent integration verification.
disable-model-invocation: true
---

# Parallel build

One session coordinator owns the queue through recovery. Read project instructions and
[constraints](project.md) first. Stop if unavailable. No additional Git or release authority.

## Choose the work

Plan [local UAT](../../../01_SESSION_WORKFLOW.md#local-uat) for affected screens and interactions.
Size batches by isolation, complexity and verification capacity.

Orient once per wave. Keep a private queue outside tracked files with ready, assigned,
reviewing, blocked and accepted IDs. Maintain one page of verified contracts, source
pointers and decisions. Key each fact by revision and dependencies. Share only relevant
deltas. Prioritise ready work that unblocks others, then related work with cheap checks. Record branch, HEAD,
tree, staged, unstaged and untracked changes, owners, applicable rules and map paths.
Check live status, changed dependencies, rules and assumptions before each assignment.
Refresh affected sources only. Keep sensitive data out of briefs, logs and reviews.

- Trivial, isolated fix → coordinator alone writes and tests. Keep individual checks and
  independent outside review. Add integration verification for interaction risk or if required.
- Default → group typically 3–5 similar independent low-risk slices with stable contracts,
  common checks and one local integration target. Grow while isolation, review capacity,
  and context hold. Shrink for dependencies, uncertain
  coverage, contention or expensive failure recovery. Never pad a batch.
- Strict → one change with full independent verification. Use on request, doubt, risk
  escalation or any project exclusion. Stop grouping immediately on new risk.

## Dispatch

Follow [subagent cleanup](../../../01_SESSION_WORKFLOW.md#subagent-cleanup) from dispatch. Record each child ID and keep the
evidence needed for acceptance outside the child thread.

Pin interfaces and assign each write path once across the wave. Dispatch independent
features concurrently using the [isolated procedure](candidates.md) when it saves time.
Keep stable engineers across batches. As each finishes, freeze only that candidate,
start its review and refill the slot with ready work in a separate checkout. Other
candidates can still write and test. Keep integration serial. On one shared checkout
parallelize only disjoint work within one slice. Prepare future dependencies read-only.
Coordinator owns shared files. Serialize when capacity or isolation is limited.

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
preserve edits, reconcile and renew ownership. Join the relevant checkout’s writers, inspect full staged, unstaged
and new files against baseline, then freeze writes through checks and review. Follow the
project's per-slice commit and integrated verification sequence. No partial batch landing.

Join all batch writers before integrated verification. Give a fresh read-only verifier requirements by ID, base, final HEAD and tree, full changes
including new files and screened evidence. Supply the diff directly without shell access.
Verify interactions and every criterion. Missing evidence, FAIL or BLOCKED prevents
acceptance. Fix in a new reviewed slice after commit. After a full review, a fresh verifier
may target a contained low-risk correction only with prior results mapped to unchanged
criteria, proof of unchanged dependencies and checks for the delta and its interactions.
Any doubt, strict work, rebase, new behaviour or broader change requires full fresh review.
Require a supported PASS for every criterion on the final tree.

After recording each decision, apply [subagent cleanup](../../../01_SESSION_WORKFLOW.md#subagent-cleanup) to eligible reviewers.
At batch boundaries keep an accepted engineer if the wave queue still contains
planned work for that responsibility, even when blocked. Otherwise retire eligible
engineers. Recheck retained agents at wave end.

Record [local measurements](candidates.md#measure-the-wave) separately from proof.
Checkpoint after each gate and before pauses. Record ID, owner and paths, base → commit
and tree, red/green commands and results, outside model and findings, verifier decisions,
UAT results, screenshot paths and any diagnostic runs, blockers, remaining gates and next action.
On resume compare live branch, history, diff, ownership, resources, rules and evidence.
Reconcile drift and repeat stale or missing gates before continuing. Never infer success
from a checkpoint. Report milestones, failures and decisions concisely. Resolve routine
choices and continue eligible work. The user has authorised routine deletion only for children
that pass every subagent cleanup check. Escalate business decisions, other destructive actions,
unresolved risk or concrete blockers while pursuing independent safe work.
