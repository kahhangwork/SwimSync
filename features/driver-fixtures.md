# Driver fixtures

## What it is

The SQL that seeds what a UI driver needs: `fixtures-<driver>.sql` loads it and `fixtures-<driver>-teardown.sql`
removes it, both in `.claude/skills/run-ui-playwright/drivers/`. The general driver map is `features/drivers.md`.

## How to reach it

- `run-all-drivers.sh` resets the database, loads the driver's fixture, runs the driver, and moves on.
- Static checks in CI's `repo-invariants`: `check-teardowns.sh`, `check-fixture-ids.sh`, `check-fixture-limit.sh`.
- `check-fixture-roundtrip.sh` (CI `backend-tests`): every fixture loads, loads again without adding rows, owns
  only its own rows on a stack of siblings, and tears down clean, at a 07:59 pin and at noon on seven weekdays.

## How to drive it

- All fixtures: `check-fixture-roundtrip.sh`. One: `--only <driver>`. At a moment: `--now '<ts>+08'`.
- One driver with its fixture: `run-all-drivers.sh --only <driver>`. It resets the local DB first.

## Gotchas

1. **A re-load is not a reset: a driver that changes a fixture row must have that change undone (§7.113, §7.196).**
   `ON CONFLICT (id) DO NOTHING` keeps whatever a killed or earlier run wrote (`verify-class-deactivation` retired
   a class and died; `verify-admin-lesson-detail` raised a capacity that `verify-admin-calendar` then read). Write
   the fixture `ON CONFLICT (id) DO UPDATE SET <the columns the driver changes>`, and restore them in the driver's
   `finally`. `run-all-drivers.sh` resets before every driver, so this bites a direct `node verify-….mjs` run and
   a killed run. No check: a driver changes most rows through the UI, which no static scan can see.
2. **A teardown keyed on ids misses rows an RPC created (§7.132).** `assign_session_coach()` and every marking path
   create `lesson_sessions` the fixture never named; an id-keyed teardown left two orphan lessons. When the
   surface under test can create rows, scope the teardown to `(class, month)`. The round trip cannot see it: the
   orphans come from the driver, not the fixture.
