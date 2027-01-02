# SwimChapter — Product Requirements Document

**Swim Coach Attendance & Billing App**
**MVP Version 1.0**

| | |
|---|---|
| **Status** | Draft |
| **Version** | 1.0 |
| **Date** | March 2026 |

> **Build status (July 2026):** Backend rebuilt as reproducible Supabase CLI migrations with full RLS; runs on a local Supabase stack (Docker). The **entire MVP core loop works and is verified end to end across the UI + backend**: parent self-registration, joining a business by code, child creation, admin assignment, coach attendance marking, invoice generation (automatic *and* manual on-demand, with an on/off switch), the **credit-note correction flow** (auto-issue on attendance edit + FIFO application incl. partial carry-forward — see §5.6), and **PayNow QR** (made from the business's checked number). A partial-application ledger bug found during credit-note verification was fixed via a `credit_applications` allocation table (see §9.17). An **automated test suite** now covers the billing/credit engine (Deno) and DB triggers/RLS/constraints (pgTAP). **Password reset** is implemented on the mobile app (self-service recovery flow via `resetPasswordForEmail` → in-app reset screen → `updateUser`, working across Expo web and native deep links), and login/register errors are mapped to friendly copy — see §7.1. The code lives on GitHub (public, `kahhangwork/SwimChapter`). **Now live in production on its own domain (web-first, free tier):** the mobile app at **https://app.swimchapter.com** and the admin at **https://admin.swimchapter.com** (Cloudflare), backend on Supabase, real transactional email via **Resend** (`noreply@swimchapter.com`, e.g. password-reset). A real coach + 4 classes are onboarded, alongside real families and children; real attendance has been marked since 2026-07-26, and **the first real invoices were generated — and the first real payments collected — on 2026-08-02** (counts are `SELECT count(*)` against production, never this sentence; HANDOVER §3). Automated tests (pgTAP + Deno + frontend vitest/jest-expo suites — counts live in `docs/TESTING.md` §5, whose own rule applies: the test runner is the fact, prose is the hint) run in CI on every push. Swimming ability is no longer a parent-entered field (see §5.1). Invoice generation is **manual** — cron is built and per-tenant but **not yet enabled**, a decision now open rather than blocked (both original blockers — the UTC-derived billing month and the fixed run day — are fixed); see `INVOICE_RUNBOOK.md` and `HANDOVER.md` §9. **SwimChapter is now MULTI-TENANT** *(July 2026)*: a **tenant is a business**, a **private coach is a tenant of one**, and the old global `superadmin` has split into a **tenant admin** (one business) and a **platform admin** (cross-tenant support) — see §4.3; the platform admin now has **their own panel** and the single-business pages are closed to them (§4.4). Parents join a business with a **join code** (§5.1); there is no public directory. Invoices, credit, month-sealing, the completeness block and the billing schedule are all **per business**, credit **never crosses** businesses (§5.6), invoice emails and the PayNow payee are **the business's** (§7.10), and **coach wages** are computed from attendance with effective-dated rates (§7.13). **A lesson is priced and attributed by its OWN date** *(2026-07-19)*: a class's price and its paid coach are effective-dated, so editing a price no longer reprices the previous month and handing a class to another coach no longer moves the outgoing coach's pay — and a payout correction is carried once rather than every month thereafter (§7.3, §7.7, §7.13). Cross-tenant isolation is enforced in RLS *and*, because the billing engine bypasses RLS, in engine code. **Each parent gets one invoice per business covering every class their children attend there**, a billing month must have **ENDED before it can be billed** *(2026-07-19 — live; billing a month still in progress used to seal it and strand its remaining lessons permanently, §7.7)*, generation is **blocked until all of the month's attendance is marked** (no override — a lesson that didn't run is marked *cancelled*), a finished month is **sealed** so it is never reprocessed (but a month with **nothing recorded** is never sealed — that vacuous seal locked a month out of billing entirely until it was fixed 2026-07-18), and the automatic path waits until a **configurable day of the month** (default the 7th) — see §7.7. Removing a child from a class, or marking them inactive, is available to the **business's admin and their coach** (§7.4). **Families and children carry an active/inactive state per business** *(2026-07-19)*, with the date they left; deactivating the last child marks the family inactive too, and a departed family returns by re-entering the join code (§7.14). Generation also **emails the parent** a branded, itemized invoice on creation (best-effort, isolated from billing; live in production since 2026-07-16 — see §7.7) — *switched off on prod since 2026-11-19* via `INVOICE_EMAILS=off` (§7.7). **Lesson sessions are created lazily, not pre-generated, and the lessons that *should* have happened are derived from each class's weekday at read time** — surfacing unmarked lessons to the coach and reporting attendance gaps to the admin before invoices are generated (see §7.5 and §7.7), which closes a hole where a forgotten lesson was silently unbillable and invisible to everyone. **The marking window is now enforced by the database rather than by the screen** *(2026-07-27)*: attendance may only be recorded for a lesson on the class's own weekday between the business's marking floor and today, so a phantom lesson can no longer be created — and billed — by reaching the screen with a hand-typed date; a genuine makeup lesson is scheduled by the business's admin instead, and **who was expected at a lesson is now answered per date**, so a child who joined mid-month no longer blocks that whole month from being billed (§7.5, §7.6). **That floor follows what the business has BILLED rather than the calendar** *(2026-08-07)* — the 1st of last month, or the month after its most recently billed month, whichever is earlier — because the calendar version made a month billed LATE permanently unbillable: the gate named an unmarked lesson nobody could record any more, with no override by design (§7.6). **Real billing happened**: the engine processed its first real month (July 2026) on 2026-08-02 — real invoices with `INV-YYYY-NNNN` references, real PayNow payments against the dynamic QR (§7.21), and the month sealed (HANDOVER §8.26). Parents self-register at `app.swimchapter.com`, enter their coach's join code, add children, and the business's admin assigns classes. Native App/Play Store builds are deferred. Sections marked *(implemented)* reflect build decisions that extend or refine the original spec. **Child identity, levels and family address** *(2026-07-19 — live)*: a child is identified by **name + date of birth** rather than name alone, with age **derived** from that date rather than stored (§5.1); each business defines **its own swimming-level ladder** (§7.15); families have an **address and postal code** (§5.1); and a **parent can edit their child's profile** — which the spec had claimed since the original draft while nothing implemented it (§7.4). Making that editable surfaced two pre-existing defects that had been unreachable only because nothing in the app could write to a student: a parent could **move their own child into another business**, defeating the join code, and **renaming a child rewrote invoices already sent** and credit notes §7.8 calls immutable. Both are fixed; invoices and credit notes now record the name they were issued with (§7.7). **Prepaid lesson packages** *(2026-07-20)*: a business can sell N lessons at a locked rate, valid M months, scoped to its own class categories — a prepaid dollar balance drawn down at the package's rate *the moment a covered lesson is marked* (since 2026-10-06 — before that, by the monthly invoice engine), displayed everywhere as an always-exact lesson counter that is live to the day (§7.16). Ad-hoc after-the-fact billing is unchanged and remains the default; §3.2's "package-based pricing" exclusion is hereby retired. **A business can now be created from inside SwimChapter** *(2026-07-21 — live)*: the platform admin provisions a business and emails its first admin a link to set their password (§4.4). Until this shipped every tenant had been inserted by hand — seed file, backfill migration, or dashboard SQL — and there was no way to create a tenant admin at all; onboarding a second business meant a database console. There is deliberately **no public signup** for staff: *(implemented 2026-09-27)* a coach or admin account can only
be created by an invitation the business (or the platform admin) issues — a public sign-up is always a parent,
whatever it asks to be. **A business can have multiple admins** *(2026-08-06)*: the first admin is the **owner**, who invites, deactivates and deletes co-admins from their own panel — each on a **role** the owner defines (*since 2026-09-27*), and the owner can never be removed (§4.3). Coach and parent accounts are refused at the admin panel's door. **A child can now exist before their parent does** *(2026-07-25)*: the business's **admin** books a trial or adds an unregistered student (the coach cannot — see §7.17), the coach marks them from then on, the admin later invites the parent by email, and the parent **adopts the existing record** rather than anything being transferred — so the attendance marked before they had an account is simply theirs. A billable lesson with nobody to bill **holds the billing month open** rather than being silently dropped and sealed over, released either by inviting the parent or by recording the money as settled outside SwimChapter (§7.17). See `HANDOVER.md` for the current working state and next steps.

> **SwimSync became SwimChapter on 2 January 2027.** The app is at app.swimchapter.com, the admin panel at admin.swimchapter.com and the guides at docs.swimchapter.com. Everyone signed in again with
> the same details. The old addresses lead to the new sign-in page with a short note to update the bookmark. Payment, invitation and password links sent earlier still open on the old addresses.
> Payments recorded before then keep the words “outside SwimSync”.

---

## Table of Contents

1. [Product Overview](#1-product-overview)
2. [Product Goals](#2-product-goals)
3. [MVP Scope](#3-mvp-scope)
4. [User Types](#4-user-types)
5. [Key Business Rules](#5-key-business-rules)
6. [Core User Stories](#6-core-user-stories)
7. [Functional Requirements](#7-functional-requirements)
8. [Non-Functional Requirements](#8-non-functional-requirements)
9. [Data Model](#9-data-model)
10. [Invoice Calculation Logic](#10-invoice-calculation-logic)
11. [Edge Cases](#11-edge-cases)
12. [UI / UX Notes](#12-ui--ux-notes)
13. [Suggested Tech Stack](#13-suggested-tech-stack)
14. [Screen Flow & Wireframe Reference](#14-screen-flow--wireframe-reference)
15. [Release Plan](#15-release-plan)
16. [Success Criteria for MVP](#16-success-criteria-for-mvp)
17. [Open Implementation Notes](#17-open-implementation-notes)
18. [Final MVP Decisions Summary](#18-final-mvp-decisions-summary)

---

## 1. Product Overview

**SwimChapter** is a mobile-first application with a companion web admin panel designed for part-time private swimming coaches in Singapore. It enables coaches to manage students, classes, attendance, and monthly billing through a streamlined digital workflow.

SwimChapter supports four user types *(implemented — the original three, with `superadmin` split in two; see §4.3)*:

| User Type | Description |
|-----------|-------------|
| **Parent** | Registers, creates child profiles, views attendance and invoices |
| **Coach** | Manages attendance, tracks payments, views their own payout |
| **Tenant admin** | Runs **one business**: its classes, assignments, billing and PayNow QR |
| **Platform admin** | SwimChapter itself, cross-tenant, for support only |

> *(implemented)* The original spec named a single global **Superadmin**. It was doing two
> different jobs — running a business, and operating the platform — so it split into a
> **tenant admin** (one business, entirely) and a **platform admin** (cross-tenant, belongs
> to no business). **A private coach is a tenant of one**: they hold *both* tenant admin and
> coach. Read "superadmin" elsewhere in this document as "the business's tenant admin" —
> the capability is unchanged, only its blast radius is. See §4.3.

> *The original MVP note here — "may initially be used by a single coach, but the
> architecture should support multiple coaches" — was met and then exceeded: SwimChapter is
> multi-tenant, so it supports multiple coaches **and** multiple independent businesses.*

> *(implemented 2026-08-30)* **Every date the product displays is the SINGAPORE date of that
> moment, never the viewing device's.** The businesses are in Singapore, so a lesson date, an
> invoice stamp or a reward's expiry means the same day to an admin travelling as it does to
> one at the pool. Anything stamped between 00:00 and 08:00 SGT would otherwise read a day
> early west of Singapore. Latent until then — every user is currently in Singapore, where
> the two agree — so the rule is held by a test that scans the source rather than by anything
> a reader could notice (§7.229, §7.230). The spec had been silent on this axis; §7.227 is
> what that silence cost on the one surface where it reached a product rule.

### Key Purposes

- Allow parents to create accounts and add their children's profiles in SwimChapter
- Allow the business's admin to assign children to coaches and classes
- Help coaches manage attendance and payment tracking
- Allow parents to view their children's attendance and payment status
- Support end-of-month billing based on actual attendance
- Allow payment via the **business's** PayNow QR code *(implemented — changed from
  per-coach: a school has one bank account, so an individual coach's QR would send the
  payment to the wrong person. See §7.10)*
- Allow coaches to manually verify payment received
- Support credit notes for attendance corrections after invoicing

---

## 2. Product Goals

### 2.1 Primary Goals

- Give parents an easy way to register and add their children's information via SwimChapter
- Give superadmin a simple way to assign children to coaches and classes
- Give coaches a simple way to manage attendance and billing follow-up
- Give parents visibility into attendance and payment status
- Automate invoice generation based on actual monthly attendance
- Handle post-invoice attendance corrections via credit notes

### 2.2 Secondary Goals

- Support multiple children under one parent account
- Support multiple coaches in future
- Support a separate PayNow QR code per **business** *(implemented — changed from
  per-coach: a school has one bank account, so an individual coach's QR would send the
  payment to the wrong person. See §7.10)*
- Provide a foundation for future WhatsApp reminders and more advanced billing logic

---

## 3. MVP Scope

### 3.1 In Scope

#### Parent Features

- Parent self-registration via email/password
- Parent login
- Create and manage child/student profiles
- View all children linked to the same email account
- View each child's class information once assigned
- View attendance history
- View invoices, credit notes, and payment status
- View coach's PayNow QR code for payment

#### Coach Features

- Coach login
- View assigned classes and students
- Track attendance per lesson
- View invoices related to their students
- Mark invoices as paid manually
- See whether the business's PayNow ID is set *(changed 2027-01-01 — set in the admin panel, §7.10)*
- Edit past attendance (triggers credit note if invoice already generated)

#### Superadmin Features

- View all parents and student profiles
- View all unassigned children
- Assign children to coaches and classes
- Manage class rosters, coaches, and classes
- View attendance, invoices, and credit notes

#### Billing Features

- Billing based on actual attendance
- Monthly invoice generation after the billing month ends — automatically from a **configurable day of the following month** (default the **7th**), or manually on demand (§5.5)
- Separate invoice per parent account
- Manual payment verification by coach
- Credit note issuance for post-invoice attendance corrections

#### Admin / Web Panel

- Simple web admin panel for superadmin use
- Manage classes and view unassigned children
- Assign children to coaches/classes
- View attendance, invoices, and credit notes
- Mark invoices as paid and manage PayNow QR

### 3.2 Out of Scope for MVP

| Feature | Feature |
|---------|---------|
| Makeup lessons | Package-based pricing |
| Parent self-enrolment into classes | Multiple classes per child |
| Multiple coaches per class | ~~Coach-created student profiles~~ *(shipped 2026-07-25, §7.17)* |
| Auto-detection of PayNow payment | In-app payment gateway integration |
| Export to Excel or CSV | Maps integration |
| Multi-language support | Push notifications |
| Automated reminder workflows | Household-level split billing |

> *(This table is the historical record of the MVP scope decision — items leave it by
> shipping, not by deletion. Shipped since: **package-based pricing**, as prepaid lesson
> packages, 2026-07-20 (§7.16); **coach-created student profiles**, 2026-07-25 (§7.17).)*

---

## 4. User Types

### 4.1 Parent

A parent registers on SwimChapter using email/password and creates profiles for their own children.

#### Parent Permissions

- Register and log in to SwimChapter
- Create and edit child/student profiles
- View all linked children
- View class details for assigned children
- View attendance records, invoices, credit notes, and payment status
- View PayNow QR for payment

#### Parent Restrictions

- Cannot assign child to coach or class
- Cannot edit attendance. *(implemented 2026-12-24)* They can tell the school a child can't make a lesson; the mark stays the coach's or admin's (§7.6)
- Cannot mark payments as paid
- Cannot view children not linked to their account

### 4.2 Coach

A coach uses SwimChapter to manage attendance and payment tracking for students assigned to their own classes.

#### Coach Permissions

- View own classes and assigned students
- Mark and edit attendance (edit triggers credit note if invoice exists)
- *(implemented — changed 2026-08-02)* View **their own pay** (`coach_payouts`), and
  nothing else about money. The coach app shows **no invoices, no credit notes, no
  mark-as-paid** and no class price; see §7.9
- See whether the business's PayNow ID is set *(only if they are also its admin; the picture upload went on 2027-01-01, §7.10)*

#### Coach Restrictions

- **Cannot create student profiles.** *(This restriction was briefly lifted on 2026-07-25
  and REINSTATED on 2026-07-25 — see §7.17. Slice 1 gave the coach an "Add a walk-in" form
  on the attendance screen; the next session removed it when a trial became a **booking
  arranged ahead of time by the business's admin**. `add_unclaimed_student()` **no longer
  accepts a coach caller** — the ONGOING arm was made admin-only on 2026-08-21 (§7.202),
  joining the TRIAL arm, so both kinds require the tenant admin; no coach UI ever reached it
  regardless. A private coach adds children through their **tenant admin** account, which
  they hold anyway.)*
- Cannot assign children to classes in MVP
- *(implemented 2026-12-24)* **Cannot take a child out of a class or set a child inactive** (user, 2026-12-23). The functions that do it refuse a coach (one narrow gap: `BACKLOG.md`, *A child's active status can be changed outside the proper steps*). A coach who runs
  the school does it as its admin (§7.4)
- Cannot view children not assigned to their own classes
- *(implemented)* Cannot see a **colleague's** classes either. Cross-class visibility
  within a school belongs to the tenant admin — restrictive is cheap to widen later,
  whereas withdrawing access people have built habits on is not
- *(implemented)* Cannot set the business's PayNow QR unless they are also its admin
  (a private coach is). A school has one bank account, so the payee is the
  business's, not each coach's

### 4.3 Tenant Admin *(implemented — replaces "Superadmin")*

SwimChapter is **multi-tenant**: a **tenant** is a *business*. Everything below happens
inside one, and no rule anywhere branches on what kind of business it is.

> **A private coach is a school of one.** They are a tenant whose single coach is also
> its admin. "Private coach" and "swim school" are the same object at different sizes,
> not two product types — which is why coach *type* appears nowhere in the permission
> model. See `TENANCY_DESIGN.md` §1 for the full reasoning.

> *(implemented 2026-10-06, Wave 8)* **An admin whose account has no business cannot save into one.** Adding a
> holiday or a CSV of them, a level or grade, a location, a package or category, a trial price, or settling an
> unbilled lesson now checks first and shows *"Your account isn't linked to a business, so nothing was saved. Sign
> out and back in, then try again."* — instead of sending a write the database refused with a generic or raw error.
> Settling an unclaimed child whose record can't be read says *"That child's record couldn't be found, so nothing
> was saved. Refresh the page and try again."*

The original single global **`superadmin`** role split in two, because it was doing two
different jobs:

| Role | Scope | Who |
|---|---|---|
| **Tenant admin** | One business, entirely | A school owner, or a private coach |
| **Platform admin** | Cross-tenant, belongs to no business | SwimChapter itself, for support |

**Read "superadmin" elsewhere in this document as "the business's tenant admin"** —
the capability is unchanged, only its blast radius is.

#### Co-admins and the owner *(implemented 2026-08-06)*

A business can have **more than one admin**. Its first admin — the person the platform
admin invited at provisioning — is the **owner** (recorded on the business itself, not as
a separate role), and the hierarchy is: platform admin → **owner** → co-admins →
coaches/parents. From the **Admins** page the owner invites co-admins by email —
optionally *also a coach*, the same question provisioning asks — **on a role**, and
resends un-actioned invites, deactivates/reactivates, and deletes. Admins with viewing access can search, sort and filter the complete account list by name, email, phone, type, role and status. If a read fails, retry loads the list again.

*(implemented 2026-09-27 — replaces "a co-admin can do everything the owner can, except
manage admin accounts")* **Every co-admin holds a ROLE**, which decides what they can see
and change. A role is a named grid of **8 areas × None / View / Edit**:

| Area | Covers |
|---|---|
| Operations | students, families, classes, lessons, attendance, coaches & cover, trials, make-ups, holidays, levels, locations, change history |
| Business profile | name, logo, join code |
| Admins & roles | inviting, deactivating and re-roling co-admins |
| Pricing | class prices, trial prices |
| Billing & payments | what families owe (Overview), the payment tag, invoices, credit notes, payments, PayNow |
| Packages & referrals | packages, package settings, referrals |
| Wages | coach rates, flat pay per class and payouts. No other area shows what a coach is paid, except the monthly wages total in Accounting |
| Accounting | the monthly figures |

Every area is either operations or money, never both. **None** hides the page and the
server refuses its data; **View** shows it read-only (under a *"View only — your role can't
change this"* notice); **Edit** allows changes. Reference data every staff member needs —
class list, levels, locations, coach names — stays readable to all, and so does **who taught each
lesson** *(2026-10-05)*: an operations role sees the teaching coach on the Calendar, the lesson page and
the Attendance page without any pricing access — the coach comes through a read that never carries the
price (`class_coach_terms`). *(implemented 2026-12-23)* A role with Pricing at None sees no class price: Classes has no
Rate column, filter or field, and Change history leaves the price out. Package refunds and package prices in Change history need View on Billing or Packages. With Operations Edit it can still edit a class, and
the price stays as it was. A class it creates starts at S$0. The form says someone with Pricing access must set the price
before the first lesson. The price can start from an earlier lesson (§7.3), and billing stops while a lesson is still priced S$0 (§7.7). Because every page shows
student and class names, **a role with any access must hold Operations at least View**.

**The owner holds no role and can always do everything.** Every business starts with four
roles the owner may edit or delete: **Full admin** (everything), **Operations assistant**
(operations + business profile, no money), **Front desk** (operations, plus seeing class prices since 2026-12-23), and
**Co-admin (as before)** — every area except Accounting and Admins & roles, which is where
every co-admin who existed before roles was placed, so nothing changed for them until the
owner moves them. Only the **owner** creates, edits, renames or deletes roles, on
**Settings → Admins and roles** (one page since 2026-12-22, open at both `/admins` and `/roles`); a role somebody holds cannot be deleted, and deleting one asks first (*"Delete the role …?"*, since 2026-11-18). Inviting a co-admin requires
choosing a role (Front desk is preselected). Search roles by name. In each permission grid, search by area, description or access level and sort or filter any column. While editing, these controls use the original values. Saving applies the whole grid, including hidden areas.

**Admin management is itself an area**, so the owner can delegate it — with two rules the
database enforces: **nobody but the owner can act on the owner** (deactivate, delete,
demote, re-role), and a co-admin may only **give a role no stronger than their own**,
including when reactivating someone or resending their invite. A co-admin with Admins &
roles may still deactivate a stronger co-admin (taking access away is always allowed).
Every role change is recorded in the change history. When the platform admin transfers
ownership, the outgoing owner becomes a co-admin on Full admin.

**Coaches no longer see any money** *(2026-09-27)*: the coach app never showed invoices, and
the database access that let any coach of a family read — or mark paid — its invoices has
been removed. Marking an invoice paid needs Billing: Edit. A coach's own authority —
marking their classes — is untouched by roles.

The owner can never be deactivated or deleted, by anyone.

**Deactivation and deletion touch only the admin role**, and both ask first. An admin who is also a coach
keeps coaching when deactivated (their classes, attendance and coach app are untouched;
they see an "access suspended" notice on the admin panel), and their "delete" is a
demotion to coach — profile, history and coaches record all survive. A **pure** admin is
additionally blocked from logging in when deactivated, and their delete is real: the
account is removed outright (the confirmation requires typing DELETE). If the removal fails
at the last step, the admin is left deactivated and Delete can be pressed again.

*(implemented — corrected 2026-08-13)* **The audit trail now REFUSES the deletion instead
of being destroyed by it.** Deleting an admin used to purge every audit-log entry they had
written, because those rows point at the account and the deletion could not proceed while
they existed. That erased exactly the evidence the trail exists for: the dispute it answers
is "who changed this child's contact number, and when", and the person most likely to be at
the centre of one is an admin who has since left. Deletion was already refused for an admin
referenced anywhere else — a student they created, a payment they confirmed — and the audit
log was the single exception; it no longer is. **In practice this means most admins cannot be
deleted at all**, since every edit to a child's record is logged (§7.4), and **Deactivate is
the route**: it revokes access immediately, keeps the record, and is reversible. The trade
was chosen deliberately — the record outlives the person, and the cost is that their email
address stays occupied permanently, so they cannot be re-invited later.

*Known limitation, accepted:* deactivation cuts admin authority instantly at the database,
but a deactivated pure admin's existing session can retain baseline staff-level reads
(the business profile, member list) for up to one token lifetime (~1 hour) before the
login block fully bites. Suspending faster would require cutting reads the coach app
depends on.

**Coach and parent accounts cannot enter the admin panel at all** — the login page (and
the panel itself, for any session that arrives another way) turns them away with
"please use the SwimChapter app", rather than the half-working read-only panel a hired
coach's credentials used to reach.

#### Disabling a coach *(implemented 2026-08-13)*

The Coaches table includes active and disabled coaches. Search by name, email, phone or active class, and combine filters across the business. A class match keeps the coach’s full active class list. The replacement picker includes eligible coaches outside the current page and filters.

**Any active admin of the business** — not just the owner — disables a coach from the
**Coaches** page (staffing is the business's own; the admin half above is owner-only
because it guards the owner). Disabling is the coach twin of admin deactivation:
authority cut instantly at the database, plus a login ban for a **pure** coach. An
**admin-who-coaches keeps their login** — only their coach half goes dark; the admin
panel stays theirs unless their admin access is deactivated too, which blocks the login.
Disabling the owner's own coach half is refused while they are the business's **only**
active coach.

**Disabling a coach with active classes is atomic.** The dialog requires a replacement
coach; one step hands every active class over (effective-dated **today**, so wage
history stays with whoever taught it) and disables the coach — or nothing happens at
all. A refusal anywhere aborts the whole action, including the money guards (a sealed
billing month at or after the current one, or an already-paid payout for it), whose own
messages are shown as-is. Unpaid coach pay already calculated for the two coaches from this month on is cleared, and the dialog says to calculate it again
*(2026-12-25)*. A coach who shadowed the class until today can take it over today.

**Disabling is forward-looking; nothing already taught changes.** Past lessons, pay and
payout generation are untouched; a retired class keeps naming its old coach as history.
Their shadow assignments end today, even when this month's pay is already paid (never deleted — past shadow pay stands), and
their **future** substitute bookings are cleared. A past or today's substitute booking is
kept — that lesson becomes **the admin's to mark** (the replacement was never its coach),
and the dialog lists exactly those lessons before the admin confirms, because an
unmarked lesson blocks the month's billing with no override.

**Reactivating takes no refusals** beyond being the business's admin — the exit door
has no lock — and does **not** hand classes back; returning a class is a deliberate
edit on the Classes page.

*The same token-lifetime limitation as admin deactivation applies,* accepted for the
same reason: a disabled coach's existing session keeps baseline membership reads for up
to ~1 hour; the login ban is what ends it.

#### Tenant Admin Permissions

- Full visibility of **their own business**: its parents, students, classes, coaches
- Create and edit classes; assign children to coaches/classes
- View and manage their unassigned children
- View their credit notes and override access where required
- Set the business name, logo, PayNow QR, billing schedule and coach wage policy

#### Tenant Admin Restrictions

- **Cannot see any other business's data.** Not its families, classes, coaches,
  invoices, credit notes or attendance

### 4.4 Platform Admin *(implemented)*

SwimChapter's own operator. Belongs to no tenant, sees every tenant, and exists for
support rather than daily operation. Search and filter all businesses and parents without a business. Family and student searches still require a term. Sort and filter all matching results across pages before choosing a move destination.

- **An operations view of every business** *(implemented 2026-07-19)* — one row each with
  its join code, families, students, classes and coaches, plus the signals that say which
  business needs attention: **when attendance was last marked** (or *never*), how many of
  this month's recorded sessions are fully marked, whether last month was billed, and
  whether any **member of staff** has no pay rate (which is why payroll would silently pay
  them nothing). A coach who *owns* the business is deliberately not counted there: their
  income is their own parents' invoices and a rate would be meaningless, per §7.13.
  **SwimChapter does not classify a business as a private coach or a school** *(2026-08-01;
  the reasoning below corrected 2026-08-04)*. Nothing in the product branches on the
  distinction, and no screen shows it. The question a platform admin actually has is
  *"will anyone here be paid nothing by mistake?"*, which needs no classification: an owner
  without a rate is a **choice**, a non-owner coach without one is the **mistake**, and only
  the second is flagged.
  > **Correct the record on *why*.** This paragraph said until 2026-08-04 that the
  > derivation "was specified but never built". It **was** built — `20260719002400` derives
  > `shape` from whether the only coach is also the admin, `platform_tenant_overview()`
  > still returns it, and `platform_overview.test.sql` has pinned both cases since the day
  > it shipped. What is true is that **displaying it was the mistake**: a one-coach school
  > that pays its owner a wage and a private coach who takes none are identical in the
  > data, so the column answered a question the data cannot answer. The *column* was
  > removed from the page; the derivation stays, unread, because it is derived and so
  > cannot go stale. The stored `tenants.kind` — which nothing ever read — was dropped on
  > 2026-08-04 (§8.28)
- **Create a business, and invite its first admin** *(implemented 2026-07-21)* — see below
- **Parents who registered but never entered a join code** — they belong to no business, so
  nobody else can see them
- **Move a student to another business** — the remedy when a parent joins with the
  wrong code. *(Loose ends closed 2026-08-28.)* The move now also **joins every linked
  parent to the new business** (writing the `parent_tenants` membership the add-child
  picker and billing grouping rely on — reactivating a previously-offboarded one), and
  **clears the child's level** (a business's level ladder is its own, so the child lands
  unlevelled for the new admin to re-level — this also fixed a bug where a *levelled*
  child could not be moved at all). Credit does **not** move (it never crosses businesses,
  §5.6). **Every move asks for a confirm** *(implemented 2026-12-17)* naming the child, the
  new business and each class enrolment that closes; if the family holds credit at the old
  business the same dialog says so: credit of a parent with no other active child there
  can only pay invoices still to come for lessons already taken there, and what is left after those is
  **unspendable** (an advisory warning); the rest stays for their other children. If the child's business,
  classes or family credit changed while the dialog was open, the move is **refused** and says why
  *(implemented 2026-12-18)*. This stays the
  *mistake* remedy only — it does not migrate a family wholesale.
- **Reassign a business's owner** *(implemented 2026-08-13)* — hand ownership to another
  of its **live** admins (a deactivated or cross-tenant target is refused), from the
  Businesses table. This is deliberately the **only** transfer path: the tenant owner has
  no transfer button, because a transfer is rare enough that platform mediation is
  acceptable and one path covers both the amicable handover and the **lost owner** (the
  account deleted at the auth layer leaves `owner_profile_id` NULL and the business's
  admin management frozen — this action is the remedy that isn't dashboard SQL). The old
  owner stays on as a co-admin; everything keyed on the owner column — the overview's
  Admin cell, the onboarding-invite resend — follows automatically. Audited as an
  `owner_reassigned` row naming both parties.
- **Suspend a business** *(implemented 2026-08-13)* — the platform kill switch, from the
  same Businesses table, with a confirm dialog and a red **suspended** badge. Suspension
  is **per-tenant, never account-level**: the business's staff lose all authority
  instantly (RLS-level) and their logins are banned; its **parents lose the app view of
  that business's data** — children, classes, attendance, invoices, packages, claims —
  while a family with children at another business keeps that one untouched, and
  **parents are never banned**. The engine generates no new invoices for a suspended
  tenant (auto and manual alike), its join code stops working — including for a
  formerly-active family rejoining, refused with the same wording as an unknown code —
  and the platform admin keeps full read access and the only unsuspend button.
  **Already-sent invoice links keep working, indefinitely and deliberately**: the
  invoice token is the access control and money can still come in on outstanding bills;
  settling receivables before suspension is the owner's responsibility (the confirm
  dialog says so). Unsuspending restores staff logins **except accounts individually
  disabled** — a deactivated admin or disabled coach stays blocked, but a deactivated admin
  who still coaches gets their login back for coaching. Audited as
  `tenant_suspended` / `tenant_unsuspended` rows.
- **Check staff logins** — in the same menu for every business. It lists each staff login as
  verified or needing attention, with the reason. **Fix logins** sets each one to match the
  business and that person now, in small batches, and carries on after an interruption.
  Suspending or unsuspending opens this list, and reports success only after a second reading
  of every login agrees.
- **Reset two-step sign-in** for a school's admin who lost their phone, from the same menu (§7.1).
- Has **no** invoice-generation or payroll controls of their own: those run for one
  business at a time and are the tenant admin's

*(implemented 2026-07-19)* **The business pages are closed to them.** Every other page in the
panel describes a single business, and a platform admin belongs to none — so those pages did
not fail for them, they showed several businesses' figures added together and labelled as one
("Total students, across all coaches" was really across all *businesses*). They now say so
and show nothing, rather than presenting a number that reads as authoritative and isn't.

*(Deliberately not built: a "view as tenant" impersonation mode. That would mean
scoping every admin page to a chosen tenant rather than the caller's own — far larger
than the support capability this role needs.)*

#### Onboarding a business *(implemented 2026-07-21)*

Until this shipped, **nothing in SwimChapter could create a business.** Every tenant alive
had been inserted by hand — the seed file, a one-off backfill migration, or SQL typed into
the Supabase dashboard — and there was no way to create a **tenant admin** at all. The
admin panel had a login page and no signup, which was correct but left onboarding with no
route that wasn't a database console.

The platform admin now creates a business from their own panel: its **name**, and the name
and email of the person who will run it — plus one real question, *does this person coach
too?*, which decides whether they get a coach record. A **"Private coach / Swim school"
dropdown was removed 2026-08-01**: it stored an answer nothing ever read, and asked the
platform admin to declare something unknowable at creation time. The
business exists immediately, with its **join code**, and that person is emailed a one-time
link to choose a password. *(implemented 2026-08-23: the link is valid for **24 hours**,
and the email says so. Expiry is Supabase auth's single `mailer_otp_exp` knob, so it also
governs magic-link and password-recovery links — there is no invite-only setting; §7.210.)*

**One question decides the shape of the business: does this person also teach?** If they
do, they get a coach account alongside their admin one — that is the private-coach-as-a-
business-of-one shape (§4.3), and it is asked separately from private-vs-school because a
school's owner may well teach too.

**The invited admin becomes the business's OWNER** — and since 2026-08-06 they can add
co-admins themselves from their own panel (§4.3, *Co-admins and the owner*), so two
people sharing the work no longer share one login. Provisioning still mints exactly one
admin: the owner; everyone after that is the owner's to invite.

*(Deliberately not built: public self-service signup. Anyone being able to create a
business, with no billing and no approval step in front of it, is an open door — and the
join codes it would mint are the only proof a family deals with a business (§5.1). Businesses
are onboarded by SwimChapter, one conversation at a time, until there is a reason for that to
change.)*

*(Deliberately not built: deleting a business. Removing a tenant cascades into its families,
students, invoices and attendance, so a destructive button on a support panel is a worse risk
than the rare mis-typed name it would fix. A business created in error and never used is
corrected in SQL. A **failed** creation cleans up after itself — see below.)*

**A business is created before its admin exists**, because the two writes cannot share a
transaction: SwimChapter refuses to create an admin without knowing which business they belong
to, so the business must be saved first. That leaves a bad state in between — a business
that is live and **joinable**, with nobody able to operate it — so if the invite fails, the
business is removed again rather than left stranded. Any that still slips through is shown
on the platform view as **no admin**, in red, beside businesses whose admin has been invited
but has not yet signed in.

---

## 5. Key Business Rules

### 5.1 Parent Registration and Child Creation

- Parents can self-register on SwimChapter using email/password
- *(implemented 2026-09-25)* **`app.swimchapter.com/register` opens the Register screen directly** for a
  signed-out visitor — it is the link a coach sends a new family (it used to land on Sign In). A
  signed-in user opening it is sent to their home, as `/login` does. `/forgot-password` behaves the same.
- *(implemented 2026-12-25)* **A new parent reads and accepts the privacy policy first.** Register opens on a short summary with a box
  to tick, and the form comes after it. An invited parent sees the same step before choosing a password. A new parent who gets past
  it is asked before Home opens. The policy is at **`app.swimchapter.com/privacy`**, open without signing in, with links on Account, Me, the
  admin menu and the staff invite page. **Families who joined before it see one note on Home until they press OK, and are never blocked.** Coaches
  and admins are never asked. If the check can't be read, Home opens as usual. The database keeps who accepted or was told, the
  policy's date and the time. An account made by hand with SQL is never asked.
- Parent account may exist before any child is created
- *(implemented 2026-09-26)* **The business's admin sees a parent's name from the moment they join** —
  before any child is added. A family that joined by code and requested a package first used to show as
  *Unknown* on Packages → Awaiting and was missing from *Record a sale*. Admins only: the coach still sees a
  family through its children, and the admin sees none of the family's links to children at other businesses.
- *(implemented)* A parent account can have multiple children. Each student record can be unclaimed or linked to one parent account. Linking a second account is refused, including during a merge. Multiple parents may request the same unclaimed child, but only one can be linked.
- **Student profile includes:** child name, age/date of birth, gender, optional notes. *(implemented: parents do **not** set a swimming ability/level. Levels are **coach-defined per business** and set by the business's admin — see §7.15; the parent sees their child's level read-only.)*
- A child remains unassigned until the business's admin assigns that child to a coach/class
- *(implemented 2026-07-19)* **Address and postal code are collected at registration, and
  are optional.** The coach has no way to reach a family off-platform beyond a phone
  number, and the postal code answers the question behind every enquiry — *is this family
  near a pool I teach at?* Optional because a signup form that refuses to submit without
  an address would block the very onboarding it exists to help, and because every parent
  who registered before this has neither. They can supply them later from
  **Profile → Contact Details**, which is what stops the field only ever holding data for
  families who joined after it shipped.

- *(implemented)* **A parent must join a business before adding a child.** The coach or
  school gives them a **join code** (e.g. `SWIM-4821`); entering it links the parent to
  that business. Add-child is gated on having joined at least one — with exactly one it
  is selected silently, with several the parent picks per child.
- Until assignment, parent can view the child profile but class/attendance/invoice sections show a *"not assigned yet"* state

#### A child is identified by name + date of birth *(implemented 2026-07-19)*

**A name alone is not an identifier.** A coach with two students called "Ethan Tan"
on one roster has no way to tell them apart on the attendance screen, and picks wrong.
Name + date of birth is enough, and needs no information SwimChapter doesn't already
collect — DOB is already required when adding a child.

The pair is **unique within a business** (`students_identity_uniq`). Two businesses may
each teach a child of the same name and birthday; neither can see the other's roster in
any case. Re-registering a child SwimChapter already knows about is refused with a plain
explanation rather than a database error.

**A child with no birthday is matched on name alone** *(2026-12-16)*: when the admin adds a child, or
books a trial for a new one, without a date of birth, a same-name child who also has none is refused.
That includes an **inactive** child, where the message says to press **Set active** instead (§7.14).
Two different children of one name are told apart by giving either of them a date of birth.

Where it shows: the coach's roster lists each child's **age**, and adds the **full birth
date** — including the year — for any child whose name is shared by another on that same
roster. The year is the point: two children of the same name are usually separated by
birth year alone, so a birthday without it fails at the one job it has.

**Age is derived, never stored.** `students.age` was a stored integer beside
`date_of_birth`; it went stale the day after it was written and has been removed. A
missing or unparseable DOB yields *no age*, never `0` — the column is nullable, so rows
predating the required-DOB rule exist and must not read as newborns.

*(Deliberately not built: NRIC. Partial NRIC — last 3 digits + checksum — is still
personal data under PDPC guidance and its collection is restricted, so it would need a
standing justification and would put regulated data on every coach's roster. Name + DOB
answers the same question using data already held. Revisit only if a real collision
proves DOB insufficient.)*

### 5.2 Child Assignment Rules

- Superadmin is responsible for assigning children to coaches/classes in MVP
- SwimChapter web admin panel shall include a **No class yet** page (Students → *No class yet*; called
  *Unassigned Children* until 2026-12-22) — its tab carries an **amber count badge** of the
  active children with no class yet, and the Students section adds it to its own badge,
  so a child with no class is visible from any page *(implemented 2026-08-22)*. Every menu and tab badge counts again after a save that can change it, as well as on each page change, and keeps its last number if a count can't be read. Generate on Monthly invoices still updates the badges on the next page change *(2026-12-24)*
- *(implemented)* The No class yet table excludes children with an uncancelled trial today or later in Singapore. The total counts eligible children before search and filters, and the badge uses that same total *(2026-12-24)*. Search by child or parent name, filter and sort across all matches, then browse 50 at a time. Payment details require Packages access. Assignment checks for new trials again before enrolling a child.
- Once assigned, the child appears in the relevant coach's roster and under the parent's account with class details visible
- A coach should only see children enrolled in that coach's own classes

### 5.3 Class Rules

| Rule | Detail |
|------|--------|
| **Coach per class** | Each class has only one coach |
| **Students per class** | Each class can have multiple students |
| **Classes per student** | One fixed weekly class per student in MVP |

**Class definition includes:** title/name, day of week, start time, end time, **location** (chosen from the business's managed locations, §7.24), class price per lesson. Superadmin can create, edit classes, and amend pricing when needed.

### 5.4 Attendance Rules

Attendance must be tracked per student per lesson session in SwimChapter. Allowed attendance statuses:

| Status | Billable? | Notes |
|--------|-----------|-------|
| **Present** | Yes | Standard lesson |
| **Absent** | No | Charged only where the business charges for missed lessons (§7.6) |
| **Cancelled due to rain** | No | |
| **Cancelled by coach** | No | |
| **Trial — Paid** | Yes | Coach must specify trial type |
| **Trial — Free** | No | Coach must specify trial type |

### 5.5 Billing Rules

Billing is based on actual attendance records, not scheduled lesson count.

#### Invoice Generation Timing

SwimChapter generates invoices for a month only **after that month has ended**, so a lesson conducted on its last day is still included (§11.1).

*(implemented)* The original spec said the **1st** of the following month. The automatic
run now waits until a **configurable day** of the following month — the business's own run day
(`tenants.invoice_run_day`, shown but locked on Settings → Invoices and PayNow until automatic billing exists), **default the 7th**. The 1st proved too early in practice: the month's final lessons are
often still unmarked, and a lesson marked *after* the invoice exists can never be added to
it (§11.6), so billing on the 1st converts a fixable gap into a permanent underbill. A
**manual** run ignores the run day entirely — the superadmin generating on demand is an
explicit instruction. See §7.7.

Examples (at the default run day):
- On **7 Feb 2026**, generate invoices for **January 2026**
- On **7 Mar 2026**, generate invoices for **February 2026**

#### Invoice Grouping

- One invoice per parent **per business** per billing month *(implemented)*
- If a parent has multiple children **at the same business**, all eligible lessons for those children are included in the same invoice

*(implemented)* The original rule was one invoice per parent per month, full stop. That
forbids the case that turns out to be **common**: a family with one child at a swim
school and another with a private coach must receive **two** invoices that month, one
from each business, because they are two separate businesses asking to be paid. The
uniqueness rule is therefore `(parent, tenant, billing month)`.

#### Payment Tracking

- Parents pay externally via PayNow using the **business's** QR code — the one belonging
  to the business that *issued that invoice* *(implemented — changed from the coach's QR;
  see §7.10)*
- Coach manually checks bank account and marks invoice as paid in SwimChapter
- No automatic reconciliation in MVP

### 5.6 Credit Note Rules

SwimChapter supports **credit notes** to handle attendance corrections made after an invoice has already been generated. This ensures billing accuracy without requiring invoice deletion or manual recalculation.

#### When a Credit Note Is Issued

A credit note is **automatically triggered** when a coach changes a student's attendance status on an already-invoiced lesson from a billable status (Present or Paid Trial) to a non-billable status (Absent, Cancelled due to rain, Cancelled by coach, or Free Trial).

No credit note is generated for changes within the same billing category (e.g. Present to Paid Trial).

#### When a Credit Note Is Reversed *(implemented, 2026-08-18)*

The credit is **symmetric**. If the same lesson is later corrected back to a billable
status (the coach un-does the correction), the credit note is **reversed** — its status
becomes `reversed` and the credit is removed from the parent's balance, so re-toggling a
lesson can never accumulate more than one lesson's credit. Reversal reuses the one credit
note per corrected lesson rather than issuing new records (so the note count stays honest),
and a reversed note is hidden from the parent and labelled *Reversed* in the admin views.

**One exception, by design:** if the credit has already been drawn down against another
invoice, the correction back to billable is **refused** (`CN001`) — un-marking the lesson
would silently reopen a past (possibly paid) invoice. The coach is told to ask their admin
to **void** the credit note first (below), then mark again; there is no automatic clawback.
*(Before 2026-08-18 an un-correction reversed nothing and a re-correction issued a second
note, doubling the credit — see `docs/SESSIONS.md`.)*

#### Voiding a Credit Note *(implemented, 2026-08-18)*

A **tenant admin** (their own business only — not the platform admin) can **void** a credit
note from the admin Credit Notes page, with a required reason. Voiding is the destination
for the `CN001` refusal above and for any credit issued in error. It reverses every live
draw the note has made and marks the note `reversed`; the note's undrawn remainder leaves
the parent's balance. What happens to each drawn invoice depends on whether it was **paid**:

- A draw against a **still-outstanding** invoice **reopens** it — the drawn amount is added
  back to its balance and its settlement stamps are cleared.
- A draw against an **already-paid** invoice is **not** reopened — a paid invoice is immutable.
  Instead the drawn value is recovered as a **debit on the parent's account**
  (`parent_tenant_balances.debit_balance`, the mirror of the credit balance), which the billing
  engine folds onto the parent's **next invoice** as an *"Adjustment from a prior invoice"* line
  — drawing any available credit against the debit-inclusive total so credit and debit net.
  *(implemented 2026-08-22, `docs/plans/archive/PARTIAL_PAYMENT_PLAN.md`; replaces the earlier reopen-the-
  paid-invoice behaviour, which overstated the amount owed against the recorded payment.)*

Payment records are left untouched as immutable history. **No email is sent to the parent in
v1** — the admin communicates the change. Re-correcting a lesson whose note was voided-and-
debited **auto-unwinds the debit while it is still pending** (not yet folded onto an invoice),
restoring the note exactly; once that charge has been **billed (folded) or written off** the
re-correction is refused (`CN002`) — reversing a settled charge is deferred (`BACKLOG.md`;
`INVOICE_RUNBOOK.md` has the manual path). *(implemented 2026-08-23,
`docs/plans/archive/PARTIAL_PAYMENT_FOLLOWUPS_PLAN.md`.)*

A pending debit is **visible to the admin before it bills** — a *"Pending charges — not yet
invoiced"* panel on Monthly invoices, with an audited **Write off** action that clears it. A
family that **owes a pending debit cannot be set inactive** until it is written off or settled
(a **debit-only** guard on the shared membership flip — credit is deliberately preserved across
offboard). A standalone "collect now" charge was considered and **rejected** (it forced an
engine change and only produced a chaseable invoice); money owed is settled out-of-band.
*(implemented 2026-08-23.)*

Rationale, guards and the drawdown-lock that makes voiding race-safe:
`docs/plans/archive/CREDIT_NOTE_AND_MARKABLE_FLOOR_PLAN.md`, `docs/plans/archive/PARTIAL_PAYMENT_PLAN.md` and
`docs/plans/archive/PARTIAL_PAYMENT_FOLLOWUPS_PLAN.md`.

#### Credit Note Details

- Each credit note is linked to the original invoice and the specific attendance correction
- The credit note amount equals the class rate for the corrected lesson
- Credit notes carry a unique reference number for audit purposes
- Credit notes are stored as permanent records and cannot be deleted

#### Applying Credit Notes

Credit note balances are **automatically deducted** from the parent's next outstanding invoice. If the credit exceeds the next invoice total, the remaining balance carries forward to subsequent invoices.

- Parents can view their credit note history and current credit balance in SwimChapter
- Coaches and their business's admin can view that business's credit notes in the admin views
- If no future invoices are generated (e.g. student leaves), the credit remains on record for manual resolution

#### Credit never crosses businesses *(implemented)*

Credit is held **per (parent, business)**, not pooled per parent. A note issued by a
swim school is spendable only against that school's future invoices — never against a
private coach's — because one business paying down another's bill is simply the wrong
answer. Within a business it still pools freely across all of that parent's children
there, which is what the one-invoice-per-parent-per-business rule requires.

This reverses an earlier decision to pool credit per parent. That was correct while
SwimChapter served a single business and became wrong the moment it served two.

**What the parent sees** *(implemented; rebuilt 2026-12-24)*: credit is shown on **Payments**, per school, with the reason it was given. A child's page
never shows a total that mixes schools, because credit is only spendable at the school that owes it.

#### Credit Note Flow

1. Coach changes attendance from billable to non-billable on an already-invoiced lesson
2. SwimChapter detects the linked invoice and calculates the credit amount
3. A credit note record is created, linked to the parent, student, invoice, and lesson
4. Parent is shown the credit note in their billing view
5. On next invoice generation, SwimChapter automatically applies outstanding credit balance
6. If credit fully covers the next invoice, invoice is marked as Paid; if partially, the remaining amount is shown as Outstanding

---

## 6. Core User Stories

### 6.1 Parent User Stories

#### Registration and Child Profile Creation

- As a parent, I want to register on SwimChapter using my email so that I can access the app
- As a parent, I want to add my children's information so that the platform has the details needed for class assignment
- As a parent, I want to edit my child's details if needed

#### Child Visibility

- As a parent, I want to see all children linked to my email so that I can manage multiple children under one account
- As a parent, I want to know whether my child has already been assigned to a class

#### Attendance Visibility

- As a parent, I want to view my child's attendance history so that I know which lessons took place and whether my child attended

#### Billing Visibility

- As a parent, I want to view monthly invoices so that I know how much I owe
- As a parent, I want to know whether payment is outstanding or paid
- As a parent, I want to see the coach's PayNow QR code so that I can make payment
  *(implemented — the QR shown is the **business's**, belonging to whoever issued that
  invoice; see §7.10)*
- As a parent, I want to view any credit notes issued to my account so that I understand adjustments to my billing

### 6.2 Coach User Stories

#### Attendance

- As a coach, I want to view my assigned class roster so that I can take attendance
- As a coach, I want to mark attendance for each student in a class so that billing can be based on actual attendance
- As a coach, I want to mark a lesson as a Paid Trial or Free Trial where applicable
- As a coach, I want to correct a past attendance record, and if the lesson was already invoiced, I expect SwimChapter to issue a credit note automatically

#### Billing

- As a coach, I want invoices to be generated automatically each month so that I do not need to calculate charges manually
- As a coach, I want to view invoice details so that I can explain charges if a parent asks
- As a coach, I want to mark an invoice as paid after checking my bank so that payment status is accurate
- As a coach, I want to see credit notes related to my students so that I can explain adjustments

#### PayNow

- As a coach, I want my PayNow QR on every bill so that parents can pay me easily
  *(implemented — the QR is the **business's**, so only its admin
  sets it, in the admin panel; a private coach is their own admin.
  See §4.2, §7.10)*

### 6.3 Superadmin User Stories

> *(implemented)* These are the stories **as originally written**, kept as the record of
> what was asked for. Read "superadmin" as **the business's tenant admin** throughout
> (§4.3) — every story below is theirs, scoped to their own business.

#### Student Assignment

- As a superadmin, I want to view all unassigned children so that I can assign them to the right coach/class
- As a superadmin, I want to assign a child to a coach/class so that the child appears in the correct roster

#### Class Management

- As a superadmin, I want to create classes with day, time, location, and rate so that students can be assigned properly
- As a superadmin, I want to edit class details and pricing when needed

#### Oversight

- As a **tenant admin**, I want to view attendance, invoices, and credit notes across **my own** coaches so that I can run my business *(implemented: "across all coaches" was the pre-tenancy model — an admin now sees only their own business, §4.3)* *(implemented 2026-08-14: the read-only Attendance audit page attributes each lesson on the **money axis** — who was paid, i.e. the substitute if one was named, else the class's dated paid coach — never the class's current `coach_id`, so a class handed to another coach no longer mislabels the outgoing coach's lessons; an amber **Cover** chip marks a substituted lesson and any active class shadow appears on a second line. §7.13, §7.152.)*

---

## 7. Functional Requirements

### 7.1 Authentication

SwimChapter shall support email/password authentication for parent and coach accounts.

- Parent can self-register, log in, log out, and reset password
- Coach accounts may initially be created manually by superadmin/system owner
- Superadmin account(s) shall exist
- Role-based access must be enforced across all SwimChapter features

*(implemented)* **Every account has exactly one route in, and only parents make their
own.** A **parent** self-registers in the app. A **coach** is created by their own
business's admin (a platform admin cannot — they belong to no business, so there is no
tenant to put the coach in). A **tenant admin** is created by the platform admin when the
business itself is created, and sets their own password from an emailed invite (§4.4).
There is **no public signup on the admin panel** — its only self-service flow is password
reset.

*(implemented 2026-09-24)* **A refresh keeps you where you were.** On the web app, a signed-in
user who reloads the page, opens a bookmark, or follows a shared link to one of their **own**
screens stays on it — a coach on a class roster, a parent on their profile. Only the login
screen, the bare `app.swimchapter.com/` and the *other* role's screens send them to their landing tab
(a coach's Schedule, a parent's home). Until this date every full-page load bounced to the
landing tab, so a coach who refreshed mid-marking lost their place with nothing saying why.

#### Password Reset *(implemented)*

Self-service password reset runs on the mobile app for parent **and** coach
accounts (they share the login screen): the "Forgot password?" link opens a
request screen (`resetPasswordForEmail`), Supabase emails a recovery link, and
opening it lands the user on an in-app **Set New Password** screen that calls
`updateUser`. The recovery session is delivered via `detectSessionInUrl` on Expo
web and a `swimsync://` deep link on native. Raw auth errors (invalid credentials,
duplicate email, unconfirmed email, rate limit) are mapped to friendly messages.
The **admin panel** now has the same self-service reset (`/forgot-password` →
`/reset-password`), so a superadmin can recover their own password; the reset page names the account the link is
for *(implemented 2026-11-11)*.

#### Two-step sign-in for admins *(implemented 2027-01-03)*

School and platform admins can protect their account with a code from an authenticator app, asked for once at each sign-in.
Parents and coaches are never asked, and neither is the phone app.

- **Setting up.** *Two-step sign-in*, at the foot of the admin menu, shows a QR code and a key to type instead. School owners and the platform admin
  must also add a backup on a second device. Others may. To replace an authenticator, add the new one first.
- **Who is asked.** Anyone who has set one up. The platform operator can also require it of every admin, and each is then taken to setup at their next page.
- **What a password alone opens.** No admin page or admin data. An admin who also coaches keeps what every coach sees.
- **Changing a password** needs the code too. The phone app says to use the admin site.
- **Entering a code on the admin site signs that person out of the phone app**, usually within the hour. They sign in there again with their password.
- **A lost phone.** The platform admin opens the school's menu on the Platform page and chooses *Reset two-step sign-in*. They pick the person and name who
  approved it. That removes the authenticators, signs the person out everywhere and is kept in the school's history.
- **Going back to coaching only.** Removing someone's admin role also removes their authenticators.

### 7.2 Parent Account and Child Linking

SwimChapter shall support linking child profiles to parent accounts.

- A parent may have zero, one, or many children
- A parent can create child/student profiles under their own account
- A child profile must only be visible to linked parent account(s) and authorized platform roles
- A parent can see all linked children across all coaches
- A coach can only see a child if that child is assigned to that coach's class

### 7.3 Class Management

SwimChapter shall allow superadmin to manage classes.

- Create and edit classes
- Set weekday, start time, and end time
- Choose the location from the business's managed locations (§7.24)
- Set class price per lesson
- Set class active/inactive status
- Assign a coach to a class
- *(implemented 2026-08-19)* Set a **maximum number of students** and a **calendar colour**.
  Capacity lives in two places: a **default per class type** (Settings → *Class types* →
  *Most students*; blank = no limit) and an optional **per-class override** (Classes form →
  *Max students*; blank = the class type's default). *(enforced 2026-08-20)* The Classes table
  shows `students / max` and the admin calendar shows `enrolled+guests / max`, and the database
  **refuses** anything that would exceed it — a booking when the lesson's expected set (enrolled
  by span + guests) reaches the maximum, an enrolment when the active roster does — for
  **everyone, the admin included; there is no override**. A full class is fixed by raising its
  maximum. The colour is one of
  **12 fixed swatches** (a palette *key*, never a hex value; unset = neutral grey), chosen per
  class because one class can hold children of several levels. Neither is effective-dated:
  they are written beside `set_class_terms`, never inside it.

*(implemented 2026-08-09)* **"Active" means SCHEDULING, and never billing.** A class that
stops running is **retired**, not deleted, and the lessons it already taught still bill
exactly as before — that is the whole point of the distinction, and it used not to hold.
See *Retiring a class* below.

*(implemented)* The admin **Classes** page supports both create and edit: each class row has
an **Edit** action that opens the same form pre-filled, so day, time, coach, location, and
rate can be changed in-panel (no dashboard SQL). The **day of week is a required, explicit
choice** — the form no longer defaults it, so a class cannot be created on the wrong weekday
by leaving the picker untouched. (A class is a *recurring weekly* definition keyed by
`day_of_week`; there is no single class date — dated `lesson_sessions` are created lazily
when attendance is marked, per §7.5.)

#### Retiring a class *(implemented 2026-08-09)*

A class that has stopped running is **retired** from the admin Classes page. Retiring it
takes it off the schedule — it disappears from the coach's app, and
no new lessons can be marked on it — while **everything it already taught still bills**.
Retired classes are hidden behind a **Show retired classes** tick-box, carry a *Retired*
badge with the date, and can be **restored** at any time.

**SwimChapter refuses to retire a class when something is still expected of it**, and always
says what. There is no override on any of the three:

| Refusal | Why | What to do |
|---|---|---|
| Children are still on the roster — no leave date, a leave date after today, or still marked active | Their leave date decides what they are billed, so it is never implied | Remove each from the class first |
| A guest is booked into a lesson that has not happened | They are expected there and nowhere else | Cancel the booking, or teach and mark it |
| Lessons are still waiting to be marked | An unmarked lesson blocks the whole month from billing, and a retired class is invisible to the coach who would mark it | Mark them, then retire |

**A child who has already left does not hold a class open** *(2026-12-11, `20261211000100`)*. A
child removed **today** counts as having left, so a class can be retired the same day its last child
is removed — provided every lesson up to today is marked. If the class runs today, today's lesson
must be marked, or cancelled if it won't run, before it can retire; a departed child's unmarked
lesson is refused by the third row above, by name and date. *(Until then a child who left counted
as "on the roster" until their last month was billed, which held an emptied class among the active
ones for up to seven weeks.)* Correcting a mark on a retired class takes **Restore** first.

An **empty** class — nobody enrolled, nothing booked, nothing recorded — retires without
argument. That is the deliberate answer, not an oversight: it is precisely the class an
admin wants to tidy away, and there is nothing left to strand.

**Restoring is never refused.** A retired class that is holding up a billing month has to be
reachable, so restore has no conditions attached — it is the way out. A class restored after
sitting idle across a lesson date will then ask for that lesson to be marked; a lesson that
did not run is recorded as *cancelled*, never skipped (§7.6). If its coach has been disabled, the class still comes back and the page says to
change the coach *(2026-12-25)*.

**Nothing new can be put INTO a retired class** *(implemented 2026-08-10)*. A trial booking,
a make-up booking and an admin-scheduled extra lesson are all refused with *"<class> is no
longer running"*. Each of the three would otherwise create a lesson that only a retired class
knows about: nobody can mark it, because a retired class appears on no coach screen, and an
unmarked lesson blocks the whole business from billing with no override (§7.7). Restore the
class first if the lesson is real.

Retiring is also **only ever done through this screen**. The three refusals above are
enforced by the database rather than by the page, so there is no second route that skips
them, and a retired class always records the date it was retired — which is what lets billing
tell "this class was running on the 13th" from "this class had already stopped".

#### Changing the price or coach asks *when* it takes effect *(implemented)*

A class's **schedule** (title, day, time, location) is a plain fact that can simply be
corrected — **except the weekday, which locks once the class has any lesson recorded**
(cancelled ones included) *(implemented 2026-12-12, `20261212000200`)*: expected lessons are
projected from the class's current weekday across the whole open window, so moving it would make
every new-day date "expected and unmarked" and block the month. The admin edit form greys the
Day field and says so ("Fixed — this class already has lessons on Saturday. For a new day, create
a new class.") *(implemented 2026-12-12)*; the database still refuses any other route with
"create a new class for the new day instead". The time stays editable, since billing never reads
it. Before the first lesson the weekday can still be fixed. Its **money** — the price a parent pays and which coach is paid for it — is
**effective-dated**, because both are applied to lessons that have already happened.

*(changed 2026-12-23, v1.2.16)* So **Edit Class** keeps price and coach apart from the other fields, and apart from each other. Each shows its
value today with its own **Change** button. Change asks for the new value and a **Starting from** date, today or earlier, says what the class had on that
day, and saves on its own. **Save Changes** saves only the other fields, and waits until an open price or coach change is saved or cancelled.

The new value covers lessons from that date until the next change already on record, and the form names that end date. Lessons before it stay as they were.

| | Who | Refused when | Never blocked by |
|---|---|---|---|
| **Price** | Pricing: Edit | the date is in or before the last month closed for invoices, or a lesson from that date is already invoiced at the old price | coach pay |
| **Coach** | Operations: Edit | the date is in or before the last month with coach pay marked paid, or the new coach shadows the class in that period | invoices |
| **Length** *(2026-12-25)* | Operations: Edit | the date is in or before the last month with coach pay marked paid | invoices |

A new **start time** keeps the length and moves the lessons recorded from today on. A class must end after it starts, and before midnight. **Pay for lessons cancelled by rain**
(Settings → Coach pay) asks for a start date in the same way, so past lessons keep the setting of their own day *(2026-12-25)*.

A refusal about settled money names the first date that would work. A price must be more than S$0. If someone else changed the value, or the day it ends, since the form was opened, the save is
refused and nothing changes. Changing the coach clears any **unpaid** payout of the old and new coach for the months it covers, so pay for those months has to be
calculated again, and the form says so. A past value can still be corrected by choosing the day it was first wrong. Money already settled is put right with a credit note or a payout
adjustment. This replaced one form that asked *A change from today* or *Fixing a mistake*, where a paid coach could stop a price change.

#### Seeing who is in a class — and the count reads `2+1` *(implemented 2026-07-26)*

Each class row has a **See students** action opening a panel that lists the children
**currently enrolled** in that class — name, swimming level, and the date they joined —
and, in a **separate** list below it, children with a **trial booked for today or later**. The panel loads the complete roster across batches and offers Retry if a batch fails. Package details require Packages access.
The Students column reads **`2+1`**: two enrolled, one trial. The panel never **adds** a
child. *(implemented 2026-12-11)* Each **enrolled** child can be edited where the admin
already is — they came to the class, not to the child:
- **Level** is an inline picker in the row (the same write as the Students table), because
  placing a class on the ladder after an assessment is one choice per child.
- A **"…" menu** holds the rest, each named in full: **Rename…** (`rename_student`, as on the
  Students page — issued invoices keep their name), **Change start date…** (§7.17's
  `set_enrolment_start`), and, last and in red, **Remove from this class…** — the Students
  page's close-the-enrolment action (§7.4), confirmed in a dialog that says whether the child
  keeps other classes or returns to Unassigned.

Trial rows carry no control.

**The count is deliberately not `3`, and the two lists are deliberately not merged.** A
trial is a booking, not an enrolment (§7.17), and an admin who reads a guest as a class
member is one action away from assigning them — which creates an active enrolment, makes
the child expected at **every** lesson, and silently stops that class's month being
invoiced the first time one of those lessons goes unmarked. §7.17 already forbids
listing trials among the enrolled on the coach's roster for the same reason; this applies
the rule to the number as well as the list. The panel states the consequence in words and
carries no *Assign* control at all.

"Trial" here means a booking that is **not cancelled and dated today or later** — the same
definition the coach's roster and Unassigned Children use. A trial drops out of the count
the day after its lesson; chasing an unmarked past trial is the Trials page's job.

### 7.4 Student Management

*(Implemented 2026-12-20)* Students opens with Age, Gender and DOB alongside the ten existing columns for admins with package access. Age comes from the date of birth using the Singapore calendar. Unknown values show a dash. **Columns** opens a floating checklist. **Done** saves choices for this admin and business across devices. **Reset to default** restores the initial selection when saved. Postal code is optional and groups additional distinct codes under **+N more**. The student name and Actions stay pinned during horizontal scrolling. Desktop admins can collapse the sidebar to icons.

#### Payment tag *(implemented 2026-12-22)*

Each child has a **payment tag**, **Monthly** or **Package**: a label for how the family usually pays. It never changes how a lesson is
marked, drawn or billed.

- A child starts as Monthly, also after moving to another school and on coming back.
- When a family's **first** package at the school becomes active, the tag becomes Package by itself. A one-child package changes that child.
  A shared one changes the children it covers. Later purchases and cancelling change nothing. If the tag can't be saved, the sale still goes through.
- A role with Billing edit changes it on **Billing → Overview** or in the student's details. Billing view or Packages view can see it. Change
  history records each change and shows it only to those roles.
- If that access is removed while Students stays open, the tag reads "Unavailable", never Monthly.
- **Doesn't match** on Overview lists a child whose tag and packages disagree: tagged Package with no package, or tagged Monthly with one. A
  bought package that hasn't started yet is not a mismatch.
- Students has a **Payment tag** column beside Package, with sort, filter and a place in the column picker, for roles with Packages.
- Merging two students keeps the surviving child's tag.
- A tag that fails to save after its row has left the page says so at the bottom right of any admin page, until dismissed *(2026-12-24)*.

Select a name or **Actions** to open one drawer. **Profile** contains identity, level and notes. **Family** shows the linked parent’s phone, email and read-only home address with postal code. Unclaimed children show the provisional contact. **Swimming** holds skill grades, enrolments and class actions. **Account** holds activity status and permitted package details. All business admins with Operations View can view the family's address. Changes require Operations Edit, and package details and referrals require Packages access.

SwimChapter shall allow **parents to create student profiles** and **superadmin to manage assignment** of those students.

- Parent can create and edit student profiles
- Profile includes: full name, age/DOB, gender, optional notes *(swimming ability is **not** parent-entered — see §5.1)*
- *(implemented 2026-07-19)* **Editing became real on this date.** The spec had claimed
  it since the original draft, but nothing in the app could change a student — the child
  detail screen was read-only. A parent can now edit **name, date of birth, gender and
  notes**. What they cannot touch: the **business** (a student moves between businesses
  only via the platform admin's RPC, §4.4), and **assignment** or **activity**, which are
  the business admin's (§7.14).
  Two defects had to be closed before this was safe to ship, both latent only because
  nothing could write to `students`:
  - **A parent could move their own child to another business.** `students_update`'s
    `WITH CHECK` repeats its `USING` clause and never mentions the new `tenant_id`, while
    "this parent owns this student" stays true after the move — so the row could be
    injected onto a stranger's roster, defeating the join code, which is the *only* proof
    a family deals with a business (§5.1). Now pinned in the database.
  - **A rename rewrote invoices that had already been sent**, and credit notes this
    document calls immutable (§7.8), because five screens read the student's name live.
    Names are now snapshotted onto the document — see §7.7.
- Student can be marked active/inactive by the business's admin — see §7.14
- *(implemented; admins only since 2026-12-24)* **Remove from class** and **Set inactive** belong to the **business's tenant admin**
  (an admin with Operations edit). A coach had both until v1.3.0; the user took them away and the database now refuses a coach. These are
  **different questions**: removing returns the child to **Unassigned** while they remain a
  customer; setting inactive says they have left (§7.14). Both **close** the class enrolment
  rather than deleting it, so attendance and billing history survive (§11.5) and any credit
  balance is untouched (§11.8) — and lessons already attended that month are still invoiced.
  Both are audit-logged. Closing the enrolment matters beyond tidiness: an open enrolment for
  a child who no longer attends keeps their class permanently incomplete, which **blocks
  invoice generation** (§7.7), so it is the in-app remedy.
- Newly created profiles default to **Unassigned**
- Superadmin can view all unassigned profiles in the **Unassigned Children** section
- Superadmin can assign or reassign a student to a class
- **A start date on every add-to-class** *(implemented 2026-10-06)*. Adding a child to a class —
  Students → *Add class*, Students → *Add student*, No class yet → *Assign*, Trials → *Convert* —
  offers an optional **Starts on** date, default **today**, for a child who swam before the
  admin got round to it. The child is expected at every lesson of the class from that date.
  The earliest allowed date is the business's **marking floor** (§7.6); never a future date.
  The dialog says what a backdate creates: lessons in an **already-billed** month land on the
  *Unbilled lessons* report for the owner to settle; lessons in an earlier month **not yet
  billed** must be marked before that month can bill — that case asks for a **second press**.
  **Change start date** on the class roster (*Joined <date> · Change*) moves an existing
  enrolment's start: earlier is allowed down to the floor; later is **refused past any marked
  lesson**, and the dialog lists the lessons that stop being expected (a lesson that didn't
  run is still marked *cancelled*, not removed this way). Adding to a class the child is
  already in is refused, never turned into a date change. Every add and change is recorded
  in the change history. One database function (`set_enrolment_start`) owns all of it.
- **A student may attend MORE THAN ONE class a week** *(implemented 2026-08-11)*. The MVP
  rule was one active enrolment per student, enforced by a unique index; a keen swimmer
  taking two sessions a week is an ordinary case it could not represent, and the workaround
  was a second child profile. The rule that replaced it is **one active enrolment per
  student PER CLASS**, plus two schedule guards:
  - **A child cannot hold two enrolments that overlap in time** — same weekday, overlapping
    start/end. Refused by the database, naming the clashing class.
  - **A class cannot be MOVED onto a time that clashes** for a child already enrolled in
    both. Refused by the database, naming the children. A price-only or title-only edit is
    untouched, so a class never becomes uneditable.
  - **Nothing may be enrolled into a RETIRED class.** The guard is written as "refuse entry
    to an inactive class", deliberately, rather than "ignore inactive classes when checking
    overlap" — the latter is escapable via `reactivate_class()`, which takes no refusals
    (§7.3).
  - The escape from either refusal is the same screen that creates the state: **Students →
    the × on a class chip**, which ends one enrolment and leaves the others alone.
- **The admin's Students page owns the many-to-many.** Each child's Class column is one chip
  per active class, each with its own ×; **+ Add class** adds another. The Unassigned
  Children section still handles a child's FIRST assignment. There is deliberately no
  "remove from class" button per child any more — with several classes there is no *the*
  class to remove them from, and the chip is the only control that says which one is going.
  *(2026-12-11)* The Classes page's **See students** panel also offers **Remove** per enrolled
  child — there the class is the one whose panel is open, so it is unambiguous (§ "Seeing who
  is in a class").
- **A child is `Unassigned` only when they are in NO class.** Dropping one of two leaves
  them `Assigned`.
- **The Students list opens on Active, in class order — every time** (user, 2026-10-16). Status pills:
  **All · Active · Inactive · Assigned · Unassigned** (Active = Assigned + Unassigned active children);
  **Package running low** is a toggle that combines with a pill; **No parent account (N)** sits far right and
  appears only while an ACTIVE child has no parent. The default order is each child's earliest class — weekday
  Monday-first, then start time, then name — with children in no class last; the other columns still sort on
  click. Neither choice is remembered: leaving the page and coming back resets both. Search respects the pill
  (an inactive child is found under All or Inactive), and an empty list says which pill hid it. **Set inactive**
  confirms by name, because the child then leaves the Active list. Every admin table sorts weekdays
  Monday-first (§7.380).

### 7.5 Lesson Session Generation

SwimChapter shall generate lesson session records from class schedule.

- Generate dated lesson sessions for each recurring class
- Each session should inherit class date/time/location details
- Each session must support per-student attendance marking
- System should support scheduled generation for current/future periods

> *Note: exact implementation may be hidden from end user.*

#### Sessions are created lazily, and expectation is derived *(implemented)*

There is **no scheduled session generator**, deliberately. A `lesson_sessions` row is
created on demand when a coach saves attendance for a date (times are inherited from the
class by a `BEFORE INSERT` trigger, satisfying "inherit class details"). Sessions are
unique per `(class, date)`, so marking a past lesson late works and never disturbs
another date — **within the marking window, which the database enforces** (§7.6).
Sessions ahead of today exist in exactly one case: an **extra lesson** the business's
admin has scheduled (§7.6).

The requirement that actually mattered — knowing a lesson *should* have happened — is met
by **deriving expected lesson dates from the class's `day_of_week` at read time** rather
than materialising rows ahead of time. This is what makes a forgotten lesson visible:

- The **coach's Today** puts past lessons that are not fully marked above the rest of the day, under a red notice, and each is marked there
  *(rebuilt 2026-12-24; it was the Schedule tab's *Needs marking* list)*. The number on the tab counts these lessons.
  > **A lesson whose only attendee is a GUEST counts on both screens** *(corrected
  > 2026-08-10)*. A trial or make-up guest makes a lesson real even when nobody is enrolled
  > in that class — a class between intakes, or one whose students have all moved on, still
  > has that one lesson to teach and mark. Until this was corrected the class roster asked
  > whether anyone was *enrolled* and so showed no lessons and no Mark button at all, while
  > the coach's landing tab asked who was *expected* and listed the same lesson as needing
  > marks. Two coach screens disagreeing about whether a lesson exists is the confusing
  > half; the expensive half is that the same lesson blocks billing with no override.
  > **That list is FLOOR-scoped, not week-scoped, and the distinction is load-bearing.**
  > It spans the business's `markable_floor` up to today whatever week the selector
  > shows, so a straggler three weeks back stays visible. Week-scoping it would hide a
  > lesson the coach has no reason to go looking for, and unmarked attendance blocks
  > invoice generation outright with no override (§7.7 of this document, HANDOVER §8i).
  > `verify-schedule-week.mjs` is the guard.
- **Every lesson list states which of five states it is in, and what was recorded**
  *(implemented)* — on the coach's lessons and the class
  roster: **Upcoming** (nothing recorded, the class has not ended), **Not marked**
  (nothing recorded, it has), **2 of 4 marked**, **Marked**, and **No students** for an
  empty roster. A breakdown names what was entered — *"2 students · 3 present ·
  1 cancelled (rain)"* — keeping *rain* and *coach* apart, because they read the same to
  a person and bill differently. A fully marked lesson's button becomes a quiet
  **Edit attendance** rather than a solid *Mark Attendance*; only that state quietens it,
  so a lesson still needing marks always keeps asking.
  **"No students" is not the same as "Marked", and the difference is load-bearing:** the
  billing gate counts a lesson nobody was expected at as complete — correctly, there is
  nothing to collect — while showing that as *Marked* would tell the coach a class was
  done when nobody had touched it. The two questions are answered in different layers
  (gotcha §7.68: `attendanceCompleteness.test.ts` in both apps).
- The **admin's invoice-generation dialog** reports, per class, `N of M lessons marked`
  and names any missing dates before invoices are created (see §7.7).
- A lesson that legitimately didn't run is recorded with the existing non-billable
  statuses (*Cancelled — rain/coach*), which clears it from both views.
- The **coach's roster bounds marking to that same window.** Its primary action targets the
  *most recent expected lesson* (today if today is a class day, else the last one that
  passed), floored at `max(the business's marking floor, earliest enrolment)`; earlier
  lessons are
  closed (a correction to an already-invoiced lesson uses a credit note). A class with nothing
  due yet shows a placeholder instead of a markable button — so a coach cannot create/bill a
  session on a non-lesson day by mistake.
- The **parent's Attendance screen uses the same derivation to tell its empty states apart:** a
  child whose first lesson hasn't happened yet reads *"No lessons have taken place yet"*, versus
  *"No lessons marked yet"* when a lesson has fallen due but the coach hasn't recorded it.

A lesson counts as marked only when **every student enrolled on that lesson's own date**
has an attendance record on it — the same rule the invoice engine applies.

> **Enrolment is a date span, not a flag** *(implemented 2026-07-27)*. This rule used to
> ask "who is actively enrolled?" — one set for a whole month — and expect them at every
> lesson in it. A child who joined on the 20th was therefore expected at the lessons on
> the 6th and 13th, had no records there, and **blocked the entire month from being
> billed** (§7.7 has no override). The only way to clear it was to record attendance for
> a child at a lesson they were not enrolled for. The question is now answered per date,
> from the span each enrolment actually covers, in the coach's app, the admin's gap
> report and the billing engine alike.
>
> **A span that has ENDED still owes its lessons a mark** *(implemented 2026-12-12)*. The
> invoice engine used to look for untouched lessons only in classes with someone enrolled
> *today*, so a class whose last child had left — or a retired class — showed it none: an
> untouched lesson inside the departed child's span was skipped, the month sealed over it, and
> it could never be billed. The engine (and its *Bill <month> first* check) now looks over every
> enrolment span, ended ones included, exactly as the Billing months count always did. Such a
> lesson **blocks Generate** like any other, naming the class and date; on a retired class the
> recovery is *Restore → mark → retire*. The admin's Generate pre-check names the same lesson
> before Generate is pressed; a class whose last child left mid-month now appears in it (*N of
> N*), while one whose children all left before the month does not. An ended enrolment must also record **when** it ended — the database refuses one
> marked inactive without an end date (`20261212000400`), because every reader takes a
> missing end date as "still enrolled".

**Upcoming lessons** *(implemented 2026-08-17; make-ups + extra lessons added 2026-08-21;
cancelled lessons added 2026-08-21)*:
the parent's **Lessons** tab opens on **Coming up**, with past lessons one press away, listing the
lessons scheduled for the selected child over roughly the next four weeks. It merges **four
sources**: the weekly projection off each active enrolment's weekday (**derived at read time**
via the same `expectedLessonDates` logic the coach's unmarked-lessons view uses — **no sessions
are pre-generated**); the child's booked **make-ups** (guesting one lesson in another class,
badged *Make-up*); admin-scheduled **extra lessons** in the child's own class (off-schedule
sessions, badged *Extra lesson*); and lessons the admin **cancelled in advance** (§7.6 *Advance-
cancel*), shown **struck through, badged *Cancelled*, with the admin's reason** — shown rather than
hidden, so the parent sees *why* there is no lesson that day. Explicit rows win a same-day
collision with the projection, and a cancellation wins over an extra lesson (an extra later
cancelled reads *Cancelled*, never *Extra lesson*). A projected date that falls on one of the
business's **public holidays** (`tenant_public_holidays`) is removed, so the app never sends a
family to a closed pool — but an explicit make-up/extra/cancelled row is shown regardless (it is
booked evidence, not a guess). The status filter applies only to the history below.

### 7.6 Attendance Management

SwimChapter shall allow coach to record attendance per student per lesson session.

- Coach can mark one attendance status per student per session
- Attendance statuses: Present, Absent, Cancelled due to rain, Cancelled by coach, Trial
- If Trial is selected, coach must specify Paid Trial or Free Trial
- Attendance records must store who marked them and when
- Attendance records must be editable by authorized coach/admin
- If an attendance edit changes a billable status to non-billable on an already-invoiced lesson, SwimChapter shall **automatically generate a credit note**
- An audit log entry must be created for every attendance edit

#### Who may mark a lesson follows the lesson's roster *(implemented 2026-08-11)*

Marking belongs to the lesson's **main** coach — the class's own coach normally, or whoever
the admin recorded as covering it (§7.13).

- A **substitute** sees only the lessons they were rostered onto, in a class they do not
  otherwise see, and marks them — including **both guest types** (trial and make-up), without
  which the guest could not be marked and the billing month could never close (§7.7).
- The **class's own coach keeps the lesson**, marked **Covered** and read-only ("Another coach takes this one"), and it
  **leaves their list of lessons to mark** — a straggler they are not permitted to clear would be a
  nag with no available action.
- A **shadow** sees the class's **whole schedule**, read-only, for as long as they are
  assigned — the opposite of a substitute, who sees only the lesson they were named on. They
  never mark, so the main coach stays unambiguous for marking exactly as they are for pay, and
  a shadowed lesson is never on anybody's list to mark but the marker's.
- **Once a shadow assignment ends, the class disappears from that coach's app** — unless they
  have since become its coach. Their own pay history is unaffected; My pay reads their payout
  records, not the class.
- A substitute gains **nothing else**: they cannot see the class's other lessons.

**My pay** names a correction for an earlier month rather than quietly moving the total.

#### Charging for missed lessons *(implemented 2026-12-25, off by default)*

**Settings → Missed lessons** has one switch and the notice needed, 4 hours to start with. Changing either needs both Billing edit and Packages edit.

| The child was marked absent, and… | Result |
|---|---|
| the school was told in time, or the coach already knew by then | Free |
| their package has an end date | Free, no lesson used |
| their package has no end date | One lesson used |
| their package is used up or expired, and they haven't come to a paid lesson since | Free |
| they pay by lesson | The lesson is billed |
| it was a trial, or no parent is linked | Free |

- **A package pays for the family's lessons in date order**, whatever order they are marked in. This holds in a business that charges for missed lessons, or once did. Every save works it out again for months that aren't closed, unless the family already has its invoice for that month. Lessons on an invoice or covered by *Paid outside* never change. Extending a package changes nothing for lessons already marked. A lesson freed by a corrected mark pays for the next lesson in order. One given back by an undo, a message in time or a voided day pays only for lessons marked after that. A message that came too late is kept and changes nothing.
- A miss that was free because no parent was linked, it was a trial or notice came in time stays free, even if the mark is changed and changed back. If the child is
  marked absent when the lesson starts, changing the lesson time later never moves the deadline.
- The shortest notice in force between the change and the lesson applies, and charging must be on from the deadline until the lesson starts.
- The lesson page shows the result and why. An admin can record a message with the time it arrived, or undo a charge with a reason only staff see. Undo needs Billing edit for a billed
  lesson and Packages edit for a package lesson.
- If the parent app can't read the school's rule, the page still opens. It says the rule could not be loaded and never calls a miss free.
- The parent app says what each lesson costs to miss before the parent decides, and warns when it is late or when a message is taken back.
- After 2 misses in a row without notice, Home and Students name the child. Nothing else changes for the family.

#### A parent says "Can't make it" *(implemented 2026-12-24)*

- **The parent** ticks the lessons a child will miss, reads the days back and confirms. The message reaches the school at once. They can take it back
  until the lesson starts or that child is marked, whichever comes first. Each message is for one child, class and date.
- **Everyone sees the same words, "Absent, parent informed"**: the parent app, the coach's lesson, and the admin's lesson page, calendar list and
  lesson details.
- **It is not a mark.** On the marking screen Absent is filled in for that child, and nothing is stored until someone presses Save. A saved mark is never
  replaced. Billing never reads a message, so it changes no charge today: an absence is still free (§7.7).
- **An admin with Operations edit can record a message that came another way** (*Parent informed*) or undo one, until that child is marked. A coach
  can only read them (user, 2026-12-23). Nothing is deleted: who recorded it and who took it back are kept.
- **Messages are checked again on Save**, by the coach app *(user, 2026-12-24)* and the admin's lesson page. If one arrived or was taken back since
  the lesson was opened, nothing is saved and the screen says for whom and what changed. A mark the coach tapped for that one child is kept; a mark
  made by *All present* changes. If the messages can't be checked, the coach app says so, and a second press saves.
- **The database checks once more as it saves** *(2026-12-25)*. If a message arrived or was taken back, or someone else changed a mark, after the screen loaded, nothing is
  saved and the screen names the child. The coach checks the marks and saves again. Every other child keeps the mark the screen showed: a lesson chosen as
  rained out stays rained out for them.

#### The marking window is a rule, not a convention *(implemented 2026-07-27)*

Attendance may be recorded only for a lesson that **falls on the class's own weekday**
and lies **between the business's marking floor and today**. Both bounds are enforced by
the **database**, for every caller, not by the screen:

- **The weekday bound** stops a lesson being invented on a day the class does not run.
  Such a lesson is billed like any other and is invisible to every gap report, because
  those derive expected dates from the class's weekday — so it would never be questioned.
- **The floor** is the point past which a late record cannot be paid for: those lessons
  sit behind an invoice already sent, and a record added there is **never added to that
  invoice** (§7.7 seals a finished month). The correct instrument for changing an
  invoiced lesson is a credit note (§7.8), which is what the coach is told.
- **The ceiling** stops a lesson being recorded before it has happened.

A refused save shows the database's own words on **both** surfaces — the date, and why
(*"That lesson (06 Sept 2026) is closed. Attendance can be marked back to …"*). The coach
app showed only *"Please try again"* until 2026-10-09, which no retry could satisfy.

##### The floor follows what a business has BILLED, not the calendar *(implemented 2026-08-07)*

The floor is **the 1st of last month, or the month after the business's most recently
billed month — whichever is earlier**. A business that has never billed can mark back to
the day it joined SwimChapter. It is therefore **per business**: one school sealing July
does not close July for anyone else.

Until 2026-08-06 the floor was the calendar alone, and that had a consequence with **no
remedy**. The engine will bill **any** completed month, but the window only reached back
one. Billing **August on 5 October** with a single unmarked lesson made the gate name a
lesson that **nobody could record any more** — not the coach, not the admin — and there
is deliberately no override (§7.7). The month could then never be billed at all. While
the window was merely a UI convention this was recoverable, because the coach could still
reach the date; enforcing it in the database removed that escape.

Tying the floor to billing removes the trap without loosening anything that mattered: a
month a business has already billed stays closed, because that is what the floor was ever
for. **The floor can only ever be EARLIER than the old calendar rule, never later**, so
no date that was markable before this change became unmarkable after it.

The same floor governs the three things an admin *arranges* rather than observes —
scheduling an extra lesson, booking a make-up, and **booking a trial, which had no floor
at all before this** and would accept a booking into an already-billed month that could
then be neither marked nor billed.

A **correction to an existing record is always permitted**, whatever its date — that is
the credit-note flow and it must keep working on old lessons. Only a *new* record is
bounded.

The coach sees the reason in plain English instead of a roster they cannot save, and the
screen for a past lesson shows **the students enrolled on that date**, not today's class
list — otherwise a child who joined last week would appear on a lesson from before they
existed here, and the save (which requires a status for everyone on screen) would force
the coach to record attendance for a child who was not there.

*(implemented 2026-10-06, Wave 8)* **The reverse holds too: a child REMOVED from the class still appears, by name,
on the lessons from before their removal**, and the coach can mark them. A coach may read the name of any child
they taught — any enrolment, active or closed, in a class they own or are rostered on. Before this, the coach saw
the closed enrolment but not the child, and the marking screen for such a lesson never finished loading (while
billing still expected it marked). Reading is all it grants: changing a child's active status stays limited to
children enrolled now (ARCHITECTURE §6ag).

#### Extra lessons: the admin arranges, the coach records *(implemented 2026-07-27)*

Because the weekday rule is absolute, a genuine makeup lesson or public-holiday shift
needs an explicit path: the **business's admin** schedules an extra lesson on any date
(including a future one, like a trial booking), with a **required reason**. It then
appears on the coach's class and in their unmarked-lesson list, and they record it
exactly as they would any other lesson.

**The coach cannot schedule one.** ~~And the admin still cannot record attendance~~ —
*(superseded 2026-08-19)* the admin **can** now record and correct attendance, on the
**lesson page** (§7.22): the same save as the coach app, under the same database guards.
The arrangement/observation split still holds for *scheduling* — only the admin arranges
an extra lesson, and either the coach or the admin records it.

#### Advance-cancel a lesson: the admin calls off a FUTURE lesson *(implemented 2026-08-21)*

The mirror image of an extra lesson. The **business's admin** cancels a whole lesson (class +
date) that has **not happened yet** — rain forecast, coach away — with a **required reason**,
from the **lesson page** (Calendar → lesson → *Cancel this lesson*) or the **Classes page**
(*Cancel a lesson*: class + date + reason). A single child not coming is an **absence**, not
this. The cancellation is recorded **on the session** (`lesson_sessions.cancelled_at`, with
`status = 'cancelled'` kept coherent by a CHECK), never as per-child marks — so a child who
enrols between the cancel and the billing run is not expected at it either.

What a cancelled lesson means, everywhere at once (one rule, five readers — §7.203):
- **Parent** — Upcoming shows it struck *Cancelled* with the reason (§7.5).
- **Coach** — the lesson is marked *Cancelled*; it leaves the lessons to mark and
  the class roster's backlog; opening it (from Today, Week or the roster's
  Past Sessions) shows *This lesson was cancelled*, naming the class and the admin's reason, with
  **Back to class** and nothing to mark. *(implemented 2026-09-24 — until then that screen never
  rendered: the tap spun forever, BACKLOG.)*
  **The refusal is the database's** (`guard_attendance_date()`, §7.204), not the screen's: a
  stale screen, a deep link or a raw request cannot record attendance on it.
- **Billing** — the engine neither expects nor bills it (it satisfies the completeness gate the way
  a holiday mark does), and the Lessons badge / retire check agree. A live guest on that date would
  still block the month, loudly — which is why a cancel **refuses** while any trial/make-up booking
  sits on the date (it names them), and booking a guest or scheduling an extra lesson onto a
  cancelled date is refused in turn.
- **Admin calendar** — faded with a *Cancelled* chip, like a holiday void; guests cannot be booked
  into it.

**Refusals, all the RPC's own and rendered verbatim:** today or a past date (*"if it did not run,
record it as cancelled (rain / coach) on its attendance screen"* — the coach's existing
`cancelled_rain`/`cancelled_coach` mark is that path, unchanged; **this advance-only scope is a settled
decision, not a gap** — a second admin route to cancel *today's* lesson was refused 2026-08-22,
`BACKLOG.md` → *Deliberately not doing*); a session that already has
attendance rows (a marked lesson ran); a date holding live guests; a retired class. Cancelling twice
is a no-op. **Restore** (lesson page) reverses it, but never into a month already sealed in
`billing_periods` (a restored-into-billed lesson could never be invoiced — it stays cancelled), never
below the marking floor, and never for a retired class. A holiday void leaves a cancelled lesson
alone, and un-voiding a day never deletes one. Both actions are audited (`lesson_cancelled`,
`lesson_restored`).

**A cancel extends a covering prepaid package** *(implemented 2026-08-21)*, exactly as a public
holiday does: each active package that would have funded a cancelled lesson (resolved by the same
category + nominal-window coverage) has its validity extended by the tenant's
`holiday_extension_days`, and **restoring** the lesson retracts it. Deduplicated per (package,
date) — two children sharing one package, one cancelled date, extends it once — and it never
cascades past the package's nominal window. The extension is **snapshotted at cancel time**: a
family that enrols *after* a lesson was cancelled is not retro-extended (they never paid for that
week). Shown behind the ⓘ on the admin Packages row and the parent Billing card as *+N days · cancelled lessons*
alongside the holiday line. The admin may not cancel **today's** lesson (refused 2026-08-22,
`BACKLOG.md` → *Deliberately not doing*): the coach's rain/coach mark is today's path.

#### The admin marks attendance on the lesson page *(implemented 2026-08-19)*

**Admin panel → Lessons** (**Whole week** lists every coach's lessons in one table, and a
**Need marking** mode that lists every lesson from the business's marking floor to today
that is not fully marked — floor-scoped, never week-scoped; *(2026-08-20)* the **Lessons to mark
tab and the Schedule section carry a badge** of that same count — red since 2026-10-13, because unmarked past lessons block billing — so
the backlog is visible from any page) and
**Calendar → double-click**
both open **`/lessons/[classId]/[date]`**, one lesson addressed by class and date (never a
session id — the row may not exist yet). There the admin:

- **Sees when each child was first marked and who saved the mark last** *(2027-01-01)*, behind the info button beside the name. Correcting a mark replaces the name but keeps the first time,
  because no correction time is stored, so the two are worded separately.
- **Marks attendance** per expected student (enrolled by span + trial/make-up guests, the
  billing gate's own set) with *Present / Absent / Cancelled (rain|coach) / Trial (paid|free —
  trial guests only) / Public holiday* and **Set all**. Search by student, guest type or saved mark and combine Student
  and Status filters. Sorting and filtering use saved marks. Set all applies across pages
  and is disabled while filtering. Saving includes edits on other pages and hidden rows.
  Undo restores one saved mark, including an unmarked row. Save or undo edits before changing guest bookings or substitutes. Saving is the coach app's exact path —
  create the `lesson_sessions` row if missing, **one upsert of only the rows that changed**,
  an `audit_log` row (`attendance_saved`, actor the admin), then the bounded credit-note
  email when a billed status was left. **Every database guard applies unchanged and there is
  no override**: the marking window (a date below the floor shows *"That lesson is closed"*;
  rows that already have a mark stay editable as corrections, new rows do not), the weekday
  rule (an off-weekday date with no session is *"not a lesson"* — no Save is offered), the
  credit-note lock (re-marking a row whose credit is already applied is refused with the
  CN001 message — *none of your changes were saved*), and the holiday admin-only seam.
- **Voids one lesson for a public holiday** — the per-lesson complement of Holidays → *Void
  lessons* (§7.16), for the day when most-but-not-all classes are cancelled. Setting any row
  to *Public holiday* asks for confirmation naming how many students and the package
  extension days; the coach app's own save **leaves a holiday row untouched** (it never sends
  one), so a coach cannot silently re-bill a voided lesson.
- **Assigns or removes the substitute coach** for the lesson (`assign_session_coach`; the
  Lesson Coaches rules) and sees the class's shadows read-only. *(enforced 2026-08-21)* A
  substitute must be a **different** coach: assigning the coach the class rate already pays on
  that date records no cover, so it is **refused by the database** and hidden from the picker;
  to go back to the class's own coach, use **Remove substitute** (§7.13). Once a substitute is chosen, the page says the
  class's regular coach is not paid for this lesson *(implemented 2026-12-18)*.
- **Books a make-up or a trial into this lesson** (host class and date fixed; a make-up asks
  which class it replaces when the child has more than one). The picker lists eligible home
  classes alphabetically, adding weekday and start time for repeated titles. If labels still
  match, booking pauses until the titles are distinct. A child with multiple classes still
  requires an explicit choice when only one class matches the host category. *(enforced 2026-08-20)* A full
  lesson (`x/max`) is **refused by the database** — an inline notice says so and points at
  raising the class's maximum; there is no "Book anyway". Capacity is a hard limit for everyone,
  the admin included (§7.3).
- **Does not** write shadow absences — that stays the coach's "coaches present" checklist; a
  missing row means *present and paid*, the recoverable direction.
- *(enforced 2026-09-24)* **Shows an error, never a guess, when a read fails.** If any of the
  page's reads fails — the lesson's attendance, its substitute, the eligible children, the
  business's holiday setting — the page shows the error instead of the lesson. Before this a
  failed attendance read rendered every child **Not marked**, and re-marking and saving would
  have overwritten the real statuses (a billed *present* changed that way issues a credit note).
  A signed-out admin sees *"Your sign-in has expired…"* rather than a Save that silently does
  nothing.
- *(implemented 2026-10-05)* **Steps to the next lesson without going back to the Calendar.**
  A strip under the title reads *Lesson 2 of 4* with **Prev lesson / Next lesson**: the same
  coach's lessons **on the same date**, in start-time order. "Coach" means **who is teaching
  that lesson**, so a lesson a substitute covers sits in the substitute's sequence, and
  assigning or removing a substitute on the page regroups the strip to match. The strip includes every lesson
  the Calendar's day view shows (cancelled, holiday and no-student lessons included).
  **Prev coach / Next coach** (*Kah Hang (2 of 3)*) step through the coaches teaching that
  date, A→Z, and land on that coach's **earliest** lesson. Every button is disabled at its end
  — no rolling to another day, no wrap-around. With **unsaved marks**, any step asks *"Leave
  without saving?"* (Stay / Leave anyway); during a save, cancel, substitute change or booking
  the buttons are disabled, so a refusal is never hidden by navigating away. The strip is hidden
  on a *not a lesson* date, and reads *Lesson navigation unavailable* if the day's lessons cannot
  be loaded.

#### Marking a whole lesson *(implemented; rebuilt 2026-12-24)*

A lesson on the coach's **Today** has one-press buttons above the children: **All present**, **All absent** and **Rained out**, with the rest behind *More*.
The Save button names what it will save ("Save: 2 present, 1 free trial") and stays off until every child has a mark.

- The buttons ask first when they would change a mark already made. They leave a **public-holiday void exactly as it is** (admin-owned).
- **All present never decides a trial.** The coach still answers free or paid for that child.
- **Rained out offers "Same for my later lessons today"**, off by default. Each later lesson is saved on its own, a lesson someone has already started
  marking is skipped, and any that could not be saved is named. One with a shadowing coach is left to the coach, because that coach may be paid for
  not coming.

The admin's lesson page has **Set all** instead. Neither changes billing or storage: they fill in the same per-child marks and use the same save. It matters because an
abandoned cancellation is indistinguishable from a forgotten lesson (§7.5), which is what silently underbills.

### 7.7 Invoice Generation

SwimChapter shall generate invoices monthly, with two trigger modes sharing one billing engine.

- Invoice generation runs after the billing month has ended — automatically from a **configurable day of the following month** (default the **7th**), or manually on demand (§5.5)
- Invoice must cover the previous calendar month only
- Invoice amount must be calculated from attendance records
- Each lesson is charged at the class price **in force on the day that lesson happened** *(implemented — see below)*
- Only billable attendance items must be included (Present, Paid Trial)
- One invoice per parent per month with line items per lesson
- Invoice status shall include at minimum: Outstanding, Paid
- Outstanding credit note balance must be deducted from the gross invoice total to determine the net payable amount
- An invoice fully covered by credit is created directly as **Paid**

> *For internal implementation, additional statuses such as Draft or Issued may be used if helpful.*

#### A billing month must have ENDED before it can be billed *(implemented 2026-07-19)*

Invoices cover one **complete** calendar month (§5.5), and generation now **refuses** any month
that has not finished. On 19 July the latest billable month is June; July becomes billable at
00:00 on 1 August, Singapore time.

Until this was fixed nothing enforced it. The engine checked only that the month was well-formed,
and the admin's month picker **defaulted to the current month** with no upper bound — so billing
the month you are standing in was the obvious action rather than an unlikely mistake.

What made it serious is that it looked like it worked. The attendance-gap check ignores lessons
that have not happened yet (rightly — a future lesson is not a missing one), so a mid-month run
judged the month **complete**, billed the lessons so far, and **sealed** it. Every remaining
lesson of that month was then unbillable for good: a sealed month is never reprocessed, and a
parent who already has an invoice is skipped even if it were reopened. A quiet, permanent
underbill produced by an ordinary-looking action.

There is **no override**, for the same reason as the attendance block: no legitimate case is
served by billing an unfinished month, so an override could only ever cause the loss above. The
picker is capped as well, but the refusal is enforced in the billing engine — a limit that only
the admin screen applies is not a limit.

#### Months must be billed IN ORDER *(implemented 2026-08-18)*

Generation **refuses** to bill a month for a business while an **earlier** month still has
unbilled lessons, naming the earliest one ("bill 2026-07 first"). Sealing a later month pushes
the marking floor past the skipped one and permanently strands its unmarked lessons — the same
override-less underbill as above, arrived at from a different direction. The guard prevents it at
the source rather than lowering the floor (which would re-expose already-sealed months to
editing). Like the two guards above it takes **no `force` bypass**. A month with **nothing left
to bill** — empty, or fully marked absent — does not block, so a quiet month never deadlocks the
next one. *(implemented 2026-12-14)* A lesson the admin **cancelled in advance** counts as done, exactly as it
does for the month's own completeness block, so it never makes an earlier month look unfinished.

*(implemented 2026-12-28)* If SwimChapter cannot read the business’s billing settings or verify earlier months,
it stops billing that business and asks the admin to retry. Treating a failed check as an empty month
could leave earlier lessons behind when a later month closes.

#### A lesson is priced by its own date *(implemented — corrected 2026-07-19)*

Each invoice line is charged at the class price **in force on that lesson's date**, not the
class's price at the moment invoices are generated (§7.3).

Until this was fixed the engine read the class's *current* price at generation time, so
editing a price on the 3rd of a month silently repriced **every unbilled lesson of the
previous month**. The exposure ran from the lesson until the invoice run — up to five weeks
at the default run day of the 7th. It was invisible: the invoice looked internally
consistent, and once created it can never be corrected except by credit note (§11.6).

If no price is on record for a lesson's date, generation **fails and bills nothing** rather
than charging zero. A $0 line would be a silent underbill on a document that freezes when
created, and the lesson could never be billed again.

#### A class still priced S$0 stops the month *(implemented 2026-12-23)*

If a run would bill a lesson at a class price of S$0, it makes **no invoices** and closes nothing. There is **no override**. Generate lists each class with its day,
time, coach, number of lessons and first lesson. Someone with Edit on both Billing and Pricing can type the price there. It starts from that first lesson, and
they press Generate again. Anyone else is told who to ask. *(implemented 2026-12-24)* A price that can't be used, such as 30.555, says what to
type, here and on the class form. The message also names children with no parent account, whose lessons the counts leave out. A free trial, a trial at its own rate, a lesson paid by a package and a family already
invoiced for the month don't stop it. If an automatic run stops for this, nobody is emailed (`BACKLOG.md`).

#### A class price saved while invoices are being made *(implemented 2026-12-24)*

An invoice is never written at a price that has just changed. If a price is saved after a run has worked out a family's lessons, that family is left out and the
result says a class price changed. The month stays open, and pressing Generate again bills them at the new price. If the invoice is written first, the price
change is refused, because the lesson is already on an invoice. An attendance mark changed during a run works the same way: that family is left out, and the next run bills the new
mark *(2026-12-25)*. So does a lesson marked, restored or deleted during a run *(2027-01-01)*. A month also stays open while a family with a lesson to pay for has no invoice, or a day restored
during the run isn't marked yet. A lesson marked after its family's invoice was made isn't on that invoice. It shows under *Recorded after billing*, and the month can still close.

An invoiced package lesson changed to Absent gives its package lesson back. Changed back to Present, it takes it again *(2027-01-01)*. If that package can't pay any more, the change is
refused with the reason and nothing is saved. A lesson that was voided as a holiday can still be marked by hand.

#### A missed lesson and a referral discount on an invoice *(implemented 2026-12-25, off by default)*

- A charged miss is a line at the lesson price, marked "Missed without notice" on the invoice and in its email. Undoing the charge after invoicing gives one credit note.
- A miss charged in an earlier month blocks the next month until that month is billed. A miss charged after its month closed is never billed automatically.
- A referral discount comes off attended lessons only, before any credit. If it is more than the lessons cost, the invoice is S$0 and the rest is lost. Each lesson keeps its share, so a credit note gives back what the family paid.

#### A lesson paid outside, a cancelled booking and an invoiced trial *(implemented 2026-12-25)*

- A lesson settled with *Paid outside* or *Write off* is never put on an invoice, even when a parent joins later. The two buttons are offered only once every class is marked.
- A trial or make-up can't be cancelled once the child is marked for it: change the mark first. A new mark for a child whose booking was cancelled is refused.
- Once a lesson is on an invoice, Present can't become a paid trial, or the other way round. Mark the child Absent to credit the lesson in full, and collect the trial price separately.

#### An invoice keeps the name it was issued with *(implemented 2026-07-19)*

Each invoice line records the student's name **as invoiced**, and each credit note
records the name **as credited**, taken from the invoice line it reverses. Neither is
looked up live when the document is displayed.

Until this was fixed, five screens joined the student's current name onto these
documents, so correcting a child's name — supplying their full legal name, say — silently
rewrote invoices a parent had already been sent, and credit notes §7.8 calls immutable
permanent records. It was invisible: nothing failed, the document simply said something
different than when it was issued.

This is the same rule the class price and the paid coach already follow (§7.3): **a fact
about a past lesson is never a live lookup.** The invoice line already snapshotted the
class title for exactly this reason; the student's name had been missed.

Rows created before this are NULL rather than back-filled — inventing a historical name
from today's value would be a guess presented as a record, which is the failure being
fixed. Those fall back to the live name, which is no worse than the previous behaviour.

#### Attendance-gap check before generating *(implemented)*

Because billing is derived from attendance, a lesson nobody marked has no record and is
therefore **unbillable and invisible**. Before invoices are generated, SwimChapter compares
each class's weekly schedule against what is actually marked for the billing month and
reports any gaps — per class, `N of M lessons marked`, naming the missing dates (see
§7.5). Future-dated lessons in the current month are not counted as gaps.

*(implemented — updated)* The check **blocks rather than warns**, in **every** mode. If any
lesson in the billing month has unmarked attendance, **no invoices are generated at all**
and the admin is shown which lessons to fix. There is **no override**.

*(implemented — corrected 2026-08-10)* **A booked guest counts even when nobody is enrolled
in that class.** The engine used to decide whether a class had any bearing on the month by
looking only at its enrolments and its recorded lessons, so a class with no active
enrolments but an unmarked trial or make-up booking was skipped entirely — the guest was
neither billed nor treated as a gap. On its own that only left the month open; alongside any
other class that billed, the month was **sealed** over the guest and their lesson could never
be invoiced afterwards. It is now the same rule everywhere: a lesson someone was expected at
must be marked before the month can be billed, and *expected* includes a guest.

*(implemented — corrected 2026-08-13)* **The admin's pre-flight now sees the same two things
the engine does: a lesson held OFF the weekly pattern, and a RETIRED class.** Both were
divergences in the same direction — the dialog reported a month complete that the engine then
refused to bill, which over-reports readiness but can never under-bill. An **extra lesson**
(§7.5) sits off the class's weekday deliberately, so it appears in no weekly series and was
invisible to the dialog while blocking the engine; the dialog is also where the missing dates
are *named*, so the admin was refused with no list to act on. A **retired class** was worse:
the dialog filtered it out entirely, so an unmarked lesson in one blocked generation while
being visible on no screen an admin could reach. A retired class is now checked, but its
weekly expectation stops at the day it was deactivated — lessons that genuinely ran are still
reported, lessons that were never going to happen are not demanded. The counts (`N of M`)
are taken over dates a mark was actually owed on, so a lesson from before the only child
enrolled does not inflate both halves of the ratio.

*(implemented — corrected 2026-07-18)* The **billing engine derives the expected lesson
dates itself**, rather than inspecting only the lesson records that happen to exist. Until
this was fixed the engine checked existing `lesson_sessions` rows only — and because those
rows are created *lazily* when attendance is marked (§7.5), a lesson **nobody had touched
had no row and was therefore invisible to it**. A month with four lessons of which three
were marked reported itself complete, billed three, and **sealed the month**, after which
the fourth could never be billed. The gap was caught only by the admin panel's own
pre-flight check, so the blocking rule described above was in practice enforced by the
*client*, not the server. Both now compute the rule from one shared definition.

This reverses the earlier "warns, with a *Generate anyway* button" behaviour. The original
justification — that a class which genuinely did not run is a valid reason to proceed — is
already served *inside* the completeness rule: such a lesson is recorded with the existing
non-billable statuses (*Cancelled — rain/coach*), which satisfies the check. So the bypass
was not covering a legitimate case; it was letting an unmarked lesson through unrecorded,
and once the parent has an invoice that lesson can never be added to it (§11.6 — the
original invoice is never modified). Billing around a gap therefore converts a fixable
problem into a permanent underbill.

All-or-nothing, not per-class, for the same reason: invoicing the complete classes would
give those parents an invoice and strand the rest behind the same guard.

The **escape hatch for an unfixable class** is to remove the student from it (§7.4): a child
who has stopped attending but whose enrolment is still open would otherwise keep their class
permanently incomplete and block billing indefinitely. Their already-attended lessons are
still billed — billing follows the **attendance records that exist**, not current enrolment.

When an **automatic** run is blocked it emails the coach and superadmin naming the lessons,
throttled to one alert per distinct set of outstanding lessons so a daily job does not send a
daily reminder.

#### Automatic vs Manual Generation *(implemented)*

Both modes run the **same** `generate-invoices` function, so billing math is identical either way:

The **completeness gate applies to both** — neither mode can bill around an unmarked
lesson, and there is no override (see the blocking rule above). What differs is only
*when* each fires and what it consults:

- **Automatic** — a daily scheduled run (cron) that generates invoices for the previous month from the business's **run day** onward (`tenants.invoice_run_day`, default the **7th**). It respects the business's **Automatic generation** switch (`tenants.auto_invoice_enabled`), skips a business whose settings cannot be read rather than assume a default *(implemented 2026-09-24)*, and **defers** any parent whose child sits in a class with incomplete attendance rather than writing a partial invoice a later retry could never top up.
- **Manual (on-demand)** — a superadmin action in the web admin panel that generates invoices for a chosen billing month immediately. It **ignores the automatic switch and the run day** — an explicit instruction must not be held back by a schedule — but is **subject to the same completeness gate**.

*(implemented 2026-11-12, `docs/plans/archive/OVERDUE_INVOICES_PLAN.md`)* **Every invoice has a due date, and
an unpaid one past it is Overdue.** The due date is the invoice's **Singapore generated date + the
business's Days to pay** (`tenants.invoice_payment_days`, default **14**, 1–90, set on Settings →
Invoices and PayNow). It is **stored when the invoice is created** and never re-derived, so
changing Days to pay affects new invoices only. An outstanding invoice is **Overdue from the day after
its due date** — decided by the database (`is_overdue`, on the business clock), never by a screen.
The tag precedence everywhere is **Paid > Claimed > Overdue > Outstanding**: a parent who has said
"I've paid" reads Claimed even when late. Where it shows: the admin's invoice list (a **Due** column,
the red **Overdue** tag, and the CSV), the dashboard's to-do list ("N Invoices overdue",
claimed ones excluded), the parent's invoice list and detail ("Due 26 Nov" / a red "Overdue — was
due 26 Nov"), the public payment page, the invoice email (**"Please pay by 26 Nov 2026"**, only when
there is something to pay) and the WhatsApp reminder ("It is due by …" / "It was due on …"; the
queue offers overdue invoices first). **An admin with Billing: Edit can move one outstanding
invoice's due date LATER** (row menu → *Change due date*; at most a year further; an optional reason)
through `change_invoice_due_date()` only — every change is recorded (who, when, old, new, reason)
and the family is **not** messaged; the new date simply shows. A due date cannot be moved earlier,
and a paid invoice's cannot be moved at all. *(since 2026-11-18)* A moved invoice has an ⓘ beside its
status that lists every move with its date, who and the reason *(under the Due date until 2026-12-19)*; anyone with
Billing: View sees it.

*(implemented)* **Everything in this section happens per business.** The engine runs one
tenant at a time: it bills, gates, blocks and seals each independently. One school's
forgotten lesson cannot hold up an unrelated coach's invoices, and one business
finishing a month cannot close it for anyone else. The automatic switch and the run day
are per-business settings too.
*(implemented 2026-09-26, moved 2026-12-22)* **Automatic billing, the billing day, days to pay and PayNow are on Settings →
Invoices and PayNow**, saved with one Save bar, except that each PayNow number has its own **Save and test** *(2027-01-01, §7.10)*. A day outside 1–28, or days to pay outside 1–90, is refused, not rounded. A save the
database refuses, with an error or silently, stays on screen with a red line naming what did not save. An example sentence says which
month is billed, from which day, and when an invoice is due.

> The billing engine runs with a service key and therefore **bypasses row-level
> security entirely**, so this isolation is enforced in engine code rather than by
> policy. That is a deliberate and load-bearing distinction for anyone changing it.

**Either mode seals a month once it is genuinely finished**, so no later run reprocesses it.
A month is finished only when at least one class was actually reckoned with, none was left
unmarked, no parent was deferred, and no invoice write failed. Both modes also skip parents
who already have an invoice for that month (no double-billing).

*(implemented 2026-12-28)* A successful invoice save alone cannot confirm that the month closed.
If closure cannot be confirmed, SwimChapter tells the admin that saved invoices remain in place
and to generate again. A retry checks for a closed month and skips existing invoices.

> *Earlier behaviour, corrected 2026-07-18:* manual runs used to bypass the completeness
> gate and never seal. Both were changed — the bypass was letting unmarked lessons through
> into permanent underbills (see the blocking rule above), and a month finished by hand
> stayed open and was needlessly reprocessed.

##### A month with nothing recorded is never sealed *(implemented)*

Sealing requires that the run had something to finish. Generation on a month with **no
lessons recorded** — no classes or students yet, or, far more commonly, a month whose
attendance nobody has marked (`lesson_sessions` rows are created *lazily* by attendance
marking, per §7.5, so an unmarked month has none) — reports **nothing to bill** and leaves
the month **open**.

Without this, the three remaining seal conditions were all vacuously true and an empty
month sealed itself: the run reported "0 invoices generated" and then closed the month, so
every later run short-circuited and the month could never be billed at all. "Nothing
happened" is not the same as "everything is finished", and only the latter may close a
month. A month that *is* fully marked but yields no billable lesson (e.g. every lesson
rained off) is genuinely finished and **does** seal.

*(implemented)* When no billing month is passed (the automatic/cron path — the daily job POSTs an empty body), the engine defaults to **the previous calendar month in the app timezone**, derived via `Intl` in `generate-invoices/dates.ts` (`APP_TIMEZONE`, default `Asia/Singapore`) — **not** the runtime's UTC clock. Deriving it from UTC billed a month early at the SGT day boundary (a 1am SGT run is the prior day in UTC), which would matter the moment cron is enabled; the manual path is unaffected as it always sends an explicit month. The timezone is a single configurable seam, deliberately **not** per-coach/per-tenant — one zone suffices while all usage is SGT, and true multi-timezone belongs with future tenanting.

#### Billing months — which months are closed, and why one is still open *(implemented 2026-09-22)*

Monthly invoices opens with one card named after the month it bills, such as **Close December 2026** *(rebuilt 2026-12-23)*.
The title, the button and the confirm box always name the same month, and it cannot change while a run is going or a
box is open. The card has three steps: **Mark every lesson** (how many of that month's lessons are marked, the same
lessons as Lessons to mark; after a refused run, that run's own list instead), **Generate invoices**, and **Collect
payment** (the due date an invoice made today would get). It shows the last month that ended until that month closes,
then the running month. **Bill an earlier month** picks an older one.

**Generate is grey for two reasons only: the month has not ended, or a run is already going** (the user's decision,
2026-12-23). A wrong count on the page can therefore never stop billing. The confirm box still lists unmarked lessons
and refuses to continue, and the engine refuses too. There is no override.

Below the steps is the list of billing months. Each row is a month and its state:

| State | Meaning |
|---|---|
| **Closed** (green) | The month is sealed, and the date it closed. (Not an invoice count: the seal records only the invoices its own run created, so a month billed across several runs would under-report.) |
| **Open** (red or amber) | Generation has run (or invoices exist) but the month is not sealed. The row says **why**, from the latest run: *N lessons have unmarked attendance*, *N lessons have no parent to bill*, *Bill <month> first*, *No lessons recorded*, *Last run failed: …*, *N families were not billed: their invoices could not be saved* *(implemented 2026-12-16 — the Generate result says the same, in red; before, a failed save was reported as unmarked attendance)*, or *Reopened after sealing*. Any other engine status is shown raw, never as a tick. *(implemented 2026-10-11)* The tag is **red only when that run refused** — unmarked lessons, a child with no parent, an earlier month first, an invoice that could not be saved, or a failure — because red means someone must unblock it (`DESIGN.md`, *Red Means Stuck*). Otherwise (no lessons recorded, reopened, reason not recorded, an unrecognised status) it is **amber**: generate again. |
| **Not billed yet** (amber) | The newest billable month, not yet run, once the business's run day has passed — or an earlier month that another month's run says must be billed first. |
| **Not run yet** (grey) | The newest billable month, before the run day. |
| **Nothing to bill** (green) | Every billable lesson was package-funded (§7.16). |

- **The reason is a snapshot of the last run**, labelled *"as of last run, 14 Sep, 09:49"*.
  It does not recompute live — the billing engine stays the only copy of the rules. Fixing the
  cause and generating again refreshes it.
- **Every month that is not closed always shows**, and so does a closed one with something left to do: an invoice
  email that may not have arrived, a lesson recorded after billing, or a child with no parent to bill. All other
  closed months fold into one **Past months** line *(2026-12-23)*.
- **Acting from the card.** An open month offers **Unmarked (n)** (the existing unmarked-lessons
  list) and **Unclaimed (n)** (the existing Unclaimed modal, to invite the parent or record a
  settlement), and sets the Generate month to that month. A child who has been **claimed or
  settled since the run** is not offered again; if nobody is left, the row says to generate
  again to refresh.
- **Run history.** Expanding a month lists its newest **five** runs: when, who, how many
  invoices were created, and the result or the error text. A run that timed out in the
  browser but completed on the server shows here as it actually finished.
- **Home**'s to-do list carries one amber item when any month needs attention (e.g. *"Aug 2026 is
  still open — 1 lesson has no parent to bill"*), linking to Invoices. Every admin who can see billing gets it
  *(2026-12-19; a role without billing cannot open Invoices)*; the platform admin, who belongs to no business, does not.

**What is recorded.** Every generation **attempt** writes one row per business to
`billing_runs` (§9.24) — including runs that were blocked or threw. A run that did not try
to bill (before the run day, automatic generation off, business suspended, month not ended,
month already closed) writes nothing, so a daily automatic run cannot flood the history.
Recording is best-effort and happens after billing has committed: a failed write never
affects invoices. Runs before 22 Sep 2026 were never recorded; a month open from before then
reads *"Reason not recorded — generate again to see why"*.

#### Email notification on generation *(implemented)*

When invoice generation creates a **new** invoice, SwimChapter emails that parent an
itemized "your invoice is ready" message **branded as the business** — its name in the
subject and heading, and its logo if set. A parent pays their coach or school, not
SwimChapter, and for a family dealing with two businesses an email headed "SwimChapter" gives
no clue which one is asking. SwimChapter appears only in the footer, as the sending
platform. The message is (line items + gross/credit/net; a fully
credit-covered invoice gets a "nothing to pay" variant). Delivery is **best-effort and
isolated from billing** — it runs after the invoice is committed, via the Resend HTTP API,
and a send failure never affects invoice generation. Every successful send is stamped, and
**re-running generation for a month re-sends only the invoices whose email never went out —
even on a sealed month — with no duplicate** to anyone who already received theirs
*(implemented 2026-08-16: a Resend hiccup previously dropped a parent's notification silently
with no record; the retry self-heals on the next run via a per-invoice atomic claim, and
skips suspended/auto-disabled tenants — see §7.7 and `docs/DEPLOYMENT.md` §11.24)*.
*Credit-note* emails are now sent too, by their own path — see §7.8. **Live in production
since 2026-07-16** (Edge Function deployed + `RESEND_API_KEY` secret set); the first real
send is the 1 Aug generation, and delivery-tracking/retry went live 2026-08-16.

*(implemented 2026-09-27 — crash-safe claim)* An email is **claimed before it is sent and marked sent only once
Resend confirms it**; each email carries one Resend idempotency key, so a retry can never deliver twice. An email
whose sender died mid-send is retried automatically **after 15 minutes**, but only within **24 hours** of the
claim — past that its outcome is unknowable and the key has lapsed, so it is **never retried automatically**:
the month's row on **Monthly invoices** shows *"N invoice emails may not have arrived"* with **Review**, opening a list with
a per-invoice **Resend** (Billing: Edit). A human resend reuses the email's one key — choosing to resend is
choosing to risk one duplicate. The same claim now also covers each invoice's first send, so two overlapping
runs cannot email a parent twice.

*(implemented 2026-12-14)* Every invoice email — the first send, an automatic retry and the admin's **Resend** — names
each child **as the invoice does** (the name snapshotted when it was issued), so a later rename never makes the
email disagree with the invoice it links to.

*(implemented 2026-11-19 — off switch)* Invoice emails on a Generate run can be **switched off project-wide** with
the Edge Function secret **`INVOICE_EMAILS=off`** (`supabase secrets set …`; no deploy). Only the word `off`
disables — unset or any other value sends as before. Off skips **both** the new-invoice send and the retry pass;
invoices are still created and parents see them in the app. **Not affected:** the admin's per-invoice Resend,
package emails, credit-note emails and the unmarked-lesson alert to coaches. An invoice created while off stays
*unsent*, so the first Generate press for its month after switching back on emails it. (Why: the user judged
invoice email low value — parents act on WhatsApp.)

### 7.8 Credit Note Management

SwimChapter shall support credit notes for post-invoice attendance corrections.

- Credit notes are generated automatically when attendance is corrected on an already-invoiced lesson
- Each credit note records: parent, student, original invoice reference, lesson date, credit amount, reason, and timestamp
- Credit notes are immutable once created (cannot be edited or deleted)
- Outstanding credit balances are automatically applied to the next invoice during generation
- Parents can view credit note history in SwimChapter's billing section
- Coaches and superadmin can view credit notes in their respective views *(implemented: the business's admins with
  Billing: View see them on the Credit Notes page; coaches do not — the coach app never showed them, and the
  database access was removed 2026-09-27, §4.3)*
- Credit notes carry unique sequential reference numbers (e.g. CN-2026-0001)

#### The parent is emailed when a credit note is issued *(implemented 2026-08-17)*

> *(Delivery fixed 2026-12-11.)* Until then, credit-note **and package** emails triggered from a **web browser**
> — the admin panel, and the coach/parent app on app.swimchapter.com — never reached the email function: it did not answer
> the browser's CORS check, and every caller hid the failure. Both functions now answer it, so these emails go out
> as described here. Calls from the native app were never affected.

Until this shipped, a parent learned about an adjustment only by opening the app, so the
coach fielded "why is my bill different?" by hand — the same silent-notification gap the
invoice email closes, on the other side of the ledger.

When a correction issues a credit note, SwimChapter emails that parent a message **branded as
the business** (§7.7's rule) naming the credited lesson — child, class and date, taken from
the invoice's own snapshot so a later rename or class hand-over cannot make the email
contradict the invoice the parent is holding — the credit note's reference number, the
coach's stated reason where they gave one, **and two separately labelled amounts: this
credit note, and the parent's total credit with that business**. The total is named
alongside the business because credit never crosses businesses (§5.6), and the email says
the credit is applied automatically to the next invoice, so no payment is needed for the
credited lesson.

- **One email per credit note.** A rained-off lesson credits every affected child, so a
  parent with two children in that class receives two — each with its own reference number.
- **A credit that has already been used is never emailed.** Once the engine has drawn a
  note down, in whole or in part, the "applied to your next invoice" promise would be
  false, so the notification is refused rather than sent late.
- **A suspended business sends nothing**, because a suspended business's credit notes are
  hidden from the parent in the app.
- **Delivery is best-effort and isolated**, like the invoice email: a failure never affects
  the attendance save or the credit note itself. Every successful send is stamped, and the
  tenant admin sees any note that was never emailed on the admin panel's Credit Notes page,
  marked **Not emailed**, with a **Resend** button. *(implemented 2026-09-27)* A note being sent
  right now reads **Sending…** (no button); one whose send was interrupted is retried by the
  next Resend; one whose outcome is unknown after 24 hours reads **May have been sent —
  Resend anyway?**; a voided note reads **Credit voided**. A re-issued note is a new email.
  Resending is deliberately an admin action needing **Billing: Edit** — the platform admin
  can see every business's notes and must not send mail in a business's name.

Package-funded corrections are **not** emailed, because they issue no credit note — the
lesson's value returns to the package instead (§7.16).

### 7.9 Payment Tracking

SwimChapter shall support manual payment verification.

- Parent sees invoice status and outstanding amount (net of any credits applied)
- Paid timestamp should be stored
- *(implemented 2026-12-24)* **Not received.** Once a parent has said they paid, an admin can answer *Not received* instead of confirming, on Invoices
  (Billing edit) and on Packages (Packages edit). The claim is cleared, the amount never changes, and the parent sees "The school hasn't received this
  payment" in the app and on the public pay page. They can pay or say they paid again. It is refused if the bill is already paid, or if the parent has
  claimed again since the page was opened. Who and when are kept
- No auto-payment detection required for MVP

*(implemented — changed 2026-08-02)* **Marking an invoice paid is a TENANT ADMIN action,
not a coach one.** The original line said "coach manually marks invoice as paid", and the
coach app carried an invoice list with a Mark Paid button. Fee-free payment collection
(§7.21) put everything that makes an invoice actionable on the admin panel — the
`INV-YYYY-NNNN` reference, the dynamic PayNow QR, the WhatsApp reminder queue, the "parent
says paid" badge and the **Claimed** filter — so the coach's copy was a place to make a
money decision with strictly less information. It was removed, along with the
"Outstanding" tile on the coach's Today screen, which counted unpaid invoices with no date
bound while sitting between two today-scoped numbers.

Every mark-paid still runs through the one converged `confirm_invoice_paid()` path (§9.13),
now reached only from the **admin panel** and the **public invoice page**. A private coach
holds the tenant-admin role anyway, so nothing they could do before is lost — it moved to
`admin.swimchapter.com`.

### 7.10 PayNow QR

SwimChapter shall support a separate PayNow QR code per **business**.

- The business's admin sets its PayNow UEN or mobile in the admin panel, and the QR is made from it
- Parents see the QR of the business that **issued the invoice**
- If a parent has children at different businesses, the correct QR is shown per invoice

*(implemented — changed from per-coach)* The QR was originally per coach. It belongs to
the **business**: a school with three coaches has one bank account, and showing an
individual coach's QR would send a parent's payment to the wrong person. A private coach
is their own business, so nothing changes for them.

*(implemented 2027-01-01 — there is no QR picture any more)* A school used to upload a picture of its QR, which parents saw when no QR could be
made. An old picture could send money to the wrong account, so the upload, the picture and its column are gone. The stored pictures were deleted on 2 January 2027.
The PayNow popup under the coach's *Me* says whether an ID is set and points to Settings → Invoices and PayNow. An admin without the right to edit
billing is told to ask one who has it. The same screen has an **Open admin panel** link to `admin.swimchapter.com`, shown only to a coach who is also a
tenant admin, because the panel refuses a plain coach.

*(2027-01-01)* **A PayNow number reaches bills only after the admin checks it.** On Settings → Invoices and PayNow, **Save and test** refuses a
mobile that isn't 8 digits or a UEN with a wrong format. It then shows a test QR for S$0.01. The admin scans it, checks the account name and
presses **The name is right**. Until then bills keep the old number, or show no PayNow if it is the first one. The UEN and the mobile are
tested separately, and a number in use can be tested again at any time. The database enforces both the format and the confirmation, and
Change history records who confirmed. The steps and limits are in §7.21.

On phones the QR is drawn in the app, with the amount and reference filled in. **Save QR** puts it in the phone's photos and **Copy PayNow ID** copies it
*(implemented 2026-12-25)*. A child's birthday is chosen in the phone's own date picker, with no future dates *(the same)*. Parents see neither until there is a store build: the
website keeps its own QR and date box. On the phone and the web, the school's name in the QR keeps only plain letters, digits and punctuation, or is "NA" if nothing is left. An accent
or a Chinese character used to give the QR a wrong checksum.

### 7.11 Parent Portal *(rebuilt 2026-12-24, v1.3.0)*

Four tabs: **Home, Lessons, Payments, Account**. Paying, invoices, buying and *Can't make it* open as popups over the page; the old addresses still open them.

- **Home** answers what a parent asks first: the next lesson (who, when, where, which coach), what there is to pay, messages already sent to the school, new
  progress updates, and a card per child. A child's card opens their own page: class, lessons left, skills, progress (§7.15) and their lessons.
- **Lessons** lists what is coming up and what is past, for everyone or one child, with **Can't make it** (§7.6). A past lesson says what it cost.
- **Payments** lists what to pay, lessons left, *What lessons cost*, packages on sale, credit with its reason, past payments and *Invite a friend*. The tab carries the number of bills to pay.
- **Account** holds the family's children, phone and address, *Contact the school*, **Help** and sign out. Help opens the parent guides at docs.swimchapter.com in a new tab *(2026-12-24)*.
- **A read that fails is an error, never S$0.00 or an empty list.** After a good load, a failed one keeps the page and says it may be out of date.
- **I've paid works for a package bought in the app too**, as it already did on the public page. A package order can be cancelled, even one already said to be paid,
  with a warning about the money.
- **Contact the school** appears only when the school has set its **contact number** (Settings → Business profile, Profile edit).
- A child is shown by a short name when the surname is clear, and names are kept apart when two would look the same.
- A past lesson names the **coach who taught it**, a substitute included *(2026-12-25)*. A coming lesson names the class's coach.
- A school the family has left sells them nothing and is not under *Contact the school*. Its credit and history stay.

### 7.12 Web Admin Panel

SwimChapter shall provide a simple web panel for superadmin operations.

- Login and role-based access
- View classes, class rosters, students, attendance, and invoices
- View and manage credit notes (opened from Monthly invoices)
- Mark payment as paid
- Set and test the business's PayNow UEN or mobile
- View dedicated **No class yet** listing
- Assign unassigned children to coaches/classes
- *(implemented)* Set the business name and regenerate its **join code** on **Business profile** (Settings → Business profile,
  2026-12-19). A new code asks first, because the old one stops working at once *(2026-12-25)*. **Students → Families** shows the code with a Copy button to every role that can open it *(2026-12-22)*.
- *(implemented 2026-12-22)* **Settings → Setup checklist** lists the six required steps (business name, locations, class types, coaches,
  classes, PayNow) and four optional ones, says what already exists, and links each to its page. A step the role can't open has no link. PayNow
  counts as done with a UEN or a mobile number, but not while its only number is waiting to be checked *(2027-01-01)*. *(2026-12-23)* Trial prices is done only when every class type has one, and Levels
  and skills only when every level has a skill. Each optional step has **We don't use this**, with **Undo**, for a role that can edit the
  business profile: a skipped step leaves the count. Home shows the setup card until every step is done or not used.
- Upload, replace or remove the business's **logo** there
  *(2026-12-22)*: PNG or JPG up to 1 MB, one per business, only by a role that can edit the business profile. It shows on invoice, package
  and credit note emails as soon as it is uploaded. And run
  **coach payroll** (§7.13)

### 7.13 Coach Wages *(implemented)*

SwimChapter tracked every dollar coming **in** from parents and nothing going **out** to
coaches. The moment a coach is not also the business owner, payroll is a spreadsheet
rebuilt by hand each month from attendance the app already holds. This closes that loop.

**A coach is on payroll when they have a rate.** There is no private-vs-school flag: a
private coach simply has no rate, because their income *is* their parents' invoices and
there is nobody upstream to pay them. The distinction is data, not a rule.

**Who a lesson pays is answered per LESSON; who SHADOWS is answered per CLASS**
*(substitutes implemented 2026-08-11; shadows moved to the class 2026-08-12)*. The two are
deliberately different shapes, because the arrangements are:

- a **substitute** is a one-off on ONE lesson, recorded on the lesson itself;
- a **shadow** is a **dated assignment to a whole class**, permanent until it is ended.

**No record means the class's coach is the main coach** — so nothing changed for any lesson
nobody has touched, and there was no backfill.

- A **substitute** is paid **their own rate**, not the class's terms; a senior covering a
  junior's class costs what the senior costs. The coach they replaced is paid **nothing** for
  that lesson.
- A **shadow** is paid for **every lesson of the class that ran** while their assignment was
  in force, so **one lesson can produce more than one payout row**. They are paid a **shadow
  rate**, which is a second effective-dated rate per coach and NOT their teaching rate
  *(implemented 2026-08-12)*. **A shadow with no shadow rate in force makes payroll refuse
  outright** rather than fall back to their teaching rate — falling back would pay a trainee a
  full coach's wage, which is the thing the second rate exists to prevent.
- **A coach who both shadows the class and covers one of its lessons is paid the SUBSTITUTE
  rate for that lesson.** Substitute beats shadow; they taught it.
- **The main coach records who was actually there.** The attendance screen lists the lesson's
  shadows, **pre-ticked**, and unticking one drops that single lesson from their pay. Nothing
  appears for a class with no shadows. Pre-ticked because forgetting an opt-in silently
  underpays somebody and shows nowhere, while forgetting an opt-out overpays and shows as a
  line on Wages.
- **Ending an assignment never changes pay for the lessons inside it.** The record is dated,
  so a shadow who stops in November keeps every August lesson they were assigned for. What
  ending it *does* change is visibility — see §7.6.
- **A month whose coach payouts are already paid is frozen for both.** Neither a shadow
  assignment nor an attendance tick can be backdated into it, or edited within it, and there
  is deliberately no override. An assignment that began in a paid month can still be **ended** in a later, unpaid one *(2026-12-25)*.
- A **class flat-rate override applies only when the class's own paid coach teaches it.** A
  substitute always falls through to their own rate, because that is what "paid their own
  rate" means. *(No flat-rate class exists yet; this is the rule the first one will meet.)*
- Recording a cover **after** the month's payout was already paid is allowed: the replaced
  coach is clawed back and the substitute paid, both as adjustments carried **once** onto the
  next payout, leaving the paid record intact (§7.13's draft/freeze model, unchanged).

**A lesson marked after its month was paid is paid in the next payroll**, once, to whoever taught it *(2026-12-25)*. If its coach changes afterwards, the first coach's payment is taken
back. *Mark paid* asks first, with the coach, amount and month, and is refused if the pay was calculated again since the page loaded. **A disabled coach** can't be picked for a class, shadow one, or cover a lesson after the day they were
disabled.

**A class's own coach cannot also shadow it** *(2026-08-12)*. That includes days they taught it before it changed coach *(2026-12-25)*. They are its main coach by the
absence rule, so an assignment would say two different things about one person: the lesson
becomes one the coach is required to mark, is not permitted to mark, and is never reminded
about. Refused when the shadow is added, and refused again the other way round — **handing a
class over to a coach who is currently shadowing it is refused until that assignment is
ended**. An assignment that has **already ended never blocks a handover**, because their past
pay is kept either way.

**Admins assign; coaches do not.** Substitutes and shadows are managed on **different pages**,
because they are different shapes:

- **Substitutes** *(labelled "Lesson Coaches" until 2026-08-17; route `/substitutes`, old
  `/lesson-coaches` permanently redirects)* opens on **every covered lesson of the month, across all classes** *(implemented 2026-12-23)*:
  the lesson, its date, the class coach on that date and who is teaching. Classes that share a title also show their day and time. A cancelled lesson is left out. **Assign a substitute** and
  **Change** open the class view, which picks a class and a month and shows who is teaching
  each lesson. Admins can search the whole month by date, coach or teaching status, sort either column
  and combine lesson and teacher filters. Editors assign or change the substitute inline and use **More actions → Clear**
  to return to the regular coach. View-only admins see the roster without edit controls.
  An old lesson is judged by who was the **class coach on its own date**, so a class that changed hands since still shows and offers the right people *(2026-12-24)*.
- **Classes → a class → Shadow coaches** adds a shadow with a start date, ends an active one,
  and lists past assignments with their date ranges. Ended ones stay visible because they
  still explain money. The class's own coach is not offered.

Lessons come from the class's weekly pattern **unioned with**
lesson rows that already exist, so an extra or rescheduled lesson is assignable and is badged
*Extra*. Assigning a cover to a date with no lesson row **creates** it — the admin never
handles a lesson id — and a date the class does not run on is refused.

**Wages** *(labelled "Coach Wages" until 2026-08-17)* expands each payout into a per-lesson breakdown: it sums the **set** of items
per lesson, counts **distinct** lessons (a clawback-only line is not a lesson taught), and
labels every line — *Assigned to cover*, *Shadowing*, *Reassigned to another coach*,
*Correction to a settled month* — with a ±S$ chip naming the month it corrects. On the day a shadowing coach takes over the class, the lesson is labelled as their own *(2027-01-01)*. It also now
surfaces two failures it previously swallowed: a payout that failed to load (it used to render
as "no payouts this month yet") and a stored gross that disagrees with its items.

*(2026-12-22)* A coach's **current rate, the date it started and their shadow rate** are columns on **Team → Coaches**, and *Set a rate* or
*Change rate* is in that row's menu. Both rates are **today's** in Singapore, with every scheduled rate listed under them by start date. A coach
with only a future teaching rate reads "No teaching rate yet", one with only a shadow rate "No teaching rate", and "Not on payroll" means no rate
of any kind. A rate with more than 2 decimals is refused. They can't be sorted or filtered. Only a role that can see Wages gets the columns, and only one that can edit
Wages gets the action, whatever it can do to coaches; opening Coaches at all still needs Operations. The **rain default and the pay day** are on
**Settings → Coach pay rules**. **Team → Monthly pay** runs payroll, opens a payout and marks it paid.

Search, filter and sort monthly payouts and the lesson lines within one payout.
Filtering lines leaves the payout total and payment scope unchanged. A draft whose gross
disagrees with its items must be recalculated before it can be marked paid here.
If the roster or lesson details fail to load, retry before paying. Rates that fail to load, or that the role can no longer see, read "Unavailable", never "Not on payroll". A class's shadow coaches follow the same rule: no "no shadow rate yet" warning unless the rates were really read.

#### What a lesson pays

Evaluated per session, in this order:

| Situation | Pays the coach? |
|---|---|
| Cancelled by the coach | **No** — always, not configurable |
| An explicit per-session decision by the admin | Whatever they set |
| Cancelled due to rain | The **business's** default (they travelled; the pool shut) |
| At least one student attended | **Yes** |
| Every student absent | **No** — the lesson ran on paper, nobody came |

A **free trial counts as attendance** here even though nobody was billed for it: the
coach still taught the lesson, and paying only for billable statuses would dock them for
the business's own marketing.

#### Asking the coach when no child came *(implemented 2026-12-25, from 1 January 2027 for every school)*

One start date, 1 January 2027, turns this on for all businesses. For lessons from that date, when every child was absent or it rained, the coach's Today asks "Were you there for this lesson?",
once the lesson has started. **Yes** pays and **No** doesn't, and this replaces the rain and absent rows above. Nothing is asked when the coach or the business cancelled, or when an
admin already decided that lesson.

- The coach answers once. Wages edit can answer or change it on **Monthly pay**, which lists every lesson that was asked about.
- A coach's pay can't be marked paid while one of their lessons that month has no answer, or after an answer changed since it was calculated, for that month or an earlier one.
- If a substitute is recorded later, they are asked themselves. Lessons before the start date keep the old rule.

#### How much

A coach's rate is an amount per unit of time (e.g. $30 per 60 minutes), and a lesson pays
`rate × (class duration ÷ unit)` — **pro-rata, never rounded up**, since rounding up
overpays every short lesson forever. Any individual class may instead carry a **flat
rate**, which replaces the calculation entirely.

**Rates are effective-dated and never edited in place.** A raise is a new rate with the
date it starts, and every lesson is priced at the rate in force *on the day it was
taught*. This is what stops a raise from silently repricing history — without it, giving
someone more money in June would change what they were owed in March. Backdating a rate
deliberately *does* produce back pay, which is the point of backdating.

**Who is paid is effective-dated too** *(implemented — corrected 2026-07-19)*. A lesson pays
the coach who was assigned to teach it **on its own date**, not whoever holds the class now.
Until this was fixed, handing a class to another coach moved its entire unpaid history: the
outgoing coach's draft payout fell to zero and the incoming coach was paid, at their own
rate, for lessons they never taught. A perfectly ordinary handover silently moved money
between two people. Note the split this rests on — the class's **current** coach still
governs who can see and mark it; only *pay* looks backwards.

#### Draft, then frozen

A payout is a **draft** until the admin marks it paid: it recalculates on every run, so
ordinary late attendance corrections simply flow in. Marking it paid **freezes** it —
money has left the bank and the record must reconcile against a statement. A correction
to a frozen month appears as an **adjustment on the next payout**, tagged with the month
it belongs to, rather than rewriting what was already paid.

This is deliberately *not* the credit-note model: an invoice freezes on generation
because the parent has already been sent one, whereas a payout has no external artefact
until money moves, so the draft window costs nothing and removes most adjustments.

**An adjustment is carried once** *(implemented — corrected 2026-07-19)*. Each correction
appears on exactly one payout and is then settled. Until this was fixed, the engine
re-compared "what is owed now" against "what was paid then" on **every** later run and
emitted the difference each time — so a single $45 correction reappeared on the next
payout, and the one after that, indefinitely. A coach would have been docked the same $45
every month. A *second* genuine correction to the same lesson still flows through
normally; only the repetition is gone.

#### Who sees what

A coach sees **their own** payout, read-only — that is the point of the feature for them.
Rates are admin-only even from the coach they belong to, so a colleague's earnings are
not inferable. Payroll runs on a **per-business pay day**, independent of the invoice run
day: a school may bill parents on the 7th and pay coaches on the 15th.

### 7.14 Active / Inactive Families and Children *(implemented)*

Families leave. Until this existed, the only ways to say so were deleting them — which
destroys the billing history needed at tax time — or leaving them in place, where they
padded every roster and every unmarked-lesson report indefinitely.

#### Three concepts, deliberately three different words

| Concept | Who decides | Means |
|---|---|---|
| **Active / inactive** | The business's admin | Still a customer **of this business**? |
| **Assigned / unassigned** | The business's admin | In a class right now? |
| *(Enabled / disabled)* | *Platform admin* | *Can this person log in at all? — **not built**, see below* |

Activity and assignment are **separate axes**, because a child can legitimately be
**active but unassigned** — a new signup waiting to be placed is exactly that. Collapsing
them is what made "inactive" ambiguous: `assignment_status` previously carried an
`inactive` value *and* `students.is_active` existed, saying the same thing two ways.
`assignment_status` is now `unassigned | assigned` only.

**A family's activity is recorded per business.** Parents are global — a family with one
child at a swim school and another with a private coach is the common case (§5.5) — so
"this family has left" can only ever be true of *one* business. A school marking a family
inactive has no effect on their private coach.

#### The family follows its children, as a consequence

Marking a child inactive is a **choice** — the admin is asked whether the siblings go too,
and is shown their names. A family with no active children left being inactive is a
**consequence** of that choice, so SwimChapter states it rather than asking again:

> *"That leaves no active children, so the Tan family will be marked inactive at this
> business too. They can rejoin any time with your join code."*

The date each child and family went inactive is recorded. That date is the point of the
feature as much as the flag is: *"when did they stop?"* is the question behind every
end-of-year reconciliation and every "why is this invoice short?".

#### Coming back is the join code

An inactive family **can still log in** — they are a customer the business has closed off,
not an account anyone has disabled — and they keep read access to their own history,
because their past invoices are the record. To return, they re-enter the business's join
code (§5.1). No admin action, no new screen: the code is the business's own gate on who
gets in, and possession of it is the proof.

Rejoining restores **status only**. Children stay inactive and the admin places each one
deliberately — guessing which class a returning child belongs in is how a roster ends up
wrong.

**The admin restores a child with Set active** *(2026-12-16)*: Students → **Inactive** → Actions → Account →
**Set active**. The child comes back in no class, with their history, and the admin adds them to one.
Their family is active again at this business too.

*(Deliberately not built: blocking an account from logging in. That is a **platform**
power over an account rather than a business decision about a customer, which is why it
carries a different word — enabled/disabled. The only genuine trigger for a parent is a
PDPA consent-withdrawal request, where "cannot log in, records retained" is right since
financial records must be kept ~5 years; that has never happened. The real near-term need
is revoking a **staff** account — a coach who leaves a school — and it is filed there.)*

### 7.15 Swimming Levels *(implemented 2026-07-19)*

Each business defines **its own level ladder** — "Seahorse", "SwimSafer Level 3", whatever
it actually calls them — and places each child on a rung.

Admins can search levels by name, note or skill and filter by any data column across the business. A matching level keeps its full skill list and student counts. New levels default to the next order number across the whole ladder, even when filters hide the last rung.

Until this existed the **class name** carried the level. That works for one coach with four
classes and stops working the moment anyone wants to track progress *within* a class, or a
second business uses different names for the same thing.

**A defined set, not free text.** Free text makes every typo a new level, nothing sorts,
and there is no list to pick from. Each level carries an explicit **order**, which is the
part that earns the table: a ladder sorted alphabetically puts "Advanced" above
"Beginner".

**Who does what:**

| | |
|---|---|
| Defines the ladder | The business's **admin** |
| Places a child on it | The business's **admin** |
| Sees it | The child's **coach** (roster) and their **parent** (child profile), read-only |

*(implemented 2026-12-24)* The database refuses a level change from anyone else, a parent on their own child included, and it keeps
every level and grade change with its date and who made it. Each child's timeline shows them, below.

The coach deliberately has **no write path**. Granting coaches `UPDATE` on students to set
a level would also let them edit names, dates of birth and notes, because row-level
security is row-level, not column-level — the same reasoning that made closing an enrolment
a dedicated RPC (§7.4). If coach-set levels are wanted later, that is an RPC, not a policy
change.

Levels are **per business**, and a child may only be given a level from *their own*
business — enforced in the database, since no single-row policy can see across that
reference. Retiring a level leaves its students **unlevelled**, never deleted.

#### What a level teaches *(implemented 2026-07-19)*

A level's label says where a child is; it says nothing about what they are working on.
Each level therefore carries an ordered **list of skills** — "Aeroplane Kick", "Torpedo
Glide w/ board", "Rules of the pool" — as the business teaches them.

**A list, not a paragraph.** Real curricula are discrete named skills in a deliberate
order, and storing them as prose would make them opaque: nothing could count them, order
them, or ever mark one as passed. Order is set by the admin and preserved everywhere,
because a curriculum rendered alphabetically teaches "Rules of the pool" before
"Aeroplane Kick".

A level also carries an optional **note** for the things that are not skills — typically a
progression rule such as *"Progress to B3 upon completing T4"*. Without it an admin would
have to enter that line as a fake skill.

**Who sees it:** the business's **admin** writes it; the child's **coach** sees it on the
roster (collapsed by default, since a roster of six children across three levels would
otherwise be thirty lines of skills) and their **parent** sees it on the child's profile.
For a parent this is the clearest answer the app has ever given to *"what is my child
working towards?"* — a question it previously could not answer at all.

**The ladder is a flat, ordered list of labels, deliberately.** Businesses structure their
levels differently — tiers, numbered rungs, non-linear progression between them — so
SwimChapter models none of that. A school with sixteen rungs across five tiers names them
that way and orders them; any progression rule lives in the level's **note**, in that
business's own words. Imposing a tier-and-progression model would force every other
tenant into one school's shape.

#### Grading a child's skills *(implemented 2026-08-28; became admin-only 2026-08-29)*

The list above describes what a level teaches; **grading** records how far a child has got
with it — so the parent watches progress accumulate on the child's profile and the business
can answer "is this child ready to move up?".

**Graded, on the business's own scale.** Grades are not a bare passed/not-passed tick but a
per-business **grade scale** — seeded *Developing / Competent / Mastered*, and the admin
renames the labels or adds rungs on the Levels page. A skill counts as **done** when it
holds the **top** grade — and "done" is computed, never stored, so adding a higher grade
re-opens every skill that was done at the old top.

**Who does what:**

| | |
|---|---|
| Edits the grade scale | The business's **admin** (Levels page) |
| Grades a child's skills | The business's **admin**, and nobody else |
| Sees the grades | The child's **coach** (roster → *Skills*, read-only), their **parent** (read-only), and the **admin** |

**Grading is an administrative record, not a per-coach act** *(2026-08-29)*. It shipped in
the coach app and moved a day later, at the business owner's decision: a grade determines
whether a child moves up a level, which the business owns. The coach app keeps the
read-only view — a coach mid-lesson still wants to know where a child is — and the
restriction is enforced in the **database**, not merely by hiding the UI, so "admin-only"
is a guarantee rather than a convention.

The write path is **narrow**: a dedicated `student_skill_progress` table, never a widening
of anyone's access to the student record — grading a child must not become a way to edit
their name or date of birth (the §7.15 reasoning, now load-bearing rather than
hypothetical). A grade may only reference the child's **own** business's skills and grades,
enforced in the database.

**Records survive a level change.** Moving a child up a level — or back down — never
deletes what they earned; the screens simply show the current level's skills. For the same
reason, a skill or grade a child has been graded against **cannot be deleted** (the Levels
page says so plainly) — tidying the curriculum must not erase a child's history.

#### Assessment day — the Assessment tab *(implemented 2026-08-29)*

Grading in practice is not a daily chore but a **periodic event**: every few months an
admin tours every class and grades each child. The **Assessment** tab is built for that
tour. It lists the active classes — today's first — with what is still outstanding in each,
and opens each one as a grid: a row per child, a column per skill. The checklist and each level support
search, filters, sorting and pages of 50. The grid uses grades at load time for those
controls so edits stay in place. A child's grades must finish saving before promotion.
The class totals always cover the full roster.

**A class has no level of its own,** because a level belongs to a *child*; so a real roster
is ragged, and the grid is a stack of per-level tables rather than one wide matrix.
Children with no level yet appear in their own group and are counted **separately** from
both done and outstanding — they are work for whoever sets levels, not for the assessor.

**"Assessing since" is the round.** This is the feature's whole reason for existing: a
child graded *Competent* in June looks exactly like one graded *Competent* this morning, so
an assessor reading a full row skips them. Grades older than the round's start date are
therefore shown **greyed and dated**, and count zero toward the round. The date defaults to
today, is editable for a tour that spans days, and follows the assessor from class to
class. Deliberately **not** a stored "assessment round" record — the date the assessor sets
is the round, and a second entity would add a mode to open and close for no gain.
**The round begins at SINGAPORE midnight on that date, not the viewing device's** — the
business is in Singapore and its assessment day is a Singapore day, so an admin grading from
another timezone sees the same round as one grading in the pool hall *(clarified 2026-08-30;
the spec had been silent on the axis and the implementation had resolved it the other way —
§7.227)*.

**Entering grades.** Clicking a grade cycles it (ungraded → lowest → … → top → ungraded),
so a mistap is always recoverable. For a run of children earning the same grade there is
**paint**: arm a grade once, then click. Changes save immediately — there is no Save button
and nothing to lose by closing the tab.

**Moving a child up.** When every skill of a child's level is at the top grade **and every
one of those grades is from this round**, the grid offers *Move up to <next level>*. The
freshness condition is deliberate: promoting off months-old grades would move a child
nobody has looked at today. A child promoted mid-tour is marked *Promoted this round* so
they are not mistaken for one still to assess. *(2026-09-24)* Moving a child up says so —
*"Maya moved up to Dolphin."* stays on screen while the grid re-reads, rather than the child
silently vanishing from one sub-table. And **re-confirming** a grade counts as grading it this
round: painting last round's *Mastered* again makes the row fresh at once, so *Move up*
appears without reloading the page.

A single child can also be graded from **Students → Actions → Swimming → Grade skills** — the same
grid, for the one-off correction rather than the tour.

*(This replaces the original fixed beginner/intermediate/advanced field, which was never
populated: parents stopped choosing an ability in §5.1, and nothing else ever wrote it.
Deliberately not re-added: a parent-facing level picker — self-reported ability was
removed on purpose, and a level is the coach's judgement.)*

#### Progress updates and each child's timeline *(implemented 2026-12-24)*

One timeline per child holds three things, newest first: **coach updates**, **assessment results** and **level changes**. Every grade and level
change is kept since v1.3.2. From before that there are the dated level changes in the change log, and the date each grade was last set. A day's grade changes are one entry, with the final grade of the day only.

- **A coach writes** from **Students → the child → Write update**: one box that asks *What has improved, and what's next?*, up to 1,000 characters.
  A child's own class coaches can write. A shadow or a covering coach can read and not write.
- **The school checks it first.** An update waits in the admin panel's **Progress updates** (Operations). An admin shares it, changing the words if
  needed, or presses *Don't share*. A coach who is also an admin with that right shares straight away. The coach can change or delete an update until the school has checked it.
- **Parents see only the shared words**, on the child's page under the skills. They never get the coach's original words, or an update that is waiting, not shared
  or taken back. Home says *New update for Ava* until the page has been opened.
- **After sharing**, an admin can edit the words or take the update back from **Students → Actions → Swimming**. The coach's own words and every change are kept there.
- **Update schedule** (Settings) is off until a school turns it on: every 1 to 52 weeks or 1 to 12 months. Each child has their own date, counted from their last update,
  or from the day they joined their class if later. One coach's update counts for both coaches, and substitutes are never asked. Saving a change spreads the first round over the period, so no coach gets every child at once.
- **Who is due** is at the top of the coach's Students tab, longest overdue first, with a number on the tab. The admin's page lists overdue children by coach.
- If progress can't load, the pages around it still work: what a family owes, marking and the billing to-dos never wait for it.

Reminders are numbers and lines in the apps for now. Push notifications wait for the phone app (`BACKLOG.md`).

### 7.16 Prepaid Lesson Packages *(implemented 2026-07-20)*

Until this existed every family paid **after** the month's lessons (ad hoc). A business
can now also sell **prepaid packages** — "10 Group lessons at S$40, valid 12 weeks" —
which is how many swim schools actually price, and which pays the business before the
teaching instead of five weeks after it. Full design record: `PACKAGES_DESIGN.md`; the
weeks / start-date / holiday-extension work is `docs/plans/archive/PACKAGE_WEEKS_HOLIDAYS_PLAN.md`.

**A package is money, displayed as lessons.** The balance is stored in dollars and drawn
down at the package's **locked rate**, so the counter a parent sees (`balance ÷ rate`) is
always exact — and a value survives the cases a stored lesson-count cannot: a child
changing to a differently-priced class, or a business whose classes aren't all one price.
The volume discount lives in the rate itself (50 lessons at $30 when walk-in is $40), so
cash paid always equals value granted — nothing to reconcile.

- **Held per (parent, business)**, pooling across siblings there; like credit, it never
  crosses businesses (§5.6's rule, same reasoning). *(Since 2026-10-11 a product can instead be **one child
  only** — see "Single-child packages" below; shared remains the default.)*
- **Single-child packages** *(implemented 2026-10-11 — `docs/plans/archive/SINGLE_CHILD_PACKAGES_PLAN.md`, requested by
  Little Orcas)*. Each **product** is either **Shared across siblings** (the default) or **One child only** — set on
  *Add package* under **Who can use it**, and changeable later from the catalogue's *Change* (confirmed: *"Applies
  to new sales only — packages already sold keep their terms."*). A one-child package is tied to **one named child
  at sale** and only that child's lessons draw from it; a sibling's lesson the package would otherwise cover is
  **ad-hoc** (billed at the next run at the class price, chip *Ad-hoc*) — never a refusal. Packages sold before a
  product's kind changed keep the kind they were sold under.
  - **One kind per family.** A family (parent × business) holds shared **or** one-child packages, never both: a
    purchase of the other kind is refused while the family still has a package of the current kind that is pending
    or has a lesson left and is unexpired — *"This family already has a shared package that is pending or has
    lessons left — a one-child package can be bought once it is used up."* Once it is used up, expired, cancelled
    or refunded, the family can switch. (In the rare case both are live — a lesson returned to a used-up shared
    package after a one-child one was bought — the child's own package pays first.)
  - **Buying.** The parent's *Request & pay* on a one-child product asks **"Which child is this for?"** when they
    have several active children at that business, shows *For Ava* (not asked) when they have one, and says *Add
    your child at this business first* (Request disabled) when they have none. The admin's **Record a sale** does
    the same. Renewal offers come **one row per child** whose own package is low or recently expired (a shared
    family keeps one family row); a family row offers shared products and a child's row one-child products, and
    each audience can hold its own open offer.
  - **Showing it.** Package cards (parent) and the admin's held/awaiting rows read **"For Ava only" / "Ava only"**;
    the parent app says *Shared by all your children* under a shared package only.
  - **Change child** *(packages:edit)* moves a one-child package to a sibling **only while no lesson has ever drawn
    from it** (a reversed draw still counts); otherwise *"A lesson has already drawn from this package — refund it
    instead."* Holiday/cancel extensions are recomputed for the new child, and the change is audited.
  - **Limits.** A child holding one cannot be moved to another
    business until it is reassigned, refunded or cancelled.
  - **Emails name the child** *(implemented 2026-11-18)*: a one-child package's requested / offered / confirmed
    emails say whose it is in the subject and body ("…package for Ava Tan is active"); a shared package's emails are
    unchanged. The `/package/[token]` page stays child-free — it is an unauthenticated link; the email goes to the
    parent's own inbox. An email already sent keeps the child it named, even after *Change child*.
- **Scoped by class category** — the business's own grouping of classes ("Group",
  "Private"), spendable at every class in the category including ones added later; a
  package with no category covers all the business's classes (the private-coach shape).
  Things priced together belong in a category together. Tiers ("10 @ $40" vs
  "50 @ $35") are **products** against one category, never categories themselves — a
  class is never duplicated per tier.
- **Locked rate, always**: a covered lesson draws and is invoiced at the package's rate,
  whatever the class charges walk-ins. A price rise is a **new product**; existing
  holders finish at their agreed rate and meet the new price at renewal. Product money
  terms are immutable in the database — retire and recreate, never edit.
- **Money moves at MARKING, not at the monthly run** *(implemented 2026-10-06 — Wave 6; until then money
  moved at invoice time and a package family's month needed a Generate that issued an invoice arriving already
  Paid)*. **The package purchase IS the invoice.** When a coach or admin marks a covered lesson *present* (or
  *trial paid*), the package is drawn at its locked rate in the same save; marking it absent, cancelled or a
  holiday — or deleting the mark — returns the lesson to the package it came from, and marking it present again
  draws again. The rule that decides *which* package pays is unchanged: the family's active packages in this
  business, earliest expiry first, category-scoped (a make-up uses its booking's category), the lesson's own date
  inside the package's window, never a partial draw. A lesson nothing can fund — out of category, before the
  start date, after expiry, or the package spent — is **ad-hoc** and bills at the next monthly run at the
  class's own price. **The monthly run now bills ONLY ad-hoc lessons:** a covered lesson never appears on an
  invoice (D1 — no "Paid by package" lines on new invoices; old invoices keep theirs), a family whose month was
  entirely package-funded gets **no invoice and no email**, and a month with no ad-hoc lessons at all reads
  **"Nothing to bill — all package-funded"** in Monthly invoices' list of months. Generate is then **optional**: pressing
  it issues 0 invoices and closes the month, which is what puts it on Accounting (only closed months show there,
  §7.23); package revenue itself still counts in the month each package was PAID, closed or not. The completeness
  gate, the ended-month rule, the ordering rule and the seal still govern every ad-hoc lesson exactly as before —
  no override was added. A lesson is funded at most once: the database refuses an invoice line for a lesson a
  package already paid, and never draws a lesson that is already on an invoice. Accepted consequences are listed
  in `docs/plans/archive/WAVE6_PACKAGE_DRAW_AT_MARKING_PLAN.md` (*Known consequences*).
- **Earlier lessons get first claim on the last package lessons** *(implemented 2026-10-06)*. Marking a child
  present is **refused** when the package that would pay for it would be left with fewer lessons than there are
  EARLIER unmarked lessons it would also cover — this child's or a sibling's (a shared package pools per family; a
  one-child package counts only its own child's lessons, *2026-10-11*), counting
  only lessons still inside the marking window, in a class still running, not cancelled. The coach sees *"Mark
  27 Sep first — the package has 1 lesson left. (Ava · Dolphins) Nothing was saved."*; nothing in that save is
  kept, so they mark the named lesson first. Marking absent/cancelled is never blocked, and re-saving marks that
  are unchanged is never refused. The check **fails open**: if it cannot decide, the mark saves.
- **A package bought before SwimChapter can be brought in part-way through** *(implemented 2026-11-18 — user
  feedback from Little Orcas; `docs/plans/archive/CARRIED_OVER_PACKAGES_PLAN.md`)*. On *Record a sale* the admin ticks
  **Existing package (bought before SwimChapter)**, picks the family and a product, and enters the package's **Original
  start date** and the **Lessons remaining (of N)** — counted **as of today**, after every lesson before today,
  including any already marked in SwimChapter. The button reads **Bring in package**. The package is active at once with
  `remaining × rate` left; **it covers lessons from today on only** — nothing dated before today ever draws from it;
  it **expires `original start + the product's weeks`** (add any extension already given with **Extend**). **Nothing
  was paid here**: it records S$0, adds nothing to package revenue on Accounting, takes no referral discount, settles
  no reward and converts no referral; no purchase email is sent. If a lesson was already marked **today**, the usual
  *Draw from package / Keep as ad-hoc* question follows. A family's open offer for the same audience is cancelled
  (the form warns first). Refused: 0 or more than N lessons, a future original start, a package already expired, a
  retired product, a family not at this business, the same package brought in twice, and *(implemented 2026-11-19)* a
  family that joined with a friend's `REF-` code whose referral is still **pending** — an existing customer, not a
  referral: the message sends the admin to **Referrals → Void referral** first. A family that only *referred* others
  is not refused. This is the last check, so any other refusal is shown first. The held row shows the
  original start with *Brought in DD Mon · N left then*; the parent sees an ordinary package. **Refund** stays
  available once it is cancelled, capped at **the value left on the package** (not "what the family paid", which is
  S$0) — so a lesson already taught in SwimChapter cannot be refunded. Backdating attendance before the marking floor
  (PRD §7.6) remains refused; this is the route for a business moving onto SwimChapter mid-cycle.
- **A package confirmed with a start date in the past asks about lessons already marked** *(implemented
  2026-10-06)*. After *Payment received* or *Record sale* succeeds, if the family already has un-invoiced lessons
  marked since the start date that this package could cover, a dialog lists them (with which package would pay
  each — this one, an earlier-expiring one, or none) and asks **Draw from package** or **Keep as ad-hoc**. Kept
  lessons bill at the next run; lessons already on an invoice stay invoiced. It is asked automatically once, at
  activation, and can be asked again any time from the held package's row — **Check marked lessons**
  *(implemented 2026-10-09; packages:edit)* — which opens the same dialog, or says *Nothing to draw* when no such
  lesson is waiting. Lessons already drawn are never listed again. The preview and the draw
  process lessons by date, then student ID. For the same student and date, the earlier
  recorded session start wins. Equal start times use ascending lesson session ID.
  Search, column filters and sorting in the preview affect the list only. The summary
  and Draw from package cover all eligible lessons across pages, including hidden rows.
  Draw charges only the lessons that were shown. If one has since been corrected, drawn or invoiced, nothing
  is drawn and the admin checks again. If the connection fails while drawing, the dialog says the lessons
  may or may not have been drawn and asks for a new check first.
- **The parent can see what their package paid for** *(implemented 2026-10-06, changed 2027-01-01)*: **Payments → Lessons used**
  opens with the lessons left today, then a line per lesson by lesson date, returned lessons struck through and labelled. No line
  says how many were left after it, because lessons aren't always marked in date order. It doesn't say when a lesson was marked.
- **A last shared lesson is undecided until it is marked** *(implemented 2027-01-01)*: when more lessons are coming up on a day than a shared
  package has left, and they belong to different children, each says so: "1 lesson left for 2 lessons on Saturday. If both attend, one will
  cost S$35.00." Different prices are all shown. Once one is marked, the other shows its own cost. The usual forecast stays when another package
  could pay, under reviewed billing, and in a school that charges for missed lessons or once did, because those pay in lesson order.
- **Live everywhere it is shown**: the parent's card, the admin's tables and the
  students-page **"running low" filter** (threshold per business, admin-set on **Settings → Packages for sale** — the Students
  page shows it read-only beside the filter, *2026-09-24*) all read
  one database figure — since 2026-10-06 the stored balance itself, which moves as lessons are marked.
- **Every child's name carries their payment method** *(implemented 2026-08-01)*:
  a chip beside the child reads **"Package · N left"** or **"Ad-hoc"** — explicit both
  ways, so a missing chip is never the signal — on the admin's Students, Classes
  roster, Attendance, Trials, Credit Notes, Unassigned and Platform
  surfaces. The parent app shows it as lessons left on the child's card and page. The verdict is **per child and category-aware**: a family holding
  only a "Private" package sees "Ad-hoc" beside their child in a "Group" class,
  because that package cannot pay for it. *(The first-shipped chip summed the family's
  lessons by parent, ignoring both category and expiry — the same family's every child
  read "N left". Fixed with the per-child verdict; the "running low" filter follows the
  same rule, and never flags an ad-hoc child: no pool is not an empty pool.)* The
  count is what **this child can use** — siblings read the same shared pool, and the copy says so; a child's own
  one-child package counts for that child alone, so a sibling reads *Ad-hoc* *(2026-10-11)*. An
  **exhausted but unexpired package reads "Package · 0 left", never "Ad-hoc"** — "buy
  a top-up" and "you are not a package family" are different messages, so the engine's
  can-it-fund-a-lesson rule deliberately plays no part in the label. Two family-grain
  surfaces (admin **Parents** and the **claim queue**) label the *family* instead —
  "does this family hold a live package here" — since a family's package exists even
  when no currently-enrolled class is covered. An unclaimed child shows no chip; they
  already carry "No parent account", and a family that doesn't exist has no payment
  method.
- **A package can have no end date** *(implemented 2026-12-25)*. Only while a business charges for missed lessons can an admin
  choose it in **Settings → Packages for sale**, or remove the end date of a package a family already holds. A miss without notice then uses one of its lessons (§7.6). Restore
  always puts the old date back. When charging is turned off, these packages come off sale, and families keep the ones they have or have already ordered.
  Every screen, the pay page and the confirmation email say **No end date**. It cannot be extended, gives no expiry
  reminder and runs low by lesson count only. A child's own package still pays before a shared one, and within
  each of those groups a package with no end date pays last.
- **Validity is measured in WEEKS, and a purchase carries an explicit start date**
  *(implemented 2026-08-15)*. A product is "N lessons, valid **M weeks**"; a sale (or a
  confirmed request) records a **start date**, and the package's effective end is
  `start date + M weeks` (plus any extension below). The admin sets the start date at
  the sale, **pre-filled** to the day the family's current coverage runs out — whichever
  comes first, the previous package's lessons being used up (forecast from the covered
  children's current enrolments) or its own expiry — so back-to-back packages line up
  without hand arithmetic, including a family with two children who deplete a shared
  package faster. The start date is the admin's decision, not the parent's, and is fixed
  once the package is active (a wrong one is cancel-and-resell). A future-start package is
  *not yet* coverage — the payment-method chip reads ad-hoc, and the engine bills those
  lessons ad-hoc, until its start date arrives.
- **A public holiday is VOIDED by the admin, which both skips the charge and extends the
  package** *(implemented 2026-08-19 — replaced the calendar-scan auto-extension of
  2026-08-15)*. Each business still keeps its own **holiday calendar** (Admin → Holidays:
  add by hand or **import a data.gov.sg CSV**), and it still hides holiday dates from the
  parent's upcoming-lessons list. What changed is the mechanism: on the Holidays page the
  admin presses **Void lessons** for a date. Each row counts voided student attendance records.
  Admins can search by holiday name, ISO date or the day as the table shows it ("25 Dec", "Fri 25 Dec 2026", "Dec 2026") *(2026-12-24)*, and combine date, holiday and attendance filters across all pages. A search that reads as a date matches the date only, so a holiday whose name holds another date isn't found by it, and a wrong weekday is ignored.
  **Restore** brings back every mark the void replaced, cancels the credit notes it made and takes the package lessons again *(2026-12-25)*. It refuses the whole day, naming the children,
  if a credit was already used, or if nothing would pay for a lesson because its month is closed or the family's invoice exists. Operations editors remove a holiday through
  **More actions → Remove**, but not while its lessons are voided.
  The days a voided holiday adds are set on **Settings → Packages for sale** and need Packages Edit. Voiding marks every scheduled
  lesson that day — for every class still running on that date, judged by its **SGT
  retirement date, inclusive** *(2026-08-20; a class retired 00:00–08:00 SGT was previously
  missed by a day, so its already-marked lessons kept billing)* — and every expected
  student, enrolled or a trial/make-up guest, with a new
  **`holiday` attendance status**, which is **non-billable** (nobody is charged, no package
  is drawn) *and* extends each covering package's validity by a **tenant-configurable
  number of days** (default 7, set on the same page). The extension is **event-driven** —
  applied at the moment the lesson is marked, not recomputed on every page load — and is
  **deduplicated per package**: two children sharing one package, one holiday, extends it
  once. Coverage is judged against the package's nominal window, so an extension never
  pulls in further holidays, and **un-voiding reverses it exactly**. `holiday` is
  **admin-only, enforced in the database** (a coach sees it read-only; the DB refuses a
  coach setting, clearing, or deleting it). A voided lesson already billed at `present`
  auto-issues a **cash** credit note (§7.8), value-equivalent to the drawn package lesson.
- **The admin can also extend a package by hand** *(implemented 2026-08-15)* — a
  discretionary number of weeks, or an exact later end date up to 365 days after the current one
  *(exact date added 2026-12-22)*, with an optional reason. It stacks on top of any holiday
  extension and is recorded in an audit trail. The dialog previews the resulting date and shows the date saved.
  If the end date changed while the dialog was open, nothing is saved and the new date is shown, so two admins
  cannot both extend from the same date. The package's details list each manual extension's date, days and reason.
  If lessons were already marked after the old end date and up to the new one, a dialog lists them with the full total
  and asks **Draw from package** or **Keep as ad-hoc**. Lessons before the old end date are never in that list,
  including when a failed check is tried again. Shortening is not an option (that is
  cancel-and-resell).
- **Purchase is PayNow + manual confirmation** (§7.9's model): the parent requests in
  the app, pays the business's QR, and the admin confirms receipt — which activates the
  package and starts its validity clock from the start date above. Admins can also record
  offline sales directly. Both steps email the parent (business-branded, best-effort,
  isolated).
  *(implemented 2026-08-09)* **A package request is now identified like an invoice.** It
  carries **`PKG-YYYY-NNNN`**, numbered within the business — the year from the request's
  own timestamp in Singapore time, never the clock — and its PayNow screen builds the
  same **dynamic QR with amount and reference locked** that an invoice has had since
  §7.21. The admin's Packages page shows the reference on the pending queue and on held
  packages, which is the point of minting it: an incoming bank line has to be matchable
  to a request. Before this, a package purchase was the one payment in the product a
  parent made by scanning a static image and typing the amount by hand — the exact
  unattributable payment §7.21 exists to remove. The reference is assigned by a database
  trigger and is not client-writable, on insert or update.
- **Renewal offers — packages get the invoice collection loop** *(implemented 2026-08-15)*.
  When a family is **running low** — few lessons left **OR** its package expiring soon — the
  admin can send them their next package as an **offer**: a *pending* package the admin
  creates on the family's behalf, with a smart-defaulted start date and a product
  pre-selected from the family's last package, or from a per-category / all-classes
  **default** the admin sets on the Packages page. The parent gets a business-branded email
  and a tokenised **`/package` pay page** — the same dynamic PayNow QR, locked amount +
  `PKG-` reference, and "I've paid" claim an invoice has (§7.21); *(implemented 2026-11-11)* its "Prefer a different
  package?" line links to **Payments → Buy a package** (Sign In first when signed out) — no business contact is shown, by
  the user's choice — and the admin works a
  **WhatsApp queue** of `wa.me` links, the same shared queue the invoice reminders use. A
  per-family **Generate invoice** button acts on one family; **Generate all** previews every
  low family (product + start date editable per row) before anything is sent — nothing goes
  out blind — and, if some offers fail, names each family and the reason while the rest go through *(implemented 2026-12-16)*. A newer pending request **supersedes** (cancels) an open *unclaimed* offer, so a
  family never holds two live pay links; a **claimed** offer is never auto-cancelled (the
  bank reference must keep resolving). Confirming *Payment received* activates the package
  **with the offered start date**. "Low" is one definition — lessons ≤ threshold or expiring
  within N days (both admin-set, on the Packages page), minus families that already have an open row — used
  identically by *Generate all* and by the Students page's **Package / Left / Expires**
  columns and its "running low" filter. Renewals are for package HOLDERS only; ad-hoc
  families stay on monthly invoices. *(No cron: `wa.me` is worked by hand. The public page
  refuses a suspended business — an offer is prepayment for lessons that may never run,
  unlike an invoice for lessons delivered.)*
- **Referral discounts — a double-sided refer-a-friend** *(implemented 2026-08-15, for packages)*.
  The business's own marketing, and SwimChapter's **first price modifier**: it changes only what
  a family **pays** for a package (`amount_payable`), never what the package is **worth**
  (`total_value` / `value_remaining` / invoice netting are untouched). Every member of a
  business has a **referral code** — a second kind of join code, `REF-XXXXX`, shown under
  **Payments → Invite a friend** (one **per business**), with Copy and Share-on-WhatsApp. A
  friend enters it at registration or on the Join screen (the field accepts `SWIM-` join codes
  **or** `REF-` referral codes); entering a `REF-` code joins the referrer's business **and**
  records the referral. A code given at registration is used on the first Home load: if it is refused the
  parent is told to enter another from *Add child*; if the connection drops the code is kept and tried again. This does not weaken the join-code argument (there is still no public
  directory): a referral code is minted per real member of a real business, so possessing one
  is still proof of a genuine relationship. The scheme is **double-sided**: the **friend** gets
  a discount on their **first** package, and the **referrer** gets one on a **later** package,
  released only when the friend's first package goes **active** (Payment received, or a direct
  active sale) — never at registration or "I've paid", and **once per referred family, ever**.
  Rewards **queue** (FIFO, oldest first — three referrals is three discounted packages) and are
  applied automatically to the next package. The discount is a tenant-wide **percent or fixed
  $** (capped so the price never goes below $0), with an optional **per-product override** (its
  own type + value; a `0` is an explicit "no referral discount on this product"). The
  **referrer's** reward can **expire** (tenant-set days from earn date, or never); the friend's
  first-package discount does not. On, type, value and expiry are on **Settings → Referral programme**; the dedicated
  **Referrals** admin page (the last tab of Students) holds the rest (the referrals + rewards lists, and actions to **Grant** a goodwill
  reward, **Void** an unused one — refused once the family has paid — **Void referral** on a pending referral
  *(implemented 2026-11-19)* — it also voids that family's unused first-package discount (an unpaid offer returns to
  full price), is refused if that discount sits on a package the family has already marked paid, and cannot be
  undone; the parent sees the referral as not eligible, never the reason — and **Disable** a leaked
  code); the discount shows on the Packages page, the offer/pay page and the confirmation the
  admin ticks against the bank, all from **one** price source so the preview, the WhatsApp
  price and the pay-page headline always agree. A referral whose friend shares a **student,
  phone or postal code** with the referrer is **not** rewarded (same-household guard; the manual
  *Grant* is the override for a legitimate case). At package activation the guard also recognises
  two spellings of the same full phone number, such as a Singapore mobile with and without +65.
  Admins can search, filter and sort referrals, rewards and family codes independently. Filtering keeps the full referral count and the complete family list for manual grants.
  The referrer is emailed when they earn a
  reward — that email carries only the discount and the business name, never the friend's
  package. *(No cron: the "your reward expires soon" nudge and any unprompted low-balance email
  are out of scope, filed in `BACKLOG.md`. Referrals are package-only by design — monthly-billed
  families are not in scope. Full design + 16 risk mitigations: `docs/plans/archive/REFERRAL_PLAN.md`.)*
- **Referral discounts on monthly invoices** *(implemented 2026-12-25, off by default)*. **Settings → Referral programme** has a second switch with its own amount. Changing it needs both
  Billing edit and Packages edit. A friend who joined with a referral code gets one discount in total, on whichever bill comes first, even if invoices were switched on later.
  The referrer earns theirs when the school confirms the friend's first payment above S$0, and uses it on a monthly invoice only if the family has no package lessons left.
  A reward counts if it was earned, and still valid, by the last day of the billed month. Billing, Accounting, the invoice and its email show it, and Referrals names the invoice.
- **The admin Students page** surfaces each child's coverage as **Package / Left / Expires**
  columns (amber when running low; "Ad-hoc" when uncovered) and folds per-row actions —
  Invite parent, Contact details, Rename, Set inactive, and **add / end a class** — into one
  **Actions** drawer. The class chips themselves are **view-only** on the row; the Level
  dropdown stays inline. *(implemented 2026-08-15.)*
- **Multiple packages draw earliest-expiry-first.** Expiry is checked against the
  **lesson's own date** — a package that expires between the lesson and the invoice run
  still pays for lessons taken while it was live, and coverage starts at confirmation
  (lessons before the purchase bill ad hoc).
- **Corrections restore the package.** A billable→non-billable correction on a
  package-funded lesson reverses the draw back onto the package (even one that has since
  expired or been cancelled) instead of minting a cash credit note — since 2026-10-06 at marking time, with no
  invoice involved; for a lesson drawn under the old invoice-time model, through its invoice line as before — prepaid value and refund liability
  are deliberately separate pots, and a line is refunded at most once. Ad-hoc lines keep
  the §7.8 credit-note flow unchanged.
- Precedence when both exist: the package covers its own in-scope lines; credit notes
  then reduce the remaining cash amount.

- **Refunds are recorded in-app** *(implemented 2026-09-27)*. Cancelling still freezes the
  remaining value; the money is still sent outside SwimChapter (PayNow, bank). Once it has been
  sent, a cancelled package that was **paid** shows **Record refund** on its row (Admin →
  Packages → *Who holds one*): the admin types the amount (**nothing is suggested**), the date
  it was paid out and an optional note. The database refuses a refund **above what the family
  paid**, dated **in the future**, **before the package was paid**, or in a **closed** billing
  month — so a closed month's Accounting figures never change. **One live refund per
  package**; a mistake is **reversed** (kept on record, only while its month is open) and the
  right one recorded. Declined requests (never paid) and active packages cannot be refunded.
  Recording and reversing need the *Packages & referrals* area at **edit** (Full admin by
  default); a view-only role sees the refund but no buttons. The platform admin can record and reverse one for any
  business (user, 2026-12-23). A refund comes **off Revenue in
  the month it was paid out** (§7.23). The family is not notified in-app — deliberately (`BACKLOG.md` → *Deliberately not
  doing*, 2026-10-05).

*(Deliberately not built: arbitrary-amount top-ups — buying another
package is the top-up; and the UNPROMPTED parent low-balance nudge — the admin now sends a
renewal offer with its own email (above), but an automatic parent-side reminder stays
backlogged behind cron.)*

### 7.17 A Child Before Their Parent *(implemented 2026-07-25)*

Two everyday situations had no answer in SwimChapter, and both stalled onboarding:

- **A trial.** A parent arranges for a child to try a lesson. That child does not exist
  in SwimChapter, so there is nobody for the coach to mark. *(Originally framed as a
  **walk-in** the coach handled at the poolside. That was wrong — see the note below the
  table: a trial is arranged ahead of time, by the admin.)*
- **A student whose parent hasn't registered.** The child has been attending for weeks;
  the parent has not got round to signing up. Same problem, every lesson.

In both cases the lesson was **invisible**: unbillable, absent from the coach's payout,
and not counted by the attendance check. The only remedy was to chase the parent before
teaching anyone.

**A child can now exist before their parent does**, by either of two routes — and which
one you use depends on whether the child is *visiting* or *attending*:

| | Who | Where | What it records |
|---|---|---|---|
| **A trial** | The business's admin | Trials → *Book a trial* | A **booking**: this child is expected at this one lesson. No enrolment, no attendance |
| **An ongoing student** | The business's admin | Students → *Add student* | The child and an open enrolment in a class. No attendance: the coach marks them from then on |

Nobody else can do either: a parent cannot put a child on someone's roster, and neither
can a coach from another business.

*(implemented 2026-10-16)* **Both forms require the child's gender, and neither pre-selects one** — the same rule
as the parent's Add / Edit Child. Before this neither asked, so every admin-added child had none (27 on prod). For
those, and any child, the admin sets it from the student's row: **Actions → Profile → Set gender** (the button reads *Set
gender (not recorded)* when none is). A trial booked for a child already in SwimChapter asks nothing — they are on
file. Setting is audited; a gender is never cleared. *(implemented 2026-11-11)* **The database refuses a new child
without one too** — both the admin's add and the parent's Add Child (every mode, a claim included) are refused with
*a gender is required*; until then only the forms required it. Since 2026-12-23 no login can add a child any other way:
the direct table insert, which skipped the gender and duplicate checks, is closed to staff too. The column stays nullable: children created before
are filled via *Set gender*, never forced.

> **THE COACH CANNOT DO EITHER, AND THIS IS DELIBERATE** *(confirmed 2026-07-26)*.
> Trials are **arranged ahead of time, not walked in** — so the person who arranges them
> is the business's admin, at a desk, not the coach at the poolside. The coach account's
> only write path is **marking attendance**; the coach app calls no RPCs at all.
> A **private coach holds a tenant admin account anyway** (a private coach is a tenant of
> one, §4.3), so they arrange trials there — no capability is lost by withholding it from
> the coach role.
>
> The 2026-07-25 build did briefly ship an *"Add a walk-in"* form on the coach's attendance
> screen; it was removed the next session when a trial became a **booking**. The server-side
> RPC still accepts a coach caller, but no UI reaches it. **Don't restore a coach-side trial
> form** on the assumption the capability is missing — it was taken out on purpose.

An ongoing student is enrolled **from the day they are added**, so lessons taught before
that are neither expected of them nor billed. Capturing earlier weeks means the coach
marking those dates.

##### Who can see a booked trial *(added 2026-07-26)*

Because a trial is a booking and not an enrolment, a booked child has no class attached —
and every screen that reads "which class is this child in?" used to describe them as a
child **waiting to be placed in one**. That was false in three places at once, and the
admin one was actively dangerous:

- **The parent** was told *"the admin will assign your child soon."* Their lesson was
  already booked, at a known class on a known date, and the app was the only thing that
  knew. The child's card now reads **"Trial lesson booked — TestClass · Sat 2 Aug"**.
- **The coach** could not see a trial coming at all until the child arrived at the
  poolside. The class roster now lists **trials coming up**, deliberately as a separate
  panel rather than mixed into the roster: they are a guest for one lesson, and listing
  them among the enrolled would imply a weekly student.
- **The admin** was being *prompted* to break billing. Unassigned Children listed booked
  children as needing placement, and its Assign action creates an **active enrolment** —
  which makes the child expected at **every** lesson of that class from then on. A child
  who tries one lesson and never returns would then silently stop that class's month being
  billed, because unmarked attendance blocks generation with no override.
  Children with an **upcoming** trial are now excluded from that page; children whose
  trial has **passed** remain, because that is the real decision point — did they convert?
  Assigning a child who still has a live booking now explains the consequence and requires
  a second press.
- **Converting a trial now has a home on the Trials page itself** *(implemented 2026-08-17)*.
  Each row in the *past — needs marking* list carries a **Convert to enrolled** action beside
  Cancel, so the admin no longer has to leave for Unassigned Children to place a child who
  just tried the class. It enrols them into **the class they tried**, reusing the same guarded
  insert Unassigned Children performs, and it carries the same two safeguards: the modal warns
  that enrolling makes the child **expected every week**, and if the child *also* has a still
  upcoming trial booked, the action explains that the unmarked booking will block invoicing and
  requires a second press. The converted trial lesson **stays on the needs-marking list** — it
  is still unmarked and still holds the month open; converting is not marking.

##### A trial is a booking, not attendance *(corrected 2026-07-25)*

Booking says one thing: **this child is expected at this lesson.** Nothing about the
outcome is claimed, because nothing is known yet — they may turn up, not turn up, or the
lesson may be rained off. On the day the coach marks them **exactly like any other
student**, and the status they choose is what decides whether anything is charged.

The first version of this got all three parts wrong: the *coach* created the trial, it was
recorded as an enrolment, and it wrote an attendance row saying "paid trial" in advance.
That made booking ahead impossible — which is the ordinary case, since trials are arranged
days beforehand — and asserted an outcome nobody had observed.

**A trial is not an enrolment**, and the child is expected at that one lesson only. They
appear on the coach's roster for that date and no other, and a booking can be cancelled if
the trial falls through.

**Trials are arranged by the business's admin, not the coach.** At a school they always
were; a private coach is their own admin, so nothing changes for them. The coach's job is
marking.

**A child already in a class cannot be booked for a trial**, nor one whose family holds a
prepaid package — a trial is for someone who has not started. A family who *left* can
trial again, possibly in a different class.

**An unmarked trial holds the billing month open**, like any unmarked lesson (§7.7). A
paid trial nobody recorded is lost money, so the remedy is the usual one: mark it —
including *absent* if they did not come — or cancel the booking.

##### What a paid trial costs *(implemented 2026-07-25)*

Each **class type** (the class category of §7.16) carries its own trial price, set on **Settings → Class types** *(2026-12-22)* by a role with Pricing Edit, so a private trial can cost
more than a group one. A category with no price set charges the class's own lesson price,
which is what happened before this existed — so a business that never sets one is
unaffected. A *free* trial is free: it is an attendance status, not a price.

Search and filter upcoming trials by child, class, date and marking status. The total covers all upcoming bookings. Class types with no trial price are named at the top, with a link to set them.

Trial prices are **effective-dated**: changing one applies from that day forward, can be done once a day, and never
re-values a lesson already taught. This matters because invoices are generated up to five
weeks after a lesson (§5.5), so a price edited on the 3rd would otherwise silently change
what was owed for the whole previous month — the same failure §7.3 and §7.7 record.

*(Known limit: two classes in the same category cannot trial at different prices. The
categories are the business's own, so the answer is usually another category.)*

*(Deliberately not built: booking a trial for someone with no class in mind. A trial is
of a specific lesson — that is what makes it markable and what gives it a price.)*

#### Claiming: the parent adopts the record, nothing is transferred

When the parent finally has an account, the child they already have **is** their child —
the attendance, the class history and any invoicing all stay attached to the same record.
Nothing is copied or migrated, which is what makes this safe.

The admin invites them by email from the Students page. The parent sets a password and
finds their child already there, with everything the coach has recorded. If the parent
already has a SwimChapter account (a second child at the same school, say) the child is
simply added to it.

*(Implemented 2026-08-14: the child's NAME is the one field the coach's record often does
not hold correctly — a coach adds a placeholder ("Anya (big)") before the parent provides
the real name, and approving a claim previously never applied the parent's name, so the
roster kept the placeholder. Now at approval the admin sees the parent's typed name beside
the roster name and applies it in one step: the parent's name is **pre-selected when they
CONFIRMED** the child is theirs, and the **current name is kept when they were UNSURE** — a
blind approve must not overwrite a coach's name with an unverified guess. The admin can also
**rename any child at any time from the Students page**, the only sanctioned way to change a
name. A rename is refused if it would duplicate another active child's name + date of birth,
and it never rewrites a name on an invoice already issued (§7.7).)*

*(Deliberately not built in this release: parents finding their own child by registering
independently. That needs matching one family's details against another's, and a way to
prove the child is theirs — see `BACKLOG.md`. Until then a parent who registers on their
own may create a duplicate, which the admin resolves.)*

#### A lesson nobody can be billed for holds the month open

A billable lesson attended by a child with no parent account **cannot be invoiced** —
there is nobody to invoice. SwimChapter therefore refuses to **close** that billing month
(§7.7), names the children responsible, and offers the remedy on the same screen.

Without this the month would close over those lessons and they could never be billed at
all — not even after the parent registered, because a closed month is never reopened. It
is the same silent, permanent underbill that §7.7 records twice before.

The month is released in one of two ways:

| | What it means |
|---|---|
| **Invite the parent** | The preferred one. The lessons then bill normally and nothing is lost. |
| **Record it as settled** | The money was taken outside SwimChapter (a PayNow transfer straight to the business), or is not being collected. |

A settlement records **how much** and **up to which date**, so a lesson taught afterwards
still has to be decided on its own merits rather than being covered by an earlier
decision. It can be reversed, because a family who reappears two months after being
written off must be recoverable. Recording one is the **admin's** decision, not the
coach's — though a coach marking a lesson as a *paid* trial is what tells the admin there
is money to account for.

#### A lesson recorded into an already-billed month is reported, and settled *(2026-08-12)*

The hold-the-month-open net above only catches lessons that exist **when the month is
billed**. A lesson can also enter a month *after* it is sealed — a backdated enrolment for
a family that registered after billing (the marking window deliberately reopens a billed
month, §7.6), a backdated make-up or trial, or an absent→present correction (the reverse
direction auto-issues a credit note; this one is silent). The seal is final by design, so
no invoice can ever include such a lesson — and refusing to record it was considered and
rejected: a teaching record is not only a billing record.

Instead the lesson records normally and a **standing report** on the admin's Invoices
page lists every billable lesson sitting inside a sealed month that no invoice line
covers and no live settlement clears — one line per child per month, with the lesson
count and date range. The **Invoices tab and the Billing section carry a count badge** whenever
lines exist, because the report only renders on a page an admin who is not billing may
not visit for weeks. Each line persists until the admin records what happened to the
money, using the same settlement instrument as above (*paid outside SwimChapter* with the
amount, or *write off*). *(implemented 2026-12-25)* A settlement covers only the lessons it settled: those in that line,
and earlier ones in months not billed yet. An earlier lesson marked Present or added later is listed again and decided
deliberately, never billed by itself. Settling one month doesn't clear another month's line. The report is a
database function (`unbilled_sealed_lessons`), deliberately **counts and dates only** —
pricing lives in the billing engine, and a second implementation could silently disagree
with it. There is deliberately **no bulk settle**, mirroring the modal above.

*(2027-01-01)* The report is read again after every Generate. It says when it is checking, when the check failed (with **Try again**) and when there
are no such lessons, so a failed check never looks like none.

*(Revenue totals are the accounting page's: §7.23.)*

#### A trial that doesn't convert

The child is marked **inactive** (§7.14), exactly like any student who leaves. They are
**not deleted**: the coach was paid for teaching that lesson (§7.13), and deleting the
attendance would destroy the basis for a payout that may already have been made.

---

### 7.18 Parents Claiming Their Own Child *(implemented 2026-07-26)*

§7.17 covers the case where the **admin invites** the parent: the link is asserted by
someone who knows it is right, and there is nothing to get wrong. This covers the other
direction — the parent registers on their own first, opens Add Child, and types the name
of a child their coach put on the roster weeks ago.

Before this, that produced a **second student record with none of the attendance**. The
original kept holding the billing month open with nobody to bill, the duplicate
accumulated nothing, and nothing in the product mentioned either fact. The remedy was SQL.

#### What the parent sees

Add Child confirms the details back first — name, date of birth, gender — because a
child's profile **cannot be deleted**, only set inactive (§7.14), so a typo is something
the family lives with. It then checks the roster **before it creates anything**. If a
child there looks like the one being added, the parent is asked — not told:

> **Is this your child?**
> Your coach may have already added your child.
> *Ethan T. W. M. — Saturday Beginners on Sat 11 Jul*
>
> [ Yes, that's my child ] [ I'm not sure ] [ No, add them as a new child ]

- The candidate is **masked** — first name, then initials. The parent has already typed a
  matching name, so the given name is close to information they supplied; the family name
  is not. **The masking is done in the database**, so a full name never reaches the app.
- The lesson detail is deliberate: it is what a real parent can check and a guesser cannot.
- **Yes** and **I'm not sure** both send a request to the business's admin. **Neither
  attaches the child.** A wrong link would hand a stranger a family's attendance and
  billing history, and the parent's own certainty cannot price that risk.
- **No** creates the child exactly as entered. The parent may well be right.
- While a request is waiting, that parent **cannot re-add that child** — otherwise tapping
  Save again would walk straight round the question. Their home screen shows how long it
  has been waiting and what to do about it.

#### What counts as a match *(revised 2026-07-26, after live testing)*

A candidate is only ever offered when a signal already points at it, and the signals are
**ranked alternatives** — the first that fires wins, and a missing one never blocks the
next:

| Rank | Signal | Why it is where it is |
|---|---|---|
| 1 | The parent's **email** matches the address the coach recorded | Exact and unique — it is the address they sign in with |
| 2 | The parent's **phone** matches the number the coach recorded | Independent of how the name is written; compared on the complete international number, including the calling code |
| 3 | **Name + date of birth** both match | |
| 4 | **Name** alone — the given name, or two matching name parts | Last resort |

**The contact number is required when the admin books a trial or adds a student**, precisely
so ranks 1–2 do the work. A name is written many ways — "Ethan Tan Ah Beng" and "Tan Ah
Beng Ethan" are one child, as are a nickname and a full name — and matching on it is
guessing at a string. A contact detail is not a guess.

Name matching **stays** as the fallback, because every child added before this has no
contact details recorded at all, and removing it would strand exactly the records that
most need claiming.

Two refinements that stop the fallback being too eager:

- **A shared surname alone matches nothing.** In Singapore that would turn the prompt into
  a directory of the business's unclaimed children.
- **A conflicting date of birth disqualifies a name match** — two children called "Ethan
  Tan" born on different days are namesakes, not one child. A *missing* date is not a
  conflict, which matters because the coach-added child usually has none.
- **A conflicting phone does NOT disqualify it** — it only demotes it, and warns the
  admin. A phone is a fact about whoever brought the child, and a family has several: the
  mother's number taken at the poolside while the *father* registers is the ordinary case.
  Blocking there would mean a father could never claim his own child, silently.

#### What the admin sees

A **Parent requests** page (Students section), with a count badge on its tab. Each request shows what the
parent typed **next to** the record on the roster, because *"are these the same child?"*
cannot be answered from either alone — plus the parent's name, email and phone, and how
many lessons the candidate already has. Approving is a two-step confirm naming both
parties, and it silently closes any competing request on that child.

Every approval can be **undone**, until the child has been invoiced to that parent — and
undoing also **reverses what the approval wrote onto the child**. Approving fills a
missing date of birth, gender or notes from what the parent typed; an undo means the admin
decided this is *not* their child, so leaving that behind would keep a stranger's data on
another family's record — and would block the real parent, whose child now collides with
it on name + date of birth.

#### Duplicates that already exist

Two records that look like the same child are flagged on the **Students** page and can be
merged. The record holding the **history** always survives; the other is deleted, with its
contents written to the audit log first. Merging **refuses** when both records have
lessons recorded, or when the duplicate already appears on an invoice — those need a
person, not a button.

*(Implemented 2026-12-20)* When the kept record has no provisional phone, a merge pauses if
the duplicate’s number needs correction. An admin with Operations Edit can correct or
explicitly clear that provisional number, then review the pair again. The linked parent’s
profile stays unchanged. Resolve any pending claim on either record before transferring a
phone. A concurrent edit requires fresh review. The merge fills missing details even when
the records have the same name. An identity conflict with a third record cancels the merge.

*(Implemented 2026-08-14: the banner compares only rows in the **same parent situation** —
both un-claimed, or both linked to the **same** parent. A child a family has **claimed** is a
confirmed, distinct child and is never flagged against an un-claimed look-alike; that was a
false positive on shared first names in Singapore, e.g. two different "Anya"s. The case this
gives up — a coach placeholder that is really a registered family's child — is caught earlier
by the **claim flow**, which offers the un-claimed match to the parent at registration, and
now also at the moment of creation — see *Catching a duplicate before it is created* below.)*

#### Catching a duplicate before it is created *(implemented 2026-08-14)*

When the admin adds an unregistered child (Students → *Add student*), SwimChapter checks the
roster first and, if a possible duplicate is found, shows it and lets the admin decide —
*Add anyway* proceeds, or they close the dialog and find the child already on the roster.
The check is **advisory**: it never blocks the add, and it fails open if it cannot run. An exact
collision is refused separately, by the database: the same name and date of birth, or the same name
with neither child having one (§5.1).

A child is surfaced when **either** the entered parent phone matches — the child's own
contact number, or a **claiming parent's account** number — **or** the name matches the
same rule the claim flow uses. Phone matches are shown first and separately from same-name
matches, because a shared phone is the stronger signal; a name coincidence is the weaker.
Both **active and inactive** children are checked — a family that left and returns is the
commonest silent duplicate. Matches are shown with the child's **full name** and who has
claimed them (the admin is looking at their own business, so nothing is masked).

A phone match **never blocks** the add: siblings share a parent's phone, so this is a
prompt, not a refusal. The warning exists because the *Duplicates that already exist* banner
above deliberately stops comparing a claimed child against an un-claimed look-alike — so a
placeholder created for a family that is already registered would otherwise have no
automatic net once created.

### 7.19 The Parent's Contact Details *(implemented 2026-07-26)*

§7.18 makes a child's **contact number and email the two strongest signals** for matching
them to their parent's account. Nothing could change them. A child added with a wrong
number could never be matched by phone, and the remedy was SQL — while production already
held a real child whose stored number was `964`, too short for `normalize_phone()` to use
at all, with nobody told.

The admin's **Students** page gives every child a **Contact details** action. What it shows
depends on whether the child has been claimed, and the difference is the whole design.

#### Nobody has claimed this child yet — editable

The three details taken when the child was added — **the parent's name, phone and email** —
are editable. They are the parent's details recorded on the child's row; a child has no
phone or email of their own anywhere in this product.

The name is worth recording even though nothing computes with it: it answers *whose* number
this is — a parent, a grandparent, the helper who brought them. It is also the only place
that value can be set, since neither *Add a student* nor *Book a trial* asks for it.

#### The family has an account — name and phone editable *(implemented 2026-11-18)*

Once a parent holds an account, their contact details live on their own profile. The admin sees the one account linked to the student (§5.1).

*Until 2026-11-18 this was read-only*, on the reasoning that the family maintains it in the
app. A tenant admin reported the cost: *"once a parent is linked to a child, if key information
is entered wrongly, we may need to delete the whole child record and recreate it."* So now:

- **Name and phone are editable** per parent, and saving writes **the parent's own profile** —
  never a second copy on the child's row (the stale-duplicate fault that removed `students.age`).
  A parent is global to SwimChapter, so the correction shows in **every business the family
  belongs to**; the screen says so. Audited against the editing business.
- **The email is NOT editable.** It is the parent's login; they change it in the app under
  *Profile → Contact Details*, and the screen says where.
- **Unlink a wrong parent** — *"Wrong parent? Unlink from this child"*, confirmed inline. Refused
  once **that parent has been billed for that child** (an invoice line, or a package draw) — the
  fix then is a credit note. A link made by an approved claim is undone exactly as *Undo this
  link* on Parent Requests does it, reverting what the claim filled in. Unlinking the last parent
  leaves the child unclaimed, and their lessons show as unclaimed when the month is billed.
- **Locked under a pending claim** by that parent at this business, for the reason below.

The **child's** details are all editable from the row's Actions too: *Rename*, *Gender*, and
*Date of birth* *(implemented 2026-11-18 — refuses a future date and a name + DOB that would
duplicate another active child; an emptied field clears it)*.

#### A claim is pending — locked

When a parent is currently claiming this child, the details are **shown but frozen**, with a
link to the Parent Requests queue. The claim records *why* the candidate was offered at the
moment it was raised (§7.18). Editing the number underneath it would leave the admin
approving on a reason that had quietly stopped being true — and an approved link cannot be
undone once the child has been invoiced.

#### Checking the number

*(Implemented 2026-12-20)* Registration, invitations, profile edits, staff setup, student contacts and trials accept international numbers. Singapore (+65) is selected initially. Search the flag picker by name or calling code, then enter the local number. Pasting a full international number selects its country when recognised. Mobile uses a bottom sheet and admin uses a dropdown.

The forms validate new or changed numbers for the chosen country and save E.164. *(Implemented 2026-12-20)* Singapore contacts must be valid eight-digit numbers starting with 3, 6, 8 or 9. Longer Singapore service numbers are refused. Valid international numbers remain supported. Name-only edits preserve the original phone. *(Implemented 2026-12-20)* The database checks new and changed profile and provisional numbers, including direct writes. It requires a plus sign followed by 7–15 digits with a nonzero first digit. Singapore numbers must have eight digits after +65 and start with 3, 6, 8 or 9. The apps check numbering plans. If a previous browser tab submits a local number, refresh and retry the edit. Optional contacts can still be cleared. A failed phone save after signup or staff creation identifies the existing account so users avoid creating it again. Contact Details distinguishes a failed profile save from a failed address save. A phone remains required at parent registration, Add a student and Book a trial for a new child. Existing incomplete contacts may be left unchanged. PayNow retains its Singapore rules. Family matching and duplicate detection use the full normalised number. International WhatsApp destinations use digits only. The Family tab flags numbers the app cannot validate. Check the number with the family before correcting it. The WhatsApp queue skips these records. A name-only match still needs manual review when there is no usable phone evidence.

---

### 7.20 Make-up Classes *(implemented 2026-08-02)*

A missed lesson (rain, coach cancellation, a parent cancelling — all marked with a
non-billable status) bills nothing and is otherwise simply gone. For an ad-hoc family
that is the whole answer: pay only for lessons taken. For a **package** family it is
not — the package count sits unspent while the expiry date approaches. A make-up is the
recourse: the **business's admin** books an enrolled child into **one lesson of another
class in the same category**, same coach or a different one.

**The model is a guest pass, deliberately.** A make-up booking is not tied to a specific
missed lesson and there is no miss-redemption ledger — the admin decides who deserves
one. It is a **booking, never an enrolment** (`makeup_bookings`, the `trial_bookings`
shape): the child is expected at that ONE lesson, appears on the host coach's roster and
marking screen for that date with a *Make-up* chip, and an **unmarked make-up holds the
billing month open** exactly as a trial does. The trial refusals invert: a trial child
must not be enrolled; a make-up child must be (active, actively enrolled).

**Also bookable from the Attendance page** *(implemented 2026-08-17)*: an absent or
cancelled row carries a **Book make-up** action, so the natural moment — looking at the miss
— is an entry point. The row already knows the child and the class they missed, so that class
is the home the make-up replaces (no home-class question), and the modal asks only for the
host class and date; the booking still lands on `makeup_bookings` and shows on the Make-ups
page, which stays the primary home (a booking you cannot see is forgotten). The action shows
**only on the child's own enrolled class** — a guest row (a trial, or another child's make-up)
carries the *host* class, not an enrolment, so seeding a make-up from it would be refused.

**Booked by the admin, from the Make-ups page** (the Trials mirror, including its
"Past — needs marking" list). Upcoming bookings support search, filters, sorting and paging across all visible bookings. If package expiry cannot be checked, the form warns without blocking booking. The form is child-first — one search box finds the child
by **their name or their class's name** (a dropdown stops working at a few dozen
children; the admin often knows the class, not the spelling — and the search matches
**any** of their classes, not just the first), then the child's home class decides the
category, and the class list offers same-category classes *minus every class the child
is in*. **Which class is "home" is asked, not guessed, once a child has more than one**
*(implemented 2026-08-11)*: it is snapshotted onto the booking and therefore decides both
the price and the package category, so a derived answer would have been an arbitrary one.
A child with a single class is not asked. *(implemented 2026-12-23)* On Make-ups and Trials, a name two children share shows the birthday beside
it, or "no birthday", in the booking search, the lists and Convert. Until all the children have loaded, only a name repeated among the bookings gets one. *(implemented 2026-12-24)* The lesson page, Record a sale and Change child show the birthday the same
way. Coaches, families and admins who share a name show their email wherever one is picked: class forms, Assign class, substitutes, sales, new owner and the Calendar's coach filter. *(implemented 2026-12-22)* Every admin class picker
(Make-ups, Attendance make-ups, Trials, Add student, Add class and Substitutes) lists classes
alphabetically and adds weekday and start time to repeated titles. Substitutes also adds the
coach if those still match. The Attendance dialog names the missed class the same way. Classes that still look identical, including when assigning an
unassigned child, cannot be chosen until their titles are distinct. Other classes stay available, except on the
lesson page, where the booking pauses (§7.6). The
date list is the host's real lesson days plus any admin-scheduled off-schedule session
(`book_makeup()` accepts those — an existing session proves the lesson is real). Every
refusal lives in the RPC, not the screen: unenrolled or inactive child, inactive host
class, cross-category, **any class the child is already in** ("use Extra lesson instead" —
which is how a **private-category** make-up is done, since there is no other private class
to guest into), a home class the child is not actually in, a missing home class where the
child has several, a date the class doesn't meet, a date inside an already-billed month, a
duplicate live slot.
**The refusal is EVERY class the child attends, not merely the one named as home**
*(2026-08-11)* — and that is not a billing rule. Enrolment wins over a stray booking
(below), so booking a make-up into the child's *other* class prices perfectly correctly as
a member; what it does is **silently void the make-up**, because the child attends the
lesson they were already attending, receives nothing replacing the one they missed, and the
Make-ups page reports the booking as arranged. A child who is already in every class of
their kind therefore has no make-up host at all, and the booking form says so and points at
Extra lesson — see `BACKLOG.md` for the gap that reveals. Cancelling is soft, and a cancelled slot can be re-booked.

**What it costs follows who the family is, with two snapshots on the booking (§7.45):**

- A **package** family's attended make-up **draws from the package** at its locked rate —
  the engine matches the booking's snapshotted *category*, so re-tagging the host class
  later cannot detach the draw. This is the whole point: the count clears before expiry.
- An **ad-hoc** family pays the child's **own (home) class rate**, effective-dated on the
  make-up's own date — the make-up replaces their missed lesson, so their usual price
  applies, not the host's. The booking snapshots the *home class id* (not the rate
  number), so a later rate correction still flows through and a deactivated home class
  still prices.
- The invoice line carries the host class title suffixed **"(make-up)"**, so a
  host-class line at a home-class price explains itself.
- A guest marked absent (or rained off) bills nothing, as ever. A child enrolled in the
  host class on that date prices as a member — enrolment wins over a stray booking.

**Who sees it:** the parent's home card announces *"Make-up lesson booked — class ·
date"* **in addition to** the weekly class block; the host coach's roster shows a
*"Make-ups coming up"* panel and their class counts never treat the guest as a member;
the admin's invoice pre-flight counts the booking exactly as the engine's gate does.
Booking-level visibility follows the trials rule (the business, the host class's coach,
the child's own parent) — and `coach_serves_student()` was widened so a host coach can
read a guest's *name* (which also closed the same latent gap for trial guests).

### 7.21 Fee-Free Payment Collection *(Phase 1 implemented 2026-08-02)*

SwimChapter never sits in the money path: a parent pays the business's own PayNow account
directly, and no gateway takes a percentage. What the product supplies is
**identification** — knowing who paid for what — built from three pieces
(design record: `docs/design/PAYMENT_COLLECTION_DESIGN.md`):

- **Every invoice carries a reference number** — `INV-YYYY-NNNN`, numbered within the
  business (same per-tenant scheme and volume-leak rationale as credit notes, §9.17),
  the year taken from the invoice's **own billing month**, never the clock. Assigned by
  a database trigger on insert; the billing engine is untouched. References and tokens
  are pinned — not client-writable.
  *(implemented 2026-08-02)* **The reference is what the parent app shows too**, on both
  the invoice list and the invoice detail. Those two screens printed a fragment of the
  row's UUID (`Invoice #3F2B8C1A`) while the QR, the WhatsApp reminder, the public page
  and the parent's own bank statement all carried `INV-2026-0001` — so a parent comparing
  the app against their payment saw two different numbers for one invoice. One shared
  helper renders it, falling back to the old fragment only for rows that predate the
  trigger.
- **A dynamic PayNow QR per invoice.** The business's admin enters a **UEN or mobile
  number** once (Settings → *Invoices and PayNow*; UEN preferred when both — a
  corporate account is guaranteed to receive the reference on its statement, a personal
  mobile proxy is best-effort and the copy never promises it). Every outstanding
  invoice then renders an EMVCo QR with the **amount and reference locked in**,
  computed client-side (`SwimChapterApp/lib/paynow.ts`, pinned to an independent
  generator's test vector). The generator **throws on dubious input** rather than
  encode a wrong-but-scannable QR.
  *(implemented 2026-08-09)* **A package request now gets the same QR** — see §7.16 —
  and phones draw it in the app. *(2027-01-01)* The uploaded picture that used to stand in for it is gone (§7.10).
  *(2027-01-01)* **The format.** A UEN is 8 digits and a letter, a year with 5 digits and a letter, or T, S or R with 2 digits, 2 letters,
  4 digits and a letter, as the tax authority publishes. PayNow's 3 extra letters or digits after a UEN are accepted. A mistyped digit can
  still have a valid format, so only the test QR shows that the account is the school's.
  *(implemented 2026-08-09)* **The no-QR state is payable rather than a dead end.**
  When neither QR can be produced but the business has a PayNow ID, the parent's screen
  shows that **ID, the amount and the reference as selectable text** under *"Transfer to
  this PayNow ID"* — the flow every SwimChapter parent used before 2026-08-02. *(2027-01-01)* The public invoice
  and package pages do the same. They used to say *not found*. A business
  that has genuinely configured nothing gets distinct copy naming the fix (*"This
  business hasn't set up PayNow yet"*), replacing *"QR not uploaded yet. Contact your
  coach directly"*, which sent the parent to chase someone who might not be able to fix
  it.
- **A tokenized public invoice page** — `app.swimchapter.com/invoice/<128-bit token>`, no
  login, served by the `public-invoice` Edge Function (deliberately not an anon RPC —
  §7.39). Shows business name, month, child **first names only**, amount, reference
  and the QR; a **Save QR image** button with a scan-from-gallery instruction covers
  the you-can't-scan-your-own-screen case; amount and reference are selectable text.
  Every link that doesn't match a bill returns one identical not-found response. *(2027-01-02)* The page then says the link no longer works, to ask the school for
  a new one and not to pay twice. A page that couldn't load says to check the connection and offers **Try again**. A database error still shows the first message ([BACKLOG](BACKLOG.md#say-try-again-when-the-database-is-down-on-a-payment-page--s-2027-01-02-launch-review)). Package links do the same. The page is where the
  WhatsApp reminder link lands.
  Links sent before the SwimChapter launch use `swimsync.sg` and still open there.
  *(implemented 2026-10-14, UI restyle 4.5/4.6 — on both public pages, invoice and package,
  every amount reads **`S$`** (it was a bare `$`); **Save QR image** is the one primary
  button and **I've paid** a text link beneath it; a claim shows a blue acknowledgement
  panel, Paid / Active a green one. The not-found page is no longer a dead end: it offers
  **Sign in to SwimChapter**, a link the parent presses — not a redirect)*
- **WhatsApp reminders, by click-to-chat** *(Phase 2, implemented 2026-08-02)*. Every
  outstanding invoice row has a **WhatsApp** button: it opens a pre-filled chat
  (wa.me — free, ToS-compliant; the fixed message carries business name, children,
  month, amount, reference and the tokenized link) and **the admin presses Send** —
  that press is WhatsApp's anti-spam boundary, and the product never automates past it
  (unofficial bridges risk banning the coach's own number; one-click bulk is the
  Cloud API backlog item). A **WhatsApp reminders** queue works down every unpaid
  invoice, except where the parent says they paid *(2026-12-25)*: never-contacted parents first, then oldest stamp; each click opens the next
  chat. The stamp, behind the row's ⓘ *(2026-12-19)*, deliberately reads **"chat opened"**, never "reminded" — opening a
  chat is not proof a message was sent, so rows never leave the queue until paid. A
  parent with no usable phone number is a **visible "no number" state** with an explanation, never a broken link. A **Copy link** action copies the
  invoice's public URL for any other channel (a "link copied" line confirms it). *(since
  2026-11-18 WhatsApp and Copy link sit in the row's "…" menu, and a failed Mark paid says why in that row. Since
  2026-12-23 the row's one button follows its status: **Mark paid**, **Confirm payment** when the family says they paid,
  even if overdue, or **Send reminder** when it is overdue and has a phone number. Mark paid is then in the "…" menu.
  Since 2026-12-25 Mark paid and Confirm payment ask first, with the parent, amount and month.)*

- **"I've paid" → confirm** *(Phase 3, implemented 2026-08-02; the in-app LIST surface
  added 2026-08-08)*. The parent taps **I've paid** — on the tokenized page (sessionless,
  via the edge function), or in the app on **either the invoice list or the invoice
  detail** (`claim_invoice_paid()` RPC) — which records a **timestamped
  claim, never a status change**; claiming twice keeps the first timestamp. The admin
  sees the row's status tag read **Claimed** (blue — *implemented 2026-10-11*; it read *Outstanding*
  before), with *"Parent says paid <date>"* behind the ⓘ beside it *(2026-12-19)*, and a **Claimed** filter (outstanding + claimed —
  the rows to check against the bank first). Confirmation goes through **one RPC for
  every client**, `confirm_invoice_paid()` — gate identical to the `invoices_update`
  policy — which writes `status`/`paid_at`/`paid_marked_by` **and** the
  `payment_records` audit row atomically. (Before this, the admin panel's mark-paid
  wrote no audit fields at all and the coach app wrote them non-atomically; the direct
  update paths are deleted.)

Parents with accounts see the same dynamic QR on the in-app PayNow screen, on the web and on phones.

### 7.22 Admin Calendar *(implemented 2026-08-19)*

SwimChapter shall show the tenant admin **every lesson of every coach** on one calendar, so the
admin can see at a glance which class at a given time has a free slot for a make-up.

- **Admin panel → Calendar** (`/calendar`): **Day / Week / Month / List** views, **Today**,
  ‹ ›, a **Location** filter (the business's managed locations, §7.24) and a **Coach** filter
  (who *teaches* the lesson, i.e. the substitute when there is one).
- **What a lesson is.** The weekday pattern of every class ∪ every existing `lesson_sessions`
  row in the range (so extra lessons show and future lessons show before anyone marks them), minus
  dates on/after a retired class's SGT retirement date. **The calendar never creates a lesson
  row** — it is read-only; writing happens on the lesson page (§7.6).
- **The card** carries the class **colour** (§7.3), the class title, the **coach** (a substitute
  is named and marked **(Sub)** in red — the money axis, never `classes.coach_id`), and the count
  **`enrolled+guests/max`** following the `2+1` roster convention: enrolled on that date by
  enrolment span, plus uncancelled trial and make-up guests booked into that lesson, over the
  class's capacity (its own, else the category default; no suffix when unlimited). *(2026-08-20)*
  This same count is now the **guard's** number — the figure the booking/enrolment refusal reports
  (§7.3). **The count is the billing gate's expected set by construction** — it is computed by the same
  `expectedStudentsOn` the invoice engine uses, so a slot the calendar calls free is one the gate
  agrees is free. A full class reads red + **FULL**. Month cards show the name only.
- **State on the card:** *To mark* = a past lesson with nothing marked, *2/5 marked* = partly marked, ✓ = fully marked, faded = cancelled or
  a public holiday, *Extra* = off-schedule.
- **Hover** shows the roster — every expected child with their attendance glyph (✓ present,
  ✗ absent, ~ cancelled, T trial, H holiday, ○ unmarked) and *trial* / *make-up* chips. **Click
  pins** the tooltip (keyboard/touch reachable; Escape unpins); **double-click** (or Enter) opens
  the lesson page `/lessons/[classId]/[date]`.
- *(rebuilt 2026-12-23)* **A class name is never cut off**; what doesn't fit is in the details on hover, or on Space from the keyboard.
  **Week** is a column per day with each lesson's name, time and coach. **Month** shows the name only, three lessons per day and `+N more`; the
  day number jumps to that day. **Day** is an hour grid from the first lesson to the last, with concurrent lessons side by side. **List**
  covers seven days with each lesson's children and a places bar. Weeks start on **Monday**.
- The view, date and filters live in the URL, so refresh/back keep position; **Today** is
  computed when pressed, never stored (§7.95).
- **Double-click → the lesson page** (§7.6 *The admin marks attendance on the lesson page*),
  where attendance, the substitute and guest bookings are changed. The **Lessons** page
  (*Lessons to mark*, beside Calendar in the Schedule section) is the list form of the same data: one table with class, time, coach,
  location, places, how many are marked, and **Mark** *(2026-12-23)*. It opens on *Need marking* when
  any lesson needs it, and on the week otherwise or when the address asks for one *(2026-12-22)*. The
  read-only attendance audit lives under **Reports → Attendance** (with Change history).

### 7.23 Owner-only Accounting *(implemented 2026-08-23)*

SwimChapter tracked money **in** (invoices) and money **out** (coach wages, §7.13) but never
summed either into "what did the business make this month?". The Accounting page
(Admin → Reports → **Accounting**) is that single answer, for **one closed month at a time**.

**The Accounting area.** *(implemented 2026-09-27 — was owner-only)* The figures are visible
to the owner and to any co-admin whose role includes **Accounting** (none of the four
starting roles except Full admin does). The two RPCs (`accounting_months`,
`accounting_summary`) **refuse everyone else server-side** — the page's hiding is honesty,
the server is the boundary.

**Accrual basis** (decided 2026-08-16): revenue is what was *issued for* the month, not cash
received. Four figures per month:

- **Revenue** = each invoice's `net_amount` **minus** its `balance_adjustment` (a prior
  month's debit folded onto this month's invoice is not this month's earning), **plus** live
  `paid_outside` settlements covering the month, **plus package purchases paid that month**. A
  **breakdown** (gross − packages applied − credit − prior-month debit = invoiced; + settlements
  + packages sold = revenue) makes any figure auditable.
- **Package revenue is cash-basis** *(implemented 2026-09-27)* — a deliberate exception to the
  accrual basis: a package counts **once**, in the Singapore month it was **paid** (confirmed),
  at what the family actually paid (`amount_payable`, after any referral discount). A package
  paid then cancelled still counts in its paid month. Lessons later drawn from it stay out of
  invoiced revenue (*− Packages applied*), so nothing counts twice. The page says so under the
  breakdown. A confirmation date cannot be back-dated by the app — it is always the moment of
  confirming — so package revenue never lands in a closed month.
- **Package refunds** *(implemented 2026-09-27)* are the mirror: a recorded refund (§7.16)
  comes **off** Revenue in the month it was **paid out** (its own *− Package refunds* line),
  and a reversed one never counts. A month with little else can therefore show a negative
  Revenue — that is the real figure, not an error.
- **Outstanding** = the month's still-unpaid invoices (raw `net_amount`, the same definition
  the Invoices page uses); it legitimately changes over time as invoices get paid.
- **Paid and Outstanding on the Invoices bar** *(implemented 2026-12-23)*: the bar is solid as far as families have paid and
  light for the rest, with both amounts under it. An earlier month's debt counts in both amounts but not in the Invoices
  figure, so in such a month the two can add up to more than it, and a note says how much debt was added (before any credit).
  The bar's length is always the Invoices figure. A month where nothing was payable (no invoices, or all covered by credit)
  shows an empty bar and no amounts.
- **Wages** = accrued cost of lessons **taught** that month (a period's own payout items plus
  corrections reallocated to it by `original_period`).
- **Net** = Revenue − Wages.

**Never a partial figure.** Only **closed** (billing-sealed) months are offered, and the
summary RPC refuses an unsealed month outright. Wages are **withheld** (shown as *Run coach
payouts to see*, not a number) whenever a rated coach has no payout run for the month —
because a partial wage sum would silently overstate Net. A month whose payouts are still
**draft** shows the figure with a *may change* note. A business with no rated coach (the
private-coach case) shows Wages S$0 and Net = Revenue.

---

### 7.24 Locations *(implemented 2026-08-24)*

A business's locations are a **managed entity**, not free text on each class. Admin →
**Locations** is a CRUD list (like Levels §7.15): each location has a **name** (unique per
business), an optional **address**, optional **notes** (parking, which gate), and a sort
order. Every class is set to one location from this list on the class form, rather than a
typist re-inventing "Clementi" vs "Clementi SC".

Admins can search the full list by name, address or notes and combine filters across all five data columns. The Classes column counts active classes. New locations default to the next order number across all unarchived locations, even when some are hidden by filters.

**Where it shows.** The admin **Classes** list, **Calendar** and **Lessons** all filter by
location; the **coach app** filters their classes and week by location (a chip row that
appears only when they teach at more than one). A **parent** sees the location **name,
address and notes** on their child's detail — so they know where to go — but does not filter
(their classes are almost always at one place). *(implemented 2026-12-17)* When the location has an address,
**Open in Maps** under it opens Google Maps at that address; with no address there is no link.

**Delete means archive.** A location an **active** class still uses cannot be removed (the
database refuses it, not just the page); removing one only **retired** classes hold
**archives** it — gone from the list and every picker, but kept so those retired classes keep
a valid location and reactivating one never breaks. An archived name can be reused.

**Required.** Every class has a location (there is no "unassigned"), so a business creates at
least one before its first class. Migrated from the previous free-text `location_name`, which
is retained as an internal mirror during roll-out.

---

## 8. Non-Functional Requirements

### 8.1 Platform

- Mobile app for iOS and Android (SwimChapter mobile)
- Simple web admin panel (SwimChapter Admin)
- English only for MVP

### 8.2 Security

- Role-based access control is mandatory across all SwimChapter features
- Parents must only see their own linked children and related invoices/credit notes
- Coaches must only see their own classes and assigned students
- Superadmin has full operational access
- User data must be stored securely with secure password handling
- Sensitive actions (attendance edits, credit notes, payment marking) should be logged

### 8.3 Performance

- Attendance screen should load quickly enough for real-time use before or after class
- Invoice and credit note generation should complete reliably on the month's scheduled run day (§5.5)
- Parent app should show current attendance and invoice status without noticeable delay under MVP scale

### 8.4 Reliability

- Attendance data must not be lost after being submitted
- Billing must be reproducible from attendance records
- Credit notes must be immutable and auditable
- Payment status updates and assignment changes must persist immediately

---

## 9. Data Model

Below is the detailed SwimChapter MVP entity structure with field-level definitions.

### 9.1 Profiles

*Core user account for all SwimChapter user types.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **email** | String | Yes | Unique login email |
| **password_hash** | String | Yes | Hashed password |
| **role** | Enum | Yes | *(implemented)* parent \| coach \| **tenant_admin** \| **platform_admin**. `superadmin` split in two (§4.3) and is retired by data, not by DDL |
| **tenant_id** | UUID (FK) | No | *(implemented)* The business this account belongs to. **NULL for parents** (global — a family may deal with several businesses) and for the platform admin (cross-tenant) |
| **full_name** | String | Yes | Display name |
| **phone** | String | No | Contact number |
| **is_active** | Boolean | Yes | Account active flag (default true) |
| **created_at** | Timestamp | Yes | Account creation timestamp |
| **updated_at** | Timestamp | Yes | Last update timestamp |

### 9.2 Coaches

*Coach-specific data extending Profiles.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **profile_id** | UUID (FK) | Yes | References Profiles.id |
| ~~**paynow_qr_url**~~ | ~~String~~ | — | *(implemented — **removed** 2026-07-19)* The payee is the **business's**, not the coach's: a school has one bank account, so an individual coach's QR would send the payment to the wrong person (§7.10). Copied to **`tenants.paynow_qr_url`** by the tenancy backfill (`20260718000600`) and dropped once the readers moved (`20260719000300`) |
| **bio** | Text | No | Optional coach bio or notes |
| **created_at** | Timestamp | Yes | Record creation timestamp |

### 9.3 Parents

*Parent-specific data extending Profiles.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **profile_id** | UUID (FK) | Yes | References Profiles.id |
| ~~**credit_balance**~~ | ~~Decimal~~ | — | *(implemented — moved)* Balances live on `parent_tenant_balances`, per (parent, business): credit never crosses businesses (§5.6) |
| **address** | String | No | *(implemented 2026-07-19)* Home address, free text. On `parents` rather than `profiles` — that table is shared with coaches and admins, and a home address is a parent-shaped fact |
| **postal_code** | String | No | *(implemented 2026-07-19)* Singapore 6-digit postal code. **TEXT, never an integer** — leading zeros are significant (`018956`) |
| **created_at** | Timestamp | Yes | Record creation timestamp |

### 9.4 Students

*Child/student profiles created by parents.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **full_name** | String | Yes | Child's full name |
| **date_of_birth** | Date | No | Date of birth |
| ~~**age**~~ | ~~Integer~~ | — | *(implemented — **removed** 2026-07-19)* Age is **derived from `date_of_birth` at read time** (`ageFromDob` in `lib/lessonDates.ts`), never stored. A stored integer beside the date it comes from is a second source of truth that goes stale the day after it is written — the same disease effective-dated pricing removed from money. Had zero readers when dropped |
| **gender** | Enum | No | male \| female \| other |
| ~~**swimming_ability**~~ | ~~Enum~~ | — | *(implemented — **removed** 2026-07-19)* Superseded by `level_id`. The fixed beginner/intermediate/advanced enum was never populated and was never the right shape — a level ladder is a business's own vocabulary. Leaving a permanently-NULL column beside a real one guarantees someone eventually writes to the wrong one |
| **level_id** | UUID (FK) | No | *(implemented)* The child's rung on their business's ladder (`tenant_levels`). Set by the business's admin; coaches have no write path to `students` by design. `ON DELETE SET NULL` — retiring a level unlevels students rather than deleting them |
| **notes** | Text | No | Optional notes from parent |
| **assignment_status** | Enum | Yes | *(implemented)* unassigned \| assigned (default unassigned). The `inactive` value was **removed** — activity is a separate axis, see §7.14 |
| **is_active** | Boolean | Yes | Still a customer of their business? (default true) — §7.14 |
| **inactivated_at** | Timestamp | No | *(implemented)* When they stopped attending. NULL while active, and NULL for children already inactive before this was added — that date was never recorded and is not guessable |
| **created_by** | UUID (FK) | No | References Profiles.id; defaults to the creating user. Lets a parent read the profile they just created before the ParentStudents link exists (RLS) |
| **created_at** | Timestamp | Yes | Record creation timestamp |
| **updated_at** | Timestamp | Yes | Last update timestamp |

### 9.5 ParentStudents

*(implemented)* A parent can have many students. Each student has zero or one linked parent account.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **parent_id** | UUID (FK) | Yes | References Parents.id |
| **student_id** | UUID (FK) | Yes | Unique. References Students.id |
| **created_at** | Timestamp | Yes | Link creation timestamp |

### 9.6 Classes

*Recurring weekly class definitions.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **coach_id** | UUID (FK) | Yes | References Coaches.id |
| **title** | String | Yes | Class name/title |
| **day_of_week** | Enum | Yes | monday–sunday |
| **start_time** | Time | Yes | Lesson start time |
| **end_time** | Time | Yes | Lesson end time |
| **location_name** | String | Yes | Pool or venue name |
| **location_address** | String | No | Optional full address |
| **price_per_lesson** | Decimal | Yes | Rate charged per lesson |
| **is_active** | Boolean | Yes | Active flag (default true) |
| **capacity** | Smallint | No | *(2026-08-19; enforced 2026-08-20)* Max students for this class; NULL = the category's `default_capacity` (NULL there = unlimited). A hard limit — a booking is refused when the lesson's expected set reaches it, an enrolment when the active roster does (§7.3) |
| **colour** | String | No | *(2026-08-19)* Calendar palette key (`sky`, `rose`, …), never hex; NULL = neutral |
| **created_at** | Timestamp | Yes | Record creation timestamp |
| **updated_at** | Timestamp | Yes | Last update timestamp |

### 9.7 StudentClassEnrolments

*Links a student to one active class.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **student_id** | UUID (FK) | Yes | References Students.id (unique active constraint) |
| **class_id** | UUID (FK) | Yes | References Classes.id |
| **enrolled_at** | Timestamp | Yes | Enrolment date |
| **unenrolled_at** | Timestamp | No | Unenrolment date (null = active) |
| **is_active** | Boolean | Yes | Active enrolment flag |

### 9.8 LessonSessions

*Individual dated lesson instances.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **class_id** | UUID (FK) | Yes | References Classes.id |
| **session_date** | Date | Yes | Calendar date of lesson |
| **start_time** | Time | Yes | Inherited from class |
| **end_time** | Time | Yes | Inherited from class |
| **status** | Enum | Yes | scheduled \| completed \| cancelled |
| **created_at** | Timestamp | Yes | Record creation timestamp |

### 9.9 Attendance

*Per-student attendance per lesson session.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **lesson_session_id** | UUID (FK) | Yes | References LessonSessions.id |
| **student_id** | UUID (FK) | Yes | References Students.id |
| **status** | Enum | Yes | present \| absent \| cancelled_rain \| cancelled_coach \| trial_paid \| trial_free |
| **marked_by** | UUID (FK) | Yes | References Profiles.id (who marked it) |
| **marked_at** | Timestamp | Yes | When attendance was recorded |
| **last_edited_by** | UUID (FK) | No | References Profiles.id (if edited) |
| **last_edited_at** | Timestamp | No | When attendance was last edited |
| **edit_reason** | Text | No | Optional reason for attendance edit |

### 9.10 Invoices

*Monthly invoice header per parent.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **parent_id** | UUID (FK) | Yes | References Parents.id |
| **billing_month** | String | Yes | YYYY-MM format (e.g. 2026-01) |
| **gross_amount** | Decimal | Yes | Total before credit deductions |
| **credit_applied** | Decimal | Yes | Credit note amount deducted (default 0.00) |
| **net_amount** | Decimal | Yes | Amount payable (gross minus credit) |
| **status** | Enum | Yes | outstanding \| paid |
| **generated_at** | Timestamp | Yes | When invoice was generated |
| **due_date** | Date | Yes | *(implemented 2026-11-12)* SGT generated date + the business's Days to pay; stored at creation, moved later only by `change_invoice_due_date()` (audited in `invoice_due_date_changes`). Overdue = outstanding and past it (computed, `is_overdue`) |
| **paid_at** | Timestamp | No | When marked as paid |
| **paid_marked_by** | UUID (FK) | No | References Profiles.id |
| **not_received_at** | Timestamp | No | *(implemented 2026-12-24)* When an admin answered *Not received* (§7.9). Emptied by a new claim or a payment. `parent_packages` has the same column |

### 9.11 InvoiceItems

*Individual lesson-level billed line items.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **invoice_id** | UUID (FK) | Yes | References Invoices.id |
| **student_id** | UUID (FK) | Yes | References Students.id |
| **lesson_session_id** | UUID (FK) | Yes | References LessonSessions.id |
| **attendance_status** | Enum | Yes | Billable status at time of invoicing |
| **amount** | Decimal | Yes | Lesson rate charged |
| **class_title** | String | Yes | Snapshot of class name |
| **session_date** | Date | Yes | Snapshot of lesson date |

### 9.12 CreditNotes

*Credit notes issued for post-invoice attendance corrections.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **reference_number** | String | Yes | Unique ref (e.g. CN-2026-0001) |
| **parent_id** | UUID (FK) | Yes | References Parents.id |
| **student_id** | UUID (FK) | Yes | References Students.id |
| **invoice_id** | UUID (FK) | Yes | References original Invoices.id |
| **invoice_item_id** | UUID (FK) | Yes | References original InvoiceItems.id |
| **lesson_session_id** | UUID (FK) | Yes | References LessonSessions.id |
| **amount** | Decimal | Yes | Credit amount (class rate of corrected lesson) |
| **original_status** | Enum | Yes | Attendance status before correction |
| **corrected_status** | Enum | Yes | Attendance status after correction |
| **reason** | Text | No | Optional reason for correction |
| **issued_at** | Timestamp | Yes | When credit note was created |
| **applied_to_invoice_id** | UUID (FK) | No | References Invoices.id when applied |
| **applied_at** | Timestamp | No | When credit was applied to an invoice |

### 9.13 PaymentRecords

*Manual paid confirmation records.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **invoice_id** | UUID (FK) | Yes | References Invoices.id |
| **marked_by** | UUID (FK) | Yes | References Profiles.id |
| **paid_at** | Timestamp | Yes | When payment was confirmed |
| **notes** | Text | No | Optional payment notes |

### 9.14 AuditLog

*System audit trail for sensitive actions.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **actor_id** | UUID (FK) | Yes | References Profiles.id |
| **action** | String | Yes | Action performed (e.g. attendance_edit, payment_marked) |
| **entity_type** | String | Yes | Entity affected (e.g. Attendance, Invoice) |
| **entity_id** | UUID | Yes | ID of the affected entity |
| **old_value** | JSON | No | Previous state snapshot |
| **new_value** | JSON | No | New state snapshot |
| **created_at** | Timestamp | Yes | When action occurred |

### 9.15 BillingPeriods *(implemented)*

*Tracks which billing months have been fully processed so the daily automatic run is idempotent. **Per business** — see §7.7.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **tenant_id** | UUID (FK) | Yes | *(implemented)* Composite primary key with `billing_month`. A single global key let the first business to finish a month close it for **every** other tenant, who then silently billed nothing |
| **billing_month** | String (YYYY-MM) | Yes | Composite primary key with `tenant_id` |
| **completed_at** | Timestamp | Yes | When the month was sealed |
| **invoices_issued** | Integer | Yes | Count issued for the month |
| **notes** | Text | No | Summary note |

### 9.16 AppSettings *(implemented)*

*Key/value store for **platform-level** switches. **(implemented — narrowed)** The billing
schedule (`auto_invoice_enabled`, `invoice_run_day`) moved onto `tenants` when generation
became per-business; leaving it here would have meant one school changing its run day
changing everyone's; both dead global rows are dropped (`20260925000100`,
`20260925000200`). Readable only by the platform admin.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **key** | String | Yes | Primary key (e.g. `invoice_block_notified`) |
| **value** | JSON | Yes | Setting value |
| **updated_at** | Timestamp | Yes | Last update timestamp |

### 9.17 CreditApplications *(implemented)*

*Allocation ledger recording each draw of a credit note against an invoice.
Lets a single credit note be applied partially and across multiple invoices/
months so the note ledger always reconciles with `invoices.credit_applied`
(fixes the earlier full-consumption drift). `credit_notes.status` is derived
from this: `available` until the note is fully drawn, then `applied`.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **credit_note_id** | UUID (FK) | Yes | References CreditNotes.id |
| **invoice_id** | UUID (FK) | Yes | References Invoices.id (the invoice this draw was applied to) |
| **amount** | Decimal | Yes | Amount of the note consumed by this application (> 0) |
| **applied_at** | Timestamp | Yes | When this draw occurred |

### 9.18 Tenants *(implemented)*

*A **business**. A private coach is a tenant of one, where the same person is admin and coach.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **id** | UUID | Yes | Primary key |
| **slug** | String | Yes | Unique, stable identifier |
| **display_name** | String | Yes | The business's name. Appears on invoices and invoice emails |
| **kind** | Enum | Yes | private \| school. **Onboarding copy and future pricing only — never appears in a permission rule** |
| **logo_url** | String | No | Shown on invoice, package and credit note emails. Uploaded on Business profile to the `tenant-logos` storage folder *(2026-12-22)*. *(2026-10-14, UI restyle Phase 6 — every business-branded email is headed on WHITE, not a coloured band, so a logo drawn white-on-colour does not show; no live business has a logo yet)* |
| ~~**paynow_qr_url**~~ | ~~String~~ | — | *(removed 2027-01-01)* The uploaded QR picture. The payee is `paynow_uen` or `paynow_mobile` (§7.10) |
| **contact_phone** | String | No | *(implemented 2026-12-24)* The number behind *Contact the school*, stored as `+6591234567` |
| **join_code** | String | Yes | Unique. What a parent types to join (§5.1). Regenerable |
| **auto_invoice_enabled** | Boolean | Yes | Per-business, was global |
| **invoice_run_day** | Integer | Yes | Per-business, was global |
| **rain_pays_coach** | Boolean | Yes | Wage policy default (§7.13) |
| **wage_run_day** | Integer | Yes | Pay day, independent of `invoice_run_day` |
| **credit_note_counter** | Integer | Yes | Per-business credit-note numbering, so a shared sequence cannot leak one business's volume to another |

### 9.19 ParentTenants *(implemented)*

*Which businesses a parent has joined, via a join code. Drives the add-child picker — a
parent only ever chooses among businesses they actually deal with, never a directory.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **parent_id** | UUID (FK) | Yes | References Parents.id |
| **tenant_id** | UUID (FK) | Yes | References Tenants.id |
| **joined_at** | Timestamp | Yes | When the code was redeemed |
| **is_active** | Boolean | Yes | *(implemented)* Still a customer of THIS business? (default true). Per-business on purpose — parents are global, so one business must not be able to switch a family off at another (§7.14) |
| **inactivated_at** | Timestamp | No | *(implemented)* When they stopped being a customer here |

### 9.20 ParentTenantBalances *(implemented)*

*Credit, scoped to the business that owes it. Replaces the pooled `parents.credit_balance`
(§5.6) — credit must never cross businesses.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **parent_id** | UUID (FK) | Yes | Composite primary key with tenant_id |
| **tenant_id** | UUID (FK) | Yes | |
| **credit_balance** | Decimal | Yes | Spendable only at this business |

### 9.21 ClassRates *(implemented)*

*A class's commercial terms, **effective-dated**: what the parent pays for a lesson, and
which coach is paid for it. One row is a complete snapshot from a date onward — changing
either writes a new row carrying both (§7.3). This is what makes a lesson priced and
attributed by **its own date** rather than by whatever the class says today (§7.7, §7.13).*

*`Classes.price_per_lesson` remains as a **display** copy, kept in step automatically. It is
**not** the billing source — writing to it changes nothing about what anyone is charged.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **class_id** | UUID (FK) | Yes | References Classes.id |
| **price_per_lesson** | Decimal | Yes | What the parent is charged per lesson |
| **paid_coach_id** | UUID (FK) | Yes | Which coach earns this lesson |
| **effective_from** | Date | Yes | Unique per class; the row in force on a date is the latest one on or before it |

*Every class is guaranteed terms from the beginning of time, so no lesson can fall before
its class's earliest row — attendance can be marked a month late, so a lesson legitimately
predates the record that created its class. A lesson with no terms in force **fails the
run** rather than defaulting to zero.*

### 9.22 CoachRates / ClassRateOverrides *(implemented)*

*What a coach is paid, **effective-dated**. A raise is a new row, never an edit — see §7.13.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **coach_id** | UUID (FK) | Yes | References Coaches.id |
| **amount** | Decimal | Yes | Per `unit_minutes` of teaching |
| **unit_minutes** | Integer | Yes | Default 60 |
| **effective_from** | Date | Yes | A lesson uses the latest rate on/before its own date |

`class_rate_overrides` mirrors this per class with a `flat_amount` that replaces the
duration calculation. `session_pay_overrides` records a single session's pay/don't-pay
decision.

### 9.23 CoachPayouts / CoachPayoutItems *(implemented)*

*What a coach is owed for a month. Draft until marked paid, then frozen (§7.13).*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **tenant_id** | UUID (FK) | Yes | Unique with coach_id + period_month |
| **coach_id** | UUID (FK) | Yes | |
| **period_month** | String (YYYY-MM) | Yes | Calendar month |
| **gross_amount** | Decimal | Yes | |
| **status** | Enum | Yes | draft \| paid |
| **paid_at / paid_marked_by** | Timestamp / UUID | No | Set on freeze |

Items carry the lesson, a `basis` (duration or flat) explaining how the amount arose,
and — for a correction to an already-paid month — `is_adjustment` with the
`original_period` it belongs to.

**Invariants maintained by the invoice engine:**
- `SUM(credit_applications.amount WHERE invoice_id = X) = invoices.credit_applied` for X
- `SUM(credit_applications.amount WHERE credit_note_id = N) ≤ credit_notes.amount` for N
- `parent_tenant_balances.credit_balance = SUM of remaining across that parent's notes **from that business**` *(was `parents.credit_balance`, pooled per parent, before §5.6)*

---

### 9.24 BillingRuns *(implemented 2026-09-22)*

*One row per invoice-generation **attempt**, per business — the history behind the Billing
months card (§7.7). Written only by the billing engine; readable by the business's admins
(owner and co-admins) and the platform admin. Append-only.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **tenant_id** | UUID (FK) | Yes | The business. Rows go with the business if it is deleted |
| **billing_month** | String (YYYY-MM) | Yes | The month the run was for |
| **ran_at** | Timestamp | Yes | When it ran |
| **ran_by** | UUID (FK → profiles) | No | Who pressed Generate; empty for the automatic run, or once that admin is deleted |
| **mode** | Text | No | `manual` / `auto` |
| **status** | Text | Yes | The engine's result, or `error` |
| **sealed** | Boolean | Yes | Whether this run closed the month |
| **invoices_created** | Integer | Yes | Invoices this run created |
| **classes_still_incomplete** / **unclaimed_billable** | Integer | No | Counts behind an open month |
| **earlier_unbilled_month** | String (YYYY-MM) | No | The earlier month that must be billed first |
| **blocking** / **unclaimed_students** | JSON | No | The unmarked lessons / the children with no parent account, as reported |
| **message** / **error** | Text | No | The engine's message; an error's text (message only, ≤ 500 characters) |

### 9.25 AbsenceNotices *(implemented 2026-12-24)*

*A family's message that a child will miss a lesson (§7.6). Never a mark, never deleted. Where missed lessons are charged, it decides whether a miss is free.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **student_id**, **class_id**, **session_date** | — | Yes | Which child and lesson. One active notice for each |
| **source** | Enum | Yes | parent \| school (an admin recorded it) |
| **received_at** | Timestamp | Yes | Set by the database, never the phone |
| **recorded_by** | UUID (FK) | Yes | References Profiles.id |
| **withdrawn_at**, **withdrawn_by** | — | No | Both set when it is taken back. Empty = active |

Written only by `record_absence_notice`, `withdraw_absence_notice` and `record_absence_message`.

### 9.27 AbsenceDecisions, AbsenceChargeTerms and LessonPresence *(implemented 2026-12-25, off by default)*

- **AbsenceDecisions**: one row for each child marked absent, saved with the mark. It holds the reason (charged, or why it is free), the package used, the deadline, and who undid it. Staff-only
  columns are hidden from families.
- **AbsenceChargeTerms**: each change of the on/off setting and the notice hours, with its time and who made it. Never edited.
- **LessonPresence**: the coach's answer for one lesson, and which coach it is about.

---

### 9.26 ProgressUpdates *(implemented 2026-12-24)*

*A coach's update about a child (§7.15). No one reads or writes the table directly: every read and save goes through a function.*

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| **student_id**, **tenant_id** | UUID (FK) | Yes | Which child, at which school |
| **coach_name**, **written_at** | — | Yes | Who wrote it and when. The name is kept as it was |
| **coach_id**, **written_by** | UUID (FK) | No | Set when it is written. Empty once that person is deleted |
| **original_words** | Text | Yes | The coach's own words. Never sent to a parent |
| **shared_words** | Text | No | What the parent reads |
| **status** | Enum | Yes | waiting \| shared \| not_shared \| taken_back \| deleted |
| **version** | Integer | Yes | Goes up with each change. A save made against an older one is refused |

Beside it: every change to an update, who has seen it, and the spread due dates. **StudentGradeHistory** and **StudentLevelHistory** keep every grade
and level change with its date since v1.3.2.

---

## 10. Invoice Calculation Logic

For each parent account, SwimChapter performs the following:

1. Find all children linked to the parent
2. Find all attendance records for those children in the target month
3. Include only: **Present** and **Paid Trial**
4. Exclude: *Absent, Cancelled due to rain, Cancelled by coach, Free Trial*
5. For each billable lesson, use the class's applicable rate
6. Sum all billable items to determine gross amount
7. Check for outstanding credit note balance on the parent's account
8. Deduct credit balance from gross amount to determine **net payable amount**
9. Generate one invoice for that parent for that month
10. Mark invoice as **Outstanding** by default (or **Paid** if credit fully covers the net amount)
11. Update the parent's remaining credit balance

---

## 11. Edge Cases

### 11.1 Last Day of Month Lesson

A lesson conducted on the last day of the month must still be included in that month's invoice. Therefore, SwimChapter never generates a month's invoices until that month has ended — automatically from the configured run day of the following month (default the 7th), which also allows time for the final lessons to be marked (§5.5).

### 11.2 Parent Self-Registers Before Assignment

A parent may register on SwimChapter and create child profiles before any class assignment is done. The app should show an unassigned state, not an error.

### 11.3 Parent Has Children Under Multiple Coaches

A parent should see all linked children under one SwimChapter account. Each coach should still only see students assigned to that coach's classes.

### 11.4 Trial Lesson

If Trial is chosen, the coach must classify it as Paid Trial or Free Trial before saving or before invoice generation can occur.

### 11.5 Student Changes Class in Future

For MVP, each student may only have one active class enrolment at a time in SwimChapter. Historical records must remain intact.

### 11.6 Attendance Correction After Invoice Generation

If a coach changes attendance from a billable to non-billable status after the invoice has been generated, SwimChapter **must not modify or delete the original invoice**. Instead, a credit note is issued and applied to the next billing cycle.

- The original invoice remains as a historical record
- The credit note links back to the specific invoice and lesson
- If a parent has already paid the original invoice, the credit carries forward to the next month

### 11.7 Credit Note Exceeds Next Invoice

If a parent's accumulated credit balance exceeds the net amount of the next invoice, the invoice is marked as Paid and the remaining credit carries forward.

### 11.8 Student Leaves With Outstanding Credit

If a student is unenrolled and the parent has an outstanding credit balance with no future invoices expected, the credit remains on record. Resolution (e.g. refund) is handled manually outside SwimChapter for MVP.

---

## 12. UI / UX Notes

**Release information** *(implemented)* — The expanded admin menu,
the coach's Me tab and the parent's Account show the live product version separately from the build
loaded on the device. If the live version is unavailable, the build remains visible.

**What's new** *(implemented 2026-12-29)* — Help opens the guides for
[parents](https://docs.swimchapter.com/parent/), [coaches](https://docs.swimchapter.com/coach/)
or [admins](https://docs.swimchapter.com/admin/). Each section has its own What's new page.
It lists selected changes for that audience, newest first, with the version, release
date and a link to the current instructions. Search stays within that section.

**Contextual help** *(implemented)* — Admin, Coach and Parent screens use
information buttons for optional explanations. Required steps, payment consequences
and warnings stay visible. Help opens without submitting a form or discarding edits.
Registration and Join distinguish school codes from referral codes. Joining connects
a family to the school. A coach or admin still assigns the child to a class.

### Parent Experience

The SwimChapter parent onboarding should be simple:

1. Create account
2. Add child/children
3. Wait for assignment
4. View class/attendance/invoice once assigned

The four tabs and what each answers: §7.11.

### Coach Experience

The SwimChapter coach workflow should prioritize speed and simplicity. The most frequent action is attendance marking, so it happens on the first screen, **Today**, without opening a class first *(2026-12-24)*.

### Superadmin Experience

The SwimChapter superadmin web panel should prioritize operational visibility. The **No class yet** page should be easy to scan and act on.

### Payment Status Display

| Status | Visual Treatment |
|--------|-----------------|
| **Outstanding** | Red badge or label |
| **Paid** | Green badge or label |
| **Credit Applied** | Blue badge or label |

---

## 13. Suggested Tech Stack

The following technology stack is recommended for SwimChapter based on the requirements of a mobile-first app with a web admin panel, relational data model, role-based access control, file storage (PayNow QR), and real-time data needs.

### 13.1 Mobile App

| Layer | Technology | Rationale |
|-------|------------|-----------|
| **Framework** | React Native (Expo) | Single codebase for iOS + Android; Expo simplifies build/deploy |
| **Navigation** | Expo Router | File-based routing, deep linking support, native feel |
| **State Management** | React Context + Zustand | Lightweight, sufficient for MVP complexity |
| **UI Components** | Tamagui or NativeWind | Cross-platform styling with good performance |

### 13.2 Web Admin Panel

| Layer | Technology | Rationale |
|-------|------------|-----------|
| **Framework** | Next.js (App Router) | React-based, server-side rendering, fast development |
| **UI Components** | shadcn/ui + Tailwind CSS | Professional admin components, highly customizable |
| **Tables / Data** | TanStack Table | Sorting, filtering, pagination for admin views |

### 13.3 Backend & Database

| Layer | Technology | Rationale |
|-------|------------|-----------|
| **Backend-as-a-Service** | Supabase | PostgreSQL, Auth, Storage, Edge Functions, RLS — all-in-one |
| **Database** | PostgreSQL (Supabase) | Relational model ideal for SwimChapter's strongly linked entities |
| **Authentication** | Supabase Auth | Email/password, role-based; integrates with RLS |
| **File Storage** | Supabase Storage | School logos. The old PayNow QR pictures are deleted and their store is empty *(2027-01-02)* |
| **Serverless Functions** | Supabase Edge Functions | Invoice generation, credit note processing, scheduled jobs |
| **Row Level Security** | Supabase RLS Policies | Enforce parent/coach/admin data isolation at DB level |

### 13.4 DevOps & Tooling

| Layer | Technology | Rationale |
|-------|------------|-----------|
| **Mobile Builds** | EAS Build (Expo) | Cloud builds for iOS and Android |
| **OTA Updates** | EAS Update | Push JS-level updates without app store review |
| **Web Hosting** | Vercel | Native Next.js hosting, global CDN |
| **Scheduling** | Supabase pg_cron / Edge Functions | Daily run; the engine decides which month is due and whether the run day has arrived (§5.5) |
| **Language** | TypeScript | Shared types across mobile, web, and backend |

#### Why Supabase for SwimChapter?

- PostgreSQL gives full relational database capabilities ideal for SwimChapter's linked entities (parents, students, classes, attendance, invoices, credit notes)
- Row Level Security (RLS) enforces data isolation at the database level — parents only see their children, coaches only see their classes
- Built-in Auth with email/password and role management matches SwimChapter's three-role model
- Storage for school logos with access control
- Edge Functions for server-side logic (invoice generation, credit note processing)
- Real-time subscriptions allow live attendance updates if needed
- Generous free tier supports MVP development and early launch

---

## 14. Screen Flow & Wireframe Reference

The following section provides a screen-by-screen reference for each SwimChapter user role. This serves as a guide for UI implementation and vibe coding.

### 14.1 Parent App — Screen Flow

> Login/Register → Home → a child's page · Lessons → Can't make it · Payments → Pay · Account

*(Rebuilt 2026-12-24 from the mock-up in `docs/design/app-redesign/`. What each tab does: §7.11.)*

| Screen | Key Elements | Notes |
|--------|-------------|-------|
| **Login / Register** | Email, password fields; Register / Login toggle | Forgot password link. Unchanged by the rebuild |
| **Home** | Next lesson, what to pay, messages sent, one card per child | A family with no child yet sees *You're all set up* or *One more step* |
| **Add / Edit Child** | Name, date of birth, gender, notes | Still pages of their own. The web uses the **browser's date picker**; a native build keeps the `YYYY-MM-DD` text field. **Gender is required and never pre-selected** (2026-10-16): a default had been saved on edits as a gender nobody chose |
| **Child's page** | Class, lessons left, level and skills, progress, their lessons | From the child's card on Home |
| **Lessons** | Coming up / past, everyone or one child | A lesson opens its details: who, where with directions, what it cost, contact the school |
| **Payments** | To pay, lessons left, packages on sale, credit, past payments | An unpaid bill says when it is due. A claimed one reads *Waiting* and stays outstanding: a claim is a statement, never a status change |
| **Pay** (popup) | The business's QR with amount and reference | Correct QR per **business** (§7.10). Falls back to the PayNow ID, amount and reference as text, then to asking the school (§7.21) |
| **Invoice** (popup) | Every line, credit used, the `INV-` reference | A link to an unpaid invoice opens its payment |

### 14.2 Coach App — Screen Flow

> Login → Today → mark a lesson · Week → any lesson · Students → a child → Write update · Me → My pay, your school, account

*(Rebuilt 2026-12-24 from the same mock-up.)*

| Screen | Key Elements | Notes |
|--------|-------------|-------|
| **Login** | Email/password | Coach accounts created by the business's admin |
| **Today** | Past lessons not marked yet, then today's lessons as cards that are marked in place, then *Done* | The default tab. Its red number counts **past days only**. Unmarked lessons are listed back to the marking floor, never by week, because they block billing. Each card says who is expected, with guests, trials and parents' messages |
| **Week** | One week, Monday first, with holidays | Any lesson opens its details. A past one can be marked or corrected, a coming one can't be marked |
| **A lesson's own page** | The same marking screen, by class and date | The same address as before. Trials need free or paid, and a past correction can issue a credit note |
| **Students** | *Update due* first, then everyone else, with a search | *(2026-12-24)* Replaces *Find a child* on Week. With no schedule set it is one list and the tab has no number |
| **A child's page** | Class, age, level, skills done, the timeline, *Write update* | §7.15. A child in a class the coach only covers or shadows has no *Write update* |
| **Me** | My pay, your school, account | **Help** opens the coach guides in a new tab *(2026-12-24)*. **My pay is absent until the coach has a payout**, which is the finished state for a private coach (§7.13). Only ever their own. PayNow and the admin panel link show only to a coach who also runs the school (§7.10) |

The old **Classes** and **My Pay** tabs are gone; their addresses still open. Invoices and credit notes left the coach app on 2026-08-02 (§7.9).

### 14.3 Superadmin Web Panel — Screen Flow

> Login → Home → No class yet → Assign to Class → Classes → Students → Attendance → Invoices → Credit Notes → Coaches

| Screen | Key Elements | Notes |
|--------|-------------|-------|
| **Home** | Today's lessons by coach, what needs doing, last month's money, setup | *(rebuilt 2026-12-22)* **Today at the pool** shows every lesson of the day in one lane per coach, with its children and where it stands: marked, needs marking, now, next, later, holiday, cancelled. A covered lesson sits with whoever teaches it. On a narrow screen it is a list per coach. **To do** lists only what is waiting, each with a link that opens the matching list where one exists: lessons to mark, a month that needs billing, overdue invoices, invoices a parent says are paid, parent requests, children with no class, packages running low, progress updates to check. A role sees only its own areas, and a check that failed is named, never shown as nothing to do. **Money** shows what was collected of what was billed for the last month billing closed, only to a role with Billing. Home never shows what families owe. **Setup** shows until the six required steps are done. The page refreshes itself every five minutes and on coming back to the tab. |
| **Overview** | One row per family: what it owes, package lessons left, credit waiting, and each child's payment tag | *(implemented 2026-12-22)* The first Billing tab. Needs Billing. Total owed always equals Total outstanding on Monthly invoices. Three cards show Total owed, Overdue and Credit waiting, with how many families; a bar shows package lessons left, and brothers and sisters each show their own *(2026-12-23)*. Filters: Monthly students, Package students, Doesn't match. Package lessons left, the automatic label and Doesn't match also need Packages. Search covers parent and child names. See §7.4, Payment tag. |
| **No class yet** | Filterable table of unassigned students with parent info | Assign button per row; batch assign option |
| **Assign to Class** | Select coach → select class → confirm assignment | Modal or side panel; show class capacity info |
| **Classes** | Table of all classes; CRUD operations; coach assignment | Create/edit class form with all fields |
| **Students** | All students table with filters; assignment status column | Click to view profile; show parent link. *(implemented — opens on **Active**, sorted by class day/time; see §7.4. A line above the table counts what is shown: "Total active students: 24", or "Showing 2 of 24 active students" once narrowed; every admin list page has one — DESIGN.md, List count, 2026-12-19.)* |
| **Progress updates** | Updates waiting for review, then overdue children by coach | *(implemented 2026-12-24)* Under Students. Its count is on the menu and on Home's to-do list. See §7.15 |
| **Attendance** | Filter by class, coach, date range; per-student records | Read-only marks with a paged history. Operations editors can book eligible make-ups. *(2026-12-23 — dates are picked from a list of months; **Choose dates** opens From and To.)* |
| **Monthly invoices** | All invoices with filters; mark as paid; view line items; close the month | Its address can open it filtered (`?status=overdue`). Show gross, credit, net columns. *(implemented 2026-12-19 — three cards at the top: Total outstanding, Overdue and Claimed; a search narrows them and they say so, and an amount that could not be loaded reads "—", never S$0.00. Each child on an invoice has a line of their own in its one row. Since 2026-12-23 the cards sit under the Close card, and pressing one shows exactly the invoices behind it.)* |
| **Credit Notes** | All credit notes; filter by parent, status, date | Read-only; linked to invoices and lessons. *(2026-12-19 — Resend sits with the row's actions; why an email cannot be resent, and a long reason, open on an ⓘ. 2026-12-23 — with none yet, the page says when one appears.)* |
| **Coaches** | Coach list; create/edit accounts; view assigned classes | Shows the **business's** PayNow QR *(implemented — read-only here; it is set by the business's admin, §7.10)* |


*(implemented 2026-10-14, UI restyle Phase 5 — every admin screen on the DESIGN.md tokens. What an admin can see
differently: **a table row carries at most one inline action** (the one its state calls for); the rest sit in a row
**"…" menu** on Credit notes, Classes, Parents, Coaches, Locations, Admins and Roles — destructive items in red, still
behind their confirmations. *(2026-11-18: Packages, Invoices, Levels and Platform followed — inline stays Extend /
Record refund / Payment received, Mark Paid, Edit, and Resend or Set owner respectively; deleting a role gained its
confirmation the same day.)* **Lessons:** a past lesson with no marks is tagged **Not marked**
(red; *Partly marked* is amber. It read *Blocks billing* until 2026-12-23), and the week tab's count is the same number as the menu badge (both read
`tenant_unmarked_lesson_count`). **Invoices:** when the last Generate was refused the page says why beside the button. **Wages:** a rate dated 2000-01-01 reads "From the start". **Students:** a business with no levels
shows a dash, not an empty dropdown. Nothing an admin can do changed — every handler and `disabled=` expression is the
same.)*

*(implemented 2026-12-19 — **table rows are one height and one text size**, the user's choice per page. Detail that sat on a second line
moved: behind an ⓘ on Invoices and Packages; into columns of its own on Locations (Address, Notes), Levels (Note) and Parents (Email,
Phone); and to the first item then "+N more" for a coach's or student's classes, shadow coaches, and the fields of one Change History
entry. Packages gained a **Student** column: every child who can use a shared package, or the one child of a one-child package. The rule:
DESIGN.md, Tables.)*

*(implemented 2026-12-23 — **colour in the lists**. A person's initials sit beside the row's key person, a class carries its colour dot
in Students, Trials, Make-ups, Classes, Assessment, Substitutes, Attendance and Lessons to mark, and a bar shows places taken in a class and lessons left in a package. The bars show at every
width. The lessons bar is left out when the packages behind the number can't be read or don't add up to it. A list with
nothing in it yet shows a drawing, a short sentence and, where the role can do it, the first thing to do. A search or filter with no matches keeps the
table. No column was added, renamed or dropped.)*

*(implemented 2026-12-23 — **the pages outside billing follow the approved mock-up**. Search, filters, the count and the page's button share
one row. Table columns share the spare width. Accounting opens on Net, then a bar each for invoices, packages sold and wages. Monthly pay shows
the month's total. Make-ups and Trials keep Cancel in the "…" menu, and a make-up that still needs marking has a **Mark** link to its lesson.
Bookings in two classes of one name are told apart by day. No column was dropped. Billing pages follow in a second release.)*

### 14.4 Key Navigation Patterns

#### Parent App (Mobile)

- *(implemented — changed 2026-12-24)* Bottom tabs: **Home, Lessons, Payments, Account**. It was *Home, Attendance, Billing, Profile*
- Pressing Home returns to the child's page last open; a second press goes to Home itself

#### Coach App (Mobile)

- *(implemented — changed 2026-12-24)* Bottom tabs: **Today, Week, Students, Me**. It was *Schedule, Classes, My Pay, Settings*
- **Today is the default tab.** Lessons still to mark reach back to the marking floor whatever week is shown on *Week*
- A bookmarked `/pay` or `/classes` still opens and shows the coach's own data only

#### Superadmin Panel (Web)

- Menu and tabs *(implemented 2026-12-22)*: a navy menu headed by the school's name, with eight sections — Home, Schedule,
  Students, Classes, Billing, Team, Reports, Settings. A section's pages are **tabs under the title bar**. A page, or a whole
  section, that the admin's role can't open is not shown, and a section opens on the first page they can. **Help**, above Sign Out,
  opens the admin guides in a new tab *(2026-12-24)*. Every page kept its
  address. Six took a new name: Families (Parents), No class yet (Unassigned Children), Monthly pay (Wages), Lessons to mark
  (Lessons), Levels and grades (Swimming Levels) and Business profile (Business settings). The platform admin sees one link and
  no tabs. A tab carries a count badge in the status colour of what it counts — **red** for unmarked lessons (they block
  billing), **amber** for the rest — and its section shows the total in its loudest colour. The
  whole panel also **auto-scales down on narrower screens** (root font-size media queries) so it fits a
  smaller laptop without manual browser zoom — DESIGN.md's type sizes are rem in the admin so they scale with it.
  It stops at 87.5% (≤1280px wide) so body text never drops below ~12px *(implemented 2026-10-14; a 13px step was removed)*.
  **Below 800px** the menu becomes a top bar with a **Menu** button that opens the same navigation as a drawer
  (closes on navigation or Esc), so the page gets the full width of a phone.
- **Settings** *(implemented 2026-12-22)*: one section with a list of its pages down the side and a search box that also finds words inside a page
  ("rain" finds Coach pay rules). Business profile, Class types, Invoices and PayNow, Packages for sale, Coach pay rules, Referral programme and Update schedule
  save through **one bar** that appears once something changed. It writes only what changed; the four referral settings always go together.
  A half-typed number is refused, not read as blank. If part of a save fails, the bar stays and names it.
  Clicking away asks **Save, Discard or Stay**. The browser's Back button can't be stopped, so unsaved values are kept in that browser tab, for
  that person and that school, and come back with the bar; signing out clears them. If another admin changed the same setting meanwhile, the
  page shows their value and asks which to keep.
- **Admin tables** *(implemented in v1.2.0)* — All 35 tables support search and column filters
  over the records the user can access. Select several values within a column and combine filters
  across columns. Clear all removes the filters. Sixteen tables page in the database, 17 page
  after loading complete authorised results, and the monthly substitute and role grids have
  fixed bounds. Sorting applies before paging. Attendance, Credit Notes and Invoices export
  every matching row in order. An incomplete or changing export stops before download.
- Bulk action support where relevant (e.g. batch assign, batch mark paid)
- **Students** *(implemented)* — The database searches by student or
  linked parent and applies shortcuts and column filters before sorting into pages of 50.
  The initial view shows active students in first-class order. Filters offers every data
  column permitted for this admin, including hidden columns. Apply matches any selected
  value within one column and every filtered column together. Clear all returns to All,
  clears the search and shortcuts and keeps the selected sort. The nine sortable columns
  use the student ID to break ties. Global totals keep their scope, and duplicate review
  covers active search matches across pages.
- **Table sorting and fit** *(implemented)* — Sortable headers share comparison rules. Blanks stay last in **both** directions
  so reversing a half-empty column never fills the screen with rows nobody can act on;
  sorting is numeric-aware (`Sun 845am` before `Sun 930am`, `Level 2` before `Level 10`),
  weekdays sort in week order rather than alphabetically, and it is stable, so a second
  key keeps the first one's grouping. Columns sort by **what is on screen** — a status by
  its label, an amount by its number — not by what the row stores underneath. The
  **Classes** table opens sorted by **Time** (start time, ties in week order) *(2026-10-05)*.
- **Scoped search on the high-traffic tables** *(implemented 2026-08-28)* — Students,
  Invoices, Credit Notes and Attendance carry a **field-scoped** search: a small dropdown
  picks the one column to search (Student / Parent / Reference), and the term is pushed
  into the **database** rather than filtered in the browser, so it reaches the whole table
  instead of the first ~1000 rows PostgREST returns (that cap is **silent** — a browser
  search over it answers "not found" for a row that exists). On Invoices a child search finds matching invoices first,
  then displays every sibling on those invoices. The cards reflect the search before
  column and status filters. WhatsApp reminders load all unpaid invoices in that search. The platform admin's cross-business **family search** works the same way.
  The Classes table searches class and coach names across the business, with column filters, a Location shortcut and a Show retired option. It sorts before paging in groups of 50. The Students column sorts and filters by active enrolment count, with upcoming trial guests shown separately. Class and location filters use IDs, so
  two classes sharing a name stay distinct.
- **Parents** *(implemented)* — Search by name or email and filter each visible data column
  across the business. The list includes inactive families by default. Its count reflects
  Include inactive before search and filters. Payment details require Packages access.
  Family status actions use only the children linked at this business.
- **Package catalogue** *(implemented; on Settings → Packages for sale since 2026-12-22)* — What you sell searches package names and filters all
  eight data columns before sorting into pages of 50. The catalogue opens with active packages.
  Packages View retains filters, purchase details and read-only settings. Changing products,
  recording sales, managing payments or issuing offers requires Packages Edit.
  The default package for all classes, the two running-low limits and the days a voided holiday adds are on the same page and require
  Packages Edit. **Settings → Class types** has one row per class type: most students, trial price, package to offer and class count.
  Operations Edit changes all of it except the trial price, which needs Pricing Edit.
  Confirm retirement before removing a product from sale. Show retired includes previous packages.
  Clear all restores the active view. Held by counts all purchases except
  cancellations. Sales, category defaults and renewals use the complete active catalogue
  regardless of the current page or filters.
- **Package purchases** *(implemented)* — **Waiting for you to confirm payment (N)** and the held packages each
  search parent, package and reference across all pages. The first shows its search and filters only above five requests.
  A held package has a bar for lessons remaining, a **Low** tag by the same rule as Students and Home, and an **Expired** tag
  once its end date passes *(2026-12-23)*. Both support column filters
  and 50-row pages. The pending count excludes superseded offers even when shown.
  Price uses the amount payable for pending requests. Starts uses the original date
  for a carried-over package. Refund details travel with the matching purchase.
  Recording a sale requires a complete list of pending offers. The held table keeps its actions
  visible at 1280px. Open the information buttons for full details.
- **Change History** *(implemented 2026-08-17)* — a read-only `/history` page surfacing the
  `audit_log` trail so a disputed charge can be answered without SQL: who changed what, and
  when. The list pages through every matching change, newest first by default.
  Type and inclusive Singapore dates narrow the scope. Search by ISO date, actor, action or changed
  fields and values. Filter by day, actor, kind and entity, or changed field. Change sorts by the
  first changed field, falling back to the action. Each row **diffs** the `to_jsonb` before/after
  snapshots — a change shows only the fields that moved, with the old value struck through — so
  the answer to "what was the number before" is on screen. It is deliberately **"Change
  History", not "Audit log"**: the trail has holes by design (a removed admin's rows are purged;
  a no-JWT system write records nothing), and the page says so. An action by someone the admin
  cannot see renders as *"unknown user"*, never as *"system"* — an audit view must not relabel a
  real person. *(2026-12-23)* A row starts with the name of the child, class, coach or family it is about, and IDs inside a change
  read as names. An ID stays when its name can't be read. Two people on the page who share a name keep their IDs beside it, and holding the pointer
  over a name in the Change column shows the ID behind it. Names are today's
  names. Search still matches the stored values, so a name inside a change can't be searched.
- **Export to CSV** *(implemented)* — the Invoices, Credit Notes, and Attendance tables each
  carry an **Export CSV** button. Money is numeric, the file includes a UTF-8 BOM, and
  text starting with `=`, `+`, `-`, `@`, tab or return receives an apostrophe for Excel safety.
  Credit Notes *(implemented)* shows 50 rows per page, with column filters
  alongside Student, Parent and Reference search. Export includes every match in the selected
  order. It stops without a file if the selection changes, a batch fails or a row is missing.
  Long values and package details open from the information buttons. Editors use the row
  menu for Void and Resend. Invoices also pages in groups of 50 and exports all matching
  invoices in the selected order, including every child. Outstanding includes overdue and
  claimed invoices. Attendance uses the same complete export checks.
  Search by student, class or coach and combine column filters with inclusive dates.
  Coach matches include the cover and any shadows who attended the session. The file
  keeps the Student, Class, Coach, Date and Status columns.

---

## 15. Release Plan

### Phase 1 — Core MVP

- SwimChapter authentication and parent registration
- Parent child profile creation
- Superadmin class setup and unassigned children listing
- Superadmin assignment of children to classes/coaches
- One-class enrolment per student
- Attendance tracking and parent attendance visibility
- Invoice generation after the billing month ends (run day configurable, default the 7th)
- Credit note generation for post-invoice attendance corrections
- Manual paid marking and PayNow QR display
- Basic SwimChapter web admin panel

### Phase 2 — Enhancements

- Email invoice and credit note notification *(implemented: invoice emails — see §7.7; credit-note emails — see §7.8, 2026-08-17)* *(2026-10-14, UI restyle Phase 6 — every transactional and auth email follows DESIGN.md: neutral page, flat bordered card, money in black tabular figures, one blue button; wording unchanged)*
- Optional WhatsApp payment reminder
- Better filtering and search
- More polished dashboards
- Attendance edit history view

### Phase 3 — Future Features

- Makeup classes and multi-class enrolment per student
- Auto-reminders and parent notifications
- Exports and richer payment workflows
- Package or subscription pricing
- Automatic PayNow payment detection

---

## 16. Success Criteria for MVP

SwimChapter MVP is successful if:

- Parents can register and add their children without admin help
- Superadmin can see and assign unassigned children easily
- Coach can manage attendance without external spreadsheets
- Parents can log in and view their children's attendance
- Monthly invoices are generated correctly from attendance
- Credit notes are issued automatically when attendance is corrected post-invoice
- Coach can easily tell which invoices are outstanding vs paid
- Parents can pay using PayNow QR and coach can manually track payment
- Parents can see their credit note history and current credit balance

---

## 17. Open Implementation Notes

> *These are not product decisions, but suggested engineering decisions for SwimChapter.*

- Use Supabase (PostgreSQL) as the database because the entities are strongly linked
- Enforce access control using Supabase Row Level Security policies
- Store invoices and credit notes as generated records, not just as dynamic queries
- Store invoice line items so historical bills remain auditable even if class rates change later
- Make each PayNow QR from the **business's** checked number, never from a stored picture *(changed 2027-01-01; §7.10)*
- Prefer invoice generation from attendance records rather than class schedule count
- Add an explicit student assignment status: **Unassigned, Assigned, Inactive**
- Use Supabase Edge Functions for monthly invoice generation triggered by pg_cron
- Implement credit note processing as a database trigger or Edge Function on attendance update
- Maintain an audit log for all sensitive SwimChapter operations

> **Removed UI stubs (July 2026, during deployment):** placeholder buttons that had
> no implementation were removed so the shipped app has no dead controls —
> **Notification Preferences** (coach Settings + parent Profile) and **Help & Support**
> (parent Profile). Notification Preferences is consistent with §3.2 (push notifications
> are **out of MVP scope**). **Change Password** on those screens was also a stub and is
> now **implemented** in-app (self-service password change for a logged-in coach/parent).
> Full list + restore notes: `docs/ARCHITECTURE.md` §12.

---

## 18. Final MVP Decisions Summary

| Decision Area | SwimChapter MVP Decision |
|---------------|----------------------|
| **Platform** | React Native (Expo) mobile + Next.js web admin |
| **Backend** | Supabase (PostgreSQL, Auth, Storage, Edge Functions) |
| **Tenancy** | *(implemented)* **Multi-tenant.** A tenant is a business; a private coach is a tenant of one. `superadmin` split into **tenant admin** (one business) and **platform admin** (cross-tenant support). No rule branches on private-vs-school. **A business is created by the platform admin** (§4.4) — its first admin is the **owner**, who invites co-admins from the Admins page (§4.3); no public signup |
| **Parent onboarding into a business** | *(implemented)* **Join codes.** No public directory of coaches or schools — possession of the code is the proof of relationship |
| **Coach pay** | *(implemented)* On payroll when a coach **has a rate**. Effective-dated so a raise never reprices history; draft until paid, then frozen (§7.13) |
| **Initial usage** | Single coach first, but multi-coach capable |
| **Parent onboarding** | Self-register with email/password |
| **Student creation** | Done by parent *(implemented: parents also **edit** — name, DOB, gender, notes. The business, the class and activity stay the admin's, §7.4)* |
| **Child visibility** | Parent sees their own created children |
| **Assignment workflow** | Superadmin assigns children to coaches/classes |
| **Web admin** | Dedicated No class yet page |
| **Class model** | One fixed weekly class per student, one coach per class |
| **Attendance statuses** | Present, Absent, Cancelled (rain/coach), Trial (Paid/Free) |
| **Attendance corrections** | Allowed; triggers credit note if lesson already invoiced |
| **Pricing** | Class-level rate, **effective-dated** — a lesson is priced by the terms in force on its OWN date, so editing a price never reprices last month (§7.3) |
| **Credit** | *(implemented)* Pooled per parent **within a business**; never spendable at another (§5.6) |
| **Billing source** | Actual attendance |
| **Invoice timing** | A billing month must have **ENDED** — the current month can never be billed, by either path (§7.7). Then: automatic from a **configurable day of the following month** (`invoice_run_day`, default the **7th**), **or** manual on-demand per month (the business's admin), toggled via the Automatic-generation switch. **All per business.** Either way, generation is **blocked while any lesson is unmarked** (§7.7) |
| **Credit notes** | Auto-issued on post-invoice corrections; applied to next invoice |
| **Invoice status** | Outstanding / Paid |
| **Payment** | External PayNow via **the business's** QR, manual verification *(implemented — changed from per-coach: a school has one bank account, §7.10)* |
| **Child identity** | *(implemented)* **Name + date of birth**, unique per business; age is **derived**, never stored. NRIC declined — partial NRIC is regulated personal data and DOB was already collected (§5.1) |
| **Swimming levels** | *(implemented)* Each business defines its **own ordered ladder**, each rung carrying a skill list. Admin-set, coach/parent read-only. No tiers or progression graph — businesses structure levels differently (§7.15) |
| **Prepaid packages** | *(implemented)* Dollars stored, lessons derived; locked rate for the package's life (a price rise is a new product); scoped by the business's own class categories; drawn down **at marking** *(since 2026-10-06; was at invoice time)* — the monthly run bills only ad-hoc lessons; ad-hoc billing unchanged and still the default (§7.16) |
| **Language** | English only |
| **Not in MVP** | Makeup lessons, auto payment reconciliation |
