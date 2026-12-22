// clock: pinnable

import os from "node:os";
import { launch, loginAdmin, ADMIN, rowAction, sidebarLinks, waitForAny, waitForNone } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => `${SHOT}/roles-${n}`;

const results = [];
function check(label, pass, detail = "") {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${pass || !detail ? "" : ` — ${detail}`}`);
}

const { browser, page } = await launch();

async function freshLogin(email) {
  await page.goto(`${ADMIN}/login`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => window.localStorage.clear());
  await loginAdmin(page, email);
}
async function visit(path) {
  await page.goto(`${ADMIN}${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  return page.evaluate(() => document.body.innerText);
}
async function setRole(roleName) {
  await freshLogin("coach@swimsync.test");
  await visit("/admins");
  await page.getByLabel("Role for Roles Desk").selectOption({ label: roleName });
  await page.waitForTimeout(2000);
}

await freshLogin("coach@swimsync.test");
let body = await visit("/roles");
check("the owner reaches Roles and sees the four standard roles",
  ["Full admin", "Operations assistant", "Front desk", "Co-admin (as before)"].every((r) => body.includes(r)),
  body.slice(0, 300));

await page.getByRole("button", { name: "New role", exact: true }).click();
await page.getByLabel("Role name").fill("Driver Viewer");
await page.locator('input[aria-label="Operations: View"]:not([disabled])').check();
await page.getByRole("button", { name: "Save role", exact: true }).click();
await waitForAny(page.getByRole("heading", { name: "Driver Viewer", exact: true }), { timeout: 30000 })
  .catch(() => {});
body = await page.evaluate(() => document.body.innerText);
check("the new role appears on the Roles page", body.includes("Driver Viewer"));
await page.screenshot({ path: shot("01-roles.png"), fullPage: true });

await setRole("Driver Viewer");
body = await page.evaluate(() => document.body.innerText);
check("the Admins page shows a Role column with the picker", body.includes("Role"));

await freshLogin("rolesdesk@swimsync.test");
body = await visit("/lessons");
let nav = await sidebarLinks(page);
check("the menu and its tabs hide pages the role lacks (no Invoices, no Admins)",
  nav.includes("/lessons") && !nav.includes("/invoices") && !nav.includes("/admins"), nav.join(" "));

body = await visit("/invoices");
check("a typed /invoices says the role doesn't include it",
  body.includes("Your role doesn") && body.includes("Billing"), body.slice(0, 300));
await page.screenshot({ path: shot("02-refused.png"), fullPage: true });

body = await visit("/classes");
check("a view-only area carries the View only notice",
  body.includes("View only — your role can"), body.slice(0, 300));
await page.screenshot({ path: shot("03-view-only.png"), fullPage: true });

await setRole("Full admin");
await freshLogin("rolesdesk@swimsync.test");
body = await visit("/invoices");
check("after the upgrade, /invoices renders for the co-admin",
  !body.includes("Your role doesn") && body.includes("Monthly invoices") && body.includes("Close the month"), body.slice(0, 300));
nav = await sidebarLinks(page);
check("…and the menu and its tabs now show Invoices and Admins",
  nav.includes("/invoices") && nav.includes("/admins"), nav.join(" "));
body = await visit("/classes");
check("…and the View only notice is gone", !body.includes("View only — your role can"));

await freshLogin("coach@swimsync.test");
await visit("/roles");
const card = () => page.locator("div.rounded-card")
  .filter({ has: page.getByRole("heading", { name: "Driver Viewer", exact: true }) });
check("the unheld role's card is on the page", (await card().count()) === 1);

await (await rowAction(card(), "Delete")).click();
await page.waitForTimeout(1000);
body = await page.evaluate(() => document.body.innerText);
check("Delete opens a confirmation naming the role — nothing deleted yet",
  body.includes("Delete the role Driver Viewer?") && (await card().count()) === 1, body.slice(0, 300));
await page.screenshot({ path: shot("04-delete-confirm.png"), fullPage: true });

await page.getByRole("button", { name: "Cancel", exact: true }).click();
body = await visit("/roles");
check("Cancel keeps the role", body.includes("Driver Viewer"));

await (await rowAction(card(), "Delete")).click();
await page.getByRole("button", { name: "Delete role", exact: true }).click();
await waitForNone(card(), {
  scope: page.getByRole("heading", { name: "Front desk", exact: true }),
  detached: true,
  timeout: 30000,
}).catch(() => {});
body = await visit("/roles");
check("confirming deletes it", !body.includes("Driver Viewer"), body.slice(0, 300));

await browser.close();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(passed === results.length ? 0 : 1);
