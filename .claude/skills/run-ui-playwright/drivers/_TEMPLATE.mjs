// clock: pinnable

import os from "node:os";
import { launch, loginExpo, visibleText, nowSg, todaySg, addDaysIso, sql, sgLabel } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();

const results = [];
function check(label, cond, detail = "") {
  results.push(!!cond);
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}

const today = todaySg();
const weekAgo = addDaysIso(today, -7);
console.log(`clock: ${nowSg().toISOString()} → today ${today} (SGT)`);

const { browser, page } = await launch({ mobile: true });

try {
  const dbToday = sql("SELECT app_today()::text");
  check("the database and the driver agree on today", dbToday === today, `db ${dbToday}, driver ${today}`);

  const lessons = Number(
    sql(`SELECT count(*) FROM lesson_sessions WHERE session_date BETWEEN '${weekAgo}' AND app_today()`)
  );
  console.log(`lessons in the last week: ${lessons}`);

  await loginExpo(page, "coach@swimsync.test");
  const text = await visibleText(page);
  await page.screenshot({ path: `${SHOT}/template.png`, fullPage: true });
  check("the home screen rendered", text.length > 0, `label for today would be "${sgLabel(today)}"`);
} catch (e) {
  check(`the driver ran to completion — it crashed: ${e.message}`, false, String(e.stack ?? e).slice(0, 400));
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(results.length > 0 && passed === results.length ? 0 : 1);
}
