// clock: pinnable
import os from "node:os";
import path from "node:path";
import { launch, loginAdmin, loginExpo, gotoAuthed, tap, sgLabel, todaySg, ADMIN, EXPO, fieldSelect, untilText, openParent, onTop } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => path.join(SHOT, n);
const results = [];
const check = (l, p, d = "") => {
  results.push(p);
  console.log(`${p ? "PASS" : "FAIL"}  ${l}${d ? ` — ${d}` : ""}`);
};

const KID = "Makeupvis Kid";
const HOST_ID = "7e0c1a55-0000-0000-0000-000000000002";
const HOST_TITLE = "Makeup Host Saturday";
const HOME_TITLE = "Makeup Home Sunday";

const BOOK_ISO = todaySg();
const BOOK_LABEL = sgLabel(BOOK_ISO);

const { browser, page } = await launch();

await loginAdmin(page, "coach@swimsync.test");
await page.goto(`${ADMIN}/makeups`);
await untilText(page, "Book a make-up");

let text;
check("the Make-ups page renders",
  (await page.getByRole("heading", { level: 1, name: "Make-ups", exact: true }).count()) === 1);
await page.screenshot({ path: shot("makeups-01-page.png"), fullPage: true });

await tap(page.getByRole("button", { name: "Book a make-up", exact: true }), "open the form");
await page.waitForTimeout(600);

const kidSearch = page.getByPlaceholder("Search by child or class…");
await kidSearch.fill("makeup home");
await untilText(page, KID);
const resultRow = page.getByRole("button", { name: new RegExp(KID) });
check(
  "searching by the CLASS name finds the child, class shown beside the name",
  await resultRow.isVisible().catch(() => false)
);
await tap(resultRow, "pick the child from the results");
await page.waitForTimeout(400);
let formText = await page.evaluate(() => document.body.innerText);
check(
  "the chosen child is shown with their home class and a Change control",
  formText.includes(KID) && formText.includes(HOME_TITLE) && /Change/.test(formText)
);

const hostSelect = fieldSelect(page, "Class to join");
const lessonSelect = fieldSelect(page, "Lesson");
const classOptions = await hostSelect.locator("option").allTextContents();
check(
  "the class list offers the same-category hosts and EXCLUDES the child's own class",
  classOptions.some((o) => o.includes(HOST_TITLE)) &&
    !classOptions.some((o) => o.includes(HOME_TITLE)),
  classOptions.slice(1).join(" | ")
);
const hostIdx = classOptions.findIndex((o) => o.includes(HOST_TITLE));
await hostSelect.selectOption({ index: hostIdx });
await page.waitForTimeout(400);

const norm = (s) => s.replace(/\s+/g, " ").trim();
const dateOptions = await lessonSelect.locator("option").allTextContents();
check(
  "the lesson picker offers the host's days PLUS today's off-schedule extra",
  dateOptions
    .slice(1)
    .every((d) => /Sat/i.test(d) || norm(d) === norm(BOOK_LABEL)),
  dateOptions.slice(1, 4).join(" | ")
);
const pickIdx = dateOptions.findIndex((d) => norm(d) === norm(BOOK_LABEL));
check(
  "today's extra lesson is among the offered dates",
  pickIdx >= 1,
  `looked for "${BOOK_LABEL}" in: ${dateOptions.slice(1, 5).join(" | ")}`
);
await lessonSelect.selectOption({ index: pickIdx });
await tap(page.getByRole("button", { name: "Book the make-up", exact: true }), "book");
await untilText(page, "Booked");

text = await page.evaluate(() => document.body.innerText);
check("the booking appears under Upcoming", text.includes(KID));
check("and reads Booked", /\bBooked\b/.test(text));
await page.screenshot({ path: shot("makeups-02-booked.png"), fullPage: true });

await tap(page.getByRole("button", { name: "Book a make-up", exact: true }), "reopen the form");
await page.waitForTimeout(600);
await page.getByPlaceholder("Search by child or class…").fill("makeupvis");
await page.waitForTimeout(400);
await tap(page.getByRole("button", { name: new RegExp(KID) }), "pick by name");
await page.waitForTimeout(400);
await hostSelect.selectOption({ index: hostIdx });
await page.waitForTimeout(400);
await lessonSelect.selectOption({ index: pickIdx });
await tap(page.getByRole("button", { name: "Book the make-up", exact: true }), "book the same slot again");
await untilText(page, "already booked into that lesson");
text = await page.evaluate(() => document.body.innerText);
check(
  "booking the same slot twice surfaces the RPC's own sentence",
  /already booked into that lesson/i.test(text)
);

await loginExpo(page, "coach@swimsync.test");
await gotoAuthed(page, `${EXPO}/(coach)/classes/${HOST_ID}/roster`);
await page.waitForTimeout(1500);

const roster = await page.evaluate(() => document.body.innerText);
check(
  "the host class roster shows a Make-ups coming up panel naming the guest",
  /Make-ups? coming up/.test(roster) && roster.includes(KID),
  "the guest's NAME rendering is the widened coach_serves_student() working"
);
check(
  "the guest is NOT counted as a member of the host class",
  /Students \(0\)/.test(roster),
  "the host has no enrolled students; a guest must not become one"
);
await page.screenshot({ path: shot("makeups-03-coach-roster.png"), fullPage: true });

await gotoAuthed(page, `${EXPO}/(coach)/classes/${HOST_ID}/attendance?date=${BOOK_ISO}`);
await page.waitForTimeout(1500);
const marking = await page.evaluate(() => document.body.innerText);
check(
  "the guest IS on the marking screen for the booked lesson",
  marking.includes(KID),
  "without this the make-up is unmarkable and the month never closes"
);
check("and is labelled Make-up", /Make-up/.test(marking));
await page.screenshot({ path: shot("makeups-04-coach-marking.png"), fullPage: true });

await browser.close();

const second = await launch();
await loginExpo(second.page, "makeupvis-parent@swimsync.test");
const home = await openParent(second.page, "Lessons");
check(
  "the parent's Lessons page lists the make-up",
  home.split("\n").some((line) => line.includes("Make-up, ") && line.includes(HOST_TITLE)),
  "an RLS gap here would render blank, not error"
);
check(
  "and the weekly class block still stands beside it",
  (await onTop(second.page.locator('[data-testid^="next-"]')).allInnerTexts()).some((t) => /Sun/.test(t) && !/Make-up/.test(t)),
  "a make-up is IN ADDITION to the class, not instead of it"
);
await second.page.screenshot({ path: shot("makeups-05-parent-home.png"), fullPage: true });
await second.browser.close();

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
console.log(`booked: ${BOOK_ISO} (today's off-schedule extra lesson)`);
console.log(`screenshots: ${SHOT}`);
process.exit(failed ? 1 : 0);
