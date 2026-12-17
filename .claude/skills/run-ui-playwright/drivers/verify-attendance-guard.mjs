// clock: pinnable
import os from "node:os";
import { execSync } from "node:child_process";
import {
  launch, loginExpo, loginAdmin, tap, dumpText, visibleText, gotoAuthed,
  pressByText as pressByTextShared, pressClassButton, ADMIN, EXPO, rowAction,
  untilText, settles, pollUntil, rowIn,
} from "./lib.mjs";

const pressByText = (page, label, index = 0) =>
  pressByTextShared(page, label, index, { includeHidden: true });

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};


function sql(q) {
  return execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -tAc ${JSON.stringify(q)}`,
    { encoding: "utf8" }
  ).trim();
}

const CLASS_ID = sql("SELECT id FROM classes WHERE title='Saturday Beginners'");
const NEW_CLASS_ID = "d0000000-0000-0000-7000-0000000000e1";
const NEW_CLASS_DOW = sql(`SELECT day_of_week::text FROM classes WHERE id='${NEW_CLASS_ID}'`);
const TODAY = sql("SELECT app_today()");
const LAST_SAT = sql(
  "SELECT (app_today() - ((EXTRACT(DOW FROM app_today())::int + 1) % 7))"
);
const D_PAST = sql(`SELECT '${LAST_SAT}'::date - 21`);
const D_REOPEN = sql(`SELECT '${LAST_SAT}'::date - 70`);
const D_CLOSED = sql(`SELECT '${LAST_SAT}'::date - 140`);
const CALENDAR_FLOOR = sql("SELECT session_window_start()");
const BUSINESS_FLOOR = sql(
  `SELECT markable_floor((SELECT tenant_id FROM classes WHERE id='${CLASS_ID}'))`
);
const D_WRONGDAY = sql(
  `SELECT CASE WHEN EXTRACT(DOW FROM '${TODAY}'::date - 2) = 6 THEN '${TODAY}'::date - 3 ELSE '${TODAY}'::date - 2 END`
);
const D_EXTRA = sql(
  `SELECT CASE WHEN EXTRACT(DOW FROM '${TODAY}'::date + 3) = 6 THEN '${TODAY}'::date + 4 ELSE '${TODAY}'::date + 3 END`
);

console.log({ CLASS_ID, TODAY, LAST_SAT, D_PAST, D_REOPEN, D_CLOSED, D_WRONGDAY,
              D_EXTRA, CALENDAR_FLOOR, BUSINESS_FLOOR });

if (!(BUSINESS_FLOOR < CALENDAR_FLOOR)) {
  console.error(
    `FIXTURE NOT LOADED: business floor ${BUSINESS_FLOOR} is not earlier than the ` +
    `calendar floor ${CALENDAR_FLOOR}. fixtures-attendance-guard.sql seals a billing ` +
    `month to create that gap — load it before running this driver.`
  );
  process.exit(1);
}
if (!(D_REOPEN >= BUSINESS_FLOOR && D_REOPEN < CALENDAR_FLOOR)) {
  console.error(
    `DATE ROT: D_REOPEN ${D_REOPEN} is not between the business floor ` +
    `${BUSINESS_FLOOR} and the calendar floor ${CALENDAR_FLOOR}. The 70-day offset ` +
    `was chosen to hold on every day of the year; if this fires, re-derive it ` +
    `rather than nudging the constant (§7.73).`
  );
  process.exit(1);
}

const mobile = {
  viewport: { width: 420, height: 900 },
  isMobile: true,
  hasTouch: true,
  timezoneId: "Asia/Singapore",
};
const { browser } = await launch();

try {
  const actx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const apage = await actx.newPage();
  await loginAdmin(apage, "coach@swimsync.test", "password123");
  await apage.goto(`${ADMIN}/classes`, { waitUntil: "networkidle" });
  await apage.waitForTimeout(1500);

  const extraRow = await rowIn(apage.locator("table"), "Saturday Beginners");
  await tap(await rowAction(extraRow, "Extra lesson"), "Extra lesson button (Saturday Beginners row)");
  await apage.waitForTimeout(800);

  const modalTitle = await dumpText(apage, 200);
  check("the extra-lesson dialog is for the class under test, not another one",
    /Extra lesson — Saturday Beginners/.test(modalTitle),
    modalTitle.match(/Extra lesson[^\n]*/)?.[0] ?? "(no title)");

  await apage.locator('input[type="date"]').fill(D_EXTRA);
  await apage
    .locator('input[placeholder*="Makeup"]')
    .fill("Makeup for the public holiday");
  await tap(apage.getByRole("button", { name: "Schedule lesson", exact: true }), "Schedule lesson");
  await untilText(apage, "Scheduled for");

  let at = await dumpText(apage, 400);
  await apage.screenshot({ path: `${SHOT}/ag-admin-extra.png`, fullPage: true });
  check("admin can schedule an extra lesson off the class's weekday",
    /Scheduled for/.test(at), at.match(/Scheduled for[^\n.]*/)?.[0] ?? "(no confirmation)");

  const storedReason = sql(
    `SELECT COALESCE(off_schedule_reason,'(null)') FROM lesson_sessions WHERE class_id='${CLASS_ID}' AND session_date='${D_EXTRA}'`
  );
  check("the reason is recorded on the session",
    storedReason === "Makeup for the public holiday", storedReason);

  if (!(await apage.locator('input[type="date"]').count())) {
    await tap(await rowAction(extraRow, "Extra lesson"), "Extra lesson button (re-open)");
    await apage.waitForTimeout(800);
  }
  await apage.locator('input[type="date"]').fill(D_EXTRA);
  await apage
    .locator('input[placeholder*="Makeup"]')
    .fill("Makeup for the public holiday");
  await tap(apage.getByRole("button", { name: "Schedule lesson", exact: true }), "Schedule lesson (again)");
  await settles(apage, () => {
    const d = document.querySelector('input[type="date"]');
    const closed = !!document.querySelector("tbody tr") && (!d || d.value === "");
    return closed || !!document.querySelector(".bg-status-danger-bg");
  });
  const extraCount = sql(
    `SELECT count(*) FROM lesson_sessions WHERE class_id='${CLASS_ID}' AND session_date='${D_EXTRA}'`
  );
  check("scheduling it twice leaves exactly ONE session", extraCount === "1", `count=${extraCount}`);

  const cctx = await browser.newContext(mobile);
  const page = await cctx.newPage();
  page.on("dialog", (d) => d.accept().catch(() => {}));
  await loginExpo(page, "coach@swimsync.test", "password123");

  await gotoAuthed(page, `${EXPO}/(coach)/classes/${CLASS_ID}/attendance?date=${D_PAST}`);
  await untilText(page, "Ana Guard");
  let t = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/ag-coach-past.png`, fullPage: true });

  check("a past in-window lesson still opens for marking",
    /Ana Guard/.test(t), t.includes("Ana Guard") ? "Ana present" : "(Ana missing)");
  check("a child who joined LATER is not on that lesson's roster",
    !/Late Joiner/.test(t),
    /Late Joiner/.test(t) ? "Late Joiner wrongly shown" : "correctly absent");

  await gotoAuthed(page, `${EXPO}/(coach)/classes/${CLASS_ID}/attendance?date=${D_REOPEN}`);
  await untilText(page, ["Save Attendance", "That lesson is closed"]);
  t = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/ag-coach-reopened.png`, fullPage: true });
  check("a lesson below the CALENDAR floor opens when its month was never sealed",
    !/That lesson is closed/.test(t),
    /That lesson is closed/.test(t) ? "wrongly closed" : "open");
  check("…and it offers a real, markable roster rather than an empty screen",
    /Ana Guard/.test(t) && /Save Attendance/.test(t),
    `roster=${/Ana Guard/.test(t)} save=${/Save Attendance/.test(t)}`);

  await gotoAuthed(page, `${EXPO}/(coach)/classes/${CLASS_ID}/attendance?date=${D_CLOSED}`);
  await untilText(page, "That lesson is closed");
  t = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/ag-coach-closed.png`, fullPage: true });
  check("an out-of-window date is refused with an explanation",
    /That lesson is closed/.test(t), t.match(/That lesson is closed/)?.[0] ?? "(no message)");
  check("…and no markable roster is offered",
    !/Save Attendance/.test(t) && !/Set all/.test(t));

  await gotoAuthed(page, `${EXPO}/(coach)/classes/${CLASS_ID}/attendance?date=${D_WRONGDAY}`);
  await settles(page, () => /That isn.t a lesson day/.test(document.body.innerText));
  t = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/ag-coach-wrongday.png`, fullPage: true });
  check("a non-lesson day is refused — the phantom lesson a URL could bill",
    /That isn't a lesson day/.test(t) || /That isn’t a lesson day/.test(t),
    t.match(/That isn.t a lesson day/)?.[0] ?? "(no message)");
  check("…and it points at the remedy rather than dead-ending",
    /extra lesson/.test(t));

  await gotoAuthed(page, `${EXPO}/(coach)/classes/${CLASS_ID}/roster`);
  await untilText(page, "Makeup for the public holiday");
  t = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/ag-coach-roster.png`, fullPage: true });
  check("the coach is told an extra lesson is coming",
    /Extra lesson.? coming up/.test(t), t.match(/Extra lesson.{0,20}/)?.[0] ?? "(absent)");
  check("…with the admin's reason, so it is not a mystery",
    /Makeup for the public holiday/.test(t));

  const markedStatus = () => sql(
    `SELECT COALESCE(a.status::text,'(none)') FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id WHERE ls.class_id='${CLASS_ID}' AND ls.session_date='${D_PAST}'`
  );
  await gotoAuthed(page, `${EXPO}/(coach)/classes/${CLASS_ID}/attendance?date=${D_PAST}`);
  await untilText(page, "Save Attendance");
  await pressByText(page, "Present");
  await page.waitForTimeout(700);
  await pressByText(page, "Save Attendance");
  await pollUntil(() => markedStatus() === "present");
  await settles(page, () => location.pathname === "/schedule");

  let saved = markedStatus();
  check("a first save on an in-window lesson persists", saved === "present", saved);

  await gotoAuthed(page, `${EXPO}/(coach)/classes/${CLASS_ID}/attendance?date=${D_PAST}`);
  await untilText(page, "Save Attendance");
  await pressByText(page, "Absent");
  await page.waitForTimeout(700);
  await pressByText(page, "Save Attendance");
  await pollUntil(() => markedStatus() === "absent");
  await settles(page, () => location.pathname === "/schedule");

  saved = markedStatus();
  check("a correction to that lesson saves — the upsert is not refused as an insert",
    saved === "absent", saved);

  await gotoAuthed(page, `${EXPO}/(coach)/classes/${CLASS_ID}/attendance?date=${D_EXTRA}`);
  await settles(page, () => /hasn.t happened yet/.test(document.body.innerText));
  t = await dumpText(page);
  check("a future extra lesson cannot be marked ahead of time",
    /hasn't happened yet/.test(t) || /hasn’t happened yet/.test(t),
    t.match(/That lesson.{0,25}/)?.[0] ?? "(no message)");


  check("the not-yet-started class does not collide with the Saturday class",
    NEW_CLASS_DOW.length > 0 && NEW_CLASS_DOW !== "saturday",
    `day_of_week=${NEW_CLASS_DOW || "(class not found — is the fixture loaded?)"}`);

  await gotoAuthed(page, `${EXPO}/(coach)/classes/${NEW_CLASS_ID}/roster`);
  await untilText(page, "No lessons to mark yet");
  t = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/ag-coach-notyet.png`, fullPage: true });
  check("coach roster offers a placeholder, not a button, before the first lesson",
    /No lessons to mark yet/.test(t) && /first lesson hasn't taken place yet/.test(t),
    t.match(/No lessons to mark yet/)?.[0] ?? "(no placeholder)");

  const pctx = await browser.newContext(mobile);
  const ppage = await pctx.newPage();
  ppage.on("dialog", (d) => d.accept().catch(() => {}));
  await loginExpo(ppage, "parent-guard@swimsync.test", "password123");
  await tap(ppage.locator('a[href="/attendance"]'), "Attendance tab");
  await untilText(ppage, ["No lessons marked yet", "No lessons have taken place yet"], { visible: true });

  const panels = [];
  for (const [chip, expected, sibling] of [
    ["Waiting",   "No lessons marked yet",           "No lessons have taken place yet"],
    ["Newjoiner", "No lessons have taken place yet", "No lessons marked yet"],
  ]) {
    await tap(ppage.getByText(chip, { exact: true }), `${chip} chip`);
    await untilText(ppage, expected, { visible: true });
    const pt = await dumpText(ppage);
    panels.push(pt);
    await ppage.screenshot({ path: `${SHOT}/ag-parent-${chip.toLowerCase()}.png`, fullPage: true });
    check(`parent: ${chip} reads "${expected}" and NOT its sibling state`,
      pt.includes(expected) && !pt.includes(sibling),
      pt.includes(expected)
        ? (pt.includes(sibling) ? "BOTH sentences on screen — wrong child selected?" : "ok")
        : "expected sentence absent");
  }
  check("selecting the second child actually changed the panel",
    panels.length === 2 && panels[0] !== panels[1],
    panels[0] === panels[1] ? "identical panels — the chip tap did nothing" : "ok");
} catch (err) {
  console.error("\nDRIVER ABORTED:", err?.message ?? err);
  results.push(false);
} finally {
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  console.log(`screenshots: ${SHOT}`);
  await browser.close();
  process.exit(passed === results.length ? 0 : 1);
}
