# UI drivers

## What it is

End-to-end Playwright drivers for both apps: `verify-*.mjs` drives a flow, `fixtures-*.sql` seeds the rows it needs on
the local stack, and each fixture has a teardown. Shared helpers live in `lib.mjs`. Coverage per driver:
`docs/TESTING.md` §5. Running and seed logins: `LOCAL_DEV_GUIDE.md` and the `run-ui-playwright` skill.

## How to reach it

- Directory: `.claude/skills/run-ui-playwright/drivers/`.
- Static checks on drivers and fixtures: the `check-*.sh` scripts there, run by CI's `repo-invariants` job.
- Fixture round trip (load, own rows, tear down clean): `check-fixture-roundtrip.sh`, run by CI's `backend-tests` job.
- Which drivers reach a route: `driver-routes.tsv` there, kept current by `scripts/check-driver-routes.sh` (`--write`).

## How to drive it

- One driver: `run-all-drivers.sh --only <driver>`. It resets the local DB first.
- All drivers: the nightly (`ui-drivers.yml`) or `run-all-drivers.sh` with no `--only`. Both run only on the user's
  word (CLAUDE.md).

## Gotchas

1. **A fixture that back-dates an enrolment invents unmarked lessons (§7.103).** The engine expects a lesson on every
   class date from the enrolment start, and unmarked attendance blocks billing with no override. Enrol on the date of
   the lesson the fixture marks, so expected equals marked. Enrol from the marking floor only when the fixture is
   about the floor. No check catches this: `run-all-drivers.sh` resets per driver, and the round trip compares row
   counts. Fixtures that leave lessons unmarked on purpose (`fixtures-attendance-guard.sql`) make a "0 unmarked" check wrong.
2. **A nightly is labelled in UTC and runs in SGT (§7.122).** The schedule `17 19 * * *` runs at 03:17 SGT the next
   day, so a run labelled 2026-08-08 saw Sunday 2026-08-09. Drivers compute dates in SGT. Date a nightly by its SGT
   run day, with the UTC label in brackets, in issues and in `HANDOVER.md`.
3. **Auth-link drivers need Expo on exactly :8081 (§7.268).** Only that origin is in `additional_redirect_urls`;
   GoTrue silently swaps an unlisted `redirect_to` for `site_url`. `verify-app-auth.mjs` throws naming the port.
4. **The App screen you left stays mounted, so `document.body.innerText` holds it too (§7.10, §7.98).** React
   Navigation keeps every visited screen in the DOM; a regex on page-wide text can match the previous screen's copy
   (`verify-stale-screen`'s `/today\s*·/i` matched Schedule's `TODAY · <date>`). In an App driver, read
   `visibleText(page)` from `lib.mjs` and assert on strings unique to the target screen. A helper that walks up the
   DOM presses only when exactly one match remains; `pressByText` filters to the visible screen unless given
   `includeHidden`. No check: about 200 `body.innerText` reads exist, most in Admin drivers or on fresh loads, where
   they are correct.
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
   checked by `SwimSyncApp/lib/rnWebScreens.drift.test.ts`.
8. **On the coach Schedule, NEEDS MARKING repeats DONE's text (§7.267).** Press a DONE-section card through
   `pressAfterDone()` (`verify-cancel-lesson.mjs`): it keeps matches after the "DONE" heading in document order and
   presses only when exactly one remains. `check-driver-locators.sh` refuses `.last()`/`.nth()` and `pressByText(…, N≠0)`, but
   a `pressByText` on its first match is invisible to it.
9. **To fake a slow cold hydrate, never rewrite or `setTimeout`-wrap the Expo bundle (§7.273).** Metro registers a
   bogus `./login` entry and dies with `UnableToResolveError`, so every later driver fails; restart Expo after any
   such proof. `page.route` delaying the bundle is absorbed by `domcontentloaded`. Slow the `_rsc` request for admin
   races instead.
10. **A crushed admin column is reported, not asserted (§7.71).** `w-full` on a cell is a preferred width, so when
    `w-px whitespace-nowrap` columns over-subscribe a table the grown column absorbs the shortage (Classes at
    1600px: `Class Name` at 110px). `verify-admin-table-geometry` prints every column under 80px as FYI; read that
    list after changing a table's column classes. Keep such a column `nowrap` so its min-content is a floor.
11. **A RegExp reused across elements carries `lastIndex` when it has `g` or `y`.** `.test()` resumes mid-string and
    skips about every other match, silently. `lib.mjs`'s visible-match counter rebuilds the pattern with
    `flags.replace(/[gy]/g, "")`; keep that whenever a caller's pattern is run more than once.
12. **"Signed in" means on the app's origin, not merely off `/login`.** A fresh page is `about:blank`, whose path
    also does not end in `/login`, so a path-only check declared victory before navigating and skipped the whole
    login (two drivers red, 2026-08-05). `lib.mjs`'s authed test compares `origin` to `EXPO` first.
13. **A coach marking driver runs at the desktop viewport, reaches the screen by tapping, and presses with
    `pressByText`.** At the 420-wide mobile viewport, or on a deep-linked marking screen, the status buttons render
    but a press does nothing ("Not marked" stayed at 2 after a normal and a forced click, `verify-coach-roster`).
    A Playwright click on `getByText` lands on the Text child and is swallowed; `pressByText` dispatches on the
    Pressable. Every marking driver (`verify-bulk-setall`, `verify-unmarked-lessons`, `verify-coach-roster`) does
    all three. `run-ui-playwright/SKILL.md`'s mobile-viewport default does not apply to marking.
