// clock: pinnable
import { acceptPolicy, launch, loginAdmin, tap, onTop, ADMIN, EXPO, settles, untilText, pollUntil, sql, visibleText, waitForAny, waitForNone, openParent } from "./lib.mjs";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
};

const EMAIL = `join-${Date.now()}@test.local`; // clock-real: a unique suffix, not a date
let joinCode = null;
const childRows = () => sql(
  `SELECT count(*) FROM students s
     JOIN parent_students ps ON ps.student_id = s.id
     JOIN parents p ON p.id = ps.parent_id
     JOIN auth.users u ON u.id = p.profile_id
     JOIN tenants t ON t.id = s.tenant_id
    WHERE s.full_name = 'Join Test Kid' AND u.email = '${EMAIL}' AND t.join_code = '${joinCode}'`
);

{
  const { browser, page } = await launch({ headless: true });
  try {
    await loginAdmin(page, "coach@swimsync.test", "password123");
    await page.goto(`${ADMIN}/parents`, { waitUntil: "networkidle" });
    await untilText(page, "Join code");
    await settles(page, () => /SWIM-[A-Z0-9]{4,}/.test(document.body.innerText));
    const body = await page.evaluate(() => document.body.innerText);

    const m = body.match(/SWIM-[A-Z0-9]{4,}/);
    joinCode = m ? m[0] : null;
    check("Families shows the parent join code", !!joinCode, joinCode ?? "not found");
    check("Families has Copy and no way to replace the code",
      (await page.getByRole("button", { name: /^Copy/ }).count()) === 1 && !body.includes("Generate a new code"));
    await page.goto(`${ADMIN}/business`, { waitUntil: "networkidle" });
    await untilText(page, "Generate a new code");
    const settings = await page.evaluate(() => document.querySelector("main").innerText);
    check(
      "Business profile shows the business name and the same code",
      (await page.getByLabel("Business name").inputValue()) === "Coach Marcus Swim School" && settings.includes(joinCode)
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
    await waitForAny(page.getByText("Register", { exact: true }), { timeout: 45000 });
    await tap(page.getByText("Register", { exact: true }), "register link");
    await acceptPolicy(page);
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

    await openParent(page, "Account");
    await tap(page.getByRole("button", { name: "Add a child", exact: true }), "add a child");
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
    const picker = onTop(page.getByText("Coach or school *", { exact: true })).locator("xpath=..");
    const named = await waitForAny(picker.getByText("Coach Marcus Swim School", { exact: true })).then(() => true, () => false);
    check(
      "after joining, add-child names the business under Coach or school",
      named,
      (await picker.allInnerTexts()).join(" | ").replace(/\n+/g, " / ")
    );
    const ungated = await waitForNone(page.getByText("Join your coach first"), { scope: picker, detached: true }).then(() => true, () => false);
    check("the gate is gone", ungated);

    await onTop(page.getByPlaceholder("Emma Tan")).fill("Join Test Kid");
    await onTop(page.getByPlaceholder("YYYY-MM-DD")).fill("2018-04-01");
    await tap(page.getByRole("button", { name: "Male", exact: true }), "gender");
    await tap(page.getByText("Save Child Profile"), "save");
    await untilText(page, "Is this right?", { visible: true });
    check("saving asks the parent to check the details, and saves nothing yet", childRows() === "0", `${childRows()} row(s)`);
    await tap(page.getByRole("button", { name: "Yes, add this child", exact: true }), "confirm the details");
    await pollUntil(() => childRows() === "1");
    check("the child is saved in the business they joined", childRows() === "1", `${childRows()} row(s)`);
    await untilText(page, "Join Test Kid's profile has been created", { visible: true });
    body = await visibleText(page);
    check("the parent is told the profile was created", body.includes("Join Test Kid's profile has been created"), body.slice(0, 160));
  } catch (e) {
    check("parent step completed", false, String(e));
  } finally {
    await browser.close();
  }
}

const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(passed === results.length ? 0 : 1);
