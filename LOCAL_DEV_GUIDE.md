# SwimChapter — Local Dev Guide

Follow [verification](01_SESSION_WORKFLOW.md#verification), [Local UAT](01_SESSION_WORKFLOW.md#local-uat) and [post-deploy regression](01_SESSION_WORKFLOW.md#post-deploy-nightly).

Everything needed to run and test SwimChapter on your machine: the commands, the
dummy credentials, and the test flows. All of this is **local dev only** —
never reuse these secrets/passwords in a cloud project.

Repo root: `/Users/kahhang/Documents/Code/SwimSync`

---

## Once per clone — turn on the commit check

```bash
npm ci --prefix tools/eslint
git config core.hooksPath .githooks
```
Every commit then refuses a prose comment (`scripts/check-no-comments.sh`) and a new lint hit (`scripts/check-lint.sh`,
which names any `npm ci` it needs first). Both: `docs/TESTING.md` §5.

---

## 1. Start everything (typical session)

Run each block in its **own terminal** (they stay running). Order matters:
start Supabase first.

### Terminal 1 — Supabase stack (Postgres/Auth/Storage/Studio)
```bash
cd /Users/kahhang/Documents/Code/SwimSync
supabase start
```
Make sure **Docker Desktop is running** first. Check status any time with
`supabase status`. Stop everything with `supabase stop`.
> **Edited `supabase/config.toml`?** Restart the stack
> (`supabase stop && supabase start`) — auth settings such as
> `[auth].additional_redirect_urls` (the password-reset redirect allow-list) are
> only read at boot, so the mobile reset link is rejected until you restart.

> **A picture or logo upload fails with error 42P10?** The running storage service is older than the database setup a reset applies. `supabase stop` then
> `supabase start` should fix it (not tried yet). It stops every session's database, so ask first.

### Terminal 2 — Edge Functions (needed for Generate Invoices, and package emails)
```bash
cd /Users/kahhang/Documents/Code/SwimSync
supabase functions serve generate-invoices --env-file supabase/functions/.env --no-verify-jwt
```

There are **two** Edge Functions. `generate-invoices` is the one you need for the core
loop. If you're working on **prepaid packages** (PRD §7.16), the purchase-email path
lives in a second function and needs its own terminal:

```bash
supabase functions serve package-emails --env-file supabase/functions/.env
```
> Note the **missing `--no-verify-jwt`**: `package-emails` runs with `verify_jwt` ON and
> re-checks the caller in-body, so it must receive a real user JWT. Both functions are
> deployed **separately** (`supabase functions deploy <name>`) — deploying one does not
> touch the other, and a `git push` deploys neither.

Emails are a **logged no-op unless `RESEND_API_KEY` is set** in
`supabase/functions/.env`, so leaving it blank locally is expected and correct.

> **`CRON_SECRET` is shared between two files** and they must match:
> `supabase/functions/.env` and `SwimChapterAdmin/.env.local` both carry
> `CRON_SECRET=local-dev-cron-secret`. The admin's Generate Invoices button sends it as the
> `Authorization: Bearer …` header, so a mismatch reads as an auth failure from the
> function rather than as a config problem. All `.env` files are git-ignored; the
> `.env.example` files document the shape.

### Terminal 3 — Admin panel (web)
```bash
cd /Users/kahhang/Documents/Code/SwimSync/SwimChapterAdmin
npm run dev
```
Opens at **http://localhost:3000**. Restart this if you change `.env.local`.

### Terminal 4 — Mobile app
```bash
cd /Users/kahhang/Documents/Code/SwimSync/SwimChapterApp
npx expo start
```
The app needs **Node 22.13+, 24.3+ or 26+** (Expo 58). Node 25 is not supported.
Then press **`w`** for web (simplest) or **`i`** for the iOS simulator, and
**`r`** to reload after code changes.
(Shortcuts: `npm run web`, `npm run ios`, `npm run android`.)
> A **physical phone** can't reach `127.0.0.1` — set your Mac's LAN IP in
> `SwimChapterApp/.env` instead.

---

## 2. Dummy credentials

Created by `supabase/seed.sql` on every `supabase db reset`.

| Role | Email | Password | Where to log in |
|------|-------|----------|-----------------|
| Platform admin | `superadmin@swimsync.test` | `password123` | Admin panel → lands on **`/platform`**, and the eleven single-business pages refuse them by design (PRD §4.4) |
| Coach | `coach@swimsync.test` | `password123` | Mobile app (Coach) |
| Parent | *self-register in the app* | *you choose* | Mobile app (Parent) |

- **Parents self-register** in the app (the "Register" link on the Sign In
  screen). Registration only ever creates *parent* accounts by design.
- **Roles changed with multi-tenancy** (PRD §4.3). The seed now creates a
  **platform_admin** (`superadmin@…`, cross-tenant support, belongs to no business) and a
  **private coach** (`coach@…`) who is a **tenant_admin AND a coach** — the shape
  production has. The seed tenant is *Coach Marcus Swim School*, join code **`SWIM-TEST`**.
  Deliberately fictional; production's real names are set separately.
- **A parent must enter a join code before adding a child.** Register in the app, then
  enter `SWIM-TEST`. Without it, Add Child shows a "Join your coach first" gate.
- **An admin who does not teach is web-only** — logging in on mobile shows an
  "unrecognised role" alert. Use the admin panel.
- The seed also creates one class: **Saturday Beginners** (Sat 10–11am, Buona
  Vista, $25/lesson), owned by the coach above.

---

## 3. Local service URLs

| Service | URL |
|---------|-----|
| API | http://127.0.0.1:54321 |
| Studio (browse DB) | http://127.0.0.1:54323 |
| Mailpit (captured emails) | http://127.0.0.1:54324 |
| Admin panel | http://localhost:3000 |
| Edge Function | http://127.0.0.1:54321/functions/v1/generate-invoices |

---

## 4. Test flows

### Golden path (core loop)
1. Mobile app → **Register** a parent → **Add Child**.
2. Admin (the tenant admin — log in as `coach@swimsync.test`, who is both) →
   **Students → No class yet** → assign the child to
   *Saturday Beginners*.
3. Mobile app → log out → log in as the **coach** → **mark attendance**.
4. Admin → **Invoices** → **Bill an earlier month** if the card isn't on the right one → **Generate invoices for (month)**.
5. Mobile app → log in as the parent → **Billing** → see the invoice.

### Invoice generation — the two modes
- **Manual (on-demand):** Admin → Invoices → month picker → **Generate
  Invoices**. Requires Terminal 2 (function) running.
- **Automatic switch:** the **Automatic monthly generation** toggle on the same
  page flips `app_settings.auto_invoice_enabled`. When off, the scheduled/auto
  path short-circuits; manual still works.

### Credit-note flow
1. Run the golden path so a parent has an invoice for month N.
2. Coach app → **Classes** → open the class → **past sessions** → pick the
   invoiced session → change the student from **Present** to **Absent** → Save.
   → a credit note is auto-issued (parent Billing → **Credit Notes** tab shows it;
   admin → **Credit Notes** lists it).
3. Generate month N+1's invoice → the parent's invoice shows **Credit Applied**
   and a reduced net (or **Paid** if fully covered; surplus carries forward).

### PayNow QR flow
The QR belongs to the **business**, not the coach (PRD §7.10) — a school has one bank
account. The seed coach is also their tenant's admin, so they can set it.

1. Admin panel → **Settings → Invoices and PayNow** → type a made-up UEN or mobile → **Save and test**
   → **The name is right**. Only then is it saved to `tenants.paynow_uen` or `tenants.paynow_mobile`.
   Coach app → **Me** → **PayNow** then says the PayNow ID is set.
2. Parent app → **Billing** → **Pay** on an unpaid invoice → a QR for the business that *issued that
   invoice*, with the amount and reference filled in. If no QR can be made, the PayNow ID, amount and
   reference are shown as text.

### Create a business (PRD §4.4)
Log in to the admin panel as the **platform admin** (`superadmin@swimsync.test`) →
**Platform** → **New business**. Fill in the business name, the admin's name and email
(twice — a typo here would hand a stranger admin of a business), and tick **"this person
also teaches"** if they should get a coach account too.

Locally there is no `RESEND_API_KEY`, so **no email is sent** — that is expected. The
success panel shows a warning with the **one-time invite link**; open it to land on
`/accept-invite`, set a password, and sign in as the new admin.

> **If the invite link lands on the admin root instead of `/accept-invite`**, the URL is
> missing from `[auth].additional_redirect_urls` in `supabase/config.toml`. An unlisted
> redirect is **not rejected** — `site_url` is silently substituted. Add it, then
> `supabase stop && supabase start` (the list is read only at boot).

`verify-tenant-provisioning.mjs` drives this whole loop, including the new admin signing
in and their status flipping `invited` → `active`.

### A child before their parent — trials and walk-ins (PRD §7.17)

1. **Admin panel** (log in as `coach@swimsync.test`, who is also the tenant admin) →
   **Trials** → *Book a trial*, or **Students** → *Add student*. A name and the parent's
   **contact number — required**, not optional: the phone is the primary signal for
   matching this child to their parent later, because a name is written too many ways.
   A trial is a booking for **one** lesson: the child appears on that date's roster
   labelled *Not enrolled* and on no other.

   > **The COACH cannot do this, and this guide used to say they could.** An
   > *"Add a walk-in"* form existed on the coach's attendance screen in slice 1 and was
   > **removed** when a trial became a booking arranged ahead of time (HANDOVER §8.11).
   > `grep -rn "rpc(" SwimChapterApp/app/\(coach\)` returns nothing — the coach app calls no
   > RPCs at all; marking attendance is its only write path. A private coach arranges
   > trials through their **tenant admin** account, which they hold anyway.
2. Admin → **Students** → they show as **No parent account**, with a filter chip counting
   them.
3. Admin → **Invoices** → **Generate invoices** for a completed month. If a walk-in has a
   **paid** trial in that month, generation creates everyone else's invoices but
   **refuses to close the month**, names the child, and offers *Paid outside SwimChapter*
   (an amount is required) or *Write off* inline.
4. Either settle, or Admin → **Students** → **Invite parent**. The invite lands on the
   **mobile app's** `/accept-invite` — locally there is no `RESEND_API_KEY`, so the link
   is shown on screen instead of emailed, which is expected.
5. Generate again → the month closes.

> **Reset the DB and the auth calls start failing?** `supabase db reset` recreates the
> auth container but not Kong, which keeps the dead upstream — every `/auth/v1` call
> 502s and the whole Deno suite dies with `createUser(coach) failed: {}`. Run
> `docker restart supabase_kong_SwimSync`. `scripts/db-reset.sh` does both (§7.44).

There's a driver for the whole loop:
`.claude/skills/run-ui-playwright/drivers/verify-trial-onboarding.mjs`
(+ `fixtures-trial-onboarding.sql`, which builds a billable previous month — the UI half
necessarily marks *today*, which generation correctly refuses to bill).

**~~Known gap (slice 1): no in-app merge~~ — CLOSED 2026-07-26.** A parent who self-registers
before being invited no longer strands a duplicate: Add Child checks the roster first and
offers a masked candidate card, both claim answers file a request for the **admin** to
decide, and duplicates that already exist are flagged on the Students page and folded
together by `merge_students()`. See PRD §7.18 and `verify-parent-claim.mjs`. The old
SQL workaround is no longer the answer.

### Prepaid packages flow (PRD §7.16)
Packages are **dormant until a product exists** — with no category or product, every
family bills ad hoc exactly as before. To switch them on locally:

1. Admin → **Packages** → create a **class category**, then a **product** (N lessons,
   a locked rate, valid M months, scoped to that category).
2. Admin → **Classes** → tag the relevant classes with that category.
3. Parent app → **Billing → Packages** → request the package → **PayNow** screen shows
   the *requested* product's price.
4. Admin → **Packages** → confirm the pending request → it becomes **Active**.
5. Mark attendance, then generate invoices: the engine draws the balance down **at the
   package's locked rate**, at invoice time (never at marking time).

The parent card and the admin tables both read live balances from the
**`package_live_balances()`** RPC — the only derivation of pending draws. Don't
recompute "lessons left" in TypeScript. The admin students **"Package running low"**
filter uses the per-tenant `tenants.low_package_lessons` threshold; families with no
package are never "running low", they're ad hoc.

There's a UI driver that walks this whole flow end to end across both apps:
`.claude/skills/run-ui-playwright/drivers/verify-packages.mjs` (+ `fixtures-packages.sql`).

### Invoke the function directly (faithful test, no UI)
```bash
# Manual generation for a chosen month
curl -s -X POST http://127.0.0.1:54321/functions/v1/generate-invoices \
  -H "Authorization: Bearer local-dev-cron-secret" \
  -H "Content-Type: application/json" \
  -d '{"mode":"manual","force":true,"billing_month":"2026-07"}' | python3 -m json.tool

# Simulate the daily cron (auto mode, respects the on/off switch)
curl -s -X POST http://127.0.0.1:54321/functions/v1/generate-invoices \
  -H "Authorization: Bearer local-dev-cron-secret" \
  -H "Content-Type: application/json" \
  -d '{"mode":"auto","billing_month":"2026-07"}' | python3 -m json.tool
```

### Peek at the database from the terminal
```bash
docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -c \
  "SELECT billing_month, gross_amount, net_amount, status FROM invoices;"
```
(Or just browse in Studio → http://127.0.0.1:54323.)

### Local phone fixtures after an in-place upgrade

A fresh seed includes `private.seed_legacy_phone`. If you applied `20261220000400` to an older seeded local database with `supabase migration up`, install just this test helper before running database or UI tests. This preserves existing test rows. Never install it on a hosted database.

```bash
sed -n '/^CREATE OR REPLACE FUNCTION private.seed_legacy_phone/,/^REVOKE ALL ON FUNCTION private.seed_legacy_phone/p' supabase/seed.sql | docker exec -i supabase_db_SwimSync psql -X -U postgres -d postgres -v ON_ERROR_STOP=1
```

### Running the tests

Before a billing release run [the comparison](docs/TESTING.md#release-billing-comparison)
from the published candidate branch. It uses disposable GitHub runners and leaves this Mac’s database alone.

Integration tests for the billing/credit engine. **Prereq:** the local stack is
running (`supabase start`). Two suites:

```bash
# 1. Database tests (pgTAP) — credit-note trigger, RLS isolation, constraints.
supabase test db

# Phone enforcement and historical fixtures on the local seed stack
scripts/test-contact-contract.sh

# 2. Function tests (Deno) — generate-invoices billing math + credit ledger + package
#    drawdown, plus the invoice- and package-email builders/senders + orchestration.
#    test.sh exports SERVICE_ROLE_KEY from `supabase status` and runs deno test. (Local
#    generation sends no emails unless RESEND_API_KEY is set in supabase/functions/.env
#    — leaving it blank is expected.)
supabase/functions/generate-invoices/test.sh
```

> **Run the Deno suite twice** after touching the engine. A completing run **seals** its
> billing month, so leaked state makes a second run short-circuit on `already_complete` —
> passing once proves nothing (CI runs it twice, §7.15).

The frontend suites need no stack: `cd SwimChapterAdmin && npm test` (vitest) and
`cd SwimChapterApp && npm test` (jest-expo). Current counts live in `docs/TESTING.md` §5 — and by
its own rule, **the test runner is the fact and the prose is the hint**.

Each test seeds its own data and rolls back / tears down, so they leave the DB as
they found it. See `supabase/tests/*.test.sql` and
`supabase/functions/generate-invoices/core.test.ts`.

### Phone tests (Android emulator and iPhone simulator)

```bash
scripts/phone-tests.sh android            # or: ios
scripts/phone-tests.sh ios --zone Pacific/Auckland add-child
scripts/phone-tests.sh android --zone another-day coach-week   # a zone where the date is not Singapore's now
```

They tap through the real app in Expo Go. As a parent (`add-child`, `pay`): add a child with the date picker, pay with the QR and save it.
As a coach (`coach-mark`, `coach-week`): mark yesterday's lesson, then check today, the week, and Cancel and confirm on the phone's own pop-ups.
The script checks the birthday and the marks in the database, and scans the QR on the screen and in the phone's photos. It needs the local
stack, and adds and deletes its own test school. Set up once:

1. Maestro (`https://docs.maestro.dev`) and Android Studio, with one emulator.
2. `xcodebuild -downloadPlatform iOS`.
3. Expo Go: run `npx expo start --android`, then `npx expo start --ios`, in `SwimChapterApp`.

Expo Go is wiped on the Android emulator it uses: `PHONE_AVD=<name>` picks another. The iPhone is a simulator of its own, *SwimSync phone tests*.
They run on this Mac only, not in CI.

---

## 5. Reset to a clean slate
```bash
cd /Users/kahhang/Documents/Code/SwimSync
scripts/db-reset.sh
```
Re-applies all migrations + `seed.sql`, then restarts kong and waits for auth (§7.44). **Wipes** the test data you created
(parents/children/attendance/invoices) but always restores the two seed
accounts and the seed class.

> **Not if anyone else is working.** One Postgres serves every worktree on the machine
> (`features/worktrees.md` #1, §7.55), so a reset rebuilds it from whichever branch happens to run it —
> a sibling session loses their state and will not know why, and a migration that exists only
> on someone's feature branch is gone from the database while the file still sits on disk.
> **To clean up after a driver, run that fixture's teardown instead:**
> ```bash
> docker exec -i supabase_db_SwimSync psql -U postgres -d postgres \
>   < .claude/skills/run-ui-playwright/drivers/fixtures-<name>-teardown.sql
> ```
> Every fixture has one and CI enforces it (`drivers/check-teardowns.sh`). Reset only when
> you are alone and want the migrations re-applied — and say so first if you are not sure.

---

## 6. Handy references
- `HANDOVER.md` — current build state, architecture, gotchas, next steps.
- `PRD.md` — product spec.
- `supabase/migrations/` — the database (source of truth).
- `.env.example` files — the shape of each project's env vars.
