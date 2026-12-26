# Missed lesson tests

Work locally on `test/realistic-missed-lessons` from `15415928`. Tests and documentation only. No migrations, production edits, push or deploy.

1. Review all 25 candidate blocks in `supabase/tests/absence_charging.test.sql` individually. Record each disposition and update the pgTAP count.
   - ⚠ RISK 1 MITIGATION Retire only redundant chains of four or more interacting unusual events. Name surviving assertions for every distinct money, isolation and regression guarantee. Preserve independent checks and meaningful triples.
   - ⚠ RISK 4 MITIGATION Keep 60 `any_order` and 60 `story` histories. Limit each decision to two interacting exceptions. Use independent episodes or check multiple promises per action. Seven behavioural promises need at least 140 observations. Require all eight promises, including balances, at least 20 times each. Count only exercised conditions.

2. Keep the five existing tests in `missed_lesson_billing.sh`. Run all six `family_billing.ts` calendars unchanged at seed 27, then again with varied counts and dates. Print the fresh seed before execution. Accept a validated `FAMILY_SEED` to replay the variable run.
   - ⚠ RISK 3 MITIGATION Reserve feasible slots before shuffling. Respect enrolment, package capacity, extension, renewal and subsequent billing dates. Cap interacting exceptions at two. Assert completed events per variable run include ≥4 timely misses, 6 unnotified misses, 3 rain cancellations, 4 waivers and 3 attendance corrections, including one of each after billing, plus an extension, renewal and waiver followed by correction.
   - ⚠ RISK 2 MITIGATION After notice and before marking, query `missed_lesson_costs` as the authenticated parent. Require one matching result. Interpret `told_in_time` alongside `cost`. Compare with the initial decision and draw before corrections. Independently reconcile monthly lines, balances, credits, net bills and seals.

3. Archive the large Python comparison. Document replay, double jeopardy in `CLAUDE.md`, and a separate production simplification investigation in `BACKLOG.md`. Update testing and plan references.
   - ⚠ RISK 5 MITIGATION Verify archive imports, fixture paths, small replay, `never_charged.py` and speed entry point.

### Review of hand-written cases

Starting lines refer to `supabase/tests/absence_charging.test.sql` at `15415928`. Each description identifies
the assertion retained. A long sequence alone does not show that four things went wrong together.

| Line | Decision and protection |
|---|---|
| 165 | Keep separate notice windows. Raising the deadline cannot make a family late retrospectively. |
| 177 | Split corrections from void and restore. Each uses one package lesson. |
| 202 | Start from the original absence. Rain and deleting a mark each return the lesson. |
| 326 | Keep credit issue and reversal together to detect duplicate credits on an invoice. |
| 584 | Remove the trial detour. A rescheduled lesson still has the new 14:00 deadline. |
| 928 | Keep the earlier mark changing twice. A previously free miss can draw exactly once. |
| 966 | Keep the second mark of the same miss. A newly eligible lesson can pay for it. |
| 1038 | Keep the switch-on boundary. Earlier marks retain their allocation until marked again. |
| 1075 | Split the rain correction from restoring the original charge on a cancelled package. |
| 1171 | Separate restore from marking again. The earlier free decision and later package order both matter. |
| 1186 | Keep the class type change. Only a new mark picks up the new type. |
| 1339 | Keep the second payment outside the app. Its timing determines whether the restored lesson uses credit. |
| 1356 | Restart from the invoice for each correction and outside payment. Verify reversal every time. |
| 1406 | Keep the move and paid trial. Restoration must preserve the old family's package. |
| 1420 | Keep the cancellation with payment outside. The family must not pay twice. |
| 1430 | Keep cancellation before a second restore. A closed month must not draw a cancelled package. |
| 1435 | Retire the direct settlement reversal between two restores. The app cannot do this. Payment reversal stays covered by “takes a lesson from the package once that payment is reversed”, and repeat restoration by the restored paid lesson at 1733. |
| 1469 | Keep repeat restore after outside payment. A later free miss must remain free. |
| 1544 | Keep the sibling correction and changed notice. The future miss must keep package 2. |
| 1559 | Keep two separate voided dates. A restored paid lesson changes a later miss. |
| 1679 | Keep the two independent waivers. Restore in a closed month must reclaim exactly package 1. |
| 1687 | Keep the inverse case. Restore must reclaim package 2 even when package 1 is available. |
| 1723 | Separate the school move before and during a void from the attendance correction. Retain cross-school isolation. |
| 1733 | Keep the before and after misses and repeat restore. Only the later miss is billed. |
| 1766 | Drop the parent move. Newly timely notice on restore still returns the package lesson. |

### Pre-commit gate

- **Financial checks and coverage floors.** In temporary test copies, predict a package charge for a monthly miss, skip the waiver, omit the post-invoice credit, remove the November seal, or require 100 timely misses. Each must fail its own assertion.
- **Closed months and forecasts.** Removing the closed-month filter or changing an ad-hoc forecast to package inside the test transaction must fail the corresponding generated promise. The independent September episode uses the last package lesson, pays for a later lesson and adds an earlier mark after closing.
- Run pgTAP, the default billing tests, seed replay and two consecutive Deno runs. Confirm fixtures and clock are clean.
- Resolve independent verification and `$commit-review` findings before committing locally. Block on any failed gate.
