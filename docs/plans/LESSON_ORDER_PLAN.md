# Which lesson pays for a missed lesson: pay in lesson order

2026-12-25 · Design chosen by the user. Status in [plan index](README.md). It came from the backlog item *Fix which lesson pays for a missed lesson*.

**In one line:** in a school that charges for missed lessons, or once did, every save goes down the family's lessons in date and time order and works out again what pays for each one, in months that aren't closed.

So the bill is the same as if every lesson had been marked in order, whatever order the school marks in. The marks themselves never change.

## What the user decided on 2026-12-25
- Build this design, the second of three. The other two were: decide once and never change, and force the school to mark in order.
- **A package lesson freed by a corrected mark is used again by itself**, by the next lesson in order, even one the child came to.
  - Example: Ava's package has 1 lesson left. Present on 1 Sep uses it, so 8 Sep goes on the invoice for S$35. The school corrects 1 Sep to rained off. 8 Sep now uses the package, and the S$35 goes.
- Only in schools that charge for missed lessons, or once did. Every other school keeps today's rule.
- A little slower than today's version is fine, but not a lot.
- Release by 28 Dec 2026, and only once the user says yes. This replaces the first answer, "not before December is billed".

## The rule
1. **Which lessons.** The child's, and their brothers' and sisters', in all their classes at this school. Never a lesson in a closed month, on an invoice, or covered by *Paid outside*. The one lesson that someone corrects is the exception, as today.
2. **Order.** Start time. At the same time, the child who came goes before the child who missed.
3. **What a mark remembers.** The class type, the parent and the packages it could use when it was saved. Changing one of those later changes nothing already marked. Marking the lesson again does. One exception, as today: a miss still to come looks its packages up again when its voided day is restored, or when the school changes its notice hours, removes a package's end date or puts it back. A package bought after a miss was first marked never pays for it, also as today.
4. **A lesson given back** by an undo, a message that came in time, a voided day or Holiday pays only for lessons marked after that. For lessons marked before that, it still counts as used, so their answers don't change. Restoring the day takes it back. A message that came too late is only written down.
5. **A miss with no lesson left** is free until the child comes to a lesson of the same class type that the family pays for. A paid trial doesn't count as one, and neither does a lesson on a voided day.
6. **A voided day that is restored** gets the same answers back, also when the child has a new parent or school by then. It takes its package lesson back, also from a later lesson that has used it since. Four exceptions:
   - Its package was cancelled in between. That package then pays for nothing.
   - The family paid outside for that day in between. A miss is free unless it is on an invoice. The package lesson stays given back, so only lessons marked after that can use it.
   - Its package lesson was used in a month that has closed since, or by an earlier lesson of the family. If the restored day's own month is still open, the lesson is then worked out like any other. If it is closed, a miss is free, and for a child who came *Restore* refuses and names the child, as today.
   - The lesson was still to come. A miss then follows the notice hours and packages of that moment, as in rule 3.
7. ***Check marked lessons*** pays from exactly the package it shows, and no other lesson changes its package.
8. **Closed** means Generate was pressed for that month and closed it. It closes for the whole school, package families too. If Generate can't close the month yet, it is still closed for each family that got its invoice, because nothing more goes on that invoice. A school that never presses Generate keeps its months open, as today.

## What it replaces
- *Credit returned by a correction* in [Waves 16 to 19](ADMIN_WAVES_16_19_PLAN.md): "do not redraw a later lesson automatically". Now true only in schools that don't charge for missed lessons.
- *Rule, settled 2026-12-25* in BACKLOG: "a decided miss keeps its answer and its package".
- The three versions on the local branch `db/returned-lessons-rule`. Its 83 extra tests come over. 4 of them have a new answer, because of the decision above.

## How it is built
Migration `20261226000900_pay_in_lesson_order.sql`, with an undo file. No change to the billing engine or to what the apps read.

| Part | What it does |
|---|---|
| `private.mark_facts` | What each mark remembers |
| `private.returned_lessons` | Each lesson given back, and which lesson uses it now |
| `private.take_in_marks` | Takes in the marks that changed |
| `private.work_out_lessons` | **The rule.** Reads only. Goes down the lessons in order |
| `private.pay_in_lesson_order` | Saves what the rule says |
| `missed_lesson_costs` | The parent app's "what will it cost to miss this". Now asks the same rule |
| `record_absence_message` | A message that came too late no longer works anything out again |
| `absence_free_reason` | Reads *Paid outside* records of this school only |

The only new wording for admins is on **Billing → Monthly invoices**, in schools that charge. A month paid for by packages says "Generate to close this month and lock its answers" instead of "optional". It says so too when the page can't look up whether the school ever charged.

## Riskiest parts first
1. **Charging a family wrongly.** A second version of the rule, written separately in Python, must give the same answer after every step of thousands of random histories. See *How to run the comparison*.
2. **Changing schools that don't charge.** They keep the old code. Only a school that has ever switched charging on uses the new rule.
3. **Charging twice when two people save at once.** One save at a time per school, as today. `missed_lesson_race.sh` tests it.
4. **Telling a parent "free" and then charging them.** The forecast and the charge now come from one function, and a test compares them.
5. **Slow saves.** An index finds a child's lessons, and the rule goes down the list once. Measured below in a school with 350 children and closed months. The first build was only measured with open months, and was slower than today's version there.

## Results on 2026-12-25, in private copies of the local database

Speed, in a school with 350 children, 18,300 marks and months to September closed. Both versions were timed 9 times in turns; each number is the middle one.

| Action | Today's version | New version | Change |
|---|---|---|---|
| Save a class of 10, normal families | 67 ms | 56 ms | -16% |
| Save a class of 10, very big families | 122 ms | 73 ms | -41% |
| Save an older day again, very big families | 46 ms | 25 ms | -46% |
| Save a class of 10, school that doesn't charge | 58 ms | 57 ms | 0% |
| Parent opens the forecast of 16 lessons | 6.2 ms | 2.5 ms | -58% |
| Void a day for all 350 children | 701 ms | 632 ms | -10% |
| Restore that day | 1,886 ms | 1,477 ms | -24% |

Correctness, in a school that charges:

| Check | Today's version | New version |
|---|---|---|
| Forecast wrong, in random histories | 32 of 4,646 | 0 of 228,771 |
| Steps where the database and `rule.py` differ | not compared | 0 of 808,603, in 48,000 random histories |

A school that never charged gets the same as today:
- One full test month was billed before and after: 61 invoices with 254 lines, their credits, credit notes and package lessons. No difference.
- 3,000 random histories, 62,715 steps: every answer and every table is the same. The two new tables stay empty.

Undo:
- It puts everything back: 0 lines differ.
- In 1,500 more histories of a school that never charged, undoing in the middle changed nothing.
- In 900 histories of a school that charges, undoing in the middle changed no answer. After that the school has today's version again, with its faults: package lessons don't add up after 22 of 8,708 steps. The same 22 go wrong if the school had today's version all along.

Tests:
- Database tests: 5,336 pass, 0 fail. Two people saving at once: 29 pass. Billing engine tests, twice: 464 pass each time.
- 160 rules were broken in the code one at a time. A named test failed every time.
- 82 of the 404 tests for this rule fail on today's version, and 8 can't run there.

## Accepted
- Marks made before the school first charged keep what paid for them until someone marks that lesson again.
- *Restore* can take a package lesson from a later lesson of the family, which then goes on the next invoice. The message after *Restore* names only children whose lesson on that day isn't paid for. The guide says so. Nothing is lost: a month that is closed, or that the family has its invoice for, never changes.
- Extending a package changes nothing for lessons already marked. Today a miss follows it at the family's next save. The school presses *Undo charge* or marks the miss again. The guide says so.
- Correcting a miss that a package paid for to Present looks the packages up again, like any mark. If that package has an end date again, or the class has another type by then, the child who came may be billed instead.
- The app still refuses **Present** near the end of a package while an earlier lesson isn't marked. Same as today.
- If a lesson paid through *Check marked lessons* is marked again, it looks its packages up again, like any mark. A later lesson can then lose its package. *Check marked lessons* lists it again.
- A child who moves to another parent keeps the answers they had. **Unlink from this child** refuses that move once a package lesson of the old parent was used. **Claims → Undo this link** only looks at invoices. A miss corrected to Present after such a move stays on the old parent's package, as today.
- A lesson restored while *Paid outside* covers it keeps its answer, also if that record is reversed later. No button reverses one. *Check marked lessons* can then pay for a child who came, but not for a miss.
- A child who came on a day that is voided, paid outside and then restored is listed under *Recorded after billing*. Same as today.
- If someone corrects a mark in the seconds between Generate reading the marks and making that family's invoice (or closing the month, for a family without one), one lesson can end up under *Recorded after billing*. Same as today, though it can be a later lesson than the one corrected.
- A miss marked before its lesson, then voided, and restored only after the lesson has started, keeps the packages it was marked with. If an end date was put back on its package in between, the miss still costs a package lesson. *Undo charge* gives it back.
- Package lessons paid through an invoice, the way it worked before 6 October 2026, aren't looked at. Production has no packages, and nothing makes that kind any more.

## Left out
- A free miss can turn into a charge when a later day is voided, or a later charge undone. All of this has to happen:
  1. A package runs out of time with a lesson left. Its start date lies before a lesson the family paid for itself.
  2. The child then misses a lesson, which is free.
  3. The school extends the package or removes its end date. A later lesson uses its last lesson.
  4. That later lesson's day is voided, or its charge undone.

  The miss is then charged, until the day is restored. *Undo charge* takes the charge away. The archived comparison counts how often it meets this: twice in those 48,000 histories.
- Closing old months by themselves in a school that never presses Generate. Ask the user first.
- A *Paid outside* record that someone moves to a later date straight in the database, while that day is voided. No screen can do this.
- When a *Paid outside* record is reversed, a miss it covered stays free until the family's next save. Today's version does the same.

## How to run the comparison
For current coverage run [the family simulations](../TESTING.md#three-months-of-family-billing).
The old four-mode comparison is archived. To reproduce a historical run, from `docs/plans/lesson-order` run
`python3 -B -m archive.replay <histories-per-mode> <seed>`. It compares the database with the second version of the rule in private local copies.

From the same directory, `python3 compare.py speed` builds a school with 350 children and times every action before and after, 9 times each and in turns (about 5 minutes). It prints SLOWER from 3% up: smaller differences come and go between runs. Both only read the shared database. Set `SOURCE_DATABASE` to copy another one.

`never_charged.py [histories] [seed]` is for schools that never charged. It plays the same random marks, packages, voided days and invoices on today's version and on this one, and compares every answer and every table. Add `halfway` to run the undo file in the middle of each history.

## Before release
- [x] The user says yes, by 28 Dec 2026. Yes on 26 Dec 2026, live as v1.5.1 the same night. From 1 Jan 2027 nothing that touches billing can be pushed, until the user deletes `scripts/billing-freeze.txt`.
- [x] No school ever had charging on in production, and the six replaced functions and two dropped ones there match the local ones. True on 25 Dec 2026, 23:08, and again on the day.
- [x] Database tests, billing engine tests twice, admin and app tests all pass.
- [x] The comparison gives 0 differences, 0 wrong forecasts, with a new seed.
- [x] `compare.py speed` prints no SLOWER.
- [x] The undo file is rehearsed.
- [x] PRD §7.6 (*Charging for missed lessons*) says this, and the BACKLOG item is deleted:

> **A package pays for the family's lessons in date order**, whatever order they are marked in. This holds in a business that charges for missed lessons, or once did. Every save works it out again for months that aren't closed, unless the family already has its invoice for that month. Lessons on an invoice or covered by *Paid outside* never change. Extending a package changes nothing for lessons already marked. A lesson freed by a corrected mark pays for the next lesson in order. One given back by an undo, a message in time or a voided day pays only for lessons marked after that. A message that came too late is kept and changes nothing.

**Order:** migration, then the web apps. The guide and the new wording go with the apps. Run the migration at a quiet time: nobody can save attendance while it makes the index.

**Undo:** revert the apps, then run the undo file in one transaction (`psql -1`). It puts the old functions back and drops the two tables. Marks, charges and package balances stay as they are. After that, today's rule works out each family's next save, with the faults this plan fixes.
