// clock: pinnable

import { execSync } from "node:child_process";
import { launch, loginAdmin, loginExpo, gotoAuthed, sgLabel, ADMIN, EXPO, unmarkedOnMarking, settles, untilText, pollUntil, waitForAny, tap, rowAction, todayText, pastLessons, openCard, childRow, markChild, saveMarks, saveOffered, SAVE_TEXT, openWeekDay } from "./lib.mjs";

const CLASS_A = "c7000000-0000-0000-0000-00000000000a";
const CLASS_A_TITLE = "RosterCov Lane";
const CLASS_B_TITLE = "RosterCov Second";
const SUB_EMAIL = "roster-sub@swimsync.test";
const SHADOW_EMAIL = "roster-shadow@swimsync.test";
const SEED_EMAIL = "coach@swimsync.test";
const SUB_NAME = "RosterCov Sub";
const SHADOW_NAME = "RosterCov Shadow";
const KID = "RosterCov Kid";
const GUEST = "RosterCov Guest";

let pass = 0;
let fail = 0;

function check(label, ok, detail = "") {
  if (ok) {
    pass++;
    console.log(`  ✓ ${label}${detail ? ` — ${detail}` : ""}`);
  } else {
    fail++;
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

function sql(q) {
  return execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -tAc ${JSON.stringify(
      q.replace(/\n/g, " ")
    )}`,
    { encoding: "utf8" }
  ).trim();
}

const CLASS_B = sql(`SELECT id FROM classes WHERE title = '${CLASS_B_TITLE}'`);
const PATTERN_DATE = sql(
  `SELECT (app_today() - 7)::text`
);
const MONTH = PATTERN_DATE.slice(0, 7);
const LESSON_LABEL = sgLabel(PATTERN_DATE);
const COVERED_LABEL = `${LESSON_LABEL.replace(",", "")} ${PATTERN_DATE.slice(0, 4)}`;

(async () => {
  const coaches = Number(
    sql(
      `SELECT count(*) FROM coaches WHERE profile_id::text LIKE 'c7000000-%'`
    )
  );
  if (coaches !== 2) {
    console.log(`FIXTURE MISSING: expected 2 roster coaches, found ${coaches}.`);
    console.log("Apply drivers/fixtures-coach-roster.sql first.");
    process.exit(1);
  }
  console.log(`fixture lesson: ${PATTERN_DATE} (${LESSON_LABEL}), month ${MONTH}`);

  const { browser, ctx, page } = await launch();

  async function freshLogin(email) {
    await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => window.localStorage.clear());
    await loginExpo(page, email);
    await page.waitForTimeout(2500);
  }

  async function assertIdentity(email, label) {
    await page.goto(`${EXPO}/settings`, { waitUntil: "domcontentloaded" });
    await untilText(page, email);
    const t = await page.evaluate(() => document.body.innerText);
    check(`${label} — signed in as ${email}`, t.includes(email),
      t.match(/[\w.-]+@swimsync\.test/)?.[0] ?? "no email on screen");
  }

  async function schedule() {
    await page.goto(`${EXPO}/schedule`, { waitUntil: "domcontentloaded" });
    return todayText(page);
  }

  await freshLogin(SEED_EMAIL);
  await assertIdentity(SEED_EMAIL, "0a");
  let text = await schedule();
  const backlog = async () => (await pastLessons(page)).map((l) => l.classId);
  check(
    "0 — the fixture lesson starts on the class coach's list of lessons not marked",
    (await pastLessons(page)).some((l) => l.classId === CLASS_A && l.iso === PATTERN_DATE) && /not marked/.test(text),
    text.match(/[^\n]*not marked[^\n]*/)?.[0] ?? "(no notice)"
  );

  const admin = await ctx.browser().newContext({ viewport: { width: 1280, height: 900 } });
  const ap = await admin.newPage();
  await loginAdmin(ap, SEED_EMAIL);
  await ap.goto(`${ADMIN}/substitutes`, { waitUntil: "domcontentloaded" });
  await settles(ap, (id) => !!document.querySelector(`option[value="${id}"]`), CLASS_A);

  const coveredRow = () => ap.locator("tr").filter({ hasText: CLASS_A_TITLE }).filter({ hasText: COVERED_LABEL });
  async function openCovered() {
    await ap.goto(`${ADMIN}/substitutes`, { waitUntil: "domcontentloaded" });
    await settles(ap, (id) => !!document.querySelector(`option[value="${id}"]`), CLASS_A);
    await ap.locator('input[type="month"]').fill(MONTH);
    await settles(ap, () => !document.body.innerText.includes("Loading…") &&
      /No covered lessons in this month|Total covered lessons/.test(document.body.innerText));
  }
  await openCovered();
  check(
    "0b — Substitutes opens on the covered lessons, and an uncovered lesson is not one",
    (await ap.getByLabel("Class", { exact: true }).inputValue()) === "" && (await coveredRow().count()) === 0 &&
      /No covered lessons in this month|Total covered lessons/.test(await ap.locator("body").innerText()),
    "paired with check 8b — absent here, listed there"
  );

  async function openRoster(p = ap) {
    await p.getByLabel("Class", { exact: true }).selectOption("").catch(() => {});
    await p.getByLabel("Class", { exact: true }).selectOption(CLASS_A);
    await p.locator('input[type="month"]').fill(MONTH);
    await p.waitForTimeout(2500);
  }
  await openRoster();

  let atext = await ap.locator("body").innerText();
  check("1 — the class's lessons for the month are listed", atext.includes(LESSON_LABEL), LESSON_LABEL);
  check(
    "2 — an untouched lesson names the class's own coach (the absence rule, visible)",
    /class coach/.test(await row(LESSON_LABEL).innerText()),
    "the 'class coach' hint is what says NO roster row exists"
  );

  function row(label, p = ap) {
    return p.locator("tr").filter({ hasText: label });
  }

  async function assign(label, coachName, p = ap) {
    await row(label, p)
      .getByRole("button", { name: /Assign a substitute|Change/ })
      .click();
    await p.waitForTimeout(800);
    const sel = row(label, p).locator("select");
    await sel.selectOption({ label: coachName });
    await row(label, p).getByRole("button", { name: "Save" }).click();
    await settles(p, ([l, c]) => {
      const tr = [...document.querySelectorAll("tr")].find((r) => r.innerText.includes(l));
      return !!tr && tr.innerText.includes("Covering for") && tr.innerText.includes(c);
    }, [label, coachName]);
  }

  const buttonsOf = (label) => row(label).getByRole("button").evaluateAll((buttons) =>
    buttons.map((b) => b.getAttribute("aria-label") ?? b.innerText.trim()).join(", "));
  const untouchedButtons = await buttonsOf(LESSON_LABEL);

  await assign(LESSON_LABEL, SUB_NAME);
  atext = await ap.locator("body").innerText();
  check(
    "3 — assigning a substitute says the lesson MOVED onto their marking list",
    atext.includes(SUB_NAME) && /moved onto their marking list/.test(atext),
    atext.match(/RosterCov Sub is now teaching[^.]*\./)?.[0] ?? ""
  );
  check(
    "4 — and the row now names the substitute, badged as covering",
    /Covering for/.test(atext) && atext.includes(SUB_NAME),
    "the Covering-for badge distinguishes a cover from a pinned class coach"
  );

  await rowAction(row(LESSON_LABEL), "Clear");
  const coveredButtons = await buttonsOf(LESSON_LABEL);
  await ap.keyboard.press("Escape");
  check(
    "5 — a lesson offers only a substitute, and once covered only Change and Clear: a shadow is added on the class, never here",
    untouchedButtons === "Assign a substitute" && coveredButtons === "Change, More actions, Clear",
    `untouched: ${untouchedButtons} | covered: ${coveredButtons}`
  );

  const seedCoachName = sql(
    `SELECT p.full_name FROM classes c JOIN coaches co ON co.id = c.coach_id
       JOIN profiles p ON p.id = co.profile_id WHERE c.id = '${CLASS_A}'`
  );

  await ap.goto(`${ADMIN}/classes`, { waitUntil: "domcontentloaded" });
  await untilText(ap, CLASS_A_TITLE);
  await ap
    .locator("tr")
    .filter({ hasText: CLASS_A_TITLE })
    .getByRole("button", { name: /See students/ })
    .click();
  const drawer = ap.getByRole("dialog", { name: CLASS_A_TITLE });
  const shadowSelect = drawer.locator("select").filter({ hasText: /Add a shadow/ });
  await waitForAny(shadowSelect, { timeout: 30000 }).catch(() => {});

  const offered = await shadowSelect.locator("option").allInnerTexts();
  check(
    "6 — the shadow dropdown does NOT offer the class's OWN coach",
    offered.length > 1 && !offered.includes(seedCoachName),
    `offered: ${offered.filter((o) => /RosterCov|Marcus/.test(o)).join(", ") || "(nobody named)"}`
  );

  await shadowSelect.selectOption({ label: SHADOW_NAME });
  await ap.locator('input[aria-label="Shadowing from"]').fill(PATTERN_DATE);
  await drawer.getByRole("button", { name: "Add", exact: true }).click();
  await pollUntil(() => sql(
    `SELECT count(*) FROM class_shadow_coaches WHERE class_id = '${CLASS_A}' AND effective_to IS NULL`
  ) === "1");
  await untilText(ap, "ongoing");
  atext = await ap.locator("body").innerText();
  check(
    "6b — a shadow is assigned to the CLASS and shown as ongoing",
    atext.includes(SHADOW_NAME) && /ongoing/i.test(atext),
    "dated from today; pay reads the range, visibility reads today"
  );

  const offeredAfter = await shadowSelect.locator("option").allInnerTexts();
  check(
    "6c — …and is no longer offered, so the unique index cannot be hit",
    offeredAfter.length >= 1 && !offeredAfter.includes(SHADOW_NAME),
    "one_active_shadow_per_class_coach surfaces as a raw 23505 otherwise"
  );

  const assigned = Number(
    sql(
      `SELECT count(*) FROM class_shadow_coaches
        WHERE class_id = '${CLASS_A}' AND effective_to IS NULL`
    )
  );
  check(
    "7 — …and the row really landed, dated and open-ended",
    assigned === 1,
    `${assigned} active assignment(s)`
  );

  await ap.goto(`${ADMIN}/substitutes`, { waitUntil: "domcontentloaded" });
  await settles(ap, (id) => !!document.querySelector(`option[value="${id}"]`), CLASS_A);
  await openRoster();
  await row(LESSON_LABEL).getByRole("button", { name: "More actions" }).waitFor();
  await (await rowAction(row(LESSON_LABEL), "Clear")).click();
  await untilText(ap, "is back with");
  atext = await ap.locator("body").innerText();
  const clearedRow = await row(LESSON_LABEL).innerText();
  check(
    "7b — Clear returns the lesson to the class's own coach",
    /is back with/.test(atext) && /class coach/.test(clearedRow) && !clearedRow.includes(SUB_NAME),
    clearedRow.replace(/\s+/g, " ")
  );

  const EXTRA_LABEL = sgLabel(sql(
    `SELECT ls.session_date::text FROM lesson_sessions ls
      WHERE ls.id = 'c7000000-0000-0000-0000-0000000000d1'`
  ));
  check(
    "8 — a lesson off the class's weekly pattern is badged Extra",
    atext.includes(EXTRA_LABEL) &&
      /Extra/.test(await row(EXTRA_LABEL).innerText().catch(() => "")),
    EXTRA_LABEL
  );

  await assign(LESSON_LABEL, SUB_NAME);

  await openCovered();
  const coveredText = (await coveredRow().count()) === 1 ? await coveredRow().innerText() : "";
  check(
    "8b — the covered lesson is listed with its class coach and who is teaching",
    coveredText.includes(seedCoachName) && coveredText.includes(SUB_NAME),
    coveredText.replace(/\s+/g, " ")
  );
  await ap.screenshot({ path: `${process.env.SHOT_DIR || "/tmp"}/coach-roster-covered.png` });
  await coveredRow().getByRole("button", { name: "Change" }).click();
  await row(LESSON_LABEL).getByRole("button", { name: "Save" }).waitFor();
  check(
    "8c — Change opens that lesson's class with its picker open",
    (await ap.getByLabel("Class", { exact: true }).inputValue()) === CLASS_A,
    CLASS_A_TITLE
  );
  await admin.close();

  await freshLogin(SEED_EMAIL);
  await assertIdentity(SEED_EMAIL, "16a");
  text = await schedule();
  check(
    "16 — the covered lesson has LEFT the class coach's list of lessons not marked (§7.134)",
    !(await backlog()).includes(CLASS_A),
    "paired with check 0 — an absence assertion with no positive control proves nothing"
  );
  check(
    "17 — …and the REST of their week is untouched — 'hid everything' is not a pass",
    (await backlog()).includes(CLASS_B),
    CLASS_B_TITLE
  );

  await freshLogin(SUB_EMAIL);
  await assertIdentity(SUB_EMAIL, "9");
  text = await schedule();
  check("10 — the covered lesson appears on the substitute's week", text.includes(CLASS_A_TITLE));
  check(
    "11 — …with the class TITLE rendered, not a blank card",
    text.includes(CLASS_A_TITLE) && !/Unknown class/i.test(text),
    "five of Wave 3's nine policies were invisible from the feature description"
  );

  const marking = () => page.evaluate(() => document.body.innerText);

  const card = await openCard(page, CLASS_A, PATTERN_DATE);
  await waitForAny(childRow(card, GUEST));
  let mtext = await card.innerText();
  check("12 — the enrolled child is on the substitute's roster", mtext.includes(KID));
  check(
    "13 — THE GUEST IS VISIBLE — an invisible one is a billing month that will not close",
    mtext.includes(GUEST) && /Trial/.test(mtext),
    "the engine expects the guest, the block has no override (§8i), no screen says why"
  );

  const unmarkedBefore = await unmarkedOnMarking(card);
  await markChild(card, KID, "Present");
  await markChild(card, GUEST, "Present");
  await markChild(card, GUEST, "Free trial");
  await pollUntil(async () => (await unmarkedOnMarking(card)) === 0);
  const shadowBox = card.getByRole("checkbox", { name: new RegExp(`${SHADOW_NAME} was present`) });
  const stillUnmarked = await unmarkedOnMarking(card);
  check(
    "13b — both the enrolled child and the guest can be given a status",
    stillUnmarked === 0,
    `${stillUnmarked} still unmarked — a save with any blank row is refused outright`
  );
  check(
    "13c — the marking coach is asked whether the shadow was there, by name, ticked to start with",
    mtext.includes(`${SHADOW_NAME} was present`) && (await shadowBox.getAttribute("aria-checked")) === "true",
    "the only person who knows whether the trainee turned up is the one marking"
  );

  await tap(shadowBox, `untick ${SHADOW_NAME}`);
  await page.waitForTimeout(600);

  await saveMarks(card);
  await pollUntil(() => sql(
    `SELECT (SELECT count(*) FROM session_coach_absences a
               JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
              WHERE ls.class_id = '${CLASS_A}' AND ls.session_date = DATE '${PATTERN_DATE}') = 1
        AND (SELECT count(*) FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
              WHERE ls.class_id = '${CLASS_A}' AND ls.session_date = DATE '${PATTERN_DATE}') > 0`
  ) === "t");

  const absences = Number(
    sql(
      `SELECT count(*) FROM session_coach_absences a
         JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
        WHERE ls.class_id = '${CLASS_A}' AND ls.session_date = DATE '${PATTERN_DATE}'`
    )
  );
  check(
    "14b — unticking the shadow writes an ABSENCE row, so payroll skips that lesson",
    absences === 1,
    `${absences} absence row(s) — a row means NOT there; no row means paid`
  );
  const marks = Number(
    sql(
      `SELECT count(*) FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
        WHERE ls.class_id = '${CLASS_A}' AND ls.session_date = DATE '${PATTERN_DATE}'`
    )
  );
  check(
    "14 — the substitute can SAVE attendance (attendance_write is coach_is_main_on_session)",
    marks > 0,
    `${marks} attendance row(s)`
  );

  await gotoAuthed(page, `${EXPO}/classes/${CLASS_A}/attendance?date=${PATTERN_DATE}`);
  await untilText(page, "Save: ", { visible: true });
  mtext = await marking();
  const unmarkedAfter = await unmarkedOnMarking(page);
  check(
    "15 — and the marks survive a reload",
    mtext.includes(KID) && unmarkedAfter < unmarkedBefore,
    `unmarked ${unmarkedBefore} → ${unmarkedAfter}`
  );

  await freshLogin(SHADOW_EMAIL);
  await assertIdentity(SHADOW_EMAIL, "18a");

  await schedule();
  text = await openWeekDay(page, PATTERN_DATE);
  check(
    "17b — the shadow's week shows the class they shadow",
    text.includes(CLASS_A_TITLE),
    "a shadow takes the class's recurrence, not a per-lesson row they do not have"
  );
  check(
    "17c — …and NOT the class they do not shadow",
    !text.includes(CLASS_B_TITLE),
    "the assignment is per-class, so it must not leak the coach's other classes"
  );
  await page.goto(`${EXPO}/classes/${CLASS_A}/attendance?date=${PATTERN_DATE}`, {
    waitUntil: "domcontentloaded",
  });
  await settles(page, () => /shadowing this lesson/i.test(document.body.innerText));
  mtext = await marking();
  check(
    "18 — a shadow SEES the lesson and gets no marking control",
    /shadowing this lesson/i.test(mtext) && !SAVE_TEXT.test(mtext) && !(await saveOffered(page)),
    "a roster a coach can fill in and never save is the failure `blocked` exists to prevent"
  );

  await browser.close();
  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})();
