---
name: run-ui-playwright
description: Launch and drive SwimSync's UIs end-to-end with Playwright (the SwimSyncApp Expo mobile app in web mode + the SwimSyncAdmin Next.js panel), driving the machine's installed Chrome. Use to run/screenshot the apps or confirm a change works in the real UI across parent/coach/superadmin roles — not just tests. Captures the Expo-web login/navigation/press quirks so a UI run is cheap.
---

# Running & driving SwimSync's UIs (Playwright + Chrome)

Two apps: **SwimSyncApp** (Expo / React-Native, driven in **web** mode) and
**SwimSyncAdmin** (Next.js). We drive them with `playwright-core` against the
**installed Google Chrome** (`channel: "chrome"`) so there's no Chromium
download. This skill captures the non-obvious mechanics — especially for the
Expo/RN-web app — so you don't re-derive them.

## 0. Prereqs (must already be up)

- Docker Desktop running + local Supabase stack: `supabase start` (from repo
  root). API at `http://127.0.0.1:54321`, Studio at `:54323`.
- For anything that generates invoices, serve the edge function:
  `supabase functions serve generate-invoices --env-file supabase/functions/.env --no-verify-jwt`
- See `LOCAL_DEV_GUIDE.md` / `HANDOVER.md` for the full local setup.

## 1. Start the dev servers (background)

```bash
# Admin (Next.js) → http://localhost:3000
cd SwimSyncAdmin && npm run dev
# Mobile (Expo web) → http://localhost:8081  (Metro compiles on first request)
cd SwimSyncApp && npx expo start --web
```

At startup record each owned listener's port, PID, command, start time and exact
physical app directory in the private checkpoint or WORKTREE.md. Use `lsof -nP -iTCP -sTCP:LISTEN`,
`ps -p <pid> -o lstart=,command=` and `lsof -a -p <pid> -d cwd`. Exclude secrets.
Never claim an existing listener. Recheck all fields at shutdown.

Readiness: admin returns 307 (redirect to /login) once ready; Expo returns 200
on `/`. Poll with `curl -s -o /dev/null -w "%{http_code}" <url>`.

## 2. Install the driver (once)

```bash
cd .claude/skills/run-ui-playwright/drivers && npm install   # installs playwright-core
```

`drivers/lib.mjs` holds the reusable helpers; import it from a small script per
flow. `channel: "chrome"` uses the installed Chrome — no `playwright install`.

To run **every** driver the way nightly CI does (reset → kong restart → fixture →
driver, per driver): `drivers/run-all-drivers.sh` — but **never beside a sibling
worktree**; it resets the shared database repeatedly. `--only <name>` runs one.
**The full sweep — and dispatching or re-running the CI nightly — happens only when the user
explicitly asks** (CLAUDE.md → Conventions). `--only` for verifying a change needs no ask.

## 3. Seed logins (from supabase/seed.sql)

| Role | Email | Password | Lands on |
|------|-------|----------|----------|
| Platform admin | `superadmin@swimsync.test` | `password123` | admin `/platform` — and is **REFUSED every tenant page** (RequiresTenant unmounts them) |
| Tenant admin + coach | `coach@swimsync.test` | `password123` | admin `/dashboard` (tenant pages) or app `/schedule` |
| Parent | self-register in app, or seed an `auth.users` row with `raw_user_meta_data.role='parent'` (`password123`) | | app `/home` |

> **A driver for a tenant admin page logs in as `coach@swimsync.test`, never
> `superadmin@`.** superadmin@ became the cross-tenant platform admin when the roles
> split (2026-07-19); six drivers kept using it for tenant pages and every one was
> silently dead until the first CI sweep (2026-08-05) caught them.

## 4. Drive it — Expo-web gotchas (READ THIS)

These cost time to rediscover:

1. **Login button vs heading collision.** The login screen has a "Sign In"
   *heading* and a "Sign In" *button* with identical text. Use
   `page.getByText("Sign In").last()` (button is last). Email field:
   `getByPlaceholder("you@email.com")`; password: `input[type="password"]`. `loginExpo()` does all of this.
2. **Auth persists across reloads, the store does not.** Session lives in the
   Zustand store (in-memory), but the root `_layout` rehydrates it on launch
   from Supabase's persisted session (localStorage). So a full-page
   `page.goto(...)` reloads and *rehydrates* — fine — but there's a brief
   window where a protected screen bounces to `/login`; retry the goto (see
   lib). Prefer **in-app navigation** (click links/cards) which keeps the store
   alive and never reloads.
3. **Deep-linking to a nested stack screen is unreliable.** Navigating straight
   to `/classes/<id>/attendance?...` can resolve the URL back to the stack's
   initial route (`/schedule`) with the target rendered off-screen. **Navigate like
   a user instead:** tab bar link → card → row. Tab bar exposes real client-side
   links: `a[href="/classes"]`, `/schedule`, `/pay`, `/settings`.
4. **Press RN-web touchables with `pressByText()` or `tap()`, not `.click()`.** `TouchableOpacity` renders with
   overlay siblings, so a normal click times out ("subtree intercepts pointer events"), and
   `click({ force: true })` lands on the stale screen on top. `check-driver-locators.sh` refuses the forced click.
5. **`Alert.alert` is a no-op on RN-web** — no dialog appears, so don't wait for
   one to confirm a save. The DB write happens before the alert; assert against
   the DB (or the next screen) instead. A `page.on("dialog", d => d.accept())`
   handler is still harmless to keep.
6. **Both stacked screens are in the DOM.** Native-stack keeps the previous
   screen mounted under the current one, so `document.body.innerText` shows
   both. Assert on text unique to the target screen.
7. **`getByText` AND `getByRole`'s `name` both match SUBSTRINGS, so short button labels
   collide.** `getByRole("button", { name: "WhatsApp" })` clicked the "WhatsApp
   *reminders*" queue button above the table (2026-08-02) — pass `exact: true` there too.
   `getByText("Edit")` also matches **"Credit Balance"** — "Cr-*edit*-". Pairing
   that with `.last()` clicked the balance label instead of the button, and the
   driver reported "the form did not open", which sent me hunting a routing bug
   that did not exist. Use `{ exact: true }` for short labels, and when a tap
   seems to do nothing, print `await page.getByText(X).count()` and each match
   before assuming the app is at fault.
8. **A new route file needs Metro restarted**, and **direct URL navigation to a
   nested screen does not work at all** — `/home/add-child` redirects to
   `/home` even though the route is fine (gotcha 3). So "the URL redirected"
   is NOT evidence that a route is missing. Navigate by tapping, and compare a
   known-good route against the new one before concluding anything.
9. Viewport: use a mobile viewport (`{ width: 420, height: 900 }, isMobile:true`)
   for the Expo app — **except for coach marking**, which needs the default
   desktop viewport, an in-app tap to reach the screen, and `pressByText`: on
   the mobile viewport the status buttons render but a press does nothing
   (`features/drivers.md` Gotchas 13). A benign `pageerror` about "Cannot
   manually set color scheme" appears — ignore it.

## 5. Drive it — Admin (Next.js)

Standard web app, no RN quirks. Login: `input[type="email"]`,
`input[type="password"]`, `button[type="submit"]`. Then `page.goto` any admin
route (`/credit-notes`, `/dashboard`, `/invoices`, …). Screenshots render fine.

## 6. Always look at the screenshot

Dump `document.body.innerText` for assertions AND `page.screenshot(...)`, then
actually open the PNG — a blank frame means the bundle didn't hydrate.

## Worked example — the credit-note flow (all three roles)

`drivers/example-credit-note-flow.mjs` walks the full loop: coach edits a past
invoiced session (Classes → roster → session → Absent → Save, which fires the
credit-note trigger) → assert the note in the parent Billing→Credit Notes tab
and the admin Credit Notes page → generate the next month → assert "Credit
Applied" on the parent invoice. It is a walkthrough, **not** a template: it posts
to the engine by hand and is not in the suite.

## Writing a new driver

Copy **`drivers/_TEMPLATE.mjs`** to `drivers/verify-<name>.mjs` (and, if the seed
lacks your rows, `drivers/_TEMPLATE-fixture.sql` to `fixtures-<name>.sql` plus a
`fixtures-<name>-teardown.sql`). `check-driver-clock.sh` holds the template to
every rule below, so it is always a correct starting point.

**The clock contract** — `run-all-drivers.sh --now '<past ts+08>'` replays one
moment across the browser, PostgREST, the driver's SQL, the fixture and the
engine. A driver keeps that only if it reads "now" exclusively through `lib.mjs`:

| Need | Use | Never |
|---|---|---|
| now / today in Node | `nowSg()` / `todaySg()`, `addDaysIso(iso, n)` | `new Date()`, `Date.now()` |
| now / today in SQL (driver or fixture) | `app_now()` / `app_today()` via `sql(q)` | `now()`, `CURRENT_DATE`, `'today'` |
| a browser / context | `launch()` — its browser pins every context it makes | `chromium.launch()`, a `playwright` import |
| a fake time | the runner's `--now` | `clock.install`, `setFixedTime`, `setSystemTime` |
| a date label | `sgLabel(iso)` / `sgMonthLabel(ym)` | `toLocaleDateString`, `to_char(…,'Mon')` |

- The header carries **`// clock: pinnable`** in its first 40 lines, exactly.
  (`// clock: own-literal` is a closed list of three drivers that pin their own
  literal world; a fourth is CI red.) A driver with no marker is CI red.
- A line that must read the REAL clock (elapsed timing, a REAL-TIME window such
  as an invitation expiry, §6af) ends with `// clock-real: <why>` /
  `-- clock-real: <why>`.
- `lib.mjs` refuses to import on a half-pinned stack: `DRIVER_NOW` set but the DB
  not pinned, or a stale pin with no `DRIVER_NOW` (`scripts/clock-unpin.sh`).
- **Before the first commit, run it once pinned** at a past moment —
  `run-all-drivers.sh --only <name> --now '2026-10-01 07:59+08'` — as well as
  unpinned. CI proves the code reads the clock correctly; only a pinned run
  proves the behaviour.
- Check locally: `drivers/check-driver-clock.sh` (and the other `check-*.sh`).

## Reference: reusable helpers

`drivers/lib.mjs` exports `launch()`, `loginExpo(page, email, pw)`,
`loginAdmin(page, email, pw)`, `tap(locator, label)` (waits for exactly one visible match, then presses),
`gotoAuthed(page, url)` (goto with login-bounce retry), and `dumpText(page)`;
the clock — `nowSg()`, `todaySg()`, `addDaysIso()`, `pinBrowser(context)`, `PIN`;
`sql(q)` (one statement as `postgres`, trimmed `-At` output); and the date labels
`sgLabel()` / `sgMonthLabel()`.

## Integrated local checks

For multi-commit low-risk parallel-build app batches only (singletons and driver edits use the ordinary procedure), hold exclusive resources and a frozen clean checkout.
Check local targets, correct ports and serving checkout, edge functions and bundle
identity per HANDOVER §9. Never use an isolated clone to infer exclusive DB ownership.

1. Use the private PICKS directory from [project constraints](../parallel-build/project.md).
   From repo root set BASE to the full verified batch parent SHA. For a grouped release
   use the fetched origin/main merge base. Compare retained per-slice online selections
   with `node scripts/check-batch-drivers.mjs "$BASE" union "$PICKS"`. It replays each commit
   without nightly through the existing selector and compares with today's online set.
   Require all retained drivers too. Missing historical picks block consolidation. Keep mapping, driver and fixture changes separate.
2. The official runner replaces the tree record even on a different base. Before running,
   check the existing record under the Git common directory in swimsync-drivers for this
   tree. If release verification already began, stay on the release base and revalidate
   that complete range. Never overwrite release evidence with a narrower local run.
   For a valid union of at most 15 drivers run
   `scripts/run-change-drivers.sh --batch-picks="$PICKS" "$BASE"` once on the integrated
   tip. The runner adds retained drivers to the online selection before its normal
   bundle and ownership checks. A single failed driver prevents a complete record.
   Run `node scripts/check-batch-drivers.mjs "$BASE" check "$PICKS"` and repeat the
   union query. Require the same sets, nightly ID, base, HEAD and tree throughout.
   Inspect actual passes against every
   retained name and floor. Open each changed screen's PNG, inspect states and record
   assertions per slice. Preserve pinned and unpinned proof for new drivers.
3. On failure stop acceptance. Inspect screenshots and logs first. A focused --only
   replay diagnoses. After correction rerun the full required selection and inspection.
   Never combine partial passes. Repeat after drift, including a new scheduled nightly during the run. Never edit records.
4. A refusal, unresolved coverage gap, trailer, merge or over-cap blocks automatic consolidation.
   If an older record lacks any retained pass, rerun the complete union. Never fill
   gaps by editing records. Split over-cap batches at dependency-safe commit boundaries.
   Use a clean private integration branch in the same exclusive checkout per contiguous
   group. Start from the earliest tip and advance in order, keeping servers on the
   correct revision. Set BASE to the first commit’s parent in each group. Keep original
   picks by SHA. Record base, tip, tree, nightly, checks and screenshots separately.
   Singletons follow ordinary gates. Rerun integrated suites and verification at the
   final tip. Group records never replace final release evidence.
   For an already authorised grouped
   release still run the complete outgoing runner and inspect its actual record.
   Require separate verified groups before release if the union cannot run. Never
   override a refusal or substitute manual passes for the official record. Keep normal singleton
   and release cap rules, nightly reds, user-only driver choices and waiver rules.
   An over-cap record means deferred coverage. Never describe it as a full pass.
