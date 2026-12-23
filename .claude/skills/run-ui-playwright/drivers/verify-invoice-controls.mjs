// clock: pinnable

import os from "node:os";
import { launch, loginAdmin, nowSg, ADMIN, untilText, waitForAny } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();

const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const autoToggle = (page) => page.getByRole("switch", { name: "Send invoices automatically", exact: true });
const openSettings = async (page) => {
  await page.goto(`${ADMIN}/settings/invoices`, { waitUntil: "networkidle" });
  await waitForAny(autoToggle(page).and(page.locator(":enabled")));
};
const save = async (page) => {
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByTestId("save-bar").getByText("Saved", { exact: true }).waitFor();
};

async function toggleBox(page) {
  return await autoToggle(page).evaluate((btn) => {
    const t = btn.getBoundingClientRect();
    const k = btn.querySelector("span").getBoundingClientRect();
    return {
      track: { w: t.width, h: t.height, l: t.left, r: t.right },
      knob: { w: k.width, h: k.height, l: k.left, r: k.right },
      rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
      pressed: btn.getAttribute("aria-checked"),
      disabled: btn.disabled,
    };
  });
}

function assertToggleGeometry(label, b) {
  const px = (rem) => rem * b.rem;
  const near = (a, rem) => Math.abs(a - px(rem)) <= 0.5;
  const dims = (o) => `${o.w.toFixed(1)}x${o.h.toFixed(1)} @ ${b.rem}px root`;
  check(`${label}: track is its full 2.75x1.5rem, not squashed`,
    near(b.track.w, 2.75) && near(b.track.h, 1.5), dims(b.track));
  check(`${label}: knob is 1.25x1.25rem`,
    near(b.knob.w, 1.25) && near(b.knob.h, 1.25), dims(b.knob));
  check(`${label}: knob sits fully INSIDE the track`,
    b.knob.l >= b.track.l - 0.5 && b.knob.r <= b.track.r + 0.5,
    `knob ${b.knob.l.toFixed(1)}..${b.knob.r.toFixed(1)} vs track ${b.track.l.toFixed(1)}..${b.track.r.toFixed(1)}`);
}

const { browser, page } = await launch();
try {
  await loginAdmin(page, "coach@swimsync.test", "password123");
  await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await waitForAny(page.getByTestId("billing-months"));

  const sgToday = new Date(
    nowSg().toLocaleString("en-US", { timeZone: "Asia/Singapore" }) // date-label-ok: SGT clock, never compared as text
  );
  const expected = `${sgToday.getFullYear()}-${String(sgToday.getMonth()).padStart(2, "0")}`;
  const expectedMonth =
    sgToday.getMonth() === 0
      ? `${sgToday.getFullYear() - 1}-12`
      : expected;

  const monthInput = page.getByLabel("Month to bill", { exact: true });
  const value = await monthInput.inputValue();
  const max = await monthInput.getAttribute("max");
  check("billing month DEFAULTS to the last completed month",
    value === expectedMonth, `value=${value} expected=${expectedMonth}`);
  check("billing month is CAPPED at the last completed month",
    max === expectedMonth, `max=${max}`);
  check("the current month cannot be selected",
    !!max && max < `${sgToday.getFullYear()}-${String(sgToday.getMonth() + 1).padStart(2, "0")}`,
    `max=${max}`);

  await openSettings(page);
  const before = await toggleBox(page);
  console.log("tenant-admin toggle:", JSON.stringify(before));
  assertToggleGeometry("tenant admin", before);
  check("toggle is ENABLED for a tenant admin", before.disabled === false);

  const wasPressed = before.pressed;
  await autoToggle(page).click();
  await save(page);
  const flipped = await toggleBox(page);
  check("clicking FLIPS the toggle", flipped.pressed !== wasPressed,
    `${wasPressed} -> ${flipped.pressed}`);
  assertToggleGeometry("after flip", flipped);
  check("knob MOVES between states", flipped.knob.l !== before.knob.l,
    `${before.knob.l} -> ${flipped.knob.l}`);

  await openSettings(page);
  const persisted = await toggleBox(page);
  check("the new state PERSISTS across a reload (it really saved)",
    persisted.pressed === flipped.pressed,
    `${flipped.pressed} -> ${persisted.pressed}`);

  await autoToggle(page).click();
  await save(page);
  const restored = await toggleBox(page);
  check("restored to the original state", restored.pressed === wasPressed);

  await page.screenshot({ path: `${SHOT}/invoice-controls-tenant.png`, fullPage: true });

  await page.goto(`${ADMIN}/login`, { waitUntil: "networkidle" });
  await page.evaluate(() => window.localStorage.clear());
  await loginAdmin(page, "superadmin@swimsync.test", "password123");
  await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await untilText(page, "This page shows a single business");

  const text = await page.evaluate(() => document.body.innerText);
  check("platform admin is REFUSED the tenant invoices page",
    /This page shows a single business/.test(text));
  check("the refusal links to the Platform panel",
    (await page.getByRole("main").getByRole("link", { name: "Platform", exact: true }).evaluateAll((links) =>
      links.map((a) => a.getAttribute("href")).join())) === "/platform");
  check("the invoices page did NOT mount (no card for closing a month)", (await page.getByTestId("close-month").count()) === 0);
  await page.goto(`${ADMIN}/settings/invoices`, { waitUntil: "networkidle" });
  await untilText(page, "This page shows a single business");
  check("nor does Invoices and PayNow (no switch, no made-up billing day)",
    (await autoToggle(page).count()) === 0 && (await page.locator("#run-day").count()) === 0);

  await page.screenshot({ path: `${SHOT}/invoice-controls-platform.png`, fullPage: true });
  console.log(`\nscreenshots in ${SHOT}`);
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r).length;
console.log(`\n=== ${results.length - failed}/${results.length} checks passed ===`);
process.exit(failed ? 1 : 0);
