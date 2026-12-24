# App redesign: build plan for the parent and coach app

2026-12-23 · Approved by the user. **Done 2026-12-24.** Status in [plan index](../README.md). In this plan, "you" is the user.

Design: the approved mock-up, [`docs/design/app-redesign/`](../design/app-redesign/index.html). Open it in a browser and press everything before writing a screen.
The admin and database half is [ADMIN_NOTICE_PAYMENTS_PLAN.md](ADMIN_NOTICE_PAYMENTS_PLAN.md), built by a second session at the same time.
The releases, the order and the gate for both sessions are here.
Goal: live before December is billed, without harming December's invoices, marks or payments.

**Starting the app session:** read this plan, then `/worktree-start`, then the first unticked A step.

## Order across both sessions
Do the lowest number that isn't done. The two sessions work side by side only where it says so.

⚠ **A push to `main` puts everything on `main` live.** Keep finished work on its own branch until its release is next. Never land it early.

0. **Clear the way.** The S$0 billing worktree (`feat/zero-price-block`) is on `main`. Migrations `20261223000500` and `20261223000600` are live, database first. They were on local `main` but not on production on 23 Dec, and every push to `main` carries them.
1. **Side by side:** app session does A1 (Expo). Admin session does B1 (database) and keeps it on its `db/` branch.
2. **Release 1 goes live:** A1 alone. Then B1 lands on local `main`, not pushed.
3. **Side by side:** app session merges local `main` and does A2 (coach app). Admin session does B2 (admin screens) in its worktree and keeps it there.
4. **Release 2 goes live:** B1 first, then A2.
5. App session does A3 (parent app).
6. **Release 3 goes live:** B3's database change first, then A3 and B2.
7. **Before December is billed**, below.

When you finish a step, tick it here from the main folder, on `main`:
- [x] Step 0 (v1.2.16, 23 Dec)
- [x] A1 built (`feat/app-expo-58`, waits for your look at the pictures)
- [x] B1 built (on local `main` since 24 Dec, not pushed)
- [x] Release 1 live (v1.2.17, 24 Dec)
- [x] A2 built (`feat/coach-app`, waits for your look at the pictures)
- [x] Release 2 live (v1.2.18, 24 Dec)
- [x] B2 built (`feat/admin-notices-payments`, waits for release 3)
- [x] A3 built (`feat/parent-app`)
- [x] B3 built
- [x] Release 3 live (v1.3.0, 24 Dec)

## What I need from you
- For each release: a look at the pictures, then a yes to one full GitHub browser run (about 22 minutes) and to going live.
- A time for each check: 25 Dec, 27 Dec and 30 Dec. A missed check moves that release. It never skips the run.

## Three releases
1. **Expo update**, same look. Live by 25 Dec.
2. **Coach app**, with all the database additions. Live by 27 Dec.
3. **Parent app and admin screens.** Live by 30 Dec.

- Anything not passing by the evening of 30 Dec waits until December is billed.
- Once the 31 Dec run starts, nothing goes live except an undo you approve.
- ⚠ RISK 2 MITIGATION: before each release, write down the last good version and how to undo to it. B1 only adds things, so today's app must still pass `verify-smoke-app` on the new database.
  - B3 takes something away. If the coach app ever goes back to the old version, run B3's undo file too, or its Remove button shows an error.

## Who owns what
- **Session A, parent and coach app:** its own worktree. Owns `SwimSyncApp/` and the app's browser tests. Writes no migration.
- **Session B, admin and database:** migrations in the main folder on a short `db/` branch, then its own worktree. Owns `supabase/` and `SwimSyncAdmin/`.
- ⚠ RISK 6 MITIGATION:
  - The price and coach split is on local main (`601c0799`). B still waits for the S$0 billing worktree, because it owns the Invoices page. If that isn't on main by 6 PM on 24 Dec, ask you: B's database part goes first, or release 2 moves.
  - Never switch the main folder's branch while it holds another session's files. While B1 is on its `db/` branch there, the admin session commits it and switches back to `main` whenever it stops.
  - One session at a time on the shared database. No browser test while anything else uses it.
  - Documents are written from the main folder, on main, at close.

## Session A: parent and coach app

### A1. Expo 52 to 58
- Tried on a throwaway copy on 23 Dec: the web version builds, sign-in and sign-up display correctly, 975 of 980 tests pass. Screens after sign-in are untested.
- You approved five packages: react-dom, react-native-reanimated, react-native-worklets, @react-native/jest-preset, @types/react-dom. `TabBar.tsx` takes its type from expo-router, so no sixth is needed.
- ⚠ RISK 3 MITIGATION:
  - The new version needs Node 22.13 or later. GitHub's checks use Node 20, so change all five places to 22 in the same commit.
  - Before going live, check the Node version in Vercel's settings for the app. If it isn't 22 or 24, stop and ask you.
  - Repeat the trial on Node 22 or 24. The first one ran on Node 25, which isn't supported.
  - Move `splash` in `app.json` to its plugin. `expo-doctor` must pass every check.
  - Same number of tests or more, none failing, none skipped. Type errors must be 0.
  - Run these four first: `verify-stale-screen`, `verify-coach-marking`, `verify-bulk-setall`, `verify-app-auth`.
  - Not live and passing by 26 Dec: undo it. The new screens use nothing that needs the update.

### A2. Coach app: Today, Week, Me
- **Today:** marking on the first screen. It ran, Rained out or Cancelled. Present or Absent, All present, All absent, and three dots for the full list. A trial asks free or paid. Save stays grey until every child is marked.
- **Later lessons:** "Same for my later lessons" when rained out or cancelled. Each lesson saves separately, and a failed one is named.
- **Parent informed:** Absent is already filled in. Coaches see it and can't record it.
- **Week:** children's names, map link, parents' notes, last lessons, skills, Find a child.
- **Me:** My pay, PayNow, password, sign out.
- The coach's "Remove from class" button goes. Web addresses such as `/schedule` stay.
- ⚠ RISK 1 MITIGATION, because these marks decide December's invoices:
  - Save only through today's `useSaveAttendance` and `toDBStatus`. No new status and no second way to save.
  - Tests pin every button to its saved status. Cancelled still saves `cancelled_coach` marks. It does not cancel the lesson.
  - Tests: opening the screen, or leaving without Save, writes nothing. All present keeps informed children Absent, unless the coach already tapped Present, and leaves trials unanswered.
  - Test: when the second of two saves fails, the first stays saved.
  - "Later" means today in Singapore, and only lessons the database lets this coach mark.
  - "Later" skips any lesson the coach has already started marking.
  - Today's save replaces whatever is there. So load each later lesson again just before saving it, and skip and name it if anyone has marked it since. Test it with an admin saving first.
  - A notice never changes a mark the coach has already tapped, or one already saved. Absent is filled in only for a child with no mark.
  - Test in both apps: save Present for a child whose parent informed, reopen, correct another child, save. The first child stays Present.
  - No change to `lib/attendance*.ts`, `markableFloor.ts` or `lessonDates.ts`. No app address removed.
- ⚠ RISK 2 MITIGATION, for the browser tests this breaks:
  - Update each test in the same commit as its screen. Count its checks before and after. Fewer needs your yes.
  - `verify-coach-remove-student` now proves the coach has no button and the admin still does.

### A3. Parent app: Home, Lessons, Payments, Account
- **Home:** next lesson, cancellations, what to pay, lessons left, each child.
- **Lessons:** the next 4 weeks and past lessons, all children together.
- **Can't make it:** pick lessons, confirm in a popup, saved at once. Can be taken back until the lesson starts.
- **Payments:** to pay, lessons left, price per lesson, buy a package, "I've paid" with a popup, "The school hasn't received this payment", past payments in one list, "comes off your next invoice".
- **Contact the school:** in Account and on each lesson. Hidden until you enter a number.
- Both pay pages sent by email or WhatsApp also show "not received".
- ⚠ RISK 7 MITIGATION:
  - Every amount comes from the database, never worked out in the app.
  - Test with a parent who owes money: the screen shows that amount, not S$0.00. A failed load shows an error.
  - The database decides "your own child" and "before the lesson starts", not the phone.
  - "Missed lessons are free" lives in one place, so it's easy to change when charging starts.
  - "Can't make it" sends only what the parent changed, so it can't erase a notice an admin recorded meanwhile. Taking a notice back names that exact notice, so an old screen can't take back a newer one.
  - Every save waits for the answer and shows any error.

## Before December is billed
- The 31 Dec run passes on the exact live version, then the usual checks in standing rule S1.
- ⚠ RISK 1 MITIGATION: list December's absent marks that have a parent notice, for you to check.

## Gate before each commit
- [ ] Marks save only the old way, and every button is pinned to its status.
- [ ] Every refusal is tested, and the test fails without the fix.
- [ ] No browser test lost a check.
- [ ] Node 22 or later on GitHub and Vercel.
- [ ] `scripts/check-billing-freeze.sh` passes. It allows billing changes until 31 December, and again once you delete the freeze file.

## Not in this plan
Charging for missed lessons, the coach pay question, notifications, and the app stores.

## As shipped (24 December 2026)
Decisions taken while building, where the mock-up was silent:
- **Coach:** the location filter chips are gone. A coach's own unsaved marks win over a change an admin made meanwhile, as before. A rained-out later lesson with a shadowing coach is left to the coach.
- **Parent:** *Add a child* and *Join a school* stay pages. "Who is it for?" is asked only for a one-child package. The invite code shows even with referrals off, but a discount is promised only when every
  package gives one. A class with no price says to ask the school.
