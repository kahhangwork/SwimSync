# Billing engine, email and browser test audit, Part 1 · 2026-12-23

Scope: the 37 Deno test files (389 tests) at `82584ee7`, and the 82 browser drivers (1,779 checks) at `82584ee7` and `08f94212`. Report only: no test or code was changed.
The owner put the fixes in [BACKLOG.md](../../BACKLOG.md#foundations-and-engineering-debt) on 2026-12-23. None is approved to start.

## Result

- No live billing bug was found.
- Every Deno test can fail. The gaps are breaks that no Deno test notices.
- All 82 browser drivers can fail, but 49 of 238 breaks went unnoticed when run alone. Unit tests catch 20 of those. **The other 29 are noticed by neither the driver nor the unit tests that import that code.**
- One fault in the tests themselves: some billing tests delete closed months of every school in the shared local database (section 3).

## 1. Billing engine and email: breaks no Deno test notices

| Break | Where | What could go wrong |
|---|---|---|
| Any weekday except Saturday can be wrong | `dates.ts:61` | Wrong expected lesson dates, so a month could close with unmarked lessons, or be blocked for no reason |
| The lessons total in the invoice email can be wrong | `domain/invoices.ts:57` | The parent reads a wrong figure. The stored bill is worked out in the database |
| "Month is blocked" email: the owner and Operations admin lists can be wrong or empty | `domain/emailDelivery.ts:422-430` | The school's own owner or admins are not told. Other schools stay out: that filter (`:419`) is tested |
| Credit note email can go out with no recipient | `credit-note-emails/domain/email.ts:242` | The email is not delivered |
| A trial price can be missed on its first day, or an older price used | `domain/tally.ts:47-49` | A trial billed at the wrong price |
| PayNow number can be dropped from the public invoice and package pages | `public-invoice/core.ts:52`, `public-package/core.ts:62` | A parent can't pay from the link |

Smaller: names and logo in invoice emails (`emailDelivery.ts:155-181`), send pacing (`:132-136`), most month names, the invoice count when all schools run together (`core.ts:47`).

Two areas have no Deno test at all:

- **The five `index.ts` files**, including the password check on the monthly run (`generate-invoices/index.ts:41`). 496 breaks were never reached. Some browser drivers go through them.
- **The tier rules** (`tierBoundaries.test.ts`) skip `public-invoice` and `public-package`.

## 2. Browser drivers

### Breaks that neither the driver nor a related unit test notices (29)

| Group | Driver and break |
|---|---|
| Money | `orphan-report`: a payment outside the app is dated at the first lesson, not the latest. The fixture child has one lesson, so both dates match |
| | `coach-wages`: a draft payout reads Paid |
| | `referrals`: the offer price in the WhatsApp list reads S$0 |
| | `paynow-fallback`: the amount is missing on the PayNow card |
| | `unmarked-lessons`: Generate can be pressed with unmarked lessons. The engine still refuses |
| Saves | `coach-roster`: Clear on a substitute does nothing but says it worked |
| | `parent-address`: the postal code is not saved |
| | `parent-claim`: "no, a different child" does not create the child |
| | `student-identity`: a child is saved under a wrong name |
| | `grading-admin`: Move down saves only half of the swap |
| | `cancel-lesson`: Save stays on for a cancelled lesson. The check runs on a future lesson with nothing to save, so Save is off anyway |
| Names and labels | `coach-disable` (2), `referrals`, `package-renewal` (2), `edit-child`, `parent-attendance`, `join-code`, `multi-class`, `trial-onboarding`, `invoice-controls`, `packages`, `makeups`, `tenant-admin`, `smoke-app` |
| Other | `assessment`: Escape does not turn paint mode off. `app-money`: a failed copy passes, because the check accepts either message. `orphan-report`: the list is not reloaded after Write off |

Usual cause: the check looks for a word anywhere on the page, and the word is also somewhere else.

### The 29, line by line

| Check in `verify-*.mjs` | Changed line | Was | Became |
|---|---|---|---|
| `app-money` :85 | app `useReferral.ts:65` | `await navigator.clipboard.writeText(code);` | `throw new Error("copy failed");` |
| `assessment` :184 | admin `AssessmentGrid.tsx:81` | `if (e.key === "Escape") setArmed(null);` | `if (e.key === "F13") setArmed(null);` |
| `cancel-lesson` :78 | admin `AttendancePanel.tsx:153` | `disabled={saving \|\| !dirty \|\| isFuture \|\| !!cancelled}` | `disabled={saving \|\| !dirty \|\| isFuture}` |
| `coach-disable` :58 | admin `DisableCoachModal.tsx:95` | `{l.sessionDate} — {l.title} ({l.unmarkedCount} unmarked)` | `{l.sessionDate} ({l.unmarkedCount} unmarked)` |
| `coach-disable` :56 | admin `DisableCoachModal.tsx:48` | `{disableModal.class_titles.join(", ")}` | `{disableModal.class_titles.length}` |
| `coach-roster` :231 | admin `useSubstitutes.ts:158` | `const error = await removeSessionCoach(rowId);` | `const error = null as string \| null;` |
| `coach-wages` :69 | admin `PayrollCard.tsx:165` | `{p.status === "paid" ? "Paid" : "Draft"}` | `{"Paid"}` |
| `edit-child` :60 | app `ProfileCard.tsx:18` | `{child.full_name}` | `{child.full_name.split(" ")[0]}` |
| `grading-admin` :184 | admin `useLevels.ts:257` | `await repo.setSkillSortOrder(b.id, a.sort_order);` | line removed |
| `invoice-controls` :115 | admin `RequiresTenant.tsx:123` | `> Platform </a>` | `> here </a>` |
| `join-code` :87 | app `TenantPicker.tsx:20` | `{tenants[0].display_name}` | `{"Your coach"}` |
| `makeups` :29 | admin `makeups/page.tsx:17` | `<PageHeader title="Make-ups" />` | `<PageHeader title="Broken" />` |
| `multi-class` :241 | app `ChildrenSection.tsx:80` | `{child.classes.map((c, i) => (` | `{child.classes.slice(-1).map((c, i) => (` |
| `orphan-report` :154 | admin `useOrphans.ts:40` | `settledThrough: line.latest_session_date,` | `settledThrough: line.earliest_session_date,` |
| `orphan-report` :129 | admin `useOrphans.ts:53` | `await loadOrphans(tenantId);` | `void loadOrphans;` |
| `package-renewal` :86 | admin `GenerateOffersModal.tsx:61` | `{c.parent_name}` | `{"Family"}` |
| `package-renewal` :88 | admin `GenerateOffersModal.tsx:64` | `{" "}· {c.children}` | `{" "}· child` |
| `packages` :138 | admin `InvoiceTable.tsx:86` | `className="text-right">Package</Th>` | `className="text-right">Bundle</Th>` |
| `parent-address` :76 | app `useContactDetails.ts:63` | `postal_code: postal.trim() \|\| null,` | `postal_code: null,` |
| `parent-attendance` :66 | app `HistoryList.tsx:77` | `{item.class_title}` | `{item.id}` |
| `parent-claim` :172, :181 | app `useAddChild.ts:85` | `p_mode: mode,` | `p_mode: mode === "create_anyway" ? "check" : mode,` |
| `paynow-fallback` :97 | app `QrCard.tsx:44` | `{netAmount != null ? formatSgd(netAmount) : "S$—"}` | `{"S$—"}` |
| `referrals` :146 | admin `useGenerateOffers.ts:82` | `money(Number(row.amount_payable))` | `money(0)` |
| `referrals` :126 | admin `GenerateOffersModal.tsx:61` | `{c.parent_name}` | `{"Family"}` |
| `smoke-app` :65 | app `billing/ui/Header.tsx:7` | `>Billing</Text>` | `></Text>` |
| `student-identity` :117 | app `useAddChild.ts:81` | `p_full_name: name.trim(),` | name saved with an extra X |
| `tenant-admin` :69 | admin `students/page.tsx:131` | `<PageHeader title="Students" />` | `<PageHeader title="" />` |
| `trial-onboarding` :62 | admin `StudentTable.tsx:169` | `<Tag tone="warning">No parent account</Tag>` | `<Tag tone="warning">—</Tag>` |
| `unmarked-lessons` :70 | admin `ConfirmGenerateModal.tsx:105` | `disabled={checkingCoverage \|\| hasGaps}` | `disabled={checkingCoverage}` |

### Found by reading

Not each proven by a run.

| Finding | Drivers |
|---|---|
| Looks for something that no longer exists, so it can't fail | `unmarked-lessons:70`, `coach-roster:166`, `tenant-admin:39`, `tenant-provisioning:140`, `admin-lesson-detail:173` |
| Nothing in the test data to find | `admin-table-geometry` never measures `/makeups` or `/trials`; `platform-admin-scope:79` |
| All or most checks repeat another driver | `platform-admin` (keep its ordinary "Move child": `platform-controls` only succeeds through "Move anyway"), `tenant-admin`, `levels-table` |
| Passes when the function is not running | `referrals:156` |

In all, 249 of the 1,779 checks looked doubtful: 133 may pass for the wrong reason, 102 repeat another test, 14 have old wording, old rules or missing data.

## 3. Fault in the billing tests' clean-up

`multiClass`, `guards`, `seal` and `helpers.ts:549` delete `billing_periods` by month with no school filter. Several "is it closed?" reads have no school filter either. On the shared local database this wipes other schools' closed months, and `multiClass` fails when another school has closed the same month. The live site is not affected.

## Suggested order

Tests only. The billing and invoice email test files sit in folders the billing freeze covers, so from 2027-01-01 those can't be pushed until December is billed and the owner deletes `scripts/billing-freeze.txt`.
The freeze doesn't cover the browser drivers.

1. **The clean-up fault** in section 3, so new tests don't copy it.
2. **Money and email gaps.** Section 1's table, and the five money rows in section 2.
3. **The six saves** in section 2: check the stored row, not the page text. `cancel-lesson` needs a component test instead: no screen leads to a cancelled lesson with an unsaved mark.
4. **Entry points:** test who each function answers and who it refuses.
5. **Tidy:** the names and labels, the checks for things that are gone, and folding `platform-admin`, `tenant-admin` and `levels-table` into other drivers. Do these when next in the file.

Another session has the five database tests that can't fail. They are not in this list.

## How it was tested

- **Engine:** 3,021 single changes on private database copies. 2,264 are reached by a test and were run: 1,812 were noticed, 451 were not, 1 crashed without a result. Most of the 451 are wording, logs or timing. 15 runs with nothing broken all passed.
- **Never red:** 105 tests did not fail in the first pass. Aimed breaks made all 105 fail.
- **Browser:** 238 changes, first together per driver, then 77 of them again alone. Baseline with nothing broken: the full GitHub run on `82584ee7` passed.
- **Unit tests:** the 49 misses were run against the tests that import the changed file, directly or through other files. The full suites were not run.
- **Repeated runs:** 9 drivers were run again because another session's database was picked up by mistake, and 2 because a page was slow.
- **Weak spots:** the 451 engine misses were not checked against the database or browser tests, so another test may catch some. The browser breaks were chosen from reading, so 49 of 238 is not a rate for all checks. Doubtful checks in "Found by reading" need a run before anything is deleted.
