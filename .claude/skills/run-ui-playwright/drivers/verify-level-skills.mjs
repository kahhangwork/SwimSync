// clock: pinnable
import { launch, loginAdmin, loginExpo, tap, rowIn, ADMIN, EXPO, untilText, waitForAny } from "./lib.mjs";

let pass = 0, fail = 0;
const check = (ok, label, detail = "") => {
  if (ok) { pass++; console.log("  PASS", label); }
  else { fail++; console.log("  FAIL", label, detail ? `\n        ${detail}` : ""); }
};

const SKILLS = ["Aeroplane Kick", "Basic bubbles", "Rules of the pool"];
const NOTE = "Progress to B3 upon completing T4";

const { browser, page } = await launch({ headless: true });

try {
  console.log("\n[admin] enter a curriculum");
  await loginAdmin(page, "coach@swimsync.test");
  await page.goto(`${ADMIN}/levels`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);

  await page.getByRole("button", { name: "Add level" }).click();
  await page.waitForTimeout(600);
  await page.getByPlaceholder("Seahorse").fill("Toddler 1");
  await page.locator('input[inputmode="numeric"]').fill("1");
  await page.getByPlaceholder("Progress to B3 upon completing T4").fill(NOTE);
  await page.getByRole("button", { name: "Save" }).click();
  await page.waitForTimeout(1800);

  const listed = await page.evaluate(() => document.body.innerText);
  check(/Toddler 1/.test(listed), "the level was created");
  check(new RegExp(NOTE).test(listed),
    "a progression note lives on the level, not as a fake skill");

  await (await rowIn(page.locator("table"), "Toddler 1")).getByRole("button", { name: /^Add skills/ }).click();
  await page.waitForTimeout(800);
  for (const skill of SKILLS) {
    await page.getByPlaceholder("Aeroplane Kick").fill(skill);
    await page.getByRole("button", { name: "Add skill", exact: true }).click();
    await page.waitForTimeout(1400);
  }

  const withSkills = await page.evaluate(() => document.body.innerText);
  check(SKILLS.every((s) => withSkills.includes(s)), "all three skills were added");
  check(/3 skills/.test(withSkills), "the level reports its skill count");

  const idxA = withSkills.indexOf("Aeroplane Kick");
  const idxR = withSkills.indexOf("Rules of the pool");
  check(idxA < idxR, "skills render in teaching order");

  await page.getByPlaceholder("Aeroplane Kick").fill("  aeroplane kick  ");
  await page.getByRole("button", { name: "Add skill", exact: true }).click();
  await page.waitForTimeout(1400);
  const dup = await page.evaluate(() => document.body.innerText);
  check(/already listed at this level/.test(dup),
    "the same skill twice at one level is refused, in English",
    dup.match(/".*?" is already[^\n]*/)?.[0]);

  await page.getByRole("listitem").filter({ hasText: "Rules of the pool" }).getByRole("button", { name: "Move up" }).click();
  await page.waitForTimeout(1800);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await (await rowIn(page.locator("table"), "Toddler 1")).getByRole("button", { name: /^\d+ skills?/ }).click();
  await page.waitForTimeout(800);
  const reordered = await page.evaluate(() => document.body.innerText);
  check(reordered.indexOf("Rules of the pool") < reordered.indexOf("Basic bubbles"),
    "reordering persists across a reload — not just local state");

  await page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
  await waitForAny(page.getByRole("row").filter({ hasText: "Maya Tan" }).locator("select"));
  const mayaSelect = page.getByRole("row").filter({ hasText: "Maya Tan" }).locator("select");
  check(await mayaSelect.count() === 1,
    "the students table has a level picker on Maya Tan's row",
    `${await mayaSelect.count()} selects found in her row`);
  await mayaSelect.selectOption({ label: "Toddler 1" });
  await page.waitForTimeout(2000);

  console.log("\n[coach] the curriculum is available poolside");
  const mob = await launch({ mobile: true, headless: true });
  try {
    await loginExpo(mob.page, "coach@swimsync.test");
    await tap(mob.page.getByText("Classes", { exact: true }), "Classes");
    await mob.page.waitForTimeout(2000);
    await tap(mob.page.getByTestId("coach-class-card").filter({ has: mob.page.getByText("Saturday Beginners", { exact: true }) }).getByText("View Roster & Sessions", { exact: true }), "View Roster");
    await mob.page.waitForTimeout(3000);

    const collapsed = await mob.page.evaluate(() => document.body.innerText);
    check(/What Toddler 1 covers/.test(collapsed),
      "the roster offers the curriculum without showing it");
    check(!/Basic bubbles/.test(collapsed),
      "it is COLLAPSED by default — a roster is not thirty lines of skills");

    await tap(mob.page.getByText("What Toddler 1 covers"), "expand curriculum");
    await mob.page.waitForTimeout(1200);
    const opened = await mob.page.evaluate(() => document.body.innerText);
    check(SKILLS.every((s) => opened.includes(s)),
      "tapping shows the full curriculum",
      opened.match(/Toddler 1[\s\S]{0,120}/)?.[0]);

    console.log("\n[parent] what is my child working towards");
    await mob.page.evaluate(() => window.localStorage.clear());
    await mob.page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
    await untilText(mob.page, "Sign In");
    await loginExpo(mob.page, "identity@test.local");
    await tap(mob.page.getByText("Maya Tan", { exact: true }), "Maya Tan");
    await mob.page.waitForTimeout(3000);

    const detail = await mob.page.evaluate(() => document.body.innerText);
    check(/Date of Birth/.test(detail), "on the child detail screen");
    check(SKILLS.every((s) => detail.includes(s)),
      "the parent sees the whole curriculum for their child's level");
    check(new RegExp(NOTE).test(detail), "and the progression note");
    check(detail.indexOf("Rules of the pool") < detail.indexOf("Basic bubbles"),
      "in the admin's order, not alphabetical or insertion order");
  } finally {
    await mob.browser.close();
  }

  console.log(`\n${pass}/${pass + fail} checks passed`);
  if (fail) process.exitCode = 1;
} catch (err) {
  console.error("DRIVER ERROR:", err.message);
  await page.screenshot({ path: "/tmp/skills-error.png" });
  process.exitCode = 1;
} finally {
  await browser.close();
}

process.exit();
