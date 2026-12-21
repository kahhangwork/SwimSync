# SwimSync constraints

Use CLAUDE.md, HANDOVER §9, applicable Gotchas and the
[Waves plan](../../../docs/plans/ADMIN_WAVES_16_19_PLAN.md) when relevant.
Only the coordinator manages Git, integration, shared helpers, contracts, generated files,
fixtures, drivers, hooks, workflow files and releases. No worker writes HANDOVER.md, BACKLOG.md or PRD.md.
Only the root coordinator writes living docs. Independent verification never replaces
outside review. Require the opposite CLI before accepting any slice, including singletons.
Check worktrees, briefs and actual session ownership before dispatch and shared operations.
Follow docs/WORKTREES.md. One exclusive owner for DB operations, resets, fixtures,
Mailpit, edge runtime, servers and browser runs. No resets beside siblings. No edits
to served files during checks. Overnight worktree blocks DB, servers and drivers until
morning cleanup. Never initiate overnight automation or a full sweep here.

Use the [shared verification rules](../../../01_SESSION_WORKFLOW.md#verification)
and [local UAT conditions](../../../01_SESSION_WORKFLOW.md#local-uat). Isolate
the changes requiring independent verification there, including payments and RLS.
Keep shared UI, contracts and verification infrastructure separate for ownership.
Isolation alone adds no tests or reviewers. Only the root coordinator may author
migrations, one at a time on `db/…`. Land each on main before dependent work.
No worktree, isolated candidate or engineer may author a migration.

1. Start from an identified clean local base. Follow [candidate transfer](candidates.md)
   when isolated. Use /commit-review through local commit for each slice.
2. Join writers, inspect the combined result and resolve conflicts before local
   fast-forward. Confirm ownership, ancestry, clean state and exact resulting tree.
   Preserve accepted evidence across unchanged transfers. Recheck affected changes.
3. With release authority, check the complete outgoing range from fetched origin/main,
   including earlier commits and docs. Follow /deploy in full, including active hooks,
   release preview, backend-first sequencing, production verification and CI.
