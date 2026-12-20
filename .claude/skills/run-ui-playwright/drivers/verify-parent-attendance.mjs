// clock: pinnable
import os from "node:os";
import path from "node:path";
import { launch, loginExpo, tap, onTop, dumpText, untilText } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const { browser } = await launch();
const ctx = await browser.newContext({
  viewport: { width: 420, height: 900 },
  isMobile: true,
  hasTouch: true,
  timezoneId: "Asia/Singapore",
});
const page = await ctx.newPage();
page.on("dialog", (d) => d.accept());

await loginExpo(page, "parent@swimsync.test", "password123");
await page.waitForTimeout(3000);

await tap(page.locator('a[href="/attendance"]'), "Attendance tab");
const scope = page.getByRole("button", { name: "About Attendance", exact: true });
await tap(scope, "attendance help");
await untilText(page, "See upcoming lessons and attendance history for your children.", { visible: true });
await tap(page.getByRole("button", { name: "Close help", exact: true }), "close attendance help");
await scope.waitFor({ state: "visible" });

const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

async function chipBox(name) {
  const el = onTop(page.getByRole("button", { name, exact: true }).getByText(name, { exact: true }));
  return await el.evaluate((n) => {
    let e = n;
    for (let i = 0; i < 3 && e.parentElement; i++) {
      e = e.parentElement;
      const r = e.getBoundingClientRect();
      if (r.height > 0 && e.className && String(e.className).includes("rounded")) break;
    }
    const r = e.getBoundingClientRect();
    return { h: Math.round(r.height), w: Math.round(r.width) };
  });
}

const all = await chipBox("All");
const present = await chipBox("Present");
console.log("chip boxes:", { all, present });
check("'All' chip is a normal chip height, not a tall capsule", all.h > 0 && all.h < 60, `${all.h}px`);
check("'Present' chip is a normal chip height", present.h > 0 && present.h < 60, `${present.h}px`);
check("chip is wider than tall (pill, not capsule)", all.w > all.h);

await tap(page.getByRole("button", { name: "Julia", exact: true }), "Julia chip");
await untilText(page, ["isn't in a class yet", "isn’t in a class yet"], { visible: true });
let text = await dumpText(page);
await page.screenshot({ path: `${SHOT}/attendance-unassigned.png`, fullPage: true });
check("Unassigned child shows the not-assigned state", /isn't in a class yet|isn’t in a class yet/.test(text));
check("Does NOT say the misleading 'No records found'", !/No records found/.test(text));
check("Does NOT show another child's lessons while unassigned selected", !/Saturday Beginners/.test(text));

await tap(page.getByRole("button", { name: "Ana", exact: true }), "Ana chip");
await untilText(page, "Saturday Beginners", { visible: true });
text = await dumpText(page);
await page.screenshot({ path: `${SHOT}/attendance-assigned.png`, fullPage: true });
check("Assigned child shows real lesson records", /Saturday Beginners/.test(text));
check("Assigned child does NOT show the unassigned state", !/isn't in a class yet|isn’t in a class yet/.test(text));

await tap(page.getByRole("button", { name: "Absent", exact: true }), "Absent filter");
await page.waitForTimeout(1500);
text = await dumpText(page);
await page.screenshot({ path: `${SHOT}/attendance-filter-empty.png`, fullPage: true });
check("Empty filter result names the filter", /No absent lessons/.test(text));

await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n=== ${results.length - failed}/${results.length} checks passed ===`);
process.exit(failed ? 1 : 0);
