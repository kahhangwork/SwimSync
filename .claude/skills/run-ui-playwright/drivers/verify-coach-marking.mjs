// clock: pinnable

import { execFileSync } from "node:child_process";
import { launch, loginExpo, waitForAny, visibleText, installDerivedClock, unmarkedOnMarking, ADMIN, EXPO, saveMarks, saveOffered, SAVE_TEXT } from "./lib.mjs";

const API_URL = "http://127.0.0.1:54321";
for (const u of [ADMIN, EXPO]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) {
    console.error(`refusing to run against a non-local URL: ${u}`);
    process.exit(2);
  }
}

const EXPECTED_CHECKS = 31;

const DB = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" })
  .split("\n").find((n) => n === "supabase_db_SwimSync");
if (!DB) throw new Error("no running supabase_db_SwimSync container — `supabase start` first");
const sql = (q) =>
  execFileSync("docker", ["exec", "-i", DB, "psql", "-U", "postgres", "-d", "postgres",
    "-v", "ON_ERROR_STOP=1", "-Atc", q], { encoding: "utf8" }).trim();
async function dbUntil(q, ok, ms = 10000) {
  const end = Date.now() + ms; // clock-real: a poll deadline (elapsed time, not a date)
  let v = sql(q);
  while (!ok(v) && Date.now() < end) { // clock-real: a poll deadline (elapsed time, not a date)
    await new Promise((r) => setTimeout(r, 300));
    v = sql(q);
  }
  return v;
}
async function screenUntil(page, ok, ms = 20000) {
  const end = Date.now() + ms; // clock-real: a poll deadline (elapsed time, not a date)
  let t = await visibleText(page);
  while (!ok(t) && Date.now() < end) { // clock-real: a poll deadline (elapsed time, not a date)
    await page.waitForTimeout(300);
    t = await visibleText(page);
  }
  return t;
}

const TENANT = "d7000000-0000-0000-0000-000000000001";
const BILLED = "d7000000-0000-0000-0000-0000000000c1";
const FRESH = "d7000000-0000-0000-0000-0000000000c2";
const SHADOWED = "d7000000-0000-0000-0000-0000000000c3";
const BILLED_SESSION = "d7000000-0000-0000-0000-0000000000e1";
const BILLED_ITEM = "d7000000-0000-0000-0000-0000000001b1";
const BILLEDKID = "d7000000-0000-0000-0000-0000000000d1";
const FRESHKID = "d7000000-0000-0000-0000-0000000000d3";
const PARENT_PROFILE = "d7000000-0000-0000-0000-0000000000f1";

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const pressInCard = (page, childName, label) =>
  page.evaluate(([name, label]) => {
    const vis = (e) => !e.closest('[aria-hidden="true"],[inert]') && e.getClientRects().length > 0;
    const leaves = (root, txt) => [...root.querySelectorAll("*")]
      .filter((e) => e.children.length === 0 && e.textContent.trim() === txt && vis(e));
    const names = leaves(document, name);
    if (names.length !== 1) return `name matched ${names.length} times`;
    let card = names[0];
    for (let i = 0; i < 12 && card; i++, card = card.parentElement) {
      const btns = leaves(card, label);
      if (btns.length > 1 || leaves(card, name).length > 1) return "walked out of the card";
      if (btns.length === 1) {
        const opts = { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0 };
        const t = btns[0].parentElement;
        t.dispatchEvent(new PointerEvent("pointerdown", opts));
        t.dispatchEvent(new PointerEvent("pointerup", opts));
        t.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        return "ok";
      }
    }
    return `no ${label} in the card`;
  }, [childName, label]);

const D = sql(`SELECT session_date FROM lesson_sessions WHERE id='${BILLED_SESSION}'`);
const todaySg = sql(`SELECT today_sg()`);
const attendanceUrl = (cls, from) =>
  `${EXPO}/classes/${cls}/attendance?date=${D}${from ? `&from=${from}` : ""}`;

const billedQ = `SELECT coalesce(string_agg(s.full_name || ':' || a.status, ',' ORDER BY s.full_name), '')
                   FROM attendance a JOIN students s ON s.id = a.student_id
                  WHERE a.lesson_session_id = '${BILLED_SESSION}'`;
const notesQ = `SELECT count(*) FROM credit_notes WHERE invoice_item_id = '${BILLED_ITEM}'`;
const noteQ = `SELECT amount || '/' || original_status || '/' || corrected_status || '/' || status
                        || '/' || lesson_session_id
                 FROM credit_notes WHERE invoice_item_id = '${BILLED_ITEM}'`;
const balanceQ = `SELECT coalesce((SELECT b.credit_balance::text FROM parent_tenant_balances b
                                     JOIN parents p ON p.id = b.parent_id
                                    WHERE p.profile_id = '${PARENT_PROFILE}' AND b.tenant_id = '${TENANT}'), 'none')`;
const auditQ = (entity) => `SELECT count(*) FROM audit_log
                             WHERE entity_id = '${entity}' AND action = 'attendance_saved'`;
const freshSessionsQ = `SELECT coalesce(string_agg(id::text || '@' || session_date, ','), '')
                          FROM lesson_sessions WHERE class_id = '${FRESH}'`;
const shadowSessionsQ = `SELECT count(*) FROM lesson_sessions WHERE class_id = '${SHADOWED}'`;

const cnRequests = [];
const dialogs = [];
const apiOrigins = new Set();
async function openCoach(email) {
  const { browser, ctx, page } = await launch({ mobile: true });
  page.setDefaultTimeout(15000);
  await installDerivedClock(ctx, new Date(`${todaySg}T12:00:00+08:00`));
  page.removeAllListeners("dialog");
  page.on("dialog", (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (/^\/(auth|rest|functions)\/v1\//.test(u.pathname)) apiOrigins.add(u.origin);
    if (u.pathname.endsWith("/functions/v1/credit-note-emails") && r.method() === "POST") {
      cnRequests.push(r.postData() ?? "");
    }
  });
  await loginExpo(page, email);
  const foreign = [...apiOrigins].filter((o) => o !== API_URL);
  if (apiOrigins.size === 0 || foreign.length) {
    console.error(`refusing: the app's API origin is not ${API_URL} (${[...apiOrigins].join(", ") || "none seen"})`);
    await browser.close();
    process.exit(2);
  }
  return { browser, page };
}

async function openMarking(page, cls, from, childName) {
  await page.goto(attendanceUrl(cls, from), { waitUntil: "domcontentloaded" });
  return screenUntil(page, (t) => t.includes(childName) && (SAVE_TEXT.test(t) || /You're shadowing/.test(t)), 30000);
}

async function saveAndToast(page) {
  if (!(await saveMarks(page).then(() => true, () => false))) return false;
  return waitForAny(page.getByText("Attendance saved."), { timeout: 15000 }).then(() => true, () => false);
}

async function pathUntil(page, ok, ms = 10000) {
  const end = Date.now() + ms; // clock-real: a poll deadline (elapsed time, not a date)
  let p = new URL(page.url()).pathname;
  while (!ok(p) && Date.now() < end) { // clock-real: a poll deadline (elapsed time, not a date)
    await page.waitForTimeout(300);
    p = new URL(page.url()).pathname;
  }
  return p;
}

let coach = null;
let shadow = null;
try {
  const pre = [billedQ, notesQ, balanceQ, auditQ(BILLED_SESSION), freshSessionsQ, shadowSessionsQ,
    `SELECT count(*) FROM billing_periods WHERE tenant_id='${TENANT}'`].map(sql);
  check("PRECONDITION: Billed lesson both present, 0 notes, no balance, 0 audit, no Fresh/Shadowed session, month unsealed",
    pre.join(" | ") === "CoachMark Billedkid:present,CoachMark Otherkid:present | 0 | none | 0 |  | 0 | 0",
    pre.join(" | "));
  const dMonth = D.slice(0, 7);
  const thisMonth = todaySg.slice(0, 7);
  check("PRECONDITION: the billed lesson D is in LAST month and the invoice bills that month",
    /^\d{4}-\d{2}-\d{2}$/.test(D) && dMonth < thisMonth
      && sql(`SELECT billing_month FROM invoices i JOIN invoice_items ii ON ii.invoice_id = i.id
               WHERE ii.id = '${BILLED_ITEM}'`) === dMonth,
    `D=${D} today=${todaySg}`);

  coach = await openCoach("coach-marking-coach@swimsync.test");
  const page = coach.page;

  let t = await openMarking(page, BILLED, "roster", "CoachMark Billedkid");
  check("the main coach's screen is titled 'Mark Attendance' with a Save button",
    /(^|\n)Mark Attendance\n/.test(t) && !/Lesson Attendance/.test(t) && SAVE_TEXT.test(t)
      && /CoachMark Billed · /.test(t),
    t.slice(0, 120).replace(/\n/g, " | "));

  const n0 = cnRequests.length;
  const pressed = await pressInCard(page, "CoachMark Billedkid", "Absent");
  if (pressed !== "ok") throw new Error(`Absent for Billedkid: ${pressed}`);
  const toast1 = await saveAndToast(page);
  check("the correction saves ('Attendance saved.')", toast1);

  const notes1 = await dbUntil(notesQ, (v) => v === "1");
  check("⚠ exactly ONE credit note for the invoiced lesson (was 0)", notes1 === "1", `notes ${notes1}`);
  const note = sql(noteQ);
  check("…for S$30.00, present → absent, available, on the billed lesson",
    note === `30.00/present/absent/available/${BILLED_SESSION}`, note);
  const bal = sql(balanceQ);
  check("…and the parent's credit balance with this business is S$30.00 (was none)", bal === "30.00", bal);
  const billed1 = sql(billedQ);
  check("DB: Billedkid absent, Otherkid still present",
    billed1 === "CoachMark Billedkid:absent,CoachMark Otherkid:present", billed1);
  const req1 = cnRequests.slice(n0);
  check("⚠ exactly ONE credit-note-emails request after the correcting save", req1.length === 1,
    `${req1.length} request(s)`);
  let body = null;
  try { body = JSON.parse(req1[0] ?? "null"); } catch { body = null; }
  check("…naming the billed lesson ({ lesson_session_id })", body?.lesson_session_id === BILLED_SESSION,
    req1[0] ?? "no request");
  let path = await pathUntil(page, (p) => p.endsWith(`/classes/${BILLED}/roster`));
  check("the save leaves to the roster (from=roster)", path.endsWith(`/classes/${BILLED}/roster`), path);

  t = await openMarking(page, BILLED, "roster", "CoachMark Billedkid");
  check("the re-opened screen loads the lesson (Billedkid + Otherkid, Save offered)",
    /CoachMark Billedkid/.test(t) && /CoachMark Otherkid/.test(t) && SAVE_TEXT.test(t));
  const n1 = cnRequests.length;
  const toast2 = await saveAndToast(page);
  check("the no-change re-save saves ('Attendance saved.')", toast2);
  const audit2 = await dbUntil(auditQ(BILLED_SESSION), (v) => v === "2");
  check("two attendance_saved audit rows for the billed lesson now (one per save)", audit2 === "2", `rows ${audit2}`);
  path = await pathUntil(page, (p) => p.endsWith(`/classes/${BILLED}/roster`));
  const notes2 = sql(notesQ);
  check("no-change re-save: still exactly ONE credit note (+0)", notes2 === "1", `notes ${notes2}`);
  check("⚠ no-change re-save: ZERO credit-note-emails requests (the guard skips it)",
    cnRequests.length - n1 === 0, `${cnRequests.length - n1} request(s)`);
  check("…and the attendance is unchanged (Billedkid absent, Otherkid present)",
    sql(billedQ) === "CoachMark Billedkid:absent,CoachMark Otherkid:present", sql(billedQ));

  check("PRECONDITION: the Fresh class has no lesson_sessions row", sql(freshSessionsQ) === "", sql(freshSessionsQ));
  t = await openMarking(page, FRESH, null, "CoachMark Freshkid");
  check("the Fresh screen shows Freshkid unmarked (neither button pressed)",
    /CoachMark Freshkid/.test(t) && (await unmarkedOnMarking(page)) >= 1 && /CoachMark Fresh · /.test(t));
  const n2 = cnRequests.length;
  const pressedFresh = await pressInCard(page, "CoachMark Freshkid", "Present");
  if (pressedFresh !== "ok") throw new Error(`Present for Freshkid: ${pressedFresh}`);
  const toast3 = await saveAndToast(page);
  check("the first save saves ('Attendance saved.')", toast3);
  const fresh = await dbUntil(freshSessionsQ, (v) => v !== "");
  const [sid, sdate] = fresh.split("@");
  check("⚠ exactly ONE lesson_sessions row created, on D",
    fresh !== "" && !fresh.includes(",") && sdate === D, fresh || "none");
  const freshAtt = sql(`SELECT coalesce(string_agg(lesson_session_id::text || ':' || status, ','), '')
                          FROM attendance WHERE student_id = '${FRESHKID}'`);
  check("the attendance row attaches to it, status present", freshAtt === `${sid}:present`, freshAtt);
  const audit3 = await dbUntil(auditQ(sid), (v) => v === "1");
  check("exactly one attendance_saved audit row for the new session (by entity id)", audit3 === "1", `rows ${audit3}`);
  check("a first Present save sends NO credit-note-emails request", cnRequests.length - n2 === 0,
    `${cnRequests.length - n2} request(s)`);
  path = await pathUntil(page, (p) => p === "/schedule");
  check("the save leaves to Schedule (no from)", path === "/schedule", path);

  t = await openMarking(page, SHADOWED, "roster", "CoachMark Shadowkid");
  check("the main coach sees the Shadowed class as 'Mark Attendance' with Save",
    /(^|\n)Mark Attendance\n/.test(t) && !/Lesson Attendance/.test(t) && SAVE_TEXT.test(t)
      && /CoachMark Shadowed · /.test(t),
    t.slice(0, 120).replace(/\n/g, " | "));
  await coach.browser.close();
  coach = null;

  shadow = await openCoach("coach-marking-shadow@swimsync.test");
  t = await openMarking(shadow.page, SHADOWED, "roster", "CoachMark Shadowkid");
  check("⚠ the shadow's screen is titled 'Lesson Attendance' (not 'Mark Attendance')",
    /(^|\n)Lesson Attendance\n/.test(t) && !/Mark Attendance/.test(t) && /CoachMark Shadowed · /.test(t),
    t.slice(0, 120).replace(/\n/g, " | "));
  check("…with NO Save button", !SAVE_TEXT.test(t) && !(await saveOffered(shadow.page)));
  check("…and the shadowing notice", /You're shadowing this lesson/.test(t) && /The main coach records attendance/.test(t));
  check("the shadow's visit wrote no lesson_sessions row", sql(shadowSessionsQ) === "0", sql(shadowSessionsQ));
  check("no dialog fired anywhere in the run", dialogs.length === 0, dialogs.join(" / "));
} catch (err) {
  check("driver ran to completion", false, String(err).split("\n")[0]);
} finally {
  const shotDir = process.env.SHOT_DIR;
  for (const b of [coach, shadow]) {
    if (!b) continue;
    if (shotDir) await b.page.screenshot({ path: `${shotDir}/coach-marking-final.png`, fullPage: true }).catch(() => {});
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
