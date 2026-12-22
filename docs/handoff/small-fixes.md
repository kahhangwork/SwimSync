# Handoff: small fixes (worktree closed 2026-12-22)

For the next `/update-docs`, which writes these into the living documents and then deletes this file.

**Shipped:** v1.2.7, `a135f246`, on 2026-12-22. Admin and app only: no migration, no function. Both live bundles were checked for the new
text and the commit SHA. CI is green: https://github.com/kahhangwork/SwimSync/actions/runs/51096083519

| Commit | What |
|---|---|
| `9295c785` | The coach app names Settings → Invoices and PayNow |
| `19211a49` | Every job in `ci.yml` has a time limit: backend and fixtures 25 minutes, invariants and frontend 20, runtime identity 10 |
| `34f18192` | `check-driver-floors.sh` refuses a driver whose `EXPECTED_CHECKS` differs from its floor |
| `a135f246` | Coaches shows today's rate, with scheduled rates under it |

## BACKLOG.md
- Delete *Driver assertion floors*. Both floors were raised in `89442384`, before this work.
- Delete *A check that a browser test's two expected counts agree*.
- Delete *The coach app still points to the old PayNow place*.
- *Bulk database tests can stall CI*: the time limit is done. The pgTAP check and the candidate files remain.
- *"Current rate" can show a rate that hasn't started*: keep only what is left. The class drawer's shadow-rate check reads one page of rates.
  If Wages access is removed while Coaches is open, everyone still reads "Not on payroll" until a reload.

## PRD.md, the Coaches pay columns (about line 2014)
- Current rate and Shadow rate mean the rate for today in Singapore. Every scheduled rate is listed under it with its start date.
- A coach with only a future teaching rate reads "No teaching rate yet". One with only a shadow rate reads "No teaching rate". "Not on payroll"
  means no rate of any kind.
- A rate with more than 2 decimals is refused.

## docs/DEPLOYMENT.md
- Add the v1.2.7 record from the lines above.

## docs/TESTING.md §5
- Where it describes `check-driver-floors.sh`, add that a driver's own `EXPECTED_CHECKS` must equal its floor.

## Accepted, no work planned
- An untouched Coaches tab keeps yesterday's rate past midnight until something redraws it. The rate box
  fills in when it is opened, with today's rate, or the next one if none has started. A box left open past midnight keeps what it had.
- The count check does not catch `(EXPECTED_CHECKS) + 1`. That driver would still fail when run.

## Still to check
- `verify-enrolment-start` and `verify-coach-wages` have not run in a browser since these changes. The full run for admin release 4 covers both.
