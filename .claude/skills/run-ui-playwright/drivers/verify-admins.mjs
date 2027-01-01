// clock: pinnable

import os from "node:os";
import { launch, loginAdmin, ADMIN, rowAction, rowActionCount, rowIn, settles, untilText } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => `${SHOT}/admins-${n}`;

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

async function loginSticks(email) {
  await page.goto(`${ADMIN}/login`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => window.localStorage.clear());
  await page.goto(`${ADMIN}/login`, { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', "password123");
  await page.click('button[type="submit"]');
  await settles(page, () =>
    !location.pathname.includes("/login") || !!document.querySelector('[role="alert"]'));
  await settles(page, () =>
    !!document.querySelector('aside, [role="alert"]') && !document.body.innerText.includes("Loading…"));
  return !new URL(page.url()).pathname.includes("/login");
}

const adminsTable = page.getByRole("table").filter({ has: page.getByRole("columnheader", { name: "Email" }) });
const row = (email) => rowIn(adminsTable, email);
const rowForCheck = (email) => row(email).catch((error) => {
  console.error(error.message);
  return null;
});

async function rowShowsDeactivated(email, want) {
  await page.waitForFunction(
    ([e, w]) => {
      const tr = [...document.querySelectorAll("tr")].find((r) => r.innerText.includes(e));
      return !!tr && tr.innerText.includes("deactivated") === w;
    },
    [email, want],
    { timeout: 30000 }
  ).catch(() => {});
}

async function bodySettles(done) {
  await page.waitForFunction(done, null, { timeout: 30000 }).catch(() => {});
}

await freshLogin("coach@swimsync.test");
await page.goto(`${ADMIN}/admins`, { waitUntil: "networkidle" });
const pureAdminRow = await rowForCheck("adminpure@swimsync.test");
let body = await page.evaluate(() => document.body.innerText);

check("owner (tenant_admin + coach) reaches the Admins page",
  !!pureAdminRow && body.includes("Admins") && body.includes("adminpure@swimsync.test"), body.slice(0, 300));
check("the owner's own row wears the Owner badge", body.includes("Owner"));
check("both co-admin shapes are listed",
  body.includes("admincoach@swimsync.test") && body.includes("Admin + Coach"));
check("the owner sees the management buttons",
  !!pureAdminRow && body.includes("Invite admin") && (await rowActionCount(pureAdminRow, "Deactivate")) === 1);
await page.screenshot({ path: shot("01-owner-view.png"), fullPage: true });

await page.getByRole("button", { name: "Invite admin", exact: true }).click();
await page.getByPlaceholder("Priya Nair").fill("Driver Invited");
await page.getByPlaceholder("admin@example.com").fill("driver-invited@swimsync.test");
await page.getByRole("button", { name: "Send invite", exact: true }).click();
await untilText(page, "could not be sent");
body = await page.evaluate(() => document.body.innerText);

check("invite without an email key surfaces the hand-over link, not a fake success",
  body.includes("could not be sent") && body.includes("/accept-invite"), body.slice(0, 400));
check("the invited admin appears with status invited",
  (await (await row("driver-invited@swimsync.test")).innerText()).includes("invited"));
await page.screenshot({ path: shot("02-invited.png"), fullPage: true });

await page.getByText("Dismiss").click();
await page.waitForTimeout(500);

await (await row("driver-invited@swimsync.test")).getByText("Resend invite").click();
await untilText(page, "could not be sent");
body = await page.evaluate(() => document.body.innerText);
check("resend re-issues the link", body.includes("could not be sent"));

await (await rowAction(await row("adminpure@swimsync.test"), "Deactivate")).click();
await page.getByRole("button", { name: "Yes, deactivate", exact: true }).click();
await rowShowsDeactivated("adminpure@swimsync.test", true);
check("deactivated pure admin's row says so",
  (await (await row("adminpure@swimsync.test")).innerText()).includes("deactivated"));
await page.screenshot({ path: shot("03-deactivated.png"), fullPage: true });

check("a deactivated PURE admin cannot log in at all (the ban half)",
  !(await loginSticks("adminpure@swimsync.test")));

await freshLogin("coach@swimsync.test");
await page.goto(`${ADMIN}/admins`, { waitUntil: "networkidle" });
await (await row("adminpure@swimsync.test")).getByText("Reactivate").click();
await rowShowsDeactivated("adminpure@swimsync.test", false);
check("reactivated admin is no longer marked deactivated",
  !(await (await row("adminpure@swimsync.test")).innerText()).includes("deactivated"));

check("…and can log in again (the unban half)",
  await loginSticks("adminpure@swimsync.test"));

await page.goto(`${ADMIN}/admins`, { waitUntil: "networkidle" });
await untilText(page, "Your role doesn");
body = await page.evaluate(() => document.body.innerText);
check("a co-admin without Admins & roles is told the page is not in their role",
  body.includes("Your role doesn"), body.slice(0, 300));
check("a co-admin gets NO management buttons",
  !body.includes("Invite admin") && !body.includes("Deactivate") &&
    (await page.getByRole("button", { name: "More actions" }).count()) === 0);
await page.screenshot({ path: shot("04-coadmin-view.png"), fullPage: true });

await freshLogin("coach@swimsync.test");
await page.goto(`${ADMIN}/admins`, { waitUntil: "networkidle" });
await (await rowAction(await row("admincoach@swimsync.test"), "Deactivate")).click();
await page.getByRole("button", { name: "Yes, deactivate", exact: true }).click();
await rowShowsDeactivated("admincoach@swimsync.test", true);

check("a deactivated COACH-admin can still log in (never banned — coaching survives)",
  await loginSticks("admincoach@swimsync.test"));
body = await page.evaluate(() => document.body.innerText);
check("…and lands on the suspension screen, not the panel",
  body.includes("admin access has been suspended"), body.slice(0, 300));
await page.screenshot({ path: shot("05-suspended.png"), fullPage: true });

await freshLogin("coach@swimsync.test");
await page.goto(`${ADMIN}/admins`, { waitUntil: "networkidle" });
await (await rowAction(await row("admindelete@swimsync.test"), "Delete")).click();
await page.waitForTimeout(800);

const confirmBtn = page.getByText("Delete account", { exact: true });
check("the delete button is dead until the word is typed",
  await confirmBtn.isDisabled());
body = await page.evaluate(() => document.body.innerText);
check("the modal says the audit trail refuses the delete, not that it is purged",
  body.includes("refused") && body.includes("audit trail") &&
  body.includes("cannot be undone"));

await page.getByPlaceholder("DELETE").fill("DELETE");
await confirmBtn.click();
await bodySettles(() => {
  const roster = document.querySelector("table")?.innerText;
  return !!roster?.includes("adminpure@swimsync.test") && !roster.includes("admindelete@swimsync.test");
});
body = await page.evaluate(() => document.body.innerText);
check("the deleted admin is gone from the roster",
  body.includes("adminpure@swimsync.test") && !body.includes("admindelete@swimsync.test"));
await page.screenshot({ path: shot("06-deleted.png"), fullPage: true });

check("the deleted admin's login is dead",
  !(await loginSticks("admindelete@swimsync.test")));

await freshLogin("coach@swimsync.test");
await page.goto(`${ADMIN}/admins`, { waitUntil: "networkidle" });
await (await rowAction(await row("adminhistory@swimsync.test"), "Delete")).click();
await page.waitForTimeout(800);
await page.getByPlaceholder("DELETE").fill("DELETE");
await page.getByText("Delete account", { exact: true }).click();
await bodySettles(() => document.body.innerText.includes("history recorded against their account"));

body = await page.evaluate(() => document.body.innerText);
check("the refusal names history in words, not a table name",
  body.includes("history recorded against their account") &&
  !body.includes("audit_log.actor_id"),
  body.slice(0, 300));

await page.keyboard.press("Escape");
await page.waitForTimeout(500);
await page.goto(`${ADMIN}/admins`, { waitUntil: "networkidle" });
const historyRow = await rowForCheck("adminhistory@swimsync.test");
body = await page.evaluate(() => document.body.innerText);
check("the refused admin is STILL on the roster",
  !!historyRow && body.includes("adminhistory@swimsync.test"));

check("a refused delete leaves the account able to sign in",
  await loginSticks("adminhistory@swimsync.test"));

check("a plain coach cannot enter the panel",
  !(await loginSticks("gatecoach@swimsync.test")));
body = await page.evaluate(() => document.body.innerText);
check("…and is pointed at the SwimChapter app, not told 'access denied'",
  body.includes("use the SwimChapter app"), body.slice(0, 300));
await page.screenshot({ path: shot("07-coach-gate.png"), fullPage: true });

await browser.close();

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
