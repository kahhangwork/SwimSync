# Handoff — two driver checks that could pass on a toast

**Branch:** `test/driver-visible-checks` · **Base:** `origin/main` @ `4a4bb5f7` · **Closed:** 2026-12-31
**Commits:** `a3aa8d13`, then this file. Not merged: held until December is billed and the owner clears the hold.
**Shared resources:** no migration, no database rows, no ports, no dev servers.

## What changed

- `verify-join-code` needs the exact school name inside the "Coach or school" section, and waits for the join prompt to go
  while that section is on screen. Before, the toast "You've joined <school>." was enough.
- `verify-edit-child` needs the full new name in the page heading. Before, the toast "<child>'s profile has been updated."
  was enough.
- Check totals stay at 10 each. No app code changed and neither file is on the billing freeze list.

## Evidence

- Both drivers pass 10 of 10 on `a3aa8d13`: GitHub run 52977203283.
- Red proof, 16 of 16: GitHub run 52977166441 (logs kept 14 days). It ran the old and new lines against made-up screens.
  With the name only in the toast, the old checks stayed green and the new ones failed by name.
- The proof lived on `proof/driver-visible-checks` (`680b5ae5`), deleted at close. It was never meant to merge.
- Codex reviewed the change twice. One finding was fixed: the join prompt check had matched only the exact sentence.

## To graduate, from the root checkout on main

1. `HANDOVER.md`: a row for this branch under "Finished branches waiting for the hold". On landing, delete this file.
2. `features/driver-text.md`, gotcha 7: a success toast carries the school or child name, so a page-wide text check for that
   name passes on the toast alone. Scope the check to the section or heading.

Already sound, so no work is needed: the age, "form closed" and "gate is gone" checks failed on the intended mistake before this change.
