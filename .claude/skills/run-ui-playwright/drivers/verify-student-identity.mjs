// clock: own-literal

import { launch, loginExpo, tap, EXPO, sgLabel, untilText, settles } from "./lib.mjs";

const TODAY = "2026-07-19T10:00:00+08:00";
let pass = 0, fail = 0;
function check(ok, label, detail = "") {
  if (ok) { pass++; console.log("  PASS", label); }
  else { fail++; console.log("  FAIL", label, detail ? `\n        ${detail}` : ""); }
}

const { browser, page } = await launch({ mobile: true, headless: true });
await page.clock.install({ time: new Date(TODAY) });

try {
  console.log("\n[coach] roster — derived age + duplicate-name disambiguation");
  await loginExpo(page, "coach@swimsync.test");
  await tap(page.getByText("Classes", { exact: true }), "Classes tab");
  await untilText(page, "View Roster & Sessions", { visible: true });
  await tap(page.getByTestId("coach-class-card").filter({ has: page.getByText("Saturday Beginners", { exact: true }) }).getByText("View Roster & Sessions", { exact: true }), "View Roster");
  await settles(page, () => location.pathname.endsWith("/roster"));
  await untilText(page, "Maya Tan", { visible: true });

  const roster = await page.evaluate(() => document.body.innerText);

  check(/Maya Tan[\s\S]{0,40}Age 6/.test(roster),
    "a child whose birthday is TODAY shows the incremented age",
    roster.match(/Maya Tan[\s\S]{0,40}/)?.[0]);

  check(/Age 6/.test(roster) && /Age 8/.test(roster),
    "both Ethan Tans show their own age (8 and 6, not 8 and 7)");
  check(!/Age 7/.test(roster),
    "no child is off by one — 'Age 7' must not appear",
    roster.match(/Age 7[\s\S]{0,30}/)?.[0]);

  const bornCount = (roster.match(/born /g) ?? []).length;
  check(bornCount === 2,
    "birthday shown for exactly the two same-named children",
    `found ${bornCount} 'born' labels`);
  check(!/Maya Tan[\s\S]{0,60}born/.test(roster),
    "a uniquely-named child is NOT cluttered with a birthday");

  const born = (iso) => `born ${sgLabel(iso, { day: "numeric", month: "short", year: "numeric" })}`;
  check(roster.includes(born("2018-03-10")) && roster.includes(born("2019-11-02")),
    "the birthday includes the YEAR, which is what actually separates them",
    roster.match(/born [^\n]*/g)?.join(" | "));

  check(/Noah Lim\nRemove/.test(roster) || !/Noah Lim[\s\S]{0,25}Age/.test(roster),
    "a child with no DOB shows no age line rather than a filler one",
    roster.match(/Noah Lim[\s\S]{0,40}/)?.[0]);
  check(!/Age 0\b/.test(roster),
    "'Age 0' never appears — null is never coerced to zero");

  console.log("\n[parent] child detail — age row");
  await page.evaluate(() => window.localStorage.clear());
  await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
  await untilText(page, "Sign In");
  await loginExpo(page, "identity@test.local");
  await page.waitForTimeout(2000);
  await tap(page.getByText("Maya Tan", { exact: true }), "Maya Tan");
  await untilText(page, "Date of Birth", { visible: true });

  const detail = await page.evaluate(() => document.body.innerText);
  check(/Date of Birth/.test(detail), "on the child detail screen");
  check(/Age[\s\S]{0,20}6 years old/.test(detail),
    "age renders as a labelled row derived from DOB",
    detail.match(/Age[\s\S]{0,30}/)?.[0]);

  const context = page.context();
  await context.route("https://www.google.com/**", (route) => route.fulfill({ contentType: "text/html", body: "maps" }));
  const opened = context.waitForEvent("page", { timeout: 15000 }).catch(() => null);
  await tap(page.getByRole("link", { name: "Open Buona Vista Swimming Complex in Maps", exact: true }), "Open in Maps");
  const maps = await opened;
  await maps?.waitForURL(/google/, { timeout: 15000 }).catch(() => {});
  const mapsAt = maps?.url() ?? "no tab opened";
  check(mapsAt === "https://www.google.com/maps/search/?api=1&query=76%20Holland%20Dr%2C%20Singapore",
    "Open in Maps opens the class address in a new tab", mapsAt);
  await page.screenshot({ path: `${process.env.SHOT_DIR ?? "/tmp"}/child-maps.png`, fullPage: true });
  await maps?.close();

  console.log("\n[parent] add-child — the duplicate is explained, not dumped");
  await page.goBack();
  await page.waitForTimeout(2000);
  await tap(page.getByText("Add Child", { exact: true }), "Add Child");
  await untilText(page, "Save Child Profile", { visible: true });
  await page.getByPlaceholder("Emma Tan").fill("Maya Tan");
  await page.getByPlaceholder("YYYY-MM-DD").fill("2020-07-19");
  await tap(page.getByRole("button", { name: "Male", exact: true }), "gender");
  await tap(page.getByText("Save Child Profile"), "Save");
  await page.waitForTimeout(1500);
  await tap(page.getByRole("button", { name: "Yes, add this child", exact: true }), "confirm the details");
  await untilText(page, "already registered with this coach or school", { visible: true });

  const afterSave = await page.evaluate(() => document.body.innerText);
  check(/already registered with this coach or school/.test(afterSave),
    "a duplicate child is explained in English",
    afterSave.match(/Maya Tan[^\n]*/)?.[0]);
  check(!/23505|duplicate key|violates unique/i.test(afterSave),
    "no raw Postgres error reaches the parent");

  await page.getByPlaceholder("Emma Tan").fill("Maya Tan");
  await page.getByPlaceholder("YYYY-MM-DD").fill("2022-01-05");
  await tap(page.getByRole("button", { name: "Male", exact: true }), "gender");
  await tap(page.getByText("Save Child Profile"), "Save (different DOB)");
  await page.waitForTimeout(1500);
  await tap(page.getByRole("button", { name: "Yes, add this child", exact: true }), "confirm the details (different DOB)");
  await settles(page, () => {
    const input = document.querySelector('input[placeholder*="Emma Tan"]');
    return document.body.innerText.includes("Welcome back,") && (!input || !input.checkVisibility());
  });

  const leftForm = await page
    .getByPlaceholder("Emma Tan")
    .isVisible()
    .catch(() => false);
  check(!leftForm,
    "a same-named child with a DIFFERENT birthday still saves (form closed)");


  console.log(`\n${pass}/${pass + fail} checks passed`);
  if (fail) process.exitCode = 1;
} catch (err) {
  console.error("DRIVER ERROR:", err.message);
  await page.screenshot({ path: "/tmp/identity-error.png" });
  process.exitCode = 1;
} finally {
  await browser.close();
}

process.exit();
