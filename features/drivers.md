# UI drivers

## What it is

End-to-end Playwright drivers for both apps: `verify-*.mjs` drives a flow, `fixtures-*.sql` seeds the rows it needs on
the local stack, and each fixture has a teardown. Shared helpers live in `lib.mjs`. Coverage per driver:
`docs/TESTING.md` §5. Running and seed logins: `LOCAL_DEV_GUIDE.md` and the `run-ui-playwright` skill.

## How to reach it

- Directory: `.claude/skills/run-ui-playwright/drivers/`.
- Static checks on drivers and fixtures: the `check-*.sh` scripts there, run by CI's `repo-invariants` job.
- Fixture round trip (load, own rows, tear down clean): `check-fixture-roundtrip.sh`, run by CI's `backend-tests` job.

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
