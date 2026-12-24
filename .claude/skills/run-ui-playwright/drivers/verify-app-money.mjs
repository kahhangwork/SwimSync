// clock: pinnable

import os from "node:os";
import { execSync } from "node:child_process";
import { launch, loginExpo, pressByText, EXPO, expectDialog, pollUntil, waitForAny, onTop, tap, openParent, parentLoaded, inSheet, sheetText, closeSheet } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => `${SHOT}/app-money-${n}.png`;
const TENANT = "ac300000-0000-0000-7000-000000000001";
const INVOICE = "ac300000-0000-0000-0000-0000000000c1";
const PARENT = "app-money-parent@swimsync.test";
const AUTH_HEADERS = ["authorization", "apikey", "x-client-info"];

const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};
const psql = (sql) =>
  execSync(`docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -v ON_ERROR_STOP=1 -tA -c "${sql}"`)
    .toString()
    .trim();
const waitOk = (p) => p.then(() => true).catch(() => false);
const recordPublicPackage = (page, into) =>
  page.on("request", (r) => {
    if (r.url().includes("/functions/v1/public-package")) into.push(Object.keys(r.headers()).map((h) => h.toLowerCase()));
  });

const pre = psql(
  `SELECT (SELECT count(*) FROM invoices WHERE id = '${INVOICE}' AND status = 'outstanding' AND paid_claimed_at IS NULL)
     || '|' || (SELECT count(*) FROM parent_packages WHERE tenant_id = '${TENANT}')
     || '|' || (SELECT count(*) FROM parent_tenants WHERE tenant_id = '${TENANT}' AND referral_code = 'REF-APPM1')`
);
if (pre !== "1|0|1") {
  console.error(`✗ fixture not in its starting state (invoice|packages|referral = ${pre}, want 1|0|1) — load fixtures-app-money.sql`);
  process.exit(1);
}

const browsers = [];
try {
  {
    const { browser, page } = await launch();
    browsers.push(browser);
    const dialogs = [];
    page.on("dialog", (d) => dialogs.push(d.message()));
    await loginExpo(page, PARENT);
    const claimed = () => psql(`SELECT paid_claimed_at IS NOT NULL FROM invoices WHERE id = '${INVOICE}'`) === "t";
    const said = page.getByText(/You said this is paid\. The school will confirm it\./);
    await openParent(page, "Payments");
    await tap(page.getByRole("button", { name: "Pay", exact: true }), "Pay");
    await sheetText(page, /PayNow to|has not set up PayNow/);
    await tap(inSheet(page, "I've paid"), "I've paid");
    const asked = await sheetText(page, /^Have you sent S\$\d+\.\d\d\?$/);
    check("A: it asks once, in the app, before anything is saved", /Yes, I've paid/.test(asked) && !claimed() && dialogs.length === 0, JSON.stringify(dialogs));
    await tap(inSheet(page, "Yes, I've paid"), "Yes, I've paid");
    await waitForAny(said, { timeout: 15000 }).catch(() => {});
    check("A: the waiting line replaces the Pay button",
      (await onTop(said).count()) > 0 && (await onTop(page.getByRole("button", { name: "Pay", exact: true })).count()) === 0);
    check("A: invoices.paid_claimed_at is set", claimed());
    check(
      "A: status stays outstanding (a claim, not a payment)",
      psql(`SELECT status FROM invoices WHERE id = '${INVOICE}'`) === "outstanding"
    );
    await page.goto(`${EXPO}/billing`, { waitUntil: "domcontentloaded" });
    await waitForAny(said, { timeout: 30000 }).catch(() => {});
    check("A: …and survives a reload", (await onTop(said).count()) > 0);
    await page.screenshot({ path: shot("A-claimed") });
    await browser.close();
  }

  {
    const { browser, page } = await launch();
    browsers.push(browser);
    await page.addInitScript(() => {
      window.copyTest = { copied: [], refuse: false };
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text) => {
            if (window.copyTest.refuse) throw new Error("copy refused by the driver");
            window.copyTest.copied.push(text);
          },
        },
      });
    });
    await loginExpo(page, PARENT);
    await openParent(page, "Payments");
    await tap(page.getByRole("button", { name: /^Invite a friend/ }), "Invite a friend");
    const invite = await sheetText(page, "Your code");
    check("B: the invite sheet shows the code", /REF-APPM1/.test(invite), invite.replace(/\n/g, " | "));
    await tap(inSheet(page, "Copy the code"), "Copy the code");
    const copied = page.getByText("Code copied.", { exact: true });
    const saidCopied = await waitOk(waitForAny(copied, { timeout: 8000 }));
    const onClipboard = await page.evaluate(() => window.copyTest.copied.join());
    check("B: Copy puts the code itself on the clipboard, and says so", saidCopied && onClipboard === "REF-APPM1", `said ${saidCopied} · copied ${onClipboard || "nothing"}`);
    await page.evaluate(() => { window.copyTest.refuse = true; });
    await tap(inSheet(page, "Copy the code"), "Copy the code, refused");
    const longPress = page.getByText("Long-press the code to copy it.", { exact: true });
    check("B: a copy the browser refuses says to long-press instead, and never says it was copied",
      (await waitOk(waitForAny(longPress, { timeout: 8000 }))) && (await onTop(copied).count()) === 0);
    await page.screenshot({ path: shot("B-referral") });
    await closeSheet(page);

    await tap(page.getByRole("button", { name: /^4 lessons, S\$120\.00/ }), "the 4-lesson package");
    await sheetText(page, "Price");
    await tap(inSheet(page, "Pay S$120.00"), "Pay S$120.00");
    await waitForAny(inSheet(page, "I've paid")).catch(() => {});
    const pay = await sheetText(page, /PKG-\d{4}-\d{4,}/).catch(() => "");
    check("C: ordering lands on the payment sheet, with its reference", /Pay S\$\d+\.\d\d/.test(pay) && /I've paid/.test(pay), pay.replace(/\n/g, " | "));
    const pending = psql(`SELECT count(*) FROM parent_packages WHERE tenant_id = '${TENANT}' AND status = 'pending'`);
    check("C: exactly one PENDING package request was created", pending === "1", pending);
    const token = psql(
      `SELECT coalesce(public_token, '') FROM parent_packages WHERE tenant_id = '${TENANT}' AND status = 'pending' ORDER BY requested_at DESC LIMIT 1`
    );
    check("C: the request carries a public token", /^[0-9a-f]{32}$/.test(token), token);

    const inHeaders = [];
    recordPublicPackage(page, inHeaders);
    await page.goto(`${EXPO}/package/${token}`, { waitUntil: "domcontentloaded" });
    await waitForAny(page.getByText(/Reference: PKG-/), { timeout: 30000 }).catch(() => {});
    const inText = await page.evaluate(() => document.body.innerText);
    check("C (logged in): price (written S$, UI restyle 4.6) + PKG reference render", /S\$\d+\.\d\d/.test(inText) && /Reference: PKG-/.test(inText));
    check("C (logged in): a data:image QR renders", (await onTop(page.locator('img[src^="data:image"]')).count()) > 0);
    check("C (logged in): I've paid is offered", /I've paid/.test(inText));
    await page.screenshot({ path: shot("C-in") });

    {
      const out = await launch();
      browsers.push(out.browser);
      const outHeaders = [];
      recordPublicPackage(out.page, outHeaders);
      await out.page.goto(`${EXPO}/package/${token}`, { waitUntil: "domcontentloaded" });
      await waitForAny(out.page.getByText(/Reference: PKG-/), { timeout: 30000 }).catch(() => {});
      const t = await out.page.evaluate(() => document.body.innerText);
      check("C (logged out): the offer renders, not 'Package not found'", /Reference: PKG-/.test(t) && !/Package not found/.test(t));
      check("C (logged out): a data:image QR renders", (await onTop(out.page.locator('img[src^="data:image"]')).count()) > 0);
      const extra = outHeaders.flat().filter((h) => AUTH_HEADERS.includes(h));
      check("C (logged out): public-package requests carry no auth header", outHeaders.length > 0 && extra.length === 0, `${outHeaders.length} req, extra: ${extra.join(",") || "none"}`);
      await out.page.screenshot({ path: shot("C-out") });

      const outDialogs = [];
      out.page.on("dialog", (d) => outDialogs.push(d.message()));
      const claimPosts = [];
      out.page.on("request", (r) => {
        if (r.method() === "POST" && r.url().includes("/functions/v1/public-package")) {
          claimPosts.push({ headers: Object.keys(r.headers()).map((h) => h.toLowerCase()), body: r.postData() ?? "" });
        }
      });
      const claimedLine = out.page.getByText(/You've told us this is paid/);
      expectDialog(out.page, "accept");
      check("C2: I've paid is pressed", await pressByText(out.page, "I've paid", 0, { optional: true }));
      check("C2: the claimed line replaces the button", await waitOk(waitForAny(claimedLine, { timeout: 15000 })));
      check("C2: exactly one confirm dialog", outDialogs.length === 1, JSON.stringify(outDialogs));
      check(
        "C2: exactly one claim POST, action=claim",
        claimPosts.length === 1 && /"action"\s*:\s*"claim"/.test(claimPosts[0].body),
        JSON.stringify(claimPosts.map((p) => p.body))
      );
      {
        const extra = claimPosts.flatMap((p) => p.headers).filter((h) => AUTH_HEADERS.includes(h));
        check("C2: the claim POST carries no auth header (§7.264)", claimPosts.length > 0 && extra.length === 0, extra.join(",") || "none");
      }
      check(
        "C2: paid_claimed_at is set, status stays pending (a claim, not a payment)",
        psql(`SELECT (paid_claimed_at IS NOT NULL) || '|' || status FROM parent_packages WHERE public_token = '${token}'`) === "true|pending"
      );
      await out.page.screenshot({ path: shot("C2-claimed") });
      await out.page.reload({ waitUntil: "domcontentloaded" });
      check("C2: …and survives a reload", await waitOk(waitForAny(claimedLine, { timeout: 30000 })));
      check("C2: no I've paid button after the reload", (await onTop(out.page.getByText("I've paid", { exact: true })).count()) === 0);
      check("C3 (logged out): the different-package link is offered",
        await out.page.getByRole("link", { name: "Sign in to choose another in Payments" }).click({ timeout: 10000 }).then(() => true, () => false));
      await out.page.waitForURL(/\/login/, { timeout: 20000 }).catch(() => {});
      check("C3 (logged out): …and it opens Sign In", /\/login/.test(out.page.url()), out.page.url());
      await out.browser.close();
    }
    {
      const extra = inHeaders.flat().filter((h) => AUTH_HEADERS.includes(h));
      check("C (logged in): public-package requests carry no auth header", inHeaders.length > 0 && extra.length === 0, `${inHeaders.length} req, extra: ${extra.join(",") || "none"}`);
    }

    await page.goto(`${EXPO}/package/${token}`, { waitUntil: "domcontentloaded" });
    await waitForAny(page.getByText(/Reference: PKG-/), { timeout: 30000 }).catch(() => {});
    check("C3 (logged in): the different-package link is offered",
      await page.getByRole("link", { name: "Sign in to choose another in Payments" }).click({ timeout: 10000 }).then(() => true, () => false));
    await page.waitForURL(/\/billing/, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2500);
    check("C3 (logged in): …it opens Payments", /\/billing/.test(page.url()), page.url());
    await waitForAny(page.getByText("Buy a package", { exact: true }), { timeout: 20000 }).catch(() => {});
    check("C3 (logged in): …with the packages on sale",
      (await onTop(page.getByRole("button", { name: /^4 lessons, S\$120\.00/ })).count()) === 1);

    await page.goto(`${EXPO}/billing`, { waitUntil: "domcontentloaded" });
    await parentLoaded(page);
    const state = () => psql(`SELECT status FROM parent_packages WHERE public_token = '${token}'`);
    const dDialogs = [];
    page.on("dialog", (d) => dDialogs.push(d.message()));
    const drop = page.getByRole("button", { name: "Cancel this package", exact: true });
    check("D: the order waiting for the school offers Cancel", (await onTop(drop).count()) === 1);
    await tap(drop, "Cancel this package");
    const ask = await sheetText(page, "Cancel this package?");
    check("D: Cancel asks first, in the app, and warns that it was said to be paid",
      state() === "pending" && dDialogs.length === 0 && /only if you have not sent the money/.test(ask), ask.replace(/\n/g, " | "));
    await tap(inSheet(page, "Yes, cancel it"), "Yes, cancel it");
    await pollUntil(() => state() === "cancelled");
    check(
      "D: Cancel sets the request to cancelled",
      state() === "cancelled"
    );
    await page.screenshot({ path: shot("D-cancelled") });
    await browser.close();
  }
} catch (e) {
  check("driver completed without throwing", false, String(e));
} finally {
  for (const b of browsers) await b.close().catch(() => {});
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
}
