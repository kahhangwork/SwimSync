# Build backlog batches 1–5 together, live before 1 January

2026-12-24 · Approved by the user. Status in [plan index](README.md). The order of the batches is in [BACKLOG](../../BACKLOG.md#build-order).

**How:** this session coordinates 4 agents, each in its own worktree with its own throwaway copy of the local database. Only this session puts database changes on `main`, one at a time. GitHub checks everything together before each release.

**Rough time:** 6–8 hours of my time over 2–3 days, plus your "deploy" replies.

## What you decided
- A new class length or rain setting has a start date. I've assumed today or earlier, and never inside a month whose coach pay is paid, as price and coach changes work now.
- A shadow coach can be ended on any date in an unpaid month. Disabling that coach works too.
- Once a lesson is invoiced, changing Present to a paid trial, or back, is refused with an explanation.
- "Send invoices automatically" stays visible but can't be used, with a line saying it isn't available yet.
- If a parent's message arrives during a save, nothing is saved and the screen names the child.
- Class prices are hidden soon after release 2, with no wait for 30 December. A parent tab still open from before release 2 will show an error on Home until it's refreshed.

## Step 0: set up (about 30 minutes)
1. Save this plan in `docs/plans/` with its index row. Write the build order, drops and merges into `BACKLOG.md`.
2. Reset the local database once. **Starting this plan approves that reset, which wipes local test data.** Run `git worktree list` first and stop if an overnight worktree exists.
3. Make one clean copy, then four agent copies from it.
   - ⚠ RISK 7 MITIGATION: each agent gets a test script locked to its own copy on this Mac. It refuses the main local database and any other address.
   - Agents must NOT use `--remote`, a database address, a reset or a Mac browser test.
   - Pass/fail: in each copy, one existing test passes, then fails when its fix is removed.
4. If copies don't work, agents still write code side by side, and this session runs the database tests in turn.
5. Create the worktrees. Agents write database changes as drafts, never in `supabase/migrations/`.
   - ⚠ RISK 3 MITIGATION: each database function has one owner. A draft that touches another agent's function is refused.
   - A owns pay, shadow and disable functions. B owns holidays, bookings and `set_class_price`. C owns the message check. D owns price access, `class_table` and `history_table`.
   - Tests that need the full local system wait in this session's queue.

## Step 1: four agents work side by side
**Agent A: coach pay**
1. Add a start date to class length and rain pay, on both screens.
   - ⚠ RISK 4 MITIGATION: price a lesson from its own stored times. A lesson marked late uses the length in force on its date.
   - Rain history starts with each school's current setting, dated before its first lesson. A save from an old tab counts as starting today.
   - Pass/fail: payroll on three test months is identical, line by line, before and after.
2. Pay the class's own coach for lessons marked after the month is paid. Never change a payout after Mark paid.
3. Allow ending a shadow coach, lock classes in `id` order when disabling a coach, and close the shadow coach gaps.
   - ⚠ RISK 10 MITIGATION: test that changing a start date in a paid month is still refused, and that disabling a coach during Generate works.

**Agent B: family billing**
1. Restoring a holiday brings back the earlier marks and cancels their credit notes. If a credit is already used, refuse and say so. Record holidays and substitutes in Change history.
   - ⚠ RISK 5 MITIGATION: save each earlier mark when a day is voided. Restore the whole day or nothing. A day voided before this fix says its marks need entering again.
   - Test that a lesson paid from a package uses that package again after Restore.
2. Refuse cancelling a trial or make-up that is already marked. Refuse Present to paid trial after invoicing. Fix the make-up price gap.
   - ⚠ RISK 11 MITIGATION: use a small separate trigger. Do NOT edit `handle_attendance_update`.
   - Each refusal has its own message naming the child, in both apps. Test "All present" on a lesson with an invoiced trial.

**Agent C: screens**
1. All of batch 1, plus the automatic invoices switch.
   - ⚠ RISK 12 MITIGATION: search the browser tests and guides for each phrase first, and change them in the same commit.
2. Then the parent's message check, in the database and both apps.
   - ⚠ RISK 1 MITIGATION: keep today's way of saving, and add only the time of the newest message the screen saw. Refuse only for a newer message that hasn't been withdrawn.
   - Saves without that time, such as old tabs, must work exactly as today.
   - Test a message and a save at the same moment. After a refusal, the next save must work in both apps.

**Agent D: tests, then access**
1. All of batch 2: the full monthly run, staff invitations, weak browser tests and the 11 slow database tests.
   - ⚠ RISK 13 MITIGATION: each slow test must pass three times in a row.
2. Then batch 5: show parents the substitute's name, and move every screen to a safe way of reading prices.
   - ⚠ RISK 2 MITIGATION: test as a parent that only the coach's name is visible, never pay. Draft the final price hiding for release 3.
   - ⚠ RISK 9 MITIGATION: don't push batch 5 to the public repo before its release. Run its browser tests on this Mac, after the agents finish.

**This session:** two billing engine fixes (lessons paid outside, the 1,000 price limit), the grade date fix, shared files, guides and documents.
   - ⚠ RISK 6 MITIGATION: make one test month's invoices before and after. Only lessons paid outside SwimSync may differ.
   - Do NOT add an override to the unmarked attendance block or the completed month guard.

## Step 2: bring the work together
1. Every fix starts with a test that fails without it. Every commit gets a Codex review. Database, billing and access changes also get a separate checker.
2. Add database changes one at a time, each with an undo script. Run all database tests after each one, and the billing tests twice.
   - ⚠ RISK 3 MITIGATION: the function in the database must match the one the draft started from. If not, rebuild the draft. Test the order the attendance triggers run in.
   - ⚠ RISK 7 MITIGATION: rebuild the agent copies after each one, and test again before handing in.

## Step 3: releases, each on your word
1. **Release 1, as soon as ready:** the class price fix and batches 1 and 2.
2. **Release 2, as soon as it's ready and before 30 December:** batches 3 to 5, except hiding prices. Database, then billing engine, then apps.
   - ⚠ RISK 1 + 8 MITIGATION: fix the contents before the final checks start, by the evening of 28 December at the latest. Anything not fully checked waits until December is billed.
   - Read production first, without changing it: holiday marks, trials, make-ups, credit notes and payouts should still be 0. Compare each changed function with the local one.
   - Test the undo for every attendance change before release.
   - I'll ask you for one full GitHub browser run on this release, so a failure can be fixed before 31 December.
3. **Release 3, right after release 2 is confirmed live:** hide prices from coaches and Front desk, and block direct price edits.
   - ⚠ RISK 2 MITIGATION: first prove that Home, Classes, Change history and Generate work with prices hidden, logged in as a parent, coach, Front desk and admin.
   - Check that the live parent app is the new version before hiding anything. Keep the undo script ready, and test it first.
4. **31 December:** the full browser run you already approved, on the exact live version, then December's final checks. Nothing goes live after it starts, except an undo you approve.

## Before each commit
- [ ] **Old tabs still save attendance as they do today.**
- [ ] **Test month invoices and payroll are unchanged, except for the intended fixes.**
- [ ] **No agent touched the main local database or production.**
- [ ] The new test failed first, then passed, and Codex reviewed the change.
- [ ] All database tests pass, and billing tests pass twice.
- [ ] Database types are regenerated in the same commit, and changed screen words match the tests and guides.

## Done when
- Each fixed item is gone from `BACKLOG.md`, and its guide warning is removed.
- The worktrees and database copies are removed.
