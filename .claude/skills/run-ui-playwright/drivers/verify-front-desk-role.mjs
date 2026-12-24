// clock: pinnable

import { execFileSync } from "node:child_process";
import { launch, loginAdmin, sidebarLinks, rowIn, ADMIN } from "./lib.mjs";

if (!["localhost", "127.0.0.1"].includes(new URL(ADMIN).hostname)) {
  console.error(`refusing to run against a non-local URL: ${ADMIN}`);
  process.exit(2);
}

const EXPECTED_CHECKS = 16;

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

const CLASS1 = "f0de0000-0000-0000-0000-000000000001";
const CLASS2 = "f0de0000-0000-0000-0000-000000000002";
const ALBA = "f0de0000-0000-0000-0000-00000000a001";
const BRUNO = "f0de0000-0000-0000-0000-00000000a002";
const CARA = "f0de0000-0000-0000-0000-00000000a003";
const COACH = "FD Coach Wen";

const [TODAY, LESSON, NEXT] = sql(
  `SELECT t||'|'||(t-1)||'|'||(t+7) FROM (SELECT app_today() AS t) s`
).split("|");
console.log(`today ${TODAY}, marked lesson ${LESSON}, make-up lesson ${NEXT}`);

const OPS_PAGES = ["/calendar", "/lessons", "/students", "/classes", "/makeups", "/trials", "/unassigned", "/settings/class-types"];
const MONEY_PAGES = ["/overview", "/invoices", "/credit-notes", "/packages", "/referrals", "/wages", "/accounting", "/admins", "/roles", "/settings/packages", "/settings/invoices", "/settings/coach-pay", "/settings/referrals"];

const results = [];
const check = async (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!pass && process.env.SHOT_DIR) {
    await page.screenshot({ path: `${process.env.SHOT_DIR}/front-desk-fail-${results.length}.png`, fullPage: true })
      .catch(() => {});
  }
};
const modal = (page, title) =>
  page.locator("div.fixed.inset-0.z-50").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const row = (page, sid) => page.locator(`[data-testid="roster-row"][data-student="${sid}"]`);
const pressed = async (page, sid, status) =>
  (await row(page, sid).locator(`[data-status="${status}"]`).getAttribute("aria-pressed", { timeout: 5000 })
    .catch(() => null)) === "true";
async function openLesson(page, classId, date) {
  await page.goto(`${ADMIN}/lessons/${classId}/${date}`, { waitUntil: "networkidle" });
  await page.getByTestId("save-attendance").waitFor({ timeout: 15000 }).catch(() => {});
}
const bodyText = (page) => page.evaluate(() => document.body.innerText);
const act = (fn) => fn().then(() => "", (e) => `action failed: ${String(e).split("\n")[0].slice(0, 120)}`);

const { browser, page } = await launch({ headless: true });
page.setDefaultTimeout(15000);
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
if (process.env.SHOT_DIR) console.log("shots:", process.env.SHOT_DIR);

try {
  const marksQ = `SELECT coalesce(string_agg(a.student_id||':'||a.status, ',' ORDER BY a.student_id), '')
                    FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
                   WHERE ls.class_id='${CLASS1}' AND ls.session_date='${LESSON}'`;
  const makeupQ = `SELECT coalesce(string_agg(class_id||'/'||home_class_id||'/'||session_date, ','), '')
                     FROM makeup_bookings WHERE student_id='${ALBA}' AND cancelled_at IS NULL`;
  const caraQ = `SELECT coalesce(string_agg(class_id||'/'||is_active||'/'||((enrolled_at AT TIME ZONE 'Asia/Singapore')::date), ','), '')
                   FROM student_class_enrolments WHERE student_id='${CARA}'`;
  const role = sql(`SELECT r.standard_key FROM profiles p JOIN tenant_roles r ON r.id = p.admin_role_id
                     WHERE p.email='frontdesk@swimsync.test'`);
  await check("PRECONDITION: the persona is on Front desk; no marks, no make-up, Cara in no class",
    role === "front_desk" && sql(marksQ) === "" && sql(makeupQ) === "" && sql(caraQ) === "",
    `role ${role || "(none)"}, marks ${sql(marksQ) || "-"}, makeup ${sql(makeupQ) || "-"}, cara ${sql(caraQ) || "-"}`);

  await loginAdmin(page, "frontdesk@swimsync.test");

  await page.goto(`${ADMIN}/calendar?view=day&date=${LESSON}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  const hrefs = await sidebarLinks(page);
  const missingOps = OPS_PAGES.filter((p) => !hrefs.includes(p));
  const shownMoney = MONEY_PAGES.filter((p) => hrefs.includes(p));
  const sections = await page.locator('aside a[data-testid^="navsection-"]')
    .evaluateAll((as) => as.map((a) => a.dataset.testid.replace("navsection-", "")));
  await check("1a. the menu and its tabs show the operations pages, NO money page, no Billing section",
    missingOps.length === 0 && shownMoney.length === 0 && sections.includes("schedule") && !sections.includes("billing"),
    `missing ops: ${missingOps.join(",") || "-"}; money shown: ${shownMoney.join(",") || "-"}; sections ${sections.join(",")}`);

  await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const inv = await bodyText(page);
  await check("1b. a typed /invoices gets the role refusal (naming Billing), not a half page",
    inv.includes("Your role doesn") && inv.includes("Billing") && !/INV-\d{4}-/.test(inv),
    inv.replace(/\s+/g, " ").slice(0, 200));

  const moneyReads = [];
  const readsMoney = (r) => { if (/last_month_collected|overview_table|student_payment_tags/.test(r.url())) moneyReads.push(r.url()); };
  page.on("request", readsMoney);
  await page.goto(`${ADMIN}/dashboard`, { waitUntil: "networkidle" });
  await page.getByText("Today at the pool", { exact: true }).waitFor({ timeout: 15000 }).catch(() => {});
  const home = await bodyText(page);
  await check("1e. Home opens with today's lessons, no money, no join code and no failed read",
    home.includes("Today at the pool") && home.includes("FD Guest Lane") && moneyReads.length === 0 &&
      !/S\$|SWIM-[A-Z0-9]{4}|Could not load|collected/.test(home), `${moneyReads.join(" ")} ${home.replace(/\s+/g, " ").slice(0, 200)}`);
  await page.goto(`${ADMIN}/settings/setup`, { waitUntil: "networkidle" });
  const steps = page.locator("main");
  await steps.getByRole("link", { name: /Locations/ }).waitFor({ timeout: 15000 }).catch(() => {});
  const setup = await steps.innerText();
  await check("1f. the setup checklist links to the pages they can open, and PayNow is plain text",
    (await steps.locator('a[href="/locations"]').count()) === 1 && /PayNow/.test(setup) &&
      (await steps.locator('a[href="/settings/invoices"], a[href="/business"]').count()) === 0, setup.replace(/\s+/g, " ").slice(0, 200));
  await page.goto(`${ADMIN}/overview`, { waitUntil: "networkidle" });
  await page.getByText("Your role doesn").waitFor({ timeout: 15000 }).catch(() => {});
  const over = await bodyText(page);
  await check("1g. a typed /overview is refused, and no family amounts are fetched",
    over.includes("Your role doesn") && over.includes("Billing") && moneyReads.length === 0, over.replace(/\s+/g, " ").slice(0, 200));
  page.off("request", readsMoney);

  await page.goto(`${ADMIN}/settings/coach-pay`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const pay = await bodyText(page);
  await check("1c. a typed /settings/coach-pay is refused too, with no pay setting on it",
    pay.includes("Your role doesn") && pay.includes("Wages") && !pay.includes("cancelled by rain"),
    pay.replace(/\s+/g, " ").slice(0, 200));

  await page.goto(`${ADMIN}/settings/invoices`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const billing = await bodyText(page);
  await check("1d. a typed /settings/invoices is refused too, with no PayNow field on it",
    billing.includes("Your role doesn") && (await page.locator("#paynow-uen, #run-day").count()) === 0,
    billing.replace(/\s+/g, " ").slice(0, 200));

  await page.goto(`${ADMIN}/calendar?view=day&date=${LESSON}`, { waitUntil: "networkidle" });
  const card = page.getByTestId("lesson-card").filter({ hasText: "FD Monday Squad" });
  const cardText = await card.innerText({ timeout: 15000 }).catch(() => "(no card)");
  await check(`2. the Calendar shows FD Monday Squad on ${LESSON} taught by ${COACH}`,
    cardText.includes(COACH), cardText.replace(/\s+/g, " ").slice(0, 120));

  await openLesson(page, CLASS1, LESSON);
  const lessonBody = await bodyText(page);
  const teaching = (lessonBody.match(/Teaching:\s*([^\n]*)/) ?? [])[1] ?? "(no Teaching line)";
  await check(`3a. the lesson page says "Teaching: ${COACH}"`, teaching.trim().startsWith(COACH), teaching);
  const strip = await page.getByTestId("nav-coach-counter").innerText({ timeout: 10000 }).catch(() => "(no strip)");
  await check(`3b. the prev/next strip groups the lesson under ${COACH}, not Unassigned`,
    strip.startsWith(COACH) && !strip.includes("Unassigned"), strip);

  const err4 = await act(async () => {
    await row(page, ALBA).locator('[data-status="present"]').click({ timeout: 8000 });
    await row(page, BRUNO).locator('[data-status="absent"]').click({ timeout: 8000 });
    await page.getByTestId("save-attendance").click({ timeout: 8000 });
  });
  const saveMsg = err4 || await page.getByTestId("save-message").innerText({ timeout: 15000 }).catch(() => "(no message)");
  const marks = err4 ? sql(marksQ) : await dbUntil(marksQ, (v) => v.split(",").length === 2);
  await check("4a. Save reports two marks and the DB holds Alba present, Bruno absent",
    /Saved 2 marks/.test(saveMsg) && marks === `${ALBA}:present,${BRUNO}:absent`, `${saveMsg} · ${marks || "(none)"}`);
  await openLesson(page, CLASS1, LESSON);
  await check("4b. …and after a reload the page reads the marks back",
    (await pressed(page, ALBA, "present")) && (await pressed(page, BRUNO, "absent")));

  await openLesson(page, CLASS2, NEXT);
  const err5 = await act(async () => {
    await page.getByRole("button", { name: "Book a make-up into this lesson" }).click({ timeout: 8000 });
    await modal(page, "Book a make-up into this lesson").getByLabel("Child", { exact: true }).selectOption(ALBA, { timeout: 8000 });
    await page.getByTestId("book-guest").click({ timeout: 8000 });
  });
  const booked = err5 ? sql(makeupQ) : await dbUntil(makeupQ, (v) => v !== "");
  await row(page, ALBA).waitFor({ timeout: 10000 }).catch(() => {});
  const mkRow = await row(page, ALBA).innerText({ timeout: 3000 }).catch(() => "(no row)");
  await check("5. a make-up for Alba lands in FD Guest Lane (home FD Monday Squad) and is on its roster as a guest",
    booked === `${CLASS2}/${CLASS1}/${NEXT}` && /Make-up/i.test(mkRow),
    `${err5 ? `${err5} · ` : ""}${booked || "(no booking)"} · ${mkRow.replace(/\s+/g, " ").slice(0, 60)}`);

  const err6 = await act(async () => {
    await page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
    const caraRow = await rowIn(page.locator("table"), "FD Cara");
    await caraRow.getByRole("button", { name: /^Actions$/ }).click({ timeout: 8000 });
    await page.getByRole("dialog").getByRole("button", { name: "Swimming", exact: true }).click();
    await page.getByRole("button", { name: "+ Add class" }).click({ timeout: 8000 });
    const addModal = modal(page, "Add a class for FD Cara");
    await addModal.getByRole("combobox", { name: /^Class/ }).selectOption({ label: "FD Monday Squad" }, { timeout: 8000 });
    await addModal.getByRole("button", { name: "Add class", exact: true }).click({ timeout: 8000 });
  });
  const cara = err6 ? sql(caraQ) : await dbUntil(caraQ, (v) => v !== "");
  await check("6. Add class enrols Cara in FD Monday Squad, active, starting today",
    cara === `${CLASS1}/true/${TODAY}`, err6 || cara || "(no enrolment)");

  await check("no uncaught page errors", pageErrors.length === 0, pageErrors.join(" || ").slice(0, 200));
} catch (err) {
  await check("driver ran to completion", false, String(err).split("\n")[0]);
} finally {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/front-desk-final.png`, fullPage: true }).catch(() => {});
  await browser.close();
  const passed = results.filter((r) => r.pass).length;
  if (results.length !== EXPECTED_CHECKS) {
    console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS} — a check was skipped or added`);
    process.exitCode = 1;
  }
  if (passed !== results.length) process.exitCode = 1;
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
}
