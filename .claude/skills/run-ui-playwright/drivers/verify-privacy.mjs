// clock: pinnable

import os from "node:os";
import { execSync } from "node:child_process";
import { acceptPolicy, launch, loginExpo, onTop, parentLoaded, pollUntil, sql, tap, waitForAny, waitForNone, EXPO } from "./lib.mjs";

const EXPECTED_CHECKS = 27;
const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const API_URL = "http://127.0.0.1:54321";
const FAMILY = "privacy-family@swimsync.test";
const NEW = "privacy-new@swimsync.test";
const OLD_SITE = "privacy-old-site@swimsync.test";
const INVITED = "privacy-invited@swimsync.test";
const COACH = "coach@swimsync.test";
const GATE = "Before you continue";
const NOTE = "We've updated our privacy policy, click here to see details";
const NOT_SAVED = "That could not be saved. Try again.";
const RECORD = /\/rpc\/record_my_privacy/;
const STEP = /\/rpc\/my_privacy_step/;

const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};
const ok = (p) => p.then(() => true, () => false);

let statusEnv = null;
const key = (k) => {
  if (process.env[k]) return process.env[k];
  statusEnv ??= execSync("supabase status -o env", { encoding: "utf8" });
  return statusEnv.match(new RegExp(`^${k}="?([^"\\n]+)"?$`, "m"))[1];
};
const { createClient } = await import(
  new URL("../../../../SwimChapterAdmin/node_modules/@supabase/supabase-js/dist/index.mjs", import.meta.url).href
);
const client = (k) => createClient(API_URL, key(k), { auth: { persistSession: false } });
const kindsOf = (email) =>
  sql(`SELECT coalesce(string_agg(r.kind, ',' ORDER BY r.kind), 'none') FROM private.privacy_records r JOIN auth.users u ON u.id = r.profile_id WHERE u.email = '${email}'`);

if (kindsOf(FAMILY) !== "joined_before") {
  console.error(`✗ ${FAMILY} is not in its starting state — load fixtures-privacy.sql`);
  process.exit(1);
}

const browsers = [];
const fresh = async () => {
  const b = await launch({ mobile: true });
  browsers.push(b.browser);
  return b;
};
const shows = (page, text, timeout = 30000) => ok(waitForAny(page.getByText(text, { exact: true }), { timeout }));
const count = (page, text) => onTop(page.getByText(text, { exact: true })).count();
const home = async (page) => {
  const there = await ok(waitForAny(page.getByText(/^Hi /), { timeout: 45000 }));
  if (there) await parentLoaded(page);
  return there;
};
const answered = async (page, act) => {
  const reply = page.waitForResponse((r) => STEP.test(r.url()) && r.request().method() === "POST", { timeout: 45000 });
  await act();
  await reply;
  await page.waitForTimeout(1000);
};
const reload = (page) => answered(page, () => page.reload({ waitUntil: "domcontentloaded" }));
const tabs = (page) => onTop(page.locator('a[href="/billing"]')).count();
const staysOnPolicy = async (page) => {
  await page.goto(`${EXPO}/privacy`, { waitUntil: "domcontentloaded" });
  const there = await shows(page, "Privacy policy", 45000);
  await page.waitForTimeout(3000);
  return there && new URL(page.url()).pathname === "/privacy" && (await count(page, "Privacy policy")) === 1;
};
const shot = (page, n) => page.screenshot({ path: `${SHOT}/privacy-${n}.png` });

try {
  {
    const { browser, page } = await fresh();
    check("1: signed out, the policy page opens and stays open", await staysOnPolicy(page), page.url());
    await shot(page, "1-policy");
    await page.goto(`${EXPO}/register`, { waitUntil: "domcontentloaded" });
    check("2: Create Account starts with the policy", await shows(page, "Before you sign up", 45000));
    check("2: the sign-up form is not on the screen yet", (await onTop(page.getByPlaceholder("Sarah Tan")).count()) === 0);
    const box = page.getByRole("checkbox", { name: /I accept the privacy policy/ });
    const go = page.getByRole("button", { name: "Continue", exact: true });
    check("2: the box starts empty and Continue is off", (await box.getAttribute("aria-checked")) === "false" && (await go.isDisabled()));
    await shot(page, "2-accept");
    await acceptPolicy(page);
    await waitForAny(page.getByPlaceholder("Sarah Tan"), { timeout: 30000 });
    await onTop(page.getByPlaceholder("Sarah Tan")).fill("Privacy New");
    await onTop(page.getByPlaceholder("you@email.com")).fill(NEW);
    await onTop(page.getByPlaceholder("9123 4567")).fill("90008800");
    const passwordUnder = (label) => onTop(page.getByText(label, { exact: true })).locator("xpath=..").locator('input[type="password"]');
    await passwordUnder("Password").fill("password123");
    await passwordUnder("Confirm Password").fill("password123");
    await answered(page, () => tap(page.getByRole("button", { name: "Create Account", exact: true }), "create account"));
    check("2: Home opens after signing up", await home(page), page.url());
    check("2: the record says accepted", kindsOf(NEW) === "accepted", kindsOf(NEW));
    check("2: a parent who just accepted sees no note", (await count(page, NOTE)) === 0);
    await browser.close();
  }

  {
    const { error } = await client("ANON_KEY").auth.signUp({
      email: OLD_SITE, password: "password123", options: { data: { full_name: "Old Site", role: "parent" } },
    });
    check("3: an old saved copy of the website can still sign someone up", !error, error?.message);
    const { browser, page } = await fresh();
    await loginExpo(page, OLD_SITE);
    check("3: that parent is asked to accept", await shows(page, GATE));
    check("3: the step replaces the tabs, it does not cover them", (await tabs(page)) === 0);
    await shot(page, "3-gate");
    await page.route(RECORD, (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"message":"no"}' }));
    await acceptPolicy(page, GATE);
    check("3: when it can't be saved, the screen says so and stays", (await shows(page, NOT_SAVED)) && (await count(page, GATE)) === 1);
    await page.unroute(RECORD);
    await tap(page.getByRole("button", { name: "Continue", exact: true }), "Continue again");
    check("3: accepting opens Home", await home(page));
    await reload(page);
    check("3: and it is not asked again", (await home(page)) && (await count(page, GATE)) === 0);
    await browser.close();
  }

  {
    const { data, error } = await client("SERVICE_ROLE_KEY").auth.admin.generateLink({
      type: "invite", email: INVITED, options: { data: { role: "parent", full_name: "" }, redirectTo: `${EXPO}/accept-invite` },
    });
    if (error) throw error;
    const { browser, page } = await fresh();
    await page.goto(data.properties.action_link, { waitUntil: "domcontentloaded" });
    check("4: an invite starts with the policy", await shows(page, "Before you set up your account", 45000), page.url());
    await page.goto(`${EXPO}/home`, { waitUntil: "domcontentloaded" });
    check("4: going straight to Home instead still asks", await shows(page, GATE, 45000), page.url());
    await acceptPolicy(page, GATE);
    check("4: accepting there opens Home", await home(page));
    await browser.close();
  }

  {
    const { browser, page } = await fresh();
    await page.route(STEP, (r) => r.fulfill({ status: 404, contentType: "application/json", body: '{"code":"PGRST202","message":"missing"}' }));
    await loginExpo(page, FAMILY);
    check("5: with the database change missing, Home still opens", await home(page));
    await page.unroute(STEP);
    await reload(page);
    await home(page);
    check("5: a family from before sees the note inside Home, tabs and all", (await shows(page, NOTE)) && (await tabs(page)) > 0);
    await shot(page, "5-note");
    await tap(page.getByRole("button", { name: NOTE, exact: true }), "the note's link");
    const opened = await ok(page.waitForURL((u) => u.pathname === "/privacy", { timeout: 45000 }));
    check("5: pressing the note opens the policy", opened && (await shows(page, "Privacy policy")), page.url());
    check("5: and it is the new one", await ok(waitForAny(page.getByText(/Cloudflare runs our website/), { timeout: 30000 })));
    await tap(page.getByRole("button", { name: "Back", exact: true }), "Back to Home");
    await ok(page.waitForURL((u) => u.pathname === "/home", { timeout: 45000 }));
    await home(page);
    check("5: reading the policy does not close the note", (await shows(page, NOTE)) && kindsOf(FAMILY) === "joined_before", kindsOf(FAMILY));
    const press = () => tap(page.getByRole("button", { name: "OK, close the privacy policy note", exact: true }), "OK");
    await page.route(RECORD, (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"message":"no"}' }));
    await press();
    check("5: when OK can't be saved, the note stays and says so", (await shows(page, NOT_SAVED)) && (await count(page, NOTE)) === 1);
    await page.unroute(RECORD);
    await press();
    await pollUntil(() => kindsOf(FAMILY) === "joined_before,told");
    await waitForNone(page.getByText(NOTE, { exact: true }), { scope: page.locator("body"), timeout: 15000 }).catch(() => {});
    check("5: OK is saved and the note goes", kindsOf(FAMILY) === "joined_before,told" && (await count(page, NOTE)) === 0, kindsOf(FAMILY));
    await reload(page);
    check("5: the note does not come back", (await home(page)) && (await count(page, NOTE)) === 0);
    check("1: signed in as a parent, the policy page stays open", await staysOnPolicy(page), page.url());
    await tap(page.getByRole("button", { name: "Back", exact: true }), "Back");
    const left = await ok(page.waitForURL((u) => u.pathname === "/home", { timeout: 45000 }));
    check("1: Back from there opens Home, not Sign In", left && (await home(page)), page.url());
    await browser.close();
  }

  {
    const { browser, page } = await fresh();
    await loginExpo(page, COACH);
    check("1: signed in as a coach, the policy page stays open", await staysOnPolicy(page), page.url());
    await browser.close();
  }
} catch (e) {
  check("driver completed without throwing", false, String(e?.stack ?? e).slice(0, 600));
} finally {
  for (const b of browsers) await b.close().catch(() => {});
  if (results.length !== EXPECTED_CHECKS) check(`all ${EXPECTED_CHECKS} checks ran`, false, `${results.length} ran`);
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(results.length > 0 && passed === results.length ? 0 : 1);
}
