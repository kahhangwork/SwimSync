# Database test audit, Part 1 · 2026-12-23

Scope: `supabase/tests/*.sql`, 135 files, 3,543 tests, at `680ac2b4`. The audit itself changed no test, function or table rule.

## Status

The owner approved four things on 2026-12-23: the refusal tests, hiding class prices from roles without Pricing, closing the direct child insert, and a PRD line saying the platform admin may record refunds. Repeats stay: they are cheap extra checks on security.

- Done: `wrong_person_refused.test.sql` (section 1) and G4, G5 and G6 in `partial_payment_followups` (section 2).
- Next: class prices and the child insert, each with a migration. Then the PRD line.
- Done, live with v1.2.16: the five tests that can't fail (`aa009063`).
- Not approved yet: section 4.

## Result

- The live rules checked by hand are right. No live bug was found.
- 3,543 of 3,543 tests pass with nothing broken. 5 can't fail, and 2 billing tests pass for the wrong reason.
- 26 actions an admin can take have no test that an admin of another school is refused.
- Five "who may change this" table rules can be opened to everyone and nothing goes red, invoices included.
- About 32 tests repeat a wider test. Tests for 5 unused functions can move or go.

## 1. Gaps that matter (every one stayed green against all 135 files)

### Another school's admin

Each function's check was changed from "an admin of this record's school" to "an admin of any school".

| Area | No test notices |
|---|---|
| Money | `confirm_invoice_paid`, `generate_coach_payouts`, `mark_payout_paid`, `reverse_package_refund`, `extend_package_to`, `set_class_terms`, `void_referral_reward` |
| Lessons and bookings | `cancel_lesson`, `restore_lesson`, `mark_day_holiday`, `unmark_day_holiday`, `book_trial`, `cancel_trial_booking`, `cancel_makeup_booking`, `add_unclaimed_student` |
| Children and families | `approve_student_claim`, `decline_student_claim`, `undo_student_claim`, `close_student_enrolment`, `set_students_active`, `set_parent_tenant_active`, `set_referral_code_disabled` |
| Coaches | `assign_session_coach`, `set_session_main_coach`, `assign_class_shadow`, `end_class_shadow` |

Tried by hand on two: today another school's admin is refused. With the check broken they mark this school's invoice, and its coach's wages, as paid.

Also unnoticed: 5 that only read (`package_month_funding`, `preview_package_price`, `my_admin_permissions`, `enrolment_start_bounds`, `admin_tables.backlog_source`) and 5 internal ones (`extend_package`, `can_restore_admin`, `guard_class_price`, `enforce_parent_package_lifecycle`, `enforce_holiday_admin_only`).

Three of the 26 have a second check behind the first with the same message: `extend_package_to`, `assign_session_coach` and the trial half of `add_unclaimed_student`. Removing one alone lets nobody in.

**Fixed:** `wrong_person_refused.test.sql` calls all 26 as another school's admin and checks the refusal message.

### No refusal test at all

With the permission check deleted, nothing goes red for: `mark_payout_paid`, `generate_coach_payouts`, `write_off_parent_balance`, `set_class_terms`, `void_referral_reward`, `reassign_student_tenant`, `remove_admin_role`, `reactivate_admin`, `prepare_admin_delete`, `delete_role`, `rename_role`, `unmark_day_holiday`, `assign_session_coach`, `set_session_main_coach`, `assign_class_shadow`, `end_class_shadow`, `decline_student_claim`, `undo_student_claim`, `cancel_trial_booking`, `cancel_makeup_booking`, `preview_package_price`, and the trial half of `add_unclaimed_student`. Some have a second check behind it.

**Fixed:** the same file calls each one as a view-only admin, the class's own coach, another coach and a parent, and covers the five table rules below.

### Table rules

| Rule opened to everyone | What it would allow |
|---|---|
| `invoices_update` | Tried: a parent marked their own $30 invoice paid, at $0.01. Today: 0 rows change |
| `parent_packages_update`, `student_settlements_update` | Direct edits of packages and settlements. A trigger still guards package balances |
| `makeup_bookings_insert`, `trial_bookings_insert` | Anyone signed in could write a booking |

56 single rule changes went unnoticed. Most have a second rule behind them.

## 2. Tests that can't fail (5) or pass for the wrong reason (2)

| Test | Why | Fix |
|---|---|---|
| `partial_payment_followups` :249 "G4: a coach cannot write off a balance" and :263 "G6: an admin of tenant B cannot…" | Billing. The $5 debt is typed in with no credit behind it, so a later check refuses with the same error code | Fixed: they check the message |
| `document_name_snapshot` :116 "a pre-snapshot row is NULL…" | The test sets the value to NULL, then reads it back | Fixed: removed |
| `package_draw_at_marking` :546 "49: the D6 guard sorts after…" | Compares two names typed in the test | Fixed: reads the names from `pg_trigger` |
| `roles_money` :106 "the coach still reaches their own class" | Checks a count is `>= 0` | Fixed: adds a lesson, then expects 1 |
| `roles_money` :70 "fixture: coach_serves_parent is callable" | Never NULL, and it runs as the owner | Fixed: runs as the coach, expects true |
| `roles_permissions` :195 "…commit-time role check" | Runs `SELECT 1`. The line above it does the work | Fixed: wraps that line |

Wider cause: of 642 refusal tests, 254 check only the error code and 30 accept any error. Checking the message is the fix when a file is next edited.

12 more never went red: 4 check the test's own setup, 2 have a second rule behind them, and 6 are undecided (`class_terms` other school's coach, `edge_cases` 11.8 refund, `holiday_late_buyer` first, `package_no_expiry_readers` used-up sale, `referrals` plain code, `student_claims` Confirm).

## 3. Repeats

- About 29 tests say "anon can't call X". `function_grants` already checks every function. Proved on 27 functions at once.
- `enrolment_start_date` 14, `student_gender_admin` 1a and one in `accounting_package_revenue` say "exactly one X". `recurring_gotchas` checks that for every function.
- They take milliseconds, so removing them only shortens the files.

## 4. Used only by tests

| Function | Live one | Action |
|---|---|---|
| `trial_rate_on` | The engine reads `trial_rates` itself | Remove with its 3 tests |
| `package_backlog_preview`, `package_backlog_table` | `package_backlog_page` | Move the tests to the live one first |
| `draw_package_backlog` | `draw_previewed_lessons` | Kept on purpose for old tabs. Remove later |
| `student_postcodes` | None | Remove with its tests |

`session_pay_overrides` and `class_rate_overrides` are read by payroll, but nothing can write them.

## 5. PRD against the tests

### Needs the owner

| Question | Detail |
|---|---|
| Adding a child straight into the table | PRD 2665 needs a gender. `student_claims` :359 proves an admin's login can skip that, and the duplicate check. No screen does it. Fix: close it with a migration and flip the test |
| Should Front desk see class prices? | `class_coach_terms` :78 says no, but the Classes data gives them the price |
| May the platform admin record refunds? | `package_refunds` :192 says yes. The PRD doesn't say |

### Test names out of date

`accounting_summary` :169, :181, :192 ("only the owner"; an Accounting role also works, and has no test), `admin_management` :95, `constraints` :72, `rls_isolation` "Superadmin…". `platform_overview` :180, :184 and `package_weeks_start_date` :50 test leftover columns.

### PRD lines out of date, code is right

284, 617–626, 1090, 1277, 2124, 2170, 2605, 2672–2674, 2680, 2740, 2787, 3498, 3637, 4097. The Change history help text has the same mistake as 4097.

## Suggested order

1. The new refusal file (section 1) and the two billing tests (section 2). Tests only, so the billing freeze on 2027-01-01 doesn't stop them.
2. The five tests that can't fail.
3. The direct child insert, after the owner decides.
4. Repeats and unused functions, when next in those files.

## How it was tested

- Private copies of the local database, with no network, one change at a time, undone and checked against a fingerprint. The real database was only read.
- 14,213 changes: 304 were not valid, and 4,450 went unnoticed on the first pass. Most of those are harmless (log wording, a second rule behind the first). The ones named here were re-run against all 135 files.
- 280 of the 3,541 different test names never went red on the first pass. Follow-up runs and aimed changes left the 17 listed in section 2.
- Weak spots: a run stopped after two red files, so most repeats were not looked for. Column, foreign key and service-role changes ran against the 25 closest files. Engine, browser and `supabase/tests/http` tests were not run, and may catch some gaps. The unnoticed changes were not all read one by one.
