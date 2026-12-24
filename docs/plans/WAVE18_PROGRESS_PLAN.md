# Wave 18: student progress history and coach updates

2026-12-24 · **Approved by the user on 24 December**, with both security fixes added. Reviewed by `plan-reviewer` the same day. Status in [plan index](README.md). In this plan, "you" is the user and "I" is the main session.

**Problem:** parents ask how their child is doing. The app shows only today's level and skills, regrading overwrites the old grade, and coaches have nowhere to write what they see.
**Result:** every grade and level change is kept with its date, coaches write short updates, you check them, and parents see one timeline.

Pictures you picked: option A of the [Students list](../design/wave18-progress/students-list.png), option A of the [child page](../design/wave18-progress/child-page.png), and the [writing box](../design/wave18-progress/write-update.png).

## What you decided, 24 December
- **Coach app:** a fourth tab, Today, Week, **Students**, Me. Due children on top, latest first, then everyone else, with search. A number on the tab counts due children. "Find a child" moves here from Week. Today stays only about marking.
- **Writing:** one text box, "What has improved, and what's next?" Typed, no skill tapping. No AI rewriting.
- **Setting, per school:** off by default. The owner types a number and picks weeks or months, from 1 week to 12 months. With it off, coaches can still write.
- **Due dates:** each child has their own clock. When the setting is switched on, the first round is spread evenly **for each coach**.
- **Two coaches:** one update from either counts for both. Substitutes are never asked.
- **Review:** Home's to-do list opens a page to read, edit, then **Share with parent** or **Don't share**, one at a time. Any admin with Operations edit. The same page shows who is overdue, by coach.
- **An admin who coaches** shares straight away, with no review.
- **The coach sees** With the school, Shared or Not shared, and the final wording. "Don't share" doesn't make the child due again.
- **After sharing**, an admin can edit it or take it back. Parents see the latest wording or nothing. Admins can still see what changed.
- **Parents:** the timeline is on the child's page. Home says "New update for Ava" until they open it. No email. Push comes with the phone app.
- **Grades** stay admin only and show to parents at once. A grade fixed the same day shows parents only the final one.
- **Building:** several agents at once, and each runs its own browser tests on GitHub.

## Details I settled, tell me if any is wrong
1. Grades from one assessment day show as one timeline entry listing what changed, not one entry per skill.
2. Only children in an active class are due. Trial, make-up and inactive children aren't.
3. A coach can change or delete an update until an admin has reviewed it. Deleting it makes the child due again.
4. The timeline starts with what exists: the 29 August grades and 3 dated level placements. A level with no known date is kept for Wave 19's export but not shown with a made-up date.
5. A child moved to another school starts a new timeline there. The old school's history isn't shown to the new school or on the parent's page.
6. A removed grade shows to admins, not parents.
7. A child who joins, or moves to another class, gets a full period before an update is due.
8. If a class gets a new coach, its children keep their dates. A child already overdue is due for the new coach straight away.
9. Only the coach of a child's class can write about them. Substitutes and shadowing coaches can read, not write.
10. Taking back a shared update doesn't make the child due again.
11. The database itself, not only the screens, lets only admins change a child's level.

## Who builds what
Follow [parallel-build](../../.claude/skills/parallel-build/SKILL.md). **Release 1 is me alone:** it is one database change, so splitting it saves nothing. Release 2 uses three agents.

| Who | Builds | Files only they may write | Own browser test on GitHub |
|---|---|---|---|
| **Me** | Steps 7 to 10, the shared pieces, joining and releasing | `supabase/`, generated types, `lib/adminNav.ts`, `lib/countChanges.ts`, the coach tab bar, `Icon.tsx`, the shared timeline part of the app, existing browser tests and `lib.mjs`, documents | `progress-flow`: write, review, share, parent reads |
| **Agent 1, coach app** | Step 11 | `SwimSyncApp/features/progress/`, `app/(coach)/students/`, the Find button in Week and its test | `progress-coach` |
| **Agent 2, admin** | Steps 12 to 14 | The new review page and settings page, Home's to-do files, the student drawer | `progress-admin` |
| **Agent 3, parent app** | Step 15 | `SwimSyncApp/features/family/` and its tests | `progress-parent` |

**Order**
1. Release 1 goes live.
2. **Shared base (me):** the database functions with their final names, inputs and outputs, the generated types, the menu entries and the timeline part. These are fixed before any agent starts. It sits on `release/progress` in the main folder, cut from `main`.
3. **At the same time:** the three agents build in their own worktrees with stand-in data. I finish the database rules and their tests.
4. I merge the finished database into each agent's branch. Each agent then runs its browser tests.
5. I review each agent's work as it finishes and join them one at a time. A finished agent never waits for a slower one to be reviewed.
6. I run the joined flow, then pictures, your yes, one full run, live.

**Rules for the agents**
- **Exception to the usual rule, asked for by you on 24 December:** each agent may commit to its own branch and push that branch, only with `scripts/browser-tests.sh --on github`. Branches: `feat/progress-coach`, `feat/progress-admin`, `feat/progress-parent`. Never `main`, `release/progress` or a deploy.
- Each run gets its own fresh database on GitHub, up to 5 machines, so the three can run together. No agent uses this Mac's database, resets it, or starts a full run.
- Each agent writes one new browser test and its own test data. It also runs the existing tests its screens can break: coach `smoke-app`, `today-marks`, `coach-marking`; admin `smoke-admin`, `admin-look`, `front-desk-role`; parent `smoke-app`, `app-money`, `parent-claim`. Check each name exists before the brief goes out.
- An agent that needs a shared file or a different database function stops and asks me. I change it once and tell all three.
- Agents' commits are for testing. Nothing joins until I have checked it through `/commit-review`, with the outside reviewer. The database work also gets a separate fresh verifier.
- ⚠ The repo is public. **No agent branch is pushed until Release 1 is live**, because those branches carry its access rules (detail 11). Release 1's own browser tests run on this Mac with `--on mac`.
- ⚠ Before a brief goes out: `git worktree list`, and the other session's `small-fixes` worktree is closed by its owner. Only I reset the local database.

## Release 1: keep the history (database only)
Aim: live by 27 December. **No new assessment round before it is live.** No screen changes.

- ⚠ RISK 9 MITIGATION: before the push, the difference from the live version shows no app file except the two `lib/database.types.ts`.

1. On a `db/student-history` branch in the main folder, one migration with two tables nobody can edit:
   - `student_grade_history`: child, skill, old and new grade, when, who. The names of the skill, level and grades are copied in, so renaming one later doesn't rewrite the past.
   - `student_level_history`: child, old and new level, when, who, and where the row came from.
   - ⚠ RISK 1 MITIGATION: no foreign key to levels, skills or grade steps, only the ID and the name. Deleting a level, or a grade step nobody uses, must still work. The child and school links delete with their parent, and "who" becomes empty.
   - Each row keeps the school at that time and an increasing order number. No access for `anon` or `authenticated`, no policies, not in realtime. `table_grants.test.sql` proves it.
2. Database triggers fill them on every change to `student_skill_progress` and `students.level_id`. Confirming the same grade again is recorded too, because it proves the child was assessed.
   - ⚠ RISK 1 MITIGATION: a failure here would block grading. `AFTER` triggers, `SECURITY DEFINER`, fixed `search_path`. "Who" stays empty when the login has no profile. No trigger on adding a child. Tests: a 5-grade save, clearing a grade, promoting and deleting a level all work. Renaming a child or setting one inactive writes no history.
   - ⚠ RISK 2 MITIGATION: things that aren't assessments must not look like one.
     - Moving a grade in a merge records nothing. Neither does deleting a child: prove a graded child can still be deleted.
     - A school move is one row under the old school, marked as a move. A deleted level is marked as deleted.
   - **Who may change a child's record** (detail 11 and a backlog security item). One `BEFORE UPDATE` guard on `students`, for direct changes only:
     - name, birthday, gender and notes: as today
     - level and the temporary contact details: Operations edit, or the platform admin
     - active status, class status and everything else: nobody directly, only through the existing functions
     - a column missing from the list is refused, so a new one can't be forgotten
     - ⚠ MITIGATION: it runs as the caller, never `SECURITY DEFINER`, or it would refuse nobody. It compares old and new values, so a form that sends unchanged fields still saves.
3. Copy in what exists: the grades, the dated level placements, and one "known since" row for every other child with a level.
   - Production on 24 December: 34 grades for 15 children, all from 29 August. 3 level placements, all made by an admin. 18 children, all with a level.
   - ⚠ RISK 7 MITIGATION: read these again just before release. A grade newer than 29 August means a round has started, so I tell you. The migration holds no fixed numbers. It compares what it copied with the source and stops if they differ. Every child's newest level row must equal their level today.
   - Test on made-up data with a renamed level, a deleted level and a log that disagrees with today's level.
4. Update `merge_students` so both histories move to the kept child.
   - ⚠ RISK 2 and 8 MITIGATION: move the history just before the duplicate is deleted. Grades dropped and levels filled in by the merge are marked as a merge. Count before equals count after. Prove the new body with a before-and-after diff, and check that production's current body matches local before the push.
   - `reassign_student_tenant` is not rewritten. Step 2 covers it. After a move the new school has no history for the child.
5. `student_timeline`, the function that decides who sees what, moved to Release 2 so it is written once.
6. Database tests, the undo file and the generated types.
   - ⚠ RISK 1 MITIGATION: rehearse the undo. Never run it on production without exporting both tables first. Billing tests twice, `check-fixture-roundtrip.sh`, and browser tests `assessment`, `grading-admin` and `smoke-admin` on this Mac.
   - After release: counts and permissions read back from production.

### Straight after: a family that left can't order packages
6b. A separate migration. A parent may order a package only while their membership of that school is active.
   - `parent_in_tenant()` is not changed: ten other rules use it, and a family that left must still see its old records.
   - A refused parent is told why, not "Check your connection". They can still see, pay for and cancel what they already have.
   - A family can rejoin by itself with the join code, as before. This stops a mistaken order. It doesn't make a school's removal stick.

**As built (24 December):** migrations `20261224000600` (history), `20261224000700` (who may change a child's record) and `20261224000800` (package orders).
- A project rule bans functions that set a session switch, so the merge moves the history first and marks its own level row afterwards.
- A grade the merge drops is followed by a row marked as a merge, so the newest row is always the grade the child has.
- A child with no level who changes school gets no level row, because no level changed. `audit_log` has the move.
- An order placed at the same instant a family is marked as left can still go through, as if it came just before.
- A merge holds one lock on the grades table while it runs, so grade saves at every school wait for it, normally milliseconds. Locking row by row made a save of several grades fail.
- If the kept child was graded last, a merge adds no row: the newest row is already right, and `audit_log` has the merge.
- The copy-in leaves out old school moves and can't order two level changes made at the same moment. Production had neither on 2026-12-24 (3 changes, 0 moves). Check again just before release.
- An admin who ever graded a child or changed a level can't be deleted, only deactivated. That is the existing rule for recorded activity, and it keeps who graded known.
- The first of *Checks to keep afterwards* already existed: `private.lock_student_merge` refuses any linked table it doesn't know. The second is in `student_history.test.sql`.

## Release 2: updates, review and timelines
Aim: live by the evening of 30 December, or it waits until December is billed.

- ⚠ RISK 3 MITIGATION: it touches the parent's money pages just before billing. **Two cut-offs, and it is all or nothing:**
  - the database part joined on `release/progress` with tests passing by the end of 28 December
  - the full run passed and pictures approved by 3 PM on 30 December
- It was to stay on `release/progress`, never on local `main`. **Changed by the user on 24 December:** it is merged to local `main` for one final release. Until it is live, a billing fix branches from `origin/main`.

### Database (me)
7. The setting on `tenants` (number and unit), changed only through a function by an admin with Operations edit. Saving it also spreads the due dates.
   - ⚠ RISK 5 MITIGATION: 1 to 52 weeks or 1 to 12 months, checked by the database. A direct change is refused: leave the columns out of `guard_tenant_columns`.
8. `progress_updates`: child, coach, the coach's original words, the shared words, status (with the school, shared, not shared, taken back), and who did what when. Each edit after sharing is kept.
   - ⚠ RISK 4 MITIGATION: no direct access for anyone, functions only. Tested over HTTP with a parent's login: reading the tables, or reaching them through `students`, is refused.
9. Functions for: write, change or delete my update, share, don't share, edit, take back, mark as seen, list what is due, list what waits for review, and `student_timeline`.
   - ⚠ RISK 4 MITIGATION: a parent gets the shared words only. Never the original, an unshared or taken-back update, another school's history, or anything from a suspended school.
   - ⚠ RISK 6 MITIGATION: share, edit and take back carry the version the admin was looking at, and refuse if the coach or another admin changed it since. A double tap saves one update. Change log rows use the type `Student`, because any other name is refused.
   - ⚠ RISK 8 MITIGATION: `merge_students` also moves updates and "seen" marks, proven as in step 4. An update still waiting for a child who changed school leaves the queue. The queue, badge and Home line read one function.
   - ⚠ RISK 10 MITIGATION: days are Singapore days. The final grade of a day is picked by order number, never by time. Test three changes saved in the same instant.
10. **Due date** = the last update, or the day the child joined their current class, whichever is later, plus the school's period. When the setting is saved, any child who would be due today or earlier gets a spread date instead: the coach's children in a fixed order, evenly over the next period. It isn't random, so opening the page twice gives the same dates.
    - ⚠ RISK 5 MITIGATION: spread dates are saved, not worked out on each view, so one child's update moves nobody else. Each save clears them and spreads again. A child with two coaches is spread once and counted once. For a child in two classes, "joined" is the earlier one. Disabled coaches are never listed.
    - Tests: 12 children on monthly never have more than 4 due in any 7 days, also after switching off and on. Monthly to 2 weeks leaves nobody due that day. One update clears a child for both coaches.
    - The apps never work out "due" or "whose child" themselves. They ask the database.

### Coach app (agent 1)
11. The Students tab, the child page and the writing box, as in the pictures. "Find a child" leaves Week.
    - ⚠ RISK 3 MITIGATION: nothing in `features/mark-attendance` changes except the Find button, its sheet and their test. If Students fails to load, Today and Week still work.

### Admin panel (agent 2)
12. A page "Progress updates" under Students: waiting for review, then overdue by coach. A Home to-do line and a menu badge.
    - ⚠ RISK 3 MITIGATION: the to-do line goes last. If it can't load, the billing and marking lines still show.
13. Settings, "Update schedule" (so two links next to each other don't share a name): the period, with an example sentence such as "Coach Lee has 12 children, so about 3 become due each week".
14. The student drawer's Swimming tab shows the timeline, with edit and take back.

### Parent app (agent 3)
15. The timeline on the child's page, under the skills. "New update for Ava" on Home until opened.
    - ⚠ RISK 3 MITIGATION: both load separately from the money. Test with a family that owes money: when the timeline fails, the amount still shows and is not S$0.00. The existing family tests pass unchanged.

### Finish
16. My `progress-flow` test covers all three apps: a coach writes, an admin edits and shares, the parent sees the edited words and the original words are nowhere on the page.
    - ⚠ RISK 11 MITIGATION: the sample coach is also an admin, so their updates skip review. Every review test uses a coach who isn't an admin. A second one, who is, proves "shares straight away".
17. Pictures of every new screen beside the approved ones. You approve them, then one full GitHub run, then live: database first, then the sites.

## Not in this plan
Push notifications (listed in `BACKLOG.md`), AI rewriting, photos or video, email, coach grading, and Wave 19's export.

## Accepted in Release 2's database part, 24 December
- **First round:** late children fill the start of the period at the coach's normal weekly rate. Everyone else keeps the date they had.
- **Saved dates win** until the next update or a new class. So correcting a start date, or deleting an update written before the setting was saved, doesn't move the due date.
- **A coach who once covered a class** can read shared updates of its children, as they already can the child's record. Drafts stay with the class's own coach.
- **Reordering levels** can change an old "Moved up to" into "Moved to".
- **Taken back, reworded and shared again** while a parent's phone is still sending "seen": Home may not mention it. The page is right.
- **Joining two records** shows the parent the kept record's grades and level only. The other's stay in the history table.

## Accepted in Release 2's screens, 24 December
- **An old update shared late**, with more than ten newer entries above it: Home keeps its line until the parent presses *Show all*.
- **Home's line can stay a moment** when the "seen" save is very slow. It goes at the next load.
- **Lists stop at 1,000 children** for one coach or one school. No school is near that.
- **Two admins saving the schedule in the same instant:** the last one wins. An ordinary clash is caught.
- **A "seen" save that fails says nothing** to the parent. It is tried again at the next read.
- **Write update opened again within a second of sending:** the coach's last words may be missing from the box. If the school changed that coach's rights in the same second, the note under the box is out of date until it is closed.
- **Closing a child's drawer in the admin panel** drops an unsaved edit without asking, as the drawer's other forms do.

## Before it goes live
Read these three functions on production. If one differs, something changed since the migration was written: stop and rebuild it. md5 of `pg_get_functiondef`: `merge_students` starts `5d38feec`, `lock_student_merge` `44367e4a`, `guard_tenant_columns` `338e1a14`.

## Gate before each commit joins
**These four first. An unticked box stops it.**
- [x] A parent can't reach the coach's original words, an unshared or taken-back update, the old school's history or another family's child, by any route.
- [x] Saving grades, clearing one, promoting, deleting a level, merging and deleting a child all still work.
- [x] A merge, a school move or a deleted level never shows as an assessment or a promotion.
- [x] A failing timeline never hides what a parent owes, and never stops a coach marking.

**Then:**
- [x] Every refusal is tested, and each test fails without the fix.
- [x] The agent wrote only its own files, and its browser tests passed on the exact commit I am joining.
- [ ] Rewritten database functions are proven by diff (done), and match production before the push (just before going live).
- [x] Every new admin save that changes a badge is in `lib/countChanges.ts`.
- [x] Types, both apps' tests, database tests and the billing tests twice all pass.
- [ ] The cut-off times are met, or Release 2 waits whole.

## Checks to keep afterwards
1. A merge refuses any table linked to a child that it doesn't know how to move. Already there.
2. A database test keeps the history tables closed and free of links to levels, skills and grades. Release 2 adds the update tables to it.
