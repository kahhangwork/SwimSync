// clock: pinnable
import { execSync } from "node:child_process";
import { launch, loginExpo, gotoAuthed, pressByText, nowSg, EXPO, onTop, untilText } from "./lib.mjs";

const OUT = process.env.SHOT_DIR || "/tmp";
const API_URL = process.env.API_URL ?? "http://127.0.0.1:54321";

const { createClient } = await import(
  new URL(
    "../../../../SwimChapterAdmin/node_modules/@supabase/supabase-js/dist/index.mjs",
    import.meta.url
  ).href
);

function serviceKey() {
  if (process.env.SERVICE_ROLE_KEY) return process.env.SERVICE_ROLE_KEY;
  const env = execSync("supabase status -o env", { encoding: "utf8" });
  const m = env.match(/^SERVICE_ROLE_KEY="?([^"\n]+)"?$/m);
  if (!m) throw new Error("SERVICE_ROLE_KEY not in env and not in `supabase status`");
  return m[1];
}

const KID_NAME = "Pay Driver Kid";
const INVOICE = "da100000-0000-0000-0000-0000000000c1";
const TOKEN = "da100000c0ffee00da100000c0ffee00";
const PARENT = "pay-driver-parent@swimsync.test";

const IGNORED_ERRORS = [];

const DOW = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
function nextDateFor(dayOfWeek) {
  const sg = new Date(nowSg().toLocaleString("en-US", { timeZone: "Asia/Singapore" })); // date-label-ok: SGT clock → ISO
  const want = DOW.indexOf(dayOfWeek);
  const ahead = (want - sg.getDay() + 7) % 7 || 7;
  sg.setDate(sg.getDate() + ahead);
  return `${sg.getFullYear()}-${String(sg.getMonth() + 1).padStart(2, "0")}-${String(sg.getDate()).padStart(2, "0")}`;
}

let pass = 0, fail = 0;
const check = (ok, label, detail = "") => {
  if (ok) { pass++; console.log("  PASS", label); }
  else { fail++; console.log("  FAIL", label, detail ? `\n        ${detail}` : ""); }
};

let errors = [];
let failedRequests = [];
function watch(page) {
  const ignored = (msg) => IGNORED_ERRORS.some((s) => msg.includes(s));
  page.on("pageerror", (e) => { if (!ignored(e.message)) errors.push(`pageerror: ${e.message}`); });
  page.on("console", (m) => { if (m.type() === "error" && !ignored(m.text())) errors.push(`console.error: ${m.text()}`); });
  page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url().replace(API_URL, "")}`); });
}

async function settleAndAssert(page, label, expected, expectedFailure) {
  const matches = (t) => (expected instanceof RegExp ? expected.test(t) : t.includes(expected));
  let text = "";
  for (let i = 0; i < 10; i++) {
    text = await page.evaluate(() => document.body.innerText);
    if (matches(text)) break;
    await page.waitForTimeout(1000);
  }
  const name = label.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "_").slice(0, 60);
  await page.screenshot({ path: `${OUT}/smoke-app-${name}.png`, fullPage: true });
  const ok = matches(text);
  check(ok, `${label} renders ${expected instanceof RegExp ? expected : `"${expected}"`}`,
    ok ? "" : `on ${page.url()} — text began: ${text.replace(/\s+/g, " ").slice(0, 160)}`);
  let errs = errors;
  if (expectedFailure && failedRequests.length > 0 && failedRequests.every((r) => expectedFailure.test(r))) {
    errs = errors.filter((e) => !/^console\.error: Failed to load resource/.test(e));
  }
  check(errs.length === 0, `${label} loaded with no page/console error`,
    [...errs.slice(0, 3), ...failedRequests.slice(0, 3)].join(" | "));
}

async function visit(page, route, expected, { authed = true, expectedFailure } = {}) {
  errors = []; failedRequests = [];
  if (authed) await gotoAuthed(page, `${EXPO}${route}`);
  else { await page.goto(`${EXPO}${route}`, { waitUntil: "networkidle" }); }
  await settleAndAssert(page, route, expected, expectedFailure);
}

async function visitByPress(page, label, expected, routeName) {
  errors = []; failedRequests = [];
  const pressed = await pressByText(page, label, 0, { optional: true });
  if (!pressed) { check(false, `${routeName} — "${label}" was not on the screen to press`); return; }
  await page.waitForTimeout(2500);
  await settleAndAssert(page, routeName, expected);
}

async function visitChild(page, routeName) {
  errors = []; failedRequests = [];
  await pressByText(page, "Account");
  await untilText(page, KID_NAME, { visible: true });
  await pressByText(page, KID_NAME);
  await settleAndAssert(page, routeName, new RegExp(`${KID_NAME}\\s+(Birthday not added|\\d+ years? old)`));
}

async function checkStack(page, route, tab) {
  const url = new URL(page.url()).pathname;
  check(url === route, `${route} — URL is ${route}`, url);
  const selected = await page.locator('[role="tab"][aria-selected="true"]').allInnerTexts();
  check(selected.length === 1 && selected[0].trim().split("\n").pop().trim() === tab,
    `${route} — the ${tab} tab is the selected one`, JSON.stringify(selected));
}

async function visitErrorsOnly(page, route) {
  errors = []; failedRequests = [];
  await gotoAuthed(page, `${EXPO}${route}`);
  await page.waitForLoadState("networkidle");
  check(errors.length === 0, `${route} (hard reload) fired no failing request and no error`,
    [...errors.slice(0, 3), ...failedRequests.slice(0, 3)].join(" | "));
}

async function signOut(page) {
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
  await untilText(page, "Sign In");
}

const TODAY_SCREEN = /((Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d+ \w+\n(\d+ lessons?(\n|, \d+ child)|All \d+ lessons are marked|Your lesson is marked|No lessons today)|No lessons today)/;
const PARENT_HOME = /Hi \S+[\s\S]*(Your children|Where things are)/;
const { browser, page } = await launch({ mobile: true, headless: true });
watch(page);

try {
  const svc = createClient(API_URL, serviceKey());
  const { data: cls, error } = await svc
    .from("classes").select("id, day_of_week").eq("title", "Saturday Beginners").single();
  if (error || !cls) throw new Error(`seed class not found: ${error?.message}`);
  const lessonDate = nextDateFor(cls.day_of_week);

  console.log("\n[coach] every coach screen");
  await loginExpo(page, "coach@swimsync.test");
  await visit(page, "/schedule", TODAY_SCREEN);
  await visit(page, "/classes", "My Classes");
  await visit(page, `/classes/${cls.id}/roster`, "Saturday Beginners");
  await visit(page, `/classes/${cls.id}/attendance?date=${lessonDate}&from=roster`, "Mark Attendance");
  await visit(page, `/classes/${cls.id}/grade?studentId=00000000-0000-0000-0000-000000000000`, "Could not load this child.",
    { expectedFailure: /^406 \/rest\/v1\/students\?.*id=eq\.00000000/ });
  await visit(page, "/pay", "My Pay");
  await visit(page, "/week", /This week[\s\S]*Mon[\s\S]*Sun/);
  await visit(page, "/settings", /Account[\s\S]*Change password[\s\S]*Sign out/);
  await visit(page, "/schedule", TODAY_SCREEN);
  await visitByPress(page, "Week", "This week", "/week (tab)");
  await visitByPress(page, "Me", "Change password", "/settings (tab)");
  await visitByPress(page, "Change password", "Confirm New Password", "/settings/change-password");

  console.log("\n[parent] every parent screen");
  await signOut(page);
  await loginExpo(page, PARENT);
  await visit(page, "/home", PARENT_HOME);
  await visitChild(page, "/home/child/[id]");
  await visitByPress(page, "Edit", "Edit Child", "/home/edit-child");
  await visit(page, "/home", PARENT_HOME);
  await visitByPress(page, "Add another child", "Additional Notes", "/home/add-child");
  await visitByPress(page, "+ Add another coach or school", "Join your coach", "/home/join-tenant");
  await visit(page, "/attendance", /Lessons[\s\S]*Everyone|Lessons[\s\S]*Past/);
  await visit(page, "/billing", /Payments[\s\S]*To pay/);
  await visit(page, `/billing/invoice/${INVOICE}`, "INV-2026-9901");
  await visit(page, `/billing/paynow?invoiceId=${INVOICE}`, "PayNow to");
  await visit(page, "/profile", "Phone and address");
  await visit(page, "/home", PARENT_HOME);
  await visitByPress(page, "Account", "Phone and address", "/profile (tab)");
  await visitByPress(page, "Phone and address", "Postal Code", "/profile/contact");
  await visit(page, "/home", PARENT_HOME);
  await visitByPress(page, "Account", "Phone and address", "/profile (tab)");
  await visitByPress(page, "Change password", "Confirm New Password", "/profile/change-password");
  await visit(page, "/home", PARENT_HOME);
  await visitByPress(page, "Account", "Phone and address", "/profile (tab)");
  await visitByPress(page, "Add a child", "Additional Notes", "/profile/add-child");
  await checkStack(page, "/profile/add-child", "Account");
  await visitByPress(page, "+ Add another coach or school", "Join your coach", "/profile/join-tenant");
  await checkStack(page, "/profile/join-tenant", "Account");
  await visitErrorsOnly(page, "/profile/contact");
  await visit(page, "/reset-password#type=recovery", "Set New Password");
  await visit(page, "/accept-invite#type=invite", "Before you set up your account");

  console.log("\n[logged out] the auth and public pages");
  await signOut(page);
  await visit(page, "/login", "Sign In", { authed: false });
  await visit(page, "/register", "Before you sign up", { authed: false });
  await visit(page, "/privacy", "Privacy policy", { authed: false });
  await visit(page, "/forgot-password", "Reset Password", { authed: false });
  await visit(page, "/welcome", "Welcome to SwimChapter", { authed: false });
  await visit(page, `/invoice/${TOKEN}`, "Amount due", { authed: false });
  await visit(page, "/package/00000000000000000000000000000000", "Package not found",
    { authed: false, expectedFailure: /^404 \/functions\/v1\/public-package\?token=0000/ });
  {
    const way = onTop(page.getByText("Sign in to SwimChapter", { exact: true }));
    const offered = (await way.count()) === 1;
    check(offered, "/package (bad token) offers \"Sign in to SwimChapter\"");
    if (offered) {
      await way.click();
      await page.waitForURL(/\/login$/, { timeout: 15000 }).catch(() => {});
    }
    check(/\/login$/.test(new URL(page.url()).pathname), "…and it opens /login", page.url());
  }

  console.log(`\n${pass}/${pass + fail} checks passed`);
  if (fail) process.exitCode = 1;
} catch (err) {
  console.error("DRIVER ERROR:", err.message);
  await page.screenshot({ path: `${OUT}/smoke-app-error.png` });
  process.exitCode = 1;
} finally {
  await browser.close();
}

process.exit();
