// clock: pinnable
import { launch, loginAdmin, loginExpo, tap, rowIn, ADMIN, untilText, settles, waitForAny, onTop, openParent, openChildPage, parentLoaded, visibleText, sheetText, inSheet, closeSheet, showsLine } from "./lib.mjs";

let pass = 0, fail = 0;
const check = (ok, label, detail = "") => {
  if (ok) { pass++; console.log("  PASS", label); }
  else { fail++; console.log("  FAIL", label, detail ? `\n        ${detail}` : ""); }
};

const { browser, page } = await launch({ headless: true });

try {
  console.log("\n[parent] live balance card + request flow");
  await loginExpo(page, "parent-pkg@swimsync.test");

  let text = await openParent(page, "Home");
  const card = (name) => onTop(page.locator('[data-testid^="child-card-"]').filter({ hasText: name })).innerText();
  const pablo = await card("Pablo");
  check(/9 of 10 lessons left/.test(pablo),
    "home: PABLO (Group class) shows '9 of 10 lessons left'", pablo);
  const pia = await card("Pia");
  check(/S\$70\.00 a lesson/.test(pia) && !/lessons left/.test(pia),
    "home: PIA (Private-only) shows her price — the package cannot pay for her class", pia);

  text = await openChildPage(page, "Pablo");
  check((await showsLine(page, "9 of 10 lessons left")) && /Shared by all your children/.test(text),
    "child page: names the package's lessons AND that it is family-shared", text.slice(0, 600));

  text = await openParent(page, "Payments");
  check(/\nLessons left\n/.test(text) && /\nShared\n/.test(text), "the held package renders", text.slice(0, 600));
  check(await showsLine(page, "9 of 10 lessons"),
    "the card shows the LIVE count (9) — the un-invoiced lesson is subtracted", text.slice(0, 400));
  await tap(page.getByRole("button", { name: "Lessons used", exact: true }), "Lessons used");
  const used = await sheetText(page, /PKG-\d{4}-\d{4,}/);
  check(/10 lessons for S\$250\.00/.test(used), "…and its popup shows what the package cost", used);
  await closeSheet(page);
  const starter = page.getByRole("button", { name: /^5 lessons, S\$150\.00/ });
  check((await onTop(starter).count()) === 1, "the second product is offered");

  await tap(starter, "5 lessons");
  await sheetText(page, "Price");
  await tap(inSheet(page, "Pay S$150.00"), "Pay S$150.00");
  text = await sheetText(page, /PKG-\d{4}-\d{4,}/);
  check(/Pay S\$150\.00/.test(text),
    "the payment popup asks for the PACKAGE price (5 × $30)");
  check(/5 lessons/.test(text), "…and names the package", text.slice(0, 300));
  check(/PKG-\d{4}-\d{4,}/.test(text),
    "…and carries its PKG-YYYY-NNNN reference", text.slice(0, 400));
  await closeSheet(page);
  await parentLoaded(page);
  text = `\n${await visibleText(page)}\n`;
  check(/\nTo pay\nS\$150\.00\n/.test(text) && /\nCancel this package\n/.test(text),
    "back on Payments, the order shows as still to pay", text.slice(0, 400));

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
