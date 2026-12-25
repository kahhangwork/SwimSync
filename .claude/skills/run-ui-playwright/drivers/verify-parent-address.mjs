// clock: pinnable
import { acceptPolicy, launch, tap, onTop, EXPO, settles, waitForAny, openParent, pollUntil, sql } from "./lib.mjs";

let pass = 0, fail = 0;
const check = (ok, label, detail = "") => {
  if (ok) { pass++; console.log("  PASS", label); }
  else { fail++; console.log("  FAIL", label, detail ? `\n        ${detail}` : ""); }
};

const EMAIL = `addr-${Date.now()}@test.local`; // clock-real: a unique suffix, not a date
const { browser, page } = await launch({ mobile: true, headless: true });

try {
  console.log("\n[parent] register with an address");
  await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
  await waitForAny(page.getByText("Register"), { timeout: 45000 });
  await tap(page.getByText("Register"), "Register link");
  await acceptPolicy(page);
  await settles(page, () => !!document.querySelector('input[placeholder="Sarah Tan"]'));

  await page.getByPlaceholder("Sarah Tan").fill("Address Tester");
  await onTop(page.getByPlaceholder("you@email.com")).fill(EMAIL);
  await page.getByPlaceholder("9123 4567").fill("+65 9000 0000");
  await page.getByPlaceholder("Blk 123 Clementi Ave 3, #04-56").fill("Blk 9 Test Road");

  await page.getByPlaceholder("120123").fill("12345");
  const passwordUnder = (label) => onTop(page.getByText(label, { exact: true })).locator("xpath=..").locator('input[type="password"]');
  await passwordUnder("Password").fill("password123");
  await passwordUnder("Confirm Password").fill("password123");
  await tap(page.getByRole("button", { name: "Create Account", exact: true }), "Create Account (5-digit postal)");
  await page.waitForTimeout(1500);

  const bad = await page.evaluate(() => document.body.innerText);
  check(/Postal code should be 6 digits/.test(bad),
    "a 5-digit postal code is refused before the account is created",
    bad.match(/Postal[^\n]*/)?.[0]);

  await page.getByPlaceholder("120123").fill("018956");
  await tap(page.getByRole("button", { name: "Create Account", exact: true }), "Create Account");
  await settles(page, () => /Add your child|Your children|Join your school/i.test(document.body.innerText));

  const after = await page.evaluate(() => document.body.innerText);
  check(!/Postal code should be/.test(after), "a valid 6-digit code is accepted");
  check(/Add your child|Your children|Join your school/i.test(after),
    "registration completed and landed in the app",
    after.slice(0, 120));

  console.log("\n[parent] the saved details come back on the profile screen");
  await openParent(page, "Account");
  await tap(page.getByRole("button", { name: "Phone and address", exact: true }), "Phone and address");
  await settles(page, () => {
    const i = document.querySelectorAll('input[placeholder="120123"]');
    return i.length === 1 && i[0].value !== "";
  });

  const addrVal = await page.getByPlaceholder("Blk 123 Clementi Ave 3, #04-56").inputValue();
  const postalVal = await page.getByPlaceholder("120123").inputValue();
  check(addrVal === "Blk 9 Test Road",
    "the address saved at signup is loaded back", `address = "${addrVal}"`);
  check(postalVal === "018956",
    "the LEADING ZERO survived — the column is TEXT, not an integer",
    `postal = "${postalVal}"`);

  console.log("\n[parent] editing afterwards (the backfill path)");
  await page.getByPlaceholder("120123").fill("120123");
  await tap(page.getByText("Save", { exact: true }), "Save");
  await settles(page, () => {
    const e = document.querySelector('input[placeholder*="Blk 123 Clementi Ave 3, #04-56"]');
    return document.body.innerText.includes("Sign out") && (!e || e.getClientRects().length === 0);
  });

  const stillOnForm = await page
    .getByPlaceholder("Blk 123 Clementi Ave 3, #04-56")
    .isVisible()
    .catch(() => false);
  check(!stillOnForm, "a valid edit saves and closes the form");

  const stored = () => sql(`SELECT coalesce(pa.postal_code, 'none') || ' | ' || coalesce(pa.address, 'none')
    FROM parents pa JOIN profiles pr ON pr.id = pa.profile_id WHERE pr.email = '${EMAIL}'`);
  await pollUntil(() => stored().startsWith("120123"), 10000);
  check(stored() === "120123 | Blk 9 Test Road", "DB: the new postal code is stored and the address is kept", stored());

  console.log(`\n${pass}/${pass + fail} checks passed`);
  if (fail) process.exitCode = 1;
} catch (err) {
  console.error("DRIVER ERROR:", err.message);
  await page.screenshot({ path: "/tmp/address-error.png" });
  process.exitCode = 1;
} finally {
  await browser.close();
}

process.exit();
