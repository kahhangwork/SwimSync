// clock: own-literal

import os from "node:os";
import { launch, loginExpo, tap, dumpText, pressClassButton, settles } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const AT_0730_SGT_SATURDAY = new Date("2026-07-17T23:30:00Z");

const results = [];
function check(label, cond, detail = "") {
  results.push(!!cond);
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}

const { browser } = await launch();

try {
  const ctx = await browser.newContext({
    viewport: { width: 420, height: 900 },
    isMobile: true,
    hasTouch: true,
    timezoneId: "Asia/Singapore",
  });
  await ctx.clock.install({ time: AT_0730_SGT_SATURDAY });

  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  await loginExpo(page, "coach@swimsync.test", "password123");
  await page.waitForTimeout(3500);

  const text = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/tz-saturday-0730.png`, fullPage: true });

  const header = /\w+day, \d+ \w+ \d{4}/.exec(text)?.[0] ?? "(no date header found)";
  check(
    "the header reads Saturday 18 July 2026 — the SG date, not the UTC one",
    /Saturday, 18 July 2026/.test(text),
    header
  );
  check(
    "Saturday's class is listed as today's class",
    /Saturday Beginners/.test(text),
    /Saturday Beginners/.test(text) ? "" : "seed's Saturday class missing from Today"
  );
  check(
    "the screen does not claim there are no lessons today",
    !/No lessons today/.test(text),
    /No lessons today/.test(text) ? "screen says 'No lessons today'" : ""
  );
  check(
    "TODAY actually names a lesson count, so the section is populated",
    /Today ·/.test(text) && /\d+ lesson/.test(text),
    (text.match(/Today ·[^\n]*/) ?? ["(no Today heading)"])[0]
  );

  await pressClassButton(page, "Saturday Beginners");
  await settles(page, () => /date=\d{4}-\d{2}-\d{2}/.test(location.href));
  const url = page.url();
  await page.screenshot({ path: `${SHOT}/tz-saturday-attendance.png`, fullPage: true });

  check(
    "attendance targets Saturday 2026-07-18",
    /date=2026-07-18/.test(url),
    url
  );
  check(
    "attendance does NOT target Friday 2026-07-17 (the UTC date)",
    !/date=2026-07-17/.test(url),
    url
  );
} catch (e) {
  check(
    `the driver ran to completion — it crashed: ${e.message}`,
    false,
    String(e.stack ?? e).slice(0, 400)
  );
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(results.length > 0 && passed === results.length ? 0 : 1);
}
