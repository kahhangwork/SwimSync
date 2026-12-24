// clock: pinnable
import os from "node:os";
import path from "node:path";
import { launch, loginExpo, tap, onTop, untilText, visibleText, waitForAny, sheetText, closeSheet, gotoAuthed, parentLoaded, sql, EXPO } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
sql(`INSERT INTO parent_tenants (parent_id, tenant_id)
  SELECT DISTINCT ps.parent_id, s.tenant_id FROM parent_students ps JOIN students s ON s.id = ps.student_id
    JOIN parents p ON p.id = ps.parent_id JOIN auth.users u ON u.id = p.profile_id
   WHERE u.email = 'parent@swimsync.test' ON CONFLICT DO NOTHING`);

const { browser } = await launch();
const ctx = await browser.newContext({
  viewport: { width: 420, height: 900 },
  isMobile: true,
  hasTouch: true,
  timezoneId: "Asia/Singapore",
});
const page = await ctx.newPage();
page.on("dialog", (d) => d.accept());

await loginExpo(page, "parent@swimsync.test", "password123");
await gotoAuthed(page, `${EXPO}/attendance`);
await parentLoaded(page);

const results = [];
const check = (label, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

async function chipBox(name) {
  const el = onTop(page.getByRole("button", { name, exact: true }).getByText(name, { exact: true }));
  return await el.evaluate((n) => {
    let e = n;
    for (let i = 0; i < 3 && e.parentElement; i++) {
      e = e.parentElement;
      const r = e.getBoundingClientRect();
      if (r.height > 0 && e.className && String(e.className).includes("rounded")) break;
    }
    const r = e.getBoundingClientRect();
    return { h: Math.round(r.height), w: Math.round(r.width) };
  });
}

const all = await chipBox("Everyone");
const one = await chipBox("Julia");
console.log("child buttons:", { all, one });
check("'Everyone' is a normal button height, not a tall capsule", all.h > 0 && all.h < 60, `${all.h}px`);
check("a child's button is a normal height", one.h > 0 && one.h < 60, `${one.h}px`);
check("the button is wider than tall", all.w > all.h);

await tap(page.getByRole("button", { name: "Julia", exact: true }), "Julia");
await untilText(page, "They show here once the school picks a class for Julia.", { visible: true });
let text = await visibleText(page);
await page.screenshot({ path: `${SHOT}/attendance-unassigned.png`, fullPage: true });
check("a child in no class is told the school picks one", /No lessons (yet|coming up)/.test(text) && /once the school picks a class for Julia\./.test(text));
check("…and is not shown another child's lessons",
  (await onTop(page.locator('[data-testid^="next-"], [data-testid^="past-"]')).count()) === 0);

await tap(page.getByRole("button", { name: "Past", exact: true }), "Past");
await untilText(page, "No past lessons yet", { visible: true });
check("…and has no past lessons, said in words", /They show here once the coach marks them\./.test(await visibleText(page)));

await tap(page.getByRole("button", { name: "Ana", exact: true }), "Ana");
const past = onTop(page.locator('[data-testid^="past-"]'));
await waitForAny(past);
text = await visibleText(page);
await page.screenshot({ path: `${SHOT}/attendance-assigned.png`, fullPage: true });
check("a child in a class shows their marked lessons, and only theirs",
  /Saturday Beginners/.test(text) && (await past.allInnerTexts()).every((t) => /Ana,/.test(t)) && !/No past lessons yet/.test(text));

const [lastMarked] = await past.evaluateAll((rows) => rows.map((r) => r.getAttribute("data-testid")));
await tap(page.getByTestId(lastMarked), "the last lesson");
const sheet = await sheetText(page, "Attendance");
check("a past lesson says how it was marked, and by whom", /\nAttendance\n+(Present|Absent|Rained out|Cancelled|Holiday)\n/.test(sheet) && /\nClass coach\n+Coach /.test(sheet), sheet.replace(/\n/g, " | "));
await untilText(page, "Not on an invoice", { visible: true });
const priced = await sheetText(page, "Cost");
check("…and its cost: attended, last month, on no invoice",
  /\nAttendance\n+Present\n/.test(priced) && /\nCost\n+Not on an invoice\n/.test(priced), priced.replace(/\n/g, " | "));
await closeSheet(page);
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n=== ${results.length - failed}/${results.length} checks passed ===`);
process.exit(failed ? 1 : 0);
