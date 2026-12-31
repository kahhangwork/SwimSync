# SwimSync — Backlog

_Last updated: 2026-12-31 — [Product readiness](docs/plans/README.md#round-2--product-readiness) choices settled by the owner. Eight execution tasks ordered._

Things SwimSync **could** become. Nothing here is built or committed to — if it were
built, it would be in [PRD.md](PRD.md) instead. See [docs/README.md](docs/README.md) for why the
documents are split this way.

**What's actually being worked on right now lives in [HANDOVER.md](HANDOVER.md) §9**,
not here. This document is the queue; the handover is the current shift.

### How to use this

Every item carries a **Why**. That's the rule that keeps this from becoming a wishlist:
if you can't say who it helps and what breaks without it, it isn't ready to be an item
yet. Where a decision has already been made about *how* a thing should work if it's ever
built, it's recorded under **Notes** — those are hard-won and worth more than the item
itself.

Items below are grouped by **theme**, not priority — the **[Build order](#build-order)**
section right below ranks them for the current stretch. Rough sizes: **S** = an afternoon,
**M** = a few days, **L** = a genuine project.

**Provenance tags** point back to where an idea came from, so the original reasoning
stays reachable:

- `[MVP-excluded]` — one of the 14 items PRD §3.2 deliberately ruled out of the MVP.
  §3.2 stays in the PRD as the historical record of that scope decision; the items are
  mirrored here now that SwimSync is past pure MVP-building and they're live options
  rather than a boundary.
- `[Phase 2]` / `[Phase 3]` — from the PRD §15 release plan.
- `[handover]` — carried over from HANDOVER §9, which was doing the backlog's job before
  this document existed.

---

## Build order

**Ordered to prevent RE-WORK, not by value or by size:** each item is placed so that
finishing it never sends you back into something already built. Where two items have no
edge between them they share a wave and are picked by value. Method:
`.claude/skills/backlog-prioritisation/SKILL.md`. Sizes as above (**S**/**M**/**L**).

This section governs build order. Mirror it in the [handover checklist](HANDOVER.md#pending-execution)
when the order changes. Keep proposals separate until the owner accepts them.

> **Update the ranking, item body and handover together.** Three items were found listed here as unbuilt while their own sections read
> SHIPPED — *Makeup lessons* (6 days), *Editing a student's contact details* (6 weeks), and
> *Pay and claim from the parent's invoice list* (caught during the session that shipped
> it). The item bodies were correct every time; these lists were not, and a list is what
> someone picking work actually reads. **When an item ships, delete it here and in its own section, then grep this
> document for its name before you close the file.** Tick the matching handover task only when its full scope is complete.

### Current build order — 31 December 2026

The owner requested this eight-task sequence at the top of the handover so each session
can see what remains. Check infrastructure first to avoid combining a host move with the rename.

[Decisions for Waves 16–19](#decisions-settled-2026-12-20) still hold.

#### 1. January billing

Bill December 2026 from 1 January 2027 SGT. Keep [S1’s manual review](docs/plans/COMMENT_PURGE_PLAN.md) alongside the automated freeze.
Follow the [December delivery rule](INVOICE_RUNBOOK.md#december-2026-delivery). Only the owner
can clear the freeze after billing, verified delivery, reconciliation and backup.

#### Any time

*Audit every test for stale ones* can continue with non-billing tests alone. Billing code and schema changes wait until December is billed. Removing database functions still needs separate approval.

#### After December is billed

The owner must complete [After generating](INVOICE_RUNBOOK.md#after-generating) and remove
`scripts/billing-freeze.txt` before execution resumes. Outstanding balances alone do not delay
development. Each task needs separate approval. Engineering checks can run alongside
independent work where the hold permits.

| Task | Dependencies and scope |
|---|---|
| 2. Infrastructure | Record [hosting, privacy and recovery checks](docs/plans/SWIMCHAPTER_RENAME_PLAN.md#2-confirm-hosting-mail-and-design). If the current host qualifies and stays, this completes task 2. If moving, first resolve [interrupted staff updates](#finish-interrupted-school-suspensions-and-reactivations--m-2026-12-31-hosting-rehearsal) and verify rollback in a separate migration project. |
| 3. SwimChapter | [Rename the product](docs/plans/SWIMCHAPTER_RENAME_PLAN.md) (**M**) after infrastructure checks. Prove recovery before replacing payment links. |
| 4. Billing | Investigate the eight cases, fix confirmed issues and improve automatic refresh and error states for **Recorded after billing**. Decide on [reviewed billing](HANDOVER.md#pending-plans-after-the-freeze) before package changes. Activation needs separate approval. |
| 5. Product | Post-expiry make-ups (**M**) and both parent package displays (**S**). Once payment rules are stable, deliver the Wave 19 Attendance CSV (**M**) with Admin list follow-ups (**M**). |
| 6. Commercial readiness | Two-step admin sign-in, school agreements and a fictional onboarding rehearsal. |
| 7. Mobile readiness | Ship [checked PayNow numbers](#make-payment-qrs-only-from-a-checked-paynow-number--m-2026-12-31) (**M**) first. Verify [backup retention](#back-up-the-live-database-every-day--m-2026-12-25-privacy-check). Deliver account deletion (**L**) and the [full privacy policy](#publish-the-full-privacy-policy-with-account-deletion--s-2026-12-25-store-build-planning) (**S**) together, then test native builds (**M**). |
| 8. Distribution | Submit to both stores, then implement push notifications (**M**). |

#### Wave 15 — workflow reference

All five units were built. See the [workflow plan](docs/plans/WORKFLOW_IMPROVEMENT_PLAN.md)
for the verification status and HANDOVER §9 for the current verification workflow.

#### Parked work

- [Daily backups and file recovery](#back-up-the-live-database-every-day--m-2026-12-25-privacy-check) are deferred. Follow the manual routine in the private infrastructure guide.
- [Prioritise Home's to-do list](#prioritise-homes-to-do-list) when the school is ready to review dashboard tasks.
- Adjustment invoices need an `invoices.kind` as the first step of the feature that issues one.
- PayNow statement import and household split billing remain parked. Agree how to split credits before splitting invoices.
- Keep scheduled reminders and low-balance nudges parked while cron is off. Revisit bulk WhatsApp on tenant request.
- Revisit Supabase's new local stack when it leaves experimental status.
- *Run the overnight loop as a separate macOS user* remains deferred by user choice (2026-12-18).

#### Decisions settled 2026-12-20

| Decision | Answer | Consequence |
|---|---|---|
| Search and filters | Keep the search box and existing field selectors. Combine the chosen search field with column filters. | An admin can find a student by name within a filtered group. Keep useful shortcuts and consolidate duplicate controls. |
| Large tables | Keep the 1,000-row API limit. Search, filter and sort in the database before paging. | All matching rows remain reachable. Export them in batches using the same filters and order. |
| Table filters | Match any value within a column and all filtered columns. Offer Clear all. | Monday and Tuesday plus Coach Lee shows only Lee’s lessons on either day. |
| Package draw order | Use eligible packages in earliest-expiry order, then those without expiry. | Skip expiry reminders for packages without an end date. |
| Absence notice | Keep one notice period in hours per business for individual lessons and undated packages. [Decision 2](docs/plans/BILLING_SIMPLIFICATION_PLAN.md) will replace today's staff message entry with parent app notice or a timely Absent mark. | Timely notice avoids the charge. Absence never consumes a dated package credit. |
| Post-expiry make-up | An admin links one booking to a specific miss and sets its deadline. | Only that lesson can use a remaining credit from the expired package. |
| Charged absence | A free replacement requires an admin to waive the original charge or restore the credit. | Otherwise the replacement is charged separately. |
| Student progress | Coaches post dated updates. Admins see them immediately and review them before sharing with parents. | Admins retain control of grades, promotions and corrections. Show assessment results and level changes on the timeline. |
| CSV swimming level | Use the official level effective on the lesson date. | A June promotion leaves March unchanged. Proposed fallback for missing history is a blank cell. |
| CSV layout | Export one row per student per lesson. | Two lessons on one day produce two independently sortable rows for that student. |

#### Decisions settled 2026-12-16

| Decision | Answer | Consequence for the order |
|---|---|---|
| Does the duplicate-child guard also refuse a match with an INACTIVE child? | **Yes** — tell the admin to restore the child or add a birthday | Prod's one real duplicate (Little Orcas) was re-added two minutes after the first record was set inactive, so an active-only probe would have missed it |
| Where does a new check on JS/TS code live? | **An ESLint rule in `tools/eslint`**, not another grep script | The home exists since 2026-12-16: `tools/eslint/lint.config.mjs` + `promises.mjs`, run by `scripts/check-lint.sh` |
| Native builds? | **Parked until 2026-12-25**, when the user started the preparation | See *Native store builds*. |

### Decisions from the older rankings that still bind

_The rankings themselves are finished: `docs/BACKLOG_SHIPPED.md`._

#### Decisions settled 2026-10-05

| Decision | Answer | Consequence for the order |
|---|---|---|
| What role will the co-admin hire hold? | **Front desk** (standard role): attendance, make-ups, ops — *"nothing finance related"* (user) | Operations = Edit, every money area = None. *A co-admin without pricing access may see NO teaching coach* now hits **exactly this hire** → must be confirmed and fixed before they start. No area at View → *Hide edit controls* → *Deliberately not doing* |
| Show package refunds to the parent? | **No** — 2026-09-27's "nothing in-app for now" stands | → *Deliberately not doing* |
| When does *Inject the database clock* run? | ~~Mid-October, after September is billed~~ → **after *Package-funded lessons need no monthly run*** (user, later the same day) | Wave 7. Not mid-billing (it touches the guards the monthly run depends on) |
| Should package lessons still need the monthly run? | **No** — rethought by the user after September's billing check: the package purchase IS the invoice; only ad-hoc lessons need generation | New item *Package-funded lessons need no monthly run* (L), ranked **ahead of the DB clock** — both rewrite the billing guards, and the clock first would convert functions this rewrites |

#### Decisions settled 2026-09-27

| Decision | Answer | Consequence for the order |
|---|---|---|
| Co-admin permissions — now or later? | **NOW** — a co-admin will be hired within ~3 months | *Split co-admin permissions* goes to the head of the queue, alone, before any new admin surface (every surface built first would be retrofitted) |
| Permission shape | **Owner-defined ROLES**, each a grid of **8 areas × None / View / Edit** (11 in planning; the four ops areas merged into one `operations` area in step 0, 2026-09-27, because they read each other's data. Refined in planning: every area is money OR operations, never both — `docs/plans/archive/ROLES_PERMISSIONS_PLAN.md` §3); a few **starter presets** the owner can copy and edit; **all areas at once**, not phased | Server-side enforcement per area (RLS/RPC), not UI hiding. Size **L** (~1–2 weeks) |
| Can admin/role management be granted? | **Yes, grantable** | Escalation guard is mandatory: a delegate can grant only capabilities they hold themselves, and can never modify or remove the owner |
| Package revenue on the accounting page | **Counted when the package is PAID** (cash, in the month paid) | New item *Package revenue on the accounting page*. A deliberate exception to 2026-08-16's accrual basis — recorded so it is not "fixed" back |
| Refunds | ~~Owner-only~~ **grantable via `packages:edit`** (refined in planning — the user made every area grantable; the standard roles give it to Full admin only); package-only (monthly invoices already correct via credit notes); a refund **subtracts from the month it is paid out** (mirrors the line above) | *In-app package refunds* ships right after package revenue, same lane (shared surface: the accounting page) |
| Per-child make-up | **Not needed** — no child is enrolled in every group class of their kind | → *Deliberately not doing* |
| PayNow statement import | **Not yet** — ~9 invoices/month is fine by hand | Stays parked under *Automatic PayNow payment detection* |
| Parallel sessions | **2 lanes** | Waves below are written as two lanes |

#### The six decisions this ranking rests on (settled 2026-08-08)

| Decision | Answer | Consequence for the order |
|---|---|---|
| Split co-admin permissions? | **Yes eventually, not now** | *Split co-admin permissions* moves to Later. The first real need — an **owner-only accounting page** — needs no capability model, because `is_tenant_owner()` already exists |
| Coach per class or per lesson? | **Substitute per LESSON; shadow per CLASS** *(revised 2026-08-12)* | A permanent handover already works. The 2026-08-08 answer was "both per lesson", and the shadow half was **wrong**: a trainee is staffed to a class for a term, not signed up lesson by lesson. Shipped per-lesson on 2026-08-11 and moved to `class_shadow_coaches` on 2026-08-12 — cheap only because production held zero roster rows |
| Trainee coach pay? | **Their own SHADOW rate** *(revised 2026-08-12)* | A shadowed lesson produces two payout rows. "Their own rate" originally meant their teaching rate, which pays a trainee a full coach's wage; `coach_rates` gained a role so a coach can hold both, and payroll REFUSES rather than fall back when no shadow rate is in force |
| Substitute pay? | **Whoever actually taught it** | The session override moves money, so it is a wages change, not just a roster label |
| Multiple classes per child? | **Yes, and soon** | **SHIPPED 2026-08-11** as Wave 2 (PRD §7.4). The ranking was right: it dropped `one_active_enrolment_per_student`, and three pieces of code turned out to be correct only because that index held. Everything enrolment-shaped built after this inherits the new model |
| Native store builds ($99/yr)? | **Not yet — stay web-only** | *Push notifications* stays blocked. **Settled by what shipped 2026-08-09:** the static PayNow QR upload was neither deleted nor hidden — it is **collapsed behind a disclosure and always present**, which keeps the native fallback path alive *and* survives a stored-but-unencodable PayNow ID. Any future native decision inherits that, not a conditional |

#### Three more settled 2026-08-16 (the re-rank after referrals shipped)

| Decision | Answer | Consequence |
|---|---|---|
| Revenue: accrual or cash? | **Accrual** — revenue = invoices *issued* in the month | Settles *An owner-only accounting page*'s decide-first question. Sum `invoices` issued that month **plus** `student_settlements.amount where kind='paid_outside'`; do **not** ship a partial figure |
| Enable cron, or stay manual? | **Manual, for now** | Parks the whole scheduled-reminder tail: *unprompted low-balance nudge*, *automated reminder workflows*, the referral *reward-expiry* nudge. The WhatsApp click-through queue stays the chasing tool. The invoice/credit-note email chain is NOT cron-gated and stays buildable |
| Multi-language? | **Refused** | Low value for the target base; English-only is enough. Moved to *Deliberately not doing* with a Mandarin-for-pickup revisit trigger. Stops it accruing retrofit tax unranked |

**Also settled:** WhatsApp and, once native builds exist, push outrank email (user, 2026-11-19): invoice emails are off and the wa.me queue
is enough for now. Bulk WhatsApp only on a real tenant's request. Cron stays off; revisit if the WhatsApp click-through queue stops scaling.
Household split billing needs a credit-splitting rule first. For automatic PayNow detection, the CSV import is the 10% worth doing first.

---

## Coach workflow

### ~~A child in EVERY class of their kind has no per-child make-up~~ — **S/M** — **NOT DOING 2026-09-27** → *Deliberately not doing*
When a child is enrolled in every class of their category, there is nowhere to guest them
into, so a missed lesson has no per-child remedy at all.

**Why:** Wave 2 (`20260811000100`) did not create this gap — it *revealed* one the dropped
constraint was hiding. `book_makeup()` now refuses every class the child is actively in
(it must: booking into their other class bills correctly but **silently voids** the
make-up — the child attends the lesson they were already attending and gets nothing
replacing the missed one). The Make-ups modal shows the existing "no other class of the
same kind" panel and routes to **Extra lesson** — but `schedule_extra_lesson(class_id,
date, reason)` is **class-wide**: it creates an off-schedule session that *every* enrolled
child is then expected at. That is not a per-child make-up, and each of those children
becomes a lesson someone must mark or the month blocks.

**Notes:** the honest workarounds today are a whole-class extra lesson, or marking the
miss non-billable so the family is not charged. A real fix is probably a per-child
off-schedule session — one child, one date, priced at their home rate — which is close to
the guest-pass shape already in `makeup_bookings` but with the child's own class as host.
**Do not "fix" it by relaxing the own-class refusal**; that is the silent-void case, and
it is pinned by `multi_class.test.sql`. Only bites a business whose category has few
classes and a keen swimmer in all of them, which is why it is filed rather than built.

### ~~A different-coach PRIVATE make-up~~ — **M** — **NOT DOING 2026-09-27** → *Deliberately not doing*
A private-category make-up today is an **Extra lesson of the child's own class** — same
coach by construction. A school whose private coach is away wants the make-up taught by a
*different* coach, which means a temporary one-off class (its own coach, rate, wage row,
and cleanup) or a per-lesson coach override. Deliberately deferred from the guest-pass
work: real complexity, no requester yet.

## Billing and payments

### Make up a missed lesson after package expiry — **M** `[2026-12-20]`
Allow an eligible missed lesson to be made up after expiry against the original package.
See [B3](docs/plans/ADMIN_WAVES_16_19_PLAN.md#b3--post-expiry-make-up) for the owner's booking and funding rules.

**Why:** A student misses the final lesson on Monday, the package expires on Tuesday and the first
available make-up is Wednesday. The family risks an extra charge because coverage uses the lesson date.

**Notes:** An admin sets a deadline for one make-up linked to the missed lesson and its original
dated package. The make-up must take place by that deadline. On attendance, draw one remaining
credit from that package, even if a renewal is active. Prevent duplicate use of the miss.
The package's expiry and the availability of its other credits stay unchanged.

### Adjustment invoices need an `invoices.kind` before anyone issues one — **M** `[raised 2026-12-13, comment purge triage §7.208]`
One invoice per parent per month is a UNIQUE constraint (`invoices_parent_tenant_month_key`, `20260718001100`), and the
engine's `already_exists` path skips that parent for the month. A standalone/adjustment invoice written into a month
the engine has not yet billed would make the engine skip that family's lessons for the month — a silent permanent
underbill once the month seals.

**Parked 2026-12-16 with the user:** step 1 of whatever feature first issues an adjustment invoice, never built alone.

**Why:** nothing issues an adjustment invoice today (the partial-payment work chose a write-off ramp instead,
§8.84), so this is a hazard for whoever builds one, not a live bug.

**Notes:** the shape is `invoices.kind` (`'lessons'` / `'adjustment'`), a partial unique index per kind, and the
engine's existing-invoice guard filtered to `kind = 'lessons'` — an engine change, so billing path. Today's
behaviour is pinned by `constraints.test.sql` case 2 (proven red with the constraint dropped, 2026-12-13); change
that test deliberately when this is built. Decision D3 of `COMMENT_PURGE_PLAN.md` Phase 3.

### Automatic PayNow payment detection — **L** `[MVP-excluded]` `[Phase 3]`
Reconcile incoming PayNow transfers against outstanding invoices automatically.

**Why:** marking invoices paid by hand is the coach's most repetitive monthly chore, and
the one most likely to be done wrong or late — every "have you paid?" message to a
parent who already paid comes from this gap.

**Notes:** the hard part isn't SwimSync, it's the bank. Singapore retail bank feeds
aren't openly available to a part-timer; realistically this needs either a payments
provider or manual bank-statement import. **A CSV/statement import that suggests matches
is the 10% of this that delivers 80% of the value** and is an M, not an L — worth
considering first.

### ~~In-app payment gateway~~ — **L** — **NOT DOING 2026-12-16** → *Deliberately not doing*
Take card/PayNow payment inside the app rather than sending parents to a QR code.

**Why:** removes the "did they actually pay?" gap entirely, and gets rid of manual
verification with it.

**Notes:** in tension with the product's whole economic premise. PayNow QR is **free**;
a gateway takes a cut of a part-time coach's margin, and the current stack is
deliberately $0. Probably only makes sense if SwimSync ever serves coaches other than
its owner. Related: automatic PayNow detection above gets much of the benefit without
the fee.

### The UNPROMPTED parent low-balance nudge — **S**
Automatically email/notify the parent when their package runs low or nears expiry, WITHOUT
the admin sending a renewal offer.

**Why:** the admin-triggered renewal offer now exists (PRD §7.16, its own email), but it is
worked by hand. This is the parent-side, no-admin-action version. **Notes:** all the pieces
exist — `package_renewal_candidates()` is the "who", `package-emails` the delivery — so it
is a scheduled check away, gated on cron (same blocker as the invoice reminder chain).

### ~~Show package refunds to the parent~~ — **S** — **NOT DOING 2026-10-05** → *Deliberately not doing*
Show a recorded package refund on the parent's Billing card (*"Refunded S$X on <date>"*), and email them when one is
recorded.

**Why:** *In-app package refunds* (`docs/plans/archive/PACKAGE_REVENUE_REFUNDS_PLAN.md`) records refunds admin-side only — the
user chose "nothing in-app for now" (2026-09-27); the family hears about it from the business directly. **Notes:** the
email goes through `package-emails`; if it sends per refund, inherit the crash-safe claim pattern (Wave 1 lane 2)
rather than staying stateless. Needs a parent-scoped SELECT on `package_refunds` (today it is admin-only).

### Household-level split billing — **M** `[MVP-excluded]`
Let two parents (e.g. separated households) each receive a share of the invoice.

**Why:** requested often enough in family-facing products to be worth recording. Today
one invoice goes to one parent account, and any splitting happens between the parents
off-platform.

**Notes:** A student can have only one linked parent account. Split billing would need
a separate payer model, a split rule and a decision about which account receives a correction. Credit is
pooled **per parent** (`docs/ARCHITECTURE.md` §6), so splitting invoices without splitting credit
would produce a ledger nobody can explain.

### ~~Child identification: NRIC last 4~~ — **S** — _declined 2026-07-19; moved to *Deliberately not doing* 2026-09-27_
Capture the last 4 characters of a child's NRIC as part of their identity.

**Status:** the problem this existed to solve — a coach with two students called "Ethan
Tan" picking the wrong one — **is solved**, using **name + date of birth** instead
(PRD §5.1). The stored `age` column is retired and age is derived. So this item is kept
only for its reasoning, not as work.

**Why NRIC was declined:** partial NRIC (last 3 digits + checksum) is **still personal
data** under PDPC guidance and its collection is restricted, so storing it needs a
standing justification — and it would put regulated data on every coach's roster, since
coaches can already read any student in their class. Date of birth was **already
collected and already required** by the add-child form, so it answers the same question
with no new personal data and no regulatory question at all.

**Revisit only if** a real collision proves DOB insufficient — two children of the same
name *and* the same birthday at one business. That has never happened, and the identity
index would refuse the second one loudly rather than silently confusing them.

---

### Make payment QRs only from a checked PayNow number — **M** `[2026-12-31]`
Stop schools uploading a QR picture. Refuse a PayNow number that can't work, then show the admin a test QR to scan.

**Why:** a mobile number with the wrong number of digits saves with only a warning, and UENs aren't checked. Parents then get no QR.
A wrong but valid number could send their payments to a stranger. Store reviewers also can't reach the upload, because it needs an admin login.

**Notes:** decided by the owner on 2026-12-31. It replaces PRD §7.10 and §7.21, which say the upload is always kept.
- **Order:** the number check ships before or with the removal. Build after December is billed and before the store builds. It touches frozen files.
- **Check:** a mobile number needs 8 digits and a UEN a valid format. After saving, the admin scans a test QR with their bank app, checks the account name and leaves without paying.
  When both numbers are saved the UEN is used, so test each one by itself.
- **Remove:** the upload in the coach app, the picture as the parent's backup (`usePay.ts`) and "QR image added" in `setupSteps.ts`, which counts a picture alone as done.
- Keep the PayNow number, amount and reference as text when no QR can be made (PRD §7.21). Check the public invoice and package links too: they show *not found* today.
- **Tests that expect the upload:** `verify-paynow-fallback`, `verify-app-coach-settings` and the app and Admin unit tests found by searching for `paynow_qr_url` and `image-picker`.
  Change them in the same release, with the photo texts in [store plan](docs/plans/STORE_BUILD_PLAN.md) steps 5 and 11.
- **Before removing the picture,** every school that has one needs a number that can make a QR. An empty number or an old nine-digit mobile can't. On
  2026-12-31 the one live school with a picture had a valid 8-digit mobile.
- **Then retire the stored pictures.** Each stays open to anyone with its old link in the public `paynow-qr` bucket. Plan their removal and check the links stop working.
- **Ask the owner before building:** bills use a new number the moment it saves, before the admin scans the test QR. Should the old number stay
  in use until the admin confirms the account name?

## Notifications and reminders

### One-click bulk WhatsApp sends (Cloud API) — **M** `[Phase 3]`
Send the payment reminder to every unpaid parent with ONE click, server-side, instead
of one Send per chat via the wa.me click-through queue.

**Why:** the queue costs the admin one press of Send per parent (deliberate — that press
is WhatsApp's anti-spam boundary and the wa.me path cannot legitimately remove it). At
some roster size, or for tenants who want unattended sends, that stops being acceptable.

**Notes:** decided with the user 2026-08-02 (`docs/design/PAYMENT_COLLECTION_DESIGN.md`):
the only legitimate path is Meta's WhatsApp Business Platform (Cloud API) — utility
template messages to SG numbers at ≈S$0.02 each (≈S$1–5/month at 50–200 msgs), which the
user judged plausibly acceptable. The cost is friction, not money: a dedicated phone
number NOT registered on the consumer/Business app, Meta business setup, pre-approved
message template, and unverified accounts cap at 250 business-initiated conversations
per 24h (sufficient here; full verification lifts it). Sequence strictly after the
wa.me queue ships and only if a real tenant asks. **2026-11-19, user:** with invoice emails switched off, WhatsApp
is now the reminder channel — but *"the queue is fine for now"*, so this stays parked.

### Push notifications — **M** `[MVP-excluded]`
Native push to parents and coaches.

**Why:** the natural home for the reminders above, and for "attendance marked" /
"invoice ready."

**Notes:** **blocked on native store builds** — push doesn't work on the static web app
that's currently deployed, so this can't precede the platform item below. Note that
Notification Preferences buttons were **removed** from coach Settings and parent Profile
as dead stubs; `docs/ARCHITECTURE.md` §12 has the restore notes. Don't re-add the button until there's
a real feature behind it.

#### Push notification list
**The running list** (user, 2026-12-24). When a decision says "push will do this later", add a row here in the same change. Every row waits for
the phone app. The last column is what happens until then.

| Who | When | Asked for in | Until then |
|---|---|---|---|
| Coach | A progress update is due for a child | [Wave 18 plan](docs/plans/archive/WAVE18_PROGRESS_PLAN.md), user 2026-12-24 | Number on the Students tab |
| Parent | The school shares a progress update | [Wave 18 plan](docs/plans/archive/WAVE18_PROGRESS_PLAN.md), user 2026-12-24 | Line on Home until opened |
| Parent | An invoice is ready | *Push notifications* above | WhatsApp queue |
| Parent | Attendance is marked | *Push notifications* above | Shown in the app |
| Parent | An invoice is still unpaid | *Automated reminder workflows* below. Also needs cron | WhatsApp queue |
| Parent | A package is running low | *The UNPROMPTED parent low-balance nudge*. Also needs cron | The admin sends a renewal offer |
| Parent | A referral reward is about to expire | *Three more settled 2026-08-16* above. Also needs cron | Nothing |

### Automated reminder workflows — **M** `[MVP-excluded]` `[Phase 3]`
Scheduled, rules-driven nudges (e.g. "invoice unpaid after 7 days") rather than one-off
sends.

**Why:** turns chasing payment from a thing the coach remembers to do into a thing that
just happens.

**Notes:** needs a delivery channel first (email above), **and a scheduler** — there's
no cron on the free tier, which is the same constraint that makes invoicing manual. That
constraint is the real gate here, not the feature.

---

## Admin and operations

### Refresh Recorded after billing when a month closes — **S** `[2026-12-31]`

Refresh the late-lesson report after a run. Distinguish loading, failure and a confirmed
empty result. Test closing a month without leaving the page, a failed reload and a retry.

**Why** Monthly invoices currently loads this report on entry. A stale or failed read
can look like no lessons need attention. Use the [December check](INVOICE_RUNBOOK.md#december-2026-delivery)
pending a separately approved fix after clearance.

### Check invoice emails before repeating Generate — **S** `[2026-12-30, runbook review]`
Prepare a read-only operator check for one school and month. List references, email
states, amounts, payment status and open payment claims for possible retries.

**Why** A family may pay between runs. The [large-month checklist](INVOICE_RUNBOOK.md#a-big-month-hundreds-of-invoices-2026-11-17)
calls for a check before retries, but the unsent count cannot show who has paid.

Report the verified email mode and the time checked. Never authorise a retry from a snapshot.
Flag disabled or unknown email, incomplete data, settled bills, open payment claims and
in-flight sends. Test a synthetic `SENDING` row becoming `RETRYABLE` at 15 minutes alongside
`discoverUnsentInvoices` and `email_claim.test.sql`. Test credit-covered bills separately.
Include a fresh check immediately before each retry in the large-month and recovery instructions.
Leave delivery behaviour and settings unchanged.

### A misleading reason on an earlier price start date — **S** `[2026-12-23]`
A trial invoiced at exactly the class price blocks an earlier start date. It is safe, but the reason shown is misleading.

**Why:** it only confuses the admin.

### Automatic billing — **M** `[2026-12-22]`
"Send invoices automatically" and its day are shown but locked, because no scheduled job calls the billing engine (user, 2026-12-24).

**Why:** the user presses Generate every month.

**Notes:** when it is built, unlock both settings (`InvoiceSettingsForm.tsx`, `invoiceSettings.ts`), and email the admin when a run stops for a S$0 class, as it does for unmarked
lessons. Until then the locked day still decides when an unbilled month is flagged (`lib/billingMonths.ts`), and a school can't change it.

### Admin list follow-ups

**M** [2026-12-21] — Measure latency on large authorised lists that need
complete reads before display. Separate requests can see different revisions. Multi-page
reads reject detected drift and may require retry during concurrent edits. Check the
separate sale pickers, the Unassigned class picker and lesson coach history beyond 1,000 rows.
Keep settings-dependent referral and renewal wording accurate when the business read fails.
Review dashboard and Students links that suggest edits to Packages View users.
Role changes in another session require a refresh for updated controls. Server permissions still apply.

### Prioritise Home's to-do list

**M** [2026-12-26] — Give each task a visible priority and show higher priorities first. Several tasks can share
a priority. Decide what makes each type of task urgent before building this. Avoid a fixed numbered list.

**Why** When several tasks are waiting, an admin needs to see which deadlines and financial consequences
require attention first, even after the school has contacted every family whose package ended.

**Notes** Only the general priority system is deferred. The current billing build includes the first-position
package follow-up and annual holiday review.

### Rare billing cases left after batches 3 to 5 — **M** `[2026-12-25]`
The original list came from source review. The [second review, report C](docs/plans/README.md#round-2--product-readiness)
compares each hypothesis with later tests. Reproduce before calling any item a current bug.
Start with school boundaries (4) and newly payable lessons during Generate (2).

1. **An invoiced package lesson set to Absent and back to Present** gives the package lesson back but doesn't take it again (`handle_attendance_update`).
2. **A lesson marked, or a day restored, in the seconds while Generate runs** is left off that invoice. It shows under *Recorded after billing*.
3. **Restore and Generate at the same moment** can stop each other. One is refused and trying again works.
4. **A child who moved school:** `package_candidates_for` and `package_month_funding` don't check which school a settlement belongs to. The engine, Restore and `unbilled_sealed_lessons` do.
5. **An invoice line whose mark was deleted** during Generate is still written. No screen deletes a mark. Refusing it breaks 19 database test files that write lines without marks.
6. **A coach who shadowed a class until today and takes it over today** sees *Shadowing* on today's line in the pay breakdown. The amount is right. The label needs the reason saved with each pay line.
7. **Two saves in the same second, through the API only:** a disabled coach's cover can end up on a lesson moved past the day they were disabled, and a direct edit of a shadow's start can
   stop a disable, which works when tried again.
8. **Only in a school that charges for missed lessons:** when a package is extended, or gets its end date back, around a voided day, a free miss can be charged or use a package lesson. *Undo charge* puts it right. A random test found one of
   the two cases. Exact steps: *Accepted* and *Left out* in the [lesson order plan](docs/plans/LESSON_ORDER_PLAN.md).

**Why:** each could charge a family wrongly, or not at all.

### Attendance Log CSV by student and lesson — **M** `[2026-12-20]`
Export one row per student per lesson, preserving the Attendance Log filters. Identify students
internally by ID so namesakes stay separate. Keep Student name, Class title and Coach (including cover
and shadows). Include Payment model, Class type,
Swimming level, `classId`, Location, Lesson day, Start time, End time, Date, Attendance and Remarks.

**Why:** Admins can sort and filter lessons independently, including two lessons on the same day.
Each row keeps the class, times, mark and remarks together.

**Payment model** (owner, 2026-12-31) says how that lesson was actually paid: Package, Ad-hoc, Not charged or Not decided yet, and Unknown
where an old lesson can't be proven. Show the type only, never an amount. Anyone who can export attendance sees it.

**Notes:** Use the official level effective on the lesson date, from `student_level_history` (kept since v1.3.2, 2026-12-24).
A later promotion must leave earlier lessons unchanged. Default to blank when history is unavailable.

### ~~More polished dashboards~~ — **RETIRED 2026-08-16** `[Phase 2]`
Richer metrics on the admin dashboard. **Retired with the user 2026-08-16** — the item's own
standing instruction was "delete if a real question ever replaces it", and none has. No
specific pain behind it. Moved to *Deliberately not doing*; the concrete money question
("how much am I owed / did I earn?") is served by *An owner-only accounting page* instead.

### ~~Hide edit controls page by page for a view-only role~~ — **M** — **NOT DOING 2026-10-05** → *Deliberately not doing*
Roles' P5 said a View-only area shows its pages with the edit controls **hidden**, not disabled. What shipped is the
page-level half: `RequiresTenant` renders a one-line *"View only — your role can't change this."* notice above the
page. The buttons themselves still render; pressing one gets the server's refusal (RLS / `has_admin_area`), shown as
the page's normal error. Safe, but noisy.

**Why:** every edit control on ~20 operations and money pages would need a `can(perms, area, 'edit')` guard — the
hook exists (`usePermissions()` + `lib/permissions.ts`), the per-page pass does not. **Notes:** only bites a CUSTOM
role with an area at View; every standard role is Edit or None on each area except Operations for money-only
roles. Do it before the co-admin hire if the owner builds such a role.

## Platform and reach

### Rehearse the first external school onboarding — **S** `[2026-12-31]`

Walk a fictional school through the existing setup checklist, staff access, first attendance,
billing, a payment claim and handover. [Round 2, report B](docs/plans/README.md#round-2--product-readiness)
has the proposed walkthrough. No live school creation or self-service signup.

**Why** Completing configuration alone cannot establish who can see each family, whether
the payment destination is correct or who handles a failed invitation or disputed payment.

### Finish interrupted school suspensions and reactivations — **M** `[2026-12-31, hosting rehearsal]`

Keep this item open until verified, even if the current host stays. Complete it before any host migration.

Show the platform admin which staff logins have been verified and which still need attention.
Resume unfinished work in small batches. Check the current school state and each person's
eligibility again before retrying. Keep individually disabled coaches and admins blocked.

**Why** The school can change state before every staff login is updated. A retry can hit
the same limit again. On reactivation, a failed verification read can look like a cleared ban.

**Checks** Interrupt both operations after the school changes state and partway through
the staff list. Test a failed write, a missing user and a failed final read, including when the
write succeeded. Require positive confirmation of each intended login state before reporting
success. Prove retries make progress without undoing newer decisions, granting access to a
suspended school or changing another school's staff. Cover 23 and 24 staff under a simulated
50-call limit and verify the outcome independently.

### Verify contextual help with device screen readers — **S** `[2026-12-20, info-help handoff]`

**Deferred by the owner on 30 December 2026.** The owner reported that all five
regular iPhone checks passed across registration, parent contact details, coach
PayNow settings, Admin levels and manual billing help. VoiceOver and TalkBack
were not tested. Neither check is a current priority.

**Why** Browser checks and native component tests cannot establish whether VoiceOver
and TalkBack announce each help button and return to the right form field on a phone.

**Notes** Follow the [information help plan](docs/plans/archive/INFORMATION_TOOLTIP_PLAN.md).
Check reading order, focus return, Back, edited forms and nested dialogs.

### Small parent app gaps — **S** `[2026-12-24]`
[Round 2, report D](docs/plans/README.md#round-2--product-readiness) compares current and
reviewed allocation. Verify historical balances against posting order before displaying them.

- When one shared package lesson is left and two children swim the same day, the app guesses who uses it. The database gives it to whoever is marked first.
- *Balance after* in a package's used lessons follows lesson dates, not the order they were marked.

**Why:** each can make a family's own sum disagree with the app.

**Decided by the owner, 2026-12-31:**
- **Shared last lesson:** say it isn't decided yet, such as "1 lesson left for 2 lessons on Saturday. If both attend, one will cost S$35."
  Name the child once attendance is marked. If the prices differ, show both possible amounts.
- **Package history:** list used and given-back lessons by lesson date with today's total at the top. Remove *Balance after*. Don't show
  parents when a lesson was marked, because it invites questions about late marking.
- **For admins:** show the time beside who marked each child on the lesson page. `attendance.marked_at` already stores it.

### Native store builds (iOS / Android) — **M** `[handover]`
Put the parent and coach app on the App Store and Google Play, in Singapore only.

**Why:** the app is a website opened in a browser. It can't send push notifications and parents can't find it in a store.

**Notes:** planned with the user and reviewed on 2026-12-25. The user approved the first preparation steps only: photo and camera permissions, the build file and App ID, and a privacy policy draft. The first two
went out on 2026-12-25 and nothing was sent to a store. The full plan is `docs/plans/STORE_BUILD_PLAN.md`. Any release needs the user's word.
- **Needed first:** *Rename the product to SwimChapter*, *Delete an account* and *Publish the full privacy policy with account deletion*, all below.
- **Name:** SwimChapter, chosen by the user on 2026-12-25. Another app is already called SwimSync in both stores. Follow the [rename plan](docs/plans/SWIMCHAPTER_RENAME_PLAN.md) before store submission.
  `name` in `app.json` is also the live website's title, unless `web.name` is set.
- **App ID:** `com.swimchapter.app`. It can never change after the first upload.
- **Still to build here:** a script that makes a sample school, for the store reviewers and testers. It needs one coach and two parents, one of them with a bill, and it must be able to make them again after a reviewer deletes one.
- **Still to set up:** the live database address in Expo, and the app's password reset link in the live Supabase redirect list and `supabase/config.toml`. The app sends `swimchapter:///reset-password`, with three slashes. Add the
  two-slash form as well. Without them the reset email opens the website.
- **Small choice:** the Account and Me pages would say "Build local" on a phone, because `EXPO_PUBLIC_BUILD_ID` is set only for the website.
- **Before the first submission**, settle hosting and the data agreement. Check each provider against the privacy policy. See the private index in [HANDOVER §9](HANDOVER.md#9-next-steps-pick-with-the-user).
- **Cost:** Google Play is paid (US$25). Apple's US$99 a year is not, and waits until we are ready to start the first iPhone build.
- **Still unproven:** a real store build. The phone tests run inside Expo Go, so its own photo permission has never been asked for.

### Rename the product to SwimChapter — **M** `[2026-12-25, store build planning]`
Change the name in the app, the admin panel, the guides and the emails.

**Why:** another app is already called SwimSync in both stores. A phone app called SwimChapter that still says SwimSync inside looks like a mistake to parents and store reviewers.

The [reviewed plan](docs/plans/SWIMCHAPTER_RENAME_PLAN.md) covers the public brand, internal names and launch checks. The owner still needs to approve implementation.
- Keep current payment links working until launch. [§5](docs/plans/SWIMCHAPTER_RENAME_PLAN.md#5-replace-public-payment-links-once) requires recovery proof before replacement and separate delivery approvals.
- `public-invoice` and `public-package` each hold a list of allowed web addresses. They are deployed by name, not by a push. `public-invoice` is under the billing freeze.
- `web.name` in `app.json` holds the website's title at SwimSync until this ships, and `storeIdentity.drift.test.ts` checks it. Change both together.

### Delete an account — **L** `[2026-12-25, store build planning]`
A parent asks to delete their account in the app or on a web page, and it finishes by itself.

**Why:** Apple requires it inside the app ([rule 5.1.1](https://developer.apple.com/app-store/review/guidelines/)), and Google also requires a web page for it.

**Current manual procedure** Parents can already ask by email under the live privacy policy.
Verify identity, notify the school and reply within 10 business days with the latest deletion date.
Delete the account once the last bill is issued and paid, with a hard limit of 125 days after the
request even if a bill remains unpaid. Email the parent on completion. The checklist and script
in the owner's private folder passed on a database copy and have never run on live data.

**Notes:** decided with the user on 2026-12-25. Step 9 of the store plan has every rule and check.
- Bills, credits, payments and packages stay, with names. So do attendance marks. Everything else is erased.
- **Keep every attendance mark** (user, 2026-12-25). A test on a copy of the database showed that erasing the ones no bill used makes past lessons look unmarked (`class_unmarked_lesson_pairs`), which stops billing, and changes a coach's pay (`session_pays_coach`). A child who was never billed becomes "Former student".
- A request waits until nothing is owed, but finishes within 125 days. The parent sees the exact date first, and can cancel while it waits.
- It ends the child's classes that day and tells the school. Unused lessons or credit don't stop it.
- **Parts:** the button and screens, the saved request, one database rule for "nothing is owed", a daily timer (the project has none), the erasing, the school's notice, the emails, the web page and a parent guide.
- Erase the old copies too: `audit_log`, `student_claims` and `students.provisional_contact_*` keep a child's or parent's earlier details.
- Coaches have no button. They ask their school.
- **Screen and final email** (owner, 2026-12-31): see step 9 of the store plan. Dates come first, and a failed final email never delays the erasing.

### Publish the full privacy policy with account deletion — **S** `[2026-12-25, store build planning]`
Replace the short policy on the website with the full one, which covers deleting an account inside the app.

**Why:** both stores check that the policy describes what the app does.

**Notes:** the short policy and the accept step shipped on 2026-12-25 (PRD §5.1). The full draft is kept privately, not in this public project.
- Check the full policy against the completed deletion feature, obtain owner approval and publish both together before store submission.
- Review current providers and overseas processing now, including encrypted storage, before another transfer.
- Confirm the actual retention period for deleted families in [backup copies](#back-up-the-live-database-every-day--m-2026-12-25-privacy-check) before approving the wording. Distinguish current practice from proposed automation.
- **Change both dates together:** `PRIVACY_VERSION` in the app and `private.privacy_version()` in a new migration. A test fails if they differ. A new date shows every family the Home note again.
- When the policy changes in a way that matters, tell everyone before it starts.
- Recheck the applicable Supabase data agreement on 1 January 2027. See [round 1, report D](docs/plans/README.md#round-1--six-owner-decisions).
- The user wants a written agreement with each school, drafted without a lawyer. The draft is kept outside this public project.
- Someone who signs up while the policy is being replaced can be recorded under the new date, though they read the old one.

### Two-step sign-in for school admins — **M** `[2026-12-25, privacy check]`
An admin enters a code from their phone as well as a password.

**Why:** an admin's password opens every family's details at that school. Singapore's guide on children's data lists two-step sign-in for admins, and a log of their access, as extra protection to consider.

**Scope agreed 31 December.** Require two-step sign-in for school and platform admins, including
owners and admins who coach. Initially optional for coach-only accounts. Prove sole-owner recovery
before enforcement. School owners and the platform owner must set up a second way to get codes. Other admins can skip it.
Supabase's guides don't confirm a backup authenticator for app users, so prove one works first. Removing a lost authenticator doesn't end
its sessions, so recovery must also sign the person out everywhere. The recovery steps are in the private
[round 2 decisions](docs/plans/README.md#round-2--product-readiness).

### Back up the live database every day — **M** `[2026-12-25, privacy check]`
Back up the database and the actual school logos and payment images every day.
Encrypt the copies, delete them on time and test recovery with the original service offline.
Never put copies or keys in this public project, including branches, releases and CI artifacts.

**Why:** a mistake or a fault could lose every family's records and bills for good.

**Owner decision, 31 December.** Keep backups manual. Limit recovery copies to 30 days from
capture or the earlier applicable erasure deadline. Verify replacement and removal before
promising this in the policy. Reconsider managed backups only after
the first actual school onboards. Independent coaches alone do not trigger that review.
Check both projects' costs and file coverage then. See the private infrastructure guide in
[HANDOVER §9](HANDOVER.md#9-next-steps-pick-with-the-user) for current practice and recovery evidence.

**Checks before automation** Compare the source against an approved table and column list.
The prototype's minimum list allowed unexpected fields. Stop on unreviewed changes or
missing school data. Test a restricted reader on two fictional schools, including denied writes
and denied access to sessions. A failed replacement must invalidate the current success status.
Verify that failure after restart and confirm delivery of recovery alerts.

**Required recovery checks** Restored rows can still point at the previous project's files.
Use fictional schools to prove the file check fails on a stale address, missing file or wrong image.
Before reopening access, verify file contents and payment destinations by school, fresh sign-ins,
role permissions and school separation. Reconcile attendance, invoices, payments, credits,
packages and pay against independent records, including changes since the copy. Block reopening
on any unexplained difference, revived account or retired link that works again.
Require recovery from another device and proof that missed-run alerts reach the owner before
calling backups operational.

### Remove old names and staff details on time — **M** `[2026-12-25, store build planning]`
Take the names off bills, credits, payments, packages and the attendance behind them 7 years after the bill, and erase a coach's or admin's details once they are no longer needed.

**Why:** the privacy policy promises the first. Singapore's data law says not to keep personal details longer than needed.

**Notes:** the first bills were made in August 2026, so the first names are due in August 2033.
- **Coaches and admins** (user, 2026-12-25): erase their contact details when the account closes, and keep lesson and pay records for 7 years.
- **Also:** delete accounts nobody has used for a set time, and details a school added for a parent who never signed up. The user chose 24 and 12 months on 2026-12-25, and the live policy promises both.
- It can use the daily timer from *Delete an account*.

### Schools can use their own web addresses — **M** `[2026-12-25, store build planning]`
A school uses its own address for the parent and coach app, and another for the admin panel, such as `app.` and `admin.` in front of its own domain. Still one app of each kind, one database, and one phone app in the stores.

**Why:** the user expects most swim schools to want their own web page or address.

**Notes:** suggested order, not decided: after the store launch, and when a school agrees to pay for it.
- **Build once:** store each school's addresses, show its name and logo, and send bills, package pages, invites, WhatsApp messages and emails to the right address.
- Security stays with the login, never the address. Decide what a person from another school sees there.
- **Fixed in code or settings today:** `ALLOWED_ORIGINS` in `public-invoice` and `public-package`, `APP_URL`, `NEXT_PUBLIC_APP_URL`, the allowed origins in the admin's `api/version/route.ts`, and `useGenerateOffers.ts`. That one
  removes `admin.` from the current address, so it would leave out the `app.` part.
- **For each school:** two addresses in Vercel, the school's DNS records and two entries in the Supabase redirect list. Then test sign-in, password reset, a bill link and an invite.
- Password reset emails have one sender and design for all schools. Our own address must keep working, in case a school's domain expires.
- A smaller idea, also not decided: a public page for each school on our own address, using the `slug` it already has.

### ~~Multi-language support~~ — **REFUSED 2026-08-16** `[MVP-excluded]`
Beyond English. **Refused with the user 2026-08-16:** low value for the customer base being
sought, English-only is enough, and it was accruing retrofit tax unranked. Moved to
*Deliberately not doing*. **Revisit trigger:** Mandarin for grandparents doing pickup, if a
real tenant asks — that is the one honest reason, and nobody has.

---

## Foundations and engineering debt

These aren't features; they're the things that will make future features cost more, or
that are quietly waiting to break something.

[Round 1, report C](docs/plans/README.md#round-1--six-owner-decisions) covers both release checks below and the
browser audit. The join-code and edit-child checks are fixed on local branch `test/driver-visible-checks`, not merged.

### Recheck the remote release during the deploy window — **S** `[2026-12-29]`
**Built on local branch `fix/deploy-hook-checks`, not merged.** Delete this item when the branch lands.

Test a second checkout moving remote main or the live tag after the release is marked.
Refuse the next production command if the remote state changed or comparison evidence expired.

**Why** The hook checks remote state when marking. During the next two hours it checks the
local tracking branch, which only reflects another checkout’s push after a fetch.

### Distinguish shell redirection from a second deployment command — **S** `[2026-12-29]`
**Built on local branch `fix/deploy-hook-checks`, not merged.** Delete this item when the branch lands.

Test the deploy hook with a plain command, the same command with `2>&1` and two commands
separated by `&`. Accept ordinary output redirection while still refusing chained deployments.

**Why** The hook currently treats both ampersands as command separators and can stop a valid deployment.

### Protect GitHub main after December billing — **S** `[2026-12-31]`
After the owner clears the hold, block force pushes and deletion of `main` on GitHub.
Preserve the existing fast-forward release workflow and leave pull request and status check requirements unchanged.

**Why** Any checkout could accidentally erase release history. A push with the owner's admin rights
bypassed an earlier ruleset. Verify the effective rules cover the owner for both force pushes and deletion
without changing live history.

### Read split commands in the other two hooks — **S** `[2026-12-31, deploy hook worktree]`
**Built on local branch `fix/split-hook-commands`, not merged.** Delete this item when the branch lands.

`block-unattended.sh` and `block-shell-traps.sh` miss a command split by a backslash line break or placed on a heredoc's opening line.
Add both shapes to their tests and refuse them.

**Why:** a split `supabase db reset` got through, which would wipe the shared local test data. Low priority: overnight runs hold no
production credentials.

### Audit every test for stale ones — **L** `[2026-12-22]`
Go through every suite and sort each test into keep, fix, merge or delete.

**Why:** a stale test costs time on every run and can hide a gap by passing for the wrong reason. The Expo update and the app redesign will
both leaned on these tests.

**Scope on 2026-12-22, in files:** 132 database (pgTAP), 6 HTTP, 36 Deno, 357 admin, 145 app, 80 browser drivers. Count again before starting.

A test is stale if it:
1. covers a screen, function or rule that no longer exists
2. can't fail: break the code it covers and it still passes
3. repeats what a faster test already proves
4. holds an old decision that `PRD.md` has since changed
5. depends on seed data or a date that no longer matches

**Notes:**
- Two parts. Part 1 is a report only: a table with each stale test, the reason, the proof and what to do. Part 2 makes the changes the user approves.
- Never delete a test because it is slow or always green. Break the code it covers and show that another named test goes red first.
- Billing, permission and tenant-separation tests are checked last, and each deletion there needs its own yes.
- Many of these files match `scripts/lib/billing-paths.txt`, so Part 2 waits for the freeze to lift. Part 1 changes nothing, but its
  break-the-code checks need the local database, so run it when no other session is using that.
- Update `docs/TESTING.md` in the same pass. Its command block still says 397 database tests in 22 files. Eight database test files and two drivers
  (`verify-class-terms`, `verify-coach-wages`) aren't mentioned in it.
- A search for skipped, todo or "only" tests found none, so stale ones won't announce themselves.
- Best done after the admin redesign is live, because that rewrites many drivers. The browser tests are best left until the new app is live, for the same reason.
- **Done 2026-12-23:** Part 1 for the [app](docs/plans/TEST_AUDIT_APP.md), [admin](docs/plans/TEST_AUDIT_ADMIN.md) and
  [database](docs/plans/TEST_AUDIT_DATABASE.md) tests, and most fixes. Also Part 1 for the
  [billing, email and browser](docs/plans/TEST_AUDIT_ENGINE_BROWSER.md) tests. The 7 HTTP tests were audited on 2026-12-24: all can fail.
- **Left from those reports:** after December is billed, the unused billing code. From the database report, only
  its section 4, which the user has not approved yet. Smaller gaps are in section 1 of the billing, email and browser report.

### Run the overnight loop as a separate macOS user — **M** `[third outside review of Unit 4, 2026-12-18]`
A macOS account with no keychain entries, no `gh`/Supabase/Vercel login and no SSH key, which `scripts/overnight.sh` runs `claude -p` as.

**Why:** the loop's credentials are hidden by environment variables only. A script the loop writes and runs can unset them and reach
the real keychain, and the hook sees only `bash x.sh`. Today the fences stop a mistake, not a determined workaround.

**Notes:** the user chose to run without it for now (2026-12-18). The new user needs its own Claude login, read access to the repo,
and the shared Docker stack. The preflight's probes then prove isolation instead of masking.

### Supabase's new local stack — one database per worktree — **M** `[CLI v3 upgrade, 2026-12-11]`
CLI 3.6.0's `supabase start` offers it: "faster, lighter, one project per worktree in parallel" — `supabase stop`,
remove the fixed ports from `config.toml`, set `[experimental.stack] enabled = true`.

**Why:** worktrees share ONE local database today, which is the root of several rules: never `db reset` beside a
sibling, a worktree never authors a migration, fixtures collide (`docs/WORKTREES.md`, §7.55, §7.347).

**Notes:** experimental in 3.6.0. The fixed ports (54321–54324) are baked into env files, drivers, CI and
`status -o env` readers. Its own page: supabase.com/docs/guides/local-development/running-multiple-local-projects.
The CLI asks coding agents to OFFER it and not change `config.toml` unasked — the user decides.

### ~~Shared `lessonDates.ts` package~~ — **M** — **NOT DOING 2026-09-27** → *Deliberately not doing*
The file is duplicated **byte-identical** in both apps.

**Why:** filed for visibility, **not recommended**. `docs/ARCHITECTURE.md` §6 makes the case
deliberately: separate npm projects, no workspaces, different React majors, different
bundlers and test runners. Sharing ~120 lines of pure date maths would need workspace +
Metro `watchFolders` + `transpilePackages` surgery. The file has **zero imports**, so
drift is cheap to spot (`diff` the two), and each has its own test file.

**Notes:** the reason to revisit is if workspaces arrive for *another* reason — then
this comes along free. Until then: **edit both.** Recorded so the decision isn't
re-litigated from scratch every time someone notices the duplication.

## Deliberately not doing

Kept so the reasoning doesn't get re-litigated.

| Idea | Why not |
|---|---|
| **A Git pre-push check for deploys** | Declined 2026-12-31 after the user questioned the need. `/deploy` types its commands plainly, so the current hook covers normal deploys. |
| **More text rules in the deploy hook for odd shell spellings** | Declined 2026-12-31. The accepted limits are listed in `features/deploy.md` once `fix/deploy-hook-checks` lands. |
| **A separate set of guides for each release** | Declined 2026-12-29. Schools use the current web apps. Keep instructions current in one place and link to them from dated updates. |
| **Cancelling older CI runs on a new push** (`cancel-in-progress`), or skipping CI for documentation pushes | Refused 2026-12-22. The ratchet, red-proof and runtime-identity checks read only the commits of their own push, so a cancelled run leaves commits nobody checked. Several checks cover the documents themselves. Jobs start within seconds, so there is no queue to clear. |
| **A configurable first day of the week** in the coach app | Refused 2026-08-08 with the user. `weekOrder.ts` is Monday-first because it mirrors the Postgres enum's order, and today-first rendering already gives most of what the setting would buy |
| **A standalone "collect now" charge** for a family's pending debit | Rejected 2026-08-23 while building the write-off. It forced a `kind` on invoices and an engine change, and still only produced an invoice to chase. The debit folds into the next invoice, or is written off |
| **Billing an earlier lesson by itself after a settlement** | Refused 2026-12-25 with the user. The family may already have paid in cash. It is listed for the admin to decide |
| **Closing the last two ways to work out a price without Pricing**: a test child linked to an admin's own parent login, and Accounting totals in a very small school | Accepted 2026-12-25 with the user. The first takes deliberate effort, and the second is what Accounting access is for |
| **An in-app payment gateway** (card/PayNow inside the app) | Refused 2026-12-16 with the user. It takes a cut of every payment, while PayNow QR is free and the stack is deliberately $0. A statement import (*Automatic PayNow payment detection*) gets much of the benefit without the fee. **Revisit if** a paying business asks for it. |
| **Large-month invoice emails** (send them outside the Generate request: stop at Resend's daily-quota 429, background sends, a scheduled drain, an "N not yet emailed" count) | Dropped 2026-11-19 by the user: *"I think the sending of the email is low value. I don't think my parents even check their email"* — WhatsApp reminders and push (after *Native store builds*) are worth more. Instead a project-wide off switch shipped: the `INVOICE_EMAILS=off` Edge secret skips both invoice-email passes on Generate (PRD §7.7, `INVOICE_RUNBOOK.md`). Nothing was ever lost or doubled; the runbook's *A big month* is still the manual path. **Revisit if** invoice emails are switched back on for a business with ~100+ invoices a month; the filed design (three ceilings, options cheapest-first, *do not change claim → send → settle*) is in git history of this file before 2026-11-19. |
| **Mark Attendance highlighting Schedule when opened from Schedule** (a second attendance route under Schedule, or lifting attendance above the tabs) | Refused 2026-11-18 with the user, after checking it on the local app. The attendance screen and the roster belong to a class, so the **Classes** highlight is the honest reading. Every exit returns to where the coach came in: a past/today lesson from Schedule → attendance → Schedule; a future lesson from Schedule → roster → Schedule; roster → Mark Attendance → roster (`exitHref.ts`, `DaySection.tsx`). A second route would also need a second copy of the Classes tab-press unwind (§7.80, three approaches silently did nothing). **Revisit if** a coach is actually confused by the highlight. |
| **Extending a package activated AFTER an advance-cancelled lesson** (mirroring the holiday late-buyer trigger) | Refused 2026-11-18 with the user, re-confirming the 2026-08-21 snapshot rule (PRD, advance-cancel: *"they never paid for that week"*). Filed earlier the same day as a gap found building carried-over packages; on inspection it is the documented decision, pinned by `cancel_package_extension.test.sql` 16 and `carried_over_packages.test.sql` 16. Holidays DO extend a late buyer (`holiday_reconcile_on_activation`) — the asymmetry is deliberate. **Revisit only if** a business asks for late buyers to be extended for cancels; the shape is an AFTER trigger on `parent_packages` calling `apply_cancel_reconcile` per cancelled lesson in the window. |
| **Vendoring the Edge Functions' Deno dependencies** (`"vendor": true`, committed) to get CI to zero downloads | Weighed 2026-11-12 (§8.163). `npm:` imports + the `setup-deno` cache already remove the changing-bytes flake and skip downloads on most runs; what is left is a rare bad download on a cache miss, cleared by a re-run (§7.385). Vendoring would put MBs of third-party code in git, and whether `supabase functions deploy` accepts a vendored folder is unverified. **Revisit if** a cache-miss integrity red recurs often enough to cost real time. |
| **A per-child make-up for a child in every class of their kind** | Refused 2026-09-27 with the user: no child is enrolled in every group class of their kind, so the gap (nowhere to guest them, `book_makeup()` rightly refusing the own-class silent void) never arises. Workarounds stand: mark the miss non-billable, or a whole-class extra lesson. **Never "fix" it by relaxing the own-class refusal** (pinned by `multi_class.test.sql`). **Revisit if** a child really is enrolled in every class of a kind; the design sketch is in the struck item. |
| **A different-coach private make-up** | Refused 2026-09-27 with the user: no requester. A private make-up stays an extra lesson of the child's own class (same coach). **Revisit if** a private coach's cover is actually requested; the struck item names the two shapes (a one-off class, or a per-lesson coach override). |
| **Showing a package refund to the parent** (Billing card line + email) | Refused 2026-10-05 with the user, confirming 2026-09-27's "nothing in-app for now": the family hears about a refund from the business directly. Refunds stay admin-only (`package_refunds` has no parent SELECT). **Revisit if** a parent disputes a refund they could not see; the struck item names the shape (parent-scoped SELECT, `package-emails` with the crash-safe claim). |
| **Hiding edit controls page by page for a View-only role** | Refused 2026-10-05 with the user. It only bites a role with an area at **View**; the co-admin being hired holds *Front desk* (Operations Edit, money None), and every standard role is Edit or None. A View-only area still works — a page notice plus the server's refusal on press, safe if noisy. **Revisit if** the owner creates a custom role with any area at View. |
| **Child identification by NRIC last 4** | Declined 2026-07-19 and formally moved here 2026-09-27. Name + date of birth solved the duplicate-name problem with no new personal data; partial NRIC is still PDPC-regulated personal data and would sit on every coach's roster. **Revisit only if** two children share a name *and* a birthday at one business. |
| **A shared `lessonDates.ts` package** (or splitting the apps into separate repos with a shared-code repo/API) | Refused 2026-09-27 with the user. The file is duplicated byte-identical in both apps (only the twin-file header differs); sharing it needs workspaces + Metro `watchFolders` + `transpilePackages` across two projects with different React majors, bundlers and test runners — days of work to save a `diff`. Splitting into repos was raised the same day and also refused: the apps already share one API (Supabase — schema, RLS, RPCs, one migrations folder), features cut across all three layers, and a published shared package or an API for pure date maths is worse than two copies. **Revisit if** npm workspaces arrive for another reason — then this comes free. Until then: **edit both.** |
| **A `data-tenant-id` attribute on the platform table row** | Refused 2026-08-30 while fixing `verify-tenant-provisioning` (§7.228). Its dead fallback read this attribute to mint a fresh invite link over `/api/resend-invite`; the obvious repair is to add the attribute. **Don't** — it is product markup existing solely for a test, to restore a path that only matters when `RESEND_API_KEY` is set, which neither CI nor a local stack does. A named precondition plus a loud skip notice buys the same safety for no product surface. |
| **Targeting the admin panel at portrait phones** | The user chose desktop and tablet as the primary admin surfaces on 2026-08-29. The sidebar now opens as a menu below 800px and can collapse to icons on wider screens. A cramped desktop table alone does not change the intended audience. |
| **Multi-language support** | Refused 2026-08-16 with the user: low value for the customer base being sought, English-only is enough, and it was accruing retrofit tax while sitting unranked. English-only was already an explicit MVP call (§8.1) and is a reasonable long-term answer for Singapore. **Revisit only if** a real tenant asks for Mandarin (grandparents doing pickup is the one honest trigger) — a "not yet", not a "never". |
| **More polished dashboards** | Retired 2026-08-16. Vaguest item in the backlog, no specific pain behind it, kept only because the PRD named it. Its own standing note was "delete if a real question replaces it", and none did. The concrete money question it gestured at is served by *An owner-only accounting page*. Revisit only if a specific metric someone actually asks for replaces "polish the dashboard". **The user asked on 2026-12-19:** the dashboard was rebuilt as a to-do list with no money on it (PRD §14, Dashboard row). Still not doing: richer metrics. |
| **A blanket `anon` revoke via default privileges** | **Done 2026-08-04 (`20260804000400`) — this row is kept only so the two earlier refusals are not re-litigated as though nothing changed.** Declined 2026-07-21 and again earlier on 2026-08-04, both times on the grounds that it would lock a future function that legitimately needs `anon`. That objection had already expired on 2026-08-02, when `public-invoice` established the standing rule (`docs/ARCHITECTURE.md` §6) that anything public is served by an **edge function, never an anon RPC** — so the case being protected was one the architecture forbids. Doing it also revealed that the statement everyone had in mind (`… IN SCHEMA public REVOKE … FROM PUBLIC`) **succeeds and does nothing** (§7.85), meaning both refusals were declining something that would not have worked anyway. |
| **A `service_role` usage whitelist** (the `authenticated` treatment, `20260804000600`-style) | **Rejected 2026-08-14 after the 11-call-site audit; the one-liner that WAS worth doing shipped the same day (`20260814000300`, `docs/DEPLOYMENT.md` §11.20).** The `authenticated` argument does not transfer: there the oracle was "no policy could ever permit this", proving 50/148 grants dead — but `service_role` has `rolbypassrls` and no policies, so that oracle returns *everything*. A whitelist would have to come from **actual usage**, and the surface is too big to be worth it: `generate-invoices` alone reads 21 of 37 tables and writes 8, and the ~dozen a whitelist would exclude are all tables a future feature plausibly reaches from the engine or an admin route — with `permission denied` **inside the invoice engine** as the failure mode. The exposure is already bounded by the **secret key** (Vercel/Supabase env only, never a browser), and a whitelist would not defend the real worst case: a leaked key holding `auth.admin.deleteUser`/`updateUserById`, which are not table grants and no `GRANT` restrains. So: don't build the whitelist; the audit table (a 2026-08-10 snapshot, regenerate don't trust) is the input if it is ever revisited anyway. **Do not extend `table_grants.test.sql` to cover `service_role`** — it asserts "no privilege where no policy could permit", which `bypassrls` makes inexpressible (§7.87). |
| **Making the Students page's "All" tab mean active-only** | Considered 2026-07-26 so the header count would always equal the visible rows, and declined **with the user**: it would hide departed children from the default view and change behaviour people rely on. The header therefore deliberately describes a **subset** of the rows, and the `· N inactive` suffix is what explains the gap. **Do not "fix" the mismatch** — it is the honest reading. (`lib/studentCounts.ts`.) |
| **An "In progress" state on a class card while its lesson is running** | Offered 2026-07-26 while building the attendance-status chips and declined. A class shows **Upcoming** until its **end** time, because a coach marks at the end of a lesson — so one still running is not yet overdue and a fourth word for it buys nothing. The `Now` badge already says a class is happening. `hasEndedInSg()` is keyed to the end time deliberately; if this is revisited, that is the single place it changes. |
| **Pre-generating lesson sessions** (a scheduled session generator) | PRD §7.5 is knowingly unimplemented and should stay that way. Sessions are created lazily by the coach's attendance save; which lessons *should* have happened is derived at read time from `classes.day_of_week`. Pre-generation adds a job, a schedule, and a pile of edge cases when classes change — for no gain the read-time derivation doesn't already deliver. **Don't "fix" this** without a reason the derivation genuinely can't serve. (`docs/ARCHITECTURE.md` §6.) |
| **A parent-facing swimming-ability picker** | Removed on purpose (PRD §5.1). Parents self-reporting ability isn't information anyone trusted; the class a child is in is the real signal. If levels return they should be **coach-defined** — see the backlog item above. |
| **Re-adding Notification Preferences / Help & Support buttons** | Removed as dead stubs with empty handlers, not lost (`docs/ARCHITECTURE.md` §12). Build the feature first, then the button. |
| **`Alert.alert` for user feedback** | A **no-op on RN-web**, so it silently does nothing on the deployed app. Use `confirmAction` / the global Toast / inline form errors instead (`docs/ARCHITECTURE.md` §12a). The only sanctioned use left is the native-only media-library permission prompt. |
| **Auto-reversing a FOLDED partial-payment debit** (seamless re-correction once the debit is on a later invoice) | Refused 2026-08-23 with the user. The full debit lifecycle is: void a credit note on a **paid** invoice → a `debit_balance` debit → the engine **folds** it onto the next invoice. Re-correcting (flipping the lesson back) while the debit is still **PENDING** auto-unwinds it (shipped §8.84). Once **FOLDED**, re-correction keeps **refusing (`CN002`)** rather than reaching into a downstream — possibly paid, possibly sealed-month — invoice to unwind it. That is the multi-flip state machine, **M** effort, and it only triggers on a *third* mistake against the *same* invoice. It is deeply dormant (**0** credit notes on prod), the refusal is a **safe loud failure — no silent misbill**, and `INVOICE_RUNBOOK.md` has the manual path (credit note on the adjustment invoice). **Revisit only if** a real tenant hits `CN002` in anger. Pinned by `partial_payment_followups.test.sql` (§7.206–§7.207). |
| **Invoicing a child immediately when they are set inactive** | Proposed as "settle up what they owe on the way out"; rejected 2026-07-18. Invoices are `UNIQUE(parent_id, billing_month)`, so an early partial-month invoice makes the regular run skip that parent via the `already_exists` guard — stranding their **siblings'** lessons for that month. That is exactly the multi-class underbilling bug the same session fixed, re-entered through a new door. It also breaks PRD §7.7's one-complete-calendar-month rule. The normal cycle already bills them correctly, because billing follows **attendance rows** rather than current enrolment (HANDOVER §8). |
| **An override on the completed-month guard** | Considered and refused 2026-07-19 while building it. Billing a month that has not ended is never legitimate: the attendance gate ignores lessons that have not happened yet, so a mid-month run reads as **complete**, bills what exists and **seals** the month — after which the rest of that month can never be billed (a sealed month is skipped; the `already_exists` guard skips the parent even if reopened). An override could therefore only ever produce that loss. Same reasoning as the attendance-block row below, and `force` was deliberately kept to its single meaning — skip the sealed-month guard — rather than growing a second one. If someone wants to bill mid-month, the answer is to wait, not to override. (`docs/GOTCHA_INDEX.md` §7.32, §8.6.) |
| **An override / "Generate anyway" on the attendance block** | Removed deliberately 2026-07-18 (PRD §7.7). The case it appeared to serve — a class that genuinely didn't run — is already handled *inside* the completeness rule by marking everyone `cancelled_rain`/`cancelled_coach`. So the bypass wasn't covering a legitimate case; it was letting an unrecorded lesson through into a **permanent** underbill, because a lesson can never be added to an invoice that already exists (§11.6). The escape hatch for a class that can't be completed is removing the student, not overriding the check. |
| ~~**A per-tenant invoice run day**~~ **— NOW BUILT (2026-07-19)** | Kept as a record of the reasoning, which held up. It was correctly refused while there was one business, and shipped as a per-tenant column the moment tenanting arrived, exactly as this row predicted ("trivial next to the RLS rewrite that happens anyway"). A useful example of deferring a small generalisation until the thing that needs it exists. |
| **Modelling level families and a progression graph** (Toddler/Beginner/Intermediate tiers, "T4 → B3" rules, milestone markers) | Considered 2026-07-19 from a real swim school's level table, and rejected by the user: **different schools and coaches have different ladders, and different mappings between them.** Modelling tiers and progression edges would bake one business's structure into the schema and make every other tenant bend to it — the opposite of what a per-tenant curriculum is for. The generic primitive already covers it: a school with 16 rungs across 5 tiers simply names them that way (`Toddler 1` … `Epic 2`) and orders them, and `tenant_levels.note` carries any progression rule *in that business's own words* ("Progress to B3 upon completing T4"). Free text is the right amount of structure here — human-readable, and no schema commitment to a shape only one customer has. Revisit only if something needs to *compute* over progression (auto-advancing a child, say), which nothing does. |
| ~~**Modelling substitute coaches**~~ **— REVERSED 2026-08-08, now a real item** | **Two things in the original refusal were wrong.** (1) *"The schema already supports it (`session_pay_overrides`)"* is **FALSE**: that table is `(lesson_session_id, pays_coach BOOLEAN, set_by, set_at)` — it can suppress a lesson's pay and cannot name another coach. (2) *"Revisit when a business has enough coaches to cover for each other"* — that is now; the user asked for it directly on 2026-08-08, including trainee coaches, and decided pay follows **whoever actually taught**. See *A lesson can have a substitute coach, temporarily* and *Trainee coaches shadow the main coach on a lesson* under **Coach workflow**. **The row's one durable finding survives and is why this is not a regression:** a PERMANENT handover is not this problem and already works through effective-dated class terms (`set_class_terms()` writes `class_rates.paid_coach_id` + `effective_from`). What had no representation was the one-off cover. |
| **Wiring anything to `tenants.kind`** | The column is an enum defaulting to `'private'` that **nothing sets, changes or reads** — the tenancy backfill hardcoded it in July 2026 and no screen, RPC or admin control has touched it since. It is reserved for future *pricing*, and §6 forbids it reaching an RLS policy. It briefly appeared as a "Type" column on the Platform page and was replaced 2026-07-19 with a **derived** shape (one coach who is also the admin = a private coach), because the stored value would have read "private" for an actual swim school and nobody would have noticed. **Don't display it, and don't branch on it** — if a business's shape matters, derive it. If pricing eventually needs a stored kind, give it a writer and a UI at the same time, or it will drift again. |
| **A browsable directory of coaches / schools for parents** | Considered as the way a parent picks their business, rejected 2026-07-19 in favour of **join codes** (PRD §5.1). A list publishes SwimSync's entire customer roster to every parent and every competing school; worse, a mis-tap puts a child on a stranger's roster where that business's admin can see and bill them, because nothing in the flow proves the family deals with them. **Possession of a code is that proof.** It also stops scaling at a few hundred tenants. If a discovery feature is ever wanted, make it search-by-exact-name so the full list is never enumerable. |
| **A "view as tenant" impersonation mode for the platform admin** | Rejected 2026-07-19 while building the platform page. It means scoping *every* admin screen to a chosen tenant rather than the caller's own — far larger than the support need, which is answered by a cross-tenant business list plus the ability to **move a student** between businesses (PRD §4.4). Revisit only if support actually gets stuck without it. |
| **Cross-tenant students** (one child taking lessons at two businesses) | Out of scope 2026-07-19. A student belongs to one business. *(The old wording added "and `one_active_enrolment_per_student` already enforces one active class" — that index was dropped by Wave 2 on 2026-08-11 and a child may now hold several enrolments. The tenant boundary is what makes this out of scope; the enrolment count never was.)* Note this **is** a real thing in Singapore, so this is a "not yet" rather than a "never" — but it touches enrolment, billing and the tenant boundary at once. Revisit on actual demand, not in anticipation. |
| **Platform billing (SwimSync charging the schools)** | Deliberately unbuilt 2026-07-19: the pilot is free. `tenants` is the natural billing subject when it arrives, so nothing in the current schema blocks it — but building it now would be a second money model with no payer. |
| **Putting the SwimSync mark on the invoice email** | Rejected 2026-07-19 while adding the logo. That header is the **tenant's** logo and business name by design (PRD §7.10): a parent pays their coach or school, and an invoice headed "SwimSync" reads as a platform bill — actively confusing for a family with children at two businesses. SwimSync is named in the footer as sender of record, and that is the whole of its billing there. The *recovery* email is a separate case and also stays wordmark-only: SVG does not render in most mail clients, and a hosted PNG adds a broken-image failure mode to the one message a locked-out user needs. (HANDOVER §8.2, `brand/README.md`.) |
| **A non-calendar wage cycle** (e.g. 16th–15th) | Wages assume **calendar months**, with only the *pay day* configurable (PRD §7.13). A different period boundary is a new period concept rather than a setting, and would need its own sealing and adjustment rules. Nobody has asked for it. |
| **Public self-service signup for businesses** (a "Start your business" page on the admin panel) | Considered 2026-07-21 while building tenant provisioning (PRD §4.4) and rejected in favour of platform-admin onboarding. With **no platform billing and no approval step**, an open signup form is an open door: spam tenants, unbounded free-tier growth, and — the real cost — every one of them mints a **join code**, which is the only proof a family deals with a business (§5.1). SwimSync onboards businesses one conversation at a time; the second one is a hand-onboarded school. Revisit when there is inbound demand *and* something gating it (payment, or manual approval before the tenant becomes joinable). |
| **Deleting a business from the admin panel** | Rejected 2026-07-21 with provisioning. A tenant deletion cascades into its families, students, invoices, credit notes and attendance — so a destructive button sitting on a support panel is a bigger risk than the mis-typed name it would fix, and the mistake it fixes is rare and cheap to correct in SQL. A **failed** provision already cleans up after itself (the route deletes the tenant if the invite fails), which covers the only case that happens automatically. An "only if the tenant is empty" variant was considered and judged not worth its own RPC, guard and tests. |
| **Sending the invite through Supabase Auth's own invite email** | Considered 2026-07-21 and rejected in favour of `generateLink({type:'invite'})` + our own Resend send. Supabase's path would need a `templates/invite.html` **pasted into the production dashboard**, where nothing in the repo can see it and no test can catch it drifting from the file — and resending to an already-invited user has uncertain semantics (it may 422 rather than re-send). Our own send makes the template code-owned and unit-tested, no-ops without `RESEND_API_KEY`, and makes Resend deterministic. Note the deliberate inversion of the invoice-email rule: an invoice email is best-effort because billing must not depend on delivery, whereas **the invite IS the deliverable**, so a failed send surfaces the link for the operator instead of being swallowed. |
| **Per-coach / per-tenant timezone (now)** | The invoice engine's billing timezone is a single configurable seam (`APP_TIMEZONE`, default `Asia/Singapore` — `generate-invoices/dates.ts`), and the frontend stays SG-hardcoded. Multi-timezone is a "don't-paint-into-a-corner" concern, **not near-term** (the user's explicit call). Don't build per-tenant TZ or generalize `lessonDates.ts` to multi-TZ before then — true multi-timezone folds into the **tenanted admin accounts** item when that lands. (HANDOVER §8a.) |
| **Typing `<Thead>`'s children so a `<Tr>` inside it fails typecheck** | Considered 2026-07-26 while fixing the Levels table (§7.54) and declined by the user in favour of a call-site scan test. It would be the stronger guard in principle — the mistake becomes unrepresentable rather than merely detected — but React's `children` typing does not express "only these element types" cleanly, so it needs casts or a wrapper at call sites, and it would put a fiddly type on the component that backs **all 14 admin tables**. `components/Table.test.tsx` catches the same mistake in CI, names the file and the exact fix, and risks nothing at runtime. Note the earlier failure this replaces: the previous attempt at prevention was a **docblock asserting the broken form was "unrepresentable"**, which it was not — the lesson is that the guard must be executable, not that it must be a type. |
| **Any invoice or payment count in the COACH app** | Settled with the user 2026-08-02 while removing the coach's Billing tab. The Today screen carried an "Outstanding" tile counting unpaid invoices across every parent the coach serves, and the obvious repair was to relabel it *Unpaid invoices* and make it tappable. The user rejected the whole category: **a coach does not need to know how many invoices are unpaid — that is an admin-app question.** Since fee-free payment collection shipped (PRD §7.21), everything that makes an invoice actionable — the `INV-YYYY-NNNN` reference, the dynamic QR, the WhatsApp queue, the "parent says paid" badge, the **Claimed** filter — lives on `admin.swimsync.sg`, so a number on the coach's phone can only ever prompt a decision the coach cannot act on well. It was also **not today-scoped and not lesson-shaped** while sitting between "Classes Today" and "Students Today", so it read as a fact about today's lessons. A private coach holds the tenant-admin role anyway and loses nothing. **Don't re-add a count, a badge or a filter here** (PRD §7.9; the prohibition is also a comment in `(coach)/schedule/index.tsx`). |
| **Individually disabling a PARENT account** | Considered and dropped 2026-07-19, restated when tenant suspension shipped (2026-08-13, the last of the disabling controls). Families leaving a business is handled by tenant-level active/inactive (`parent_tenants.is_active`), which is the actual common case — and a whole business going dark is tenant suspension (PRD §4.4). The only genuine platform-level trigger for a parent is a PDPA consent-withdrawal request — where "can't log in, records retained" is right, since IRAS requires ~5 years of financial records — and that has never happened. If it ever does, the mechanism staff disabling uses (auth ban + read-back) applies unchanged; parents are otherwise **never** auth-banned, because a parent is multi-tenant and a ban is account-level (WAVE_5_PLAN.md decision 5). |
| **Parent self-enrolment into classes** (a parent picks and joins a class themselves) | Refused 2026-08-21 with the user: **parents should not choose their own class.** Which lane a child belongs in is a coaching judgement — ability, age, temperament — not a parent's pick, and letting parents self-select would put children in the wrong class and undo the streaming the school does deliberately. The onboarding stall this was meant to cure (a new family waits for the admin to assign each child) is real, but the fix is to speed up the *admin* side, not to hand the decision to parents. Note this closes the door on parents *choosing*; a lighter **preference-at-signup that the admin approves** was not what was rejected and could still be revisited if the assignment queue ever genuinely hurts. The capacity/schedule/retired-class DB guards built for this (§8.75, 2026-08-20/21) stand on their own and lose nothing. |
| **Coach-assisted assignment workflow** (a coach assigns students to their own classes, not just the superadmin) | Refused 2026-08-21 with the user, alongside parent self-enrolment. **Class assignment stays a superadmin action** — the two candidate ways to remove the admin from the loop, letting the *parent* pick and letting the *coach* pick, were both rejected, so this is a deliberate single point of control, not an oversight. The onboarding bottleneck it named is real but is answered by better admin tooling, not by delegating the decision. This was previously "the only sanctioned route at this bottleneck" once parent self-enrol was refused; that framing is now void — neither route is sanctioned. Revisit only if a real second-coach tenant makes admin-only assignment genuinely painful, and even then the question is *coach-assisted* (coach proposes, admin confirms), not coach-authoritative. |
| **Cancelling TODAY's (or a past) lesson from the admin panel** | Refused 2026-08-22 with the user, closing the last advance-cancel follow-up. Advance-cancel is deliberately *advance only* — `cancel_lesson`'s `p_date <= today_sg()` refusal. A lesson happening today or already past is the **coach's** call, marked `cancelled_rain`/`cancelled_coach`, and the admin can already set that same mark from the lesson page (PRD §7.6, §7.22). A second admin route to call off today's lesson would duplicate the coach's path and buy nothing — worse, the two surfaces would then have to agree on a lesson whose roster may already exist. **Revisit only if** a real admin needs to call off a lesson *that morning, before the coach has touched it*; the one-line change is relaxing that date refusal, and it stays refused until someone actually asks. |
| **A CI gate on documentation size** (`scripts/check-doc-budget.sh` — byte budget on `HANDOVER.md`, line cap on `CLAUDE.md`, wired into `repo-invariants`) | Built, proven to fail correctly on a one-byte growth, and **reverted the same day** at the user's call (`cb70808` holds it; `6013082` removed it). The case *for* is strong and is recorded in **§7.119**: instruction alone has now failed twice, taking `HANDOVER.md` to 290 KB and then to 91 KB, and the repo already uses exactly this pattern for a rule that kept being forgotten (`check-teardowns.sh`, whose own header says *"A note in a document does not catch that; a failing build does."*). The case *against* won on two counts, both fair: **failing a build on a documentation byte-count is disproportionate** when the same push carries a billing fix, and the ratchet as built was seeded at the file's *exact* current size, so the next session's first legitimate §9 addition would have reddened CI with no headroom at all. What replaced it: the same limits as **countable rules** in `/update-docs` — ledger row ≤200 chars, ≤1 `_Previously,_`, ≤45,000 bytes — measured at the **start** of Step 5 rather than asked as a Final-check question, which is the specific failure the old rule had (five consecutive sessions answered it and waived it). **If `HANDOVER.md` regrows a third time, restore the script from `cb70808` rather than re-wording the rule a fourth time** — that escalation is written into `/update-docs`'s Final check, so it does not depend on anyone remembering this row. |
| **Making `toSgDate()` degrade instead of throw** (a NaN guard on the shared date primitive, so a malformed value renders a label rather than taking down a React subtree) | Planned 2026-08-30, and **refused by `/plan-review` before it was written**. The kindness is real but aimed at the wrong function: `toSgDate` has **34 call sites and they are overwhelmingly LOGIC** — the coach's unmarked-attendance backlog compares its output lexically, as do class coverage and the assessment round boundary. A raw string returned there flows to `parseDate` → `NaN` → an empty expected-lesson list, and the screen says *"nothing expected"*: coverage looks complete, a billing month is quietly blocked, and **nothing throws, so nothing is noticed**. A loud crash traded for a silent wrong answer. The display need was real and got its own front door instead — `formatSgStamp()`, which degrades and never throws. **Full reasoning and the standing prohibition: §7.229.** |
| **Running the overnight loop in Claude's cloud sessions** | Trialled 2026-12-18 and rejected with the user. The stack fitted (4.5 of 16 GB), but the Claude GitHub App pushes with the owner's admin rights, so a ruleset could not keep it off `main` (the push bypassed one), and Docker plus the edge runtime's proxy certificate needed hand fixes each session. `WORKFLOW_IMPROVEMENT_PLAN.md` Unit 4 |
| **A `/no-comments` review agent** (Tan's) | Declined 2026-12-16 (§8.203): `check-no-comments.sh` runs at every commit, in `/deploy` and in CI, which is stronger than a review someone must start. |
| **Refreshing an open Coaches page at midnight** | Accepted 2026-12-22 with v1.2.7. An untouched tab keeps yesterday's rate until something redraws it, and a rate box left open keeps what it had. Payroll reads the right rate for each date, so a timer buys nothing. |
