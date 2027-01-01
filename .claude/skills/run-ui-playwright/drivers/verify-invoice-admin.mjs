// clock: pinnable

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { launch, loginAdmin, sgMonthLabel, waitForAny, ADMIN, EXPO } from "./lib.mjs";

const API = "http://127.0.0.1:54321";
for (const u of [ADMIN, EXPO]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) {
    console.error(`refusing to run against a non-local URL: ${u}`);
    process.exit(2);
  }
}

const EXPECTED_CHECKS = 36;

const DB = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" })
  .split("\n").find((n) => n === "supabase_db_SwimSync");
if (!DB) throw new Error("no running supabase_db_SwimSync container — `supabase start` first");
const sql = (q) =>
  execFileSync("docker", ["exec", "-i", DB, "psql", "-U", "postgres", "-d", "postgres",
    "-v", "ON_ERROR_STOP=1", "-Atc", q], { encoding: "utf8" }).trim();
async function dbUntil(q, ok, ms = 10000) {
  const end = Date.now() + ms; // clock-real: a poll deadline (elapsed time, not a date)
  let v = sql(q);
  while (!ok(v) && Date.now() < end) { // clock-real: a poll deadline (elapsed time, not a date)
    await new Promise((r) => setTimeout(r, 300));
    v = sql(q);
  }
  return v;
}

const TENANT = "d3000000-0000-0000-0000-000000000001";
const OWNER = "d3000000-0000-0000-0000-0000000000a1";
const APPLICATION = "d3000000-0000-0000-0000-0000000002b1";
const LEAVER = sql(`SELECT id FROM parents WHERE profile_id='d3000000-0000-0000-0000-0000000000f1'`);
if (!LEAVER) throw new Error("fixture not loaded — load fixtures-invoice-admin.sql first");
const REFS = "INV-IA-0001,INV-IA-0002,INV-IA-0003";
const MONTHS = sql(`SELECT string_agg(billing_month, ',' ORDER BY reference_number)
                      FROM invoices WHERE tenant_id='d3000000-0000-0000-0000-000000000001'`).split(",").map(sgMonthLabel);
const ROWS = [`InvAdm Leaver|${MONTHS[0]}|Paid`, `InvAdm Leaver|${MONTHS[1]}|Paid`,
              `InvAdm Stayer|${MONTHS[2]}|Outstanding`].sort().join(",");

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const flat = (s) => s.replace(/\s+/g, " ").trim();

const { browser, ctx, page } = await launch({ headless: true });
page.setDefaultTimeout(15000);
if (process.env.SHOT_DIR) console.log("shots:", process.env.SHOT_DIR);

const offLocal = [];
let localApiCalls = 0;
await ctx.route(/\/(rest|auth|functions|storage)\/v1\//, (route) => {
  const origin = new URL(route.request().url()).origin;
  if (origin !== API) { offLocal.push(route.request().url()); return route.abort(); }
  localApiCalls++;
  return route.continue();
});
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));

const settingsQ = `SELECT coalesce(paynow_uen,'∅')||'/'||coalesce(paynow_mobile,'∅')||'/'||invoice_run_day||'/'||invoice_payment_days
                     FROM tenants WHERE id='${TENANT}'`;
const waitingQ = `SELECT coalesce(string_agg(kind||'='||value, ',' ORDER BY kind),'') FROM paynow_checks WHERE tenant_id='${TENANT}'`;
const box = (kind) => page.getByTestId(`paynow-${kind}`);
const press = (kind, name) => box(kind).getByRole("button", { name, exact: true }).click();
const uen = page.locator("#paynow-uen");
const mobile = page.locator("#paynow-mobile");
const runDay = page.locator("#run-day");
const toPay = page.locator("#payment-days");
const saveBar = page.getByTestId("save-bar");
async function save() {
  await saveBar.getByRole("button", { name: "Save changes" }).click();
  await saveBar.locator('p[role="alert"], p:text-is("Saved")').waitFor();
  return flat(await saveBar.locator("p").innerText());
}
const openSettings = async () => {
  await page.goto(`${ADMIN}/settings/invoices`, { waitUntil: "networkidle" });
  await toPay.and(page.locator(":enabled")).waitFor();
  await box("uen").waitFor();
};
const exportBtn = page.getByRole("button", { name: "Export CSV" });
const exportError = page.getByText(/^Could not export the complete list/);
const largeRange = page.getByText("1–50 of 1001", { exact: true });
const rowSig = async () => (await page.locator("tbody tr", { hasText: "InvAdm" }).evaluateAll((trs) =>
  trs.map((tr) => [...tr.querySelectorAll("td")].map((td) => td.innerText.trim()))
    .map((c) => `${c[0]}|${c[2]}|${c[8]}`))).sort().join(",");
async function exportAndCatch(ms = 4000) {
  const dl = page.waitForEvent("download", { timeout: ms }).catch(() => null);
  await exportBtn.click();
  const d = await dl;
  if (!d) return null;
  const p = await d.path();
  return { name: d.suggestedFilename(), body: p ? readFileSync(p, "utf8") : "" };
}

try {
  await loginAdmin(page, "invoice-admin-owner@swimsync.test");
  await openSettings();

  check("PRECONDITION: no PayNow proxy, run day 7, 14 days to pay", sql(settingsQ) === "∅/∅/7/14", sql(settingsQ));
  check("PRECONDITION: both PayNow boxes are empty and ready to type in",
    (await uen.inputValue()) === "" && (await mobile.inputValue()) === "" && (await runDay.inputValue()) === "7",
    `${await uen.inputValue()}|${await mobile.inputValue()}|${await runDay.inputValue()}`);

  await uen.fill("2014A");
  await press("uen", "Save and test");
  const refusedUen = flat(await box("uen").getByRole("alert").innerText());
  check("⚠ a UEN with a wrong format is refused, and nothing is kept",
    /isn't a UEN/.test(refusedUen) && sql(settingsQ) === "∅/∅/7/14" && sql(waitingQ) === "", `${refusedUen} · ${sql(waitingQ)}`);

  await uen.fill("201403121w");
  await press("uen", "Save and test");
  await box("uen").getByAltText("Test QR for 201403121W").waitFor();
  check("⚠ a saved UEN shows its test QR and waits, while bills still have no number",
    sql(settingsQ) === "∅/∅/7/14" && sql(waitingQ) === "uen=201403121W" && await box("uen").getByText("Bills show no PayNow until you confirm.").isVisible(),
    `${sql(settingsQ)} · ${sql(waitingQ)}`);
  await press("uen", "The name is right");
  await box("uen").getByText("Used on bills").waitFor();
  check("confirming the name puts the UEN on bills", sql(settingsQ) === "201403121W/∅/7/14" && sql(waitingQ) === "", `${sql(settingsQ)} · ${sql(waitingQ)}`);

  await mobile.fill("9123456");
  await press("mobile", "Save and test");
  check("⚠ a 7-digit mobile is refused even beside a working UEN",
    /has 8 digits/.test(flat(await box("mobile").getByRole("alert").innerText())) && sql(waitingQ) === "", sql(waitingQ));
  await mobile.fill("+65 9123 4567");
  await press("mobile", "Save and test");
  await box("mobile").getByAltText("Test QR for 91234567").waitFor();
  await press("mobile", "The name is right");
  await box("mobile").getByText("Spare", { exact: true }).waitFor();
  check("a +65-prefixed, spaced mobile is tested by itself and kept as the bare 8 digits", sql(settingsQ) === "201403121W/91234567/7/14", sql(settingsQ));

  await page.reload({ waitUntil: "networkidle" });
  await toPay.and(page.locator(":enabled")).waitFor();
  await box("uen").waitFor();
  check("a reload reads both back from the tenant",
    await box("uen").getByText("201403121W", { exact: true }).isVisible() && await box("mobile").getByText("91234567", { exact: true }).isVisible());

  await press("uen", "Remove");
  const warning = page.getByText("Unpaid bills will use your mobile number, 91234567, straight away.");
  check("removing the UEN first says what bills will use", await warning.waitFor({ timeout: 5000 }).then(() => true, () => false) && sql(settingsQ) === "201403121W/91234567/7/14", sql(settingsQ));
  await page.getByRole("button", { name: "Keep it" }).locator("..").getByRole("button", { name: "Remove" }).click();
  await box("mobile").getByText("Used on bills").waitFor();
  check("…and then bills use the mobile", sql(settingsQ) === "∅/91234567/7/14", sql(settingsQ));

  await press("mobile", "Change");
  await mobile.fill("81234567");
  await press("mobile", "Save and test");
  await box("mobile").getByText("Bills use 91234567 until you confirm.").waitFor();
  check("⚠ a changed mobile waits, and bills keep the old one", sql(settingsQ) === "∅/91234567/7/14" && sql(waitingQ) === "mobile=81234567", `${sql(settingsQ)} · ${sql(waitingQ)}`);
  await press("mobile", "Wrong name, discard");
  await box("mobile").getByText("Check 81234567 before bills use it").waitFor({ state: "detached" });
  check("discarding it leaves bills alone", sql(settingsQ) === "∅/91234567/7/14" && sql(waitingQ) === "", `${sql(settingsQ)} · ${sql(waitingQ)}`);

  for (const days of ["91", "0"]) {
    await toPay.fill(days);
    const msg = await save();
    check(`⚠ ${days} days to pay is refused, and nothing is written`,
      msg === "Enter the days to pay as a whole number from 1 to 90." && sql(settingsQ) === "∅/91234567/7/14", `${msg} · ${sql(settingsQ)}`);
  }

  await toPay.fill("21");
  await save();
  const example = flat(await page.getByTestId("settings-example").innerText());
  check("21 days to pay saves without touching the billing day, and the example says who bills", sql(settingsQ) === "∅/91234567/7/21" && /press Generate invoices on Monthly invoices/.test(example),
    `DB ${sql(settingsQ)} · ${example}`);

  const isTenantPatch = (url) => {
    const u = new URL(url);
    return u.origin === API && u.pathname === "/rest/v1/tenants";
  };
  let patches = 0;
  const refuse = (shape) => async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    patches++;
    return shape === "error"
      ? route.fulfill({ status: 400, contentType: "application/json",
          json: { code: "23514", message: "forced refusal", details: null, hint: null } })
      : route.fulfill({ status: 406, contentType: "application/json",
          json: { code: "PGRST116", message: "The result contains 0 rows", details: null, hint: null } });
  };
  async function refusedSave(shape, typed) {
    const handler = refuse(shape);
    await page.route(isTenantPatch, handler);
    await toPay.fill(typed);
    const msg = await save();
    await page.unroute(isTenantPatch, handler);
    return { msg, db: sql(settingsQ), kept: await toPay.inputValue() };
  }
  const refusedErr = await refusedSave("error", "30");
  check("⚠ a save the DB refuses with an error names what didn't save, and keeps it on screen to try again",
    refusedErr.msg === "Not saved: Days to pay (forced refusal)" && refusedErr.db === "∅/91234567/7/21" && refusedErr.kept === "30" && patches === 1,
    `${JSON.stringify(refusedErr)} · patches ${patches}`);
  const refusedSilent = await refusedSave("silent", "35");
  check("⚠ a save that changed no row (RLS-shaped) says so too",
    refusedSilent.msg === "Not saved: Days to pay (nothing was changed)" && refusedSilent.db === "∅/91234567/7/21" && patches === 2,
    `${JSON.stringify(refusedSilent)} · patches ${patches}`);
  await saveBar.getByRole("button", { name: "Discard" }).click();

  await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await waitForAny(page.getByText("InvAdm Stayerkid"));
  const invCountQ = `SELECT count(*) FROM invoices WHERE tenant_id='${TENANT}'`;
  check("PRECONDITION: the list shows this business's three invoices, uncapped",
    (await rowSig()) === ROWS && !(await largeRange.isVisible()) && sql(invCountQ) === "3",
    `${await rowSig()} · DB ${sql(invCountQ)}`);

  const file = await exportAndCatch();
  const fileRefs = [...new Set((file?.body ?? "").match(/INV-IA-\d{4}/g) ?? [])].sort().join(",");
  check("Export CSV downloads the visible rows (header + all three references)",
    !!file && /^﻿?Parent,Students,Month,Gross,Package,Referral discount,Credit,Adjustment,Net,Due,Status,Parent says paid,Reference/.test(file.body) &&
      fileRefs === REFS && /^invoices-\d{4}-\d{2}-\d{2}\.csv$/.test(file.name),
    file ? `${file.name} · ${fileRefs}` : "(no download)");
  check("…with no export error", !(await exportError.isVisible()));

  const requests = [];
  let deny = false;
  const isInvoicePage = (u) => u.origin === API && u.pathname === "/rest/v1/rpc/invoice_table";
  const refs = Array.from({ length: 1001 }, (_, i) => "INV-BATCH-" + String(i).padStart(4, "0"));
  let original;
  const handler = async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const { p_query: query, p_column: column } = route.request().postDataJSON();
    if (column) return route.fallback();
    const { offset, limit } = query;
    requests.push([offset, limit]);
    if (deny && offset === 1000) {
      return route.fulfill({ status: 403, json: { message: "Access revoked", code: "42501" } });
    }
    if (!original) original = await (await route.fetch()).json();
    const rows = refs.slice(offset, offset + limit).map((reference_number, i) => ({
      ...original.rows[i % original.rows.length], reference_number,
      id: `d3000000-0000-0000-0000-${(0x900000000000 + offset + i).toString(16)}`,
    }));
    return route.fulfill({ json: { ...original, rows, offset, total: refs.length, scopeTotal: refs.length } });
  };
  await page.route(isInvoicePage, handler);
  await page.getByLabel("Search by").selectOption("student");
  const shown = await largeRange.waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  check("the invoice list pages 1001 matches", shown && requests.length === 1, JSON.stringify(requests));
  const full = await exportAndCatch(10000);
  const actual = full?.body.match(/INV-BATCH-\d{4}/g) ?? [];
  check("the complete CSV preserves all 1001 references in server order",
    actual.join() === refs.join() && full.body.charCodeAt(0) === 65279, String(actual.length));
  deny = true;
  const refused = await exportAndCatch(2500);
  const banner = flat(await exportError.innerText({ timeout: 3000 }).catch(() => "(no banner)"));
  check("a denied second batch downloads nothing and explains the failure",
    refused === null && banner === "Could not export the complete list. Refresh the list and try again.",
    `${refused ? `DOWNLOADED ${refused.name}` : "no download"} · ${banner}`);
  await page.unroute(isInvoicePage, handler);
  check("the list and both exports request the exact windows",
    JSON.stringify(requests) === "[[0,50],[0,1000],[1000,1000],[0,1000],[1000,1000]]", JSON.stringify(requests));

  await page.getByLabel("Search by").selectOption("parent");
  const endReal = Date.now() + 10000; // clock-real: a poll deadline (elapsed time, not a date)
  while ((await rowSig()) !== ROWS && Date.now() < endReal) await page.waitForTimeout(250); // clock-real: a poll deadline (elapsed time, not a date)
  const uncapped = (await rowSig()) === ROWS && !(await largeRange.isVisible());
  const again = await exportAndCatch();
  check("back on the real list, Export downloads again and the banner clears",
    uncapped && !!again && !(await exportError.isVisible()) && (await rowSig()) === ROWS,
    `uncapped ${uncapped} · ${again ? again.name : "(no download)"} · rows ${await rowSig()}`);
  check("the export wrote nothing (invoices still 3)", sql(invCountQ) === "3", sql(invCountQ));

  const debitQ = `SELECT debit_balance FROM parent_tenant_balances WHERE parent_id='${LEAVER}' AND tenant_id='${TENANT}'`;
  const appQ = `SELECT (written_off_at IS NOT NULL)||'|'||coalesce(written_off_by::text,'-')
                  FROM credit_applications WHERE id='${APPLICATION}'`;
  const auditQ = `SELECT count(*) FROM audit_log WHERE tenant_id='${TENANT}' AND action='parent_debit_written_off'`;
  const untouched = () => sql(debitQ) === "40.00" && sql(appQ) === "false|-" && sql(auditQ) === "0";
  const dbState = () => `debit ${sql(debitQ)} · app ${sql(appQ)} · audit ${sql(auditQ)}`;
  check("PRECONDITION: the leaver owes S$40.00, the debited application is open, no write-off audited",
    untouched(), dbState());

  const debits = page.getByTestId("pending-debits");
  const leaverLine = debits.locator("li", { hasText: "InvAdm Leaver" });
  const lineText = flat(await leaverLine.innerText().catch(() => "(no line)"));
  check("Pending charges lists the leaver's S$40.00", /^InvAdm Leaver\s*owes S\$40\.00\s*Write off$/.test(lineText), lineText);

  page.removeAllListeners("dialog");
  const answer = (how) => new Promise((resolve) => {
    page.once("dialog", async (d) => {
      const msg = d.message();
      if (how === null) await d.dismiss(); else await d.accept(how);
      resolve(msg);
    });
  });
  const errLine = page.getByTestId("pending-debit-error");

  let asked = answer(null);
  await leaverLine.getByRole("button", { name: "Write off" }).click();
  let msg = await Promise.race([asked, page.waitForTimeout(5000).then(() => "(no dialog)")]);
  await page.waitForTimeout(1000);
  check("Cancel on the prompt: it asked about S$40.00, and nothing changed",
    /^Write off S\$40\.00 owed by InvAdm Leaver\?/.test(msg) && /Enter a reason for the record:$/.test(msg) &&
      untouched() && !(await errLine.isVisible()),
    `${flat(msg).slice(0, 60)} · ${dbState()}`);

  asked = answer("   ");
  await leaverLine.getByRole("button", { name: "Write off" }).click();
  msg = await Promise.race([asked, page.waitForTimeout(5000).then(() => "(no dialog)")]);
  const refusal = flat(await errLine.innerText({ timeout: 5000 }).catch(() => "(no error)"));
  await page.waitForTimeout(1000);
  check("⚠ a BLANK reason is refused by name, and the balance is untouched",
    /^Write off S\$40\.00/.test(msg) && refusal === "A reason is required to write off a balance." && untouched(),
    `${refusal} · ${dbState()}`);

  asked = answer("InvAdm leaving — collected by PayNow");
  await leaverLine.getByRole("button", { name: "Write off" }).click();
  msg = await Promise.race([asked, page.waitForTimeout(5000).then(() => "(no dialog)")]);
  const zeroed = await dbUntil(debitQ, (v) => v === "0.00");
  check("⚠ a real reason writes it off: debit_balance 0.00", zeroed === "0.00", `${flat(msg).slice(0, 40)} · debit ${zeroed}`);
  check("…the debited application is stamped written-off BY this admin", sql(appQ) === `true|${OWNER}`, sql(appQ));
  const audit = sql(`SELECT actor_id||'|'||entity_id||'|'||(new_value->>'reason')||'|'||(new_value->>'amount')
                       FROM audit_log WHERE tenant_id='${TENANT}' AND action='parent_debit_written_off'`);
  check("…and ONE audit row records who, which family, the trimmed reason and the amount",
    audit === `${OWNER}|${LEAVER}|InvAdm leaving — collected by PayNow|40.00`, audit);
  const gone = await debits.waitFor({ state: "detached", timeout: 8000 }).then(() => true).catch(() => false);
  check("the Pending charges section empties, and the refusal clears", gone && !(await errLine.isVisible()),
    `section gone ${gone} · error visible ${await errLine.isVisible()}`);

  check("every Supabase call went to the local stack", offLocal.length === 0 && localApiCalls > 0,
    `local ${localApiCalls} · off-local ${offLocal.slice(0, 2).join(", ")}`);
  check("no uncaught page errors", pageErrors.length === 0, pageErrors.join(" || ").slice(0, 200));
} catch (err) {
  check("driver ran to completion", false, String(err).split("\n")[0]);
} finally {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/invoice-admin-final.png`, fullPage: true }).catch(() => {});
  await browser.close();
  const passed = results.filter((r) => r.pass).length;
  if (results.length !== EXPECTED_CHECKS) {
    console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS} — a check was skipped or added`);
    process.exitCode = 1;
  }
  if (passed !== results.length) process.exitCode = 1;
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
}
