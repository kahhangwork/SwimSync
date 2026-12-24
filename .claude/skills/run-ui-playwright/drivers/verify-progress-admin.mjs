// clock: pinnable

import { launch, loginAdmin, onTop, pollUntil, rowIn, sgLabel, sql, todaySg, waitForAny, waitForNone, ADMIN } from "./lib.mjs";

if (!["localhost", "127.0.0.1"].includes(new URL(ADMIN).hostname)) {
  console.error(`refusing to run against a non-local URL: ${ADMIN}`);
  process.exit(2);
}

const EXPECTED_CHECKS = 30;
const id = (n) => `e6a10000-0000-0000-0000-${n.padStart(12, "0")}`;
const TENANT = id("1");
const [ALDER, BIRCH, CEDAR, FIR] = [id("f1"), id("f2"), id("f3"), id("f6")];
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };

const results = [];
const check = (name, pass, detail = "") => {
  results.push(!!pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${String(detail).replace(/\s+/g, " ").slice(0, 300)}` : ""}`);
};
const update = (u) =>
  sql(`SELECT status || '|' || version || '|' || original_words || '|' || coalesce(shared_words, 'none') FROM progress_updates WHERE id='${u}'`);
const until = async (u, want) => {
  await pollUntil(() => update(u) === want, 10000);
  return update(u);
};
const dayOf = (iso) =>
  sgLabel(iso, { day: "numeric", month: "short", ...(iso.slice(0, 4) === todaySg().slice(0, 4) ? {} : { year: "numeric" }) });

async function shoot(page, name) {
  if (!process.env.SHOT_DIR) return;
  await page.screenshot({ path: `${process.env.SHOT_DIR}/progress-admin-${name}.png`, fullPage: true });
}
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
async function bothSizes(page, name) {
  await page.waitForTimeout(400);
  await shoot(page, `${name}-desktop`);
  await page.setViewportSize(PHONE);
  await page.waitForTimeout(500);
  const ok = await fits(page);
  await shoot(page, `${name}-phone`);
  await page.setViewportSize(DESKTOP);
  await page.waitForTimeout(300);
  return ok;
}

const card = (page, child) => page.getByRole("article", { name: child, exact: true });
const words = (page, child) => card(page, child).getByRole("textbox");
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
async function openProgress(page) {
  await page.goto(`${ADMIN}/progress`, { waitUntil: "networkidle" });
  await waitForAny(page.getByRole("article"));
  await waitForNone(page.getByText("Loading…", { exact: true }), { scope: page.getByTestId("overdue-updates"), detached: true });
}
async function openSwimming(page, child) {
  await page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
  await button(await rowIn(page.locator("table"), child), "Actions").click();
  const drawer = page.getByRole("dialog", { name: child });
  await button(drawer, "Swimming").click();
  await waitForAny(drawer.getByTestId("progress-timeline").getByRole("listitem"));
  return drawer;
}

const { browser, page } = await launch({ headless: true });
page.setDefaultTimeout(15000);
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));

try {
  const waitingCount = () => sql(`SELECT count(*) FROM progress_updates WHERE tenant_id='${TENANT}' AND status='waiting'`);
  const schedule = () => sql(`SELECT coalesce(progress_update_every::text, 'off') || ' ' || coalesce(progress_update_unit, 'off') FROM tenants WHERE id='${TENANT}'`);
  check("PRECONDITION: four updates wait and the schedule is off", waitingCount() === "4" && schedule() === "off off", `${waitingCount()} ${schedule()}`);

  await loginAdmin(page, "progress-admin-owner@swimsync.test");
  await page.goto(`${ADMIN}/dashboard`, { waitUntil: "networkidle" });
  await waitForAny(page.getByTestId("todo-progress"));
  const todos = await page.getByTestId("todo-card").getByRole("listitem").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  const line = await page.getByTestId("todo-progress").innerText();
  check("Home's to-do list ends with 4 Progress updates to check", todos.at(-1) === "todo-progress" && /^4\s/.test(line) && line.includes("Progress updates to check"), `${todos.join(",")} ${line}`);
  check("Home fits a phone", await bothSizes(page, "home"));
  await page.getByRole("link", { name: "Review: Progress updates to check" }).click();
  await waitForAny(page.getByRole("article"));
  check("Review opens Progress updates", new URL(page.url()).pathname === "/progress", page.url());

  await openProgress(page);
  const names = await page.getByRole("article").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  check("the updates wait oldest first", names.join(",") === "PA Alder,PA Birch,PA Cedar,PA Dogwood", names.join(","));
  const alderDay = dayOf(sql(`SELECT (written_at AT TIME ZONE 'Asia/Singapore')::date FROM progress_updates WHERE id='${ALDER}'`));
  const alder = await card(page, "PA Alder").innerText();
  check("a card names the coach and the day, and holds the coach's own words",
    alder.includes(`Coach ProgAdm Pike, ${alderDay}`) && (await words(page, "PA Alder").inputValue()) === "kicks alot stronger now, next breathing to the side", alder);
  const overdue = page.getByTestId("overdue-updates");
  check("with the schedule off, one line says so and links to the setting",
    (await overdue.innerText()).includes("The update schedule is off") && (await overdue.locator('a[href="/settings/progress"]').count()) === 1, await overdue.innerText());
  check("the review page fits a phone", await bothSizes(page, "review"));

  await words(page, "PA Birch").fill("Glides three metres on his own.");
  await words(page, "PA Alder").fill("Kicks are much stronger. Next, breathing to the side.");
  await button(card(page, "PA Alder"), "Share with parent").click();
  const shared = await until(ALDER, "shared|2|kicks alot stronger now, next breathing to the side|Kicks are much stronger. Next, breathing to the side.");
  check("sharing saves the edited words and keeps the coach's own", shared.startsWith("shared|2|kicks alot") && shared.endsWith("breathing to the side."), shared);
  await waitForNone(card(page, "PA Alder"), { scope: page.getByTestId("review-queue"), detached: true });
  check("the shared card goes, and words typed on the next one stay", (await words(page, "PA Birch").inputValue()) === "Glides three metres on his own.");
  const badge = page.getByTestId("navsection-students-badge");
  const badgeOk = await pollUntil(async () => /3 progress updates to check/.test((await badge.getAttribute("title").catch(() => "")) ?? ""), 15000);
  check("the menu badge follows without a reload", badgeOk, await badge.getAttribute("title").catch(() => "(no badge)"));

  sql(`UPDATE progress_updates SET original_words = 'Glides four metres.', version = version + 1 WHERE id = '${BIRCH}'`);
  await button(card(page, "PA Birch"), "Share with parent").click();
  await waitForAny(card(page, "PA Birch").getByTestId("new-words"));
  const birch = await card(page, "PA Birch").innerText();
  check("refused after the coach changed it: the typed words stay beside the coach's new ones, and nothing was shared",
    (await words(page, "PA Birch").inputValue()) === "Glides three metres on his own." && birch.includes("Glides four metres.") && birch.includes("changed since you opened it") &&
      update(BIRCH) === "waiting|2|Glides four metres.|none", `${update(BIRCH)} ${birch}`);
  check("the two versions fit a phone", await bothSizes(page, "changed"));
  await button(card(page, "PA Birch"), "Share with parent").click();
  const birchShared = await until(BIRCH, "shared|3|Glides four metres.|Glides three metres on his own.");
  check("the next press shares what the admin typed", birchShared === "shared|3|Glides four metres.|Glides three metres on his own.", birchShared);

  await waitForNone(card(page, "PA Birch"), { scope: page.getByTestId("review-queue"), detached: true });
  await button(card(page, "PA Cedar"), "Don't share").click();
  const cedar = await until(CEDAR, "not_shared|2|Tired today.|none");
  check("Don't share keeps it from the parent", cedar === "not_shared|2|Tired today.|none", cedar);

  await page.goto(`${ADMIN}/settings/progress`, { waitUntil: "networkidle" });
  const toggle = page.getByRole("switch", { name: "Ask coaches for updates" });
  await waitForAny(toggle);
  check("Update schedule opens switched off", (await toggle.getAttribute("aria-checked")) === "false" && (await page.getByLabel("How often", { exact: true }).count()) === 0);
  await toggle.click();
  const example = () => page.getByTestId("settings-example").innerText();
  const monthly = await example();
  await page.getByLabel("How often", { exact: true }).fill("2");
  await page.getByLabel("Weeks or months", { exact: true }).selectOption("week");
  const fortnight = await example();
  check("the example follows what is typed", monthly === "Coach ProgAdm Pike has 5 children, so about 1 becomes due each week." && fortnight === "Coach ProgAdm Pike has 5 children, so about 3 become due each week.", `${monthly} ${fortnight}`);
  check("it says saving spreads the first round", (await page.locator("main").innerText()).includes("spreads the first round, so no coach gets every child at once"));
  check("the settings page fits a phone", await bothSizes(page, "schedule"));
  await button(page, "Save changes").click();
  await waitForAny(page.getByText("Saved", { exact: true }));
  const spread = sql(`SELECT count(*) || ' ' || count(*) FILTER (WHERE due_on <= app_today()) FROM progress_spread_dates WHERE tenant_id='${TENANT}'`);
  check("saving switches it on, and nobody is due today", schedule() === "2 week" && spread === "6 0", `${schedule()} ${spread}`);

  sql(`UPDATE progress_spread_dates SET due_on = app_today() - 28 WHERE student_id = '${id("d5")}'`);
  sql(`UPDATE progress_spread_dates SET due_on = app_today() - 4 WHERE student_id = '${id("d6")}'`);
  await openProgress(page);
  const pike = await overdue.getByRole("region", { name: "Coach ProgAdm Pike" }).innerText();
  const reed = await overdue.getByRole("region", { name: "Coach ProgAdm Reed" }).innerText();
  const firDay = dayOf(sql(`SELECT (written_at AT TIME ZONE 'Asia/Singapore')::date FROM progress_updates WHERE id='${FIR}'`));
  check("who is overdue is grouped by coach, with how late in words",
    pike.includes("PA Elm") && pike.includes("No update yet") && pike.includes("4 weeks late") && !pike.includes("PA Fir") &&
      reed.includes("PA Fir") && reed.includes(`Last update ${firDay}`) && reed.includes("4 days late"), `${pike} / ${reed}`);
  check("the overdue list fits a phone", await bothSizes(page, "overdue"));

  let drawer = await openSwimming(page, "PA Fir");
  const timeline = drawer.getByTestId("progress-timeline");
  const text = await timeline.innerText();
  check("the drawer shows the update with its status, the coach's own words, the grade and the move up",
    text.includes(`${firDay}, Coach ProgAdm Reed`) && text.includes("Shared") && text.includes("Good push off the wall.") && text.includes("gud push off the wall") &&
      text.includes("ProgAdm Glide") && text.includes("First graded,") && text.includes("Moved up to ProgAdm Marlin") && text.includes("From ProgAdm Minnow"), text);
  await button(timeline, "Edit").click();
  await timeline.getByRole("textbox").fill("Strong push off the wall.");
  await button(timeline, "Save").click();
  const edited = await until(FIR, "shared|3|gud push off the wall|Strong push off the wall.");
  check("an edit after sharing changes what the parent reads", edited === "shared|3|gud push off the wall|Strong push off the wall.", edited);
  await waitForAny(timeline.getByText("Strong push off the wall.", { exact: true }));
  await button(timeline, "Take back").click();
  await button(timeline, "Yes, take it back").click();
  const taken = await until(FIR, "taken_back|4|gud push off the wall|Strong push off the wall.");
  await waitForAny(timeline.getByText("Taken back", { exact: true }));
  check("take back asks first, then hides it from the parent", taken.startsWith("taken_back|4|"), taken);
  await button(timeline, "Share again").click();
  await button(timeline, "Share with parent").click();
  const again = await until(FIR, "shared|5|gud push off the wall|Strong push off the wall.");
  await waitForAny(button(timeline, "Take back"));
  check("share again puts it back", again.startsWith("shared|5|"), again);
  await button(timeline, "Show changes").click();
  await waitForAny(timeline.getByTestId("update-history").getByRole("listitem"));
  const history = await timeline.getByTestId("update-history").innerText();
  const order = ["Written", "Words changed and shared", "Words changed", "Taken back", "Shared again"];
  const steps = await timeline.getByTestId("update-history").getByRole("listitem").evaluateAll((els) => els.map((e) => e.querySelector("p").textContent));
  check("the changes say who did what", steps.join(",") === order.join(",") && history.includes("ProgAdm Reed,") && history.includes("ProgAdm Owner,"), history);
  check("the drawer fits a phone", await bothSizes(page, "drawer"));

  await page.evaluate(() => window.localStorage.clear());
  await loginAdmin(page, "progress-admin-viewer@swimsync.test");
  await openProgress(page);
  const review = page.getByTestId("review-queue");
  await shoot(page, "view-only");
  const viewButtons = (await review.getByRole("button").count()) + (await review.getByRole("textbox").count());
  drawer = await openSwimming(page, "PA Fir");
  const offered = await drawer.getByTestId("progress-timeline").getByRole("button").allInnerTexts();
  await page.goto(`${ADMIN}/settings/progress`, { waitUntil: "networkidle" });
  await waitForAny(toggle);
  check("an admin who can only view reads the words, the timeline and the schedule, with nothing to press",
    viewButtons === 0 && offered.join(",") === "Show changes" && (await toggle.isDisabled()) && (await toggle.getAttribute("aria-checked")) === "true" &&
      (await onTop(page.getByTestId("save-bar")).count()) === 0, `${viewButtons} ${offered.join(",")}`);

  check("no uncaught page errors", pageErrors.length === 0, pageErrors.join(" || "));
} catch (err) {
  await shoot(page, "crash").catch(() => {});
  check("the driver ran to completion", false, String(err).split("\n").slice(0, 2).join(" "));
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  if (results.length !== EXPECTED_CHECKS) console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS}`);
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
  process.exit(results.length > 0 && passed === results.length && results.length === EXPECTED_CHECKS ? 0 : 1);
}
