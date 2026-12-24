// clock: pinnable

import os from "node:os";
import { execSync } from "node:child_process";
import { launch, loginAdmin, appLoginDies as appLoginDiesOn, loginVerdictDetail, rowAction, rowActionCount, rowIn, onTop, ADMIN } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => `${SHOT}/tenant-suspension-${n}`;

const results = [];
function check(label, pass, detail = "") {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${pass || !detail ? "" : ` — ${detail}`}`);
}

function sqlUnsuspend() {
  execSync(
    `docker exec supabase_db_SwimSync psql -U postgres -d postgres -c ` +
    `"UPDATE tenants SET suspended_at = NULL WHERE id = 'e6aa0000-0000-0000-0000-000000000001';"`,
    { stdio: "pipe" }
  );
}

const { browser, page } = await launch();

async function adminLoginDies(email) {
  await page.goto(`${ADMIN}/login`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => window.localStorage.clear());
  await loginAdmin(page, email);
  return new URL(page.url()).pathname.includes("/login");
}

const appLoginDies = (email) => appLoginDiesOn(page, email);

const GONE = "e6aa0000-0000-0000-0000-0000000000e1";
const KEEP = "e6aa0000-0000-0000-0000-0000000000e2";
async function homeCards() {
  const cards = onTop(page.locator('[data-testid^="child-card-"]'));
  const shown = {};
  for (const card of await cards.all()) {
    const lines = (await card.innerText()).split("\n").map((line) => line.trim());
    shown[(await card.getAttribute("data-testid")).replace("child-card-", "")] = lines;
  }
  return shown;
}
const cardSays = (lines, name, lane) => !!lines?.includes(name) && lines.some((line) => line.startsWith(`${lane}, `));

const businesses = page.locator("[data-platform-card]")
  .filter({ has: page.getByRole("heading", { name: "Businesses", exact: true }) });
const row = (text) => rowIn(businesses, text);

try {
  const parentDied = await appLoginDies("ts-parent@swimsync.test");
  check("control: the parent logs in before the suspend", parentDied === false,
    loginVerdictDetail(parentDied));
  await page.waitForTimeout(2500);
  let body = await page.evaluate(() => document.body.innerText);
  let cards = await homeCards();
  check("control: the parent sees children of BOTH businesses",
    Object.keys(cards).length === 2 &&
      cardSays(cards[GONE], "SuspendCov Gone", "SuspendCov Gone Lane") && cardSays(cards[KEEP], "SuspendCov Keep", "SuspendCov Keep Lane"),
    parentDied === null ? loginVerdictDetail(null) : body.slice(0, 400));
  await page.screenshot({ path: shot("01-parent-before.png"), fullPage: true });

  await page.goto(`${ADMIN}/login`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => window.localStorage.clear());
  await loginAdmin(page, "superadmin@swimsync.test");
  await page.goto(`${ADMIN}/platform`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);

  check("the fixture business is listed with a Suspend action",
    (await rowActionCount(await row("SuspendCov School"), "Suspend")) === 1);

  await (await rowAction(await row("SuspendCov School"), "Suspend")).click();
  await page.waitForTimeout(800);
  body = await page.evaluate(() => document.body.innerText);
  check("the dialog carries the accepted-consequence copy (dark app, links keep working)",
    body.includes("goes dark") && body.includes("Already-sent invoice links keep working"),
    body.slice(0, 600));
  await page.screenshot({ path: shot("02-dialog.png"), fullPage: true });

  const suspendResp = page.waitForResponse(
    (r) => r.url().includes("/api/suspend-tenant"), { timeout: 15000 });
  await page.getByRole("button", { name: "Suspend this business", exact: true }).click();
  await suspendResp;
  await page.goto(`${ADMIN}/platform`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  check("the row now shows the suspended badge and an Unsuspend action",
    (await (await row("SuspendCov School")).innerText()).includes("suspended") &&
    (await rowActionCount(await row("SuspendCov School"), "Unsuspend")) === 1);
  await page.screenshot({ path: shot("03-suspended.png"), fullPage: true });

  check("the suspended tenant's ADMIN login DIES (the bulk-ban half)",
    (await adminLoginDies("ts-admin@swimsync.test")) === true);
  await page.screenshot({ path: shot("04-admin-dead.png"), fullPage: true });

  const parentDiedNow = await appLoginDies("ts-parent@swimsync.test");
  check("the parent still logs in (parents are NEVER banned)", parentDiedNow === false,
    loginVerdictDetail(parentDiedNow));
  await page.waitForTimeout(2500);
  body = await page.evaluate(() => document.body.innerText);
  cards = await homeCards();
  check("…and still sees their child at the OTHER business",
    cardSays(cards[KEEP], "Keep Kid", "SuspendCov Keep Lane"),
    parentDiedNow === null ? loginVerdictDetail(null) : body.slice(0, 400));
  check("…and the suspended business's child is GONE (the dark half, in a browser)",
    !!cards[KEEP] && !cards[GONE] && !/Gone/.test(body), body.slice(0, 400));
  await page.screenshot({ path: shot("05-parent-during.png"), fullPage: true });

  await page.goto(`${ADMIN}/login`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => window.localStorage.clear());
  await loginAdmin(page, "superadmin@swimsync.test");
  await page.goto(`${ADMIN}/platform`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await (await rowAction(await row("SuspendCov School"), "Unsuspend")).click();
  await page.waitForTimeout(800);
  const unsuspendResp = page.waitForResponse(
    (r) => r.url().includes("/api/unsuspend-tenant"), { timeout: 15000 });
  await page.getByRole("button", { name: "Unsuspend this business", exact: true }).click();
  await unsuspendResp;
  await page.goto(`${ADMIN}/platform`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  check("the suspended badge is gone",
    !(await (await row("SuspendCov School")).innerText()).includes("suspended"));
  await page.screenshot({ path: shot("06-unsuspended.png"), fullPage: true });

  check("the admin's login WORKS again (the unban half)",
    (await adminLoginDies("ts-admin@swimsync.test")) === false);
  const coachDied = await appLoginDies("ts-coach@swimsync.test");
  check("⚠ RISK 3 — the coach disabled BEFORE the suspend is STILL dead after the unsuspend",
    coachDied === true, loginVerdictDetail(coachDied));
  await page.screenshot({ path: shot("07-coach-still-dead.png"), fullPage: true });
} finally {
  try { sqlUnsuspend(); } catch (e) {
    console.error("RISK 9 fallback unsuspend FAILED — run the teardown now:", e.message);
  }
  await browser.close();
}

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
