// clock: pinnable
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { launch, loginAdmin, loginExpo, gotoAuthed, dumpText, todaySg, ADMIN, EXPO, settles, waitForAny, markChild, saveMarks } from "./lib.mjs";
import { meterIn } from "./meter.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => path.join(SHOT, n);
const results = [];
const check = (l, p, d = "") => {
  results.push(p);
  console.log(`${p ? "PASS" : "FAIL"}  ${l}${d ? ` — ${d}` : ""}`);
};
const sql = (q) =>
  execSync(`docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -Atc "${q.replace(/"/g, '\\"')}"`, { encoding: "utf8" }).trim();

const ROSE = "ca1c1a55-0000-0000-0000-000000000001";
const EMERALD = "ca1c1a55-0000-0000-0000-000000000002";
const ALPHA = "ca199999-0000-0000-0000-000000000001";
const BRAVO = "ca199999-0000-0000-0000-000000000002";
const CHARLIE = "ca199999-0000-0000-0000-000000000003";
const DELTA = "ca199999-0000-0000-0000-000000000004";

const today = todaySg();
const shift = (d, n) => {
  const [y, m, dd] = d.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, dd + n));
  return t.toISOString().slice(0, 10);
};
const lastWeek = shift(today, -7);
const cn001Date = shift(today, -140);
const tomorrow = shift(today, 1);

const { browser, page } = await launch();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));

try {
  await loginAdmin(page, "coach@swimsync.test");

  await page.goto(`${ADMIN}/lessons`, { waitUntil: "networkidle" });
  const opened = page.locator('[data-testid="needs-marking-toggle"][aria-pressed="true"]');
  await waitForAny(opened, { timeout: 15000 });
  check("Lessons opens on Needs marking while lessons are unmarked", (await opened.count()) === 1);
  await page.goto(`${ADMIN}/lessons?mode=week`, { waitUntil: "networkidle" });
  await page.getByTestId("needs-marking-toggle").waitFor({ timeout: 15000 });
  const badgeEl = page.locator("aside").locator('[title*="still need"][title*="marking"]');
  await waitForAny(badgeEl, { timeout: 15000 });
  const badgeN = (await badgeEl.count()) > 0 ? parseInt((await badgeEl.innerText()).trim(), 10) : 0;
  const tabEl = page.getByTestId("needs-marking-toggle");
  let tabText = "";
  for (let i = 0; i < 40 && !/\(\d+\)/.test(tabText); i++) { // clock-real: a poll bound (elapsed time, not a date)
    tabText = (await tabEl.innerText()).trim();
    if (!/\(\d+\)/.test(tabText)) await page.waitForTimeout(250); // clock-real: a poll interval (elapsed time, not a date)
  }
  const tabN = parseInt((tabText.match(/\((\d+)\)/) ?? [, "0"])[1], 10);
  check(`Lessons week tab "Needs marking (N)" == sidebar badge (S8, one count: tab ${tabN} / badge ${badgeN})`,
    tabN === badgeN && tabN >= 1, tabText);
  await page.goto(`${ADMIN}/lessons?mode=needs`, { waitUntil: "networkidle" });
  await waitForAny(page.getByTestId("lesson-row"), { timeout: 15000 });
  const rowN = await page.getByTestId("lesson-row").count();
  check(
    `Lessons sidebar badge == mode=needs page rows, and >= 1 (§7.18: badge ${badgeN} / rows ${rowN})`,
    badgeN === rowN && rowN >= 1,
  );

  await page.goto(`${ADMIN}/lessons?mode=needs`, { waitUntil: "networkidle" });
  await waitForAny(page.getByTestId("lesson-row"), { timeout: 15000 });
  await page.screenshot({ path: shot("admin-lessons-needs.png") });
  const needsRows = page.getByTestId("lesson-row").filter({ hasText: "Cal Rose Full" });
  check("Lessons · Needs marking lists last week's partly-marked Rose lesson", (await needsRows.count()) >= 1);
  const roseLastWeekRow = page.locator(`a[href="/lessons/${ROSE}/${lastWeek}"]`);
  check("…as a row linking to /lessons/<class>/<date>", (await roseLastWeekRow.count()) === 1);
  const rose = await meterIn(needsRows.filter({ has: page.locator(`a[href="/lessons/${ROSE}/${lastWeek}"]`) }));
  check("…with a part-filled marking bar at 1280px", rose.shown && rose.filled > 0 && rose.filled < 100, JSON.stringify(rose));
  await roseLastWeekRow.click();
  await page.waitForURL(`**/lessons/${ROSE}/${lastWeek}`, { timeout: 10000 });
  await waitForAny(page.getByTestId("roster-row"), { timeout: 15000 });

  await page.screenshot({ path: shot("admin-lesson-rose-lastweek.png"), fullPage: true });
  const statusOf = async (sid) => {
    const pressed = page.locator(`[data-testid="roster-row"][data-student="${sid}"] [data-status][aria-pressed="true"]`);
    if ((await pressed.count()) === 0) return "";
    const vals = await pressed.evaluateAll((els) => els.map((e) => e.getAttribute("data-status")));
    return vals.find((v) => v.includes("_")) ?? vals[0];
  };
  const setStatus = (sid, status) => page.locator(`[data-testid="roster-row"][data-student="${sid}"] [data-status="${status}"]`).click();
  const statusDisabled = (sid) => page.locator(`[data-testid="roster-row"][data-student="${sid}"] [data-status="present"]`).isDisabled();
  check("roster shows the three enrolled children with their marks", (await page.getByTestId("roster-row").count()) === 3);
  check("Alpha present, Bravo absent, Charlie unmarked (as loaded)", (await statusOf(ALPHA)) === "present" && (await statusOf(BRAVO)) === "absent" && (await statusOf(CHARLIE)) === "");
  check("Save is disabled until something changes", await page.getByTestId("save-attendance").isDisabled());

  await setStatus(BRAVO, "present");
  await setStatus(CHARLIE, "present");
  await setStatus(ALPHA, "holiday");
  await page.getByTestId("save-attendance").click();
  const confirmBtn = page.getByTestId("confirm-holiday");
  await confirmBtn.waitFor({ timeout: 5000 });
  const confirmText = await page.getByText(/Void as a public holiday/).locator("..").innerText().catch(() => "");
  check("a Holiday transition asks for confirmation naming the count", /1/.test(await confirmBtn.innerText()), await confirmBtn.innerText());
  await page.screenshot({ path: shot("admin-lesson-holiday-confirm.png") });
  await confirmBtn.click();
  await page.getByTestId("save-message").waitFor({ timeout: 15000 });
  const saveMsg = await page.getByTestId("save-message").innerText();
  check("save reports the marks written", /Saved 3 marks/.test(saveMsg), saveMsg);

  const dbStatuses = sql(`SELECT string_agg(a.student_id::text || ':' || a.status, ',' ORDER BY a.student_id) FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id WHERE ls.class_id='${ROSE}' AND ls.session_date='${lastWeek}'`);
  check("DB: Alpha holiday, Bravo present, Charlie present", dbStatuses === `${ALPHA}:holiday,${BRAVO}:present,${CHARLIE}:present`, dbStatuses);
  const auditRows = sql(`SELECT count(*) FROM audit_log al JOIN lesson_sessions ls ON ls.id=al.entity_id WHERE al.entity_type='lesson_session' AND al.action='attendance_saved' AND ls.class_id='${ROSE}' AND ls.session_date='${lastWeek}' AND al.new_value->>'actor_role'='admin'`);
  check("DB: an audit_log attendance_saved row exists for the admin's save (RISK 1)", auditRows === "1", `rows=${auditRows}`);

  await page.goto(`${ADMIN}/attendance`, { waitUntil: "networkidle" });
  await page.getByPlaceholder("Search by student...", { exact: true }).fill("Calkid Charlie");
  await page.getByLabel("Month", { exact: true }).selectOption("custom");
  await page.getByLabel("From", { exact: true }).fill(lastWeek);
  await page.getByLabel("To", { exact: true }).fill(lastWeek);
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("present");
  const attendanceRows = page.locator("tbody tr");
  await attendanceRows.filter({ hasText: "Calkid Charlie" }).waitFor();
  const auditText = await attendanceRows.allInnerTexts();
  check("/attendance shows only the searched mark on the selected day",
    auditText.length === 1 && /Calkid Charlie/.test(auditText[0]) && /present/i.test(auditText[0]), auditText.join());
  const count = await page.getByTestId("list-count").innerText();
  check("Attendance counts the one filtered mark against the full history", /^Showing 1 of [1-9]\d* attendance records$/.test(count), count);
  const download = page.waitForEvent("download", { timeout: 15000 });
  await page.getByRole("button", { name: "Export CSV" }).click();
  const csv = readFileSync(await (await download).path(), "utf8").split("\r\n");
  check("Attendance exports the searched student, date and mark alone",
    csv.length === 2 && csv[0] === "\ufeffStudent,Class,Coach,Date,Status" &&
    csv[1].startsWith("Calkid Charlie,") && csv[1].endsWith(`,${lastWeek},Present`), csv.join());
  await page.screenshot({ path: shot("attendance-filters.png"), fullPage: true });

  await page.goto(`${ADMIN}/lessons/${ROSE}/${cn001Date}`, { waitUntil: "networkidle" });
  await waitForAny(page.getByTestId("roster-row"), { timeout: 15000 });
  const mark = await page.getByTestId("markability").innerText().catch(() => "");
  check("a lesson below the floor shows the closed-window banner", /closed/i.test(mark), mark.slice(0, 80));
  check("the billed row (Bravo, absent) is shown and editable as a correction", (await page.getByTestId("roster-row").count()) === 1 && !(await statusDisabled(BRAVO)));
  await setStatus(BRAVO, "present");
  await page.getByTestId("save-attendance").click();
  await page.getByTestId("save-message").waitFor({ timeout: 15000 });
  const cnMsg = await page.getByTestId("save-message").innerText();
  check("re-marking a row whose credit is applied is refused with the CN001 message (RISK 2)", /credit was already applied/.test(cnMsg) && /None of your changes were saved/.test(cnMsg), cnMsg.slice(0, 100));
  const bravoStill = sql(`SELECT a.status FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id WHERE ls.class_id='${ROSE}' AND ls.session_date='${cn001Date}' AND a.student_id='${BRAVO}'`);
  check("DB: the refused row is unchanged (absent)", bravoStill === "absent", bravoStill);
  await page.screenshot({ path: shot("admin-lesson-cn001.png"), fullPage: true });

  await page.goto(`${ADMIN}/lessons/${ROSE}/${tomorrow}`, { waitUntil: "networkidle" });
  await page.getByTestId("not-a-lesson").waitFor({ timeout: 15000 });
  check("an off-weekday date with no session is refused as not a lesson, with no Save", (await page.getByTestId("save-attendance").count()) === 0);

  await page.goto(`${ADMIN}/lessons/${ROSE}/${today}`, { waitUntil: "networkidle" });
  await waitForAny(page.getByTestId("roster-row"), { timeout: 15000 });
  await page.getByLabel("Substitute coach").selectOption({ label: "Calendar Sub" });
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await settles(page, () => /\(Sub\)/.test(document.body.innerText));
  let body = await page.locator("body").innerText();
  check("assigning a substitute shows them as Teaching … (Sub)", /Teaching:\s*Calendar Sub/.test(body) && /\(Sub\)/.test(body));
  await page.getByRole("button", { name: /Remove substitute/ }).click();
  await settles(page, () => /Teaching:\s*Coach Marcus/.test(document.body.innerText));
  body = await page.locator("body").innerText();
  check("removing it returns to the class's own coach", /Teaching:\s*Coach Marcus/.test(body));

  check("Rose today reads 3/3 · FULL", /3\/3/.test(await page.getByTestId("lesson-count").innerText()));
  await page.getByRole("button", { name: /Book a make-up into this lesson/ }).click();
  await page.getByLabel("Child", { exact: true }).waitFor({ timeout: 5000 });
  await page.getByLabel("Child", { exact: true }).selectOption(DELTA);
  await page.getByTestId("book-guest").click();
  await settles(page, () => /is full on/.test(document.body.innerText));
  let bookBody = await page.locator("body").innerText();
  const offered = await page.locator("div.fixed.inset-0.z-50 button:enabled").evaluateAll((buttons) =>
    buttons.map((b) => b.getAttribute("aria-label") ?? b.innerText.trim()).filter((label) => !label.startsWith("About ")).sort().join(", "));
  check(
    "a make-up into a full lesson is REFUSED by the DB — sentence shown, no button to book it anyway, guest not added, still 3/3",
    /is full on .*\(3 of 3\)/.test(bookBody) &&
      offered === "Book, Cancel, Dismiss" &&
      (await page.locator(`[data-testid="roster-row"][data-student="${DELTA}"]`).count()) === 0 &&
      /3\/3/.test(await page.getByTestId("lesson-count").innerText()),
    `buttons: ${offered} | ${bookBody.replace(/\s+/g, " ").slice(0, 160)}`,
  );
  sql(`UPDATE classes SET capacity = 4 WHERE id='${ROSE}'`);
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Book a make-up into this lesson/ }).click();
  await page.getByLabel("Child", { exact: true }).waitFor({ timeout: 5000 });
  await page.getByLabel("Child", { exact: true }).selectOption(DELTA);
  await page.getByTestId("book-guest").click();
  await settles(page, (d) => !!document.querySelector(`[data-testid="roster-row"][data-student="${d}"]`), DELTA);
  const deltaRow = page.locator(`[data-testid="roster-row"][data-student="${DELTA}"]`);
  check("after raising the maximum, the make-up guest appears with a Make-up chip", (await deltaRow.count()) === 1 && /Make-up/i.test(await deltaRow.innerText()));
  check("the count becomes 3+1/4", /3\+1\/4/.test(await page.getByTestId("lesson-count").innerText()), await page.getByTestId("lesson-count").innerText());
  await page.screenshot({ path: shot("admin-lesson-rose-today.png"), fullPage: true });

  check("no uncaught page errors (admin)", pageErrors.length === 0, pageErrors.join(" || "));

  const cctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  const coach = await cctx.newPage();
  coach.on("dialog", (d) => d.accept().catch(() => {}));
  await loginExpo(coach, "coach@swimsync.test", "password123");
  await gotoAuthed(coach, `${EXPO}/(coach)/classes/${ROSE}/attendance?date=${lastWeek}`);
  await settles(coach, () => ["Calkid Bravo", "Calkid Charlie"].every((n) => document.body.innerText.includes(n)) && /holiday/i.test(document.body.innerText));
  const t = await dumpText(coach);
  await coach.screenshot({ path: shot("coach-rose-lastweek.png"), fullPage: true });
  check("coach app shows the admin-marked roster", /Calkid Bravo/.test(t) && /Calkid Charlie/.test(t));
  check("coach app shows the admin's holiday mark on Alpha", /holiday/i.test(t), t.match(/.{0,40}holiday.{0,40}/i)?.[0] ?? "(no 'holiday' text)");
  const markIn = (name) => sql(`SELECT a.status FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id JOIN students s ON s.id=a.student_id WHERE ls.class_id='${ROSE}' AND ls.session_date='${lastWeek}' AND s.full_name='${name}'`);
  const changed = markIn("Calkid Bravo") === "present" ? "Absent" : "Present";
  await markChild(coach, "Calkid Bravo", changed);
  await saveMarks(coach);
  const coachSaved = await waitForAny(coach.getByText("Attendance saved.", { exact: true })).then(() => true, () => false);
  const afterCoach = sql(`SELECT a.status FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id WHERE ls.class_id='${ROSE}' AND ls.session_date='${lastWeek}' AND a.student_id='${ALPHA}'`);
  check("DB: the coach's save went through and left the admin's holiday row untouched (RISK 7)", coachSaved && markIn("Calkid Bravo") === changed.toLowerCase() && afterCoach === "holiday",
    `saved: ${coachSaved}, Bravo ${markIn("Calkid Bravo")}, Alpha ${afterCoach}`);
  await cctx.close();
} finally {
  try {
    sql(`UPDATE classes SET capacity = 3 WHERE id='${ROSE}'`);
    sql(`DELETE FROM makeup_bookings WHERE class_id='${ROSE}' AND student_id='${DELTA}'`);
    const roseCap = sql(`SELECT capacity FROM classes WHERE id='${ROSE}'`);
    check("cleanup: Rose restored to capacity 3, driver-booked guest removed", roseCap === "3", roseCap);
  } catch (e) {
    check("cleanup: Rose restored to capacity 3, driver-booked guest removed", false, String(e).slice(0, 120));
  }
  await browser.close();
}

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
