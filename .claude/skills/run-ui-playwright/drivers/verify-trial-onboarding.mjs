// clock: pinnable
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { launch, loginExpo, loginAdmin, tap, gotoAuthed, rowIn, ADMIN, EXPO, untilText, pollUntil, settles, waitForAny } from "./lib.mjs";
import { generateButton } from "./billing-month.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (name) => path.join(SHOT, name);
const results = [];
const check = (label, pass, detail = "") => {
  results.push({ pass });
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

function sql(q) {
  return execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -tAc ${JSON.stringify(q)}`,
    { encoding: "utf8" }
  ).trim();
}

const WALK_IN = "Fixture Walkin";
const FROM_WALKIN_LESSON = `FROM lesson_sessions ls JOIN attendance a ON a.lesson_session_id = ls.id JOIN students s ON s.id = a.student_id WHERE s.full_name = '${WALK_IN}'`;
const CLASS_ID = sql(`SELECT ls.class_id ${FROM_WALKIN_LESSON}`);
const LESSON_DATE = sql(`SELECT ls.session_date ${FROM_WALKIN_LESSON}`);

if (!CLASS_ID || !LESSON_DATE) {
  console.error(
    `\nDRIVER ABORTED: no lesson found for "${WALK_IN}".` +
      `\nLoad fixtures-trial-onboarding.sql first — without it every check below` +
      `\nwould pass or fail for reasons that have nothing to do with the product.`
  );
  process.exit(1);
}
console.log({ WALK_IN, CLASS_ID, LESSON_DATE });

const { browser, page } = await launch();

await loginExpo(page, "coach@swimsync.test");
await page.waitForTimeout(1500);
await gotoAuthed(page, `${EXPO}/(coach)/classes/${CLASS_ID}/attendance?date=${LESSON_DATE}`);
await untilText(page, WALK_IN);

const rosterText = await page.evaluate(() => document.body.innerText);
await page.screenshot({ path: shot("trial-01-coach-roster.png"), fullPage: true });
check(
  "the trial walk-in is on the roster of the lesson that marked them",
  rosterText.includes(WALK_IN),
  rosterText.includes(WALK_IN)
    ? ""
    : "a closed trial enrolment must not hide them from the screen that marked them"
);

await loginAdmin(page, "coach@swimsync.test");
await page.goto(`${ADMIN}/students`);
await settles(page, (kid) => document.body.innerText.includes(kid) && /No parent account/i.test(document.body.innerText), WALK_IN);

const studentsText = await page.evaluate(() => document.body.innerText);
check("the walk-in is listed on the admin Students page", studentsText.includes(WALK_IN));
check(
  "and their own row is flagged as having no parent account",
  /No parent account/i.test(await (await rowIn(page.locator("table"), WALK_IN)).innerText())
);
check(
  "the unclaimed filter is offered with a count",
  /No parent account \(\d+\)/.test(studentsText)
);
await page.screenshot({ path: shot("trial-02-admin-students.png"), fullPage: true });

await page.goto(`${ADMIN}/invoices`);
await waitForAny(page.getByTestId("billing-months"));

await tap(generateButton(page), "generate");
await page.waitForTimeout(1500);

const confirmBtn = page.getByRole("button", { name: "Yes, generate", exact: true });
if (await confirmBtn.count()) {
  await tap(confirmBtn, "confirm generation");
  await pollUntil(() => sql(`SELECT count(*) FROM billing_runs WHERE tenant_id = '70000000-0000-0000-0000-000000000001' AND billing_month = '${LESSON_DATE.slice(0, 7)}' AND unclaimed_billable > 0`) === "1");
  await untilText(page, WALK_IN);
}

const genText = await page.evaluate(() => document.body.innerText);
await page.screenshot({ path: shot("trial-03-admin-generate.png"), fullPage: true });

const named = genText.includes(WALK_IN);
const explained = /no parent account to bill|have no parent account/i.test(genText);
check(
  "RISK 5: generation reports the unclaimed child BY NAME",
  named,
  named ? "" : "the admin cannot act on a number"
);
check(
  "and explains it as a missing parent account, not unmarked attendance",
  explained,
  "reporting 'attendance still unmarked' would send them hunting for a lesson that does not exist"
);
check(
  "the settle actions are offered INLINE in the same dialog",
  /Paid outside SwimChapter/i.test(genText) && /Write off/i.test(genText),
  "a link to another page is a trip the admin does not make"
);
check(
  "the month is NOT reported as complete/closed",
  !/complete and now closed/i.test(genText),
  "sealing here would strand the lessons permanently"
);

const MONTH = LESSON_DATE.slice(0, 7);
check(
  "the engine RECORDED the run (billing_runs row for the month)",
  sql(`SELECT count(*) FROM billing_runs WHERE tenant_id = '70000000-0000-0000-0000-000000000001' AND billing_month = '${MONTH}' AND unclaimed_billable > 0 AND unclaimed_students @> '[{"student_name": "Fixture Walkin"}]'`) === "1",
  "RISK 1 — a silent insert failure leaves the card with nothing to show"
);

await page.reload();
await waitForAny(page.getByTestId(`billing-month-${MONTH}`));
const monthRow = page.getByTestId(`billing-month-${MONTH}`);
const rowText = (await monthRow.count()) ? await monthRow.innerText() : "";
check(
  "after a RELOAD, the card shows the month as Open",
  (await monthRow.count()) > 0 && (await monthRow.getAttribute("data-state")) === "open",
  rowText ? "" : "no row for the fixture month"
);
check(
  "…with the reason and when it was last run",
  /no parent to bill/i.test(rowText) && /as of last run/i.test(rowText),
  rowText
);
await page.screenshot({ path: shot("trial-03b-billing-months-card.png"), fullPage: true });

await tap(monthRow.getByRole("button", { name: /Unclaimed \(1\)/ }), "open Unclaimed from the card");
await page.waitForTimeout(1500);
const fromCard = await page.evaluate(() => document.body.innerText);
check(
  "the card's Unclaimed button reopens the modal naming the child (D4)",
  fromCard.includes(WALK_IN) && /Paid outside SwimChapter/i.test(fromCard)
);

if (/Paid outside SwimChapter/i.test(genText)) {
  const payBtn = page.locator("li").filter({ hasText: WALK_IN }).getByRole("button", { name: "Paid outside SwimChapter", exact: true });
  check(
    "Paid outside SwimChapter is disabled until an amount is entered",
    await payBtn.isDisabled(),
    "an unpriced settlement is exactly what the DB CHECK refuses"
  );

  await page.getByLabel(`Amount received for ${WALK_IN}`, { exact: true }).fill("30");
  await page.waitForTimeout(300);
  await tap(payBtn, "record the money as settled");
  await untilText(page, ["Recorded for", "Generate again"]);
  const settledText = await page.evaluate(() => document.body.innerText);
  check(
    "settling is confirmed and prompts a re-run",
    /Recorded for|Generate again/i.test(settledText)
  );
  await page.screenshot({ path: shot("trial-04-settled.png"), fullPage: true });

  await page.keyboard.press("Escape");
  await page.reload();
  await waitForAny(page.getByTestId(`billing-month-${MONTH}`));
  const row2 = page.getByTestId(`billing-month-${MONTH}`);
  await tap(row2.getByRole("button", { name: /Unclaimed \(1\)/ }), "reopen Unclaimed after settling");
  await page.waitForTimeout(1500);
  const after = await row2.innerText();
  check(
    "RISK 6: a settled child is NOT offered again — the card says to refresh",
    /claimed or settled since the last run/i.test(after),
    after
  );
}

await browser.close();

const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
console.log(`screenshots: ${SHOT}`);
process.exit(failed ? 1 : 0);
