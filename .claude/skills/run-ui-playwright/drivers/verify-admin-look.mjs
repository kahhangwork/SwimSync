// clock: pinnable

import os from "node:os";
import { launch, loginAdmin, todaySg, waitForAny, ADMIN } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const NAMES = [1, 2, 3].map((n) => `Maple View Sun 1130am Private ${n}`);

const results = [];
function check(label, pass, detail = "") {
  results.push(!!pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${pass || !detail ? "" : ` — ${detail}`}`);
}

const { browser, page } = await launch();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));

const titles = () =>
  page.getByTestId("lesson-title").evaluateAll((els) =>
    els.map((el) => {
      const card = el.parentElement;
      const inside = el.getBoundingClientRect().bottom <= card.getBoundingClientRect().bottom + 1;
      return { text: el.textContent.trim(), whole: inside && el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1 };
    })
  );
const setupCard = page.getByTestId("setup-card");

try {
  const today = todaySg();
  await page.setViewportSize({ width: 1280, height: 900 });
  await loginAdmin(page, "look-owner@swimsync.test");

  for (const view of ["day", "week", "month"]) {
    await page.goto(`${ADMIN}/calendar?view=${view}&date=${today}`, { waitUntil: "networkidle" });
    await waitForAny(page.getByTestId("lesson-title"), { timeout: 15000 });
    const seen = await titles();
    await page.screenshot({ path: `${SHOT}/admin-look-${view}.png` });
    check(`${view}: every 31-character class name of a 30-minute lesson is shown whole at 1280px`,
      NAMES.every((name) => seen.some((t) => t.text === name)) && seen.every((t) => t.whole), JSON.stringify(seen));
  }

  const rows = await page.getByTestId("calendar-toolbar").evaluate((bar) =>
    new Set([...bar.children].map((el) => {
      const box = el.getBoundingClientRect();
      return Math.round((box.top + box.bottom) / 2);
    })).size
  );
  check("the calendar's controls sit on one row at 1280px", rows === 1, `${rows} rows`);

  await page.goto(`${ADMIN}/classes`, { waitUntil: "networkidle" });
  const row = page.getByRole("row").filter({ hasText: NAMES[0] });
  await row.waitFor({ timeout: 15000 });
  const meter = await row.getByText("of 4").evaluate((el) => {
    const track = el.closest("td").querySelector("[aria-hidden]");
    return { track: track?.getBoundingClientRect().width ?? 0, fill: track?.firstElementChild?.getBoundingClientRect().width ?? 0 };
  });
  check("Classes draws the places-taken bar, a quarter full, at 1280px",
    meter.track > 40 && Math.abs(meter.fill / meter.track - 0.25) < 0.02, JSON.stringify(meter));

  await page.goto(`${ADMIN}/dashboard`, { waitUntil: "networkidle" });
  await setupCard.waitFor({ timeout: 15000 }).catch(() => {});
  const before = (await setupCard.count()) ? await setupCard.innerText() : "(no card)";
  check("Home says setup is 9 of 10 done and names what is left", /9 of 10 done/.test(before) && /Packages for sale/.test(before), before);

  await page.goto(`${ADMIN}/settings/setup`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "We don't use this: Packages for sale", exact: true }).click();
  await page.getByRole("button", { name: "Undo: Packages for sale", exact: true }).waitFor({ timeout: 10000 }).catch(() => {});
  const skipped = await page.getByTestId("setup-steps").innerText();
  check("\"We don't use this\" leaves 9 steps, all done", /9 of 9 done/.test(skipped), skipped.slice(0, 200));

  const marks = page.waitForResponse((r) => r.url().includes("select=setup_not_used") && r.ok(), { timeout: 30000 });
  await page.goto(`${ADMIN}/dashboard`, { waitUntil: "domcontentloaded" });
  await marks;
  await page.waitForLoadState("networkidle");
  await waitForAny(page.getByTestId("today-lane"), { timeout: 15000 });
  check("Home drops the setup card once nothing is left", (await setupCard.count()) === 0);

  await page.goto(`${ADMIN}/settings/setup`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Undo: Packages for sale", exact: true }).click();
  await page.getByRole("button", { name: "We don't use this: Packages for sale", exact: true }).waitFor({ timeout: 10000 }).catch(() => {});
  await page.goto(`${ADMIN}/dashboard`, { waitUntil: "networkidle" });
  await setupCard.waitFor({ timeout: 15000 }).catch(() => {});
  check("Undo brings the setup card back", (await setupCard.count()) === 1);
  check("no uncaught page errors", pageErrors.length === 0, pageErrors.join(" || "));
} catch (e) {
  check(`the driver ran to completion — it crashed: ${e.message}`, false, String(e.stack ?? e).slice(0, 400));
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(results.length > 0 && passed === results.length ? 0 : 1);
}
