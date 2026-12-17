// clock: pinnable
import { launch, loginAdmin, ADMIN, settles } from "./lib.mjs";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
};

const { createClient } = await import(
  new URL(
    "../../../../SwimSyncAdmin/node_modules/@supabase/supabase-js/dist/index.mjs",
    import.meta.url
  ).href
);
const svc = createClient(
  "http://127.0.0.1:54321",
  process.env.SERVICE_ROLE_KEY
);

const RESCUE_NAME = `Rescue Swim Academy ${String(Date.now()).slice(-5)}`; // clock-real: a unique suffix, not a date

const { data: t2 } = await svc
  .from("tenants")
  .insert({
    slug: `rescue-${Date.now()}`, // clock-real: a unique suffix, not a date
    display_name: RESCUE_NAME,
    join_code: `SWIM-RS${String(Date.now()).slice(-2)}`, // clock-real: a unique suffix, not a date
  })
  .select("id")
  .single();

const { data: seedTenant } = await svc
  .from("tenants")
  .select("id")
  .eq("slug", "marcus-swim")
  .single();

const { data: kid } = await svc
  .from("students")
  .insert({
    full_name: "Wrongcode Kid",
    assignment_status: "unassigned",
    tenant_id: seedTenant.id,
  })
  .select("id")
  .single();

const { browser, page } = await launch({ headless: true });

try {
  await loginAdmin(page, "coach@swimsync.test", "password123");
  await page.goto(`${ADMIN}/dashboard`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  let body = await page.evaluate(() => document.body.innerText);
  check("tenant admin does NOT see the Platform nav item", !body.includes("Platform"));

  await page.goto(`${ADMIN}/platform`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  body = await page.evaluate(() => document.body.innerText);
  check(
    "tenant admin reaching /platform directly is refused",
    body.includes("for the SwimSync platform admin")
  );

  await page.goto(`${ADMIN}/login`, { waitUntil: "networkidle" });
  await page.evaluate(() => window.localStorage.clear());
  await loginAdmin(page, "superadmin@swimsync.test", "password123");
  await page.goto(`${ADMIN}/platform`, { waitUntil: "networkidle" });
  await settles(page, (names) => names.every((n) => document.body.innerText.includes(n)), ["Coach Marcus Swim School", RESCUE_NAME]);
  body = await page.evaluate(() => document.body.innerText);

  check("platform admin sees both businesses",
    body.includes("Coach Marcus Swim School") && body.includes(RESCUE_NAME));

  const moveCard = page.locator("[data-platform-card]", {
    has: page.getByRole("heading", { name: /^Move a student to another business$/ }),
  });
  await moveCard.getByPlaceholder(/Search a child/).fill("Wrongcode");
  await moveCard.getByRole("button", { name: "Search", exact: true }).click();
  await page.waitForTimeout(1500);
  body = await page.evaluate(() => document.body.innerText);
  check("student search finds the child", body.includes("Wrongcode Kid"));

  await moveCard.locator("tr", { hasText: "Wrongcode Kid" }).locator("select").selectOption({ label: RESCUE_NAME });
  await page.getByRole("button", { name: "Move child", exact: true }).click();
  await moveCard.getByText(/^Moved\./).waitFor({ timeout: 10000 }).catch(() => {});
  body = await page.evaluate(() => document.body.innerText);
  check("move reports success", body.includes("Moved."), "");

  const { data: after } = await svc
    .from("students")
    .select("tenant_id")
    .eq("id", kid.id)
    .single();
  check(
    "child actually moved to the new business in the database",
    after.tenant_id === t2.id,
    `tenant_id=${after.tenant_id}`
  );
} catch (e) {
  check("driver completed without throwing", false, String(e));
} finally {
  await browser.close();
  await svc.from("audit_log").delete().eq("tenant_id", t2.id);
  await svc.from("students").delete().eq("id", kid.id);
  const { error: cErr } = await svc.from("tenants").delete().eq("id", t2.id);
  if (cErr) console.log("CLEANUP WARNING:", cErr.message);

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
}
