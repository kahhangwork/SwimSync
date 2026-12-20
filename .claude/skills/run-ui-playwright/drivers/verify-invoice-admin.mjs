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

const EXPECTED_CHECKS = 34;

const DB = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" })
  .split("\n").find((n) => n.startsWith("supabase_db_"));
if (!DB) throw new Error("no running supabase_db_* container — `supabase start` first");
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

const settingsQ = `SELECT coalesce(paynow_uen,'∅')||'/'||coalesce(paynow_mobile,'∅')||'/'||invoice_run_day
                     FROM tenants WHERE id='${TENANT}'`;
const uen = page.locator("#paynow-uen");
const mobile = page.locator("#paynow-mobile");
const runDay = page.locator("#run-day");
const payMsg = page.locator("p", { hasText: /^(PayNow details saved\.|Saved — ⚠|Error: )/ });
async function payMsgUntil(re, ms = 8000) {
  const end = Date.now() + ms; // clock-real: a poll deadline (elapsed time, not a date)
  let v = flat(await payMsg.innerText({ timeout: 500 }).catch(() => "(no message)"));
  while (!re.test(v) && Date.now() < end) { // clock-real: a poll deadline (elapsed time, not a date)
    await page.waitForTimeout(200);
    v = flat(await payMsg.innerText({ timeout: 500 }).catch(() => "(no message)"));
  }
  return v;
}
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
  await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await waitForAny(page.getByText("InvAdm Stayerkid"));
  await runDay.and(page.locator(":enabled")).waitFor();

  check("PRECONDITION: no PayNow proxy, run day 7", sql(settingsQ) === "∅/∅/7", sql(settingsQ));
  check("PRECONDITION: the inputs read the tenant's values (blank, blank, 7)",
    (await uen.inputValue()) === "" && (await mobile.inputValue()) === "" && (await runDay.inputValue()) === "7",
    `${await uen.inputValue()}|${await mobile.inputValue()}|${await runDay.inputValue()}`);

  await uen.fill("201403121W");
  await uen.blur();
  const uenSaved = await dbUntil(settingsQ, (v) => v.startsWith("201403121W/"));
  check("UEN saves on blur", uenSaved === "201403121W/∅/7", uenSaved);
  check("…and says so", (await payMsgUntil(/^PayNow details saved\.$/)) === "PayNow details saved.");

  await mobile.fill("9123456");
  await mobile.blur();
  const shortSaved = await dbUntil(settingsQ, (v) => v.includes("/9123456/"));
  check("a 7-digit mobile STILL saves (advisory, never a blocked save)",
    shortSaved === "201403121W/9123456/7", shortSaved);
  const warn = await payMsgUntil(/^Saved — ⚠/);
  check("⚠ …but warns it isn't 8 digits, so no QR can be built",
    warn === "Saved — ⚠ That mobile number isn't 8 digits, so a payment QR can't be built from it — parents will see no QR until it's fixed.",
    warn);

  await mobile.fill("+65 9123 4567");
  await mobile.blur();
  const normSaved = await dbUntil(settingsQ, (v) => v.includes("/91234567/"));
  check("a +65-prefixed, spaced mobile is stored as the bare 8 digits",
    normSaved === "201403121W/91234567/7", normSaved);
  const okAgain = await payMsgUntil(/^PayNow details saved\.$/);
  check("…the warning clears, and the input shows the stored form",
    okAgain === "PayNow details saved." && (await mobile.inputValue()) === "91234567",
    `${okAgain} · input ${await mobile.inputValue()}`);

  await page.reload({ waitUntil: "networkidle" });
  await runDay.and(page.locator(":enabled")).waitFor();
  check("a reload reads both back from the tenant",
    (await uen.inputValue()) === "201403121W" && (await mobile.inputValue()) === "91234567",
    `${await uen.inputValue()}|${await mobile.inputValue()}`);

  await uen.fill("");
  await uen.blur();
  const cleared = await dbUntil(settingsQ, (v) => v.startsWith("∅/"));
  check("clearing the UEN stores NULL (and is not warned about)",
    cleared === "∅/91234567/7" && (await payMsgUntil(/^PayNow details saved\.$/)) === "PayNow details saved.",
    cleared);

  await runDay.fill("31");
  await runDay.blur();
  const clampHi = await dbUntil(settingsQ, (v) => !v.endsWith("/7"));
  await page.waitForTimeout(300);
  check("⚠ run day 31 is clamped to 28 and saved", clampHi === "∅/91234567/28" &&
    (await runDay.inputValue()) === "28", `DB ${clampHi} · input ${await runDay.inputValue()}`);

  await runDay.fill("0");
  await runDay.blur();
  const clampLo = await dbUntil(settingsQ, (v) => v.endsWith("/1"));
  await page.waitForTimeout(300);
  check("run day 0 is clamped to 1 and saved", clampLo === "∅/91234567/1" &&
    (await runDay.inputValue()) === "1", `DB ${clampLo} · input ${await runDay.inputValue()}`);

  await runDay.fill("15");
  await runDay.blur();
  const day15 = await dbUntil(settingsQ, (v) => v.endsWith("/15"));
  const runsFrom = await page.getByText("Runs from day 15 for the previous month")
    .waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  check("run day 15 saves, and the schedule line says so", day15 === "∅/91234567/15" && runsFrom,
    `DB ${day15} · line ${runsFrom}`);

  const runDayMsg = page.locator("#run-day-message");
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
      : route.fulfill({ status: 204, body: "" });
  };
  async function refusedSave(shape, typed, want) {
    const handler = refuse(shape);
    await page.route(isTenantPatch, handler);
    await runDay.fill(typed);
    await runDay.blur();
    const end = Date.now() + 8000; // clock-real: a poll deadline (elapsed time, not a date)
    let msg = "";
    while (Date.now() < end) { // clock-real: a poll deadline (elapsed time, not a date)
      msg = await runDayMsg.innerText({ timeout: 250 }).catch(() => "");
      if (want.test(flat(msg))) break;
      await page.waitForTimeout(200);
    }
    await page.unroute(isTenantPatch, handler);
    return { msg: flat(msg), input: await runDay.inputValue(), db: sql(settingsQ) };
  }
  const refusedErr = await refusedSave("error", "20", /^Error: /);
  check("⚠ a save the DB refuses with an error says so, and the input shows the stored 15, not 20",
    /^Error: forced refusal$/.test(refusedErr.msg) && refusedErr.input === "15" &&
      refusedErr.db === "∅/91234567/15" && patches === 1,
    `msg "${refusedErr.msg}" · input ${refusedErr.input} · DB ${refusedErr.db} · patches ${patches}`);
  const refusedSilent = await refusedSave("silent", "21", /^Not saved/);
  check("⚠ a save that returns no error but changed nothing (RLS-shaped) says Not saved, and shows 15",
    refusedSilent.msg === "Not saved — the run day is still 15." && refusedSilent.input === "15" &&
      refusedSilent.db === "∅/91234567/15" && patches === 2,
    `msg "${refusedSilent.msg}" · input ${refusedSilent.input} · DB ${refusedSilent.db} · patches ${patches}`);

  const invCountQ = `SELECT count(*) FROM invoices WHERE tenant_id='${TENANT}'`;
  check("PRECONDITION: the list shows this business's three invoices, uncapped",
    (await rowSig()) === ROWS && !(await largeRange.isVisible()) && sql(invCountQ) === "3",
    `${await rowSig()} · DB ${sql(invCountQ)}`);

  const file = await exportAndCatch();
  const fileRefs = [...new Set((file?.body ?? "").match(/INV-IA-\d{4}/g) ?? [])].sort().join(",");
  check("Export CSV downloads the visible rows (header + all three references)",
    !!file && /^﻿?Parent,Students,Month,Gross,Package,Credit,Adjustment,Net,Due,Status,Parent says paid,Reference/.test(file.body) &&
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
