// clock: pinnable
import os from "node:os";
import path from "node:path";
import { launch, loginAdmin, loginExpo, tap, pressByText, visibleText, untilText, pollUntil, todaySg as todaySgLib, ADMIN, fieldSelect, pickOption, settles, openClasses, todayText, pastLessons, onTop, waitForAny, childRow, markChild, saveMarks, saveLabel, sql } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => path.join(SHOT, n);
const results = [];
const check = (l, p, d = "") => {
  results.push(p);
  console.log(`${p ? "PASS" : "FAIL"}  ${l}${d ? ` — ${d}` : ""}`);
};

const KID = `Trial Kid ${Date.now()}`; // clock-real: a unique suffix, not a date
const { browser, page } = await launch();

await loginAdmin(page, "coach@swimsync.test");
await page.goto(`${ADMIN}/trials`);
await settles(page, () => /Set a price for/i.test(document.body.innerText));

let text = await page.evaluate(() => document.body.innerText);
check(
  "the unpriced-category reminder is shown on a fresh business",
  /Set a price for/i.test(text),
  "both default categories start unpriced"
);
check("the reminder names the unpriced class types", /Default Group/i.test(text));
await page.screenshot({ path: shot("trials-01-reminder.png"), fullPage: true });

await tap(page.getByRole("link", { name: "Set trial prices" }), "open Class types from the reminder");
await page.waitForURL("**/settings/class-types", { timeout: 15000 });
await page.getByLabel("New trial price for Default Group").fill("12");
await tap(page.getByRole("button", { name: "Save changes" }), "save the trial price");
await untilText(page, "S$12.00");
text = await page.evaluate(() => document.body.innerText);
check("the saved price is shown", /S\$12\.00/.test(text));
await page.goto(`${ADMIN}/trials`);
await settles(page, () => /Set a price for/i.test(document.body.innerText));
text = await page.evaluate(() => document.body.innerText);
check(
  "and the reminder now names only the remaining unpriced category",
  /Set a price for[^:]*: Default Private\b/i.test(text) && !/Set a price for[^\n]*Default Group/i.test(text),
  "it disappears per-category, not all at once"
);

await tap(page.getByRole("button", { name: "Book a trial", exact: true }), "open the form");
await page.waitForTimeout(600);
const classSelect = fieldSelect(page, "Class");
const lessonSelect = fieldSelect(page, "Lesson");
await pickOption(classSelect, "Saturday Beginners");
await page.waitForTimeout(400);

const dateOptions = await lessonSelect.locator("option").allTextContents();
check(
  "the lesson picker offers only that class's days",
  dateOptions.slice(1).every((d) => /Sat/i.test(d)),
  dateOptions.slice(1, 4).join(" | ")
);

const dateValues = await lessonSelect
  .locator("option")
  .evaluateAll((os) => os.map((o) => o.value));
const todaySg = todaySgLib();
let targetIdx = -1;
for (let i = 1; i < dateValues.length; i++) {
  if (dateValues[i] && dateValues[i] < todaySg) targetIdx = i;
}
check(
  "the picker offers a lesson that has already fallen due",
  targetIdx >= 1,
  `today SGT ${todaySg} · options: ${dateOptions.slice(1, 5).join(" | ")}`
);
if (targetIdx < 1) {
  await browser.close();
  process.exit(1);
}
await lessonSelect.selectOption({ index: targetIdx });
await page.getByPlaceholder("Child's name").fill(KID);
await page.getByPlaceholder(/Parent's phone/i).fill("91234567");
await tap(page.getByRole("button", { name: "Male", exact: true }), "gender");
await tap(page.getByRole("button", { name: "Book the trial", exact: true }), "book");
await untilText(page, KID);

text = await page.evaluate(() => document.body.innerText);
check("the booking is listed on the Trials page", text.includes(KID));
await page.screenshot({ path: shot("trials-02-booked.png"), fullPage: true });

const bookedDate = `${dateOptions[targetIdx]} (${dateValues[targetIdx]})`;

await loginExpo(page, "coach@swimsync.test");
await page.waitForTimeout(1500);
await openClasses(page);
await page.waitForTimeout(1200);
if (!(await pressByText(page, "Saturday Beginners", 0, { optional: true }))) throw new Error("the seed class card was not pressable on the Classes tab");
await page.waitForTimeout(1500);

const roster = await visibleText(page);
check(
  "the class ROSTER does not list the trial child as a regular student",
  !roster.includes(KID),
  "a trial is not an enrolment — they belong to one lesson, not the class"
);

check(
  "the roster no longer says there is nothing to mark",
  !/No lessons to mark yet/i.test(roster),
  "a guest-only class has a lesson; the enrolment head-count is not what decides that"
);
check(
  "the roster offers Mark Attendance for the guest's lesson",
  /Mark Attendance/i.test(roster),
  "gated on activeStudentIds before 2026-08-10, so this rendered nothing"
);
await page.screenshot({ path: shot("trials-03-roster.png"), fullPage: true });

await tap(
  page.getByText(/Mark Attendance[\s\S]*\d{4}/i),
  "roster → Mark Attendance"
);
await untilText(page, KID, { visible: true });
const fromRoster = await visibleText(page);
check(
  "and it opens the lesson the guest is booked for",
  fromRoster.includes(KID),
  "the roster's target must be the date someone is actually due at"
);

const CLASS_ID = sql("SELECT id FROM classes WHERE title = 'Saturday Beginners'");
const guestCard = onTop(page.getByTestId(`lesson-card-${CLASS_ID}-${dateValues[targetIdx]}`));
await tap(onTop(page.locator('a[href="/schedule"]')), "Today tab");
await todayText(page);
await waitForAny(guestCard, { timeout: 30000 }).catch(() => {});

const behindBefore = (await pastLessons(page)).length;
check(
  "Today lists the guest's lesson as not marked before it is marked",
  behindBefore >= 1 && /not marked/.test(await visibleText(page)),
  "the baseline the clear-check below is measured against"
);

check(
  "the trial-only lesson is open for marking on Today",
  (await guestCard.count()) === 1,
  "a class with no enrolled students still has a guest to mark"
);
await untilText(page, KID, { visible: true });
check(
  "the booked child IS on the attendance screen for their own lesson",
  (await childRow(guestCard, KID).count()) === 1,
  "without this the trial is unmarkable and the month never closes"
);
check(
  "and is labelled Trial, not left looking like a regular",
  (await childRow(guestCard, KID).innerText()).split("\n").some((line) => line.trim() === "Trial"),
  "the status the coach picks decides what the family is charged"
);
await page.screenshot({ path: shot("trials-04-coach-marking.png"), fullPage: true });

await markChild(guestCard, KID, "Present");
await page.waitForTimeout(400);
check("Present alone is not enough for a trial: the coach must say free or paid first",
  (await saveLabel(guestCard)).startsWith("Choose free or paid for "), await saveLabel(guestCard));
await markChild(guestCard, KID, "Paid trial");
await saveMarks(guestCard);
await untilText(page, "Attendance saved", { visible: true });
await page.screenshot({ path: shot("trials-05-saved.png"), fullPage: true });
const statusSaved = () => sql(`SELECT coalesce(string_agg(a.status::text, ','), '') FROM attendance a JOIN students s ON s.id = a.student_id WHERE s.full_name = '${KID}'`);
await pollUntil(() => statusSaved() !== "");
check("DB: it is saved as a paid trial", statusSaved() === "trial_paid", statusSaved());

await pollUntil(async () => (await pastLessons(page)).length < behindBefore);
const behindAfter = (await pastLessons(page)).length;
check(
  "marking the guest CLEARS the lesson from the ones not marked",
  behindAfter < behindBefore && (await guestCard.count()) === 0,
  `${behindBefore} → ${behindAfter} · an unmarked booking blocks the month with no override, so this is the only exit`
);
await page.screenshot({ path: shot("trials-06-cleared.png"), fullPage: true });

await browser.close();

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
console.log(`booked lesson: ${bookedDate}`);
console.log(`screenshots: ${SHOT}`);
process.exit(failed ? 1 : 0);
