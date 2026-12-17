// clock: pinnable

import { EXPO, launch, loginExpo, tap, visibleText, expectDialog, settles, untilText } from "./lib.mjs";

const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const { browser, page } = await launch({ mobile: true });

const dialogs = [];
page.on("dialog", (d) => dialogs.push(d.message()));

try {
  await loginExpo(page, "pay-driver-parent@swimsync.test");

  await tap(page.getByRole("tab").filter({ has: page.getByText("Billing", { exact: true }) }), "billing tab");
  await settles(page, () => /\/billing/.test(location.pathname));
  await untilText(page, "INV-2026-9901", { visible: true });
  check(
    "the Billing tab is actually open",
    /\/billing/.test(page.url()),
    page.url()
  );

  let body = await visibleText(page);
  check("the outstanding invoice is listed", body.includes("INV-2026-9901"), "");
  check("the list card offers Pay via PayNow", body.includes("Pay via PayNow"));
  check("the list card offers I've paid", body.includes("I've paid"));
  check(
    "the claimed line is NOT shown before any claim",
    !body.includes("told your coach")
  );

  const urlBeforePay = page.url();
  await tap(page.getByText("Pay via PayNow", { exact: true }), "pay via paynow");
  await settles(page, () => /\/billing\/paynow/.test(location.pathname));
  check(
    "Pay via PayNow opens the PayNow screen carrying invoiceId",
    /\/billing\/paynow\?invoiceId=/.test(page.url()),
    page.url()
  );
  check(
    "…and it did NOT route via the invoice detail screen",
    !/\/billing\/invoice\//.test(page.url()),
    urlBeforePay
  );

  await page.goBack();
  await page.waitForTimeout(6000);
  check(
    "back on the invoice list",
    /\/billing/.test(page.url()) && !/paynow/.test(page.url()),
    page.url()
  );

  dialogs.length = 0;
  const urlBeforeClaim = new URL(page.url()).pathname;
  expectDialog(page, "accept");
  await tap(page.getByText("I've paid", { exact: true }), "i've paid (list card)");
  await untilText(page, "told your coach", { visible: true });

  check(
    "claiming raised EXACTLY ONE confirm dialog",
    dialogs.length === 1,
    `saw ${dialogs.length}: ${JSON.stringify(dialogs)}`
  );
  check(
    "…and it was the claim's own copy",
    dialogs.length === 1 && /made the PayNow transfer/.test(dialogs[0]),
    dialogs[0] ?? "none"
  );
  check(
    "the press did NOT also fire the card's navigation",
    new URL(page.url()).pathname === urlBeforeClaim,
    `${urlBeforeClaim} -> ${new URL(page.url()).pathname}`
  );

  body = await visibleText(page);
  check(
    "the card now says the coach has been told",
    body.includes("told your coach") && body.includes("confirm it"),
    ""
  );
  check(
    "the I've paid button is gone (a claim is one-way)",
    !body.includes("I've paid")
  );
  check(
    "Pay via PayNow REMAINS — a claim is a statement, not a payment",
    body.includes("Pay via PayNow")
  );

  await page.reload({ waitUntil: "domcontentloaded" });
  await untilText(page, "Billing", { visible: true });
  await tap(page.getByRole("tab").filter({ has: page.getByText("Billing", { exact: true }) }), "billing tab after reload");
  await settles(page, () => /\/billing/.test(location.pathname));
  await untilText(page, "INV-2026-9901", { visible: true });
  check(
    "the Billing tab is open again after the reload",
    /\/billing/.test(page.url()),
    page.url()
  );
  body = await visibleText(page);
  check(
    "the claim persisted across a reload (paid_claimed_at is fetched by the LIST)",
    body.includes("told your coach"),
    ""
  );
  check(
    "the invoice is still UNPAID — claiming never changes status (PRD §7.21)",
    /\bClaimed\b/.test(body) && !/^Paid$/m.test(body) && body.includes("Pay via PayNow"),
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
