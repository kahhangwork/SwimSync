# Wave 17 B1: Extend fixes, then packages with no end date

2026-12-22 · Status in [plan index](README.md). Reviewed by `plan-reviewer`. The user approved Part A on 2026-12-22. On 2026-12-22 the user also asked to build Part B locally ahead of the freeze. B0 decisions are in the [Waves 16–19 plan](ADMIN_WAVES_16_19_PLAN.md#b0-decisions-settled-2026-12-22).

**Released 2026-12-22.** Both parts are live in v1.2.3, and the user moved the billing freeze to 2027-01-01. The dates and freeze notes below record the plan as it was. [Standing rule S1](COMMENT_PURGE_PLAN.md) holds the current limits.

Two separate releases, each safe on its own. Part A is admin app only, aims for 25 Dec and changes no database. Part B changes the database after December is billed and you delete the billing freeze file.

## Decided with you
- No-end-date packages can be sold only once B2 (notice and no-show charges) ships. B1 prepares for them and shows nothing new.
- "Remove end date" on a held package arrives with B2, behind a confirmation popup that states the consequence.
- Undo is "Restore end date": back to exactly the date it had, nothing else.

## Part A: Extend fixes (no migration, no function deploy)
1. Branch from origin/main after v1.2.1 is tagged and verified, and local main is rebased.
   - ⚠ RISK 2 MITIGATION: Go or no-go at 12:00 on 24 Dec. All four must be yes: v1.2.1 verified, Part A reviewed, tests green, latest scheduled nightly green. Any no means Part A waits until after the freeze, as its own release.
   - ⚠ RISK 10 MITIGATION: Do NOT ship Part A with v1.2.1 or Part B. Do NOT start or re-run the nightly. Ask the user.
2. Extend dialog: extra weeks or an exact later end date. Show the resulting date first. Send days through the existing `extend_package`, worked out from a fresh read.
   - ⚠ RISK 6 MITIGATION: Work out days in one tested helper on YYYY-MM-DD strings. Never `new Date` on a bare date. Test a month end, 31 Dec to 1 Jan and 29 Feb.
   - ⚠ RISK 6 MITIGATION: The picker allows only the current end + 1 day to + 365 days.
   - ⚠ RISK 6 MITIGATION: After saving, show the date read back from the database. If it differs from the one chosen, say so. Two admins extending at the same moment can still add both extensions, and only step 13 prevents that.
   - ⚠ RISK 6 MITIGATION: If the new date is still in the past, the preview says the package will still have ended.
3. Show the database's own refusal instead of "Could not extend that package", with a fallback for an empty message.
4. Show each manual extension's date, days and reason in the package's info popup.
   - ⚠ RISK 9 MITIGATION: One read per table page, never one per row. A failed read says so in the popup and the table keeps working.
5. After a save, Extend draws nothing and asks nothing. If the old end date has passed, it says that lessons already marked after it may now be covered, and points to *Check marked lessons*, where the admin sees the whole list.
   - Decided 2026-12-22: the "Draw from package / Keep as ad-hoc" question after extending moves to step 13. `draw_package_backlog` takes only the package ID and rebuilds its list when Draw is pressed, so it can draw lessons the admin was not shown if something changes while the question is open.
   - Known limit until step 13: *Check marked lessons* already has this gap today. Part A does not change it.
6. Moved to step 13. The number is kept so the other steps keep theirs.
   - ⚠ RISK 3 MITIGATION: Test one credit left with an older ad-hoc lesson and a newly covered one. Extend must not call the draw function.
7. Tests: weeks and date paths, today, a past date, over 365 days, an expired package, a refused save, a failed history read, and an extend that calls no draw. Prove each fails without the change.
   - ⚠ RISK 9 MITIGATION: Search the browser drivers for the dialog wording before changing it. Update `verify-packages-admin`, `verify-package-draw-at-marking` and `verify-single-child-packages` in the same commit and run each with `--only`.
8. Release through `/deploy` on your word, by 25 Dec.
   - ⚠ RISK 10 MITIGATION: Local main also holds Part B. Release only the commits below `package_no_expiry`, from a branch at the last Part A commit. Never push local main while Part B waits.
   - ⚠ RISK 2 MITIGATION: Confirm it is live with `scripts/watch-deploy.sh --expect` and a string only the new dialog has.
   - ⚠ RISK 2 MITIGATION: If no scheduled nightly containing Part A has passed by 12:00 on 27 Dec, ask the user about a revert then. From 00:00 on 28 Dec the freeze check blocks package changes, reverts included.

## Part B: understand packages with no end date (after the freeze)
9. Migration 1: add `no_expiry` (default false) to products and purchases. An active purchase has an end date unless `no_expiry` is set.
   - ⚠ RISK 4 MITIGATION: The existing package triggers refuse `no_expiry` from any signed-in user until B2. A purchase copies it from its product, never from the request. Test as an admin and as a parent, proven red first.
   - ⚠ RISK 8 MITIGATION: Keep weeks required and above 0, and let `no_expiry` override them. A product with no end date then holds a placeholder number of weeks, so every screen must check `no_expiry` first and never show it.
   - ⚠ RISK 8 MITIGATION: Count the production rows each new constraint checks before writing it.
   - Built locally 2026-12-22 as `20261222000100_package_no_expiry.sql`, not deployed. Production held 1 product and no purchases.
   - A purchase with `no_expiry` whose product also has it was sold without an end date, so there is nothing to restore. If only the purchase has it, the end date was removed and can be restored.
   - The trigger works out the restored date itself, and refuses to remove an end date it could not restore exactly.
10. A purchase whose end date was removed keeps its weeks and extension days.
    - ⚠ RISK 7 MITIGATION: While `no_expiry` is set, holidays, cancellations and Extend leave those day counts unchanged.
    - Migration 1 already refuses a change to those day counts while `no_expiry` is set. Until Migration 2, voiding a holiday or cancelling a lesson for a child on such a package fails as a whole.
    - ⚠ RISK 7 MITIGATION: Migration 2 makes `apply_holiday_reconcile` and `apply_cancel_reconcile` skip these packages, cancelled ones included, and leave their extension rows alone. `holiday_covering_package` ignores the end date today and still picks them by their placeholder weeks.
    - ⚠ RISK 7 MITIGATION: Test: set `no_expiry` on a dated purchase, void a holiday, cancel a lesson, clear `no_expiry`. The end date must equal the original exactly.
11. Migration 2: update every function that reads expiry, one by one, from its live body.
    - ⚠ RISK 1 MITIGATION: Build the list from the live database: 20 functions read the end date and 12 read weeks today. Mark each changed, or unchanged with the reason.
    - ⚠ RISK 1 MITIGATION: Prove each change with a before-and-after diff, and compare each body on production with local before pushing. Do NOT change any existing function signature.
    - ⚠ RISK 1 MITIGATION: With dated purchases only, every changed function returns exactly the same rows before and after.
    - ⚠ RISK 10 MITIGATION: Migration 1 is live and verified before Migration 2 is merged. No other migration is in flight.
    - Built 2026-12-22 as `20261222000200_package_no_expiry_readers.sql` on local branch `db/package-no-expiry-readers`, unmerged. It covers the database side of steps 10 to 13. Fifteen functions changed, and `package_expiry_readers.test.sql` lists every reader with what it does for a package without an end date.
    - Before and after results were identical on ten driver fixtures at six dates. The product and purchase tables add a `no_expiry` field, which is the one intended difference. The 17 replaced bodies matched production on 2026-12-22. Compare them again before pushing.
12. Rules: a child's own package pays before a shared one, as `package_candidates_for` ranks them today. Within each group, the earliest end date pays first and no end date pays last. No expiry reminders. "Running low" by lesson count only. Holidays never extend a package sold without an end date. Extend refuses one.
13. Add a draw limited to lessons after the old end date and up to the new one, and use it in Extend to ask "Draw from package / Keep as ad-hoc" after a save, in place of the step 5 message. Add a new extend function that takes the end date the admin saw and refuses if it has changed.
    - ⚠ RISK 3 MITIGATION: The preview and the draw share one server function and the same first and last dates, even if the package is extended again meanwhile. Grant both functions in the same migration.
    - ⚠ RISK 3 MITIGATION: Test lessons before and after the old end date, a lesson drawn from another package, and a second extension while the question is open. Older lessons kept ad-hoc are never in the list.
    - Functions for the apps: `extend_package_to` takes the end date the admin saw and refuses if it moved. `package_backlog_page` previews lessons between two dates and returns a fingerprint. `draw_previewed_lessons` draws them only if the fingerprint still matches, so nothing the admin was not shown can be drawn. It also holds those lessons' attendance, so a correction or an invoice made at the same moment waits. Two live sessions showed the first version could charge an absent lesson. The older `draw_package_backlog` still has that gap until the apps stop using it. Both accept no dates, so *Check marked lessons* can use them too.
    - Apps built 2026-12-22 on local branch `feat/w17-no-expiry-apps`. A test with two sessions showed the live `draw_package_backlog` charges a lesson being marked absent, and both draws and invoices the same lesson. Locking it needs its own migration, after the apps are live.
    - Migration 3, `20261222000300_lock_legacy_package_draw.sql`, released 2026-12-22 as v1.2.4. `draw_package_backlog` only refuses and says to reload. No app can call `extend_package`, which `extend_package_to` still uses.
14. Apps: show "No end date" on admin Packages, Students, Parents, Make-ups and renewals, the parent Billing card, the public pay page and emails. Fix the readers that drop or reject an empty date.
    - ⚠ RISK 5 MITIGATION: Include the `public-package` and `package-emails` functions. Test every reader with an undated purchase created directly by the fixture.
    - Built 2026-12-22 on `feat/w17-no-expiry-apps`, with `verify-package-no-expiry` covering both apps and the pay page.
15. Tests: dated and undated packages in one family, shared and one-child (a child's own undated package pays before a shared dated one), holiday, cancellation, refund, renewal, carried over. Database tests, billing engine tests twice, app tests, package drivers.
    - ⚠ RISK 1 MITIGATION: Record the count of existing package tests before and after. A lower count is a lost test.
16. Release order: Migration 1, Migration 2, `public-package`, `package-emails`, then apps. Regenerate types in the same commit as each migration.
    - ⚠ RISK 10 MITIGATION: Re-read production's active package count before each step. It was 0 on 22 Dec.

## Left for B2
All questions here were answered on 2026-12-22. The [B2 plan](WAVE17_B2_ABSENCE_CHARGES_PLAN.md) carries the work.
- The sell option, Remove and Restore end date with their popups, and the no-show charge.
- With the sell option, show No end date beside the package in *Record a sale* too. Only the carried-over form says it today.
- Settled 2026-12-22: a used up package without an end date keeps showing as running low, with a renewal prompt, until the family buys another or an admin cancels it. A dated one stops 30 days after it ends. Still to check: this can also show two prompts for one family, or a shared renewal the sale rules would refuse because a child now has their own package.
- Coverage shows the package with the earliest end date, not always the child's own package that pays first. Dated packages already do this. Settled: show the package that pays first.
- Coverage also counts a dated package for a class category the child does not take towards the running low warning, and shows no package for a child without a class. Both are how dated packages behave today.
- Settled, leave it: if a child has their own package without an end date and the family also has a shared dated one with lessons left, a holiday extends the shared one. The sale rules make this pair rare.
- Settled, leave it: if an end date is removed after a holiday extended the package, a later recheck of that holiday can also extend the family's other dated package. Restoring then leaves both extended.
- Settled, leave it: Restore returns the exact old end date, but if a holiday behind it was undone meanwhile, the next recheck of that holiday takes those days back.

## Checks (confirmed by the user 2026-12-22, built with Part B)
- A database test that lists every function reading `expires_on`, `validity_weeks` or `no_expiry` and refuses a new one nobody reviewed.
- A database test that an admin and a parent cannot set `no_expiry`, kept until B2 changes it on purpose.

## Pre-commit gate
Each box blocks only the commit or release that delivers its step. Every Part B box must be ticked before B2 is enabled.

Highest value:
- [x] Part A: go or no-go passed and the latest scheduled nightly is green.
- [x] Part A: the saved date is read back, and extending never draws a lesson.
- [x] Part B, Migration 2: dated-only results are identical before and after, and production bodies were compared.
- [ ] Part B, Migration 1: a signed-in user setting `no_expiry` is refused, proven red first.

Also:
- [ ] Part A: drivers updated, each run red then green.
- [ ] Part B, Migration 2: database reader list built live and every entry marked.
- [x] Part B, functions and apps: every reader handles an undated purchase, including the email and pay page functions. No screen shows placeholder weeks.
- [ ] Part B, Migration 2: Restore returns the exact old date.
- [x] Each part ships alone, in the order above.
- [ ] Every new test fails without the change. `check-lint.sh` and `check-no-comments.sh` pass.
