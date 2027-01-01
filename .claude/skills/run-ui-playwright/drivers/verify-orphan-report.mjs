// clock: pinnable

import { execSync } from "node:child_process";
import { launch, loginAdmin, sgMonthLabel, ADMIN } from "./lib.mjs";

const TENANT = "ab000000-0000-0000-7000-000000000001";
const KID_TWO = "OrphanRpt Two Lessons";
const KID_ONE = "OrphanRpt One Lesson";
const KID_TWO_ID = "ab500000-0000-0000-0000-000000000001";
const KID_ONE_ID = "ab500000-0000-0000-0000-000000000002";
const ADMIN_EMAIL = "orphan-admin@swimsync.test";
const ADMIN_UID = "ab100000-0000-0000-0000-0000000000a1";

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

function sqlAs(uid, q) {
  const script = `SET request.jwt.claims = '{"sub":"${uid}","role":"authenticated"}'; SET ROLE authenticated; ${q.replace(/\n/g, " ")}`;
  return execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -tAc ${JSON.stringify(script)}`,
    { encoding: "utf8" }
  )
    .split("\n")
    .filter((l) => l !== "SET" && l !== "")
    .join("\n")
    .trim();
}

(async () => {
  const marks = Number(
    sql(`SELECT count(*) FROM attendance WHERE student_id::text LIKE 'ab500000-%'`)
  );
  const leftovers = Number(
    sql(`SELECT count(*) FROM student_settlements WHERE student_id::text LIKE 'ab500000-%'`)
  );
  if (marks !== 3 || leftovers !== 0) {
    console.log(
      marks !== 3
        ? `FIXTURE MISSING: expected 3 OrphanRpt attendance rows, found ${marks}. Apply drivers/fixtures-orphan-report.sql.`
        : `STALE RUN: ${leftovers} OrphanRpt settlement(s) already recorded — a previous run settled the lines. Apply fixtures-orphan-report-teardown.sql, then the fixture.`
    );
    process.exit(1);
  }

  const lines = sqlAs(
    ADMIN_UID,
    `SELECT student_id::text || ':' || lessons FROM unbilled_sealed_lessons('${TENANT}') ORDER BY 1`
  ).replace(/\s+/g, ",");
  check(
    "RPC reports 2 lines (2 + 1 lessons)",
    lines === `${KID_TWO_ID}:2,${KID_ONE_ID}:1`,
    lines
  );

  const { browser, page } = await launch();
  try {
    const initialLines = page.waitForResponse(r =>
      r.url().endsWith("/rpc/unbilled_sealed_lessons") && r.request().method() === "POST" &&
      r.request().postDataJSON()?.p_tenant === TENANT && r.ok(),
      { timeout: 45000 }
    ).then(r => r.json()).catch(() => null);
    await loginAdmin(page, ADMIN_EMAIL);
    const initial = await initialLines;
    check("dashboard loaded both unbilled lines for this business",
      Array.isArray(initial) && initial.length === 2, `lines=${initial?.length}`);
    const badge = page.getByTestId("navsection-billing-badge");
    const visible = await badge.waitFor({ state: "visible", timeout: 15000 }).then(() => true).catch(() => false);
    await page.screenshot({ path: `${process.env.SHOT_DIR ?? "/tmp"}/orphan-report-menu.png` });
    check(
      "the Billing section shows the badge (2) from Home",
      visible && (await badge.count()) === 1 && (await badge.innerText()) === "2",
      `count=${await badge.count()}`
    );

    await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
    const invoices = page.locator('[data-testid="section-tabs"] a[href="/invoices"]');
    const childBadge = invoices.locator('span[title]');
    await childBadge.waitFor({ timeout: 10000 }).catch(() => {});
    check(
      "the Invoices tab carries its own badge (2)",
      (await childBadge.count()) === 1 && (await childBadge.innerText()) === "2",
      `count=${await childBadge.count()}`
    );
    await page.screenshot({ path: `${process.env.SHOT_DIR ?? "/tmp"}/orphan-report-open.png` });
    const report = page.locator('[data-testid="orphan-report"]');
    await report.waitFor({ timeout: 10000 });
    const text = await report.innerText();
    check(
      "both lines render with their counts",
      text.includes(KID_TWO) &&
        text.includes("2 billable lessons") &&
        text.includes(KID_ONE) &&
        text.includes("1 billable lesson"),
      ""
    );
    const monthLabel = sgMonthLabel(
      sql(`SELECT to_char((app_now() AT TIME ZONE 'Asia/Singapore') - INTERVAL '1 month', 'YYYY-MM')`)
    );
    check(
      `lines name the sealed month (${monthLabel})`,
      text.includes(monthLabel),
      ""
    );

    const oneLine = report.locator("li", { hasText: KID_ONE });
    await page.evaluate(() => { window.sameDocument = true; });
    await oneLine.getByRole("button", { name: "Write off", exact: true }).click();
    const gone = (line) => line.waitFor({ state: "detached", timeout: 10000 }).then(() => true).catch(() => false);
    check("Write off clears its line without a page reload", (await gone(oneLine)) && (await page.evaluate(() => window.sameDocument === true)));
    const wroteOff = sql(
      `SELECT kind || ':' || COALESCE(amount::text,'NULL') FROM student_settlements WHERE student_id = '${KID_ONE_ID}'`
    );
    check("the row is written_off with NO amount", wroteOff === "written_off:NULL", wroteOff);
    check(
      "the two-lesson line SURVIVES the other's settlement",
      (await report.locator("li", { hasText: KID_TWO }).count()) === 1
    );

    const twoLine = report.locator("li", { hasText: KID_TWO });
    await twoLine.locator("input").fill("60");
    await twoLine
      .getByRole("button", { name: "Paid outside SwimChapter", exact: true })
      .click();
    const cleared = await gone(report);
    const paid = sql(
      `SELECT kind || ':' || amount::text || ':' || settled_through::text
         FROM student_settlements WHERE student_id = '${KID_TWO_ID}'`
    );
    const d2 = sql(
      `SELECT (date_trunc('month', (app_now() AT TIME ZONE 'Asia/Singapore')) - INTERVAL '1 month' + INTERVAL '14 days')::date::text`
    );
    check(
      "the row is paid_outside, 60.00, dated at the line's LATEST lesson",
      paid === `paid_outside:60.00:${d2}`,
      paid
    );
    check("Paid outside clears the last line AND the section unmounts", cleared);
    check(
      "RPC now reports 0 lines",
      sqlAs(ADMIN_UID, `SELECT count(*) FROM unbilled_sealed_lessons('${TENANT}')`) === "0"
    );

    const settled = () => page.waitForResponse(async (r) =>
      r.url().endsWith("/rpc/unbilled_sealed_lessons") && r.ok() && (await r.json()).length === 0, { timeout: 45000 });
    const onHome = settled();
    await page.getByTestId("navsection-home").click();
    await page.waitForURL(/\/dashboard/);
    await onHome;
    await page.waitForTimeout(500);
    const menuCleared = (await badge.count()) === 0 && (await page.getByTestId("navsection-billing").count()) === 1;
    await page.getByTestId("navsection-billing").click();
    await page.waitForURL(/\/overview/);
    const onInvoices = settled();
    await invoices.click();
    await page.waitForURL(/\/invoices/);
    await onInvoices;
    await page.waitForTimeout(500);
    check(
      "both badges are gone, from the menu and the Invoices tab, once everything is settled",
      menuCleared && (await invoices.count()) === 1 && (await childBadge.count()) === 0
    );
  } finally {
    await page.screenshot({ path: `${process.env.SHOT_DIR ?? "/tmp"}/orphan-report-final.png` }).catch(() => {});
    await browser.close();
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
