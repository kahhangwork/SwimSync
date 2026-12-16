# Proving a test or check

## What it is

How a test, a static check or a UI driver is shown to catch the mistake it exists for: the red proof required
before it counts (CLAUDE.md, §7.25). The suites themselves: `features/pgtap.md`, `features/drivers.md`,
`docs/TESTING.md` §5.

## How to reach it

- App and engine sabotage: a detached scratch worktree (`git worktree add --detach`), never a commit.
- SQL sabotage: inside the test file's own transaction (`features/pgtap.md`).
- Static checks: each `check-*.sh` carries a canary that must fire on every run (`features/shell.md`).
- One mutation, judged: `scripts/mutate.sh <file> <old> <new> --want "<test name>" -- <command>`. It refuses a dirty
  file or a live dev server, restores from HEAD, runs Deno with `--no-check`, and calls it KILLED only when the named
  test fails.

## How to drive it

- Break the guarded code, run the one test, read the red; restore; run it green. Record the command and the red
  output where the change is tracked.

## Gotchas

1. **A boundary case is worth something only where the two answers disagree (§7.105).** `'2025-12-31 23:30+08'`
   passes under the UTC-year bug; `'2026-01-01 00:30+08'` is red on it. Before writing a boundary case, name the
   value that would differ if the guard were wrong. In SGT, 00:00–08:00 differs on the date and 1 January on the year.
2. **A check lies two ways: prove it red on the mistake AND green on a benign edit (§7.231).** A false red lands on
   the line most likely to be edited (`enable_confirmations = false # do not change`), and a pattern's hole hides
   where its anchor is absent. Strip comments before scanning; mutate both ways.
3. **A check passes vacuously when its precondition never held, or was erased by an earlier step (§7.330).** Assert
   the precondition as its own check (`package_draw_at_marking.test.sql` 26b), and gate "came back to X" on having
   left X.
4. **A component test that presses nested text proves nothing about a driver (§7.286).** RNTL's `fireEvent.press`
   on a `Text` bubbles to the handler; a real RN-web click on that child does not always reach the Pressable, which
   is why drivers use `pressByText`.
5. **A codemod run over the whole tree rewrites the tests that pin the old names (§7.377).** Exclude `**/*.test.*`,
   `__tests__/` and `drivers/`; a test is edited by hand, on purpose.
6. **A client-side filter that removes an option makes a driver's server-guard check unreachable, and it reports
   PASS (§7.139).** Assert the option is absent, reach the guard through a stale-tab race in a second page with both
   stale selections armed before the change, and assert the server's own sentence, not a shared prefix.
7. **A driver's absence check can pass for a second reason; order decides (§7.140).** `verify-coach-roster`'s NEEDS
   MARKING check passed with `sessions_i_am_main_on` dropped because the lesson was already marked. Run absence
   checks while the state still holds, and paste the measured sabotage signature into the driver header.
8. **A smoke driver's exact `h1` cannot tell a refusal from content (§7.245).** `/platform` renders the same title
   for both. A gate is proven by `verify-platform-admin-scope` / `verify-platform-admin` asserting refusal text,
   never by smoke.
9. **"State resets when you come back" passes vacuously through `page.goto` (§7.379).** A goto reloads every
   `useState`. Leave and return by client-side navigation (the sidebar links), assert first that the state changed,
   and make attribute helpers return a sentinel when the element is absent.
10. **An expected value from the code under test proves nothing.** `paynow.test.ts`'s payload and CRC strings come
    from independent generators and the published check vector, never from `buildPayNowPayload`'s own output. When
    adding a case, name the independent source the expected string came from.
11. **`scripts/lib/trigger-fill.sql` proves an assignment exists, not that it is unconditional.** It counts only an
    enabled (`O`/`A`) `BEFORE INSERT` row trigger with no `WHEN`, after stripping comments and literals, and
    ignores `NEW.col := NULL`. An `IF TG_OP = 'UPDATE'` branch still matches, so the overrides entry's citation of
    the body is the real proof. Known false greens: `:= (NULL)`, `:= CAST(NULL …)`, text inside `E'…\'…'` or
    `$tag$…$tag$`, nested `/* /* */ */`. Known false reds: `NEW.c = 1`, `'--'` inside an earlier string. Fix the
    entry or the trigger, never the file.
12. **Engine fixture steps that look like padding are not.** In `credit-note-emails/test/core.test.ts`, two scenarios
    are torn down with `allSettled`: sequential awaits skip the second when the first throws, and the leaked tenant
    breaks `tenant_isolation`. In `guestOnlyClass.test.ts`, class 2 is completed so that only the guest class can
    block; assert WHICH class is in `blocking`, not just `sealed === false`. `teardown()` in `helpers.ts` deletes
    billing rows first, bookings before classes, and by tenant: a leaked tenant is billed by every later all-tenant run.
