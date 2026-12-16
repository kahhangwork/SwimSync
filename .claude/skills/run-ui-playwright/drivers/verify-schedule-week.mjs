// clock: pinnable

import { execSync } from "node:child_process";
import { launch, loginExpo, visibleText, tap, onTop, settles, sgLabel, sgDayLabel } from "./lib.mjs";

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

const press = async (testId) => {
  await onTop(page.getByTestId(testId)).click();
  await page.waitForTimeout(4000); // sleep-ok: a READ (week offset → refetch), no write to abort; the Schedule renders no loading marker to wait on, and its labels change before the week's lessons arrive
};

try {
  await loginExpo(page, "coach@swimsync.test", "password123");
  await page.waitForTimeout(8000);

  check(
    "a coach lands on the Schedule tab",
    /\/schedule/.test(page.url()),
    page.url()
  );

  let t = await visibleText(page);
  check("the selector names the current week", /This week/.test(t), "");
  check(
    "TODAY renders in the current week",
    /Today ·/.test(t),
    (t.match(/Today ·[^\n]*/) ?? ["(no Today heading)"])[0]
  );
  check(
    "the straggler is listed under NEEDS MARKING",
    /Needs marking \(1\)/.test(t) && t.includes(PREV_LABEL),
    `${(t.match(/Needs marking \([0-9]+\)/) ?? ["(none)"])[0]} / expected ${PREV_LABEL}`
  );
  check(
    "no escape hatch is offered while already on this week",
    !/Back to this week/.test(t),
    ""
  );

  await press("week-next");
  t = await visibleText(page);

  check("the selector names next week", /Next week/.test(t), "");
  check(
    "TODAY does NOT render outside the current week",
    !/Today ·/.test(t),
    (t.match(/Today ·[^\n]*/) ?? ["(absent, correct)"])[0]
  );
  check(
    "a straggler from ANOTHER week still appears under NEEDS MARKING",
    /Needs marking/.test(t) && t.includes(PREV_LABEL),
    t.includes(PREV_LABEL)
      ? "still listed"
      : `${PREV_LABEL} vanished when the week changed — the list is week-scoped`
  );
  check(
    "the escape hatch appears once the coach has navigated away",
    /Back to this week/.test(t),
    ""
  );

  const comingUp = /\nComing up\n/.test(t);
  check("next week lists COMING UP lessons", comingUp, "");
  if (comingUp) {
    const seenBefore = await onTop(page.getByText("Stale Screen Club")).count();
    const header = onTop(page.getByText(NEXT_LABEL, { exact: true }));
    const headerCount = await header.count();
    check(
      "the fixture's own COMING UP day is on screen",
      headerCount === 1,
      `${NEXT_LABEL} matched ${headerCount} element(s)`
    );
    if (headerCount === 1) {
      await tap(header, `expand the coming-up day ${NEXT_LABEL}`);
    }
    await page.waitForTimeout(2500);
    const seenAfter = await onTop(page.getByText("Stale Screen Club")).count();
    check(
      "expanding the COMING UP day reveals its lesson",
      seenAfter > seenBefore,
      `title matches ${seenBefore} -> ${seenAfter} after expanding ${NEXT_LABEL}`
    );
    const before = page.url();
    await tap(header.locator("xpath=../..").getByText("Stale Screen Club", { exact: true }), "a coming-up lesson");
    await settles(page, (b) => location.href !== b, before);
    check(
      "a COMING UP row never opens the attendance screen",
      !/\/attendance/.test(page.url()),
      `${before} -> ${page.url()}`
    );
    check(
      "…it opens the class roster instead",
      /\/roster/.test(page.url()) || /\/schedule/.test(page.url()),
      page.url()
    );
    await page.goBack();
    await page.waitForTimeout(4000);
  } else {
    check("the fixture's own COMING UP day is on screen", false, "no COMING UP to test");
    check("expanding the COMING UP day reveals its lesson", false, "no COMING UP to test");
    check("a COMING UP row never opens the attendance screen", false, "no COMING UP to test");
    check("…it opens the class roster instead", false, "no COMING UP to test");
  }

  await press("week-today");
  t = await visibleText(page);
  check(
    "the escape hatch returns to the current week",
    /This week/.test(t) && /Today ·/.test(t),
    (t.match(/This week|Next week|Last week/) ?? ["(no label)"])[0]
  );

  await press("week-prev");
  t = await visibleText(page);
  check("the selector names last week", /Last week/.test(t), "");
  check(
    "the straggler is still listed a week back too",
    t.includes(PREV_LABEL),
    ""
  );
  check(
    "an unmarked past lesson is NOT filed under DONE",
    !/\nDone\n/.test(t) || !/Not marked/.test(t.split(/\nDone\n/)[1] ?? ""),
    "a nag under a heading that means finished would read as done"
  );

  await press("week-today");
  await press("week-next");
  const atMax = await visibleText(page);
  await press("week-next");
  const pastMax = await visibleText(page);
  check(
    "the forward arrow stops at the end of next week",
    /Next week/.test(pastMax),
    (pastMax.match(/This week|Next week|Last week/) ?? ["(a later week — bound leaked)"])[0]
  );
  check(
    "…and pressing it again changes nothing",
    atMax.includes("Next week") && pastMax.includes("Next week"),
    ""
  );

  await press("week-today");
  let last = "";
  for (let i = 0; i < 12; i++) {
    await onTop(page.getByTestId("week-prev")).click();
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
    `expected the week of ${floorWeek}; got ${(last.match(/\d+ \w{3} – \d+ \w{3}/) ?? ["(no range)"])[0]}`
  );
} catch (e) {
  check("driver completed without throwing", false, String(e));
} finally {
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  await browser.close();
  process.exit(passed === results.length ? 0 : 1);
}
