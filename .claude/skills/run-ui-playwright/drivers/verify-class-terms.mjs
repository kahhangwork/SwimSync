// clock: pinnable
// Admin class terms — effective-dated price/coach via set_class_terms
// (migrations 20260719000700–001000).
//
// The property under test is that editing a class's PRICE no longer reaches
// backwards into lessons already taught. That was a live defect: core.ts priced
// each invoice item from the class's CURRENT price at generation time, so a
// rise on the 3rd silently repriced the whole previous month.
//
// Driven rather than asserted in SQL because the correct-vs-change choice only
// exists in the UI — the RPC cannot tell a typo from a price rise, so if the
// form fails to ask, the whole distinction is decorative.
//
// Setup: supabase running + seed ("Saturday Beginners" @ $25);
//        cd SwimSyncAdmin && npm run dev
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

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
import { execSync } from "node:child_process";
const sql = (q) =>
  execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -tA -c ${JSON.stringify(q)}`,
    { encoding: "utf8" }
  ).trim();

const { browser, page } = await launch();
// coach@swimsync.test is the TENANT admin (superadmin@ became the cross-tenant
// platform admin on 2026-07-19 and has no tenant pages — §8.7).
await loginAdmin(page, "coach@swimsync.test", "password123");
await page.goto(`${ADMIN}/classes`);
await page.waitForTimeout(1500);

const openEdit = async () => {
  const row = await rowIn(page.locator("table"), "Saturday Beginners");
  // Edit sits in the row "…" menu since UI restyle 5.10 — rowAction opens it.
  await (await rowAction(row, /^Edit$/)).click();
  await page.waitForTimeout(600);
};

// ── 1. A rename must NOT ask about money, and must record no dated row ───────
const ratesBefore = Number(sql("SELECT count(*) FROM class_rates"));
await openEdit();
await page.getByPlaceholder("e.g. Saturday Beginners").fill("Saturday Beginners AM");
let body = await page.innerText("body");
check(
  "renaming does NOT show the correct-vs-change prompt",
  !/Which is this\?/i.test(body)
);
await page.getByRole("button", { name: /Save Changes/i }).click();
await page.waitForTimeout(1500);
check(
  "a rename records no new dated terms row",
  Number(sql("SELECT count(*) FROM class_rates")) === ratesBefore,
  `${ratesBefore} → ${sql("SELECT count(*) FROM class_rates")}`
);

// ── 2. Changing the price MUST ask, and must default to the safe option ──────
await openEdit();
await page.getByPlaceholder("40").fill("55");
await page.waitForTimeout(400);
body = await page.innerText("body");
check("changing the price shows the correct-vs-change prompt", /Which is this\?/i.test(body));
check(
  "the prompt explains that past lessons keep the old rate",
  /Lessons already taught\s+keep the old rate/i.test(body.replace(/\s+/g, " ")) ||
    /keep the old rate/i.test(body)
);
await page.screenshot({ path: shot("class-terms-prompt.png"), fullPage: true });

// "A change from today" is preselected — the option that cannot rewrite history.
//
// ⚠ ASK IN SINGAPORE TIME, NOT CURRENT_DATE. set_class_terms() dates new terms
// from today_sg(); CURRENT_DATE is the SESSION time zone (UTC on this server),
// so between 00:00 and 08:00 SGT it names YESTERDAY and every "what does it cost
// today" query below returns the OLD rate. This driver used to carry the same
// UTC assumption as the RPC, which is exactly why the two agreed and neither
// caught the live bug fixed in 20260807000100.
const changeRadio = page.getByRole("radio", { name: /^A change from today\./ });
check("the non-destructive option is preselected", await changeRadio.isChecked());

await page.getByRole("button", { name: /Save Changes/i }).click();
await page.waitForTimeout(1500);

// ── 3. The change is DATED: history keeps the old price ─────────────────────
const priceThen = sql(
  "SELECT price_per_lesson FROM class_rate_on((SELECT id FROM classes WHERE title LIKE 'Saturday Beginners%'), DATE '2020-01-01')"
);
const priceNow = sql(
  "SELECT price_per_lesson FROM class_rate_on((SELECT id FROM classes WHERE title LIKE 'Saturday Beginners%'), today_sg())"
);
check("a lesson from 2020 still prices at the ORIGINAL rate", priceThen === "25.00", `got ${priceThen}`);
check("a lesson today prices at the NEW rate", priceNow === "55.00", `got ${priceNow}`);
check(
  "the displayed price on the class row follows today's rate",
  /55/.test(await (await rowIn(page.locator("table"), "Saturday Beginners")).innerText())
);

// ── 4. A correction rewrites history, on purpose ────────────────────────────
await openEdit();
await page.getByPlaceholder("40").fill("60");
await page.waitForTimeout(400);
await page.getByRole("radio", { name: /^Fixing a mistake\./ }).check();
await page.getByRole("button", { name: /Save Changes/i }).click();
await page.waitForTimeout(1500);

const afterFix = sql(
  "SELECT price_per_lesson FROM class_rate_on((SELECT id FROM classes WHERE title LIKE 'Saturday Beginners%'), today_sg())"
);
const stillOld = sql(
  "SELECT price_per_lesson FROM class_rate_on((SELECT id FROM classes WHERE title LIKE 'Saturday Beginners%'), DATE '2020-01-01')"
);
check("a correction updates today's rate", afterFix === "60.00", `got ${afterFix}`);
check(
  "a correction rewrites only the period it belongs to, not the earlier one",
  stillOld === "25.00",
  `2020 rate is ${stillOld}`
);

await page.screenshot({ path: shot("class-terms-final.png"), fullPage: true });
await browser.close();

const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
