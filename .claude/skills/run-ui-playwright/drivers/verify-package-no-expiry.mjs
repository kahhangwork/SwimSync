// clock: pinnable
import os from "node:os";
import path from "node:path";
import { loginAdmin, loginExpo, tap, rowIn, rowAction, rowActionCount, gotoAuthed, dumpText, launch, sql, ADMIN, EXPO, untilText, pickOption, fieldSelect } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (name) => path.join(SHOT, `nxpk-${name}.png`);
const results = [];
function check(label, pass, detail = "") {
  results.push({ label, pass });
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}
async function section(name, fn) {
  console.log(`\n── ${name}`);
  try { await fn(); } catch (e) { check(`${name}: ran to the end`, false, String(e.message ?? e).split("\n")[0]); }
}
const flat = (text) => text.replace(/\s+/g, " ").trim();
const placeholder = (text) => /\b(37|12) weeks?\b/.test(text);
const ID = (tail) => `e7d00000-0000-0000-0000-${tail}`;
const value = (tail) => sql(`SELECT value_remaining::int FROM parent_packages WHERE id = '${ID(tail)}'`);

const { browser, ctx: spareCtx } = await launch();
await spareCtx.close();
const desktop = await browser.newContext({ viewport: { width: 1440, height: 1100 }, timezoneId: "Asia/Singapore" });
const admin = await desktop.newPage();
const mobile = async () => {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 }, isMobile: true, timezoneId: "Asia/Singapore" });
  return ctx.newPage();
};
const table = (header) => admin.locator("table").filter({ has: admin.getByRole("columnheader", { name: header }) });
const dialog = (heading) => admin.locator("div.fixed.inset-0").filter({ has: admin.getByRole("heading", { name: heading }) });

await section("1. admin Packages and Packages for sale", async () => {
  await loginAdmin(admin, "nxpk-owner@swimsync.test");
  await admin.goto(`${ADMIN}/settings/packages`, { waitUntil: "networkidle" });
  const product = await rowIn(table("Validity"), "NXPK Open");
  check("the catalogue shows No end date, not the placeholder weeks",
    /No end date/.test(await product.innerText()) && !placeholder(await product.innerText()), flat(await product.innerText()));
  await product.getByRole("button", { name: "Retire" }).click();
  const retire = flat(await dialog("Retire this package?").innerText());
  check("so does the Retire dialog", /No end date/.test(retire) && !placeholder(retire), retire.slice(0, 160));
  await dialog("Retire this package?").getByRole("button", { name: "Keep it" }).click();

  check("nowhere on Packages for sale shows the placeholder weeks", !/\b37\b/.test(await admin.locator("body").innerText()));

  await admin.goto(`${ADMIN}/packages`, { waitUntil: "networkidle" });
  const nia = await rowIn(table("Remaining"), "NXPK Nia Parent");
  const oli = await rowIn(table("Remaining"), "NXPK Oli Parent");
  for (const [name, row] of [["sold without one", nia], ["with its end date removed", oli]]) {
    check(`a held package ${name} shows No end date and offers no Extend`,
      /No end date/.test(await row.innerText()) && (await rowActionCount(row, "Extend")) === 0, flat(await row.innerText()));
  }
  await oli.getByRole("button", { name: /^Details: / }).click();
  await admin.waitForTimeout(600);
  const details = flat(await admin.locator("body").innerText());
  check("its details drop the day counts that no longer apply", !/\+5 days/.test(details) && !/NXPK goodwill/.test(details));
  await admin.keyboard.press("Escape");
  await admin.screenshot({ path: shot("admin-packages"), fullPage: true });

  const pending = await rowIn(table("Requested"), "NXPK Pia Parent");
  await (await rowAction(pending, "Payment received")).click();
  const confirm = flat(await dialog("Confirm payment received?").innerText());
  check("Confirm payment says it has no end date", /has no end date/.test(confirm) && !/validity runs/.test(confirm), confirm.slice(0, 200));
  await dialog("Confirm payment received?").getByRole("button", { name: "Not yet" }).click();
  check("nowhere on the page shows the placeholder weeks", !/\b37\b/.test(await admin.locator("body").innerText()));
});

await section("2. Check marked lessons works without dates", async () => {
  await (await rowAction(await rowIn(table("Remaining"), "NXPK Nia Parent"), "Check marked lessons")).click();
  await admin.getByText("Lessons already marked").waitFor({ timeout: 15000 });
  const text = flat(await admin.locator("body").innerText());
  check("it lists the lesson marked before the package was recorded", /1 lesson marked since NXPK Open/.test(text) && /1 lesson from this package/.test(text));
  await admin.getByRole("button", { name: "Draw from package" }).click();
  await admin.getByTestId("backlog-drawn").waitFor({ timeout: 15000 });
  check("Draw takes one lesson (S$300 → S$270)", value("00000000e0a0") === "270", value("00000000e0a0"));
  await admin.getByRole("button", { name: "Close" }).click();
});

await section("3. admin Students", async () => {
  await admin.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
  const row = await rowIn(admin.locator("table"), "Nia Nxpk");
  await admin.waitForFunction(() => /No end date/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  check("the Expires column shows No end date", /No end date/.test(await row.innerText()), flat(await row.innerText()));
  await row.getByRole("button", { name: "Nia Nxpk", exact: true }).click();
  await admin.getByRole("button", { name: "Account", exact: true }).click();
  await untilText(admin, "Lessons left", { visible: true });
  const drawer = flat(await admin.locator("dl").filter({ hasText: "Lessons left" }).innerText());
  check("so does the student's package panel", /Expires No end date/.test(drawer), drawer);
  await admin.screenshot({ path: shot("admin-students"), fullPage: true });
});

await section("4. admin Make-ups: only a family with no open-ended package is warned about expiry", async () => {
  for (const [kid, warned] of [["Quin", true], ["Pia", false]]) {
    await admin.goto(`${ADMIN}/makeups`, { waitUntil: "networkidle" });
    await admin.getByRole("button", { name: "Book a make-up", exact: true }).click();
    const form = dialog("Book a make-up");
    await form.getByRole("button", { name: new RegExp(`^${kid} Nxpk`) }).click();
    await pickOption(fieldSelect(form, "Class to join"), "NXPK Other");
    const lesson = form.locator("#makeup-lesson-date");
    await lesson.selectOption({ index: (await lesson.locator("option").count()) - 1 });
    await form.getByText("Checking package expiry…").waitFor({ state: "detached", timeout: 15000 });
    await admin.waitForTimeout(800);
    const text = flat(await form.innerText());
    const says = /package expires/.test(text);
    check(`${kid}'s family, whose dated package ends first, is ${warned ? "" : "not "}warned about the latest lesson`,
      says === warned && !/Could not check package expiry/.test(text), text.slice(-160));
  }
  await admin.screenshot({ path: shot("admin-makeup"), fullPage: true });
});

await section("5. parent Billing", async () => {
  const page = await mobile();
  await loginExpo(page, "nxpk-parent-nia@swimsync.test");
  await gotoAuthed(page, `${EXPO}/`);
  await tap(page.getByText("Billing", { exact: true }), "Billing tab");
  await untilText(page, "Packages", { visible: true });
  await tap(page.getByText("Packages", { exact: true }), "Packages tab");
  await untilText(page, "lessons remaining", { visible: true });
  const text = flat(await dumpText(page, 5000));
  await page.screenshot({ path: shot("parent-billing"), fullPage: true });
  check("the held package reads Valid until · No end date", /Valid until No end date/.test(text), text.slice(0, 300));
  check("Buy a package says no end date for it and weeks for the dated one",
    /S\$300\.00 ?, no end date\./.test(text) && /valid 12 weeks from its start date/.test(text) && !/\b37\b/.test(text), text.match(/Buy a package.*/)?.[0].slice(0, 300));
});

await section("6. the public pay page", async () => {
  const page = await mobile();
  await page.goto(`${EXPO}/package/${sql(`SELECT public_token FROM parent_packages WHERE id = '${ID("00000000e0c0")}'`)}`);
  await untilText(page, "Reference:", { visible: true });
  const text = flat(await page.locator("body").innerText());
  await page.screenshot({ path: shot("pay-page"), fullPage: true });
  check("the offer says No end date and gives no calculated date", /No end date/.test(text) && !/Valid until/.test(text), text.slice(0, 300));
});

await browser.close();
const failed = results.filter((r) => !r.pass).length;
console.log(`\n=== ${results.length - failed}/${results.length} checks passed ===`);
console.log(`screenshots: ${SHOT}`);
process.exit(failed === 0 && results.length > 0 ? 0 : 1);
