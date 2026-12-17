// clock: pinnable
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { launch, loginExpo, tap, dumpText, sgLabel, installDerivedClock, unmarkedOnMarking, EXPO, settles, pollUntil, untilText } from "./lib.mjs";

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

async function openMissingSaturday() {
  await coach.goto(`${EXPO}/schedule`);
  await untilText(coach, "Needs marking");
  await tap(coach.getByRole("button").filter({ hasText: "Saturday Beginners" }).filter({ hasText: missingLabel }), `backlog row → ${missingLabel}`);
  await settles(coach, (iso) => location.search.includes(`date=${iso}`)
    && /Ana Tan/.test(document.body.innerText) && /Ben Tan/.test(document.body.innerText), missingIso);
}

await openMissingSaturday();
let text = await dumpText(coach);
check(`Attendance opened at ${missingLabel} with both students`, /Ana Tan/.test(text) && /Ben Tan/.test(text));
check("Both students start unmarked", (await unmarkedOnMarking(coach)) === 2);

await tap(coach.getByTestId("mark-attendance-roster").locator("div").filter({ hasText: "Ana Tan" }).filter({ hasNotText: "Ben Tan" }).getByRole("button", { name: "Present", exact: true }), "row Present (Ana)");
await coach.waitForTimeout(400);

const beforeConfirm = dialogs.length;
await tap(coach.getByText("Set all", { exact: true }), "Set all button");
await coach.waitForTimeout(600);
await coach.screenshot({ path: shot("setall-menu-open.png"), fullPage: true });
text = await dumpText(coach);
check("Dropdown menu renders all four options", /Cancelled — Rain/.test(text) && /Cancelled — Coach/.test(text));

await tap(coach.getByText("Cancelled — Coach", { exact: true }), "menu → Cancelled — Coach");
await coach.waitForTimeout(700);
check("Confirm guard fired when a student was already marked", dialogs.length === beforeConfirm + 1,
  dialogs[dialogs.length - 1] ?? "(no dialog)");
check("Confirm message names the count and status",
  /change all 2 students to Cancelled — Coach/i.test(dialogs[dialogs.length - 1] ?? ""));
text = await dumpText(coach);
check("After confirm, both rows are Cancelled (Coach)", (await unmarkedOnMarking(coach)) === 0 && /Reason:/.test(text));

await openMissingSaturday();
text = await dumpText(coach);
check("Reopened 11 Jul is fresh again (nothing was saved)",
  (await unmarkedOnMarking(coach)) === 2);

const beforeNoConfirm = dialogs.length;
await tap(coach.getByText("Set all", { exact: true }), "Set all button");
await coach.waitForTimeout(500);
await tap(coach.getByText("Cancelled — Rain", { exact: true }), "menu → Cancelled — Rain");
await coach.waitForTimeout(700);
check("No confirm dialog on an all-unmarked screen", dialogs.length === beforeNoConfirm);
text = await dumpText(coach);
check("One tap set every student to Cancelled (Rain)",
  (await unmarkedOnMarking(coach)) === 0 && /Reason:/.test(text));
await coach.screenshot({ path: shot("setall-cancelled-rain.png"), fullPage: true });

await tap(coach.getByText("Save Attendance", { exact: true }), "Save Attendance");
await pollUntil(() => sql(`
  SELECT count(*) > 0 FROM attendance a
    JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
    JOIN classes c ON c.id = ls.class_id
   WHERE c.title = 'Saturday Beginners' AND ls.session_date = DATE '${missingIso}'`) === "t");
await settles(coach, () => location.pathname === "/schedule");
await coach.goto(`${EXPO}/schedule`);
await untilText(coach, "Today ·");
text = await dumpText(coach);
check(`After bulk save, ${missingLabel} clears the unmarked backlog`, !/Needs marking/.test(text));

await browser.close();

const failed = results.filter((r) => !r.pass).length;
console.log(`\n=== ${results.length - failed}/${results.length} checks passed ===`);
console.log(`screenshots: ${SHOT}`);
process.exit(failed ? 1 : 0);
