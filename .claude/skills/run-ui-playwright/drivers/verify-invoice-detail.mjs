// clock: pinnable

import os from "node:os";
import { launch, loginExpo, gotoAuthed, pressByText, visibleText, untilText, sql, todaySg, addDaysIso, sgLabel, EXPO } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const PARENT = "parent-detail-parent@swimsync.test";
const STRANGER = "parent-detail-stranger@swimsync.test";
const UNPAID = "ac900000-0000-0000-0000-0000000000b2";
const PAID = "ac900000-0000-0000-0000-0000000000b1";

const results = [];
const check = (label, pass, detail = "") => {
  results.push(!!pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${!pass && detail ? ` — ${detail}` : ""}`);
};
const flat = (s) => s.replace(/\n/g, " | ");
const full = (iso) => sgLabel(iso, { day: "numeric", month: "short", year: "numeric" });
const monthName = (ym) => sgLabel(`${ym}-01`, { month: "long", year: "numeric" });
const pair = (text, label, value) => text.includes(`\n${label}\n${value}\n`);
const path = (page) => new URL(page.url()).pathname;

const pre = sql(`SELECT string_agg(reference_number || ':' || status || ':' || net_amount || ':' || (app_today() - due_date), ',' ORDER BY reference_number) || '|' || app_today()
                   FROM invoices WHERE id::text LIKE 'ac900000-%' AND paid_claimed_at IS NULL`);
if (!/^INV-PD-0001:paid:31\.00:-?\d+,INV-PD-0002:outstanding:47\.00:1\|/.test(pre) || !pre.endsWith(`|${todaySg()}`)) {
  console.error(`✗ fixture not in its starting state (${pre}) — load fixtures-parent-detail.sql`);
  process.exit(1);
}
const [month, paidMonth] = sql(`SELECT string_agg(trim(billing_month), ',' ORDER BY billing_month DESC) FROM invoices WHERE id::text LIKE 'ac900000-%'`).split(",");

const { browser, page } = await launch();

const read = async (needle) => {
  await untilText(page, "Lesson Breakdown", { visible: true });
  await untilText(page, needle, { visible: true });
  return `\n${await visibleText(page)}\n`;
};

try {
  await loginExpo(page, PARENT);
  await pressByText(page, "Billing");
  await untilText(page, "View Details", { visible: true });
  await pressByText(page, "View Details");
  const due = await read("INV-PD-0002");
  await page.screenshot({ path: `${SHOT}/invoice-detail-unpaid.png`, fullPage: true });

  check("View Details opens the unpaid invoice", path(page) === `/billing/invoice/${UNPAID}`, page.url());
  check("it names the month, the business and the reference",
    due.includes(`\n${monthName(month)}\n`) && due.includes("\nFrom Detail Swim\n") && due.includes("\nINV-PD-0002\n"), flat(due));
  check("generated half an hour into an SGT day, it shows that day",
    due.includes(`\nGenerated ${full(`${todaySg().slice(0, 7)}-01`)}\n`), flat(due));
  check("a day past its due date it is badged Overdue and says since when",
    due.includes("\nOverdue\n") && due.includes(`\nOverdue — was due ${sgLabel(addDaysIso(todaySg(), -1), { day: "numeric", month: "short" })}\n`), flat(due));

  check("the lessons total is the full price", pair(due, "3 lessons", "S$92.00"), flat(due));
  check("the package and the credit are taken off", pair(due, "Package", "−S$30.00") && pair(due, "Credit", "−S$25.00"), flat(due));
  check("a prior balance is added on", pair(due, "Adjustment from a prior invoice", "+S$10.00"), flat(due));
  check("To pay is what is left", pair(due, "To pay", "S$47.00"), flat(due));

  const at = ["Detail First", "Detail Middle", "Detail Last"].map((t) => due.indexOf(`\n${t}\n`));
  check("lessons are listed in date order, not the order they were stored", at[0] > 0 && at[0] < at[1] && at[1] < at[2], at.join(","));
  check("a lesson line shows its date, child, attendance and price",
    due.includes(`\nDetail Middle\n${full(`${month}-09`)} · Dana Detail\nPresent\nS$29.00\n`), flat(due));
  check("only the lesson the package paid for says so",
    due.includes("\nPresent\nPaid by package · Detail 4-Pack\nS$30.00\n") && due.split("Paid by package").length === 2, flat(due));
  check("the credit note is listed with its reason and amount",
    due.includes("\nCredit Notes Applied\nCN-PD-0001\nDetail rain correction\n−S$25.00\n"), flat(due));
  check("I've paid is offered", due.includes("\nI've paid\n"), flat(due));

  await pressByText(page, "Pay via PayNow QR");
  await page.waitForURL(/\/billing\/paynow/, { timeout: 15000 }).catch(() => {});
  await untilText(page, "PayNow Payment", { visible: true });
  check("Pay via PayNow QR opens the payment screen for this invoice",
    path(page) === "/billing/paynow" && new URL(page.url()).searchParams.get("invoiceId") === UNPAID, page.url());

  await gotoAuthed(page, `${EXPO}/billing/invoice/${PAID}`);
  const paid = await read("INV-PD-0001");
  await page.screenshot({ path: `${SHOT}/invoice-detail-paid.png`, fullPage: true });
  check("a paid invoice is badged Paid, with the day it was paid",
    paid.includes("\nPaid\n") && paid.includes(`\nGenerated ${full(`${month}-01`)} · Paid ${full(`${month}-03`)}\n`) && paid.includes(`\n${monthName(paidMonth)}\n`), flat(paid));
  check("it shows a Total and one lesson, not an amount to pay",
    pair(paid, "1 lesson", "S$31.00") && pair(paid, "Total", "S$31.00") && !paid.includes("\nTo pay\n") && !/\n(Due|Overdue)/.test(paid), flat(paid));
  check("it offers no way to pay again", !paid.includes("Pay via PayNow QR") && !paid.includes("I've paid"), flat(paid));
  check("with nothing taken off, no package, credit or adjustment is shown",
    !/\n(Package|Credit|Adjustment from a prior invoice|Credit Notes Applied)\n/.test(paid), flat(paid));

  await loginExpo(page, STRANGER);
  await page.goto(`${EXPO}/billing/invoice/${UNPAID}`, { waitUntil: "domcontentloaded" });
  await untilText(page, "Could not load invoice.", { visible: true });
  const stranger = await visibleText(page);
  check("another family at the same business cannot open this invoice",
    stranger.includes("Could not load invoice.") && !stranger.includes("INV-PD"), flat(stranger));
} catch (e) {
  await page.screenshot({ path: `${SHOT}/invoice-detail-FAIL.png`, fullPage: true }).catch(() => {});
  check("the driver ran to completion", false, String(e.stack ?? e).slice(0, 600));
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(results.length > 0 && passed === results.length ? 0 : 1);
}
