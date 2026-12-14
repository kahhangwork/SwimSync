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
4. **A second line in a table cell breaks an exact `getByText` on its value (§7.400).** Playwright matches the
   smallest element whose own text is the string; a `<Td>` holding `18 Dec` plus a child `<div>moved from …` no
   longer has `18 Dec` as its own text. When a cell gains a sub-line, wrap the value in its own `<span>`.
