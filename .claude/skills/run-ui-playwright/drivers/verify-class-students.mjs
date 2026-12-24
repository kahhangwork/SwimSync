// clock: pinnable

import { execSync } from "node:child_process";
import { launch, loginAdmin, ADMIN, rowIn, waitForAny } from "./lib.mjs";

const CLASS_ID = "c5000000-0000-0000-0000-0000000000C1";
const CLASS_TITLE = "ClsRoster Class";
const BEN_ID = "c5000000-0000-0000-0000-0000000000B1";
let benRemoved = false;
let benStatusBefore = null;
const ANNA_ID = "c5000000-0000-0000-0000-0000000000A1";
let levelChanged = false;
let runStart = null;
let renamed = false;

let pass = 0;
let fail = 0;

function check(label, ok, detail = "") {
  if (ok) {
    pass++;
    console.log(`  ✓ ${label}`);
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

(async () => {
  runStart = sql("SELECT clock_timestamp()"); // clock-real: audit_log.created_at is stamped by the real now(), not app_now()
  console.log("\n0. Fixture exists in the database (guards against vacuous checks)");

  const enrolled = sql(`
    SELECT string_agg(s.full_name, ',' ORDER BY s.full_name)
      FROM student_class_enrolments e JOIN students s ON s.id = e.student_id
     WHERE e.class_id = '${CLASS_ID}' AND e.is_active`);
  check("two ACTIVE enrolments seeded (Anna, Ben)",
    enrolled === "ClsRoster Anna,ClsRoster Ben", `got "${enrolled}"`);

  const closed = sql(`
    SELECT string_agg(s.full_name, ',')
      FROM student_class_enrolments e JOIN students s ON s.id = e.student_id
     WHERE e.class_id = '${CLASS_ID}' AND NOT e.is_active`);
  check("a CLOSED enrolment exists (Chloe) — the is_active control",
    closed === "ClsRoster Chloe", `got "${closed}"`);

  const upcoming = sql(`
    SELECT string_agg(s.full_name, ',')
      FROM trial_bookings tb JOIN students s ON s.id = tb.student_id
     WHERE tb.class_id = '${CLASS_ID}' AND tb.cancelled_at IS NULL
       AND tb.session_date >= app_today()`);
  check("one UPCOMING live trial exists (Dev)",
    upcoming === "ClsRoster Dev", `got "${upcoming}"`);

  const past = sql(`
    SELECT string_agg(s.full_name, ',')
      FROM trial_bookings tb JOIN students s ON s.id = tb.student_id
     WHERE tb.class_id = '${CLASS_ID}' AND tb.cancelled_at IS NULL
       AND tb.session_date < app_today()`);
  check("a PAST trial exists (Eve) — the date control",
    past === "ClsRoster Eve", `got "${past}"`);

  const cancelled = sql(`
    SELECT string_agg(s.full_name, ',')
      FROM trial_bookings tb JOIN students s ON s.id = tb.student_id
     WHERE tb.class_id = '${CLASS_ID}' AND tb.cancelled_at IS NOT NULL
       AND tb.session_date >= app_today()`);
  check("a CANCELLED but future-dated trial exists (Finn) — the cancel control",
    cancelled === "ClsRoster Finn", `got "${cancelled}"`);

  const level = sql(`
    SELECT l.label FROM students s JOIN tenant_levels l ON l.id = s.level_id
     WHERE s.full_name = 'ClsRoster Anna'`);
  check("Anna has a level set — proves the embed resolved, not that it is empty",
    level === "ClsRoster Otter", `got "${level}"`);

  if (fail > 0) {
    console.log("\nFixture is not in place. Apply fixtures-class-students.sql first.");
    process.exit(1);
  }

  const { browser, page } = await launch();
  try {
    console.log("\n1. Classes page as the tenant admin");
    await loginAdmin(page, "coach@swimsync.test");
    await page.goto(`${ADMIN}/classes`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);

    const classTable = page.locator("table").filter({ has: page.getByRole("columnheader", { name: "Class Name" }) });
    const row = await rowIn(classTable, CLASS_TITLE);
    check("the fixture class is listed", await row.count() > 0);

    const badge = row.getByTitle(/enrolled/);
    const badgeText = (await badge.innerText()).trim();
    check('the count badge reads "2+1"', badgeText === "2+1", `got "${badgeText}"`);
    check('  … and NOT "3" (trials merged into the enrolled count)', badgeText !== "3");
    check('  … and NOT "2+3" (past + cancelled trials counted)', badgeText !== "2+3");
    check('  … and NOT "2+2" (one of past/cancelled counted)', badgeText !== "2+2");
    check('  … and NOT "3+1" (the closed enrolment counted)', badgeText !== "3+1");

    const tip = await badge.getAttribute("title");
    check('the badge tooltip spells the split out in words',
      tip === "2 enrolled + 1 trial booked", `got "${tip}"`);

    const otherClass = classTable.locator("tr", { hasText: "Saturday Beginners" });
    check("other classes still render alongside the fixture class",
      (await otherClass.count()) > 0);
    const allRows = await page.locator("tbody tr").count();
    check("the class table has every class it should (≥ 2 here)", allRows >= 2,
      `got ${allRows} rows`);

    console.log("\n2. The drawer");
    await row.getByRole("button", { name: "See students" }).click();
    const drawer = page.getByRole("dialog");
    await drawer.waitFor({ state: "visible", timeout: 8000 });
    check("the drawer opens", await drawer.isVisible());

    const text = await drawer.innerText();

    check("headed with the class name", text.includes(CLASS_TITLE));
    check('the "Enrolled (2)" heading is right', /Enrolled \(2\)/i.test(text),
      `drawer text: ${text.slice(0, 200)}`);
    check('the "Trials coming up (1)" heading is right',
      /Trials coming up \(1\)/i.test(text));

    check("Anna is listed", text.includes("ClsRoster Anna"));
    check("Ben is listed", text.includes("ClsRoster Ben"));
    check("Dev is listed under trials", text.includes("ClsRoster Dev"));

    check("Chloe (closed enrolment) is NOT listed", !text.includes("ClsRoster Chloe"));
    check("Eve (past trial) is NOT listed", !text.includes("ClsRoster Eve"));
    check("Finn (cancelled trial) is NOT listed", !text.includes("ClsRoster Finn"));

    const shown = (who) => drawer
      .getByRole("combobox", { name: `Level for ClsRoster ${who}` })
      .evaluate((el) => el.options[el.selectedIndex]?.text ?? "");
    check('Anna\'s level picker shows "ClsRoster Otter"',
      (await shown("Anna")) === "ClsRoster Otter");
    check('Ben, who has no level, shows "No level set"',
      (await shown("Ben")) === "No level set");
    check("Anna's joined date renders (4 May 2026)", text.includes("4 May 2026"));
    check("Dev's row is labelled as a trial with a date",
      /Trial on\s+\w/.test(text), `drawer text: ${text.slice(0, 400)}`);

    console.log("\n3. No add control; a menu on enrolled children only");
    const controls = await drawer.locator("button, a").allInnerTexts();
    const adders = controls.filter((t) => /assign|enroll?|delete/i.test(t));
    check("no Assign / Enrol control in the drawer",
      adders.length === 0, `found: ${JSON.stringify(adders)}`);
    const menus = await drawer.getByRole("button", { name: /^More actions for / }).count();
    check("exactly two row menus (Anna, Ben) — none on Dev's trial row",
      menus === 2, `found ${menus}`);
    check("no level picker on Dev's trial row",
      (await drawer.getByRole("combobox", { name: "Level for ClsRoster Dev" }).count()) === 0);
    await drawer.getByRole("button", { name: "More actions for ClsRoster Ben" }).click();
    const items = await page.locator("[data-row-menu] button").allInnerTexts();
    check("Ben's menu reads Rename… / Change start date… / Remove from this class…",
      JSON.stringify(items) ===
        JSON.stringify(["Rename…", "Change start date…", "Remove from this class…"]),
      `got ${JSON.stringify(items)}`);
    await page.keyboard.press("Escape");
    check("Escape closes the menu and leaves the drawer open",
      (await page.locator("[data-row-menu]").count()) === 0 && (await drawer.isVisible()));

    const trialWarning = await drawer.locator("section")
      .filter({ has: page.getByRole("heading", { name: /Trials coming up/i }) })
      .locator("p:visible").filter({ hasText: /A trial is for one lesson/i }).allInnerTexts();
    check("the trial warning explains weekly enrolment and the billing consequence",
      trialWarning.length === 1 && /weekly commitment/i.test(trialWarning[0]) &&
        /unmarked lessons block billing for the month/i.test(trialWarning[0]),
      JSON.stringify(trialWarning));

    console.log("\n3a. Set Ben's level inline");
    levelChanged = true;
    await drawer.getByRole("combobox", { name: "Level for ClsRoster Ben" })
      .selectOption({ label: "ClsRoster Otter" });
    let benLevel = "";
    for (let i = 0; i < 20 && benLevel !== "ClsRoster Otter"; i++) {
      await page.waitForTimeout(250);
      benLevel = sql(`SELECT coalesce(l.label, '') FROM students s
        LEFT JOIN tenant_levels l ON l.id = s.level_id WHERE s.id = '${BEN_ID}'`);
    }
    check("Ben's level is saved as ClsRoster Otter", benLevel === "ClsRoster Otter",
      `got "${benLevel}"`);

    console.log("\n3a'. Rename Anna");
    renamed = true;
    await drawer.getByRole("button", { name: "More actions for ClsRoster Anna" }).click();
    await page.locator("[data-row-menu]").getByRole("button", { name: "Rename…" }).click();
    const renameBox = page.locator("div.fixed.inset-0.z-50", {
      has: page.getByRole("heading", { name: "Rename ClsRoster Anna" }),
    });
    await renameBox.waitFor({ state: "visible", timeout: 5000 });
    await renameBox.getByLabel("Child's name").fill("ClsRoster Annabel");
    await renameBox.getByRole("button", { name: "Save name" }).click();
    await renameBox.waitFor({ state: "hidden", timeout: 8000 });
    await waitForAny(drawer.getByText("ClsRoster Annabel"), { timeout: 8000 }).catch(() => {});
    check("the drawer shows the new name",
      (await drawer.innerText()).includes("ClsRoster Annabel"));
    check("rename_student saved it",
      sql(`SELECT full_name FROM students WHERE id = '${ANNA_ID}'`) === "ClsRoster Annabel");

    console.log("\n3b. Remove Ben from the class");
    benStatusBefore = sql(`SELECT assignment_status FROM students WHERE id = '${BEN_ID}'`);
    await drawer.getByRole("button", { name: "More actions for ClsRoster Ben" }).click();
    await page.locator("[data-row-menu]").getByRole("button", {
      name: "Remove ClsRoster Ben from this class",
    }).click();
    const confirm = page.locator("div.fixed.inset-0.z-50", {
      has: page.getByRole("heading", { name: `Remove ClsRoster Ben from ${CLASS_TITLE}?` }),
    });
    await confirm.waitFor({ state: "visible", timeout: 5000 });
    check("the confirm dialog names Ben and the class", await confirm.isVisible());
    check("it says Ben moves to No class yet (his only class)",
      /move to No class yet/.test(await confirm.innerText()));
    benRemoved = true;
    await confirm.getByRole("button", { name: "Remove", exact: true }).click();
    await confirm.waitFor({ state: "hidden", timeout: 8000 });
    await page.waitForFunction(
      () => /Enrolled \(1\)/i.test(document.body.innerText), null, { timeout: 8000 }
    ).catch(() => {});
    const after = await page.getByRole("dialog").innerText();
    check('the drawer now reads "Enrolled (1)"', /Enrolled \(1\)/i.test(after));
    check("Ben is gone from the drawer; Anna remains",
      !after.includes("ClsRoster Ben") && after.includes("ClsRoster Annabel"));
    const benRow = sql(`
      SELECT is_active::text || ',' || (unenrolled_at IS NOT NULL)::text
        FROM student_class_enrolments
       WHERE student_id = '${BEN_ID}' AND class_id = '${CLASS_ID}'`);
    check("Ben's enrolment is CLOSED, not deleted", benRow === "false,true",
      `got "${benRow}"`);

    console.log("\n4. Closing");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    check("Esc closes the drawer", !(await page.getByRole("dialog").isVisible().catch(() => false)));
  } finally {
    await browser.close();
    if (levelChanged) {
      sql(`UPDATE students SET level_id = NULL WHERE id = '${BEN_ID}'`);
    }
    if (renamed) {
      sql(`UPDATE students SET full_name = 'ClsRoster Anna' WHERE id = '${ANNA_ID}'`);
    }
    if (benRemoved) {
      sql(`UPDATE student_class_enrolments SET is_active = TRUE, unenrolled_at = NULL
            WHERE student_id = '${BEN_ID}' AND class_id = '${CLASS_ID}'`);
      sql(`UPDATE students SET assignment_status = '${benStatusBefore}'
            WHERE id = '${BEN_ID}'`);
    }
    if (runStart && (levelChanged || renamed || benRemoved)) {
      sql(`DELETE FROM audit_log WHERE entity_id IN ('${ANNA_ID}', '${BEN_ID}')
            AND created_at >= '${runStart}'`);
    }
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
})();
