// clock: pinnable

import { launch, loginAdmin, rowIn, pollUntil, sql, settles, untilText, waitForAny, ADMIN } from "./lib.mjs";
import { meterIn } from "./meter.mjs";

if (!["localhost", "127.0.0.1"].includes(new URL(ADMIN).hostname)) {
  console.error(`refusing to run against a non-local URL: ${ADMIN}`);
  process.exit(2);
}

const EXPECTED_CHECKS = 18;
const id = (n) => `c9800000-0000-0000-0000-${n.padStart(12, "0")}`;
const TENANT = id("1");
const [AMY, BEN, BEA, CAL] = [id("d1"), id("d2"), id("d3"), id("d4")];

const results = [];
const check = (name, pass, detail = "") => {
  results.push(!!pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${String(detail).replace(/\s+/g, " ").slice(0, 260)}` : ""}`);
};

const tagOf = (kid) => sql(`SELECT coalesce((SELECT payment_tag FROM student_payment_tags WHERE tenant_id='${TENANT}' AND student_id='${kid}'), 'none')`);
const history = (kid) => sql(`SELECT coalesce(string_agg((old_value->>'payment_tag')||'>'||(new_value->>'payment_tag'), ',' ORDER BY created_at), '')
  FROM audit_log WHERE tenant_id='${TENANT}' AND action='payment_tag_changed' AND entity_id='${kid}'`);
const mainText = (page) => page.locator("main").innerText();
const table = (page) => page.locator("table");
const tagSelect = (scope, kid) => scope.getByLabel(`Payment tag for ${kid}`, { exact: true });

async function openOverview(page) {
  await page.goto(`${ADMIN}/overview`, { waitUntil: "networkidle" });
  await untilText(page, "OV Ash");
}

const { browser, page } = await launch({ headless: true });
page.setDefaultTimeout(15000);
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));

try {
  check("PRECONDITION: Amy is Package from her first package, nobody else has a tag",
    `${tagOf(AMY)} ${tagOf(BEN)} ${tagOf(CAL)}` === "package none none", `${tagOf(AMY)} ${tagOf(BEN)} ${tagOf(CAL)}`);
  await loginAdmin(page, "overview-owner@swimsync.test");

  await page.goto(`${ADMIN}/invoices`, { waitUntil: "networkidle" });
  await untilText(page, "S$165.50");
  const invoices = await mainText(page);
  await openOverview(page);
  const cards = await page.getByTestId("overview-cards").innerText();
  check("Total owed on Overview equals the outstanding total on Monthly invoices",
    /S\$165\.50/.test(cards) && /S\$165\.50/.test(invoices), cards);
  check("the cards say what is overdue and how much credit is waiting",
    /Overdue\s+S\$120\.00\s+1 family/.test(cards) && cards.includes("S$15.00"), cards);

  const ash = await (await rowIn(table(page), "OV Ash")).innerText();
  const birch = await (await rowIn(table(page), "OV Birch")).innerText();
  const left = await meterIn(await rowIn(table(page), "OV Ash"));
  check("Overview draws the lessons-left bar at 1280px", left.shown && left.filled === 100, JSON.stringify(left));
  const amyTag = await tagSelect(page, "OV Amy").inputValue();
  check("a family with a package: what it owes, 10 lessons left, and the Package tag",
    ash.includes("S$45.50") && /\b10\b/.test(ash) && amyTag === "package" && ash.includes("10 left"), `${amyTag} ${ash}`);
  check("a family with two children: one row, both children, overdue and credit",
    birch.includes("OV Ben") && birch.includes("OV Bea") && /S\$120\.00\s*Overdue/.test(birch) && birch.includes("S$15.00"), birch);
  check("Cedar owes nothing, and the row says so", (await (await rowIn(table(page), "OV Cedar")).innerText()).includes("Nothing owed"));

  await tagSelect(page, "OV Ben").selectOption("package");
  await pollUntil(() => tagOf(BEN) === "package");
  await settles(page, () => /Doesn't match \(1\)/.test(document.querySelector("main").innerText));
  check("changing Ben to Package saves it, and one history line records it",
    tagOf(BEN) === "package" && history(BEN) === "monthly>package", `${tagOf(BEN)} ${history(BEN)}`);
  await page.getByRole("button", { name: "Doesn't match (1)", exact: true }).click();
  await settles(page, () => !document.querySelector("table").innerText.includes("OV Ash") && document.querySelector("table").innerText.includes("OV Ben"));
  const odd = await table(page).innerText();
  check("Doesn't match lists only Ben: tagged Package with no package",
    odd.includes("OV Ben") && !odd.includes("OV Bea") && !odd.includes("OV Cedar") && /Doesn.t match/.test(odd), odd);
  await page.reload({ waitUntil: "networkidle" });
  await untilText(page, "OV Birch");
  check("the tag is still Package after a reload", (await tagSelect(page, "OV Ben").inputValue()) === "package");

  await page.goto(`${ADMIN}/packages`, { waitUntil: "networkidle" });
  const pending = await rowIn(page.locator("div.mb-8", { has: page.getByRole("heading", { name: /^Waiting for you to confirm payment/ }) }).locator("table"), "OV Cedar");
  await pending.getByRole("button", { name: "Payment received", exact: true }).click();
  const confirm = page.locator("div.fixed.inset-0.z-50").filter({ has: page.getByRole("heading", { name: "Confirm payment received?", exact: true }) });
  await confirm.getByRole("button", { name: "Payment received", exact: true }).click();
  await pollUntil(() => sql(`SELECT status FROM parent_packages WHERE id='${id("32")}'`) === "active");
  check("confirming Cedar's first package makes Cal Package by itself",
    tagOf(CAL) === "package" && history(CAL) === "monthly>package", `${tagOf(CAL)} ${history(CAL)}`);

  await page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
  await waitForAny(table(page).filter({ hasText: "OV Bea" }));
  const headers = (await table(page).locator("thead th").allInnerTexts()).map((h) => h.replace(/[^\w ]/g, "").trim());
  const at = headers.indexOf("Payment tag");
  const cellOf = async (kid) => (await (await rowIn(table(page), kid)).evaluate((tr, i) => tr.cells[i].innerText, at)).trim();
  check("Students shows the tag just before Package", at > 0 && headers[at + 1] === "Package", headers.join(" | "));
  check("…with each child's own tag", (await cellOf("OV Bea")) === "Monthly" && (await cellOf("OV Ben")) === "Package",
    `${await cellOf("OV Bea")} / ${await cellOf("OV Ben")}`);

  const billing = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  billing.on("pageerror", (e) => pageErrors.push(e.message));
  await loginAdmin(billing, "overview-billing@swimsync.test");
  await openOverview(billing);
  const seen = await mainText(billing);
  check("Billing without Packages: amounts and tags, nothing about packages",
    seen.includes("S$165.50") && !/lessons left|Doesn.t match|Ad-hoc/i.test(seen), seen);
  await billing.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
  await waitForAny(table(billing).filter({ hasText: "OV Bea" }));
  check("…and no tag column on Students", !(await table(billing).locator("thead").innerText()).includes("Payment tag"));
  await (await rowIn(table(billing), "OV Bea")).getByRole("button", { name: /^Actions$/ }).click();
  const drawer = billing.getByRole("dialog");
  await drawer.getByRole("button", { name: "Account", exact: true }).click();
  const before = tagOf(BEA);
  await tagSelect(drawer, "OV Bea").selectOption("package");
  await pollUntil(() => tagOf(BEA) === "package");
  check("…and can still change it in the student's details",
    before === "none" && tagOf(BEA) === "package" && history(BEA) === "monthly>package", `${before} ${tagOf(BEA)} ${history(BEA)}`);
  await billing.close();

  await page.goto(`${ADMIN}/dashboard`, { waitUntil: "networkidle" });
  await settles(page, () => /S\$80\.00/.test(document.querySelector("main").innerText));
  const home = await mainText(page);
  check("Home shows S$80.00 collected of S$125.50 for the last closed month and S$45.50 still to come from 1 family, not the total owed",
    home.includes("S$80.00") && home.includes("S$125.50") && /S\$45\.50 still to come from 1 family\b/.test(home) && !home.includes("S$165.50"), home);
  check("no uncaught page errors", pageErrors.length === 0, pageErrors.join(" || "));
} catch (e) {
  check("the driver ran to completion", false, String(e.stack ?? e));
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/overview-fail.png`, fullPage: true }).catch(() => {});
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(results.length > 0 && passed === results.length && results.length === EXPECTED_CHECKS ? 0 : 1);
}
