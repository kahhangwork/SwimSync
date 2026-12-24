// clock: pinnable

import { execFileSync } from "node:child_process";
import { launch, loginExpo, sgDayLabel, installDerivedClock, ADMIN, EXPO, onTop, tap, waitForAny, openWeek, weekLoaded, dayButton, pollUntil, todayText, openCard, saveOffered, saveLabel, openWeekDay, childRow, unmarkedOnMarking } from "./lib.mjs";

const API_URL = "http://127.0.0.1:54321";
for (const u of [ADMIN, EXPO]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) {
    console.error(`refusing to run against a non-local URL: ${u}`);
    process.exit(2);
  }
}

const EXPECTED_CHECKS = 28;

const DB = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" })
  .split("\n").find((n) => n === "supabase_db_SwimSync");
if (!DB) throw new Error("no running supabase_db_SwimSync container — `supabase start` first");
const sql = (q) =>
  execFileSync("docker", ["exec", "-i", DB, "psql", "-U", "postgres", "-d", "postgres",
    "-v", "ON_ERROR_STOP=1", "-Atc", q], { encoding: "utf8" }).trim();
const TENANT = "d8000000-0000-0000-0000-000000000001";
const COVERED = "d8000000-0000-0000-0000-0000000000c1";
const SHADOWED = "d8000000-0000-0000-0000-0000000000c2";
const DONE_SESSION = "d8000000-0000-0000-0000-0000000000e2";
const T_COV = "CoachSched Covered";
const T_SH = "CoachSched Shadowed";
const NORTH = "CoachSched North";
const SOUTH = "CoachSched South";

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const todaySg = sql(`SELECT today_sg()`);
const doneDate = sql(`SELECT session_date FROM lesson_sessions WHERE id = '${DONE_SESSION}'`);
const doneHeading = sgDayLabel(doneDate);

const activeQ = `SELECT string_agg(title || ':' || is_active || ':' || (deactivated_at IS NULL), ',' ORDER BY title)
                   FROM classes WHERE tenant_id = '${TENANT}'`;
const ACTIVE_BOTH = `${T_COV}:true:true,${T_SH}:true:true`;
const stateQ = `SELECT (SELECT count(*) FROM lesson_sessions WHERE class_id::text LIKE 'd8000000-%') || '/' ||
                       (SELECT count(*) FROM session_coaches sc JOIN lesson_sessions s ON s.id = sc.lesson_session_id
                         WHERE s.class_id = '${COVERED}' AND s.session_date = today_sg()) || '/' ||
                       (SELECT count(*) FROM class_shadow_coaches WHERE class_id = '${SHADOWED}' AND effective_to IS NULL) || '/' ||
                       (SELECT coalesce(string_agg(status::text, ','), '') FROM attendance
                         WHERE lesson_session_id IN (SELECT id FROM lesson_sessions WHERE class_id::text LIKE 'd8000000-%'))`;
const STATE0 = "2/1/1/present";

const oneLine = (s) => s.replace(/\n+/g, " | ");
const lessonsToday = (t) => t.match(/day \d+ \w+\n(\d+) lessons?(, \d+ child|\n)/)?.[1] ?? (/No lessons today/.test(t) ? "0" : "(none)");
const card = (page, cls, iso) => onTop(page.getByTestId(`lesson-card-${cls}-${iso}`));
const row = (page, cls, iso) => onTop(page.getByTestId(`lesson-row-${cls}-${iso}`));
const listed = async (page, cls, iso) => (await card(page, cls, iso).count()) + (await row(page, cls, iso).count());
const textOf = async (l) => ((await l.count()) === 1 ? l.innerText() : "(not listed)");
const buttonsIn = async (scope) => (await scope.getByRole("button", { name: /: (Present|Absent)$/ }).count()) > 0;

async function openSheet(page, cls, iso) {
  await tap(row(page, cls, iso), "open the lesson");
  await waitForAny(page.getByRole("dialog"));
  return page.getByRole("dialog");
}
const closeSheet = (page) => tap(page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }), "Close");

async function lessonsInWeek(page) {
  await openWeek(page);
  await weekLoaded(page);
  return Number((await dayButton(page, todaySg).getAttribute("aria-label"))?.match(/, (\d+) lesson/)?.[1] ?? NaN);
}
async function backToToday(page, want) {
  await tap(onTop(page.locator('a[href="/schedule"]')), "Today tab");
  await pollUntil(async () => lessonsToday(await todayText(page)) === want, 20000);
  return todayText(page);
}

const dialogs = [];
const apiOrigins = new Set();
const opened = [];
async function openCoach(email) {
  const { browser, ctx, page } = await launch({ mobile: true });
  opened.push({ browser, page });
  page.setDefaultTimeout(15000);
  await installDerivedClock(ctx, new Date(`${todaySg}T12:00:00+08:00`));
  page.removeAllListeners("dialog");
  page.on("dialog", (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (/^\/(auth|rest|functions)\/v1\//.test(u.pathname)) apiOrigins.add(u.origin);
  });
  await loginExpo(page, email);
  const foreign = [...apiOrigins].filter((o) => o !== API_URL);
  if (apiOrigins.size === 0 || foreign.length) {
    console.error(`refusing: the app's API origin is not ${API_URL} (${[...apiOrigins].join(", ") || "none seen"})`);
    await browser.close();
    process.exit(2);
  }
  return page;
}

let clampTouched = false;
try {
  const a0 = sql(activeQ);
  const s0 = sql(stateQ);
  check("PRECONDITION: both classes active, 2 sessions, 1 substitute today, 1 open shadow, the DONE child present",
    a0 === ACTIVE_BOTH && s0 === STATE0, `${a0} | ${s0}`);
  check("PRECONDITION: both classes run on today's weekday, the DONE lesson is 7 days ago",
    sql(`SELECT count(*) FROM classes WHERE tenant_id = '${TENANT}'
          AND day_of_week = lower(trim(to_char(today_sg(), 'FMDay')))::day_of_week`) === "2" // date-label-ok: enum, not a label
      && sql(`SELECT (today_sg() - 7)::text`) === doneDate,
    `today=${todaySg} done=${doneDate} heading="${doneHeading}"`);

  let page = await openCoach("coach-sched-sub@swimsync.test");
  let t = await todayText(page);
  const covering = await openCard(page, COVERED, todaySg);
  let c = await covering.innerText();
  check("sub: Today holds only the lesson they cover (1 lesson, no Shadowed lesson)",
    lessonsToday(t) === "1" && (await listed(page, SHADOWED, todaySg)) === 0, `${lessonsToday(t)} | ${oneLine(c)}`);
  check("⚠ sub: the lesson says who they are covering for",
    /Covering for Coach CoachSched Owner/.test(c) && !/Another coach takes|Shadowing/.test(c), oneLine(c));
  check("sub: …and can be marked here (a cover may mark)",
    (await buttonsIn(covering)) && (await saveOffered(covering)), await saveLabel(covering));
  check("sub: it says where to go", c.includes(NORTH) && !c.includes(SOUTH), oneLine(c));
  await opened.pop().browser.close();

  page = await openCoach("coach-sched-shadow@swimsync.test");
  t = await todayText(page);
  c = await textOf(row(page, SHADOWED, todaySg));
  check("shadow: Today holds only the class they shadow (1 lesson, no Covered lesson)",
    lessonsToday(t) === "1" && (await row(page, SHADOWED, todaySg).count()) === 1 && (await listed(page, COVERED, todaySg)) === 0, `${lessonsToday(t)} | ${oneLine(c)}`);
  check("⚠ shadow: the Shadowed lesson says 'Shadowing'",
    /Shadowing this lesson/.test(c) && /\nShadowing$/.test(c.trim()), oneLine(c));
  let sheet = await openSheet(page, SHADOWED, todaySg);
  let st = await sheet.innerText();
  check("shadow: …and offers no way to mark it, on Today or opened (the DB refuses a shadow's write)",
    /You're shadowing this lesson/.test(st) && !/Mark attendance|Edit attendance/.test(st) && !(await buttonsIn(page)) && !(await saveOffered(page)), oneLine(st).slice(0, 160));
  await opened.pop().browser.close();

  page = await openCoach("coach-sched-owner@swimsync.test");
  t = await todayText(page);
  c = await textOf(row(page, COVERED, todaySg));
  const own = await openCard(page, SHADOWED, todaySg);
  const plain = await own.innerText();
  check("owner: Today holds both classes (2 lessons)", lessonsToday(t) === "2" && (await row(page, COVERED, todaySg).count()) === 1, lessonsToday(t));
  check("⚠ owner: the lesson a substitute covers says another coach takes it",
    /Another coach takes this one/.test(c) && /\nCovered$/.test(c.trim()) && !/Covering|Shadowing/.test(c), oneLine(c));
  check("owner: …and sits under 'Nothing to mark', outside the count left to mark",
    t.indexOf("\nNothing to mark\n") >= 0 && t.indexOf("\nNothing to mark\n") < t.indexOf(T_COV) && /(^|\W)1 left to mark/.test(t), t.match(/\d+ left to mark/)?.[0] ?? "(no count)");
  check("owner: their ordinary lesson has no such line and can be marked",
    !/Another coach takes|Covering|Shadowing/.test(plain) && (await buttonsIn(own)) && (await saveOffered(own)), oneLine(plain));
  check("owner: their ordinary lesson says where it is", plain.includes(SOUTH) && !plain.includes(NORTH), oneLine(plain));
  sheet = await openSheet(page, COVERED, todaySg);
  st = await sheet.innerText();
  check("owner: opening the covered lesson shows its child and its location",
    st.includes("CoachSched Coverkid") && st.includes(NORTH) && !st.includes(SOUTH), oneLine(st).slice(0, 160));
  check("⚠ owner: …and says they don't need to mark it, with nothing to mark it with",
    /You don't need to mark it\./.test(st) && !/Mark attendance|Edit attendance/.test(st), oneLine(st).slice(0, 160));
  await closeSheet(page);

  try {
    clampTouched = true;
    sql(`UPDATE classes SET is_active = false, deactivated_at = app_now() WHERE id = '${COVERED}'`);
    check("DB: the North class is retired (is_active false, deactivated_at set)",
      sql(activeQ) === `${T_COV}:false:false,${T_SH}:true:true`, sql(activeQ));
    let inWeek = await lessonsInWeek(page);
    check("a retired class leaves Week when the coach comes back to it",
      inWeek === 1 && (await row(page, SHADOWED, todaySg).count()) === 1 && (await row(page, COVERED, todaySg).count()) === 0, `${inWeek} lesson(s) today`);
    t = await backToToday(page, "1");
    check("…and leaves Today, which still shows the other class",
      lessonsToday(t) === "1" && (await listed(page, SHADOWED, todaySg)) === 1 && (await listed(page, COVERED, todaySg)) === 0, lessonsToday(t));
  } finally {
    if (clampTouched) {
      sql(`UPDATE classes SET is_active = true, deactivated_at = NULL WHERE id = '${COVERED}'`);
    }
  }
  check("DB: the North class is restored (both classes active, no deactivated_at)",
    sql(activeQ) === ACTIVE_BOTH, sql(activeQ));
  clampTouched = false;
  const again = await lessonsInWeek(page);
  check("after the restore Week lists both lessons again",
    again === 2 && (await row(page, COVERED, todaySg).count()) === 1, `${again} lesson(s) today`);
  t = await backToToday(page, "2");
  check("…and so does Today", lessonsToday(t) === "2" && (await listed(page, COVERED, todaySg)) === 1, lessonsToday(t));

  t = await openWeekDay(page, doneDate, todaySg);
  c = await textOf(row(page, SHADOWED, doneDate));
  check("last week: the lesson's own day lists it, and nothing there reads Not marked",
    /(^|\n)Last week\n/.test(t) && c.includes(T_SH) && !/Not marked/.test(t), `${doneHeading}: ${oneLine(c)}`);
  sheet = await openSheet(page, SHADOWED, doneDate);
  st = await sheet.innerText();
  check("the lesson reads Marked, and opened it shows its child as Present",
    /\nMarked$/.test(c.trim()) && /CoachSched Shadowkid[\s\S]*Present/.test(st), oneLine(st).slice(0, 160));
  await tap(sheet.getByRole("button", { name: "Edit attendance", exact: true }), "Edit attendance");
  const editing = page.getByRole("dialog").filter({ has: page.getByTestId(/^child-row-/) });
  await waitForAny(editing);
  st = await editing.innerText();
  check("⚠ Edit attendance opens EXACTLY that lesson: the Shadowed class, that day",
    st.includes(T_SH) && st.includes(doneHeading) && !st.includes(T_COV), oneLine(st).slice(0, 160));
  check("…with its child and the mark already saved",
    (await childRow(editing, "CoachSched Shadowkid").count()) === 1 && (await unmarkedOnMarking(editing)) === 0 && (await saveLabel(editing)) === "Save: 1 present",
    await saveLabel(editing));
  const s1 = sql(stateQ);
  check("DB: opening the lesson wrote nothing (sessions, roster, shadow, attendance unchanged)",
    s1 === STATE0, s1);
  check("no dialog fired anywhere in the run", dialogs.length === 0, dialogs.join(" / "));
} catch (err) {
  check("driver ran to completion", false, String(err).split("\n")[0]);
} finally {
  if (clampTouched) {
    try { sql(`UPDATE classes SET is_active = true, deactivated_at = NULL WHERE id = '${COVERED}'`); }
    catch (e) { console.log(`✗ could not restore ${COVERED}: ${String(e).split("\n")[0]}`); process.exitCode = 1; }
  }
  const shotDir = process.env.SHOT_DIR;
  for (const b of opened) {
    if (shotDir) await b.page.screenshot({ path: `${shotDir}/coach-schedule-roles-final.png`, fullPage: true }).catch(() => {});
    await b.browser.close().catch(() => {});
  }
  const passed = results.filter((r) => r.pass).length;
  if (results.length !== EXPECTED_CHECKS) {
    console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS} — a check was skipped or added`);
    process.exitCode = 1;
  }
  if (passed !== results.length) process.exitCode = 1;
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
}
