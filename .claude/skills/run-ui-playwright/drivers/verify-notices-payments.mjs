// clock: pinnable
import os from "node:os";
import path from "node:path";
import { ADMIN, addDaysIso, gotoAuthed, launch, loginAdmin, nowSg, onTop, pollUntil, rowIn, sql, todaySg, untilText, waitForAny } from "./lib.mjs";

const EXPECTED_CHECKS = 30;
const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const results = [];
const check = (label, pass, detail = "") => {
  results.push(!!pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};
const is = (label, got, want) => check(label, got === want, got === want ? "" : `wanted ${want}, got ${got}`);

const id = (tail) => `b5010000-0000-0000-0000-0000000000${tail}`;
const [OWNER, TODAY_CLASS, LATER_CLASS, AVA, BEN, NORA] = ["a1", "31", "32", "41", "42", "43"].map(id);
const [INVOICE, PACKAGE] = [id("61"), id("72")];
const today = todaySg();
console.log(`clock: ${nowSg().toISOString()} → today ${today} (SGT)`);

const { browser, page } = await launch();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
const shot = (name) => page.screenshot({ path: path.join(SHOT, `${name}.png`), fullPage: true });
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const kid = (student) => page.locator(`[data-testid="roster-row"][data-student="${student}"]`);
const pressed = async (student) => (await kid(student).locator("[data-status][aria-pressed=true]").allInnerTexts()).join(",");
const notices = (student) =>
  sql(`SELECT COALESCE(string_agg(source || ':' || (withdrawn_at IS NULL) || ':' || (recorded_by = '${OWNER}'), ',' ORDER BY received_at), 'none')
         FROM absence_notices WHERE student_id = '${student}' AND class_id = '${TODAY_CLASS}'`);
const marks = () =>
  sql(`SELECT COALESCE(string_agg(k.full_name || ':' || a.status, ',' ORDER BY k.full_name), 'none') FROM attendance a
         JOIN lesson_sessions l ON l.id = a.lesson_session_id JOIN students k ON k.id = a.student_id WHERE l.class_id = '${TODAY_CLASS}'`);
const saved = (text) => waitForAny(page.getByText(text, { exact: true }));

try {
  await loginAdmin(page, "notices-owner@swimsync.test");
  await gotoAuthed(page, `${ADMIN}/dashboard`);
  const todo = page.getByTestId("todo-claimedPackages");
  await waitForAny(todo);
  const line = await todo.innerText();
  check("Home lists the package a parent says is paid, with the family", line.includes("Package a parent says is paid") && line.includes("Mei Ling Tan"), line);
  await shot("home");
  await todo.getByRole("link").click();
  await page.waitForURL("**/packages");
  check("…and Check opens Packages", true);

  await gotoAuthed(page, `${ADMIN}/calendar?view=agenda&date=${today}`);
  await waitForAny(page.getByText("Parent informed"));
  const informed = await page.locator("li", { hasText: "Parent informed" }).allInnerTexts();
  check("the calendar list labels Ava, and nobody else", informed.length > 0 && informed.every((t) => t.includes("Ava Tan")), informed.join(" | "));
  await page.locator(`[data-lesson-key="${TODAY_CLASS}|${today}"]`).click();
  is("…and so do the lesson's details", await onTop(page.getByTestId("lesson-tooltip").getByText("Parent informed")).count(), 1);
  await shot("calendar");

  await gotoAuthed(page, `${ADMIN}/lessons/${LATER_CLASS}/${addDaysIso(today, 3)}`);
  await waitForAny(kid(AVA));
  is("a coming lesson already shows Ava as Absent", await pressed(AVA), "Absent");
  check("…and can't be saved yet", await page.getByTestId("save-attendance").isDisabled());
  await shot("lesson-later");

  await gotoAuthed(page, `${ADMIN}/lessons/${TODAY_CLASS}/${today}`);
  await waitForAny(kid(AVA));
  is("today, Absent is filled in for Ava", await pressed(AVA), "Absent");
  is("…and Ben is left alone", await pressed(BEN), "");
  is("…and nothing is saved by opening the page", marks(), "none");

  await button(kid(NORA), "Parent informed: Nora Ong").click();
  await saved("Saved. The coach and the parent can see it.");
  is("Parent informed records a message from the school", notices(NORA), "school:true:true");
  is("…and fills in Absent", await pressed(NORA), "Absent");
  await shot("lesson-today");

  await button(kid(NORA), "Undo parent informed: Nora Ong").click();
  await saved("Removed.");
  is("Undo takes that message back and keeps the record", notices(NORA), "school:false:true");
  is("…and clears the Absent it filled in", await pressed(NORA), "");
  is("…and leaves the parent's own message alone", notices(AVA), "parent:true:false");

  await page.getByLabel("Set all to").selectOption("present");
  is("Set all to Present leaves Ava absent", `${await pressed(AVA)}/${await pressed(BEN)}/${await pressed(NORA)}`, "Absent/Present/Present");
  is("…and still nothing is saved", marks(), "none");
  await page.getByTestId("save-attendance").click();
  await saved("Saved 3 marks.");
  is("Save makes it final", marks(), "Ava Tan:absent,Ben Tan:present,Nora Ong:present");
  await waitForAny(kid(AVA));
  is("a marked child keeps the label", await kid(AVA).getByText("Parent informed", { exact: true }).count(), 1);
  is("…and has no button to record or undo", await page.getByRole("button", { name: /arent informed:/ }).count(), 0);

  await gotoAuthed(page, `${ADMIN}/invoices`);
  const table = page.locator("table", { hasText: "Mei Ling Tan" });
  const invoice = () => rowIn(table, "Mei Ling Tan");
  const bill = () => sql(`SELECT status || '/' || net_amount || '/' || (paid_claimed_at IS NULL) || '/' || (not_received_at IS NULL) FROM invoices WHERE id = '${INVOICE}'`);
  await waitForAny(button(page, "Not received"));
  is("only the invoice a parent claimed offers Not received", await button(page, "Not received").count(), 1);
  await shot("invoices-claimed");
  await button(await invoice(), "Not received").click();
  const asks = page.getByText(/will see that you haven.t received/);
  check("the popup names the family and the amount", /^Mei Ling Tan .*S\$160\.00/.test(await asks.innerText()), await asks.innerText());
  await shot("invoices-popup");
  sql(`UPDATE invoices SET paid_claimed_at = paid_claimed_at + interval '1 hour' WHERE id = '${INVOICE}'`);
  await button(page, "Yes, not received").click();
  await waitForAny(page.getByText(/^Not saved: the parent has said they paid again/));
  is("a newer claim is never cleared by an old popup", bill(), "outstanding/160.00/false/true");
  const reread = page.waitForResponse((r) => r.url().endsWith("/rpc/invoice_table") && r.request().method() === "POST");
  await button(page, "Go back").click();
  await (await reread).finished();
  await pollUntil(async () => (await button(page, "Not received").count()) === 1);
  await button(await invoice(), "Not received").click();
  await button(page, "Yes, not received").click();
  await saved("Saved. The parent can see it.");
  is("Not received puts the invoice back to unpaid, amount unchanged", bill(), "outstanding/160.00/true/false");
  is("…and keeps who said so", sql(`SELECT count(*) FROM payment_not_received WHERE invoice_id = '${INVOICE}' AND recorded_by = '${OWNER}'`), "1");
  await waitForAny((await invoice()).getByText(/^Not received, /));
  check("…and the row says when", true);
  await shot("invoices-after");

  await gotoAuthed(page, `${ADMIN}/packages`);
  await waitForAny(button(page, "Not received"));
  await shot("packages-claimed");
  await button(page, "Not received").click();
  await shot("packages-popup");
  await button(page, "Yes, not received").click();
  await saved("Saved. The parent can see it.");
  is("a package goes back to waiting for payment, price unchanged",
    sql(`SELECT status || '/' || amount_payable || '/' || (paid_claimed_at IS NULL) || '/' || (not_received_at IS NULL) FROM parent_packages WHERE id = '${PACKAGE}'`),
    "pending/350.00/true/false");
  await waitForAny(page.getByText(/^Not received, /));
  is("…with no second button", await button(page, "Not received").count(), 0);
  await shot("packages-after");

  await gotoAuthed(page, `${ADMIN}/business`);
  const phone = page.getByLabel("Contact number", { exact: true });
  await waitForAny(phone);
  await phone.fill("6123 4567");
  await shot("settings");
  await button(page, "Save changes").click();
  await untilText(page, "Saved");
  is("the contact number is saved in full", sql(`SELECT contact_phone FROM tenants WHERE id = '${id("01")}'`), "+6561234567");
  await gotoAuthed(page, `${ADMIN}/business`);
  await waitForAny(phone);
  is("…and shown again after a reload", await phone.inputValue(), "6123 4567");

  check("no page errors", pageErrors.length === 0, pageErrors.join(" | "));
} catch (e) {
  await shot("crash").catch(() => {});
  check(`the driver ran to completion — it crashed: ${e.message}`, false, String(e.stack ?? e).slice(0, 400));
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(results.length > 0 && passed === results.length && results.length === EXPECTED_CHECKS ? 0 : 1);
}
