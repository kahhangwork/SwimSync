// clock: pinnable

import { execSync } from "node:child_process";
import { launch, loginExpo, visibleText, tap, onTop, sgLabel, sgDayLabel, todayText, pastLessons, openWeek, weekLoaded, dayButton, waitForAny, saveOffered } from "./lib.mjs";

const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

function sql(q) {
  return execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -tAc ${JSON.stringify(q.replace(/\s+/g, " ").trim())}`,
    { encoding: "utf8" }
  ).trim();
}

const TODAY = sql("SELECT app_today()");
const D_PREV = sql(`SELECT '${TODAY}'::date - 7`);
const PREV_LABEL = sgDayLabel(D_PREV);
const D_NEXT = sql(`SELECT '${TODAY}'::date + 7`);
const NEXT_LABEL = sgDayLabel(D_NEXT);

console.log({ TODAY, D_PREV, PREV_LABEL, D_NEXT, NEXT_LABEL });

const { browser, page: unused } = await launch();
await unused.close();
const ctx = await browser.newContext({
  viewport: { width: 420, height: 900 },
  isMobile: true,
  hasTouch: true,
  timezoneId: "Asia/Singapore",
});
const page = await ctx.newPage();
page.on("dialog", (d) => d.accept().catch(() => {}));

const LONG_DAY = sgLabel(TODAY, { weekday: "long", day: "numeric", month: "short" }).replace(",", "");
const TITLE = "Stale Screen Club";
const CLASS_ID = sql(`SELECT id FROM classes WHERE title = '${TITLE}'`);
const arrow = (name) => onTop(page.getByRole("button", { name, exact: true }));
const press = async (name) => {
  await tap(arrow(name), name);
  await page.waitForTimeout(400);
  await weekLoaded(page);
};
const rowFor = (iso) => onTop(page.getByTestId(`lesson-row-${CLASS_ID}-${iso}`));
const countOn = async (iso) => Number((await dayButton(page, iso).getAttribute("aria-label"))?.match(/, (\d+) lesson/)?.[1] ?? NaN);
const stragglerOnToday = async () => (await pastLessons(page, TODAY)).some((l) => l.classId === CLASS_ID && l.iso === D_PREV);

try {
  await loginExpo(page, "coach@swimsync.test", "password123");
  let t = await todayText(page);

  check("a coach lands on Today", /\/schedule/.test(page.url()), page.url());
  check("Today is headed with today's date in Singapore", t.startsWith(`${LONG_DAY}\n`) || t.includes(`\n${LONG_DAY}\n`), t.slice(0, 60).replace(/\n/g, " | "));
  check(
    "the straggler is listed on Today, in words and with its date",
    (await stragglerOnToday()) && /1 lesson from \w+ not marked/.test(t) && t.includes(PREV_LABEL),
    `${t.match(/[^\n]*not marked[^\n]*/)?.[0] ?? "(none)"} / expected ${PREV_LABEL}`
  );

  await openWeek(page);
  t = await visibleText(page);
  check("Week opens on the current week", /(^|\n)This week\n/.test(t), "");
  check(
    "…with today chosen, and today's lesson listed",
    (await dayButton(page, TODAY).getAttribute("aria-pressed")) === "true" && (await rowFor(TODAY).count()) === 1,
    `${await countOn(TODAY)} lesson(s) today`
  );

  await press("Next week");
  t = await visibleText(page);
  check("the title names next week", /(^|\n)Next week\n/.test(t), "");
  check(
    "the strip moved to next week's days",
    (await dayButton(page, D_NEXT).count()) === 1 && (await dayButton(page, TODAY).count()) === 0,
    `${NEXT_LABEL} on the strip`
  );
  check("next week's day says it has lessons", (await countOn(D_NEXT)) >= 1, `${await countOn(D_NEXT)} lesson(s) on ${NEXT_LABEL}`);

  await tap(dayButton(page, D_NEXT), NEXT_LABEL);
  await page.waitForTimeout(1000);
  check("choosing the day lists the fixture's own lesson", (await rowFor(D_NEXT).count()) === 1, `${await rowFor(D_NEXT).count()} row(s)`);
  const before = page.url();
  await tap(rowFor(D_NEXT), "a lesson ahead");
  const sheet = page.getByRole("dialog");
  await waitForAny(sheet);
  const ahead = await sheet.innerText();
  check("a lesson ahead never opens the attendance screen", page.url() === before, `${before} -> ${page.url()}`);
  check(
    "…it opens the lesson: its day, its children, and when it can be marked",
    ahead.includes(TITLE) && ahead.includes(NEXT_LABEL) && /Stale One/.test(ahead) && /You can mark this lesson on the day\./.test(ahead),
    ahead.replace(/\s+/g, " ").slice(0, 160)
  );
  check("…with nothing to mark it with", !/Mark attendance|Edit attendance/.test(ahead) && !(await saveOffered(page)));
  await tap(sheet.getByRole("button", { name: "Close", exact: true }), "Close");

  check(
    "the forward arrow stops at the end of next week",
    (await arrow("Next week").evaluate((e) => !!e.closest('[aria-disabled="true"], :disabled'))),
    ""
  );
  await arrow("Next week").evaluate((e) => e.click());
  await page.waitForTimeout(1500);
  check("…and pressing it anyway changes nothing", /(^|\n)Next week\n/.test(await visibleText(page)), "");

  await press("Previous week");
  t = await visibleText(page);
  check("the back arrow returns to the current week", /(^|\n)This week\n/.test(t) && (await dayButton(page, TODAY).count()) === 1, "");

  await press("Previous week");
  t = await visibleText(page);
  check("the title names last week", /(^|\n)Last week\n/.test(t), "");
  await tap(dayButton(page, D_PREV), PREV_LABEL);
  await waitForAny(rowFor(D_PREV));
  const prevRow = await rowFor(D_PREV).innerText();
  check("the straggler is on its own day a week back", prevRow.includes(TITLE), prevRow.replace(/\s+/g, " "));
  check(
    "an unmarked past lesson says Not marked, never Marked",
    /Not marked/.test(prevRow) && !/\nMarked/.test(prevRow),
    "a lesson that blocks the month must not read as done"
  );
  await tap(rowFor(D_PREV), "last week's lesson");
  await waitForAny(sheet);
  check("…and can be marked from here", /Mark attendance/.test(await sheet.innerText()), "");
  await tap(sheet.getByRole("button", { name: "Close", exact: true }), "Close");

  let last = "";
  for (let i = 0; i < 12; i++) {
    if (await arrow("Previous week").evaluate((e) => !!e.closest('[aria-disabled="true"], :disabled'))) break;
    await tap(arrow("Previous week"), "Previous week");
    await page.waitForTimeout(1200);
  }
  await page.waitForTimeout(4000);
  last = await visibleText(page);
  const floorWeek = sql(
    `SELECT to_char(date_trunc('week', LEAST(
        markable_window_start(),
        (date_trunc('month', app_today()) - interval '1 month')::date
     ))::date, 'FMDD Mon')`
  ).trim();
  check(
    "the back arrow stops at the week containing the marking floor",
    last.includes(floorWeek),
    `expected the week of ${floorWeek}; got ${(last.match(/\d+ \w{3} to \d+ \w{3}/) ?? ["(no range)"])[0]}`
  );

  await tap(onTop(page.locator('a[href="/schedule"]')), "Today tab");
  await todayText(page);
  check("the straggler is still on Today after moving through the weeks", await stragglerOnToday(), "");
} catch (e) {
  check("driver completed without throwing", false, String(e));
} finally {
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  await browser.close();
  process.exit(passed === results.length ? 0 : 1);
}
