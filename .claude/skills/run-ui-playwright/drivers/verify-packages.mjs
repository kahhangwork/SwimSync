// clock: pinnable
import { launch, loginAdmin, loginExpo, tap, rowIn, ADMIN, EXPO, untilText, settles, waitForAny } from "./lib.mjs";

let pass = 0, fail = 0;
const check = (ok, label, detail = "") => {
  if (ok) { pass++; console.log("  PASS", label); }
  else { fail++; console.log("  FAIL", label, detail ? `\n        ${detail}` : ""); }
};

const { browser, page } = await launch({ headless: true });

try {
  console.log("\n[parent] live balance card + request flow");
  await loginExpo(page, "parent-pkg@swimsync.test");

  await page.waitForTimeout(2500);
  let text = await page.evaluate(() => document.body.innerText);
  check(/Pablo Package\s*\n\s*Package · 9 left/.test(text),
    "home: PABLO (Group class) wears 'Package · 9 left'", text.slice(0, 600));
  check(/Pia Package\s*\n\s*Ad-hoc/.test(text),
    "home: PIA (Private-only) wears 'Ad-hoc' — the package cannot pay for her class");

  await tap(page.getByText("Pablo Package", { exact: true }), "Pablo's card");
  await untilText(page, ["Package — ", "Mixed — ", "Ad-hoc — billed per lesson"], { visible: true });
  text = await page.evaluate(() => document.body.innerText);
  check(/Package — 9 lessons left · shared across the family/.test(text),
    "child profile: Balances names the package AND that it is family-shared");
  await page.goBack();
  await page.waitForTimeout(2000);

  await tap(page.getByText("Billing", { exact: true }), "Billing tab");
  await untilText(page, "Packages", { visible: true });
  await tap(page.getByText("Packages", { exact: true }), "Packages tab");
  await untilText(page, "lessons remaining", { visible: true });
  await untilText(page, "Request & pay", { visible: true });

  text = await page.evaluate(() => document.body.innerText);
  check(/10 Group Lessons/.test(text), "the held package renders");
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
  check(/Reference:\s*PKG-\d{4}-\d{4,}/.test(text),
    "…and carries its PKG-YYYY-NNNN reference", text.slice(0, 400));

  await page.goBack();
  await page.waitForTimeout(3000);
  text = await page.evaluate(() => document.body.innerText);
  check(/Pending/.test(text) && /Waiting for .* to confirm/.test(text),
    "back on Billing, the request shows as pending confirmation");

  console.log("\n[admin] pending queue → confirm");
  await loginAdmin(page, "coach@swimsync.test");
  await page.goto(`${ADMIN}/packages`, { waitUntil: "networkidle" });
  await settles(page, () => ["Waiting for you to confirm payment (1)", "Paula Package", "9 · S$225.00"].every((t) => document.body.innerText.includes(t)));

  text = await page.evaluate(() => document.body.innerText);
  check(/Waiting for you to confirm payment \(1\)/.test(text), "the request sits in the queue");
  check(/Paula Package/.test(text), "…named to the right parent");
  check(/9 · S\$225\.00/.test(text),
    "the held table shows the LIVE remaining (9) for the older package");

  const pendingTable = page.locator("table").filter({ has: page.locator("th", { hasText: "Requested" }) });
  await tap((await rowIn(pendingTable, "Paula Package")).getByRole("button", { name: "Payment received" }),
    "Payment received (row)");
  await page.waitForTimeout(800);
  await tap(page.locator("div.fixed.inset-0").filter({ hasText: "Confirm payment received?" }).getByRole("button", { name: "Payment received" }),
    "Payment received (modal)");
  await settles(page, () => {
    const text = document.body.innerText;
    return !text.includes("Waiting for you to confirm payment") && text.includes("5 · S$150.00");
  });

  text = await page.evaluate(() => document.body.innerText);
  check(!/Waiting for you to confirm payment/.test(text), "the queue is empty after confirming");
  check(/5 · S\$150\.00/.test(text),
    "the new package is held, Active, with its live balance");


  console.log("\n[admin] students low-balance filter, both directions");
  async function setThresholdInSettings(v) {
    await page.goto(`${ADMIN}/settings/packages`, { waitUntil: "networkidle" });
    const field = page.getByLabel("Running low at");
    await field.waitFor({ timeout: 15000 });
    const saved = page.waitForResponse(
      (r) => r.url().includes("/rest/v1/tenants") && r.request().method() === "PATCH", { timeout: 10000 });
    await field.fill(v);
    await tap(page.getByRole("button", { name: "Save changes" }), "save the low-package limit");
    await saved;
  }
  async function studentsLowFilter() {
    await page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
    await waitForAny(page.locator("tbody tr").filter({ hasText: "Pablo Package" }).filter({ hasText: "9 left" }));
    await tap(page.getByRole("button", { name: "Package running low" }), "filter on");
    await untilText(page, "lessons or fewer");
    await page.waitForTimeout(800);
    return page.evaluate(() => document.body.innerText);
  }
  const threshold = { fill: async (v) => { await setThresholdInSettings(v); text = await studentsLowFilter(); } };
  await threshold.fill("20");
  check(/at 20 lessons or fewer/.test(text) && /Change in Packages for sale/.test(text),
    "Students shows the threshold from Settings read-only, with a link to change it",
    text.slice(0, 300));
  check(!/Pablo Package/.test(text),
    "⚠ RISK 2: at threshold 20 the family is NOT flagged — a future-start top-up already answers the nag",
    text.slice(0, 300));

  await threshold.fill("2");
  check(!/Pablo Package/.test(text) && /No students found/.test(text),
    "at threshold 2 nobody is flagged");

  await tap(page.getByRole("button", { name: "Package running low" }), "filter off");
  await page.waitForTimeout(800);
  const pabloRow = await rowIn(page.locator("table"), "Pablo Package");
  check(/\b9\s+left/.test(await pabloRow.innerText()),
    "students: PABLO's row shows '9 left' in the Left column — the LIVE count, not the future top-up",
    await pabloRow.innerText().catch(() => "row not found"));
  const piaRow = await rowIn(page.locator("table"), "Pia Package");
  check(/Ad-hoc/.test(await piaRow.innerText()),
    "students: PIA's row says 'Ad-hoc' — same family, uncovered class",
    await piaRow.innerText().catch(() => "row not found"));

  await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  check((await page.getByRole("columnheader", { name: "Package", exact: true }).count()) === 1,
    "the invoices table has a Package column");
} finally {
  await browser.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
