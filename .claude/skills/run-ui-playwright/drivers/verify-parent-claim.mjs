// clock: pinnable
import os from "node:os";
import path from "node:path";
import { launch, loginAdmin, loginExpo, tap, waitForAny, untilText, ADMIN, EXPO, onTop, settles, openParent, pollUntil, sql } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => path.join(SHOT, n);
const results = [];
const check = (l, p, d = "") => {
  results.push(p);
  console.log(`${p ? "PASS" : "FAIL"}  ${l}${d ? ` — ${d}` : ""}`);
};

const PARENT = "claimparent@swimsync.test";
const PARENT_PROFILE = "c1a00000-0000-0000-0000-00000000d001";
const CLAIMED = "c1a00000-0000-0000-0000-00000000e001";
const OTHER_UNCLAIMED = "c1a00000-0000-0000-0000-00000000e002";
const createdByParent = () => sql(`
  SELECT coalesce(string_agg(concat_ws('|', s.full_name, s.date_of_birth, s.gender,
           CASE WHEN EXISTS (SELECT 1 FROM audit_log a WHERE a.entity_id = s.id AND a.action = 'child_created_despite_candidates')
                THEN 'answered no' ELSE 'never asked' END), ', ' ORDER BY s.id), 'none')
    FROM students s JOIN parent_students ps ON ps.student_id = s.id JOIN parents p ON p.id = ps.parent_id
   WHERE p.profile_id = '${PARENT_PROFILE}' AND s.id <> '${CLAIMED}'`);

const { browser, page } = await launch({ mobile: true });
await loginExpo(page, PARENT);
const openAddChild = async () => {
  await openParent(page, "Home");
  await tap(page.getByRole("button", { name: /^Add (another )?child$/ }), "Add child");
};

await openAddChild();
await untilText(page, "Save Child Profile", { visible: true });

await page.getByPlaceholder("Emma Tan").fill("Ethan");
await page.getByPlaceholder("YYYY-MM-DD").fill("2019-01-01");
await tap(page.getByRole("button", { name: "Male", exact: true }), "gender");
await tap(page.getByText("Save Child Profile"), "save (first attempt)");

await tap(page.getByText(/Yes, add this child/i), "confirm the details (first attempt)");
await untilText(page, "Is this your child?", { visible: true });

let text = await page.evaluate(() => document.body.innerText);
await page.screenshot({ path: shot("claim-01-popup.png"), fullPage: true });

check(
  "the 'is this your child?' popup OPENS",
  /Is this your child\?/i.test(text),
  "a correct refusal rendered through a fail-safe branch is how slice 1 shipped an invisible modal"
);

check(
  "the candidate is MASKED — the family name is not shown",
  /Ethan T\./.test(text) && !/Wei Ming/.test(text),
  "masking happens in SQL, so no full name crosses the wire at all"
);

check(
  "the card names the lesson the parent can actually check",
  /Saturday Beginners/i.test(text),
  "the detail a real parent recognises and a guesser cannot"
);

check(
  "the heading asks a QUESTION rather than announcing a finding",
  !/we found your child/i.test(text) && /may have already added/i.test(text)
);

check(
  "all three answers are offered",
  /that.s my child/i.test(text) && /not sure/i.test(text) && /add .* as a new child/i.test(text)
);

await waitForAny(page.locator('[aria-disabled="true"]').filter({ hasText: /that.s my child/i }));
await onTop(page.getByText(/that.s my child/i)).evaluate((el) => el.click());
await page.waitForTimeout(1500);
text = await page.evaluate(() => document.body.innerText);
check(
  "Confirm does nothing until a candidate is chosen",
  /Is this your child\?/i.test(text),
  "nothing is pre-selected — a single candidate must not auto-advance"
);

await tap(page.getByText(/Ethan T\./), "choose the candidate");
await page.waitForTimeout(600);
await tap(page.getByText(/that.s my child/i), "confirm");
await untilText(page, "The school is checking", { visible: true });

text = await page.evaluate(() => document.body.innerText);
check(
  "the child is NOT added straight away — it goes to the coach",
  /The school is checking Ethan/.test(text) && /once they confirm/.test(text),
  "the admin decides every link; the parent's certainty cannot price the risk"
);
await page.screenshot({ path: shot("claim-02-pending.png"), fullPage: true });

await openAddChild();
await untilText(page, "Save Child Profile", { visible: true });
await page.getByPlaceholder("Emma Tan").fill("Ethan");
await page.getByPlaceholder("YYYY-MM-DD").fill("2019-01-01");
await tap(page.getByRole("button", { name: "Male", exact: true }), "gender");
await tap(page.getByText("Save Child Profile"), "save (second attempt)");
await tap(page.getByText(/Yes, add this child/i), "confirm the details (second attempt)");
await untilText(page, "The school is checking", { visible: true });
text = await page.evaluate(() => document.body.innerText);
check(
  "⚠ the parent is BLOCKED from re-adding that child while it is pending",
  /The school is checking Ethan/.test(text) && (await onTop(page.locator('[data-testid^="child-card-"]')).count()) === 0,
  "the second Save created nothing — without this the popup is merely advisory"
);

const admin = await launch();
await loginAdmin(admin.page, "coach@swimsync.test");
await admin.page.goto(`${ADMIN}/claims`);
await untilText(admin.page, "Ethan Tan Wei Ming");

text = await admin.page.evaluate(() => document.body.innerText);
check("the request reaches the admin queue", /Ethan Tan Wei Ming/.test(text));
check(
  "the admin sees the FULL name and the parent's own words side by side",
  /The parent says/i.test(text) && /On your roster/i.test(text) && /Ethan Tan Wei Ming/.test(text),
  "the admin is entitled to their own business's data; the parent is not, yet"
);
check(
  "the lesson count is shown — what makes a wrong approval expensive",
  /1 lesson recorded/i.test(text)
);
check(
  "the Parent requests tab counts the waiting request",
  await waitForAny(admin.page.locator('[data-testid="section-tabs"] a[href="/claims"] [title*="waiting"]').filter({ hasText: /^1$/ }), { timeout: 15000 }).then(() => true, () => false),
  "the badge is the whole notification — nothing emails the admin"
);
await admin.page.screenshot({ path: shot("claim-03-queue.png"), fullPage: true });

await admin.page.getByRole("button", { name: /^Approve$/ }).click();
await admin.page.waitForTimeout(2000);
text = await admin.page.evaluate(() => document.body.innerText);
check(
  "approving is a two-step confirm naming BOTH parties",
  /Ethan Tan Wei Ming/.test(text) && /Claim Parent/.test(text) && /link them/i.test(text)
);
await admin.page.getByRole("button", { name: /Yes, link them/i }).click();
await admin.page.waitForTimeout(3000);

await admin.page.getByRole("button", { name: /Show decided requests/i }).click();
await admin.page.waitForTimeout(800);
text = await admin.page.evaluate(() => document.body.innerText);
check(
  "an approved link offers 'Undo this link'",
  /Undo this link/i.test(text),
  "parent_students_delete covers the parent and the platform admin — never this admin"
);

await page.goto(`${EXPO}/home`, { waitUntil: "domcontentloaded" });
await waitForAny(page.getByText("Ethan added", { exact: true }));
text = await page.evaluate(() => document.body.innerText);
check(
  "the claimed child now appears in the parent's app, under the name the PARENT typed",
  /\nEthan added\n/.test(text) && !/Wei Ming/.test(text),
  "same student_id throughout — nothing was transferred, the row was renamed in place"
);
check(
  "and the waiting card is gone",
  !/The school is checking/i.test(text)
);
await page.screenshot({ path: shot("claim-04-arrived.png"), fullPage: true });

sql(`INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active, provisional_contact_name, provisional_contact_phone)
     VALUES ('${OTHER_UNCLAIMED}', 'Zara Lim', '70000000-0000-0000-0000-000000000001', 'unassigned', TRUE, 'Claim Parent', '+6591234567')`);

await openAddChild();
await untilText(page, "Save Child Profile", { visible: true });
await page.getByPlaceholder("Emma Tan").fill("Ethan Tan");
await page.getByPlaceholder("YYYY-MM-DD").fill("2019-01-01");
await tap(page.getByRole("button", { name: "Male", exact: true }), "gender");
await tap(page.getByText("Save Child Profile"), "save (a genuinely different child)");
await tap(page.getByText(/Yes, add this child/i), "confirm the details (different child)");
await untilText(page, ["Is this your child?", "profile has been created", "already registered"], { visible: true });
text = await page.evaluate(() => document.body.innerText);
check(
  "another unclaimed child with the parent's phone is asked about too, and nothing is created yet",
  /Is this your child\?/i.test(text) && /Zara L\./.test(text) && createdByParent() === "none",
  createdByParent()
);
await tap(page.getByText("No, add Ethan Tan as a new child", { exact: true }), "no, a different child");
await pollUntil(() => createdByParent() !== "none", 15000);
check(
  "DB: answering 'no' creates one child, as entered, for this parent",
  createdByParent() === "Ethan Tan|2019-01-01|male|answered no",
  createdByParent()
);
sql(`DELETE FROM students WHERE id = '${OTHER_UNCLAIMED}'`);

await admin.page.goto(`${ADMIN}/students`);
await settles(admin.page, () => /may be the same child/i.test(document.body.innerText));
text = await admin.page.evaluate(() => document.body.innerText);
check(
  "the admin's Students page FLAGS the two records as possibly the same child",
  /may be the same child/i.test(text),
  "nothing detected this before — the remedy was SQL"
);
await admin.page.screenshot({ path: shot("claim-05-duplicate.png"), fullPage: true });

await admin.page.getByRole("button", { name: /Review & merge/i }).click();
await admin.page.waitForTimeout(800);
text = await admin.page.evaluate(() => document.body.innerText);
check(
  "the merge dialog names which record is KEPT and which is DELETED",
  /Kept/i.test(text) && /Deleted/i.test(text)
);
check(
  "and it keeps the record holding the lesson",
  /1 lesson recorded/i.test(text),
  "merge_students refuses the other direction outright"
);

await admin.page.getByRole("button", { name: /Merge them/i }).click();
await admin.page.waitForTimeout(3500);
text = await admin.page.evaluate(() => document.body.innerText);
check(
  "after merging, the duplicate warning is gone",
  !/may be the same child/i.test(text)
);
await admin.page.screenshot({ path: shot("claim-06-merged.png"), fullPage: true });

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} checks passed`);
await browser.close();
await admin.browser.close();
process.exit(passed === results.length ? 0 : 1);
