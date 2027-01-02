// clock: pinnable

import { execFileSync, execSync } from "node:child_process";
import { launch, loginAdmin, ADMIN, EXPO, waitForAny } from "./lib.mjs";

const API_URL = "http://127.0.0.1:54321";
for (const u of [ADMIN, EXPO]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) {
    console.error(`refusing to run against a non-local URL: ${u}`);
    process.exit(2);
  }
}

const EXPECTED_CHECKS = 19;

const DB = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" })
  .split("\n").find((n) => n === "supabase_db_SwimSync");
if (!DB) throw new Error("no running supabase_db_SwimSync container — `supabase start` first");
const sql = (q) =>
  execFileSync("docker", ["exec", "-i", DB, "psql", "-U", "postgres", "-d", "postgres",
    "-v", "ON_ERROR_STOP=1", "-Atc", q], { encoding: "utf8" }).trim();
async function dbUntil(q, ok, ms = 10000) {
  const end = Date.now() + ms; // clock-real: a poll deadline (elapsed time, not a date)
  let v = sql(q);
  while (!ok(v) && Date.now() < end) { // clock-real: the same poll deadline
    await new Promise((r) => setTimeout(r, 300));
    v = sql(q);
  }
  return v;
}

let statusEnv = null;
const key = (k) => {
  if (process.env[k]) return process.env[k];
  statusEnv ??= execSync("supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const m = statusEnv.match(new RegExp(`^${k}="?([^"\\n]+)"?$`, "m"));
  if (!m) throw new Error(`${k} not in \`supabase status -o env\``);
  return m[1];
};
const { createClient } = await import(
  new URL("../../../../SwimChapterAdmin/node_modules/@supabase/supabase-js/dist/index.mjs", import.meta.url).href
);
const service = createClient(API_URL, key("SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const signsIn = async (email, password) => {
  const c = createClient(API_URL, key("ANON_KEY"), { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  return !error && !!data?.session;
};

const ADMIN_ID = "d6000000-0000-0000-0000-0000000000a1";
const EMAIL = "admin-reset-owner@swimsync.test";
const NEW_PASSWORD = `reset-${Date.now()}`; // clock-real: a unique suffix, not a date
const hashQ = `SELECT encrypted_password FROM auth.users WHERE id='${ADMIN_ID}'`;

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const storedSessions = (p) =>
  p.evaluate(() => Object.keys(localStorage).filter((k) => /^sb-.*-auth-token$/.test(k)).length);
const settled = async (p) => {
  const expired = p.getByRole("heading", { name: "Link expired" });
  const form = p.getByRole("button", { name: "Update Password" });
  await waitForAny(expired.or(form), { timeout: 15000 }).catch(() => {});
  if (await expired.isVisible()) return "invalid";
  if (await form.isVisible()) return "valid";
  return `(neither) ${(await p.innerText("body")).replace(/\n/g, " | ").slice(0, 160)}`;
};

const { browser, page } = await launch({ headless: true });
page.setDefaultTimeout(15000);
if (process.env.SHOT_DIR) console.log("shots:", process.env.SHOT_DIR);
let rp = null;

try {
  check("PRECONDITION: the fixture admin exists and signs in with password123",
    sql(`SELECT count(*) FROM auth.users WHERE id='${ADMIN_ID}' AND email='${EMAIL}'`) === "1"
      && await signsIn(EMAIL, "password123"));
  check("PRECONDITION: this run's new password is REFUSED before the reset",
    !(await signsIn(EMAIL, NEW_PASSWORD)), NEW_PASSWORD);
  const hash0 = sql(hashQ);

  await loginAdmin(page, EMAIL);
  check("PRECONDITION: the admin is signed in (a stored session exists)",
    !page.url().includes("/login") && (await storedSessions(page)) === 1, page.url());
  await page.goto(`${ADMIN}/reset-password#error=access_denied&error_code=otp_expired` +
    `&error_description=Email+link+is+invalid+or+has+expired`, { waitUntil: "domcontentloaded" });
  const errBranch = await settled(page);
  check("⚠ an #error= link reads \"Link expired\" even with a live session (no password form)",
    errBranch === "invalid" && (await page.locator('input[type="password"]').count()) === 0, errBranch);
  check("…and offers Request New Link → /forgot-password",
    (await page.getByRole("link", { name: "Request New Link" }).getAttribute("href").catch(() => null))
      === "/forgot-password");

  const want = `${ADMIN}/reset-password`;
  const { data: link, error: linkErr } = await service.auth.admin.generateLink({
    type: "recovery", email: EMAIL, options: { redirectTo: want },
  });
  if (linkErr) throw new Error(`generateLink(recovery): ${linkErr.message} — reload the fixture`);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  rp = await ctx.newPage();
  rp.setDefaultTimeout(15000);
  await rp.goto(link.properties.action_link, { waitUntil: "domcontentloaded" });
  await rp.waitForURL((u) => u.href.startsWith(want), { timeout: 15000 }).catch(() => {});
  const landed = rp.url().startsWith(want);
  check("the verify redirect lands on the admin's /reset-password", landed, rp.url().split("#")[0]);
  if (!landed) {
    throw new Error(`redirect not allow-listed: ${want} is not in supabase/config.toml ` +
      `additional_redirect_urls, so GoTrue sent the link to ${rp.url().split("#")[0]} (§7.41) — run the admin on :3000`);
  }
  const validBranch = await settled(rp);
  check("⚠ a VALID recovery link renders the Set New Password form (not \"Link expired\")",
    validBranch === "valid", validBranch);
  const shown = await rp.getByTestId("reset-account").innerText().catch(() => null);
  check("…and names the account it is for (the recovery session's email)", shown === EMAIL, String(shown));

  const pwField = (label) => rp.locator("form > div")
    .filter({ has: rp.getByText(label, { exact: true }) }).locator('input[type="password"]');
  const newPw = pwField("New Password");
  const confirmPw = pwField("Confirm New Password");
  const submit = rp.getByRole("button", { name: "Update Password" });
  const errorText = rp.locator('p[role="alert"]');

  await newPw.fill(NEW_PASSWORD);
  await confirmPw.fill(`${NEW_PASSWORD}x`);
  await submit.click();
  const mismatchMsg = await errorText.innerText({ timeout: 8000 }).catch(() => "(no error shown)");
  check("a mismatched confirmation is refused: \"Passwords do not match.\"",
    mismatchMsg === "Passwords do not match.", mismatchMsg);
  const hashAfterMismatch = await dbUntil(hashQ, (v) => v !== hash0, 2500);
  check("…the stored password hash is UNCHANGED", hashAfterMismatch === hash0);

  const SHORT = "short7x";
  await newPw.fill(SHORT);
  await confirmPw.fill(SHORT);
  await submit.click();
  const shortMsg = await errorText.filter({ hasText: "8 characters" })
    .innerText({ timeout: 8000 }).catch(async () => (await errorText.innerText().catch(() => "(no error shown)")));
  check("a 7-character password is refused: \"Password must be at least 8 characters.\"",
    shortMsg === "Password must be at least 8 characters.", shortMsg);
  const hashAfterShort = await dbUntil(hashQ, (v) => v !== hash0, 2500);
  check("…the stored password hash is UNCHANGED", hashAfterShort === hash0);

  await newPw.fill(NEW_PASSWORD);
  await confirmPw.fill(NEW_PASSWORD);
  await submit.click();
  const done = await rp.getByRole("heading", { name: "Password updated" })
    .waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  check("Update Password → \"Password updated\"", done,
    done ? "" : (await rp.innerText("body")).replace(/\n/g, " | ").slice(0, 200));
  const hashAfter = await dbUntil(hashQ, (v) => v !== hash0);
  check("⚠ the stored password hash CHANGED", hashAfter !== hash0);
  check("⚠ the NEW password signs in (fresh anon client)", await signsIn(EMAIL, NEW_PASSWORD), NEW_PASSWORD);
  check("⚠ password123 no longer signs in", !(await signsIn(EMAIL, "password123")));
  const left = await (async () => {
    const end = Date.now() + 5000; // clock-real: a poll deadline (elapsed time, not a date)
    let n = await storedSessions(rp);
    while (n !== 0 && Date.now() < end) { await rp.waitForTimeout(250); n = await storedSessions(rp); } // clock-real: the same poll deadline
    return n;
  })();
  check("the recovery session is signed out afterwards (clean re-login)", left === 0, `stored sessions ${left}`);
  check("…and Back to Sign In → /login",
    (await rp.getByRole("link", { name: "Back to Sign In" }).getAttribute("href").catch(() => null)) === "/login");

  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const again = await ctx2.newPage();
  await again.goto(link.properties.action_link, { waitUntil: "domcontentloaded" });
  await again.waitForURL((u) => u.href.startsWith(want), { timeout: 15000 }).catch(() => {});
  const reuse = await settled(again);
  check("re-opening the SAME link after use reads \"Link expired\"", reuse === "invalid", reuse);
  await ctx2.close();
} catch (err) {
  check("driver ran to completion", false, String(err).split("\n")[0]);
} finally {
  if (process.env.SHOT_DIR) {
    await page.screenshot({ path: `${process.env.SHOT_DIR}/admin-reset-password-error-link.png`, fullPage: true }).catch(() => {});
    if (rp) await rp.screenshot({ path: `${process.env.SHOT_DIR}/admin-reset-password-final.png`, fullPage: true }).catch(() => {});
  }
  await browser.close();
  const passed = results.filter((r) => r.pass).length;
  if (results.length !== EXPECTED_CHECKS) {
    console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS} — a check was skipped or added`);
    process.exitCode = 1;
  }
  if (passed !== results.length) process.exitCode = 1;
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
}
