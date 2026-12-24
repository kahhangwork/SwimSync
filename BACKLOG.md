# SwimSync — Backlog

_Last updated: 2026-12-24 — Open work after v1.4.1. Earlier filing history remains in `docs/BACKLOG_SHIPPED.md`, moved out 2026-12-18._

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

This ranking lives **only here** (one source of truth — deliberately not duplicated as a
number on every heading, which would just drift). The item bodies below stay grouped by
theme.

> ⚠ **A SHIP HAS TO BE MARKED IN TWO PLACES, AND THE RANKED LIST IS THE ONE THAT GETS
> FORGOTTEN.** Three items were found listed here as unbuilt while their own sections read
> SHIPPED — *Makeup lessons* (6 days), *Editing a student's contact details* (6 weeks), and
> *Pay and claim from the parent's invoice list* (caught during the session that shipped
> it). The item bodies were correct every time; these lists were not, and a list is what
> someone picking work actually reads. **When an item ships, delete it here and in its own section, then grep this
> document for its name before you close the file.**

### Current build order — re-ranked 2026-12-24 with the user

Each batch comes before the ones that would otherwise reopen it. Coach pay comes first among the money batches because nobody has been
paid through SwimSync yet, so there are no paid months to protect. Absence charging builds on the same code as batch 4.

[Decisions for Waves 16–19](#decisions-settled-2026-12-20) still hold.

#### Batches 1 to 5 — being built

The [batches 1–5 plan](docs/plans/BATCHES_1_5_PLAN.md) holds the scope, the owners and the three releases.

1. **Small visible fixes:** sign-up's discount promise, the "Parent informed" time, old names in the admin panel, the coach's Students tab, cancelled packages in Past payments.
2. **Stronger tests:** the whole monthly run, staff invitations, browser tests that pass on a wrong screen, the slow database tests.
3. **Coach pay:** lessons marked after the month is paid, dated class length and rain pay, *Mark paid*, ending a shadow coach.
4. **Family billing:** lessons paid outside, restoring a holiday, trials and make-ups, a parent's message during a save.
5. **Who can see what:** class prices, direct price edits, the substitute's name, grade dates.

#### After December is billed

The user has billed December and deleted `scripts/billing-freeze.txt`. This is an order, not a go: each step needs the user's word.

6. *Absence notice and missed lesson charges* (**L**) with *Optional package expiry* (**L**). The [B2 plan](docs/plans/WAVE17_B2_ABSENCE_CHARGES_PLAN.md) is approved.
7. *Make up a missed lesson after package expiry* (**M**), and the two package display points left in *Small parent app gaps*. Both need batch 6's saved charge decision.
8. **Wave 19:** *Attendance Log CSV by student and lesson* (**M**), with *Admin list follow-ups* (**M**). The export needs the final payment rules.
9. **Phone app:** *Native store builds* (**M**) after *A native smoke test* (**M**) and *Phone build differences*, then *Push notifications* (**M**). Nothing above depends on it, so it can move earlier.
10. *Referral discount on a first monthly invoice* (**L**). It changes invoices again, and has five open questions.

**Any time:** *Guides for older versions, and release notes for customers*, and what is left of *Audit every test for stale ones*. Its unused billing code waits for December.

#### Wave 15 — workflow reference

All five units were built. See the [workflow plan](docs/plans/WORKFLOW_IMPROVEMENT_PLAN.md)
for the verification status and HANDOVER §9 for the current verification workflow.

#### Parked work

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
| Absence notice | One notice period in hours per business for ad-hoc and non-expiring packages. Parents and staff can both give or record notice from launch. | Timely notice avoids the charge. Absence never consumes a dated package credit. |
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
| Native builds? | **Still parked** | Keep the order in *Parked work* above. |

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

### Referral discount on a first monthly invoice — **L** `[2026-12-22]`
Let the referral programme discount a friend's first monthly invoice as well as a first package.

**Why:** referrals only reward families who buy packages, so a family that pays monthly has no reason to use a code (user, 2026-12-22).

**Notes:** package-only was deliberate in the first version (`docs/plans/archive/REFERRAL_PLAN.md` lists invoices as out of scope), so this reopens it.
It changes the billing engine, the invoice, the PayNow amount, the reminder amount and Accounting. **Decide first:**
- what happens when the discount is more than the first invoice
- whether the friend gets one discount in total, on whichever comes first
- when the referrer earns theirs. For packages it is when the friend's first package is paid.
- whether the referrer can use theirs on a monthly invoice too
- how a later credit note treats a discounted lesson

### Optional package expiry — **L** `[2026-12-20]`
Let admins offer packages with no expiry date. Keep the lesson limit in place.

**Why:** Families who buy lessons without a time limit should be able to use their remaining balance
without asking for repeated extensions.

**Notes:** Among eligible packages, draw from the earliest expiry first. Use packages without expiry
last and skip expiry reminders for them.

**Settled 2026-12-22 with the user:** selling them waits for the absence charge below, so families know the no-show rule when
they buy. An admin can also remove the end date from a package a family holds, at the same time and behind a confirmation
popup. Undo restores the old date only. Steps are in the [B1 plan](docs/plans/WAVE17_B1_PACKAGE_EXPIRY_PLAN.md).

### Absence notice and missed lesson charges — **L** `[2026-12-20]`
Let parents report an upcoming absence for a child and lesson in the parent app. Let staff record
notice received elsewhere, including when the family contacted them. Use one business-wide
cutoff of X hours before the scheduled lesson start. Package creation only needs the expiry choice
for this rule. Show the consequence of that choice.

| Coverage on the lesson date | At least X hours of notice | Late or no notice |
|---|---|---|
| Package with expiry | Keep the credit | Keep the credit |
| Package without expiry | Keep the credit | Deduct one credit |
| Package used up or expired, no ad-hoc lesson attended since | No charge | No charge |
| Ad-hoc | No charge | Bill the lesson once |

**Settled 2026-12-22 with the user:** the [B0 decisions](docs/plans/ADMIN_WAVES_16_19_PLAN.md#b0-decisions-settled-2026-12-22)
cover the on/off setting, who may record or undo, coach pay, trials, make-ups and repeated misses without notice.
The [B2 plan](docs/plans/WAVE17_B2_ABSENCE_CHARGES_PLAN.md) is approved and waits for its start conditions.

**Live since v1.3.0 (2026-12-24), without charging:** parents say "Can't make it", staff see it, and an admin can record one that came another way (PRD §7.6).
What is left here is the charge, the on/off setting and the notice deadline. The parent app's "missed lessons are free" wording is in one place, so it can change with it.

**Why:** A dated package already limits the time available to use credits. For other lessons,
a family can avoid paying for a missed slot by giving sufficient notice.

A late or unreported absence that cost a credit or an ad-hoc charge gives no automatic free
replacement. Only an admin can waive that charge or restore the credit to allow one.

**Design checks:** Keep notice separate from the attendance mark. A charged absence still counts
as absent. Preserve who recorded notice, when it was received and the rule used so later settings
changes cannot reprice past lessons. Resolve coverage before applying the rule, including mixed
packages. Keep school cancellations separate. Check repeat saves, corrected notice, credit notes,
package returns, make-ups and coach pay against PRD §§7.6–8, 7.13, 7.16 and 7.20. Existing
package correction and credit note tests assume an absence reverses the charge.

### Make up a missed lesson after package expiry — **M** `[2026-12-20]`
Allow an eligible missed lesson to be made up after expiry against the original package.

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

### Bulk database tests can stall CI

**S** [2026-12-22]

`check-pgtap-traps.sh` now refuses a new test that inserts 1,000 or more rows and queries them without `ANALYZE`. Eleven older files are
excused in `scripts/pgtap-trap-baseline.tsv` under `bulk-analyze`. Add the `ANALYZE` to each, run it, then re-write the baseline.

**Why** — `parent_table.test.sql` hung CI twice and held up the v1.2.1 tag (DEPLOYMENT #168). `unassigned_table.test.sql` then took 106 seconds
instead of 8 (DEPLOYMENT #169). The eleven can do the same.

**Notes** — Needs the local database. Reproduce by analysing the empty tables before the insert. Repeat each trial, because the stall
is intermittent and one pass proves nothing. Marking the query's CTEs as materialised did not fix it.

### A coach's or Front desk login can read the class price through the API — **S** `[2026-12-23]`
No screen shows them the class price, but the database still gives it to a login that asks for it directly.

**Why:** coaches see their own pay and no other money (user, 2026-12-23), and Front desk holds no Pricing access.

**Notes:** the table grant and `classes_select` allow `classes.price_per_lesson`, and staff can read old prices in `audit_log`. Needs a migration, and the admin panel reads the same column.

### Disabling a coach can undo a class change saved at the same moment — **S** `[2026-12-23]`
One admin moves a class to a new coach while another disables the old coach. The disable can hand the class to its own replacement instead.

**Why:** the class ends up with, and pays, the wrong coach. It needs two saves in the same instant, so it is rare.

**Notes:** `disable_coach` reads the classes without locking them. Add `FOR UPDATE` to its class loop. Found by review, not reproduced. Lock them all first, in `id` order:
`create_invoice_with_items` locks a family's classes in that order, so today a disable during Generate can deadlock. One of the two is refused and trying again works.

### Restoring a holiday leaves its credit notes behind — **S** `[2026-12-24]`
**Money.** *Void lessons* on a holiday replaces that day's marks, and makes a credit note for each lesson already invoiced. *Restore* only deletes the holiday marks.
The earlier marks don't come back and the credit notes stay.

**Why:** if the wrong day is voided and restored, the families keep credit for lessons that ran, so the school loses that money.

**Notes:** found by reading the code, not reproduced. `unmark_day_holiday` deletes the marks, and credit notes are only handled when a mark is updated
(`handle_attendance_update`). Also, removing a voided holiday from the list leaves its lessons voided and takes the *Restore* button away. Needs a migration. Until
then, void the credit notes by hand, as the guide *Public holidays* says.

### The billing engine reads at most 1,000 class prices — **S** `[2026-12-24]`
`readClassRates` in `generate-invoices/dao/billing.repo.ts` doesn't page, and the API returns 1,000 rows at most.

**Why:** a school with more price and coach changes than that would have families refused on every run, with a message that a class price changed.

**Notes:** far off for any school today. Read it with `readAllIn`, as the other reads do. Found by review, not reproduced.

### A coach is never paid for a lesson marked after the month is paid — **S** `[2026-12-24]`
**Money.** If a lesson is first marked, or changed to Present, after that month's pay is marked paid, the class's own coach never gets paid for it.

**Why:** the coach loses the pay, and nothing on screen says so. *Mark paid* promises that a later correction goes on the next month.

**Notes:** proven on the local database on 2026-12-24, in tests that were rolled back: a lesson worth S$45.00 added S$0 to the next month, both ways. A lesson
that was already in the paid month does carry, up or down. The last loop of `generate_coach_payouts` looks only at `session_coaches` and shadow coaches, so it
misses a coach whose claim comes from the class itself (`coach_attribution_kind` = `terms`). Needs a migration. Fix it together with the next item, which changes
the same function. Then change the warning in the guide *Pay your coaches*. Until then, mark every lesson before pressing *Mark paid*.

### Changing how long a class lasts changes coach pay for past lessons — **M** `[2026-12-24]`
**Money.** Coach pay is worked out from the class's times as they are now, not from the times when the lesson ran.

**Why:** shorten a class from 60 to 45 minutes, and the next payroll takes money back for lessons already paid. Lengthen it, and coaches are paid extra for old lessons.

**Notes:** found by reading the code, not reproduced. `session_pay_amount` uses `classes.end_time - start_time`, and `generate_coach_payouts` prices every paid
lesson again on each run. `lesson_sessions` has its own start and end time, so check that those are filled in and right for old lessons before using them. Needs a
migration. The guide *Add, edit or retire a class* warns about it.

### Turning off rain pay takes it back from months already paid — **S** `[2026-12-24]`
**Money.** The rain setting in *Coach pay rules* has no start date, so a change also applies to lessons already paid.

**Why:** a school that turns it off for the future takes back rain pay its coaches already received.

**Notes:** found by reading the code, not reproduced. `session_pays_coach` reads `tenants.rain_pays_coach` as it is now. Give the setting a start date, or don't price
paid lessons again when only this setting changed. Needs a migration. The guide *Pay your coaches* warns about it.

### A lesson paid outside SwimSync can still be invoiced — **S** `[2026-12-24]`
**Money.** The admin records a lesson of a child with no parent account as *Paid outside SwimSync* or *Write off*. If the parent joins before that month closes, the next
Generate puts the same lesson on their invoice.

**Why:** the family is asked to pay twice.

**Notes:** found by reading the code, not reproduced. The billing engine reads `student_settlements` only for children with no parent (`domain/unclaimed.ts`). `tally.ts`
doesn't check it when it adds a linked child's lessons. The guide *Make the monthly invoices* warns about it.

### Cancelling a trial or make-up that is already marked can change its price — **S** `[2026-12-24]`
**Money.** *Cancel* still works on today's bookings after they are marked. The mark and its charge stay, but billing no longer knows it was a trial or a make-up.

**Why:** a paid trial is then billed at the class's normal price, and a make-up at the price of the class the child joined.

**Notes:** found by reading the code, not reproduced. `cancel_trial_booking` and `cancel_makeup_booking` don't look at attendance. Refuse the cancel once the child is
marked, and say to change the mark first. Needs a migration. The guides *Book a trial* and *Book a make-up* warn about it.

### Present changed to a paid trial after billing changes nothing — **S** `[2026-12-24]`
**Money.** Once a lesson is on an invoice, changing its mark from *Present* to a paid trial leaves the amount as it was, and the other way round too.

**Why:** the family keeps paying the lesson price for a trial, or the trial price for a lesson, and nobody is told.

**Notes:** found by reading the code, not reproduced. `handle_attendance_update()` acts only when a mark moves between charged and free, and both of these are charged. Decide first
whether to refuse the change or correct the amount. Needs a migration.

### A shadow coach can't be ended once their first month is paid — **S** `[2026-12-24]`
If a coach started shadowing a class in a month whose coach pay is marked paid, *End* is refused. Disabling that coach is refused too.

**Why:** the coach stays on the class and keeps being paid as a shadow, unless each lesson is unticked by hand. They also can't become that class's coach.

**Notes:** found by reading the code, not reproduced. `end_class_shadow` checks the end date, but the trigger function `class_shadow_guard` checks the start month on every
update. For an update that only sets the end date, it should check the end date. A comment in the disable migration calls its refusal intended, so decide that
case first. Needs a migration. The guide *When a coach leaves* warns about it.

### Pay can be recalculated just after it is marked paid — **S** `[2026-12-23]`
If payroll is running when someone presses Mark paid, the payout stays Paid but its amount and lessons can still change.

**Why:** the record of what a coach was paid would no longer match the money sent.

**Notes:** found by review, not reproduced, and older than v1.2.16. The last `UPDATE` in `generate_coach_payouts` needs `status = 'draft'`. While there, take
`LOCK TABLE coach_payouts IN ROW EXCLUSIVE MODE` at its start: changing a class's coach during payroll can now fail with a raw "deadlock detected". Nothing is lost and trying again works.

### Small gaps left by the price and coach split — **M** `[2026-12-23]`
Seven known gaps, none seen happening.

**Why:** each needs rare timing or a direct API call, but two of them affect who gets paid.

**Notes:**
1. Shadow coaches: a class's past main coach can be added as its shadow for the same dates, and `assign_class_shadow` can cross with a coach change. Affects pay.
2. Two admins editing one class in the same minute can carry a dated change past the end date shown. Affects price or pay.
3. Pricing Edit can write `class_rates` directly through the API, past the checks in `set_class_price`.
4. Roles without Pricing can still read `classes.price_per_lesson` and old prices in `audit_log` through the API. No screen shows them.
5. A make-up child who also joined the visited class is billed at that class's price, but `set_class_price` looks only at the home class.
6. A trial invoiced at exactly the class price blocks an earlier start date. It is safe, but the reason shown is misleading.
7. `set_class_terms` is still used by `disable_coach` and old browser tabs. Close it to the apps once those tabs are gone.

### Nobody is emailed when an automatic run stops for a S$0 class — **S** `[2026-12-23]`
Unmarked lessons send a "billing is blocked" email. A S$0 class doesn't.

**Why:** a month could sit unbilled unnoticed. It matters only once automatic runs are switched on, which they aren't.

### Sign-up promises a referral discount while referrals are off — **S** `[2026-12-24]`
The register screen says "Your first package is discounted!" after a referral code, even when the school's referral programme is off. The rest of the parent app
promises a discount only when every package gives one.

**Why:** a new family is told something untrue at the first step.

### Automatic billing has a switch but nothing runs it — **S** `[2026-12-22]`
"Send invoices automatically" does nothing in production, because no scheduled job calls the billing engine. The settings page now says to
press Generate Invoices if a month is still open. **Decide first:** hide the switch and its day until a schedule exists, or keep them.

### Admin list follow-ups

**M** [2026-12-21] — Measure latency on large authorised lists that need
complete reads before display. Separate requests can see different revisions. Multi-page
reads reject detected drift and may require retry during concurrent edits. Check the
separate sale pickers, the Unassigned class picker and lesson coach history beyond 1,000 rows.
Keep settings-dependent referral and renewal wording accurate when the business read fails.
Review dashboard and Students links that suggest edits to Packages View users.
Role changes in another session require a refresh for updated controls. Server permissions still apply.

### Attendance Log CSV by student and lesson — **M** `[2026-12-20]`
Export one row per student per lesson, preserving the Attendance Log filters. Identify students
internally by ID so namesakes stay separate. Keep Student name, Class title and Coach (including cover
and shadows). Include Payment model, Class type,
Swimming level, `classId`, Location, Lesson day, Start time, End time, Date, Attendance and Remarks.

**Why:** Admins can sort and filter lessons independently, including two lessons on the same day.
Each row keeps the class, times, mark and remarks together.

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

### "Parent informed" shows the wrong time — **S** `[2026-12-24]`
Pointing at **Parent informed** in the admin panel shows when the message arrived. The day is right, but the time is always the same.

**Why:** a school that charges for late notice will rely on that time (Wave 17 B2).

**Notes:** `formatSgStamp()` in `SwimSyncAdmin/lib/lessonDates.ts` cuts the stamp to a day before it formats, so an `hour` option has nothing to show (`components/ui/ParentInformed.tsx`). The stored time is right. The child's Swimming tab formats its own times, in `students/domain/progressTimeline.ts`. Fix it before B2.

### Old names and wrong words left in the admin panel — **S** `[2026-12-24]`
Messages still use names the screens dropped: "Makeups page" (`MakeupModal.tsx`, `useAttendance.ts`), "Unassigned" (`RemoveFromClassModal.tsx`), a "Generate Invoices" button
(`invoiceSettings.ts`) and "tenant default" (`ProductModal.tsx`). Two attendance messages tell an admin to "ask your admin" (`lib/attendanceSaveError.ts`, `lib/attendanceWindow.ts`).
Change history lists the types `lesson_session` and `ParentTenant`.
The approve box on Parent requests says "future lessons will be invoiced to them" (`ApproveClaimModal.tsx`). Past lessons in a month that isn't closed yet are invoiced to the
parent too. Voiding a holiday's lessons and assigning a substitute don't appear in Change history: `mark_day_holiday` and `assign_session_coach` write no `audit_log` row, so that part needs a migration.

**Why:** an admin looks for a page or a button that doesn't exist.

**Notes:** found while the guides were written. Also reported then, not checked since: WhatsApp reminders include parents who said they paid, *Generate a new code*, *Deactivate* and
*Mark paid* act without a question, a disabled coach can be picked for a new class, and the invite form ignores the email typed in *Add student*. Grep the browser tests for each string before changing it.

### Guides for older versions, and release notes for customers — **M** `[2026-12-20, release-versioning handoff]`
The guide website is live and always describes the current version.

**Why:** a school that wants to know what changed, or how a screen used to work, has nowhere to look.

**Notes:** write notes from the customer summary and guide impact in the [release workflow](docs/RELEASES.md). Keep older guides only when a workflow really differs.

### Verify contextual help with device screen readers — **S** `[2026-12-20, info-help handoff]`

**Why** Browser checks and native component tests cannot establish whether VoiceOver
and TalkBack announce each help button and return to the right form field on a phone.

**Notes** Follow the [information help plan](docs/plans/archive/INFORMATION_TOOLTIP_PLAN.md).
Check reading order, focus return, Back, edited forms and nested dialogs.

### Phone build differences left by the new app — **S** `[2026-12-22]`
The new parent and coach app is live on the web (v1.3.0). Three things work differently on a phone build:
- PayNow shows the QR code with the amount filled in on the web only.
- A child's birthday must be typed as `YYYY-MM-DD`, with no date picker (`components/ui/DateField.tsx`). A picker may need a new package.
- 21 files use React Native's `SafeAreaView`, which does nothing on Android. Android 16 draws under the status bar, so headings may sit beneath it. Found by review, not seen on a device.

**Why:** each is a rough edge the first store build would show.

**Notes:** do it with *A native smoke test before the first store build*.

### A parent's message can arrive while a coach is saving — **S** `[2026-12-24]`
The coach app and the admin's lesson page check for messages just before a save. One that arrives in the split second after that check is missed, and an *All present*
mark is stored for a child whose parent said they can't come.

**Why:** a missed lesson could be billed. The parent still sees their message, and an admin can correct the mark.

**Notes:** close it in the database: refuse the save when a message is newer than the one the screen saw. That changes how attendance is saved, so it is a billing path and needs the
user's go-ahead. An admin's mark changed at the same moment has the same gap, and is older.

### A past lesson names the class's coach, not the substitute — **S** `[2026-12-24]`
In the parent app a lesson someone else covered still shows the class's own coach.

**Why:** a parent asking about that lesson may ask for the wrong person.

**Notes:** a parent's account can't read who covered a lesson. Give it a narrow read of the name only, never pay.

### The coach's Students tab can be out of date after an update is sent — **S** `[2026-12-24]`
Two rare cases, both on a slow or failing connection. Nothing wrong is saved.

1. **The list:** a coach who sends an update and goes straight back to **Students** can still see the child as late until the list has loaded again.
2. **The number on the tab:** it keeps the old count if its own refresh fails.

**Why:** a coach could think the update wasn't sent, and write it again.

**Notes:** found by the last independent check of Wave 18. The child's own page is already right: it calls `restart()` after a save (`SwimSyncApp/features/progress/domain/useChildren.ts`), but the list behind it (`useStudents.ts`) only calls `reload()`. The count is in `useUpdatesDue.ts`, which ignores an error. No database change.

### Small parent app gaps — **S** `[2026-12-24]`
- A paid package the school later cancels is not in *Past payments*. The old app hid it too.
- When one shared package lesson is left and two children swim the same day, the app guesses who uses it. The database gives it to whoever is marked first.
- *Balance after* in a package's used lessons follows lesson dates, not the order they were marked.

**Why:** each can make a family's own sum disagree with the app.

### A native smoke test before the first store build — **M** `[raised 2026-12-15, comment purge Phase 4]`
Every UI driver runs in a browser against RN-web; nothing exercises the native build. The 2026-12-15 fence proofs
showed nine rules held only by web drivers (`docs/plans/FENCE_RULINGS.tsv`, verdict `enforced`, `drivers/` in the
note), so each is unproven on a phone.

**Why:** native builds are coming (the user, 2026-12-15). Native runs device-local time and Hermes' own ICU, and
`lib/confirm.ts` (`confirmAction`, `showNotice`) takes its `Alert.alert` branch only there — jest mocks it, nothing
runs it on a device.

**Notes:** a handful of flows is enough to start: login, mark attendance, Schedule, parent Billing. Tool choice
(Maestro, Detox) is open.

### Native store builds (iOS / Android) — **M** `[handover]`
EAS builds → Android APK / iOS TestFlight → the stores.

**Why:** the app is currently a static web app used in Safari, which works but can't do
push, can't be installed from a store, and feels like a website. This is the difference
between "a link the coach sends parents" and "an app."

**Notes:** deliberately deferred until the app "sticks" — iOS is **$99/yr** and the
whole stack is $0 today. **Blocks push notifications.** Decision point is willingness to
spend, not engineering.
The new app design is live, so store screenshots can be taken from it. The $99 a year is still not approved.
Apple also requires an app with sign-up to let people start deleting their account inside the app
(https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/). Parents can register in ours and a search found no
delete option. **Decide first:** what happens to invoices and attendance when a parent deletes their account.

### ~~Multi-language support~~ — **REFUSED 2026-08-16** `[MVP-excluded]`
Beyond English. **Refused with the user 2026-08-16:** low value for the customer base being
sought, English-only is enough, and it was accruing retrofit tax unranked. Moved to
*Deliberately not doing*. **Revisit trigger:** Mandarin for grandparents doing pickup, if a
real tenant asks — that is the one honest reason, and nobody has.

---

## Foundations and engineering debt

These aren't features; they're the things that will make future features cost more, or
that are quietly waiting to break something.

### Test the last billing, email and invitation breaks nothing notices — **S** `[2026-12-23]`
The six gaps the audit listed first are covered. Two are left:
1. **The monthly run from end to end.** No test runs `generate-invoices/index.ts` with a real school, so recording the run after the emails, or never retrying an
   unsent email, would go unnoticed.
2. **Staff invitations.** Five mistakes stay green in `signup_trust.sh`: a used invitation working again, one working for any email address, one never expiring, the school taken
   from the sign-up, and "also a coach" being dropped. And `or_value_probe.sh` never checks that a search finds a name with `%` or `*` in it. About 40 lines.

**Why:** the code is right today, and these are who gets staff access and which bills go out.

**Notes:** the first is in the billing freeze. Smaller gaps are in the [engine and browser audit](docs/plans/TEST_AUDIT_ENGINE_BROWSER.md), section 1.

### Browser checks that pass on a wrong screen, what is left — **S** `[2026-12-23]`
The admin ones are fixed (2026-12-24). Left:
1. **Parent app:** postal code (`parent-address`), "no, a different child" (`parent-claim`), the child's name (`student-identity`), the amount on the PayNow card
   (`paynow-fallback`), a failed copy (`app-money`). Their drivers were rewritten for the new app, so break the code first and see which still pass.
2. **Repeats:** fold `platform-admin`, `tenant-admin` and `levels-table` into other drivers. Keep the ordinary "Move child" check from `platform-admin`: nothing else proves that move works.
3. **Refuse the pattern:** a "this name is gone" check passes when the screen shows a shorter name. `tenant-suspension` could not fail for that reason on 2026-12-24. Add a rule to
   `check-driver-locators.sh` that refuses `!text.includes("<full fixture name>")` unless the same driver has first seen that exact text.

**Why:** a green browser run is what we rely on before a release, and these would stay green with the screen wrong.

**Notes:** the full list is in the [engine and browser audit](docs/plans/TEST_AUDIT_ENGINE_BROWSER.md), section 2. Its "Found by reading" part is not proven.

### Two gaps in the coach's Today browser test — **S** `[2026-12-24]`
`verify-today-marks` presses All present, All absent and "Same for my later lessons", then reads what was saved. It can't see two things:
1. **An open card that is out of date.** An admin marks a lesson while the coach has its card open, and the card should show the admin's marks after the coach's
   next save. The test only opens the card afterwards.
2. **The same marks sent twice.** It counts entries in the save history, not the saves themselves.

**Why:** a coach looking at old marks could save over the admin's. The second is low risk, because the same marks saved twice end up the same.

**Notes:** for the first, open the 9:00 lesson again after the page reload, check that both children are unmarked, and leave it open while the admin's mark goes in.
Whether the app gets this right is not checked, so it may turn up a real bug. Raised by the outside review of `0ad29320`.

### Deleting a member of staff re-dates the grades they gave — **S** `[2026-12-24]`

Deleting a person's login empties `graded_by` on their grades, and `enforce_skill_progress_tenant()` treats that as a new grade: `graded_at` becomes now.

**Why:** the grade would look as if it was given today. The admin panel refuses to delete anyone who has graded, so it takes the Supabase dashboard or direct SQL.

**Notes:** the grade history is not affected (`student_history.test.sql`). Keep `graded_at` when only `graded_by` changes.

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
- Take in *Bulk database tests can stall CI* while there.
- Best done after the admin redesign is live, because that rewrites many drivers. The browser tests are best left until the new app is live, for the same reason.
- **Done 2026-12-23:** Part 1 for the [app](docs/plans/TEST_AUDIT_APP.md), [admin](docs/plans/TEST_AUDIT_ADMIN.md) and
  [database](docs/plans/TEST_AUDIT_DATABASE.md) tests, and most fixes. Also Part 1 for the
  [billing, email and browser](docs/plans/TEST_AUDIT_ENGINE_BROWSER.md) tests. The 7 HTTP tests were audited on 2026-12-24: all can fail.
- **Left from those reports:** after December is billed, the unused billing code. From the database report, only
  its section 4, which the user has not approved yet. From the billing, email and browser report: 
  *Test the last billing, email and invitation breaks nothing notices* and *Browser checks that pass on a wrong screen, what is left*.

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
| **Cancelling older CI runs on a new push** (`cancel-in-progress`), or skipping CI for documentation pushes | Refused 2026-12-22. The ratchet, red-proof and runtime-identity checks read only the commits of their own push, so a cancelled run leaves commits nobody checked. Several checks cover the documents themselves. Jobs start within seconds, so there is no queue to clear. |
| **A configurable first day of the week** in the coach app | Refused 2026-08-08 with the user. `weekOrder.ts` is Monday-first because it mirrors the Postgres enum's order, and today-first rendering already gives most of what the setting would buy |
| **A standalone "collect now" charge** for a family's pending debit | Rejected 2026-08-23 while building the write-off. It forced a `kind` on invoices and an engine change, and still only produced an invoice to chase. The debit folds into the next invoice, or is written off |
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
