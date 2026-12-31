# Driver text assertions

## What it is

How a UI driver reads and matches the words on a screen: `getByText`, `innerText`, `textContent` and regexes over
page text, in `.claude/skills/run-ui-playwright/drivers/verify-*.mjs`. The general driver map is
`features/drivers.md`.

## How to reach it

- Shared readers in `lib.mjs`: `visibleText`, `dumpText`, `untilText`, `pressByText`, `pressByTextMatch`.
- Locator rules enforced in CI: `check-driver-locators.sh`.

## How to drive it

- One driver: `run-all-drivers.sh --only <driver>`. It resets the local DB first.

## Gotchas

1. **A copy change breaks any driver asserting that string, and a pluralised verb is the case a substring regex
   misses (§7.223).** "1 child needs a level" broke `/need a level/i`. Before changing a user-visible string, grep
   the whole repo for it, and write the regex to tolerate the inflection it is not asserting (`/needs? a level/`).
   A deploy record quoting the old string is not a call site: it records what was served that day.
2. **`innerText` applies CSS `text-transform` (§7.362).** An admin `<Th>` is `uppercase`, so it reads "WHO CAN USE
   IT". Match headers with `/…/i` or read `textContent`, which returns the source text. Body cells are not
   transformed. No check: about 380 `innerText` reads exist and almost all read body text.
3. **An absence check looks for the phrase, never a bare word a fixture name can carry (§7.388).** "A claimed
   invoice never reads Overdue" failed on a correct page because the fixture business is "Overdue Driver Swim".
   Assert the absence of the rendered phrase (`was due`), and name fixture rows so they cannot contain the words
   under test.
4. **A row's `innerText` no longer holds everything the row knows (2026-12-20).** Detail sits behind an info button or
   "+N more" and is not in the DOM until pressed: a second class, a second child, an extension, a refund. Read it with
   `cellDetails(row)` (`drivers/cell-details.mjs`). An ABSENCE check on the row alone passes for the wrong reason.
5. **The App screen you left stays mounted, so `document.body.innerText` holds it too (§7.10, §7.98).** React
   Navigation keeps every visited screen in the DOM; a regex on page-wide text can match the previous screen's copy
   (`verify-stale-screen`'s `/today\s*·/i` matched Schedule's `TODAY · <date>`). In an App driver, read
   `visibleText(page)` from `lib.mjs` and assert on strings unique to the target screen. A helper that walks up the
   DOM presses only when exactly one match remains; `pressByText` filters to the visible screen unless given
   `includeHidden`. No check: about 200 `body.innerText` reads exist, most in Admin drivers or on fresh loads, where
   they are correct.
6. **A RegExp reused across elements carries `lastIndex` when it has `g` or `y`.** `.test()` resumes mid-string and
   skips about every other match, silently. `lib.mjs`'s visible-match counter rebuilds the pattern with
   `flags.replace(/[gy]/g, "")`; keep that whenever a caller's pattern is run more than once.
7. **A whole-body regex can pass on a row the driver does not own (§7.228).** `/SWIM-[A-Z2-9]{4}/` over the page matched
   the seed's `SWIM-TEST`. Scope the assertion to the element the action produced, and print what was observed, never a
   success wording, in the failure detail. **A success toast carries the school or child name too** ("You've joined
   <school>.", "<child>'s profile has been updated."), so a page-wide check for that name passes on the toast alone.
   Scope it to the section or heading that should show the name.
