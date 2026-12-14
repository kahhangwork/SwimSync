// clock: pinnable
// Drives prepaid packages end-to-end across both UIs (PACKAGES_DESIGN.md §8).
//
// pgTAP owns the money rules and the Deno suite owns the engine; this exists
// for what only the real UI can prove:
//   • the LIVE balance (RPC) actually reaches the parent's card and the
//     admin's tables — 9 lessons, not the stored 10 (§7.28 territory:
//     a wrong nesting level typechecks and renders the wrong number);
//   • the request → PayNow → pending → admin-confirm loop round-trips;
//   • the students-page "running low" filter obeys its per-tenant threshold
//     in both directions.
//
// Prereqs: supabase db reset, fixtures applied, admin dev server + Expo web:
//   docker exec -i supabase_db_SwimSync psql -U postgres -d postgres \
//     < drivers/fixtures-packages.sql
//   node drivers/verify-packages.mjs
import { launch, loginAdmin, loginExpo, tap, rowIn, ADMIN, EXPO, untilText, settles } from "./lib.mjs";

let pass = 0, fail = 0;
const check = (ok, label, detail = "") => {
  if (ok) { pass++; console.log("  PASS", label); }
  else { fail++; console.log("  FAIL", label, detail ? `\n        ${detail}` : ""); }
};

const { browser, page } = await launch({ headless: true });

try {
  // ── Parent: the live card, and a request ──────────────────────────────────
  console.log("\n[parent] live balance card + request flow");
  await loginExpo(page, "parent-pkg@swimsync.test");

  // ── Parent home: the payment-method badge, PER CHILD, BY NAME (§7.75) ─────
  // The badge renders directly under the child's name inside the card, so
  // adjacency in innerText ties each verdict to its child. Pablo's Group
  // class is covered by the family's Group-scoped package (9 live lessons);
  // Pia's Private-only class is NOT — the discriminating pair the old
  // by-parent sum labelled identically.
  await page.waitForTimeout(2500);
  let text = await page.evaluate(() => document.body.innerText);
  check(/Pablo Package\s*\n\s*Package · 9 left/.test(text),
    "home: PABLO (Group class) wears 'Package · 9 left'", text.slice(0, 600));
  check(/Pia Package\s*\n\s*Ad-hoc/.test(text),
    "home: PIA (Private-only) wears 'Ad-hoc' — the package cannot pay for her class");

  // ── Child profile: the Balances card says how lessons are paid ────────────
  await tap(page.getByText("Pablo Package", { exact: true }), "Pablo's card");
  await untilText(page, ["Package — ", "Mixed — ", "Ad-hoc — billed per lesson"], { visible: true });
  text = await page.evaluate(() => document.body.innerText);
  check(/Package — 9 lessons left · shared across the family/.test(text),
    "child profile: Balances names the package AND that it is family-shared");
  await page.goBack();
  await page.waitForTimeout(2000);

  // In-app navigation, not a deep link — a protected route can bounce to
  // /login while the store rehydrates (lib.mjs gotcha).
  await tap(page.getByText("Billing", { exact: true }), "Billing tab");
  await untilText(page, "Packages", { visible: true });
  await tap(page.getByText("Packages", { exact: true }), "Packages tab");
  await untilText(page, "lessons remaining", { visible: true });
  await untilText(page, "Request & pay", { visible: true });

  text = await page.evaluate(() => document.body.innerText);
  check(/10 Group Lessons/.test(text), "the held package renders");
  // Assert on strings unique to this card (§7.10 — the stack keeps previous
  // screens mounted, so generic strings can pass against the wrong screen).
  check(/9\s*\n?\s*lessons remaining/.test(text),
    "the card shows the LIVE count (9) — the un-invoiced lesson is subtracted",
    text.slice(0, 400));
  check(/S\$225\.00 of S\$250\.00/.test(text),
    "…and the live value against the total");
  check(/5 Lesson Starter/.test(text), "the second product is offered");

  await tap(
    page.locator("div").filter({ hasText: "5 Lesson Starter" }).filter({ hasNotText: "10 Group Lessons" }).getByText("Request & pay"),
    "Request & pay (5 Lesson Starter)");
  await settles(page, () => location.pathname.includes("/paynow"));
  await untilText(page, "Reference:", { visible: true });
  text = await page.evaluate(() => document.body.innerText);
  check(/S\$150\.00/.test(text),
    "the PayNow screen asks for the PACKAGE price (5 × $30)");
  check(/5 Lesson Starter/.test(text), "…and names the package");
  // Since 20260809000100 a package request is numbered like an invoice, so an
  // incoming PayNow line can be matched back to it. The seed tenant has no
  // PayNow ID configured, so this run exercises the NO-QR path — the reference
  // must render there too, or the fallback is unpayable in practice.
  check(/Reference:\s*PKG-\d{4}-\d{4,}/.test(text),
    "…and carries its PKG-YYYY-NNNN reference", text.slice(0, 400));

  await page.goBack();
  await page.waitForTimeout(3000);
  text = await page.evaluate(() => document.body.innerText);
  check(/Pending/.test(text) && /Waiting for .* to confirm/.test(text),
    "back on Billing, the request shows as pending confirmation");

  // ── Admin: confirm the request ────────────────────────────────────────────
  console.log("\n[admin] pending queue → confirm");
  await loginAdmin(page, "coach@swimsync.test");
  await page.goto(`${ADMIN}/packages`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2000);

  text = await page.evaluate(() => document.body.innerText);
  check(/Awaiting confirmation \(1\)/.test(text), "the request sits in the queue");
  check(/Paula Package/.test(text), "…named to the right parent");
  check(/9 lessons/.test(text),
    "the held table shows the LIVE remaining (9) for the older package");

  const pendingTable = page.locator("table").filter({ has: page.locator("th", { hasText: "Requested" }) });
  await tap((await rowIn(pendingTable, "Paula Package")).getByRole("button", { name: "Payment received" }),
    "Payment received (row)");
  await page.waitForTimeout(800);
  await tap(page.locator("div.fixed.inset-0").filter({ hasText: "Confirm payment received?" }).getByRole("button", { name: "Payment received" }),
    "Payment received (modal)");
  await settles(page, () => {
    const text = document.body.innerText;
    return !text.includes("Awaiting confirmation") && text.includes("5 lessons · S$150.00");
  });

  text = await page.evaluate(() => document.body.innerText);
  check(!/Awaiting confirmation/.test(text), "the queue is empty after confirming");
  // NOT /5 Lesson Starter/ alone — the PRODUCTS table on the same page also
  // contains that string, so it would pass with no held row at all (§7.10's
  // whole-page-innerText trap). "5 lessons · S$150.00" only renders on a
  // held, active package's live-balance cell.
  check(/5 lessons · S\$150\.00/.test(text),
    "the new package is held, Active, with its live balance");

  // Idempotence note: the WHERE status='pending' guard is pinned in pgTAP;
  // here we only prove the UI path lands.

  // ── Admin: the per-tenant "running low" filter ────────────────────────────
  console.log("\n[admin] students low-balance filter, both directions");
  // The thresholds are EDITED on Packages (moved from Students 2026-09-24) and
  // shown read-only beside the Students filter. Set one there, then load
  // Students FRESH — its coverage verdict is read at page load, so this proves
  // the stored value is what the filter actually uses.
  async function setThresholdOnPackages(v) {
    await page.goto(`${ADMIN}/packages`, { waitUntil: "networkidle" });
    const field = page.getByLabel("Low-package threshold in lessons");
    // Disabled until the stored values load; fill() waits for it to enable.
    await field.waitFor({ timeout: 15000 });
    const saved = page.waitForResponse(
      (r) => r.url().includes("/rest/v1/tenants") && r.request().method() === "PATCH", { timeout: 10000 });
    // Saved on LEAVING the field, not per keystroke (2026-09-25) — so exactly
    // one PATCH, carrying the whole value. Blur is what sends it.
    await field.fill(v);
    await field.blur();
    await saved;
  }
  async function studentsLowFilter() {
    await page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2000);
    await tap(page.getByRole("button", { name: "Package running low" }), "filter on");
    await page.waitForTimeout(800);
    return page.evaluate(() => document.body.innerText);
  }
  const threshold = { fill: async (v) => { await setThresholdOnPackages(v); text = await studentsLowFilter(); } };
  // ⚠ THE TOP-UP JUST BOUGHT DOES NOT COUNT YET, AND THAT IS RISK 2 WORKING.
  // Since 20260814…/20260815000600 a package carries a START DATE, and
  // suggest_package_start sequences a second one to begin when the first runs
  // out — here 2026-10-27, ten weeks out. student_package_coverage() therefore
  // (a) leaves it out of the live count, which stays 9 rather than 9+5, and
  // (b) declares the family NOT low, because a family holding a pending or
  //     future-start package has already topped up; flagging them would nag
  //     forever. Both rules are stated at the head of that function.
  //
  // This block asserted 14 and "flagged at 20" until 2026-08-17, written before
  // start dates existed. It went red on the 2026-08-15 nightly and was invisible
  // underneath the PGRST201 embed break, which killed the driver 15 checks
  // earlier — fixing that one is what exposed these.
  await threshold.fill("20");
  check(/at 20 lessons or fewer/.test(text) && /Change on Packages/.test(text),
    "Students shows the Packages-set threshold read-only, with a link to change it",
    text.slice(0, 300));
  check(!/Pablo Package/.test(text),
    "⚠ RISK 2: at threshold 20 the family is NOT flagged — a future-start top-up already answers the nag",
    text.slice(0, 300));

  // …and at 2 they are not (and no package-less family ever appears).
  await threshold.fill("2");
  check(!/Pablo Package/.test(text) && /No students found/.test(text),
    "at threshold 2 nobody is flagged");

  // ── Admin students: the chip is PER CHILD, BY NAME (§7.75) ────────────────
  // Filter off, so both children are visible. The family holds 9 LIVE Group
  // lessons — the 5 bought above start 2026-10-27 and are deliberately not
  // counted (see RISK 2 above). Pablo's row must carry that count, and Pia's
  // row must say Ad-hoc even though it is the SAME family: the Group-scoped
  // packages cannot pay for her Private class. Under the old by-parent sum
  // both rows read the same number, which is the bug this pins shut.
  await tap(page.getByRole("button", { name: "Package running low" }), "filter off");
  await page.waitForTimeout(800);
  // The PackageChip moved out of the Parent cell into dedicated Package/Left/
  // Expires columns (Decision 10), so the "Package ·" prefix is gone — the Left
  // column carries the family-sum count on its own.
  const pabloRow = await rowIn(page.locator("table"), "Pablo Package");
  check(/9 left/.test(await pabloRow.innerText()),
    "students: PABLO's row shows '9 left' in the Left column — the LIVE count, not the future top-up",
    await pabloRow.innerText().catch(() => "row not found"));
  const piaRow = await rowIn(page.locator("table"), "Pia Package");
  check(/Ad-hoc/.test(await piaRow.innerText()),
    "students: PIA's row says 'Ad-hoc' — same family, uncovered class",
    await piaRow.innerText().catch(() => "row not found"));

  // ── Admin: invoices table carries the package column ─────────────────────
  await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  text = await page.evaluate(() => document.body.innerText);
  check(/Package/.test(text), "the invoices table has a Package column");
} finally {
  await browser.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
