# App test audit, Part 1 (report only) · 2026-12-22

Scope: `SwimSyncApp`, 145 files, 1,047 tests, at `abd51b66`. The audit itself changed nothing. Admin, database, Deno and browser tests were not audited.

## Status

All seven items were merged with release 5 of the admin redesign (2026-12-23).

## Result

1,045 of 1,047 tests went red when the code or file they protect was broken. Two cannot fail. No test is slow, skipped or tied to today's date.

## Proposed changes

| # | Test | Reason | Proof | Do |
|---|---|---|---|---|
| 1 | `features/billing/domain/referralShare.test.ts`: "renders one card per membership that has a code, never a shared one" | Can't fail | It filters a list written inside the test and calls no app code. No app test runs `ReferralSection.tsx` or `useReferral.ts` (0 of 111 breaks reached). Only the browser test `verify-app-money` opens that card | Fix: render `ReferralSection` with two businesses and one without a code |
| 2 | `lib/attendanceSummary.test.ts`: "covers every kind the union can produce" | Can't fail | It compares a list in the test with another list in the test. Adding a new kind to the app left it green | Fix: make the list a `Record` keyed by kind, so the typecheck refuses a missing one. Otherwise delete |
| 3 | `lib/timeOfDay.test.ts`: the "with the process in ..." block, 8 tests | Repeats | Setting `process.env.TZ` inside a jest test changes nothing: all four zones read hour 23, offset 0. The 8 are copies of the two tests above them, which go red on the same break | Delete the block. CI already runs the suite in other zones through `TEST_TZ` |
| 4 | `features/schedule/domain/scheduleFormat.test.ts`: "prints the SG calendar date whatever the device timezone" | Repeats, and its name is untrue | Same cause. With the UTC pin removed from `formatSgDate` it stays green in UTC. Under `TEST_TZ=America/Los_Angeles` the two tests above it go red as well | Delete |
| 5 | `features/child-profile/domain/useChildProfile.test.ts`: "no tenant → every business's rows; a tenant → only that business's" | Repeats | Tests a test helper that `profileHarness.test.ts` already covers. Four breaks turned it red, and `profileHarness.test.ts` went red on all four | Delete |
| 6 | `lib/claimCandidates.test.ts`: `isPendingOutcome`, 2 tests | Covers unused code | Nothing in either app calls the function | Delete with the function |
| 7 | `lib/scheduleWeek.test.ts`: `weekdayOf` lines in 3 tests | Covers unused code | Only this test calls the function | Point them at `mondayFirstIndex`, then delete the function |

Items 3 to 5 remove 10 tests, item 6 removes 2. Items 1 and 2 are repaired.

Item 1 is on a billing path (`SwimSyncApp/features/billing/`), so pushing it needs another green full browser run. Items 2 to 7 are not.

## Leave, with a note

- `lib/lessonDates.test.ts` has the same zone switching in 4 places. A drift test pins the file to the admin copy, so change both or neither.
- `cycleGrade`, `monthBounds`, `previousBillingMonth`, `nextSgDay`, `unmarkedDates` and `unmarkedStudents` are unused in this app, but their files are pinned to copies the admin panel or billing engine uses.
- About 200 tests overlap with another test on the breaks sampled. The ones read by hand use different inputs or test the same rule at another level, so overlap alone is not a reason to delete.

## How it was tested

- 2,937 one-line breaks in memory, plus 91 breaks to real files in throwaway copies. 17,380 catches, 6 of them timeouts, each confirmed another way.
- Whole suite on 2027-01-01, 2027-03-31, 2028-02-29 and 2031-07-15, and in New York and Singapore time: no failures.
- Decisions in the test names were compared with `PRD.md` by keyword search. No conflict found. This is the weakest check here.
- The repeats search used about a third of the breaks, because another session's browser tests needed the machine.
