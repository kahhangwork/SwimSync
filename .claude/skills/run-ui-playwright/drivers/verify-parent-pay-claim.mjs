// clock: pinnable

import { EXPO, launch, loginExpo, tap, onTop, sql, pollUntil, visibleText, waitForAny, openParent, parentLoaded, inSheet, sheetText, sheet } from "./lib.mjs";

const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const { browser, page } = await launch({ mobile: true });

const dialogs = [];
page.on("dialog", (d) => dialogs.push(d.message()));

try {
  const claimedInDb = () => sql(`SELECT paid_claimed_at IS NOT NULL FROM invoices WHERE reference_number = 'INV-2026-9901'`) === "t";
  const payButton = page.getByRole("button", { name: "Pay", exact: true });
  const waiting = page.getByText("You said this is paid. The school will confirm it.", { exact: true });
  await loginExpo(page, "pay-driver-parent@swimsync.test");
  let body = `\n${await openParent(page, "Payments")}\n`;
  check("Payments is actually open", new URL(page.url()).pathname === "/billing", page.url());
  check("the unpaid invoice is listed with its amount", body.includes("\nTo pay\nS$88.00\n"), body.replace(/\n/g, " | "));
  check("it offers Pay", (await onTop(payButton).count()) === 1);
  check("the tab says one payment is left", (await onTop(page.locator('a[href="/billing"]')).getAttribute("aria-label")) === "Payments, 1 to pay");
  check("nothing says it was paid before any claim", (await onTop(waiting).count()) === 0);

  await tap(payButton, "Pay");
  const pay = await sheetText(page, /PayNow to/);
  check("Pay opens the payment sheet for this invoice", /Pay S\$88\.00/.test(pay) && pay.includes("INV-2026-9901"), pay.replace(/\n/g, " | "));
  check("…with a QR", (await sheet(page).locator('img[src^="data:image"]').count()) > 0);
  check("…on the same page", new URL(page.url()).pathname === "/billing", page.url());

  await tap(inSheet(page, "I've paid"), "I've paid");
  const ask = await sheetText(page, "Have you sent S$88.00?");
  check("claiming asks EXACTLY ONCE, in the app", dialogs.length === 0 && /only after your bank app shows the transfer/.test(ask), JSON.stringify(dialogs));
  check("nothing is saved before the answer", !claimedInDb());
  await tap(inSheet(page, "Not yet"), "Not yet");
  await waitForAny(inSheet(page, "I've paid"));
  check("Not yet goes back to the payment, and saves nothing", !claimedInDb());

  await tap(inSheet(page, "I've paid"), "I've paid");
  await sheetText(page, "Have you sent S$88.00?");
  await tap(inSheet(page, "Yes, I've paid"), "Yes, I've paid");
  await waitForAny(waiting);
  await pollUntil(claimedInDb);
  check("the card now says the school has been told", (await onTop(waiting).count()) === 1);
  check("the Pay button is gone (a claim is one-way)", (await onTop(payButton).count()) === 0);
  check("the sheet closed by itself", (await page.getByRole("dialog").count()) === 0);

  await page.goto(`${EXPO}/billing`, { waitUntil: "domcontentloaded" });
  await waitForAny(waiting);
  await parentLoaded(page);
  check("the claim persisted across a reload", (await onTop(waiting).count()) === 1);
  check("…and the tab no longer counts it", (await onTop(page.locator('a[href="/billing"]')).getAttribute("aria-label")) === "Payments");
  body = `\n${await visibleText(page)}\n`;
  check(
    "the invoice is still UNPAID — claiming never changes status (PRD §7.21)",
    body.includes("\nWaiting\n") && !body.includes("\nPaid\n") &&
      sql(`SELECT status FROM invoices WHERE reference_number = 'INV-2026-9901'`) === "outstanding",
    ""
  );
} catch (e) {
  check("driver completed without throwing", false, String(e));
} finally {
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  await browser.close();
  process.exit(passed === results.length ? 0 : 1);
}
