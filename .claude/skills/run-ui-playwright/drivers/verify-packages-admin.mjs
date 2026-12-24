// clock: pinnable

import { execFileSync } from "node:child_process";
import { launch, loginAdmin, ADMIN, EXPO, sgLabel, rowAction, rowActionCount, pollUntil, fieldSelect, addDaysIso } from "./lib.mjs";
import { meterIn } from "./meter.mjs";
import { cellDetails } from "./cell-details.mjs";

const API = "http://127.0.0.1:54321";
for (const u of [ADMIN, EXPO]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) {
    console.error(`refusing to run against a non-local URL: ${u}`);
    process.exit(2);
  }
}

const EXPECTED_CHECKS = 66;
const laptopWidth = 1280;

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

const TENANT = "c8000000-0000-0000-0000-000000000001";
const OWNER = "c8000000-0000-0000-0000-0000000000a1";
const PKG_ALDER = "c8000000-0000-0000-0000-0000000003a1";
const PKG_OFFER = "c8000000-0000-0000-0000-0000000003a2";
const PKG_REQUEST = "c8000000-0000-0000-0000-0000000003a3";
const PROD_GROUP = "c8000000-0000-0000-0000-0000000002a1";
const PROD_RETIREE = "c8000000-0000-0000-0000-0000000002a3";
const CAT_GROUP = "c8000000-0000-0000-0000-00000000cc01";
const CAT_PRIVATE = "c8000000-0000-0000-0000-00000000cc02";
const CEDAR = sql(`SELECT id FROM parents WHERE profile_id='c8000000-0000-0000-0000-0000000000f3'`);
if (!CEDAR) throw new Error("fixture not loaded — load fixtures-packages-admin.sql first");
const ref = (id) => sql(`SELECT reference_number FROM parent_packages WHERE id='${id}'`);
const REF_ALDER = ref(PKG_ALDER);
const REF_OFFER = ref(PKG_OFFER);
const REF_REQUEST = ref(PKG_REQUEST);
const statusQ = (id) => `SELECT status FROM parent_packages WHERE id='${id}'`;

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const modal = (page, title) =>
  page.locator("div.fixed.inset-0.z-50").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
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

const section = (heading) =>
  page.locator("div.mb-8", { has: page.getByRole("heading", { name: heading, exact: true }) });
const awaiting = () =>
  page.locator("div.mb-8", { has: page.getByRole("heading", { name: /^Waiting for you to confirm payment/ }) });
const held = () => section("Who holds one");
const refsIn = async (loc) =>
  [...new Set(((await loc.innerText().catch(() => "")).match(/PKG-\d{4}-\d{4,}/g) ?? []))].sort().join(",");
async function refsUntil(loc, want, ms = 8000) {
  const end = Date.now() + ms; // clock-real: a poll deadline (elapsed time, not a date)
  let v = await refsIn(loc);
  while (v !== want && Date.now() < end) { await page.waitForTimeout(250); v = await refsIn(loc); } // clock-real: a poll deadline (elapsed time, not a date)
  return v;
}
const sorted = (...r) => [...r].sort().join(",");
async function checkHeldWidth(action) {
  const section = held();
  await section.locator("tr", { hasText: REF_ALDER }).getByRole("button", { name: action, exact: true }).waitFor();
  await section.getByRole("button", { name: "Filters", exact: true }).waitFor();
  const size = await section.evaluate(node => {
    const wrapper = node.querySelector("table").parentElement;
    const controls = [...node.querySelectorAll("input, button")];
    return {
      width: window.innerWidth, overflow: wrapper.scrollWidth - wrapper.clientWidth,
      offscreen: controls.some(control => control.getBoundingClientRect().right > node.getBoundingClientRect().right + 1),
    };
  });
  check(`Held packages fit with ${action} at 1280px`,
    size.width === laptopWidth && size.overflow <= 1 && !size.offscreen, JSON.stringify(size));
}

try {
  await loginAdmin(page, "packages-admin-owner@swimsync.test");
  await page.goto(`${ADMIN}/packages`, { waitUntil: "networkidle" });

  const pkgStateQ = `SELECT string_agg(right(id::text,3)||':'||status||':'||coalesce(right(superseded_by::text,3),'-'),
                       ',' ORDER BY id) FROM parent_packages WHERE tenant_id='${TENANT}'`;
  check("PRECONDITION: Alder active, Birch's offer superseded by her pending request, nothing else",
    sql(pkgStateQ) === "3a1:active:-,3a2:cancelled:3a3,3a3:pending:-", sql(pkgStateQ));
  const heldStart = await refsUntil(held(), REF_ALDER);
  check("Who-holds-one lists ONLY Alder's active package — not the pending request, not the superseded offer",
    heldStart === REF_ALDER && /PkgAdm Kid Alder/.test(await held().innerText()), heldStart);

  await checkHeldWidth("Extend");
  const heldDetails = await cellDetails(held().locator("tr", { hasText: REF_ALDER }));
  const remaining = await meterIn(held().locator("tr", { hasText: REF_ALDER }));
  check("Held packages draw the lessons-remaining bar at 1280px", remaining.shown && remaining.filled > 0, JSON.stringify(remaining));
  check("Clipped held values open in full", ["PkgAdm Parent Alder", "PkgAdm Kid Alder", "PkgAdm 10 Group", REF_ALDER, "S$300.00"]
    .every(text => heldDetails.includes(text)), heldDetails);
  const awaitingStart = await refsUntil(awaiting(), REF_REQUEST);
  check("Awaiting shows the pending request only; the superseded offer is hidden by default",
    awaitingStart === REF_REQUEST && /Waiting for you to confirm payment \(1\)/.test(await awaiting().innerText()), awaitingStart);
  const requestText = flat(await awaiting().locator("tr", { hasText: REF_REQUEST }).innerText().catch(() => ""));
  check("⚠ Awaiting names Birch — a family with no child — not \"Unknown\"",
    /PkgAdm Parent Birch/.test(requestText) && !/Unknown/.test(await awaiting().innerText()), requestText.slice(0, 160));
  await page.getByRole("button", { name: "Show superseded (1)" }).click();
  const shown = await refsUntil(awaiting(), sorted(REF_REQUEST, REF_OFFER));
  const offerRow = awaiting().locator("tr", { hasText: REF_OFFER });
  const offerText = flat(await offerRow.innerText().catch(() => ""));
  check("Show superseded reveals the offer, badged Superseded, with why",
    shown === sorted(REF_REQUEST, REF_OFFER) && /PkgAdm Parent Birch\s*Superseded/.test(offerText) &&
      /cancelled — a newer request replaced it/.test(offerText) &&
      (await offerRow.getByRole("button").count()) === 0, offerText.slice(0, 200));
  await page.getByRole("button", { name: "Hide superseded (1)" }).click();
  const hidden = await refsUntil(awaiting(), REF_REQUEST);
  check("Hide superseded hides it again (and the toggle wrote nothing)",
    hidden === REF_REQUEST && sql(pkgStateQ) === "3a1:active:-,3a2:cancelled:3a3,3a3:pending:-", hidden);

  const cedarQ = `SELECT status||'|'||name||'|'||total_value||'|'||start_date||'|'||coalesce(confirmed_by::text,'-')
                    FROM parent_packages WHERE parent_id='${CEDAR}' AND tenant_id='${TENANT}'`;
  check("PRECONDITION: Cedar holds no package", sql(cedarQ) === "", sql(cedarQ));
  await held().getByRole("button", { name: "Record a sale" }).click();
  const saleModal = modal(page, "Record a sale");
  await saleModal.getByRole("heading", { name: "Record a sale" }).waitFor();
  const parentOptions = flat(await fieldSelect(saleModal, "Parent").innerText().catch(() => ""));
  check("⚠ Record a sale's Parent select lists Cedar — a family with no child — by name",
    /PkgAdm Parent Cedar/.test(parentOptions) && !/Unknown/.test(parentOptions), parentOptions.slice(0, 160));
  await fieldSelect(saleModal, "Parent").selectOption({ label: "PkgAdm Parent Cedar" });
  await fieldSelect(saleModal, "Package").selectOption({ label: "PkgAdm 10 Group — S$300.00" });
  const preview = await saleModal.getByText("Pays S$300.00").waitFor({ timeout: 8000 })
    .then(() => true).catch(() => false);
  const startField = saleModal.locator('input[type="date"]');
  const endStart = Date.now() + 8000; // clock-real: a poll deadline (elapsed time, not a date)
  while (!(await startField.inputValue()) && Date.now() < endStart) await page.waitForTimeout(200); // clock-real: a poll deadline (elapsed time, not a date)
  const saleStart = await startField.inputValue();
  check("choosing parent + package previews the price and suggests a start date",
    preview && /^\d{4}-\d{2}-\d{2}$/.test(saleStart), `preview ${preview} · start ${saleStart || "(empty)"}`);
  await saleModal.getByRole("button", { name: "Record sale" }).click();
  const sold = await dbUntil(cedarQ, (v) => v !== "");
  check("⚠ Record sale writes ONE ACTIVE package — the product's terms, the chosen start, confirmed by this admin",
    sold === `active|PkgAdm 10 Group|300.00|${saleStart}|${OWNER}`, sold || "(no row)");
  const REF_CEDAR = sql(`SELECT reference_number FROM parent_packages WHERE parent_id='${CEDAR}' AND tenant_id='${TENANT}'`);
  const heldAfterSale = await refsUntil(held(), sorted(REF_ALDER, REF_CEDAR));
  const pendingAfterSale = await refsUntil(awaiting(), REF_REQUEST);
  check("the sale lands in Who-holds-one as Active, not in the Awaiting queue",
    heldAfterSale === sorted(REF_ALDER, REF_CEDAR) &&
      /Active/.test(await held().locator("tr", { hasText: REF_CEDAR }).innerText()) &&
      pendingAfterSale === REF_REQUEST, `held ${heldAfterSale} · awaiting ${pendingAfterSale}`);

  const search = held().getByPlaceholder("Search parent, package or ref");
  await search.fill("Cedar");
  const byParent = await refsUntil(held(), REF_CEDAR);
  check("search by PARENT name narrows to that family's package", byParent === REF_CEDAR, byParent);
  await search.fill(REF_ALDER);
  const byRef = await refsUntil(held(), REF_ALDER);
  check("search by REFERENCE narrows to that package", byRef === REF_ALDER, byRef);
  await search.fill("zz-no-such-family");
  const none = await held().getByText("No held package matches “zz-no-such-family”.")
    .waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  check("a search matching nothing says so (and shows no rows)", none && (await refsIn(held())) === "",
    `message ${none} · ${await refsIn(held())}`);
  await search.fill("");
  const cleared = await refsUntil(held(), sorted(REF_ALDER, REF_CEDAR));
  check("clearing the search shows both held packages again", cleared === sorted(REF_ALDER, REF_CEDAR), cleared);

  const extQ = `SELECT manual_extension_days||'|'||(expires_on - start_date)||'|'||
                  (SELECT count(*) FROM package_extension_events WHERE parent_package_id='${PKG_ALDER}')
                  FROM parent_packages WHERE id='${PKG_ALDER}'`;
  check("PRECONDITION: Alder's package has no manual extension, expires start + 84 days, no events",
    sql(extQ) === "0|84|0", sql(extQ));
  const alderRow = held().locator("tr", { hasText: REF_ALDER });
  await alderRow.getByRole("button", { name: "Extend", exact: true }).click();
  const extModal = modal(page, "Extend PkgAdm 10 Group");
  await extModal.getByRole("heading", { name: "Extend PkgAdm 10 Group" }).waitFor();
  const weeks = extModal.getByText("Extra weeks", { exact: true }).locator("xpath=..").locator("input");
  await weeks.fill("0");
  await extModal.getByRole("button", { name: "Extend package" }).click();
  const refusedExt = await extModal.getByText("Enter a whole number of weeks above zero.")
    .waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(500);
  check("0 weeks is refused (\"Enter a whole number of weeks above zero.\"), DB unchanged",
    refusedExt && sql(extQ) === "0|84|0", `refusal ${refusedExt} · ${sql(extQ)}`);
  await weeks.fill("2");
  const endQ = `SELECT expires_on FROM parent_packages WHERE id='${PKG_ALDER}'`;
  const dmy = (iso) => iso.split("-").reverse().join("/");
  const firstEnd = sql(endQ);
  const weeksPreview = flat(await extModal.getByTestId("extend-preview").innerText());
  check("2 weeks previews the resulting date before anything is saved",
    weeksPreview === `New end date: ${dmy(addDaysIso(firstEnd, 14))} (+14 days).` && sql(extQ) === "0|84|0", weeksPreview);
  await extModal.getByPlaceholder("Goodwill").fill("PkgAdm goodwill");
  await extModal.getByRole("button", { name: "Extend package" }).click();
  const extended = await dbUntil(extQ, (v) => v.startsWith("14|"));
  check("⚠ Extend 2 weeks → extend_package adds 14 manual days and moves expires_on to start + 98",
    extended === "14|98|1", extended);
  const ev = sql(`SELECT kind||'|'||delta_days||'|'||reason||'|'||created_by FROM package_extension_events
                   WHERE parent_package_id='${PKG_ALDER}'`);
  check("…and records the extension event with the reason, by this admin",
    ev === `manual|14|PkgAdm goodwill|${OWNER}`, ev);
  const savedText = flat(await extModal.getByRole("status").innerText({ timeout: 8000 }).catch(() => "(no result)"));
  check("the dialog shows the date read back from the database",
    savedText.includes(`Extended to ${dmy(sql(endQ))}`) && !/you chose/.test(savedText), savedText);
  await extModal.getByRole("button", { name: "Close", exact: true }).click();
  await extModal.waitFor({ state: "detached", timeout: 8000 });
  const newExpiry = sgLabel(sql(`SELECT expires_on FROM parent_packages WHERE id='${PKG_ALDER}'`),
    { day: "numeric", month: "short", year: "numeric" });
  const updated = await pollUntil(async () => (await alderRow.innerText().catch(() => "")).includes(newExpiry), 8000);
  const manualNote = updated && (await cellDetails(alderRow)).includes("+14 days · manual");
  check("the held row shows the new expiry and the manual extension in its details", manualNote,
    flat(await alderRow.innerText().catch(() => "")).slice(0, 200));

  const exactEnd = addDaysIso(sql(endQ), 3);
  await alderRow.getByRole("button", { name: "Extend", exact: true }).click();
  await extModal.getByLabel("Choose an end date").check();
  const dateField = extModal.getByLabel("New end date");
  const limits = [await dateField.getAttribute("min"), await dateField.getAttribute("max")].join("|");
  check("the date picker allows 1 to 365 days after the current end",
    limits === `${addDaysIso(sql(endQ), 1)}|${addDaysIso(sql(endQ), 365)}`, limits);
  await dateField.fill(exactEnd);
  await extModal.getByPlaceholder("Goodwill").fill("PkgAdm exact date");
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/extend-exact-date.png` });
  await extModal.getByRole("button", { name: "Extend package" }).click();
  const exact = await dbUntil(extQ, (v) => v.startsWith("17|"));
  check("⚠ an exact end date adds only the days between and lands on that date",
    exact === "17|101|2" && sql(endQ) === exactEnd, `${exact} · ${sql(endQ)}`);
  await extModal.getByRole("button", { name: "Close", exact: true }).click();
  let history = "";
  await pollUntil(async () => {
    history = await cellDetails(alderRow).catch(() => "");
    return history.includes("PkgAdm exact date");
  }, 8000);
  check("both manual extensions show their days and reason in the row's details",
    /· \+14 days · PkgAdm goodwill/.test(history) && /· \+3 days · PkgAdm exact date/.test(history), flat(history).slice(-200));
  if (process.env.SHOT_DIR) {
    await alderRow.getByRole("button", { name: /^Details: / }).click();
    await page.screenshot({ path: `${process.env.SHOT_DIR}/extend-history.png` });
    await page.keyboard.press("Escape");
  }

  check("PRECONDITION: Alder's package is active", sql(statusQ(PKG_ALDER)) === "active", sql(statusQ(PKG_ALDER)));
  await (await rowAction(alderRow, "Cancel")).click();
  const cxModal = modal(page, "Cancel this package?");
  const cxText = flat(await cxModal.innerText({ timeout: 8000 }).catch(() => "(no modal)"));
  check("Cancel on an ACTIVE package asks \"Cancel this package?\" and names what remains (S$300.00)",
    /Cancel this package\?/.test(cxText) && /S\$300\.00 remains on this package/.test(cxText), cxText.slice(0, 200));
  await cxModal.getByRole("button", { name: "Keep it" }).click();
  const keptClosed = await page.getByRole("heading", { name: "Cancel this package?" })
    .waitFor({ state: "detached", timeout: 5000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(800);
  check("Keep it closes the dialog and cancels nothing (DB still active)",
    keptClosed && sql(statusQ(PKG_ALDER)) === "active", `closed ${keptClosed} · ${sql(statusQ(PKG_ALDER))}`);
  await (await rowAction(alderRow, "Cancel")).click();
  await modal(page, "Cancel this package?").getByRole("button", { name: "Cancel package" }).click();
  const cancelled = await dbUntil(statusQ(PKG_ALDER), (v) => v === "cancelled");
  check("⚠ Cancel package moves the ACTIVE package to cancelled (with cancelled_at)",
    cancelled === "cancelled" &&
      sql(`SELECT (cancelled_at IS NOT NULL)::text FROM parent_packages WHERE id='${PKG_ALDER}'`) === "true", cancelled);
  const alderGone = (await pollUntil(async () => /Cancelled/.test(await alderRow.innerText().catch(() => "")), 8000))
    && (await rowActionCount(alderRow, "Extend")) === 0;
  check("the row now reads Cancelled with no Extend / Cancel",
    alderGone && /Cancelled/.test(await alderRow.innerText()) && (await rowActionCount(alderRow, "Cancel")) === 0, flat(await alderRow.innerText().catch(() => "")).slice(0, 160));
  check("…and Cedar's sale is untouched (still active)", sql(cedarQ).startsWith("active|"), sql(cedarQ));

  check("PRECONDITION: Birch's request is pending", sql(statusQ(PKG_REQUEST)) === "pending", sql(statusQ(PKG_REQUEST)));
  const reqRow = awaiting().locator("tr", { hasText: REF_REQUEST });
  await (await rowAction(reqRow, "Decline")).click();
  const dcText = flat(await modal(page, "Decline this request?").innerText({ timeout: 8000 }).catch(() => "(no modal)"));
  check("Decline on a PENDING request asks \"Decline this request?\" — nothing was charged",
    /Decline this request\?/.test(dcText) && /The request is withdrawn\. Nothing was charged\./.test(dcText),
    dcText.slice(0, 200));
  await modal(page, "Decline this request?").getByRole("button", { name: "Keep it" }).click();
  const dcClosed = await page.getByRole("heading", { name: "Decline this request?" })
    .waitFor({ state: "detached", timeout: 5000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(800);
  check("Keep it declines nothing (DB still pending)",
    dcClosed && sql(statusQ(PKG_REQUEST)) === "pending", `closed ${dcClosed} · ${sql(statusQ(PKG_REQUEST))}`);
  await (await rowAction(reqRow, "Decline")).click();
  await modal(page, "Decline this request?").getByRole("button", { name: "Decline", exact: true }).click();
  const declined = await dbUntil(statusQ(PKG_REQUEST), (v) => v === "cancelled");
  check("Decline moves the PENDING request to cancelled", declined === "cancelled", declined);
  const allQ = `SELECT string_agg(status||':'||coalesce(right(superseded_by::text,3),'-'), ',' ORDER BY requested_at)
                  FROM parent_packages WHERE tenant_id='${TENANT}'`;
  check("every package's status is where the driver put it (Alder cancelled, offer still superseded, request cancelled, Cedar active)",
    sql(allQ) === "cancelled:-,cancelled:3a3,cancelled:-,active:-", sql(allQ));
  await page.getByRole("heading", { name: "Waiting for you to confirm payment (0)" }).waitFor({ timeout: 8000 }).catch(() => {});
  const awaitingAfter = await awaiting().innerText().catch(() => "");
  check("Awaiting now reads (0) and the declined request moved to Who-holds-one as Cancelled",
    /Waiting for you to confirm payment \(0\)/.test(awaitingAfter) &&
      /Cancelled/.test(await held().locator("tr", { hasText: REF_REQUEST }).innerText().catch(() => "")),
    flat(awaitingAfter).slice(0, 120));

  const liveRefQ = `SELECT count(*) FROM package_refunds WHERE tenant_id='${TENANT}' AND reversed_at IS NULL`;
  const allRefQ = `SELECT count(*) FROM package_refunds WHERE tenant_id='${TENANT}'`;
  check("PRECONDITION: the business has no refunds", sql(allRefQ) === "0", sql(allRefQ));
  const alderHeld = held().locator("tr", { hasText: REF_ALDER });
  const reqHeld = held().locator("tr", { hasText: REF_REQUEST });
  check("the paid, cancelled package offers Record refund; the declined (never paid) request does not",
    (await alderHeld.getByRole("button", { name: "Record refund" }).count()) === 1 &&
      (await reqHeld.getByRole("button", { name: "Record refund" }).count()) === 0,
    flat(await alderHeld.innerText().catch(() => "")).slice(0, 160));

  await checkHeldWidth("Record refund");
  const month = sql(`SELECT to_char(app_now() AT TIME ZONE 'Asia/Singapore','YYYY-MM')`);
  sql(`INSERT INTO billing_periods (billing_month, tenant_id, invoices_issued) VALUES ('${month}','${TENANT}',1)`);
  await alderHeld.getByRole("button", { name: "Record refund" }).click();
  await modal(page, "Record a refund").getByLabel("Amount refunded (S$)").fill("120");
  await modal(page, "Record a refund").getByRole("button", { name: "Record refund" }).click();
  const closedMsg = await modal(page, "Record a refund").getByTestId("refund-error").innerText({ timeout: 8000 }).catch(() => "(no message)");
  check("⚠ a refund dated in a CLOSED month is refused in words, the dialog stays open, nothing is written",
    closedMsg === "That month is closed — refunds can only be dated in an open month." && sql(allRefQ) === "0",
    `${closedMsg} · rows ${sql(allRefQ)}`);
  await modal(page, "Record a refund").getByRole("button", { name: "Cancel", exact: true }).click();
  sql(`DELETE FROM billing_periods WHERE tenant_id='${TENANT}' AND billing_month='${month}'`);

  await alderHeld.getByRole("button", { name: "Record refund" }).click();
  await modal(page, "Record a refund").getByLabel("Amount refunded (S$)").fill("120");
  await modal(page, "Record a refund").getByLabel(/Note/).fill("Driver refund");
  await modal(page, "Record a refund").getByRole("button", { name: "Record refund" }).click();
  const refRow = await dbUntil(
    `SELECT amount||'|'||(refunded_on = app_today())::text||'|'||coalesce(note,'-')||'|'||recorded_by
       FROM package_refunds WHERE tenant_id='${TENANT}' AND reversed_at IS NULL`,
    (v) => v !== "");
  check("⚠ Record refund writes ONE live refund — S$120.00, dated today (SGT), with the note, by this admin",
    refRow === `120.00|true|Driver refund|${OWNER}`, refRow);
  let recText = "";
  for (let i = 0; i < 16 && !/Refunded/.test(recText); i++) {
    await page.waitForTimeout(500);
    recText = await cellDetails(alderHeld);
  }
  check("the row's details now read \"Refunded S$120.00 on …\" with Reverse refund (in its menu), and no Record refund",
    /Refunded S\$120\.00 on /.test(recText) &&
      (await rowActionCount(alderHeld, "Reverse refund")) === 1 &&
      (await alderHeld.getByRole("button", { name: "Record refund" }).count()) === 0,
    flat(recText));

  await (await rowAction(alderHeld, "Reverse refund")).click();
  await modal(page, "Reverse this refund?").getByRole("button", { name: "Keep it" }).click();
  await page.waitForTimeout(800);
  check("Reverse → Keep it reverses nothing (still one live refund)", sql(liveRefQ) === "1", sql(liveRefQ));
  await (await rowAction(alderHeld, "Reverse refund")).click();
  await modal(page, "Reverse this refund?").getByRole("button", { name: "Reverse refund" }).click();
  const liveAfter = await dbUntil(liveRefQ, (v) => v === "0");
  await alderHeld.getByRole("button", { name: "Record refund" }).waitFor({ timeout: 8000 }).catch(() => {});
  check("⚠ Reverse refund keeps the row as reversed (by this admin), and Record refund is offered again",
    liveAfter === "0" && sql(allRefQ) === "1" &&
      sql(`SELECT reversed_by FROM package_refunds WHERE tenant_id='${TENANT}'`) === OWNER &&
      (await alderHeld.getByRole("button", { name: "Record refund" }).count()) === 1,
    `live ${liveAfter} · all ${sql(allRefQ)}`);

  await page.goto(`${ADMIN}/settings/packages`, { waitUntil: "networkidle" });
  const retQ = `SELECT is_active::text FROM package_products WHERE id='${PROD_RETIREE}'`;
  check("PRECONDITION: PkgAdm Retiree is on offer", sql(retQ) === "true", sql(retQ));
  const products = section("What you sell");
  const retRow = products.locator("tr", { hasText: "PkgAdm Retiree" });
  await retRow.getByRole("button", { name: "Retire", exact: true }).click();
  await modal(page, "Retire this package?").getByRole("button", { name: "Retire package" }).click();
  const retired = await dbUntil(retQ, (v) => v === "false");
  const showRetired = products.getByRole("checkbox", { name: "Show retired" });
  const hiddenRetired = await pollUntil(async () =>
    (await retRow.count()) === 0 && (await products.locator("tbody tr").count()) === 2, 8000);
  check("The active catalogue hides retired products by default", hiddenRetired && !(await showRetired.isChecked()));
  await showRetired.check();
  const reofferBtn = await retRow.getByRole("button", { name: "Reoffer", exact: true })
    .waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  check("Retire takes it off offer (DB), marks the row retired and offers Reoffer",
    retired === "false" && reofferBtn && /retired/.test(await retRow.innerText()), `${retired} · reoffer ${reofferBtn}`);
  const types = await ctx.newPage();
  types.setDefaultTimeout(15000);
  types.on("pageerror", (e) => pageErrors.push(e.message));
  await types.goto(`${ADMIN}/settings/class-types`, { waitUntil: "networkidle" });
  const privDefault = types.getByLabel("Package to offer for PkgAdm Private");
  await privDefault.waitFor();
  const privOpts = await privDefault.locator("option").allInnerTexts();
  check("…and a retired package can no longer be picked as a category default",
    !privOpts.includes("PkgAdm Retiree") && privOpts.includes("PkgAdm 5 Any"), privOpts.join(" / "));
  await retRow.getByRole("button", { name: "Reoffer", exact: true }).click();
  const reoffered = await dbUntil(retQ, (v) => v === "true");
  const retireBack = await retRow.getByRole("button", { name: "Retire", exact: true })
    .waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  check("Reoffer puts it back on offer", reoffered === "true" && retireBack, `${reoffered} · retire ${retireBack}`);

  const prodCountQ = `SELECT count(*) FROM package_products WHERE tenant_id='${TENANT}'`;
  check("PRECONDITION: the business sells exactly the fixture's three products", sql(prodCountQ) === "3", sql(prodCountQ));
  await products.getByRole("button", { name: "Add package" }).click();
  const pm = modal(page, "Add package");
  await pm.getByRole("heading", { name: "Add package" }).waitFor();
  await pm.getByRole("button", { name: "Create package" }).click();
  const noName = await pm.getByText("The package needs a name.").waitFor({ timeout: 5000 })
    .then(() => true).catch(() => false);
  await page.waitForTimeout(500);
  check("Create with no name is refused (\"The package needs a name.\"), nothing written",
    noName && sql(prodCountQ) === "3", `refusal ${noName} · count ${sql(prodCountQ)}`);
  await pm.getByPlaceholder("10 Group Lessons").fill("PkgAdm Created 8");
  await fieldSelect(pm, "Valid for").selectOption({ label: "PkgAdm Private classes only" });
  await pm.getByPlaceholder("10", { exact: true }).fill("8");
  await pm.getByPlaceholder("40", { exact: true }).fill("45");
  await pm.getByText("Weeks valid", { exact: true }).locator("xpath=..").locator("input").fill("10");
  const sells = await pm.getByText("Sells for S$360.00").waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  await pm.getByRole("button", { name: "Create package" }).click();
  const newProdQ = `SELECT coalesce(category_id::text,'-')||'|'||lesson_count||'|'||rate_per_lesson||'|'||validity_weeks||'|'||
                      is_active||'|'||coalesce(referral_discount_type,'-')
                      FROM package_products WHERE tenant_id='${TENANT}' AND name='PkgAdm Created 8'`;
  const created = await dbUntil(newProdQ, (v) => v !== "");
  check("Create package writes the product: Private only, 8 x S$45, 10 weeks, active, inheriting referrals",
    sells && created === `${CAT_PRIVATE}|8|45.00|10|true|-`, `preview ${sells} · ${created || "(no row)"}`);
  const newRow = await products.locator("tr", { hasText: "PkgAdm Created 8" }).innerText({ timeout: 8000 }).catch(() => "");
  check("…and it appears in What-you-sell (S$360.00, 10 weeks)",
    /S\$360\.00/.test(newRow) && /10 weeks/.test(newRow), flat(newRow));

  await types.reload({ waitUntil: "networkidle" });
  const catsQ = `SELECT string_agg(name, ',' ORDER BY name) FROM class_categories WHERE tenant_id='${TENANT}'`;
  check("PRECONDITION: two class types", sql(catsQ) === "PkgAdm Group,PkgAdm Private", sql(catsQ));
  const addType = async (name) => {
    await types.getByRole("button", { name: "Add class type" }).click();
    await types.locator("#class-type-name").fill(name);
    await modal(types, "Add class type").getByRole("button", { name: "Add", exact: true }).click();
  };
  await addType("PkgAdm Squad");
  const added = await dbUntil(catsQ, (v) => v.includes("PkgAdm Squad"));
  const squadShown = await types.getByRole("cell", { name: "PkgAdm Squad", exact: true })
    .waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  check("Add class type creates it (DB) and lists it", added === "PkgAdm Group,PkgAdm Private,PkgAdm Squad" && squadShown,
    `${added} · listed ${squadShown}`);
  await addType("pkgadm group");
  const dupMsg = await modal(types, "Add class type").getByRole("alert").innerText({ timeout: 5000 }).catch(() => "(no message)");
  check("a same-name class type (any case) is refused by name, nothing written",
    dupMsg.trim() === 'You already have a class type called "pkgadm group".' &&
      sql(catsQ) === "PkgAdm Group,PkgAdm Private,PkgAdm Squad", `${dupMsg} · ${sql(catsQ)}`);
  await modal(types, "Add class type").getByRole("button", { name: "Cancel" }).click();

  const grpQ = `SELECT coalesce(default_product_id::text,'-')||'|'||coalesce(default_capacity::text,'-')
                  FROM class_categories WHERE id='${CAT_GROUP}'`;
  check("PRECONDITION: PkgAdm Group has no package to offer and no max", sql(grpQ) === "-|-", sql(grpQ));
  const saveBar = types.getByTestId("save-bar");
  const saveTypes = () => saveBar.getByRole("button", { name: "Save changes" }).click();
  await types.getByLabel("Package to offer for PkgAdm Group").selectOption({ label: "PkgAdm 10 Group" });
  await saveTypes();
  const withDefault = await dbUntil(grpQ, (v) => v.startsWith(PROD_GROUP));
  check("Package to offer: choosing PkgAdm 10 Group saves it as the class type's renewal default",
    withDefault === `${PROD_GROUP}|-`, withDefault);
  await saveBar.getByText("Saved", { exact: true }).waitFor();
  const cap = types.getByLabel("Most students in PkgAdm Group");
  await cap.fill("6");
  await saveTypes();
  const withCap = await dbUntil(grpQ, (v) => v.endsWith("|6"));
  check("Most students: 6 saves default_capacity 6", withCap === `${PROD_GROUP}|6`, withCap);
  await saveBar.getByText("Saved", { exact: true }).waitFor();
  await cap.fill("0");
  await saveTypes();
  const capMsg = await saveBar.getByRole("alert").innerText({ timeout: 5000 }).catch(() => "(no message)");
  await types.waitForTimeout(500);
  check("Most students 0 is refused by name (\"…a whole number of 1 or more…\"), DB still 6",
    capMsg.trim() === "Most students in PkgAdm Group must be a whole number of 1 or more, or blank for no limit." &&
      sql(grpQ) === `${PROD_GROUP}|6`, `${capMsg} · ${sql(grpQ)}`);

  check("every Supabase call went to the local stack", offLocal.length === 0 && localApiCalls > 0,
    `local ${localApiCalls} · off-local ${offLocal.slice(0, 2).join(", ")}`);
  check("no uncaught page errors", pageErrors.length === 0, pageErrors.join(" || ").slice(0, 200));
} catch (err) {
  check("driver ran to completion", false, String(err).split("\n")[0]);
} finally {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/packages-admin-final.png`, fullPage: true }).catch(() => {});
  await browser.close();
  const passed = results.filter((r) => r.pass).length;
  if (results.length !== EXPECTED_CHECKS) {
    console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS} — a check was skipped or added`);
    process.exitCode = 1;
  }
  if (passed !== results.length) process.exitCode = 1;
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
}
