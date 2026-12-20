// clock: pinnable

import os from "node:os";
import { launch, loginAdmin, ADMIN } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => `${SHOT}/accounting-packages-${n}`;

const results = [];
function check(label, pass, detail = "") {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${pass || !detail ? "" : ` — ${detail}`}`);
}

async function lineValue(page, label) {
  const dt = page.locator(`xpath=//dt[normalize-space(.)="${label}"]`);
  if ((await dt.count()) === 0) return null;
  return (await dt.locator("xpath=following-sibling::dd[1]").innerText()).trim();
}

const { browser, page } = await launch();

await page.goto(`${ADMIN}/login`, { waitUntil: "domcontentloaded" });
await page.evaluate(() => window.localStorage.clear());
await loginAdmin(page, "acctpkg-owner@swimsync.test");
await page.goto(`${ADMIN}/accounting`, { waitUntil: "networkidle" });
await page.getByTestId("tile-revenue").waitFor({ timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1000);

const revenueTile = page.getByTestId("tile-revenue");
check("the owner's Accounting page shows figures for the closed month",
  (await revenueTile.count()) === 1,
  (await page.evaluate(() => document.body.innerText)).slice(0, 300));

const sold = await lineValue(page, "+ Packages sold (paid this month)");
check("'+ Packages sold (paid this month)' shows S$270.00 — what was paid, not the S$300 face value",
  sold === "S$270.00", `got ${sold}`);

const revenue = await lineValue(page, "= Revenue");
check("= Revenue is S$360.00 (invoiced S$140.00 + packages S$270.00 − refunds S$50.00)",
  revenue === "S$360.00", `got ${revenue}`);
const refunds = await lineValue(page, "− Package refunds (paid out this month)");
check("'− Package refunds (paid out this month)' shows S$50.00", refunds === "S$50.00", `got ${refunds}`);
const applied = await lineValue(page, "− Packages applied");
check("'− Packages applied' is still its own line (S$60.00), not merged with the sale",
  applied === "S$60.00", `got ${applied}`);

await page.getByRole("button", { name: "About revenue timing" }).click();
const note = await page.getByText(/Invoices count in the month billed/).innerText();
await page.keyboard.press("Escape");
check("the basis note says packages count the month they were paid",
  note.includes("Packages count in the month paid"), note);
await page.screenshot({ path: shot("01-breakdown.png"), fullPage: true });

await browser.close();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(passed === results.length ? 0 : 1);
