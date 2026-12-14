// clock: pinnable
// The parent's contact details, from the admin Students page.
//
// WHY THIS EXISTS. `provisional_contact_phone` and `_email` are the top two
// ranked signals in find_student_candidates(), and until now nothing could
// change them: a child added with a wrong number could never be matched to
// their parent, and the only remedy was SQL. Production carries `964` on a real
// child for exactly that reason.
//
// THE LOAD-BEARING ASSERTIONS, in the order they'd hurt if they broke:
//   • a child with a PENDING claim is LOCKED. student_claims.match_reason is a
//     snapshot, so editing the phone underneath a pending claim leaves the
//     Claims queue asserting a reason that is no longer true — and the admin
//     approves a parent–child link on it. Unlinking afterwards is refused
//     once that parent has been billed for the child (20261118000100).
//   • the claimed branch shows the parent's REAL details, asserted as exact
//     strings. The join runs through an `any`-typed select where the wrong
//     nesting level typechecks and renders blank (§7.28), and two sessions
//     running shipped exactly that class of invisible read-path bug (§7.48).
//   • Yolanda has a parent of her own and NO enrolment. If tenant_serves_parent()
//     keyed off enrolment rather than students.tenant_id, her details would be
//     invisible to her own business — and routing the check through Xavier
//     instead would pass vacuously.
//   • the `964` warning renders AND the save still succeeds. A validator that
//     blocks is a regression, not a feature.
//   • the Students table still lists every row it listed before. The contact
//     data is fetched when the modal opens, NOT added to the page's one big
//     select, precisely so a mistake here cannot empty the admin's main screen.
//
// Setup:
//   psql -f drivers/fixtures-contact-details.sql
//   cd SwimSyncAdmin && npm run dev
//   node drivers/verify-contact-details.mjs
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { launch, loginAdmin, ADMIN, settles, pollUntil } from "./lib.mjs";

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
// innerText does not include an <input>'s value, and the claimed branch is a form since 2026-11-18.
const modalValues = (page) =>
  page.locator("div.relative.z-10 input").evaluateAll((els) => els.map((e) => e.value));

// ⚠ THE DRIVER RESETS WHAT THE DRIVER EDITS. This run rewrites Wanda's three
// fields, so a second run without re-applying the fixture would assert against
// whatever the first run typed and fail on checks 2 and 3 — a failure that
// looks exactly like a real regression. Structural, so nobody has to remember.
sql(`UPDATE students SET provisional_contact_name  = 'Old Contact Name',
                        provisional_contact_phone = '964',
                        provisional_contact_email = 'old@example.com'
      WHERE id = '${WANDA}'`);
// …and her gender, which section 8b sets (a re-run must start from "not recorded").
sql(`UPDATE students SET gender = NULL WHERE id = '${WANDA}'`);
// …and what 5b, 5c and 8c change (20261118000100): Wanda's DOB, Devi's phone, and Devi's link to Xavier.
sql(`UPDATE students SET date_of_birth = '2017-03-04' WHERE id = '${WANDA}'`);
sql(`UPDATE profiles SET full_name = 'Devi Raman', phone = '8222 3333' WHERE id = '${DEVI_PROFILE}'`);
sql(`INSERT INTO parent_students (parent_id, student_id)
     SELECT p.id, '${XAVIER}' FROM parents p WHERE p.profile_id = '${DEVI_PROFILE}' ON CONFLICT DO NOTHING`);

// The row whose "Contact details" button we want. Scoping by row keeps this
// honest on a page that lists every child in the business.
const rowFor = (page, name) =>
  page.locator("tbody tr").filter({ hasText: name });

// Contact details now lives in the per-row Actions drawer (Decision 10): open
// the drawer for the row, then click its Contact details button.
const openContact = async (page, name) => {
  await rowFor(page, name).getByRole("button", { name: /^Actions$/ }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Contact details" }).click();
  await page.waitForTimeout(1200);
};

// The Modal has no Escape handler, and its backdrop sits ABOVE the panel in
// paint order, so a backdrop click is intercepted by the backdrop itself. The X
// in the panel header is the reliable way out.
const closeModal = async (page) => {
  await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  await page.waitForTimeout(600);
};

// The tenant ADMIN, not the platform admin: superadmin@ is refused on the
// eleven single-business pages by design, so driving this as them would
// measure nothing.
const { browser, page } = await launch();
await loginAdmin(page, "coach@swimsync.test", "password123");
await page.goto(`${ADMIN}/students`, { waitUntil: "networkidle" });
await page.waitForTimeout(2000);

// ══ Risk 3: the page still lists what it listed before ════════════════════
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

// ══ 1. UNCLAIMED — editable, and the production number is called out ══════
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

// ══ 2. The warning does not block the save ════════════════════════════════
const saveBtn = page.getByRole("button", { name: /Save contact details/i });
check(
  "Save is OFFERED while the warning is showing",
  await saveBtn.isEnabled(),
  "a validator that blocks would be a regression — the admin may only have that number"
);

// ══ 3. Edit all three and persist ═════════════════════════════════════════
await nameInput.fill("Sarah Lim");
await phoneInput.fill("+65 9123 4567");
await emailInput.fill("sarah.lim@example.com");
await page.waitForTimeout(300);
text = await page.evaluate(() => document.body.innerText);
check(
  "a well-formed mobile clears the warning",
  !/Too short to be a phone number/i.test(text)
);

await saveBtn.click();
await page.waitForTimeout(1500);

const saved = sql(`SELECT provisional_contact_name || '|' ||
                          provisional_contact_phone || '|' ||
                          provisional_contact_email
                     FROM students WHERE id = '${WANDA}'`);
check(
  "all three fields persisted",
  saved === "Sarah Lim|+65 9123 4567|sarah.lim@example.com",
  saved
);

await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(1500);
await openContact(page, "Wanda Unclaimed");
check(
  "and they are still there when the modal is reopened",
  (await page.locator('input[placeholder="Sarah Lim"]').inputValue()) === "Sarah Lim"
);

// ══ 4. A cleared field becomes NULL, not '' ═══════════════════════════════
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

// ══ 5. CLAIMED + ENROLLED — the parent's own row, name + phone editable ═══
// Read-only until 2026-11-18. User feedback: "once a parent is linked to a child, if key information is entered
// wrongly, we may need to delete the whole child record and recreate it." The user's decision: name + phone are
// editable (set_parent_contact), the email is NOT (it is the login), and a wrong parent can be unlinked.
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
    values.includes("+65 8123 4567"),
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

// ══ 5b. Correct a linked parent's phone ═══════════════════════════════════
// Which card is Devi's: two inputs per card (name, phone), in the order the join returned the parents.
const deviCard = values.indexOf("Devi Raman") / 2;
await page.locator("div.relative.z-10 input").nth(deviCard * 2 + 1).fill("8222 4444");
await page.getByRole("button", { name: "Save parent details" }).nth(deviCard).click();
await page.waitForTimeout(1500);
check(
  "a linked parent's phone is corrected on their own profile",
  sql(`SELECT phone FROM profiles WHERE id = '${DEVI_PROFILE}'`) === "8222 4444" &&
    sql(`SELECT phone FROM profiles WHERE id = 'cd000000-0000-0000-0000-0000000000a1'`) === "+65 8123 4567",
  "Devi's Save must not touch Priya — each card saves its own parent"
);
check(
  "…and the correction is audited against this business",
  sql(`SELECT count(*) FROM audit_log WHERE action = 'parent_contact_corrected'
        AND new_value->>'phone' = '8222 4444'
        AND tenant_id = '70000000-0000-0000-0000-000000000001'`) !== "0"
);

// ══ 5c. Unlink a wrong parent ═════════════════════════════════════════════
await page.getByRole("button", { name: /Wrong parent\? Unlink/ }).nth(deviCard).click();
await page.waitForTimeout(300);
await page.screenshot({ path: shot("cd-02b-unlink-confirm.png"), fullPage: true });
await page.getByRole("button", { name: "Yes, unlink" }).click();
// Outcome, not a timer (§7.228): the link is gone in the database, then the modal re-reads.
await pollUntil(() => sql(`SELECT count(*) FROM parent_students ps JOIN parents p ON p.id = ps.parent_id
        WHERE ps.student_id = '${XAVIER}' AND p.profile_id = '${DEVI_PROFILE}'`) === "0");
await settles(page, () => ![...document.querySelectorAll("div.relative.z-10 input")]
  .some((e) => e.value.includes("Devi Raman")));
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

// ══ 6. CLAIMED, NO ENROLMENT — the RLS case ═══════════════════════════════
await closeModal(page);
await openContact(page, "Yolanda Noclass");
text = await page.evaluate(() => document.body.innerText);
values = await modalValues(page);
check(
  "a claimed child with NO enrolment still shows her parent's details",
  values.includes("Marcus Chen") && values.includes("9876 5432"),
  "her parent has no other children, so nothing else could make them readable"
);

// ══ 7. PENDING CLAIM — locked ═════════════════════════════════════════════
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
  text.includes("Locked Contact") && text.includes("91110000"),
  "locked is not the same as hidden — the admin still needs to reach the family"
);
check(
  "…and points at the queue that unblocks it",
  (await page.getByRole("link", { name: /Parent claims/i }).count()) > 0
);

// ══ 8. The create forms warn WITHOUT blocking ═════════════════════════════
// Risk 4: these are live paths that already worked. The phone stays REQUIRED —
// that guard is untouched — but its SHAPE must never gate submit, or an admin
// holding an unusual number can no longer add the child at all.
await closeModal(page);

// Enrolments are FK-RESTRICTed on purpose (history must survive, PRD §11.5),
// so the child cannot be removed without their enrolment going first.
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
await modal.locator("label").filter({ hasText: "Parent's phone" })
  .locator("input").fill("964");
await page.waitForTimeout(400);

text = await page.evaluate(() => document.body.innerText);
check(
  "Add-a-student warns about a number that cannot match",
  /Too short to be a phone number/i.test(text)
);

const addBtn = modal.getByRole("button", { name: /^Add student$/ });
// Gender is required and never pre-selected (20261016000100, user 2026-10-16): no gender, no Add.
check(
  "Add is disabled until a gender is chosen — none is pre-selected",
  !(await addBtn.isEnabled()) &&
    (await modal.getByRole("button", { name: "Female", exact: true }).getAttribute("aria-pressed")) === "false"
);
await modal.getByRole("button", { name: "Female", exact: true }).click();
check(
  "…but the Add button stays enabled — the shape never gates submit",
  await addBtn.isEnabled(),
  "the phone is required; its FORMAT is advice"
);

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

// ══ 8b. Set a gender on a child who has none (20261016000100) ═════════════
// Every admin-added child before this had no gender and no screen could set one. The drawer says so, the modal
// opens with NOTHING selected, Save waits for a choice, and the choice is stored.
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

// ══ 8c. Correct a child's date of birth (20261118000100) ═══════════════════
// No admin screen could change a DOB after the child was added — one more reason to delete and recreate a child.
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

// ══ 9. The same warning on the Trials booking form ════════════════════════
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
