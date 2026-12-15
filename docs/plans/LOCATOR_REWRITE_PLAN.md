# Rewrite the ratcheted UI-driver locators — plan

_Branch: `purge/locators` (from `purge/billing-fixes` @ `e1255342`). Written 2026-12-14 via `/plan-with-confidence`, hardened by `/plan-review` the same day.
BACKLOG item: *Rewrite the ratcheted UI-driver locators* (M, comment purge F12)._

## Decisions (the user's, 2026-12-14)

| # | Question | Decision |
|---|---|---|
| D1 | Scope | **All 413 sites to zero** — no exemptions, no new `locator-ok:` markers |
| D2 | RN-web `.last()` = "the screen in front" (§7.10/§7.58) | **New `topScreen()` helper in `lib.mjs`** |
| D3 | Proof | **Every touched driver `--only` locally as its batch lands, then one N1** |
| D4 | Shipping | **One branch, one N1**, lands after `purge/billing-fixes` is on `main` |
| D5 | `tap()` (189 calls, `.first()` + `force` inside) | **Strict**: exactly one visible match on the front screen, pressed by dispatch (no force, no coordinates); 2+ matches fail loudly |
| D6 | "Any one of several" sites (`.first().waitFor` on a list) | **A lib helper with no `.first()` and no marker** |
| D7 | App code | **Drivers only.** A site that cannot be made unique without a testID is STOPPED and listed for the user |
| D8 | End state | **Delete `driver-locator-baseline.tsv`; the checker refuses any hit** |
| D9 | Order vs comment purge Phase 4 | **Locators first.** Comments on lines this branch rewrites are deleted now; Phase 4 starts after this lands |
| D10 | Deep-linked screens (aria-hidden subtree) | **`{ includeHidden: true }`** on `topScreen`/`tap`, mirroring `pressByText` |

## D11 — the user's, 2026-12-15: billing-fixes is folded into this branch

`purge/billing-fixes`' N1 `49319741698` went red (9 drivers; 7 are wait races from `b0e7df88`, fixed here). The user
chose to **combine**: `purge/billing-fixes` no longer lands on its own. This branch (which already holds every
billing-fixes commit) gets the ONE N1, then lands engine-first via `/deploy` (`functions deploy generate-invoices`,
bundle-grep, then the branch to `main`). HANDOVER §9 item 2's "N1 headSha must be `b0e7df88`" is superseded by
"the `purge/locators` N1 covers both". The billing freeze (`scripts/billing-freeze.txt`, from 2026-12-28) still
applies to this branch, since it carries the engine fix.

## The inventory (baseline at `e1255342`)

413 hits in 70 files: `first-last` 328 (68 files) · `page-tr` 45 (18) · `nth` 33 (11) · `force` 4 (3) · `input-value` 3 (1).
Of the `first-last`: 44 `.first().waitFor`, 26 `.first().click`, 18 `.last().fill`, 18 `.last().click`, 14 `.first().innerText`,
and ~90 `.last()` on a `getByText/Role/Placeholder` (the stacked-screen pattern).
lib.mjs's 9: lines 223, 224 (`tap`), 267 (`loginExpo`), 325 (`appLoginDies`), 499 (a docblock line — deleted per D9), 714/716/717/726 (`rowAction`/`rowActionCount`).

**Drivers that must re-run:** the 69 drivers in the baseline ∪ the 31 that call `tap()` = **70 of 76**. In practice
this is the full sweep, run one driver at a time across the session; the user approved that as D3.

## Phase −1 — baselines before any edit (~20 min)

⚠ RISK 4 MITIGATION — record the pre-rewrite check denominators.
- [ ] Download the `purge/billing-fixes` N1 `summary.md` (`gh run download`, read-only). For every driver, copy its `N/M checks` score into the **Run ledger** at the end of this file, column `base M`. A driver red or missing there takes its M from the last green `main` nightly's `summary.md`. Name the run id in the ledger header.
- [ ] Write a bash script (scratchpad, not committed — zsh §7.340) that prints, per `verify-*.mjs`, the counts of `check(`, `untilText(|settles(|pollUntil(` (the §7.228 outcome waits), `includeHidden`, `optional: true` and `.catch(() =>`. Run it at `e1255342` and save the output beside the ledger as `static-base`.
- [ ] Record `git rev-parse purge/billing-fixes` as `BF_SEEN` in the ledger header.

⚠ RISK 7 MITIGATION — a single stack, with billing-fixes first.
- **Prohibition:** no `run-all-drivers.sh --only` while another session or worktree is using the local stack. Before each run, `git worktree list` shows only the root checkout, or the user has said no sibling is running (§7.55).
- **Precedence rule:** if the `purge/billing-fixes` N1 goes red, stop Phase 1 runs. Its fixes take the stack until that N1 is green. This branch never delays billing-fixes.

## Phase 0 — lib.mjs foundations (one commit, ~1.5 h)

New helpers (Playwright 1.61: `locator.filter({ visible: true })` exists, but it does NOT exclude `aria-hidden` subtrees, so every helper below uses lib.mjs's own `VISIBLE_FN` seam).

- `topScreen(page, { includeHidden = false } = {})` → a scope for the front RN-web screen. It uses the same visibility rule as `pressByText`'s `VISIBLE_FN` (not inside `[aria-hidden="true"]`, has a box), so both agree on what counts as the front screen.
  ⚠ RISK 1 MITIGATION: `topScreen` is `async` and **throws if its scope holds no visible leaf text**, so a vacuous scope cannot reach a negative assertion. It is a filter over non-hidden elements, not "the last screen container" (a modal leaves the screen under it unhidden). Implement it as a Playwright selector or filter that callers chain `.getBy…` on, and pin its behaviour in the lib selftest below.
- `tap(locator, label, { includeHidden })` → strict. Poll until **exactly one** match passes `VISIBLE_FN` (or has a box, if `includeHidden`) **on two consecutive polls 250 ms apart**, with a 12 s timeout. Then dispatch pressByText's event sequence. 0 or 2+ at the timeout → throw, naming the last count and the label.
  ⚠ RISK 2 MITIGATION (each point is a step in the helper, not a note):
  - **Dispatch target, the same rule as pressByText:** if the resolved element is a leaf (`children.length === 0`) and not `<a>`, dispatch on its parent. If it is `<a>` (§7.382) or a non-leaf (e.g. `getByRole("button")`), dispatch on the element itself.
  - **Enabled:** wait (within the same 12 s) until neither the element nor its closest ancestor carries `disabled` or `aria-disabled="true"`. If it is still disabled at the timeout, throw `tap: '<label>' disabled`. A site whose check is "pressing the disabled control does nothing" stays on `pressByText` with its negative check, **plus** a positive assertion that the control carries `aria-disabled`/`disabled`.
  - **Scroll:** `scrollIntoViewIfNeeded()` before dispatching.
  - **Prohibition:** no `force`, no coordinates, no `.first()`, no catch inside `tap`. `tap` always throws on a miss. There is no `optional` option.
- `waitForAny(locator, { timeout = 30000, includeHidden = false })` → resolves once **≥ 1 match passes `VISIBLE_FN`**. It never calls `count()` bare, has no `.first()`, and **throws on timeout** (the same as the `.waitFor()` it replaces). Sites that had `.catch(() => {})` keep it; sites without one keep failing loudly.
  ⚠ RISK 1 MITIGATION: a bare `count() >= 1` resolves on the screen you left. **Prohibition:** `waitForAny` must not resolve on an aria-hidden copy unless `includeHidden`.
- `waitForNone(locator, { timeout, scope })` → resolves once 0 visible matches remain. It **first asserts `scope` holds ≥ 1 visible element** (so "gone" cannot be read from an empty scope), and throws on timeout.
  ⚠ RISK 5 MITIGATION: this is the row for `.first().waitFor({ state: "detached" | "hidden" })` (e.g. verify-class-deactivation:172). **Prohibition:** never rewrite a detached/hidden wait as `waitForAny`.
- `rowIn(scope, text)` → `scope.locator("tr", { hasText: text })`. It first asserts **`scope` resolves to exactly 1 element**, then that the row count is exactly 1, stable over two polls. It replaces page-wide `tr`.
- `fieldIn(scope, label)` → an input located by its label, read via `.value` (replaces `input[value=…]`, §7.397). It asserts exactly one match.
- Fix lib.mjs's own 9 hits: `loginExpo`/`appLoginDies` `Sign In.last()` → `topScreen`-scoped role button (`appLoginDies` keeps exactly ONE press, §7.263). `rowAction`/`rowActionCount` → strict, with no `.first()`. Delete the docblock line 499 (D9). No prose comment added (comment ratchet).
  ⚠ RISK 9 MITIGATION: in the same commit, delete the checker's lib.mjs `force` exemption (`check-driver-locators.sh` line 121, `[[ "$rule" == force && "$f" == lib.mjs ]]`). From then on, lib.mjs is counted like any driver.

**As built (2026-12-14) — where Phase 0 differs from the bullets above:**
- `topScreen(page)` became **`onTop(locator)`**: `locator.and(<not inside aria-hidden>).filter({ visible: true })`. Callers wrap the locator (`onTop(page.getByPlaceholder(…)).fill(…)`); Playwright's own strictness then refuses 2+. It does not throw on an empty result, so RISK 1's guard for negative checks is the per-site rule in Phase 1 (a positive check in the same scope first), and selftest case 8 pins that an all-hidden page yields 0.
- `tap(…, { includeHidden: true })` keeps matches that have a box (not "no filter"), so a `display:none` copy still never counts.
- `fieldIn` was not built. `nth(N)` form fields use `getByLabel` directly; `input[value=…]` uses **`inputHolding(scope, value)`**, which finds the one input whose `.value` holds the text, tags it, and returns `page.locator('input[data-driver-input="…"]')` (usable inside `filter({ has })`).
- `waitForNone(locator, { scope, detached })`: `detached: true` counts every DOM match, hidden copies included (the `state: "detached"` meaning); the default counts visible ones (`state: "hidden"`).
- `loginExpo` / `appLoginDies` press `getByRole("button", { name: "Sign In", exact: true })` through `tap` (the shared `Button` is a real `<button>`, §7.367); `rowAction` / `rowActionCount` return the strict locator.
- Selftest: `check-lib-press.mjs`, 28 checks, ~15 s, in `run-all-drivers.sh` preflight. Proven red by breaking each guard in turn: stability poll (case 6), visibility filter (2, 3, 7), disabled wait (5), `<a>` rule (4), `rowIn` scope (8), `onTop`'s aria-hidden filter (8), `waitForNone` scope (9), `inputHolding` `.value` (10).

⚠ RISK 1/2 MITIGATION — a durable selftest, not a throwaway (structural):
- [ ] Add `drivers/check-lib-press.mjs`. It launches Chromium and uses `page.setContent()` with a synthetic DOM, so it needs no app and no DB and takes seconds. Each case is a pass/fail assertion:
  1. "Save" twice on the front screen → `tap` throws naming **2**.
  2. "Save" only inside `[aria-hidden="true"]` → `tap` throws naming **0**. With `includeHidden` → it presses (a counter increments).
  3. "Save" in a hidden copy and a front copy → `tap` presses the **front** one: the front counter becomes 1, the hidden counter stays 0.
  4. A leaf `<a>` → the anchor receives the click. A leaf `<div>` in a Pressable-like parent → the parent's handler fires.
  5. A `disabled` / `aria-disabled="true"` target that never enables → `tap` throws "disabled". One that enables after 500 ms → it is pressed once.
  6. A list that renders card A, then card B 150 ms later, with each labelled "Edit" → `tap` throws 2. It must not press A.
  7. `waitForAny` with the text only in an aria-hidden copy → times out (throws). Visible → resolves.
  8. `topScreen` with every element aria-hidden → throws. `rowIn(scope, x)` where `scope` matches 0 or 2 → throws.
  9. `waitForNone` on an empty scope → throws.
- [ ] Call it from `run-all-drivers.sh`'s `preflight()`, so every `--only` and the N1 refuse to start on a red lib.
- [ ] **Proven red (§7.25):** break each guard in turn (drop the stability poll; the `VISIBLE_FN` filter in `waitForAny`; the disabled wait; the `<a>` rule; the scope assertion in `rowIn`). Each case listed above goes red, then green on restore. The commit message records each red ("proven red …").

⚠ RISK 6 MITIGATION — canary before Phase 1:
- [ ] Bundle grep first, then `--only` each of: `app-auth` (Sign In heading/button collision), `stale-screen` (stacked screens), `attendance-guard` (deep link, `includeHidden`), `app-home-writes` (parent), `coach-roster` (coach), one `rowAction` admin driver (`grep -l rowAction verify-*.mjs | head -1`). **Assertion:** each scores **N/M with M == its ledger `base M`**. A red here blocks Phase 1.
- [ ] **lib.mjs freeze:** after this canary, record `git hash-object lib.mjs` in the ledger header as `LIB_0`. Any later lib.mjs change writes a new `LIB_n` row, and every driver that calls the changed helper (`grep -l '<helper>(' verify-*.mjs`) has its ledger row reset to "rerun".

## Phase 1 — rewrite, file by file, in 7 batches (~10 files each)

Per file: every hit rewritten → the file's baseline rows drop to 0 → `check-driver-locators.sh --write` → commit.
The rewrite rules:

| Rule | Rewrite |
|---|---|
| `.last()` stacked-screen | `tap(…)` to press; `onTop(…)` to fill/read — strict (one match) |
| `.first()`/`.last()` on a list | scope to the row/card meant: `filter({ hasText: <the fixture entity the next check reads> })` until one match |
| `.first().waitFor` meaning "loaded" | `waitForAny(locator)` (keeps the site's `.catch` if it had one, adds none) |
| `.first().waitFor({ state: "detached"\|"hidden" })` | `waitForNone(locator, { scope })` — **never** `waitForAny` |
| `.first().innerText` on a page landmark | scope to the landmark by role (`getByRole("navigation")` …); if the role does not exist on RN-web → D7 |
| `page-tr` | `rowIn(<card/table scope>, text)` |
| `nth(N)` form fields | the field by its label (`getByLabel`) |
| `force: true` | `tap()` (RN-web) / native strict `.click()` (admin) / `pressByText()` |
| `input-value` | `inputHolding(scope, value)` |
| admin (Next.js) `.first().click()` | scope until unique, then **native `.click()`** — Playwright actions are already strict and keep actionability; `tap` is for RN-web |
| `getByRole` on a deep-linked screen | pass `{ includeHidden: true }` to `getByRole` **too** — its default already excludes aria-hidden |

⚠ RISK 1 MITIGATION — negative assertions:
- Every rewritten negative assertion (`count() === 0`, `!isVisible()`, `waitForNone`) is preceded, **in the same scope**, by a positive assertion or `waitForAny` on something known to be present. **Prohibition:** a negative check through a scope nothing else in the driver proves non-empty.

⚠ RISK 3 MITIGATION — named prohibitions for every editor (me and helper agents):
- Do NOT convert a site to `pressByText(page, x, <n ≥ 1>)`, `.all()[i]`, `elementHandles()`, `evaluateAll(… [0] …)`, a `nth=` / `:nth-match` / `:first-child` / `:last-child` / `:nth-child` selector, or a `locator("tr", {` split across lines.
- Do NOT add `optional: true`, `includeHidden: true` (except D10 deep-link sites, below), `locator-ok:`, a `try`/`.catch` around a `tap`/`pressByText`, or `force`.
- `includeHidden: true` only in a driver that reached the screen by `page.goto`/`gotoAuthed`. The commit message names the deep-link line for each one added.

⚠ RISK 4 MITIGATION — retargeting:
- A `filter({ hasText })` added in place of a `.first()`/`.last()` uses the **fixture entity the following check reads** (grep the fixture SQL for that string). It may not use a generic label.
- `verify-stale-screen.mjs` and `verify-attendance-guard.mjs` are rewritten **by me, not agents**. **Assertion:** their stale-screen / deep-link checks keep the same labels and the same pass count. Their existing `pressByText(…, 1)` sites are not in the 413 and are left untouched.

**Editing:** up to 4 helper agents per batch, each owning disjoint files, given this table, the prohibitions above and lib.mjs (read-only to them).
⚠ RISK 3/6 MITIGATION — agent output gate (run by me before committing a batch):
- [ ] `git diff --name-only <batch-start>` ⊆ the batch's files ∪ `driver-locator-baseline.tsv`. **An agent diff touching `lib.mjs`, any `check-*.sh` or `run-all-drivers.sh` is rejected whole.**
- [ ] `git diff -U0 <batch-start> -- 'verify-*.mjs' | grep -E '^\+' | grep -cE 'pressByText\([^)]*,\s*[1-9]|\.all\(\)|elementHandles|evaluateAll\(|nth=|:nth-|:first-child|:last-child|optional:\s*true|locator-ok|force:\s*true'` **== 0**.
- [ ] Added `includeHidden` lines are each in a driver that calls `page.goto`/`gotoAuthed` (`grep -l`).
- [ ] The static script from Phase −1 on the batch's files: `check(` count **== static-base** per file. §7.228 outcome-wait count **≥ static-base**. `optional: true` and `.catch(() =>` counts **≤ static-base**. Any difference is explained in the commit message, or it blocks.

**Running:** serially, by me, never in parallel (one shared DB): Expo started WITHOUT `CI=1`, bundle grep first, then
`run-all-drivers.sh --only <driver>` per file. A red → read the screenshot, fix, rerun that driver.
⚠ RISK 4 MITIGATION — the pass bar is the denominator, not the exit code:
- [ ] **Assertion per driver:** score `N/M` with **N == M and M == ledger `base M`**. A green with a smaller M is a FAIL (a check was lost or skipped by an earlier throw). A larger M only if a check was deliberately added, and the commit says so.
- [ ] `grep -c "(NOT FOUND)"` on the run log **≤** the same count from the base run (§7.365).
- [ ] Write the ledger row: driver · `base M` · score · `git hash-object lib.mjs` · commit sha.

⚠ RISK 7 MITIGATION — at every batch boundary (not only Phase 3):
- [ ] `git fetch`. If `purge/billing-fixes` ≠ `BF_SEEN`: `git merge purge/billing-fixes`. In each conflicted driver, keep **both** the rewritten locator and every outcome wait billing-fixes added. Then `check-click-sleep.sh` and `check-driver-locators.sh` are green, and the static script's outcome-wait count per file is **≥** billing-fixes' own count. Every driver whose file the merge touched resets to "rerun" in the ledger. Update `BF_SEEN`.

⚠ RISK 8 MITIGATION — D7 stops:
- A site STOPPED under D7 is reverted and recorded in the ledger's **D7 list** (file:line, why, which screen, whether that screen is on the billing-freeze path per `scripts/check-billing-freeze.sh`'s RX).
- [ ] **Bring the D7 list to the user at the end of each batch that adds to it**, not at the end. Any testID they approve goes on its own branch through `/deploy` **before** this branch lands. One on a billing-path screen must land before 2026-12-28, or the user decides otherwise.
- **Prohibition:** Phase 2 does not start while the D7 list holds an unresolved row (D8 would turn it into a red CI on `main`).

Batches ordered by blast radius, biggest first so the helpers are stress-tested early:
B1 the 14 app drivers that use `tap()` most (app-auth, join-code, parent-claim, app-home-writes, app-money …) ·
B2–B6 the rest by descending hit count · B7 the 1-hit tail.

## Phase 2 — the checker's end state (~45 min)

- Delete `driver-locator-baseline.tsv`; `check-driver-locators.sh` drops `--write` and the baseline comparison, and exits 1 on any hit.
  ⚠ RISK 9 MITIGATION:
  - [ ] Remove the `[[ -f "$BASELINE" ]] … exit 2` line and every `BASELINE` reference. **Assertion:** `grep -c BASELINE check-driver-locators.sh` == 0.
  - [ ] **Vacuity guard (structural):** the checker counts the files it scanned and exits 2 if that count is below 70 (or the `verify-*.mjs` glob matched nothing).
  - [ ] The lib.mjs `force` exemption is already gone (Phase 0). **Assertion:** `grep -c 'f" == lib.mjs' check-driver-locators.sh` == 0.
- ⚠ RISK 3 MITIGATION — new rules for the forms that get past the checker: `press-index` (`pressByText(…, <n≥1>`) must ship with its 6 current sites (verify-app-auth ×2, coach-roster, stale-screen ×3) — **ask the user first** whether to fold those 6 in (recommended; app-auth's two become a `topScreen` role button). Either way ship `positional-alt` (`.all()[`, `elementHandles`, `nth=`, `:nth-match`, `:first-child`, `:last-child`, `:nth-child`, `evaluateAll(` followed by `[0]` on the same statement) and `page-tr` matched across a line break (perl `-0777`).
- Selftest: proven red on one sample per rule (old and new) against a file with no baseline, and proven green on the rewrite shapes (`topScreen(...)`, `rowIn(...)`, `waitForAny(...)`). Each rule's red is recorded in the commit message.
- CI already runs the script (`ci.yml` repo-invariants, "No new positional or page-wide locator"). **Assertion:** that step's `run:` line is unchanged and runs the script with no arguments.
- `locator-ok:` stays in `scripts/comment-markers.txt` (ratcheted at 0). **Assertion:** `grep -c 'locator-ok:' drivers/*.mjs` sums to 0.
- Docs that describe the ratchet: `docs/TESTING.md` §5 (line ~1916), `features/drivers.md` item 8, `features/driver-text.md`. They stop mentioning `--write` and the baseline. **Assertion:** `grep -rn "driver-locator-baseline\|locators.sh --write"` outside `docs/SESSIONS.md` and `docs/plans/` returns nothing.

## Phase 3 — N1, land, docs

1. Merge any `purge/billing-fixes` fixes in first (if its N1 went red and got fixes), with the batch-boundary merge procedure above. Rerun every affected driver.
   ⚠ RISK 6 MITIGATION — **Assertion before asking for N1:** every ledger row has score N == M == `base M`, and its lib.mjs hash == the current `git hash-object lib.mjs`. Any mismatch → rerun that driver `--only` first.
2. **N1 on `purge/locators` — dispatched only with the user's yes** (CLAUDE.md nightly rule). Record the N1 head sha in the ledger.
   ⚠ RISK 10 MITIGATION: read the N1 `summary.md` per driver against `base M`, not only the exit code. A green driver with a smaller M counts as red. On a red: open the screenshot first (§7.228). Fix on the branch, `--only` that driver. **Prohibition:** do not lengthen `tap`'s 12 s or remove the stability poll to clear a CI timing red without first proving in the selftest that the shorter version was the cause. Do NOT re-run the N1 without the user's yes.
3. Green → after `purge/billing-fixes` is on `main`: rebase, `/deploy` the branch to `main` (drivers + lib only, no app/engine change). Red → fix on the branch, `--only` that driver.
   ⚠ RISK 7 MITIGATION:
   - [ ] **Assertion:** `git diff <N1-sha> HEAD -- .claude/skills/run-ui-playwright/` is empty after the rebase. If not, rerun every driver it names `--only` and ask the user about a second N1.
   - [ ] **Assertion:** `git diff --name-only origin/main...HEAD` ⊆ {`.claude/skills/run-ui-playwright/**`, `docs/**`, `features/drivers.md`, `features/driver-text.md`, `BACKLOG.md`}. `FREEZE_BASE=origin/main scripts/check-billing-freeze.sh` exits 0.
   - **Prohibition:** do not land while the latest `main` nightly after billing-fixes landed is red. Stacking a driver-rewrite red on a billing red hides which one is real.
4. Docs: TESTING §5 (the helpers, strict `tap`, `check-lib-press.mjs`, the new checker rules), BACKLOG item removed, a GOTCHAS entry if a new trap turns up (see the candidates below).
   HANDOVER/PRD via `/update-docs`.

## Time

Phase −1 ~20 min · Phase 0 ~1.5 h (selftest included) + canary ~30 min · Phase 1 edits ~3 h with agents + ~70 driver runs at 3–5 min ≈ 4–6 h machine time, plus reruns after any lib change · Phase 2 ~45 min · N1 ~1 h wall.
**Realistic: 2–3 sessions**, the runs being the long pole. Billing-fixes reds preempt this work.

## Done when

`check-driver-locators.sh` passes with no baseline file and scanned ≥ 70 files · 0 `locator-ok:` markers · `check-lib-press.mjs` green and proven red per guard · every one of the 70 drivers' ledger rows shows N == M == `base M` on the final lib.mjs hash · D7 list empty or each row resolved by the user · N1 green on the branch head, with per-driver M checked · on `main`.

## Pre-commit gate (walk before every commit on this branch)

**Highest value — a box that cannot be ticked blocks the commit:**
- [ ] **Denominator:** every driver run for this commit scored N == M == ledger `base M` (RISK 4).
- [ ] **No positional forms the checker misses:** the added-line grep from the agent gate == 0 (RISK 3).
- [ ] **lib changes are selftested:** if `lib.mjs` changed, `check-lib-press.mjs` is green, each new guard was proven red, and the affected drivers are reset to "rerun" (RISK 1/2/6).
- [ ] **Negative checks have a proven scope:** every negative assertion this commit adds or rewrites has a positive one in the same scope (RISK 1).

**The rest:**
- [ ] `check-driver-locators.sh`, `check-click-sleep.sh`, `check-driver-clock.sh` green; `scripts/check-comment-ratchet.sh` does not rise.
- [ ] Static counts: `check(` == base, outcome waits ≥ base, `optional: true` / `.catch(() =>` ≤ base, for every touched file.
- [ ] No agent diff outside its files; no `lib.mjs` / `check-*.sh` from an agent.
- [ ] `purge/billing-fixes` merged up to date (`BF_SEEN` current), no sibling session on the stack during runs.
- [ ] D7 list shown to the user if this batch added to it.
- [ ] A commit adding a test says how it went red (§7.25).
- [ ] Phase 3 only: N1 yes from the user; diff-since-N1 empty; diff vs origin/main within the allowed paths; freeze check exits 0; via `/deploy`.

## Run ledger

`base run:` scheduled nightly `49245486080` on `24094d7` (= `main`, all 76 PASS) — re-check against the `purge/billing-fixes` N1 `49319741698` `summary.md` when it finishes; any M that differs takes the N1's value · `BF_SEEN:` `e1255342` · `LIB_0:` `c6875785` (after the canary, 2026-12-15) · `N1:` `7066b3df` / run `49440445589` (dispatched 2026-12-15 09:41 SGT)

Static baseline: `locator-rewrite/static-base.tsv` (at `e1255342`, from `locator-rewrite/static-counts.sh`; totals: `check(` 1434 · outcome waits 179 · `includeHidden` 2 · `optional: true` 13 · `.catch(() =>` 226). 70 drivers to re-run, base M sum 1376.

| driver | base M | score | lib.mjs hash | commit | status |
|---|---|---|---|---|---|
| accounting-packages | 6 | 6/6 | `c6875785` | phase 1 | green |
| active-inactive | 25 | 25/25 | `c6875785` | phase 1 | green |
| admin-calendar | 22 | 22/22 | `c6875785` | phase 1 | green |
| admin-lesson-detail | 28 | 28/28 | `c6875785` | phase 1 | green |
| admin-lesson-nav | 23 | 23/23 | `c6875785` | phase 1 | green |
| admin-reset-password | 19 | 19/19 | `c6875785` | phase 1 | green |
| admins | 24 | 24/24 | `c6875785` | phase 1 | green |
| app-auth | 29 | 29/29 | `abc7d914` | phase 2 | green |
| app-coach-settings | 6 | 6/6 | `c6875785` | phase 1 | green |
| app-home-writes | 10 | 10/10 | `c6875785` | phase 1 | green |
| app-money | 33 | 33/33 | `c6875785` | phase 1 | green |
| assessment | 27 | 27/27 | `c6875785` | phase 1 | green |
| attendance-guard | 22 | 22/22 | `c6875785` | phase 1 | green |
| bulk-setall | 10 | 10/10 | `c6875785` | phase 1 | green |
| cancel-lesson | 29 | 29/29 | `c6875785` | phase 1 | green |
| carried-over-package | 20 | 20/20 | `c6875785` | phase 1 | green |
| class-admin | 18 | 18/18 | `c6875785` | phase 1 | green |
| class-deactivation | 21 | 21/21 | `c6875785` | phase 1 | green |
| class-edit | 7 | 7/7 | `c6875785` | phase 1 | green |
| class-students | 44 | 44/44 | `c6875785` | phase 1 | green |
| class-terms | 10 | 10/10 | `c6875785` | phase 1 | green |
| coach-disable | 13 | 13/13 | `c6875785` | phase 1 | green |
| coach-marking | 31 | 31/31 | `c6875785` | phase 1 | green |
| coach-remove-student | 20 | 20/20 | `c6875785` | phase 1 | green |
| coach-roster | 30 | 30/30 | `abc7d914` | phase 2 | green |
| coach-wages | 10 | 10/10 | `c6875785` | phase 1 | green |
| contact-details | 32 | 32/32 | `abc7d914` | phase 2 | green |
| edit-child | 10 | 10/10 | `c6875785` | phase 1 | green |
| enrolment-start | 10 | 10/10 | `c6875785` | phase 1 | green |
| front-desk-role | 11 | 11/11 | `c6875785` | phase 1 | green |
| grading-admin | 27 | 27/27 | `c6875785` | phase 1 | green |
| invoice-admin | 33 | 33/33 | `c6875785` | phase 1 | green |
| invoice-controls | 18 | 18/18 | `c6875785` | phase 1 | green |
| invoice-overdue | 28 | 28/28 | `c6875785` | phase 1 | green |
| join-code | 7 | 7/7 | `abc7d914` | phase 2 | green |
| lesson-detail-guests | 29 | 29/29 | `c6875785` | phase 1 | green |
| level-skills | 15 | 15/15 | `c6875785` | phase 1 | green |
| levels | 9 | 9/9 | `c6875785` | phase 1 | green |
| levels-table | 12 | 12/12 | `c6875785` | phase 1 | green |
| locations | 6 | 6/6 | `c6875785` | phase 1 | green |
| makeups | 15 | 15/15 | `c6875785` | phase 1 | green |
| money-admin | 44 | 44/44 | `c6875785` | phase 1 | green |
| multi-class | 17 | 17/17 | `c6875785` | phase 1 | green |
| package-draw-at-marking | 33 | 33/33 | `c6875785` | phase 1 | green |
| package-renewal | 7 | 7/7 | `c6875785` | phase 1 | green |
| packages | 22 | 22/22 | `c6875785` | phase 1 | green |
| packages-admin | 56 | 56/56 | `c6875785` | phase 1 | green |
| parent-address | 6 | 6/6 | `c6875785` | phase 1 | green |
| parent-attendance | 9 | 9/9 | `c6875785` | phase 1 | green |
| parent-claim | 21 | 21/21 | `c6875785` | phase 1 | green |
| parent-pay-claim | 17 | 17/17 | `c6875785` | phase 1 | green |
| payment-collection | 20 | 20/20 | `c6875785` | phase 1 | green |
| paynow-fallback | 21 | 21/21 | `c6875785` | phase 1 | green |
| platform-admin | 6 | 6/6 | `c6875785` | phase 1 | green |
| platform-controls | 37 | 37/37 | `c6875785` | phase 1 | green |
| referrals | 13 | 13/13 | `c6875785` | phase 1 | green |
| roles | 12 | 12/12 | `c6875785` | phase 1 | green |
| schedule-week | 21 | 21/21 | `c6875785` | phase 1 | green |
| single-child-packages | 19 | 19/19 | `c6875785` | phase 1 | green |
| smoke-admin | 64 | 64/64 | `c6875785` | phase 1 | green |
| stale-screen | 22 | 22/22 | `abc7d914` | phase 2 | green |
| student-identity | 13 | 13/13 | `c6875785` | phase 1 | green |
| tenant-admin | 10 | 10/10 | `c6875785` | phase 1 | green |
| tenant-branding | 6 | 6/6 | `abc7d914` | phase 2 | green |
| tenant-provisioning | 15 | 15/15 | `c6875785` | phase 1 | green |
| tenant-suspension | 12 | 12/12 | `c6875785` | phase 1 | green |
| trial-onboarding | 15 | 15/15 | `c6875785` | phase 1 | green |
| trial-visibility | 11 | 11/11 | `c6875785` | phase 1 | green |
| trials | 16 | 16/16 | `c6875785` | phase 1 | green |
| unmarked-lessons | 12 | 12/12 | `abc7d914` | N1 fix | green |

**Canary notes (2026-12-15):**
- First `app-auth` run was refused by `selftest-lib.mjs` (the runner's own lib self-test): `tap()` dispatched a plain `<button>Sign In</button>` on its PARENT. Fixed — a native control (`a`, `button`, `input`, `select`, `textarea`, a `role` of button/link/tab/menuitem/checkbox/radio/switch) is pressed itself; `check-lib-press.mjs` case 4b pins it (proven red).
- `stale-screen` went 21/22 on its first run: `purge/billing-fixes`' `b0e7df88` waits for "My Classes", a header that renders before the class list. Fixed HERE, not on billing-fixes (the user's call — a driver commit there would move its head off the N1's `b0e7df88`): the driver also waits for the visible "Today ·" heading. 22/22 after. **Until this branch lands, the race stays on `purge/billing-fixes` / `main`** — a red `stale-screen` "Today heading" check in its N1 or the next scheduled nightly is this race.

**Phase 1 COMPLETE (2026-12-15, 03:10 SGT): all 70 drivers green, N == M == base M; baseline 0 rows.** Earlier: all 69 driver files rewritten (uncommitted, gate clean); runs STOPPED at 00:40 when the billing N1 went red.

- CHECKER GAP: `.nth(<non-literal>)` is not flagged — verify-join-code.mjs `pw.nth(n - 2)` / `pw.nth(n - 1)` (register password + confirm, same placeholder, no linked label). Candidate for Phase 2 rule `nth` widened to any arg; site itself is D7-ish (needs a label/testID in the app to tell apart).
- B1b: verify-packages `rowIn` misses now abort the driver (was a check FAIL) — score M could drop on a red; judge by M only on green runs.
- B2 verify-assessment: the grid cell is picked by COLUMN HEADER ("Assess Arms over water") via an xpath that counts preceding cells — keyed by the header's name, not a fixed index, so accepted; cleaner fix = an aria-label with the skill name on the cell button in SwimSyncAdmin/components/AssessmentGrid.tsx (D7 candidate, not billing).
- B2 verify-assessment: the Students-page "no Actions button" fallback is now unreachable (rowIn throws first) — same check count, different failure shape.
- B2 verify-grading-admin: the Grade-skills modal cell (was D7 by its agent) now uses the same column-header xpath as verify-assessment ("GradAdm Float"); same aria-label app fix would clean both.
- B2 verify-app-money: /package/<token> waits now ignore aria-hidden copies; if C2 'survives a reload' goes red, add includeHidden there (reached by goto).
- B3 verify-tenant-branding keeps `pw.nth(n - 2/1)` (register password pair) — same unflagged gap as join-code; app-home-writes instead used a label-scoped `passwordUnder` helper. Harmonise in Phase 2 when the nth rule widens.
- Stale app comment: SwimSyncAdmin/app/(admin)/platform/ui/NewBusinessForm.tsx lines 5–8 say tenant-provisioning fills email inputs by position — no longer true (app code, left for the user / Phase 4 comment purge).
- billing-fixes race #2: verify-edit-child waited for the new name, the derived age renders later (b0e7df88) — 9/10 'age appears'; fixed here (also waits for 'years old').
- billing-fixes race #3: verify-referrals waited for the family name, the Pays S$ price loads after (b0e7df88) — 12/13; fixed here (settles on 'Pays S$<digit>').
- verify-unmarked-lessons keeps a `present.nth(i)` loop that presses EVERY Present (iteration, not a pick) — unflagged; Phase 2 nth widening must allow or rewrite it.
- **billing-fixes N1 49319741698 = RED (9 drivers).** Runs STOPPED per the agreed rule. Races from b0e7df88 (wait for the first text, check reads a later one) — fixed on purge/locators, UNPROVEN until a run: stale-screen ✓proven, edit-child, referrals, join-code ("Join your coach first"), package-draw-at-marking ("W6PD Draw", "W6PD Backdate"), parent-claim ("Waiting for your coach"), paynow-fallback ("Your PayNow ID is set").
- NOT diagnosed (wait for a form to close — needs a run + screenshot): parent-address "a valid edit saves and closes the form", student-identity "a same-named child with a DIFFERENT birthday still saves".
- verify-contact-details:237 `.nth(deviCard * 2 + 1)` and verify-platform-controls:390 cell by exclusion filters — unflagged positional, Phase 2.
- verify-schedule-week: press()/week-prev use onTop(...).click() (native) because they deliberately press disabled bounds.

- **Phase 2 (2026-12-15):** the 6 `pressByText(…, N≥1)` sites and the 8 unflagged `.nth(<expr>)` sites rewritten — `inRowOf(page, name, label)` (new in lib, check-lib-press 11, proven red by dropping `onTop` and by dropping the `[1]`), register passwords by label, Devi's contact card by its name input. lib.mjs `c6875785` → `abc7d914` is ADDITIVE only (one new export), so the other 63 rows stand on `c6875785`; the N1 runs all 70 on the final lib. The 7 touched drivers rerun green at N == M == base M. Checker: baseline deleted, `nth` any argument, new `press-index` and `positional-alt` rules, `page-tr` across line breaks, exits 2 below 70 drivers — red on all 14 old sites at `3d2a6a67`. Not flagged: `pressByText(page, label)` / index 0 (first visible match; hundreds of sites). platform-controls:390 left — `innerText()` is strict, so it throws on more than one cell.

- **N1 `49440445589` on `7066b3df` = 75/76 (2026-12-15).** Red: `unmarked-lessons` — `page.goto: net::ERR_ABORTED` on `/schedule` right after Save. Cause: the rewrite replaced a 4 s sleep with a DB poll, so the driver's `goto` raced the app's own post-save `router.replace("/schedule")` (`exitHrefOf`). Fix: wait for the app to reach `/schedule`, then `load`. `--only` 12/12 locally (green before the fix too — CI-only race, unproven red).
- **Second N1 WAIVED (the user, 2026-12-15).** The Phase 3 box "diff-since-N1 empty" is not met: one driver file changed after the N1, no app/engine code. The next SCHEDULED nightly on `main` is that driver's first CI run; a red `unmarked-lessons` there is this race, fixed driver-only.

### D7 list

| file:line | why it cannot be unique | screen | billing-freeze path? | user's decision |
|---|---|---|---|---|

## Traps found → checks (2026-12-15, the user: no new gotchas)

Two-poll stability and the checker's missed positional forms are enforced (`check-lib-press.mjs`, the Phase 2 rules).
The rest are BACKLOG checks: *The runner fails a driver whose check total falls*, *The locator checker flags a raw
`.count()`…*, *`pressByText` refuses a disabled target*, *A CI check that a driver's `placeholder=` selector matches the app*.
