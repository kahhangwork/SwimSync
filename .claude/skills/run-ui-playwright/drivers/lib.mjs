import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { CLOCK_STATE_SQL, API_ROWS_SQL } from "./clockState.mjs";

export const ADMIN = process.env.ADMIN_URL ?? "http://localhost:3000";
export const EXPO = process.env.EXPO_URL ?? "http://localhost:8081";

export const sgLabel = (iso, opts = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-SG", { ...opts, timeZone: "UTC" });
export const sgDayLabel = (iso) => sgLabel(iso).replace(",", "");
export const sgMonthLabel = (ym) => sgLabel(`${ym.slice(0, 7)}-01`, { month: "short", year: "numeric" });


const DB_CONTAINER = "supabase_db_SwimSync";

if (/verify-[a-z0-9-]+\.mjs$/.test(process.argv[1] ?? "") && process.env.DRIVER_RUNNER !== "1" && process.env.DRIVER_HAND_RUN !== "1") {
  throw new Error(
    "run this driver through run-all-drivers.sh --only <name>: it resets the database first, so a row an earlier " +
      "run left behind cannot fake a product bug (§7.118). DRIVER_HAND_RUN=1 runs it as-is, on whatever state is there."
  );
}

export const sql = (q) =>
  execFileSync(
    "docker",
    ["exec", "-i", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-Atc", q],
    { encoding: "utf8" }
  ).trim();

export const PIN = process.env.DRIVER_NOW ?? null;
const PIN_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const PIN_MS = PIN === null ? null : Date.parse(PIN);

export const nowSg = () => (PIN_MS === null ? new Date() : new Date(PIN_MS));
export const todaySg = () => nowSg().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
export const addDaysIso = (iso, n) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

{
  let state;
  try {
    const [setting, epoch, hasTable] = sql(CLOCK_STATE_SQL).split("|");
    const apiRows = hasTable === "t" ? Number(sql(API_ROWS_SQL)) : 0;
    state = { setting, epochMs: Math.round(Number(epoch) * 1000), apiRows };
  } catch (e) {
    throw new Error(`lib.mjs: could not read the stack's clock state (is the local stack up?) — ${e.message}`);
  }
  if (PIN !== null) {
    if (!PIN_RE.test(PIN) || !Number.isFinite(PIN_MS) || state.epochMs !== PIN_MS || state.apiRows !== 1) {
      throw new Error(
        `DRIVER_NOW is set but the stack is not pinned — use run-all-drivers.sh --now ` +
          `(DRIVER_NOW=${JSON.stringify(PIN)}, db app_now epoch ms=${state.epochMs}, API rows=${state.apiRows})`
      );
    }
  } else if (state.setting !== "" || state.apiRows !== 0) {
    throw new Error(
      `a stale clock pin is on this stack — run scripts/clock-unpin.sh ` +
        `(swimsync.now=${JSON.stringify(state.setting)}, API rows=${state.apiRows})`
    );
  }
}

export async function pinBrowser(context) {
  if (PIN_MS === null) return context;
  await context.clock.setFixedTime(PIN_MS);
  const probe = await context.newPage();
  try {
    const seen = await probe.evaluate(() => Date.now());
    if (seen !== PIN_MS) throw new Error(`pinBrowser: browser Date.now()=${seen}, want the pin ${PIN_MS} (${PIN})`);
  } finally {
    await probe.close();
  }
  return context;
}

export async function installDerivedClock(context, time) {
  await context.clock.install({ time });
  return context;
}

const VISITS = process.env.VISITS_LOG ?? (process.env.SHOT_DIR ? join(process.env.SHOT_DIR, "visits.txt") : null);

let visitsBroken = false;
process.on("exit", () => {
  if (visitsBroken) process.exitCode = 1;
});

export function visitOf(url, origins = { admin: ADMIN, app: EXPO }) {
  if (!/^https?:/.test(url)) return null;
  const u = new URL(url);
  const app = Object.keys(origins).find((a) => new URL(origins[a]).origin === u.origin);
  if (!app) return null;
  const path = u.pathname.split("/").map((s) => (s.length >= 20 ? ":param" : s)).join("/");
  return `${app}\t${path}`;
}

export function recordVisits(context, file = VISITS) {
  if (!file) return context;
  const watch = (page) =>
    page.on("framenavigated", (frame) => {
      const visit = frame === page.mainFrame() ? visitOf(frame.url()) : null;
      if (!visit) return;
      try {
        appendFileSync(file, `${visit}\n`);
      } catch (e) {
        if (!visitsBroken) console.log(`✗ cannot record visited pages to ${file}: ${e.message}`);
        visitsBroken = true;
      }
    });
  context.pages().forEach(watch);
  context.on("page", watch);
  return context;
}

export const CLOSE_LIMIT_MS = 15_000;

export function pinnedBrowser(browser, closeLimitMs = CLOSE_LIMIT_MS) {
  return new Proxy(browser, {
    get(target, prop) {
      if (prop === "close") {
        return async (...args) => {
          let timer;
          const limit = new Promise((resolve) => { timer = setTimeout(resolve, closeLimitMs, "late"); });
          try {
            const end = await Promise.race([target.close(...args).then(() => "closed"), limit]);
            if (end === "late") console.log(`  note: browser.close() had not returned after ${closeLimitMs / 1000} s; the driver goes on without it`);
          } finally {
            clearTimeout(timer);
          }
        };
      }
      if (prop === "newContext") {
        return async (...args) => pinBrowser(recordVisits(await target.newContext(...args)));
      }
      if (prop === "newPage") {
        return async (...args) => {
          const ctx = await pinBrowser(recordVisits(await target.newContext(...args)));
          const page = await ctx.newPage();
          page.once("close", () => ctx.close().catch(() => {}));
          return page;
        };
      }
      const v = Reflect.get(target, prop, target);
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
}

export async function launch({ mobile = false, headless = true } = {}) {
  const browser = pinnedBrowser(await chromium.launch({ channel: "chrome", headless }));
  const ctx = await browser.newContext(
    mobile
      ? { viewport: { width: 420, height: 900 }, isMobile: true }
      : { viewport: { width: 1280, height: 900 } }
  );
  const page = await ctx.newPage();
  page.on("dialog", (d) => {
    const want = expectedDialogs.get(page)?.shift();
    if (want) pendingDialogs.count--;
    console.log("DIALOG:", d.message());
    if (!want) {
      unexpectedDialogs.push(d.message());
      d.accept().catch(() => {});
      return;
    }
    (want === "dismiss" ? d.dismiss() : d.accept()).catch(() => {});
  });
  return { browser, ctx, page };
}

const expectedDialogs = new WeakMap();
const unexpectedDialogs = [];
const pendingDialogs = { count: 0 };
process.on("exit", () => {
  if (pendingDialogs.count > 0) {
    console.log(`✗ ${pendingDialogs.count} expectDialog() call(s) never saw a dialog — the press no longer asks first, or it never happened (§7.279).`);
    process.exitCode = 1;
  }
  if (unexpectedDialogs.length === 0) return;
  console.log(`✗ ${unexpectedDialogs.length} unexpected dialog(s): ${JSON.stringify(unexpectedDialogs)}`);
  console.log("  Call expectDialog(page, \"accept\" | \"dismiss\") before the press that raises it, and pair a dismiss with a check that nothing changed (§7.279).");
  process.exitCode = 1;
});

export function expectDialog(page, action = "accept") {
  if (action !== "accept" && action !== "dismiss") throw new Error(`expectDialog: action must be accept or dismiss, got ${action}`);
  if (!expectedDialogs.has(page)) expectedDialogs.set(page, []);
  expectedDialogs.get(page).push(action);
  pendingDialogs.count++;
}

const PICK_SRC = `(els, [visibleSrc, includeHidden]) => {
  const v = eval(visibleSrc);
  return els.filter((e) => (includeHidden ? e.getClientRects().length > 0 : v(e)));
}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function pickState(locator, includeHidden) {
  return locator.evaluateAll(
    (els, [pickSrc, visibleSrc, includeHidden]) => {
      const hits = eval(pickSrc)(els, [visibleSrc, includeHidden]);
      const disabled = hits.length === 1 && !!hits[0].closest('[aria-disabled="true"], :disabled');
      return { n: hits.length, disabled };
    },
    [PICK_SRC, VISIBLE_FN, includeHidden]
  );
}

export async function tap(locator, label = "", { includeHidden = false, timeout = 12000 } = {}) {
  const name = label || String(locator);
  const deadline = Date.now() + timeout;
  let streak = 0;
  for (;;) {
    const s = await pickState(locator, includeHidden);
    streak = s.n === 1 && !s.disabled ? streak + 1 : 0;
    if (streak >= 2) break;
    if (Date.now() > deadline) {
      throw new Error(
        s.n !== 1
          ? `tap: '${name}' has ${s.n} visible matches, need exactly 1`
          : s.disabled
            ? `tap: '${name}' disabled`
            : `tap: '${name}' not stable for two polls`
      );
    }
    await sleep(250);
  }
  const ok = await locator.evaluateAll(
    (els, [pickSrc, visibleSrc, includeHidden]) => {
      const hits = eval(pickSrc)(els, [visibleSrc, includeHidden]);
      if (hits.length !== 1) return false;
      const el = hits[0];
      el.scrollIntoView({ block: "center" });
      const own = el.matches('a, button, input, select, textarea, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="radio"], [role="switch"]');
      const target = own || el.children.length > 0 ? el : el.parentElement;
      const opts = { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0 };
      target.dispatchEvent(new PointerEvent("pointerdown", opts));
      target.dispatchEvent(new PointerEvent("pointerup", opts));
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      return true;
    },
    [PICK_SRC, VISIBLE_FN, includeHidden]
  );
  if (!ok) throw new Error(`tap: '${name}' changed between the check and the press`);
  if (label) console.log("tapped:", label);
}

export const onTop = (locator) =>
  locator
    .and(locator.page().locator('xpath=//*[not(ancestor-or-self::*[@aria-hidden="true" or @inert])]'))
    .filter({ visible: true });

export async function waitForAny(locator, { timeout = 30000, includeHidden = false } = {}) {
  const deadline = Date.now() + timeout;
  for (;;) {
    if ((await pickState(locator, includeHidden)).n >= 1) return;
    if (Date.now() > deadline) throw new Error(`waitForAny: nothing visible for ${locator} after ${timeout} ms`);
    await sleep(250);
  }
}

async function countAll(locator) {
  return locator.evaluateAll((els) => els.length);
}

export async function waitForNone(locator, { scope, timeout = 30000, detached = false } = {}) {
  if (!scope) throw new Error("waitForNone: a scope is required");
  const deadline = Date.now() + timeout;
  while ((await pickState(scope, false)).n < 1) {
    if (Date.now() > deadline) throw new Error(`waitForNone: the scope ${scope} never showed — cannot read "gone" from it`);
    await sleep(250);
  }
  for (;;) {
    const n = detached ? await countAll(locator) : (await pickState(locator, false)).n;
    if (n === 0) return;
    if (Date.now() > deadline) throw new Error(`waitForNone: ${n} still present for ${locator} after ${timeout} ms`);
    await sleep(250);
  }
}

async function stableCount(read, want, timeout, fail) {
  const deadline = Date.now() + timeout;
  let streak = 0;
  for (;;) {
    const got = await read();
    streak = got.every((n, i) => n === want[i]) ? streak + 1 : 0;
    if (streak >= 2) return;
    if (Date.now() > deadline) throw new Error(fail(got));
    await sleep(250);
  }
}

export async function rowIn(scope, text, { timeout = 15000 } = {}) {
  const rows = scope.locator("tr", { hasText: text });
  await stableCount(
    async () => [await countAll(scope), await countAll(rows)],
    [1, 1],
    timeout,
    ([s, r]) => `rowIn: scope matched ${s} (need 1), rows with '${text}' ${r} (need 1)`
  );
  return rows;
}

let pickSeq = 0;
export async function inputHolding(scope, value, { timeout = 8000 } = {}) {
  const inputs = scope.locator("input");
  const holding = () => inputs.evaluateAll((els, v) => els.filter((e) => e.value === v).length, value);
  await stableCount(
    async () => [await holding()],
    [1],
    timeout,
    ([n]) => `inputHolding: ${n} inputs hold '${value}' (need 1)`
  );
  const token = `pick-${++pickSeq}`;
  await inputs.evaluateAll(
    (els, [v, token]) => els.filter((e) => e.value === v).forEach((e) => e.setAttribute("data-driver-input", token)),
    [value, token]
  );
  return scope.page().locator(`input[data-driver-input="${token}"]`);
}

export function inRowOf(page, name, label) {
  if (/"/.test(label)) throw new Error(`inRowOf: label ${label} holds a double quote`);
  return onTop(page.getByText(name, { exact: true }))
    .locator(`xpath=ancestor::*[.//text()[normalize-space()="${label}"]][1]`)
    .getByText(label, { exact: true });
}

const hasSession = (page) =>
  page.evaluate(() => Object.keys(window.localStorage).some((k) => /^sb-.*-auth-token$/.test(k)));

async function loginSettled(page) {
  await settles(
    page,
    (signedIn) => (signedIn ? !location.pathname.endsWith("/login") : !!document.querySelector('input[type="password"]')),
    await hasSession(page)
  );
}

export async function loginExpo(page, email, password = "password123") {
  const authed = () => {
    const u = new URL(page.url());
    return u.origin === new URL(EXPO).origin && !u.pathname.endsWith("/login");
  };
  if (authed() && signedInAs.get(page) !== email) {
    await page.evaluate(() => window.localStorage.clear());
    await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
  }
  for (let attempt = 1; attempt <= 3 && !authed(); attempt++) {
    await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
    await loginSettled(page);
    if (authed()) break;
    try {
      await page.getByPlaceholder("you@email.com").fill(email, { timeout: 10000 });
      await page.locator('input[type="password"]').fill(password, { timeout: 5000 });
    } catch {
      await page.waitForTimeout(3000);
      if (authed()) break;
      console.log(`loginExpo: form not ready on attempt ${attempt}`);
      continue;
    }
    countSignIn();
    await tap(page.getByRole("button", { name: "Sign In", exact: true }), "Sign In");
    await page.waitForURL((u) => !u.pathname.endsWith("/login"), { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(2500);
    if (!authed()) {
      if (await hasSession(page)) {
        throw new Error(`loginExpo: ${email} signed in but the app stayed on /login — the post-login redirect is broken (§7.263)`);
      }
      console.log(`loginExpo: still on /login after attempt ${attempt}`);
    }
  }
  if (!authed()) throw new Error(`loginExpo: ${email} could not log in after 3 attempts`);
  signedInAs.set(page, email);
  console.log("loginExpo ->", page.url());
}

const signedInAs = new WeakMap();

export const SIGN_IN_BUDGET = 12;
const signIns = { count: 0 };
export function countSignIn() {
  signIns.count++;
}
process.on("exit", () => {
  if (signIns.count <= SIGN_IN_BUDGET) return;
  console.log(`✗ ${signIns.count} sign-ins in one driver (budget ${SIGN_IN_BUDGET}): local GoTrue allows 30 per 5 minutes across the whole batch, so the next driver meets a 429 that reads as a product failure. Prove "password unchanged" from auth.users.encrypted_password, not by signing in again (§7.282).`);
  process.exitCode = 1;
});

export async function appLoginDies(page, email, password = "password123") {
  await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => window.localStorage.clear());
  await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
  const emailField = page.getByPlaceholder("you@email.com");
  try {
    await emailField.waitFor({ state: "visible", timeout: 45000 });
    await emailField.fill(email, { timeout: 5000 });
    await page.locator('input[type="password"]').fill(password, { timeout: 5000 });
  } catch {
    console.log(`appLoginDies: the login form never became fillable for ${email}`);
    return null;
  }
  const token = page
    .waitForResponse((r) => r.url().includes("/auth/v1/token") && r.url().includes("grant_type=password"), { timeout: 30000 })
    .catch(() => null);
  countSignIn();
  await tap(page.getByRole("button", { name: "Sign In", exact: true }), "Sign In");
  const resp = await token;
  if (!resp || resp.ok()) {
    await page.waitForURL((u) => !u.pathname.endsWith("/login"), { timeout: 30000 }).catch(() => {});
  }
  return new URL(page.url()).pathname.endsWith("/login");
}

export const loginVerdictDetail = (died) =>
  died === null
    ? "CANNOT SAY — the login form never appeared (a load failure, not a login verdict; §7.262)"
    : `appLoginDies returned ${died}`;

export async function loginAdmin(page, email = "superadmin@swimsync.test", password = "password123") {
  await page.goto(`${ADMIN}/login`, { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  countSignIn();
  await Promise.all([
    page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 15000 }).catch(() => {}),
    page.click('button[type="submit"]'),
  ]);
  await page.waitForTimeout(1500);
  console.log("loginAdmin ->", page.url());
}

export async function gotoAuthed(page, url, { tries = 3 } = {}) {
  for (let i = 0; i < tries; i++) {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    const bounced = await page
      .waitForURL((u) => u.pathname.endsWith("/login"), { timeout: 6000, waitUntil: "commit" })
      .then(() => true, () => false);
    if (!bounced) return;
    console.log("bounced to /login, retrying after rehydration...");
    await page.waitForTimeout(3000);
  }
}

export async function dumpText(page, n = 1200) {
  const t = await page.evaluate(() => document.body.innerText);
  console.log(t.slice(0, n));
  return t;
}


const VISIBLE_FN = `(e) => !e.closest('[aria-hidden="true"],[inert]') && e.getClientRects().length > 0`;

export async function visibleText(page) {
  return page.evaluate((visibleSrc) => {
    const visible = eval(visibleSrc);
    return [...document.body.querySelectorAll("*")]
      .filter((e) => e.children.length === 0 && visible(e))
      .map((e) => e.textContent.trim())
      .filter(Boolean)
      .join("\n");
  }, VISIBLE_FN);
}

export const showsLine = async (page, line) => (await onTop(page.getByText(line, { exact: true })).count()) === 1;

export async function unmarkedOnMarking(scope) {
  return scope.locator('[data-testid^="child-row-"]').evaluateAll((rows, visibleSrc) => {
    const visible = eval(visibleSrc);
    return rows.filter((row) => {
      const marks = [...row.querySelectorAll("[aria-pressed]")];
      const words = [...row.querySelectorAll("*")].filter((e) => e.children.length === 0).map((e) => e.textContent.trim());
      return (
        visible(row) && marks.length > 0 && marks.every((m) => m.getAttribute("aria-pressed") !== "true") &&
        !words.some((w) => /^(Rained out|Cancelled)$/.test(w))
      );
    }).length;
  }, VISIBLE_FN);
}

export const SAVE_TEXT = /(^|\n)(Save: [^\n]+|Mark [^\n]+ to save|Choose free or paid for [^\n]+)(\n|$)/;

const lessonOn = (page, kind, classId, iso) => onTop(page.getByTestId(`lesson-${kind}-${classId}-${iso}`));

export async function openCard(page, classId, iso, { timeout = 30000 } = {}) {
  await waitForAny(page.getByTestId(new RegExp(`^lesson-(card|row)-${classId}-${iso}$`)), { timeout });
  const card = lessonOn(page, "card", classId, iso);
  if ((await card.count()) === 0) await tap(lessonOn(page, "row", classId, iso), `open ${iso}`);
  await waitForAny(card.locator('[data-testid^="child-row-"], [data-testid="lesson-save"]'), { timeout });
  return card;
}

export async function todayText(page) {
  await settles(page, () => {
    const shown = [...document.querySelectorAll("*")]
      .filter((e) => e.children.length === 0 && !e.closest('[aria-hidden="true"],[inert]') && e.getClientRects().length > 0)
      .map((e) => e.textContent.trim());
    return shown.some((t) => /^(\d+ lessons?$|\d+ lessons?, \d+ child|All \d+ lessons are marked|Your lesson is marked|No lessons today)/.test(t));
  });
  return visibleText(page);
}

export async function pastLessons(page, today = todaySg()) {
  const ids = await onTop(page.locator('[data-testid^="lesson-card-"], [data-testid^="lesson-row-"]'))
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  return ids.map((id) => ({ classId: id.replace(/^lesson-(card|row)-/, "").slice(0, -11), iso: id.slice(-10) }))
    .filter((l) => l.iso < today);
}

const mondayOf = (iso) => addDaysIso(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));

export const dayButton = (page, iso) =>
  onTop(page.getByRole("button", { name: new RegExp(`^${sgLabel(iso, { weekday: "short" })} ${Number(iso.slice(8, 10))}, \\d+ lessons?$`) }));

export async function weekSettled(page) {
  await settles(page, () => {
    const vis = (e) => !e.closest('[aria-hidden="true"],[inert]') && e.getClientRects().length > 0;
    return [...document.querySelectorAll('[data-testid^="lesson-row-"]')].some(vis) ||
      [...document.querySelectorAll("*")].some((e) =>
        e.children.length === 0 && vis(e) && /^(Nothing on this day\.|Public holiday, no lessons\.)$/.test(e.textContent.trim()));
  });
}

export async function openWeek(page) {
  await tap(onTop(page.locator('a[href="/week"]')), "Week tab");
  await untilText(page, ["This week", "Last week", "Next week", " to "], { visible: true });
  await weekSettled(page);
}

export async function weekLoaded(page) {
  await settles(page, () =>
    [...document.querySelectorAll('[data-testid="week-days"]')].some(
      (e) => !e.closest('[aria-hidden="true"],[inert]') && e.getClientRects().length > 0 && e.getAttribute("aria-busy") !== "true"
    ));
}

export async function openWeekDay(page, iso, today = todaySg()) {
  await openWeek(page);
  const weeks = Math.round((Date.parse(`${mondayOf(iso)}T00:00:00Z`) - Date.parse(`${mondayOf(today)}T00:00:00Z`)) / 604800000);
  for (let i = 0; i < Math.abs(weeks); i++) {
    await tap(onTop(page.getByRole("button", { name: weeks > 0 ? "Next week" : "Previous week", exact: true })), weeks > 0 ? "Next week" : "Previous week");
    await page.waitForTimeout(400);
  }
  await waitForAny(dayButton(page, iso));
  await weekLoaded(page);
  await tap(dayButton(page, iso), `day ${iso}`);
  await weekSettled(page);
  return visibleText(page);
}

export async function wholeWeekText(page) {
  await openWeek(page);
  const days = onTop(page.getByRole("button", { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d+, \d+ lessons?$/ }));
  const labels = await days.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const texts = [];
  for (const name of labels) {
    await tap(onTop(page.getByRole("button", { name, exact: true })), name);
    await weekSettled(page);
    texts.push(await visibleText(page));
  }
  return texts.join("\n");
}

const PARENT_TABS = { Home: "/home", Lessons: "/attendance", Payments: "/billing", Account: "/profile" };

export async function parentLoaded(page) {
  await settles(page, () => {
    const vis = (e) => !e.closest('[aria-hidden="true"],[inert]') && e.getClientRects().length > 0;
    return [...document.querySelectorAll('a[href="/billing"]')].some(vis) && ![...document.querySelectorAll('[aria-label="Loading"]')].some(vis);
  });
}

export async function openParent(page, tab) {
  const press = () => tap(onTop(page.locator(`a[href^="${PARENT_TABS[tab]}"]`)), `${tab} tab`);
  const there = (path) => location.pathname === path;
  await press();
  await settles(page, there, PARENT_TABS[tab], 4000);
  await sleep(700);
  if (!(await page.evaluate(there, PARENT_TABS[tab]))) {
    await press();
    await settles(page, there, PARENT_TABS[tab]);
  }
  await parentLoaded(page);
  return visibleText(page);
}

export async function openChildPage(page, name) {
  await openParent(page, "Home");
  await tap(onTop(page.locator('[data-testid^="child-card-"]').filter({ hasText: name })), `${name}'s card`);
  await settles(page, () => /\/home\/child\//.test(location.pathname));
  await parentLoaded(page);
  await waitForAny(page.getByRole("button", { name: "Edit", exact: true }));
  return `\n${await visibleText(page)}\n`;
}

export const sheet = (page) => page.getByRole("dialog");
export const inSheet = (page, name) => sheet(page).getByRole("button", { name, exact: true });
export async function sheetText(page, want) {
  await waitForAny(sheet(page).getByText(want));
  return `\n${await sheet(page).innerText()}\n`;
}
export const closeSheet = (page) => tap(inSheet(page, "Close"), "close the sheet");

export async function openClasses(page) {
  await gotoAuthed(page, `${EXPO}/classes`);
  await untilText(page, "My Classes", { visible: true });
}

export const childRow = (scope, name) =>
  onTop(scope.locator('[data-testid^="child-row-"]').filter({ hasText: name }));

export async function markChild(scope, name, mark) {
  await tap(onTop(scope.getByRole("button", { name: `${name}: ${mark}`, exact: true })), `${name}: ${mark}`);
}

export async function markChildMore(page, name, mark) {
  await tap(onTop(page.getByRole("button", { name: `More for ${name}`, exact: true })), `More for ${name}`);
  const sheet = page.getByRole("dialog");
  await tap(sheet.getByRole("button", { name: mark, exact: true }), `${name}, only: ${mark}`);
}

export const saveLabel = async (scope) =>
  (await onTop(scope.getByTestId("lesson-save")).innerText({ timeout: 12000 })).trim();

export const saveOffered = async (scope) => (await onTop(scope.getByTestId("lesson-save")).count()) > 0;

export const saveIsOff = (scope) =>
  onTop(scope.getByTestId("lesson-save")).evaluate((e) => !!e.closest('[aria-disabled="true"], :disabled'));

export const clickSaveEvenIfOff = (scope) => onTop(scope.getByTestId("lesson-save")).evaluate((e) => e.click());

export async function saveMarks(scope) {
  await tap(onTop(scope.getByTestId("lesson-save")), "Save");
}

const DISABLED = '[aria-disabled="true"], :disabled';

async function pressOnceEnabled(attempt, name, timeout) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const result = await attempt();
    if (!result.disabled) return result;
    if (Date.now() > deadline) throw new Error(`${name} disabled — not pressed (§7.58)`);
    await sleep(250);
  }
}

export async function pressByText(page, label, index = 0, { includeHidden = false, optional = false, timeout = 12000 } = {}) {
  const { ok } = await pressOnceEnabled(() => page.evaluate(
    ({ label, index, visibleSrc, includeHidden, disabledSel }) => {
      const visible = eval(visibleSrc);
      const hits = [...document.querySelectorAll("*")].filter(
        (e) =>
          e.children.length === 0 &&
          e.textContent.trim() === label &&
          (includeHidden || visible(e))
      );
      const el = hits[index];
      if (!el) return { ok: false };
      const target = el.tagName === "A" ? el : el.parentElement;
      if (el.closest(disabledSel)) return { ok: false, disabled: true };
      const opts = { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0 };
      target.dispatchEvent(new PointerEvent("pointerdown", opts));
      target.dispatchEvent(new PointerEvent("pointerup", opts));
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      return { ok: true };
    },
    { label, index, visibleSrc: VISIBLE_FN, includeHidden, disabledSel: DISABLED }
  ), `pressByText: '${label}'`, timeout);
  console.log(`pressed: ${label}${ok ? "" : " (NOT FOUND)"}`);
  if (!ok && !optional) throw new Error(`pressByText: '${label}' not found — not pressed (§7.365)`);
  return ok;
}

export async function sidebarLinks(page) {
  const sections = page.locator('aside nav a[href^="/"]');
  await waitForAny(sections, { timeout: 15000 });
  const hrefsOf = (links) => links.evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  const found = await hrefsOf(sections);
  if (found.length === 1 && found[0] === "/platform") return found;
  const start = page.url();
  const tabs = [];
  for (const href of found) {
    await page.locator(`aside a[href="${href}"]`).click();
    await page.waitForFunction(
      (h) => location.pathname === h && !!document.querySelector(`aside a[href="${h}"][aria-current]`) && !!document.querySelector('[data-testid="title-bar"]'),
      href, { timeout: 60000 });
    tabs.push(...(await hrefsOf(page.locator('[data-testid="section-tabs"] a'))));
  }
  if (tabs.length === 0) throw new Error(`sidebarLinks: ${found.length} sections and no tabs on any of them`);
  await page.goto(start, { waitUntil: "networkidle" });
  return [...new Set([...found, ...tabs])];
}

export async function pressByTextMatch(page, pattern, { includeHidden = false, timeout = 12000 } = {}) {
  const res = await pressOnceEnabled(() => page.evaluate(
    ({ source, flags, visibleSrc, includeHidden, disabledSel }) => {
      const visible = eval(visibleSrc);
      const re = new RegExp(source, flags.replace(/[gy]/g, ""));
      const hits = [...document.querySelectorAll("*")].filter(
        (e) =>
          e.children.length === 0 &&
          re.test(e.textContent.trim()) &&
          (includeHidden || visible(e))
      );
      if (hits.length !== 1) return { ok: false, n: hits.length };
      if (hits[0].closest(disabledSel)) return { ok: false, n: 1, disabled: true };
      const target = hits[0].tagName === "A" ? hits[0] : hits[0].parentElement;
      const opts = { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0 };
      target.dispatchEvent(new PointerEvent("pointerdown", opts));
      target.dispatchEvent(new PointerEvent("pointerup", opts));
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      return { ok: true, n: 1 };
    },
    { source: pattern.source, flags: pattern.flags, visibleSrc: VISIBLE_FN, includeHidden, disabledSel: DISABLED }
  ), `pressByTextMatch: /${pattern.source}/`, timeout);
  console.log(
    `pressed: /${pattern.source}/${res.ok ? "" : ` (${res.n} visible matches, need exactly 1)`}`
  );
  return res.ok;
}

export async function pressClassButton(page, classTitle, maxLevels = 12) {
  const ok = await page.evaluate(
    ({ classTitle, maxLevels, visibleSrc }) => {
      const visible = eval(visibleSrc);
      const titles = [...document.querySelectorAll("*")].filter(
        (e) =>
          e.children.length === 0 &&
          e.textContent.trim() === classTitle &&
          visible(e)
      );
      if (titles.length === 0) return false;

      for (const title of titles) {
        let card = title;
        for (let i = 0; i < maxLevels && card; i++) {
          const btns = [...card.querySelectorAll("*")].filter(
            (e) =>
              e.children.length === 0 &&
              /^(Mark Attendance|Edit attendance)$/i.test(e.textContent.trim()) &&
              visible(e)
          );
          if (btns.length > 1) break;
          const titlesHere = [...card.querySelectorAll("*")].filter(
            (e) =>
              e.children.length === 0 &&
              e.textContent.trim() === classTitle &&
              visible(e)
          );
          if (btns.length === 1 && titlesHere.length > 1) break;
          if (btns.length === 1) {
            const target = btns[0].parentElement;
            const o = { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0 };
            target.dispatchEvent(new PointerEvent("pointerdown", o));
            target.dispatchEvent(new PointerEvent("pointerup", o));
            target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
            return true;
          }
          card = card.parentElement;
        }
      }
      return false;
    },
    { classTitle, maxLevels, visibleSrc: VISIBLE_FN }
  );
  console.log(`pressed card button: ${classTitle}${ok ? "" : " (NOT FOUND / AMBIGUOUS)"}`);
  return ok;
}

export const TABLE_GEOMETRY_TOLERANCE = 2;

export const WRAPPED_COLUMN_MIN_REM = 10;

export async function measureTableGeometry(page) {
  return page.evaluate((minRem) => {
    const table = document.querySelector("table");
    if (!table) return null;
    const ths = [...table.querySelectorAll("thead th")];
    if (ths.length === 0) return null;
    const firstDataRow = [...table.querySelectorAll("tbody tr")].find(
      (tr) => tr.querySelectorAll("td").length > 1
    );
    if (!firstDataRow) return null;
    const tds = [...firstDataRow.querySelectorAll("td")];
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const linesOf = (cell) => {
      let most = 0;
      const texts = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(texts.currentNode);
        most = Math.max(most, new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size);
      }
      return most;
    };
    const squeezeOf = (cell) => {
      const spill = cell.scrollWidth - cell.clientWidth;
      const lines = linesOf(cell);
      const wide = cell.getBoundingClientRect().width / rem;
      if (spill > 1) return `spills ${spill}px past its column`;
      return lines > 1 && wide < minRem ? `wraps to ${lines} lines in ${wide.toFixed(1)}rem` : null;
    };
    const rows = [...table.querySelectorAll("tbody tr")].map((tr) => [...tr.children]).filter((cells) => cells.length === ths.length);
    const crushed = ths.flatMap((th, i) => {
      const why = [th, ...rows.map((cells) => cells[i])].map(squeezeOf).find(Boolean);
      return why ? [`"${th.innerText.trim()}" ${why}`] : [];
    });
    return {
      crushed,
      headerTexts: ths.map((t) => t.innerText.trim()),
      thCount: ths.length,
      tdCount: tds.length,
      nestedTrInThead: table.querySelectorAll("thead tr tr").length,
      cols: ths.map((th, i) => ({
        header: th.innerText.trim(),
        thLeft: Math.round(th.getBoundingClientRect().left),
        tdLeft: tds[i] ? Math.round(tds[i].getBoundingClientRect().left) : null,
        thWidth: Math.round(th.getBoundingClientRect().width),
      })),
    };
  }, WRAPPED_COLUMN_MIN_REM);
}

export async function settleForMeasurement(page, ms = 300) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(ms);
}

export async function rowAction(row, name, opts = { exact: true }) {
  const btn = row.getByRole("button", { name, ...opts });
  if ((await btn.count()) > 0) return btn;
  const more = row.getByRole("button", { name: "More actions" });
  if ((await more.count()) > 0) await more.click();
  return btn;
}

export async function rowActionCount(row, name, opts = { exact: true }) {
  const btn = row.getByRole("button", { name, ...opts });
  const inline = await btn.count();
  if (inline > 0) return inline;
  const more = row.getByRole("button", { name: "More actions" });
  if ((await more.count()) === 0) return 0;
  await more.click();
  const n = await btn.count();
  await row.page().keyboard.press("Escape");
  return n;
}

export function fieldSelect(scope, label) {
  if (label.includes('"')) throw new Error(`fieldSelect: a label may not contain a double quote: ${label}`);
  const l = `label[starts-with(normalize-space(.), "${label}")]`;
  return scope.locator(`xpath=.//${l}//select | .//${l}[not(.//select)]/following-sibling::select[1]`);
}

export async function pickOption(select, startsWith, timeout = 10000) {
  const deadline = Date.now() + timeout;
  let values = [];
  for (;;) {
    values = await select
      .locator("option")
      .evaluateAll((os, s) => os.filter((o) => o.textContent.trim().startsWith(s)).map((o) => o.value), startsWith);
    if (values.length === 1 || Date.now() > deadline) break;
    await select.page().waitForTimeout(200);
  }
  if (values.length !== 1) throw new Error(`pickOption: ${values.length} options start with "${startsWith}"`);
  await select.selectOption(values[0]);
}


export async function settles(page, done, arg = null, timeout = 30000) {
  await page.waitForFunction(done, arg, { timeout }).catch(() => {});
}

export async function untilText(page, needles, { visible = false, timeout = 30000 } = {}) {
  const list = Array.isArray(needles) ? needles : [needles];
  await settles(
    page,
    ([want, vis, visibleSrc]) => {
      let text = document.body.innerText;
      if (vis) {
        const v = eval(visibleSrc);
        text = [...document.body.querySelectorAll("*")]
          .filter((e) => e.children.length === 0 && v(e))
          .map((e) => e.textContent.trim())
          .join("\n");
      }
      return want.some((w) => text.includes(w));
    },
    [list, visible, VISIBLE_FN],
    timeout
  );
}

export async function pollUntil(cond, timeout = 30000) {
  for (const end = Date.now() + timeout; Date.now() < end; ) {
    if (await cond()) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return !!(await cond());
}

export async function acceptPolicy(page, title = "Before you sign up", { timeout = 45000 } = {}) {
  await waitForAny(page.getByText(title, { exact: true }), { timeout });
  await tap(page.getByRole("checkbox", { name: /I accept the privacy policy/ }), "accept the privacy policy");
  await tap(page.getByRole("button", { name: "Continue", exact: true }), "Continue");
}
