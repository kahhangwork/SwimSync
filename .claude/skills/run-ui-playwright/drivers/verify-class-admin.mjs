// clock: pinnable

import { execFileSync } from "node:child_process";
import { launch, loginAdmin, sgLabel, ADMIN, EXPO, rowIn } from "./lib.mjs";

const API = "http://127.0.0.1:54321";
for (const u of [ADMIN, EXPO]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) {
    console.error(`refusing to run against a non-local URL: ${u}`);
    process.exit(2);
  }
}

const EXPECTED_CHECKS = 18;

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

const TENANT = "d4000000-0000-0000-0000-000000000001";
const OWNER = "d4000000-0000-0000-0000-0000000000a1";
const CLASS = "d4000000-0000-0000-0000-0000000000c1";
const ONGOING = "d4000000-0000-0000-0000-0000000005a2";
const HISTORY = "d4000000-0000-0000-0000-0000000005a1";
if (sql(`SELECT count(*) FROM classes WHERE id='${CLASS}'`) !== "1") {
  throw new Error("fixture not loaded — load fixtures-class-admin.sql first");
}
const TODAY = sql(`SELECT today_sg()`);
const LATE_FROM = sql(`SELECT r.effective_from FROM coach_rates r JOIN coaches c ON c.id = r.coach_id
                        WHERE c.profile_id='d4000000-0000-0000-0000-0000000000a4' AND r.role='shadow'`);
const ONGOING_FROM = sql(`SELECT effective_from FROM class_shadow_coaches WHERE id='${ONGOING}'`);
const [HIST_FROM, HIST_TO] = sql(`SELECT effective_from||'|'||effective_to FROM class_shadow_coaches WHERE id='${HISTORY}'`).split("|");
const fmt = (d) => sgLabel(d);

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

const drawer = page.getByRole("dialog", { name: "ClsAdm Squad" });
const section = drawer.locator("section", { hasText: "Shadow coaches" });
const rows = section.locator("li");
const errLine = section.locator('p[role="alert"]');
const warning = section.locator('p[role="status"]');
const pick = section.locator("select");
const fromInput = section.locator('input[aria-label="Shadowing from"]');
const rowTexts = async () => (await rows.allInnerTexts()).map(flat);
const warnText = async () => (await warning.count()) === 0 ? "(none)" : flat(await warning.innerText());
async function openDrawer() {
  await (await rowIn(page.locator("table"), "ClsAdm Squad")).getByRole("button", { name: /See students/ }).click();
  await drawer.waitFor();
}
async function sectionSettled(ms = 10000) {
  const end = Date.now() + ms; // clock-real: a poll deadline (elapsed time, not a date)
  while (Date.now() < end) { // clock-real: a poll deadline (elapsed time, not a date)
    if ((await rows.count()) > 0 || (await errLine.count()) > 0) return;
    await page.waitForTimeout(200);
  }
}

const shadowQ = `SELECT count(*)||'/'||count(*) FILTER (WHERE effective_to IS NULL)
                   FROM class_shadow_coaches WHERE class_id='${CLASS}'`;
const ongoingQ = `SELECT coalesce(effective_to::text,'∅')||'|'||coalesce(ended_by::text,'∅')||'|'||(ended_at IS NOT NULL)
                    FROM class_shadow_coaches WHERE id='${ONGOING}'`;

try {
  await loginAdmin(page, "class-admin-owner@swimsync.test");
  await page.goto(`${ADMIN}/classes`, { waitUntil: "networkidle" });
  await rowIn(page.locator("table"), "ClsAdm Squad", { timeout: 30000 });

  check("PRECONDITION: two assignments on the class, one ongoing (from ≥7 days ago), nothing ended on it",
    sql(shadowQ) === "2/1" && sql(ongoingQ) === "∅|∅|false" &&
      sql(`SELECT '${ONGOING_FROM}'::date <= today_sg() - 7`) === "t",
    `${sql(shadowQ)} · ${sql(ongoingQ)} · from ${ONGOING_FROM}`);

  let hits = 0;
  const isShadowGet = (url) => {
    const u = new URL(url);
    return u.origin === API && u.pathname === "/rest/v1/class_shadow_coaches" &&
      u.searchParams.get("class_id") === `eq.${CLASS}`;
  };
  const fail500 = (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    hits++;
    return route.fulfill({ status: 500, contentType: "application/json",
      body: JSON.stringify({ message: "forced by driver", code: "P0001" }) });
  };
  await page.route(isShadowGet, fail500);
  await openDrawer();
  await sectionSettled();
  await page.waitForTimeout(800);
  const errShown = (await errLine.count()) ? flat(await errLine.innerText()) : "(no error line)";
  check("⚠ a failed shadow load shows the error, not an empty 'nobody shadows' list",
    errShown === "forced by driver" && (await rows.count()) === 0,
    `${errShown} · rows ${await rows.count()}`);
  await page.unroute(isShadowGet, fail500);
  check("the route matched exactly the one class_shadow_coaches GET", hits === 1, `hits ${hits}`);

  await drawer.getByRole("button", { name: "Close" }).click();
  await drawer.waitFor({ state: "hidden" });
  await openDrawer();
  await sectionSettled();

  const listed = await rowTexts();
  check("unrouted, the drawer lists the ongoing assignment AND the ended one (history is shown, not hidden)",
    listed.length === 2 &&
      listed[0] === `ClsAdm Shadow ${fmt(ONGOING_FROM)} – ongoing End` &&
      listed[1] === `ClsAdm Shadow ${fmt(HIST_FROM)} – ${fmt(HIST_TO)} ended` &&
      (await errLine.count()) === 0,
    listed.join(" | "));

  const offered = (await pick.locator("option").allInnerTexts()).map(flat);
  check("Add a shadow offers the two free coaches — not the ongoing shadow, not the class's own coach",
    offered.join(",") === "Add a shadow…,ClsAdm Norate,ClsAdm Late", offered.join(","));

  check("PRECONDITION: no warning with nobody picked", (await warnText()) === "(none)", await warnText());

  const TAIL = "Set one on Coaches before payroll — without a rate in force the whole business's payroll run will refuse rather than pay the wrong rate.";
  await pick.selectOption({ label: "ClsAdm Norate" });
  const noneWarn = await warning.waitFor({ timeout: 3000 }).then(warnText).catch(() => "(none)");
  check("⚠ picking a coach with a TEACHING rate but no shadow rate warns 'no shadow rate yet'",
    noneWarn === `This coach has no shadow rate yet. ${TAIL}`, noneWarn);

  await pick.selectOption({ label: "ClsAdm Late" });
  await page.waitForTimeout(300);
  const lateWarn = await warnText();
  check("picking a coach whose shadow rate starts later warns 'only starts on <that date>'",
    lateWarn === `This coach's shadow rate only starts on ${fmt(LATE_FROM)}, after this assignment does. ${TAIL}`,
    lateWarn);

  await fromInput.fill(LATE_FROM);
  await page.waitForTimeout(300);
  check("…and an assignment starting ON the rate's first day clears it (a date, not a boolean)",
    (await warnText()) === "(none)", await warnText());

  await fromInput.fill("");
  await pick.selectOption({ index: 0 });
  await page.waitForTimeout(300);
  check("picking wrote nothing (still 2 assignments, 1 ongoing), and the warning clears with the pick",
    sql(shadowQ) === "2/1" && sql(ongoingQ) === "∅|∅|false" && (await warnText()) === "(none)",
    `${sql(shadowQ)} · ${sql(ongoingQ)} · ${await warnText()}`);

  const histQ = `SELECT effective_from||'|'||effective_to FROM class_shadow_coaches WHERE id='${HISTORY}'`;
  check("PRECONDITION (before End): 2 rows, the ongoing one unstamped, the history row as loaded",
    sql(shadowQ) === "2/1" && sql(ongoingQ) === "∅|∅|false" && sql(histQ) === `${HIST_FROM}|${HIST_TO}`,
    `${sql(shadowQ)} · ${sql(ongoingQ)} · ${sql(histQ)}`);

  const reloaded = page.waitForResponse((r) => isShadowGet(r.url()) && r.request().method() === "GET" &&
    r.status() === 200, { timeout: 10000 }).catch(() => null);
  await rows.filter({ hasText: "ongoing" }).getByRole("button", { name: "End" }).click();
  const ended = await dbUntil(ongoingQ, (v) => !v.startsWith("∅"));
  check("⚠ End stamps effective_to = the DB's today_sg()", ended.split("|")[0] === TODAY,
    `effective_to ${ended.split("|")[0]} · today_sg ${TODAY}`);
  check("…ended_by = this admin's profile, ended_at set", ended === `${TODAY}|${OWNER}|true`, ended);
  check("⚠ …and the row COUNT is unchanged — ended, never deleted (a DELETE claws back paid wages)",
    sql(shadowQ) === "2/0" && sql(histQ) === `${HIST_FROM}|${HIST_TO}` &&
      sql(`SELECT count(*) FROM class_shadow_coaches WHERE tenant_id='${TENANT}'`) === "2",
    `${sql(shadowQ)} · history ${sql(histQ)}`);

  const gotReload = !!(await reloaded);
  const endT = Date.now() + 8000; // clock-real: a poll deadline (elapsed time, not a date)
  let after = await rowTexts();
  while (!after[0]?.endsWith(" ended") && Date.now() < endT) { await page.waitForTimeout(200); after = await rowTexts(); } // clock-real: a poll deadline (elapsed time, not a date)
  check("the drawer re-reads and shows it ENDED today — no End button left, no error",
    gotReload && after.length === 2 &&
      after[0] === `ClsAdm Shadow ${fmt(ONGOING_FROM)} – ${fmt(TODAY)} ended` &&
      (await section.getByRole("button", { name: "End" }).count()) === 0 && (await errLine.count()) === 0,
    `reload ${gotReload} · ${after.join(" | ")}`);

  const offeredAfter = (await pick.locator("option").allInnerTexts()).map(flat);
  await pick.selectOption({ label: "ClsAdm Shadow" });
  await page.waitForTimeout(300);
  check("the ended coach is offered again, and (rate in force since 60 days ago) draws no warning",
    offeredAfter.includes("ClsAdm Shadow") && (await pick.inputValue()) !== "" && (await warnText()) === "(none)",
    `${offeredAfter.join(",")} · picked ${(await pick.inputValue()) !== ""} · ${await warnText()}`);

  check("every Supabase call went to the local stack", offLocal.length === 0 && localApiCalls > 0,
    `local ${localApiCalls} · off-local ${offLocal.slice(0, 2).join(", ")}`);
  check("no uncaught page errors", pageErrors.length === 0, pageErrors.join(" || ").slice(0, 200));
} catch (err) {
  check("driver ran to completion", false, String(err).split("\n")[0]);
} finally {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/class-admin-final.png`, fullPage: true }).catch(() => {});
  await browser.close();
  const passed = results.filter((r) => r.pass).length;
  if (results.length !== EXPECTED_CHECKS) {
    console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS} — a check was skipped or added`);
    process.exitCode = 1;
  }
  if (passed !== results.length) process.exitCode = 1;
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
}
