// clock: pinnable
import { acceptPolicy, launch, tap, onTop, EXPO, untilText, settles, waitForAny, openParent, sheetText } from "./lib.mjs";
import { execSync } from "node:child_process";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
};

const EMAIL = "phase4-parent@test.local";
const { browser, page } = await launch({ mobile: true, headless: true });

try {
  await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
  await waitForAny(page.getByText("Register", { exact: true }), { timeout: 45000 });
  await tap(page.getByText("Register", { exact: true }), "register link");
  await acceptPolicy(page);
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

  await page.reload({ waitUntil: "domcontentloaded" });
  let body = await openParent(page, "Payments");
  check("Payments shows the credit, at the one school that holds it",
    body.includes("S$15.00 comes off your next invoice from Harbour Swim Club") && body.split("comes off your next invoice").length === 2, body.slice(0, 300));
  check(
    "both businesses' invoices are listed for the same month",
    body.includes("Coach Marcus Swim School") && body.includes("Harbour Swim Club"),
    ""
  );
  check("both amounts present", body.includes("50.00") && body.includes("80.00"));
  await tap(page.locator('[data-testid^="bill-"]').filter({ hasText: "Harbour Swim Club" }).getByRole("button", { name: "Pay", exact: true }), "Pay (Harbour)");
  body = await sheetText(page, /PayNow to|has not set up PayNow/);
  check("Pay opens the right business's invoice", /Pay S\$80\.00/.test(body), body.slice(0, 200));
  check(
    "PayNow names the BILLING business, not the coach",
    body.includes("PayNow to Harbour Swim Club. The amount and reference are already filled in.") && !body.includes("Coach Marcus"),
    body.slice(0, 300)
  );
} catch (e) {
  check("driver completed without throwing", false, String(e));
} finally {
  await browser.close();
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
}
