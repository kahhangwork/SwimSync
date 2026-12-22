// clock: pinnable

import { launch, loginAdmin, ADMIN, rowIn } from "./lib.mjs";

const TOLERANCE = 2;
const EXPECTED_HEADERS = ["Order", "Level", "Note", "Skills", "Students", "Actions"];

let pass = 0;
let fail = 0;
const check = (label, ok, detail = "") => {
  if (ok) {
    pass++;
    console.log(`  ✓ ${label}`);
  } else {
    fail++;
    console.log(`  ✗ ${label}${detail ? `\n      ${detail}` : ""}`);
  }
};

const { browser, page } = await launch();

const consoleErrors = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});

try {
  console.log("\n1. Load Levels and grades as the tenant admin");
  await loginAdmin(page, "coach@swimsync.test");
  await page.goto(`${ADMIN}/levels`, { waitUntil: "networkidle" });
  await page.waitForSelector("tbody tr", { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);

  const shape = await page.evaluate(() => {
    const table = document.querySelector("table");
    const ths = [...table.querySelectorAll("thead th")];
    const firstDataRow = [...table.querySelectorAll("tbody tr")].find(
      (tr) => tr.querySelectorAll("td").length > 1
    );
    const tds = [...firstDataRow.querySelectorAll("td")];
    return {
      headerTexts: ths.map((t) => t.innerText.trim()),
      thCount: ths.length,
      tdCount: tds.length,
      nestedTrInThead: table.querySelectorAll("thead tr tr").length,
      cols: ths.map((th, i) => ({
        header: th.innerText.trim(),
        thLeft: Math.round(th.getBoundingClientRect().left),
        tdLeft: tds[i] ? Math.round(tds[i].getBoundingClientRect().left) : null,
      })),
    };
  });

  console.log("\n2. Structure");
  check(
    "the header row is not nested inside another row",
    shape.nestedTrInThead === 0,
    `found ${shape.nestedTrInThead} <tr> inside <thead> <tr>`
  );
  check("six header cells", shape.thCount === 6, `got ${shape.thCount}`);
  check(
    "the first data row has the same number of cells as the header",
    shape.tdCount === shape.thCount,
    `header ${shape.thCount} vs row ${shape.tdCount}`
  );
  check(
    `headers read ${EXPECTED_HEADERS.join(" · ")}`,
    shape.headerTexts.join("|").toLowerCase() ===
      EXPECTED_HEADERS.join("|").toLowerCase(),
    `got ${JSON.stringify(shape.headerTexts)}`
  );

  console.log("\n3. Geometry — every header sits above its own data");
  let worst = 0;
  for (const c of shape.cols) {
    if (c.tdLeft === null) continue;
    const delta = Math.abs(c.thLeft - c.tdLeft);
    worst = Math.max(worst, delta);
    check(
      `"${c.header}" aligns with its column (Δ ${delta}px)`,
      delta <= TOLERANCE,
      `header left ${c.thLeft}px, data left ${c.tdLeft}px`
    );
  }
  console.log(`  → worst offset across all columns: ${worst}px (tolerance ${TOLERANCE}px)`);

  console.log("\n4. The expanded skills row spans the whole table");
  await (await rowIn(page.locator("table"), "LvlTbl SwimSafer Silver")).getByRole("button", { name: /skills? [▸▾]/ }).click();
  await page.waitForTimeout(400);
  const span = await page.evaluate(() => {
    const table = document.querySelector("table");
    const wide = [...table.querySelectorAll("tbody tr")]
      .map((tr) => tr.querySelectorAll("td"))
      .find((tds) => tds.length === 1);
    if (!wide) return null;
    return {
      colSpan: wide[0].colSpan,
      cellWidth: Math.round(wide[0].getBoundingClientRect().width),
      tableWidth: Math.round(table.getBoundingClientRect().width),
    };
  });
  check("an expanded skills row is present", span !== null);
  if (span) {
    check("it declares colSpan=6, matching the header count", span.colSpan === 6,
      `got ${span.colSpan}`);
    check(
      `it spans the full table width (${span.cellWidth} vs ${span.tableWidth})`,
      Math.abs(span.cellWidth - span.tableWidth) <= TOLERANCE + 2
    );
  }

  const nesting = consoleErrors.filter((e) =>
    /validateDOMNesting|cannot appear as a child/i.test(e)
  );
  console.log(
    `\n5. FYI — React nesting warnings seen: ${nesting.length}` +
      ` (not asserted: React stayed silent on the broken page too)`
  );
} finally {
  await browser.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
