// clock: pinnable

import { execFileSync } from "node:child_process";
import { launch, loginAdmin, ADMIN, EXPO } from "./lib.mjs";

for (const u of [ADMIN, EXPO]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) {
    console.error(`refusing to run against a non-local URL: ${u}`);
    process.exit(2);
  }
}

const EXPECTED_CHECKS = 29;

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

const HOST = "b3000000-0000-0000-0000-0000000000c1";
const EARLY = "b3000000-0000-0000-0000-0000000000c2";
const LATE = "b3000000-0000-0000-0000-0000000000c3";
const FULL = "b3000000-0000-0000-0000-0000000000c4";
const TRIALKID = "b3000000-0000-0000-0000-0000000000d1";
const PASTTRIAL = "b3000000-0000-0000-0000-0000000000d2";
const TWOHOME = "b3000000-0000-0000-0000-0000000000d3";
const AMY = "b3000000-0000-0000-0000-0000000000d4";
const BEN = "b3000000-0000-0000-0000-0000000000d5";
const NO_SUCH_CLASS = "b3000000-0000-0000-0000-0000000000ff";
const FORCED = "forced by driver";

const [TODAY, NEXT, LAST] = sql(
  `SELECT t||'|'||(t+7)||'|'||(t-7) FROM (SELECT app_today() AS t) s`
).split("|");
console.log(`today ${TODAY}, next week ${NEXT}, last week ${LAST}`);

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const modal = (page, title) =>
  page.locator("div.fixed.inset-0.z-50").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const row = (page, sid) => page.locator(`[data-testid="roster-row"][data-student="${sid}"]`);
const pressed = async (page, sid, status) =>
  (await row(page, sid).locator(`[data-status="${status}"]`).getAttribute("aria-pressed", { timeout: 5000 })
    .catch(() => null)) === "true";
const count = (page) => page.getByTestId("lesson-count").innerText({ timeout: 5000 }).catch(() => "(no count)");
async function openLesson(page, classId, date) {
  await page.goto(`${ADMIN}/lessons/${classId}/${date}`, { waitUntil: "networkidle" });
  await page.getByTestId("save-attendance").waitFor({ timeout: 15000 });
}

const { browser, page } = await launch({ headless: true });
page.setDefaultTimeout(15000);
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
if (process.env.SHOT_DIR) console.log("shots:", process.env.SHOT_DIR);

try {
  const guestsNextQ = `SELECT (SELECT count(*) FROM trial_bookings WHERE class_id='${HOST}' AND session_date='${NEXT}')
                      ||'/'||(SELECT count(*) FROM makeup_bookings WHERE class_id='${HOST}' AND session_date='${NEXT}')`;
  const sessionsQ = `SELECT count(*) FROM lesson_sessions WHERE class_id::text LIKE 'b3000000-%'`;
  check("PRECONDITION: no guest booked into next week's Host lesson, and no fixture lesson has a session row",
    sql(guestsNextQ) === "0/0" && sql(sessionsQ) === "0", `trials/makeups ${sql(guestsNextQ)}, sessions ${sql(sessionsQ)}`);

  await loginAdmin(page, "lesson-guests-owner@swimsync.test");

  await page.goto(`${ADMIN}/lessons/${HOST}/not-a-date`, { waitUntil: "networkidle" });
  const invalid = await page.getByText("That date isn't valid.").waitFor({ timeout: 10000 })
    .then(() => true).catch(() => false);
  check("an invalid date reads \"That date isn't valid.\" with no Save", invalid &&
    (await page.getByTestId("save-attendance").count()) === 0);

  await page.goto(`${ADMIN}/lessons/${NO_SUCH_CLASS}/${TODAY}`, { waitUntil: "networkidle" });
  const unknown = await page.getByText("That class does not exist, or is not in your business.")
    .waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  check("an unknown class reads \"That class does not exist, or is not in your business.\"", unknown &&
    (await page.getByTestId("save-attendance").count()) === 0);

  await openLesson(page, HOST, NEXT);
  await page.getByRole("button", { name: "Book a trial into this lesson" }).click();
  const trialOpts = (await modal(page, "Book a trial into this lesson").getByLabel("Trial child").locator("option").allInnerTexts()).join(",");
  check("the trial picker offers exactly the two children not in a class (visible under RLS)",
    /\(2\)/.test(trialOpts) && trialOpts.includes("LGuest Trialkid") && trialOpts.includes("LGuest Pasttrial"),
    trialOpts);
  await modal(page, "Book a trial into this lesson").getByLabel("Trial child").selectOption(TRIALKID);
  await page.getByTestId("book-guest").click();
  const trialQ = `SELECT count(*) FROM trial_bookings WHERE student_id='${TRIALKID}' AND class_id='${HOST}'
                    AND session_date='${NEXT}' AND cancelled_at IS NULL`;
  const trialBooked = await dbUntil(trialQ, (v) => v === "1");
  check("Book writes ONE live trial booking for that child, class and date", trialBooked === "1", `rows ${trialBooked}`);
  await row(page, TRIALKID).waitFor({ timeout: 10000 }).catch(() => {});
  const trialRow = await row(page, TRIALKID).innerText({ timeout: 3000 }).catch(() => "(no row)");
  check("…and the child joins the roster with a Trial chip, counted as a guest (2+1/6)",
    /LGuest Trialkid/.test(trialRow) && /Trial/i.test(trialRow) && /2\+1\/6/.test(await count(page)),
    `${trialRow.replace(/\s+/g, " ").slice(0, 60)} · ${await count(page)}`);

  const makeupQ = `SELECT coalesce(string_agg(class_id||'/'||home_class_id, ','), '') FROM makeup_bookings
                    WHERE student_id='${TWOHOME}' AND cancelled_at IS NULL`;
  await page.getByRole("button", { name: "Book a make-up into this lesson" }).click();
  await modal(page, "Book a make-up into this lesson").getByLabel("Child", { exact: true }).selectOption(TWOHOME);
  const homeSel = modal(page, "Book a make-up into this lesson").getByLabel("Which class does this make-up replace");
  const homeOpts = await homeSel.evaluate(select => Array.from(select.options, o => [o.text, o.value]));
  check("a child in TWO same-category classes is asked which class the make-up replaces",
    JSON.stringify(homeOpts) === JSON.stringify([
      ["Which class does this make-up replace?", ""], ["LGuest Early", EARLY], ["LGuest Late", LATE],
    ]), JSON.stringify(homeOpts));

  await page.getByTestId("book-guest").click();
  const refusal = await modal(page, "Book a make-up into this lesson").getByText("Choose which class this make-up replaces.")
    .waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  check("pressing Book without choosing is refused on the page, and says why", refusal);
  await page.waitForTimeout(1000);
  check("…and the refusal wrote NO booking", sql(makeupQ) === "", sql(makeupQ) || "(none)");

  await homeSel.selectOption(LATE);
  await page.getByTestId("book-guest").click();
  const booked = await dbUntil(makeupQ, (v) => v !== "");
  check("⚠ the make-up carries the CHOSEN home class (Late), hosted by Host",
    booked === `${HOST}/${LATE}`, `class/home = ${booked || "(no booking)"}`);
  await row(page, TWOHOME).waitFor({ timeout: 10000 }).catch(() => {});
  const mkRow = await row(page, TWOHOME).innerText({ timeout: 3000 }).catch(() => "(no row)");
  check("…and the child joins the roster with a Make-up chip (2+2/6)",
    /Make-up/i.test(mkRow) && /2\+2\/6/.test(await count(page)),
    `${mkRow.replace(/\s+/g, " ").slice(0, 60)} · ${await count(page)}`);

  await row(page, TRIALKID).getByRole("button", { name: "Cancel booking" }).click();
  const trialLive = await dbUntil(trialQ, (v) => v === "0");
  check("Cancel booking on the TRIAL row cancels that booking (cancelled_at set)",
    trialLive === "0" && sql(`SELECT count(*) FROM trial_bookings WHERE student_id='${TRIALKID}' AND cancelled_at IS NOT NULL`) === "1",
    `live ${trialLive}`);
  await row(page, TRIALKID).waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
  check("…and the row leaves the roster (2+1/6)",
    (await row(page, TRIALKID).count()) === 0 && /2\+1\/6/.test(await count(page)), await count(page));

  await row(page, TWOHOME).getByRole("button", { name: "Cancel booking" }).click();
  const mkLive = await dbUntil(makeupQ, (v) => v === "");
  check("Cancel booking on the MAKE-UP row cancels it; the lesson is back to 2/6",
    mkLive === "" &&
      sql(`SELECT count(*) FROM makeup_bookings WHERE student_id='${TWOHOME}' AND cancelled_at IS NOT NULL`) === "1" &&
      (await row(page, TWOHOME).waitFor({ state: "detached", timeout: 10000 }).then(() => true).catch(() => false)) &&
      /^2\/6/.test(await count(page)),
    `live ${mkLive || "(none)"} · ${await count(page)}`);

  const subsQ = `SELECT count(*) FROM session_coaches sc JOIN lesson_sessions ls ON ls.id = sc.lesson_session_id
                  WHERE ls.class_id='${HOST}'`;
  const subOpts = (await page.getByLabel("Substitute coach").locator("option").allInnerTexts()).join(",");
  check("PRECONDITION: no substitute on any Host lesson, and LGuest Sub is the one offered",
    sql(subsQ) === "0" && subOpts === "Choose a substitute…,LGuest Sub", `subs ${sql(subsQ)}, options ${subOpts}`);
  let hits = 0;
  const RPC = "**/rest/v1/rpc/assign_session_coach*";
  const handler = async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    hits++;
    await route.fulfill({ status: 400, contentType: "application/json",
      body: JSON.stringify({ message: FORCED, code: "P0001" }) });
  };
  await page.route(RPC, handler);
  await page.getByLabel("Substitute coach").selectOption({ label: "LGuest Sub" });
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  const shown = await page.getByText(`Could not assign: ${FORCED}`, { exact: true })
    .waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  await page.unroute(RPC, handler);
  check(`⚠ a refused assign shows "Could not assign: ${FORCED}" under the picker`, shown);
  check("…the forced route was hit exactly once, and nothing was written",
    hits === 1 && sql(subsQ) === "0" && sql(sessionsQ) === "0", `hits ${hits}, subs ${sql(subsQ)}, sessions ${sql(sessionsQ)}`);

  await openLesson(page, FULL, NEXT);
  await page.getByRole("button", { name: "Book a trial into this lesson" }).click();
  const notice = await modal(page, "Book a trial into this lesson").getByTestId("full-notice").innerText({ timeout: 5000 }).catch(() => "(no notice)");
  check("the Book modal on a FULL lesson warns before booking, naming the count",
    /This lesson is full \(1\/1\)/.test(notice) && /raise the class's maximum/.test(notice), notice.slice(0, 90));
  await modal(page, "Book a trial into this lesson").getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByTestId("full-notice").waitFor({ state: "detached", timeout: 5000 }).catch(() => {});

  const fullSessQ = `SELECT count(*) FROM lesson_sessions WHERE class_id='${FULL}' AND session_date='${NEXT}'`;
  check("PRECONDITION: next week's Full lesson has no session row (not cancelled)", sql(fullSessQ) === "0", sql(fullSessQ));
  await page.getByTestId("cancel-lesson").click();
  await page.getByTestId("cancel-reason").fill("LGuest driver: should be kept");
  await modal(page, /^Cancel .+\?$/).getByRole("button", { name: "Keep the lesson" }).click();
  const closed = await page.getByTestId("cancel-reason").waitFor({ state: "detached", timeout: 5000 })
    .then(() => true).catch(() => false);
  await page.waitForTimeout(1000);
  check("Keep the lesson closes the modal and cancels NOTHING (no session row, Cancel still offered, no banner)",
    closed && sql(fullSessQ) === "0" && (await page.getByTestId("cancel-lesson").count()) === 1 &&
      (await page.getByTestId("lesson-cancelled").count()) === 0,
    `modal closed ${closed}, sessions ${sql(fullSessQ)}`);

  const marksQ = `SELECT coalesce(string_agg(a.student_id||':'||a.status, ',' ORDER BY a.student_id), '')
                    FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
                   WHERE ls.class_id='${HOST}' AND ls.session_date='${LAST}'`;
  check("PRECONDITION: last week's Host lesson has no marks", sql(marksQ) === "", sql(marksQ) || "(none)");
  await openLesson(page, HOST, LAST);
  const rows = await page.getByTestId("roster-row").count();
  const trialGuest = await row(page, PASTTRIAL).innerText({ timeout: 5000 }).catch(() => "");
  check("PRECONDITION: three rows (Amy, Ben, and Pasttrial as a TRIAL guest), none marked",
    rows === 3 && /Trial/i.test(trialGuest) &&
      (await page.locator('[data-testid="roster-row"] [aria-pressed="true"]').count()) === 0,
    `rows ${rows}`);

  await page.getByLabel("Set all to").selectOption("absent");
  const allAbsent = (await pressed(page, AMY, "absent")) && (await pressed(page, BEN, "absent")) &&
    (await pressed(page, PASTTRIAL, "absent"));
  check("Set all → Absent presses Absent on EVERY row, the trial guest included", allAbsent);

  await row(page, AMY).locator('[data-status="cancelled"]').click();
  check("Cancelled opens the reason toggle on Rain by default",
    (await pressed(page, AMY, "cancelled_rain")) && !(await pressed(page, AMY, "cancelled_coach")));
  await row(page, AMY).getByRole("button", { name: "Coach", exact: true }).click();
  check("…and Coach switches it (Coach pressed, Rain not)",
    (await pressed(page, AMY, "cancelled_coach")) && !(await pressed(page, AMY, "cancelled_rain")));

  await row(page, PASTTRIAL).locator('[data-status="trial"]').click();
  const paidFirst = (await pressed(page, PASTTRIAL, "trial_paid")) && !(await pressed(page, PASTTRIAL, "trial_free"));
  await row(page, PASTTRIAL).getByRole("button", { name: "Free", exact: true }).click();
  check("Trial opens on Paid by default, and Free switches it",
    paidFirst && (await pressed(page, PASTTRIAL, "trial_free")) && !(await pressed(page, PASTTRIAL, "trial_paid")),
    `paid first ${paidFirst}`);

  await page.getByTestId("save-attendance").click();
  const saveMsg = await page.getByTestId("save-message").innerText({ timeout: 15000 }).catch(() => "(no message)");
  check("Save reports the three marks", /Saved 3 marks/.test(saveMsg), saveMsg);
  const marks = await dbUntil(marksQ, (v) => v.split(",").length === 3);
  check("DB: Amy cancelled_coach, Ben absent, Pasttrial trial_free",
    marks === `${PASTTRIAL}:trial_free,${AMY}:cancelled_coach,${BEN}:absent`, marks || "(none)");

  check("no uncaught page errors", pageErrors.length === 0, pageErrors.join(" || ").slice(0, 200));
} catch (err) {
  check("driver ran to completion", false, String(err).split("\n")[0]);
} finally {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/lesson-detail-guests-final.png`, fullPage: true }).catch(() => {});
  await browser.close();
  const passed = results.filter((r) => r.pass).length;
  if (results.length !== EXPECTED_CHECKS) {
    console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS} — a check was skipped or added`);
    process.exitCode = 1;
  }
  if (passed !== results.length) process.exitCode = 1;
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
}
