// clock: pinnable

import os from "node:os";
import { launch, loginExpo, gotoAuthed, pressByText, visibleText, untilText, sql, todaySg, sgLabel, EXPO } from "./lib.mjs";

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
const pair = (text, label, value) => text.includes(`\n${label}\n${value}\n`);
const path = (page) => new URL(page.url()).pathname;

const pre = sql(`SELECT count(*) || '|' || app_today() FROM students WHERE id::text LIKE 'ac900000-%'`);
if (pre !== `3|${todaySg()}`) {
  console.error(`✗ fixture not in its starting state (${pre}) — load fixtures-parent-detail.sql`);
  process.exit(1);
}

const { browser, page } = await launch();

const openChild = async (name, settled = "Balances") => {
  await gotoAuthed(page, `${EXPO}/home`);
  await untilText(page, name, { visible: true });
  await pressByText(page, name);
  await untilText(page, settled, { visible: true });
  return `\n${await visibleText(page)}\n`;
};

try {
  await loginExpo(page, PARENT);

  const dana = await openChild("Dana Detail", "Package — ");
  await page.screenshot({ path: `${SHOT}/child-profile-dana.png`, fullPage: true });
  check("the child's card opens their own profile", path(page) === `/home/child/${DANA}`, page.url());

  const dob = sql(`SELECT date_of_birth FROM students WHERE id = '${DANA}'`);
  check("date of birth reads as a full date", pair(dana, "Date of Birth", sgLabel(dob, { day: "numeric", month: "long", year: "numeric" })), flat(dana));
  check("age is worked out from it", pair(dana, "Age", "8 years old"), flat(dana));
  check("gender, level and notes are shown", pair(dana, "Gender", "Female") && pair(dana, "Level", "Detail Dolphins") && pair(dana, "Notes", "Wears goggles"), flat(dana));
  check("a child in a class carries no status badge", !/\n(Assigned|Unassigned|Inactive)\n/.test(dana), flat(dana));

  check("the level card counts only the top grade", dana.includes("\n1 of 3 at Mastered\n"), flat(dana));
  check("the level's note is shown", dana.includes("\nHappy in deep water\n"), flat(dana));
  check("skills are listed in order, each with its own grade",
    dana.includes("\n1\nDetail Float\nMastered\n2\nDetail Glide\nDeveloping\n3\nDetail Dive\nNot yet graded\n"), flat(dana));

  check("the first class shows coach, day, time and place",
    dana.includes("\nCoach\nDetail Coach\nDay\nTuesday\nTime\n4:00 PM – 5:30 PM\nLocation\nDetail Pool\n"), flat(dana));
  check("a place with an address shows it, a Maps link and how to get there",
    dana.includes("\nAddress\n1 Detail Road, Singapore 123456\nOpen in Maps\nGetting there\nMeet at the shallow end\n"), flat(dana));
  check("the second class shows too, with no address row of its own",
    dana.includes("\nDay\nFriday\nTime\n9:00 AM – 10:00 AM\nLocation\nDetail Annexe\n") && dana.split("\nOpen in Maps\n").length === 2, flat(dana));

  check("Outstanding is the unpaid invoice only, not the paid one", pair(dana, "Outstanding", "S$47.00"), flat(dana));
  check("Credit Balance is the family's credit at this business", pair(dana, "Credit Balance", "S$12.50"), flat(dana));
  check("the package line counts the lessons left", dana.includes("\nPackage — 3 lessons left · shared across the family\n"), flat(dana));

  await page.evaluate(() => {
    window.__opened = [];
    window.open = (url) => { window.__opened.push(String(url)); return null; };
  });
  await pressByText(page, "Open in Maps");
  const opened = await page.waitForFunction(() => window.__opened.length > 0 && window.__opened, null, { timeout: 8000 })
    .then((h) => h.jsonValue()).catch(() => []);
  check("Open in Maps opens this address", opened.length === 1 && decodeURIComponent(opened[0]).replace(/\+/g, " ").includes("1 Detail Road, Singapore 123456"), JSON.stringify(opened));

  await pressByText(page, "View Invoices");
  await page.waitForURL(/\/billing$/, { timeout: 15000 }).catch(() => {});
  check("View Invoices opens Billing", path(page) === "/billing", page.url());

  await openChild("Dana Detail");
  await pressByText(page, "View Attendance History");
  await page.waitForURL(/\/attendance$/, { timeout: 15000 }).catch(() => {});
  check("View Attendance History opens Attendance", path(page) === "/attendance", page.url());

  const umi = await openChild("Umi Detail");
  await page.screenshot({ path: `${SHOT}/child-profile-unassigned.png`, fullPage: true });
  check("a child with no class is badged Unassigned and told why",
    umi.includes("\nUnassigned\n") && umi.includes("has not been assigned to a class yet") && !umi.includes("\nCoach\n"), flat(umi));
  check("a child with no level has no level row and no skills", !umi.includes("\nLevel\n") && !umi.includes("Not yet graded"), flat(umi));

  const ivan = await openChild("Ivan Detail");
  await page.screenshot({ path: `${SHOT}/child-profile-inactive.png`, fullPage: true });
  check("a child who left is badged Inactive and keeps their history",
    ivan.includes("\nInactive\n") && ivan.includes("No longer attending."), flat(ivan));

  await loginExpo(page, STRANGER);
  await page.goto(`${EXPO}/home/child/${DANA}`, { waitUntil: "domcontentloaded" });
  await untilText(page, "Could not load child profile.", { visible: true });
  const stranger = await visibleText(page);
  check("another family at the same business cannot open this child",
    stranger.includes("Could not load child profile.") && !stranger.includes("Dana"), flat(stranger));
} catch (e) {
  await page.screenshot({ path: `${SHOT}/child-profile-FAIL.png`, fullPage: true }).catch(() => {});
  check("the driver ran to completion", false, String(e.stack ?? e).slice(0, 600));
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(results.length > 0 && passed === results.length ? 0 : 1);
}
