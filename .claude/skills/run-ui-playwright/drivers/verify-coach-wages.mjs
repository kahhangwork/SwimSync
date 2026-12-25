// clock: pinnable
import { launch, loginAdmin, ADMIN, EXPO, tap, onTop, rowAction, rowIn, settles, untilText, waitForAny } from "./lib.mjs";
import { execSync } from "node:child_process";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
};

const psql = (sql) =>
  execSync(`docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -t -A`, {
    encoding: "utf8",
    shell: "/bin/bash",
    input: sql,
  }).trim();

psql(`
INSERT INTO students (id, full_name, assignment_status, tenant_id)
VALUES ('11110000-0000-0000-0000-000000000001','Wage Driver Kid','assigned',
        (SELECT id FROM tenants WHERE slug='marcus-swim'));
INSERT INTO student_class_enrolments (student_id, class_id, is_active)
VALUES ('11110000-0000-0000-0000-000000000001',(SELECT id FROM classes LIMIT 1), TRUE);
INSERT INTO lesson_sessions (id, class_id, session_date, status) VALUES
 ('22220000-0000-0000-0000-000000000001',(SELECT id FROM classes LIMIT 1),'2026-06-06','completed'),
 ('22220000-0000-0000-0000-000000000002',(SELECT id FROM classes LIMIT 1),'2026-06-13','completed');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES
 ('22220000-0000-0000-0000-000000000001','11110000-0000-0000-0000-000000000001','present','c0000000-0000-0000-0000-000000000001'),
 ('22220000-0000-0000-0000-000000000002','11110000-0000-0000-0000-000000000001','absent','c0000000-0000-0000-0000-000000000001');
`);

{
  const { browser, page } = await launch({ headless: true });
  try {
    await loginAdmin(page, "coach@swimsync.test", "password123");
    await page.goto(`${ADMIN}/coaches`, { waitUntil: "networkidle" });
    await untilText(page, "Not on payroll");
    let body = await page.evaluate(() => document.body.innerText);

    check(
      "a coach with no rate is shown as not on payroll",
      body.includes("Not on payroll"),
      ""
    );

    const ratesTable = page.locator("table").filter({ has: page.getByRole("columnheader", { name: "Current rate" }) });
    const rateRow = await rowIn(ratesTable, "Coach Marcus");
    await (await rowAction(rateRow, "Set a rate")).click();
    await page.getByPlaceholder("30.00").fill("40");
    await page.locator('input[type="date"]').fill("2026-01-01");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await untilText(page, "40.00");

    body = await page.evaluate(() => document.body.innerText);
    check("rate saved and shown", body.includes("40.00"), "");

    await page.goto(`${ADMIN}/wages`, { waitUntil: "networkidle" });
    check("Monthly pay renders", await page.getByRole("heading", { level: 1, name: "Monthly pay", exact: true }).count() === 1, "");
    await page.locator('input[type="month"]').fill("2026-06");
    await page.getByRole("button", { name: /Calculate payroll/ }).click();
    const payoutTable = page.locator("table").filter({ has: page.getByRole("columnheader", { name: "Lessons" }) });
    const payoutRow = await rowIn(payoutTable, "Coach Marcus");
    const statusIs = async (word) => (await payoutRow.getByText(word, { exact: true }).count()) === 1;
    body = await page.evaluate(() => document.body.innerText);

    check(
      "payroll pays only the attended lesson (S$40.00, not S$80.00)",
      body.includes("40.00") && !body.includes("80.00"),
      ""
    );
    check("payout starts as a Draft", (await statusIs("Draft")) && !(await statusIs("Paid")), await payoutRow.innerText());

    await payoutRow.getByRole("button", { name: "Mark paid" }).click();
    await untilText(page, "You sent Coach Marcus S$40.00 for Jun 2026.");
    await page.getByRole("button", { name: "Yes, it's paid", exact: true }).click();
    await untilText(page, "Frozen");
    check("marked paid and frozen",
      (await statusIs("Paid")) && !(await statusIs("Draft")) && /Frozen/.test(await payoutRow.innerText()),
      await payoutRow.innerText());
  } catch (e) {
    check("admin step completed", false, String(e));
  } finally {
    await browser.close();
  }
}

const frozen = psql(
  `SELECT status || '|' || gross_amount FROM coach_payouts WHERE period_month='2026-06';`
);
check("payout is paid in the database", frozen.startsWith("paid|40"), frozen);

psql(`UPDATE attendance SET status='present' WHERE lesson_session_id='22220000-0000-0000-0000-000000000002';`);
psql(`SELECT * FROM set_config('request.jwt.claims','{"sub":"c0000000-0000-0000-0000-000000000001","role":"authenticated"}',false);`);
const stillFrozen = psql(
  `SELECT gross_amount FROM coach_payouts WHERE period_month='2026-06';`
);
check(
  "a later correction does not rewrite the paid month",
  stillFrozen.startsWith("40"),
  stillFrozen
);

{
  const { browser, page } = await launch({ mobile: true, headless: true });
  try {
    await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
    await waitForAny(page.getByPlaceholder("you@email.com"), { timeout: 45000 });
    await onTop(page.getByPlaceholder("you@email.com")).fill("coach@swimsync.test");
    await onTop(page.locator('input[type="password"]')).fill("password123");
    await tap(page.getByRole("button", { name: "Sign In", exact: true }), "sign in");
    await settles(page, () =>
      !location.pathname.endsWith("/login") && !!document.querySelector('a[href="/settings"]'));

    await tap(onTop(page.locator('a[href="/settings"]')), "Me tab");
    await untilText(page, "My pay", { visible: true });
    const body = await page.evaluate(() => document.body.innerText);
    check("coach sees a 'My pay' section", body.includes("My pay"), "");
    const june = onTop(page.getByRole("button").filter({ hasText: "June 2026" }));
    await waitForAny(june).catch(() => {});
    const pay = (await june.count()) === 1 ? (await june.innerText()).split("\n").map((line) => line.trim()).filter(Boolean) : [];
    check("coach sees June's whole amount, and that it is paid", pay.includes("S$40.00") && pay.includes("Paid") && !pay.includes("Draft"), pay.join(" | ") || "(no June row)");
  } catch (e) {
    check("coach step completed", false, String(e));
  } finally {
    await browser.close();
  }
}

const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(passed === results.length ? 0 : 1);
