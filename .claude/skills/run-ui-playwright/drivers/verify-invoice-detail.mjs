// clock: pinnable

import os from "node:os";
import { launch, loginExpo, gotoAuthed, tap, untilText, visibleText, openParent, inSheet, sheet, sheetText, closeSheet, waitForAny, sql, todaySg, addDaysIso, sgLabel, EXPO } from "./lib.mjs";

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
const monthName = (ym) => sgLabel(`${ym}-01`, ym.slice(0, 4) === todaySg().slice(0, 4) ? { month: "long" } : { month: "long", year: "numeric" });
const pair = (text, label, value) => text.includes(`\n${label}\n${value}\n`);

const pre = sql(`SELECT string_agg(reference_number || ':' || status || ':' || net_amount || ':' || (app_today() - due_date), ',' ORDER BY reference_number) || '|' || app_today()
                   FROM invoices WHERE id::text LIKE 'ac900000-%' AND paid_claimed_at IS NULL`);
if (!/^INV-PD-0001:paid:31\.00:-?\d+,INV-PD-0002:outstanding:47\.00:1\|/.test(pre) || !pre.endsWith(`|${todaySg()}`)) {
  console.error(`✗ fixture not in its starting state (${pre}) — load fixtures-parent-detail.sql`);
  process.exit(1);
}
const [month, paidMonth] = sql(`SELECT string_agg(trim(billing_month), ',' ORDER BY billing_month DESC) FROM invoices WHERE id::text LIKE 'ac900000-%'`).split(",");

const { browser, page } = await launch();

const day = (iso) => sgLabel(iso).replace(",", "");
const read = async (want) => (await sheetText(page, want)).replace(/\n+/g, "\n");

try {
  await loginExpo(page, PARENT);
  const list = `\n${await openParent(page, "Payments")}\n`;
  check("the unpaid invoice is listed with its month and what is left to pay",
    list.includes(`\nTo pay\nS$47.00\nDana, 3 lessons in ${monthName(month)}\n`), flat(list));
  check("a day past its due date it says it is overdue, and since when",
    list.includes(`\nOverdue. It was due ${sgLabel(addDaysIso(todaySg(), -1), { day: "numeric", month: "short" })}\n`), flat(list));
  await tap(page.getByRole("button", { name: "Pay", exact: true }), "Pay");
  const pay = await read(/PayNow to/);
  check("Pay opens the payment sheet for this invoice", pay.includes("\nPay S$47.00\n") && pay.includes("INV-PD-0002") && pay.includes("PayNow to Detail Swim"), flat(pay));
  check("I've paid is offered", pay.includes("\nI've paid\n"), flat(pay));

  await tap(inSheet(page, "See each lesson"), "See each lesson");
  const due = await read("To pay");
  await page.screenshot({ path: `${SHOT}/invoice-detail-unpaid.png`, fullPage: true });
  check("See each lesson names the month and the reference", due.includes(`\n${monthName(month)}\n`) && due.includes("\nINV-PD-0002\n"), flat(due));
  check("the lessons total is the full price", pair(due, "Lessons", "S$92.00"), flat(due));
  check("the package and the credit are taken off",
    pair(due, "Paid by package", "−S$30.00") && due.includes("\nCredit\n−S$25.00\n"), flat(due));
  check("a prior balance is added on", pair(due, "Change to an earlier bill", "S$10.00"), flat(due));
  check("To pay is what is left", pair(due, "To pay", "S$47.00"), flat(due));
  const at = ["Detail First", "Detail Middle", "Detail Last"].map((t) => due.indexOf(`\n${t}`));
  check("lessons are listed in date order, not the order they were stored", at[0] > 0 && at[0] < at[1] && at[1] < at[2], at.join(","));
  check("a lesson line shows its date, child and price",
    due.includes(`\n${day(`${month}-09`)}, Dana\nDetail Middle\nS$29.00\n`), flat(due));
  await waitForAny(sheet(page).getByText(/From Detail 4-Pack/)).catch(() => {});
  const funded = await read("To pay");
  check("only the lesson the package paid for says so",
    funded.includes("\nDetail First. From Detail 4-Pack\nS$30.00\n") && funded.split("From Detail 4-Pack").length === 2, flat(funded));
  check("the credit says which lesson it came from", due.includes(`\nCredit\n−S$25.00\nFrom ${day(`${paidMonth}-05`)}\n`), flat(due));
  await closeSheet(page);

  await gotoAuthed(page, `${EXPO}/billing/invoice/${PAID}`);
  const paid = await read("INV-PD-0001");
  await page.screenshot({ path: `${SHOT}/invoice-detail-paid.png`, fullPage: true });
  check("the old address of a paid invoice still opens it, with the day it was paid",
    paid.includes(`\n${monthName(paidMonth)}\n`) && pair(paid, "Paid", full(`${month}-03`)), flat(paid));
  check("it shows a Total, not an amount to pay",
    pair(paid, "Total", "S$31.00") && !paid.includes("\nTo pay\n"), flat(paid));
  check("it offers no way to pay again", !/PayNow|I've paid/.test(paid), flat(paid));
  check("with nothing taken off, no package, credit or earlier bill is shown",
    !/\n(Paid by package|Credit|Change to an earlier bill)\n/.test(paid), flat(paid));
  check("it says the lesson was corrected, and where the money went",
    paid.includes(`\nCorrected\n${day(`${paidMonth}-05`)}, S$25.00 came off a later invoice\n`), flat(paid));

  await loginExpo(page, STRANGER);
  await page.goto(`${EXPO}/billing/invoice/${UNPAID}`, { waitUntil: "domcontentloaded" });
  await untilText(page, "Nothing to pay", { visible: true });
  const stranger = await visibleText(page);
  check("another family at the same business cannot open this invoice",
    (await page.getByRole("dialog").count()) === 0 && !/INV-PD|S\$47\.00/.test(stranger), flat(stranger));
} catch (e) {
  await page.screenshot({ path: `${SHOT}/invoice-detail-FAIL.png`, fullPage: true }).catch(() => {});
  check("the driver ran to completion", false, String(e.stack ?? e).slice(0, 600));
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(results.length > 0 && passed === results.length ? 0 : 1);
}
