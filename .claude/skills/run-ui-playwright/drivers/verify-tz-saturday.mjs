// clock: own-literal

import os from "node:os";
import { launch, loginExpo, dumpText, onTop, sgLabel, tap, waitForAny } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const AT_0730_SGT_SATURDAY = new Date("2026-07-17T23:30:00Z");

const results = [];
function check(label, cond, detail = "") {
  results.push(!!cond);
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}

const SG_DAY = sgLabel("2026-07-18", { weekday: "long", day: "numeric", month: "short" }).replace(",", "");
const SG_SHORT = sgLabel("2026-07-18").replace(",", "");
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

  const header = /\w+day \d+ \w+/.exec(text)?.[0] ?? "(no date header found)";
  check(
    "the header reads that Saturday — the SG date, not the UTC one",
    `\n${text}`.includes(`\n${SG_DAY}\n`),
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
    /day \d+ \w+\n\d+ lessons?(\n|,)/.test(text),
    (text.match(/\d+ lessons?[^\n]*/) ?? ["(no count)"])[0]
  );

  const ids = await onTop(page.locator('[data-testid^="lesson-card-"], [data-testid^="lesson-row-"]').filter({ hasText: "Saturday Beginners" }))
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  const classId = ids[0]?.replace(/^lesson-(card|row)-/, "").slice(0, -11) ?? "(none)";
  const isos = ids.map((id) => id.slice(-10));
  await tap(onTop(page.getByTestId(`lesson-row-${classId}-${isos[0]}`)), "Saturday Beginners");
  const lesson = page.getByRole("dialog");
  await waitForAny(lesson);
  await page.screenshot({ path: `${SHOT}/tz-saturday-attendance.png`, fullPage: true });

  check(
    "attendance targets Saturday 2026-07-18",
    isos.includes("2026-07-18") && (await lesson.innerText()).includes(SG_SHORT),
    isos.join(", ")
  );
  check(
    "attendance does NOT target Friday 2026-07-17 (the UTC date)",
    isos.length > 0 && !isos.includes("2026-07-17"),
    isos.join(", ")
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
