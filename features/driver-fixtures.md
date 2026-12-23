# Driver fixtures

## What it is

The SQL that seeds what a UI driver needs: `fixtures-<driver>.sql` loads it and `fixtures-<driver>-teardown.sql`
removes it, both in `.claude/skills/run-ui-playwright/drivers/`. The general driver map is `features/drivers.md`.

## How to reach it

- `run-all-drivers.sh` resets the database, loads the driver's fixture, runs the driver, and moves on.
- Static checks in CI's `repo-invariants`: `check-teardowns.sh`, `check-fixture-ids.sh`, `check-fixture-limit.sh`.
- `check-fixture-roundtrip.sh` (CI `fixture-roundtrip`): every fixture loads, loads again without adding rows, owns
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
3. **A fixture must reset every row its driver's after-check counts, `audit_log` included (§7.281).**
   `verify-coach-remove-student`'s "one audit row" stayed green under a mutation that wrote none, on run 1's row.
   Delete the driver's own writes by entity id (never by a seed `actor_id`), and assert a precondition count before
   every write.
4. **Before dropping a constraint, ask what relied on it to fail (§7.127).** `one_active_enrolment_per_student`
   aborted §7.63's unscoped `CROSS JOIN`; its replacement lets it insert. Re-prove the dependent detector by
   sabotage: an unscoped `CROSS JOIN` on a class no sibling fixture touches must still fail
   `check-fixture-roundtrip.sh` on delta divergence.
5. **A fixture that back-dates an enrolment invents unmarked lessons (§7.103).** The engine expects a lesson on every
   class date from the enrolment start, and unmarked attendance blocks billing with no override. Enrol on the date of
   the lesson the fixture marks, so expected equals marked. Enrol from the marking floor only when the fixture is
   about the floor. No check catches this: `run-all-drivers.sh` resets per driver, and the round trip compares row
   counts. Fixtures that leave lessons unmarked on purpose (`fixtures-attendance-guard.sql`) make a "0 unmarked" check wrong.
6. **`clock.install()` cannot move `markable_floor()` (§7.226, §7.177).** It fakes the browser; the floor is Postgres. A
   fixture that must stay markable AND billable dates its lessons in LAST month (the last two Saturdays), and enrols
   just before the marked lesson. A "future" date is computed with an offset that cannot be 0: `6 - dow` is 0 on
   Saturday.
7. **One driver can run without a reset, but only on seed state (2026-12-23).** `run-all-drivers.sh --only` always resets. By hand: check the counts
   first (seed is 0 students, 1 class, 2 users; a lone "Wage Driver Kid" is left by `verify-coach-wages`), export `ANON_KEY` and `SERVICE_ROLE_KEY` from `supabase status -o env`, load the driver's fixture, run
   `DRIVER_HAND_RUN=1 node verify-<name>.mjs`, then its teardown. Leftover rows can fake a red (§7.118), and it doesn't replace the full run.
