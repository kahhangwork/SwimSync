// clock: pinnable
import { launch, loginAdmin, loginExpo, tap, onTop, ADMIN, EXPO, settles, untilText } from "./lib.mjs";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
};

const EMAIL = `join-${Date.now()}@test.local`; // clock-real: a unique suffix, not a date
let joinCode = null;

{
  const { browser, page } = await launch({ headless: true });
  try {
    await loginAdmin(page, "coach@swimsync.test", "password123");
    await page.goto(`${ADMIN}/dashboard`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    const body = await page.evaluate(() => document.body.innerText);

    const m = body.match(/SWIM-[A-Z0-9]{4,}/);
    joinCode = m ? m[0] : null;
    check("admin dashboard shows the parent join code", !!joinCode, joinCode ?? "not found");
    check(
      "dashboard is titled with the business name",
      body.includes("Coach Marcus Swim School")
    );
  } catch (e) {
    check("admin step completed", false, String(e));
  } finally {
    await browser.close();
  }
}

{
  const { browser, page } = await launch({ mobile: true, headless: true });
  try {
    await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(9000);
    await tap(page.getByText("Register", { exact: true }), "register link");
    await untilText(page, "Create Account", { visible: true });
    await onTop(page.getByPlaceholder("Sarah Tan")).fill("Join Test Parent");
    await onTop(page.getByPlaceholder("you@email.com")).fill(EMAIL);
    await onTop(page.getByPlaceholder("9123 4567")).fill("+65 91234567");
    const passwordUnder = (label) => onTop(page.getByText(label, { exact: true })).locator("xpath=..").locator('input[type="password"]');
    await passwordUnder("Password").fill("password123");
    await passwordUnder("Confirm Password").fill("password123");
    await tap(page.getByRole("button", { name: "Create Account", exact: true }), "create account");
    await settles(page, () => !location.pathname.includes("/register"));
    check("parent registered", !page.url().includes("/register"), page.url());

    await tap(page.getByText("Add Child", { exact: true }), "add child");
    await untilText(page, ["Join your coach first", "Save Child Profile"], { visible: true });
    await untilText(page, "Join your coach first", { visible: true });
    let body = await page.evaluate(() => document.body.innerText);
    check(
      "add-child is gated before joining a business",
      body.includes("Join your coach first"),
      ""
    );

    await tap(page.getByRole("button", { name: "Enter a join code", exact: true }), "enter a join code");
    await settles(page, () => !!document.querySelector('input[placeholder*="SWIM-1234"]')?.checkVisibility());
    await onTop(page.getByPlaceholder("SWIM-1234")).fill(joinCode.toLowerCase());
    await tap(page.getByRole("button", { name: "Join", exact: true }), "join button");

    await settles(page, () => !!document.querySelector('input[placeholder*="Emma Tan"]')?.checkVisibility());
    await untilText(page, "Coach Marcus Swim School", { visible: true });
    await settles(page, () => !document.body.innerText.includes("Join your coach first"));
    body = await page.evaluate(() => document.body.innerText);
    check(
      "after joining, add-child shows the business",
      body.includes("Coach Marcus Swim School"),
      ""
    );
    check(
      "the gate is gone",
      !body.includes("Join your coach first")
    );

    await onTop(page.getByPlaceholder("Emma Tan")).fill("Join Test Kid");
    await onTop(page.getByPlaceholder("YYYY-MM-DD")).fill("2018-04-01");
    await tap(page.getByRole("button", { name: "Male", exact: true }), "gender");
    await tap(page.getByText("Save Child Profile"), "save");
    await settles(page, () => {
      const input = document.querySelector('input[placeholder*="Emma Tan"]');
      const text = document.body.innerText.toLowerCase();
      return text.includes("failed to create") || text.includes("yes, add this child") || !input || !input.checkVisibility();
    });
    body = await page.evaluate(() => document.body.innerText);
    check(
      "child saved (no error toast)",
      !body.toLowerCase().includes("failed to create"),
      ""
    );
  } catch (e) {
    check("parent step completed", false, String(e));
  } finally {
    await browser.close();
  }
}

const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(passed === results.length ? 0 : 1);
