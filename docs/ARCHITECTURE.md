# SwimChapter — Architecture, file map, and removed UI (§6, §10, §12)

_Split out of `HANDOVER.md` on 2026-07-26. Three stable references that change only when
the shape of the system changes:_

| Section | What it answers |
|---|---|
| **§6** | Why the system is built the way it is — the decisions and their reasoning |
| **§10** | Where things live on disk |
| **§12** | Which UI stubs were removed on purpose (**read before "re-adding" a button**) |

> **The section numbers here are load-bearing.** They are cited by bare number
> (`§7.41`, `§6`) from **781 places** across this repo — including inside **applied
> migrations** and Playwright drivers, where they can never be corrected. So: items keep
> their numbers forever. Append new ones at the end, never renumber, never reuse a retired
> number, and strike a dead item in place rather than deleting it.


> **Resolving a section number you see cited anywhere:**
> §3 → `HANDOVER.md` · §5 → `docs/TESTING.md` · §6 → `docs/ARCHITECTURE.md` ·
> §7 → `docs/GOTCHA_INDEX.md` · §8 → the **two most recent** sessions are in `HANDOVER.md`, every
> older one (including `§8a`, cited from `core.ts` and `20260727000100_…sql`) is one row in
> **`docs/SESSIONS.md`** — moved 2026-08-10, numbers unchanged · §9 → `HANDOVER.md` ·
> §10, §12 → `docs/ARCHITECTURE.md` · §11 → `docs/DEPLOYMENT.md`.
> A bare `§11.6`-style number inside a PRD sentence means the **PRD's** §11 (edge cases) —
> check which document the sentence is about before following it.

---

## 6. Architecture & key decisions

- **Backend = ordered CLI migrations** in `supabase/migrations/` (source of truth):
  `20260309000100`→`001000` (schema, auth trigger, credit-note trigger, RLS,
  storage, grants, session/audit, app_settings) plus `20260711000100_credit_applications`.
  Never edit the historical `Database_*` files.
- **Invoice engine split for testability:** `generate-invoices/core.ts` exports
  `generateInvoices(supabase, opts)`; `index.ts` is a thin Deno.serve handler (auth +
  client + call). **Tiered 2026-11-18** (`docs/plans/EDGE_FUNCTIONS_REFACTOR_PLAN.md`
  Part B), the apps' shape on the functions: `dao/` holds every `.from()` / `.rpc()` /
  Resend `fetch` as the original chain (tenant isolation lives in those chains — the
  service role bypasses RLS); `domain/` holds the logic and touches the network only
  through `dao/`; `generateForTenant` in `core.ts` is ~50 lines of composition (guards →
  phase-1 reads → tally → unclaimed → hard stop → drawn → phase 2 → seal), each guard
  returning `{ stop } | { go }`. The re-export facades `email.ts` and `test-helpers.ts`
  were deleted 2026-11-18 — callers import `domain/emailDelivery.ts` / `emailTemplates.ts`
  and `test/helpers.ts` directly, and `core.ts` exports only `generateInvoices` (fence 4
  refuses an `./email.ts` import). package-emails and
  credit-note-emails have the same `dao/` + `domain/` split, and their caller-JWT
  client is a `CallerDb` brand (`_shared/clientBrands.ts`): authorisation calls take
  only it, so swapping in the service client does not compile. The fence is
  `supabase/functions/tierBoundaries.test.ts`.
- **Invoice emails live in `email.ts`, deliberately OUT of `core.ts`** (§8c). The engine
  stays pure and returns a typed `created[]`; `index.ts` calls `emailCreatedInvoices()`
  *after* generation commits, so a delivery failure can never touch billing. Sends go via
  the **Resend HTTP API** (not Auth SMTP), keyed by `RESEND_API_KEY`, and are a **logged
  no-op when the key is unset** — so local + tests never send. Don't move sending into the
  engine or make it able to throw into the generation path. **The Edge Function is deployed
  by `supabase functions deploy`, NOT by a git push** (Vercel only builds the two web apps).
- **One invoice per parent per month is built in TWO PHASES** (§8a): the class loop only
  *tallies* billable items into a cross-class map; invoice creation runs once per parent
  afterwards. Creating invoices inside the class loop is what under-billed multi-class
  families — the "already has an invoice" guard skipped them on their second class. **Don't
  move invoice creation back inside the loop.**
- **Unmarked attendance BLOCKS generation, with no override, in both modes** (§8a, PRD §7.7).
  This deliberately reverses the earlier "warn + Generate anyway". The justification for the
  bypass (a class that genuinely didn't run) is already served inside the completeness rule:
  mark it `cancelled_rain`/`cancelled_coach`. `force` no longer bypasses the gate — it only
  skips the sealed-month guard. **Don't add an override**; add a way to mark the lesson.
- **`close_student_enrolment()` is a SECURITY DEFINER RPC, not an RLS policy** (migration
  `20260718000200`). The operation must also write `students.assignment_status`, and
  `students_update` is (superadmin OR creator OR owning parent) — granting coaches UPDATE on
  `students` would let them edit names, DOBs and notes too, because **RLS is row-level, not
  column-level**. The function exposes exactly one operation, keeps its three writes
  together, and is audit-logged. It deliberately offers no INSERT (assignment stays
  superadmin, PRD §5.2) and no DELETE (history must survive, PRD §11.5; credit untouched,
  §11.8). Permission is interim: when coach type lands, a private coach keeps it and a
  school coach's admin takes it over.
- **The billing timezone seam is GLOBAL, not per-tenant** — `APP_TIMEZONE`. *The run day was too
  (`app_settings.invoice_run_day`) until it became `tenants.invoice_run_day` with tenanting; the engine
  itself read the global key until 2026-09-24 (`docs/plans/archive/ENGINE_TENANT_RUN_DAY_PLAN.md`) — kept as
  the record of the reasoning, which held.* Same reasoning as the timezone call (§8a), reaffirmed by
  the user for the run day: multi-tenant is a don't-paint-into-a-corner concern with zero
  users today. Promoting one integer to a per-tenant column later is trivial next to the
  RLS rewrite tenanting requires anyway.
- **Credit is pooled per PARENT** (`credit_notes.parent_id` + `parents.credit_balance`);
  a note's `student_id` is provenance only, so credit earned from one child is
  spendable against any child (invoices are one-per-parent-per-month).
- **`credit_applications` ledger** records every partial draw of a note against an
  invoice, so the note ledger reconciles with `invoices.credit_applied`. Invariants:
  `SUM(applications by invoice) = credit_applied`; `credit_balance = SUM(remaining across notes)`.
- **A month can't close while a family with a payable lesson has no invoice, and an invoice can't leave a payable lesson out** (2027-01-01, v1.5.5). `require_invoice_lines()` takes the school's lock and refuses a list that leaves out a
  payable lesson or has a line with no mark. The trigger `trg_keep_unbilled_month_open` refuses the closing row. Both raise `MK001`, which the engine already turns into *Press Generate again*. A lesson marked after its family's invoice was written doesn't block the month: it goes to *Recorded after billing*. Keep that path.
  Test fixtures must insert attendance before they invoice. Don't add an override.
- **An invoice, its line items and its credit draw are ONE transaction** (2026-12-16, `create_invoice_with_items()`,
  `20261216000100`). Never split them back into separate calls: the engine skips a parent whose invoice exists, so a
  half-written one is never repaired and the next run seals the month over it. It computes `gross_amount` from the
  items, refuses an empty list, and calls `apply_credit_to_invoice()` itself; the engine no longer pre-reads balances.
  Since `20261224001000` it also locks each line's `price_class_id` class and checks the price again before it writes. `set_class_price` takes the same lock before
  it looks for issued invoices, so keep both locks first: without either one, a price saved during a run is missed (`price_invoice_race.sh`).
- **A PACKAGE IS MONEY AT A LOCKED RATE, AND ONLY THE ENGINE MOVES IT** (2026-07-20,
  PRD §7.16, `PACKAGES_DESIGN.md`). The rules that must not be re-derived wrongly:
  - **Dollars stored, lessons derived** (`balance ÷ rate` — exact because drawdown is
    locked-rate). Don't store a lesson counter; it has no answer when a lesson isn't the
    price you expected (HANDOVER of the age/DOB rule to money).
  - **Drawdown happens at INVOICE time, in `core.ts` phase 2** — never at marking time.
    Live displays derive via **`package_live_balances()`, the ONLY derivation of pending
    draws**; parent app + admin both call it. Do NOT reimplement "lessons left" in TS —
    a Deno test pins the RPC's prediction against the engine's settled result, and the
    grep gate is `grep -rn "value_remaining" SwimChapterApp/app SwimChapterAdmin/app`
    (stored-column display only; no arithmetic with attendance).
    *(Superseded in part since Wave 6 / `20261013000100`: lessons draw AT MARKING, so the stored
    `value_remaining` IS live and `package_live_balances()` returns it unchanged. The admin
    Packages page reads the stored column and derives lessons left as floor(value ÷ rate) IN
    CENTS — `lessonsLeft()`, `packages/constants.ts`, 2026-11-18 — the RPC's own
    formula, never arithmetic with attendance. Other callers still read the RPC.)*
  - **Instance terms are snapshotted from the product BY THE DB at request time**
    (lifecycle trigger, NOT SECURITY DEFINER — §7.38); product money terms are immutable
    by trigger (a price change is retire + new product); balances are CHECK-bounded
    `0 ≤ value_remaining ≤ total_value` and client-immutable via the current_user seam.
  - **Corrections restore the package** (reversal rows in `package_applications`, at
    most once per line), never a cash credit note — prepaid value and refund liability
    are separate pots. The trigger is on its SEVENTH redefinition; start any edit from
    `grep -ln "handle_attendance_update" supabase/migrations/*.sql | tail -1`.
  - **Categories scope packages and are the class axis; tiers are products.** "No
    category = private coach" is FALSE — scope-less packages are just all-classes, and
    a tenant with no packages is simply ad hoc (coach type must not sneak back in).
  - **`package-emails`** is a separate Edge Function (verify_jwt ON, caller re-checked
    in-body), sharing the project-wide `RESEND_API_KEY`. Deployed separately, like
    everything under `supabase/functions/`.
  - **`credit-note-emails` follows that same shape, and the send point is a DECISION** (2026-08-17).
    A credit note is issued by the `handle_attendance_update` **trigger**, so there is no natural
    server-side send point. Both alternatives were considered and **refused**: `pg_net` from inside
    the trigger puts network latency and failure in the attendance write's own transaction — on the
    billing path — and is **cloud-only**, so the send path would ship having never run locally; a
    Supabase **DB webhook** is dashboard config rather than a migration, invisible to the repo and
    untestable, with replay semantics that would become load-bearing unobserved. So the **coach app
    calls the function after a successful save**, and the admin panel calls the same function to
    resend. **Do not "simplify" this into a trigger-side send later** — that is the option that was
    rejected, twice over (untestable and on the billing path). Plan:
    `docs/plans/archive/CREDIT_NOTE_EMAIL_PLAN.md`.
- **ANYTHING PUBLIC (SESSIONLESS) IS SERVED BY AN EDGE FUNCTION, NEVER AN ANON RPC**
  (2026-08-02, `public-invoice`). The tempting alternative — `GRANT USAGE ON SCHEMA
  public TO anon` + one RPC — is a standing foot-gun: Supabase cloud's project-level
  default privileges grant EXECUTE on **every new public function** to `anon` (§7.39),
  so opening schema USAGE arms every function whose revoke is ever forgotten,
  forever. The house posture is *"anon gets nothing"* (20260309000800), and it held:
  an edge function with `verify_jwt = false` needs zero schema grants, rate-limits
  in-function, and its service-role reads go through an explicit serializer
  allowlist. Do not add the anon USAGE grant for a future public feature — add an
  edge function.
- **AN AUDIT ROW'S BUSINESS IS DERIVED FROM ITS ENTITY, BY A TRIGGER, AND THE CLIENT
  HAS NO SAY** (2026-08-04, `20260804000300`). `audit_log.tenant_id` is stamped
  `BEFORE INSERT` by `set_audit_log_tenant()` → `audit_log_tenant_of(entity_type,
  entity_id)`. Four things here are decisions, not implementation details:
  - **From the ENTITY, not the actor.** `current_tenant_id()` is right for a coach
    saving attendance and **wrong** for `join_tenant_by_code()` and
    `reassign_student_tenant()`, where the actor is a *parent with no tenant at all* and
    the row is about the tenancy being joined. Don't "simplify" this to the actor.
  - **An unknown `entity_type` RAISES.** A `CASE` falling through to NULL is the §7.37
    disease: the next entity type would write rows invisible to the business they
    describe and nothing would say so. If you add one, add its lookup — the error tells
    you where.
  - **A derivable value OVERWRITES what was supplied.** The INSERT policy only ever
    constrained `actor_id`, so a supplied `tenant_id` was always the client's word for
    it.
  - **A trigger, NOT 13 edited call sites.** Redefining `book_trial` or
    `add_unclaimed_student` purely to add a column is the §7.40 hazard. The trigger is
    atomic with the insert, covers the client writer, and is inherited by whatever
    writes next.
  Related: the INSERT policy was widened-by-default (`actor_id = auth.uid()` and nothing
  else) and is now the single real client case — a coach, on a session they own. Every
  other writer is `SECURITY DEFINER` and runs as the table owner, which policies do not
  reach (`audit_log` is owned by `postgres`, no FORCE ROW LEVEL SECURITY). **Nothing in
  the product reads `audit_log` yet** — this exists so that the first thing which does
  is not authoritative-and-wrong.
  - **The old rows WERE backfilled, against the backlog's own advice, and here is the
    check that made it safe.** The filed item said *"probably don't backfill — deriving
    from today's data invents history"*, citing the `invoice_items.student_name` refusal.
    The concrete way it could be wrong is narrow and nameable: a child who **changed
    businesses** since the event, whose old rows would then be attributed to the business
    they moved *to* — a small cross-tenant disclosure. Checked against the production
    dump before deploying: **zero `student_tenant_reassigned` rows, and one tenant**, so
    the failure could not have occurred, while leaving 81 of 103 rows permanently
    invisible had a certain cost. **If a second tenant ever exists and a child is moved,
    do not repeat this reasoning for a fresh backfill** — the trigger already stamps
    everything new, so there will never be a reason to.
- **A TRIGGER'S NAME IS PART OF ITS CONTRACT ON `parent_packages`, AND RENAMING IT IS AN
  OUTAGE** (2026-08-09, `20260809000100`). Postgres fires same-timing row triggers in
  **alphabetical order by trigger name**. `trg_parent_package_lifecycle` is what sets
  `NEW.tenant_id` from the product — the client never sends one, because *"the product
  decides the business and the terms"* (`20260720000100:268`). So
  `trg_parent_package_reference` is named to sort **after** it (`…_l` < `…_r`), and that
  name is the mitigation, not a convention.
  - **What a rename costs:** a reference trigger sorting first sees `tenant_id = NULL`,
    `next_package_ref` raises, and **every parent package request fails at the insert**.
    Verified by doing it: renamed to `trg_a_package_reference`, the parent's insert died
    with *"cannot number a package for unknown tenant"*.
  - **Three things defend it, deliberately at different layers**, because ordering is
    invisible in a schema dump: the name itself; a `RAISE` inside the function naming the
    expected order if `tenant_id` arrives NULL; and a `pg_trigger` assertion in
    `package_references.test.sql` that fails on a rename even if the runtime path ever
    becomes forgiving.
  - **The pgTAP case must insert AS THE PARENT with no `tenant_id`.** An admin-shaped
    insert supplies one and passes against the broken name, proving nothing — which is
    also why the admin path could historically mint a reference against a *different*
    tenant's counter than the row ends up in.
  - Generalises: any new `BEFORE INSERT` trigger on a table whose existing trigger
    *populates* a column you depend on has this constraint. Check `\d <table>` for
    siblings before choosing a name.
- **A BUSINESS IS CREATED BY ONE RPC, AND ONLY THE PLATFORM ADMIN MAY CALL IT**
  (2026-07-21, PRD §4.4, `TENANT_PROVISIONING_PLAN.md`). The rules that must not be
  re-derived wrongly:
  - **`provision_tenant()` is the only INSERT path into `tenants`.** The table has no
    INSERT grant and no `tenants_insert` policy, and it must stay that way — a tenant is
    the top of the isolation hierarchy, so a caller who can mint one has the largest blast
    radius in the schema. Audit:
    `grep -rn "tenants_insert\|GRANT INSERT.*tenants" supabase/migrations/` — no hits.
  - **The route calls it with the CALLER's token, never the service-role client.**
    `is_platform_admin()` resolves `auth.uid()`, which is NULL for `service_role`. Calling
    it as service role does not silently pass — it is refused — but it refuses for the
    wrong reason, and the pattern is one edit away from §7.8's "gate the only live caller
    bypasses". Service role is used only for the invite and the compensating delete.
  - **It RAISES rather than returning zero rows**, deliberately unlike
    `platform_tenant_overview()`. That one is a READ tool, where a 500 is
    indistinguishable from an outage; this is a WRITE, where a silent no-op reads as
    success.
  - **The tenant is created BEFORE its admin, and the route must compensate.** The auth
    trigger refuses to create a `tenant_admin` without a `tenant_id` rather than guessing,
    so the two writes cannot share a transaction. The intermediate state — a business that
    is live and **joinable** with no operator — is worse than either endpoint, so a failed
    invite deletes the tenant. `admin_status = 'none'` on the overview is the backstop for
    any that escape. **Don't "simplify" this by creating the auth user first**; it cannot
    be done.
  - **`is_coach` on the invite, NOT `tenants.kind`, decides whether a `coaches` row is
    made.** That is the private-coach-as-a-tenant-of-one shape. `kind` is copy and future
    pricing and must never reach an RLS policy or drive this checkbox — a school's owner
    may teach too.
  - **Exactly one admin per tenant**, because the role lives on `profiles.tenant_id`. That
    is a known limit with a named seam (`tenant_members`), not an invariant — see
    `BACKLOG.md`.
- **RLS** uses `SECURITY DEFINER` helpers (`is_superadmin()`, `current_parent_id()`,
  `current_coach_id()`, `coach_serves_parent()`) to avoid policy recursion — see
  `20260309000600_rls_policies.sql`. Plus `coach_serves_parent_profile()` (migration
  `20260712000100`), added because `profiles_select` otherwise hid served-parents' names
  from their own coach — the coach Billing screen needs them to label an invoice.
- **Tab navigation:** every tab folder in `(coach)/` and `(parent)/` has its own
  nested `_layout.tsx` (a `Stack`), so detail screens push within the tab instead of
  leaking as extra tab buttons. Add a nested `_layout` for any new tab section.
- **Cron** (`supabase/cloud/cron_schedule.sql`) is **cloud-only** (needs pg_cron/pg_net
  + project-ref + CRON_SECRET); kept out of local migrations.
- **Grants matter:** tables created by the `postgres` migration role don't auto-grant
  DML to `authenticated`/`service_role`; `20260309000800_grants.sql` does it (and sets
  default privileges that cover later tables).
- **There is no lesson-session generator, and that's deliberate** (PRD §7.5 is
  knowingly unimplemented). `lesson_sessions` rows are created **lazily** by the coach's
  attendance save — the only writer in the codebase. Sessions are keyed
  `UNIQUE (class_id, session_date)`, and the attendance screen is fully **date-driven**
  (takes any `date`, resolves-or-creates that date's session, pre-fills existing rows),
  so back-dating Just Works and nothing is ever overwritten. What was missing was not
  the rows but a **reckoning**: which lessons *should* have happened. That is derived at
  read time from `classes.day_of_week` (`lib/lessonDates.ts`) — see §8h. Don't "fix" this
  by pre-generating sessions unless you have a reason the read-time derivation can't
  serve; pre-generation adds a job, a schedule, and edge cases when classes change.
  - A class that legitimately didn't run needs **no new concept**: the coach marks
    everyone `cancelled_rain`/`cancelled_coach` (non-billable), which creates the
    session and drops the date out of the backlog permanently.
- **The marking floor follows `billing_periods`, not the calendar, and it is PER TENANT**
  (`markable_floor(tenant)`, `20260806000200`). It is `LEAST(1st of last month, the month
  after that business's latest sealed billing month, else its `created_at`)`. That
  function is **the single definition**; `session_window_start()` survives only as its
  calendar term. Anything that hardcodes "the 1st of last month" as the floor is wrong.
  - **Why it moved off the calendar.** The engine bills **any** completed month while the
    calendar floor reached back one, so billing August on 5 October with a single unmarked
    lesson made the gate name a lesson **nobody could record any more** — not the coach,
    not the admin — with no override by design (PRD §7.7). The month could then never be
    billed. While the window was a UI convention this was recoverable; `20260727000100`
    made it a database rule and removed the escape. Full history: that plan's §10.1.
  - **⚠ `LEAST` is the entire safety argument and must stay outermost.** It guarantees the
    floor can only move EARLIER than the old calendar rule, never later — so the change
    could not make any date unmarkable that was markable before it. `markable_floor.test.sql`
    asserts that as a **property over a matrix of tenant states**, not case by case,
    precisely so a `GREATEST` typo fails even when every named example still passes.
  - **Do NOT "simplify" it to "the earliest unsealed month",** which is what the backlog
    item specified and what anyone re-deriving this will reach for first. A month with
    nothing recorded is **never sealed** (§8a.1 — `core.ts` requires `classesComplete > 0`),
    so gaps in `billing_periods` are ordinary, and "earliest unsealed" reaches back past
    the business's first day and leaves no floor at all. Anchor on the **latest** seal.
  - **The client applies it as a MINIMUM, never directly** —
    `min(calendar, server ?? calendar)` in `backlogWindowStart()`. That makes an absent,
    null, unresolved or nonsense floor *mathematically incapable* of tightening the
    window, so screens do not have to sequence their loads correctly to stay safe and
    neither does any future caller. Don't replace it with the server value: refusing
    something the database would accept is a bug invented by the client, and this shape is
    what makes the failure impossible rather than merely unlikely.
  - Coaches cannot read `billing_periods` (its policy is platform- or tenant-admin only,
    and the coach app deliberately carries no invoice figures), so the client gets the
    floor from `markable_window_start()` — a no-arg SECURITY DEFINER RPC returning one
    DATE for the caller's own business. It must keep returning **only a date**.
- **`classes.is_active` means SCHEDULING, and `classes.deactivated_at` is why it can**
  (`20260809000300`). The engine scanned `.eq("is_active", true)`, so retiring a class at
  month end silently dropped its already-taught lessons *and* stopped it blocking — a hole
  exactly where someone is tidying up. The engine now bills every class in the tenant.
  - **The date is not decoration, and a boolean cannot replace it.** The same scan feeds
    the completeness gate, so widening it naively makes an inactive class expect a lesson
    on every weekly date and block the month for ever (**§7.109** — the class is invisible
    to every screen that could clear it). `deactivated_at` answers *"was this class running
    on the 13th?"*, which is the only question that separates a lesson still owed a mark
    from one that never existed. Lessons before it still block; dates after it are not
    expected.
  - **Inactive with a NULL `deactivated_at` means "expects nothing at all"**, not "expects
    everything". Those rows predate the RPC, so nothing is known about when they stopped —
    and that is both the conservative side of the deadlock and exactly how they behaved
    before, when the scan skipped them. Do not "fix" this by defaulting the column to
    `created_at` or to the month start.
    > **Since `20260810000100` that row CANNOT EXIST** —
    > `CHECK (is_active = true OR deactivated_at IS NOT NULL)`. The branch is kept in
    > `core.ts` anyway, because removing it leaves `new Date(String(null))` → Invalid Date
    > for anything that ever slips through, which fails silently; unreachable defence with a
    > loud alternative is worth two lines (contrast §7.110, where the unreachable arm's
    > failure mode was a loud throw and it was deleted). The constraint is also what makes
    > `deactivate_class()` the ONLY way to retire a class: `classes_write` is `FOR ALL TO
    > authenticated` and `20260804000600` grants UPDATE, so a raw PostgREST write could
    > otherwise skip all three refusals (§7.32 — the screen was the only limit).
- **A BOOKING IS EXPLICIT EVIDENCE, AND THE ENGINE MUST NEVER CLAMP ONE** (`20260810000100`,
  `core.ts`). `expectedDates` is a *guess* the engine derives from a weekday, so it is
  clamped by `lastScheduledDate`. A `trial_bookings` / `makeup_bookings` row is a statement
  that a **named child was expected at a named lesson**, made by an admin through an RPC; it
  cannot be spuriously generated, so it needs no bound and must always reach the
  completeness gate.
  - **Why this is written down rather than left to taste:** a clamp was drafted, and it
    would have re-created the exact underbill the change existed to close — dropping every
    booking date for any class with a null `lastScheduledDate` and sealing over the guest.
  - **The prohibition is structural, not advisory.** The CHECK constraint above means no row
    with a null `lastScheduledDate` exists, so a future clamp has nothing to clamp *and* no
    reachable state to justify itself with. If anyone re-adds one, they must first record a
    product path that can create the state it defends against.
  - The two `continue` guards at the top of the per-class loop each carry the third term
    `!bookingsByDate.size` for the same reason. **Do not instead widen
    `billableStudentIds`** — four consumers read that set, and widening it is safe only by
    coincidence of the item loop iterating `parentStudents`.
  - **`SwimChapterAdmin/lib/classCoverage.ts` is the same rule, second copy** (§7.18). It had
    this right before the engine did, which is why the admin's Generate dialog *named* a
    guest-only class's missing lesson while the engine skipped it. They still differ in the
    other direction — `classCoverage` did not union session dates until 2026-08-13 (`docs/BACKLOG_SHIPPED.md`, *invoice pre-flight*).
  - **`reactivate_class()` must never grow a refusal.** It is the only exit from a class
    that is blocking a month while being invisible everywhere else; anything that can
    refuse it can strand a business. Its counterpart `deactivate_class()` carries three
    refusals and none of them takes an override — the enrolment one reads the enrolment
    **span**, never `is_active` (§7.66).
  - **The admin Classes page is the only screen that shows an inactive class.** The coach
    class list and the coach Schedule tab both still filter `is_active`, deliberately — a
    retired class is not on anyone's schedule. That makes the *Show retired* toggle
    load-bearing rather than cosmetic; it must not be removed without giving the exit
    somewhere else to live.
  - **A hole closed on 2026-08-10** (`docs/plans/archive/UNMARKED_BOOKING_PLAN.md`): `core.ts`'s two `continue` guards
    ignored `bookingsByDate`, so an unmarked booking in a class with **no active enrolments**
    was neither billed nor blocking, and the month sealed over it. Both guards now count
    bookings (`domain/tally.ts`). Measured zero on production 2026-08-09.

  - **Completeness rule — now ONE definition** (`lib/attendanceCompleteness.ts`, extracted
    2026-07-18). A lesson counts as marked only when its session exists **and every
    actively-enrolled student has an attendance row on it**, and **a lesson with no session
    row at all is UNMARKED, not absent** — sessions are created lazily, so "no row" is
    exactly what a forgotten lesson looks like. Used by
    `SwimChapterAdmin/lib/classCoverage.ts`, `(coach)/schedule/index.tsx` and
    `(coach)/classes/[id]/roster.tsx`. **Duplicated byte-identical in both apps** (same
    arrangement as `lessonDates.ts`), and the engine keeps its own Deno copy — so it is
    **three edits, not one**. Callers still own their own *window* (billing month vs coach
    backlog); only the meaning of "marked" is shared.
    - **They had already diverged, and it was a live underbill — see §7.17.**
    - **Drift is now enforced, not remembered**: `attendanceCompleteness.drift.test.ts`
      (admin vitest) reads all three copies off disk and fails if they differ. Verified
      by deliberately diverging one — a guard nobody has proved will fail is decoration.

- **WHO WAS EXPECTED AT A LESSON IS A QUESTION ABOUT THAT LESSON'S DATE** (2026-07-27,
  PRD §7.5/§7.6, `ATTENDANCE_WINDOW_PLAN.md`). `expectedStudentsOn()` takes enrolment
  **spans** (`{studentId, from, until}`, both ends inclusive), never a list of currently-
  active ids. `is_active` describes **today**, and a past lesson is not today.
  - **The inclusive end is load-bearing**: a trial walk-in's enrolment opens and closes on
    its own date, so an exclusive end would expect them at no lesson at all.
  - **Do NOT convert `billableStudentIds` or `deferrableParentIds` to spans**
    (`core.ts`). Those answer a different question — §7.13: *who gets billed* follows
    attendance rows, *who must be marked* follows enrolment. Collapsing them is the live
    underbill where one tap of "remove from class" cost a month's revenue.
  - **The screens must agree with the engine or the product deadlocks.** If the coach's
    roster hides a child the engine still expects, the month names a lesson with no way
    to mark it. Change all three copies and the engine together, or neither.

- **THE MARKING WINDOW IS ENFORCED IN THE DATABASE, AND THE SEAM IS `current_user`**
  (2026-07-27, `20260727000100`). RLS constrains *whose* class a caller may write, never
  *which* date, so the app was never a boundary here.
  - **Scoped to `authenticated` on purpose.** Fixtures are not clients — their job is to
    construct the past the rule is about (an invoiced March, a sealed month). An absolute
    rule would force every pgTAP fixture to date itself against the wall clock, which is
    §7.33's trap and already cost this repo eight hours a day of red suite (§8.12).
  - **The rule lives in `assert_markable_date()` / `assert_class_runs_on()`, not inline
    in the triggers**, because §7.42 means a future SECURITY DEFINER writer inherits the
    exemption silently — it must be able to call the same two functions.
  - **Corrections are always allowed; only NEW charges are bounded.** See §7.57 for why
    that distinction cannot be made by the trigger event alone.
  - **`schedule_extra_lesson()` is the ONLY way past the weekday rule**, and it is the
    second writer of `lesson_sessions` — so §7.43's rule is live again: date as a
    **parameter**, never `now()`, and `ON CONFLICT DO NOTHING`, because a duplicate
    `(class_id, session_date)` double-bills a whole class (§7.7).
- **A PRIVATE COACH IS A TENANT OF ONE — never branch on "coach type".** They hold
  `tenant_admin` *and* a `coaches` row. This is why coach type is not an authorization
  concept anywhere, why wages needed no private-vs-school check, and why the app must
  route on **which extension rows exist**, not on the role enum (undoing that is what
  locked the real coach out — §7.19). `tenants.kind` was dropped on 2026-08-04 (§8.28 —
  nothing read it); a coach-type column must never return as an **RLS** input. Full reasoning: `TENANCY_DESIGN.md` §1.
- **The tenant boundary: parents GLOBAL, students TENANTED.** A parent may deal with
  several businesses (the common case, per the user), so `parents` has no `tenant_id`;
  a tenant reaches a parent through their children's enrolments (`tenant_serves_parent()`).
  `students.tenant_id` is a real NOT NULL column and **must not** be re-derived from
  enrolment — an unassigned child has no enrolment, and "Remove from class" deliberately
  keeps a child in the business while removing them from the class.
- **Credit NEVER crosses tenants** (`parent_tenant_balances`), though it pools freely
  within one. This **reverses** the earlier "credit is pooled per parent" decision, with
  the user's explicit go-ahead: pooling was right for one business and wrong for two.
- **The billing engine runs as `service_role` and BYPASSES RLS.** Tenant isolation in
  billing is enforced by explicit `tenant_id` filters in `core.ts` — the 37 policies do
  not protect that path at all. If you add a query there, scope it. Audit:
  `grep -n "tenantId" supabase/functions/generate-invoices/core.ts`.
- **RLS policies must not reach across tables with a bare `EXISTS`** — that subquery runs
  under RLS too, and scoping `classes` by tenant made `classes_select` ↔ `enrolments_select`
  mutually recursive. Use a `SECURITY DEFINER` lookup (`class_tenant()`, `session_tenant()`,
  `parent_has_child_in_class()`). Note this could not happen while `classes_select` was
  `USING (TRUE)`: **the leak was also what kept the policy graph acyclic.**
- **ACTIVITY AND ASSIGNMENT ARE SEPARATE AXES, AND ACTIVITY IS PER BUSINESS.**
  `students.is_active` / `parent_tenants.is_active` answer "still a customer of THIS
  business?"; `assignment_status` (`unassigned | assigned`) answers "in a class?". A new
  signup is **active but unassigned** — collapsing them is what made "inactive" ambiguous,
  and the enum no longer carries an `inactive` value. Activity lives on `parent_tenants`
  because parents are global: a global flag would let one business switch a family off at
  another. Full spec: PRD §7.14.
  - **The family flip is a CONSEQUENCE, not an invariant, and MUST NOT become a trigger.**
    Deactivating a child asks about siblings; a family with no active children left going
    inactive follows from that and is stated, not asked. A trigger enforcing
    `no active children ⇔ family inactive` **breaks join-code reactivation**, because a
    returning family has zero active children by design and would be flipped straight
    back. Propagation is one-way and event-shaped, in `set_students_active()`.
  - **`set_students_active()` is the sole writer** of both flags, and takes an ARRAY so the
    set the admin confirmed in the prompt is the set that gets written. `parent_tenants`
    has **no UPDATE policy**, so RLS already forbids every other path.
- **A FACT ABOUT A PAST LESSON IS NEVER A LIVE LOOKUP.** This now covers the student's
  NAME as well: `invoice_items.student_name` and `credit_notes.student_name` record the
  name the document was ISSUED with (2026-07-19). Five screens previously joined it live,
  so a rename rewrote invoices already sent and credit notes PRD §7.8 calls immutable.
  Pre-snapshot rows are NULL rather than back-filled — inventing a historical name from
  today's value is a guess presented as a record. What a lesson cost and who was
  paid for it come from `class_rates` via `class_rate_on(class, session_date)` — the terms
  in force on the lesson's **own date** (`20260719000700`). Reading `classes.price_per_lesson`
  or `classes.coach_id` at generation/payroll time is the bug this removed, three times over
  (§8). `classes.price_per_lesson` survives only as a **trigger-synced display copy** and
  carries a `COMMENT` saying so. Audit:
  `grep -rn "price_per_lesson" supabase/functions SwimChapterAdmin SwimChapterApp` — every money
  path must go through `class_rate_on`.
  - **`classes.coach_id` stays where it is and means "who teaches this NOW".** It drives
    **RLS** (`coach_owns_class`, `coach_owns_session`, `coach_serves_student`,
    `coach_serves_parent`). Access follows the current coach; money follows history. Do not
    "finish the job" by moving it into `class_rates` — that trades a billing fix for a
    rewrite of the largest permission surface in the codebase.
  - **A missing rate is a HARD FAILURE in both engines**, never a fallback to 0 or to
    `classes.price_per_lesson`. Every class is guaranteed floor-dated terms
    (`'2000-01-01'`, *not* `created_at` — attendance is markable a month back, so a lesson
    legitimately predates the row that created its class).
- **An adjustment is carried ONCE, via a running total**, not "emit once then suppress":
  `owed_now − paid_originally − already_carried` (`20260719000900`). Suppression looks
  equivalent and silently swallows a *second* genuine correction to the same lesson.
- **Wage rates are EFFECTIVE-DATED and only ever INSERTED.** A lesson is priced at the rate
  in force *on the day it was taught*, so no number of raises can reprice history. Editing
  a rate in place would change what a coach was owed in March because of a June decision —
  the same family as the UTC billing-month bug. Backdating a rate *does* produce back pay,
  deliberately.
- **A MISSED LESSON HAS ONE SAVED DECISION, IN `absence_decisions`** (2026-12-25). `private.settle_absences()` writes it in the same save as the mark. The billing engine
  and the screens only read it.
  Which lesson pays is one rule in one place, `private.work_out_lessons()`: it goes down the family's lessons in date order and reads only. The save and the parent's forecast,
  `missed_lesson_costs()`, both ask it, so a parent is never told one thing and charged another. See `docs/plans/LESSON_ORDER_PLAN.md`. Never add `absent` to the charged statuses: that charges every absence. Saves and invoices take the school's absence lock only where charging has
  been switched on, so other schools never wait for it.
- **Expand / contract, and the deploy order flips with the direction.** Adding? Migrate
  first (the new UI queries the new tables). Dropping? Deploy the app first (the live app
  still reads the old columns). A `git push` deploys both web apps via Vercel; migrations
  are a separate manual `supabase db push`, so they can never land atomically.
- **Dates are Singapore-local; never derive a date string from `toISOString()`.** That
  yields the **UTC** date, which is the *previous day* in SGT (UTC+8) before 08:00 —
  this shipped a real double-billing bug (§7.7). Use `todayInSg()` / `toSgDate()` from
  `lib/lessonDates.ts`, and derive a weekday from that same string via `dayOfWeekOf()`
  rather than a separate `new Date().getDay()`. Full ISO **instants** (`paid_at`,
  `updated_at`) are fine as-is — only date-*string* derivations are affected. The same
  rule now covers the **invoice engine's default billing month**: it is derived in the app
  timezone via `generate-invoices/dates.ts` (`previousBillingMonth()`), **not** `new
  Date()`'s local/UTC fields — see §8a and gotcha §7.12. The timezone is a single seam
  (`APP_TIMEZONE`, default `Asia/Singapore`), **deliberately not per-tenant** — one
  configured zone is enough while all usage is SGT, and true multi-timezone folds into the
  tenanting work when that lands.
- **`lib/lessonDates.ts` is duplicated byte-identical in both apps** — deliberate. There
  is no shared package: separate npm projects, no workspaces, different React majors,
  different bundlers/test runners. Sharing ~120 lines of pure date maths would need
  workspace + Metro `watchFolders` + `transpilePackages` surgery. The file has **zero
  imports** so drift is cheap to spot (`diff` the two); each has its own test file
  (identical but for jest-globals vs a vitest import). **Edit both.**
- **A LEVEL IS THE BUSINESS'S OWN VOCABULARY, AND IT IS NEVER PARENT-SET.**
  `swimming_ability` (the fixed beginner/intermediate/advanced enum) is **gone** —
  dropped 2026-07-19 after being always-NULL since parents stopped self-reporting
  ability. Levels now live in `tenant_levels` (per business, explicitly ordered) with
  `students.level_id`, and each rung carries an ordered `tenant_level_skills` list.
  - **Don't re-add a parent-facing level picker.** Parents self-reporting ability was
    removed on purpose; a level is the coach's judgement (PRD §5.1).
  - **Skills are ROWS, not a text blob** — a curriculum is a list, and prose cannot be
    counted, ordered, or ever ticked off. This is the whole reason per-child progress
    tracking (backlogged) will not need a migration out of a description field.
  - **The ladder is FLAT and generic on purpose.** Tiers, milestone markers and
    progression graphs ("T4 → B3") are **deliberately not modelled**: businesses
    structure levels differently, so modelling one school's shape forces every other
    tenant into it. A school with 16 rungs across 5 tiers names them that way and orders
    them; `tenant_levels.note` carries any progression rule in their own words.
  - **The admin sets a student's level; coaches have no write path to `students`** —
    granting them `UPDATE` would also expose names, DOBs and notes, because RLS is
    row-level, not column-level. Coach-set levels would be an RPC, not a policy change.

- **A CHILD IS IDENTIFIED BY NAME + DATE OF BIRTH, and age is DERIVED.**
  `students_identity_uniq` is an **expression index** on
  `(tenant_id, lower(trim(full_name)), date_of_birth)` — a plain index is defeated by a
  trailing space or a capital, which is the appearance of a constraint without the
  substance. NULL DOB never collides, which is what made it safe to apply to live data
  with no backfill.
  - **The NULL-birthday case is refused in `add_unclaimed_student()`, not by the index** (2026-12-16). Do not make the index
    `NULLS NOT DISTINCT`: prod holds a real no-birthday pair, so it would fail to build. The probe covers INACTIVE
    children on purpose, and its message depends on **Set active** existing on the Students page.
  - **`students.age` is dropped and must not come back.** A stored integer beside the
    date it derives from goes stale the day after it is written — the same disease
    `class_rates` removed from money. Use `ageFromDob()` in `lessonDates.ts` (**both
    apps**), which returns `null`, never `0`.
  - **NRIC was considered and declined.** Partial NRIC is still personal data under PDPC
    guidance and its collection is restricted, so it needs a standing justification and
    would put regulated data on every coach's roster. DOB was already collected. Don't
    reintroduce it without that reasoning changing.

- **THE TENANT BOUNDARY ON `students` IS A TRIGGER, NOT A POLICY — AND NOT COLUMN GRANTS.**
  `students_update`'s `WITH CHECK` cannot see the OLD row, so it cannot say "this column
  did not change"; a parent could therefore move their own child to another business and
  still satisfy it (fixed 2026-07-19, verified exploitable first). `pin_student_tenant()`
  pins `tenant_id` and `created_by`; `pin_parent_identity()` does the same for
  `parents.profile_id`.
  - **Column grants were rejected deliberately.** `REVOKE UPDATE` + `GRANT UPDATE (cols)`
    is equally airtight but enumerates columns, so every column added later is silently
    read-only until someone extends the grant — a trap that would have fired on the very
    next migration.
  - The seam is **`current_user`, not `auth.uid()`**: the legitimate writers are
    `SECURITY DEFINER` owned by `postgres`, so client DML is distinguishable by the role
    it arrives as. Any new SECURITY DEFINER writer inherits the exemption automatically.

- **Business OWNERSHIP is data, not a role — `tenants.owner_profile_id` — and the choice
  was deliberate (2026-08-06, §8.31).** Owner and co-admins share the one `tenant_admin`
  role; the hierarchy platform admin → owner → co-admin → coach/parent is carried by that
  column, not by the enum. Considered and rejected: a `tenant_superadmin` enum value —
  permanent once added (enum values are retired by data, never DDL), hardcoded-string
  audits across ~25 files, and structurally unable to enforce one-owner-per-tenant; and
  the `tenant_members` join table once sketched in `BACKLOG.md` — buys nothing while all
  admins hold identical authorization, and stays available additively if permissions ever
  split. Consequences a future session must not undo:
  - **The first `tenant_admin` of a tenant claims ownership inside `handle_new_user`**
    (guarded `owner_profile_id IS NULL`), which is why provisioning needed no change.
    `handle_new_user` must STAY `SECURITY DEFINER` — that is the only reason its claim
    UPDATE passes the `tenants` guard trigger.
  - **Deactivation is one clause in one function**: `admin_disabled_at IS NULL` inside
    `is_tenant_admin()`, so every admin policy inherits it. Coach access survives because
    it derives from the `coaches` row (`current_coach_id()`), not the role — the same
    fact that makes the private coach work. Membership reads keyed on
    `current_tenant_id()` are deliberately NOT cut (the coach app needs them); the auth
    ban on pure admins is what ends those, within one token lifetime.
  - **The guard triggers on `profiles` (role/tenant_id/admin_disabled_at) and `tenants`
    (owner_profile_id) are INVOKER functions on purpose** — a SECURITY DEFINER guard
    checks `postgres`, not the caller (§7.38) — and they exist because `profiles_update`
    lets any tenant admin update any tenant profile, which with two admins is an
    escalation path.
  - **No SELF-SERVICE owner transfer** — a tenant admin's UPDATE of `owner_profile_id` is
    refused at the trigger. The one path is the platform admin's audited
    `platform_reassign_owner()` (`20260813000100`, Platform → Change / Set owner).

- **The mark renders two different ways on purpose, and is absent from the invoice email
  on purpose.** `SwimChapterAdmin/components/Logo.tsx` inlines the SVG paths (recolourable via
  `currentColor`, no request); `SwimChapterApp/components/Logo.tsx` uses a white-knockout
  **PNG** at @1x/@2x/@3x with `tintColor`, because the app has **no `react-native-svg`** and
  adding a native module to a project that has not cut a native build is a risk branding
  does not justify. The geometry therefore lives in two places — `brand/mark.svg` (source of
  truth) and the admin component — the same duplicate-and-document arrangement used for
  `lessonDates.ts`, and `brand/README.md` says so. **Don't add the mark to the invoice email
  header**: that slot belongs to the *tenant's* logo (PRD §7.10).

- **Every admin page is tiered `page → ui → domain → dao`, and `dao/` is split THREE ways by
  how a call fails** (feature-tier refactor, 2026-09-12 onward;
  `docs/refactor/FEATURE_TIER_REFACTOR_PLAYBOOK.md` is the method, `SwimChapterAdmin/lib/tierBoundaries.drift.test.ts`
  the enforcement — no ESLint rule reads import direction, so it is a source-scanning test).
  - `dao/<feature>.repo.ts` — every `.from()`: PostgREST tables. Fails as an RLS denial, an
    empty result, or the 1000-row cap.
  - `dao/<feature>.rpc.ts` — every `.rpc()`: Postgres functions. Fails as `permission denied`
    (a migration that forgot its GRANT, §7.87) or as the function's own guard refusing, in a
    sentence written for the admin — **surfaced verbatim, never reworded**.
  - `dao/<feature>.api.ts` — every `fetch()` to an `app/api/*` route (admin only; `students`,
    `invoices`, `platform`, `admins`, `coaches` have one). Fails as an HTTP status.
  - Each function is **thin**: one call, the raw `{ data, error }` returned, no mapping, no
    retry, no default. A client-taking `lib/` helper (drift-pinned or shared across apps) is
    **bound** in `dao/` (`export const x = (id) => lib.x(supabase, id)`), never moved.

  **Orchestrate, never replace.** An `.rpc()` is not data access — it is business logic that
  lives in Postgres (multi-table atomic writes, audit triggers, the billing guards). It sits in
  its own file so nobody reimplements one "for clarity" in TypeScript, which in this codebase
  is exactly how an override lands on a guard that must never have one (CLAUDE.md, "Billing").
  **`domain/` may ORCHESTRATE an rpc — sequence it, await it, reload after it; it may never
  REPLACE one**, pre-empt its refusal, or reshape its arguments. Every `*.rpc.ts` header carries
  this line. The same rule governs multi-call flows: every `await` boundary (a stale-response
  check, a two-press guard, a tenant lookup inside an insert) stays in the `domain/` hook, in
  the order the page had it — a dao function that bundled two awaits would hide the seam
  (`wages` `usePayroll`, `trials` `handleConvert`).

  **A SHARED component that writes gets its writes INJECTED, not a dao of its own.**
  `components/AssessmentGrid.tsx` is used by two features (`assessment/[classId]` and the
  Students grading modal); it takes `writes: GradeWrites` (type in `lib/assessment.ts`), and
  each caller's hook binds the three functions to *its own* dao as a **module-level const**
  (stable identity — the grid's `flushStroke` `useCallback` deps are `[onReload]` only). The
  grid keeps every piece of orchestration (dedupe, whole-stroke snapshot, rollback, reload);
  only the transport moved. Chosen over a shared `components/*.repo.ts` because a `.repo` file
  outside `dao/` would itself trip the fence's check 3, and a `lib/` file would be invisible
  to it. The fence scans the grid by name (`SCOPE_FILES`), so the client cannot return.
  Precedent for the shape: `adminAttendanceSave.ts` + its bound `SaveDeps` (now `lessons/[classId]/[date]/domain/` + `dao/lessonDetail.save.ts`). (Admin L-D,
  `docs/refactor/BATCH_D_PLAN.md`.)

  **The admin half is COMPLETE as of 2026-09-21** (Admin L-E + the fence commit,
  `docs/refactor/BATCH_E_PLAN.md`): every route file in `SwimChapterAdmin` is in `SCOPE_DIRS` and
  **both ledgers are empty**. The four auth pages (`login`, `accept-invite`, `reset-password`,
  `forgot-password`) are the fence track (playbook §7.2) — a `dao/<page>.repo.ts` for their
  `supabase.auth.*` calls and a `domain/use<Page>.ts` for their state, and **no `ui/` folder**: a
  130-line login page does not need one, so its JSX never moved. Two shapes there are deliberate
  and load-bearing. **`useRouter()` stays in `login/page.tsx`** and the hook receives `push` at
  call time, so the landing decision can be read without Next's navigation context — login is the
  front door for 40 of the 52 drivers. **Nothing in `dao/` may read `window` at module scope**:
  these pages prerender at `next build`, so `forgot-password`'s `redirectTo` origin is computed
  inside the call, and a `dao/` binding for `onAuthStateChange` must RETURN the subscription handle
  or the effect's cleanup silently stops unsubscribing.

  **The app half began 2026-09-21 with the coach roster** (`docs/refactor/COACH_ROSTER_REFACTOR_PLAN.md`,
  905 → 64 lines). Its shapes are the app's defaults: tiers live in **`SwimChapterApp/features/<screen>/`**,
  never beside the route (Expo Router routes every file under `app/`); **the store (`@/store/*`) is read in
  `domain/` only** — a hook reads `showToast` itself, the route never imports it; **`ui/` imports
  expo-router's `router` singleton directly**, unlike the admin's router-at-the-page rule, because an Expo
  `router` needs no navigation context and keeping it lets the JSX move verbatim; and the route keeps its one
  **`useFocusEffect`**, keyed on the `loadData` a hook returns **unwrapped** — a wrapped or re-memoised
  `loadData` changes identity every render and refetches forever.

  **The second app unit, the coach MARKING screen, 2026-09-22** (`docs/refactor/COACH_ATTENDANCE_REFACTOR_PLAN.md`,
  1,183 → 166 lines), added three shapes. **A route whose effect is `useEffect(…, [id, date])` keeps it on the
  route, calling a PLAIN `load` the hook recreates each render — no `useCallback`** (the `[id, date]` deps are
  §7.64's fix; the save and the cancelled notice read render-time state). **The hooks never read the URL params**:
  the route reads `id`/`date` once and passes the same bindings everywhere, since two reads is how §7.64's
  header/roster split re-enters. **A route that branches its render on `@/lib` predicates gets a tiny
  `domain/screenState.ts`** (a wrapper or a re-export) rather than a route `@/lib` import, and a `ui/` component
  that owns several sibling JSX blocks wraps them in a fragment so they move verbatim.

  **The rest of the app, 2026-09-23 — App L-F/G/H + the app fence** (`docs/refactor/BATCH_FGH_PLAN.md`, 24 route
  files): **the programme is DONE in both apps** — every route composes its own `features/<x>/`, both boundary
  ledgers are empty. Shapes it added: the app fence's `PAGES` is `{ page, feature | null }` — **two routes may
  share a feature** (both change-password routes compose `features/change-password`) and **`feature: null` is a
  tier-less route** (welcome) whose check 4 has no `@/features` leg; `SCOPE_DIRS` is derived as the SET of
  features, and a test fails on any `features/` folder no route names (§7.233's shape). A component with ONE
  importer MOVES into that feature rather than taking the
  `AssessmentGrid` injection, and **a component that mounts only conditionally keeps its own load hook inside
  it** (`useReferral`) — hoisting it would change when it fetches. **Fence routes keep their markup** and move only
  data (`dao/`) and state (one hook); a block that reads a `@/lib` helper in JSX becomes one `ui/` component
  (`coach-settings/ui/PayoutCards`). Auth calls get their own `dao/<x>.auth.ts`, Storage `dao/<x>.storage.ts`.

  **The third and last app giant, the coach SCHEDULE tab, 2026-09-22** (`docs/refactor/COACH_SCHEDULE_REFACTOR_PLAN.md`,
  1,255 → 101 lines), added three more. **Keep the load's identity semantics, whichever they are**: here `loadData`
  was a `useCallback` whose deps `[session, todayDate, weekOffset]` decide when the focus effect refetches, so the
  hook keeps that `useCallback` byte-identical — the opposite surface to the marking screen's plain `load`, the
  same rule. **Per-render clock values come from a hook that recomputes them every render** (`useWeek`: no memo on
  `todayDate` / `nowMins` — a memoised clock is the FROZEN clock its ⚠ OFFSET comment forbids) and reach the load
  hook as plain arguments — no "latest value" ref, no clock read in the load hook. **A loop with inner closures
  becomes a pure function whose parameters carry the closures' free-variable names**, closures kept inner, so the
  body moves without a rename (`buildSchedule`); `dao/` functions likewise take parameters named as the chains used
  them, so every chain is byte-identical. Remaining: the app's lite/fence batches (playbook §7.1–§7.2).

---

---

## 10. File map

| Path | What |
|------|------|
| [SwimChapter rename plan](plans/SWIMCHAPTER_RENAME_PLAN.md) · [B2 reference](plans/assets/swimchapter-b2-current.png) | Launch decisions and what is still to do. The logo source is `brand/mark.svg`. |
| `SwimChapterDocs/src/news.mjs` · `SwimChapterDocs/src/components/WhatsNew.astro` | Public release notes, filtered by guide section at build time. [Guide maintenance](../.claude/skills/update-guides/SKILL.md) tracks the reviewed product version and commit in `SwimChapterDocs/reviewed-release.json`. |
| `DESIGN.md` · `docs/plans/UI_RESTYLE_PLAN.md` | The visual system (final) and the restyle's step-by-step plan; §3 of the plan is the landing state |
| `SwimChapterAdmin/app/(admin)/students/` | `useColumns` persists choices per user and business through `student_columns`. `student_postcodes` returns only codes, and no screen calls it any more. `loadDetails` reads all parents independently of roster search, so filtering by one parent keeps the others visible in the drawer. |
| `useMerge` and `student_merge_contact` | Review binds both student versions and parent links to the next action. Correction affects only the duplicate’s provisional phone. A separate review precedes a merge. The original `merge_students` RPC keeps its signature. |
| `20261220000400` contact triggers | `private.require_contact_number` uses `private.contact_shape` for new or changed non-null values in `profiles.phone` and `students.provisional_contact_phone`. SQL checks format. Apps also validate numbering plans. Only the local seed defines `private.seed_legacy_phone` for fixtures. |
| Both apps’ `lib/contactPhone.ts`, `lib/usePhoneInput.ts`, `lib/phoneRegions.json` | Shared rules and English country names, checked for drift by `contactPhone.test.ts`. SQL `normalize_phone` compares complete numbers. WhatsApp requires a validated destination. PayNow keeps `sgPhone.ts`. |
| `scripts/compare-billing.sh` · `scripts/billing/` · `.github/workflows/compare-billing.yml` | [Compare bills before release](TESTING.md#release-billing-comparison). The workflow builds synthetic records. The command compares them and records evidence in the checkout’s Git directory. The deploy hook checks that evidence when marking a billing release. |
| `scripts/codex-review.sh [--allow-data] [<base>]` | The outside review in `/commit-review` Step 1b. Needs the Codex CLI installed and signed in on this Mac; sends the change to OpenAI. Exit codes: `--help`. |
| `scripts/wave.mjs` | Coordinator tools for isolated app candidates, staged patch comparison and private wave metrics. See [candidate procedure](../.claude/skills/parallel-build/candidates.md). |
| `scripts/drivers-for-change.sh [<base>]` · `scripts/run-change-drivers.sh [<base>]` | Within [Local UAT](../01_SESSION_WORKFLOW.md#local-uat), suggestions from `scripts/lib/ui-routes.mjs` and diagnostic runs. The runner resets the DB per driver and saves results by tree under `.git/swimsync-drivers/`. |
| `scripts/overnight.sh <queue> \| --preflight \| --morning` | The overnight loop (WORKFLOW_IMPROVEMENT_PLAN Unit 4): credential preflight, own worktree under `.claude/worktrees/overnight-*`, headless `claude -p` on `scripts/lib/overnight-prompt.md`, hard stop 07:00 SGT; logs in `.git/swimsync-overnight/`. Started only on the user's word. |
| `.githooks/commit-msg` → `scripts/check-red-proof.sh` · `tools/eslint/subtitle-literal.mjs` | A commit that adds a test must say how it was proven red (§7.25), at commit time. A sentence as an admin page subtitle fails lint (DESIGN.md, No Subtitle Rule). |
| `.claude/hooks/block-unattended.sh` · `scripts/check-unattended-scope.sh` | The loop's fences, live only with `SWIMSYNC_UNATTENDED=1`: the command hook, and the file scope (pre-commit, and `--morning` with main's copy). |
| `scripts/doc-sizes.sh` · `scripts/check-plan-links.sh` | Document growth since the last `/update-docs`; every plan link resolves (archived plans: `docs/plans/README.md`). |
| `scripts/watch-deploy.sh <sha> [--expect <url> <string>]… [--no-ci]` | After a push to `main`: prints DEPLOY / LIVE / CI / FAIL as each is known (run under Monitor); "found nothing" is a FAIL, every phase has a deadline (§7.389). `/deploy` Step 4, `/commit-review` Step 5. |
| `features/<area>.md` · `features/INDEX.tsv` · `scripts/check-feature-maps.sh` | Per-area maps with the traps no check can see; the index maps code path → map. The script checks both; `--show [<base>]` prints the Gotchas for the files you changed |
| `docs/GOTCHA_INDEX.md` | Frozen: what each old §7.N became |
| `scripts/check-visual-only.sh <base> <head>` | Advisory: is a range a VISUAL-ONLY restyle (the relaxed gate, plan §6)? Its never-visual list overrides the path list (§7.363) |
| `brand/` | B2 “Current” logo sources. `brand/README.md` lists each image and how it was made. Never hand-edit a raster |
| `{SwimChapterAdmin,SwimChapterApp}/lib/designTokens.drift.test.ts` | Twins: `DESIGN.md`'s colours, radii and font sizes equal each Tailwind config |
| `docs/WORKTREES.md` | **How to run two sessions in parallel without clashing** — one writer per shared resource, six phases, two worked examples (with and without a migration) |
| `.claude/skills/worktree-start/` · `worktree-close/` | The skills that run that protocol. Start goes **after** planning; close goes **before** `/update-docs` |
| `.claude/skills/run-ui-playwright/drivers/check-teardowns.sh` | CI guard: every `fixtures-*.sql` must have a `-teardown.sql`. Run it locally too |
| `.claude/skills/run-ui-playwright/drivers/check-driver-ports.sh` | CI guard: no driver hardcodes an app port (3xxx/80xx) — import `ADMIN`/`EXPO` from `lib.mjs` so a worktree drives its own build |
| `.claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh` | CI guard: every fixture LOADS (`ON_ERROR_STOP=1`), owns only its own rows, and its teardown restores every row count. Two passes — isolated, then stacked. Found three broken fixtures the first time it ran |
| `docs/design/TENANCY_DESIGN.md` | **The multi-tenancy design of record.** 10 settled decisions (§10). Read before changing anything tenant-shaped |
| `docs/plans/archive/TENANCY_PLAN.md` | The 6-phase build, its risks, and the definition of done |
| `supabase/migrations/20260718000400…20260719000600` | The tenancy migrations: roles, tenants, backfill, RLS rewrite, billing constraints, join codes, wages, contract |
| `supabase/tests/tenant_isolation.test.sql` | Cross-tenant isolation — two full tenants proving they cannot see each other |
| `supabase/tests/coach_wages.test.sql` | The pay-decision table, pro-rata, effective dating, draft→freeze, adjustments |
| `SwimChapterApp/lib/landing.ts` | Where a signed-in user lands. Routes on **extension rows**, not the role enum (§7.19) |
| `SwimChapterApp/lib/publicRoutes.ts` | The auth gate's session-less allowances, two lists: **public pages** (`/welcome`, `/invoice`, `/package`, `/privacy` — any session, signed-in stays; matched on a SEGMENT boundary, so `/invoices` is gated) and **signed-out screens** (`/register`, `/forgot-password` — exact match, signed-in still redirected). `/reset-password` + `/accept-invite` deliberately OUT (token session). ⚠ widening either widens the gate |
| `SwimChapterApp/features/privacy/` | The policy page, its text (`policy.ts`), its date (`constants.ts`, equal to `private.privacy_version()`) and the check that stops a new parent before Home. The accept step is `components/AcceptPolicy.tsx`; the Home note is in `features/family/` |
| `SwimChapterApp/lib/attendanceCompleteness.ts` | The completeness rule, shared. **Twin in SwimChapterAdmin; a third copy in the Deno engine — three edits** |
| `SwimChapterApp/lib/coachRoster.ts` | Pure role resolution for a lesson: am I the main, a shadow, or covered? No I/O. ⚠ Its input order is a safety rule, not a style — §7.146 |
| `SwimChapterApp/lib/sessionMainCoach.ts` | The `SECURITY DEFINER` probe behind §7.134 — a coach cannot *see* the roster row that replaced them, so this asks the database. **Fails towards "I am the main coach"**, so a probe outage leaves the coach able to mark rather than silently locked out |
| `SwimChapterAdmin/components/GenderField.tsx` | The admin's gender picker (options in `lib/gender.ts`) — required, never pre-selected, `aria-pressed` |
| `SwimChapterApp/lib/money.ts` | `formatSgd()` — the app's ONE money display ("S$1,260.00"); never for the PayNow payload |
| `SwimChapterApp/lib/payoutBreakdown.ts` | Splits a payout into lessons taught vs corrections to earlier months |
| `SwimChapterAdmin/lib/sessionRoster.ts` | The Lesson Coaches page's model — the **access** axis, so it uses `classes.coach_id`. **Substitutes only** since 2026-08-12 |
| `SwimChapterAdmin/app/(admin)/wages/domain/payoutItems.ts` | The Coach Wages breakdown — the **money** axis, and it never mentions `classes.coach_id`. **The pair above disagree deliberately**: access follows the current coach, money follows history (`20260719000800`) |
| `SwimChapterAdmin/lib/lessonAttribution.ts` | Who was **paid** for a lesson, for the Attendance audit page — the **money** axis (`class_rate_on().paid_coach_id`), mirroring `coach_attribution_kind()` (substitute → terms → shadow). Reads `classes.coach_id` nowhere (§7.152). `resolveShadows()` is the **one** home for the client shadow arm — `wages/page.tsx` calls it too, so there is no second copy |
| `SwimChapterAdmin/lib/calendarLessons.ts` | The admin Calendar + Lessons pages' pure core: lessons = weekday pattern ∪ session rows (minus the SGT retirement cut-off), `enrolled+guests/capacity` via `expectedStudentsOn` (the billing gate's set, by construction), coach via `attributeLessons`, lane packing, view ranges. No clock, no client — `today`/`nowMinutes` are inputs |
| `SwimChapterAdmin/lib/billingMonths.ts` | Billing months: month states, the D2 row cap, reasons, the RISK 6 filter. Pure; shared by the Invoices card and the Dashboard alert (§6y) |
| `supabase/functions/generate-invoices/runLog.ts` | One `billing_runs` row per generation ATTEMPT; `NON_ATTEMPT_STATUSES` is the skip list (§7.257). Best-effort, never throws |
| `SwimChapterAdmin/lib/calendarData.ts` | The READS for the calendar. **No write may ever be added here** — a phantom `lesson_sessions` row is a billable lesson; the only writer is the lesson page |
| `SwimChapterAdmin/app/(admin)/lessons/[classId]/[date]/domain/adminAttendanceSave.ts` (+ `dao/lessonDetail.save.ts`) | *(was `lib/adminAttendanceSave.ts` + `lib/adminAttendanceSaveDeps.ts`; moved 2026-09-18, lesson-detail Stage 6 — sole importer)* The admin's attendance save = the coach app's path, step for step, with every step's error surfaced and only CHANGED rows sent. Never writes `session_coach_absences`. Its helpers (`attendancePayload`, `attendanceSaveError`, `creditNoteEmail`, `attendanceWindow`, `markableFloor`) are byte-identical copies of the coach app's, enforced by `attendanceSave.drift.test.ts` |
| `SwimChapterAdmin/app/(admin)/lessons/[classId]/[date]/domain/lessonMarking.ts` | *(was `lib/lessonMarking.ts`; moved 2026-09-18, lesson-detail Stage 1 — sole importer)* Which statuses a roster row may take (trial statuses for trial guests only), the client markability affordance, the holiday-confirm count |
| `SwimChapterAdmin/app/(admin)/lessons/[classId]/[date]/domain/lessonNav.ts` (+ `useLessonNav.ts`, `ui/LessonNavStrip.tsx`) | The lesson page's prev/next strip *(2026-10-05)*. Pure `lessonNav` over the Calendar's own lessons for one date (`loadCalendarData` + `buildCalendarLessons`, bound in `dao/lessonNav.repo.ts`): grouped by TEACHING coach, every comparator ends on a unique id. The hook loads once per visit + per teaching-coach change, never per Save, and its `go` refuses while a write is in flight and confirms over unsaved marks. **The page body is keyed on `classId|date`** (§7.64) |
| `SwimChapterAdmin/lib/packageSizes.ts` (+ `.repo.ts`, `.hook.ts`) | Lessons bought, for the lessons-left bar on Students and Families. **Display only.** It returns nothing unless the packages it finds add up to the number shown, and it never supplies that number. Reads only the families on the list |
| `SwimChapterAdmin/lib/adminAccess.rpc.ts` | `canStillView`: does this admin still hold View on any of these areas, asked of the server (§6ak) |
| `SwimChapterAdmin/app/(admin)/substitutes/domain/coveredLessons.ts` | Which lessons were covered: the substitute differs from the class coach **on that date** (`termsCoachOn`), never from today's coach. The class view on the same page still uses today's (`BACKLOG.md`) |
| `SwimChapterAdmin/app/(admin)/history/domain/auditNames.ts` (+ `dao/names.repo.ts`) | Names for the IDs in Change history, by field name. Changes are compared on the stored IDs, never on names. A failed name read leaves the ID and never fails the page. A new ID field in an audit entry needs a line in `FIELD_TABLE` |
| `SwimChapterAdmin/lib/classColours.ts` | The ONLY meaning of a `classes.colour` key — 12 swatches, unknown/NULL → neutral. Literal Tailwind strings (§7.191) |
| `SwimChapterAdmin/components/calendar/` | `TimeGrid` (Day only since 2026-12-23), `WeekColumns` (Week: stacked cards, no hours), `MonthGrid`, `AgendaList`, `LessonCard`, `LessonTooltip`, `CalendarToolbar` — all read-only |
| `SwimChapterAdmin/lib/claimNaming.ts` | The two naming decisions on the claim-approval screen, pure: the certainty-dependent picker default (parent's name for `confirmed`, current for `unsure`) and the post-approve message (a rename failure reads "linked, name not applied", never an approval failure). Backend primitive is `rename_student()` (`20260814000100`); §7.154 |
| `SwimChapterAdmin/lib/tableSearch.ts` | Scoped admin-table search: `ilikeContains` (bound `.ilike` arg, escapes LIKE wildcards), `orValue`/`orIlike` (sanitised PostgREST `.or()` grammar — value double-quoted, wildcard backslash **doubled**, §7.217). The pushdown must ride an `!inner` embed for a joined column (§7.216) |
| `SwimChapterAdmin/app/(admin)/levels/domain/skillScale.ts` | *(was `lib/skillScale.ts`; moved 2026-09-18, Admin L-D — sole importer)* Grade-scale editor helpers (Piece 4): `nextRank` (one past the top), `describeDeleteError` — turns the FK-refusal (23503) on an in-use skill/level/grade into the friendly "records are kept" message the Levels page shows. Hosted on `/levels` (no new route → the §7.178 sidebar page-count pin is untouched) |
| `SwimChapterApp/lib/skillProgress.ts` | Swim-skill grading, pure + jest-tested (shared by the coach grade screen and the parent child view): `summariseSkillProgress` (n-of-m at the top grade, tolerant of stale rows/empty scale) and `cycleGrade` (tap cycle ungraded → lowest → top → ungraded, keyed on rank). "Done" = top rank, computed |
| `SwimChapterApp/app/(coach)/classes/[id]/grade.tsx` | Coach grade screen — file-routed, reached from the roster's *Grade*. Fetches the child's current-level skills + the tenant scale + existing grades; tap-to-cycle upserts `student_skill_progress` (delete on clear), optimistic with Toast-on-error (never `Alert.alert`). Empty states for no-level / no-skills |
| `SwimChapterAdmin/components/PageHeader.tsx` · `ListCount.tsx` · `usePageCount.ts` | The title bar and the count line of every admin page (DESIGN.md, *Title bar*, *List count*). `usePageCount` makes the caller say whether the load **failed**, so a failed read shows no total instead of 0 |
| `SwimChapterAdmin/components/ui/CellDetails.tsx` · `useAnchoredPanel.ts` | What a table cell uses instead of a second line *(2026-12-20)*: `CellInfo`, `FirstOfMany`, `ClippedText`, `NameStack` (when to use which: DESIGN.md, *Tables*). `useAnchoredPanel` places the panel, and `RowMenu` uses it too |
| `SwimChapterAdmin/app/(admin)/settings/setup/` | The setup checklist. Home's card and the page count steps with one rule. `tenants.setup_not_used` holds skipped optional steps and is for display only: a pgTAP test fails if any function but `guard_tenant_columns` reads it |
| `SwimChapterAdmin/app/(admin)/dashboard/` | The to-do dashboard *(2026-12-19)*. `domain/todos.ts` holds every to-do, its area and its order; a read that fails is named in `unchecked`, never dropped. `useFreshness` reloads every 5 minutes and on return to the tab |
| `SwimChapterAdmin/app/(admin)/business/` | Business settings: the name and the join code (moved off the dashboard 2026-12-19; area `profile`) |
| `SwimChapterAdmin/components/useGuardedLoad.ts` | The one reload guard for admin hooks: runs the newest load with the newest inputs and hands it `isStale`. A hand-rolled counter is refused by `swimsync/one-load-guard` |
| `SwimChapterAdmin/lib/apiFetch.ts` | The one way an admin dao calls our API routes: returns `{ ok, status, json }`, and a lost connection or cut-off body is an error, never a throw (`swimsync/no-bare-fetch`) |
| `SwimChapterApp/lib/maps.ts` | `mapsUrl()` — an address to its Google Maps search link |
| `SwimChapterAdmin/components/useDebouncedValue.ts` | Debounce hook — the scoped search runs in the DB, so each keystroke is a round trip; the initial value passes through with no delay so first-load is not held back |
| `SwimChapterAdmin/app/(admin)/platform/domain/moveStudentWarning.ts` | `creditAfterMove` (§6aj: the database recomputes it) — checks the linked parent’s credit at a business for the pre-move advisory, and the part stranded because that parent has no other active child there |
| `docs/plans/archive/TRIAL_ONBOARDING_PLAN.md` | A child before their parent: the plan, its ranked risks inlined as mitigations, and the pre-commit gate. **Read before merging §8.10** |
| `docs/plans/archive/PARENT_CLAIM_PLAN.md` | **The parent-claiming design of record** — the settled decisions (including the two the user reversed mid-planning), seven ranked risks with mitigations inlined beside the step each governs, and the pre-commit gate. Read before changing matching, the claim queue, or `merge_students()` |
| `SwimChapterApp/lib/attendanceRoster.ts` | Who appears on Mark Attendance: enrolled **∪** already-marked-on-this-session. Why a closed trial enrolment doesn't hide the child it marked |
| `docs/plans/archive/ATTENDANCE_WINDOW_PLAN.md` | **The marking-window design of record** — the settled decisions, ranked risks with mitigations inlined beside the step each governs, the pre-commit gate, and **§10: three consequences accepted deliberately**. Read before changing the window, the completeness rule, or `schedule_extra_lesson()` |
| `supabase/migrations/20260727000100_attendance_window_guard.sql` | The window as a rule: two `current_user`-seamed triggers, the four functions that hold it in one place, `off_schedule_reason`, and `schedule_extra_lesson()` |
| `supabase/rollback/20260727_attendance_window_DOWN.sql` | Two DROP TRIGGERs and nothing clever — the guard is pure validation, so dropping them restores the old behaviour whatever the app is doing |
| `SwimChapterApp/lib/attendanceWindow.ts` | The client's copy of the window rule. **An affordance, not the guard** — the database is the rule; this exists so a coach sees English instead of a Postgres error |
| `SwimChapterApp/lib/attendanceSession.ts` | A session id is never a bare string — it is **bound to the date it was resolved for**. Anything else is `stale` and the save re-resolves from `(class_id, date)`. Second layer behind the marking screen's effect deps (§7.64) |
| `SwimChapterApp/lib/attendancePayload.ts` | Builds the attendance upsert body. **Every row carries an identical key set**, because supabase-js derives `columns=` from the union of keys and PostgREST sends `NULL` — not the column default — for a key a row omits (§7.67) |
| `SwimChapterApp/lib/attendanceSummary.ts` | What a coach's list SAYS about a lesson: the five states, the status breakdown, and the wording. **The display layer's answer, deliberately not the billing gate's** — an empty roster is `no-students` here and vacuously *complete* to `attendanceCompleteness.ts`, and that asymmetry is load-bearing for invoicing (§7.68) |
| `SwimChapterApp/features/coach-classes/domain/weekOrder.ts` (moved from `lib/` 2026-09-23) | Groups the coach's classes by weekday with **today first**. The weekday is a **parameter**, never read from a clock inside — the same shape `timeOfDay.ts` forced after §7.7. Also pins `WEEK_ORDER` to the Postgres `day_of_week` enum's declaration order, which is why `.order("day_of_week")` sorts in week order rather than alphabetically. An unrecognised weekday is **kept and sorted last, never dropped** — losing a class silently is worse than showing it oddly |
| `SwimChapterApp/lib/invoiceLabel.ts` | The single answer to "what is this invoice called" for the parent app — the `INV-YYYY-NNNN` reference, falling back to the legacy UUID fragment only for rows that predate the trigger. Shared by the invoice list and the detail so the two cannot drift; before it, both printed a UUID fragment while the QR, the reminder and the bank statement said something else (PRD §7.21) |
| `supabase/migrations/20260809000100_package_references.sql` | `PKG-YYYY-NNNN` on `parent_packages`: counter, `next_package_ref`, the assignment trigger **named to sort after the lifecycle trigger** (see §6), and the pin. The header is the design record — read it before renaming anything on that table |
| `supabase/rollback/20260809_package_references_DOWN.sql` | Purely additive migration, so purely DROPs — but running it **destroys every minted reference**, and re-applying renumbers from 1. Export `reference_number` first if any package payment has been collected |
| `.claude/skills/run-ui-playwright/drivers/verify-paynow-fallback.mjs` | The only coverage anywhere for `app/(coach)/settings`. Drives all three PayNow states, including the **stored-but-unencodable** proxy that decides whether the fallback upload may ever be conditionally hidden (it may not). Restores the seed tenant's PayNow columns in a `finally` |
| `SwimChapterApp/features/family/` | The whole parent app since v1.3.0 (2026-12-24), one feature in place of seven. `useFamily` loads everything once, and every tab, page and popup reads it: a read that fails is an error, never S$0.00 or an empty list. `domain/` is pure, `useSheets` owns which popup is open, and the old addresses (`/billing/paynow`, `/billing/invoice/[id]`) open one |
| `SwimChapterApp/features/progress/`, `SwimChapterAdmin/app/(admin)/progress/`, `…/settings/progress/` | Coach updates (PRD §7.15): the coach's Students tab, the school's review page, and its schedule. No screen reads the update tables: they have no grants, only functions. **Three functions return words: `student_timeline` (coach, school and the only one for parents), `progress_review_queue` and `progress_update_history` (school only).** Check all three when changing who sees what. The database alone decides who is due. `SwimChapterApp/lib/useProgressTimeline.ts` serves coach and parent; after a save call `restart()`, which clears the old timeline first, not `reload()` |
| `SwimChapterApp/features/mark-attendance/` | The coach's Today, Week and marking screen. One marking body (`MarkingBody`) serves Today's cards and `/classes/[id]/attendance`; each runs its own `useAttendanceLoad` and the one `useSaveAttendance`, so there is no second way to save. `useLessonMarking` checks parents' messages again before a save and keeps a mark tapped for one child |
| `SwimChapterAdmin/app/(admin)/settings/missed-lessons/`, `…/lessons/[classId]/[date]/domain/missedLessons.ts`, `SwimChapterApp/features/family/domain/missText.ts` | Missed lesson charges (PRD §7.6): the switch, undoing a charge, and what a parent is told a miss costs. The rules are in the database (§6) |
| `SwimChapterApp/lib/qrPicture.ts` · `components/ui/DateField.tsx` | For phones: the PayNow QR drawn as a PNG without a canvas (the web keeps `toDataURL`), and the birthday field (iPhone wheel, Android calendar, web date box) |
| `SwimChapterApp/lib/pickerDate.ts` | Turns the picker's date into a day by the **phone's own clock, on purpose**. `toSgDate()` there gives a parent in Auckland the day before |
| `SwimChapterApp/components/ui/Screen.tsx` · `Sheet.tsx` | Space around the phone's clock and bottom buttons. Every screen starts with `Screen`: React Native's `SafeAreaView` does nothing on Android, and `lib/fenceRules.drift.test.ts` refuses it elsewhere. On Android, a `Modal` with `statusBarTranslucent` runs under the bottom buttons, so give it their height as `Sheet` does |
| `scripts/phone-tests.sh` · `scripts/lib/read-qr.swift` · `SwimChapterApp/.maestro/` | The phone tests (`docs/TESTING.md`) |
| `SwimChapterApp/lib/timeOfDay.ts` | Time of day in Singapore. Coach-only, **not** in the `lessonDates.ts` twins. Only `nowMinutesInSg()` knows about timezones; everything comparing times takes a plain number, so it **cannot** read a clock and therefore cannot read the wrong one (§7.7) |
| `SwimChapterAdmin/lib/tableSort.ts` | One comparison rule for all 22 admin tables. Blanks last in **both** directions, numeric-aware, weekdays in week order, stable, and ISO dates compared as text so nothing constructs a `Date` (§7.7-proof by construction) |
| `SwimChapterAdmin/lib/csv.ts` | CSV export for the admin tables (Invoices/Credit Notes/Attendance). `toCsv` + `exportCompleteCsv`, which loads every page and refuses a partial file (§7.179). String fields get a formula-injection prefix, numbers pass through. UTF-8 BOM |
| `SwimChapterAdmin/app/(admin)/trials/domain/trialConvert.ts`, `…/attendance/domain/makeupFromAttendance.ts`,  `SwimChapterAdmin/app/(admin)/history/domain/auditDiff.ts` | Wave C pure helpers (each `+.test`; the first two moved beside their sole importer by the tier refactor): the convert-a-trial two-press guard (§7.180); the make-up own-enrolled-class gate + host-choice exclusion; the Change History snapshot-diff + the "unresolved actor → *unknown user*, never *system*" label |
| `SwimChapterAdmin/app/(admin)/history/page.tsx` | **Change History** — reads `audit_log` (grant + RLS pre-existed), one global list filtered by entity type + date range in the DB, diffs the `to_jsonb` snapshots. Deliberately not "Audit log": the trail has holes by design |
| `SwimChapterApp/features/family/domain/lessons.ts` | Parent upcoming-lessons projection: weekday walk over ~4 weeks from active enrolments, `tenant_public_holidays` subtracted. Derived at read time — no pre-generated sessions |
| `SwimChapterAdmin/components/Table.tsx` | Now the shared **sorting primitive**, not just markup — carries `useTableSort` and the column-width mechanism. `<Thead>` owns its own `<tr>`, pinned by a call-site scan |
| `SwimChapterAdmin/lib/studentCounts.ts` | The wording for every "N students" surface. Counts `students.is_active` only, never the family's `parent_tenants.is_active` — §7.61 leaves those deliberately unreconciled. `describeLevelRemoval` is a **destructive-action guard, not a display string** (§7.69) — the Levels removal warning deliberately does NOT use the active-only count: `level_id` is `ON DELETE SET NULL`, so it must speak about every student pointing at the rung, active or not |
| `.claude/skills/run-ui-playwright/drivers/verify-attendance-guard.mjs` | Drives the window across both UIs — the roster-as-it-was-then case, both refusals, the admin's extra lesson, and the save/correct round-trip that §7.57 governs. Carries `pressByText()` for §7.58 |
| `supabase/migrations/20260725000100…000300` | `student_settlements`, `add_unclaimed_student()`, `link_invited_parent()` |
| `supabase/migrations/20261226000860_settlement_lessons.sql` | `private.settlement_lessons`: the lessons each settlement covers, written by a trigger. Keyed by lesson, not by mark, so a mark removed and saved again stays settled |
| `SwimChapterAdmin/app/(admin)/classes/domain/classRoster.ts` | Who is in a class: active enrolments + **upcoming** trials, and the `2+1` count. **Takes `today` as a required parameter and touches no clock** — §7.7 made unreachable rather than discouraged |
| `SwimChapterAdmin/components/Drawer.tsx` | Right-hand slide-over. Deliberately the same prop shape as `Modal.tsx` and no richer |
| `SwimChapterAdmin/components/Table.test.tsx` | **The `<Thead>` call-site contract, enforced.** Scans every `app/(admin)/**/page.tsx` and fails if one wraps its `<Th>`s in a `<Tr>`. Walks the tree at test time, so pages that don't exist yet are covered. §7.54 |
| `SwimChapterAdmin/app/(admin)/wages/page.tsx` | Coach payroll: rates, policy, run, mark paid |
| `SwimChapterAdmin/app/(admin)/platform/` | Platform admin: every business + the student rescue tool. **Feature-tiered 2026-09-18** (§8.110) — `page.tsx` is 237 lines of composition, `dao/platform.{repo,rpc,api}.ts` holds every call (the second three-way dao split, after invoices), `domain/` 8 hooks + 2 pure modules, `ui/` 10 components. The load-bearing prohibitions live in the file headers: `loadOverview`'s asymmetric errors, `postAs`'s absent `try`, the owner-transfer ref guard, `moveNonce`'s two reset paths, the family-row double narrowing |
| `supabase/migrations/` | Schema, RLS, triggers, grants (ordered, source of truth) |
| `…/20260309000500_credit_note_trigger.sql` | Auto-issues a credit note on billable→non-billable edit of an invoiced lesson |
| `…/20260711000100_credit_applications.sql` | Credit-note allocation ledger (fixes partial-application drift) |
| `supabase/functions/generate-invoices/core.ts` | `generateInvoices` + `generateForTenant` composition; re-exports the engine's types (logic in `domain/`, queries in `dao/`, 2026-11-18) |
| `supabase/functions/generate-invoices/index.ts` | Thin HTTP handler (auth + client + call core) |
| `supabase/functions/generate-invoices/speed.test.ts` · `bench/` | Pins on the engine's batched reads, paging and email rate gate (`speed.test.ts`, in `test.sh`). `bench/` is a MANUAL harness, not in CI: it seeds a month, models latency and compares two engines byte for byte — DB rows, and since 2026-11-17 every Resend payload (to, subject, html hash, idempotency key) and per-phase request counts (`docs/plans/archive/BILLING_ENGINE_SPEED.md`, `EDGE_FUNCTIONS_REFACTOR_PLAN.md` P2). A before/after pair must run on one SGT date (§7.395). |
| `supabase/functions/generate-invoices/domain/emailTemplates.ts` + `domain/emailDelivery.ts` | Invoice email builders (pure) + delivery (send, claim/settle, `resendGate`, `emailCreatedInvoices()`, §8c). The `email.ts` facade over them was deleted 2026-11-18 |
| `supabase/functions/public-package/` | The tokenised renewal-offer pay page's data source (core.ts + index.ts), the package mirror of `public-invoice`; `verify_jwt=false`, the 128-bit `public_token` is the access control. Refuses a SUSPENDED business (an offer is prepayment, unlike an invoice) — §8.60 |
| `supabase/functions/credit-note-emails/domain/email.ts` | Credit-note email builders + the PURE deciders (`authorizeCreditNoteEmail`, `isSendableNote`, `canEmailForTenant`, `shouldResetClaim`) + Resend sender. Scalars only — a builder cannot be handed a `students` row, so a live name is unreachable (§7.155) |
| `supabase/functions/credit-note-emails/domain/notes.ts` (+ `dao/`) | The DB-facing pipeline: candidate discovery (tenant-filtered), spent/sibling checks, `fetchTenantSuspended` (a COLUMN read, not the RPC — §7.172), the atomic claim, and the per-note claim→send→release loop. Split out of the handler **so a test can call it** |
| `supabase/functions/credit-note-emails/index.ts` | Thin handler: parse, authorize as the caller, delegate. `verify_jwt` ON; the NOTE path uses `is_tenant_admin`, NOT `can_admin_tenant` (§7.173) |
| `SwimChapterApp/lib/creditNoteEmail.ts` | The coach app's bounded, awaited call after an attendance save, plus `mayHaveIssuedCreditNote` — the guard that skips it unless a lesson left `present`/`trial_paid` |
| `SwimChapterAdmin/app/(admin)/credit-notes/domain/creditNoteEmailState.ts` | The Credit Notes page's Resend gate; mirrors `is_tenant_admin()` term for term |
| `SwimChapterAdmin/components/WhatsAppQueue.tsx` | The shared "open next chat" `wa.me` queue shell; `ReminderQueue` (invoices) and the packages renewal queue are both thin wrappers over it — §8.60 |
| `SwimChapterAdmin/components/ConfirmModal.tsx` | The question before a press that changes money or access: paid invoices, coach pay, deactivating an admin, a new join code. `useJoinCode` reads the code again first, in the browser only, so two admins pressing within the same second can still replace each other's code |
| `SwimChapterAdmin/lib/packageOffers.ts` · `SwimChapterApp/app/package/[token].tsx` | Pure offer deciders (`defaultConfirmStart` RISK 3, `pickOfferProduct` Decision 5) · the parent public offer page — §8.60 |
| `supabase/migrations/20260718000200_coach_close_enrolment.sql` | `close_student_enrolment()` RPC — remove-from-class / set-inactive for the tenant admin **and** the owning coach (§6, §8a) |
| `supabase/migrations/20260718000100_…invoice_run_day` · `…000300_…invoice_block_notice` | `app_settings` seeds: automatic run day (default 7 — dead since 2026-09-24, the row DROPPED by `20260925000100`) + blocked-alert throttle state |
| `SwimChapterAdmin/lib/studentStatus.ts` · `SwimChapterApp/lib/studentStatus.ts` | **Byte-identical twins** — `removeFromClass` / `setStudentInactive` over the RPC. Edit both (§6) |
| `supabase/migrations/20260719001200_active_inactive_rpcs.sql` | `set_students_active()` (sole writer), `set_parent_tenant_active()`, `family_active_children()` (the read behind the prompt), join-code reactivation |
| `supabase/migrations/20260719001300_drop_inactive_assignment_status.sql` | Enum contract, with the `pg_proc` guard that refuses if a function body still casts to the retired value (§7.21) |
| `SwimChapterAdmin/app/(admin)/parents/page.tsx` | Families at this business — there was no Parents page before |
| `supabase/tests/active_inactive.test.sql` | Family consequence both ways, the one-way property, the tenant boundary |
| `docs/plans/archive/TENANT_PROVISIONING_PLAN.md` | **The tenant-provisioning design of record** - the settled decisions, the eight ranked risks with their mitigations inline, and a *What actually happened* header recording which of them fired. Read before changing anything about creating a business |
| `docs/design/PACKAGES_DESIGN.md` | **The prepaid-packages design of record** — the locked decision table + the /plan-review risk mitigations, inline. Read before changing anything package-shaped |
| `supabase/migrations/20260720000100_lesson_packages.sql` | The four package tables, CHECKs, lifecycle trigger (NOT definer — §7.38), RLS, `package_live_balances()` |
| `supabase/migrations/20260720000200_package_correction_restore.sql` | `handle_attendance_update` 7th redefinition: restore-to-package, refund-at-most-once |
| `supabase/tests/lesson_packages.test.sql` · `package_corrections.test.sql` | The package money rules + the correction paths (30 + 12) |
| `supabase/functions/generate-invoices/packages.test.ts` | Engine drawdown incl. the no-package TRIPWIRE and the fault-injection unsealed-month test |
| `supabase/functions/package-emails/` | Purchase emails (request + confirm), caller-authorized, own deploy |
| `SwimChapterAdmin/app/(admin)/packages/page.tsx` | Admin package tables use `dao/productPage.rpc.ts` and `dao/purchasePage.rpc.ts` for server paging. Sales read all pending offers and products independently of the visible pages. |
| `supabase/migrations/20260801000200_student_package_coverage.sql` | `student_package_coverage()` — the per-child payment-method verdict (package/mixed/ad_hoc + family-shared count). Category *matching* over `package_live_balances()`, never a second balance derivation; coverage is category + date ONLY (the engine's affordability rule must not decide a label) |
| `SwimChapterAdmin/lib/packageCoverage.ts` · `SwimChapterApp/lib/packageCoverage.ts` | The chip/badge row-shapers (mirrored, logic stays in SQL): `coverageByStudent` (null-tolerant — an RPC error renders no chip, never a broken page), `isRunningLow`, and admin-only `familyLessonsByParent`/`familyLabel` for the two family-grain surfaces (Parents, Claims) |
| `SwimChapterAdmin/components/PackageChip.tsx` | "Package · N left" / "Ad-hoc" — explicit both ways; renders nothing only with no coverage row (unclaimed child / failed RPC) |
| `supabase/migrations/20260802000100..500_*.sql` | Make-ups (PRD §7.20): `makeup_bookings` (trial_bookings' shape + TWO snapshots — home category for package matching, home class id for the ad-hoc rate, §7.45), `book_makeup()`/`cancel_makeup_booking()`, the coach/parent visibility widening (also closed the latent trial-guest gap), `package_live_balances()` reading the snapshot, and `merge_students` taught the fifth cascading table — its unknown-cascade tripwire caught it on the suite's first run |
| `SwimChapterAdmin/app/(admin)/makeups/` · `lib/makeupSearch.ts` | **Feature-tiered 2026-09-18 (Admin L-D)** — `domain/useMakeups` holds every hook incl. the sort (§7.249), `domain/makeupRows` the pure host/date/expiry logic. Admin: book/cancel make-ups — child found via ONE search box matching name OR class title (pure filter in the lib, unit-tested), past-and-unmarked list, package-expiry advisory |
| `supabase/migrations/20260802000600_payment_collection_schema.sql` · `…000700_invoice_paid_rpcs.sql` | Payment collection (PRD §7.21): per-tenant `INV-YYYY-NNNN` references (year from the invoice's OWN `billing_month`, §7.7) + 128-bit `public_token`, assigned by a BEFORE INSERT trigger so the engine is untouched (§7.78 — the DEFINER hop is load-bearing); the pin trigger; `claim_invoice_paid()` / `confirm_invoice_paid()` (gate = the `invoices_update` policy, verbatim) |
| `SwimChapterAdmin/app/(admin)/settings/invoices/` (`payNow*`, `PayNow*`, `TestQr`) | The box for each PayNow number: save, scan the test QR, confirm or discard (§6am) |
| `SwimChapterApp/components/PayByHand.tsx` | The PayNow number in words on the public invoice and package pages when no QR can be made |
| `SwimChapterApp/lib/paynow.ts` | EMVCo PayNow payload builder (TLV + CRC-16/CCITT-FALSE) — pure, **throws on dubious input** (a wrong-but-valid QR pays the wrong amount silently), test-pinned to an INDEPENDENT generator's vector |
| `supabase/functions/public-invoice/` | The tokenized invoice page's data source — deliberately an edge function, NOT an anon RPC (see §6); serializer allowlist, uniform 404, in-memory rate limit; also the sessionless "I've paid" claim |
| `SwimChapterApp/app/invoice/[token].tsx` | The public invoice page (chrome-less, a public page in `lib/publicRoutes.ts`): computed QR, Save-QR-image + scan-from-gallery instruction, claim button |
| `SwimChapterAdmin/lib/waMessage.ts` · `app/(admin)/invoices/ReminderQueue.tsx` | The wa.me reminder message/link builders (on `normalizeSgPhone`; unusable number → null → visible "no number") and the click-through queue ("chat opened" wording is a rule, not copy taste) |
| `supabase/functions/generate-invoices/makeups.test.ts` | Engine: the zero-bookings TRIPWIRE, gate both directions, home-rate + snapshot pins, the live-balances re-tag pin |
| `supabase/functions/generate-invoices/domain/decisions.ts` | Checks each attendance mark against its lesson charge decision before invoicing in either billing mode. See PRD §7.7 for generation and closure checks. |
| `supabase/functions/generate-invoices/rates.ts` | `rateOn()` — the terms in force on a lesson's date. Pure + unit-tested, like `dates.ts`. Dates compared as **YYYY-MM-DD strings**, never parsed to `Date` (keeps the timezone traps of §7.7/§7.12 out). A missing rate **throws** (§6) |
| `supabase/migrations/20260719000700_class_rates.sql` | Effective-dated price + paid coach, `class_rate_on()`, floor-dated backfill + seed trigger, display sync, RLS |
| `supabase/migrations/20260719001000_set_class_terms.sql` | The only sanctioned class edit: both tables in one transaction, correct-vs-change, settled-money guards |
| `supabase/tests/class_terms.test.sql` | correct-vs-change, rename-records-nothing, future-dating, cross-tenant coach, sealed-month refusal |
| `supabase/functions/generate-invoices/dates.ts` | Timezone seam: `APP_TIMEZONE` + `previousBillingMonth()` (SGT-correct default month, §8a) + `dayOfMonthInTimeZone`/`clampRunDay` for the run day (§8a) |
| `supabase/functions/generate-invoices/core.test.ts` · `email.test.ts` · `dates.test.ts` · `test.sh` | Deno integration + email + billing-month tests + runner |
| `supabase/tests/*.test.sql` | pgTAP DB tests (trigger, RLS, constraints) |
| `supabase/cloud/cron_schedule.sql` | Cloud-only daily cron wiring |
| `supabase/seed.sql` | Local seed (superadmin, coach, one class) |
| `SwimChapterApp/app/` | Expo Router screens: `(auth)/ (parent)/ (coach)/`, each tab folder has a nested `_layout.tsx` |
| `…/(auth)/forgot-password.tsx` · `reset-password.tsx` | Password-reset flow (request link + set new password) |
| `SwimChapterApp/app/_layout.tsx` | Root: session restore + `PASSWORD_RECOVERY` routing + native recovery deep-link handler; which paths skip the /login bounce is `lib/publicRoutes.ts` |
| `SwimChapterApp/lib/authErrors.ts` | Maps raw Supabase auth errors to friendly copy |
| `SwimChapterApp/lib/attendanceBulk.ts` · `.test.ts` | The rule behind the coach's All present, All absent and Rained out (`applyBulkStatus`, §8e) |
| `SwimChapterApp/lib/lessonDates.ts` · `SwimChapterAdmin/lib/lessonDates.ts` | **Byte-identical twins** — SG-safe date strings + expected lesson dates. Edit both (§6) |
| `SwimChapterAdmin/lib/classCoverage.ts` | Expected-vs-marked coverage maths for the admin pre-generation check |
| `SwimChapterAdmin/app/(admin)/` | Admin pages; `app/api/` server routes |
| `.claude/skills/run-ui-playwright/` | Skill to launch + drive both UIs (Playwright/Chrome) |
| `01_SESSION_WORKFLOW.md` | **Which skill to run when** — the user-facing one-page loop. Start here for workflow questions |
| `.claude/skills/update-docs/` | Skill: reconcile PRD/BACKLOG/HANDOVER by their own rules (**was `/session-close`** until 2026-07-26) |
| `.claude/skills/session-close/` | Skill: shut the session down — fixtures torn down, ports released, local-only commits recorded, worktree settled |
| `AVAIL_SKILLS.md` | Reference for all available skills |
| `LOCAL_DEV_GUIDE.md` | Run/test commands, seed logins, service URLs |
| `INVOICE_RUNBOOK.md` | Monthly manual invoice-generation procedure (superadmin) |
| `README.md` | Public front page: what SwimChapter is, the stack, how to run it |
| `docs/README.md` | **The rule for which document to write in** |
| `PRD.md` | Product spec — **what exists** (*(implemented)* sections = build decisions) |
| `BACKLOG.md` | **What doesn't exist yet** — every item carries a `Why` |

Memory files (Claude project memory dir) also capture project state + backend
| `brand/` | **The mark's source of truth** (`mark.svg`) + recolours, app-icon tile, adaptive foreground. `README.md` there has the regeneration table and where the mark must NOT go |
| `SwimChapterApp/components/Logo.tsx` | The mark in the app: white-knockout **PNG** + `tintColor`. Deliberately not SVG — no `react-native-svg` (§6) |
| `SwimChapterAdmin/components/Logo.tsx` | The mark in the admin: **inline SVG**, `currentColor`. Hand-kept copy of `brand/mark.svg` — edit both |
| `SwimChapterApp/components/GeistFonts.tsx` + `lib/geistCss.ts` | Geist on web: one family, a face per weight, applied via `html [dir]` (§7.368). Rendered BESIDE the root `<Stack/>`, never around it (§7.366) |
| `SwimChapterApp/components/TabBar.tsx` | The coach + parent tab bar options (DESIGN.md). The label stays a bare `<Text>` inside the tab's pressable — `pressByText` presses its parent |
| `supabase/migrations/20260719001400…002200` | This session: student identity + derived age, the tenant pin, document name snapshots, `tenant_levels`, the `swimming_ability` drop (CONTRACT), parent address, level skills |
| `SwimChapterApp/lib/lessonDates.ts` | Also holds **`ageFromDob()`** — age is derived, never stored. **Twin file**: edit `SwimChapterAdmin/lib/lessonDates.ts` too |
| `SwimChapterApp/app/(parent)/home/edit-child.tsx` | Parent edits their child (name/DOB/gender/notes). The first thing in the app that mutates `students` — see §6 on the tenant pin |
| `SwimChapterApp/app/(parent)/profile/contact.tsx` | Parent's address + postal code, editable after signup (the backfill path for parents who predate the fields) |
| `SwimChapterAdmin/app/(admin)/levels/` | **Feature-tiered 2026-09-18 (Admin L-D)**; the tenant is resolved inside each insert in `domain/useLevels`. The business's level ladder **and** each rung's skill list (expand a row). Order is set here and preserved everywhere |
| `supabase/tests/student_identity · student_tenant_pin · document_name_snapshot · tenant_levels · level_skills · parent_address` | This session's pgTAP (+50). Each was confirmed to FAIL without its fix |
| `.claude/skills/run-ui-playwright/drivers/verify-{student-identity,edit-child,levels,level-skills,parent-address}.mjs` | Fifth session's UI drivers (49 checks). They caught three defects that typechecked clean and passed pgTAP |
| `.claude/skills/run-ui-playwright/drivers/verify-invoice-controls.mjs` | Sixth session (21 checks): MEASURES the toggle's track/knob rects from the DOM and asserts the billing-month default + cap. Its **14/21 baseline on unfixed code** is what located the knob bug (§7.34) |
| `SwimChapterAdmin/components/settings/` · `lib/tenantSettings.repo.ts` · `lib/settingsDrafts.ts` | Settings *(2026-12-22)*. A page gives `useSettingsForm` a `SettingsSpec`: its fields, which of them save together, its checks and its load and save. The save only matches a row that still holds the values the admin saw, so nothing is overwritten unseen. Drafts are kept per person and school in the browser tab. |
| `SwimChapterAdmin/components/NavContext.ts` · `NavCountsProvider.tsx` · `SectionTabs.tsx` | The sections a role can see and the four counts, read once for the menu, the tabs and the Settings list *(2026-12-22)*. `NavContext` holds no database import, so a page header can be tested alone. |
| `SwimChapterAdmin/lib/adminNav.ts` (+ test) | **Which pages** an admin sees, keyed on `tenant_id` (§7.19). Panel **entry** is a separate, role-based question since co-admins — the two-question split is §7.91 and the file's own header. Sidebar, the layout gate and the post-login landing all derive from it, so they cannot disagree. Unknown routes fail closed |
| `supabase/migrations/20261222000500_payment_tags.sql` · `SwimChapterAdmin/app/(admin)/overview/` · `SwimChapterAdmin/lib/paymentTag*.ts` | Billing → Overview and the payment tag. The tag is a LABEL: nothing that draws or bills may read it (`payment_tags.test.sql` refuses). It has its own table because a parent can update their child's `students` row. No row means Monthly |
| `SwimChapterAdmin/components/RequiresTenant.tsx` | The audience gate, applied once in the `(admin)` layout: role gate (coach/parent → "use the SwimChapter app", **only on a resolved profile** — §7.91), suspension screen for deactivated admins, then tenant-vs-platform scope. **Early-returns** so a refused page's children never mount — an overlay would leave the queries running (§7.10) |
| `SwimChapterAdmin/app/(admin)/admins/page.tsx` + `app/api/{invite,resend-admin-invite,deactivate,reactivate,delete,list}-admin*` | Co-admin management (§8.31): roster visible to every admin, levers owner-only. Routes call the RPCs **as the caller** (service-role would blow past `is_tenant_owner()`); delete order is ban → RPC → deleteUser |
| `SwimChapterAdmin/lib/adminCaller.ts` | Who is calling a server route: asks the database as the caller, two-step code included (§6an). `adminManagementGate.ts` and `platformGate.ts` build on it |
| `SwimChapterAdmin/lib/twoStep.auth.ts` · `app/two-step/` · `components/twoStep/` | Reading the database's two-step answer, entering a code, and adding or removing an authenticator |
| `SwimChapterAdmin/lib/adminManagementGate.ts` | The shared route gate (caller's tenant from their OWN profile, owner check against `tenants.owner_profile_id`) — five routes, one boundary | **Since roles:** `requireArea(req, area, level)` (asks `has_admin_area` as the caller) and `refuseOwnerTarget()` before any auth side effect (§7.293).
| `SwimChapterAdmin/lib/permissions.ts` (+ test) · `components/PermissionsProvider.tsx` | The role model the panel reads: 8 areas, `can()`, `gridProblem()` (mirrors `set_role_grid`), `isWithin()`; the provider loads `my_admin_permissions` once (§6ab) |
| `SwimChapterAdmin/app/(admin)/roles/` | The Roles page — roles, holders, the 8×3 grid; owner-only writes (D9) |
| `SwimChapterAdmin/lib/enrolmentStart.ts` (+ rpc, test) · `components/StartsOnField.tsx` | *Starts on*: bounds → today-only fallback, sealed / unbilled / this-month warnings, the second press, dropped dates (§6ad) |
| `supabase/migrations/20261006000100…_a.sql` · `…000200…_b.sql` · `supabase/tests/package_draw_at_marking.test.sql` (`_b` deleted with its backfill, `20261013000100`) · `generate-invoices/wave6.test.ts` | Wave 6 (§6ae): the matcher, draw/return triggers, PK001 guard, PK002 backstop, the four RPCs; B = switch on + backfill |
| `supabase/migrations/20261010000100_single_child_packages.sql` (+ `supabase/rollback/…_DOWN.sql`) · `supabase/tests/single_child_packages.test.sql` · admin `packages/domain/{singleChild,useChangeChild}.ts` · `ui/ChangeChildModal.tsx` · app `features/billing/domain/billingFormat.ts` (`childrenForProduct`, `requestStudentFor`) · `drivers/verify-single-child-packages.mjs` | Single-child packages (§6ae addendum): `student_id` + `draw_rank`, the kind/child pins, D11, Change child, the picker |
| `supabase/migrations/20261006000300_app_clock.sql` · `…000400_clock_decide_ops` · `…000500_clock_stamp_feeds` · `supabase/tests/app_clock{,_edges}.test.sql` · `supabase/tests/http/app_clock_locks.sh` · `scripts/check-{pgtap,migration}-clock.sh` · `scripts/check-functions-sg-date.sh` · `scripts/lib/pgtap-pin.sh` | Wave 7 (§6af): the injectable clock, its two locks, the frozen census; G1–G3 + the shared pin predicate |
| `supabase/migrations/20261009000200_api_clock_pin.sql` · `generate-invoices/clock.ts` · `drivers/lib.mjs` (`nowSg`/`todaySg`/`sql`/wrapped `launch()`) · `drivers/check-driver-clock.sh` · `scripts/clock-unpin.sh` · `drivers/_TEMPLATE.mjs` · `drivers/_TEMPLATE-fixture.sql` | Pin the clock for UI drivers (§6af addendum): the local-only API pin, the engine's DB clock, `run-all-drivers.sh --now`, the driver clock guard and the template a new driver copies |
| `tools/eslint/` (own `package.json`; `plugin.mjs` = `swimsync/no-comments`) · `SwimChapterAdmin/eslint.config.mjs` · `scripts/comment-markers.txt` · `scripts/lib/{comments,no-comments,sql-strip,marker-census,tailwind-comments,comment-ratchet}.mjs` · `.githooks/pre-commit` · `scripts/check-{no-comments,comment-ratchet,labelled-commits,billing-freeze}.sh` | Comment purge tooling (`docs/plans/COMMENT_PURGE_PLAN.md`): the one comment lexer, the marker registry, the deletion rule, the proofs and the ratchet. App lint runs from `tools/eslint` — installing into SwimChapterApp bumps prod deps; a repo-root `package.json` would be read by Deno |
| `tools/eslint/{lint.config.mjs,promises.mjs,deno-shim.d.ts,tsconfig.*.json}` · `scripts/check-lint.sh` · `scripts/lib/lint.mjs` · `scripts/lint-baseline.tsv` | The bug-catching lint (`docs/TESTING.md` §5). Never a `recommended` set, and never `react-hooks/exhaustive-deps`: the fetch-once effects are deliberate. `next build` linting stays off (`ignoreDuringBuilds`), because an error there fails the Vercel build after the push |
| `SwimChapterApp|Admin/lib/database.types.ts` (generated) · `lib/database.overrides.ts` · `scripts/gen-db-types.sh` · `scripts/check-{db-types,db-any,db-overrides,runtime-identical}.sh` · `scripts/lib/{db-types.sh,runtime-identical.mjs,trigger-fill.sql}` · `SwimChapterAdmin/lib/noTenant.ts` | Wave 8 (§6ag): generated types, the widen-only overrides, G5/G6/runtime-identity; the shared no-business message |
| `SwimChapterAdmin/lib/staffInvitation.ts` | `mintStaffInvitation()` — every staff-creating route calls it before `generateLink`/`createUser` (§6aa) |
| `SwimChapterAdmin/app/api/resend-invoice-email/route.ts` | Per-invoice email resend (lane 2): `billing:edit` as the caller, then a CRON_SECRET proxy to `generate-invoices`' `{resend_invoice_email}` branch |
| `supabase/tests/http/signup_trust.sh` | The GoTrue-path sign-up trust test, in CI (§7.295) |
| `SwimChapterAdmin/lib/coAdminInviteEmail.ts` (+ test) | Co-admin invite copy: "help manage", **no join-code custody paragraph** — that language belongs to the owner invite (`inviteEmail.ts`) |
| `supabase/migrations/2026071900{2300,2400}` | `platform_tenant_overview()` + `platform_stranded_parents()`, then the derived-shape correction. SECURITY DEFINER, gated internally, REVOKEd from PUBLIC (§7.35) |
| `.claude/skills/run-ui-playwright/drivers/verify-platform-admin-scope.mjs` | 32 checks: every refusal asserts the **absence of rows**, the tenant-admin half asserts each listed page renders its **content** — "no refusal" would also pass on a blank page — and the sidebar count is pinned (16 since Admins, 2026-08-06) |
| `supabase/functions/generate-invoices/test/helpers.ts` → `monthEnded()` | The suite's clock seam. Supplies billing month + a clock at which it is billable + an early-enough enrolment as ONE fact, and **throws on a scenario expecting zero lessons** (§7.33) |

gotchas: `swimsync-project`, `swimsync-backend-gotchas`.

---

---

## 12. Removed / hidden UI stubs (READ before "re-adding" a button)

During the web deployment we found several buttons that were **placeholder stubs**
— rendered in the UI but with empty `onPress={() => {}}` handlers, so they did
nothing on **any** platform (not just web). These were **removed** so the shipped
app has no dead controls. If a future session is asked to "add X back," check here
first — it was intentionally removed as unbuilt, not lost.

| Screen (file) | Removed button | Why | To restore |
|---------------|----------------|-----|-----------|
| Coach Settings `app/(coach)/settings/index.tsx` | **Notification Preferences** | Push notifications are **out of MVP scope** (PRD §3.2). Was an empty stub. | Build a notifications feature first, then re-add a real `MenuItem`. |
| Parent Profile `app/(parent)/profile/index.tsx` | **Notification Preferences** | Same as above. | Same as above. |
| Parent Profile `app/(parent)/profile/index.tsx` | **Help & Support** | Empty stub; no support content/flow exists yet. | Add a real target (support email/link/FAQ screen), then re-add the `MenuItem`. |

**Implemented (not removed):** the **Change Password** buttons on both those screens
were also empty stubs — they are now **wired to a real screen**
(`features/change-password/ui/ChangePasswordScreen.tsx` — moved from `components/` 2026-09-23 —, routes `…/settings/change-password.tsx` and
`…/profile/change-password.tsx`). Kept & working: parent **Add Child Profile**.

### 6y. Billing months: the reason a month is open is a SNAPSHOT of the last run, never recomputed (2026-09-22)

`billing_runs` stores what each generation ATTEMPT reported; `lib/billingMonths.ts` derives each month's state
from it plus `billing_periods` and the invoice months. **Do not "improve" this into a live recompute of why a month
is open** — that would be a second copy of the engine's billing rules in SQL or TypeScript, and the two would
drift (the §7.18 shape). The card labels the reason "as of last run" instead. The one live read it does make is
RISK 6's: before the Unclaimed modal opens from a stored run, children claimed or settled since are filtered out,
because a stale list there can record the same money twice. **Only attempts are logged** (§7.257), the log write is
best-effort and happens BEFORE any email (so a timed-out request still leaves the truth), and the module is shared
by the Invoices card and the Dashboard alert so the two cannot disagree. Plan: `docs/plans/archive/BILLING_MONTHS_PLAN.md`.

### 6z. A SUBSTITUTE IS PER-LESSON; A SHADOW IS PER-CLASS — and they take OPPOSITE date sources

*(2026-08-12, `20260812000200`. Wave 3 shipped both on the lesson on 2026-08-11; the shadow
half was wrong and was moved a day later, cheap only because production held zero roster rows.)*

The two look like one feature and are not:

| | Substitute | Shadow |
|---|---|---|
| Scope | ONE lesson | the WHOLE class, dated, until ended |
| Table | `session_coaches` (≤1 row per lesson) | `class_shadow_coaches` |
| Managed on | Lesson Coaches | Classes → the class drawer |
| Sees | only the lesson they were named on | the class's whole recurrence |
| Marks | yes — `attendance_write` narrows to them | never |

**The date sources are the trap.** A substitute's dates come from their per-lesson rows; a
shadow holds none at all, so their dates come from the class's recurrence — the same arm an
*owner* takes. Point the shadow at the substitute's arm and they see an empty week, which is
indistinguishable from a quiet one. The coach app names this `showsWholeSchedule` rather than
writing `owned || shadowed` inline, because the adjacent line — whether a lesson enters the
covered-out probe — asks a *different* question and must stay `owned &&` (§7.138).

**THREE AXES NOW, and merging any two re-creates a bug this repo has already paid for:**

- **ACCESS** — the roster + `classes.coach_id` + *"am I a shadow TODAY?"*
- **MONEY** — `class_rate_on().paid_coach_id` + *"was I a shadow ON THAT LESSON'S DATE?"*
- **MARKING** — the roster main, else the class's coach. A shadow never marks.

The two shadow date questions are deliberately two functions (`coach_is_active_class_shadow`
vs `coach_shadowed_class_on`). Collapse them and either an ex-shadow keeps seeing the class,
or a current one loses their pay history. `20260719000800` exists because ACCESS and MONEY
were once the same query and a handover re-priced a class's entire unpaid history.

**Pay attribution is ONE ordered function.** `coach_attribution_kind()` returns
`substitute | terms | shadow | NULL`, and both the pay predicate and the rate choice read it.
A coach can satisfy two arms at once — they shadow the class and cover one of its lessons —
and a boolean predicate cannot say which matched, so the rate would be chosen by a second copy
of the rule. That is §7.129's shape inside §7.129's own function; it cost a real double
payment. **Substitute beats shadow**, and the client mirrors the same order.

---

### 6aa. Staff accounts exist only by server-minted INVITATION — metadata is never the trust (2026-09-27)

`handle_new_user` grants `coach` / `tenant_admin` to an auth-API user ONLY against an unconsumed, unexpired
`staff_invitations` row for the same email whose random nonce the user's metadata presents; role, business,
is_coach and admin role come from the ROW. `platform_admin` is never granted through the auth API. Direct SQL
sessions (`postgres`/`supabase_admin`) stay trusted — fail-closed for anything else. **Do not "simplify" this back
to reading `role` from `raw_user_meta_data`**: a public `signUp()` sets that field (§7.289). Every staff-creating
route calls `lib/staffInvitation.ts` first. Migration `20260927000200`.

### 6ab. Co-admin authority is ONE gate — `has_admin_area(tenant, area, level)` — over 8 areas (2026-09-27)

Every admin arm of every policy and RPC asks `has_admin_area()` (migrations `20260927000300`–`000600`): false unless
`is_tenant_admin` (so suspension and deactivation stay one choke point, and a platform admin never passes it);
true for the owner (D1); else the co-admin's role grid. **The area is visible at the call site** — no per-area
helper functions. Non-admin arms (coach, parent, `current_tenant_id()` reference reads) are untouched. The UI reads
`my_admin_permissions()` once (`components/PermissionsProvider.tsx`) and never re-derives the rule; routes ask
`has_admin_area` / `can_assign_role` / `can_restore_admin` with the caller's JWT. Areas are money XOR operations
(the four ops areas merged into `operations` because they read each other's tables); a role with any access
holds operations ≥ view. **Standing prohibitions:** no column-level grant or view to work around a policy
(§7.292), except `classes`, where every column but `price_per_lesson` is granted
(`class_price_access.test.sql`); nobody but the owner acts on the owner (§7.288/§7.293); a co-admin gives only a role within their own.
Plan + enforcement map: `docs/plans/archive/ROLES_PERMISSIONS_PLAN.md`, `ROLES_ENFORCEMENT_MAP.md`.

### 6ac. Package money on Accounting is CASH-basis; refunds are written only by RPC (2026-09-27)

`accounting_summary` counts a package once, in the SGT month of `confirmed_at`, at `amount_payable` — a deliberate
exception to the invoices' accrual basis (the user's decision; **do not "fix" it to per-lesson recognition**).
Package-funded invoice lines stay subtracted (`revenue_package_applied`), so nothing counts twice. Because
`confirmed_at` now decides a month, the lifecycle trigger pins it to `now()` for `authenticated`. Refunds
(`package_refunds`) are the mirror: they come off Revenue in the month of `refunded_on`, and `authenticated` holds
SELECT only — `record_package_refund` / `reverse_package_refund` hold every rule (cap = what was paid, SGT dates, no
closed month, one live refund). **Standing prohibitions:** no override for a closed month or a back-dated refund,
and no revenue arithmetic outside the single `v_revenue` assignment (§7.298). A test purchase that was confirmed by
mistake is corrected by clearing `confirmed_at` with an audit row (DEPLOYMENT #59), not by a fake refund.
Plan: `docs/plans/archive/PACKAGE_REVENUE_REFUNDS_PLAN.md`.

### 6ad. Enrolling is ONE audited RPC with an explicit mode; who-taught is read without the price (2026-10-05)

**Enrolment writes.** Every add-to-class path (Students *Add class* / *Add student*, Unassigned *Assign*, Trials
*Convert*) and the roster's *Change start date* go through `set_enrolment_start(student, class, starts_on, mode)` —
or `add_unclaimed_student(…, p_starts_on)` for a brand-new child — never a client `insert` into
`student_class_enrolments`. The mode is **explicit** (`add` | `change`): `add` on an existing enrolment is refused,
never turned into an edit. A past start is stored at **12:00 SGT** so the UTC and SGT dates agree; "today" keeps
`NOW()`. **Prohibitions:** no coach arm (§7.202); no "move the start" shortcut on any billing or unmarked-lessons
surface — a lesson that didn't run is marked *cancelled*; a later start is refused past a mark. Audit rows use
`entity_type 'Student'` (§7.297).

**Who taught.** Surfaces that name a lesson's teaching coach read `class_coach_terms()` — `class_rates`' three
non-money columns for `operations:view` — never `class_rates` itself, which stays behind `pricing:view` (§7.318;
`lib/whoTaught.drift.test.ts` enforces it). **Do not loosen `class_rates_admin_select` to fix a coachless screen.**
Plan: `docs/plans/archive/WAVE4_START_DATE_FRONT_DESK_PLAN.md`.

### 6ae. Packages draw at MARKING — one matcher, one switch, fail-open guard, fail-closed engine (2026-10-06)

A student has at most one linked parent account. The unique index `parent_students_one_parent_per_child` on `parent_students(student_id)` prevents two simultaneous links from giving the same uncovered lesson two payers. Unclaimed children have no link. Siblings can share an account. Keep the parent/student pair constraint for idempotent invitations and preserve the array response used by existing clients.

**The rule lives once, in SQL.** `package_candidates_for(session, student)` is the only package-matching code
(family = the linked parent; tenant from the class; make-up category snapshot; window; FIFO by expiry; and the
eligibility — not invoiced, not already drawn, not settled). The attendance trigger (`trg_attendance_package_draw`
→ `package_draw_for` / `package_return_for`), the D6 guard, and the backlog preview and draw all call it. **The
engine never matches packages** — it drops drawn lessons and bills the rest at class price; `package_live_balances()`
returns the stored balance (live = stored). **Do not re-add a matcher in TypeScript or in a reader.**

**No switch, since 2026-10-13.** `tenants.package_draw_at_marking` and the engine's pay-at-the-run matcher it chose
were removed together (engine v36, `20261013000100`, BACKLOG Wave 9 item 9; DEPLOYMENT #88) — drawing at marking is
the only mode. **Never re-introduce a mode switch** (`DISABLE TRIGGER`, an `app_settings` key, an env var): two
paths that can disagree is a double-billing window (§7.325). Old invoices' invoice-time ledger rows stay, and the
correction trigger still reverses them.

**Funded at most once, both directions in the DB:** the draw refuses an invoiced lesson; `trg_invoice_item_not_drawn`
refuses an invoice line for a drawn lesson (PK002). The ledger (`package_applications`) has two shapes — legacy
(`invoice_item_id`) and marking-time (`lesson_session_id`, `student_id`, `lesson_date`) — a CHECK allows exactly one.

**Failure polarity is deliberate and opposite.** The D6 guard (`guard_package_draw_order`, PK001) **fails OPEN**: a
wrongful refusal blocks a whole class's save with no override (§7.324). The engine **fails CLOSED**
(`package_mode_unreadable`: no invoice, no seal): billing a lesson a package paid is the worse error. Both count
"expected" through `class_unmarked_lesson_pairs`, the core of `class_unmarked_lesson_dates` — do not write a third
copy — Billing months' per-month unmarked count (`package_month_funding.unmarked_lessons`) is the same pairs function, server-side, never a client derivation. Plan + deploy record: `docs/plans/archive/WAVE6_PACKAGE_DRAW_AT_MARKING_PLAN.md`. The admin's
**tenant-wide** unmarked count likewise has one reader, `SwimChapterAdmin/lib/unmarkedLessonCount.ts`
(`tenant_unmarked_lesson_count`): the Sidebar badge and the Lessons week tab both use it (UI restyle 5.7 — the tab
had counted only the visible week: badge 20, tab 2) — never count unmarked lessons in a component.

**Addendum — single-child packages (2026-10-11, `20261010000100`, plan `docs/plans/archive/SINGLE_CHILD_PACKAGES_PLAN.md`).**
`parent_packages.student_id` (NULL = shared) ties a package to one child; the matcher filters on it and returns
**`draw_rank`** (own first, then FIFO) — **every caller that picks orders by `draw_rank` and nothing else**, pinned
by a catalogue census in `single_child_packages.test.sql` (§7.361). The draw's LOCK order stays FIFO on purpose: it is
the deadlock-avoidance order, not the draw order. **The kind is a sold term**: shared↔one-child is refused for every
role, the child for every client; only `reassign_package_child` (unused only) and `merge_students` move it. **One kind
per family** (D11) is enforced at INSERT by `assert_package_kind_free` under a per-family advisory lock — do not move
it to the UI. (Its D9 guards — refusing one-child packages where the flag was off — left with the legacy matcher,
`20261013000100`.)

### 6af. The database has ONE injectable clock — `app_now()` / `app_today()`; prod can never move it (2026-10-06)

**A date DECISION in SQL reads `app_now()` / `app_today()`** (or the helpers re-bodied onto them: `today_sg()`,
`session_window_start()`, `markable_floor()`, `markable_window_start()`). A pgTAP file pins it per transaction with
`SELECT set_config('swimsync.now', '<ts with offset>', true)`; no test has a second, real clock (§7.302–§7.305).
A STAMP that a decision later reads back (`unenrolled_at`, `enrolled_at` + its DEFAULT, `deactivated_at`,
`confirmed_at`, `requested_at` DEFAULT, the CN year, referral `expires_at`) comes from `app_now()` too. A pure audit
stamp stays `now()`; a **security / delivery window stays `now()` and must never move** — staff-invitation expiry
(`handle_new_user`) and the email-claim lease (`email_delivery_state`, `claim_*_email`).

**Prod can never move it — two locks (D3).** Lock 1: `private.clock_override_enabled` (schema not exposed, no API
grant) holds a row only where `seed.sql` ran — local and CI. A pin without the row RAISEs; **never insert that row on
prod.** Lock 2: `session_user = 'authenticator'` (PostgREST, edge functions) ignores any pin **unless the local-only
row `private.clock_api_pin_enabled` exists** (2026-10-09, `20261009000200`). A pin must carry a UTC offset (§7.337).
Nothing but `app_now()` may mention `swimsync.now` or call `set_config`.

**Addendum (2026-10-09) — the API and the engine can follow a pin, locally only** (`PIN_DRIVER_CLOCK_PLAN.md`). The
engine no longer reads the edge runtime's clock: `generate-invoices` passes `app_now()` (RPC, `clock.ts`) as
`opts.now`, so on prod it is `now()` and under a local pin it is the pin. It fails closed off a local stack if the DB
and wall clocks disagree by over 120 s. A UI run is pinned by **`run-all-drivers.sh --now`** alone: it sets
`swimsync.now` at DATABASE level **as `supabase_admin`** (`postgres` cannot, §7.355), inserts the API row, and
restarts rest + kong for a fresh pool (§7.356); its trap deletes the row first, then RESETs. The fixture roundtrip
pins with **`PGOPTIONS`** (session-only, sibling-safe), never `ALTER DATABASE`. Prod stays real three times over: no
pin is ever set there (line 1 returns first), no migration or seed inserts the API row, and lock 1 still RAISEs —
checked after the API line. **Never** insert `clock_api_pin_enabled` from a migration, seed or anything that can reach
`--linked`; pgTAP is red on a row or a database/role-level pin left behind (`scripts/clock-unpin.sh` clears both).
Under `--now` the browser is not always AT the pin: the three `own-literal` drivers fix their own literal instant, and
five drivers set a moment DERIVED from the pinned DB with `installDerivedClock` (e.g. today 12:00 SGT) — so a pinned
run equals the real-clock run on that day. Every driver declares one of the two markers; `check-driver-clock.sh`
fails CI on a driver with neither. `tenants.created_at` is a real stamp that `markable_floor` reads; `LEAST(…)` keeps
the floor right under a past pin today — a future rule that reads `created_at` directly would not be.

**Kept true by checks, not memory:** G2 refuses a raw clock in a new migration (`-- clock: stamp` / `-- clock-real:`
to opt a line out); the **frozen clock census** in `app_clock.test.sql` is red on any change to which public function
reads a raw clock, by any route; ACL parity there keeps every caller of an invoker clock-reader — function, trigger
or column default — able to execute `app_now()` (§7.342). **Do not** drop `app_now`/`app_today`/the flag table in any
DOWN (§7.335), re-body a REAL-TIME function onto the pin, or add a second clock GUC. Plan:
`docs/plans/archive/WAVE7_DB_CLOCK_PLAN.md` (Appendix A = the classification of all 71 clock readers).

### 6ag. Both apps are typed from the GENERATED schema; four CI guards keep it true (Wave 8, 2026-10-06)

Both clients are `createClient<Database>`, where `Database` comes from **`lib/database.overrides.ts`** — the
generated `lib/database.types.ts` (byte-identical in both apps, `scripts/gen-db-types.sh`, CLI pinned 3.6.0 in
both workflows since 2026-12-11) with WIDENINGS applied. A dao exports its row types derived from its own select
(`DataOf<typeof fetchX>[number]`), so a renamed column or a wrong nesting level is a compile error (§7.76, §7.28).

- **The overrides file is the only place types are narrowed or widened, and it WIDENS ONLY** (RISK 4): roles widen to
  the `user_role` enum; `NULLABLE_RPC_ARGS` (RPC params the SQL accepts as NULL, each citing its
  `pg_get_functiondef` line) and `TRIGGER_FILLED_COLUMNS` (NOT NULL columns a BEFORE INSERT trigger fills; the
  `lesson_sessions` time pair is all-or-none) are proven against `pg_proc`/`pg_trigger` by
  `scripts/check-db-overrides.sh`. `RlsNullable<T, "embed">` widens every LEFT to-one embed — **types describe the
  schema, not RLS or grants** (§7.344, §7.349). A bare embed access needs a written POLICY proof (§7.344 *Hit again*,
  e.g. `coach_taught_student`, below).
- **`fromJson<T>(value, "<source>")` is the ONLY narrowing of a `jsonb` value** (source = the SQL function, or
  `table.column` for an engine-written column). It must stay `return value;` — the runtime-identity check proves it
  and then erases the call. Other narrowing casts carry `// census: ui-cast (Wave 8) — <why>`; the few non-database
  `any`s carry `db-any-ok` (both allowances hold nothing else).
- **Never replace a hand-written required-key `*Args` type with `Rpc<…>["Args"]`** — generated Args make DEFAULTed
  params optional (§7.345). Keep it and assert `type _Check = Assert<Extends<MyArgs, Rpc<"fn">["Args"]>>`.
- **Guards (all in CI):** G5 `scripts/check-db-types.sh` (regen ≠ committed → red; runs the overrides check; local
  run is the real gate, CI runs after Vercel); the `cmp` of both types files; G6 `scripts/check-db-any.sh` (the
  `any` ratchet — count = allowance, never above the push base, `database.types` imported as types only);
  `scripts/check-runtime-identical.sh` (every `types(…)` commit must transpile to the same program — §7.348). Each
  was proven red and then hardened against two independent reviews; known blind spots are written in the scripts'
  headers (`scripts/lib/trigger-fill.sql`, `runtime-identical.mjs`).
- **A coach reads a child they TAUGHT** (`20261006000600`, Bug ledger #2): `students_select` gained
  `coach_taught_student(id)` — any enrolment, active or closed, in a class the coach owns or is rostered on — exactly
  the classes `enrolments_select` admits them to. **Read-only:** `coach_serves_student` (which authorises
  `set_students_active` for a coach) is deliberately NOT widened.
- ⚠ **Prohibitions:** never hand-edit `database.types.ts`; never regenerate from a worktree; a schema migration
  regenerates in the SAME commit (CLAUDE.md, §7.350); never "fix" a type error with `?? ""`, a dropped key, `!inner`
  or a deleted `?.` (plan *The rules*).

### 6ah. A due date is STORED; Overdue is the DATABASE's verdict; one tag helper per app (2026-11-12)

`20261112000100`, `docs/plans/archive/OVERDUE_INVOICES_PLAN.md` (D1–D7, the user's).
- **`invoices.due_date` is written once, at insert**, by `trg_set_invoice_due_date` through the one formula
  `invoice_due_date_for()` (SGT generated date + `tenants.invoice_payment_days`) — the backfill used the same function.
  It moves only through **`change_invoice_due_date()`** (billing edit, outstanding, later, ≤ +365 d, audited in
  `invoice_due_date_changes`); `pin_invoice_public_fields()` refuses a direct client UPDATE.
- **Overdue = `is_overdue(invoices)`**, a PostgREST computed field on `app_today()` (so `swimsync.now` pins it);
  `service_role` holds EXECUTE because `public-invoice` reads it.
- **The tag** is `lib/invoiceTag.ts` in each app (twins): Paid > Claimed > Overdue > Outstanding; the email prints the
  stored date only on a payable invoice.
- ⚠ **Prohibitions:** never compute a due date or compare one to a clock in TypeScript (apps or engine); never
  re-derive a stored due date when Days to pay changes (D2); never refine `is_overdue` for Claimed (the tag decides);
  never use a column-level grant to protect `due_date` (§7.292) — the pin trigger is the guard.

### 6ai. A carried-over package's COVERAGE start is not its VALIDITY anchor (2026-11-18)

`20261118000200`, `docs/plans/archive/CARRIED_OVER_PACKAGES_PLAN.md` (D1–D8, Q1, the user's).
- A package bought before SwimChapter is brought in by **`record_carried_over_package()`** only (an authenticated direct
  insert that sets `carried_over_*` is refused). Its row: `start_date` = the day it was brought in (coverage — lessons
  marked before it never draw), `carried_over_start` = the ORIGINAL start, `value_remaining` = lessons × rate,
  `amount_payable` = 0 (so Accounting counts S$0 revenue).
- **Every window END reads `COALESCE(carried_over_start, start_date)`; every window START reads `start_date`.**
  The `cop_expiry` CHECK makes a missed END site raise, and `carried_over_packages.test.sql` test 12 lints every
  function body for `package_effective_end(start_date…` / `start_date + validity_weeks…`.
- The refund cap is `value_remaining` for a carried row, `amount_payable` otherwise (`refundCap()` in the admin, the
  same branch in `record_package_refund`). No referral discount or reward is applied or settled by a carried row.
- ⚠ **Prohibitions:** never anchor a START comparison on `carried_over_start` (pre-SwimChapter lessons would draw); never
  treat `amount_payable = 0` as "nothing to refund" or "free" without checking `carried_over_start`; never compute a
  package's expiry in TypeScript or an Edge Function from `start_date` alone (`public-package/core.ts`
  `validUntilPreview` is the one known site — BACKLOG *Carried-over packages — the two accepted gaps*).

### 12a. `Alert.alert` is a no-op on the web build (known pattern)

`Alert.alert` has **no `react-native-web` implementation** — on the deployed web app
it does nothing (no dialog, and none of its button `onPress` handlers fire). It works
normally on native iOS/Android. **This whole family has been swept** (verified on cloud
across sign-out, register, reset-password, login errors, add-child, coach QR/attendance).
The three mechanisms — reuse them for any new user feedback so it works on web too:

1. **Confirm dialogs** → `confirmAction(title, message, onConfirm, confirmLabel)` from
   `lib/confirm.ts` (web `window.confirm` / native `Alert.alert`). Used by Sign Out.
2. **Transient feedback** (errors, "Saved", "Uploaded", …) → the **global Toast**:
   `useAppStore.showToast(message, "success" | "error" | "info")`, rendered by
   `components/Toast.tsx` (mounted once in `app/_layout.tsx`). Auto-dismisses in 3s.
3. **Form validation** on auth screens → inline `error` state under the form
   (register / reset-password / Change Password), or a toast where there's no form slot.

For alerts that used an `onPress` to redirect, the fix does the navigation **directly**
(e.g. `showToast(...); router.back()`), since the old `onPress` never fired on web.

**Do NOT call `Alert.alert` outside `lib/confirm.ts`** (`fenceRules.drift.test.ts` refuses it). A message that must
be a dialog, not a toast, uses `showNotice(title, message)` there (web `window.alert` / native `Alert.alert`); its one
caller is the native-only photo-permission message in coach settings. See also
the `run-ui-playwright` skill gotcha #5.

### 6aj. A move between businesses refuses unless it matches what the admin was shown (2026-12-18)

`reassign_student_tenant(p_student_id, p_tenant_id, p_shown)` compares `p_shown` (old business, active enrolment ids, family credit,
the stranded part) with the database under locks, and refuses on any difference.
- **`null` inside `p_shown` means "the page could not read this", and is not compared**; the dialog has already said so. Never send zero or
  an empty list for a failed read.
- **`p_shown` keeps `DEFAULT NULL` and the body refuses NULL.** Dropping the default would turn "reload the page" into "function not found"
  for a tab opened before the change.
- **The student row and the parents' rows are locked, not only the balances.** A first credit has no balance row to lock: without the
  parents lock a two-session run moved a child with S$30 nobody had been shown.
- **The stranded part is computed twice**, here and in `moveStudentWarning.ts`. Change one and every move with credit is refused.
- After "no longer at the business shown" the search list is not refreshed; the message tells the admin to search again.

### 6ak. An empty reply is not "none" once a role can lose access (2026-12-23)

Row security answers a role without access with **no rows and no error**. A page left open after access is removed therefore read "no saved tag"
as Monthly, and "no shadow rate" as a rate nobody had set.
- When an empty reply would be shown **as a fact**, ask `canStillView(tenantId, …areas)` (`SwimChapterAdmin/lib/adminAccess.rpc.ts`) before believing
  it, and say "Unavailable" otherwise. Three places do: the payment tag, the class drawer's shadow rates and the rates on Coaches.
- Ask only when the reply is empty. A reply with rows proves the access.
- It protects the wording, not the data: the database already refuses.

### 6al. A staff login FOLLOWS the database decision; one shared step sets every ban (2027-01-01)

`SwimChapterAdmin/lib/staffLogins.ts` compares the decision (school, person, coach record) with the Supabase Auth login, corrects it, reads it back,
then looks at the decision again. Every route that blocks or restores staff uses it, except the first block in `delete-admin`. **Don't write a
ban straight from a route, and don't report success from a write's reply.** Only a read counts, and only if the expected state hasn't changed since.
Fixes run four staff to a request, to stay inside a 50-call limit a host may set.

Accepted limits (owner, 2026-12-31). The decision and the login are saved separately, so a request that dies while someone else changes the same
access can leave a login wrong. The database still refuses that person's staff access, and *Check staff logins* finds it. If the connection drops while
suspending, the suspended badge alone does not show unfinished logins. Someone added or replaced during a check can be missed until the next one. A
deletion that fails after `prepare_admin_delete` leaves an `admin_deleted` history row.

Found on 2027-01-01: `delete-admin` blocks the login first. If that request dies before the database refuses the delete, an active
admin can't sign in. *Fix logins* restores it, and also lifts any block set by hand in the Supabase
dashboard anywhere in that school, so check for those first. Don't press Delete again to recover: an admin with no history is then really deleted.

### 6am. A PayNow number reaches bills only through Confirm (2027-01-01)

`save_paynow_number()` puts a number in `paynow_checks`. Only `confirm_paynow_number()` copies it to `tenants`, and it needs the exact value that was
tested. `guard_tenant_columns()` refuses any other write of a number, but still lets a browser clear one. **Don't add a second way in:** bills read `tenants`
live, so a mistyped digit would send every unpaid family's money to a stranger. Seeds and test data that run as the database owner are not stopped.

The test QR is drawn from the saved value, never from the text box. `SwimChapterAdmin/lib/paynow.ts` is a copy of the app's file, and a test fails if they differ.

UEN shapes come from the tax authority's file specification. No official rule for the last letter was found, so only the scan catches a wrong one.

Known limits, left unfixed on 2027-01-01. If one admin removes the UEN while another is testing a mobile, the second screen still says "only a spare" until it reloads.
If an "I've paid" press fails after the parent opened another bill, the error shows over the second bill, because hiding it would lose a failed save.

### 6an. The database decides whether an admin needs a code (2027-01-03)

`private.two_step_state()` answers from the signed-in token and the stored sign-in together. `is_platform_admin()`, `is_tenant_admin()` and `current_tenant_id()`
ask it, and `has_admin_area()` follows. **Never decide admin access from `profiles.role` in a policy, function or route:** that skips the code. A policy
that lets an admin in some other way, such as `created_by`, must ask `two_step_passed()` too, as `students_select` does.

- **Server routes ask as the caller,** through `lib/adminCaller.ts`. The service role passes every check. `lib/routeGate.drift.test.ts` refuses a route that skips it.
- **The state is one plpgsql function on purpose.** Nested SQL functions made the Parents list four times slower. Time the big lists again if you split it.
- **It fails closed.** A sign-in that was ended is refused at once, and `AuthGuard` shows no admin page until the answer is "ok".
- **Requiring it of everyone is a row only the database owner can write.** No screen or API reaches it, so a stolen admin login can't switch it off. Don't add one.
- **Coach access is separate.** `current_coach_id()` doesn't ask, so an admin who coaches can still mark lessons from the phone app.
- **Never add an authenticator to a seed login.** Every later test that signs in as them would stop at the code page. Use the `two-step` fixture's own people.
