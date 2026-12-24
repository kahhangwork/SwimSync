// clock: pinnable

import os from "node:os";
import path from "node:path";
import { mkdtempSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { launch, loginExpo, pressByText, visibleText, expectDialog, waitForAny, onTop, tap } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => `${SHOT}/app-coach-settings-${n}.png`;
const API_URL = "http://127.0.0.1:54321";
const MARCUS = "70000000-0000-0000-0000-000000000001";
const OBJECT = `${MARCUS}/paynow-qr`;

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

const serviceKey =
  process.env.SERVICE_ROLE_KEY ??
  execSync("supabase status -o env", { encoding: "utf8" }).match(/^SERVICE_ROLE_KEY="?([^"\n]+)"?$/m)[1];
const { createClient } = await import(
  new URL("../../../../SwimSyncAdmin/node_modules/@supabase/supabase-js/dist/index.mjs", import.meta.url).href
);
const svc = createClient(API_URL, serviceKey, { auth: { persistSession: false } });

async function restoreSeed() {
  psql(`UPDATE tenants SET paynow_qr_url = NULL WHERE id = '${MARCUS}'`);
  const { error } = await svc.storage.from("paynow-qr").remove([OBJECT]);
  if (error) throw error;
}

const PNG = path.join(mkdtempSync(path.join(os.tmpdir(), "app-coach-settings-")), "qr.png");
writeFileSync(
  PNG,
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64")
);

await restoreSeed();
const { browser, page } = await launch();
try {
  await loginExpo(page, "coach@swimsync.test");

  await pressByText(page, "Me");
  await waitForAny(page.getByText("PayNow", { exact: true }), { timeout: 20000 });
  await pressByText(page, "PayNow");
  await waitForAny(page.getByText("Fallback QR image — advanced"), { timeout: 20000 });
  await pressByText(page, "Fallback QR image — advanced");
  await waitForAny(page.getByText("Upload QR Code"), { timeout: 20000 });
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser", { timeout: 15000 }),
    page.locator('text="Upload QR Code" >> visible=true').click(),
  ]);
  await chooser.setFiles(PNG);
  check(
    "A: the upload Toast shows",
    await waitOk(waitForAny(page.getByText("Your PayNow QR code has been updated."), { timeout: 20000 }))
  );
  const url = psql(`SELECT coalesce(paynow_qr_url, '') FROM tenants WHERE id = '${MARCUS}'`);
  check(
    "A: tenants.paynow_qr_url points at the tenant-scoped object",
    new RegExp(`/storage/v1/object/public/paynow-qr/${MARCUS}/paynow-qr\\?t=\\d+$`).test(url),
    url
  );
  check("A: the button now reads Replace QR Code", (await visibleText(page)).includes("Replace QR Code"));
  check("A: the uploaded image renders", (await onTop(page.locator(`img[src*="/paynow-qr/${MARCUS}/"]`)).count()) > 0);
  await page.screenshot({ path: shot("A-upload") });

  await tap(page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }), "close PayNow");
  expectDialog(page, "accept");
  await pressByText(page, "Sign out");
  check("B: coach Sign Out lands on /login", await waitOk(page.waitForURL(/\/login/, { timeout: 15000 })), page.url());
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByPlaceholder("you@email.com").waitFor({ timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(3000);
  check("B: …and a reload stays signed out", /\/login/.test(page.url()), page.url());
} catch (e) {
  check("driver completed without throwing", false, String(e));
  await page.screenshot({ path: shot("FAIL") }).catch(() => {});
} finally {
  await browser.close().catch(() => {});
  await restoreSeed().catch((e) => console.error(`✗ could not restore the seed PayNow QR: ${e.message}`));
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
}
