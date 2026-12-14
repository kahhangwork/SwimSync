// clock: pinnable
// Drive coach disable/reactivate end to end (Wave 5 chunk 2, 20260813000200).
//
// What only THIS driver can prove (pgTAP owns the RLS/RPC layer): the BAN half
// — bans live in auth, not the database — in a real browser against the real
// Expo login, plus the dialog's replacement requirement and its ⚠ RISK 8
// marking-backlog list, in the real admin UI.
//
// Setup/Prereqs:
//   supabase start; admin panel on :3000 (or ADMIN_URL); Expo web on :8081
//   (or EXPO_URL). fixture: fixtures-coach-disable.sql — and NOTE the driver
//   consumes state (moves DisableCov Lane to the replacement; reactivation
//   deliberately does NOT hand it back), so a re-run needs
//   fixtures-coach-disable-teardown.sql (or a db reset) first.
//
// Personas (all password123):
//   coach@swimsync.test        seed OWNER (tenant_admin + coach) — the actor
//   dc-target@swimsync.test    pure coach to disable (must be BANNED)
//   dc-replace@swimsync.test   pure coach who inherits the class

import os from "node:os";
import { launch, loginAdmin, loginExpo, appLoginDies as appLoginDiesOn, loginVerdictDetail, ADMIN, rowAction, rowActionCount, rowIn, settles, untilText } from "./lib.mjs";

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

// One-shot login, shared in lib.mjs (§7.262, §7.263).
const appLoginDies = (email) => appLoginDiesOn(page, email);

const row = (text) => rowIn(page.locator("table"), text);

/** Wait (≤30 s) until the row holding `text` does (`want`) or doesn't show `word` —
 *  the action's outcome, not a fixed timer (§7.228). A miss falls through. */
const rowSays = (text, word, want) =>
  settles(page, ([t, w, on]) => {
    const tr = [...document.querySelectorAll("tr")].find((r) => r.innerText.includes(t));
    return !!tr && tr.innerText.includes(w) === on;
  }, [text, word, want]);

// ── 1. The Coaches page, before ─────────────────────────────────────────────
await freshAdminLogin();
await page.goto(`${ADMIN}/coaches`, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
let body = await page.evaluate(() => document.body.innerText);

check("both fixture coaches are listed with the target teaching their class",
  body.includes("DisableCov Target") && body.includes("DisableCov Replacement") &&
  (await (await row("DisableCov Target")).innerText()).includes("DisableCov Lane"),
  body.slice(0, 300));
// Disable sits in the row "…" menu since UI restyle 5.17 — counted inside it.
check("an active coach's row offers Disable",
  (await rowActionCount(await row("DisableCov Target"), "Disable")) === 1);
await page.screenshot({ path: shot("01-before.png"), fullPage: true });

// ── 2. The dialog: replacement demanded, ⚠ RISK 8 list shown ────────────────
await (await rowAction(await row("DisableCov Target"), "Disable")).click();
// The marking-backlog check loads async — wait for its list, not a timer (§7.228).
await untilText(page, "Marking these falls to you");
body = await page.evaluate(() => document.body.innerText);

check("the dialog names the class that must be handed over",
  body.includes("They still teach") && body.includes("DisableCov Lane"));
check("⚠ RISK 8 — the dialog lists the unmarked override lesson as the admin's to mark",
  body.includes("Marking these falls to you") && body.includes("DisableCov Other"),
  body.slice(0, 600));

const confirmDisable = page.getByRole("button", { name: "Disable coach", exact: true });
check("the confirm button is dead until a replacement is chosen",
  await confirmDisable.isDisabled());
await page.screenshot({ path: shot("02-dialog.png"), fullPage: true });

// ── 3. Disable, with the replacement chosen ─────────────────────────────────
await page.locator("div.relative.z-10", { has: confirmDisable }).locator("select").selectOption({ label: "DisableCov Replacement" });
await confirmDisable.click();
await rowSays("DisableCov Target", "Disabled", true);
body = await page.evaluate(() => document.body.innerText);

check("the target's row now says Disabled",
  (await (await row("DisableCov Target")).innerText()).includes("Disabled"));
check("the class moved to the replacement's row",
  (await (await row("DisableCov Replacement")).innerText()).includes("DisableCov Lane"));
check("a disabled row offers Reactivate, not Disable",
  (await (await row("DisableCov Target")).innerText()).includes("Reactivate") &&
    (await rowActionCount(await row("DisableCov Target"), "Disable")) === 0);
await page.screenshot({ path: shot("03-disabled.png"), fullPage: true });

// ── 4. The ban half, in the real app ────────────────────────────────────────
const targetDied = await appLoginDies("dc-target@swimsync.test");
check("the disabled coach's app login DIES (the ban half)",
  targetDied === true, loginVerdictDetail(targetDied));
await page.screenshot({ path: shot("04-login-dead.png"), fullPage: true });

// ── 5. The replacement sees the inherited class ─────────────────────────────
await loginExpo(page, "dc-replace@swimsync.test");
await page.waitForTimeout(2500);
body = await page.evaluate(() => document.body.innerText);
check("the replacement's week shows the inherited class",
  body.includes("DisableCov Lane"), body.slice(0, 400));
await page.screenshot({ path: shot("05-replacement-week.png"), fullPage: true });

// ── 6. Reactivate: authority and login return; the class does NOT ───────────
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
  (await (await row("DisableCov Replacement")).innerText()).includes("DisableCov Lane"));
await page.screenshot({ path: shot("06-reactivated.png"), fullPage: true });

const targetDiedNow = await appLoginDies("dc-target@swimsync.test");
check("the reactivated coach's app login WORKS again (the unban half)",
  targetDiedNow === false, loginVerdictDetail(targetDiedNow));

await browser.close();

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
