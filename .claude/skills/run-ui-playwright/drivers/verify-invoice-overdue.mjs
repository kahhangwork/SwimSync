// clock: pinnable

import { ADMIN, EXPO, addDaysIso, launch, loginAdmin, loginExpo, rowAction, rowActionCount,
  sgLabel, sgMonthLabel, sql, tap, todaySg, visibleText, pollUntil, untilText, waitForAny, settles } from "./lib.mjs";
import { cellDetails } from "./cell-details.mjs";

const T = "da200000-0000-0000-0000-000000000001";
const ID = (n) => `da200000-0000-0000-0000-0000000000c${n}`;
const TOKEN = (n) => `da200000c0ffee00da200000c0ffee0${n}`;
const MONTH = { 1: "2026-01", 2: "2026-02", 3: "2026-03", 4: "2026-04" };
const dueOf = (n) => sql(`SELECT due_date FROM invoices WHERE id = '${ID(n)}'`);
const label = (iso) => sgLabel(iso, { day: "numeric", month: "short" });

const results = [];
const check = (label_, pass, detail = "") => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${label_}${detail ? ` — ${detail}` : ""}`);
};

const { browser, page } = await launch();
const rowOf = (p, n) => p.locator("tbody tr").filter({ hasText: sgMonthLabel(MONTH[n]) });
const tagIn = async (row, word) => (await row.getByText(word, { exact: true }).count()) > 0;

try {
  check("fixture: c3 is due today", dueOf(3) === todaySg(), `${dueOf(3)} vs ${todaySg()}`);

  await loginAdmin(page, "overdue-driver-admin@swimsync.test");
  await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await waitForAny(rowOf(page, 1));

  check("c1 reads Overdue", await tagIn(rowOf(page, 1), "Overdue"));
  check("c2 (claimed, past due) reads Claimed, not Overdue",
    (await tagIn(rowOf(page, 2), "Claimed")) && !(await tagIn(rowOf(page, 2), "Overdue")));
  check("c3 (due today) reads Outstanding, not Overdue",
    (await tagIn(rowOf(page, 3), "Outstanding")) && !(await tagIn(rowOf(page, 3), "Overdue")));
  check("c4 reads Overdue", await tagIn(rowOf(page, 4), "Overdue"));
  check("the Due column shows c1's stored date",
    (await rowOf(page, 1).getByText(label(dueOf(1)), { exact: true }).count()) === 1, label(dueOf(1)));

  const main = async (n) => (await rowOf(page, n).getByRole("button").filter({ hasText: /\S/ }).allInnerTexts())[0];
  check("the claimed invoice offers Confirm payment even though it is past due", (await main(2)) === "Confirm payment", await main(2));
  check("the invoice due today offers Mark paid", (await main(3)) === "Mark paid", await main(3));
  for (const [card, tag] of [["Overdue", "Overdue"], ["Total outstanding", null], ["Claimed, to check", "Claimed"]]) {
    const button = page.getByTestId("outstanding-cards").getByRole("button", { name: new RegExp(`^${card}`) });
    await pollUntil(async () => /S\$\d/.test(await button.innerText()), 10000);
    const wanted = Number((await button.innerText()).match(/S\$([\d,]+\.\d\d)/)[1].replace(/,/g, ""));
    await button.click();
    const net = () => page.locator("tbody tr").evaluateAll((rows) => rows.reduce((sum, r) => sum + Number((r.children[6]?.textContent ?? "").replace(/[^\d.]/g, "")), 0));
    await pollUntil(async () => Math.abs((await net()) - wanted) < 0.005, 10000);
    const off = tag ? (await page.locator("tbody tr").count()) - (await page.locator("tbody").getByText(tag, { exact: true }).count()) : 0;
    check(`${card}: the rows behind the card add up to it`, (await button.getAttribute("aria-pressed")) === "true" && wanted > 0 && Math.abs((await net()) - wanted) < 0.005 && off === 0, `${await net()} vs ${wanted}, ${off} other`);
    if (tag === "Claimed") await button.click();
  }

  await page.goto(`${ADMIN}/invoices?status=overdue`, { waitUntil: "networkidle" });
  await waitForAny(rowOf(page, 1));
  await rowOf(page, 3).waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
  check("opened with ?status=overdue, the list shows only overdue invoices",
    (await rowOf(page, 1).count()) === 1 && (await rowOf(page, 4).count()) === 1 &&
      (await rowOf(page, 2).count()) === 0 && (await rowOf(page, 3).count()) === 0);

  await page.goto(`${ADMIN}/settings/invoices`, { waitUntil: "networkidle" });
  const days = page.locator("#payment-days");
  await days.waitFor();
  check("Days to pay shows the default 14", (await days.inputValue()) === "14", await days.inputValue());
  await days.fill("21");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByTestId("save-bar").getByText("Saved", { exact: true }).waitFor();
  check("Days to pay: no refusal shown", (await page.getByTestId("save-bar").getByRole("alert").count()) === 0);
  check("Days to pay: stored 21 (guard_tenant_columns let billing edit through)",
    sql(`SELECT invoice_payment_days FROM tenants WHERE id = '${T}'`) === "21");
  await page.reload({ waitUntil: "networkidle" });
  await settles(page, () => document.querySelector("#payment-days")?.value === "21");
  check("Days to pay: 21 survives a reload", (await page.locator("#payment-days").inputValue()) === "21");
  check("Days to pay: existing due dates did not move (D2)", dueOf(3) === todaySg());

  await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await waitForAny(rowOf(page, 1));
  const newDue = addDaysIso(todaySg(), 30);
  const oldDue = dueOf(1);
  await (await rowAction(rowOf(page, 1), "Change due date")).click();
  await page.waitForTimeout(500);
  check("the Change due date modal opens", await page.getByText("New due date").isVisible());
  await page.locator("#new-due-date").fill(newDue);
  await page.locator("#due-date-reason").fill("driver: family asked");
  await page.getByRole("button", { name: "Save due date" }).click();
  await pollUntil(() => dueOf(1) === newDue);
  await waitForAny(rowOf(page, 1).getByText(label(newDue), { exact: true }), { timeout: 30000 }).catch(() => {});
  check("the DB due date moved", dueOf(1) === newDue, `${dueOf(1)} vs ${newDue}`);
  check("one audit row, old → new, with the reason",
    sql(`SELECT old_due_date || '>' || new_due_date || '|' || reason FROM invoice_due_date_changes
          WHERE invoice_id = '${ID(1)}'`) === `${oldDue}>${newDue}|driver: family asked`);
  check("after the refetch c1 reads Outstanding",
    (await tagIn(rowOf(page, 1), "Outstanding")) && !(await tagIn(rowOf(page, 1), "Overdue")));
  check("…and its Due cell shows the new date",
    (await rowOf(page, 1).getByText(label(newDue), { exact: true }).count()) === 1, label(newDue));
  const trail = `${label(oldDue)} → ${label(newDue)} by Overdue Driver Admin — driver: family asked`;
  const moved = await cellDetails(rowOf(page, 1));
  check("…with the move in the row details", moved.includes(trail), `${moved} vs ${trail}`);

  await page.goto(`${ADMIN}/dashboard`, { waitUntil: "networkidle" });
  const overdueTodo = page.getByTestId("todo-overdue");
  await waitForAny(overdueTodo);
  check("dashboard: the to-do list says 1 invoice is overdue",
    /^1\s+Invoice overdue/.test(await overdueTodo.innerText()), await overdueTodo.innerText());

  const viewer = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await loginAdmin(viewer, "overdue-driver-viewer@swimsync.test");
  await viewer.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await waitForAny(rowOf(viewer, 4));
  check("viewer: the invoices load (c4 Overdue)", await tagIn(rowOf(viewer, 4), "Overdue"));
  check("viewer: a billing-VIEW admin still reads the move on c1",
    (await cellDetails(rowOf(viewer, 1))).includes(trail), trail);
  check("viewer: no Change due date on an outstanding row",
    (await rowActionCount(rowOf(viewer, 4), "Change due date")) === 0);
  await viewer.close();

  const parent = await browser.newPage({ viewport: { width: 420, height: 900 }, isMobile: true });
  await loginExpo(parent, "overdue-driver-parent@swimsync.test");
  await tap(parent.getByText("Billing", { exact: true }), "billing tab");
  await untilText(parent, "Overdue — was due", { visible: true });
  check("parent: the Billing tab is actually open", /\/billing/.test(parent.url()), parent.url());
  const body = await visibleText(parent);
  check("parent: c4 shows 'Overdue — was due …'", body.includes(`Overdue — was due ${label(dueOf(4))}`));
  check("parent: c3 shows 'Due <today>'", body.includes(`Due ${label(todaySg())}`));
  check("parent: c1 shows its moved date", body.includes(`Due ${label(newDue)}`));
  check("parent: exactly one invoice reads overdue (c2 is claimed, c1 moved)",
    body.split("Overdue — was due").length - 1 === 1);
  await parent.close();

  const publicText = async (n) => {
    const pub = await browser.newPage({ viewport: { width: 420, height: 900 }, isMobile: true });
    await pub.goto(`${EXPO}/invoice/${TOKEN(n)}`, { waitUntil: "domcontentloaded" });
    await settles(pub, () => /Due |was due/.test(document.body.innerText));
    const t = await visibleText(pub);
    await pub.close();
    return t;
  };
  let text = await publicText(4);
  check("public: an overdue invoice says so", text.includes(`Overdue — was due ${label(dueOf(4))}`));
  text = await publicText(2);
  check("public: a claimed invoice reads Due, never Overdue",
    text.includes(`Due ${label(dueOf(2))}`) && !text.includes("was due"),
    text.replace(/\s+/g, " ").slice(0, 300));
} catch (e) {
  console.log("ERROR", e?.message ?? e);
  results.push(false);
} finally {
  await browser.close();
}

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(passed === results.length && results.length > 0 ? 0 : 1);
