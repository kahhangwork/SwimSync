# Admin panel test audit, Part 1 (report only) · 2026-12-23

Scope: `SwimChapterAdmin`, 367 files, 3,321 tests, at `abd51b66`. No admin code or test was changed. `A/` means `SwimChapterAdmin/app/(admin)/`.

## Status

Merged with release 5 of the admin redesign (2026-12-23): section 1, the first three rows of section 2, `statusTone` and `RowMenu` in section 3, and `csv`, `tableSearch`, `referralDiscount` and `classColours` in section 4. Kept on purpose: the `testTimezone` test, a cheap check that dates and the zone name agree. The table sort check and the Students, Trials and Make-ups rows went live in v1.2.11 (2026-12-23). Still open: the unused billing code (after December is billed).

## Result

3,320 of 3,321 tests went red when the thing they protect was broken. One can't fail. About 61 can go: 5 repeats, 2 for a sort no page uses, 54 for unused code. Four realistic failures turn nothing red.

## 1. Wrong on screen

| What | Proof | Fix |
|---|---|---|
| Voiding a used credit note always says the invoice "becomes OUTSTANDING again — the parent will owe it". For a PAID invoice it stays paid and the amount goes on the parent's next invoice | `A/credit-notes/domain/creditNoteVoidState.ts` against PRD 703-709 and `void_credit_note()`. `creditNoteVoidState.test.ts` holds the old wording | Pass the invoice status in, or word it for both cases. Billing path |

## 2. Failures nothing catches (all 3,321 tests stayed green, re-run by hand)

| Break | What a user would see | Fix |
|---|---|---|
| `useLessonDetail.ts`: ignore a failed attendance read | A marked lesson can look unmarked | A test with a failed session read. Billing path |
| `useLessonDetail.ts`: ignore a failed lesson read | A lesson page with parts missing and no error | A test with a failed lesson read. Billing path |
| `lessonDetail.save.ts`: also delete from `session_coach_absences` | Saving attendance as admin wipes who was present | Replaces "never touches session_coach_absences" in `adminAttendanceSave.test.ts`, the one test that can't fail: it lists the keys of its own fake. Billing path |
| A page returns early while loading, so its table loses the chosen sort (tried on Referrals) | Sort resets on reload | `lib/adminMarkup.drift.test.ts` looks for `useTableSort` only. Most tables use `useLocalTable`. The wider match flags pages today, so sort those out first |

## 3. Repeats (5) and an unused sort (2)

| Test | Already covered by |
|---|---|
| `lib/statusTone.test.ts` "an unpaid invoice is never red" | "Outstanding → warning" in the same file |
| `components/ui/RowMenu.test.tsx` "Escape closes it" | "Escape closes the menu, not the drawer around it" |
| `lib/testTimezone.drift.test.ts` "the runtime offset is zero by default" | "the runtime zone is the pinned one" |
| `A/makeups/dao/makeups.repo.test.ts` "uses the booking student and date for attendance" | `trials.repo.test.ts` "reads 1001 attendance marks…", same shared function |
| `A/trials/domain/useTrialsGender.test.ts` "starts with no gender chosen" | The next test. Move its one assertion there |
| `A/students/ui/StudentTable.test.tsx` "opens sorted by Class…" and "one click on Class reverses…" | They test the browser-side sort. The only live page always sorts on the server |

## 4. Unused code and its 54 tests

| Code | Tests | Note |
|---|---|---|
| `A/invoices/domain/runDay.ts`, `paymentDays.ts`, the save handlers in `useTenantBilling.ts`, the UEN case in `paynow.ts` | 10 | Billing path. Settings → Invoices and PayNow replaced it |
| `studentRows.ts`: `countLessons`, `toStudentRow`, `matchesFilters`, `classSortKey` | 17 | First add a test for `isUnclaimed`: it is live and has no other cover |
| `lib/csv.ts`: `exportCsv`, `isTruncated` | 4 | `completeCsv.test.ts` covers the live export and its UTF-8 marker |
| `lib/tableSearch.ts`: `matchesAnyField` | 4 | |
| `lib/referralDiscount.ts`: `resolveReferralDiscount` | 4 | |
| `lib/studentCounts.ts`: `inactiveNote`, `inactiveLabel` | 3 | |
| `lib/classColours.ts`: `isKnownColourKey` | 1 | |
| `backlogDraw.ts`: `summariseBacklog` | 1 | Billing path |
| `skillProgress.ts`: `summariseSkillProgress`, `topGrade` | 10 | Tests only. The code must match the app's copy, where it is live and has the same tests |

Also unused, with no tests to remove: `fetchStudents` in `students.repo.ts`, `toTotals` in `studentScope.ts`.

## 5. PRD against the tests

- One parent per child (PRD 543) is enforced by the database since 2026-12-21, but Students and Platform screens and their tests still handle several parents. Harmless. Owner's call.
- `A/students/ui/ContactModal.tsx:135` links to "Parent claims". The page is called "Parent requests". `verify-contact-details.mjs:270` looks for the old words too.
- Coaches saw the class price. Decided 2026-12-23 and fixed in the app, `cb123e6a`.
- PRD lines that are out of date, code is right: 3203 and 3210 (a full class is amber, not red), 3821 (Outstanding is amber), 611, 3439, 3766, 4174 (one class per child), 664, 743, 819, 820 (coach and invoices).

## When it can ship

- Rows marked billing path need another green full browser run and are frozen from 2027-01-01.
- wave17 is changing Home, Students, Families, Overview and the menu. Do the Students rows after release 4 lands, and re-check them then.

## How it was tested

- About 60,000 test-and-break runs in memory, then fresh page loads for tests a previous break could affect, then breaks to real files in two throwaway copies.
- Control: 3,321 tests with nothing broken, 0 failures. An earlier control had 20 false failures from a shortened wait. Those results were thrown out and redone.
- Whole suite on 2027-01-01, 2028-02-29 and 2031-07-15 (New York time): no failures.
- One agent read all 4,188 lines of the PRD against every test name. Two agents judged 286 unproven tests and 214 possible repeats. The main claims were re-proved by hand. Not every row of section 4 was.
- Weak spots: the PRD check read test names, and opened a test only when its name looked wrong. The repeats search used a sample of the breaks. Database, billing engine and browser tests were not audited.
