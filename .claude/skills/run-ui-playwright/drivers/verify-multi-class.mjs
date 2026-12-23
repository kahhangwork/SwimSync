// clock: pinnable

import { execSync } from "node:child_process";
import { launch, loginAdmin, loginExpo, ADMIN, rowIn, openParent, onTop } from "./lib.mjs";
import { cellDetails } from "./cell-details.mjs";

const AMELIA = "c6000000-0000-0000-0000-00000000000e";
const BEN = "c6000000-0000-0000-0000-00000000000f";
const CLASH_CLASS = "c6000000-0000-0000-0000-00000000000c";
const MONDAY_CLASS = "c6000000-0000-0000-0000-00000000000a";
const PARENT_EMAIL = "multicls-parent@swimsync.test";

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

function sqlExpectError(q) {
  try {
    sql(q);
    return null;
  } catch (e) {
    return String(e.stderr ?? e.message ?? e);
  }
}

function sqlAsExpectError(profileId, q) {
  return sqlExpectError(
    `BEGIN; SET LOCAL ROLE authenticated;
     SET LOCAL "request.jwt.claims" TO '{"sub":"${profileId}","role":"authenticated"}';
     ${q}; ROLLBACK;`
  );
}

(async () => {
  const ameliaClasses = Number(
    sql(
      `SELECT count(*) FROM student_class_enrolments
        WHERE student_id = '${AMELIA}' AND is_active`
    )
  );
  const benClasses = Number(
    sql(
      `SELECT count(*) FROM student_class_enrolments
        WHERE student_id = '${BEN}' AND is_active`
    )
  );
  if (ameliaClasses !== 2 || benClasses !== 1) {
    console.error(
      `✗ FIXTURE NOT LOADED — Amelia has ${ameliaClasses} active classes (want 2), ` +
        `Ben has ${benClasses} (want 1). Apply fixtures-multi-class.sql first.`
    );
    process.exit(1);
  }
  console.log("Fixture verified: Amelia 2 classes, Ben 1.\n");

  const { browser, page } = await launch();

  try {
    console.log("Admin — Students page");
    await loginAdmin(page, "coach@swimsync.test");
    await page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);

    const ameliaRow = await rowIn(page.locator("table"), "MultiCls Amelia", { timeout: 10_000 });
    const ameliaRowText = (await ameliaRow.innerText()).replace(/\s+/g, " ");

    check(
      "Amelia's row is on the Students page",
      ameliaRowText.includes("MultiCls Amelia"),
      ameliaRowText.slice(0, 160)
    );

    const moreClasses = await cellDetails(ameliaRow);
    check(
      "Amelia's Class cell shows the first class, and the other behind +1 more (Mon, then Wed)",
      ameliaRowText.includes("Mon") && ameliaRowText.includes("+1 more") && moreClasses.includes("Wed"),
      `${ameliaRowText.slice(0, 200)} · ${moreClasses}`
    );

    const benRow = await rowIn(page.locator("table"), "MultiCls Ben");
    await ameliaRow.getByRole("button", { name: /^Actions$/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Swimming", exact: true }).click();
    await page.waitForTimeout(400);
    const ameliaChips = await page
      .locator('button[aria-label^="Remove MultiCls Amelia from"]')
      .count();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await benRow.getByRole("button", { name: /^Actions$/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Swimming", exact: true }).click();
    await page.waitForTimeout(400);
    const benChips = await page
      .locator('button[aria-label^="Remove MultiCls Ben from"]')
      .count();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    check(
      "class count is per-child (via the drawer): Amelia 2, Ben 1",
      ameliaChips === 2 && benChips === 1,
      `Amelia ${ameliaChips} -> 2, Ben ${benChips} -> 1`
    );

    const benRowText = (await benRow.innerText()).replace(/\s+/g, " ");
    check(
      "Ben, in ONE class, shows Mon and not Wed",
      benRowText.includes("Mon") && !benRowText.includes("Wed"),
      benRowText.slice(0, 160)
    );

    await ameliaRow.getByRole("button", { name: /^Actions$/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Swimming", exact: true }).click();
    await page.waitForTimeout(400);
    check(
      "an Add class control is offered in the Actions drawer",
      (await page.getByRole("button", { name: /Add class/i }).count()) > 0
    );
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);

    const coachName = sql(
      `SELECT pr.full_name FROM classes c
         JOIN coaches co ON co.id = c.coach_id
         JOIN profiles pr ON pr.id = co.profile_id
        WHERE c.id = '${MONDAY_CLASS}'`
    );
    const coachRepeats = coachName
      ? (ameliaRowText.match(new RegExp(coachName, "g")) ?? []).length
      : 0;
    check(
      "the Coach cell lists each coach once, not once per class",
      coachName !== "" && coachRepeats === 1,
      `"${coachName}" appears ${coachRepeats}x -> want exactly 1`
    );

    console.log("\nSchedule invariant");

    const clashErr = sqlExpectError(
      `INSERT INTO student_class_enrolments (student_id, class_id, is_active)
       VALUES ('${AMELIA}', '${CLASH_CLASS}', TRUE)`
    );
    check(
      "an OVERLAPPING enrolment is refused, naming the clashing class",
      !!clashErr && /clashes with/.test(clashErr) && /MultiCls Monday/.test(clashErr),
      clashErr ? clashErr.slice(0, 200) : "the insert SUCCEEDED"
    );

    const dupErr = sqlExpectError(
      `INSERT INTO student_class_enrolments (student_id, class_id, is_active)
       VALUES ('${AMELIA}', '${MONDAY_CLASS}', TRUE)`
    );
    check(
      "the SAME class twice is refused by the unique index, not the trigger",
      !!dupErr && /one_active_enrolment_per_student_class/.test(dupErr),
      dupErr ? dupErr.slice(0, 200) : "the insert SUCCEEDED"
    );

    const moveErr = sqlExpectError(
      `UPDATE classes SET day_of_week = 'monday'
        WHERE id = 'c6000000-0000-0000-0000-00000000000b'`
    );
    check(
      "moving a class onto a clashing time is refused, naming the child",
      !!moveErr && /MultiCls Amelia/.test(moveErr),
      moveErr ? moveErr.slice(0, 200) : "the update SUCCEEDED"
    );

    const renameErr = sqlExpectError(
      `UPDATE classes SET colour = 'sky'
        WHERE id = 'c6000000-0000-0000-0000-00000000000b'`
    );
    check(
      "a NON-schedule edit to the same class is allowed",
      renameErr === null,
      renameErr ? renameErr.slice(0, 160) : ""
    );
    sql(
      `UPDATE classes SET colour = NULL
        WHERE id = 'c6000000-0000-0000-0000-00000000000b'`
    );

    console.log("\nMake-ups");

    const adminUid = sql(
      `SELECT id FROM auth.users WHERE email = 'coach@swimsync.test'`
    );

    const ownClassErr = sqlAsExpectError(
      adminUid,
      `SELECT book_makeup('c6000000-0000-0000-0000-00000000000b',
                          (date_trunc('week', app_today()) + interval '9 days')::date,
                          '${AMELIA}', '${MONDAY_CLASS}')`
    );
    check(
      "⚠ a make-up into the child's OTHER class is refused",
      !!ownClassErr && /own classes/.test(ownClassErr),
      ownClassErr ? ownClassErr.slice(0, 200) : "the booking SUCCEEDED"
    );

    const noHomeErr = sqlAsExpectError(
      adminUid,
      `SELECT book_makeup('c6000000-0000-0000-0000-00000000000c',
                          (date_trunc('week', app_today()) + interval '7 days')::date,
                          '${AMELIA}', NULL)`
    );
    check(
      "a two-class child must have their home class named",
      !!noHomeErr && /more than one class/.test(noHomeErr),
      noHomeErr ? noHomeErr.slice(0, 200) : "the booking SUCCEEDED"
    );

    console.log("\nParent app — Home");
    await loginExpo(page, PARENT_EMAIL);
    await openParent(page, "Home");
    const homeText = await onTop(page.locator('[data-testid^="child-card-"]').filter({ hasText: "Amelia" })).innerText();

    check(
      "the parent's Home card names Amelia",
      /MultiCls Amelia|Amelia/.test(homeText),
      homeText.slice(0, 200)
    );

    check(
      "the Home card shows BOTH of Amelia's class days",
      /Monday/i.test(homeText) && /Wednesday/i.test(homeText),
      homeText.slice(0, 300)
    );

    console.log("\nAdmin — removing ONE class");
    await loginAdmin(page, "coach@swimsync.test");
    await page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);

    const row2 = await rowIn(page.locator("table"), "MultiCls Amelia", { timeout: 10_000 });
    await row2.getByRole("button", { name: /^Actions$/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Swimming", exact: true }).click();
    await page.waitForTimeout(400);
    await page
      .locator('button[aria-label="Remove MultiCls Amelia from MultiCls Wednesday"]')
      .click();
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: /^Remove$/ }).click();
    await page.waitForTimeout(1200);

    const leftActive = Number(
      sql(
        `SELECT count(*) FROM student_class_enrolments
          WHERE student_id = '${AMELIA}' AND is_active`
      )
    );
    check(
      "removing one class leaves the other enrolment active",
      leftActive === 1,
      `${leftActive} active -> want 1`
    );

    const status = sql(
      `SELECT assignment_status FROM students WHERE id = '${AMELIA}'`
    );
    check(
      "the child is still ASSIGNED — they are still in a class",
      status === "assigned",
      `status=${status}`
    );

    const closedWed = Number(
      sql(
        `SELECT count(*) FROM student_class_enrolments
          WHERE student_id = '${AMELIA}'
            AND class_id = 'c6000000-0000-0000-0000-00000000000b'
            AND NOT is_active AND unenrolled_at IS NOT NULL`
      )
    );
    check(
      "the removed enrolment is CLOSED, not deleted",
      closedWed === 1,
      `${closedWed} closed rows -> want 1`
    );
  } finally {
    await browser.close();
  }

  console.log(`\n${pass}/${pass + fail} checks passed`);
  if (fail > 0) process.exit(1);
})();
