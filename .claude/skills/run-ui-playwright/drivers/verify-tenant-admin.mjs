// clock: pinnable
import { launch, loginAdmin, ADMIN } from "./lib.mjs";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
};

const { browser, page } = await launch({ headless: true });

try {
  await loginAdmin(page, "coach@swimsync.test", "password123");
  check(
    "tenant_admin can log into the admin panel",
    !page.url().includes("/login"),
    page.url()
  );

  await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const body = await page.evaluate(() => document.body.innerText);

  check("invoices page renders", body.includes("Close the month"), page.url());

  await page.goto(`${ADMIN}/settings/invoices`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);

  const runDay = await page
    .getByLabel("Send from day", { exact: true })
    .inputValue()
    .catch(() => "");
  check(
    "run day loads from the tenant row",
    runDay !== "" && Number(runDay) >= 1 && Number(runDay) <= 28,
    `value=${runDay || "(empty)"}`
  );

  check(
    "no platform-admin notice for a tenant admin",
    !body.includes("Invoice generation runs for one business at a time")
  );

  const input = page.getByLabel("Send from day", { exact: true });
  await input.fill("12");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByTestId("save-bar").getByText("Saved", { exact: true }).waitFor();
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const persisted = await page
    .getByLabel("Send from day", { exact: true })
    .inputValue()
    .catch(() => "");
  check(
    "run day persists across reload (written to tenants)",
    persisted === "12",
    `after reload=${persisted}`
  );

  for (const [path, needle] of [
    ["/students", "Students"],
    ["/classes", "Classes"],
    ["/coaches", "Coaches"],
  ]) {
    await page.goto(`${ADMIN}${path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    const t = await page.evaluate(() => document.body.innerText);
    check(
      `${path} renders`,
      t.includes(needle) && !t.toLowerCase().includes("something went wrong"),
      ""
    );
  }

  await page.goto(`${ADMIN}/login`, { waitUntil: "networkidle" });
  await page.evaluate(() => window.localStorage.clear());
  await loginAdmin(page, "superadmin@swimsync.test", "password123");
  check(
    "platform_admin can log in",
    !page.url().includes("/login"),
    page.url()
  );

  await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const platformBody = await page.evaluate(() => document.body.innerText);
  check(
    "platform_admin is refused the tenant invoices page",
    platformBody.includes("This page shows a single business")
  );
} catch (e) {
  check("driver completed without throwing", false, String(e));
} finally {
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  await browser.close();
  process.exit(passed === results.length ? 0 : 1);
}
