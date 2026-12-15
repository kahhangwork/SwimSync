// clock: pinnable
import os from "node:os";
import { execSync } from "node:child_process";
import { launch, loginExpo, dumpText, visibleText, tap, pressByText, pressClassButton, EXPO, untilText, settles, pollUntil, inRowOf } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

function sql(q) {
  const oneLine = q.replace(/\s+/g, " ").trim();
  return execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -tAc ${JSON.stringify(oneLine)}`,
    { encoding: "utf8" }
  ).trim();
}


const CLASS_ID = "e1000000-0000-0000-7000-0000000000c1";
const CLASS_B  = "e1000000-0000-0000-0000-0000000000c2";
const TODAY = sql("SELECT app_today()");
const D_PREV = sql(`SELECT '${TODAY}'::date - 7`);

function marksOn(date, classId = CLASS_ID) {
  return sql(
    `SELECT COALESCE(string_agg(s.full_name || '=' || a.status, ', ' ORDER BY s.full_name), '(none)')
       FROM lesson_sessions ls
       LEFT JOIN attendance a ON a.lesson_session_id = ls.id
       LEFT JOIN students   s ON s.id = a.student_id
      WHERE ls.class_id = '${classId}' AND ls.session_date = '${date}'`
  );
}

console.log({ CLASS_ID, TODAY, D_PREV });

const mobile = {
  viewport: { width: 420, height: 900 },
  isMobile: true,
  hasTouch: true,
  timezoneId: "Asia/Singapore",
};
const { browser } = await launch();

try {
  const ctx = await browser.newContext(mobile);
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept().catch(() => {}));
  await loginExpo(page, "coach@swimsync.test", "password123");
  await page.waitForTimeout(8000);

  let t = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/ss-1-today.png`, fullPage: true });

  check(
    "the backlog offers last week's lesson, and only that one",
    /Needs marking \(1\)/.test(t),
    t.match(/Needs marking \([0-9]+\)/)?.[0] ?? "(no backlog heading)"
  );


  await pressClassButton(page, "Stale Screen Club");
  await untilText(page, "Stale One", { visible: true });
  t = await dumpText(page);
  check(
    "today's lesson opens with both children",
    /Stale One/.test(t) && /Stale Two/.test(t),
    t.includes("Stale One") ? "" : "(roster missing)"
  );

  await tap(inRowOf(page, "Stale One", "Present"), "Stale One Present");
  await tap(inRowOf(page, "Stale Two", "Present"), "Stale Two Present");
  await page.waitForTimeout(400);
  await pressByText(page, "Save Attendance");
  await pollUntil(() => marksOn(TODAY) === "Stale One=present, Stale Two=present");
  await untilText(page, "Needs marking", { visible: true });
  await page.screenshot({ path: `${SHOT}/ss-2-after-today.png`, fullPage: true });

  check(
    "today's lesson is saved as both present",
    marksOn(TODAY) === "Stale One=present, Stale Two=present",
    marksOn(TODAY)
  );

  t = await dumpText(page);
  check(
    "after saving today, the backlog still lists last week's lesson",
    /Needs marking/.test(t),
    t.match(/Needs marking \([0-9]+\)/)?.[0] ?? "(backlog gone)"
  );

  await pressByText(page, "Mark");
  await settles(page, (d) => location.href.includes(`date=${d}`), D_PREV);
  await untilText(page, "Stale One", { visible: true });
  await page.waitForTimeout(1500);
  t = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/ss-3-backlog-open.png`, fullPage: true });

  const presentChips = await page.evaluate(() =>
    [...document.querySelectorAll("*")].filter(
      (e) =>
        e.children.length === 0 &&
        e.textContent.trim() === "Present" &&
        getComputedStyle(e).color === "rgb(255, 255, 255)"
    ).length
  );
  check(
    "opening last week's lesson does NOT inherit today's selections",
    presentChips === 0,
    `${presentChips} status chip(s) still selected`
  );

  await tap(inRowOf(page, "Stale One", "Absent"), "Stale One Absent");
  await tap(inRowOf(page, "Stale Two", "Absent"), "Stale Two Absent");
  await page.waitForTimeout(400);
  await pressByText(page, "Save Attendance");
  await pollUntil(() => marksOn(D_PREV) === "Stale One=absent, Stale Two=absent");
  await page.screenshot({ path: `${SHOT}/ss-4-after-prev.png`, fullPage: true });

  const prev = marksOn(D_PREV);
  const today = marksOn(TODAY);

  check(
    "last week's lesson receives the marks that were entered for it",
    prev === "Stale One=absent, Stale Two=absent",
    `${D_PREV}: ${prev}`
  );

  check(
    "TODAY'S LESSON IS UNTOUCHED by a save made on another date",
    today === "Stale One=present, Stale Two=present",
    `${TODAY}: ${today}`
  );

  await page.waitForTimeout(2000);
  t = await visibleText(page);
  check(
    "the NEEDS MARKING banner clears once the lesson is really marked",
    !/Needs marking/.test(t),
    t.match(/Needs marking \([0-9]+\)/)?.[0] ?? "(cleared)"
  );

  t = await visibleText(page);

  check(
    "a fully marked class shows the Marked chip",
    /Marked/.test(t) && /2 present/.test(t),
    (t.match(/2 students · [^\n]*/) ?? ["(no breakdown)"])[0]
  );

  check(
    "a partially marked class shows the fraction",
    /1 of 2 marked/.test(t),
    (t.match(/1 of 2 marked/) ?? ["(no fraction)"])[0]
  );

  const seedEmpty = sql(
    `SELECT count(*) FROM classes c WHERE c.day_of_week = (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM app_today())::int + 1]::day_of_week AND NOT EXISTS (SELECT 1 FROM student_class_enrolments e WHERE e.class_id = c.id AND e.is_active)`
  );
  check(
    "no class with an empty roster is labelled Marked",
    seedEmpty === "0" || /No students/.test(t),
    `${seedEmpty} empty class(es) running today`
  );

  check(
    "the finished class offers Edit attendance, the unfinished one still nags",
    /Edit attendance/.test(t) && /Mark Attendance/.test(t),
    `edit=${/Edit attendance/.test(t)} mark=${/Mark Attendance/.test(t)}`
  );

  check(
    "saving leaves the attendance screen entirely",
    !/\/attendance\?/.test(page.url()),
    page.url().replace(EXPO, "")
  );

  await pressClassButton(page, "Stale Screen Second");
  await untilText(page, "Second One", { visible: true });
  t = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/ss-5-second-class.png`, fullPage: true });

  check(
    "the second class's own lesson opens",
    /Second One/.test(t) && /Second Two/.test(t),
    t.includes("Second One") ? "" : "(wrong class on screen)"
  );

  check(
    "the fixture's lesson really is partially marked",
    marksOn(TODAY, CLASS_B) === "Second One=present",
    marksOn(TODAY, CLASS_B)
  );

  await tap(inRowOf(page, "Second One", "Absent"), "Second One Absent");
  await tap(inRowOf(page, "Second Two", "Absent"), "Second Two Absent");
  await pressByText(page, "Save Attendance");
  await pollUntil(() => marksOn(TODAY, CLASS_B) === "Second One=absent, Second Two=absent");
  await settles(page, () => !/\/attendance\?/.test(location.href));

  check(
    "completing a partially-marked lesson saves BOTH children",
    marksOn(TODAY, CLASS_B) === "Second One=absent, Second Two=absent",
    marksOn(TODAY, CLASS_B)
  );
  await page.screenshot({ path: `${SHOT}/ss-6-after-second.png`, fullPage: true });

  const landedOn = page.url().replace(EXPO, "");
  check(
    "saving the SECOND lesson does not land on the FIRST lesson's screen",
    !/\/attendance\?/.test(landedOn),
    landedOn
  );

  check(
    "class A's lesson is untouched by class B's save",
    marksOn(TODAY) === "Stale One=present, Stale Two=present",
    `${TODAY} class A: ${marksOn(TODAY)}`
  );

  await pressByText(page, "Classes");
  await settles(page, () => /^\/classes\/?$/.test(location.pathname + location.search));
  await untilText(page, "My Classes", { visible: true });
  await pollUntil(async () => /today\s*·/i.test(await visibleText(page)));
  const classesUrl = page.url().replace(EXPO, "");
  check(
    "pressing Classes lands on the class LIST, not a leftover attendance screen",
    classesUrl === "/classes" || classesUrl === "/classes/",
    classesUrl
  );

  const classesBody = await visibleText(page);
  check(
    "the class list actually rendered",
    classesBody.includes("My Classes"),
    classesUrl
  );
  check(
    "today's classes are grouped under a Today heading",
    /today\s*·/i.test(classesBody),
    classesBody.replace(/\s+/g, " ").slice(0, 160)
  );

  await pressByText(page, "Schedule");
  await untilText(page, "Edit attendance", { visible: true });
  await pressClassButton(page, "Stale Screen Club");
  await settles(page, () => /\/classes\/[^/]+\/attendance/.test(location.pathname));
  const pushedUrl = page.url().replace(EXPO, "");
  check(
    "the tab reset does NOT swallow Schedule's push into the attendance screen",
    /\/classes\/[^/]+\/attendance/.test(pushedUrl),
    pushedUrl
  );
} catch (e) {
  check(
    `the driver ran to completion — it crashed: ${e.message}`,
    false,
    String(e.stack ?? e).slice(0, 400)
  );
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
}
