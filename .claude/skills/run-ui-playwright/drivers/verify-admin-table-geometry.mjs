// clock: pinnable

import {
  launch,
  loginAdmin,
  ADMIN,
  measureTableGeometry,
  settleForMeasurement,
  TABLE_GEOMETRY_TOLERANCE,
} from "./lib.mjs";

const ROUTES = [
  "admins",
  "attendance",
  "classes",
  "coaches",
  "credit-notes",
  "invoices",
  "levels",
  "makeups",
  "packages",
  "parents",
  "settings/class-types",
  "settings/packages",
  "students",
  "trials",
  "unassigned",
  "wages",
];

let pass = 0;
let fail = 0;
const check = (label, ok, detail = "") => {
  if (ok) { pass++; console.log(`  ✓ ${label}`); }
  else { fail++; console.log(`  ✗ ${label}${detail ? `\n      ${detail}` : ""}`); }
};

const measured = [];
const skipped = [];
const errored = [];

const { browser, page } = await launch();

try {
  console.log("\n1. Sign in as the tenant admin");
  await loginAdmin(page, "coach@swimsync.test");

  console.log(`\n2. Measure ${ROUTES.length} admin tables`);
  for (const route of ROUTES) {
    let shape = null;
    try {
      await page.goto(`${ADMIN}/${route}`, { waitUntil: "networkidle" });
      await page.waitForFunction(() => {
        const table = document.querySelector("table");
        return [...(table?.querySelectorAll("tbody tr") ?? [])].some((row) => row.cells.length > 1);
      }, null, { timeout: 10000 }).catch(() => {});
      await settleForMeasurement(page);
      shape = await measureTableGeometry(page);
    } catch (err) {
      check(
        `/${route}: the page loaded and could be measured`,
        false,
        `${err.message.split("\n")[0]} — this is a broken route, not an empty table`
      );
      errored.push([route, err.message.split("\n")[0]]);
      continue;
    }

    if (!shape) {
      skipped.push([route, "no table with a multi-cell data row (empty on this stack)"]);
      continue;
    }

    if (route === "students") {
      const expected = ["Student", "Age", "Gender", "DOB", "Level", "Parent", "Payment tag", "Package", "Left", "Expires", "Status", "Class", "Coach", "Actions"];
      check("Students shows the default columns", shape.thCount === expected.length &&
        expected.every((name) => shape.headerTexts.includes(name)), JSON.stringify(shape.headerTexts));
      const viewport = page.viewportSize();
      await page.setViewportSize({ width: 960, height: viewport.height });
      await settleForMeasurement(page);
      const edges = await page.getByRole("table").filter({ has: page.getByRole("columnheader", { name: "Student", exact: true }) }).evaluate((table) => {
        const scroller = table.parentElement;
        const row = [...table.tBodies[0].rows].find((r) => r.cells.length > 1);
        const first = row.cells[0];
        const last = row.cells[row.cells.length - 1];
        const visible = (cell) => {
          const box = cell.getBoundingClientRect();
          const x = box.left + box.width / 2;
          const y = box.top + box.height / 2;
          return cell.contains(document.elementFromPoint(x, y));
        };
        const start = first.getBoundingClientRect().left;
        const action = last.querySelector("button");
        const actions = action && !action.disabled && action.getAttribute("aria-label") === "Actions" && visible(action) && scroller.scrollLeft === 0;
        scroller.scrollLeft = scroller.scrollWidth;
        return {
          actions,
          scroll: scroller.scrollLeft,
          pinned: visible(first) && Math.abs(first.getBoundingClientRect().left - start) < 1,
        };
      });
      check("Students scrolls horizontally on a narrow laptop", edges.scroll > 0);
      check("Student stays visible at the far end", edges.pinned);
      check("Actions is reachable before scrolling", edges.actions);
      await page.screenshot({path: `${process.env.SHOT_DIR ?? "/tmp"}/students-scrolled.png`});
      await page.setViewportSize(viewport);
    }

    measured.push(route);
    console.log(`\n  ── /${route} — ${shape.thCount} columns`);

    check(
      `/${route}: the header row is not nested inside another row`,
      shape.nestedTrInThead === 0,
      `found ${shape.nestedTrInThead} <tr> inside <thead> <tr> — this is the §7.54 shape`
    );
    check(
      `/${route}: the first data row has the same number of cells as the header`,
      shape.tdCount === shape.thCount,
      `header ${shape.thCount} vs row ${shape.tdCount}: ${JSON.stringify(shape.headerTexts)}`
    );

    let worst = 0;
    let worstCol = null;
    for (const c of shape.cols) {
      if (c.tdLeft === null) continue;
      const delta = Math.abs(c.thLeft - c.tdLeft);
      if (delta > worst) { worst = delta; worstCol = c; }
    }
    check(
      `/${route}: every header sits above its own data (worst Δ ${worst}px)`,
      worst <= TABLE_GEOMETRY_TOLERANCE,
      worstCol
        ? `"${worstCol.header}" header left ${worstCol.thLeft}px, data left ${worstCol.tdLeft}px ` +
          `(tolerance ${TABLE_GEOMETRY_TOLERANCE}px — do not raise it, see lib.mjs CALIBRATION)`
        : ""
    );
    check(
      `/${route}: no column is squeezed below its own text`,
      shape.crushed.length === 0,
      `${shape.crushed.join("; ")} — give that column a min-width`
    );
  }

  console.log(
    `\n3. Coverage — ${measured.length} measured, ${skipped.length} skipped, ` +
    `${errored.length} errored`
  );
  if (errored.length) {
    console.log("  ERRORED (already counted as failures above):");
    for (const [route, why] of errored) console.log(`    · /${route} — ${why}`);
  }
  if (skipped.length) {
    console.log("  SKIPPED (nothing to measure — NOT a pass):");
    for (const [route, why] of skipped) console.log(`    · /${route} — ${why}`);
    console.log(
      "  Load the fixture that fills these tables to widen the sweep; a skip is a\n" +
      "  gap in coverage, not a clean bill of health."
    );
  }

  check(
    "the sweep measured at least one table",
    measured.length > 0,
    "ZERO tables measured — every route was skipped, so this run asserted nothing " +
      "about geometry. Exiting 0 here is the §7.100 failure mode. Check the admin server " +
      "is up and the seed/fixtures are loaded."
  );
} finally {
  await browser.close();
}

console.log(`\n${pass} passed, ${fail} failed  (${measured.length}/${ROUTES.length} tables measured)`);
process.exit(fail === 0 ? 0 : 1);
