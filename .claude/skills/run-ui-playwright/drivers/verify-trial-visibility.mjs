// clock: pinnable
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { launch, loginAdmin, loginExpo, tap, rowIn, sgLabel, ADMIN, fieldSelect, pickOption, untilText } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => path.join(SHOT, n);
const results = [];
const check = (l, p, d = "") => {
  results.push(p);
  console.log(`${p ? "PASS" : "FAIL"}  ${l}${d ? ` — ${d}` : ""}`);
};

const sql = (q) =>
  execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -tAc ${JSON.stringify(
      q.replace(/\s+/g, " ").trim()
    )}`,
    { encoding: "utf8" }
  ).trim();

const { browser, page } = await launch({ mobile: true });
await loginExpo(page, "trialvis-parent@swimsync.test");
await page.waitForTimeout(3000);

let text = await page.evaluate(() => document.body.innerText);
await page.screenshot({ path: shot("tv-01-parent.png"), fullPage: true });

check(
  "the parent is told their child has a TRIAL BOOKED",
  /Trial lesson booked/i.test(text),
  "before this the card said the admin would assign them soon — which was false"
);
const trialDayIso = sql(`
  SELECT session_date::text
    FROM trial_bookings
   WHERE student_id = '7d099999-0000-0000-0000-000000000001'
   ORDER BY session_date DESC LIMIT 1`);
const trialDay = sgLabel(trialDayIso, { day: "numeric" });
const trialMon = sgLabel(trialDayIso, { month: "short" });

check(
  "...and WHEN, with the class named",
  /Saturday Beginners/i.test(text) &&
    new RegExp(`${trialDay}\\s+${trialMon}\\w*`, "i").test(text),
  `the only question a family actually has about a trial — expected "${trialDay} ${trialMon}"`
);
check(
  "the misleading 'will assign your child soon' is gone for that child",
  !/will assign your child soon/i.test(text),
  "their lesson is booked; nothing is pending"
);

const coach = await launch({ mobile: true });
await loginExpo(coach.page, "coach@swimsync.test");
await coach.page.waitForTimeout(2500);
await tap(coach.page.getByText("Classes", { exact: true }), "Classes tab");
await coach.page.waitForTimeout(3000);
await tap(
  coach.page.getByTestId("coach-class-card").filter({ hasText: "Saturday Beginners" }).getByText(/View Roster & Sessions/i),
  "open the roster"
);
await coach.page.waitForTimeout(4500);

text = await coach.page.evaluate(() => document.body.innerText);
await coach.page.screenshot({ path: shot("tv-02-coach.png"), fullPage: true });

check(
  "the coach sees a 'Trials coming up' panel",
  /Trials? coming up/i.test(text),
  "both coach screens already queried trial_bookings — nothing was ever rendered"
);
const guestDayIso = sql(`
  SELECT session_date::text
    FROM trial_bookings
   WHERE student_id = '7d099999-0000-0000-0000-000000000002'
   ORDER BY session_date DESC LIMIT 1`);
const guestDay = sgLabel(guestDayIso, { day: "numeric" });
const guestMon = sgLabel(guestDayIso, { month: "short" });
check(
  "...naming the guest and the date",
  /Trialvis Guest/i.test(text) &&
    new RegExp(`${guestDay}\\s+${guestMon}\\w*`, "i").test(text),
  `expected "${guestDay} ${guestMon}" next to the guest`
);
check(
  "the guest is NOT listed among the enrolled students",
  !/Students \(\d+\)[\s\S]{0,400}Trialvis Guest/i.test(text),
  "a guest for one lesson must not read as a weekly student"
);

const admin = await launch();
await loginAdmin(admin.page, "coach@swimsync.test");
await admin.page.goto(`${ADMIN}/unassigned`);
await untilText(admin.page, "Trialvis Plain");

text = await admin.page.evaluate(() => document.body.innerText);
await admin.page.screenshot({ path: shot("tv-03-unassigned.png"), fullPage: true });

check(
  "⚠ a child with an UPCOMING trial is NOT offered for assignment",
  !/Trialvis Mine/i.test(text) && !/Trialvis Guest/i.test(text),
  "Assign inserts an ACTIVE ENROLMENT — expected every week, blocks invoicing"
);
check(
  "⚠ a child whose trial has PASSED is still listed",
  /Trialvis Pasttrial/i.test(text),
  "that is the real decision point: did they convert?"
);
check(
  "a child with no trial at all is unaffected",
  /Trialvis Plain/i.test(text),
  "the control — this page must not start hiding ordinary children"
);

const before = sql("SELECT count(*) FROM student_class_enrolments");

sql(`INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by)
     SELECT '70000000-0000-0000-0000-000000000001','7d099999-0000-0000-0000-000000000004',
            c.id, app_today()
                  + (6 - EXTRACT(DOW FROM app_today())::int + 7) % 7
                  + CASE WHEN EXTRACT(DOW FROM app_today())::int = 6 THEN 7 ELSE 0 END,
            c.category_id,'c0000000-0000-0000-0000-000000000001'
       FROM classes c WHERE c.title = 'Saturday Beginners'
        AND c.tenant_id = '70000000-0000-0000-0000-000000000001'`);
console.log("booked a trial for Trialvis Plain WITHOUT reloading the admin page");

await tap(
  (await rowIn(admin.page.locator("table"), "Trialvis Plain")).getByRole("button", { name: /^Assign/i }),
  "assign the now-booked child from the stale list"
);
await admin.page.waitForTimeout(700);
await pickOption(fieldSelect(admin.page, "Select Coach"), "Coach Marcus");
await pickOption(fieldSelect(admin.page, "Select Class"), "Saturday Beginners");
await admin.page.waitForTimeout(400);
await tap(
  admin.page.getByRole("button", { name: "Confirm Assignment", exact: true }),
  "confirm assign (first press)"
);
await admin.page.waitForTimeout(2500);

text = await admin.page.evaluate(() => document.body.innerText);
await admin.page.screenshot({ path: shot("tv-04-guard.png"), fullPage: true });

check(
  "⚠ the guard REFUSES the first press and explains the consequence",
  /already has a trial booked/i.test(text) && /every week/i.test(text),
  "a page loaded before the booking still offers the harmful action"
);
check(
  "⚠ and NOTHING was enrolled",
  sql("SELECT count(*) FROM student_class_enrolments") === before,
  "a guard that warns after writing is not a guard"
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} checks passed`);
await browser.close();
await coach.browser.close();
await admin.browser.close();
process.exit(passed === results.length ? 0 : 1);
