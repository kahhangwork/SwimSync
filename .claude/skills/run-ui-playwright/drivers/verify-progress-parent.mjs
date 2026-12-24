// clock: pinnable

import os from "node:os";
import { launch, loginExpo, sql, EXPO, onTop, tap, waitForAny, waitForNone, visibleText, openParent, openChildPage, parentLoaded, pollUntil, todaySg, addDaysIso, sgLabel } from "./lib.mjs";

const EXPECTED_CHECKS = 32;
const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const AVA = "ae500000-0000-0000-0000-0000000000d1";
const BEN = "ae500000-0000-0000-0000-0000000000d2";
const PARENT = "progress-parent@swimsync.test";
const NEWEST = "Kicks are much stronger now. Next, breathing to the side without lifting her head.";
const OLDER = "Glides 5 metres on her own. Next, keeping her legs straight when she kicks.";
const HIDDEN = /DRAFT[A-Z]*|OLDSCHOOL/;
const TIMELINE = "**/rest/v1/rpc/student_timeline*";
const NEWS = "**/rest/v1/rpc/my_new_progress*";

const results = [];
const check = (label, pass, detail = "") => {
  results.push(!!pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};
const flat = (text) => text.replace(/\n/g, " | ").slice(0, 900);
const dayOf = (daysAgo) => {
  const iso = addDaysIso(todaySg(), -daysAgo);
  return sgLabel(iso, { day: "numeric", month: "short", ...(iso.slice(0, 4) === todaySg().slice(0, 4) ? {} : { year: "numeric" }) });
};
const seenBy = (child) =>
  sql(`SELECT coalesce(string_agg(split_part(u.shared_words, ' ', 1) || right(u.shared_words, 3), ',' ORDER BY u.written_at DESC), '')
         FROM progress_update_views v JOIN progress_updates u ON u.id = v.update_id WHERE u.student_id = '${child}'`);
const benNotes = (n) => Array.from({ length: n }, (_, i) => `Ben ${String(i + 1).padStart(2, "0")}`).join(",");
const newLine = (page, name) => page.getByRole("button", { name: `New update for ${name}`, exact: true });
const progress = (page) => onTop(page.getByTestId("child-progress"));
const inOrder = (text, ...parts) => parts.every((p, i) => text.includes(p) && (i === 0 || text.indexOf(p) > text.indexOf(parts[i - 1])));
const heightOf = async (locator) => Math.round((await onTop(locator).boundingBox())?.height ?? 0);
const shot = (page, name) => page.screenshot({ path: `${SHOT}/progress-parent-${name}.png`, fullPage: true });

const { browser, page } = await launch({ mobile: true });
const answers = [];
const reads = [];
page.on("response", (r) => {
  if (!/\/rest\/v1\//.test(r.url()) || r.request().method() === "OPTIONS") return;
  reads.push(r.text().then((body) => answers.push({ url: new URL(r.url()).pathname, body }), () => {}));
});

try {
  const states = sql(`SELECT string_agg(status || n, ',' ORDER BY status) FROM (SELECT status, count(*) n FROM progress_updates WHERE student_id = '${AVA}' GROUP BY status) x`);
  check("PRECONDITION: Ava has shared, waiting, not shared and taken back updates, and nothing is seen",
    states === "not_shared1,shared2,taken_back1,waiting1" && seenBy(AVA) === "" && seenBy(BEN) === "", states);
  check("PRECONDITION: the coach's own words differ from the shared ones",
    sql(`SELECT count(*) FROM progress_updates WHERE student_id = '${AVA}' AND status = 'shared' AND original_words LIKE 'DRAFTORIGINAL%'`) === "1");

  await loginExpo(page, PARENT);
  await openParent(page, "Home");
  await waitForAny(newLine(page, "Ava"));
  const home = await visibleText(page);
  await page.setViewportSize({ width: 420, height: 1500 });
  await shot(page, "home");
  await page.setViewportSize({ width: 420, height: 900 });
  check("Home has one line per child with something new, by short name, and none for the child who left",
    (home.match(/New update for [^\n]*/g) ?? []).length === 2 && (await onTop(newLine(page, "Ben")).count()) === 1 && !/New update for Cleo/.test(home), flat(home));
  check("Home still shows what the family owes, above the new updates", inOrder(home, "S$160.00", "New update for Ava"), flat(home));
  check("the line is easy to press", (await heightOf(newLine(page, "Ava"))) >= 44);

  await tap(newLine(page, "Ava"), "New update for Ava");
  await waitForAny(progress(page).getByText(NEWEST, { exact: true }));
  check("the line opens Ava's page", new URL(page.url()).pathname === `/home/child/${AVA}`, page.url());
  const ava = await visibleText(page);
  await page.setViewportSize({ width: 420, height: 2000 });
  await shot(page, "child");
  await page.setViewportSize({ width: 420, height: 900 });
  check("Progress sits under the skills and before the last lessons", inOrder(ava, "1 of 3 skills done", "Aeroplane Kick", "\nProgress\n", NEWEST, "Last lessons"), flat(ava));
  const part = await progress(page).innerText();
  check("the timeline is newest first: two updates, a grade, the move up, the first grades",
    inOrder(part, NEWEST, OLDER, "Developing to Mastered", "Moved up to Dolphin", "From Seahorse", "First graded, Developing"), flat(part));
  check("each update says its day and coach", inOrder(part, `${dayOf(5)}, Coach Reef`, NEWEST, `${dayOf(35)}, Coach Reef`, OLDER), flat(part));
  check("a parent sees no status tag and no Change", !/With the school|Not shared|\nShared\n|Change/.test(part), flat(part));
  const markup = await page.content();
  check("⚠ only the shared words are anywhere on the page: not the original, waiting, not shared or taken back ones",
    markup.includes(NEWEST) && markup.includes(OLDER) && !HIDDEN.test(markup), markup.match(HIDDEN)?.[0] ?? "none");
  check("the database marks exactly the two updates on screen as seen", (await pollUntil(() => seenBy(AVA) === "Kicksad.,Glidesks.", 10000)), seenBy(AVA));

  await tap(onTop(page.getByRole("button", { name: "Back", exact: true })), "Back");
  await waitForAny(newLine(page, "Ben"));
  const gone = await waitForNone(newLine(page, "Ava"), { scope: newLine(page, "Ben"), timeout: 15000 }).then(() => true, () => false);
  check("back on Home, Ava's line is gone and Ben's stays", gone);

  await tap(newLine(page, "Ben"), "New update for Ben");
  await waitForAny(progress(page).getByText("Ben note 01", { exact: true }));
  const short = await progress(page).innerText();
  check("a long history shows the newest 10 and a Show all button",
    (short.match(/Ben note \d\d/g) ?? []).length === 10 && !/Ben note 1[12]/.test(short) && /Show all/.test(short), flat(short));
  check("only the 10 on screen are marked as seen", (await pollUntil(() => seenBy(BEN) === benNotes(10), 10000)), seenBy(BEN));
  const showAll = progress(page).getByRole("button", { name: "Show all", exact: true });
  check("Show all is easy to press", (await heightOf(showAll)) >= 44);
  await page.setViewportSize({ width: 420, height: 1900 });
  await shot(page, "long");
  await page.setViewportSize({ width: 420, height: 900 });
  await tap(showAll, "Show all");
  await waitForAny(progress(page).getByText("Ben note 12", { exact: true }));
  const long = await progress(page).innerText();
  check("Show all shows all 12, and the button goes", (long.match(/Ben note \d\d/g) ?? []).length === 12 && !/Show all/.test(long), flat(long));
  check("then all 12 are marked as seen", (await pollUntil(() => seenBy(BEN) === benNotes(12), 10000)), seenBy(BEN));

  const cleo = await openChildPage(page, "Cleo");
  await waitForAny(progress(page).getByText("No updates yet.", { exact: true }));
  await shot(page, "left");
  check("a child who left, at another school, still has a working page", /No longer attending/.test(cleo), flat(cleo));
  const cleoPart = await progress(page).innerText();
  check("⚠ the old school's update is not shown there", /No updates yet\./.test(cleoPart) && !HIDDEN.test(await page.content()), flat(cleoPart));
  const homeAfter = await openParent(page, "Home");
  check("with everything opened, Home has no new-update line", !/New update for/.test(homeAfter) && /S\$160\.00/.test(homeAfter), flat(homeAfter));

  await Promise.all(reads);
  const timelines = answers.filter((a) => a.url.endsWith("/student_timeline"));
  check("⚠ no answer from the database held any hidden words, on any page",
    timelines.some((a) => a.body.includes(NEWEST)) && answers.every((a) => !HIDDEN.test(a.body)),
    `${answers.length} answers, ${timelines.length} timelines; ${answers.filter((a) => HIDDEN.test(a.body)).map((a) => a.url).join(" ") || "none"}`);

  await page.route(TIMELINE, (route) => route.abort());
  await page.goto(`${EXPO}/home/child/${AVA}`, { waitUntil: "domcontentloaded" });
  await waitForAny(progress(page).getByText("Progress could not be loaded.", { exact: true }));
  const broken = await visibleText(page);
  await page.setViewportSize({ width: 420, height: 1500 });
  await shot(page, "failed");
  await page.setViewportSize({ width: 420, height: 900 });
  check("a failed timeline is one line in its own part; the rest of the page is there",
    inOrder(broken, "Dolphins", "1 of 3 skills done", "Progress could not be loaded.", "Try again", "Last lessons") && !/This page could not be loaded|No updates yet/.test(broken), flat(broken));
  const retry = progress(page).getByRole("button", { name: "Try again", exact: true });
  check("Try again is easy to press", (await heightOf(retry)) >= 44);
  const owedBroken = await openParent(page, "Payments");
  check("⚠ with the timeline failing, Payments still shows S$160.00 and never S$0.00", /S\$160\.00/.test(owedBroken) && !/S\$0\.00/.test(owedBroken), flat(owedBroken));
  await page.unroute(TIMELINE);
  await page.goto(`${EXPO}/home/child/${AVA}`, { waitUntil: "domcontentloaded" });
  await waitForAny(progress(page).getByText(NEWEST, { exact: true }));
  let failOnce = true;
  await page.route(TIMELINE, (route) => (failOnce ? ((failOnce = false), route.abort()) : route.continue()));
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForAny(retry);
  await tap(retry, "Try again");
  check("Try again brings the timeline back", await waitForAny(progress(page).getByText(NEWEST, { exact: true }), { timeout: 15000 }).then(() => true, () => false));
  await page.unroute(TIMELINE);

  await openParent(page, "Payments");
  sql(`UPDATE progress_updates SET shared_words = 'Shared again with new words.' WHERE student_id = '${AVA}' AND shared_words LIKE 'Glides%'`);
  sql(`DELETE FROM progress_update_views WHERE update_id IN (SELECT id FROM progress_updates WHERE student_id = '${AVA}')`);
  await tap(onTop(page.locator('a[href^="/home"]')), "Home tab, back to Ava's page");
  await waitForAny(progress(page).getByText("Shared again with new words.", { exact: true }));
  check("words shared again while the parent was on another tab are marked as seen when they come back",
    await pollUntil(() => seenBy(AVA) === "Kicksad.,Sharedds.", 10000), seenBy(AVA));

  await page.route(TIMELINE, () => {});
  await page.goto(`${EXPO}/home/child/${AVA}`, { waitUntil: "domcontentloaded" });
  await waitForAny(page.getByText("Last lessons", { exact: true }));
  const hung = await visibleText(page);
  check("a timeline that never answers leaves the rest of the page working",
    /1 of 3 skills done/.test(hung) && (await onTop(page.getByLabel("Loading progress")).count()) === 1 && !/No updates yet/.test(hung), flat(hung));

  sql(`DELETE FROM progress_update_views WHERE update_id IN (SELECT id FROM progress_updates WHERE student_id = '${AVA}')`);
  for (const [how, answer] of [["fails", (route) => route.abort()], ["never answers", () => {}]]) {
    const asked = page.waitForRequest(NEWS, { timeout: 30000 }).then(() => true, () => false);
    await page.route(NEWS, answer);
    await page.goto(`${EXPO}/home`, { waitUntil: "domcontentloaded" });
    await parentLoaded(page);
    const wasAsked = await asked;
    const text = await visibleText(page);
    check(`⚠ when the new-update check ${how}, Home still shows S$160.00, not S$0.00, and no line or error`,
      wasAsked && /S\$160\.00/.test(text) && !/S\$0\.00|New update for|could not be loaded/.test(text), flat(text));
    if (how === "fails") await shot(page, "home-failed");
    await page.unroute(NEWS);
  }
  await page.goto(`${EXPO}/home`, { waitUntil: "domcontentloaded" });
  check("PROOF the two above were not empty: the line is back once the check answers",
    await waitForAny(newLine(page, "Ava"), { timeout: 30000 }).then(() => true, () => false));
  check("the invoice is untouched", sql("SELECT status::text || ' ' || net_amount FROM invoices WHERE id = 'ae500000-0000-0000-0000-0000000000f1'") === "outstanding 160.00");
} catch (e) {
  await shot(page, "FAIL").catch(() => {});
  check("the driver ran to completion", false, String(e.stack ?? e).slice(0, 600));
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  if (results.length !== EXPECTED_CHECKS) console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS}`);
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(results.length > 0 && results.length === EXPECTED_CHECKS && passed === results.length ? 0 : 1);
}
