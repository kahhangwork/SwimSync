// clock: pinnable
import { launch, loginAdmin, loginExpo, tap, rowAction, rowIn, ADMIN, EXPO, untilText, waitForAny } from "./lib.mjs";

const PREFIX = "LvlDrv ";
const SEAHORSE = `${PREFIX}Seahorse`;
const DOLPHIN = `${PREFIX}Dolphin`;

let pass = 0, fail = 0;
const check = (ok, label, detail = "") => {
  if (ok) { pass++; console.log("  PASS", label); }
  else { fail++; console.log("  FAIL", label, detail ? `\n        ${detail}` : ""); }
};

async function removeLevel(page, label) {
  const row = await rowIn(page.locator("table"), label);
  await (await rowAction(row, "Remove")).click();
  await page.waitForTimeout(500);
  await page.locator("div.rounded-card").filter({ has: page.getByRole("heading", { name: "Remove this level?" }) }).getByRole("button", { name: /^Remov/ }).click();
  await page.waitForTimeout(1200);
}

async function cleanupOwnLevels(page) {
  await page.goto(`${ADMIN}/levels`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);

  let removed = 0;
  for (let i = 0; i < 12; i++) {
    const mine = await page.evaluate((p) =>
      Array.from(document.querySelectorAll("td"))
        .map((td) => td.textContent.trim())
        .filter((t) => t.startsWith(p)), PREFIX);
    if (mine.length === 0) return removed;
    await removeLevel(page, mine[0]);
    removed++;
  }
  throw new Error(`cleanup did not converge — ${PREFIX}levels still on the ladder after 12 removals`);
}

const { browser, page } = await launch({ headless: true });

try {
  console.log("\n[admin] define the ladder");
  await loginAdmin(page, "coach@swimsync.test");

  const swept = await cleanupOwnLevels(page);
  if (swept) console.log(`  (setup) swept ${swept} ${PREFIX}level(s) left by an earlier run`);

  const empty = await page.evaluate(() => document.body.innerText);
  check(/No levels yet/.test(empty), "a business with no ladder gets an empty state",
    `the ladder is NOT empty after sweeping this driver's own ${PREFIX}levels, so what remains ` +
    `belongs to another fixture (fixtures-levels-table.sql seeds 'LvlTbl ' on this same tenant). ` +
    `This driver deliberately will NOT delete it — students.level_id is ON DELETE SET NULL and the ` +
    `blanking is silent (§7.69). Tear that fixture down, or supabase db reset.`);

  for (const [label, order] of [[DOLPHIN, "2"], [SEAHORSE, "1"]]) {
    await page.getByRole("button", { name: "Add level" }).click();
    await page.waitForTimeout(600);
    await page.getByPlaceholder("Seahorse").fill(label);
    const orderInput = page.locator('input[inputmode="numeric"]');
    await orderInput.fill(order);
    await page.getByRole("button", { name: "Save" }).click();
    await page.waitForTimeout(1500);

    const afterSave = await page.evaluate(() => document.body.innerText);
    const refused = afterSave.match(/(You already have a level called[^\n]*|Could not save[^\n]*)/)?.[0];
    if (refused) {
      check(false, `created ${label}`, refused);
      throw new Error(`create refused for ${label} — aborting before the open modal blocks every later click`);
    }
  }

  const listed = await page.evaluate(() => document.body.innerText);
  check(listed.includes(SEAHORSE) && listed.includes(DOLPHIN),
    "both levels were created",
    "matched on the PREFIXED labels — a bare /Seahorse/ would also match a " +
    "stranger's rung and report this driver's own creates as fine");
  check(listed.indexOf(SEAHORSE) < listed.indexOf(DOLPHIN),
    "the ladder renders in sort_order, NOT alphabetically",
    `${SEAHORSE}@${listed.indexOf(SEAHORSE)} ${DOLPHIN}@${listed.indexOf(DOLPHIN)}`);

  await page.getByRole("button", { name: "Add level" }).click();
  await page.waitForTimeout(600);
  await page.getByPlaceholder("Seahorse").fill(SEAHORSE);
  await page.locator('input[inputmode="numeric"]').fill("9");
  await page.getByRole("button", { name: "Save" }).click();
  await page.waitForTimeout(1200);
  const dup = await page.evaluate(() => document.body.innerText);
  check(/already have a level called/.test(dup),
    "a duplicate level is refused in English, not as a 23505");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.waitForTimeout(600);

  console.log("\n[admin] place a student on the ladder");
  await page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
  await waitForAny(page.getByRole("row").filter({ hasText: "Maya Tan" }).locator("select"));

  const mayaRow = page.getByRole("row").filter({ hasText: "Maya Tan" });
  const mayaSelect = mayaRow.locator("select");
  check(await mayaSelect.count() === 1,
    "the students table has a level picker on Maya Tan's row",
    `${await mayaSelect.count()} selects found in her row`);
  await mayaSelect.selectOption({ label: DOLPHIN });
  await page.waitForTimeout(2000);

  const placed = await page.evaluate(() => document.body.innerText);
  check(!/Could not update/.test(placed) && !/different business/.test(placed),
    "the level saved without error", placed.match(/Could not[^\n]*/)?.[0]);

  console.log("\n[coach] the roster shows the level");
  const mob = await launch({ mobile: true, headless: true });
  try {
    await loginExpo(mob.page, "coach@swimsync.test");
    await tap(mob.page.getByText("Classes", { exact: true }), "Classes");
    await mob.page.waitForTimeout(2000);
    await tap(mob.page.getByTestId("coach-class-card").filter({ has: mob.page.getByText("Saturday Beginners", { exact: true }) }).getByText("View Roster & Sessions", { exact: true }), "View Roster");
    await mob.page.waitForTimeout(3000);
    const roster = await mob.page.evaluate(() => document.body.innerText);
    check(roster.includes(DOLPHIN),
      "the coach sees the level on their roster",
      roster.match(/Maya Tan[\s\S]{0,60}/)?.[0]);

    console.log("\n[parent] the child detail shows the level, read-only");
    await mob.page.evaluate(() => window.localStorage.clear());
    await mob.page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
    await untilText(mob.page, "Sign In");
    await loginExpo(mob.page, "identity@test.local");
    await tap(mob.page.getByText("Maya Tan", { exact: true }), "Maya Tan");
    await mob.page.waitForTimeout(3000);
    const detail = await mob.page.evaluate(() => document.body.innerText);
    check(/Date of Birth/.test(detail), "on the child detail screen");
    check(new RegExp(`Level[\\s\\S]{0,20}${DOLPHIN}`).test(detail),
      "the parent sees their child's level",
      detail.match(/Level[\s\S]{0,32}/)?.[0]);
  } finally {
    await mob.browser.close();
  }

  console.log(`\n${pass}/${pass + fail} checks passed`);
  if (fail) process.exitCode = 1;
} catch (err) {
  console.error("DRIVER ERROR:", err.message);
  await page.screenshot({ path: "/tmp/levels-error.png" });
  process.exitCode = 1;
} finally {
  try {
    const left = await cleanupOwnLevels(page);
    console.log(`[teardown] removed ${left} ${PREFIX}level(s)`);
  } catch (e) {
    console.error(`TEARDOWN FAILED — ${PREFIX}levels remain on the ladder:`, e.message);
    process.exitCode = 1;
  }
  await browser.close();
}

process.exit();
