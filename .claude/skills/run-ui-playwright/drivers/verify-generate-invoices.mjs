// clock: pinnable
import os from "node:os";
import path from "node:path";
import { launch, loginAdmin, tap, sql, pollUntil, untilText, waitForAny, ADMIN } from "./lib.mjs";
import { billingMonthRow, generateButton, pickBillingMonth } from "./billing-month.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (name) => path.join(SHOT, name);
const EXPECTED_CHECKS = 18;
const results = [];
const check = (label, pass, detail = "") => {
  results.push(!!pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const TENANT = "9e1a0000-0000-0000-0000-000000000001";
const CLASS = "9e1a0000-0000-0000-0000-0000000000c1";
const ANA = "9e1a0000-0000-0000-0000-0000000000d1";
const BEN = "9e1a0000-0000-0000-0000-0000000000d2";

const marked = sql(`SELECT session_date FROM lesson_sessions WHERE id = '9e1a0000-0000-0000-0000-0000000000f1'`);
const unmarked = sql(`SELECT '${marked}'::date + 7`);
const month = marked.slice(0, 7);
const invoices = () => sql(`SELECT count(*) FROM invoices WHERE tenant_id = '${TENANT}'`);
const seals = () => sql(`SELECT coalesce(string_agg(billing_month || '/' || invoices_issued, ','), '') FROM billing_periods WHERE tenant_id = '${TENANT}'`);
console.log({ month, marked, unmarked });

const { browser, page } = await launch();

async function openConfirm() {
  await page.goto(`${ADMIN}/invoices`);
  await pickBillingMonth(page, month);
  await tap(generateButton(page), "Generate invoices");
  await untilText(page, ["fully marked for", "Cannot generate", "No classes with enrolled", "Couldn't check attendance"]);
  return page.evaluate(() => document.body.innerText);
}
const yes = page.getByRole("button", { name: "Yes, generate", exact: true });

async function pressYes() {
  const reply = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/generate-invoices", { timeout: 60000 });
  await tap(yes, "Yes, generate");
  const res = await reply;
  return { http: res.status(), ...(await res.json()) };
}

try {
  check("(control) the fixture month starts with no invoice and no seal", invoices() === "0" && seals() === "", `${invoices()} invoice(s), seal '${seals()}'`);
  check("(control) both lessons fall in one finished month", unmarked.slice(0, 7) === month && sql(`SELECT '${month}' < to_char(app_today(), 'YYYY-MM')`) === "t", `${marked}, ${unmarked}`);

  await loginAdmin(page, "generate-driver-admin@swimsync.test");
  const before = await openConfirm();
  check("with one lesson unmarked, the dialog refuses and names the class", /Cannot generate/.test(before) && /Generate Driver Class\s*—\s*1 of 2 lessons marked/.test(before));
  check("…and Yes, generate is disabled", await yes.isDisabled());
  await page.screenshot({ path: shot("generate-01-refused.png"), fullPage: true });

  await page.goto(`${ADMIN}/lessons/${CLASS}/${unmarked}`);
  const mark = (student, status) => page.locator(`[data-testid="roster-row"][data-student="${student}"] [data-status="${status}"]`);
  await waitForAny(page.getByTestId("roster-row"));
  await tap(mark(ANA, "present"), "Ana present");
  await tap(mark(BEN, "absent"), "Ben absent");
  await tap(page.getByTestId("save-attendance"), "Save");
  await waitForAny(page.getByTestId("save-message"));
  const marks = sql(`SELECT string_agg(s.full_name || ':' || a.status, ',' ORDER BY s.full_name) FROM attendance a JOIN students s ON s.id = a.student_id JOIN lesson_sessions ls ON ls.id = a.lesson_session_id WHERE ls.class_id = '${CLASS}' AND ls.session_date = '${unmarked}'`);
  check("the last lesson is marked on the lesson page", marks === "Generate Ana:present,Generate Ben:absent", marks);

  const ready = await openConfirm();
  check("with every lesson marked, the dialog says the class is fully marked", /All 1 class fully\s+marked for/.test(ready));
  const run = await pressYes();
  check("the served engine answered through the page's own route", run.http === 200, `HTTP ${run.http}`);
  check("the response reports one invoice created", run.invoices_created === 1, JSON.stringify(run).slice(0, 300));
  check("…and the month sealed", run.sealed === true, `sealed=${run.sealed}`);
  await untilText(page, ["Created 1 invoice(s)", "Error:"]);
  const said = await page.evaluate(() => document.body.innerText);
  check("the page says one invoice was created and the month is closed", /Created 1 invoice\(s\) for .+This month is complete and now closed\./.test(said));
  await page.screenshot({ path: shot("generate-02-created.png"), fullPage: true });

  const invoice = sql(`SELECT count(*) || '|' || string_agg(i.billing_month || '|' || i.gross_amount || '|' || i.net_amount || '|' || pr.full_name, ';') FROM invoices i JOIN parents p ON p.id = i.parent_id JOIN profiles pr ON pr.id = p.profile_id WHERE i.tenant_id = '${TENANT}'`);
  check("one invoice for the family: three present lessons at $40", invoice === `1|${month}|120.00|120.00|Generate Driver Parent`, invoice);
  const items = sql(`SELECT string_agg(ii.student_name || '@' || ii.session_date || '=' || ii.amount, ',' ORDER BY ii.student_name, ii.session_date) FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE i.tenant_id = '${TENANT}'`);
  check("its line items are the present lessons only — Ben's absence is not billed",
    items === `Generate Ana@${marked}=40.00,Generate Ana@${unmarked}=40.00,Generate Ben@${marked}=40.00`, items);
  check("the month is sealed with that one invoice", seals() === `${month}/1`, seals());

  await page.goto(`${ADMIN}/invoices`);
  await waitForAny(page.getByTestId("billing-months"));
  check("once the month is closed the card moves on, and Generate waits for the new month to end",
    await generateButton(page).isDisabled(), await page.getByTestId("close-month").innerText());
  const row = await billingMonthRow(page, month);
  await pollUntil(async () => (await row.getAttribute("data-state")) === "closed", 15000);
  check("after a reload, Billing months shows the month Closed", (await row.getAttribute("data-state")) === "closed", await row.innerText());
  await untilText(page, "Generate Driver Parent");
  check("…and the invoice is in the list", (await page.locator("tbody tr", { hasText: "Generate Driver Parent" }).count()) === 1);

  await openConfirm();
  const again = await pressYes();
  check("pressing Generate again reports the month already complete", again.status === "already_complete", JSON.stringify(again).slice(0, 200));
  check("…and bills nobody twice", invoices() === "1" && seals() === `${month}/1`, `${invoices()} invoice(s), seal '${seals()}'`);
} catch (e) {
  await page.screenshot({ path: shot("generate-crash.png"), fullPage: true }).catch(() => {});
  check(`the driver ran to completion — it crashed: ${e.message}`, false, String(e.stack ?? e).slice(0, 400));
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  if (results.length !== EXPECTED_CHECKS) console.log(`✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS}`);
  process.exit(results.length > 0 && passed === results.length && results.length === EXPECTED_CHECKS ? 0 : 1);
}
