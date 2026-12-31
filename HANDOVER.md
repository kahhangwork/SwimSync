# SwimSync — Session Handover

_Last updated: 2026-12-31 — **December billing comes first from 1 January 2027 SGT.**
Readiness passed. Invoicing and delivery are pending. The release hold is active, and two finished
fixes [wait on local branches](#finished-branches-waiting-for-the-hold). Keep reviewed billing off. See [§9](#next)._

## Pending execution

- [ ] **1. January billing** — Follow the [December checks](#december-delivery-and-rename-safeguards) to generate December 2026 invoices, verify WhatsApp delivery, reconcile exceptions and payments, and back up locally. Only the owner can [lift the freeze](INVOICE_RUNBOOK.md#december-2026-delivery).
- [ ] **2. Infrastructure** — Record hosting, privacy and recovery checks. If staying on an eligible host, this task is complete. Before any [separate move](#pending-plans-after-the-freeze), resolve interrupted staff updates and verify rollback.
- [ ] **3. SwimChapter** — [Rename the product](docs/plans/SWIMCHAPTER_RENAME_PLAN.md), apply the approved branding, switch domains and email, and replace payment links after recovery proof.
- [ ] **4. Billing** — Investigate the [eight billing cases](BACKLOG.md#rare-billing-cases-left-after-batches-3-to-5--m-2026-12-25), fix confirmed issues, improve [late-lesson report refresh and error states](BACKLOG.md#refresh-recorded-after-billing-when-a-month-closes--s-2026-12-31) and decide whether to activate [reviewed billing Phase 7](docs/plans/BILLING_SIMPLIFICATION_PLAN.md#required-release-sequence).
- [ ] **5. Product** — Build [post-expiry make-ups](docs/plans/ADMIN_WAVES_16_19_PLAN.md#b3--post-expiry-make-up), correct package estimates and balance displays for parents, expand the [Attendance CSV](docs/plans/ADMIN_WAVES_16_19_PLAN.md#e--wave-19) and finish the Admin list follow-ups.
- [ ] **6. Commercial readiness** — Implement two-step admin sign-in, finalise school agreements and [rehearse onboarding the first school](BACKLOG.md#rehearse-the-first-external-school-onboarding--s-2026-12-31).
- [ ] **7. Mobile readiness** — Verify backup retention, implement account deletion, publish the matching full privacy policy and test [signed Android and iPhone builds](docs/plans/STORE_BUILD_PLAN.md).
- [ ] **8. Distribution** — Submit to Google Play and the Apple App Store, then implement [push notifications](BACKLOG.md#push-notifications--m-mvp-excluded).

Each task needs separate approval. Billing activation requires its own explicit approval. See the [build order](BACKLOG.md#build-order) for dependencies
and the [planning results](docs/plans/README.md#parallel-planning-results) for decisions, proposals and previews.

> **If you are the human driving this, read `01_SESSION_WORKFLOW.md` first.**

---

## Where everything lives

**Read this file, then fetch only what the task needs.** Everything below is one hop away —
there is no second index to go through.

| Need to know | Read | Section numbers |
|---|---|---|
| **The state I'm inheriting, and what's next** | **this file** | §1–3, §8, §9 |
| What the product does today | `PRD.md` | — |
| What's queued but unbuilt, and why | `BACKLOG.md` | — |
| Refresh customer guides and release notes on demand | [update-guides](.claude/skills/update-guides/SKILL.md) | PRD §12 |
| How to run and test it; seed logins | `LOCAL_DEV_GUIDE.md` | *(was §4)* |
| **Traps no check can catch** | **`features/<area>.md`** (`features/INDEX.tsv`: path → map) | — |
| What an old `§7.N` became | `docs/GOTCHA_INDEX.md` (frozen) | §7.1–§7.418 |
| What shipped in every older session | `docs/SESSIONS.md` | §8 ledger |
| Why the system is shaped this way | `docs/ARCHITECTURE.md` | §6, §10, §12 |
| What each test suite and UI driver covers | `docs/TESTING.md` | §5 |
| What is live in the cloud, and its config traps | `docs/DEPLOYMENT.md` | §11 |
| **Running two sessions at once without clashing** | **`docs/WORKTREES.md`** | — |
| **What a screen should look like** (visual system, not code design) | **`DESIGN.md`** | — |
| How to bill a month | `INVOICE_RUNBOOK.md` | — |
| **Plans — which are open, which are done** | **`docs/plans/README.md`** (index; a finished plan moves to `docs/plans/archive/`) | — |
| The design/plan behind a shipped feature | `docs/design/`, `docs/plans/` | — |
| **How to decompose an oversized page or screen** | **`docs/refactor/FEATURE_TIER_REFACTOR_PLAYBOOK.md`** | worked example: `docs/refactor/STUDENTS_PAGE_REFACTOR_PLAN.md` |

> **Section numbers did not change when the files did.** `§7.41` still means gotcha 41 —
> `docs/GOTCHA_INDEX.md` says what it became. This matters because **781 references** cite them by
> bare number, including from **applied migrations** and Playwright drivers, where they can
> never be corrected. Same trick as the §8.16 move: change the container, never the
> identifier.

---

## 1. What SwimSync is

Swim-coach attendance & billing app for Singapore. Three roles:
- **Parent** — self-registers (mobile), adds children, views attendance, invoices,
  credit notes, and the coach's PayNow QR to pay.
- **Coach** — marks/edits attendance (mobile), sees **their own pay**, and uploads the
  business's PayNow QR if they are also its admin. They see **no invoices** — that moved
  to the admin panel with payment collection (§8.27).
- **Superadmin** — web admin panel: assigns children to classes, manages
  classes/coaches, oversees invoices/credit notes.

**Stack:** Expo (React Native) mobile app `SwimSyncApp/`, Next.js admin
`SwimSyncAdmin/`, Supabase backend (Postgres + Auth + Storage + Edge Functions).

---

---

## 2. Where the code lives (GitHub)

- **Repo:** https://github.com/kahhangwork/SwimSync — **public**, owned by
  `kahhangwork`. `gh` CLI is installed and authenticated as that account.
- **What is live:** `git log origin/main` and the newest row of `docs/DEPLOYMENT.md`. Check Git before any push.
- Use short branches and verified local merges. Follow `$deploy` with migrations first and apps last. See §9.

---

---

## 3. Current state — what works (verified end to end, local stack)

> **§3 does TWO jobs and nothing else: the VERIFIED-vs-SPECIFIED distinction, and the
> PROHIBITIONS that live nowhere else.** `PRD.md` is the spec — if it describes the
> behaviour in full and there is no prohibition attached, the PRD is the home and this
> section carries a pointer, not a copy.
>
> *Graduated 2026-08-10: 469 lines → ~150, 38 KB → ~13 KB.* Restating the PRD is what
> made this section 42% of the file. It had carried a note at its own top naming it the
> next thing to cut since 2026-08-08, and grew from 410 to 469 lines anyway — which is
> the evidence that **a bullet must pay for itself**. Adding one is fine. Adding one
> without deleting one needs a reason you can say out loud.
>
> *Graduated again 2026-08-22 (the Wave D docs-tax item):* DORMANT trimmed to one line per area,
> and the *Production reality* deploy/rollback narrative dropped in favour of a pointer to
> `docs/DEPLOYMENT.md` §11, which already held it — restated here it was a fourth copy that drifts.
> Verified table + prohibitions kept intact.

The **entire MVP core loop works and is verified across the UI + backend**:
parent register → add child → superadmin assign → coach attendance →
invoice generation → credit-note corrections → PayNow QR payment display.

### What is verified, and against which spec

`Verified` is what actually ran, not what is specified. Where a row says **LIVE** the
behaviour is deployed to production; the rest is verified on the local stack only.

| Capability | Verified by | Spec |
|---|---|---|
| Auth & onboarding — self-registration, add child, superadmin assignment | UI + backend, LIVE | PRD §7.1 |
| Password reset · attendance marking + "Set all" · parent Attendance empty states | UI + backend, LIVE | PRD §7.1, §7.6, §5.1 |
| Invoice generation checks completed months and confirms closure | LIVE. Recovery tested locally. Production checked signed out. | PRD §7.7 · §8.267 |
| Invoice generation — automatic + manual, one invoice per parent, month sealing | Deno ×2, LIVE | PRD §7.7 · §8a, §8a.1 |
| Closing an enrolment, admins only — "Remove from class" / "Set inactive" via `close_student_enrolment()` | UI + DB, LIVE | PRD §7.14 · §8a |
| Credit-note flow — billable→non-billable auto-issues, FIFO drawdown | UI + backend, LIVE | PRD §5.6 · §8m |
| PayNow QR — belongs to the BUSINESS, not the coach | UI + backend, LIVE | PRD §7.10 |
| The coach app shows NO invoices — Billing became My Pay, hidden when empty | UI, LIVE 2026-08-03 | PRD §7.9, §7.13, §7.21 · §8.27 |
| Unmarked-lesson safety net — past lessons first on the coach's Today + `N of M lessons marked` | UI + backend, LIVE | PRD §7.6 |
| Full RLS — parents see only their data, coaches only their classes | pgTAP, LIVE | `docs/ARCHITECTURE.md` §6 |
| Multi-tenancy — cross-tenant isolation, 24 pgTAP checks | UI + backend, LIVE | PRD §4.3 · §8.1 |
| Coach wages — effective-dated rates, the pay-decision surface | UI + backend, LIVE | PRD §7.13 · §8.3 |
| Active/inactive families and children, per business | UI + backend, LIVE | PRD §7.14 · §8.4 |
| Effective-dated class terms — a lesson is priced by its OWN date | UI + backend, LIVE | PRD §7.3 · §8.3 |
| Prepaid packages (+ in-app refunds and cash-basis revenue on Accounting, §8.132) — weeks/start-date/holiday-extension, renewal OFFERS (tokenised `/package` pay page + WhatsApp queue + default packages + Students columns/drawer), purchases numbered + QR-payable (`PKG-YYYY-NNNN`, §8.37) | pgTAP + Deno + vitest + jest + driver, LIVE 2026-08-15 | PRD §7.16 · §8.59, §8.60 |
| **Parent referral codes — double-sided package discount** (`REF-` join code, friend's-first + referrer's-later reward, FIFO, tenant %/$ + per-product override, same-household guard, admin Referrals page) — moves `amount_payable`, never `total_value` | pgTAP 57 + Deno + vitest + jest + `verify-referrals` 13, **LIVE 2026-08-15** | PRD §7.16 · §8.61 |
| **Advance-cancel a lesson — admin cancels a FUTURE lesson with a reason; the SESSION carries it; parent struck, coach nothing to mark (DB trigger), engine neither blocks nor bills; a live guest on the date still BLOCKS** | pgTAP 37 + Deno + vitest + jest + 17-check driver, LIVE 2026-08-21 **DORMANT** | PRD §7.6 · §7.203, §7.204 · §8.81 |
| Every child's name carries their payment method (per-child, category-aware) | pgTAP + vitest, LIVE | PRD §7.16 · §8.23 |
| Fee-free payment collection — `INV-YYYY-NNNN`, dynamic QR, tokenized page, WhatsApp queue | pgTAP + Deno ×2 + vitest + jest + driver, LIVE | PRD §7.21 · §8.26 |
| Make-up classes — the guest-pass model | pgTAP + Deno ×2 + vitest + jest + 14-check driver, LIVE | PRD §7.20 · §8.25 |
| Creating a business in-app | UI + backend, LIVE 2026-07-21 | PRD §4.4 · §8.9 |
| A child can exist before their parent | pgTAP + Deno + driver, LIVE | PRD §7.17 · §8.10 |
| A parent can claim the child their coach already added | pgTAP + vitest + driver, LIVE | PRD §7.18 · §8.12 |
| Student details, parent contacts, international numbers and merge recovery | LIVE. Registration checked in production. Signed-in merges verified locally. Database checks live. | PRD §§7.4, 7.18–19 · §§8.231–232 |
| The attendance window is a DB rule; a mid-month joiner no longer blocks a month | pgTAP, LIVE | PRD §7.5 · §8.15 |
| A month billed LATE can no longer be permanently unbillable (`markable_floor`) | pgTAP 18, LIVE | PRD §7.6 · §8.32 |
| The coach's landing tab is a WEEK, not a day | jest 308 + 19-check driver, LIVE | PRD §14.2, §7.5 · §8.34 |
| **A lesson recorded into an already-BILLED month is reported, and settled** | pgTAP 18 + vitest + 15-check driver, LIVE 2026-08-12 | PRD §7.17 · §8.48 |
| Every audit row knows which business it is about | pgTAP, LIVE | `docs/ARCHITECTURE.md` §6 · §8.28 |
| Every EDIT to a child is recorded (`SECURITY DEFINER` trigger) | pgTAP 11 + 4 drivers, LIVE 2026-08-09 | §7.104 · §8.38 |
| `anon` holds EXECUTE on no callable function, and gets none for free | grant dump, LIVE | §7.82, §7.85 · §8.28 |
| A signed-in stranger cannot forge into a business or onto a child | pgTAP, LIVE | §7.86–§7.89 · §8.29 |
| `authenticated`'s table grants are a DECLARED WHITELIST, re-proven by CI | `table_grants.test.sql` | §7.87 · §8.29 |
| Co-admins, managed by the business's OWNER | pgTAP 38 + vitest + driver, LIVE | PRD §4.3 · §8.31 |
| A class can be RETIRED without losing money | pgTAP 23, LIVE | PRD §7.3 · §8.39 |
| An unmarked GUEST holds the month open; nothing new enters a retired class | pgTAP + Deno, LIVE 2026-08-10 | PRD §7.3 · §8.40 |
| **A child can attend MORE THAN ONE class a week** | pgTAP + vitest + jest + 17-check driver, LIVE 2026-08-11 | PRD §7.4, §7.20 · §8.43 |
| **A substitute is per-LESSON; a SHADOW is per-CLASS — dated, paid its own shadow rate** | pgTAP 49 + 9 + vitest + jest + **30-check driver**, LIVE 2026-08-12 | PRD §7.13, §7.6 · `docs/ARCHITECTURE.md` §6z · §8.46 |
| **An admin's audit trail REFUSES their deletion — it is never destroyed to permit one; most admins are therefore undeletable and Deactivate is the route** | pgTAP 925 + driver 24/24, LIVE 2026-08-13 | PRD §4.3 · §7.153 · §8.52 |
| **Wave 5, admin authority — owner REASSIGNED (platform-only) · coach DISABLED (atomic handover, pure-coach ban) · tenant SUSPENDED (staff+parents dark, staff banned, engine skips; already-sent invoice links deliberately keep working)** | pgTAP 27+55+88 + vitest + 3 drivers, LIVE 2026-08-13 | PRD §4.3, §4.4 · §8.49–8.51 |
| **A parent is emailed when a credit note is issued** — one per note, lesson details from the invoice's snapshot, two labelled amounts; an applied note is refused; admin **Resend** for a miss | Deno + vitest + jest, LIVE 2026-08-17 **DORMANT** | PRD §7.8 · §8.64 |
| **The ADMIN marks attendance (lesson page) + sees every coach's lessons (Calendar) — the coach app's SAVE PATH, every DB guard unchanged, NO override; the calendar NEVER writes; capacity is ADVISORY (Book anyway), not a guard** | pgTAP 34 + vitest + 2 drivers (21 + 25), LIVE 2026-08-19 | PRD §7.6, §7.22 · §8.71 |
| Automated tests — pgTAP + Deno backend, vitest + jest-expo apps, all in CI on push | CI | `docs/TESTING.md` §5 |

**Counts are deliberately not written here.** The runner is the fact; a number in prose is
a hint that has already drifted. `docs/TESTING.md` §5 says what each suite covers.

### DORMANT — shipped and verified, never exercised on real data

This is the half of "verified" that a PRD cannot tell you, so it is the part of §3 that
earns its place. **Shipped ≠ exercised**, and a guard that has never fired in production
is a guard whose first real firing is still ahead of you. **Each of these is dormant for a
DATA reason, not a bug — don't rediscover any as broken** (the §7.131 shape throughout: with
one coach who is also the admin, most narrowing is unobservable). One line per area; the
first-firing trigger is what to watch for.

- **Packages** (§8.70, §8.60, §8.139) — **0 packages on prod since the Little Orcas reset (2026-12-17, DEPLOYMENT #156); 0 holidays voided**; the marking-time draw has
  fired only through B's backfill (8 draws), so the D6 guard (PK001), the backdated dialog and holiday-void returns
  have never fired live, nor have renewal offers/supersede or the `/package` page. First firing: the next package
  family's marked lesson / first `Void lessons` / first offer.
  **Single-child packages (§8.146): 0 one-child products** — D11, Change child, per-child renewal rows and PK001's
  per-child count have fired only locally. First firing: a product flip.
- **Missed lesson charges, packages with no end date, referral discounts on monthly invoices** (§8.259) — **0 schools have any switched on**. First firing: the first school that does.
- **The coach question** (§8.261) — on for lessons from 1 January 2027. First firing: the first lesson from that day where no child came or it rained.
- **Billing a month LATE** — no late month billed, so `markable_floor`'s reopened window is unused
  insurance, shipped ahead of its own trigger.
- **Retired classes** — **0** inactive classes on prod (re-confirmed 2026-08-10); none retired on real data.
- **Guest bookings** — **0** live trial/make-up bookings, so §8.40's block has never fired (which made it safe to ship).
- **Substitutes & shadows** — **0** `session_coaches`, **0** `class_shadow_coaches`; the *Add a shadow*
  dropdown is **correctly empty** (§7.131). No payout ever generated on prod (rate-less coach skipped). Real
  the day a second coach is hired; verified locally by `verify-coach-roster` (30 checks) — the only place it can be.
- **All credit work** (§8.64/§8.68/§8.69, **+ partial-payment §8.83/§8.84**) — **0 credit notes** on prod, so
  emails, Resend/Void, `CN001`, the engine credit lock, the `reversed_at` filter — **the whole `debit_balance`
  path** (void-on-paid → debit, the engine fold, `CN002`), **and now the follow-ups** (the pending-debit
  auto-unwind, the pending-charges panel, the offboard guard, `write_off_parent_balance`) — are all dormant
  (0-rows made every backfill a no-op). **The ordering-guard (§8.69) is a PROVABLE no-op** — prod bills in order
  (only 2026-07 sealed). First firing of the debit path: the first void of a credit drawn against a PAID invoice.
- **Orphan-lesson report** — 0 lines, badge never lit (every July invoice Paid). First firing: a backdated
  enrolment/make-up/trial, or an absent→present edit after billing.
- **Wave 5 controls + admin-delete refusal (§8.52) + Attendance money-axis (§8.53)** — all dormant for the
  §7.131 reason: owner-transfer has no target, coach-disable is sole-owner-refused, suspension has suspended
  nothing (correct state: two dormant Platform buttons), admin-delete cannot fire (every admin is their own
  owner), money-axis == access-axis (one coach, nothing handed over). Real the day a co-admin/second coach
  exists or a class changes hands.
- **Multiple classes per child** — no child holds two enrolments yet; neither schedule guard has refused
  anything real. First real one also first makes `'mixed'` package coverage reachable (PRD §7.16).
- **Wave C (§8.66)** — 4 of 5 dormant on data (convert-trial, make-up-from-Attendance, CSV, parent upcoming);
  **Change History is LIVE** (real `audit_log` trail).
- **Capacity hard limit + holiday SGT boundary + retire-race locks (§8.73/§8.75/§8.77/§8.78)** — no class
  carries a `capacity`, no same-day holiday retirement, one admin can't race a seat or a retire, so §7.198–§7.201
  refuse nothing yet; **the Lessons sidebar badge is the exception — LIVE** (PRD §7.3/§7.6/§7.22). First firing needs a second admin.
- **Owner-only accounting page (§8.87, PRD §7.23)** — LIVE on prod but **no owner has opened it**; the
  "never a partial figure" guard (wages WITHHELD when payouts unrun) and the `draft`/`run_payouts` states have
  never fired on real data. Prod is a rate-less solo coach, so Wages=0/Net=Revenue is the only branch reachable
  today; the wages-coverage branches go live the day a second, rated coach exists. First real figures: the first
  time the owner views a billed month.
- **Location entity (§8.88/§8.89, PRD §7.24)** — LIVE on prod, now **contract-complete** (free-text columns
  dropped, §8.89). Still **one backfilled location, no admin has opened the page**: the archive guard,
  cross-tenant guard, and the coach/admin filters (shown only at >1 location) have never fired on real data.
  First firing: the admin adds a second location.
- **Move-student new arms (§8.91, `20260827000100`)** — the RPC's level-clear, the parent-membership write, and
  the credit-warning dialog have **never fired on prod** (no cross-business move since). Don't rediscover as
  broken; exercise one real move before the first real one. First firing: a family entered the wrong join code.
- **Scoped search past the 1000-row cap (§8.91)** — every table is under the cap on prod, so the DB pushdown,
  the `!inner` narrowing (§7.216) and the cap banners are all unexercised at scale; correct today by coincidence
  of size. First firing: any admin table crosses ~1000 rows.
- **Swim-skill grading (§8.92/§8.93, PRD §7.15)** — **no longer dormant**, exercised on prod 2026-08-29 (§8.94).
  Still unexercised: the cross-tenant + keep-records `RESTRICT` guards, `merge_students`' skill-progress move, and
  **re-confirmation advancing `graded_at`** — that last needs a grade OLDER than the round start, so it cannot be
  seen until the first genuine round (~3 months). pgTAP holds it (§7.220).
- **The branded signup-confirmation email (§8.99, `supabase/templates/confirmation.html`)** — dormant **by design,
  not by data**, and the only entry here that is meant to stay that way: `enable_confirmations` is false because
  turning it on stranded web parents. It has never been sent and **cannot be** without the flag (§7.232), so the
  usual "first firing" line does not apply — there is no trigger to wait for, only a decision nobody should make
  casually. `authEmailConfig.drift.test.ts` holds the local flag down; the hosted one is confirmed off by
  `GET /auth/v1/settings` (`mailer_autoconfirm: true` — inverted, see §7.232).

### Prohibitions — these live nowhere else

- **Don't re-add an invoice count to the coach app.** Everything that makes an invoice
  actionable is on the admin panel, so a second poorer copy on the coach's phone could only
  prompt a decision they cannot act on well. Recorded in `BACKLOG.md` → *Deliberately not
  doing*. §8.27.
- **"No rate" is the finished state, not missing setup.** The distinction is data, not a
  rule — don't file it as a gap.
- **Coaches deliberately see no payment-method chip.** §8.23.
- **`public-invoice` is deliberately not an anon RPC** — the invoice token is the access
  control. §8.26.
- **A booking is never an enrolment.** §8.25.
- **The package-reference trigger's NAME is part of the contract** — it must sort after
  `trg_parent_package_lifecycle`, which fills `tenant_id`. Renaming it breaks **every**
  package request. `docs/ARCHITECTURE.md` §6.
- **Before changing an RPC signature, GREP for the coach app's callers — do not trust a list,
  including this one.** `grep -rn 'supabase.rpc(' SwimSyncApp` is the fact. This bullet said
  "no RPCs at all" until 2026-08-11 (false — that is why §7.123's live breakage was not
  anticipated), was corrected to an enumeration, and **the enumeration was stale within one
  day**: 2026-08-12 added two more callers. A list of call sites drifts; the command that
  produces it does not. **⚠ The pattern is `\.rpc(`, NOT `supabase.rpc(`** — four call sites
  including `close_student_enrolment()` go through an injected client (`db.rpc`,
  `SwimSyncApp/lib/studentStatus.ts`), so the narrower pattern misses the very call whose
  signature change caused §7.123. Found while writing this bullet, which is the third time
  this fact has been wrong. A private coach arranges trials through their tenant-admin
  account; `add_unclaimed_student()` is **admin-only on both arms** as of §7.202 (2026-08-21) —
  the coach caller it once accepted server-side is refused, and no UI ever reached it. §8.10/§8.11.
- **The coach's lessons to mark are FLOOR-scoped and deliberately ignore the week shown** — week-scoping
  hides a straggler the coach has no reason to look for, and unmarked attendance blocks
  billing with no override (§8i). `verify-schedule-week.mjs` pins it.
- **The coach's week is an offset integer, not a stored Monday** (§7.95) — an absolute Monday
  captured at mount goes stale on a PWA surviving a Sunday→Monday boundary, and the symptom
  is indistinguishable from a quiet day.
- **The student-audit trigger is `SECURITY DEFINER`, and that is not style** — invoker-rights
  breaks every student edit in the product. Two holes are disclosed, not silent: backend
  writes are unattributed (render "system"), and `prepare_admin_delete()` purges a deleted
  admin's rows. Full reasoning: **§7.104** · §8.38.
- **`classes.deactivated_at` is a DATE and a boolean cannot replace it.** The same scan feeds
  the completeness gate, so widening it naively makes an inactive class expect a weekly lesson
  for ever and block the month with no override and **no screen able to clear it** (§7.109).
  The date answers *"was this class running on the 13th?"*. **`reactivate_class()` takes no
  refusals and must never grow one** — it is the only exit.
- **`bookingsByDate` is NEVER clamped — a prohibition, not a preference.** `expectedDates` is
  a guess and is clamped; a booking is evidence. A clamp was drafted and would have re-created
  the underbill. `docs/ARCHITECTURE.md` §6 · §8.40.
- **The enrolment overlap trigger must NOT consult the counterparty class's `is_active`, and
  `reactivate_class()` must never grow a refusal.** The obvious form ("skip the check if
  either class is retired") is escapable: an enrolment can be added to a retired class after
  it is retired, and reactivating it then takes no refusals by standing prohibition. The rule
  is inverted instead — refuse *entry* to a retired class — so an inactive class provably
  holds none. It is also `SECURITY DEFINER`, because RLS can hide the sibling row that would
  have failed the check (§7.125). §8.43.
- **`close_student_enrolment()`'s `p_class_id` has NO default and NULL is refused.** There is
  deliberately no spelling that means "every class": the dangerous value must not be the one
  a forgotten argument produces. §8.43. **Neither it nor `set_students_active()` lets a coach in** (user, 2026-12-24): don't add
  `coach_owns_class()` or `coach_serves_student()` back. `multi_class` and `wrong_person_refused` pin it.
- **`book_makeup()` refuses EVERY class the child attends, not just the named home.** Booking
  into their other class bills correctly and silently voids the make-up. PRD §7.20 · §8.43.
- **`billableStudentIds` is not widened** — four consumers read it, and widening is safe only
  by coincidence of the item loop's shape. §8.40.

### Production reality

*(Graduated 2026-08-22: the deploy-mechanics and rollback narrative dropped in favour of a pointer to
`docs/DEPLOYMENT.md` §11, which already held it — restated here it was a fourth copy that drifted. What
stays below is the small set of production FACTS that live nowhere else, plus the standing prohibitions.)*

- **"CLEAN SLATE" IS A BANNED PHRASE — it has been wrong twice** (2026-07-25, 2026-07-26). Production
  holds **real families**: the July cleanup deleted named test records only (21→9 students, 12→7 parents),
  and zeroed `attendance`/`lesson_sessions`/`invoices` — not the families. Say *"no attendance recorded"*
  if you must, never *"clean slate"*, and read the count, never the sentence: `SELECT COUNT(*) FROM students;`.
- **REAL BILLING EXISTS since 2026-08-02** — July was billed for real (`INV-YYYY-NNNN`, month sealed,
  real PayNow money collected, `confirm_invoice_paid()` audit rows). §8.19/§8.26. **Don't read a count from
  prose** — `SELECT status, count(*) FROM invoices GROUP BY 1;` is the scoreboard.
- **One non-repeatable production data change:** all active enrolments were **backdated to 2026-07-08**
  so July's lessons fell inside the marking window — which is why children are billable from the 8th, and
  it cannot be redone from the UI.
- **Deploy mechanics + rollback cover → `docs/DEPLOYMENT.md` §11** (also the CLAUDE.md "Deploying" rules):
  `main` deploys the WEB APPS ONLY; edge functions and migrations are separate manual steps; `supabase
  migration list --remote` and `supabase functions list` are the honest "what's in prod", never a SHA or
  a count in prose. Five edge functions today (`public-invoice`/`public-package` are `verify_jwt false` by design).

**Live in production on its own domain (web-first, $0 free tier)** — app at
**https://swimsync.sg**, admin at **https://admin.swimsync.sg**, real email via
**Resend** (`noreply@swimsync.sg`).

**Not done yet** (see §9): native **App Store / Play Store** builds remain deferred (web
app on iPhone for now). Parent onboarding is routine, not a gate: a family enters the join
code at `swimsync.sg/welcome` and the admin assigns each child to a class.
---

---

## 4–7, 10–12 — moved, numbers intact

| Was | Now |
|---|---|
| §4 How to run locally | `LOCAL_DEV_GUIDE.md` §1–3 *(it was already the fuller copy)* |
| §5 Running the tests | `docs/TESTING.md` |
| §6 Architecture & key decisions | `docs/ARCHITECTURE.md` |
| §7 Gotchas already hit | `docs/GOTCHA_INDEX.md` (retired 2026-12-16) |
| §10 File map | `docs/ARCHITECTURE.md` |
| §11 Cloud deployment | `docs/DEPLOYMENT.md` |
| §12 Removed / hidden UI stubs | `docs/ARCHITECTURE.md` |

---

## 8. Session log

Keep the two latest sessions here. First move lasting decisions, checks and open work
to their permanent homes. Move older entries to [the ledger](docs/SESSIONS.md), one
pointer per session, at most 200 characters. Preserve every number and row because
applied migrations cite them.

## 8.278 (2026-12-31) — Two fixes built, held back

**Staff login recovery and the deploy hook checks are finished on two local branches.** Neither is merged,
pushed or released. See [waiting branches](#finished-branches-waiting-for-the-hold).

## 8.277 (2026-12-31) — Execution order

**The [execution checklist](#pending-execution) now lists all eight tasks in order.**
All remain pending.

## 9. Next steps (pick with the user)

### Next

**No releases or live changes during the hold.** Keep the [execution checklist](#pending-execution)
at the top and tick a task only after verifying completion. On the owner’s Mac open the
private SwimChapter index and `INFRASTRUCTURE.md`. The [results index](docs/plans/README.md#parallel-planning-results)
separates round 1’s six decisions from round 2’s proposals. Keep private evidence outside Git.
Ask for missing notes if unavailable. No purchases.

1. **From 1 January SGT, prioritise [December billing and delivery](#december-delivery-and-rename-safeguards).**
   Use round 1 report A and the private backup guide. Delivery still needs verification.
2. **Hosting and privacy.** See round 1 report A for the preferred host. Confirm eligibility
   and fallback. The [interrupted staff access](BACKLOG.md#finish-interrupted-school-suspensions-and-reactivations--m-2026-12-31-hosting-rehearsal)
   fix is built but unreleased. See round 1 report D for privacy and retention.
3. **Prepare the [rename](docs/plans/SWIMCHAPTER_RENAME_PLAN.md)** with round 1 report B and the
   [approved artwork](docs/plans/assets/swimchapter-b2/README.md). Start after billing clearance,
   infrastructure checks and owner approval. See [build order](BACKLOG.md#build-order).

### Finished branches waiting for the hold

**Do not merge either into `main` before December is billed.** An urgent push from `main` would release them. Both start at
`7ef5f199` and merge cleanly together. They can share one release. Neither has a migration.

| Local branch | Before release |
|---|---|
| `fix/staff-access-recovery` | Extend `verify-tenant-suspension` to five staff and wait for the final confirmation. Run it with `--on mac`. After release run *Check staff logins* for each school and *Fix logins* until all are verified. Its `BACKLOG.md` lists the accepted limits |
| `fix/deploy-hook-checks` | When it lands, `git rm docs/handoff/deploy-hook-checks.md`, delete its two `BACKLOG.md` items and correct the "34 cases, not in CI" line in `docs/TESTING.md`: it has 235 and CI runs it. Its other items are recorded |

**Owner decision at release.** The staff routes need the billing comparison, which runs only on a published branch. Keep
the staff branch local until the owner approves how to publish it (`/deploy` Step 2c).

### The nightly sweep

> **Re-read the run, not this paragraph.** `gh run list --workflow=ui-drivers.yml` and the
> rot issue's own state are the fact. This section once read *"✅ NO RED SIGNALS"* for a
> full day after the sweep had gone red beneath it.

**31 December scheduled sweep passed.** [Run 52870425405](https://github.com/kahhangwork/SwimSync/actions/runs/52870425405)
passed 87/87 drivers on `4a4bb5f7`, the verified live revision. The owner accepted this full run
for [S1](docs/plans/COMMENT_PURGE_PLAN.md) and skipped a duplicate dispatch. Issue #56 is closed.
No post-deploy run is outstanding. The release hold is active.

**Local readiness checks passed** on `c2d0dd71` with reviewed billing off. Its only changes
from `4a4bb5f7` were documentation and artwork. Both engine runs passed 478/478,
the database passed 5,716 tests and the eight approved reset drivers passed 193/193 checks.
The S1 catalog comparison found no unexplained differences. See
[deployment 211](docs/DEPLOYMENT.md) and the private readiness report for scope and evidence.

A red `app-auth` prints `DIAG` lines — read them before anything else. A red names its driver: replay it `--only`. If it fails with `edge runtime never came up`, read `functions.log` in the artifact (TESTING §5).
A red that reads "stale clock pin" / "preflight failed" is the §8.144 tooling, not the product.
`CANNOT SAY` in tenant-suspension / coach-disable is a page that never loaded, not a verdict (TESTING §5).
**The nightly is dispatched or re-run ONLY on the user's word** (CLAUDE.md).

**How to read a red one → `docs/TESTING.md` §5, "Reading a RED nightly sweep"** (screenshots FIRST, then
§7.108's cold compile, then the four triage rules). Hand-run caveats — which drivers are not re-runnable,
which mutate shared seed state — are in the same section.

### Pending plans after the freeze

Require an eligible host before the rename release. Any necessary move is a separate project
with a [matched comparison and rollback rehearsal](docs/plans/SWIMCHAPTER_RENAME_PLAN.md#2-confirm-hosting-mail-and-design).
[Rename §5](docs/plans/SWIMCHAPTER_RENAME_PLAN.md#5-replace-public-payment-links-once)
requires recovery proof before rotating payment links. Backup automation stays parked.

Review billing mode before the post-expiry make-up feature.
The owner has not approved a migration or activation.
[Reviewed billing Phase 7](docs/plans/BILLING_SIMPLIFICATION_PLAN.md#required-release-sequence)
remains deployed and off. Before activation, update holiday guidance, recheck recovery builds
and payment links on the new domains and reconcile allocations and totals under a write pause.
Keep the existing billing mode unless the owner approves activation separately.

**Separate decisions.** Keep [referral discounts](docs/plans/REFERRAL_INVOICE_DISCOUNT_PLAN.md#before-a-school-switches-it-on)
and missed-lesson charging off pending their school checks. Neither follows automatically from reviewed billing activation.
Leave device screen readers deferred.
Only store preparation steps 5–7 had prior approval, without release. Verify what shipped before resuming.

**Fit alongside related work.** Before changing retries, take the [invoice email check](BACKLOG.md#check-invoice-emails-before-repeating-generate--s-2026-12-30-runbook-review).
Review [rare billing cases](BACKLOG.md#rare-billing-cases-left-after-batches-3-to-5--m-2026-12-25)
with [round 2 report C](docs/plans/README.md#round-2--product-readiness) before package changes. [Non-billing test audits](BACKLOG.md#audit-every-test-for-stale-ones--l-2026-12-22)
can continue now. Billing changes wait for clearance. Triage [unused Admin billing code](docs/plans/TEST_AUDIT_ADMIN.md),
[database audit §4](docs/plans/TEST_AUDIT_DATABASE.md) and [engine and browser gaps](docs/plans/TEST_AUDIT_ENGINE_BROWSER.md).
Database §4 and function removals need separate approval.

### December delivery and rename safeguards

**Before generating December invoices on 1 January 2027 or later**, fetch `origin/main`.
Use the verified live and sweep revision `4a4bb5f7` for the [S1](docs/plans/COMMENT_PURGE_PLAN.md)
ancestry and full path comparison. The local documentation commits are unshipped.
Recheck both deployed revisions, applied migrations, billing mode and indirect changes.
Confirm the S1 catalog evidence still applies. Repeat affected comparisons if anything changed.
Follow the [pre-generation checklist](INVOICE_RUNBOOK.md#before-you-generate--checklist).
Check the latest verified manual backup in the private guide. If material data changed
since that copy, take another local encrypted backup before Generate. Keep both billing
backups local and record each [retention deadline](BACKLOG.md#back-up-the-live-database-every-day--m-2026-12-25-privacy-check).
Review provider terms and overseas processing before any external transfer.
Keep billing code and schema aligned. Use S1's isolated fallback on any mismatch or
uncertainty. Hold billing until the required checks pass. See the [Admin billing instructions](docs/plans/ADMIN_REDESIGN_PLAN.md#before-you-bill-december-1-or-2-jan).
The coach attendance question starts 1 January. When no child comes or it rains, a coach who
attended must press Yes to be paid. The owner declined an advance notice.

Follow the [December delivery rule](INVOICE_RUNBOOK.md#december-2026-delivery). Verify automatic
invoice email is off and confirm intended sends before Generate. The owner approved verified
WhatsApp delivery for December only. Reconcile exceptions and complete [After generating](INVOICE_RUNBOOK.md#after-generating).
Only the owner may remove the freeze marker after all checks and the post-billing backup.

After the real December run, match the response to `billing_runs` by school, month and run time.
Review `status` and `error` privately. For [clock proof](docs/plans/PIN_DRIVER_CLOCK_PLAN.md) step 5,
silent function logs prove nothing. Missing or conflicting evidence means unverified.
Never generate just for proof.

Keep existing links working until launch. At launch the owner wants every existing public
invoice and package link replaced, including links for settled items and open claims.
For messages, apply §5 of the rename plan to each item. Send only approved replacements for
items still due. Send no reminder for settled items or unresolved payment claims.

### Missed lesson charges · live, switched off

⚠ **Keep Settings → Missed lessons off in every school** until the user has gone through *Before you switch it on* in the [B2 plan](docs/plans/WAVE17_B2_ABSENCE_CHARGES_PLAN.md). Its first box, the date order fix, is live as v1.5.1. Any admin with Billing and Packages edit can switch it on. Check:
`scripts/prod-query-ro.sh "select count(*) from (select distinct on (tenant_id) enabled from absence_charge_terms order by tenant_id, id desc) t where enabled"` was 0 on 2026-12-26.
Undoing any of this has an order: read *How each release ships* in the [B2 plan](docs/plans/WAVE17_B2_ABSENCE_CHARGES_PLAN.md) and *Undo* in the [referral plan](docs/plans/REFERRAL_INVOICE_DISCOUNT_PLAN.md) first.
**Local branch to keep, not on GitHub:** `db/returned-lessons-rule` (the earlier try, its tests and design note). `feat/coach-question-on` is no longer needed: its wording went live in v1.4.9.

### December billing hold

From the start of the 31 December full run until December is billed, do not activate reviewed billing.
Only a separately approved revert that passes every deployment check can ship during this hold. The billing freeze starts on 1 January 2027. Only the user changes
`scripts/billing-freeze.txt`. Check the actual deployed revision, including later docs-only builds.
Review every changed path under S1, including indirect billing changes outside the
[freeze list](scripts/lib/billing-paths.txt). Holiday and shared review screens are covered.
The last billing product change was `7162819f`. Engine v56 first shipped in v1.5.2.
From 1 January the freeze blocks a normal revert to v1.5.2. See [deployment 205](docs/DEPLOYMENT.md) before considering activation.
Do not rely on the recovery apps for active holiday changes or family schedules.
Schools should wait until December invoices are out before uploading logos.

### Standing checks

- The user can check the privacy note on an existing family's Home, verify a real invite and
  choose the interval at Settings → Update schedule. Production billing screens were checked signed out.

- **Pending delivery check:** verify the next real package or credit-note confirmation reaches Resend after the CORS fix (DEPLOYMENT #119, §7.408).
- **Reading prod:** `scripts/prod-query-ro.sh "<one statement>"` — `--read-only`, as `supabase_read_only_user`, allowed
  without a prompt (§7.407). A raw `supabase db query --remote` can WRITE and asks first (DEPLOYMENT #47, #62).
- **Before picking any BACKLOG item, check it has not already shipped** (`git log -S'<key symbol>'`, §8.127) **and
  that no test pins the opposite** — grep `supabase/tests` for its function first (§8.172: one "gap" was a decision).
- **A new pgTAP file pins the clock** (copy a pinned header; G1 is required) and a date DECISION in SQL reads
  `app_now()`/`app_today()` (G2 + the frozen census). A UI fixture date still derives from the floor (§7.305).
- **Before any local driver run:** start Expo WITHOUT `CI=1` and grep the served bundle for a symbol only the
  current change has (§7.253); **`verify-app-auth` needs :8081** (§7.268); a `--only` run RESETS the DB.
- **A new staff-creating route must mint a `staff_invitations` row** (§7.289); **a new admin surface must name its
  area** in `lib/adminNav.ts` and gate its RPCs with `has_admin_area` (§6ab).

Follow [verification](01_SESSION_WORKFLOW.md#verification) and [post-deploy regression](01_SESSION_WORKFLOW.md#post-deploy-nightly).
For December billing, S1 says which manual runs count.

**Production** · All 321 migrations through `20261228001800` verified on 2026-12-31. Wave 6's A/B rollbacks are VOID as written (banner in each) — the column they read is gone.
**`supabase migration list --remote` is the fact (bare = LOCAL on CLI v3, §7.405); a prose status is a hint.**

> **Cron-gated follow-ups stay parked** (reminders remain manual): reward-expiry nudge, unprompted
> low-balance email, automated reminders.

### When the sweep reddens, and when you deploy — both graduated

**Reading a red sweep → `docs/TESTING.md` §5, "Reading a RED nightly sweep".**

**Deploying → `docs/DEPLOYMENT.md` §11 and CLAUDE.md's "Deploying" rules.** Worked examples: §11.44 (freshest
same-signature `CREATE OR REPLACE`), §11.43 (freshest CONTRACT half), §11.42 (freshest full sequence in order), §11.29
(the expand/contract pattern).
**Every push to `main` goes through `/deploy`** — hook-enforced since 2026-12-11 (§7.409); it hard-gates the app
deploy behind 0-pending.

### The documents are on a THIRD attempt at discipline-by-instruction — watch it

**Measure BEFORE writing, not after** (§7.119: two earlier attempts reached 290 KB and 91 KB). The
mechanism that works: graduate everything to `docs/` first, demote the third-newest §8 entry
to a ledger row, and pay for a new §3 row by deleting one. Three commands:

```bash
wc -c HANDOVER.md                                              # budget 45000
grep -c '^_Previously[ ,(]' HANDOVER.md                         # must be ≤ 1
perl -CSD -nle 'print length if /^\| \*\*8/ && length>200' HANDOVER.md   # must print NOTHING
```

**Nothing in CI checks these** — the byte-ratchet was built, proven to fail correctly, and
reverted deliberately (`BACKLOG.md` → *Deliberately not doing*). **If the file passes 45 KB
again, restore `scripts/check-doc-budget.sh` from `cb70808` rather than re-wording the rule
a fourth time.**

### Worth deciding, not urgent

**Whether to enable cron. Revisited 2026-08-16 → STAY MANUAL for now** (the user's call). Both
original blockers are long gone (timezone-correct billing month, configurable run day) and the
engine is per-tenant, but manual billing + the WhatsApp click-through queue are working, so cron
stays off. This is a "not yet", not a refusal — it parks the three scheduled-reminder items
(unprompted low-balance nudge, automated reminders, referral reward-expiry nudge). Before switching
it on later: a blocked month becomes a *silent stall* rather than a button that refuses, and the
block-notification email **has still never fired in production**.

**Business provisioning** (Platform → New business): creating one is immediate, its join code works straight away, and there is deliberately no delete button. Other dormant areas are in §3.
