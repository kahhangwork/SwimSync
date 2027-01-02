// clock: pinnable
import { execSync } from "node:child_process";
import { launch, loginAdmin, nowSg, ADMIN } from "./lib.mjs";

const { createClient } = await import(
  new URL(
    "../../../../SwimChapterAdmin/node_modules/@supabase/supabase-js/dist/index.mjs",
    import.meta.url
  ).href
);

const OUT = process.env.SHOT_DIR || "/tmp";
const API_URL = process.env.API_URL ?? "http://127.0.0.1:54321";

function serviceKey() {
  if (process.env.SERVICE_ROLE_KEY) return process.env.SERVICE_ROLE_KEY;
  const env = execSync("supabase status -o env", { encoding: "utf8" });
  const m = env.match(/^SERVICE_ROLE_KEY="?([^"\n]+)"?$/m);
  if (!m) throw new Error("SERVICE_ROLE_KEY not in env and not in `supabase status`");
  return m[1];
}

const TENANT_ROUTES = [
  ["/dashboard",    "Home"],
  ["/unassigned",   "No class yet"],
  ["/classes",      "Classes"],
  ["/students",     "Students"],
  ["/claims",       "Parent requests"],
  ["/assessment",   "Assessment"],
  ["/levels",       "Levels and grades"],
  ["/locations",    "Locations"],
  ["/parents",      "Families"],
  ["/attendance",   "Attendance"],
  ["/calendar",     "Calendar"],
  ["/lessons",      "Lessons to mark"],
  ["/substitutes",  "Substitutes"],
  ["/trials",       "Trials"],
  ["/makeups",      "Make-ups"],
  ["/overview",     "Overview"],
  ["/invoices",     "Monthly invoices"],
  ["/packages",     "Packages"],
  ["/referrals",    "Referrals"],
  ["/holidays",     "Holidays"],
  ["/credit-notes", "Credit notes"],
  ["/coaches",      "Coaches"],
  ["/business",     "Business profile"],
  ["/admins",       "Admins and roles"],
  ["/roles",        "Admins and roles"],
  ["/wages",        "Monthly pay"],
  ["/accounting",   "Accounting"],
  ["/history",      "Change history"],
  ["/settings/setup", "Setup checklist"],
  ["/settings/class-types", "Class types"],
  ["/settings/packages", "Packages for sale"],
  ["/settings/invoices", "Invoices and PayNow"],
  ["/settings/coach-pay", "Coach pay rules"],
  ["/settings/referrals", "Referral programme"],
];
const PLATFORM_ROUTES = [["/platform", "Platform"]];
const AUTH_ROUTES = [
  ["/login",           "SwimChapter Admin"],
  ["/forgot-password", "Reset Password"],
  ["/reset-password",  "Set New Password"],
  ["/accept-invite",   "Welcome to SwimChapter"],
];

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
function watch(page) {
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console.error: ${m.text()}`); });
}

async function visit(page, route, expectedH1) {
  errors = [];
  await page.goto(`${ADMIN}${route}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const h1 = await page.getByRole("heading", { level: 1 }).textContent({ timeout: 5000 }).catch(() => null);
  const seen = (h1 ?? "").trim();
  const name = route.slice(1).replace(/\//g, "_");
  await page.screenshot({ path: `${OUT}/smoke-admin-${name}.png`, fullPage: true });
  check(expectedH1 instanceof RegExp ? expectedH1.test(seen) : seen === expectedH1, `${route} renders "${expectedH1}"`,
    seen ? `h1 was "${seen}"` : `no <h1> on ${page.url()}`);
  check(errors.length === 0, `${route} loaded with no page/console error`,
    errors.slice(0, 3).join(" | "));
}

const { browser, ctx, page } = await launch({ headless: true });
watch(page);

try {
  const svc = createClient(API_URL, serviceKey());
  const { data: cls, error } = await svc
    .from("classes").select("id, day_of_week").eq("title", "Saturday Beginners").single();
  if (error || !cls) throw new Error(`seed class not found: ${error?.message}`);
  const lessonDate = nextDateFor(cls.day_of_week);

  console.log("\n[tenant admin] every business page");
  await loginAdmin(page, "coach@swimsync.test");
  for (const [route, h1] of TENANT_ROUTES) await visit(page, route, h1);
  await visit(page, `/lessons/${cls.id}/${lessonDate}`, /^Saturday Beginners · Sat \d+ .*10:00 AM – 11:00 AM/);
  await visit(page, `/assessment/${cls.id}`, /^Saturday Beginners · Sat 10:00 AM/);

  console.log("\n[platform admin] the cross-tenant page");
  await page.evaluate(() => localStorage.clear());
  await ctx.clearCookies();
  await loginAdmin(page, "superadmin@swimsync.test");
  for (const [route, h1] of PLATFORM_ROUTES) await visit(page, route, h1);

  console.log("\n[logged out] the auth pages");
  await page.evaluate(() => localStorage.clear());
  await ctx.clearCookies();
  for (const [route, h1] of AUTH_ROUTES) await visit(page, route, h1);

  console.log(`\n${pass}/${pass + fail} checks passed`);
  if (fail) process.exitCode = 1;
} catch (err) {
  console.error("DRIVER ERROR:", err.message);
  await page.screenshot({ path: `${OUT}/smoke-admin-error.png` });
  process.exitCode = 1;
} finally {
  await browser.close();
}

process.exit();
