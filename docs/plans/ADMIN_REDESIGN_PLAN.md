# Admin redesign: 6 releases in 3 pull requests, live before you bill December

Mock-up you approved: https://claude.ai/artifact/Nx4Ys2aAEWARu6oCb8esgs. Admin panel only. The parent and coach apps don't change. Reviewed by `plan-reviewer` and approved by the user on 22 Dec 2026. Status is in the [plan index](README.md).

## Decided with you (22 Dec 2026)
- Deep navy menu. Every table keeps every column it has today.
- Home matches the mock-up, so the six numbers and the join code leave Home. The join code stays in Settings, Business profile, and also shows read-only on Students, Families, because the Front desk role can't open Business profile.
- Coaches gains the pay columns, without sorting or filtering by them.
- Releases 1, 2, 4 and 5 go live once their checks pass, and I tell you what changed. Releases 3a and 3b wait for your yes.
- Two nightlies approved, which I start by hand (about 21 minutes each): one after release 2, one after the last release before you bill. Any other nightly started by hand needs a new yes. The scheduled 3:17 am run carries on as usual.
- Billing becomes three tabs: Overview, Monthly invoices, Packages. Credit notes opens from inside Monthly invoices, and Referrals moves to the
  Students section. Every address and permission stays.
- Each student gets a payment tag, Monthly or Package: a label for how the family usually pays, never used to mark or bill a lesson.
- No notice for other schools. The billing freeze starts 1 Jan 2027. If a nightly is red, billing waits.

## How it ships (changed with you, 22 Dec 2026)
This replaces any line below about when a release lands, one session per release, or running each named browser test by hand.
- **PR 1:** releases 1 and 2. Live 22 Dec as v1.2.5. **PR 2:** releases 3a and 3b. Live 22 Dec as v1.2.6. **PR 3:** release 4
  with Overview and the payment tag. Live 23 Dec as v1.2.8.
- Release 5 joins PR 3 only if it is ready by 28 Dec. Otherwise it becomes PR 4 after December is billed, and its full run needs a new yes.
- Each PR gets one full run of every browser test on GitHub, on its branch, started by hand: `gh workflow run ui-drivers.yml --ref <branch>`. You
  approved one run per PR, a repeat after each fix, and nightly 2. Any other run needs a new yes.
- A PR goes live through `/deploy` only when its run is green on the exact commit that ships. That run also counts as nightly 1.
- On the Mac: unit tests, types and lint. One browser test at a time only to track down a red.
- Releases in a PR share a session, and their separate parts are built at the same time with `/parallel-build`. Each release is still its own commits.
- Accepted: a PR is undone as a whole, and a problem in 3a holds up 3b.

## Rules for every release
- Every page keeps its address, and new settings pages get new ones. Nothing is forwarded, so undoing is clean.
- `lib/adminNav.ts` stays one flat list with one permission area per page. Sections and tabs only group it.
  - ⚠ RISK 4 MITIGATION: Add each new address to that list in the commit that creates the page. A page missing from it falls back to the Operations permission, which would open billing settings to front desk. `lib/adminNav.test.ts` pins each area: coach-pay is Wages, referrals and packages are Packages, invoices is Billing, class-types is Operations, setup is open like Home.
  - ⚠ RISK 4 MITIGATION: Build the menu and tabs only from `navFor()`. One test runs owner, front desk, billing-view, packages-only and wages-only roles, plus the platform admin. Every link shown is allowed, every section opens on a tab that role can see, and every page sits in exactly one section.
- No change to billing amounts or the billing engine. Do NOT add any override, force or skip control.
- The same loading, empty, error and view-only states stay on every page.
- Browser tests change in the same commit. Then `/commit-review`, then `/deploy`.
  - ⚠ RISK 8 MITIGATION: Every browser test passes in the PR's full run before it goes live. The ones named below are where to look first.
  - ⚠ RISK 8 MITIGATION: Before changing a heading, sentence or test id, search the whole repo for it and update every reader in the same commit. Where a test checks that something is absent, the same run also proves it can appear.
- ⚠ RISK 2 MITIGATION: Releases meant for before billing are live by the end of 30 Dec, so nightly 2 runs on 31 Dec with a day to spare. After nightly 1 starts, nothing more lands until it is green. After nightly 2 starts, nothing at all lands until December is billed, except a revert you say yes to. The freeze check can't see the menu or shared parts, so this rule covers them.
- Undo: revert that release's app commits and ship the revert through `/deploy`, newest release first. Settings save to the same places as today, so no data needs converting. From 1 Jan, every revert needs your yes.
  - ⚠ RISK 5 MITIGATION: Never revert a commit that holds a migration. A database undo is its tested file in `supabase/rollback/`.

## Before release 1
- This plan has an index row and a `BACKLOG.md` entry. The mock-up's page, style and script are in `docs/design/admin-redesign/`, without its screenshots of today's pages. Where it and this plan differ, this plan wins. Done 22 Dec.
- ⚠ RISK 12 MITIGATION: Wave 17's draw lock (`dbb41269`) goes live first. It is merged on your computer but not released. Release 1 waits for a green nightly that contains it and no redesign work. Record that run's number.
- Tell the Wave 17 session before editing the main folder. Only one session builds at a time.

## Release 1: menu, tabs and new look (about 30 min)
- First, add `lib/tableColumns.drift.test.ts`, which pins the column list below against today's code. It passes before anything else changes.
  - ⚠ RISK 11 MITIGATION: It fails if a listed table is missing or has no columns. Prove that by removing one column. A later release may move a table to another file, but may not drop or rename a column without your yes.
- 8 sections in a navy menu with the school's name: Home, Schedule, Students, Classes, Billing, Team, Reports, Settings. Tabs sit under the title bar. A section or tab your role can't open stays hidden. Narrow screens keep the Menu button.
- One place fetches the four counts (unmarked, unbilled, requests, no class) for both the menu and the tabs.
  - ⚠ RISK 8 MITIGATION: They still refresh on every page change, as today. A test proves it.
- Page headings take the new names: Families, No class yet, Monthly pay, Lessons to mark, Levels and grades, Business profile.
- Files: `lib/adminNav.ts`, `components/Sidebar.tsx`, `components/PageHeader.tsx`, new `components/SectionTabs.tsx` and `components/NavCountsProvider.tsx`, `app/(admin)/layout.tsx`, `DESIGN.md`, both `tailwind.config` files, and their tests.
  - ⚠ RISK 8 MITIGATION: The parent and coach app's `tailwind.config` only gains lines. A changed or removed line is a fail.
- Browser tests: active-inactive, admin-lesson-detail, admin-lesson-nav, admins, coach-wages, enrolment-start, front-desk-role, orphan-report, parent-claim, platform-admin, platform-admin-scope, roles, tenant-admin, tenant-provisioning, smoke-admin, admin-table-geometry. `sidebarLinks()` in `lib.mjs` reads tabs too. For a school admin it fails if it finds no tabs; the platform admin still sees one link and no tabs.
- Undo: revert. Nothing stored changes.

## Release 2: Settings, first half (about 1 hr)
- Settings gets its side list, search box and one Save bar. Clicking away with unsaved changes asks Save, Discard or Stay.
  - ⚠ RISK 6 MITIGATION: The Save bar uses today's database calls (the `dao/` functions) and checks the answer to each one. Do NOT reuse the page handlers that hide a failed save, such as the automatic billing switch. Settings that save together today still save together: the referral on or off, discount type, value and time limit go in one write, or a new type could be refused or meet the old value. Tests: no change writes nothing, one change writes only its own setting or group, and the page then shows what the database holds.
  - ⚠ RISK 6 MITIGATION: The browser's Back button can't be stopped to ask. So unsaved values are kept in that tab and shown again, with the Save bar, when you return. They belong to one person and one school, and signing out clears them. A test signs in to a second school in the same tab and finds none of the first school's values. If one of several saves fails, the bar stays and names what didn't save.
  - ⚠ RISK 6 MITIGATION: Just before saving, read the current values again. If another admin changed one of them meanwhile, show their value and ask, instead of overwriting it. Test this with a restored draft.
- Business profile, Locations, and Levels and grades appear inside Settings at their current addresses. Admins and Roles become one page, open at both `/admins` and `/roles`.
- New `/settings/coach-pay` takes rain pay and pay day from Wages. New `/settings/referrals` takes the programme settings from Referrals.
- Coaches gains Wages' three pay columns and its Set a rate and Change rate actions. Monthly pay keeps running payroll, opening a payout and marking it paid.
  - ⚠ RISK 7 MITIGATION: Fetch rates only for roles that can see Wages, and show the rate actions only for roles that can edit Wages, whatever they can do to coaches. Test three roles: front desk sees no pay columns and never "Not on payroll"; edit coaches with view-only Wages can't change a rate; view-only coaches with edit Wages can.
- Build the four shared parts here, because releases 2, 3a, 3b and 5 all use them: `components/ui/Person.tsx`, `Meter.tsx`, `ClassName.tsx`, `EmptyState.tsx`.
  - ⚠ RISK 10 MITIGATION: A test per part proves a cell's text reads the same with and without it, and that the number stays visible beside every bar.
- Files: new `app/(admin)/settings/` and `components/settings/`, the four shared parts, `business/`, `admins/`, `roles/`, `locations/`, `levels/`, `wages/`, `coaches/`, `referrals/`, `lib/adminNav.ts`, `lib/tierBoundaries.drift.test.ts`.
- Browser tests: admins, roles, front-desk-role, locations, levels, levels-table, level-skills, grading-admin, coach-wages, coach-disable, money-admin, referrals, carried-over-package, tenant-admin, platform-admin-scope, smoke-admin, admin-table-geometry. smoke-admin also opens each new address, and front desk typing `/settings/coach-pay` is refused.
- Then PR 1's full run.
- Undo: revert. Wages and Referrals show their settings and rates again.

## Before release 3a
- Fix the small points the final check of PR 1 found. A half-typed reward limit such as `30-` must be refused, not saved as "No limit". A lost
  reply must re-read the school name, an admin's role and the join code. An open invite must keep the role just picked while a resend finishes.
- `scripts/watch-deploy.sh` called PR 1 live from its preview build. Make it wait for the Production deployment, with a test.

## Release 3a: Class types, Packages and logo (about 1 hr, needs your yes)
- Referrals moves from Billing to the last tab of Students. Its address, its Packages permission and its link to Referral programme stay.
  - ⚠ RISK 4 MITIGATION: A role with only Packages access now sees Students holding just Referrals. The role test covers it: Students opens on
    `/referrals`, Billing opens on `/packages`, and neither offers a page the role can't open.
- New `/settings/class-types`: one row per type with most students, trial price, package to offer and class count, plus add and remove.
  - ⚠ RISK 3 MITIGATION: Each cell follows today's permission: Pricing for trial price, Operations for the rest. Saving adds a price record only for a type whose price changed.
- New `/settings/packages`: packages you sell, default for all classes, the two running-low limits, and the holiday extension days.
- Packages keeps payments to confirm and who holds a package. Trials and Holidays lose only the settings that moved.
  - ⚠ RISK 3 MITIGATION: Record a sale and Send renewal offers still list every active package. Do NOT edit Wave 17's draw, extend and sale code: `packages/domain/` files `backlogDraw`, `useBacklogDraw`, `useExtend`, `extension`, `useSale` and `usePurchaseActions`, and all of `packages/dao/`.
- Logo upload and Remove logo on Business profile. One migration adds a `tenant-logos` storage folder.
  - ⚠ RISK 5 MITIGATION: The folder itself allows only PNG or JPG up to 1 MB, and only into your own school's folder by a role that can edit the business profile. Tests refuse another school's folder, a front desk upload, a 2 MB file and an SVG.
  - ⚠ RISK 5 MITIGATION: The migration goes on its own `db/` branch, with its undo file tested, and is live before the app. Check live permissions after it.
  - A logo shows on invoice, package and credit note emails as soon as you upload it. Wait until December's invoices are out before uploading yours.
- Credit notes, Attendance and Lessons get their initials, class colours and bars here, because the freeze covers them. Lessons opens on lessons to mark when there are any, unless the address asks for the week.
- ⚠ RISK 2 MITIGATION: Add `settings/class-types/`, `settings/packages/` and `settings/invoices/` to `scripts/lib/billing-paths.txt` here, or the freeze check would miss them. Prove it: with a past freeze date, a change to each is refused.
- Files: `scripts/lib/billing-paths.txt`, `settings/class-types/`, `settings/packages/`, `packages/`, `trials/`, `holidays/`, `business/`, `credit-notes/`, `attendance/`, `lessons/`, `lib/adminNav.ts`, one migration and its undo file.
- Browser tests: carried-over-package, package-draw-at-marking, package-no-expiry, package-renewal, packages, packages-admin, single-child-packages, referrals, trials, contact-details, grading-admin, money-admin, attendance-guard, admin-lesson-detail, admin-lesson-nav, unmarked-lessons, front-desk-role, roles, smoke-admin, admin-table-geometry.
- Undo: press Remove logo first, because the emails would keep showing it. Then revert the app. The storage folder can stay.

### Built differently, and accepted (22 Dec)
- Class types is one table without the search and filters the old trial price list had. A trial price can change once a day, as before.
- A role without Packages sees no package price on Class types. Two packages with one name are told apart by lessons and length, then numbered.
- The logo is one file per school, so replacing it changes the picture at once, even if saving its address then fails.
- An owner can copy a file of another type in from their own PayNow folder. They can already host that file publicly there.
- The Invoices and PayNow example never promises a date, because nothing bills automatically in production.
- UEN and PayNow mobile save together, so a half-finished save can't send payments to an old number.

## Release 3b: Invoices, on its own (about 1 hr, needs your yes, live by 30 Dec)
- The tab and heading become "Monthly invoices". Credit notes leaves the tabs and opens from a link on that page, with a way back.
  - ⚠ RISK 4 MITIGATION: `/credit-notes` stays in `lib/adminNav.ts` as Billing. The test that every page sits in one section also proves that each
    page without a tab is linked from its parent page, and Monthly invoices shows as the open tab there.
  - ⚠ RISK 8 MITIGATION: Readers of "Invoices" to change in the same commit: smoke-admin, roles, tenant-admin, platform-admin-scope,
    `FamilyStatusModal`, `SectionTabs.test`, and the `enrolmentStart` test that checks the words are absent.
- Billing months and Generate become one "Close the month" card, and the table moves up. New `/settings/invoices` holds automatic billing, billing day, days to pay and PayNow.
  - ⚠ RISK 1 MITIGATION: Only `invoices/page.tsx` and `invoices/ui/` change. Nothing in `invoices/domain/` or `invoices/dao/` does, which is where generating, blocking and saving live.
  - ⚠ RISK 1 MITIGATION: With the clock set to 1 Jan 2027, the card offers December 2026.
- ⚠ RISK 1 MITIGATION: A test finds each of these on the new page: blocked month with Review, unclaimed children, lessons recorded after billing, amounts owed from earlier months, emails that may not have arrived with Resend, past runs, Show all months, the check before Generate, the three money totals, search and filters, Export CSV, WhatsApp reminders, mark paid, confirm payment, copy link, change due date, Refresh and page controls.
- Invoices can open already filtered from its address, for Home's overdue link. An unknown filter is ignored, and it never affects Generate.
- Files: `invoices/page.tsx`, `invoices/ui/`, `settings/invoices/`, `lib/adminNav.ts`.
- Browser tests: generate-invoices, invoice-admin, invoice-controls, invoice-overdue, orphan-report, package-draw-at-marking, packages, payment-collection, tenant-admin, trial-onboarding, unmarked-lessons, front-desk-role, roles, platform-admin-scope, smoke-admin, admin-table-geometry.
- You check it live for 5 minutes: November looks right and you can find Generate. Do NOT press it. If this release isn't live by 30 Dec, it waits until December is billed.
- Undo: revert. Your saved settings stay.

## Release 4: Home, Overview and the payment tag (about 3 hrs, live by 30 Dec)
### Overview, a new page at `/overview`
- One row per family and a line per child: what they owe, package lessons left, credit waiting, each child's tag, and today's automatic Ad-hoc,
  Package or Mixed label. Three filters: Monthly students, Package students, Doesn't match. Doesn't match needs Packages too, because it
  gives away who has a package.
- Doesn't match: tagged Package while the label is Ad-hoc, or tagged Monthly while it is Package or Mixed. Leave out a child whose bought package
  is waiting for its start date.
  - ⚠ RISK 13 MITIGATION: The amounts must agree with Monthly invoices. On the same data, a test compares what everyone owes with that page's Total
    outstanding, part-paid invoices, credits and earlier charges included. A failed read says so and never shows S$0.00.
  - ⚠ RISK 4 MITIGATION: The page needs Billing. Package lessons left, the automatic label and Doesn't match are only for a role that also has Packages,
    and the database refuses them too. Test Billing only, Packages only, both, front desk, and another school's admin.
  - ⚠ RISK 2 MITIGATION: Add `overview/` to `scripts/lib/billing-paths.txt`, and prove the freeze refuses a change to it.
  - Home still shows nothing about what families owe. Accounting stays the place for monthly revenue.

### The payment tag
- A small table of its own, one row per student and school. No row means Monthly, so new students and a child moved to another school start as
  Monthly. On the day it ships, a child gets Package where the automatic label is Package or Mixed for any linked parent. On 22 Dec production had
  11 active students and no packages, so everyone should start as Monthly.
- Who can see it: Billing or Packages, view. Who can change it: Billing, edit, on Overview or in the student's details. The Students list shows it
  only with the payment columns, which need Packages. Accepted: a Billing role without Packages can tell from the tag that a family bought a package.
  - ⚠ RISK 14 MITIGATION: It is a label only. Database tests mark the same lessons with each tag and compare the package draws, and the billing engine
    tests do the same for the bill. Another test fails if any draw or billing code reads the tag.
  - ⚠ RISK 15 MITIGATION: It isn't a column on `students`, because a parent, or whoever added the child, may read and update that row. Nobody writes
    the table directly: one database function checks Billing edit. Test a parent, a coach, front desk, another school, Billing without Packages, and
    Packages without Billing.
  - Merging two students keeps the surviving child's tag. Change history records each change.

### First package
- When a family's first package at the school becomes active, the tag becomes Package by itself. A one-child package changes that child. A shared one
  changes the family's children at this school whose classes it covers, and those with no class yet, as the automatic label does.
- Later purchases, and cancelling, change nothing. A cancelled package still counts as the first.
  - ⚠ RISK 16 MITIGATION: A database trigger does it, beside `holiday_reconcile_on_activation`. Wave 17's sale code is not edited. A label must never
    stop a sale: if the tag update fails, the sale still goes through and the failure is logged. A test forces that failure.
  - ⚠ RISK 16 MITIGATION: Test all three ways a package becomes active: payment confirmed, direct sale, carried over. The admin in each has Packages
    but not Operations. Each test also has a child whose tag must not change: a second purchase, a sibling the package doesn't cover, another school.

### Students list
- A payment tag column beside Package, with filter, sort and a place in the column picker. Hidden from roles that can't see the payment columns, and
  refused to them by the database.
  - ⚠ RISK 11 MITIGATION: Add it to the Students line below and to `lib/tableColumns.drift.test.ts` in the same commit. A column choice an admin
    already saved keeps working.
- If time is short, drop this part first and file it in `BACKLOG.md`. Overview has the same filters.

### One migration for Overview, the tag, the trigger and the Students list
- ⚠ RISK 5 MITIGATION: It goes on its own `db/` branch after 3a's logo migration is live, because only one database change is in flight at a time. Its
  undo file is rehearsed first, it is live before the app, and live permissions are checked after it. Regenerate the database types in the same commit.
- ⚠ RISK 5 MITIGATION: To undo, revert the app first, then run the undo file. That deletes the tags, including ones changed by hand.
  The undo keeps the change history rows and the rule that hides them from roles without Billing or Packages, on purpose.
- ⚠ RISK 2 MITIGATION: If all of release 4 can't be live by the end of 30 Dec, all of it waits until December is billed. It never holds up 3a or 3b.

### Home
- Today's timetable by coach, with each lesson's marking status. All seven to-do items stay, and each opens its exact list where one exists.
- Money collected for the last billed month. The setup checklist shows until the required steps are done: name, location, class type, coach, class and PayNow.
  - ⚠ RISK 9 MITIGATION: Never fetch the money for a role without Billing. A checklist step that role can't open is plain text, not a link. Front desk opens Home with no errors.
- Families shows the join code, read-only with Copy, for every role that can open it. It ships in the same release that takes the code off Home.
- Files: `dashboard/`, `parents/`, `students/`, new `overview/` and `settings/setup/`, `lib/adminNav.ts`, `scripts/lib/billing-paths.txt`, one migration and its undo file.
- Browser tests: a new one for Overview and the tag, contact-details, packages, packages-admin, package-draw-at-marking, carried-over-package, single-child-packages, generate-invoices, invoice-admin, admin-table-geometry, active-inactive, admin-lesson-nav, enrolment-start, front-desk-role, invoice-overdue, join-code (reads Business profile, and Families as front desk), orphan-report, platform-admin, platform-admin-scope, roles, tenant-admin, smoke-admin.
- Undo: revert the app, then the undo file if the tag must go.

### Accepted in release 4 (23 Dec)
- If one database statement makes two of a family's packages active at once, neither counts as the first and nobody is tagged. No screen does that.
- The tag update waits at most 2 seconds for a lock, then lets the sale go through without it.
- A 15-minute lesson is narrow on Home's timetable. Its status shows when you point at it.
- Money collected uses the last closed month, so Home shows nothing new until December is closed.

## Release 5: lists (about 1 hr)
**Status:** built on `feat/admin-redesign-release-5`, 2026-12-23. Not live.

Built differently from the text below:
- Class bars in Classes and Assessment show from 1440px only. Narrower, they pushed columns out of view.
- The lessons bar in Students and Families is left out when the packages behind it don't add up to the number shown.
- Two people on one page of Change history who share a name keep their IDs, so a swap between them can be read.
- Three sentences went. An empty Students list no longer says "Showing Active only — try All.", because All is empty too. Substitutes no longer
  asks to choose a class, because it opens on every class.
- The Substitutes covered list has its own columns: Lesson, Date, Class coach, Teaching, Actions.

- Initials beside people, class colours wherever a class is named, bars for places and lessons left, and a drawing with a first action on empty pages.
  - ⚠ RISK 10 MITIGATION: An empty page keeps today's sentence, and "no matches" stays different from "nothing yet".
- Substitutes opens on every covered lesson this month, and keeps today's class and month view for assigning. Change history shows names instead of internal IDs, or the ID when a name can't be read.
- Files: `students/`, `parents/`, `trials/`, `unassigned/`, `claims/`, `classes/`, `assessment/`, `makeups/`, `substitutes/`, `accounting/`, `history/`. No page the freeze covers.
- Browser tests: active-inactive, assessment, class-admin, class-edit, class-students, coach-roster, contact-details, makeups, multi-class, parent-claim, trial-visibility, trials, front-desk-role, admin-table-geometry, smoke-admin. The nightly covers the rest.
- Undo: revert.

## Before you bill December (1 or 2 Jan)
- ⚠ RISK 2 MITIGATION: Nightly 2 is green on the exact version that is live. Then come the final checks in [standing rule S1](COMMENT_PURGE_PLAN.md): billing engine tests twice, database tests, and eight browser tests with your yes. Then you bill.
- If time runs short, release 5 waits first, then the Students list part of release 4, then all of release 4.

## Columns every table keeps
- Students: Student, Age, Gender, DOB, Level, Parent, Postal code (hidden at first), Payment tag, Package, Left, Expires, Status, Class, Coach, Actions.
- Families: Parent, Email, Phone, Status, Payment, Children here, Actions.
- Trials: Child, Class, Date, Status, Actions.
- No class yet: Student, Parent, Payment, Action.
- Classes: Class name, Coach, Day, Time, Location, Rate, Students, Actions.
- Class types: name, most students, trial price now, new trial price, package to offer, classes, remove.
- Assessment: Class, Day, Coach, Location, This round.
- Make-ups: Child, Joining, Date, Status, Actions.
- Substitutes, class and month view: Lesson, Teaching, Actions.
- Holidays: Date, Holiday, Attendance, Actions.
- Overview: Family, Owes, Package lessons left, Credit waiting, Children.
- Invoices: Parent, Student, Month, Gross, Package, Credit, Net, Due, Status, Action.
- Packages to confirm: Parent, Student, Package, Reference, Price, Requested, actions.
- Packages held: Parent, Student, Package, Reference, Remaining, Starts, Expires, Status, actions.
- Packages for sale: Package, Valid for, Who can use it, Lessons, Rate, Price, Validity, Held by, actions.
- Credit notes: Reference, Student, Parent, Amount, Reason, Linked invoice, Date, Status, Email, actions.
- Referrals: Referrer, Friend, Joined, Status, Converted, actions.
- Rewards: Beneficiary, Kind, Status, Earned, Expires, actions.
- Family codes: Family, Code, Status, actions.
- Coaches: Name, Email, Phone, Classes, Actions. Added from Wages: Current rate, In effect from, Shadow rate.
- Monthly pay: Coach, Lessons, Amount, Status, Actions.
- Attendance: Student, Class, Coach, Date, Status, Actions.
- Change history: When, Who, What, Change.
- Admins: Name, Email, Phone, Type, Role, Status, Actions.
- Levels: Order, Level, Note, Skills, Students, Actions.
- Locations: Order, Location, Address, Notes, Classes, Actions.
- Accounting: all four tiles and all nine revenue lines.
- Not touched: the attendance list inside a lesson, and the Platform tables.

## Pre-commit gate: an unticked box blocks the commit
A box that names a release or a page applies once that release builds it.

Most important:
- [ ] 3b changes nothing in `invoices/domain/` or `invoices/dao/`, adds no override, and offers December 2026 on 1 Jan.
- [ ] Every new address is in `lib/adminNav.ts` with its tested area. Front desk is refused `/settings/invoices` and `/settings/coach-pay`.
- [ ] 3a leaves Wave 17's draw, extend and sale code alone, and sales still list every active package.
- [ ] The logo folder refuses another school, front desk, 2 MB and SVG.
- [ ] Release 4: the payment tag changes no draw and no bill, a parent can't change it, and a failed tag update never stops a sale.
- [ ] Nothing lands between nightly 2 and the end of December billing without your yes.

Every release:
- [ ] The column test passes, and no column was dropped or renamed.
- [ ] No unit test was lost, except ones the commit names as replaced. Each new test fails without its change.
- [ ] Every browser test named for the release passes, and no old heading or test id is left anywhere.
- [ ] Settings: no change writes nothing, and one change writes only its own setting or group.
- [ ] Pay rates and money are never fetched for a role that can't see them.
- [ ] Type check, unit tests, lint, comment check and freeze check pass.

After each release:
- [ ] `scripts/watch-deploy.sh --expect` finds words only the new version has.
