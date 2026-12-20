# SwimSync constraints

Read CLAUDE.md, HANDOVER §9 and matching feature maps. For Waves 16–19 follow
[the execution plan](../../../docs/plans/ADMIN_WAVES_16_19_PLAN.md). Assign test-writing
to an engineer. A verifier only reads the final result.

One session owns this checkout. Separate sessions follow docs/WORKTREES.md. Check
worktrees and ownership before dispatch and again before shared operations. The
coordinator alone schedules the local database, fixtures, Mailpit, servers and drivers.
No resets beside siblings. An overnight worktree blocks database work, servers and
drivers until morning cleanup. Never start the overnight loop or full sweep here.

Root alone handles migrations one at a time on db/… and lands them before dependent
work. Reserve shared contracts, generated files, shared helpers, hooks, workflow files
and living docs for their designated owner. No worker writes HANDOVER.md, BACKLOG.md
or PRD.md. Follow the repository's red proof, commit-review, per-change driver,
deployment, billing freeze and documentation gates. Independent verification never
replaces the outside reviewer. Only the coordinator handles Git and release operations.
