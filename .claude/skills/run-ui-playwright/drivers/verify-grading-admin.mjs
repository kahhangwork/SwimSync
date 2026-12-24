// clock: pinnable

import { execFileSync } from "node:child_process";
import { launch, loginAdmin, ADMIN, EXPO, waitForAny, rowIn, inputHolding, fieldSelect, pollUntil } from "./lib.mjs";

for (const u of [ADMIN, EXPO]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) {
    console.error(`refusing to run against a non-local URL: ${u}`);
    process.exit(2);
  }
}

const EXPECTED_CHECKS = 27;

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

const TENANT = "c3000000-0000-0000-0000-000000000001";
const TRIALKID = "c3000000-0000-0000-0000-0000000000d1";
const TWOCLASS = "c3000000-0000-0000-0000-0000000000d2";
const PROMO = "c3000000-0000-0000-0000-0000000000d3";
const MODALKID = "c3000000-0000-0000-0000-0000000000d5";
const CLASS_TUE = "c3000000-0000-0000-0000-0000000000c1";
const CLASS_THU = "c3000000-0000-0000-0000-0000000000c2";
const CLASS_SAT = "c3000000-0000-0000-0000-0000000000c3";
const LEVEL_TWO = "c3000000-0000-0000-0000-0000000001e2";
const LEVEL_THREE = "c3000000-0000-0000-0000-0000000001e3";

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const cancelInMenu = async (row) => {
  await row.getByRole("button", { name: "More actions" }).click();
  await row.page().locator("[data-row-menu]").getByRole("button", { name: "Cancel", exact: true }).click();
};
const modal = (page, title) => page.locator("div.fixed.inset-0.z-50")
  .filter({ has: page.getByRole("heading", { name: title, exact: true }) });

const { browser, page } = await launch({ headless: true });
page.setDefaultTimeout(15000);
if (process.env.SHOT_DIR) console.log("shots:", process.env.SHOT_DIR);

try {
  await loginAdmin(page, "grading-admin-owner@swimsync.test");

  const enrolQ = `SELECT count(*) FROM student_class_enrolments WHERE student_id='${TRIALKID}' AND is_active`;
  const liveQ = `SELECT count(*) FROM trial_bookings WHERE student_id='${TRIALKID}' AND cancelled_at IS NULL`;
  check("PRECONDITION: the trial child has 0 enrolments and 2 live trials (one past, one future)",
    sql(enrolQ) === "0" && sql(liveQ) === "2", `enrolments ${sql(enrolQ)}, live trials ${sql(liveQ)}`);

  await page.goto(`${ADMIN}/trials`, { waitUntil: "networkidle" });
  await waitForAny(page.getByText("GradAdm Trialkid"), { timeout: 15000 });
  const pastPanel = page.locator("div.rounded-card").filter({ hasText: /trials? still needs? marking/ });
  await pastPanel.locator("li", { hasText: "GradAdm Trialkid" })
    .getByRole("button", { name: "Convert to enrolled" }).click();
  const convert = modal(page, "Convert to enrolled");
  await convert.getByRole("button", { name: "Convert to enrolled" }).click();
  await convert.getByText(/still has a trial booked for/).waitFor({ timeout: 10000 }).catch(() => {});
  const warned = await convert.innerText({ timeout: 3000 }).catch(() => "(modal closed)");
  check("the FIRST Convert press warns about the future trial and asks again",
    /still has a trial booked for/.test(warned) && /Convert anyway/.test(warned),
    warned.replace(/\n/g, " | ").slice(0, 220));
  await page.waitForTimeout(1500);
  check("⚠ the first press wrote NO enrolment", sql(enrolQ) === "0", `enrolments ${sql(enrolQ)}`);

  await convert.getByRole("button", { name: "Convert anyway" }).click();
  const enrolled = await dbUntil(
    `SELECT count(*) FROM student_class_enrolments WHERE student_id='${TRIALKID}' AND class_id='${CLASS_TUE}' AND is_active`,
    (v) => v === "1");
  check("the SECOND press enrols the child into the trial's class", enrolled === "1", `rows ${enrolled}`);
  check("and marks them assigned",
    sql(`SELECT assignment_status FROM students WHERE id='${TRIALKID}'`) === "assigned");

  await page.waitForTimeout(800);
  const upcomingTable = page.locator("table").filter({ has: page.getByRole("columnheader", { name: "Status" }) });
  const upcomingRow = await rowIn(upcomingTable, "GradAdm Trialkid");
  await cancelInMenu(upcomingRow);
  const futureCancelled = await dbUntil(
    `SELECT count(*) FROM trial_bookings WHERE student_id='${TRIALKID}' AND cancelled_at IS NOT NULL
        AND session_date > app_today()`, (v) => v === "1");
  check("Cancel on the upcoming trial cancels THAT booking", futureCancelled === "1", `cancelled future ${futureCancelled}`);
  check("…and leaves the past trial live (it still needs marking)", sql(liveQ) === "1", `live ${sql(liveQ)}`);

  const bookQ = `SELECT class_id||'/'||home_class_id FROM makeup_bookings WHERE student_id='${TWOCLASS}' AND cancelled_at IS NULL`;
  check("PRECONDITION: the two-class child has no live make-up", sql(bookQ) === "", sql(bookQ));

  await page.goto(`${ADMIN}/makeups`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Book a make-up" }).click();
  const book = modal(page, "Book a make-up");
  const search = page.getByPlaceholder("Search by child or class…");
  await search.fill("Twoclass");
  await book.getByRole("button", { name: /GradAdm Twoclass/ }).click();
  const homeSelect = page.getByLabel("Which class is this making up?");
  await homeSelect.waitFor({ timeout: 8000 }).catch(() => {});
  const homeOpts = (await homeSelect.locator("option").allInnerTexts().catch(() => [])).join(",");
  const askText = await book.innerText();
  check("a child in TWO classes is asked which class the make-up replaces",
    /GradAdm Tuesday/.test(homeOpts) && /GradAdm Thursday/.test(homeOpts) && /is in 2 classes/.test(askText),
    homeOpts);

  await book.getByRole("button", { name: "Change" }).click();
  check("Change un-picks the child and re-opens the search",
    await search.isVisible().catch(() => false));

  await search.fill("Twoclass");
  await book.getByRole("button", { name: /GradAdm Twoclass/ }).click();
  await homeSelect.selectOption({ label: "GradAdm Thursday" });
  await page.getByLabel("Class to join").selectOption({ label: "GradAdm Saturday" });
  const lesson = fieldSelect(book, "Lesson");
  const todaySg = sql(`SELECT app_today()`);
  const lessonDates = () => lesson.locator("option").evaluateAll((os) => os.map((o) => o.value));
  await pollUntil(async () => (await lessonDates()).some((d) => d > todaySg), 10000);
  const dates = await lessonDates();
  const futureDate = dates.find((d) => d > todaySg);
  if (!futureDate) throw new Error(`no make-up date after ${todaySg} offered: ${dates}`);
  await lesson.selectOption(futureDate);
  await book.getByRole("button", { name: "Book the make-up" }).click();
  const booked = await dbUntil(bookQ, (v) => v !== "");
  check("⚠ the booking carries the CHOSEN home class (Thursday), hosted by Saturday",
    booked === `${CLASS_SAT}/${CLASS_THU}`, `class/home = ${booked || "(no booking)"}`);

  await page.waitForTimeout(800);
  const makeupTable = page.locator("table").filter({ has: page.getByRole("columnheader", { name: "Joining" }) });
  await cancelInMenu(await rowIn(makeupTable, "GradAdm Twoclass"));
  const mkCancelled = await dbUntil(
    `SELECT count(*) FROM makeup_bookings WHERE student_id='${TWOCLASS}' AND cancelled_at IS NOT NULL`,
    (v) => v === "1");
  check("Cancel on an upcoming make-up cancels it", mkCancelled === "1", `cancelled ${mkCancelled}`);

  const scaleQ = `SELECT string_agg(label, ',' ORDER BY rank) FROM skill_grade_levels WHERE tenant_id='${TENANT}'`;
  check("PRECONDITION: the scale is the seeded three", sql(scaleQ) === "Developing,Competent,Mastered", sql(scaleQ));

  await page.goto(`${ADMIN}/levels`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Grading scale" }).click();
  const scale = modal(page, "Grading scale");
  await page.getByPlaceholder("Expert").fill("GradAdm Elite");
  await scale.getByRole("button", { name: "Add grade" }).click();
  const added = await dbUntil(scaleQ, (v) => v.endsWith(",GradAdm Elite"));
  check("Add grade appends it to the TOP of the scale", added === "Developing,Competent,Mastered,GradAdm Elite", added);

  const eliteInput = await inputHolding(scale, "GradAdm Elite");
  await eliteInput.fill("GradAdm Supreme");
  await eliteInput.press("Enter");
  const renamed = await dbUntil(scaleQ, (v) => v.includes("GradAdm Supreme"));
  check("renaming a grade (Enter) saves the new label", renamed.endsWith(",GradAdm Supreme"), renamed);

  await scale.locator("li").filter({ has: await inputHolding(scale, "GradAdm Supreme") })
    .getByRole("button", { name: "Remove grade" }).click();
  const removed = await dbUntil(scaleQ, (v) => !v.includes("GradAdm"));
  check("Remove grade deletes an unused grade", removed === "Developing,Competent,Mastered", removed);

  await scale.locator("li").filter({ has: await inputHolding(scale, "Developing") })
    .getByRole("button", { name: "Remove grade" }).click();
  await scale.getByText(/graded at this level/).waitFor({ timeout: 8000 }).catch(() => {});
  const refusal = await scale.innerText();
  check("⚠ removing a grade a child HOLDS is refused, and says why",
    /A child has been graded at this level/.test(refusal) && sql(scaleQ) === "Developing,Competent,Mastered",
    `${refusal.match(/A child has been[^\n]*/)?.[0] ?? "(no refusal)"} · scale ${sql(scaleQ)}`);
  await scale.getByRole("button", { name: "Done" }).click();

  const skillsQ = `SELECT string_agg(label, ',' ORDER BY sort_order) FROM tenant_level_skills WHERE level_id='${LEVEL_THREE}'`;
  check("PRECONDITION: Level Three's skills are Tread, Dive, Scull",
    sql(skillsQ) === "GradAdm Tread,GradAdm Dive,GradAdm Scull", sql(skillsQ));

  const ordersQ = `SELECT string_agg(label || ' ' || sort_order, ',' ORDER BY label) FROM tenant_level_skills WHERE level_id='${LEVEL_THREE}'`;
  const orderBefore = sql(ordersQ);
  await (await rowIn(page.locator("table"), "GradAdm Level Three"))
    .getByRole("button", { name: /3 skills/ }).click();
  await page.locator("li", { hasText: "GradAdm Tread" }).getByRole("button", { name: "Move down" }).click();
  const orderSwapped = orderBefore.replace("Dive 2", "Dive 1").replace("Tread 1", "Tread 2");
  const moved = await dbUntil(ordersQ, (v) => v === orderSwapped);
  check("Move down swaps a skill with the one below it, both positions saved",
    orderBefore === "GradAdm Dive 2,GradAdm Scull 3,GradAdm Tread 1" && moved === orderSwapped, `${orderBefore} -> ${moved}`);

  await page.waitForTimeout(600);
  await page.locator("li", { hasText: "GradAdm Scull" }).getByRole("button", { name: "Remove skill" }).click();
  const pruned = await dbUntil(skillsQ, (v) => !v.includes("Scull"));
  check("Remove skill deletes an ungraded skill", pruned === "GradAdm Dive,GradAdm Tread", pruned);

  await (await rowIn(page.locator("table"), "GradAdm Level Three"))
    .getByRole("button", { name: "Edit" }).click();
  await page.getByPlaceholder("Progress to B3 upon completing T4").fill("GradAdm edited note");
  await modal(page, "Edit level").getByRole("button", { name: "Save" }).click();
  const note = await dbUntil(`SELECT coalesce(note,'') FROM tenant_levels WHERE id='${LEVEL_THREE}'`,
    (v) => v === "GradAdm edited note");
  check("Edit saves a level's note", note === "GradAdm edited note", note);

  await page.goto(`${ADMIN}/assessment`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "GradAdm Saturday", exact: true }).click();
  const levelOne = page.locator("div.rounded-card")
    .filter({ has: page.getByRole("heading", { name: "GradAdm Level One", exact: true }) });
  const promoRow = await rowIn(levelOne.locator("table"), "GradAdm Promo");
  check("PRECONDITION: a child holding 90-day-old top grades is NOT offered Move up",
    !/Move up/.test(await promoRow.innerText()), (await promoRow.innerText()).replace(/\n/g, " "));

  await page.locator("div.rounded-card").filter({ hasText: "Paint:" })
    .getByRole("button", { name: "Mastered", exact: true }).click();
  await promoRow.getByRole("button", { name: /^All / }).click();
  const moveUp = promoRow.getByRole("button", { name: /Move up to GradAdm Level Two/ });
  const offered = await moveUp.waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  check("re-painting today's top grades offers Move up WITHOUT a reload", offered,
    (await promoRow.innerText()).replace(/\n/g, " "));

  await page.keyboard.press("Escape");
  if (offered) await moveUp.click();
  const level = await dbUntil(`SELECT coalesce(level_id::text,'') FROM students WHERE id='${PROMO}'`,
    (v) => v === LEVEL_TWO);
  check("Move up moves the child to the next level", level === LEVEL_TWO, level);
  const flash = await page.getByText("GradAdm Promo moved up to GradAdm Level Two.")
    .waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  check("and says so (the message survives the re-read)", flash);

  const modalGradesQ = `SELECT count(*) FROM student_skill_progress WHERE student_id='${MODALKID}'`;
  check("PRECONDITION: the modal child has no grades", sql(modalGradesQ) === "0", sql(modalGradesQ));

  await page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
  await (await rowIn(page.locator("table"), "GradAdm Modalkid"))
    .getByRole("button", { name: "Actions", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Swimming", exact: true }).click();
  await page.getByRole("button", { name: "Grade skills", exact: true }).click();
  const gradeModal = modal(page, "Grade GradAdm Modalkid");
  await gradeModal.getByText("Grade GradAdm Modalkid").waitFor({ timeout: 10000 });
  await gradeModal.locator("tr", { hasText: "GradAdm Modalkid" }).locator(
    `xpath=./td[count(preceding-sibling::td) = count(ancestor::table//th[normalize-space()="GradAdm Float"]/preceding-sibling::th)]//button`
  ).click();
  const graded = await dbUntil(modalGradesQ, (v) => v === "1");
  check("a grade clicked in the Students drawer's modal is written", graded === "1", `grades ${graded}`);
} catch (err) {
  check("driver ran to completion", false, String(err).split("\n")[0]);
} finally {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/grading-admin-final.png`, fullPage: true }).catch(() => {});
  await browser.close();
  const passed = results.filter((r) => r.pass).length;
  if (results.length !== EXPECTED_CHECKS) {
    console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS} — a check was skipped or added`);
    process.exitCode = 1;
  }
  if (passed !== results.length) process.exitCode = 1;
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
}
