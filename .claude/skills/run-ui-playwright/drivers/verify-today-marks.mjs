// clock: pinnable
import os from "node:os";
import path from "node:path";
import {
  launch, loginExpo, gotoAuthed, tap, onTop, waitForAny, pollUntil, todaySg, sql, EXPO, todayText, openCard, openWeek,
  childRow, markChild, saveLabel, saveOffered, saveMarks, saveIsOff, clickSaveEvenIfOff, unmarkedOnMarking,
} from "./lib.mjs";

for (const u of [EXPO]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) {
    console.error(`refusing to run against a non-local URL: ${u}`);
    process.exit(2);
  }
}

const EXPECTED_CHECKS = 24;
const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (name) => path.join(SHOT, `today-marks-${name}.png`);

const id = (tail) => `9a000000-0000-0000-0000-0000000000${tail}`;
const [FIRST, RAINY, LATER, ADMINS, DRIZZLE, DAWN] = ["c1", "c2", "c3", "c4", "c5", "c6"].map(id);
const [COACH, OWNER] = ["a1", "a2"].map(id);
const today = todaySg();

const results = [];
const check = (label, pass, detail = "") => {
  results.push(!!pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const written = () => sql(`
  SELECT (SELECT count(*) FROM lesson_sessions WHERE class_id::text LIKE '9a000000-%') || ' lessons, ' ||
         (SELECT count(*) FROM attendance WHERE student_id::text LIKE '9a000000-%') || ' marks, ' ||
         (SELECT count(*) FROM audit_log WHERE actor_id = '${COACH}' AND action = 'attendance_saved') || ' saves'`);
const NOTHING = "0 lessons, 0 marks, 0 saves";
const marksOf = (classId) => sql(`
  SELECT coalesce(string_agg(split_part(s.full_name, ' ', 1) || ':' || a.status || ':' ||
           CASE a.marked_by WHEN '${COACH}' THEN 'coach' WHEN '${OWNER}' THEN 'admin' ELSE '?' END, ', ' ORDER BY s.full_name), '')
    FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id JOIN students s ON s.id = a.student_id
   WHERE ls.class_id = '${classId}' AND ls.session_date = DATE '${today}'`);
const cancelledLessons = () => sql(`
  SELECT count(*) || ' of ' || (SELECT count(*) FROM lesson_sessions WHERE class_id::text LIKE '9a000000-%')
    FROM lesson_sessions WHERE class_id::text LIKE '9a000000-%' AND cancelled_at IS NOT NULL`);
const savesPerLesson = () => sql(`
  SELECT string_agg(split_part(c.title, ' ', 2) || ' ' || (SELECT count(*) FROM audit_log a WHERE a.entity_id = ls.id AND a.action = 'attendance_saved'), ', ' ORDER BY c.start_time)
    FROM lesson_sessions ls JOIN classes c ON c.id = ls.class_id WHERE c.id::text LIKE '9a000000-%'`);
const oneLine = (text) => text.replace(/\s+/g, " ").trim();

const { browser, page } = await launch({ mobile: true });
const dialogs = [];
page.on("dialog", (d) => dialogs.push(d.message()));
let asked = 0;
let answered = 0;
let scheduleReads = 0;
const sent = [];
page.on("request", (r) => {
  if (r.method() !== "POST" || new URL(r.url()).pathname !== "/rest/v1/attendance") return;
  sent.push(...new Set(r.postDataJSON().map((row) => row.lesson_session_id)));
});
const timesSent = () => [["First", FIRST], ["Drizzle", DRIZZLE], ["Rainy", RAINY], ["Admins", ADMINS], ["Later", LATER]]
  .map(([name, classId]) => {
    const lesson = sql(`SELECT id FROM lesson_sessions WHERE class_id = '${classId}' AND session_date = DATE '${today}'`);
    return `${name} ${sent.filter((id) => id === lesson).length}`;
  }).join(", ");
page.on("request", (r) => {
  asked += 1;
  if (r.url().includes("/rest/v1/class_shadow_coaches")) scheduleReads += 1;
});
page.on("requestfinished", () => { answered += 1; });
page.on("requestfailed", () => { answered += 1; });
async function refreshed(before) {
  if (!(await pollUntil(() => scheduleReads > before && answered >= asked))) throw new Error("coming back to Today did not read the lessons again");
  for (let seen = -1, tries = 0; seen !== asked; tries += 1) {
    if (tries === 15) throw new Error("Today never stopped loading");
    seen = asked;
    await page.waitForTimeout(1000);
    if (!(await pollUntil(() => answered >= asked))) throw new Error("Today is still loading");
  }
}

const press = (scope, name) => tap(scope.getByRole("button", { name, exact: true }), name);
const done = async (classId) => {
  const row = onTop(page.getByTestId(`done-row-${classId}-${today}`));
  await waitForAny(row, { timeout: 15000 }).catch(() => {});
  if ((await row.count()) !== 1) return "(not under Done)";
  const alsoToMark = await onTop(page.getByTestId(new RegExp(`^lesson-(card|row)-${classId}-${today}$`))).count();
  return alsoToMark === 0 ? oneLine(await row.innerText()) : "(under Done, but also still listed to mark)";
};
const openToday = async () => {
  await gotoAuthed(page, `${EXPO}/schedule`);
  await todayText(page);
  return openCard(page, FIRST, today);
};

try {
  check("PRECONDITION: nothing is saved for these six lessons", written() === NOTHING, written());

  await loginExpo(page, "today-marks-coach@swimsync.test");
  let card = await openToday();
  await openCard(page, ADMINS, today);
  await waitForAny(childRow(card, "Tia TodayMarks"));
  check("Today opens the lesson with its two children and its trial, all unmarked",
    (await unmarkedOnMarking(card)) === 3 && (await saveLabel(card)) === "Mark all 3 children to save", await saveLabel(card));
  check("opening Today and a later lesson writes nothing", written() === NOTHING, written());

  await press(card, "All absent");
  await page.waitForTimeout(400);
  check("All absent marks every child, the trial too", (await saveLabel(card)) === "Save: 3 absent", await saveLabel(card));
  await openWeek(page);
  const onWeek = (await onTop(page.getByTestId("week-days")).count()) === 1 && (await card.count()) === 0;
  const before = scheduleReads;
  await tap(onTop(page.locator('a[href="/schedule"]')), "Today tab");
  await refreshed(before);
  const keptMarks = await saveLabel(card);
  card = await openToday();
  await waitForAny(childRow(card, "Tia TodayMarks"));
  await page.waitForTimeout(1500);
  check("leaving without Save writes nothing: the marks wait while the coach looks at Week, and are gone once the app is opened again",
    written() === NOTHING && onWeek && keptMarks === "Save: 3 absent" && (await unmarkedOnMarking(card)) === 3,
    `${written()} · ${onWeek ? "after Week" : "never reached Week,"} "${keptMarks}" · opened again "${await saveLabel(card)}"`);

  await press(card, "All present");
  await page.waitForTimeout(400);
  check("All present asks free or paid for the trial, and Save is off until then",
    (await saveLabel(card)) === "Choose free or paid for Tia" && (await saveIsOff(card)), await saveLabel(card));
  await clickSaveEvenIfOff(card);
  await page.waitForTimeout(1500);
  check("pressing Save anyway writes nothing", written() === NOTHING, written());
  await page.screenshot({ path: shot("ask"), fullPage: true });

  await markChild(card, "Tia TodayMarks", "Free trial");
  check("with the trial answered, Save says what it will save",
    (await saveLabel(card)) === "Save: 2 present, 1 free trial", await saveLabel(card));

  sql(`INSERT INTO absence_notices (tenant_id, student_id, class_id, session_date, scheduled_start, source, received_at, recorded_by)
       VALUES ('${id("01")}', '${id("d2")}', '${FIRST}', DATE '${today}', app_now() + interval '1 hour', 'school', app_now(), '${OWNER}')`);
  await saveMarks(card);
  const told = page.getByText(/^Not saved yet\. The school was just told that Bea TodayMarks can't come, so Absent is filled in\. Check the marks, then save again\.$/);
  await waitForAny(told).catch(() => {});
  check("a parent's message that arrived after the lesson was opened stops the save, fills in Absent and says why; no mark is written",
    (await onTop(told).count()) === 1 && (await saveLabel(card)) === "Save: 1 present, 1 absent, 1 free trial" && written() === "1 lessons, 0 marks, 0 saves",
    `${await saveLabel(card)} · ${written()}`);
  await markChild(card, "Bea TodayMarks", "Present");
  check("the coach can still say the child came", (await saveLabel(card)) === "Save: 2 present, 1 free trial", await saveLabel(card));
  await saveMarks(card);
  await pollUntil(() => marksOf(FIRST) !== "");
  const FIRST_SAVED = "Ann:present:coach, Bea:present:coach, Tia:trial_free:coach";
  check("DB: every child is saved as present and the trial as free", marksOf(FIRST) === FIRST_SAVED, marksOf(FIRST));
  const afterFirst = await done(FIRST);
  check("the lesson moves to Done, and no other lesson was touched",
    /2 present, 1 free trial/.test(afterFirst) && written() === "1 lessons, 3 marks, 1 saves", `${afterFirst} · ${written()}`);

  card = await openCard(page, DRIZZLE, today);
  await waitForAny(childRow(card, "Dot TodayMarks"));
  await press(card, "Rained out");
  const offer = onTop(card.getByRole("checkbox"));
  await waitForAny(offer);
  check("Rained out offers the three later lessons, not the earlier one that is still unmarked",
    oneLine(await offer.innerText()) === "Same for my 3 later lessons today", oneLine(await offer.innerText()));
  await saveMarks(card);
  await pollUntil(() => marksOf(DRIZZLE) !== "");
  const drizzleRow = await done(DRIZZLE);
  await page.waitForTimeout(3000);
  check("DB: Rained out without the tick saves only that lesson",
    marksOf(DRIZZLE) === "Dot:cancelled_rain:coach" && /Rained out/.test(drizzleRow) && written() === "2 lessons, 4 marks, 2 saves",
    `${marksOf(DRIZZLE)} · ${drizzleRow} · ${written()}`);

  const adminsCard = await openCard(page, ADMINS, today);
  await waitForAny(childRow(adminsCard, "Abe TodayMarks"));
  card = await openCard(page, RAINY, today);
  await waitForAny(childRow(card, "Rae TodayMarks"));
  await press(card, "Rained out");
  const later = onTop(card.getByRole("checkbox"));
  await waitForAny(later);
  check("Rained out offers the two later lessons, and leaves them out unless the coach ticks it",
    oneLine(await later.innerText()) === "Same for my 2 later lessons today" && (await later.getAttribute("aria-checked")) === "false" && (await saveLabel(card)) === "Save: rained out",
    `${oneLine(await later.innerText())} · ${await saveLabel(card)}`);
  await tap(later, "Same for my later lessons");
  await page.waitForTimeout(400);
  check("ticked, Save names all three lessons", (await saveLabel(card)) === "Save: rained out, 3 lessons", await saveLabel(card));

  sql(`WITH l AS (INSERT INTO lesson_sessions (class_id, session_date, status)
         VALUES ('${ADMINS}', DATE '${today}', 'scheduled') RETURNING id)
       INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
       SELECT l.id, '${id("d8")}', 'present', '${OWNER}' FROM l`);
  const ADMIN_MARKS = "Ada:present:admin";
  if (marksOf(ADMINS) !== ADMIN_MARKS) throw new Error(`the admin's marks were not set up: ${marksOf(ADMINS)}`);

  await page.waitForTimeout(1000);
  check("the admin's lesson is open on the coach's screen, and still shows both children unmarked",
    (await adminsCard.count()) === 1 && (await unmarkedOnMarking(adminsCard)) === 2, `${await unmarkedOnMarking(adminsCard)} unmarked · ${await saveLabel(adminsCard)}`);

  await saveMarks(card);
  const problem = page.getByText(/^1 lesson was not saved$/);
  await waitForAny(problem, { timeout: 30000 }).catch(() => {});
  await page.screenshot({ path: shot("later"), fullPage: true });
  check("DB: this lesson and the later one are both saved as rained out",
    marksOf(RAINY) === "Rae:cancelled_rain:coach, Roy:cancelled_rain:coach" &&
      marksOf(LATER) === "Lee:cancelled_rain:coach, Lia:cancelled_rain:coach", `${marksOf(RAINY)} | ${marksOf(LATER)}`);
  check("DB: where an admin had already marked one child, that mark stays and the other child gets none", marksOf(ADMINS) === ADMIN_MARKS, marksOf(ADMINS));
  const notice = (await onTop(problem).count()) === 1 ? (await onTop(problem).locator("xpath=..").innerText()).split("\n").map((line) => line.trim()).filter(Boolean) : [];
  check("…and the screen names that lesson, and only that one, as not saved",
    notice.join(" | ") === "1 lesson was not saved | 9:00 AM, TodayMarks Admins: it was already marked. | OK, got it", notice.join(" | ") || "(no notice)");
  const adminsSays = async () => ((await saveOffered(adminsCard)) ? saveLabel(adminsCard) : "(loading)");
  await pollUntil(async () => (await adminsSays()) === "Mark Abe to save", 15000);
  const ada = onTop(adminsCard.getByRole("button", { name: "Ada TodayMarks: Present", exact: true }));
  const adaPressed = (await ada.count()) === 1 && (await ada.getAttribute("aria-pressed")) === "true";
  check("the lesson that stayed open now shows the admin's mark, and asks only for the other child",
    adaPressed && (await unmarkedOnMarking(adminsCard)) === 1 && (await adminsSays()) === "Mark Abe to save",
    `Ada ${adaPressed ? "present" : "not marked"} · ${await adminsSays()}`);
  const rows = [await done(RAINY), await done(LATER), await saveLabel(await openCard(page, ADMINS, today))];
  check("Done shows both as Rained out, and the admin's lesson still asks for its other child",
    /Rained out/.test(rows[0]) && /Rained out/.test(rows[1]) && rows[2] === "Mark Abe to save", rows.join(" | "));
  check("the lessons saved before keep their marks, the earlier lesson still has none, no lesson is cancelled or saved twice, and no question was asked",
    marksOf(FIRST) === FIRST_SAVED && marksOf(DRIZZLE) === "Dot:cancelled_rain:coach" && marksOf(DAWN) === "" && cancelledLessons() === "0 of 5" && savesPerLesson() === "First 1, Drizzle 1, Rainy 1, Admins 0, Later 1" && dialogs.length === 0,
    `${marksOf(FIRST)} · ${marksOf(DRIZZLE)} · earlier: ${marksOf(DAWN) || "none"} · cancelled ${cancelledLessons()} · saves: ${savesPerLesson()} · ${dialogs.length} dialog(s)`);
  check("each lesson's marks were sent once, except the first, which was refused once, and the admin's lesson was never sent",
    timesSent() === "First 2, Drizzle 1, Rainy 1, Admins 0, Later 1", timesSent());
} catch (e) {
  check("driver ran to completion", false, String(e).split("\n")[0]);
  await page.screenshot({ path: shot("error"), fullPage: true }).catch(() => {});
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  if (results.length !== EXPECTED_CHECKS) console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS} — a check was skipped or added`);
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
  process.exit(results.length > 0 && results.length === EXPECTED_CHECKS && passed === EXPECTED_CHECKS ? 0 : 1);
}
