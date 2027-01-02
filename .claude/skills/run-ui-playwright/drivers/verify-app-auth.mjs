// clock: pinnable

import os from "node:os";
import { execSync } from "node:child_process";
import { acceptPolicy, launch, loginExpo, pressByText, visibleText, untilText, onTop, waitForAny, EXPO, expectDialog, tap, openParent } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => `${SHOT}/app-auth-${n}.png`;
const API_URL = "http://127.0.0.1:54321";
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

const PARENT = "app-auth-parent@swimsync.test";
const COACH = "coach@swimsync.test";
const INVITEE = "app-auth-invite@swimsync.test";
const CHILD = "Auth Driver Kid";

const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const psql = (sql) =>
  execSync(`docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -v ON_ERROR_STOP=1 -tA -c "${sql}"`)
    .toString()
    .trim();

let statusEnv = null;
const key = (k) => {
  if (process.env[k]) return process.env[k];
  statusEnv ??= execSync("supabase status -o env", { encoding: "utf8" });
  return statusEnv.match(new RegExp(`^${k}="?([^"\\n]+)"?$`, "m"))[1];
};
const { createClient } = await import(
  new URL("../../../../SwimChapterAdmin/node_modules/@supabase/supabase-js/dist/index.mjs", import.meta.url).href
);
const admin = createClient(API_URL, key("SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const anonSignIn = async (email, password) => {
  const c = createClient(API_URL, key("ANON_KEY"), { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password });
  return !error;
};
const setPassword = async (email, password) => {
  const uid = psql(`SELECT id FROM auth.users WHERE email = '${email}'`);
  if (!uid) throw new Error(`no auth user ${email}`);
  const { error } = await admin.auth.admin.updateUserById(uid, { password });
  if (error) throw error;
};
const waitOk = (p) => p.then(() => true).catch(() => false);
const passwordUnder = (label) => label.locator("xpath=..").locator('input[type="password"]');

const actionLink = (data, want) => {
  const link = data.properties.action_link;
  const got = new URL(link).searchParams.get("redirect_to");
  if (got !== want) {
    throw new Error(
      `GoTrue replaced redirect_to ${want} with ${got}: ${new URL(want).origin} is not in ` +
        `supabase/config.toml additional_redirect_urls (§7.41) — run Expo on :8081`
    );
  }
  return link;
};

if (psql(`SELECT count(*) FROM auth.users WHERE email = '${PARENT}'`) !== "1") {
  console.error(`✗ ${PARENT} is missing — load fixtures-app-auth.sql first`);
  process.exit(1);
}

const holdProfilesRead = async (page) => {
  const PROFILES = /\/rest\/v1\/profiles/;
  await page.route(PROFILES, async (r) => {
    if (r.request().method() === "GET") await new Promise((z) => setTimeout(z, 4000));
    await r.continue().catch(() => {});
  });
  const back = page
    .waitForResponse((res) => PROFILES.test(res.url()) && res.request().method() === "GET", { timeout: 45000 })
    .then(() => true, () => false);
  return { returned: async () => (await back) && (await page.waitForTimeout(1500), true) };
};

const browsers = [];
const SLOW_CPU = 6;
const fresh = async (minRate = 0) => {
  const b = await launch();
  browsers.push(b.browser);
  const rate = Math.max(minRate, Number(process.env.CPU_THROTTLE ?? 0));
  if (rate > 1) await (await b.page.context().newCDPSession(b.page)).send("Emulation.setCPUThrottlingRate", { rate });
  return b;
};

const redact = (u) => String(u).replace(/((?:access_token|refresh_token|token|code)=)[^&#]+/g, "$1***");
const trail = (page) => {
  const steps = [];
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) steps.push(`#${steps.length + 1} ${redact(f.url())}`);
  });
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") steps.push(`#${steps.length + 1} console.${m.type()}: ${m.text().slice(0, 200)}`);
  });
  return steps;
};
const diagnose = async (page, step, steps, link, err) => {
  console.log(`DIAG  ${step}: ${err?.message?.split("\n")[0] ?? err}`);
  console.log(`DIAG  ${step}: link ${redact(link)}`);
  console.log(`DIAG  ${step}: now at ${redact(page.url())}`);
  for (const l of steps) console.log(`DIAG  ${step}: ${l}`);
  const text = await page.evaluate(() => document.body.innerText).catch(() => "(no body)");
  console.log(`DIAG  ${step}: visible text: ${text.replace(/\s+/g, " ").slice(0, 300)}`);
  console.log(`DIAG  ${step}: password inputs: ${await onTop(page.locator('input[type="password"]')).count().catch(() => -1)}`);
  await page.screenshot({ path: shot(`${step}-failure`) }).catch(() => {});
};

try {
  for (const [email, landing, name] of [
    [PARENT, /\/home$/, "parent"],
    [COACH, /\/schedule$/, "coach"],
  ]) {
    const { browser, page } = await fresh();
    await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
    const form = await waitOk(page.getByPlaceholder("you@email.com").waitFor({ timeout: 45000 }));
    check(`1: ${name} login form rendered`, form);
    if (form) {
      await page.getByPlaceholder("you@email.com").fill(email);
      await page.locator('input[type="password"]').fill("password123");
      const t0 = Date.now(); // clock-real: elapsed time of the login, not a date
      await tap(page.getByRole("button", { name: "Sign In", exact: true }), "Sign In");
      const left = await waitOk(page.waitForURL((u) => !u.pathname.endsWith("/login"), { timeout: 10000 }));
      const path = new URL(page.url()).pathname;
      check(`1: ${name} ONE-SHOT login leaves /login and lands on ${landing.source.replace(/[\\^$]/g, "")}`, left && landing.test(path), `${Date.now() - t0} ms → ${path}`); // clock-real: elapsed time of the login, not a date
    }
    await page.screenshot({ path: shot(`1-${name}`) });
    await browser.close();
  }
  {
    const { browser, page } = await fresh();
    await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("you@email.com").waitFor({ timeout: 45000 });
    await page.getByPlaceholder("you@email.com").fill(PARENT);
    await page.locator('input[type="password"]').fill("not-the-password");
    await tap(page.getByRole("button", { name: "Sign In", exact: true }), "Sign In");
    const msg = await waitOk(waitForAny(page.getByText("Incorrect email or password."), { timeout: 10000 }));
    check("1: a wrong password shows 'Incorrect email or password.'", msg);
    check("1: …and stays on /login", /\/login$/.test(new URL(page.url()).pathname), page.url());
    await browser.close();
  }

  for (const [email, tab, name, change] of [
    [PARENT, "Account", "parent", "Change password"],
    [COACH, "Me", "coach", "Change password"],
  ]) {
    const { browser, page } = await fresh();
    try {
      await loginExpo(page, email);
      await pressByText(page, tab);
      await untilText(page, change, { visible: true });
      await pressByText(page, change);
      await page.locator('text="Update Password" >> visible=true').waitFor({ timeout: 30000 });
      await passwordUnder(onTop(page.getByText("New Password", { exact: true }))).fill("password456");
      await passwordUnder(onTop(page.getByText("Confirm New Password", { exact: true }))).fill("password456");
      await pressByText(page, "Update Password");
      const done = await waitOk(waitForAny(page.getByText("Password updated"), { timeout: 15000 }));
      check(`2: ${name} Change Password shows "Password updated"`, done);
      check(`2: ${name} can sign in with the new password`, await anonSignIn(email, "password456"));
      check(`2: ${name} can NOT sign in with the old one`, !(await anonSignIn(email, "password123")));
      await page.screenshot({ path: shot(`2-${name}`) });
    } finally {
      await browser.close();
      await setPassword(email, "password123");
    }
  }

  {
    const since = Date.now() - 30000; // clock-real: compared with Inbucket's real delivery stamps
    const { browser, page } = await fresh();
    await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
    await waitForAny(page.getByText("Forgot password?"), { timeout: 45000 });
    await pressByText(page, "Forgot password?");
    await page.locator('text="Send Reset Link" >> visible=true').waitFor({ timeout: 30000 });
    await page.locator('input[placeholder="you@email.com"] >> visible=true').fill(PARENT);
    await pressByText(page, "Send Reset Link");
    const sent = await waitOk(waitForAny(page.getByText("Check your email"), { timeout: 15000 }));
    check('3: Forgot Password shows "Check your email"', sent);
    let hit = false;
    for (let i = 0; i < 10 && !hit; i++) {
      await page.waitForTimeout(1000);
      const inbox = await (await fetch(`${MAILPIT}/api/v1/messages`)).json();
      hit = (inbox.messages ?? []).some(
        (m) => Date.parse(m.Created) >= since && (m.To ?? []).some((t) => t.Address === PARENT)
      );
    }
    check("3: Mailpit received the reset email for the parent", hit);
    await page.screenshot({ path: shot("3-forgot") });
    await browser.close();
  }

  {
    const { data, error } = await admin.auth.admin.generateLink({
      type: "recovery",
      email: PARENT,
      options: { redirectTo: `${EXPO}/reset-password` },
    });
    if (error) throw error;
    const { browser, page } = await fresh(SLOW_CPU);
    const steps = trail(page);
    const link = data.properties.action_link;
    try {
      const held = await holdProfilesRead(page);
      await page.goto(actionLink(data, `${EXPO}/reset-password`), { waitUntil: "domcontentloaded" });
      await waitForAny(page.getByText("Update Password"), { timeout: 45000, includeHidden: true });
      const newPw = passwordUnder(page.getByText("New Password", { exact: true }));
      const confirmPw = passwordUnder(page.getByText("Confirm New Password", { exact: true }));
      await newPw.fill("password789");
      await confirmPw.fill("password789");
      check("4: the held profiles read returned", await held.returned());
      check(
        "4: the typed passwords survive the late session restore (no re-mount)",
        (await newPw.inputValue()) === "password789" && (await confirmPw.inputValue()) === "password789"
      );
      await pressByText(page, "Update Password");
      check("4: Reset Password returns to /login", await waitOk(page.waitForURL(/\/login/, { timeout: 15000 })), page.url());
      check("4: the reset password works", await anonSignIn(PARENT, "password789"));
      await page.screenshot({ path: shot("4-reset") });
    } catch (e) {
      await diagnose(page, "4", steps, link, e);
      throw e;
    } finally {
      await browser.close();
      await setPassword(PARENT, "password123");
    }
  }

  {
    const { data, error } = await admin.auth.admin.generateLink({
      type: "invite",
      email: INVITEE,
      options: { data: { role: "parent", full_name: "" }, redirectTo: `${EXPO}/accept-invite` },
    });
    if (error) throw new Error(`generateLink(invite): ${error.message} — reload fixtures-app-auth.sql`);
    const { browser, page } = await fresh(SLOW_CPU);
    const steps = trail(page);
    const link = data.properties.action_link;
    try {
      const held = await holdProfilesRead(page);
      await page.goto(actionLink(data, `${EXPO}/accept-invite`), { waitUntil: "domcontentloaded" });
      await acceptPolicy(page, "Before you set up your account");
      const form = await waitOk(page.getByPlaceholder("Sarah Lim").waitFor({ timeout: 45000 }));
      check("5: the invite link opens the Accept Invite form", form, page.url());
      if (form) {
        await page.getByPlaceholder("Sarah Lim").fill("Invited Parent");
        await page.getByPlaceholder("9123 4567").fill("91230000");
        const confirmPw = passwordUnder(page.getByText("Confirm Password", { exact: true }));
        await passwordUnder(page.getByText("Password", { exact: true })).fill("password123");
        await confirmPw.fill("password123");
        check("5: the held profiles read returned", await held.returned());
        check(
          "5: the typed form survives the late session restore (no re-mount)",
          (await page.getByPlaceholder("Sarah Lim").inputValue()) === "Invited Parent" &&
            (await confirmPw.inputValue()) === "password123"
        );
        await pressByText(page, "Set Password");
        check("5: Set Password returns to /login", await waitOk(page.waitForURL(/\/login/, { timeout: 15000 })), page.url());
        check(
          "5: accepting the policy on the invite is saved, so the app does not ask again",
          psql(`SELECT string_agg(r.kind, ',' ORDER BY r.kind) FROM private.privacy_records r JOIN auth.users u ON u.id = r.profile_id WHERE u.email = '${INVITEE}'`) === "accepted,must_accept"
        );
        check("5: the invited parent can sign in with the password they set", await anonSignIn(INVITEE, "password123"));
        const name = psql(`SELECT full_name FROM profiles p JOIN auth.users u ON u.id = p.id WHERE u.email = '${INVITEE}'`);
        check("5: profiles.full_name was written", name === "Invited Parent", name);
      }
      await page.screenshot({ path: shot("5-invite") });
    } catch (e) {
      await diagnose(page, "5", steps, link, e);
      throw e;
    }
    await browser.close();
  }

  {
    const row = psql(
      `SELECT s.id || '|' || e.class_id FROM students s
         JOIN student_class_enrolments e ON e.student_id = s.id AND e.is_active
        WHERE s.full_name = '${CHILD}' AND s.id = 'ac100000-0000-0000-0000-0000000000d1'`
    );
    const [sid, cid] = row.split("|");
    check("6: fixture: the child is enrolled in the coach's class", !!sid && !!cid, row);
    const { browser, page } = await fresh();
    await loginExpo(page, COACH);
    await page.goto(`${EXPO}/classes/${cid}/grade?studentId=${sid}`, { waitUntil: "domcontentloaded" });
    await waitForAny(page.getByText(CHILD), { timeout: 30000, includeHidden: true }).catch(() => {});
    const t = await page.evaluate(() => document.body.innerText);
    check("6: the grade viewer renders the real student", t.includes(CHILD) && !/Could not load this child/.test(t));
    await page.screenshot({ path: shot("6-grade") });
    await browser.close();
  }

  {
    const { browser, page } = await fresh();
    await loginExpo(page, PARENT);
    await openParent(page, "Account");
    expectDialog(page, "accept");
    await pressByText(page, "Sign out");
    check("7: parent Sign Out lands on /login", await waitOk(page.waitForURL(/\/login/, { timeout: 15000 })), page.url());
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("you@email.com").waitFor({ timeout: 45000 }).catch(() => {});
    await page.waitForTimeout(3000);
    check("7: …and a reload stays signed out", /\/login/.test(page.url()), page.url());
    const body = await visibleText(page);
    check("7: …showing the login form, not a signed-in screen", body.includes("Forgot password?"));
    await browser.close();
  }
} catch (e) {
  check("driver completed without throwing", false, String(e));
} finally {
  for (const email of [COACH, PARENT]) {
    await setPassword(email, "password123").catch((e) => console.error(`✗ could not restore ${email}: ${e.message}`));
  }
  for (const b of browsers) await b.close().catch(() => {});
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
}
