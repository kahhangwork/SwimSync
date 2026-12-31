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

async function confirmsLogins(when, sentence, expected) {
  const list = page.locator("div.shadow-float")
    .filter({ has: page.getByRole("heading", { name: "Staff logins at SuspendCov School", exact: true }) });
  const said = page.getByText(sentence, { exact: true });
  const confirmed = await said.waitFor({ state: "attached", timeout: 90000 }).then(() => true, () => false);
  check(`${when}: the final confirmation counts all five staff`, confirmed,
    (await list.innerText().catch(() => "no staff login list")).slice(0, 600));
  const shown = {};
  for (const item of await list.getByRole("listitem").all()) {
    const lines = (await item.innerText()).split("\n").map((line) => line.trim()).filter(Boolean);
    shown[lines[0]] = lines.at(-1);
  }
  const names = Object.keys(expected);
  check(`${when}: the list shows each person's own login state`,
    Object.keys(shown).length === names.length && names.every((name) => shown[name] === expected[name]),
    JSON.stringify(shown));
  check(`${when}: the list says 5 of 5 verified`,
    (await list.getByRole("status").innerText().catch(() => "")).trim() === "5 of 5 staff logins verified.",
    await list.getByRole("status").innerText().catch(() => "no status line"));
}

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

  await page.getByRole("button", { name: "Suspend this business", exact: true }).click();
  await confirmsLogins("suspend",
    "SuspendCov School is suspended — its app is dark and all 5 staff logins are blocked.",
    { "SuspendCov Admin": "Blocked", "SuspendCov Coach": "Blocked", "SuspendCov Active Coach": "Blocked",
      "SuspendCov Off Admin": "Blocked", "SuspendCov Admin Coach": "Blocked" });
  await page.screenshot({ path: shot("02b-logins-blocked.png"), fullPage: true });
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
  await page.getByRole("button", { name: "Unsuspend this business", exact: true }).click();
  await confirmsLogins("unsuspend",
    "SuspendCov School is operating — all 5 staff logins are as they should be (individually disabled staff stay disabled).",
    { "SuspendCov Admin": "Not blocked", "SuspendCov Coach": "Blocked", "SuspendCov Active Coach": "Not blocked",
      "SuspendCov Off Admin": "Blocked", "SuspendCov Admin Coach": "Not blocked" });
  await page.screenshot({ path: shot("05b-logins-restored.png"), fullPage: true });
  await page.goto(`${ADMIN}/platform`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  check("the suspended badge is gone",
    !(await (await row("SuspendCov School")).innerText()).includes("suspended"));
  await page.screenshot({ path: shot("06-unsuspended.png"), fullPage: true });

  check("the admin's login WORKS again (the unban half)",
    (await adminLoginDies("ts-admin@swimsync.test")) === false);
  check("the deactivated admin is STILL dead after the unsuspend",
    (await adminLoginDies("ts-admin-off@swimsync.test")) === true);
  const activeDied = await appLoginDies("ts-coach-active@swimsync.test");
  check("the working coach's login WORKS again", activeDied === false, loginVerdictDetail(activeDied));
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
