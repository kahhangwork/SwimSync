# Information help across SwimSync

See the [111 copy decisions](INFORMATION_TOOLTIP_INVENTORY.csv), [66 routes](INFORMATION_TOOLTIP_COVERAGE.csv) and [design and enforcement proposal](../design/INFORMATION_TOOLTIP.md). The source audit used `964dfbe4`. Recheck the entries against the latest Wave 16 changes before editing. Planning baseline is `b71f302b`. Cover Admin, Parent and Coach. Keep changes local. No migrations, production changes or full driver sweep.

### Local implementation and verification

Admin uses an anchored panel. Parent and Coach share a dismissible Expo modal. The approved title exception applies only to ⓘ.
The coverage CSV is a static map. Keep warnings visible and test conditional states before relying on route coverage.
Wave 16 owns the combined driver record for Invoices, Attendance and information help. Run the project selector on the integrated tree
from a single checkout. Keep the over-cap nightly rule and verify the two changed driver assertions during that coordinated check.
No project drivers run in the tooltip session. Reconcile any concurrent Wave 16 edits before landing.
The plan remains open pending integrated verification. The review moved the import-only product retirement
reminder back inline, made fixed terms explicit at creation, clarified full-class enrolment limits and kept the
no-levels instruction once above the table. Treat the CSV as the original decisions before these refinements.
Isolated browser pilots checked 360px touch, 1280px keyboard, focus return, accessible heading names and form edits.
Mobile Back was exercised in Jest. Hardware and real screen-reader checks remain outstanding.

### 1. Establish ownership and audit every candidate

**⚠ RISK 6 MITIGATION** Coordinate with the root and driver owners. Follow the project worktree procedure when available. Reconcile local main, origin, release work and Wave 16 before reserving files. Recheck ownership before each group. Never edit the active root checkout or reset alongside siblings. Respect overnight restrictions.

**⚠ RISK 4 MITIGATION** Enumerate routes and follow child components through forms, drawers, modals, shared registration, role entry and conditional states. Include all screenshot examples, every inventory topic and individual hover explanations. Search `title` attributes and equivalent tooltip components. Check standalone public payment pages for regressions without redesigning them.

Record each occurrence by path, role, state, current meaning, decision, replacement copy and verification. Choose move, keep, split or remove with a reason. Group related explanations only after individual review. Reconcile the route list and register until no candidate remains undecided.

### 2. Establish the content and placement rules

**⚠ RISK 1 MITIGATION** Verify each concise rewrite against actual behaviour and authoritative tests. Correct `GenerationPanel` against the completed-month and unmarked-attendance guards. Do not imply automatic scheduling is active. Preserve explicit manual actions, warnings, errors, statuses, live facts, amounts, eligibility restrictions, irreversible consequences, safety advice and unique links inline.

Split mixed passages. Keep PayNow setup, fallback and payment confirmation visible while moving optional background. Preserve child matching, attendance deadlines, draft and substitute pay, incomplete lists and billing refusals. Never change queries, permissions, calculations or action handlers to fit copy.

Update `DESIGN.md` subtitle and title-bar rules. Place clickable ⓘ beside the nearest useful label. Allow contextual help beside a title as the sole button exception. Preserve title geometry, live subtitles and existing action placement. Coordinate the manual judgement checklist in the original `.claude/skills/commit-review/SKILL.md`.

### 3. Build and pilot the interaction

Reuse Admin `CellInfo` and `useAnchoredPanel` behaviour. Preserve existing table trigger names, row-local `[data-cell-details]` and `FirstOfMany` behaviour. Provide an Expo `InfoTip` for native and RN-web.

**⚠ RISK 2 MITIGATION** Use a separate non-submitting trigger outside links, labels and pressable actions. Test inside a populated form, clickable row and drawer. Opening and dismissing help must leave values, selection, navigation and write counts unchanged. Escape or native Back closes only the top help panel first.

**Permanent regression tests.** Add shared help interaction tests to the Admin Vitest and App Jest suites that run in CI. Mount the real trigger inside a populated form in a drawer or equivalent mobile overlay, and in a clickable row. Enter an unsaved edit, open help and verify its contents. Exercise each supported dismissal separately. Assert that help closes, the parent stays open, the edit and selection survive, and submit, write, row action and navigation callbacks each fire zero times. Verify a second Escape or native Back reaches the parent. Prove the tests catch an unintended submission, a lost edit and simultaneous dismissal before restoring the correct behaviour.

**⚠ RISK 3 MITIGATION** Give each trigger a contextual accessible name and expanded state. Verify keyboard activation, screen reader access, focus return, touch dismissal, scrolling, enlarged text and narrow viewport fit. Prevent clipping and obscured panels in nested overlays. Preserve accessible action names when replacing hover copy. Pilot one real example per role before broad migration.

### 4. Add predictable lint protection

**⚠ RISK 7 MITIGATION** Select unambiguous explanation markup from the audit. Integrate narrow ESLint rules into both projects through the existing lint configuration, `scripts/lib/lint.mjs`, baseline, hook and CI. Preserve `no-subtitle-literal`. Prove rejection of prohibited examples and acceptance of live facts, warnings, action labels and benign edits. Review baseline changes individually. No blanket paragraph bans. Leave ambiguous meaning to manual review.

### 5. Migrate and verify reversible groups

**⚠ RISK 5 MITIGATION** Search the repository for changed phrases, inflections and affected locators. Update tests and drivers deliberately. Prove new assertions fail before fixes. Assert the intended entity and essential content with help closed, open the correct trigger, verify the explanation and dismiss it. Check hidden table content with `cellDetails(row)` before asserting absence. Use `visibleText(page)` and `pressByText` on RN-web. Never force clicks.

Run affected component suites, both typechecks, lint and focused UI checks. Verify the served Expo bundle. Coordinate single-checkout `scripts/run-change-drivers.sh` records on the exact tree before landing under HANDOVER §9, including its over-15 rule and red-nightly freeze. Revert any group that compromises essential content or actions.

### Pre-commit gate

Every unchecked box blocks commitment.

**Highest priority**

- [x] Essential facts and consequences remain visible with help closed.
- [x] Help operates across all three roles without writes, navigation or lost form state.
- [x] Permanent help interaction tests pass in both apps and run in their standard CI suites.
- [x] Every inventory item, screenshot and discovery has an individual decision.

**Remaining checks**

- [x] Accessibility and viewport pilots pass.
- [x] Regression tests demonstrate failure and recovery. Lint and typechecks pass.
- [x] Staged paths are owned and reviewed. Exact-tree driver verification is arranged before landing.

## Original candidate register

### Candidate register at b71f302b
Source review only. Numbers identify topics, not mandatory icon counts. Recheck every item on the implementation branch. Combine related help under one clear trigger.

### Admin page and section topics
1. Invoices – manual generation, grouping and schedule. Rewrite the misleading “whatever attendance is marked” against billing guards.
2. Invoices – PayNow reference handling and UEN.
3. Invoices – reminder queue stamps. Keep the manual send instruction visible.
4. Invoices – pending charges. Keep amounts, direct collection and write-off consequences visible.
5. Packages – catalogue terms and repricing via retirement. Keep commitment clear at creation.
6. Packages – low balance and renewal eligibility. Keep thresholds visible.
7. Packages – generating renewal offers. Keep send and selection instructions.
8. Referrals – expiry and product overrides.
9. Referrals – goodwill reward queue.
10. Accounting – invoice and package revenue timing.
11. Wages – eligibility, rain, coverage and shadow pay. Keep changed pay consequences visible.
12. Make-ups – class eligibility, package use and pricing. Keep Extra lesson link.
13. Assessment – date cutoff and older grades.
14. Lesson details – attendance constraints. Keep active refusals.
15. History – audit scope. Keep incomplete audit disclaimer.
16. Calendar – legend. Keep essential keys readable while scanning.
17. Holidays – CSV shape. Keep source link.
18. Levels – grade scale and completion.
19. Levels – skill visibility.
20. Classes – shadow pay. Keep missing rate warning.
21. Classes – guest versus enrolment.

### Admin form and modal topics
1. Admins – invitation and role explanation.
2. Attendance – host dates.
3. Classes – categories and price.
4. Classes – capacity defaults.
5. Classes – extra lessons.
6. Classes – upcoming versus past cancellations.
7. Lesson – make-up eligibility.
8. Lesson – trial eligibility.
9. Lesson – substitute duration.
10. Levels – ordering.
11. Levels – notes versus skills.
12. Locations – address audience.
13. Locations – order.
14. Make-ups – search.
15. Make-ups – class eligibility.
16. Make-ups – available days.
17. Packages – referral override.
18. Packages – sharing. Keep purchasing implications.
19. Packages – imported versus new sale. Keep charging and revenue effects.
20. Packages – retiring temporary products.
21. Packages – suggested sale start.
22. Packages – suggested confirmation start.
23. Students – provisional record.
24. Students – email purpose.
25. Students – contact relationship.
26. Students – clearing date of birth. Keep clearing instruction if consequential.
27. Students – grade age. Keep auto-save behaviour.
28. Students – invitation result.
29. Students – placeholder names.
30. Trials – class dates.
31. Trials – child eligibility.
32. Trials – phone matching.

### Existing hover explanations
Accounting packages applied, package category capacity, Students low balance filter, unclaimed filter and badge, Classes extra lesson, cancellation and retirement actions. Preserve accessible action names. Review all title attributes for equivalent cases.

### Parent and Coach starting points
Parent attendance header, join and referral codes, profile contact and matching, child identification, billing referral terms, package activation, home credit and invoice summaries. Coach pay subtitle, settings admin link, PayNow QR and fallback. Review shared registration and entry flows. Protect payment instructions and confirmation state, child matching, draft pay, attendance deadlines, substitute pay, blocked billing and incomplete lists. Audit all routes and child components before deciding. Include shared surfaces reachable from either role. Check standalone public payment pages for regressions without redesigning them.
