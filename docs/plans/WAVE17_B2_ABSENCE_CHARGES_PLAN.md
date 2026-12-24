# Wave 17 B2: absence notice and charging for missed lessons

2026-12-22 · Approved by the user, not started. Status in [plan index](README.md). Building starts once December is billed, the user has deleted `scripts/billing-freeze.txt`, and the [admin redesign](ADMIN_REDESIGN_PLAN.md) is live.

Read with the [B0 decisions](ADMIN_WAVES_16_19_PLAN.md#b0-decisions-settled-2026-12-22), their *Findings to build on*, and the [B2 test list](ADMIN_WAVES_16_19_PLAN.md#b2--notice-and-charging). This plan sets the order and the screens. They hold the full rules and cases.

## Riskiest parts first
1. **Charging a family wrongly.** Today three separate places decide "is this lesson paid for?": the database, the billing engine and the apps. All of them assume an absence is free.
   - One saved decision per absence, made in the database. The engine and the apps only read it.
   - Never add "absent" to the list of charged statuses. That would charge every absence.
2. **Changing invoices for businesses that never switch this on.** Everything ships switched off. Before each release, the same test month must give exactly the same invoices as before.
3. **Charging twice, or refunding twice.** A miss can use a package lesson or go on an invoice, never both. Undoing it returns the lesson or issues one credit note, never both. Test two people saving at the same moment, as `supabase/tests/http/package_draw_race.sh` does.
4. **Months already billed.** A chargeable miss found later is never billed automatically. It appears in the unbilled lessons report. A chargeable miss in an earlier month still blocks the next month until that month is billed. No override.
5. **Marks saved out of order, and siblings sharing a last lesson.** An earlier mark can change what pays for a later miss. Work out the later misses again, in lesson order, in open months only. The result must be the same whichever is marked first. The earlier lesson gets a shared last credit.

## What the user decided on 2026-12-22
- Marking a child absent before the notice deadline counts as notice.
- Notice covers one lesson on one date. It doesn't move to a replacement lesson.
- After 2 misses in a row without notice, only alert the admin. Keep charging. Show the alert only where charging is on.
- Siblings sharing one last lesson: lesson time decides, not who was marked first. If Ava misses 9 AM without notice and Ben attends 11 AM, Ava's miss uses it and Ben's lesson bills ad-hoc.
  - At the same start time, such as siblings in one class, the child who attended uses it and the miss is free.
- Changing the setting needs both Billing edit and Packages edit, because it affects invoices and package lessons.
- Judge used up packages per class type. A returned lesson is never moved to another lesson automatically.
- A used up package with no end date shows as running low until the family buys another or you cancel it.
- Students shows the package that pays first. The three rare holiday cases stay as they are.
- "Were you there for this lesson?" for coaches ships separately, last.

## Release 1: setting and notice, nothing charged yet
⚠ **Changed 2026-12-23.** Steps 2 and 3, and the admin half of step 4, went live on 2026-12-24 (v1.3.0) through the [app plan](archive/APP_REDESIGN_BUILD_PLAN.md) and the [admin and database plan](archive/ADMIN_NOTICE_PAYMENTS_PLAN.md).
Check what shipped before starting. What stays here: step 1, saying whether a notice is in time, and letting an admin add or correct a notice after the lesson is marked, which that build refuses.
1. Database: the on/off setting and notice hours, keeping every change with its time and who made it.
2. Database: notice records for one child, class and date, with who gave it, when it was received and the lesson's start time. It works before the lesson has any attendance.
3. Parent app: "Can't make it" on each lesson under Upcoming, and a way to take it back before the deadline. It says whether the notice is in time.
4. Lesson page for admins only (user, 2026-12-23; it was coaches and admins): record notice received by message, with the time it arrived. Notice never marks attendance.
   - ⚠ A parent can only give notice for their own child, and can't choose the time it was received.

## Release 2: charging, still switched off
5. Save the decision when a child is marked absent, with the notice, the rule and the package used. Work it out again if the notice changes, or the setting changes before the lesson starts.
   - Free: notice in time, a dated package, a used up package, a trial, no parent account, or the setting off at any point from the deadline to the start.
   - Charged: one lesson from a package with no end date, or one ad-hoc lesson. Make-ups follow the same rule.
   - If the notice hours changed, use the shortest period in force, so no change makes a family late.
6. Billing engine: read the saved decision in both places that count lessons, the tally and the earlier-month check.
7. Undo a charge, with a reason. Ad-hoc needs Billing edit and a package lesson needs Packages edit. Adding notice that arrived before the deadline counts as an undo.
   - Notice that arrived late can be recorded by anyone who may record notice. It keeps the charge and only clears the alert's count.
8. Show it clearly: "Missed without notice" on invoices, the pay page, Billing and the package's lessons used.

## Release 3: switch it on, in the new admin layout
9. **Setting:** a new page, Settings → Money → Missed lessons, using the shared Save bar and a confirmation popup. A sentence shows the effect, such as "A 5:00 PM lesson needs notice by 1:00 PM, or the family pays for it". Changing it needs both Billing edit and Packages edit. Someone with only one can see it but not change it.
10. **Alert:** a new line on Home's to-do list, naming the children. Its button opens Students showing only them.
11. **Badge:** an amber "Missed 2 in a row" under the child's name on Students, with a filter beside Package running low. No column is added or removed. It clears when the child attends, gives notice or leaves the class.
12. **Packages with no end date:** the choice in Settings → Packages for sale, with its effect explained. Remove and Restore end date go in the row menu on Billing → Packages. Record a sale shows "No end date".
    - ⚠ Don't open selling until charging is live, because these packages depend on it.

## Release 4: coach pay question
13. When nobody came, or it rained, ask the coach "Were you there?" Yes pays and No doesn't. Unanswered lessons show on Monthly pay and are never read as No. Older lessons keep today's rule.

## How each release ships
- Database first, then the engine, then the apps. Each on your word, followed by a nightly you approve.
- Undo: switch the setting off, which stops new charges at once. Then revert, newest release first.
  - ⚠ Never revert the engine while a charged miss is still unbilled. The old engine ignores absences, so that charge would vanish without a warning. Bill or undo each one first, and check that none is left.
- Add the new settings page to `lib/adminNav.ts` and to the files the billing freeze covers.

## Before you switch it on
- [ ] With the setting off, invoices, balances and coach pay are identical to before.
- [ ] Notice just before, exactly at and just after the deadline gives free, free and charged.
- [ ] Every free case in step 5 is tested, and each test fails without the change.
- [ ] Two people saving at once never charge or refund twice.
- [ ] A miss charged in one month blocks the next month until it is billed, exactly once.
- [ ] A parent can't record notice for another family's child or backdate it.
- [ ] A role with only Billing edit, or only Packages edit, can't change the setting. The database refuses it too.
- [ ] A shared last lesson goes to the earlier lesson, whichever child is marked first. Test siblings in the same class too, marked in both orders.
- [ ] Late notice keeps the charge and clears the count.
- [ ] The alert counts per child and class, and rain or a cancelled lesson doesn't change the count.
- [ ] One full example month, worked out by hand with you, matches the app.
