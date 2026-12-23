// clock: pinnable

import os from "node:os";
import { readFileSync } from "node:fs";
import { launch, loginAdmin, sidebarLinks, ADMIN } from "./lib.mjs";

const NAV_TENANT_PAGES = [
  ...readFileSync(new URL("../../../../SwimSyncAdmin/lib/adminNav.ts", import.meta.url), "utf8").matchAll(
    /href:\s*"([^"]+)"[^}\n]*scope:\s*"tenant"/g,
  ),
].map((m) => m[1]).sort();

const ROLES_IS_ADMINS = "/roles";
const NOT_IN_MENU = [ROLES_IS_ADMINS, "/credit-notes"];

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();

const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const TENANT_PAGES = [
  "/dashboard", "/unassigned", "/classes", "/students", "/levels",
  "/parents", "/attendance", "/overview", "/invoices", "/credit-notes", "/coaches",
  "/admins", "/wages",
];

const REFUSAL = /This page shows a single business/;

async function go(page, path) {
  await page.goto(`${ADMIN}${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1800);
  return {
    text: await page.evaluate(() => document.body.innerText),
    content: await page.evaluate(() => {
      const main = document.querySelector("main")?.cloneNode(true);
      main?.querySelectorAll('[data-testid="title-bar"], [data-testid="section-tabs"]').forEach((e) => e.remove());
      return main?.textContent ?? "";
    }),
    url: page.url(),
    rows: await page.evaluate(
      () => document.querySelectorAll("main table tbody tr").length
    ),
  };
}

const { browser, page } = await launch();
try {
  await loginAdmin(page, "superadmin@swimsync.test", "password123");
  await page.waitForTimeout(1500);

  check("platform admin LANDS on /platform after login, not /dashboard",
    page.url().includes("/platform"), page.url());

  await go(page, "/platform");
  const navLinks = await sidebarLinks(page);
  const tabRows = await page.getByTestId("section-tabs").count();
  check("the menu shows ONLY Platform, with no tabs",
    navLinks.length === 1 && navLinks[0] === "/platform" && tabRows === 0,
    `${JSON.stringify(navLinks)} · tab rows ${tabRows}`);

  const dash = await go(page, "/dashboard");
  check("/dashboard REDIRECTS to /platform", dash.url.includes("/platform"), dash.url);

  const u1 = page.url();
  await page.waitForTimeout(2500);
  check("no redirect loop — URL is stable", page.url() === u1, `${u1} -> ${page.url()}`);

  for (const path of TENANT_PAGES.filter((p) => p !== "/dashboard")) {
    const r = await go(page, path);
    const refused = REFUSAL.test(r.text);
    check(`${path} refuses AND renders no data`, refused && r.rows === 0,
      `refused=${refused} rows=${r.rows}`);
  }

  const students = await go(page, "/students");
  check("/students shows no student name", !/Kid |Ethan|Tan\b/.test(students.text));

  await page.screenshot({ path: `${SHOT}/scope-platform.png`, fullPage: true });

  await page.goto(`${ADMIN}/login`, { waitUntil: "networkidle" });
  await page.evaluate(() => window.localStorage.clear());
  await loginAdmin(page, "coach@swimsync.test", "password123");
  await page.waitForTimeout(1500);

  check("tenant admin LANDS on /dashboard", page.url().includes("/dashboard"), page.url());

  await go(page, "/dashboard");
  const tenantLinks = await sidebarLinks(page);

  const shown = [...tenantLinks].sort();
  const missing = NAV_TENANT_PAGES.filter((h) => !shown.includes(h) && !NOT_IN_MENU.includes(h));
  const extra = shown.filter((h) => !NAV_TENANT_PAGES.includes(h));
  check(`the menu and its tabs show exactly adminNav.ts's ${NAV_TENANT_PAGES.length} business pages, Admins and Roles as one link and Credit notes inside Monthly invoices`,
    NAV_TENANT_PAGES.length > 0 && missing.length === 0 && extra.length === 0 && shown.length === NAV_TENANT_PAGES.length - NOT_IN_MENU.length,
    `missing ${JSON.stringify(missing)} · extra ${JSON.stringify(extra)} · shown ${shown.length}`);
  check("the menu does NOT show Platform", !tenantLinks.includes("/platform"));

  const CONTENT = {
    "/dashboard":    /Today at the pool/,
    "/unassigned":   /Total unassigned children/,
    "/classes":      /Total (active )?classes/,
    "/students":     /Total active students/,
    "/levels":       /Total levels/,
    "/parents":      /Total (active )?families/,
    "/attendance":   /Total attendance records/,
    "/overview":     /Total owed/,
    "/invoices":     /Total outstanding/,
    "/credit-notes": /Total credit notes|No credit notes yet/,
    "/coaches":      /Total coaches/,
    "/admins":       /Total admins/,
    "/wages":        /Calculate payroll/,
  };
  for (const path of TENANT_PAGES) {
    const r = await go(page, path);
    const noRefusal = !REFUSAL.test(r.text);
    const hasContent = CONTENT[path].test(r.content);
    check(`${path} still works for the tenant admin`, noRefusal && hasContent,
      `refusal=${!noRefusal} content=${hasContent}`);
  }

  const plat = await go(page, "/platform");
  check("/platform refuses a tenant admin (the inverse guard still works)",
    /platform admin/i.test(plat.text));

  await page.screenshot({ path: `${SHOT}/scope-tenant.png`, fullPage: true });
  console.log(`\nscreenshots in ${SHOT}`);
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r).length;
console.log(`\n=== ${results.length - failed}/${results.length} checks passed ===`);
process.exit(failed ? 1 : 0);
