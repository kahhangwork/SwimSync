// clock: pinnable
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { launch, loginAdmin, ADMIN, settles, pollUntil, inputHolding, waitForAny } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => path.join(SHOT, n);
const results = [];
const check = (l, p, d = "") => {
  results.push(p);
  console.log(`${p ? "PASS" : "FAIL"}  ${l}${d ? ` — ${d}` : ""}`);
};

const sql = (q) =>
  execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -tAc ${JSON.stringify(
      q.replace(/\s+/g, " ").trim()
    )}`,
    { encoding: "utf8" }
  ).trim();

const WANDA = "cd000000-0000-0000-0000-000000000011";
const XAVIER = "cd000000-0000-0000-0000-000000000022";
const DEVI_PROFILE = "cd000000-0000-0000-0000-0000000000c1";
const modalValues = (page) =>
  page.locator("div.relative.z-10 input").evaluateAll((els) => els.map((e) => e.value));

sql(`SELECT private.seed_legacy_phone('public.students','${WANDA}','964')`);
sql(`UPDATE students SET provisional_contact_name  = 'Old Contact Name',
                        provisional_contact_email = 'old@example.com'
      WHERE id = '${WANDA}'`);
sql(`UPDATE students SET gender = NULL WHERE id = '${WANDA}'`);
sql(`UPDATE students SET date_of_birth = '2017-03-04' WHERE id = '${WANDA}'`);
sql(`UPDATE profiles SET full_name = 'Devi Raman', phone = '+6582223333' WHERE id = '${DEVI_PROFILE}'`);
sql(`INSERT INTO parent_students (parent_id, student_id)
     SELECT p.id, '${XAVIER}' FROM parents p WHERE p.profile_id = '${DEVI_PROFILE}' ON CONFLICT DO NOTHING`);

const rowFor = (page, name) =>
  page.locator("tbody tr").filter({ hasText: name });

const openContact = async (page, name) => {
  await rowFor(page, name).getByRole("button", { name: /^Actions$/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Family", exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Contact details" }).click();
  await page.waitForTimeout(1200);
};

const closeModal = async (page) => {
  await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  await page.waitForTimeout(600);
};

const { browser, page } = await launch();
await loginAdmin(page, "coach@swimsync.test", "password123");
await page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
await waitForAny(page.locator("tbody tr").filter({ hasText: "Wanda Unclaimed" }));

const rowCount = await page.locator("tbody tr").count();
const dbCount = Number(
  sql(`SELECT count(*) FROM students
        WHERE tenant_id = '70000000-0000-0000-0000-000000000001' AND is_active`)
);
check(
  "the Students table lists every active child in the business",
  rowCount === dbCount,
  `table ${rowCount} vs db ${dbCount} — a mismatch means the page's one big select broke`
);

await openContact(page, "Wanda Unclaimed");
await page.screenshot({ path: shot("cd-01-unclaimed.png"), fullPage: true });
let text = await page.evaluate(() => document.body.innerText);

const nameInput = page.locator('input[placeholder="Sarah Lim"]');
const phoneInput = page.locator('input[placeholder="9123 4567"]');
const emailInput = page.locator('input[placeholder="sarah@example.com"]');

check(
  "an unclaimed child opens EDITABLE, pre-filled with what was taken at signup",
  (await nameInput.inputValue()) === "Old Contact Name" &&
    (await phoneInput.inputValue()) === "964" &&
    (await emailInput.inputValue()) === "old@example.com"
);

check(
  "`964` is called out as unable to match — the production case",
  /Too short to be a phone number/i.test(text) && /match/i.test(text),
  "this is the whole reason the number was worth checking"
);

const saveBtn = page.getByRole("button", { name: /Save contact details/i });
check(
  "Save is OFFERED while the warning is showing",
  await saveBtn.isEnabled(),
  "a validator that blocks would be a regression — the admin may only have that number"
);

await nameInput.fill("Sarah Lim");
await phoneInput.fill("+65 9123 4567");
await emailInput.fill("sarah.lim@example.com");
await page.waitForTimeout(300);
text = await page.evaluate(() => document.body.innerText);
check(
  "a well-formed mobile clears the warning",
  !/Too short to be a phone number/i.test(text)
);

const stalePhone = /\/rest\/v1\/students\?.*/;
let legacySent = false;
const submitLegacy = async (route) => {
  const request = route.request();
  if (request.method() !== "PATCH" || !request.url().includes(WANDA)) return route.continue();
  const body = request.postDataJSON();
  if (body.provisional_contact_phone !== "+6591234567") return route.continue();
  legacySent = true;
  return route.continue({ postData: JSON.stringify({ ...body, provisional_contact_phone: "91234567" }) });
};
await page.route(stalePhone, submitLegacy);
await saveBtn.click();
await page.getByText(/Please refresh and enter a valid international phone number/).waitFor();
await page.unroute(stalePhone, submitLegacy);
check(
  "an older tab's local number is refused without partially saving the edit",
  legacySent && (await nameInput.inputValue()) === "Sarah Lim" &&
    sql(`SELECT provisional_contact_name || '|' || provisional_contact_phone || '|' || provisional_contact_email
         FROM students WHERE id = '${WANDA}'`) === "Old Contact Name|964|old@example.com"
);
await page.reload({ waitUntil: "networkidle" });
await openContact(page, "Wanda Unclaimed");
await nameInput.fill("Sarah Lim");
await phoneInput.fill("+65 9123 4567");
await emailInput.fill("sarah.lim@example.com");
await saveBtn.click();
await page.waitForTimeout(1500);

const saved = sql(`SELECT provisional_contact_name || '|' ||
                          provisional_contact_phone || '|' ||
                          provisional_contact_email
                     FROM students WHERE id = '${WANDA}'`);
check(
  "all three fields persisted",
  saved === "Sarah Lim|+6591234567|sarah.lim@example.com",
  saved
);

await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(1500);
await openContact(page, "Wanda Unclaimed");
check(
  "and they are still there when the modal is reopened",
  (await page.locator('input[placeholder="Sarah Lim"]').inputValue()) === "Sarah Lim"
);

await page.locator('input[placeholder="sarah@example.com"]').fill("");
await page.getByRole("button", { name: /Save contact details/i }).click();
await page.waitForTimeout(1500);

const isNull = sql(
  `SELECT provisional_contact_email IS NULL FROM students WHERE id = '${WANDA}'`
);
check(
  "a cleared field is written as NULL, matching the creation path",
  isNull === "t",
  `IS NULL returned '${isNull}' — '' here would differ from every row add_unclaimed_student made`
);

await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(1500);
await openContact(page, "Xavier Claimedkid");
await page.screenshot({ path: shot("cd-02-claimed.png"), fullPage: true });
text = await page.evaluate(() => document.body.innerText);
let values = await modalValues(page);

check(
  "a claimed child shows the parent's REAL details, exactly as stored",
  values.includes("Priya Raman") &&
    text.includes("cdparenta@swimsync.test") &&
    values.includes("8123 4567"),
  "asserted as exact strings: a blank field is what the any-typed join fails to"
);
check(
  "…name and phone are editable per parent; the email (their login) is not",
  (await page.getByRole("button", { name: "Save parent details" }).count()) === 2 &&
    !values.includes("cdparenta@swimsync.test") &&
    (await page.getByRole("button", { name: /Save contact details/i }).count()) === 0,
  "an email edit would change the parent's login — the user kept it theirs"
);
check(
  "…and says the email is changed by the parent, in the app",
  /Profile\s*→\s*Contact Details/i.test(text)
);
check(
  "BOTH of a child's parents are shown, not whichever row came back first",
  values.includes("Priya Raman") &&
    values.includes("Devi Raman") &&
    values.includes("8222 3333") &&
    /Parent 1 of 2/.test(text),
  "'the mother's number rather than the father's' is the reason this screen exists"
);

const deviCard = (await inputHolding(page.locator("div.relative.z-10"), "Devi Raman"))
  .locator("xpath=ancestor::div[.//button[normalize-space()='Save parent details']][1]");
await deviCard.getByPlaceholder("9123 4567").fill("8222 4444");
await deviCard.getByRole("button", { name: "Save parent details" }).click();
await page.waitForTimeout(1500);
check(
  "a linked parent's phone is corrected on their own profile",
  sql(`SELECT phone FROM profiles WHERE id = '${DEVI_PROFILE}'`) === "+6582224444" &&
    sql(`SELECT phone FROM profiles WHERE id = 'cd000000-0000-0000-0000-0000000000a1'`) === "+6581234567",
  "Devi's Save must not touch Priya — each card saves its own parent"
);
check(
  "…and the correction is audited against this business",
  sql(`SELECT count(*) FROM audit_log WHERE action = 'parent_contact_corrected'
        AND new_value->>'phone' = '+6582224444'
        AND tenant_id = '70000000-0000-0000-0000-000000000001'`) !== "0"
);

await deviCard.getByRole("button", { name: /Wrong parent\? Unlink/ }).click();
await page.waitForTimeout(300);
await page.screenshot({ path: shot("cd-02b-unlink-confirm.png"), fullPage: true });
await page.getByRole("button", { name: "Yes, unlink" }).click();
await pollUntil(() => sql(`SELECT count(*) FROM parent_students ps JOIN parents p ON p.id = ps.parent_id
        WHERE ps.student_id = '${XAVIER}' AND p.profile_id = '${DEVI_PROFILE}'`) === "0");
await settles(page, () => {
  const held = [...document.querySelectorAll("div.relative.z-10 input")].map((e) => e.value);
  return held.some((v) => v.includes("Priya Raman")) && !held.some((v) => v.includes("Devi Raman"));
});
values = await modalValues(page);
check(
  "Unlink removes THAT parent, and only that one",
  sql(`SELECT count(*) FROM parent_students ps JOIN parents p ON p.id = ps.parent_id
        WHERE ps.student_id = '${XAVIER}' AND p.profile_id = '${DEVI_PROFILE}'`) === "0" &&
    sql(`SELECT count(*) FROM parent_students WHERE student_id = '${XAVIER}'`) === "1",
  "the second card's button must not unlink the first card's parent"
);
check(
  "…and the modal re-reads: one parent left",
  values.includes("Priya Raman") && !values.includes("Devi Raman")
);

await closeModal(page);
await openContact(page, "Yolanda Noclass");
text = await page.evaluate(() => document.body.innerText);
values = await modalValues(page);
check(
  "a claimed child with NO enrolment still shows her parent's details",
  values.includes("Marcus Chen") && values.includes("9876 5432"),
  "her parent has no other children, so nothing else could make them readable"
);

await closeModal(page);
await openContact(page, "Zane Pendingclaim");
await page.screenshot({ path: shot("cd-03-pending.png"), fullPage: true });
text = await page.evaluate(() => document.body.innerText);

check(
  "a child with a pending claim is LOCKED, and says why",
  /currently claiming this child/i.test(text) && /no longer true/i.test(text)
);
check(
  "…with no Save offered at all",
  (await page.getByRole("button", { name: /Save contact details/i }).count()) === 0,
  "editing here would strand the Claims queue on a snapshotted match_reason"
);
check(
  "…while still showing what the details ARE",
  text.includes("Locked Contact") && text.includes("+65 9111 0000"),
  "locked is not the same as hidden — the admin still needs to reach the family"
);
check(
  "…and points at the queue that unblocks it",
  (await page.getByRole("link", { name: /Parent claims/i }).count()) > 0
);

await closeModal(page);

const purgeQuentin = () => {
  sql(`DELETE FROM student_class_enrolments WHERE student_id IN
         (SELECT id FROM students WHERE full_name = 'Quentin Newkid')`);
  sql(`DELETE FROM students WHERE full_name = 'Quentin Newkid'`);
};
purgeQuentin();

await page.getByRole("button", { name: "Add student", exact: true }).click();
await page.waitForTimeout(800);

const modal = page.locator("div.relative.z-10");
await modal.locator("label").filter({ hasText: "Child's full name" })
  .locator("input").fill("Quentin Newkid");
await modal.locator("select").selectOption({ label: "Saturday Beginners" });
await modal.getByLabel(/^Parent.s phone/).fill("964");
await page.waitForTimeout(400);

text = await page.evaluate(() => document.body.innerText);
check(
  "Add-a-student warns about a number that cannot match",
  /Too short to be a phone number/i.test(text)
);

const addBtn = modal.getByRole("button", { name: /^Add student$/ });
check(
  "Add is disabled until a gender is chosen — none is pre-selected",
  !(await addBtn.isEnabled()) &&
    (await modal.getByRole("button", { name: "Female", exact: true }).getAttribute("aria-pressed")) === "false"
);
await modal.getByRole("button", { name: "Female", exact: true }).click();
await addBtn.click();
await modal.getByText(/Enter a valid phone number/).waitFor();
check("A changed invalid phone blocks creation", sql(`SELECT count(*) FROM students WHERE full_name = 'Quentin Newkid'`) === "0");
await modal.getByLabel(/^Parent.s phone/).fill("91239876");
await addBtn.click();
await pollUntil(() => sql(`SELECT count(*) FROM students WHERE full_name = 'Quentin Newkid'`) === "1");
check(
  "…and the child is actually created",
  sql(`SELECT count(*) FROM students WHERE full_name = 'Quentin Newkid'`) === "1",
  "a create that fails here would be a regression, not a validation win"
);
check(
  "…with the gender the admin chose",
  sql(`SELECT gender FROM students WHERE full_name = 'Quentin Newkid'`) === "female"
);
purgeQuentin();

await rowFor(page, "Wanda Unclaimed").getByRole("button", { name: /^Actions$/ }).click();
await page.waitForTimeout(400);
const setGender = page.getByRole("button", { name: "Set gender (not recorded)" });
check("the drawer says when no gender is recorded", await setGender.isVisible().catch(() => false));
await setGender.click();
await page.waitForTimeout(800);
const gModal = page.locator("div.relative.z-10");
const saveGender = gModal.getByRole("button", { name: "Save gender" });
check(
  "…the modal opens with no gender selected, and Save waits for one",
  (await gModal.getByRole("button", { name: "Male", exact: true }).getAttribute("aria-pressed")) === "false" &&
    (await gModal.getByRole("button", { name: "Female", exact: true }).getAttribute("aria-pressed")) === "false" &&
    !(await saveGender.isEnabled())
);
await gModal.getByRole("button", { name: "Female", exact: true }).click();
await saveGender.click();
await page.waitForTimeout(1500);
check(
  "…and the chosen gender is stored",
  sql(`SELECT gender FROM students WHERE id = '${WANDA}'`) === "female"
);

await rowFor(page, "Wanda Unclaimed").getByRole("button", { name: /^Actions$/ }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Date of birth", exact: true }).click();
await page.waitForTimeout(800);
const dobInput = page.locator("div.relative.z-10 input[type=date]");
check("the DOB modal opens on the recorded date", (await dobInput.inputValue()) === "2017-03-04");
await dobInput.fill("2017-03-05");
await page.getByRole("button", { name: "Save date of birth" }).click();
await page.waitForTimeout(1500);
check(
  "…and the corrected DOB is stored",
  sql(`SELECT date_of_birth FROM students WHERE id = '${WANDA}'`) === "2017-03-05"
);

await page.goto(`${ADMIN}/trials`, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
await page.getByRole("button", { name: "Book a trial", exact: true }).click();
await page.waitForTimeout(800);
await page.locator('input[placeholder="Parent\'s phone *"]').fill("964");
await page.waitForTimeout(400);
text = await page.evaluate(() => document.body.innerText);
check(
  "Book-a-trial warns on the same number",
  /Too short to be a phone number/i.test(text),
  "the other door bad contact data comes in through"
);
await page.screenshot({ path: shot("cd-04-trials.png"), fullPage: true });

await browser.close();

const failed = results.filter((r) => !r).length;
console.log(
  `\n${results.length - failed}/${results.length} checks passed${
    failed ? ` — ${failed} FAILED` : ""
  }`
);
process.exit(failed ? 1 : 0);
