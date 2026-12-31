# The eight rare billing cases

Branch `fix/billing-eight-cases`, 1 January 2027. **Not released.** All eight were real or had a real gap, and all eight are fixed on this branch.
One migration, `20270101000100_rare_billing_cases.sql`. It changes functions and adds one trigger. No table or column changes, so the generated types stay the same.

| Case | What went wrong | What happens now |
|---|---|---|
| 1. Invoiced package lesson set to Absent, then Present | The package lesson came back and was never taken again | It is taken again, once. If that package can't pay any more, the save is refused with a reason |
| 2. A lesson marked or restored while Generate runs | It was left off the invoice and the month could close without it | That family's invoice is refused, or the month stays open. Pressing Generate again bills it |
| 3. Restore and Generate at the same moment | They locked the same records in opposite orders, so one could be refused | They take turns. Void does too |
| 4. A child who moved school | A settlement at the old school hid a package at the new one | Only settlements at the same school count. `package_month_funding` was already right |
| 5. An invoice line whose mark was deleted | The line was still written | Generate's invoice is refused. Lines written straight into the table by tests are untouched |
| 6. A shadow who takes the class over that day | The pay line said *Shadowing* | It shows as their own lesson. It asks `coach_attribution_kind`, the rule that decides pay, only for a shadow's last day |
| 7. Two saves in the same second, API only | A disabled coach could keep a later cover, and a shadow edit could stop a disable | The cover is refused. The disable always wins and the edit is told to try again |
| 8. A free miss became charged | Voiding a later day after an extension charged it. An end date put back while the day was voided was ignored | The miss stays free in both |

## Before release

- Database first, then the Admin app. The billing engine has no change.
- Compare each replaced function's body on production with the local one before the push (`features/migrations.md` #2).
- This touches billing files, so `/deploy` needs the billing comparison.
- The migration was written in this worktree because the user asked for everything on this branch. No other migration was in flight.

## Left as they are

- A mark saved a split second after the invoice check isn't on that invoice. It shows under *Recorded after billing*, like any later mark.
- A closed month keeps its answers, so a miss voided before the month closed and restored after keeps its old charge.

## Found, not fixed

- If a child is unlinked from a parent in the seconds while Generate runs, that parent can still get the invoice. It was like this before. Candidate for `BACKLOG.md`.

## For `/update-docs`

- `BACKLOG.md`: delete *Rare billing cases left after batches 3 to 5* once this is released, and update task 4.
- `docs/plans/LESSON_ORDER_PLAN.md`: *Left out* item 1 and the *Accepted* line about an end date put back during a void are now fixed.
- `docs/TESTING.md`: add `supabase/tests/http/rare_billing_races.sh`.
- Task 4 still has *Refresh Recorded after billing when a month closes* and the reviewed billing decision.
