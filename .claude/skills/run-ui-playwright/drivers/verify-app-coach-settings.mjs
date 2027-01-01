// clock: pinnable

import os from "node:os";
import { launch, loginExpo, pressByText, expectDialog, waitForAny, sheetText, closeSheet } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => `${SHOT}/app-coach-settings-${n}.png`;

const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};
const waitOk = (p) => p.then(() => true).catch(() => false);

const { browser, page } = await launch();
try {
  await loginExpo(page, "coach@swimsync.test");

  await pressByText(page, "Me");
  await waitForAny(page.getByText("No PayNow ID set yet", { exact: true }), { timeout: 20000 });
  await pressByText(page, "PayNow");
  const popup = await sheetText(page, /PayNow QR Code/);
  check(
    "A: with no number, the PayNow popup names the admin page that adds one",
    /No PayNow ID set yet\. .*admin panel \(Settings → Invoices and PayNow\)/s.test(popup),
    popup.replace(/\s+/g, " ").slice(0, 300)
  );
  check("A: the popup offers no picture upload", !/upload|fallback|replace/i.test(popup));
  await page.screenshot({ path: shot("A-paynow") });
  await closeSheet(page);
  check("A: closing it returns to Me", await waitOk(waitForAny(page.getByText("Sign out", { exact: true }), { timeout: 15000 })));

  expectDialog(page, "accept");
  await pressByText(page, "Sign out");
  check("B: coach Sign Out lands on /login", await waitOk(page.waitForURL(/\/login/, { timeout: 15000 })), page.url());
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByPlaceholder("you@email.com").waitFor({ timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(3000);
  check("B: …and a reload stays signed out", /\/login/.test(page.url()), page.url());
} catch (e) {
  check("driver completed without throwing", false, String(e));
  await page.screenshot({ path: shot("FAIL") }).catch(() => {});
} finally {
  await browser.close().catch(() => {});
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
}
