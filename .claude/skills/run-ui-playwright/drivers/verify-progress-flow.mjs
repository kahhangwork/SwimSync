// clock: pinnable
import os from "node:os";
import path from "node:path";
import {
  launch, loginAdmin, loginExpo, gotoAuthed, openParent, openChildPage, tap, onTop, waitForAny, pollUntil,
  inSheet, sheet, rowIn, visibleText, sql, ADMIN, EXPO,
} from "./lib.mjs";

for (const u of [ADMIN, EXPO]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(u).hostname)) {
    console.error(`refusing to run against a non-local URL: ${u}`);
    process.exit(2);
  }
}

const EXPECTED_CHECKS = 16;
const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const TENANT = "a7f10000-0000-0000-7000-000000000001";
const [MIA, LEO] = ["d1", "d2"].map((tail) => `a7f10000-0000-0000-0000-0000000000${tail}`);
const ROUGH = "ROUGHWORDS she kick more strong alredy";
const CHECKED = "Mia kicks much harder now. Next, breathing to the side.";
const FIXED = "Mia kicks much harder now. Next, breathing to both sides.";
const DIRECT = "Leo dives from the side on his own.";
const QUESTION = "What has improved, and what's next?";

const results = [];
const check = (label, pass, detail = "") => {
  results.push(!!pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${String(detail).replace(/\s+/g, " ").slice(0, 500)}` : ""}`);
};
const saved = (child) => sql(`
  SELECT coalesce(string_agg(status || '|' || original_words || '|' || coalesce(shared_words, 'none'), ' & ' ORDER BY written_at), '')
    FROM progress_updates WHERE student_id = '${child}'`);
const becomes = async (child, want) => {
  await pollUntil(() => saved(child) === want, 15000);
  return saved(child) === want;
};

const coach = await launch({ mobile: true });
const parent = await launch({ mobile: true });
const admin = await launch();
admin.page.setDefaultTimeout(15000);
const shot = (page, name) => page.screenshot({ path: path.join(SHOT, `progress-flow-${name}.png`) });
const shown = (page, words) =>
  waitForAny(page.getByText(words, { exact: true }), { timeout: 15000 }).then(() => true, () => false);

const answers = [];
await parent.page.route(/\/rest\/v1\//, async (route) => {
  const got = await route.fetch().then(async (response) => ({ response, body: await response.text() }), () => null);
  if (got) answers.push({ url: new URL(route.request().url()).pathname, body: got.body });
  await (got ? route.fulfill(got) : route.abort()).catch(() => {});
});

async function write(page, child, words, button) {
  await gotoAuthed(page, `${EXPO}/students`);
  const row = onTop(page.getByRole("button", { name: new RegExp(`^${child}`) }));
  await waitForAny(row);
  await tap(row, child);
  const open = onTop(page.getByRole("button", { name: "Write update", exact: true }));
  await waitForAny(open);
  await tap(open, "Write update");
  const box = sheet(page).getByLabel(QUESTION);
  await waitForAny(box);
  await box.fill(words);
  await tap(inSheet(page, button), button);
}
const progress = () => onTop(parent.page.getByTestId("child-progress"));
async function parentReads(name) {
  await parent.page.goto(`${EXPO}/home`, { waitUntil: "domcontentloaded" });
  await openChildPage(parent.page, name);
  await waitForAny(progress().getByTestId("timeline").or(progress().getByText("No updates yet.", { exact: true })));
  return progress().innerText();
}
async function parentHome() {
  const asked = parent.page.waitForResponse((r) => r.url().includes("/rpc/my_new_progress") && r.ok(), { timeout: 30000 });
  await parent.page.goto(`${EXPO}/home`, { waitUntil: "domcontentloaded" });
  await asked;
  await parent.page.waitForTimeout(1000);
  return openParent(parent.page, "Home");
}
const newLine = (name) => onTop(parent.page.getByRole("button", { name: `New update for ${name}`, exact: true }));
async function openQueue() {
  await admin.page.goto(`${ADMIN}/progress`, { waitUntil: "networkidle" });
  await waitForAny(admin.page.getByTestId("review-queue").getByRole("article").or(admin.page.getByText("Nothing to check.", { exact: true })));
}
async function openSwimming(child) {
  await admin.page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
  await (await rowIn(admin.page.locator("table"), child)).getByRole("button", { name: "Actions", exact: true }).click();
  const drawer = admin.page.getByRole("dialog", { name: child });
  await drawer.getByRole("button", { name: "Swimming", exact: true }).click();
  await waitForAny(drawer.getByTestId("progress-timeline").getByRole("listitem"));
  return drawer;
}

try {
  check("PRECONDITION: nothing has been written about either child", saved(MIA) === "" && saved(LEO) === "");

  await loginExpo(coach.page, "progress-flow-coach@swimsync.test");
  await write(coach.page, "Mia Flow", ROUGH, "Send to the school");
  check("the coach's update goes to the school, not to the parent",
    (await shown(coach.page, "With the school")) && (await becomes(MIA, `waiting|${ROUGH}|none`)), saved(MIA));

  await loginExpo(parent.page, "progress-flow-parent@swimsync.test");
  const homeBefore = await parentHome();
  const before = await parentReads("Mia");
  check("before the school checks it, the parent sees no update and no new-update line",
    before.includes("No updates yet.") && !before.includes("ROUGHWORDS") && !/New update for/.test(homeBefore), before);

  await loginAdmin(admin.page, "progress-flow-owner@swimsync.test");
  await openQueue();
  const card = admin.page.getByRole("article", { name: "Mia Flow", exact: true });
  const box = card.getByRole("textbox");
  check("the update waits for the school with the coach's own words", (await box.inputValue()) === ROUGH);
  await box.fill(CHECKED);
  await shot(admin.page, "review");
  await card.getByRole("button", { name: "Share with parent", exact: true }).click();
  check("sharing saves the school's words and keeps the coach's own", await becomes(MIA, `shared|${ROUGH}|${CHECKED}`), saved(MIA));

  await parent.page.goto(`${EXPO}/home`, { waitUntil: "domcontentloaded" });
  await waitForAny(newLine("Mia"));
  await shot(parent.page, "parent-home");
  await tap(newLine("Mia"), "New update for Mia");
  const reads1 = await shown(parent.page, CHECKED);
  const after = await progress().innerText();
  await shot(parent.page, "parent-child");
  check("the parent reads the school's words, named as from the coach", reads1 && after.includes("Coach Finn Tideway") && !after.includes("ROUGHWORDS"), after);
  const seen = () => sql(`SELECT count(*) FROM progress_update_views v JOIN progress_updates u ON u.id = v.update_id WHERE u.student_id = '${MIA}'`);
  await pollUntil(() => seen() === "1", 15000);
  const homeAfter = await parentHome();
  check("once read, the new-update line is gone", seen() === "1" && !/New update for/.test(homeAfter), homeAfter);

  await gotoAuthed(coach.page, `${EXPO}/students/${MIA}`);
  const coachSees = await shown(coach.page, CHECKED);
  const coachText = await visibleText(coach.page);
  check("the coach sees it is shared, and can no longer change it",
    coachSees && /\bShared\b/.test(coachText) && (await onTop(coach.page.getByRole("button", { name: "Change", exact: true })).count()) === 0, coachText);

  let drawer = await openSwimming("Mia Flow");
  const kept = await drawer.getByTestId("progress-timeline").innerText();
  check("the school still sees both versions", kept.includes(CHECKED) && kept.includes(ROUGH), kept);
  await drawer.getByRole("button", { name: "Edit", exact: true }).click();
  await drawer.getByRole("textbox", { name: "What the parent will read" }).fill(FIXED);
  await drawer.getByRole("button", { name: "Save", exact: true }).click();
  const edited = await becomes(MIA, `shared|${ROUGH}|${FIXED}`);
  const reworded = await parentReads("Mia");
  check("a later edit reaches the parent in place of the old words", edited && reworded.includes(FIXED) && !reworded.includes(CHECKED), reworded);

  drawer = await openSwimming("Mia Flow");
  await drawer.getByRole("button", { name: "Take back", exact: true }).click();
  await drawer.getByRole("button", { name: "Yes, take it back", exact: true }).click();
  const back = await pollUntil(() => saved(MIA).startsWith("taken_back|"), 15000).then(() => saved(MIA).startsWith("taken_back|"));
  const gone = await parentReads("Mia");
  check("taking it back removes it from the parent's page", back && gone.includes("No updates yet.") && !gone.includes(FIXED), gone);

  await loginExpo(coach.page, "progress-flow-owner@swimsync.test");
  await write(coach.page, "Leo Flow", DIRECT, "Share with parents");
  check("a coach who is also an admin shares straight away", (await shown(coach.page, "Shared with Leo's parents")) && (await becomes(LEO, `shared|${DIRECT}|${DIRECT}`)), saved(LEO));
  const leo = await parentReads("Leo");
  check("the parent reads it with nobody checking it first", leo.includes(DIRECT) && leo.includes("Coach Olive Tideway"), leo);
  await openQueue();
  check("nothing is left waiting for the school",
    (await admin.page.getByRole("article").count()) === 0 && sql(`SELECT count(*) FROM progress_updates WHERE tenant_id = '${TENANT}'`) === "2");

  const timelines = answers.filter((a) => a.url.endsWith("/student_timeline"));
  check("PROOF the parent's answers were read: one of them holds the shared words", timelines.some((a) => a.body.includes(CHECKED)), `${answers.length} answers`);
  const leaks = answers.filter((a) => a.body.includes("ROUGHWORDS"));
  check("⚠ the coach's own words never reached the parent's phone, in any answer", timelines.length > 0 && leaks.length === 0, leaks.map((a) => a.url).join(" ") || "none");
} catch (e) {
  for (const [name, { page }] of Object.entries({ coach, parent, admin })) await shot(page, `error-${name}`).catch(() => {});
  check("the driver ran to completion", false, String(e.stack ?? e));
} finally {
  for (const { browser } of [coach, parent, admin]) await browser.close();
  const passed = results.filter(Boolean).length;
  if (results.length !== EXPECTED_CHECKS) console.log(`\n✗ ran ${results.length} checks, expected ${EXPECTED_CHECKS}`);
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(results.length > 0 && results.length === EXPECTED_CHECKS && passed === results.length ? 0 : 1);
}
