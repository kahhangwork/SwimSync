// clock: pinnable

import os from "node:os";
import { launch, loginExpo, loginAdmin, tap, rowAction, rowIn, fieldSelect, untilText, pollUntil, ADMIN, todaySg, addDaysIso, sql, settles } from "./lib.mjs";
import { cellDetails } from "./cell-details.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const AVA = "a5c00000-0000-0000-0000-0000000005a0";
const BEN = "a5c00000-0000-0000-0000-0000000005b0";
const CAI = "a5c00000-0000-0000-0000-0000000005c0";
const AVA_PKG = "a5c00000-0000-0000-0000-00000000e0a0";
const TENANT = "a5c00000-0000-0000-0000-000000000001";

const results = [];
function check(label, cond, detail = "") {
  results.push(!!cond);
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${detail && !cond ? ` — ${detail}` : ""}`);
}
const text = (page) => page.evaluate(() => document.body.innerText);

const today = todaySg();
const t8 = addDaysIso(today, -8);

const { browser, page } = await launch({ mobile: true });

try {
  const pkg = sql(`SELECT status || '|' || start_date || '|' || expires_on || '|' || value_remaining
                     FROM parent_packages WHERE id = '${AVA_PKG}'`).split("|");
  check("precondition: Ava's own package is active", pkg[0] === "active", pkg.join("|"));
  check("precondition: its window covers the T−8 lesson (so it COULD pay Ben's too)",
    pkg[1] <= t8 && t8 <= pkg[2], `${pkg[1]}..${pkg[2]} vs ${t8}`);
  const benInWindow = sql(`SELECT count(*) FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
                             WHERE a.student_id = '${BEN}' AND a.status = 'present' AND ls.session_date = '${t8}'`);
  check("precondition: Ben's present lesson on T−8 exists, inside the window", benInWindow === "1");
  const drawn = sql(`SELECT string_agg(student_id::text, ',') FROM package_applications
                      WHERE parent_package_id = '${AVA_PKG}' AND reversed_at IS NULL`);
  check("Ava's lesson drew from her package, Ben's did not (D3)", drawn === AVA, drawn);

  await loginExpo(page, "scp-parent@swimsync.test");
  await page.waitForTimeout(2500);
  let t = await text(page);
  check("home: Ava wears 'Package · 4 left'", /Ava Scp\s*\n\s*Package · 4 left/.test(t), t.slice(0, 500));
  check("home: Ben wears 'Ad-hoc' — his sister's package is not his", /Ben Scp\s*\n\s*Ad-hoc/.test(t));

  await tap(page.getByText("Ava Scp", { exact: true }), "Ava's card");
  await untilText(page, "Ava's own", { visible: true });
  t = await text(page);
  check("Ava's profile: the package is hers, not 'shared across the family'",
    /Package — 4 lessons left · Ava's own/.test(t), t.slice(0, 600));
  await page.goBack();
  await page.waitForTimeout(2000);

  await tap(page.getByText("Billing", { exact: true }), "Billing tab");
  await untilText(page, "Packages", { visible: true });
  await tap(page.getByText("Packages", { exact: true }), "Packages tab");
  await untilText(page, "For Ava Scp only", { visible: true });
  t = await text(page);
  check("the held card says whose it is: 'For Ava Scp only'", /For Ava Scp only/.test(t));
  check("a one-child product asks 'Which child is this for?' (two children here)", /Which child is this for\?/.test(t));

  const productCard = (name) => page.getByText(name, { exact: true }).locator("xpath=..");
  await tap(productCard("SCP Shared").getByText("Request & pay", { exact: true }), "Request & pay (SCP Shared)");
  await untilText(page, "a shared package can be bought once it is used up", { visible: true });
  t = await text(page);
  check("a SHARED request is refused inline with the database's sentence (D11)",
    /This family has a one-child package that is pending or has lessons left — a shared package can be bought once it is used up\./.test(t));

  await tap(page.getByTestId("child-picker-a5c00000-0000-0000-0000-00000000d0a0").getByRole("radio", { name: "Ben Scp", exact: true }), "Ben (picker)");
  await tap(productCard("SCP One Child").getByText("Request & pay", { exact: true }), "Request & pay (SCP One Child)");
  await pollUntil(() => sql(`SELECT count(*) FROM parent_packages
                               WHERE tenant_id = '${TENANT}' AND id <> '${AVA_PKG}' AND student_id = '${BEN}'`) !== "0");
  const req = sql(`SELECT status || '|' || COALESCE(student_id::text, 'shared') FROM parent_packages
                    WHERE tenant_id = '${TENANT}' AND id <> '${AVA_PKG}' AND student_id = '${BEN}'`);
  check("the request is a pending package tied to Ben", req === `pending|${BEN}`, req);
  await page.screenshot({ path: `${SHOT}/scp-parent.png`, fullPage: true });

  await page.setViewportSize({ width: 1280, height: 900 });
  await loginAdmin(page, "scp-owner@swimsync.test");
  await page.goto(`${ADMIN}/settings/packages`, { waitUntil: "networkidle" });
  await settles(page, () => ["One child only", "Shared across siblings"].every((s) => document.body.innerText.includes(s)));
  t = await text(page);
  check("catalogue: 'Who can use it' shows both kinds",
    /Who can use it/i.test(t) && /One child only/.test(t) && /Shared across siblings/.test(t));

  await page.goto(`${ADMIN}/packages`, { waitUntil: "networkidle" });
  await settles(page, () => ["Ava Scp", "Ben Scp"].every((s) => document.body.innerText.includes(s)));
  const section = (heading) => page.getByRole("heading", { name: heading, exact: true }).locator("xpath=../..");
  const avaRow = await rowIn(section("Who holds one"), "Ava Scp");
  const avaText = await avaRow.innerText();
  check("held: the Student column names Ava alone, and the details say it is hers only",
    !/Ben Scp/.test(avaText) && /For this child only/.test(await cellDetails(avaRow)), avaText);
  const benRow = page.locator("tbody tr", { hasText: "Payment received" }).filter({ hasText: "Ben Scp" });
  check("pending: the Student column names Ben alone",
    (await benRow.count()) === 1 && !/Ava Scp/.test(await benRow.innerText()));
  await tap(await rowAction(avaRow, "Change child"), "Change child (Ava)");
  const modal = page.locator("div.fixed.inset-0");
  await modal.locator("select").selectOption({ label: "Ben Scp" });
  await tap(modal.getByRole("button", { name: "Change child", exact: true }), "confirm Change child");
  await page.waitForTimeout(1500);
  check("Change child on a used package shows the refusal inline",
    /A lesson has already drawn from this package — refund it instead\./.test(await modal.innerText().catch(() => "")));
  check("…and nothing moved", sql(`SELECT student_id FROM parent_packages WHERE id = '${AVA_PKG}'`) === AVA);
  await tap(modal.getByRole("button", { name: "Cancel", exact: true }), "close Change child");

  await tap(page.getByRole("button", { name: "Record a sale", exact: true }), "Record a sale");
  await fieldSelect(modal, "Parent").selectOption({ label: "SCP Solo Parent" });
  await fieldSelect(modal, "Package").selectOption({ label: "SCP One Child — S$150.00 (one child)" });
  await page.waitForTimeout(1500);
  check("one child at this business: 'For Cai Scp', not a question",
    /For Cai Scp/.test(await modal.innerText()) && !/Which child is this for\?/.test(await modal.innerText()));
  await tap(modal.getByRole("button", { name: "Record sale", exact: true }), "Record sale");
  await pollUntil(() => sql(`SELECT count(*) FROM parent_packages WHERE tenant_id = '${TENANT}' AND student_id = '${CAI}'`) !== "0");
  await page.waitForTimeout(1500);
  const sale = sql(`SELECT status || '|' || student_id FROM parent_packages WHERE tenant_id = '${TENANT}' AND student_id = '${CAI}'`);
  check("the sale is an active package tied to Cai", sale === `active|${CAI}`, sale);
  const keep = page.getByRole("button", { name: "Keep as ad-hoc" });
  if (await keep.count()) await tap(keep, "Keep as ad-hoc");

  await page.goto(`${ADMIN}/settings/packages`, { waitUntil: "networkidle" });
  const sharedRow = await rowIn(section("What you sell"), "SCP Shared");
  await tap(sharedRow.getByRole("button", { name: "Change", exact: true }), "Change kind (SCP Shared)");
  check("the flip says it applies to new sales only",
    /Applies to new sales only — packages already sold keep their terms\./.test(await modal.innerText()));
  await tap(modal.getByRole("button", { name: "Change", exact: true }), "confirm flip");
  await pollUntil(() => sql(`SELECT single_child FROM package_products WHERE id = 'a5c00000-0000-0000-0000-00000000d0b0'`) === "t");
  check("SCP Shared is now one child only",
    sql(`SELECT single_child FROM package_products WHERE id = 'a5c00000-0000-0000-0000-00000000d0b0'`) === "t");
  await page.screenshot({ path: `${SHOT}/scp-admin.png`, fullPage: true });
} catch (e) {
  check(`the driver ran to completion — it crashed: ${e.message}`, false, String(e.stack ?? e).slice(0, 400));
} finally {
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(results.length > 0 && passed === results.length ? 0 : 1);
}
