// clock: pinnable
// Admin class create/edit — day is now a required explicit choice (no silent
// Saturday default), and existing classes can be edited in-app (no dashboard SQL).
//
// Setup: supabase running + seed ("Saturday Beginners"); cd SwimSyncAdmin && npm run dev
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { launch, loginAdmin, ADMIN, rowAction } from "./lib.mjs";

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
// coach@swimsync.test is the TENANT admin (superadmin@ became the cross-tenant
// platform admin on 2026-07-19 and has no Classes page — §8.7).
await loginAdmin(page, "coach@swimsync.test", "password123");
await page.goto(`${ADMIN}/classes`);
await page.waitForTimeout(1500);

// ── 1. New-class form no longer defaults the day to Saturday ──────────────────
await page.getByRole("button", { name: /New Class/i }).click();
await page.waitForTimeout(500);
// The two selects are Coach then Day; Day is the second.
const daySelect = page.locator("select").nth(1);
const dayValue = await daySelect.inputValue();
check("New-class day defaults to empty (no silent Saturday)", dayValue === "", `value="${dayValue}"`);
await page.screenshot({ path: shot("class-new-day-empty.png"), fullPage: true });

// Filling everything except the day must be rejected.
await page.getByPlaceholder("e.g. Saturday Beginners").fill("Temp Class");
await page.locator("select").first().selectOption({ index: 1 }); // pick the coach
await page.locator('input[type="time"]').first().fill("10:00");
await page.locator('input[type="time"]').last().fill("11:00");
// Location is a dropdown since the location entity (§8.88) — it was a free-text
// field ("e.g. Buona Vista SC") until then. Pick the first real location.
await page.locator("select").filter({ has: page.locator('option', { hasText: "Choose a location" }) }).selectOption({ index: 1 });
await page.getByPlaceholder("40").fill("40");
await page.getByRole("button", { name: /Create Class/i }).click();
await page.waitForTimeout(800);
check("Create with no day chosen is blocked", /Please fill in all fields/i.test(await page.innerText("body")));
// close modal
await page.getByRole("button", { name: /^Cancel$/ }).click();
await page.waitForTimeout(500);

// ── 2. Edit an existing class: Saturday → Sunday, persisted ───────────────────
const row = page.locator("tr", { hasText: "Saturday Beginners" });
// Edit sits in the row "…" menu since UI restyle 5.10 — rowAction opens it.
await (await rowAction(row, /^Edit$/)).click();
await page.waitForTimeout(600);
let body = await page.innerText("body");
check("Edit modal opens titled 'Edit Class'", /Edit Class/.test(body));
check("Edit modal pre-fills the current day (Saturday)",
  (await page.locator("select").nth(1).inputValue()) === "saturday");

await page.locator("select").nth(1).selectOption("sunday");
await page.getByRole("button", { name: /Save Changes/i }).click();
await page.waitForTimeout(1500);

body = await page.innerText("body");
const beginnerRow = await page.locator("tr", { hasText: "Saturday Beginners" }).innerText();
check("Class row now shows Sunday after edit", /Sunday/.test(beginnerRow), beginnerRow.replace(/\s+/g, " "));
await page.screenshot({ path: shot("class-edited-sunday.png"), fullPage: true });

// ── 3. Once the class has a lesson, the Day field is greyed and says why ─────
// The database refuses the change (trg_class_weekday_locked, 20261212000200);
// the form only stops the admin trying. Section 2 above is the "no lessons →
// still editable" half. The lesson is dated on the class's own weekday a week
// or so back, relative to the (possibly pinned) app_today(). The weekday is
// matched by number (the enum runs monday..sunday = ISO 1..7), never by a
// to_char name — check-driver-dates.sh refuses those (§7.302).
const CLS = `(SELECT id FROM classes WHERE title = 'Saturday Beginners')`;
sql(`INSERT INTO lesson_sessions (class_id, session_date)
     SELECT c.id, d::date FROM classes c,
       generate_series(app_today() - 13, app_today() - 7, interval '1 day') d
     WHERE c.id = ${CLS}
       AND extract(isodow FROM d) = array_position(enum_range(NULL::day_of_week), c.day_of_week)`);
try {
  await page.reload();
  await page.waitForTimeout(1500);
  await (await rowAction(page.locator("tr", { hasText: "Saturday Beginners" }), /^Edit$/)).click();
  await page.waitForTimeout(1200);
  const lockedDay = page.locator("select").nth(1);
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
