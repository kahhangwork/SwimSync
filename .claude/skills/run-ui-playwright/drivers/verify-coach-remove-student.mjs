// clock: pinnable

import { execFileSync } from "node:child_process";
import { launch, loginAdmin, loginExpo, gotoAuthed, pressByText, rowIn, visibleText, installDerivedClock, ADMIN, EXPO } from "./lib.mjs";

for (const u of [ADMIN, EXPO]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) {
    console.error(`refusing to run against a non-local URL: ${u}`);
    process.exit(2);
  }
}

const EXPECTED_CHECKS = 23;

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
async function screenUntil(page, ok, ms = 10000) {
  const end = Date.now() + ms; // clock-real: a poll deadline (elapsed time, not a date)
  let t = await visibleText(page);
  while (!ok(t) && Date.now() < end) { // clock-real: a poll deadline (elapsed time, not a date)
    await page.waitForTimeout(300);
    t = await visibleText(page);
  }
  return t;
}

const OWNER = "b4000000-0000-0000-0000-0000000000a2";
const LEAVER = "b4000000-0000-0000-0000-0000000000d1";
const STAYER = "b4000000-0000-0000-0000-0000000000d2";
const MONDAY = "b4000000-0000-0000-0000-0000000000c1";
const WEDNESDAY = "b4000000-0000-0000-0000-0000000000c2";

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const todaySg = sql(`SELECT app_today()`);
let admin = null;
const { browser, ctx, page } = await launch({ mobile: true });
page.setDefaultTimeout(15000);
await installDerivedClock(ctx, new Date(`${todaySg}T12:00:00+08:00`));

const enrolQ = (sid, cid) =>
  `SELECT coalesce(string_agg(is_active::text || '/' || (unenrolled_at IS NOT NULL)::text, ','), '')
     FROM student_class_enrolments WHERE student_id='${sid}' AND class_id='${cid}'`;
const childQ = `SELECT is_active::text || '/' || assignment_status FROM students WHERE id='${LEAVER}'`;
const auditQ = `SELECT count(*) FROM audit_log WHERE entity_id='${LEAVER}'
                  AND action='student_removed_from_class' AND actor_id='${OWNER}'
                  AND old_value->>'removed_from_class_id' = '${MONDAY}'`;

try {
  const pre = [enrolQ(LEAVER, MONDAY), enrolQ(LEAVER, WEDNESDAY), enrolQ(STAYER, MONDAY), childQ, auditQ].map(sql);
  check("PRECONDITION: Leaver open in Monday AND Wednesday, Stayer open in Monday, Leaver active+assigned, no removal audit",
    pre.join(" | ") === "true/false | true/false | true/false | true/assigned | 0", pre.join(" | "));

  await loginExpo(page, "coach-remove-coach@swimsync.test");
  await screenUntil(page, (t) => /\bToday\b/.test(t));
  await gotoAuthed(page, `${EXPO}/(coach)/classes/${MONDAY}/roster`);
  let t = await screenUntil(page, (s) => /Students \(\d+\)/.test(s));
  check("the Monday roster opens with both children (Students (2))",
    /Students \(2\)/.test(t) && /CoachRm Leaver/.test(t) && /CoachRm Stayer/.test(t) && /Monday · 9:00/.test(t),
    t.slice(0, 200).replace(/\n/g, " "));

  check("collapsed: 'What CoachRm Level covers' is offered, no skills shown",
    /What CoachRm Level covers/.test(t) && !/CoachRm Blow bubbles/.test(t));
  await pressByText(page, "What CoachRm Level covers");
  t = await screenUntil(page, (s) => /CoachRm Blow bubbles/.test(s));
  check("expanded: the label now reads 'Hide CoachRm Level'",
    /Hide CoachRm Level/.test(t) && !/What CoachRm Level covers/.test(t), t.match(/(What|Hide) CoachRm Level.{0,10}/)?.[0]);
  check("expanded: the level note is shown", /CoachRm water confidence/.test(t));
  check("expanded: skills in sort_order (1 Blow bubbles, 2 Float) though stored the other way",
    /1\s*CoachRm Blow bubbles\s*2\s*CoachRm Float/.test(t), t.match(/\d\s*CoachRm (Blow|Float)[\s\S]{0,40}/)?.[0]);
  await pressByText(page, "Hide CoachRm Level");
  t = await screenUntil(page, (s) => !/CoachRm Blow bubbles/.test(s));
  check("Hide collapses it again", /What CoachRm Level covers/.test(t) && !/CoachRm Blow bubbles|CoachRm Float/.test(t));

  check("the coach can open a child's skills but has no Remove, on either child",
    (t.match(/^Skills$/gm) ?? []).length === 2 && !/Remov/i.test(t), (t.match(/^.*Remov.*$/gim) ?? []).join(" · "));

  admin = await launch();
  const ap = admin.page;
  ap.setDefaultTimeout(15000);
  await loginAdmin(ap, "coach-remove-owner@swimsync.test");
  await ap.goto(`${ADMIN}/classes`, { waitUntil: "networkidle" });
  const table = ap.locator("table").filter({ has: ap.getByRole("columnheader", { name: "Class Name" }) });
  await (await rowIn(table, "CoachRm Monday")).getByRole("button", { name: "See students" }).click();
  const drawer = ap.getByRole("dialog").filter({ hasText: /Enrolled \(/ });
  await drawer.waitFor({ state: "visible" });
  const box = ap.locator("div.fixed.inset-0.z-50", {
    has: ap.getByRole("heading", { name: "Remove CoachRm Leaver from CoachRm Monday?" }),
  });
  const askToRemove = async () => {
    await drawer.getByRole("button", { name: "More actions for CoachRm Leaver" }).click();
    await ap.locator("[data-row-menu]").getByRole("button", { name: "Remove CoachRm Leaver from this class" }).click();
    await box.waitFor({ state: "visible" });
  };

  await askToRemove();
  check("admin: the confirm names the child and THIS class", await box.isVisible());
  check("admin: …and says the child's other class is untouched",
    /Their other classes are untouched/.test(await box.innerText()));
  await box.getByRole("button", { name: "Cancel", exact: true }).click();
  await box.waitFor({ state: "hidden" });
  await ap.waitForTimeout(1500);
  const afterCancel = [enrolQ(LEAVER, MONDAY), enrolQ(LEAVER, WEDNESDAY), childQ].map(sql);
  check("Cancel: the database is unchanged (both enrolments open, child active+assigned)",
    afterCancel.join(" | ") === "true/false | true/false | true/assigned", afterCancel.join(" | "));
  let d = await drawer.innerText();
  check("Cancel: the class still lists 2 children", /Enrolled \(2\)/i.test(d) && /CoachRm Leaver/.test(d));

  await askToRemove();
  check("the second press asks again (a fresh confirm)", await box.isVisible());
  await box.getByRole("button", { name: "Remove", exact: true }).click();
  const closed = await box.waitFor({ state: "hidden", timeout: 10000 }).then(() => true, () => false);
  check("the admin's Remove goes through (the question closes, no error)", closed,
    closed ? "" : (await box.innerText()).slice(0, 200));

  const monday = await dbUntil(enrolQ(LEAVER, MONDAY), (v) => v === "false/true");
  check("⚠ THIS class's enrolment is closed (is_active false, unenrolled_at set)", monday === "false/true", monday);
  check("⚠ the OTHER class's enrolment (Wednesday) is still open", sql(enrolQ(LEAVER, WEDNESDAY)) === "true/false",
    sql(enrolQ(LEAVER, WEDNESDAY)));
  const child = sql(childQ);
  check("⚠ the child is still ACTIVE (students.is_active true)", child.startsWith("true/"), child);
  check("…and still 'assigned' (they are in one class yet)", child.endsWith("/assigned"), child);
  check("the classmate's Monday enrolment is untouched", sql(enrolQ(STAYER, MONDAY)) === "true/false",
    sql(enrolQ(STAYER, MONDAY)));
  const audit = await dbUntil(auditQ, (v) => v === "1");
  check("one audit row, by this admin, naming THIS class as the one removed from", audit === "1", `rows ${audit}`);

  await ap.waitForFunction(() => /Enrolled \(1\)/i.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {});
  d = await drawer.innerText();
  check("the admin's list re-reads: 1 child, Stayer only",
    /Enrolled \(1\)/i.test(d) && !/CoachRm Leaver/.test(d) && /CoachRm Stayer/.test(d));
  await gotoAuthed(page, `${EXPO}/(coach)/classes/${MONDAY}/roster`);
  t = await screenUntil(page, (s) => /Students \(1\)/.test(s));
  check("the coach's roster re-reads: Students (1)", /Students \(1\)/.test(t), t.match(/Students \(\d+\)/)?.[0]);
  check("…and CoachRm Leaver is no longer listed (CoachRm Stayer still is)",
    !/CoachRm Leaver/.test(t) && /CoachRm Stayer/.test(t));
} catch (err) {
  check("driver ran to completion", false, String(err).split("\n")[0]);
} finally {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/coach-remove-student-final.png`, fullPage: true }).catch(() => {});
  await browser.close();
  await admin?.browser.close();
  const passed = results.filter((r) => r.pass).length;
  if (results.length !== EXPECTED_CHECKS) {
    console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS} — a check was skipped or added`);
    process.exitCode = 1;
  }
  if (passed !== results.length) process.exitCode = 1;
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
}
process.exit();
