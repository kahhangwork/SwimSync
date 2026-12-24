# Admin and database: parent notices, payments not received, contact number

2026-12-23 · Approved by the user. **Done 2026-12-24.** Status in [plan index](../README.md). In this plan, "you" is the user.

Design: the admin panel in the approved mock-up, [`docs/design/app-redesign/`](../design/app-redesign/index.html).
This is session B of two. The app session follows [APP_REDESIGN_BUILD_PLAN.md](APP_REDESIGN_BUILD_PLAN.md).
**Read its *Order across both sessions*, *Three releases*, *Who owns what* and *Gate* first.** They bind this session too and aren't repeated here.

**Starting the admin session:** check that step 0 is done. Write B1 in the main folder on a short `db/` branch. Land it on local `main` only after release 1 is live, because every push to `main` puts everything on it live. Then `/worktree-start` for B2.

### B1. Database additions, live with release 2
- The school's contact number.
- Absence notices, made to fit the approved plan for charging missed lessons.
- "I've paid" for a package bought in the app.
- "Money not received" for invoices and packages, and both pay pages told about it.
- ⚠ RISK 4 MITIGATION, for notices:
  - A notice never writes attendance and never counts as a mark. The billing engine never reads it.
  - A parent can only write for their own child. The time received comes from the database, never the phone.
  - Only an admin with Operations edit can record or undo a parent's message. Coaches can only read.
  - Notices are never deleted. Keep who recorded it, who took it back and when. One active notice per child, class and date.
  - Tests prove the database refuses: another family's child, another school's admin, a coach, and a parent's change after the lesson starts.
  - An admin can record or undo until the lesson is marked, even after it starts. Correcting a notice after that comes with charging, in the B2 plan.
  - Taking a notice back needs that notice's own ID, and is refused if it was already taken back.
- ⚠ RISK 5 MITIGATION, for "Money not received":
  - Refuse unless the parent has said they paid and the bill is still unpaid. Checked and saved in one step, so it can't clash with Confirm payment.
  - Send the time of the claim the popup showed, and refuse if it has changed. Otherwise an old popup could clear a newer claim. Test it for invoices and packages.
  - Invoices need Billing edit, packages need Packages edit. The amount never changes. Keep who and when.
  - Tests: refused on a paid invoice, a confirmed package, the wrong role and another school. The parent can press "I've paid" again.
- ⚠ RISK 10 MITIGATION: add the number without widening who can read a school's details. Only an admin with Profile edit can change it.
- Go-live order: database, then `public-invoice` and `public-package` by name, then the app. Check permissions on the live database afterwards.

**B1 as built** (`db/notices-payments`, migrations `20261224000100` to `20261224000300`):
- **Notices:** `record_absence_notice`, `withdraw_absence_notice` and the read-only table `absence_notices`. A notice is active while `withdrawn_at` is empty.
  - "Until the lesson is marked" is checked per child, so a half-marked lesson still takes a notice for a child not marked yet.
  - A coach reads notices only for lessons they teach, shadow or cover.
- **Payments:** `claim_package_paid`, `mark_invoice_not_received`, `mark_package_not_received`. Send the claim time exactly as read, never through a JavaScript date.
  - Show "Not received" whenever `not_received_at` has a value. The database empties it on a new claim or a payment. Both admin lists return it.
  - Refused while the family has another open offer for the same child, so they can't pay twice. The admin declines one first.
  - A package once marked not received keeps its price, even if its referral reward has run out.
- **Contact number:** `tenants.contact_phone`, saved as `+6591234567`. The database refuses any other form, and 1800 numbers.
- **Left as today**, found by the outside review: a package asked for in the app and one offered by the school can both be open, an admin can still void a referral reward after "Not received", and the platform admin can change any school's number.

### B2. Admin screens, live with release 3
- **Lesson page you have today, no new page:** the "Parent informed" label, Absent filled in, and a button to record or undo a message.
- **Calendar and other places staff see that lesson:** the same label.
- **Home:** packages a parent says are paid.
- **Invoices and Packages:** "Not received" beside the confirm button, with a popup.
- **Settings, Business profile:** the contact number.
- ⚠ RISK 1 MITIGATION: the filled-in Absent stays on screen only until Save. It never replaces a mark already saved. The way attendance is saved doesn't change.

### B3. Coaches can't remove a child, in release 3
- Only after the new coach app is live, or today's Remove button would show an error.
- ⚠ RISK 8 MITIGATION: change only the line that lets a coach in, compared against the live version first. Tests: a coach is refused, and an admin still succeeds, including a private coach who owns the school.
  - `multi_class.test.sql` expects a coach to succeed. Let an admin do that removal instead, and keep the checks after it.

## What to build on
- `claim_invoice_paid` and `confirm_invoice_paid` are the pattern for the two new payment functions. Read their bodies from the database.
- `enforce_parent_package_lifecycle` refuses a direct change to `paid_claimed_at`, so the package "I've paid" needs its own function.
- Parents already read their own school's row in `tenants`, so a new number column reaches them without a new rule.
- `loadClaimedPaid` in `dashboard.repo.ts` reads invoices only. The list's rules are in `dashboard/domain/todos.ts`.
- The parent's claim shows in `InvoiceTable.tsx`, `invoiceAction.ts`, `lib/invoiceTag.ts`, `PendingPanel.tsx`, `ConfirmPaymentModal.tsx` and `SaleModal.tsx`.
- `close_student_enrolment` lets a coach in through `coach_owns_class`. `PRD.md` says coaches may remove a child (search *Remove from class*), so correct it when B3 ships.

## Not in this plan
Charging for missed lessons, the on/off setting and the notice deadline stay in the [B2 plan](../WAVE17_B2_ABSENCE_CHARGES_PLAN.md).

## As shipped (24 December 2026)
- B1 went live with v1.2.18, B2 and B3 with v1.3.0.
- **B3 grew:** `set_students_active` also let a coach set a child inactive, which closes every class. The user agreed to close it too (`20261224000500`).
- **Saving checks messages again** in the admin panel and, on the user's word, in the coach app. The split second between that check and the write stays open (`BACKLOG.md`).
- *Set all to Present* on the admin's lesson page leaves a child whose parent informed the school as they are.
- *Not received* on invoices is not offered to the platform admin. The calendar's day, week and month cards show the label only in their details.
- Left as they are: a parent unlinked while their message waits, and a referral reward voided at the same moment as a new claim.
