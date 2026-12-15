// clock: pinnable
// Phase 4: does a parent dealing with TWO businesses see whose bill is whose,
// and get the right payee?
//
// This is the case the old UNIQUE (parent_id, billing_month) forbade outright,
// and the one the user expects to be common. The failure it guards against is
// specific and expensive: paying the wrong business because the PayNow QR came
// from the coach who taught the lesson rather than the business that billed it.
//
// Prereqs: supabase start · db reset · expo web on :8081.
import { launch, tap, onTop, EXPO, untilText, settles } from "./lib.mjs";
import { execSync } from "node:child_process";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
};

const EMAIL = "phase4-parent@test.local";
const { browser, page } = await launch({ mobile: true, headless: true });

try {
  // Register the parent through the real UI, then attach the fixture to them.
  await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(9000);
  await tap(page.getByText("Register", { exact: true }), "register link");
  await untilText(page, "Create Account", { visible: true });
  await onTop(page.getByPlaceholder("Sarah Tan")).fill("Phase4 Parent");
  await onTop(page.getByPlaceholder("you@email.com")).fill(EMAIL);
  await onTop(page.getByPlaceholder("9123 4567")).fill("+65 91234567");
  const passwordUnder = (label) => onTop(page.getByText(label, { exact: true })).locator("xpath=..").locator('input[type="password"]');
  await passwordUnder("Password").fill("password123");
  await passwordUnder("Confirm Password").fill("password123");
  await tap(page.getByRole("button", { name: "Create Account", exact: true }), "create account");
  await settles(page, () => !location.pathname.includes("/register"));
  check("parent registered", !page.url().includes("/register"), page.url());

  execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -f - < "${new URL("./fixtures-phase4-billing.sql", import.meta.url).pathname}"`,
    { stdio: "pipe", shell: "/bin/bash" }
  );

  // ── Home: credit is the TOTAL the family holds across businesses ─────────
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(7000);
  let body = await page.evaluate(() => document.body.innerText);
  check("home shows the summed credit balance", body.includes("15.00"), "");

  // ── Billing: each invoice says WHICH business it is from ─────────────────
  await tap(page.getByText("Billing", { exact: true }), "billing tab");
  await settles(page, () => {
    const text = document.body.innerText;
    return location.pathname.includes("/billing") && text.includes("Coach Marcus Swim School") && text.includes("Harbour Swim Club");
  });
  body = await page.evaluate(() => document.body.innerText);

  check(
    "both businesses' invoices are listed for the same month",
    body.includes("Coach Marcus Swim School") && body.includes("Harbour Swim Club"),
    ""
  );
  check("both amounts present", body.includes("50.00") && body.includes("80.00"));

  // ── PayNow: the payee is the BUSINESS that billed, not the coach ─────────
  // Open the Harbour invoice specifically; if the QR were resolved from the
  // coach, this would show the seed business's payee instead.
  await tap(page.getByText("Harbour Swim Club", { exact: true }), "harbour invoice");
  await untilText(page, "Pay via PayNow QR", { visible: true });
  body = await page.evaluate(() => document.body.innerText);
  const onInvoice = body.includes("Harbour Swim Club");
  check("invoice detail opens for the right business", onInvoice, "");

  // ⚠ TARGET THE DETAIL SCREEN'S LABEL EXACTLY — `/PayNow/i` IS NO LONGER SAFE.
  // Since the invoice LIST gained its own "Pay via PayNow" button, a loose
  // match hits both screens: the list stays mounted underneath the detail
  // The detail screen's label is "Pay via PayNow QR" and the list's is
  // "Pay via PayNow" — searching for the longer string can only match the
  // detail, because Playwright's text match is containment.
  const payNow = page.getByRole("button", { name: "Pay via PayNow QR", exact: true });
  if (await payNow.count()) {
    await tap(payNow, "paynow");
    await settles(page, () => location.pathname.includes("/paynow"));
    await untilText(page, ["'s PayNow", "hasn't set up PayNow yet"], { visible: true });
    body = await page.evaluate(() => document.body.innerText);
    check(
      "PayNow names the BILLING business, not the coach",
      body.includes("Harbour Swim Club") && !body.includes("Coach Marcus"),
      ""
    );
  } else {
    check("PayNow button present on the invoice", false, "not found");
  }
} catch (e) {
  check("driver completed without throwing", false, String(e));
} finally {
  await browser.close();
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
}
