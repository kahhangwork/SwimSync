// clock: pinnable
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { launch, loginExpo, loginAdmin, sgLabel, sgDayLabel, installDerivedClock, ADMIN, EXPO, settles, pollUntil, untilText, todayText, openCard, pastLessons, markChild, saveMarks } from "./lib.mjs";
import { generateButton, pickBillingMonth } from "./billing-month.mjs";

const sql = (q) =>
  execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -tAc ${JSON.stringify(
      q.replace(/\s+/g, " ").trim()
    )}`,
    { encoding: "utf8" }
  ).trim();

const [markedIso, missingIso, next1Iso, next2Iso] = sql(`
  SELECT to_char(ls.session_date,     'YYYY-MM-DD')
      || '|' || to_char(ls.session_date + 7, 'YYYY-MM-DD')
      || '|' || to_char(ls.session_date + 14,'YYYY-MM-DD')
      || '|' || to_char(ls.session_date + 21,'YYYY-MM-DD')
    FROM lesson_sessions ls
    JOIN classes c ON c.id = ls.class_id
   WHERE c.title = 'Saturday Beginners'
   ORDER BY ls.session_date DESC LIMIT 1`).split("|");
const DAY_MON = { day: "numeric", month: "short" };
const MISSING = sgLabel(missingIso, DAY_MON);
const MARKED_ROW = sgDayLabel(markedIso);
const NEXT_1 = sgLabel(next1Iso, DAY_MON);
const NEXT_2 = sgLabel(next2Iso, DAY_MON);

const TODAY_SGT = new Date(`${missingIso}T00:30:00Z`);
do TODAY_SGT.setUTCDate(TODAY_SGT.getUTCDate() + 1);
while (TODAY_SGT.toISOString().slice(0, 7) === missingIso.slice(0, 7) || TODAY_SGT - new Date(`${missingIso}T00:30:00Z`) < 4 * 24 * 60 * 60 * 1000);
console.log(`scenario: missing "${MISSING}", marked "${MARKED_ROW}", future "${NEXT_1}"/"${NEXT_2}"`);

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (name) => path.join(SHOT, name);

const results = [];
function check(label, pass, detail = "") {
  results.push({ label, pass });
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}

const { browser } = await launch();

const adminCtx = await browser.newContext({
  viewport: { width: 1280, height: 1000 },
  timezoneId: "Asia/Singapore",
});
await installDerivedClock(adminCtx, TODAY_SGT);
const admin = await adminCtx.newPage();
await loginAdmin(admin, "coach@swimsync.test", "password123");

async function openCoverageModal() {
  await admin.goto(`${ADMIN}/invoices`);
  await pickBillingMonth(admin, missingIso.slice(0, 7));
  await admin.waitForTimeout(500);
  await generateButton(admin).click();
  await settles(admin, () => /lessons marked|fully\s+marked/.test(document.body.innerText));
  return admin.innerText("body");
}

let adminText = await openCoverageModal();
await admin.screenshot({ path: shot("admin-modal-gap.png"), fullPage: true });

check("Admin modal warns lessons are unmarked", /no attendance marked/i.test(adminText));
check("Admin modal reports 1 of 2 lessons marked", /1 of 2 lessons marked/.test(adminText));
check("Admin modal names the missing date", new RegExp(`Missing:.*${MISSING}`).test(adminText));
const usableButtons = () => admin.locator("div.fixed.inset-0.z-50 button:enabled").evaluateAll((buttons) =>
  buttons.map((b) => b.getAttribute("aria-label") ?? b.innerText.trim()).sort().join(", "));
const whileUnmarked = await usableButtons();
check("Nothing in the dialog can generate while a lesson is unmarked — the block is hard (§8a)",
  whileUnmarked === "Cancel, Dismiss", whileUnmarked);
check("Future Saturdays are not reported as gaps",
  !new RegExp(`${NEXT_1}|${NEXT_2}`).test(adminText));

const coachCtx = await browser.newContext({
  viewport: { width: 420, height: 900 },
  isMobile: true,
  hasTouch: true,
  timezoneId: "Asia/Singapore",
});
await installDerivedClock(coachCtx, TODAY_SGT);
const coach = await coachCtx.newPage();
coach.on("dialog", (d) => d.accept());
await loginExpo(coach, "coach@swimsync.test", "password123");
await coach.waitForTimeout(3000);

let text = await todayText(coach);
const CLASS_ID = sql("SELECT id FROM classes WHERE title = 'Saturday Beginners'");
const todayIso = TODAY_SGT.toISOString().slice(0, 10);
const backlog = async () => (await pastLessons(coach, todayIso)).map((l) => `${l.classId}@${l.iso}`).join(", ") || "(none)";
await coach.screenshot({ path: shot("coach-today-backlog.png"), fullPage: true });
check("Today lists one unmarked lesson",
  /(^|\n)1 lesson from Saturday not marked\n/.test(text) && (await backlog()) === `${CLASS_ID}@${missingIso}`, await backlog());
check("Backlog names the forgotten Saturday", new RegExp(MISSING).test(text));
check("Backlog omits the already-marked Saturday", !new RegExp(MARKED_ROW).test(text));

const card = await openCard(coach, CLASS_ID, missingIso);
await untilText(coach, "Mark all 2 children to save", { visible: true });
text = await card.innerText();
check("The backlog lesson is marked where it is listed, at that date",
  text.includes(MISSING) && new URL(coach.url()).pathname === "/schedule", coach.url());
check("Enrolled students are listed", /Ana Tan/.test(text) && /Ben Tan/.test(text));

await markChild(card, "Ana Tan", "Present");
await markChild(card, "Ben Tan", "Present");
await coach.waitForTimeout(500);
await saveMarks(card);
await pollUntil(() => sql(`
  SELECT count(*) > 0 FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id
   WHERE c.title = 'Saturday Beginners' AND ls.session_date = DATE '${missingIso}'`) === "t");

await coach.goto(`${EXPO}/schedule`);
text = await todayText(coach);
await coach.screenshot({ path: shot("coach-today-cleared.png"), fullPage: true });
check("Backlog clears once marked", !/not marked/.test(text) && (await backlog()) === "(none)", await backlog());

adminText = await openCoverageModal();
await admin.screenshot({ path: shot("admin-modal-clear.png"), fullPage: true });
const onceMarked = await usableButtons();
check("Admin modal reports all-clear once marked, and Generate can be pressed",
  /fully marked/.test(adminText) && onceMarked === "Cancel, Dismiss, Yes, generate", onceMarked);

await browser.close();

const failed = results.filter((r) => !r.pass).length;
console.log(`\n=== ${results.length - failed}/${results.length} checks passed ===`);
console.log(`screenshots: ${SHOT}`);
process.exit(failed ? 1 : 0);
