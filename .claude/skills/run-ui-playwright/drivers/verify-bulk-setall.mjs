// clock: pinnable
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { launch, loginExpo, tap, sgLabel, installDerivedClock, unmarkedOnMarking, EXPO, pollUntil, untilText, todayText, openCard, pastLessons, markChild, saveMarks, saveLabel, onTop } from "./lib.mjs";

const sql = (q) =>
  execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -tAc ${JSON.stringify(
      q.replace(/\s+/g, " ").trim()
    )}`,
    { encoding: "utf8" }
  ).trim();

const [markedIso, missingIso] = sql(`
  SELECT to_char(ls.session_date,'YYYY-MM-DD')
      || '|' || to_char(ls.session_date + 7,'YYYY-MM-DD')
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
   WHERE c.title = 'Saturday Beginners'
   ORDER BY ls.session_date DESC LIMIT 1`).split("|");
const missingLabel = sgLabel(missingIso, { day: "numeric", month: "short" });

const TODAY_SGT = new Date(`${missingIso}T04:00:00Z`);
TODAY_SGT.setUTCDate(TODAY_SGT.getUTCDate() + 4);
const todayIso = TODAY_SGT.toISOString().slice(0, 10);
console.log(`scenario: marked ${markedIso}, missing ${missingIso} ("${missingLabel}")`);
const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (name) => path.join(SHOT, name);

const results = [];
function check(label, pass, detail = "") {
  results.push({ label, pass });
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}

const { browser } = await launch();

const coachCtx = await browser.newContext({
  viewport: { width: 420, height: 900 },
  isMobile: true,
  hasTouch: true,
  timezoneId: "Asia/Singapore",
});
await installDerivedClock(coachCtx, TODAY_SGT);
const coach = await coachCtx.newPage();

const dialogs = [];
coach.on("dialog", (d) => {
  dialogs.push(d.message());
  d.accept().catch(() => {});
});

await loginExpo(coach, "coach@swimsync.test", "password123");
await coach.waitForTimeout(3000);

const CLASS_ID = sql("SELECT id FROM classes WHERE title = 'Saturday Beginners'");
const ANA = "Ana Tan";
const marksSaved = () => sql(`
  SELECT coalesce(string_agg(DISTINCT a.status::text, ','), '') || '/' || count(*) FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
   WHERE ls.class_id = '${CLASS_ID}' AND ls.session_date = DATE '${missingIso}'`);
const sessionState = () => sql(`
  SELECT count(*) || '/' || count(cancelled_at) FROM lesson_sessions
   WHERE class_id = '${CLASS_ID}' AND session_date = DATE '${missingIso}'`);

async function openMissingSaturday() {
  await coach.goto(`${EXPO}/schedule`);
  await todayText(coach);
  const card = await openCard(coach, CLASS_ID, missingIso);
  await untilText(coach, "Mark all 2 children to save", { visible: true });
  return card;
}
const choose = (card, name) => tap(card.getByRole("button", { name, exact: true }), name);

let card = await openMissingSaturday();
let text = await card.innerText();
check(`The ${missingLabel} lesson opens with both students`, /Ana Tan/.test(text) && /Ben Tan/.test(text) && text.includes(missingLabel));
check("Both students start unmarked", (await unmarkedOnMarking(card)) === 2);

await markChild(card, ANA, "Present");
await coach.waitForTimeout(400);
await coach.screenshot({ path: shot("setall-menu-open.png"), fullPage: true });
check("The card asks what happened: It ran, Rained out or Cancelled", /It ran/.test(text) && /Rained out/.test(text) && /Cancelled/.test(text));

const beforeCancel = dialogs.length;
await choose(card, "Cancelled");
await coach.waitForTimeout(700);
text = await card.innerText();
check("Cancelled over a student already marked: the card says who it covers and that nothing is saved yet",
  dialogs.length === beforeCancel && /All 2 children: cancelled/.test(text) && /Not saved/.test(text) && marksSaved() === "/0",
  text.replace(/\s+/g, " "));
check("The Save button names the change", (await saveLabel(card)) === "Save: cancelled", await saveLabel(card));
const rowsShown = () => card.locator('[data-testid^="child-row-"]').count();
check("While Cancelled is chosen no student can be marked on their own", (await rowsShown()) === 0, `${await rowsShown()} student row(s) shown`);
await choose(card, "It ran");
check("It ran brings back the mark already made, and only that one",
  (await unmarkedOnMarking(card)) === 1 && (await saveLabel(card)) === "Mark Ben to save", await saveLabel(card));

card = await openMissingSaturday();
check(`Reopened ${missingLabel} is fresh again (nothing was saved)`,
  (await unmarkedOnMarking(card)) === 2 && marksSaved() === "/0", marksSaved());

const beforeRain = dialogs.length;
await choose(card, "Rained out");
await coach.waitForTimeout(700);
check("No confirm dialog on an all-unmarked lesson", dialogs.length === beforeRain);
check("One tap set every student to Rained out",
  (await rowsShown()) === 0 && /All 2 children: rained out/.test(await card.innerText()) && (await saveLabel(card)) === "Save: rained out");
await coach.screenshot({ path: shot("setall-cancelled-rain.png"), fullPage: true });

await saveMarks(card);
await pollUntil(() => marksSaved() === "cancelled_rain/2");
check("DB: Rained out is saved as cancelled_rain for both, and the lesson itself is not cancelled",
  marksSaved() === "cancelled_rain/2" && sessionState() === "1/0", `${marksSaved()} · sessions ${sessionState()}`);
await coach.goto(`${EXPO}/schedule`);
text = await todayText(coach);
check(`After bulk save, ${missingLabel} clears the unmarked backlog`,
  !(await pastLessons(coach, todayIso)).some((l) => l.classId === CLASS_ID && l.iso === missingIso) && !/not marked/.test(text));

await coach.goto(`${EXPO}/classes/${CLASS_ID}/attendance?date=${missingIso}`);
await untilText(coach, "Save: rained out", { visible: true });
await choose(onTop(coach.getByTestId("mark-attendance-roster")), "Cancelled");
await saveMarks(coach);
await pollUntil(() => marksSaved() === "cancelled_coach/2");
check("DB: changed to Cancelled, it is saved as cancelled_coach for both",
  marksSaved() === "cancelled_coach/2" && sessionState() === "1/0", `${marksSaved()} · sessions ${sessionState()}`);

await browser.close();

const failed = results.filter((r) => !r.pass).length;
console.log(`\n=== ${results.length - failed}/${results.length} checks passed ===`);
console.log(`screenshots: ${SHOT}`);
process.exit(failed ? 1 : 0);
