# UI drivers

## What it is

End-to-end Playwright drivers for both apps: `verify-*.mjs` drives a flow, `fixtures-*.sql` seeds the rows it needs on
the local stack, and each fixture has a teardown. Shared helpers live in `lib.mjs`. Coverage per driver:
`docs/TESTING.md` §5. Running and seed logins: `LOCAL_DEV_GUIDE.md` and the `run-ui-playwright` skill.

## How to reach it

- Directory: `.claude/skills/run-ui-playwright/drivers/`.
- Static checks on drivers and fixtures: the `check-*.sh` scripts there, run by CI's `repo-invariants` job.
- Fixture round trip (load, own rows, tear down clean): `check-fixture-roundtrip.sh`, run by CI's `fixture-roundtrip` job.
- Which drivers reach a route: `driver-routes.tsv` there, kept current by `scripts/check-driver-routes.sh` (`--write`).
  `drivers` open the route by URL or link; `named` only mention its path, so read the driver before crediting it.

## How to drive it

- Apply [Local UAT](../01_SESSION_WORKFLOW.md#local-uat) first. A targeted
  `run-all-drivers.sh --only <driver>` resets the local DB.
- `scripts/browser-tests.sh <name>…` runs 1 to 15 drivers on GitHub or this Mac (`--default`, `--on`). The GitHub path uses no
  local database. A branch without that script must merge `main` first, because GitHub runs the branch's own workflow.
- `scripts/drivers-for-change.sh` previews suggestions and `scripts/run-change-drivers.sh`
  runs a selection on a committed tree. A mapping gap does not require a browser run.
- If the preview covers the full suite, the change runner refuses it. Use `run-all-drivers.sh --only <name>` for a single diagnostic or seek explicit full-sweep authority. Each successful selection writes its own report with the base, tree and warnings. Use the path printed by that run.
- An unmapped change warns during attended use. In the unattended loop the selector exits 1 for that gap and `scripts/run-change-drivers.sh` returns 2. Read stderr because usage and infrastructure errors also return 2. Both scripts return 3 for an overnight limit skip.
- All drivers: the nightly (`ui-drivers.yml`) or `run-all-drivers.sh` with no `--only`. Both run only on the user's
  word (CLAUDE.md).
- Add or remove a check: change the driver's row in `driver-check-floors.tsv` in the same commit. The runner fails a
  driver that passes fewer checks than its floor; `check-driver-floors.sh` (CI) fails a driver with no row.

## Gotchas

2. **A nightly is labelled in UTC and runs in SGT (§7.122).** The schedule `17 19 * * *` runs at 03:17 SGT the next
   day, so a run labelled 2026-08-08 saw Sunday 2026-08-09. Drivers compute dates in SGT. Date a nightly by its SGT
   run day, with the UTC label in brackets, in issues and in `HANDOVER.md`.
3. **Auth-link drivers need Expo on exactly :8081 and the admin on exactly :3000 (§7.268).** Only those origins are in
   `additional_redirect_urls`; GoTrue silently swaps an unlisted `redirect_to` for `site_url`. `verify-app-auth.mjs` throws naming the
   port; `verify-admins` and `verify-tenant-provisioning` only go red on their `/accept-invite` check, on `main` as well.
5. **A mutually exclusive pair is asserted both ways (§7.74).** For two states that mean opposite things ("No
   lessons marked yet" / "No lessons have taken place yet"), assert the expected one present AND the other absent,
   after asserting the selected entity's name is on screen, and say which of the two failed
   (`verify-attendance-guard.mjs`).
6. **A deep link into another role's area, `/login` or `/` still lands on the landing tab (§7.237).** Own-area deep
   links stay put since §7.254. Anything else is replaced by the landing route and the requested screen stays mounted
   but hidden: reach a nested-stack screen by pressing the always-visible tab-bar label, then into the stack, and poll
   for the render (up to ~10 s, session-keyed effects).
7. **`accessibilityRole="button"` renders a `<button>`, which has no `tabindex` (§7.367).** A driver locating a
   control by `[tabindex="0"]` or by `getByRole` stops finding it once the role is added. Before giving an existing
   control the role, grep the drivers for those locators near it, not only for its `testID`. The `disabled` half is
   checked by `SwimChapterApp/lib/rnWebScreens.drift.test.ts`.
8. **The coach's Today and Week show one lesson in more than one place (§7.267).** Find it by its id, never by its class name:
   `openCard()`, `openWeekDay()`, `markChild()` and `saveMarks()` in `lib.mjs` scope to `lesson-card-`, `lesson-row-` or `done-row-<class>-<date>`.
   `check-driver-locators.sh` refuses `.last()`/`.nth()` and `pressByText(…, N≠0)`, but a `pressByText` on its first match is invisible to it.
9. **To fake a slow cold hydrate, never rewrite or `setTimeout`-wrap the Expo bundle (§7.273).** Metro registers a
   bogus `./login` entry and dies with `UnableToResolveError`, so every later driver fails; restart Expo after any
   such proof. `page.route` delaying the bundle is absorbed by `domcontentloaded`. Slow the `_rsc` request for admin
   races instead.
10. **A crushed admin column turns `verify-admin-table-geometry` red (§7.71).** `w-full` on a cell is a preferred width,
    so when `w-px whitespace-nowrap` columns over-subscribe a table the grown column absorbs the shortage (Classes at
    1600px: `Class Name` at 110px). The fix is a floor: keep the column `nowrap`, or use `Table.tsx`'s `wrap`, which has one.
12. **"Signed in" means on the app's origin, not merely off `/login`.** A fresh page is `about:blank`, whose path
    also does not end in `/login`, so a path-only check declared victory before navigating and skipped the whole
    login (two drivers red, 2026-08-05). `lib.mjs`'s authed test compares `origin` to `EXPO` first.
13. **A coach marking driver runs at the desktop viewport, reaches the screen by tapping, and presses with
    `pressByText`.** At the 420-wide mobile viewport, or on a deep-linked marking screen, the status buttons render
    but a press does nothing ("Not marked" stayed at 2 after a normal and a forced click, `verify-coach-roster`).
    A Playwright click on `getByText` lands on the Text child and is swallowed; `pressByText` dispatches on the
    Pressable. Every marking driver (`verify-bulk-setall`, `verify-unmarked-lessons`, `verify-coach-roster`) does
    all three. `run-ui-playwright/SKILL.md`'s mobile-viewport default does not apply to marking.
