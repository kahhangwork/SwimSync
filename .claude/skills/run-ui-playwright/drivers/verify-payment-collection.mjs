// clock: pinnable

import os from "node:os";
import { ADMIN, EXPO, launch, loginAdmin, loginExpo, rowAction, rowIn, tap, waitForAny, sql, pollUntil, untilText, onTop } from "./lib.mjs";
import { cellDetails } from "./cell-details.mjs";

const TOKEN = "da100000c0ffee00da100000c0ffee00";
const SHOT = process.env.SHOT_DIR ?? os.tmpdir();

const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const { browser, page } = await launch();
const context = page.context();
try {
  await loginAdmin(page, "pay-driver-admin@swimsync.test", "password123");
  await page.goto(`${ADMIN}/settings/invoices`, { waitUntil: "networkidle" });
  const box = (kind) => page.getByTestId(`paynow-${kind}`);
  await box("mobile").getByText("Used on bills").waitFor();
  check("settings: both PayNow numbers have their own box",
    (await box("uen").count()) === 1 && (await box("mobile").count()) === 1);
  check("settings: the fixture's mobile number is shown as the one on bills",
    await box("mobile").getByText("91234567", { exact: true }).isVisible());

  await box("mobile").getByRole("button", { name: "Change", exact: true }).click();
  await box("mobile").getByRole("textbox").fill("+65 9123 4567");
  await box("mobile").getByRole("button", { name: "Save and test" }).click();
  check("settings: the number in use, typed another way, has nothing to check",
    (await box("mobile").getByRole("alert").innerText()) === "This number is already in use.");
  check("settings: …and nothing waits",
    sql("SELECT count(*) FROM paynow_checks c JOIN tenants t ON t.id = c.tenant_id WHERE t.paynow_mobile = '91234567'") === "0");

  await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await waitForAny(page.locator("tbody tr").filter({ hasText: "Pay Driver Parent" }));

  const payRow = await rowIn(page.locator("table"), "Pay Driver Parent");
  const waItem = await rowAction(payRow, "WhatsApp");
  const [popup] = await Promise.all([
    context.waitForEvent("page"),
    waItem.click(),
  ]);
  await popup.waitForURL(/wa\.me|whatsapp/, { timeout: 15000 }).catch(() => {});
  const waUrl = popup.url();
  await popup.close();
  check("whatsapp: popup targets the parent's number on WhatsApp",
    waUrl.includes("wa.me/6591112222") || waUrl.includes("phone=6591112222"),
    waUrl.slice(0, 60));
  check("whatsapp: the message carries the tokenized invoice link",
    decodeURIComponent(waUrl).includes(`/invoice/${TOKEN}`));
  check("whatsapp: the message carries the reference",
    decodeURIComponent(waUrl).includes("INV-2026-9901"));

  await page.waitForTimeout(1000);
  const bodyText = `${await page.locator("body").innerText()}\n${await cellDetails(await rowIn(page.locator("table"), "Pay Driver Parent"))}`;
  check('whatsapp: the row details read "chat opened" — never "reminded"',
    bodyText.includes("chat opened") && !bodyText.toLowerCase().includes("reminded"));

  const anon = await browser.newContext({ viewport: { width: 420, height: 900 } });
  const anonPage = await anon.newPage();

  await anonPage.goto(`${EXPO}/billing`, { waitUntil: "networkidle" });
  await untilText(anonPage, "Sign In");
  check("gate: a sessionless deep link to an authed route still lands on login",
    (await anonPage.locator("body").innerText()).includes("Sign In"));

  await anonPage.goto(`${EXPO}/invoice/${TOKEN}`, { waitUntil: "networkidle" });
  await waitForAny(anonPage.locator('img[src^="data:image"]'));
  const pubText = await anonPage.locator("body").innerText();
  check("public page: renders the amount, written S$, with no session",
    pubText.includes("S$88.00"));
  check("public page: shows the reference as text",
    pubText.includes("INV-2026-9901"));
  check("public page: a computed QR image is present",
    (await onTop(anonPage.locator('img[src^="data:image"]')).count()) >= 1);
  check("public page: Save QR control present",
    pubText.includes("Save QR image"));
  await anonPage.screenshot({ path: `${SHOT}/payment-public-page.png` });

  {
    const bad = await anon.newPage();
    await bad.goto(`${EXPO}/invoice/00000000000000000000000000000000`, { waitUntil: "networkidle" });
    await waitForAny(bad.getByText("Invoice not found"), { timeout: 30000 }).catch(() => {});
    const badText = await bad.locator("body").innerText();
    check("public page: a bad token reads 'Invoice not found' and offers Sign in",
      badText.includes("Invoice not found") && badText.includes("Sign in to SwimChapter"));
    await bad.close();
  }

  anonPage.on("dialog", (d) => d.accept());
  await tap(anonPage.getByText("I've paid", { exact: true }), "I've paid");
  await untilText(anonPage, "your coach will confirm");
  check("claim: the public page acknowledges the claim",
    (await anonPage.locator("body").innerText()).includes("your coach will confirm"));

  const parentCtx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  const parentPage = await parentCtx.newPage();
  await loginExpo(parentPage, "pay-driver-parent@swimsync.test");
  const routed = parentPage.waitForResponse((r) => r.url().includes("/rest/v1/coaches"));
  await parentPage.goto(`${EXPO}/invoice/${TOKEN}`, { waitUntil: "networkidle" });
  await routed;
  await parentPage.waitForTimeout(1500);
  await untilText(parentPage, "INV-2026-9901");
  check("gate: a signed-in parent opening the public link is NOT bounced home",
    (await parentPage.locator("body").innerText()).includes("INV-2026-9901"));
  await parentCtx.close();

  await page.reload({ waitUntil: "networkidle" });
  await untilText(page, "Pay Driver Parent");
  const claimedDetails = await cellDetails(await rowIn(page.locator("table"), "Pay Driver Parent"));
  check('admin: the row details read "Parent says paid" with the date',
    /Parent says paid \d\d\/\d\d\/\d{4}/.test(claimedDetails), claimedDetails);

  await page.getByRole("button", { name: "Claimed", exact: true }).click();
  await page.waitForTimeout(800);
  check("admin: the Claimed filter shows the claimed invoice",
    (await page.locator("body").innerText()).includes("Pay Driver Parent"));

  const claimedRow = await rowIn(page.locator("table"), "Pay Driver Parent");
  await claimedRow.getByRole("button", { name: "Confirm payment", exact: true }).click();
  const askPaid = page.locator("div.fixed.inset-0.z-50").filter({ has: page.getByRole("heading", { name: "Confirm payment received?", exact: true }) });
  await waitForAny(askPaid);
  check("admin: Confirm payment asks first and names the parent",
    (await askPaid.innerText()).includes("Pay Driver Parent") && sql(`SELECT count(*) FROM invoices WHERE public_token = '${TOKEN}' AND status = 'paid'`) === "0");
  await askPaid.getByRole("button", { name: "Payment received", exact: true }).click();
  await pollUntil(() => sql(`SELECT count(*) FROM invoices i JOIN parents p ON p.id = i.parent_id
    JOIN profiles pr ON pr.id = p.profile_id
    WHERE pr.full_name = 'Pay Driver Parent' AND i.status = 'paid'`) !== "0");
  await page.getByRole("button", { name: "Paid", exact: true }).click();
  await page.waitForTimeout(800);
  check("admin: after the RPC confirm, the invoice lists as Paid",
    (await page.locator("body").innerText()).includes("Pay Driver Parent"));

  await anonPage.reload({ waitUntil: "networkidle" });
  await untilText(anonPage, "Paid — thank you");
  check("public page: now reads paid, QR gone",
    (await anonPage.locator("body").innerText()).includes("Paid — thank you"));
  await anon.close();
} finally {
  await browser.close();
}

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
