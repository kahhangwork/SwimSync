// clock: pinnable
import os from "node:os";
import path from "node:path";
import { launch, loginAdmin, ADMIN, rowAction, rowIn } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (name) => path.join(SHOT, name);
const results = [];
const check = (label, pass, detail = "") => {
  results.push({ pass });
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

import { execSync } from "node:child_process";
const sql = (q) =>
  execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -tA -c ${JSON.stringify(q)}`,
    { encoding: "utf8" }
  ).trim();

const { browser, page } = await launch();
await loginAdmin(page, "coach@swimsync.test", "password123");
await page.goto(`${ADMIN}/classes`);
await page.waitForTimeout(1500);

const openEdit = async () => {
  const row = await rowIn(page.locator("table"), "Saturday Beginners");
  await (await rowAction(row, /^Edit$/)).click();
  await page.waitForTimeout(600);
};

const terms = () => sql(
  "SELECT string_agg(r.effective_from || ' ' || r.price_per_lesson || ' ' || p.full_name, ', ' ORDER BY r.effective_from) FROM class_rates r JOIN classes k ON k.id = r.class_id JOIN coaches c ON c.id = r.paid_coach_id JOIN profiles p ON p.id = c.profile_id WHERE k.title LIKE 'Saturday Beginners%'"
);
const priceOn = (day) => sql(
  `SELECT price_per_lesson FROM class_rate_on((SELECT id FROM classes WHERE title LIKE 'Saturday Beginners%'), ${day})`
);
const section = (name) => page.getByRole("region", { name, exact: true });
const saved = (name) => section(name).getByRole("status").waitFor({ timeout: 8000 });

const OTHER = "ClsTerms Ben";
sql(
  `INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change) VALUES ('00000000-0000-0000-0000-000000000000', 'd6000000-0000-0000-0000-0000000000b1', 'authenticated', 'authenticated', 'clsterms-ben@swimsync.test', 'x', app_now(), '{\"provider\":\"email\"}', jsonb_build_object('full_name', '${OTHER}', 'role', 'coach', 'tenant_id', (SELECT tenant_id FROM classes WHERE title = 'Saturday Beginners')), app_now(), app_now(), '', '', '', '')`
);
await page.reload();
await page.waitForTimeout(1500);

const before = terms();
await openEdit();
await page.getByPlaceholder("e.g. Saturday Beginners").fill("Saturday Beginners AM");
await page.getByRole("button", { name: /Save Changes/i }).click();
await page.waitForTimeout(1500);
check("the class is renamed", sql("SELECT count(*) FROM classes WHERE title = 'Saturday Beginners AM'") === "1");
check("a rename leaves every price and coach period alone", terms() === before, terms());

await openEdit();
check("the form shows the price and the coach as their own rows",
  /S\$25\.00 a lesson/.test(await section("Price").innerText()) && /Marcus/.test(await section("Coach").innerText()));
await page.getByRole("button", { name: "Change price" }).click();
await page.getByText(/it is S\$25\.00/).waitFor({ timeout: 8000 });
check("Save price waits for a new price", await page.getByRole("button", { name: "Save price" }).isDisabled());
await page.getByLabel("New price (S$)").fill("55");
const box = await page.getByRole("button", { name: "Save price" }).boundingBox();
const win = await page.getByText("Edit Class", { exact: true }).locator("xpath=ancestor::div[contains(@class,'max-h-')]").boundingBox();
check("Save price is in view without scrolling", !!box && !!win && box.y + box.height <= win.y + win.height);
await page.screenshot({ path: shot("class-change-price.png"), fullPage: true });
await page.getByRole("button", { name: "Save price" }).click();
await saved("Price");
check("a lesson from 2020 keeps its price", priceOn("DATE '2020-01-01'") === "25.00", priceOn("DATE '2020-01-01'"));
check("a lesson today takes the new price", priceOn("app_today()") === "55.00", priceOn("app_today()"));

await page.getByRole("button", { name: "Change price" }).click();
await page.getByText(/it is S\$55\.00/).waitFor({ timeout: 8000 });
await page.getByLabel("New price (S$)").fill("60");
await page.getByRole("button", { name: "Save price" }).click();
await saved("Price");
check("the price row shows the new price at once", /S\$60\.00 a lesson/.test(await section("Price").innerText()));
check("a typo saved today is corrected in place", priceOn("app_today()") === "60.00" && terms().split(", ").length === 2, terms());

await page.getByRole("button", { name: "Change coach" }).click();
const coaches = page.getByLabel("New coach");
await page.getByText(/On .* it is .*Marcus/).waitFor({ timeout: 8000 });
await coaches.selectOption({ label: OTHER });
await page.screenshot({ path: shot("class-change-coach.png"), fullPage: true });
await page.getByRole("button", { name: "Save coach" }).click();
await saved("Coach");
check("changing the coach leaves the price alone", priceOn("app_today()") === "60.00" && terms().endsWith(`60.00 ${OTHER}`), terms());

const lengths = () => sql(
  "SELECT string_agg(l.minutes::text, ',' ORDER BY l.effective_from) || ' ' || (EXTRACT(EPOCH FROM (k.end_time - k.start_time)) / 60)::int FROM class_lengths l JOIN classes k ON k.id = l.class_id WHERE k.title LIKE 'Saturday Beginners%' GROUP BY k.id"
);
const was = Number(lengths().split(",")[0].split(" ")[0]);
await page.getByRole("button", { name: "Change length" }).click();
await page.getByText(`it is ${was} minutes`).waitFor({ timeout: 8000 });
await page.getByLabel("New length (minutes)").fill(String(was - 15));
await page.screenshot({ path: shot("class-change-length.png"), fullPage: true });
await page.getByRole("button", { name: "Save length" }).click();
await saved("Length");
check("a new length starts today, keeps the old one for earlier lessons and moves the end time", lengths() === `${was},${was - 15} ${was - 15}`, lengths());
await page.getByRole("button", { name: "Dismiss" }).click();
await (await rowIn(page.locator("table"), "Saturday Beginners")).filter({ hasText: OTHER }).waitFor({ timeout: 8000 });
const listed = await (await rowIn(page.locator("table"), "Saturday Beginners")).innerText();
check("the class list shows the new price and coach", /60/.test(listed) && listed.includes(OTHER), listed.replace(/\s+/g, " "));
await page.screenshot({ path: shot("class-terms-final.png"), fullPage: true });
await browser.close();

const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
