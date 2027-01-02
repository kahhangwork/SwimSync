import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, expectDialog, fieldSelect, pickOption, pressByText, sidebarLinks, loginExpo, countSignIn, SIGN_IN_BUDGET, EXPO, measureTableGeometry, pinnedBrowser } from "./lib.mjs";

const SELF = fileURLToPath(import.meta.url);

if (process.argv[2] === "--sign-ins") {
  for (let i = 0; i < Number(process.argv[3]); i++) countSignIn();
  process.exit(0);
}

if (process.argv[2] === "--dialog") {
  const { browser, page } = await launch();
  await page.setContent(`<button onclick="document.title = String(confirm('sure?'))">go</button><button id="q" onclick="document.title='quiet'">q</button>`);
  const mode = process.argv[3];
  if (mode !== "none") expectDialog(page, mode === "silent" ? "accept" : mode);
  await page.click(mode === "silent" ? "#q" : "button >> nth=0");
  await page.waitForFunction(() => document.title !== "");
  console.log(`title=${await page.title()}`);
  await browser.close();
  process.exit(0);
}

if (process.argv[2] === "--visits") {
  const { browser, ctx, page } = await launch();
  const site = new URL(EXPO).origin;
  await ctx.route(`${site}/**`, (r) => r.fulfill({ contentType: "text/html", body: "<html><body>ok</body></html>" }));
  await page.goto(`${site}/a?access_token=SECRET#refresh_token=SECRET`);
  await page.evaluate(() => history.pushState({}, "", "/b/7"));
  const [popup] = await Promise.all([ctx.waitForEvent("page"), page.evaluate((s) => window.open(`${s}/invoice/abcdefghijklmnopqrstuvwxyz012345`), site)]);
  await popup.waitForLoadState();
  const other = await browser.newPage();
  await other.route("http://elsewhere.test/**", (r) => r.fulfill({ contentType: "text/html", body: "<html></html>" }));
  await other.goto("http://elsewhere.test/d");
  await browser.close();
  process.exit(0);
}

const failures = [];
const expect = (name, ok, detail = "") => { if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ""}`); };

const { browser, page } = await launch();
await page.setContent(`
<div><label>Coach</label><select><option value="">— Choose a coach —</option><option value="m">Coach Marcus</option><option value="z">Zed</option></select></div>
<div><label>Day</label><select><option value="">-</option><option value="saturday">Sat</option></select></div>
<label><span>Class to join</span><select><option value="">Choose…</option><option value="h">Host · Sat</option></select></label>
<label>Lesson<select><option value="a">A</option><option value="b">B</option></select></label>
<div><label>Location <span>*</span></label><select><option value="">Choose a location…</option><option value="bv">Buona Vista Swimming Complex</option></select></div>
<select id="stray"><option>x</option></select>
<div id="parent" onclick="window.hits.push('parent')"><a href="#go" onclick="window.hits.push('anchor'); return false">Open the package</a></div>`);

await pickOption(fieldSelect(page, "Coach"), "Coach Marcus");
expect("fieldSelect: sibling label", (await fieldSelect(page, "Coach").inputValue()) === "m");
await pickOption(fieldSelect(page, "Class to join"), "Host");
expect("fieldSelect: wrapping label never reaches a later select", (await fieldSelect(page, "Class to join").inputValue()) === "h");
await fieldSelect(page, "Lesson").selectOption("b");
expect("fieldSelect: wrapping label with bare text", (await fieldSelect(page, "Lesson").inputValue()) === "b");
await pickOption(fieldSelect(page, "Location"), "Buona Vista Swimming Complex");
expect("fieldSelect: label with a required star", (await fieldSelect(page, "Location").inputValue()) === "bv");
expect("fieldSelect: an absent label matches nothing", (await fieldSelect(page, "Nope").count()) === 0);
const missing = await pickOption(fieldSelect(page, "Coach"), "Nobody", 300).then(() => "picked", (e) => e.message);
expect("pickOption: no matching option throws", /0 options start with/.test(missing), missing);

await page.evaluate(() => { window.hits = []; });
await pressByText(page, "Open the package");
const hits = await page.evaluate(() => window.hits.join(","));
expect("pressByText: a link is pressed itself, not its parent (§7.382)", hits.startsWith("anchor"), `hits ${hits}`);
const miss = await pressByText(page, "No such label").then((v) => `returned ${v}`, (e) => e.message);
expect("pressByText: a miss throws (§7.365)", /'No such label' not found/.test(miss), miss);
const optionalMiss = await pressByText(page, "No such label", 0, { optional: true }).then((v) => v, (e) => e.message);
expect("pressByText: { optional: true } returns false on a miss", optionalMiss === false, String(optionalMiss));
const menuPage = (sections, tabs) => page.route("http://menu.test/**", (route) => {
  const path = new URL(route.request().url()).pathname;
  const link = (href, id) => `<a href="${href}"${id ? ` data-testid="navsection-${id}"` : ""}${href === path ? ' aria-current="page"' : ""}>${href}</a>`;
  return route.fulfill({ contentType: "text/html", body: `<aside><nav>${sections.map(([href, id]) => link(href, id)).join("")}</nav>${link("/two-step/manage")}<a href="https://docs.swimchapter.com/admin/" target="_blank">Help</a></aside>
<div data-testid="title-bar"></div>${tabs[path] ? `<nav data-testid="section-tabs">${tabs[path].map((href) => link(href)).join("")}</nav>` : ""}` });
});
const readMenu = async (sections, tabs) => {
  await page.unroute("http://menu.test/**");
  await menuPage(sections, tabs);
  await page.goto(`http://menu.test${sections[0][0]}`);
  return sidebarLinks(page).then((hrefs) => hrefs.join(), (e) => e.message);
};
const school = [["/dashboard", "home"], ["/invoices", "billing"]];
const links = await readMenu(school, { "/invoices": ["/invoices", "/packages"] });
expect("sidebarLinks: reads every section's tabs too (§7.322)", links === "/dashboard,/invoices,/packages", links);
expect("sidebarLinks: returns to the page it started on", new URL(page.url()).pathname === "/dashboard", page.url());
const noTabs = await readMenu(school, {});
expect("sidebarLinks: a school admin with no tabs anywhere throws", /no tabs/.test(noTabs), noTabs);
const platform = await readMenu([["/platform", "platform"]], {});
expect("sidebarLinks: the platform admin's one link needs no tabs", platform === "/platform", platform);
await page.unroute("http://menu.test/**");
const crushedIn = async (style, text) => {
  await page.setContent(`<table><thead><tr><th>Ref</th><th>Reason</th></tr></thead><tbody><tr><td style="white-space:nowrap">CN-2026-0001</td><td><div style="${style}">${text}</div></td></tr></tbody></table>`);
  return (await measureTableGeometry(page)).crushed;
};
const squeezed = await crushedIn("width:82px", "The lesson was cancelled because of heavy rain");
expect("measureTableGeometry: a column squeezed into many lines is crushed (§7.71)", squeezed.length === 1 && /"Reason" wraps to \d+ lines/.test(squeezed[0]), JSON.stringify(squeezed));
const spilled = await crushedIn("width:40px;white-space:nowrap;margin-right:-30px", "CN-2026-0001 of the month");
expect("measureTableGeometry: text spilling past its column is crushed", spilled.length === 1 && /spills/.test(spilled[0]), JSON.stringify(spilled));
const roomy = await crushedIn("width:300px", "The lesson was cancelled because of heavy rain, and the pool stayed shut all day");
expect("measureTableGeometry: a wide column may wrap", roomy.length === 0, JSON.stringify(roomy));
const short = await crushedIn("width:40px", "S$40");
expect("measureTableGeometry: a narrow column whose text fits is fine", short.length === 0, JSON.stringify(short));
await page.route(`${EXPO}/login`, (route) => route.fulfill({ contentType: "text/html", body: `
<input placeholder="you@email.com"><input type="password">
<button onclick="localStorage.setItem('sb-selftest-auth-token', '{}')">Sign In</button>` }));
const stuck = await loginExpo(page, "selftest@swimsync.test").then(() => "logged in", (e) => e.message);
expect("loginExpo: signed in but still on /login throws, never retries (§7.263)", /post-login redirect is broken/.test(stuck), stuck);
await browser.close();

const closing = (close, limitMs) => Promise.race([
  pinnedBrowser({ close }, limitMs).close().then(() => "returned", (e) => `threw ${e.message}`),
  new Promise((r) => setTimeout(r, 3000, "hung")),
]);
const hung = await closing(() => new Promise(() => {}), 50);
expect("a browser.close() that never settles cannot hang the driver", hung === "returned", hung);
const refused = await closing(async () => { throw new Error("boom"); }, 50);
expect("a browser.close() that fails still throws", refused === "threw boom", refused);

const dialog = (mode) => {
  try {
    const out = execFileSync(process.execPath, [SELF, "--dialog", mode], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status, out: String(e.stdout) };
  }
};
const none = dialog("none");
expect("an undeclared dialog fails the driver (§7.279)", none.code === 1 && /unexpected dialog/.test(none.out), JSON.stringify(none));
const acc = dialog("accept");
expect("expectDialog accept", acc.code === 0 && /title=true/.test(acc.out), JSON.stringify(acc));
const dis = dialog("dismiss");
expect("expectDialog dismiss", dis.code === 0 && /title=false/.test(dis.out), JSON.stringify(dis));
const silent = dialog("silent");
expect("an expected dialog that never appears fails the driver (§7.279)", silent.code === 1 && /never saw a dialog/.test(silent.out), JSON.stringify(silent));

const run = (args) => {
  try {
    return { code: 0, out: execFileSync(process.execPath, [SELF, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
  } catch (e) {
    return { code: e.status, out: String(e.stdout) };
  }
};
const atBudget = run(["--sign-ins", String(SIGN_IN_BUDGET)]);
expect("sign-ins at the budget pass", atBudget.code === 0, JSON.stringify(atBudget));
const over = run(["--sign-ins", String(SIGN_IN_BUDGET + 1)]);
expect("sign-ins over the budget fail the driver (§7.282)", over.code === 1 && /sign-ins in one driver/.test(over.out), JSON.stringify(over));

const visitsDir = mkdtempSync(join(tmpdir(), "visits-"));
const visitsLog = join(visitsDir, "visits.txt");
try {
  execFileSync(process.execPath, [SELF, "--visits"], { env: { ...process.env, VISITS_LOG: visitsLog }, stdio: "pipe" });
  const log = readFileSync(visitsLog, "utf8");
  const seen = log.split("\n").filter(Boolean).sort();
  expect("every app page a driver opens is recorded, by app and path: goto, pushState, a popup", JSON.stringify(seen) === JSON.stringify(["app\t/a", "app\t/b/7", "app\t/invoice/:param"]), JSON.stringify(seen));
  expect("no query, hash or long path token reaches the visit log", !/SECRET|abcdefghij/.test(log), log);
} catch (e) {
  expect("the visit recorder runs", false, String(e.stderr || e.message));
} finally {
  rmSync(visitsDir, { recursive: true, force: true });
}

if (failures.length) {
  for (const f of failures) console.log(`✗ lib.mjs self-test: ${f}`);
  process.exit(1);
}
console.log("✓ lib.mjs self-test: fieldSelect, pickOption, pressByText, expectDialog, sign-in budget, visit recorder, bounded close");
process.exit();
