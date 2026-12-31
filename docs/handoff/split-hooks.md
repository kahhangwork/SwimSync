# Worktree — Read split commands in the other two hooks
Branch fix/split-hook-commands · main @ d7213b3d6741369092189c79fd83c44e8b751739 · 2026-12-31
Plan and backlog — Read split commands in the other two hooks. Add failing cases, normalize input, rerun both suites and commit locally.

## I own
- supabase/ — **NO**. The root session retains the database. No fixtures, drivers or ports.
- .claude/hooks/block-shell-traps.sh and block-unattended.sh, their tests and shared input helper.

## I must NOT touch
- HANDOVER.md, PRD.md, BACKLOG.md, drivers/lib.mjs, supabase/config.toml, lessonDates.ts and attendanceCompleteness.ts copies.
- driver-checks worktree and browser driver work.

## To graduate at session close
- Remove the backlog item after this branch lands. No merge or push authorised.

## Local result
- Commit 6f19a838a42ab52cd2374613966a77ba25121d0d, tree 0f2890b194f0a6c74d4a1cf17253944bb64d8ca3. Local only.
- Original hooks failed 6 shell and 9 unattended cases. One Claude Opus 5.6 review of the changes from d7213b3d identified two quoted heredoc regressions. Reproduced both, fixed and added tests. No second review per owner.
- Shell traps 90/90, unattended 111/111. Syntax and commit checks passed. Only the commit tooling was installed. No application setup, environment files, servers or database use.

## Billing hold
Keep the branch local and off main until the owner clears the hold. The owner requested removal of the checkout while retaining this branch and handoff. After integration, the root session can remove the completed backlog entry and this handoff during the documentation pass.
