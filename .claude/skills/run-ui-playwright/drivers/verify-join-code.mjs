// clock: pinnable
// Drives the phase-3 join-code flow end to end, across both apps.
//
//   admin  → the tenant admin can see their join code
//   parent → registers, is BLOCKED from adding a child, redeems the code,
//            then adds a child that lands in the right tenant
//
// This is the flow that replaces "parent self-registers and the admin finds
// them", so the blocked state matters as much as the happy path: a parent who
// can fill in the form and fail on save is worse than one who is told up front.
//
// Prereqs: supabase start · db reset · admin on :3000 · expo web on :8081.
import { launch, loginAdmin, loginExpo, tap, onTop, ADMIN, EXPO, settles, untilText } from "./lib.mjs";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
};

const EMAIL = `join-${Date.now()}@test.local`; // clock-real: a unique suffix, not a date
let joinCode = null;

// ── 1. Admin: read the join code off the dashboard ─────────────────────────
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

// ── 2. Parent: register, hit the gate, join, then add a child ──────────────
{
  const { browser, page } = await launch({ mobile: true, headless: true });
  try {
    // Register a fresh parent through the real UI.
    // A direct goto to /register (or /(auth)/register) BOUNCES to /login — the
    // route guard runs before the store rehydrates. Navigate in-app via the
    // "Register" link instead, which is what a real user does anyway.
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
    // Outcome, not a timer (§7.228): the app has left the register screen.
    await settles(page, () => !location.pathname.includes("/register"));
    check("parent registered", !page.url().includes("/register"), page.url());

    // IN-APP navigation only. A direct goto to a protected route bounces to
    // /login before the store rehydrates (same reason the register route did).
    await tap(page.getByText("Add Child", { exact: true }), "add child");
    await untilText(page, ["Join your coach first", "Save Child Profile"], { visible: true });
    await untilText(page, "Join your coach first", { visible: true });
    let body = await page.evaluate(() => document.body.innerText);
    check(
      "add-child is gated before joining a business",
      body.includes("Join your coach first"),
      ""
    );

    // Redeem the code — reached from the gate's own button.
    await tap(page.getByRole("button", { name: "Enter a join code", exact: true }), "enter a join code");
    await settles(page, () => !!document.querySelector('input[placeholder*="SWIM-1234"]')?.checkVisibility());
    await onTop(page.getByPlaceholder("SWIM-1234")).fill(joinCode.toLowerCase()); // case tolerance
    await tap(page.getByRole("button", { name: "Join", exact: true }), "join button");

    // router.back() from the join screen lands on add-child, which reloads its
    // joined tenants on focus — that refresh is the thing being verified here.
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
    // Gender is required and never pre-selected (2026-10-15) — choose one or Save is refused.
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
