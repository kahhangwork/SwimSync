# SwimChapter — Monthly Invoice Runbook

How to generate and collect invoices each month. Invoicing on SwimChapter is
**manual** (the free-tier cloud project has no cron), so the business's admin runs it
by hand on the 1st. Keep this handy — it's a recurring task and easy to slip on
the "bill the *previous* month" detail.

---

## TL;DR

> On/after the **1st**: finish marking last month's attendance → finish the [checklist](#before-you-generate--checklist), backup last → **admin.swimchapter.com → Billing → Monthly invoices** →
> check the card says **Close LAST month** (it does by default) → [verify the email setting](#invoice-emails-switched-off-2026-11-19) and confirm intended sends with the owner →
> **Generate invoices for LAST month** → if it says lessons are unmarked, **get them marked and come
> back** (there is no override) → if it says a class is still priced S$0, **set its price there, recheck the backup and generate again** → confirm → eyeball the results → tell parents to pay →
> mark **Paid** as money lands.

---

## Why it's manual

The app runs on a free Supabase/Vercel tier with no scheduled job (a paused free
project wouldn't fire one). So nothing generates invoices automatically — **you
click the button**. The "Send invoices automatically" switch on Settings → Invoices
and PayNow is shown but locked, because automatic billing isn't available yet:
you generate manually every month.

> **Cron-default billing month is now timezone-correct.** The billing function
> derives its default month from the calendar date in the **app timezone**
> (`APP_TIMEZONE`, default `Asia/Singapore` — see
> `supabase/functions/generate-invoices/dates.ts`), not the UTC server clock. A
> job firing at 1am SGT on 1 Aug now correctly bills **July**. (This previously
> defaulted to the UTC month and would have billed June under cron — fixed.) The
> manual button is unaffected either way — it always sends an explicit month.

> **The automatic path now waits until a configurable day** —
> the business's own `tenants.invoice_run_day`, **default 7**, shown but locked on Settings → Invoices
> and PayNow ("Send from day _N_", from 1 to
> 28 so it can still fire in February). If cron is ever switched on, a run
> before that day returns `before_run_day` and does nothing. Billing on the 1st
> was too early: the month's last lesson may not be marked yet, and a lesson
> marked *after* the parent's invoice exists is never added to it. **Manual
> generation ignores this setting entirely** — pressing the button is an
> explicit instruction and is never blocked by the schedule.

---

## When

- Run on or **after the 1st of the month**, and always bill the **previous
  calendar month**.
  - On **1 Aug** → bill **July**. On **1 Sep** → bill **August**.
- Billing the previous month (not the current one) is deliberate: it guarantees
  lessons on the last day of the month are included.

---

## December 2026 delivery

For December 2026 only, the owner approved **verified WhatsApp delivery with exceptions reconciled**
on 31 December. This satisfies the email condition in [S1](docs/plans/COMMENT_PURGE_PLAN.md).

**Finished on 1 January 2027.** The owner completed these checks and removed the freeze marker. The steps stay
as the method for a month sent by WhatsApp. The delivery approval covered December only, so agree the channel
again for the next month. When reusing the steps, read “December” as the month being billed and
ignore every S1, clearance and freeze condition. Those applied to December 2026 only. Keep the reconciliation checks.

1. Follow the checklist below. Confirm intended sends with the owner. Verify automatic invoice email
   is off before Generate. If enabled or uncertain, stop and resolve the discrepancy first.
   Coordinate a quiet window for attendance and holiday edits. Confirm the schools in scope.
   Before Generate, open the browser’s Network panel and check that it is recording.
   Before any reload or retry, inspect the original response per [After generating](#after-generating).
   Privately record only the school, month, time, outcome, any refusal and delivery counters
   needed for reconciliation. Never export network logs or credentials. Some refusals have
   no history. If evidence is missing, flag it to the owner. Never rerun solely for proof.

   Reload **Monthly invoices**. Find December 2026 in the main month list first, then expand
   **Past months** if needed. Verify the **Closed** badge where generation is required.
   **Nothing to bill** does not prove closure. Check the
   timetable, attendance, actual package draws and settlements at the lesson’s school,
   especially for transferred children. Resolve failed runs, missing evidence and discrepancies
   with the owner. Ordinary package-only generation remains optional. Neither that rule nor
   an inactive month waives S1. If scope or closure is uncertain, hold clearance and escalate.

   For each closed school month, check **Recorded after billing**. Confirm a fresh, successful,
   complete `unbilled_sealed_lessons` response for that school in the browser’s Network panel.
   Keep it private. A hidden panel alone cannot establish that the list is empty.
   Reconcile each December line with the owner against attendance, invoices and receipts.
   Correct genuine marking errors through the normal workflow first and reload. Never change
   attendance to clear a warning. Generate cannot add lessons to an existing invoice.

   For a confirmed unbilled amount, arrange separate collection. Record **Paid outside SwimChapter**
   only for verified payment of the whole line. **Write off** requires the owner’s explicit
   approval to forgo the entire line and saves immediately. Neither action has an Admin undo.
   Reload and verify after each action. Leave partial or disputed lines open and escalate.
   Hold clearance for unresolved discrepancies. Once the owner has reconciled the charge,
   receipts and remaining balance and confirmed follow-up, that balance alone need not block
   clearance. Keep the line open until the whole line can be settled correctly.
   Send confirmed invoices promptly while resolving exceptions.
2. Reconcile against **all December invoices for the school**. Clear searches and filters,
   check every page and account for each December reference, including settled, credit-covered
   and claimed invoices. The WhatsApp reminders queue keeps the search, spans months and
   includes only Outstanding and Overdue invoices. Never use queue completion as proof.
3. Recheck the family, amount and payment status before each intended WhatsApp send.
   Send promptly. Skip payment reminders for settled bills or open claims. Verify delivery
   and reconcile exceptions with the owner privately, including any missing contacts or skipped
   messages. Opening a chat alone does not confirm delivery. Never enable email, repeat Generate
   or backfill send timestamps to clear the freeze.
4. Complete [After generating](#after-generating). Check totals, due dates and payment access,
   reconcile payments received and take the encrypted local post-billing backup. Record each
   copy’s capture time and [retention deadline](BACKLOG.md#back-up-the-live-database-every-day--m-2026-12-25-privacy-check).
5. Immediately before clearance, pause December edits briefly. Recheck every school in scope,
   including closure, fresh late-lesson results and any package-only or inactive months.
   Resolve new discrepancies and refresh the backup if records changed. Hold clearance on
   missing evidence or an unmet S1 check. Outstanding balances alone do not delay clearance.
   Only the owner deletes `scripts/billing-freeze.txt` after all checks pass.

## Before you generate — checklist

Billing is based on **actual attendance**, so make sure last month is complete:

- [ ] **Confirm how invoices will be sent.** Before pressing Generate, ask the operator to
      [verify the invoice email setting](#invoice-emails-switched-off-2026-11-19) and confirm
      the intended sends with the owner. Generate can send emails immediately when enabled.
      If off, invoices can still be generated. Agree the delivery channel with the owner.
      For WhatsApp, read [the December 2026 steps](#december-2026-delivery) **before** Generate. They cover
      the quiet window and recording the original response in the Network panel.
- [ ] **Every lesson is marked.** The app now *enforces* this: if any lesson in the month
      has no attendance, **generation is refused** and the dialog names the class and date
      (step 4 below). You cannot generate around it. The rest of this list is judgement.
- [ ] **Mark every lesson is full on the month's card.** Open **Monthly invoices → Close (month)**. Its bar counts the
      same lessons as **Lessons to mark**, and **Mark the last (N)** opens them. The bar is a guide: Generate runs its own
      check, and after a refused run the card shows that list instead of the bar. Both count *lessons a
      child attended before they LEFT the class* (2026-12-12). Since then a class whose last
      child left mid-month, or one you have since **retired**, still owes marks for those
      lessons and blocks generation like any other. A retired class is on no coach screen, so
      clear it with **Classes → tick “Show retired classes” → Restore → mark the lesson → Retire again**. Mark
      *absent* if the child didn't come and *cancelled* if the lesson didn't run — neither bills.
- [ ] Any trials are classified **Paid Trial** or **Free Trial** (not left as a bare trial).
- [ ] **Anyone who has stopped attending is marked inactive.** This is the fix when
      generation refuses over a child who is never coming back: an open enrolment keeps
      their class permanently incomplete, which blocks the *whole business* from billing.
      Use **Students → Set inactive** (it offers to take their siblings, and marks the
      family inactive once none are left) or **Families → Set inactive**. Their already-
      attended lessons still bill, and nothing is deleted. If they return, they re-enter
      your join code.
- [ ] Any needed attendance corrections are done. (Correcting a billable → non-billable
      status *after* an invoice exists auto-issues a **credit note** applied to the next
      month — that's expected, not something to avoid.)
- [ ] **The latest encrypted backup is current. Do this last,** after every edit above. Check it in the private guide. If attendance, prices or
      payments changed since that copy, take another before Generate. This includes edits made after a refused run.

> **Finalize attendance first.** Once you generate, re-running for the same month
> **skips** parents who already have an invoice (no double-billing), so extra
> attendance marked *after* generating won't top up an existing invoice.

> **Changing a class's price is safe mid-month, but read the prompt.** Each lesson is
> charged at the price in force **on the day it happened**, so a rise you enter today does
> not reach backwards. The edit form asks which you mean: *"a change from today"* leaves
> past lessons alone, *"fixing a mistake"* re-values them. Pick the second **only** for a
> genuine typo — it rewrites what earlier lessons were worth. Once a month has been
> generated, it is sealed and the form will refuse to reprice into it; use a credit note
> instead. Same rule applies to the coach a class is assigned to and their pay.

---

## Step-by-step

1. Log in to **https://admin.swimchapter.com** as the **tenant admin** — the business whose
   invoices you are generating. *(Roles changed with multi-tenancy: `superadmin` split
   into `tenant_admin` and `platform_admin`. A **platform admin has no Generate button**,
   because generation runs for one business at a time — see PRD §4.3.)*
2. Open **Billing** in the menu. It opens on **Overview**. Press the **Monthly invoices** tab.
3. Check the card's title, such as **Close December 2026**. The title, the button and the confirm box always name
   the same month. The card opens on the last completed month, and moves on to the running month once that one is
   closed. The running month's button stays grey until the 1st, because the engine refuses a month that hasn't ended
   (PRD §7.7). To bill an *older* open month, press **Bill an earlier month** or change the month beside the button.
4. Click **Generate invoices for (month)**. It is grey for two reasons only: the month hasn't ended, or a run is
   already going. If it is grey for any other reason, that is a bug. A dialog checks every class's schedule against
   what's actually marked, and reports either:
   - ✅ **"All N classes fully marked"** → go ahead.
   - 🚩 **"Some lessons have no attendance marked"**, naming each class and the
     missing dates (e.g. *Saturday Beginners — 3 of 4 lessons marked · Missing:
     Sat, 18 Jul*). **Stop.** Cancel, get the coach to mark those lessons (they
     come first on the coach's **Today** tab), then come back.
     **The dialog's Yes, generate button is disabled — there is no "generate anyway".** That is
     deliberate: a lesson marked *after* an invoice exists can never be added to it,
     so billing around a gap loses that money permanently.
     Two ways forward, both legitimate:
     - **The lesson ran** → the coach marks it (past lessons not marked yet come first
       on their **Today** tab). Come back and generate.
     - **The lesson didn't run** → the coach marks everyone **Cancelled — rain** or
       **Cancelled — coach**. Non-billable, and it clears the block.
     - **A child has stopped coming** and is holding the class open → **Remove from
       class** on admin → Students. Only an admin can. Lessons they already
       attended are still billed.
     - **The lesson was on a day the class doesn't normally run** (a makeup, a holiday
       shift) → it only exists if an admin scheduled it (Classes → **Extra lesson**),
       and the coach marks it like any other. They cannot create one themselves.

     > ⚠ **BILL THE MONTH PROMPTLY — the coach can only mark back to the 1st of LAST
     > month, and that limit is enforced by the database.** Bill July in early August
     > and every July lesson is markable. Leave it until **September** and July's
     > lessons are closed: the dialog will name a gap that **nobody can now fill** —
     > not the coach, not you — and the month cannot be billed at all. There is no
     > override. If you ever reach that state, say so rather than working around it;
     > the fix is a code change, filed in `BACKLOG.md` → *Tie the attendance-marking
     > window to un-invoiced months*.

   Then confirm. Give it ~5–8 seconds (the billing function can cold-start).
   You'll see a toast like **"Created N invoice(s) for <month>."**

   > A lesson the coach never marked has **no record at all** — the invoice
   > engine can't miss it, because to the engine it never happened. That dialog
   > is the only thing that will tell you.
5. **Verify** in the list below: one row per parent for that month, each with
   **Gross / Package / Credit / Net** and an **Outstanding** badge. Spot-check a couple
   against what you marked (billable lessons × class rate).
   - **If a family holds a prepaid package** (PRD §7.16): *since 2026-10-06 the package is drawn when each lesson
     is MARKED*, so covered lessons never reach an invoice. A family whose month was entirely package-funded gets
     **no invoice and no email** — that is correct, not a missing invoice. A mixed family's invoice lists only its
     ad-hoc lessons (out of category, after the package ran out or expired) at the class price, with **Package**
     S$0. A month with no ad-hoc lessons at all reads **Nothing to bill** in the card's list of months:
     generating it is optional (0 invoices; it closes the month so it shows on Accounting).

---

## After generating

- **Verify delivery separately from generation.** Monthly invoices does not confirm successful
  delivery or count unsent emails. After 24 hours, check **Review** beside any **may not have
  arrived** warning. Only previously attempted sends still unconfirmed after 24 hours
  appear there. **Resend** can email those invoices even with automatic email off.
  Invoices skipped while email was off have no such button. Use it only if the parent
  reports non-delivery and the owner approves. Verify the recipient and payment status.
  Do not resend settled bills or unresolved claims.
  Ask the operator to check Resend → Emails for the run. If available, the original
  `/api/generate-invoices` response in the browser’s Network panel reports `emails_sent`
  and `emails_retried`. An explicit `invoice_emails` value of `off` confirms the run skipped
  invoice email. Zero sends alone cannot establish why. Never repeat Generate just to
  inspect the response. If off, follow [Invoice emails switched off](#invoice-emails-switched-off-2026-11-19)
  and use the agreed channel. For WhatsApp, verify delivery [as in December 2026](#december-2026-delivery).
- **Parents pay externally** via your PayNow QR — they see the invoice + QR in
  the app (`app.swimchapter.com`).
- **As payments arrive in your bank**, mark each invoice **Paid**:
  Invoices → find the row → **Mark paid**, check the name and amount, then press **Payment received**. This stamps the paid time. The button follows the status: a family who
  says they paid shows **Confirm payment**, and an overdue one shows **Send reminder**, with **Mark paid** in the row's **…**.
- **Due dates are set at generation** *(2026-11-12)*: generated date + **Days to pay**
  (Settings → Invoices and PayNow, default 14). The email says "Please pay by …"; the day after, an
  unpaid invoice reads **Overdue**. To give a family more time: the row's **…** →
  **Change due date** (later only; recorded; the family is not messaged). Changing
  Days to pay never moves an invoice already generated.

### A big month (hundreds of invoices) *(2026-11-17)*

**Only for runs with automatic invoice email enabled and authorised.** If off, skip the
email retries below. Generate cannot reduce the unsent count while off. Never switch email
on just to clear that count. See [Invoice emails switched off](#invoice-emails-switched-off-2026-11-19).

**Billing is fast. Emails are not.** One press creates every invoice in a few seconds (a modelled 179 invoices took
under 5 s of generation). The parent emails then go out in the same press, **2 per second**. Two limits decide what
happens next:

| Limit | Value | What happens past it |
|---|---|---|
| Resend Free, emails per day | **100** (Resend → Settings → Usage) | Resend refuses the rest. Each one waits, unsent. |
| Supabase Free, one request | **150 s** ≈ 280 emails at 2/s | The page shows an error, but every invoice was still created. |

**Before every retry**, ask the operator to check the whole school and month. Generate
can retry `UNSENT` and `RETRYABLE` emails without checking payment status. If any
candidate is settled, has an unresolved claim or cannot be verified, skip the bulk
retry and arrange individual follow-up only for confirmed unpaid items. The count below
cannot establish retry eligibility.

**Before the run:**
1. Count the invoices you expect, roughly one per family with billable lessons.
2. If that count exceeds the emails you have left today on Resend → Usage, choose one:
   - **Upgrade Resend** for that month. A paid plan has no daily cap (check resend.com/pricing). After upgrading, if
     Resend's dashboard shows your rate limit is higher than 2 per second, also run
     `supabase secrets set RESEND_MAX_PER_SECOND=<that number>`. No deploy is needed for the secret.
   - **Or spread the emails over several days.** Check remaining quota and repeat the eligibility check before each retry.

**During and after:**
1. Press **Generate** once. If the page times out, check the Invoices page to see what was created.
2. **Wait at least 15 minutes.** Check delivery, quota and retry eligibility above. Only repeat
   **Generate** for the same month if there are authorised, eligible retries and the whole batch is safe.
3. **Check what is still unsent.** The admin shows no count yet (a backlog item). Run this in the SQL editor:
   ```sql
   SELECT count(*) FROM invoices
   WHERE billing_month = '2026-10' AND tenant_id = '<the business>' AND invoice_email_sent_at IS NULL;
   ```
   Zero means every matching invoice has a send timestamp. Verify delivery separately.
4. For **may not have arrived**, follow the [Review and Resend guidance](#after-generating).

Fixing this properly was dropped (`BACKLOG.md` → *Deliberately not doing* → *Large-month invoice emails*).

### Invoice emails switched off *(2026-11-19)*

`supabase secrets set INVOICE_EMAILS=off` stops both new invoice emails and retries on Generate.
`supabase secrets unset INVOICE_EMAILS` restores them after the checks below. Neither requires a deploy.
The operator can verify the setting using
the digest comparison in [deployment 118](docs/DEPLOYMENT.md). The name alone in `supabase secrets list`
does not establish the value. Invoices are still created. Parents see them in the app. Send a new month from each invoice
row: **…** → **WhatsApp**, or **Send reminder** when it is overdue. Reload the page before each send, check the month and
invoice reference because a reload can bring back an old filter, then send only to
**Outstanding** and **Overdue** rows. The menu still offers WhatsApp for a parent
who says they paid. **WhatsApp reminders** leaves those parents out, but it keeps your search and puts overdue invoices
from earlier months first, so it can remind a family you just chased. WhatsApp shows two ticks once a message is delivered.
The switch does not affect [Resend for earlier uncertain attempts](#after-generating),
package emails, credit-note emails or unmarked-lesson alerts (PRD §7.7).

**CLI v3 (2026-12-11):** `secrets set` / `unset` now ask *"change production?"* and the default answer is **No** —
pressing Enter changes nothing. Run them in your own terminal and type `y`. Read the `Target:` line: it must name
the SwimSync project, not "local stack". Then confirm with `supabase secrets list`. Do not add `--yes` to `secrets`.

⚠ **Before switching back on:** every invoice made while off is still *unsent*, and the next Generate press for its
month emails it — a stale bill for a month already paid. Count first with the SQL in step 3 above.

---

## Good to know / gotchas

- **The month must have ENDED** *(changed 2026-07-19)*. The picker now **defaults to the
  last completed month and will not offer anything later**, and the engine refuses it even
  if one is forced through — so the old advice here ("the picker defaults to the current
  month; always change it") no longer applies, and the mistake it warned about is no longer
  possible. It mattered: billing a month still in progress looked like it worked, sealed the
  month, and left the rest of its lessons permanently unbillable.
- **One invoice per parent per month**, covering *all* their children together —
  **including children in different classes**. (This was a real bug until
  2026-07-18: the engine created the invoice inside its per-class loop, so a
  family with siblings in two classes was billed for only one. Fixed; the
  engine now tallies every class before creating anything.)
- **Only billable statuses count:** **Present** and **Paid Trial**. Absent,
  Cancelled (rain/coach), and Free Trial are excluded.
- **Credit auto-applies** (oldest first). An invoice fully covered by credit is
  created already marked **Paid**; the leftover credit carries to next month.
- **No double-billing:** re-running the same month skips parents who already have
  an invoice — so finalize attendance *before* generating. To *reduce* a bill
  after the fact, use an attendance edit (billable → non-billable), which issues
  a credit note; there's no "top-up" for adding lessons after invoicing.
- **No billable attendance = no invoice** for that parent that month (expected).
- **"…its charge has already been billed…" when re-correcting a lesson (CN002)** *(2026-08-23)*.
  Editing a lesson's attendance back to **Present** is refused when its credit note was voided,
  recovered as an account charge, and that charge has **already been folded onto a later invoice**
  (or written off). While the charge is still *pending* (shown on the Invoices page as a **pending
  charge**), the same edit unwinds it automatically — the refusal only appears once it has billed.
  To fix a genuinely-wrong correction after it has billed: issue a fresh **credit note** on the
  invoice that carries the *Adjustment* line (an attendance edit on that later lesson), rather than
  re-editing the original lesson. **Confirm the credit amount equals the folded charge** — an edit on a
  differently-priced lesson credits *that* lesson's price, so if they differ, split it across two edits.
  The original paid invoice is immutable by design (§8.83).
- **"debit fold reconciliation failed" from a Generate run** *(2026-08-23, should never fire on prod)*.
  The engine refuses to fold a debit whose amount does not trace to its recorded draws — a data-integrity
  stop, not a normal state. It blocks only that one parent's invoice. Do **not** force it: capture the
  parent and the message and escalate (it means `debit_balance` and the `credit_applications` draw ledger
  disagree — a bug or a manual DB edit), rather than editing balances by hand.
- **If Generate cannot reach the function or says “Function returned an error”**, record the
  business, month, time and message. Check saved invoices. If the month card shows a matching
  **Last run failed** entry, include its reason. The latest attempt may have no saved entry.
  If all expected invoices are saved and only a large email batch timed out, follow **A big month**
  above instead. Wait 15 minutes before retrying delivery. Otherwise retry once for the same
  business and month. SwimChapter skips existing invoices. If the error repeats, stop and escalate.
- **If a read or verification error says no invoices were made**, copy the month and message
  before retrying or leaving the page. This includes billing settings, earlier months, closure
  checks, lesson and payment records, lesson charges and package usage. These refusals do
  not appear in run history. The month card can still show an older reason.
  Retry **Generate** once for the same business and month. If the check fails again,
  stop and escalate with the recorded message. Do not change attendance to clear a read error.
- **“Could not confirm month closure”** means existing invoices are saved. It also appears if a lesson was marked or a day restored
  during the run: mark any restored lessons first. Check the month
  and press **Generate** again. SwimChapter skips a closed month and families already invoiced.
  If closure is still uncertain, stop and escalate. Do not delete the month or recreate invoices.
- **"N families were not billed: their invoices could not be saved"** means the save failed, not the marking. Nothing
  was half-written and the month stays open. Press Generate again: families already billed are skipped. If it fails
  twice, stop and escalate; do not edit invoices or balances by hand.
- **"A class price changed while the invoices were being made"** means someone saved a price during the run. Those families
  were not billed at the old price. Press Generate again: they are billed at the new one.
- **"An attendance mark changed while the invoices were being made"** means someone changed, added or restored a mark during the run. Those
  families were not billed for the old mark. Press Generate again: they are billed for the new one. If it then lists lessons with no mark, mark them first.
- **A finished month gets "closed" (sealed).** When a run leaves every class
  marked, every parent invoiced and nothing failed, the month is recorded in
  `billing_periods` and later runs skip it with *"already_complete"*. The
  result message says **"This month is complete and now closed."** A month with
  unmarked attendance is deliberately **left open** so a later run can finish it.
  - **A class with NOBODY ENROLLED can block the month, and that is not a bug**
    *(2026-08-10)*. If a trial or make-up guest was booked into a lesson and nobody
    marked it, that lesson holds the month open even though the class has no
    students on its roster. Mark it the way you would any other — the coach's
    **Today** tab shows it, and so does the class's own page. Before this
    the guest's lesson was silently skipped and the month closed over it, which
    lost that money for good.
  - **"Month left open — N billable lesson(s) have no parent account to bill" is an
    UNCLAIMED child, not an unmarked lesson** *(2026-09-14, August — the first real one)*.
    A coach-added child whose parent never registered was marked *present*; everything
    else was marked and invoiced, the month just cannot close over a lesson nobody can
    be billed for. The **Unclaimed** modal on the Invoices page names the child. Either
    correct the mark (if the wrong child was ticked), invite the parent, or record the
    money as settled — then Generate again; existing invoices are skipped. **Absent**
    marks on an unclaimed child do not hold the month open.
  - **The list of months in the Close (month) card** *(2026-09-22)*, at the top of Monthly invoices, is where to
    look first: every month that is not closed, with **why** as of its last run, and any closed month with
    something left to do. The rest fold into **Past months**. An open month's **Unclaimed** / **Unmarked** buttons open
    the same lists as above. Expand a month to see its last five runs — including one that
    timed out in the browser but finished on the server. The Dashboard shows one amber line
    while any month needs attention.
  - **A month with nothing recorded is never closed.** Running generation before
    any attendance is marked reports *"No lessons are recorded … the month is
    still open"* and seals nothing. (Until 2026-07-18 it sealed such a month and
    reported "0 invoices — now closed", which locked the month out of billing
    entirely; that is what the empty-month guard now prevents.)
  - **If a month is closed by mistake** (e.g. a lesson surfaced afterwards),
    reopen it by deleting its row in the Supabase dashboard SQL editor:
    `DELETE FROM billing_periods WHERE billing_month = '2026-07' AND tenant_id = '<the business>';`
    *(the key is now `(tenant_id, billing_month)` — sealing is per business, so scope the
    delete or you reopen the month for everyone)*
    Then generate again. (Until you do, the card shows it as *"Reopened after
    sealing — generate again"*.) Note the existing invoices are **not** rewritten — the
    no-double-billing guard skips parents who already have one, so a lesson
    added after invoicing still needs a credit-note correction rather than a
    top-up.

---

**After generating (since 2026-08-02, PRD §7.21):** every invoice carries an
`INV-YYYY-NNNN` reference and a public payment link automatically. To chase payment,
use the **WhatsApp** button on each outstanding row (opens a pre-filled chat — you
still press Send) or the **WhatsApp reminders** queue to work down all of them. The queue leaves out parents who say they have paid. When a
parent taps *"I've paid"*, the row shows *"parent says paid"* and the **Claimed**
filter collects those rows — check your bank (the reference identifies the transfer),
then **Confirm payment**. First time only: enter your PayNow mobile/UEN on Settings → Invoices and PayNow
and pass the bank-app scan gate (HANDOVER §9) before pointing parents at the QR.

_Related: PRD §5.5–5.6 (billing & credit rules), §7.7 (invoice generation),
§10 (calculation logic); §7.21 (payment collection); `docs/DEPLOYMENT.md` §11 (cloud
setup)._
