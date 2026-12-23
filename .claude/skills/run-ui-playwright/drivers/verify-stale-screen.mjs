// clock: pinnable
import os from "node:os";
import { execSync } from "node:child_process";
import { launch, loginExpo, dumpText, visibleText, tap, EXPO, untilText, settles, pollUntil, todayText, openCard, pastLessons, childRow, markChild, saveMarks, onTop, waitForAny, gotoAuthed, unmarkedOnMarking, saveLabel, openClasses } from "./lib.mjs";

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

const attendance = (iso) => `${EXPO}/classes/${CLASS_ID}/attendance?date=${iso}`;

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
  await todayText(page);
  const todayCard = await openCard(page, CLASS_ID, TODAY);
  let t = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/ss-1-today.png`, fullPage: true });

  const behind = async () => (await pastLessons(page, TODAY)).map((l) => `${l.classId}@${l.iso}`).join(", ") || "(none)";
  const LAST_WEEK = `${CLASS_ID}@${D_PREV}`;
  check(
    "the backlog offers last week's lesson, and only that one",
    (await behind()) === LAST_WEEK && /(^|\n)1 lesson from \w+ not marked/.test(t),
    await behind()
  );

  check(
    "today's lesson opens with both children",
    (await childRow(todayCard, "Stale One").count()) === 1 && (await childRow(todayCard, "Stale Two").count()) === 1,
    (await todayCard.innerText()).replace(/\s+/g, " ").slice(0, 160)
  );

  await markChild(todayCard, "Stale One", "Present");
  await markChild(todayCard, "Stale Two", "Present");
  await page.waitForTimeout(400);
  await saveMarks(todayCard);
  await pollUntil(() => marksOn(TODAY) === "Stale One=present, Stale Two=present");
  const doneRow = onTop(page.getByTestId(`done-row-${CLASS_ID}-${TODAY}`));
  await waitForAny(doneRow);
  await page.screenshot({ path: `${SHOT}/ss-2-after-today.png`, fullPage: true });

  check(
    "today's lesson is saved as both present",
    marksOn(TODAY) === "Stale One=present, Stale Two=present",
    marksOn(TODAY)
  );

  check("after saving today, the backlog still lists last week's lesson", (await behind()) === LAST_WEEK, await behind());

  await gotoAuthed(page, attendance(TODAY));
  await untilText(page, "Save: 2 present", { visible: true });
  await page.evaluate((u) => { history.pushState(null, "", u); dispatchEvent(new PopStateEvent("popstate", { state: null })); }, attendance(D_PREV));
  await settles(page, (d) => location.href.includes(`date=${d}`), D_PREV);
  await untilText(page, "Mark all 2 children to save", { visible: true });
  await page.screenshot({ path: `${SHOT}/ss-3-backlog-open.png`, fullPage: true });
  check(
    "opening last week's lesson does NOT inherit today's selections",
    (await unmarkedOnMarking(page)) === 2,
    `${2 - (await unmarkedOnMarking(page))} child(ren) already marked`
  );

  await markChild(page, "Stale One", "Absent");
  await markChild(page, "Stale Two", "Absent");
  await page.waitForTimeout(400);
  await saveMarks(page);
  await pollUntil(() => marksOn(D_PREV) === "Stale One=absent, Stale Two=absent");
  await settles(page, () => !/\/attendance\?/.test(location.href));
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

  check(
    "saving leaves the attendance screen entirely",
    !/\/attendance\?/.test(page.url()),
    page.url().replace(EXPO, "")
  );

  await waitForAny(doneRow);
  await page.waitForTimeout(2000);
  t = await todayText(page);
  check(
    "the 'not marked' notice clears once the lesson is really marked",
    !/lessons?( from \w+)? not marked/.test(t) && (await behind()) === "(none)",
    await behind()
  );

  check(
    "a fully marked lesson sits under Done with its count",
    /\nDone\n/.test(t) && /2 present/.test(await doneRow.innerText()),
    (await doneRow.innerText()).replace(/\s+/g, " ")
  );

  const second = await openCard(page, CLASS_B, TODAY);
  await untilText(page, "Mark Second to save", { visible: true });
  check(
    "a partially marked lesson keeps its saved mark and asks only for the other child",
    (await unmarkedOnMarking(second)) === 1 && (await saveLabel(second)) === "Mark Second to save",
    `${await unmarkedOnMarking(second)} left, button says "${await saveLabel(second)}"`
  );

  const seedEmpty = sql(
    `SELECT count(*) FROM classes c WHERE c.day_of_week = (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM app_today())::int + 1]::day_of_week AND NOT EXISTS (SELECT 1 FROM student_class_enrolments e WHERE e.class_id = c.id AND e.is_active)`
  );
  check(
    "no class with an empty roster is labelled Marked",
    seedEmpty === "0" || /No children/.test(t),
    `${seedEmpty} empty class(es) running today`
  );

  check(
    "the finished lesson offers Edit, the unfinished one is still counted as left to mark",
    /Edit$/.test((await doneRow.innerText()).trim()) && /[1-9]\d* left to mark/.test(t),
    t.match(/\d+ left to mark/)?.[0] ?? "(nothing left to mark)"
  );

  await page.screenshot({ path: `${SHOT}/ss-5-second-class.png`, fullPage: true });
  check(
    "the second class's own lesson opens",
    (await childRow(second, "Second One").count()) === 1 && (await childRow(second, "Second Two").count()) === 1 &&
      (await childRow(second, "Stale One").count()) === 0,
    (await second.innerText()).replace(/\s+/g, " ").slice(0, 160)
  );

  check(
    "the fixture's lesson really is partially marked",
    marksOn(TODAY, CLASS_B) === "Second One=present",
    marksOn(TODAY, CLASS_B)
  );

  await markChild(second, "Second One", "Absent");
  await markChild(second, "Second Two", "Absent");
  await saveMarks(second);
  await pollUntil(() => marksOn(TODAY, CLASS_B) === "Second One=absent, Second Two=absent");
  await waitForAny(page.getByTestId(`done-row-${CLASS_B}-${TODAY}`));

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

  await openClasses(page);
  await pollUntil(async () => /today\s*·/i.test(await visibleText(page)));
  const classesUrl = page.url().replace(EXPO, "");
  check(
    "the class list's address opens the LIST, not a leftover attendance screen",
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

  await gotoAuthed(page, `${EXPO}/classes/${CLASS_ID}/roster`);
  await untilText(page, "Stale One", { visible: true });
  await tap(page.getByText(/^(Mark|Edit) Attendance[\s\S]*\d{4}/i), "roster → attendance");
  await settles(page, () => /\/classes\/[^/]+\/attendance/.test(location.pathname));
  const pushedUrl = page.url().replace(EXPO, "");
  check(
    "the class page still opens the attendance screen",
    /\/classes\/[^/]+\/attendance/.test(pushedUrl),
    pushedUrl
  );
  await tap(onTop(page.locator('a[href="/schedule"]')), "Today tab");
  t = await todayText(page);
  check(
    "pressing Today from there shows Today, not the attendance screen left behind",
    new URL(page.url()).pathname === "/schedule" && !/Mark Attendance|Lesson Attendance/.test(t),
    page.url().replace(EXPO, "")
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
