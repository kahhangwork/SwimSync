// clock: pinnable

import { createHmac } from "node:crypto";
import { execFileSync, execSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { ADMIN, launch, loginAdmin, pollUntil, rowAction, sql } from "./lib.mjs";

const API = "http://127.0.0.1:54321";
if (!["localhost", "127.0.0.1"].includes(new URL(ADMIN).hostname)) {
  console.error(`refusing to run against a non-local URL: ${ADMIN}`);
  process.exit(2);
}
const offered = execFileSync("docker", ["exec", "supabase_auth_SwimSync", "printenv", "GOTRUE_MFA_TOTP_ENROLL_ENABLED"], { encoding: "utf8" }).trim();
if (offered !== "true") {
  console.error("Authenticator codes are off on the local stack. Restart it so it reads supabase/config.toml.");
  process.exit(2);
}

const EXPECTED_CHECKS = 30;
const SCHOOL = "d9200000-0000-0000-0000-000000000001";
const OWNER = "two-step-owner@swimsync.test";
const PLATFORM = "two-step-platform@swimsync.test";
const MEMBER = "two-step-admin@swimsync.test";
const INVITED = "two-step-invited@swimsync.test";
const MEMBER_ID = "d9200000-0000-0000-0000-0000000000a3";
const CODE_FIRST = "Sign in again and enter the code from your authenticator app, then try again.";

const env = execSync("supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const key = (name) => env.match(new RegExp(`^${name}="?([^"\\n]+)"?$`, "m"))[1];
const ANON = key("ANON_KEY");
const { createClient } = await import(
  new URL("../../../../SwimChapterAdmin/node_modules/@supabase/supabase-js/dist/index.mjs", import.meta.url).href
);
const service = createClient(API, key("SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

const results = [];
const check = (name, pass, detail = "") => {
  results.push(Boolean(pass));
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`);
};
const turnSwitch = (on) => sql(`DELETE FROM private.two_step_required; ${on ? "INSERT INTO private.two_step_required VALUES (true);" : ""}`);
const authenticators = (id) => sql(`SELECT count(*) FROM auth.mfa_factors WHERE user_id = '${id}' AND status = 'verified'`);

async function codeFor(secret) {
  const { headers } = await fetch(`${API}/auth/v1/health`, { headers: { apikey: ANON } });
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/=+$/, "")].map((ch) => abc.indexOf(ch).toString(2).padStart(5, "0")).join("");
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.parse(headers.get("date")) / 30000)));
  const mac = createHmac("sha1", Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))).update(counter).digest();
  const at = mac[19] & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1e6).padStart(6, "0");
}

const { browser } = await launch();
const pages = [];
async function fresh() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  pages.push(page);
  return page;
}
const at = (page, path) => page.waitForURL((u) => u.pathname === path).then(() => true, () => false);
const titled = (page, name) => page.getByRole("heading", { name, exact: true }).waitFor().then(() => true, () => false);
const shot = async (page, name) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/two-step-${name}.png` });
};
async function enter(page, secret, button = "Continue") {
  await page.getByLabel("6-digit code").fill(await codeFor(secret));
  await page.getByRole("button", { name: button, exact: true }).click();
}
async function pair(page, name) {
  await page.getByRole("button", { name: "Show QR code" }).click();
  const secret = (await page.getByTestId("pairing-key").textContent()).trim();
  await page.getByAltText("QR code for your authenticator app").evaluate((i) => i.decode());
  await shot(page, name);
  await enter(page, secret, "Finish");
  return secret;
}
const passwordField = (page, label) =>
  page.locator("form > div").filter({ has: page.getByText(label, { exact: true }) }).locator('input[type="password"]');
const showsChild = (page) =>
  page.getByRole("row").filter({ hasText: "TwoStep Child" }).waitFor().then(() => true, () => false);
const tokenOf = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k)))).access_token);
const as = (token) => createClient(API, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
const children = async (token) => (await as(token).from("students").select("full_name")).data?.map((s) => s.full_name).join() ?? "(error)";
async function route(path, token) {
  const source = readFileSync(new URL(`../../../../SwimChapterAdmin/app/api/${path}/route.ts`, import.meta.url), "utf8");
  const method = source.includes("function GET") ? "GET" : "POST";
  const res = await fetch(`${ADMIN}/api/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(method === "POST" ? { body: "{}" } : {}),
  });
  return { path, status: res.status, error: (await res.json().catch(() => ({}))).error ?? "" };
}
const routes = readdirSync(new URL("../../../../SwimChapterAdmin/app/api/", import.meta.url), { withFileTypes: true })
  .filter((r) => r.isDirectory() && r.name !== "version").map((r) => r.name);

try {
  turnSwitch(false);
  const member = await fresh();
  await loginAdmin(member, MEMBER);
  await member.goto(`${ADMIN}/students`);
  check("switch off, no authenticator: an admin works on a password alone",
    await showsChild(member));
  const passwordOnly = await tokenOf(member);

  turnSwitch(true);
  check("turned on while signed in: the open sign-in reads no children at once", (await children(passwordOnly)) === "");
  await member.getByRole("link", { name: "Classes", exact: true }).click();
  check("…and the next page opens setup instead", (await at(member, "/two-step")) && (await titled(member, "Set up two-step sign-in")), member.url());

  const refusals = [];
  for (const path of routes) refusals.push(await route(path, passwordOnly));
  const let_in = refusals.filter((r) => r.status !== 403);
  check(`all ${routes.length} server routes refuse a password-only sign-in`, routes.length >= 18 && let_in.length === 0, JSON.stringify(let_in));
  check("…and a school route says what to do", refusals.find((r) => r.path === "list-admins").error === CODE_FIRST);
  const logo = (token) => as(token).storage.from("tenant-logos").upload(`${SCHOOL}/logo`, new Blob(["x"], { type: "image/png" }), { upsert: true });
  check("storage refuses a logo from a password-only sign-in", Boolean((await logo(passwordOnly)).error));

  const memberKey = await pair(member, "1-setup");
  check("one authenticator is enough for an admin who isn't the owner, and the asked page opens", await at(member, "/classes"), member.url());
  const withCode = await tokenOf(member);
  check("the same admin reads the child after the code", (await children(withCode)) === "TwoStep Child");
  check("…and the same route answers", (await route("list-admins", withCode)).status === 200);
  const saved = await logo(withCode);
  check("…and storage takes the logo", !saved.error, saved.error?.message);
  await as(withCode).storage.from("tenant-logos").remove([`${SCHOOL}/logo`]);

  const again = await fresh();
  const asked = new Set();
  again.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (r.method() !== "OPTIONS" && path.startsWith("/rest/v1/")) asked.add(path.slice(9));
  });
  await loginAdmin(again, MEMBER);
  check("a new sign-in asks for the code", await titled(again, "Enter your code"), again.url());
  await shot(again, "2-code");
  const extra = [...asked].filter((x) => !["profiles", "rpc/two_step_status"].includes(x));
  check("…and no admin data is requested before it", extra.length === 0, extra.join());
  await again.goto(`${ADMIN}/students?status=active`);
  check("opening a page directly asks too", await at(again, "/two-step"), again.url());
  await again.getByLabel("6-digit code").fill(await codeFor("AAAAAAAAAAAAAAAA"));
  await again.getByRole("button", { name: "Continue", exact: true }).click();
  const refused = await again.locator('p[role="alert"]').textContent();
  check("a code from another authenticator is refused", refused.startsWith("That code didn't work"), refused);
  await enter(again, memberKey);
  check("the right code opens the page that was asked for, filters kept",
    (await at(again, "/students")) && again.url().includes("status=active"), again.url());

  const owner = await fresh();
  await loginAdmin(owner, OWNER);
  await titled(owner, "Set up two-step sign-in");
  await pair(owner, "3-owner");
  check("the owner must add a backup", await titled(owner, "Add a backup"));
  await owner.goto(`${ADMIN}/students`);
  check("…and no admin page opens until then", await at(owner, "/two-step"), owner.url());
  const ownerBackup = await pair(owner, "4-backup");
  check("…then the admin panel opens", await at(owner, "/students"), owner.url());

  const invite = await fetch(`${ADMIN}/api/invite-admin`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await tokenOf(owner)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "TwoStep Invited", email: INVITED, roleId: sql(`SELECT admin_role_id FROM profiles WHERE id = '${MEMBER_ID}'`) }),
  }).then((r) => r.json());
  const invited = await fresh();
  await invited.goto(invite.inviteLink);
  for (const label of ["Choose a Password", "Confirm Password"]) await passwordField(invited, label).fill("password123");
  await invited.getByRole("button", { name: "Set Password & Continue" }).click();
  check("a newly invited admin can choose a password",
    await titled(invited, "You're all set"), JSON.stringify(invite).slice(0, 200));
  await loginAdmin(invited, INVITED);
  check("…and is taken to setup at the first sign-in", await titled(invited, "Set up two-step sign-in"), invited.url());

  const link = await service.auth.admin.generateLink({ type: "recovery", email: OWNER, options: { redirectTo: `${ADMIN}/reset-password` } });
  const reset = await fresh();
  await reset.goto(link.data.properties.action_link);
  check("a password reset link asks for the code first",
    (await reset.getByLabel("6-digit code").waitFor().then(() => true, () => false)) && (await reset.locator('input[type="password"]').count()) === 0, reset.url());
  await enter(reset, ownerBackup);
  for (const label of ["New Password", "Confirm New Password"]) await passwordField(reset, label).fill("password456");
  await reset.getByRole("button", { name: "Update Password" }).click();
  check("…takes one from the backup, then saves the new password", await titled(reset, "Password updated"));

  const platform = await fresh();
  await loginAdmin(platform, PLATFORM);
  await titled(platform, "Set up two-step sign-in");
  await pair(platform, "5-platform");
  check("a platform admin must add a backup too", await titled(platform, "Add a backup"));
  await pair(platform, "6-platform-backup");
  await at(platform, "/platform");
  await platform.getByLabel("Search businesses").fill("TwoStep Swim");
  await (await rowAction(platform.getByRole("row").filter({ hasText: "TwoStep Swim" }), "Reset two-step sign-in")).click();
  const dialog = platform.locator("div.fixed.inset-0").filter({ has: platform.getByRole("heading", { name: "Reset two-step sign-in — TwoStep Swim" }) });
  await dialog.getByLabel("Admin", { exact: true }).selectOption({ label: "TwoStep Admin" });
  const press = dialog.getByRole("button", { name: "Reset two-step sign-in" });
  check("a reset can't be pressed until someone is named as approving it", await press.isDisabled());
  await dialog.getByLabel("Approved by").fill("TwoStep Owner");
  await shot(platform, "7-reset");
  await press.click();
  check("the platform admin resets a lost phone",
    await platform.getByText(`Two-step sign-in was reset for ${MEMBER}. They're signed out everywhere.`).waitFor().then(() => true, () => false));
  check("…the authenticator is gone and the record names who approved it",
    authenticators(MEMBER_ID) === "0"
      && sql(`SELECT new_value->>'approved_by' FROM audit_log WHERE action = 'two_step_reset' AND entity_id = '${MEMBER_ID}'`) === "TwoStep Owner");
  check("…their old sign-in reads nothing", (await children(withCode)) === "");
  await again.goto(`${ADMIN}/classes`);
  check("…and their open browser goes to the login page", await at(again, "/login"), again.url());
  await shot(again, "8-signed-out");

  turnSwitch(false);
  await loginAdmin(again, MEMBER);
  await again.goto(`${ADMIN}/students`);
  check("switched off again: that admin is back on a password alone",
    await showsChild(again), again.url());
} catch (err) {
  check("driver ran to completion", false, String(err).split("\n").slice(0, 3).join(" "));
  for (const p of pages) console.log("  at", p.url(), (await p.innerText("body").catch(() => "")).slice(0, 200).replace(/\n/g, " | "));
} finally {
  turnSwitch(false);
  check("the switch is left off", await pollUntil(() => sql("SELECT count(*) FROM private.two_step_required") === "0", 3000));
  await browser.close();
  const passed = results.filter(Boolean).length;
  if (results.length !== EXPECTED_CHECKS) console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS}`);
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
  process.exitCode = passed === results.length && results.length === EXPECTED_CHECKS ? 0 : 1;
}
