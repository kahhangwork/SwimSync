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
2. **A nightly is labelled in UTC and runs in SGT (§7.122).** The schedule `17 19 * * *` runs at 03:17 SGT the next
   day, so a run labelled 2026-08-08 saw Sunday 2026-08-09. Drivers compute dates in SGT. Date a nightly by its SGT
   run day, with the UTC label in brackets, in issues and in `HANDOVER.md`.
3. **Auth-link drivers need Expo on exactly :8081 (§7.268).** Only that origin is in `additional_redirect_urls`;
   GoTrue silently swaps an unlisted `redirect_to` for `site_url`. `verify-app-auth.mjs` throws naming the port.
