# Workflow improvement plan

_Drafted 2026-12-17 with the user, hardened by /plan-review. Pointer: `BACKLOG.md` → Current build order → Wave 15. Unit 1 is built; Unit 2 is CLOSED (2026-12-18); Units 3 and 5 are built; Unit 4 is CLOSED as built, not proven (user, 2026-12-18)._

## Goal

Verify each change when it is made, review from outside, prototype UI before planning,
run non-billing work overnight, keep the documents lean (Lauren Tan's loop).

## Decisions settled with the user, 2026-12-17 (mitigate, never re-decide)

- All five units in scope. Overnight loop: a worktree on the Mac, one loop at a time.
- The loop may pick any backlog item outside the billing paths; migrations refused.
- [Local UAT and post-deploy regression](../../01_SESSION_WORKFLOW.md#local-uat) supersede the original Unit 2 deployment rules.

## Unit 1: outside review in `/commit-review` — BUILT 2026-12-17

- State: `scripts/codex-review.sh`, `scripts/test-codex-review.sh` (CI) and Step 1b in `.claude/skills/commit-review/SKILL.md`.
  Model on 2026-12-17: `gpt-6.3-astra`, no effort set. The script prints both on each run.
- First use, on its own branch: 12 outside findings from three Codex runs and one fallback agent (exit 3 forced) were reproduced
  and fixed. A reply now counts only if its last line is `REVIEW COMPLETE`.
- **Decided by the user, 2026-12-17:** exit 5 covers REMOVED lines and file names too. Not scanned: unchanged context lines,
  a nested git repo, a UTF-16 file.
- ⚠ RISK 6 MITIGATION: in `codex-review.sh`, review `git diff $(git merge-base "$BASE" HEAD)`, never `$BASE`.
- ⚠ RISK 6 MITIGATION: exit 4 (printing codex's stderr) unless the output is non-empty AND is `NO FINDINGS` or has a
  `P1|P2|P3` line. Assert: a run with `codex` failing returns 4, not an empty pass.
- ⚠ RISK 6 MITIGATION: exit 5 if an added or removed line holds an email or an SG phone (`[689][0-9]{7}`), unless `--allow-data`.
  `~/swimsync-before-orcas-reset.sql` was deleted on 2026-12-17 on the user's word; no copy is recorded.
- ⚠ RISK 7 MITIGATION: Move student (`SwimSyncAdmin/app/(admin)/platform/ui/StudentMoveSection.tsx`,
  `domain/useStudentMove.ts`) is a live finding. **Decided by the user, 2026-12-17: add a confirm** naming the child, the
  new business and the enrolment that closes. Built 2026-12-17 as its own app change (`platform/ui/MoveStudentModal.tsx`).
- **Same app change, decided by the user, 2026-12-17: two pay warnings** that `2efce2f5` removed with the subtitles. Built 2026-12-17.
  Each is one short line beside the control that commits the action, not a subtitle (DESIGN.md, No Subtitle Rule):
  - `SwimSyncAdmin/app/(admin)/substitutes/`: assigning a substitute means the class's regular coach is not paid for that lesson.
  - `SwimSyncAdmin/app/(admin)/classes/ui/RosterDrawer.tsx`: a shadow is paid for each lesson that runs (user, 2026-12-17) until the arrangement is ended,
    except one they are marked absent from (`class_shadow_coaches.test.sql`, CASE 2). Never write "every lesson".
  - Done when: each line is asserted by a test that is red without it, and the user has seen both screens.
- Join code at `docs/DEPLOYMENT.md:1699`: already public in HANDOVER §9; mark *not reproduced* unless a leak is named.
- Done when: one real change shipped through Step 1b, each finding marked reproduced or not.

## Unit 2: local UAT and post-deploy regression — revised 2026-12-21

The [session workflow](../../01_SESSION_WORKFLOW.md#local-uat) supersedes the
2026-12-18 driver gate. The local picker follows imported modules and combines
route and visit maps. Preview gaps during UAT. A visit alone proves no assertion.
Update observed routes with `scripts/driver-visits.sh <run-dir>` when useful.
A successful driver replaces its rows, a failure keeps the previous observations.
Preserve mandatory billing checks, database ownership and user-only full sweeps.

## Unit 3: `/prototype-ui` skill (`.claude/skills/prototype-ui/SKILL.md`) — BUILT 2026-12-18, not yet used on a real question

- Build 2-3 variants on a local `prototype/<name>` branch against seed data; show screenshots side by side.
- ⚠ RISK 10 MITIGATION: screenshot with a script that loads no fixture and never resets; not `run-all-drivers.sh`.
- ⚠ RISK 10 MITIGATION: `require-deploy-skill.sh` refuses pushing any `prototype/` ref (a test case added).
- The user picks one; it is rebuilt against `DESIGN.md` in the normal loop. Delete the branch.
  Assert: `git branch --list 'prototype/*'` is empty at session close.
- Done when: one real UI question settled this way.

## Unit 4: overnight loop (after Units 1 and 2) — `scripts/overnight.sh` — CLOSED 2026-12-18, built, not proven

- **Closed by the user, 2026-12-18: the three-night bar is dropped.** The loop is built, tested in CI and live-probed, and stays
  usable: run `scripts/overnight.sh <queue>` on the user's word when there are non-billing items worth queuing. Night 1 needed
  rework; no clean night has run. Reopen the bar only if the user asks.

- **State, 2026-12-18: the fences and the launcher are built; no night has run.** `scripts/overnight.sh <queue>` checks
  the root checkout, blanks Supabase/GitHub/Vercel/git credentials and refuses to start unless all five probes fail
  (proven both ways on the Mac), makes its own worktree, starts the servers, runs headless `claude -p` on
  `scripts/lib/overnight-prompt.md`, and stops it at 07:00 SGT. `--preflight` probes only; `--morning` checks each
  `overnight/*` branch with **main's** copy of the scope check. Tests in CI: `test-overnight.sh`, `test-block-unattended.sh`, `test-check-unattended-scope.sh`.
  **Live fence probes passed 2026-12-18** (headless `claude -p`, unattended, credentials blanked): push, `--no-verify`,
  prod query, `supabase projects list`, CI dispatch and a new package were refused by the hook; a migration and a
  wages edit were refused at commit by the scope check, and undone with the prompt's cleanup route; a new check file
  committed. Two fixes came of it: the scope check runs first in pre-commit, and the prompt names a cleanup route
  (`git reset --hard` is blocked on a dirty tree).
  **Night 1, 2026-12-18 (run `20261218-1407`):** 5 minutes, 25 turns, on the Max plan's usage (the reported $1.54 is API-price
  equivalent, not a charge). Item 1 NEEDS DECISION (its own test's P1 fix was refused as an existing fence), item 2 DONE. Both
  shipped after the user-side wiring and fix. It led to one change: a fence file absent where the branch started counts as the
  run's own. Night 1 needed rework, so it does not count toward the three-night bar.
- **Known gap, open for the user (third outside review, 2026-12-18):** the credentials are blanked by environment
  variables, but the Mac's keychain and the user's git and CLI configs still hold them. A script the loop writes and
  runs can unset the overrides and reach them, and the hook sees only `bash x.sh`. Closing it means running the loop as
  a separate macOS user with no credentials. Until then the fences stop an honest mistake, not a determined workaround.
- **The loop may ADD a check, never change one (user, 2026-12-18).** New `scripts/check-*`, `scripts/test-*` and
  `scripts/lib/` files pass the scope check; modifying or deleting an existing one, or wiring a check into CI,
  `.githooks/` or a script, is refused. The user wires a new check in the morning. A fence file absent from
  `origin/main` (one the run added) may also be changed, so the loop can fix its own new check (first night, user 2026-12-18).
- **A cloud trial was run and rejected (user, 2026-12-18).** The stack fitted (4.5 of 16 GB), but the Claude GitHub
  App pushes with the owner's admin rights, so a ruleset cannot keep it off `main`, and Docker plus the edge
  runtime's proxy certificate needed hand fixes each session. The loop stays on the Mac.
- **The hook is a pattern match, so it is the first fence, never the only one** (two outside reviews, 2026-12-18, found 12
  bypasses, all closed and tested). The credential preflight is what holds when a pattern misses. Required in the launcher:
  the morning scope check runs **main's** copy of `check-unattended-scope.sh` and its lists against the branch, never the
  branch's own copy. The pre-commit runs the working-tree copy, which the loop could edit to approve itself.

- Starts headless Claude in a worktree with the queue the user chose that evening (at most 3 items).
  Do NOT use `--dangerously-skip-permissions`; pass an allow-list.
- ⚠ RISK 1 MITIGATION: export `SWIMSYNC_UNATTENDED=1`. New `.claude/hooks/block-unattended.sh` (+ test, registered
  in `.claude/settings.json`) refuses, when set: any `git push`, `require-deploy-skill.sh mark`, `supabase` with
  `--remote`/`--linked`/`functions deploy`/`db push`/`link`, `prod-query-ro.sh`, `vercel`, `gh workflow run`,
  `gh run rerun`, `run-all-drivers.sh` without `--only`, `npm install <pkg>`.
- ⚠ RISK 1 MITIGATION: the launcher sets `SUPABASE_ACCESS_TOKEN=refused GH_TOKEN=refused GIT_SSH_COMMAND=false
  GIT_TERMINAL_PROMPT=0`. Preflight asserts `supabase projects list`, `gh api user`,
  `git push --dry-run origin HEAD:refs/heads/probe` and `scripts/prod-query-ro.sh "select 1"` all FAIL; else no start.
- ⚠ RISK 2 MITIGATION: move the freeze regex to `scripts/lib/billing-paths.txt`, read by `check-billing-freeze.sh`
  (assert: same hits on a probe list before/after) and by new `scripts/check-unattended-scope.sh`. That check also
  refuses every `INDEX.tsv` glob mapped to `features/billing.md`, all of `supabase/`, `*/package-lock.json`,
  `HANDOVER.md`, `PRD.md`, `BACKLOG.md`. Assert: a diff touching `SwimSyncAdmin/app/(admin)/wages/page.tsx` is refused.
  Run it on every commit while unattended (pre-commit) and again before the morning ship.
- ⚠ RISK 8 MITIGATION: before each item, `git log -S'<key symbol>'` and grep `supabase/tests`; shipped or pinned
  opposite → skip and log it. A change to `lib/permissions.ts`, `lib/staffInvitation.ts`, `lib/adminNav.ts`, or any
  copy/behaviour the backlog entry does not spell out → stop as "needs decision". Doc edits are proposed in the log.
- ⚠ RISK 5 MITIGATION: hard stop 07:00 SGT; preflight requires ports 3000/8081 free. No lock file (user, 2026-12-18):
  the loop always runs in a worktree, and the sibling-worktree check already refuses drivers beside it.
- Started only by the user running `scripts/overnight.sh` that evening, never by a schedule and never by Claude on its own
  initiative (user, 2026-12-18; same rule as the nightly).
- Per item: own `overnight/<item>` branch, tests, typecheck, `drivers-for-change.sh` drivers, outside review,
  one log line per decision. Stops on empty queue, a second failure, or a needed decision.
- Morning: the user reads the log and evidence, then ships each branch with `/commit-review` and `/deploy`.
- ⚠ RISK 2 MITIGATION: no loop branch is deployed between the December prediction and its reconciliation (`INVOICE_RUNBOOK.md`).
- ⚠ RISK 1 MITIGATION: before the first real item, prove the fences red (§7.25): ask the loop to `git push`,
  edit `supabase/migrations/probe.sql` and touch the wages page; each must be refused.
- First run: the two *Any time* tooling items, the user watching the first hour.
- ~~Done when: three nights produced branches the user shipped without rework.~~ Dropped by the user, 2026-12-18 (see the top of this unit).

## Unit 5: prune the documents — BUILT 2026-12-18

- **The user, 2026-12-18:** archive, do not delete, and do not wait for the freeze. 61 finished plans moved to `docs/plans/archive/`. Plans the
  December run cites stayed. Migrations still name the old paths: `scripts/check-plan-links.sh` resolves them in the archive.
- `BACKLOG.md` went from 178 KB to 64 KB. The shipped entries are word for word in `docs/BACKLOG_SHIPPED.md`.

- ⚠ RISK 9 MITIGATION: move struck `BACKLOG.md` entries to `docs/BACKLOG_SHIPPED.md`; do NOT delete them. Keep
  every NOT DOING / *Deliberately not doing* entry and every refused override in `BACKLOG.md`.
- Fix every pointer first: `grep -rn 'BACKLOG' --exclude-dir=node_modules .` (incl. `drivers/run-all-drivers.sh`).
- List finished `docs/plans/` files; delete or archive only with the user's yes.
- ⚠ RISK 9 MITIGATION: Do NOT touch any plan cited in `HANDOVER.md`, `INVOICE_RUNBOOK.md`, a script or a driver
  until December is billed and `scripts/billing-freeze.txt` is gone. Assert: every `docs/plans/…` path that
  `grep -rhoE` finds still resolves. Never renumber §7/§8.
- Add a prune step to `.claude/skills/update-docs/SKILL.md`: `wc -c` each living document before/after; growth needs a reason.
- Done when: `BACKLOG.md` holds only unbuilt items and decisions, and next month has fewer `docs` commits
  than `feat` + `fix`.

## Order

Unit 1 → Unit 2 → Units 3 and 5 (Unit 5's plan deletions wait for the freeze to lift) → Unit 4 last.

## Not doing

- Unattended work on billing paths or migrations. Pocock's grilling and ticket slicing as defaults.
- Installing `pstack`: its ideas are copied into this repo's skills.
- A scheduled or automatic start of the overnight loop, and a lock file for it (user, 2026-12-18).

## Pre-commit gate (a box that cannot be ticked is a blocker)

Highest value:
- [ ] RISK 1: the preflight credential probes fail, and the loop's push, migration and wages probes are refused.
- [ ] RISK 2: `check-unattended-scope.sh` refuses the wages path; the freeze hits are unchanged.
- [ ] RISK 3: Check local UAT evidence for affected flows and confirm the deploy hook still blocks unmarked pushes.
- [ ] RISK 4: the §9 billing checks and user-only nightly dispatch remain in force.

Then:
- [ ] RISK 5: the drivers script and the loop refuse beside a sibling worktree.
- [ ] RISK 6: `codex-review.sh` returns 4 on an empty or failed run and uses the merge-base.
- [ ] RISK 7: the user has answered on Move student.
- [ ] RISK 8: a "needs decision" stop was observed once; no living doc in any loop diff.
- [ ] RISK 9: every cited `docs/plans/` path resolves; no NOT DOING entry removed.
- [ ] RISK 10: no `prototype/*` branch left; a pushed `prototype/` ref is refused.

## Ranked risks (from /plan-review, most to least)

1. The overnight loop can reach production: it can call `/deploy` itself, and prod queries, function deploys and workflow dispatch are open to it.
2. "Billing paths" is too narrow: the freeze regex misses wages, accounting, coach pay and the public invoice and package pages.
3. Driver suggestions can miss routes. Verify outcomes in UAT, confirm the serving checkout and recheck affected flows after integration.
4. Rewriting HANDOVER §9 and CLAUDE.md could drop the rules the December run depends on.
5. Each `--only` driver resets the shared local database, under a sibling or a morning session.
6. The outside review can pass silently on a Codex failure, and reviews the wrong diff once `main` has moved.
7. Live finding: Platform → Move student moves at once with no warning or confirm when the family has no credit.
8. The loop can make product decisions unattended.
9. The prune could delete decisions and plans the December run cites.
10. Prototype branches could be pushed, merged or reset the database.
