// clock: pinnable
import os from "node:os";
import path from "node:path";
import {
  launch, loginExpo, gotoAuthed, tap, onTop, waitForAny, waitForNone, pollUntil, untilText, expectDialog, inSheet, sheet,
  visibleText, todaySg, addDaysIso, sgLabel, sql, EXPO, todayText, openCard, openWeek, saveMarks,
} from "./lib.mjs";

for (const u of [EXPO]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) {
    console.error(`refusing to run against a non-local URL: ${u}`);
    process.exit(2);
  }
}

const EXPECTED_CHECKS = 30;
const SHOT = process.env.SHOT_DIR ?? os.tmpdir();

const id = (tail) => `17000000-0000-0000-0000-0000000000${tail}`;
const TENANT = "17000000-0000-0000-0000-000000000001";
const [AVA, KAI, CHLOE, NOAH] = ["d1", "d3", "d5", "d7"].map(id);
const today = todaySg();
const ago = (days) => {
  const day = addDaysIso(today, -days);
  return sgLabel(day, { day: "numeric", month: "short", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });
};
const QUESTION = "What has improved, and what's next?";
const LAST_WORDS = "Kicks are much stronger now. Next, breathing to the side without lifting her head.";
const CHECKED = "The school checks this before Ava's parents see it.";

const results = [];
const check = (label, pass, detail = "") => {
  results.push(!!pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const updatesOf = (student) => sql(`
  SELECT coalesce(string_agg(status || ' v' || version || ': ' || original_words, ' | ' ORDER BY written_at, id), '')
    FROM progress_updates WHERE student_id = '${student}' AND written_at > app_now() - interval '1 day'`);

const { browser, page } = await launch({ mobile: true });
const shot = (name) => page.screenshot({ path: path.join(SHOT, `progress-coach-${name}.png`) });
const oneLine = (text) => text.replace(/\s+/g, " ").trim();
const button = (name) => onTop(page.getByRole("button", { name, exact: true }));
const row = (name) => onTop(page.getByRole("button", { name: new RegExp(`^${name}`) }));
const studentsTab = () => onTop(page.locator('a[href^="/students"]'));
const tabSays = (words) => pollUntil(async () => (await studentsTab().getAttribute("aria-label")) === words, 15000);
const tabNow = async () => (await studentsTab().getAttribute("aria-label")) ?? "";
const box = () => sheet(page).getByLabel(QUESTION);
const isOff = (locator) => locator.evaluate((e) => !!e.closest('[aria-disabled="true"], :disabled'));
const shown = (words) => waitForAny(page.getByText(words, { exact: true }), { timeout: 15000 }).then(() => true, () => false);
const boxGone = () => waitForNone(sheet(page), { scope: page.locator("body"), timeout: 15000 }).then(() => true, () => false);
const heightOf = async (locator) => Math.round((await locator.boundingBox())?.height ?? 0);

async function openStudents() {
  await gotoAuthed(page, `${EXPO}/students`);
  await untilText(page, ["Update due", "Dolphins", "Squad", "could not be loaded", "No children"], { visible: true });
  return visibleText(page);
}
async function openChild(name) {
  await tap(row(name), name);
  await waitForAny(page.getByTestId("timeline"), { timeout: 15000 });
  await untilText(page, "skills done", { visible: true });
  return visibleText(page);
}
async function backToStudents() {
  await tap(button("Students"), "back to Students");
  await waitForAny(page.getByLabel("Find a child"));
}
async function openBox(label) {
  await tap(button(label), label);
  await waitForAny(box());
}
const inOrder = (text, words) => words.reduce((at, w) => (at < 0 ? at : text.indexOf(w, at)), 0) >= 0;

try {
  check("PRECONDITION: nothing was written today", updatesOf(AVA) === "" && updatesOf(KAI) === "" && updatesOf(NOAH) === "");

  await loginExpo(page, "progress-coach-coach@swimsync.test");
  let text = await openStudents();
  await tabSays("Students, 4 updates due");
  check("the Students tab counts the four children due", (await tabNow()) === "Students, 4 updates due", await tabNow());
  check("due children come first, longest late on top, then everyone else, each part with its count",
    inOrder(text, ["Update due", "4 children", "Ava Sample", "4 weeks late", "Bartholomew Montgomery Sample", "No update yet", "2 weeks late",
      "Kai Sample", "4 days late", "Emma Sample", "Due today", "Everyone else", "3 children", "Chloe Sample", "Ethan Sample", "Noah Sample"]), oneLine(text).slice(0, 500));
  check("a due row has the class and the last update", text.includes(`Last update ${ago(59)}`) && /Dolphins, \w{3} 4:00 PM/.test(text));
  await shot("students");

  await page.getByLabel("Find a child").fill("noah");
  await waitForNone(page.getByText("Update due", { exact: true }), { scope: page.getByLabel("Find a child") });
  const one = await visibleText(page);
  await page.getByLabel("Find a child").fill("zed");
  check("a search covers both parts, and says when no one matches",
    one.includes("Noah Sample") && !one.includes("Ava Sample") && (await shown('No one matches "zed"')));
  await shot("no-match");
  await page.getByLabel("Find a child").fill("");

  text = await openChild("Ava Sample");
  check("a child's page has the age and class, how late, and the skills done",
    /Age 7\. Dolphins, \w{3} 4:00 PM/.test(text) && text.includes("4 weeks late") && text.includes("3 of 6 skills done"), oneLine(text).slice(0, 200));
  check("the timeline has both coaches' updates, the assessment and the move up, newest first",
    inOrder(text, [`${ago(59)}, Coach Robin Sample`, LAST_WORDS, `${ago(89)}, Coach Morgan Sample`, `${ago(118)}, Assessment`, "Torpedo Glide", "Developing to Mastered",
      "Side Breathing", "First graded, Developing", `${ago(146)}, School`, "Moved up to Dolphin", "From Seahorse", `${ago(211)}, Assessment`]), oneLine(text));
  const [writeHigh, backHigh] = [await heightOf(button("Write update")), await heightOf(button("Students"))];
  check("Write update and the way back are at least 44 px tall", writeHigh >= 44 && backHigh >= 44, `${writeHigh} and ${backHigh}`);
  await shot("child");

  await openBox("Write update");
  const sheetSays = await sheet(page).innerText();
  check("the box shows my last update, says the school checks it, and is off while empty",
    sheetSays.includes(`Your last update, ${ago(59)}`) && sheetSays.includes(LAST_WORDS) && sheetSays.includes(CHECKED) && (await isOff(inSheet(page, "Send to the school"))),
    oneLine(sheetSays));
  await shot("write");

  await box().fill("Breathes to the side now. Next, longer glides.");
  expectDialog(page, "dismiss");
  await tap(inSheet(page, "Close"), "Close");
  check("closing with typed words asks first, and staying keeps them", (await box().inputValue()) === "Breathes to the side now. Next, longer glides.");

  const SENT = "waiting v1: Breathes to the side now. Next, longer glides.";
  let status = null;
  const loseAnswer = (change = {}) => page.route("**/rest/v1/rpc/write_progress_update", async (route) => {
    const answer = await route.fetch({ postData: JSON.stringify({ ...route.request().postDataJSON(), ...change }) });
    status = answer.status();
    await route.abort();
  }, { times: 1 });
  const savedUnseen = async (change) => {
    status = null;
    await loseAnswer(change);
    await tap(inSheet(page, "Send to the school"), "Send, but the answer is lost");
    await pollUntil(() => status !== null);
    return status === 200 && updatesOf(AVA) === SENT;
  };
  check("CONTROL: a first request the server refuses does not count as saved", (await savedUnseen({ p_words: " " })) === false && status === 400 && updatesOf(AVA) === "", `HTTP ${status} · ${updatesOf(AVA) || "nothing saved"}`);
  check("the server saves the update although its answer is lost", await savedUnseen(), `HTTP ${status} · ${updatesOf(AVA)}`);
  const lost = await shown("Could not save. Check your connection and try again.");
  check("when the answer is lost the words stay and the coach is told", lost && (await box().inputValue()).startsWith("Breathes to the side"));
  await shot("write-failed");
  await tap(inSheet(page, "Send to the school"), "Send again");
  const sent = await shown("Sent to the school");
  check("sending again saves one update, not two", sent && updatesOf(AVA) === SENT, updatesOf(AVA));
  check("the page shows it as With the school, and the tab counts one fewer",
    (await shown("With the school")) && (await tabSays("Students, 3 updates due")), await tabNow());
  const lateGone = await waitForNone(page.getByText("4 weeks late", { exact: true }), { scope: button("Write update"), timeout: 15000 }).then(() => true, () => false);
  check("the child is no longer late", lateGone);
  await shot("child-waiting");

  await openBox("Change");
  const filled = await box().inputValue();
  await shot("change");
  await box().fill("Breathes to both sides now.");
  await tap(inSheet(page, "Save changes"), "Save changes");
  check("Change opens with the words filled in and saves them",
    filled === "Breathes to the side now. Next, longer glides." && (await shown("Changes saved")) && updatesOf(AVA) === "waiting v2: Breathes to both sides now.", updatesOf(AVA));

  await boxGone();
  await waitForAny(page.getByText("Breathes to both sides now.", { exact: true }));
  await openBox("Change");
  await box().fill("Too late to change this.");
  sql(`UPDATE progress_updates SET status = 'not_shared', version = version + 1 WHERE student_id = '${AVA}' AND status = 'waiting'`);
  await tap(inSheet(page, "Save changes"), "Save changes after the school checked it");
  const already = await shown("The school has already checked this update, so it can't be changed here.");
  check("once the school has checked it the coach is told, keeps the typed words, and nothing changes",
    already && (await box().inputValue()) === "Too late to change this." && updatesOf(AVA) === "not_shared v3: Breathes to both sides now.", updatesOf(AVA));
  expectDialog(page, "accept");
  await tap(inSheet(page, "Close"), "Close");
  await boxGone();
  check("the page then says Not shared, with nothing left to change", (await shown("Not shared")) && (await button("Change").count()) === 0);

  await backToStudents();
  await openChild("Kai Sample");
  await openBox("Write update");
  await box().fill("Swims a full length.");
  await tap(inSheet(page, "Send to the school"), "Send Kai's");
  await shown("With the school");
  const twoDue = await tabSays("Students, 2 updates due");
  await openBox("Change");
  expectDialog(page, "accept");
  await tap(inSheet(page, "Delete"), "Delete");
  const deleted = await shown("Update deleted");
  check("deleting an update asks first, then makes the child due again",
    twoDue && deleted && (await tabSays("Students, 3 updates due")) && (await shown("4 days late")) && updatesOf(KAI) === "deleted v2: (deleted)", `${await tabNow()} · ${updatesOf(KAI)}`);

  await backToStudents();
  await tap(row("Noah Sample"), "Noah, whose class I only shadow");
  await untilText(page, "Nothing yet.", { visible: true });
  check("a child in a class I only shadow can be read, with no Write update", (await shown("Noah Sample")) && (await button("Write update").count()) === 0);

  await gotoAuthed(page, `${EXPO}/students/${id("ff")}`);
  const plain = (await shown("This child is not in your classes")) && (await button("Write update").count()) === 0;
  await shot("not-mine");
  await backToStudents();
  check("a child who isn't mine gets a plain message, no Write update, and a way back to Students", plain && (await shown("Update due")));

  sql(`UPDATE tenants SET progress_update_every = NULL, progress_update_unit = NULL WHERE id = '${TENANT}'`);
  text = await openStudents();
  check("with the setting off it is one list and the tab has no number",
    !text.includes("Update due") && !text.includes("Everyone else") && text.includes("Ava Sample") && (await tabSays("Students")), await tabNow());
  await shot("setting-off");
  sql(`UPDATE tenants SET progress_update_every = 1, progress_update_unit = 'month' WHERE id = '${TENANT}'`);

  const broken = /\/rest\/v1\/rpc\/(coach_progress_list|coach_progress_due_count|student_timeline)/;
  await page.route(broken, (route) => route.abort());
  text = await openStudents();
  check("when Students can't load it says so, with Try again", text.includes("Your children could not be loaded") && text.includes("Try again"));
  await shot("failed");
  await gotoAuthed(page, `${EXPO}/schedule`);
  await todayText(page);
  const card = await openCard(page, id("c1"), today);
  await tap(card.getByRole("button", { name: "All present", exact: true }), "All present");
  await saveMarks(card);
  const marked = () => sql(`
    SELECT count(*) FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
     WHERE ls.class_id = '${id("c1")}' AND ls.session_date = DATE '${today}' AND a.status = 'present'`);
  await pollUntil(() => marked() === "3");
  check("Today still marks a lesson while Students is broken", marked() === "3", `${marked()} marks`);
  await openWeek(page);
  check("Week still shows today's lesson, and Find a child is gone from it",
    (await onTop(page.getByTestId(`lesson-row-${id("c1")}-${today}`)).count()) === 1 && (await onTop(page.getByLabel("Find a child")).count()) === 0);
  await shot("week");
  await tap(studentsTab(), "Students tab");
  await waitForAny(button("Try again"));
  await page.unroute(broken);
  await tap(button("Try again"), "Try again");
  check("Try again loads the list", await shown("Update due"));

  await page.setViewportSize({ width: 360, height: 740 });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  check("a 360 px phone has no sideways scroll", wide <= 360, `${wide} px`);
  await shot("students-360");
  await page.setViewportSize({ width: 420, height: 900 });

  await loginExpo(page, "progress-coach-owner@swimsync.test");
  await openStudents();
  await tap(row("Noah Sample"), "Noah, my own");
  await openBox("Write update");
  const says = await sheet(page).innerText();
  await box().fill("Dives from the side.");
  await shot("write-admin");
  await tap(inSheet(page, "Share with parents"), "Share with parents");
  check("a coach who is also an admin is told parents see it straight away, and it is shared",
    says.includes("Noah's parents see this straight away.") && (await shown("Shared with Noah's parents")) && updatesOf(NOAH) === "shared v1: Dives from the side.", updatesOf(NOAH));
  check("no other child was written about", updatesOf(CHLOE) === "" && sql(`SELECT count(*) FROM progress_updates WHERE tenant_id = '${TENANT}'`) === "7");
} catch (e) {
  check("driver ran to completion", false, String(e).split("\n")[0]);
  await shot("error").catch(() => {});
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  if (results.length !== EXPECTED_CHECKS) console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS} — a check was skipped or added`);
  console.log(`\n${passed}/${EXPECTED_CHECKS} checks passed`);
  process.exit(results.length > 0 && results.length === EXPECTED_CHECKS && passed === EXPECTED_CHECKS ? 0 : 1);
}
