// clock: pinnable
// §7.64 — ATTENDANCE MUST LAND ON THE LESSON THE COACH IS LOOKING AT.
//
// This is the one thing no unit test in this repo can reach, and the reason is
// the bug itself: it lives in the ROUTER, not in any function. Every lesson is
// marked at the same route, /(coach)/classes/[id]/attendance, distinguished
// only by `?date=`. Expo Router reuses the mounted screen when a search param
// changes, so a mount-only effect never reloads and the screen keeps the
// PREVIOUS lesson's session id while the header repaints to the new date.
//
// It reproduces ONLY on in-app navigation. A deep link (page.goto) mounts a
// fresh screen and passes cleanly, which is exactly why the existing
// verify-attendance-guard.mjs — which navigates by URL throughout — scored
// 14/14 against a build that was silently writing attendance to the wrong day.
// This driver therefore CLICKS through: Today's card, then the backlog row.
//
// What happened in production on 2026-07-26: the coach marked Sun 19 Jul from
// the Unmarked Lessons list, saw "Attendance saved.", and the two rows landed
// on the Sun 26 Jul session. 19 Jul stayed unmarked — correctly, nothing was
// written to it — while today's lesson silently acquired statuses nobody had
// entered for it. A 200 and a success toast the whole way.
//
// Setup (from repo root):
//   supabase db reset && docker restart supabase_db_SwimSync   # §7.44
//   docker exec -i supabase_db_SwimSync psql -U postgres -d postgres \
//     < .claude/skills/run-ui-playwright/drivers/fixtures-stale-screen.sql
//   cd SwimSyncApp && npx expo start --web    # :8081
//   node .claude/skills/run-ui-playwright/drivers/verify-stale-screen.mjs
//   docker exec -i supabase_db_SwimSync psql -U postgres -d postgres \
//     < .claude/skills/run-ui-playwright/drivers/fixtures-stale-screen-teardown.sql
//
// The admin panel is NOT needed — this is entirely a coach-app flow.
import os from "node:os";
import { execSync } from "node:child_process";
import { launch, loginExpo, dumpText, visibleText, tap, pressByText, pressClassButton, EXPO, untilText, settles, pollUntil, inRowOf } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

// Newlines are flattened: psql -c reads a backslash-n as the start of a
// backslash COMMAND, so a pretty-printed query dies with "syntax error at or
// near \".
function sql(q) {
  const oneLine = q.replace(/\s+/g, " ").trim();
  return execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -tAc ${JSON.stringify(oneLine)}`,
    { encoding: "utf8" }
  ).trim();
}


const CLASS_ID = "e1000000-0000-0000-7000-0000000000c1";
const CLASS_B  = "e1000000-0000-0000-0000-0000000000c2";
const TODAY = sql("SELECT app_today()");
const D_PREV = sql(`SELECT '${TODAY}'::date - 7`);

/** Statuses on one lesson, as "Name=status" pairs, ordered. The ground truth. */
function marksOn(date, classId = CLASS_ID) {
  return sql(
    `SELECT COALESCE(string_agg(s.full_name || '=' || a.status, ', ' ORDER BY s.full_name), '(none)')
       FROM lesson_sessions ls
       LEFT JOIN attendance a ON a.lesson_session_id = ls.id
       LEFT JOIN students   s ON s.id = a.student_id
      WHERE ls.class_id = '${classId}' AND ls.session_date = '${date}'`
  );
}

console.log({ CLASS_ID, TODAY, D_PREV });

const mobile = {
  viewport: { width: 420, height: 900 },
  isMobile: true,
  hasTouch: true,
  timezoneId: "Asia/Singapore",
};
const { browser } = await launch();

try {
  const ctx = await browser.newContext(mobile);
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept().catch(() => {}));
  await loginExpo(page, "coach@swimsync.test", "password123");
  // 8s, not 3s: the landing tab is now the SCHEDULE screen, which derives a
  // whole week of lessons plus the floor-scoped backlog (two lessonDatesInRange
  // passes and three queries) where the old Today screen derived one day. At 3s
  // the first press landed before the cards existed and seven checks cascaded
  // red — a race, not a regression. If this ever needs raising again, prefer
  // waiting for the control rather than adding seconds.
  await page.waitForTimeout(8000);

  let t = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/ss-1-today.png`, fullPage: true });

  check(
    "the backlog offers last week's lesson, and only that one",
    /Needs marking \(1\)/.test(t),
    t.match(/Needs marking \([0-9]+\)/)?.[0] ?? "(no backlog heading)"
  );

  // (The floor-scoped-not-week-scoped property of NEEDS MARKING is proven by
  // verify-schedule-week.mjs, which owns the week selector. It was tried here
  // first and destabilised everything downstream: this driver's subject is
  // §7.64 router reuse, and it needs the screen left exactly where it started.)

  // ── 1. Mark TODAY's lesson, from Today's card ────────────────────────────
  await pressClassButton(page, "Stale Screen Club");
  await untilText(page, "Stale One", { visible: true });
  t = await dumpText(page);
  check(
    "today's lesson opens with both children",
    /Stale One/.test(t) && /Stale Two/.test(t),
    t.includes("Stale One") ? "" : "(roster missing)"
  );

  await tap(inRowOf(page, "Stale One", "Present"), "Stale One Present");
  await tap(inRowOf(page, "Stale Two", "Present"), "Stale Two Present");
  await page.waitForTimeout(400);
  await pressByText(page, "Save Attendance");
  await pollUntil(() => marksOn(TODAY) === "Stale One=present, Stale Two=present");
  await untilText(page, "Needs marking", { visible: true });
  await page.screenshot({ path: `${SHOT}/ss-2-after-today.png`, fullPage: true });

  check(
    "today's lesson is saved as both present",
    marksOn(TODAY) === "Stale One=present, Stale Two=present",
    marksOn(TODAY)
  );

  // ── 2. Now the backlog row — SAME ROUTE, different ?date= ────────────────
  // This is the navigation that reuses the screen. Everything above exists to
  // put a resolved session id for TODAY into component state first.
  t = await dumpText(page);
  check(
    "after saving today, the backlog still lists last week's lesson",
    /Needs marking/.test(t),
    t.match(/Needs marking \([0-9]+\)/)?.[0] ?? "(backlog gone)"
  );

  await pressByText(page, "Mark");
  await settles(page, (d) => location.href.includes(`date=${d}`), D_PREV);
  await untilText(page, "Stale One", { visible: true });
  await page.waitForTimeout(1500);
  t = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/ss-3-backlog-open.png`, fullPage: true });

  // THE TELL. Pre-fix the screen never reloaded, so both children still carry
  // the Present chips from today's save. A correctly reloaded screen shows
  // last week's lesson, which has no attendance at all — nothing selected.
  const presentChips = await page.evaluate(() =>
    [...document.querySelectorAll("*")].filter(
      (e) =>
        e.children.length === 0 &&
        e.textContent.trim() === "Present" &&
        getComputedStyle(e).color === "rgb(255, 255, 255)"
    ).length
  );
  check(
    "opening last week's lesson does NOT inherit today's selections",
    presentChips === 0,
    `${presentChips} status chip(s) still selected`
  );

  // ── 3. Mark last week ABSENT, and see where it lands ─────────────────────
  await tap(inRowOf(page, "Stale One", "Absent"), "Stale One Absent");
  await tap(inRowOf(page, "Stale Two", "Absent"), "Stale Two Absent");
  await page.waitForTimeout(400);
  await pressByText(page, "Save Attendance");
  await pollUntil(() => marksOn(D_PREV) === "Stale One=absent, Stale Two=absent");
  await page.screenshot({ path: `${SHOT}/ss-4-after-prev.png`, fullPage: true });

  const prev = marksOn(D_PREV);
  const today = marksOn(TODAY);

  check(
    "last week's lesson receives the marks that were entered for it",
    prev === "Stale One=absent, Stale Two=absent",
    `${D_PREV}: ${prev}`
  );

  // The destructive half. Pre-fix this is where the damage shows: today's
  // session is flipped to absent by a save the coach made on another date.
  check(
    "TODAY'S LESSON IS UNTOUCHED by a save made on another date",
    today === "Stale One=present, Stale Two=present",
    `${TODAY}: ${today}`
  );

  // ── 4. And the backlog clears, which is what the coach came for ──────────
  await page.waitForTimeout(2000);
  // visibleText: this is a NEGATIVE assertion, so a stale mount still holding
  // the old heading would make it false-FAIL, and (worse) a stale mount that
  // had already cleared could make a real regression false-PASS.
  t = await visibleText(page);
  check(
    "the NEEDS MARKING banner clears once the lesson is really marked",
    !/Needs marking/.test(t),
    t.match(/Needs marking \([0-9]+\)/)?.[0] ?? "(cleared)"
  );

  // ══════════════ THE STATUS CHIPS AND BREAKDOWN ══════════════
  // Class A's lesson today is now fully marked (both present, above) and class
  // B's is partially marked (one of two, from the fixture). So one Today screen
  // carries a `Marked` card, a `1 of 2 marked` card and a `Not marked` backlog
  // row, which is every state a real screen can show at once.
  t = await visibleText(page);

  check(
    "a fully marked class shows the Marked chip",
    /Marked/.test(t) && /2 present/.test(t),
    (t.match(/2 students · [^\n]*/) ?? ["(no breakdown)"])[0]
  );

  check(
    "a partially marked class shows the fraction",
    /1 of 2 marked/.test(t),
    (t.match(/1 of 2 marked/) ?? ["(no fraction)"])[0]
  );

  // The status chip must NEVER be green on a class nobody is enrolled in. The
  // billing gate calls an empty roster "fully marked" — correctly, there is
  // nothing to collect — and showing that to a coach would say a class was done
  // when nobody had touched it. §7.66-adjacent; the display layer owns this.
  const seedEmpty = sql(
    `SELECT count(*) FROM classes c WHERE c.day_of_week = (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[EXTRACT(DOW FROM app_today())::int + 1]::day_of_week AND NOT EXISTS (SELECT 1 FROM student_class_enrolments e WHERE e.class_id = c.id AND e.is_active)`
  );
  check(
    "no class with an empty roster is labelled Marked",
    seedEmpty === "0" || /No students/.test(t),
    `${seedEmpty} empty class(es) running today`
  );

  // The button must go quiet ONLY when the lesson is finished. A card that stops
  // asking for marks it still needs is a lesson that never gets marked, and an
  // unmarked lesson blocks the month with no override (§8a).
  check(
    "the finished class offers Edit attendance, the unfinished one still nags",
    /Edit attendance/.test(t) && /Mark Attendance/.test(t),
    `edit=${/Edit attendance/.test(t)} mark=${/Mark Attendance/.test(t)}`
  );

  // ══════════════ THE NAVIGATION HALF ══════════════
  // Saving must return the coach to where they came FROM, not to whatever the
  // Classes stack happens to be holding. This screen lives in the Classes tab
  // (classes/_layout.tsx) but is pushed from Today too, and switching tabs
  // does not unwind that stack — so it accumulates one attendance screen per
  // lesson visited, and router.back() popped into the previous LESSON.
  //
  // The coach's report: marked the 8:45 class, pressed the back chevron,
  // marked the 9:30 class, and saving returned them to the 8:45 screen with
  // its session id still in the URL.
  check(
    "saving leaves the attendance screen entirely",
    !/\/attendance\?/.test(page.url()),
    page.url().replace(EXPO, "")
  );

  // Now the second class, from Today — this is the push that used to stack on
  // top of the first one.
  await pressClassButton(page, "Stale Screen Second");
  await untilText(page, "Second One", { visible: true });
  t = await dumpText(page);
  await page.screenshot({ path: `${SHOT}/ss-5-second-class.png`, fullPage: true });

  // "Second One/Two" are enrolled in the SECOND class alone, so their presence
  // is proof of which lesson is on screen. The class TITLE is not proof — the
  // screen navigated away from is still mounted and still in innerText.
  check(
    "the second class's own lesson opens",
    /Second One/.test(t) && /Second Two/.test(t),
    t.includes("Second One") ? "" : "(wrong class on screen)"
  );

  // ── §7.67: A PARTIALLY-MARKED LESSON MUST SAVE ──────────────────────────
  // This lesson arrives with ONE of its two children already marked (see the
  // fixture). The screen used to attach the attendance PK to those rows only,
  // so the key sets differed across the upsert body, `id` entered PostgREST's
  // column list, and the UNMARKED child was inserted with id = NULL against a
  // NOT NULL column — 23502, and the whole statement refused. The coach saw
  // only "Failed to save attendance. Please try again." and the lesson could
  // never be completed.
  check(
    "the fixture's lesson really is partially marked",
    marksOn(TODAY, CLASS_B) === "Second One=present",
    marksOn(TODAY, CLASS_B)
  );

  // Set BOTH: a correction to the marked child and a first mark for the other,
  // which is the mixed insert/update the bug needed.
  await tap(inRowOf(page, "Second One", "Absent"), "Second One Absent");
  await tap(inRowOf(page, "Second Two", "Absent"), "Second Two Absent");
  await pressByText(page, "Save Attendance");
  await pollUntil(() => marksOn(TODAY, CLASS_B) === "Second One=absent, Second Two=absent");
  await settles(page, () => !/\/attendance\?/.test(location.href));

  check(
    "completing a partially-marked lesson saves BOTH children",
    marksOn(TODAY, CLASS_B) === "Second One=absent, Second Two=absent",
    marksOn(TODAY, CLASS_B)
  );
  await page.screenshot({ path: `${SHOT}/ss-6-after-second.png`, fullPage: true });

  const landedOn = page.url().replace(EXPO, "");
  check(
    "saving the SECOND lesson does not land on the FIRST lesson's screen",
    !/\/attendance\?/.test(landedOn),
    landedOn
  );

  // And the first class's marks are still what they were — a save on class B
  // must not touch class A.
  check(
    "class A's lesson is untouched by class B's save",
    marksOn(TODAY) === "Stale One=present, Stale Two=present",
    `${TODAY} class A: ${marksOn(TODAY)}`
  );

  // ── THE CLASSES TAB MUST LAND ON THE CLASS LIST ───────────────────────────
  //
  // §7.65's other half. The attendance screen lives in the CLASSES tab's Stack
  // but is pushed from the TODAY tab, and switching tabs only hides a stack —
  // it never unwinds one. §7.65 fixed the within-stack pop; it did not empty
  // the Classes stack when the exit target is a different tab, so the stack
  // still holds one attendance screen per lesson visited and pressing Classes
  // lands the coach on the last lesson they marked instead of their class list.
  //
  // By this point in the driver we have pushed attendance for TWO different
  // classes from Today and left via the save each time — which is exactly the
  // accumulation §7.65 describes. So this is the real state, not a synthesised
  // one.
  //
  // Asserted on the URL, deliberately. The screen navigated away from stays
  // MOUNTED underneath (§7.10), so body text contains both screens and a
  // text-based negative ("Save Attendance is absent") would false-pass.
  // ⚠ pressByText, NOT `tap(page.locator('a[href="/classes"]'))`. Every mounted
  // screen carries its own tab bar, so the DOM holds several `a[href="/classes"]`
  // and React Navigation marks the inactive ones `aria-hidden="true"` — hidden,
  // but still matched. `tap()` applies `.first()` (lib.mjs) and `.first()` is a
  // hidden one, so it waits 12s for an element that will never be visible.
  // pressByText is the helper written for exactly this seam. Both hedges were
  // tried first; leaving the note so the next person skips the round trip.
  await pressByText(page, "Classes");
  await settles(page, () => /^\/classes\/?$/.test(location.pathname + location.search));
  await untilText(page, "My Classes", { visible: true });
  await pollUntil(async () => /today\s*·/i.test(await visibleText(page)));
  const classesUrl = page.url().replace(EXPO, "");
  check(
    "pressing Classes lands on the class LIST, not a leftover attendance screen",
    classesUrl === "/classes" || classesUrl === "/classes/",
    classesUrl
  );

  // ⚠ visibleText, NOT dumpText — AND THIS IS THE WHOLE POINT OF THIS DRIVER.
  // `document.body.innerText` contains the SCHEDULE screen too: React
  // Navigation leaves it mounted underneath (§7.10/§7.58), and since
  // 2026-08-08 that screen renders its own "TODAY · <date>" heading. So the
  // grouping check below would match the screen we navigated AWAY from, and the
  // Classes tab's weekday grouping could be deleted outright while this stayed
  // green forever. A driver that exists to catch one screen overlaying another
  // must not itself be fooled by one screen overlaying another.
  const classesBody = await visibleText(page);
  check(
    "the class list actually rendered",
    classesBody.includes("My Classes"),
    classesUrl
  );
  // The weekday grouping: today's group is labelled and leads the list.
  // Case-INSENSITIVE: the section header carries Tailwind's `uppercase`, and
  // Chrome's innerText reflects text-transform, so this reads "TODAY · SUNDAY"
  // rather than "Today · Sunday". Matching the literal casing false-failed.
  check(
    "today's classes are grouped under a Today heading",
    /today\s*·/i.test(classesBody),
    classesBody.replace(/\s+/g, " ").slice(0, 160)
  );

  // ⚠ THE REGRESSION THIS FIX COULD CAUSE, AND THE REASON IT IS CHECKED HERE.
  // The reset is a `tabPress` listener. If it ever fires on PROGRAMMATIC
  // navigation instead — which is what useFocusEffect or unmountOnBlur would
  // do — it swallows Today's push into the Classes stack, and "Mark
  // Attendance" becomes a dead tap that dumps the coach on the class list.
  // That is the single most frequent action in the product.
  // "Schedule", not "Today" — the coach's landing tab was renamed 2026-08-08.
  // pressByText matches leaf text EXACTLY, so the screen's own "TODAY · Sat,
  // 8 Aug" heading cannot collide with it, and "Schedule" is unique to the tab.
  await pressByText(page, "Schedule");
  await untilText(page, "Edit attendance", { visible: true });
  // pressClassButton, not pressByText("Mark Attendance") — by this point both
  // lessons are marked, so the button reads "Edit attendance" and a literal
  // match finds nothing. This helper accepts either label.
  await pressClassButton(page, "Stale Screen Club");
  await settles(page, () => /\/classes\/[^/]+\/attendance/.test(location.pathname));
  const pushedUrl = page.url().replace(EXPO, "");
  check(
    "the tab reset does NOT swallow Schedule's push into the attendance screen",
    /\/classes\/[^/]+\/attendance/.test(pushedUrl),
    pushedUrl
  );
} catch (e) {
  // ⚠ §7.79 — THIS DRIVER SWALLOWED ITS OWN CRASH AND REPORTED GREEN.
  // `finally` reached `process.exit(0)` before the exception could surface, so
  // when four checks appended at the end of the try block threw on their first
  // line, the run still printed "18/18 checks passed" and exited 0. The checks
  // simply never entered `results`, and a count cannot report an assertion that
  // was never made. Recording the crash AS A FAILED CHECK is the structural
  // fix: the failure now has to travel through the same counter as everything
  // else. (Found 2026-08-02 while adding the Classes-tab checks below.)
  check(
    `the driver ran to completion — it crashed: ${e.message}`,
    false,
    String(e.stack ?? e).slice(0, 400)
  );
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
}
