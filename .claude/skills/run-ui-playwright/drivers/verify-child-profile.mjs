// clock: pinnable

import os from "node:os";
import { launch, loginExpo, tap, onTop, settles, visibleText, untilText, openParent, openChildPage, waitForAny, sql, todaySg, sgLabel, EXPO } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const PARENT = "parent-detail-parent@swimsync.test";
const STRANGER = "parent-detail-stranger@swimsync.test";
const DANA = "ac900000-0000-0000-0000-0000000000d1";

const results = [];
const check = (label, pass, detail = "") => {
  results.push(!!pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${!pass && detail ? ` — ${detail}` : ""}`);
};
const flat = (s) => s.replace(/\n/g, " | ");
const path = (page) => new URL(page.url()).pathname;

const pre = sql(`SELECT count(*) || '|' || app_today() FROM students WHERE id::text LIKE 'ac900000-%'`);
if (pre !== `3|${todaySg()}`) {
  console.error(`✗ fixture not in its starting state (${pre}) — load fixtures-parent-detail.sql`);
  process.exit(1);
}

const { browser, page } = await launch();

const shows = async (text) => (await onTop(page.getByText(text, { exact: true })).count()) > 0;

try {
  await loginExpo(page, PARENT);

  const home = await openParent(page, "Home");
  check("Home names both of the child's classes, in the order of the week",
    home.includes("Detail Tuesday, Tuesdays, 4:00 PM\nDetail Friday, Fridays, 9:00 AM"), flat(home));
  const dana = await openChildPage(page, "Dana");
  await page.screenshot({ path: `${SHOT}/child-profile-dana.png`, fullPage: true });
  check("the child's card opens their own page", path(page) === `/home/child/${DANA}` && dana.includes("\nDana Detail\n"), page.url());
  const dob = sql(`SELECT date_of_birth FROM students WHERE id = '${DANA}'`);
  check("date of birth reads as a full date", dana.includes(`, ${sgLabel(dob, { day: "numeric", month: "short", year: "numeric" })}\n`), flat(dana));
  check("age is worked out from it", dana.includes("\n8 years old, "), flat(dana));
  check("a child in a class carries no status badge", !/\n(Not in a class yet|No longer attending)\n/.test(dana), flat(dana));
  check("the level card counts only the top grade", dana.includes("\nDetail Dolphins\n1 of 3 skills done\n"), flat(dana));
  check("the level's note is shown", dana.includes("\nHappy in deep water\n"), flat(dana));
  check("skills are listed in order, each with its own grade",
    dana.includes("\nDetail Float\nMastered\nDetail Glide\nDeveloping\nDetail Dive\nNot yet\n"), flat(dana));
  check("the first class shows coach, day, time and place",
    dana.includes("\nDetail Tuesday\nTuesdays, 4:00 PM to 5:30 PM\nCoach Detail Coach, Detail Pool\n"), flat(dana));
  check("a place with an address offers directions, and how to get there",
    dana.includes("\nMeet at the shallow end\nDirections\n"), flat(dana));
  check("the second class shows too, with no directions of its own",
    dana.includes("\nDetail Friday\nFridays, 9:00 AM to 10:00 AM\nCoach Detail Coach, Detail Annexe\n") && dana.split("\nDirections\n").length === 2, flat(dana));
  check("the package line counts the lessons left, and says it is shared",
    (await shows("3 of 4 lessons left")) && (await shows("Shared by all your children")), flat(dana));

  await page.evaluate(() => {
    window.__opened = [];
    window.open = (url) => { window.__opened.push(String(url)); return null; };
  });
  await tap(page.getByRole("button", { name: "Directions", exact: true }), "Directions");
  const opened = await page.waitForFunction(() => window.__opened.length > 0 && window.__opened, null, { timeout: 8000 })
    .then((h) => h.jsonValue()).catch(() => []);
  check("Directions opens this address", opened.length === 1 && decodeURIComponent(opened[0]).replace(/\+/g, " ").includes("1 Detail Road, Singapore 123456"), JSON.stringify(opened));

  await tap(page.getByRole("button", { name: "Edit", exact: true }), "Edit");
  await waitForAny(page.getByPlaceholder("Emma Tan"));
  await settles(page, () => [...document.querySelectorAll("textarea,input")].some((e) => e.value === "Wears goggles"));
  check("gender and notes are kept, under Edit",
    (await page.getByRole("button", { name: "Female", exact: true }).getAttribute("aria-pressed")) === "true" &&
    (await page.evaluate(() => [...document.querySelectorAll("textarea,input")].some((e) => e.value === "Wears goggles"))));

  await page.goto(`${EXPO}/home/child/${DANA}`, { waitUntil: "domcontentloaded" });
  await waitForAny(page.getByText("Coming up", { exact: true }));
  await tap(page.getByRole("heading", { name: "Coming up", exact: true }).locator("xpath=..").getByRole("button", { name: "See all", exact: true }), "See all");
  await page.waitForURL(/\/attendance/, { timeout: 15000 }).catch(() => {});
  await waitForAny(page.locator('[data-testid^="next-"]'));
  const rows = await onTop(page.locator('[data-testid^="next-"]')).evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  check("See all opens Lessons on this child", path(page) === "/attendance" && rows.length > 0 && rows.every((r) => r.startsWith(`next-${DANA}:`)), `${page.url()} ${rows.join(" ")}`);

  const money = `\n${await openParent(page, "Payments")}\n`;
  check("what is owed is the unpaid invoice only, not the paid one",
    money.includes("\nTo pay\nS$47.00\n") && money.split("\nTo pay\n").length === 2, flat(money));
  check("the credit is the family's at this business", money.includes("\nS$12.50 comes off your next invoice\n"), flat(money));

  const umi = await openChildPage(page, "Umi");
  await page.screenshot({ path: `${SHOT}/child-profile-unassigned.png`, fullPage: true });
  check("a child with no class is told so, and who picks it",
    umi.includes("\nNot in a class yet\nDetail Swim picks the class.\n") && !umi.includes("\nComing up\n"), flat(umi));
  check("a child with no level has no level row and no skills", !/skills done|Detail Dolphins/.test(umi), flat(umi));

  const ivan = await openChildPage(page, "Ivan");
  await page.screenshot({ path: `${SHOT}/child-profile-inactive.png`, fullPage: true });
  check("a child who left is told so and keeps their history",
    ivan.includes("\nNo longer attending\nPast lessons and payments are still here."), flat(ivan));

  await loginExpo(page, STRANGER);
  await page.goto(`${EXPO}/home/child/${DANA}`, { waitUntil: "domcontentloaded" });
  await untilText(page, "This child could not be found", { visible: true });
  const stranger = await visibleText(page);
  check("another family at the same business cannot open this child",
    stranger.includes("This child could not be found") && !stranger.includes("Dana"), flat(stranger));
} catch (e) {
  await page.screenshot({ path: `${SHOT}/child-profile-FAIL.png`, fullPage: true }).catch(() => {});
  check("the driver ran to completion", false, String(e.stack ?? e).slice(0, 600));
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(results.length > 0 && passed === results.length ? 0 : 1);
}
