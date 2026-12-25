// clock: pinnable
import os from "node:os";
import path from "node:path";
import {
  launch, loginAdmin, loginExpo, gotoAuthed, todayText, tap, onTop, waitForAny, pollUntil, untilText, rowIn, sql, todaySg, addDaysIso, sgDayLabel, ADMIN, EXPO,
} from "./lib.mjs";

for (const u of [ADMIN, EXPO]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) {
    console.error(`refusing to run against a non-local URL: ${u}`);
    process.exit(2);
  }
}

const EXPECTED_CHECKS = 14;
const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (name) => path.join(SHOT, `coach-question-${name}.png`);

const id = (tail) => `9b000000-0000-0000-0000-0000000000${tail}`;
const [NO_CHILD, RAINED] = ["e2", "e3"].map(id);
const [SCHOOL, COACH] = ["01", "a1"].map(id);
const MONTH = addDaysIso(`${todaySg().slice(0, 7)}-01`, -1).slice(0, 7);
const SETTING = "coach_question_from";

const results = [];
const check = (label, pass, detail = "") => {
  results.push(!!pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};
const oneLine = (text) => text.replace(/\s+/g, " ").trim();

const answers = () => sql(`
  SELECT coalesce(string_agg(right(lesson_session_id::text, 2) || ':' || was_there || ':' || (answered_by = '${COACH}'), ', ' ORDER BY lesson_session_id), 'none')
    FROM lesson_presence WHERE tenant_id = '${SCHOOL}'`);
const pay = () => sql(`
  SELECT coalesce(string_agg(p.status || ' ' || p.gross_amount || ' for ' ||
           (SELECT coalesce(string_agg(right(i.lesson_session_id::text, 2), '+' ORDER BY i.session_date), 'nothing') FROM coach_payout_items i WHERE i.payout_id = p.id), ', '), 'none')
    FROM coach_payouts p WHERE p.tenant_id = '${SCHOOL}' AND p.period_month = '${MONTH}'`);

const askedFrom = sql(`SELECT value #>> '{}' FROM app_settings WHERE key = '${SETTING}'`);
const askFrom = (iso) => sql(`UPDATE app_settings SET value = to_jsonb('${iso}'::date) WHERE key = '${SETTING}'`);
const putBack = () => { if (askedFrom) askFrom(askedFrom); };
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => {
    putBack();
    process.exit(1);
  });
}

const admin = await launch();
const app = await launch({ mobile: true });

const openPay = async () => {
  await admin.page.goto(`${ADMIN}/wages`, { waitUntil: "networkidle" });
  await admin.page.locator('input[type="month"]').fill(MONTH);
};
const waiting = admin.page.getByRole("region", { name: "Was the coach there?", exact: true });
const calculate = async () => {
  await tap(admin.page.getByRole("button", { name: "Calculate payroll", exact: true }), "Calculate payroll");
  await untilText(admin.page, "Payroll calculated.");
  return rowIn(admin.page.locator("table").filter({ has: admin.page.getByRole("columnheader", { name: "Lessons" }) }), "CoachQuestion Coach");
};
const markPaid = async (row, says) => {
  await tap(row.getByRole("button", { name: "Mark paid", exact: true }), "Mark paid");
  await tap(admin.page.getByRole("button", { name: "Yes, it's paid", exact: true }), "Yes, it's paid");
  await untilText(admin.page, says);
  return (await admin.page.evaluate(() => document.body.innerText)).includes(says);
};

const question = (lesson) => onTop(app.page.getByTestId(`presence-${lesson}`));
const asked = async () => (await onTop(app.page.locator('[data-testid^="presence-"]')).evaluateAll((els) => els.map((e) => e.dataset.testid.slice(-2)))).join(", ") || "none";
const press = async (lesson, word, name, toast) => {
  await tap(question(lesson).getByRole("button", { name }).filter({ hasText: word }), String(word));
  await waitForAny(app.page.getByText(toast, { exact: true })).catch(() => {});
  return (await onTop(app.page.getByText(toast, { exact: true })).count()) === 1;
};

try {
  if (!askedFrom) throw new Error(`${SETTING} is not set, so no coach is ever asked`);
  askFrom(`${MONTH}-01`);
  check("PRECONDITION: nothing is answered and no pay is worked out", answers() === "none" && pay() === "none", `${answers()} · ${pay()}`);

  await loginAdmin(admin.page, "coach-question-owner@swimsync.test");
  await openPay();
  await waitForAny(waiting);
  check("Monthly pay says two lessons wait for an answer",
    oneLine(await waiting.innerText()).includes("2 lessons are waiting for an answer."), oneLine(await waiting.innerText()));
  let row = await calculate();
  check("before the coach answers, only the lesson a child came to is paid", pay() === "draft 60.00 for e1" && (await row.innerText()).includes("S$60.00"), `${pay()} · ${oneLine(await row.innerText())}`);
  const refused = await markPaid(row, "Could not mark paid: Say if the coach was there for 2 lessons first");
  check("and that pay can't be marked paid", refused && pay() === "draft 60.00 for e1", pay());
  await admin.page.screenshot({ path: shot("refused"), fullPage: true });

  await loginExpo(app.page, "coach-question-coach@swimsync.test");
  await gotoAuthed(app.page, `${EXPO}/schedule`);
  await todayText(app.page);
  await waitForAny(question(NO_CHILD));
  check("Today asks about the two lessons no child came to, and not the taught one", (await asked()) === "e2, e3", await asked());
  const words = [oneLine(await question(NO_CHILD).innerText()), oneLine(await question(RAINED).innerText())];
  const lessons = [NO_CHILD, RAINED].map((lesson) => `${sgDayLabel(sql(`SELECT session_date FROM lesson_sessions WHERE id = '${lesson}'`))}, 9:00 AM, CoachQuestion Class`);
  check("each question names its own lesson and says why it is asked",
    words.every((w, i) => w.startsWith(`Were you there for this lesson? ${lessons[i]}`)) && words[0].includes("No child came.") && words[1].includes("It was rained out."), words.join(" | "));
  await app.page.screenshot({ path: shot("asked"), fullPage: true });

  const yes = await press(NO_CHILD, /^Yes$/, /^Yes, I was there: /, "Saved. You are paid for this lesson.");
  await pollUntil(async () => (await asked()) === "e3", 15000);
  check("Yes says the lesson is paid, and takes only that question away", yes && (await asked()) === "e3", `${yes ? "said so" : "no message"} · still asked: ${await asked()}`);
  check("DB: the Yes is saved as the coach's own answer", answers() === "e2:true:true", answers());

  const no = await press(RAINED, /^No$/, /^No, I wasn't there: /, "Saved. You are not paid for this lesson.");
  await pollUntil(async () => (await asked()) === "none", 15000);
  check("No says the lesson is not paid, and no question is left", no && (await asked()) === "none", `${no ? "said so" : "no message"} · still asked: ${await asked()}`);
  check("DB: both answers are saved", answers() === "e2:true:true, e3:false:true", answers());
  await app.page.goto("about:blank");
  const reread = app.page.waitForResponse((res) => new URL(res.url()).pathname === "/rest/v1/rpc/my_presence_questions" && res.request().method() !== "OPTIONS");
  await gotoAuthed(app.page, `${EXPO}/schedule`);
  const told = await (await reread).json();
  await todayText(app.page);
  check("opened again, Today asks nothing", Array.isArray(told) && told.length === 0 && (await asked()) === "none", `${JSON.stringify(told)} · still asked: ${await asked()}`);
  await app.page.screenshot({ path: shot("answered"), fullPage: true });

  await openPay();
  await waitForAny(waiting);
  await untilText(admin.page, "Every lesson is answered.");
  check("Monthly pay says every lesson is answered", oneLine(await waiting.innerText()).includes("Every lesson is answered."), oneLine(await waiting.innerText()));
  row = await calculate();
  check("the pay now counts the Yes, and leaves out the No", pay() === "draft 120.00 for e1+e2" && (await row.innerText()).includes("S$120.00"), `${pay()} · ${oneLine(await row.innerText())}`);
  const paid = await markPaid(row, "Marked paid and frozen.");
  check("and it can be marked paid", paid && pay() === "paid 120.00 for e1+e2" && /Frozen/.test(await row.innerText()), `${pay()} · ${oneLine(await row.innerText())}`);
  await admin.page.screenshot({ path: shot("paid"), fullPage: true });
} catch (e) {
  check("driver ran to completion", false, String(e).split("\n")[0]);
  await admin.page.screenshot({ path: shot("error-admin"), fullPage: true }).catch(() => {});
  await app.page.screenshot({ path: shot("error-app"), fullPage: true }).catch(() => {});
} finally {
  putBack();
  await admin.browser.close();
  await app.browser.close();
  const passed = results.filter(Boolean).length;
  if (results.length !== EXPECTED_CHECKS) console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS} — a check was skipped or added`);
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
  process.exit(results.length > 0 && results.length === EXPECTED_CHECKS && passed === EXPECTED_CHECKS ? 0 : 1);
}
