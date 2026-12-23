# Make the live admin panel look like the mock-up

**Done, 23 Dec.** Release 1 is v1.2.12 and release 2 is v1.2.14. What release 2 built differently is at the end.

You're right: the menu, tabs and colours shipped, but several pages kept their old layout. The lines marked ⚠ are safeguards from the risk review on 23 Dec.

## Step 1: update the mock-up. Done and approved, 23 Dec
- It is the reference for steps 2 and 3: https://claude.ai/artifact/Nx4Ys2aAEWARu6oCb8esgs

## Order for each release
1. I build it and run the unit tests.
2. You approve the side-by-side pictures.
3. The one browser run on GitHub (21 minutes).
4. It goes live.
- ⚠ RISK 3 MITIGATION: The run is on the exact commit that goes live, and nothing is added after it passes. If it fails, I stop and ask you before any second run.
- ⚠ RISK 8 MITIGATION: Your other session is still editing its three commits. Do NOT touch its branch (`audit/app-tests`). Students starts only once they are on `main`. If they aren't there when the rest of step 2 is ready, Students ships later on its own.
- ⚠ RISK 8 MITIGATION: Before any local database work I ask that session first. Loading sample data or running one browser test can wipe what it is using.

## Step 2: pages outside the invoice screens. Live 23 Dec as v1.2.12
- **Home:** the setup card counts all 10 steps and stays until each is done or marked "Not used". Trial prices count only when every class type has one, and levels only when every level has skills. The date, swimmer count, full-width money bar and "still to come" line come back.
  - Your school today: every class type has a trial price and every level has skills. Only "Packages for sale" is left, so your card should read "9 of 10 done" until you press "We don't use this" on it.
  - ⚠ RISK 6 MITIGATION: A step a role can't see counts in neither number, so the card can still close for front desk. Test owner, front desk, billing-only and packages-only.
  - ⚠ RISK 6 MITIGATION: No class types or no levels at all means "not done". Test none, some and all.
  - ⚠ RISK 6 MITIGATION: Home and the Setup checklist page use one rule and show the same count.
  - ⚠ RISK 11 MITIGATION: The "still to come" amount and its number of families come from one read, and match Monthly invoices on the same data. Only roles with Billing fetch it.
- **Setup checklist:** the four optional steps (trial prices, levels and skills, packages for sale, sharing the join code) get a "We don't use this" button. The step leaves the count, stays listed as "Not used" with Undo, and counts as done by itself if it is set up later.
  - ⚠ RISK 6 MITIGATION: The button changes only the checklist. No page is hidden, and no billing, package or draw code reads the choice. A test fails if any does.
  - ⚠ RISK 6 MITIGATION: The six required steps never get the button, and the database refuses them too.
  - ⚠ RISK 6 MITIGATION: Only a role that can edit the business profile can press it. Test owner, front desk, a parent, a coach and another school.
  - ⚠ RISK 12 MITIGATION: It needs one small database change: a new field for each school. It is written on its own `db/` branch with a tested undo file, only when no other database change is in progress. It goes live before the app, and live permissions are checked after it.
- **Calendar, Week:** day columns with stacked cards and no hour grid. Each card shows the full class name (up to 2 lines), time and coach, then ✓ or "To mark".
  - ⚠ RISK 7 MITIGATION: Week is a new part beside the hour grid. Do NOT change `lib/calendarLessons.ts` or `lib/calendarData.ts`, because Lessons to mark, Home and the lesson pages use them.
- **Calendar, Day:** keeps the hours. Name on line 1; time, coach and places on line 2.
  - ⚠ RISK 7 MITIGATION: Each half hour gets taller (44 to 48 pixels), so a 30-minute lesson fits both lines.
  - ⚠ RISK 7 MITIGATION: FULL, make-up guests and "(Sub)" stay on the Day card, because it has room. In Week and Month they show in the details.
- **Calendar, Month:** class name only, up to 2 lines, then "+2 more". **List:** today's Agenda renamed, still listing the children. Its address stays the same.
- **Calendar, details:** places, substitute, location and children show when you hover or click. The controls fit on one row.
  - ⚠ RISK 7 MITIGATION: Click still keeps the details open, Escape closes them, and double-click or Enter opens the lesson. Nothing needs hover.
  - ⚠ RISK 4 MITIGATION: Keep the calendar's test ids. In `verify-admin-calendar`, only the check for the week's hour grid changes.
- **Make-ups, Substitutes, Holidays:** one clean row of controls, coloured status tags, "···" menus, and dates like "Fri 25 Dec 2026". Explanations move behind ⓘ.
  - ⚠ RISK 9 MITIGATION: Voiding a holiday and booking a make-up can change bills. Every "···" item keeps today's action and confirm step. A test presses each item on the second row and checks it acted on that row.
  - ⚠ RISK 9 MITIGATION: Sentences about money, packages or pay stay visible. Only how-it-works text moves behind ⓘ.
- **Students:** the "Left" bar is already live, but hidden because all your students are ad-hoc. I tidy the rest: one row of controls, level as plain text you can still change, a green status tag, and "···" instead of "Actions".
  - ⚠ RISK 4 MITIGATION: Level stays a real dropdown that looks like text. Screen readers and tests still find the "···" button as "Actions".
- **Classes and Assessment:** the bars show on a laptop, not only on wide screens.
  - ⚠ RISK 10 MITIGATION: At 1280 pixels every column stays in view without sideways scrolling. If one doesn't fit, I show you the choice in the pictures.
- **Accounting and Monthly pay:** money bars on Accounting; initials and the cleaner layout on Monthly pay.
  - ⚠ RISK 9 MITIGATION: Accounting keeps all four figures and nine lines. Monthly pay keeps "Calculate payroll" and "Mark paid" exactly as named.
- **Families, Trials, No class yet, Parent requests, Coaches, Change history, Settings:** I check each against the mock-up and fix what differs.

## Step 3: billing pages (about 2.5 hours)
- ⚠ RISK 1 MITIGATION: Do NOT edit the billing engine, `lib/billingMonths.ts`, or any existing file in `domain/` or `dao/` under `invoices/` and `packages/`. New reads go in new files.
- ⚠ RISK 1 MITIGATION: Monthly invoices is built last, as its own commit. If time runs short, it waits until December is billed.
- **Lessons to mark:** one table with class, when, coach, location, places, a "2 of 4" bar at every width, and a Mark button. "Whole week" stays.
- **Monthly invoices:** "Close December 2026" moves to the top with three steps: Mark every lesson, Generate invoices, Collect payment. Closed months fold into one "Past months" line.
  - ⚠ RISK 1 MITIGATION: The card, the button and the confirm box always name the month that will be billed. Test: pick November, and all three plus the request say November.
  - ⚠ RISK 1 MITIGATION: Generate is greyed out in two cases only: the month hasn't ended, or it is already running. From 1 Jan you can always press it for December, and the existing check still refuses if a lesson is unmarked. This differs from the mock-up, so a miscount on the page can't stop your billing.
  - ⚠ RISK 1 MITIGATION: Past months holds only closed months with nothing to do. These stay outside it, each with a test: a month not closed, a refused run, unclaimed children, lessons recorded after billing, and emails that may not have arrived.
  - ⚠ RISK 1 MITIGATION: The previous redesign's list of everything that must be on this page is tested again, item by item.
  - ⚠ RISK 2 MITIGATION: The marking bar counts the same lessons as Lessons to mark, for that month only. If the last run was refused, the engine's own list replaces the bar.
  - ⚠ RISK 2 MITIGATION: A month with no lessons says "No lessons to mark", never "Done".
- **Monthly invoices, table:** initials, an Overdue filter, and money cards you can click to filter. The main button follows the status: Mark paid, Confirm payment or Send reminder. On overdue invoices, Mark paid moves into "···".
  - ⚠ RISK 5 MITIGATION: A family who says they paid gets Confirm payment, never a reminder, even when overdue. Test each status, and claimed and overdue together.
  - ⚠ RISK 5 MITIGATION: The rows behind a money card add up to that card. Overview's Total owed still equals Total outstanding.
  - ⚠ RISK 5 MITIGATION: Overdue with no phone number shows Mark paid as the main button, since no reminder can be sent.
- **Packages:** a bar for lessons remaining, initials, a Low tag, a blue Record a sale button, and a drawing when nobody holds a package.
  - ⚠ RISK 11 MITIGATION: Low follows your "running low" settings. A test checks it matches the Students page.
- **Overview, Credit notes, Attendance:** the same controls, tags and bars. No amount changes.
- **Another difference from the first mock-up:** nothing on the live site bills by itself, so the page says you press Generate.

## What release 1 left for release 2
- **Picture tools and sample schools:** `~/.claude/plans/match-mockup-kit/` on the user's Mac, outside the repo. Its `README.md` has the steps.
- **Shared parts to reuse:** one row of controls (`DESIGN.md`, *Page controls*), `Meter`, `RowMenu`, `longDay`, and `components/PastBookings.tsx`.
- **The billing tables already changed once:** columns now share the spare width in `components/Table.tsx`.
- **Accepted:** Setup and Home read at most 1,000 class types or levels, so an unfinished one past that isn't seen.
- **Home's "still to come"** is hidden unless it equals billed minus collected.
- **Drivers:** a change of wording on a billing page breaks tests that never open it for that reason. Search every `verify-*.mjs` for the old words first.

## Matching the mock-up (about 30 min per release)
- I load the mock-up's two sample schools into the local test database, and remove them before any other test runs.
- I take pictures of the mock-up and each built page at 1280 and 1440 pixels wide, and fix what differs.
- You get one page with every pair side by side, and a list of anything that differs with its reason. Nothing goes live until you say yes.
- After release, I check the live pages with you in Chrome, looking only.
- New browser tests: lesson text is never cut off in Day, Week or Month, bars show at 1280, calendar controls stay on one row, and the setup card stays until every step is done or marked "Not used".
  - ⚠ RISK 7 MITIGATION: The cut-off test uses a class name of 31 characters, the longest at your school, and 30-minute lessons.
  - ⚠ RISK 4 MITIGATION: Each new test is shown to fail without its change.

## What stays safe
- No table loses a column. One small database change, for the setup checklist only. No change to amounts, billing rules or the checks that block Generate. You can still bill an earlier month.
- Do NOT add an override, a skip or a new package.
- Each step is its own pull request, so either can be undone alone.

## Dates
- Both steps must be live and passing by the end of 30 Dec. Anything that isn't waits until December is billed.
- ⚠ RISK 3 MITIGATION: Once the 31 Dec run starts, nothing goes live until December is billed, except an undo you approve.

## Decided with you (23 Dec)
- The billing pages can change before December is billed, with the 30 Dec cut-off.
- One full browser run on GitHub is approved for each of steps 2 and 3, separate from the 31 Dec run.
- Optional setup steps get "We don't use this", with the small database change it needs.
- The second release adds a permanent test that fails if Generate is greyed out for any other reason.
- The mock-up is approved, including Send reminder as the main button on overdue invoices.

## Before each commit: an unticked box blocks it
Most important:
- [ ] No migration except the setup checklist field, no override, and none of the files named "Do NOT" above changed.
- [ ] Generate is greyed out only for a month that hasn't ended, or while running. Card, button and confirm name the same month.
- [ ] Every month that needs attention sits outside Past months.
- [ ] The marking bar matches Lessons to mark, gives way to a refused run, and never says "Done" for no lessons.
- [ ] A hidden setup step counts nowhere, and an empty list is never done.

Every commit:
- [ ] The column test passes, and no column was dropped or renamed.
- [ ] Every changed word was searched for in all tests and updated in the same commit. No check was removed.
- [ ] Type check, unit tests, lint, comment check and freeze check pass.

Before going live:
- [ ] You approved the pictures first, and the browser run passed on the exact commit that ships.

## What release 2 built differently, and accepted
The user approved the side-by-side pictures with these differences on 23 Dec.
- **"Mark the last N"** opens every unmarked lesson, oldest first, not only that month's.
- **The confirm box** still keeps "Yes, generate" grey when its own check finds an unmarked lesson, as before. Only the page's Generate button follows the two-reason rule.
- **The marking bar** counts again when the page is returned to, when Generate is pressed and at midnight, not the minute a lesson ends. Generate always counts afresh.
- **Generate while a list of unclaimed children is loading** stays pressable, because greying it out would break the two-reason rule. The month itself is locked.
- **"Generate renewal offers"** kept its name, because a message in the billing code uses it. Search boxes on Monthly invoices and Credit notes kept their "search by" list.
- The permanent test is *Generate is greyed out for two reasons only* in `SwimSyncAdmin/app/(admin)/invoices/page.test.tsx`.
