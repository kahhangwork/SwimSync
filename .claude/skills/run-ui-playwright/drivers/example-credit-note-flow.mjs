
import { launch, tap, loginExpo, loginAdmin, dumpText, untilText, EXPO, ADMIN } from "./lib.mjs";

const COACH = process.env.COACH_EMAIL || "coach@swimsync.test";
const PARENT = process.env.PARENT_EMAIL || "cn-test-parent@swimsync.test";
const CLASS_NAME = process.env.CLASS_NAME || "CN Test Class";
const SESSION_DATE = process.env.SESSION_DATE || "3 Jan 2026";
const SHOT_DIR = process.env.SHOT_DIR || "/tmp";

{
  const { browser, page } = await launch({ mobile: true });
  try {
    await loginExpo(page, COACH);
    await tap(page.locator('a[href="/classes"]'), "Classes tab");
    await untilText(page, CLASS_NAME, { visible: true });
    await tap(page.getByText(CLASS_NAME, { exact: true }), `${CLASS_NAME} card`);
    await untilText(page, SESSION_DATE, { visible: true });
    await tap(page.getByText(new RegExp(SESSION_DATE)), "past session row");
    await untilText(page, "Save Attendance", { visible: true });
    await tap(page.getByText("Absent", { exact: true }), "Absent");
    await page.waitForTimeout(1000);
    await tap(page.getByText("Save Attendance", { exact: true }), "Save");
    await untilText(page, "Attendance saved.", { visible: true });
    await page.screenshot({ path: `${SHOT_DIR}/cn-coach-saved.png`, fullPage: true });
    console.log("coach edit done — assert a credit_notes row now exists in the DB");
  } finally { await browser.close(); }
}

{
  const { browser, page } = await launch({ mobile: true });
  try {
    await loginExpo(page, PARENT);
    await tap(page.locator('a[href="/billing"]'), "Billing tab");
    await untilText(page, "Credit Notes", { visible: true });
    await tap(page.getByText("Credit Notes", { exact: true }), "Credit Notes tab");
    await untilText(page, ["CN-", "No credit notes"], { visible: true });
    await dumpText(page);
    await page.screenshot({ path: `${SHOT_DIR}/cn-parent.png`, fullPage: true });
  } finally { await browser.close(); }
}

{
  const { browser, page } = await launch({ mobile: false });
  try {
    await loginAdmin(page);
    await page.goto(`${ADMIN}/credit-notes`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2000);
    await dumpText(page, 1500);
    await page.screenshot({ path: `${SHOT_DIR}/cn-admin.png`, fullPage: true });
  } finally { await browser.close(); }
}

console.log("now: POST generate-invoices for the next month, then re-check parent Invoices tab");
