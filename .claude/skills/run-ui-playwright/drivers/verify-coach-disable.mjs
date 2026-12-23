// clock: pinnable

import os from "node:os";
import { launch, loginAdmin, loginExpo, appLoginDies as appLoginDiesOn, loginVerdictDetail, ADMIN, rowAction, rowActionCount, rowIn, settles, sql, untilText } from "./lib.mjs";
import { cellDetails } from "./cell-details.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => `${SHOT}/coach-disable-${n}`;

const results = [];
function check(label, pass, detail = "") {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${pass || !detail ? "" : ` — ${detail}`}`);
}

const { browser, page } = await launch();

async function freshAdminLogin() {
  await page.goto(`${ADMIN}/login`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => window.localStorage.clear());
  await loginAdmin(page, "coach@swimsync.test");
}

const appLoginDies = (email) => appLoginDiesOn(page, email);

const row = (text) => rowIn(page.locator("table"), text);

const wholeRow = async (text) => {
  const r = await row(text);
  return `${await r.innerText()}\n${await cellDetails(r)}`;
};

const rowSays = (text, word, want) =>
  settles(page, ([t, w, on]) => {
    const tr = [...document.querySelectorAll("tr")].find((r) => r.innerText.includes(t));
    return !!tr && tr.innerText.includes(w) === on;
  }, [text, word, want]);

await freshAdminLogin();
await page.goto(`${ADMIN}/coaches`, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
let body = await page.evaluate(() => document.body.innerText);

check("both fixture coaches are listed with the target teaching their class",
  body.includes("DisableCov Target") && body.includes("DisableCov Replacement") &&
  (await (await row("DisableCov Target")).innerText()).includes("DisableCov Lane"),
  body.slice(0, 300));
check("an active coach's row offers Disable",
  (await rowActionCount(await row("DisableCov Target"), "Disable")) === 1);
await page.screenshot({ path: shot("01-before.png"), fullPage: true });

await (await rowAction(await row("DisableCov Target"), "Disable")).click();
await untilText(page, "Marking these falls to you");
const dialog = await page.locator("div.fixed.inset-0.z-50")
  .filter({ has: page.getByRole("heading", { name: "Disable DisableCov Target?", exact: true }) }).innerText();

const overrideDate = sql(`SELECT ls.session_date FROM lesson_sessions ls JOIN classes c ON c.id = ls.class_id WHERE c.title = 'DisableCov Other'`);
check("the dialog names the class that must be handed over",
  /They still teach\s+DisableCov Lane/.test(dialog), dialog.slice(0, 600));
check("⚠ RISK 8 — the dialog lists the unmarked override lesson as the admin's to mark",
  dialog.split("Marking these falls to you")[1]?.includes(`${overrideDate} — DisableCov Other (1 unmarked)`),
  `${overrideDate}: ${dialog.slice(0, 600)}`);

const confirmDisable = page.getByRole("button", { name: "Disable coach", exact: true });
check("the confirm button is dead until a replacement is chosen",
  await confirmDisable.isDisabled());
await page.screenshot({ path: shot("02-dialog.png"), fullPage: true });

await page.locator("div.relative.z-10", { has: confirmDisable }).locator("select").selectOption({ label: "DisableCov Replacement" });
await confirmDisable.click();
await rowSays("DisableCov Target", "Disabled", true);
body = await page.evaluate(() => document.body.innerText);

check("the target's row now says Disabled",
  (await (await row("DisableCov Target")).innerText()).includes("Disabled"));
check("the class moved to the replacement's row",
  (await wholeRow("DisableCov Replacement")).includes("DisableCov Lane"));
check("a disabled row offers Reactivate, not Disable",
  (await (await row("DisableCov Target")).innerText()).includes("Reactivate") &&
    (await rowActionCount(await row("DisableCov Target"), "Disable")) === 0);
await page.screenshot({ path: shot("03-disabled.png"), fullPage: true });

const targetDied = await appLoginDies("dc-target@swimsync.test");
check("the disabled coach's app login DIES (the ban half)",
  targetDied === true, loginVerdictDetail(targetDied));
await page.screenshot({ path: shot("04-login-dead.png"), fullPage: true });

await loginExpo(page, "dc-replace@swimsync.test");
await page.waitForTimeout(2500);
body = await page.evaluate(() => document.body.innerText);
check("the replacement's week shows the inherited class",
  body.includes("DisableCov Lane"), body.slice(0, 400));
await page.screenshot({ path: shot("05-replacement-week.png"), fullPage: true });

await freshAdminLogin();
await page.goto(`${ADMIN}/coaches`, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
await (await row("DisableCov Target")).getByText("Reactivate", { exact: true }).click();
await page.waitForTimeout(800);
await page.getByRole("button", { name: "Reactivate coach", exact: true }).click();
await rowSays("DisableCov Target", "Disabled", false);

check("the reactivated row no longer says Disabled",
  !(await (await row("DisableCov Target")).innerText()).includes("Disabled"));
check("…and the class was NOT handed back — it stays the replacement's",
  (await wholeRow("DisableCov Replacement")).includes("DisableCov Lane"));
await page.screenshot({ path: shot("06-reactivated.png"), fullPage: true });

const targetDiedNow = await appLoginDies("dc-target@swimsync.test");
check("the reactivated coach's app login WORKS again (the unban half)",
  targetDiedNow === false, loginVerdictDetail(targetDiedNow));

await browser.close();

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
