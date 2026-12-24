// clock: pinnable
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { launch, loginAdmin, loginExpo, gotoAuthed, tap, waitForAny, rowIn, visibleText, pressByText, todaySg, ADMIN, EXPO, rowAction, settles, onTop, todayText, openWeekDay, dayButton, saveOffered, SAVE_TEXT } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => path.join(SHOT, n);
const results = [];
const check = (l, p, d = "") => {
  results.push(p);
  console.log(`${p ? "PASS" : "FAIL"}  ${l}${d ? ` — ${d}` : ""}`);
};
const sql = (q) =>
  execSync(`docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -Atc "${q.replace(/"/g, '\\"')}"`, { encoding: "utf8" }).trim();

const IGNORED_ERRORS = [];

const ROSE = "ca1c1a55-0000-0000-0000-000000000001";
const REASON = "Driver: pool closed for maintenance";

const today = todaySg();
const shift = (d, n) => {
  const [y, m, dd] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10);
};
const nextWeek = shift(today, 7);
const lastWeek = shift(today, -7);

const rowState = () =>
  sql(`SELECT status::text || ':' || (cancelled_at IS NOT NULL)::text || ':' || coalesce(cancellation_reason,'') FROM lesson_sessions WHERE class_id='${ROSE}' AND session_date='${nextWeek}'`);

const weekRow = (pg, iso) => onTop(pg.getByTestId(`lesson-row-${ROSE}-${iso}`));
const { browser, page } = await launch();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));

try {
  await loginAdmin(page, "coach@swimsync.test");

  await page.goto(`${ADMIN}/lessons/${ROSE}/${nextWeek}`, { waitUntil: "networkidle" });
  await waitForAny(page.getByTestId("roster-row"), { timeout: 15000 });
  check("a FUTURE lesson offers 'Cancel this lesson' and shows no cancelled banner",
    (await page.getByTestId("cancel-lesson").count()) === 1 && (await page.getByTestId("lesson-cancelled").count()) === 0);
  check("DB: no session row exists yet for that date (rows are lazy)", rowState() === "", rowState());

  await page.getByTestId("cancel-lesson").click();
  await page.getByTestId("cancel-reason").waitFor({ timeout: 5000 });
  check("the confirm is disabled until a reason is typed", await page.getByTestId("confirm-cancel-lesson").isDisabled());
  await page.getByTestId("cancel-reason").fill(REASON);
  await page.screenshot({ path: shot("cancel-lesson-modal.png") });
  await page.getByTestId("confirm-cancel-lesson").click();
  await page.getByTestId("lesson-cancelled").waitFor({ timeout: 15000 });
  const banner = await page.getByTestId("lesson-cancelled").innerText();
  check("the page shows the cancelled banner with the reason", banner.includes(REASON), banner.slice(0, 120));
  check("Save is disabled, Restore is offered, Cancel is not",
    (await page.getByTestId("save-attendance").isDisabled()) &&
      (await page.getByTestId("restore-lesson").count()) === 1 &&
      (await page.getByTestId("cancel-lesson").count()) === 0);
  check("booking a guest into a cancelled lesson is disabled",
    await page.getByRole("button", { name: /Book a make-up into this lesson/ }).isDisabled());
  check("DB: status=cancelled, cancelled_at set, reason stored", rowState() === `cancelled:true:${REASON}`, rowState());
  await page.screenshot({ path: shot("cancel-lesson-cancelled.png"), fullPage: true });

  await page.goto(`${ADMIN}/calendar?view=day&date=${nextWeek}`, { waitUntil: "networkidle" });
  await waitForAny(page.getByTestId("lesson-card"), { timeout: 15000 });
  const roseCard = page.getByTestId("lesson-card").filter({ hasText: "Cal Rose Full" });
  check("calendar day view: the Rose card carries the Cancelled chip", /Cancelled/.test(await roseCard.innerText()));
  await page.screenshot({ path: shot("cancel-lesson-calendar.png") });

  await page.goto(`${ADMIN}/classes`, { waitUntil: "networkidle" });
  const roseRow = await rowIn(page.locator("table").filter({ has: page.getByRole("columnheader", { name: /Class Name/ }) }), "Cal Rose Full");
  await roseRow.getByRole("button", { name: "More actions" }).waitFor({ timeout: 15000 });
  await (await rowAction(roseRow, "Cancel a lesson")).click();
  const dateInput = page.locator("div.rounded-card").filter({ has: page.getByRole("heading", { name: "Cancel a lesson — Cal Rose Full" }) }).locator('input[type="date"]');
  await dateInput.waitFor({ timeout: 5000 });
  await dateInput.fill(lastWeek);
  await page.getByPlaceholder(/Heavy rain forecast/).fill("Driver: too late");
  await page.getByTestId("confirm-cancel-lesson").click();
  await page.getByTestId("cancel-error").waitFor({ timeout: 15000 });
  const err = await page.getByTestId("cancel-error").innerText();
  check("Classes → Cancel a lesson on a PAST date shows the RPC's 'has not happened yet' refusal (RISK 2)",
    /has not happened yet/.test(err) || /today or already past/.test(err), err.slice(0, 120));
  check("DB: the refused cancel wrote nothing for last week",
    sql(`SELECT count(*) FROM lesson_sessions WHERE class_id='${ROSE}' AND session_date='${lastWeek}' AND cancelled_at IS NOT NULL`) === "0");
  check("no uncaught page errors (admin)", pageErrors.length === 0, pageErrors.join(" || "));

  const cctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  const coach = await cctx.newPage();
  coach.on("dialog", (d) => d.accept().catch(() => {}));
  await loginExpo(coach, "coach@swimsync.test", "password123");
  await todayText(coach);
  await openWeekDay(coach, nextWeek, today);
  const dayName = await dayButton(coach, nextWeek).getAttribute("aria-label");
  check(`coach app: next week lists the fixture's day (${dayName})`, /, [1-9]\d* lessons?$/.test(dayName ?? ""), dayName ?? "(no such day)");
  const ahead = weekRow(coach, nextWeek);
  const t = (await ahead.innerText().catch(() => "(not listed)")).replace(/\s+/g, " ");
  await coach.screenshot({ path: shot("cancel-lesson-coach.png"), fullPage: true });
  check("coach app: next week's Rose lesson reads Cancelled, with the admin's reason",
    /Cal Rose Full/.test(t) && /Cancelled/.test(t) && t.includes(REASON), t);
  await cctx.close();

  const twoWeeksAgo = shift(today, -14);
  const freeSlot = sql(`SELECT count(*) FROM lesson_sessions WHERE class_id='${ROSE}' AND session_date='${twoWeeksAgo}'`) === "0";
  check(`DB: no Rose session exists on ${twoWeeksAgo} (the aged cancel's landing slot)`, freeSlot);
  if (freeSlot) {
    sql(`UPDATE lesson_sessions SET session_date='${twoWeeksAgo}' WHERE class_id='${ROSE}' AND session_date='${nextWeek}'`);
    check("DB: the admin's cancel now sits two weeks back, still cancelled with its reason",
      sql(`SELECT status::text || ':' || coalesce(cancellation_reason,'') FROM lesson_sessions WHERE class_id='${ROSE}' AND session_date='${twoWeeksAgo}'`) === `cancelled:${REASON}`);

    const sctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const spin = await sctx.newPage();
    const spinErrors = [];
    spin.on("pageerror", (e) => spinErrors.push(e.message));
    spin.on("dialog", (d) => d.accept().catch(() => {}));
    await loginExpo(spin, "coach@swimsync.test", "password123");
    await todayText(spin);
    await openWeekDay(spin, twoWeeksAgo, today);
    const doneName = await dayButton(spin, twoWeeksAgo).getAttribute("aria-label");
    check(`coach app: two weeks back lists the cancelled lesson's day (${doneName})`, /, [1-9]\d* lessons?$/.test(doneName ?? ""), doneName ?? "(no such day)");
    const cancelledRow = weekRow(spin, twoWeeksAgo);
    const doneText = (await cancelledRow.innerText().catch(() => "(not listed)")).replace(/\s+/g, " ");
    const struck = await cancelledRow.getByText(/Cal Rose Full/).evaluate((e) => getComputedStyle(e).textDecorationLine).catch(() => "");
    check("coach app: the past lesson is struck through and reads Cancelled",
      /Cal Rose Full/.test(doneText) && /Cancelled/.test(doneText) && struck.includes("line-through"), `${doneText} · ${struck}`);

    await tap(cancelledRow, "the cancelled Rose lesson");
    const sheet = spin.getByRole("dialog");
    await waitForAny(sheet);
    const st = await sheet.innerText();
    check("coach app: opening it says the school cancelled it, why, and that there is nothing to mark",
      st.includes("Cal Rose Full") && /Cancelled by the school/.test(st) && st.includes(REASON) && /Nothing to mark/.test(st) &&
        !/Mark attendance|Edit attendance/.test(st), st.replace(/\s+/g, " ").slice(0, 200));
    await tap(sheet.getByRole("button", { name: "Close", exact: true }), "Close");
    await gotoAuthed(spin, `${EXPO}/classes/${ROSE}/attendance?date=${twoWeeksAgo}`);
    const notice = spin.getByText("This lesson was cancelled", { exact: true });
    let noticeShown = true;
    try {
      await notice.waitFor({ state: "visible", timeout: 15000 });
    } catch {
      noticeShown = false;
    }
    await spin.screenshot({ path: shot("cancel-lesson-coach-notice.png"), fullPage: true });
    const nt = await visibleText(spin);
    check("coach app: the marking screen shows 'This lesson was cancelled' (no permanent spinner)", noticeShown,
      nt.slice(0, 160).replace(/\n/g, " | "));
    check("coach app: the notice names the class and carries the admin's reason",
      /cancelled Cal Rose Full on /.test(nt) && nt.includes(REASON) && !/cancelled this lesson on/.test(nt),
      nt.match(/Your business's admin cancelled.{0,120}/)?.[0] ?? "(no notice detail)");
    check("coach app: a 'Back to class' control is offered",
      (await onTop(spin.getByText("Back to class", { exact: true })).count()) >= 1 && /Back to class/.test(nt));
    check("coach app: no roster or Save is rendered for a cancelled lesson", !SAVE_TEXT.test(nt) && !(await saveOffered(spin)));

    const backed = await pressByText(spin, "Back to class", 0, { optional: true });
    await settles(spin, () => location.pathname === "/schedule");
    await todayText(spin);
    const after = await visibleText(spin);
    check("coach app: 'Back to class' leaves the notice for Today",
      backed && !/This lesson was cancelled/.test(after) && new URL(spin.url()).pathname === "/schedule",
      spin.url());
    const realErrors = spinErrors.filter((m) => !IGNORED_ERRORS.some((s) => m.includes(s)));
    check("no uncaught page errors (coach, cancelled lesson)", realErrors.length === 0, realErrors.join(" || "));
    await sctx.close();

    sql(`UPDATE lesson_sessions SET session_date='${nextWeek}' WHERE class_id='${ROSE}' AND session_date='${twoWeeksAgo}' AND cancellation_reason='${REASON}'`);
    check("DB: the aged cancel is back on next week", rowState() === `cancelled:true:${REASON}`, rowState());
  }

  await page.goto(`${ADMIN}/lessons/${ROSE}/${nextWeek}`, { waitUntil: "networkidle" });
  await page.getByTestId("restore-lesson").waitFor({ timeout: 15000 });
  await page.getByTestId("restore-lesson").click();
  await page.getByTestId("cancel-lesson").waitFor({ timeout: 15000 });
  check("after Restore the banner is gone and Cancel is offered again",
    (await page.getByTestId("lesson-cancelled").count()) === 0 && (await page.getByTestId("cancel-lesson").count()) === 1);
  check("DB: the row is a plain scheduled session again", rowState() === "scheduled:false:", rowState());
  check("DB: one lesson_cancelled and one lesson_restored audit row",
    sql(`SELECT count(*) FILTER (WHERE action='lesson_cancelled') || '/' || count(*) FILTER (WHERE action='lesson_restored') FROM audit_log WHERE entity_type='lesson_session' AND entity_id=(SELECT id FROM lesson_sessions WHERE class_id='${ROSE}' AND session_date='${nextWeek}')`) === "1/1");
} finally {
  try {
    const twoBack = shift(today, -14);
    sql(`UPDATE lesson_sessions SET session_date='${nextWeek}' WHERE class_id='${ROSE}' AND session_date='${twoBack}' AND cancellation_reason='${REASON}' AND NOT EXISTS (SELECT 1 FROM lesson_sessions x WHERE x.class_id='${ROSE}' AND x.session_date='${nextWeek}')`);
    sql(`DELETE FROM audit_log WHERE entity_type='lesson_session' AND entity_id IN (SELECT id FROM lesson_sessions WHERE class_id='${ROSE}' AND session_date='${nextWeek}')`);
    sql(`DELETE FROM lesson_sessions WHERE class_id='${ROSE}' AND session_date='${nextWeek}' AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id = lesson_sessions.id)`);
    check("cleanup: next week's driver-created session row removed", rowState() === "", rowState());
  } catch (e) {
    check("cleanup: next week's driver-created session row removed", false, String(e).slice(0, 120));
  }
  await browser.close();
}

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
