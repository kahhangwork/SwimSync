// clock: pinnable
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { launch, loginAdmin, loginExpo, gotoAuthed, tap, waitForAny, rowIn, dumpText, visibleText, pressByText, sgLabel, todaySg, ADMIN, EXPO, rowAction, untilText, settles, onTop } from "./lib.mjs";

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

async function pressAfterDone(pg, pattern, { first = false } = {}) {
  const n = await pg.evaluate(({ source, first }) => {
    const re = new RegExp(source);
    const leaves = [...document.querySelectorAll("*")].filter((e) => e.children.length === 0);
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const done = leaves.find((e) => e.textContent.trim() === "Done" && vis(e));
    if (!done) return 0;
    const hits = leaves.filter((e) =>
      vis(e) && re.test(e.textContent.trim()) &&
      (done.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING));
    if (hits.length === 1 || (first && hits.length > 1)) {
      const t = hits[0].parentElement;
      const o = { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0 };
      t.dispatchEvent(new PointerEvent("pointerdown", o));
      t.dispatchEvent(new PointerEvent("pointerup", o));
      t.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    }
    return hits.length;
  }, { source: pattern.source, first });
  console.log(`pressed after DONE: ${pattern} (${n} match${n === 1 ? "" : "es"})`);
  return n;
}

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
  await gotoAuthed(coach, `${EXPO}/schedule`);
  await untilText(coach, "Today ·");
  await tap(coach.getByTestId("week-next"), "week-next");
  await untilText(coach, "Next week", { visible: true });
  const sgOpts = (o) => sgLabel(nextWeek, o);
  const dayHeader = new RegExp(`^${sgOpts({ weekday: "short" })}\\w*,? ${sgOpts({ day: "numeric" })} ${sgOpts({ month: "short" })}\\w*$`);
  await settles(coach, (source) => {
    const re = new RegExp(source);
    return [...document.querySelectorAll("*")].some((e) => {
      const r = e.getBoundingClientRect();
      return e.children.length === 0 && r.width > 0 && r.height > 0 && re.test(e.textContent.trim());
    });
  }, dayHeader.source);
  const header = onTop(coach.getByText(dayHeader));
  const headerCount = await header.count();
  check(`coach app: next week's COMING UP lists the fixture's day (${dayHeader})`, headerCount === 1, `matched ${headerCount}`);
  if (headerCount === 1) {
    await tap(header, "expand the coming-up day");
    await untilText(coach, "Cancelled by your admin", { visible: true });
  }
  const t = await dumpText(coach, 6000);
  await coach.screenshot({ path: shot("cancel-lesson-coach.png"), fullPage: true });
  check("coach app: next week's Rose card reads 'Cancelled by your admin'",
    /Next week/.test(t) && /Cal Rose Full/.test(t) && /Cancelled by your admin/.test(t),
    t.match(/.{0,60}Cancelled by your admin.{0,20}/)?.[0] ?? "(no 'Cancelled by your admin' text)");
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
    await gotoAuthed(spin, `${EXPO}/schedule`);
    await untilText(spin, "Today ·");
    await tap(spin.getByTestId("week-prev"), "week-prev");
    await untilText(spin, "Last week", { visible: true });
    await tap(spin.getByTestId("week-prev"), "week-prev (2 weeks back)");
    await settles(spin, () => {
      const shown = [...document.querySelectorAll("*")].filter((e) => {
        const r = e.getBoundingClientRect();
        return e.children.length === 0 && r.width > 0 && r.height > 0;
      }).map((e) => e.textContent.trim());
      return shown.includes("Back to this week") && !shown.includes("Last week");
    });

    const sg2 = (o) => sgLabel(twoWeeksAgo, o);
    const doneHeader = new RegExp(`^${sg2({ weekday: "short" })}\\w*,? ${sg2({ day: "numeric" })} ${sg2({ month: "short" })}\\w*$`);
    await settles(spin, (source) => {
      const re = new RegExp(source);
      return [...document.querySelectorAll("*")].some((e) => {
        const r = e.getBoundingClientRect();
        return e.children.length === 0 && r.width > 0 && r.height > 0 && re.test(e.textContent.trim());
      });
    }, doneHeader.source);
    const doneHits = await pressAfterDone(spin, doneHeader);
    const expanded = doneHits === 1;
    check(`coach app: two weeks back, DONE lists the cancelled lesson's day (${doneHeader})`, expanded,
      `matched ${doneHits} under DONE`);
    await spin.waitForTimeout(1500);
    const doneText = await visibleText(spin);
    check("coach app: the DONE card is struck 'Cancelled by your admin'",
      /Cal Rose Full/.test(doneText) && /Cancelled by your admin/.test(doneText),
      doneText.match(/.{0,40}Cancelled by your admin/)?.[0] ?? "(not listed)");

    const opened = (await pressAfterDone(spin, /^Cal Rose Full$/, { first: true })) >= 1;
    check("coach app: tapped the cancelled Rose card", opened);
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
    check("coach app: no roster or Save is rendered for a cancelled lesson", !/Save Attendance/i.test(nt));

    const backed = await pressByText(spin, "Back to class", 0, { optional: true });
    await settles(spin, () => {
      const shown = [...document.querySelectorAll("*")].filter((e) => {
        const r = e.getBoundingClientRect();
        return e.children.length === 0 && r.width > 0 && r.height > 0;
      }).map((e) => e.textContent.trim());
      return shown.includes("Done") && !shown.some((t) => t.includes("This lesson was cancelled"));
    });
    const after = await visibleText(spin);
    check("coach app: 'Back to class' leaves the notice for Schedule",
      backed && !/This lesson was cancelled/.test(after) && /\nDone\n/.test(after),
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
