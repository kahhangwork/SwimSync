// clock: pinnable
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { launch, loginAdmin, ADMIN, rowAction, rowIn, fieldSelect, pickOption } from "./lib.mjs";

const sql = (q) =>
  execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -v ON_ERROR_STOP=1 -tA -c ${JSON.stringify(q.replace(/\s+/g, " "))}`,
    { encoding: "utf8" }
  ).trim();

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (name) => path.join(SHOT, name);
const results = [];
const check = (label, pass, detail = "") => {
  results.push({ pass });
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const { browser, page } = await launch();
await loginAdmin(page, "coach@swimsync.test", "password123");
await page.goto(`${ADMIN}/classes`);
await page.waitForTimeout(1500);

await page.getByRole("button", { name: /New Class/i }).click();
await page.waitForTimeout(500);
const daySelect = fieldSelect(page, "Day");
const dayValue = await daySelect.inputValue();
check("New-class day defaults to empty (no silent Saturday)", dayValue === "", `value="${dayValue}"`);
await page.screenshot({ path: shot("class-new-day-empty.png"), fullPage: true });

await page.getByPlaceholder("e.g. Saturday Beginners").fill("Temp Class");
await pickOption(fieldSelect(page, "Coach"), "Coach Marcus");
await page.locator("label", { hasText: /^Start Time$/ }).locator("xpath=following-sibling::input[1]").fill("10:00");
await page.locator("label", { hasText: /^End Time$/ }).locator("xpath=following-sibling::input[1]").fill("11:00");
await pickOption(fieldSelect(page, "Location"), "Buona Vista Swimming Complex");
await page.getByPlaceholder("40").fill("40");
await page.getByRole("button", { name: /Create Class/i }).click();
await page.waitForTimeout(800);
check("Create with no day chosen is blocked", /Please fill in all fields/i.test(await page.innerText("body")));
await page.getByRole("button", { name: /^Cancel$/ }).click();
await page.waitForTimeout(500);

const classTable = page.locator("table").filter({ has: page.getByRole("columnheader", { name: /Class Name/ }) });
const row = await rowIn(classTable, "Saturday Beginners");
await (await rowAction(row, /^Edit$/)).click();
await page.waitForTimeout(600);
let body = await page.innerText("body");
check("Edit modal opens titled 'Edit Class'", /Edit Class/.test(body));
check("Edit modal pre-fills the current day (Saturday)",
  (await fieldSelect(page, "Day").inputValue()) === "saturday");

await fieldSelect(page, "Day").selectOption("sunday");
await page.getByRole("button", { name: /Save Changes/i }).click();
await page.waitForTimeout(1500);

body = await page.innerText("body");
const beginnerRow = await (await rowIn(classTable, "Saturday Beginners")).innerText();
check("Class row now shows Sunday after edit", /Sunday/.test(beginnerRow), beginnerRow.replace(/\s+/g, " "));
await page.screenshot({ path: shot("class-edited-sunday.png"), fullPage: true });

const CLS = `(SELECT id FROM classes WHERE title = 'Saturday Beginners')`;
sql(`INSERT INTO lesson_sessions (class_id, session_date)
     SELECT c.id, d::date FROM classes c,
       generate_series(app_today() - 13, app_today() - 7, interval '1 day') d
     WHERE c.id = ${CLS}
       AND extract(isodow FROM d) = array_position(enum_range(NULL::day_of_week), c.day_of_week)`);
try {
  await page.reload();
  await page.waitForTimeout(1500);
  await (await rowAction(await rowIn(classTable, "Saturday Beginners"), /^Edit$/)).click();
  await page.waitForTimeout(1200);
  const lockedDay = fieldSelect(page, "Day");
  check("Day field is disabled once the class has a lesson", await lockedDay.isDisabled());
  body = await page.innerText("body");
  check("…and says why, naming the day and the way out",
    /Fixed — this class already has lessons on Sunday\. For a\s+new day, create a new class\./.test(body));
  await page.screenshot({ path: shot("class-day-locked.png"), fullPage: true });
} finally {
  sql(`DELETE FROM lesson_sessions WHERE class_id = ${CLS}`);
}

await browser.close();
const failed = results.filter((r) => !r.pass).length;
console.log(`\n=== ${results.length - failed}/${results.length} checks passed ===`);
console.log(`screenshots: ${SHOT}`);
process.exit(failed ? 1 : 0);
