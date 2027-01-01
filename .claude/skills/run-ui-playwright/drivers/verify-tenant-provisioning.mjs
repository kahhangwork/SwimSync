// clock: pinnable
import os from "node:os";
import path from "node:path";
import { launch, loginAdmin, ADMIN, settles, rowIn } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (name) => path.join(SHOT, name);
const results = [];
const check = (label, pass, detail = "") => {
  results.push({ pass });
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const STAMP = Date.now(); // clock-real: a unique suffix, not a date
const BIZ = `Dolphin Academy ${STAMP}`;
const ADMIN_EMAIL = `owner-${STAMP}@dolphin.test`;
const NEW_PASSWORD = "dolphin-pass-123";
const inputUnder = (scope, label, type) =>
  scope.getByText(label, { exact: true }).locator("xpath=..").locator(`input[type="${type}"]`);
const tenantsTable = () =>
  page.locator("table").filter({ has: page.getByRole("columnheader", { name: "Join code" }) });

const { browser, page } = await launch();
await loginAdmin(page, "superadmin@swimsync.test", "password123");
await page.goto(`${ADMIN}/platform`);
await page.waitForTimeout(1500);

await page.getByRole("button", { name: /New business/i }).click();
await page.waitForTimeout(400);
await page.getByPlaceholder("Dolphin Swim Academy").fill(BIZ);
await page.getByPlaceholder("Marcus Tan").fill("Dolphin Owner");
const adminEmail = inputUnder(page, "Admin's email", "email");
const confirmEmail = inputUnder(page, "Confirm email", "email");
await adminEmail.fill(ADMIN_EMAIL);
await confirmEmail.fill("typo@dolphin.test");
await page.getByRole("button", { name: /Create & invite/i }).click();
await page.waitForTimeout(800);
check(
  "mismatched confirmation email is refused",
  /don't match/i.test(await page.innerText("body"))
);
await page.screenshot({ path: shot("prov-email-mismatch.png"), fullPage: true });

await confirmEmail.fill(ADMIN_EMAIL);
await page.getByRole("button", { name: /Create & invite/i }).click();

await page
  .waitForFunction(
    (biz) => {
      const t = document.body.innerText;
      return (
        t.includes(`${biz} is set up`) ||
        /Could not create|Could not invite|already administers|already in use/i.test(t)
      );
    },
    BIZ,
    { timeout: 30000 }
  )
  .catch(() => {});

const panelText = await page
  .locator(`xpath=//h3[contains(., "${BIZ} is set up")]/..`)
  .innerText()
  .catch(() => "");

check("the business is created", panelText.includes(BIZ), panelText ? "panel shown" : "no success panel");

const codeMatch = panelText.match(/SWIM-[A-Z2-9]{4}/);
check("a join code is shown on creation", Boolean(codeMatch), codeMatch?.[0] ?? "none found");

const noKey = /No invite email was sent/i.test(panelText);
const sentOk = /An invite to set a password was sent/i.test(panelText);
check(
  "delivery outcome is stated explicitly (warning+link, or sent)",
  noKey || sentOk,
  noKey ? "warned + link shown" : sentOk ? "sent" : "NEITHER — no outcome rendered"
);
await page.screenshot({ path: shot("prov-created.png"), fullPage: true });

await page.reload();
await page.waitForTimeout(1800);
const rowText = await rowIn(tenantsTable(), BIZ)
  .then((row) => row.innerText())
  .catch(() => "");
check("the row names the admin", rowText.includes(ADMIN_EMAIL), rowText.slice(0, 120));
check("its status is 'invited' before they sign in", /invited/i.test(rowText));
check("a Resend action is offered while invited", /Resend/i.test(rowText));

const linkFromUi = panelText.match(/http:\/\/127\.0\.0\.1:54321\/auth\/v1\/verify\?[^\s"<]+/);
const inviteLink = linkFromUi?.[0] ?? null;

check(
  "an invite link is available to follow",
  Boolean(inviteLink),
  inviteLink
    ? "from the warning panel"
    : panelText
    ? "panel shown but no link — is RESEND_API_KEY set? this driver needs it UNSET"
    : "no success panel at all, so nothing to read a link from"
);

if (inviteLink) {
  check(
    "the invite redirects to /accept-invite (allow-list is correct)",
    inviteLink.includes("accept-invite"),
    inviteLink.slice(-60)
  );

  const ctx = await browser.newContext();
  const invitee = await ctx.newPage();
  await invitee.goto(inviteLink);
  await settles(invitee, (biz) => document.body.innerText.includes(biz), BIZ);

  const acceptBody = await invitee.innerText("body");
  check(
    "the invitee sees onboarding copy, not password-RESET copy",
    /Welcome to SwimChapter/i.test(acceptBody) && !/Set New Password/i.test(acceptBody)
  );
  check("the page names the business being handed over", acceptBody.includes(BIZ), acceptBody.slice(0, 90));
  await invitee.screenshot({ path: shot("prov-accept-invite.png"), fullPage: true });

  await inputUnder(invitee, "Choose a Password", "password").fill(NEW_PASSWORD);
  await inputUnder(invitee, "Confirm Password", "password").fill(NEW_PASSWORD);
  await invitee.getByRole("button", { name: /Set Password & Continue/i }).click();
  await settles(invitee, () => /You're all set/i.test(document.body.innerText));
  check("the password is accepted", /You&apos;re all set|You're all set/i.test(await invitee.innerText("body")));

  await invitee.goto(`${ADMIN}/login`);
  await invitee.waitForTimeout(800);
  await invitee.fill('input[type="email"]', ADMIN_EMAIL);
  await invitee.fill('input[type="password"]', NEW_PASSWORD);
  await invitee.click('button[type="submit"]');
  await settles(invitee, () =>
    !location.pathname.includes("/login") || !!document.querySelector('[role="alert"]'));
  await settles(invitee, () =>
    !!document.querySelector('aside, [role="alert"]') && !document.body.innerText.includes("Loading…"));
  await settles(invitee, (biz) => document.body.innerText.includes(biz), BIZ);

  const landed = invitee.url();
  const afterLogin = await invitee.innerText("body");
  check(
    "the new admin can SIGN IN to the admin panel",
    afterLogin.includes(BIZ) && new URL(landed).pathname !== "/login",
    landed
  );
  check(
    "they land inside their own business, not the platform view",
    new URL(landed).pathname === "/dashboard",
    landed
  );
  await invitee.screenshot({ path: shot("prov-new-admin-signed-in.png"), fullPage: true });

  await page.reload();
  await page.waitForTimeout(1800);
  const rowNow = await rowIn(tenantsTable(), BIZ)
    .then((row) => row.innerText())
    .catch(() => "");
  check("the platform row now reads 'active'", /active/i.test(rowNow) && !/invited/i.test(rowNow), rowNow.slice(0, 120));

  await ctx.close();
} else {
  console.log(
    "\n  ⚠ SKIPPED the 7 checks after this one — no invite link, so the " +
      "accept-invite → set-password → SIGN-IN path was never exercised. " +
      `That path is why this driver exists. A full pass is ${results.length + 7}; ` +
      `this run only ever reached ${results.length} — read it as unverified, not as a partial pass.`
  );
}

const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
await browser.close();
process.exit(failed ? 1 : 0);
