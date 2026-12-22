// clock: pinnable
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { launch, loginAdmin, ADMIN, rowIn, tap, pollUntil, untilText } from "./lib.mjs";

const SHOT = process.env.SHOT_DIR ?? os.tmpdir();
const shot = (n) => path.join(SHOT, n);
const results = [];
const check = (label, pass, detail = "") => {
  results.push({ pass });
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};
const dialog = (title) => page.locator("div.fixed.inset-0.z-50")
  .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const sql = (q) =>
  execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -tA -c ${JSON.stringify(
      q.replace(/\s+/g, " ").trim()
    )}`,
    { encoding: "utf8" }
  ).trim();

execSync(
  `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -q < ${path.join(import.meta.dirname, "fixtures-active-inactive.sql")}`,
  { shell: "/bin/bash", stdio: "inherit" }
);

const { browser, page } = await launch();
await loginAdmin(page, "coach@swimsync.test", "password123");

await page.goto(`${ADMIN}/parents`);
await page.waitForTimeout(1800);
let body = await page.innerText("body");
check("the Families page renders", (await page.getByRole("heading", { level: 1, name: "Families", exact: true }).count()) === 1 && !/404/.test(body));
check("the family is listed with its active-child count", /Tan Family/.test(body) && /2 of 2 active/.test(body), );
await page.screenshot({ path: shot("ai-parents.png"), fullPage: true });

await page.goto(`${ADMIN}/unassigned`);
await page.waitForTimeout(1500);
body = await page.innerText("body");
check("both children are in No class yet while active",
  /Ethan Tan/.test(body) && /Maya Tan/.test(body));

await page.goto(`${ADMIN}/students`);
await page.waitForTimeout(1500);

const pill = async (name) => {
  const b = page.getByRole("button", { name, exact: true });
  return (await b.count()) === 1 ? b.getAttribute("aria-pressed") : "missing";
};
const classSort = () => page.locator("th", { hasText: /^Class/ }).getAttribute("aria-sort");
check("Students opens on the Active filter", (await pill("Active")) === "true" && (await pill("All")) === "false",
  `Active=${await pill("Active")} All=${await pill("All")}`);
check("Students opens sorted by Class, ascending", (await classSort()) === "ascending", `${await classSort()}`);
await (await rowIn(page.locator("table"), "Ethan Tan")).getByRole("button", { name: /^Actions$/ }).click();
await page.getByRole("dialog").getByRole("button", { name: "Account", exact: true }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: /^Set inactive$/ }).click();
await page.waitForTimeout(1200);
body = await page.innerText("body");
check("the sibling is named in the prompt", /Maya Tan is also in this family/.test(body));
check("'just this child' is the default (non-destructive)",
  await dialog("Set Ethan Tan inactive?").getByRole("radio", { name: /^Just Ethan Tan/ }).isChecked());
check("no family-consequence line yet — a sibling is still attending",
  !/will be marked\s+inactive at this business/.test(body.replace(/\s+/g, " ")));
await page.screenshot({ path: shot("ai-sibling-prompt.png"), fullPage: true });

await dialog("Set Ethan Tan inactive?").getByRole("radio", { name: /^All \d+ children in this family/ }).check();
await page.waitForTimeout(400);
body = await page.innerText("body");
check("choosing all children states the family consequence",
  /leaves no active children/.test(body) && /inactive at this business/.test(body.replace(/\s+/g, " ")));
await page.screenshot({ path: shot("ai-family-consequence.png"), fullPage: true });

await dialog("Set Ethan Tan inactive?").getByRole("radio", { name: /^Just Ethan Tan/ }).check();
await dialog("Set Ethan Tan inactive?").getByRole("button", { name: /^Set inactive$/ }).click();
await page.waitForTimeout(1800);

body = await page.innerText("body");
check("Set inactive confirms by name and points at the Inactive filter",
  /Ethan Tan set inactive\. Find them under the Inactive filter\./.test(body));
check("…and the inactive child is gone from the Active list",
  (await page.locator("tbody tr", { hasText: "Ethan Tan" }).count()) === 0);
await page.getByRole("button", { name: "Inactive", exact: true }).click();
await page.waitForTimeout(500);
check("…and is there under Inactive",
  (await page.locator("tbody tr", { hasText: "Ethan Tan" }).count()) === 1);

await page.getByRole("button", { name: "All", exact: true }).click();
await page.locator("th", { hasText: /^Student/ }).getByRole("button").click();
await page.waitForTimeout(300);
check("(control) the filter and sort really changed before leaving",
  (await pill("All")) === "true" && (await classSort()) === "none");
await page.locator('aside a[href="/dashboard"]').click();
await page.waitForURL(/\/dashboard/);
await page.waitForTimeout(800);
await page.locator('aside a[href="/students"]').click();
await page.waitForURL(/\/students/);
await page.waitForTimeout(1500);
check("coming back resets to Active", (await pill("Active")) === "true" && (await pill("All")) === "false");
check("coming back resets to Class order", (await classSort()) === "ascending", `${await classSort()}`);

check("only the chosen child was deactivated",
  sql("SELECT is_active FROM students WHERE id='5d000000-0000-0000-7000-000000000001'") === "f" &&
  sql("SELECT is_active FROM students WHERE id='5d000000-0000-0000-7000-000000000002'") === "t");
check("the family stays active while a sibling attends",
  sql(`SELECT pt.is_active FROM parent_tenants pt JOIN parents p ON p.id=pt.parent_id
       WHERE p.profile_id='a0000000-0000-0000-0000-00000000dddd'`) === "t");

await page.goto(`${ADMIN}/unassigned`);
await page.waitForTimeout(1500);
body = await page.innerText("body");
check("an INACTIVE child is gone from No class yet",
  !/Ethan Tan/.test(body), "they are 'unassigned' now, so this needs the is_active guard");
check("their active sibling is still in it", /Maya Tan/.test(body));

await page.goto(`${ADMIN}/students`);
await page.waitForTimeout(1500);
await (await rowIn(page.locator("table"), "Maya Tan")).getByRole("button", { name: /^Actions$/ }).click();
await page.getByRole("dialog").getByRole("button", { name: "Account", exact: true }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: /^Set inactive$/ }).click();
await page.waitForTimeout(1200);
body = await page.innerText("body");
check("with no siblings left, the consequence is stated immediately",
  /leaves no active children/.test(body));
await dialog("Set Maya Tan inactive?").getByRole("button", { name: /^Set inactive$/ }).click();
await page.waitForTimeout(1800);

check("the family is now inactive at this business",
  sql(`SELECT pt.is_active FROM parent_tenants pt JOIN parents p ON p.id=pt.parent_id
       WHERE p.profile_id='a0000000-0000-0000-0000-00000000dddd'`) === "f");

await page.goto(`${ADMIN}/parents`);
await page.waitForTimeout(1800);
body = await page.innerText("body");
check("the Families page shows the family as Inactive", /Tan Family/.test(body) && /Inactive/.test(body));
await (await rowIn(page.locator("table"), "Tan Family")).getByRole("button", { name: /Reactivate/i }).click();
await page.waitForTimeout(1000);
body = await page.innerText("body");
check("reactivating warns that children stay inactive", /children stay inactive/i.test(body));
await dialog("Reactivate Tan Family?").getByRole("button", { name: /^Reactivate$/ }).click();
await page.waitForTimeout(1800);

check("the family is active again",
  sql(`SELECT pt.is_active FROM parent_tenants pt JOIN parents p ON p.id=pt.parent_id
       WHERE p.profile_id='a0000000-0000-0000-0000-00000000dddd'`) === "t");
check("and the children are STILL inactive — status only, no guessed roster",
  sql("SELECT count(*) FROM students WHERE id IN ('5d000000-0000-0000-7000-000000000001','5d000000-0000-0000-7000-000000000002') AND is_active") === "0");
await page.screenshot({ path: shot("ai-parents-final.png"), fullPage: true });

const named = (name) => sql(`SELECT count(*) FROM students WHERE full_name = '${name}'`);
await page.goto(`${ADMIN}/students`);
await tap(page.getByRole("button", { name: "Add student", exact: true }), "Add student");
const add = dialog("Add a student");
await add.getByLabel(/^Child.s full name/).fill("Maya Tan");
await add.getByLabel(/^Class/).selectOption({ label: "Saturday Beginners" });
await add.getByLabel(/^Parent.s phone/).fill("91234567");
await tap(add.getByRole("button", { name: "Female", exact: true }), "Female");
await tap(add.getByRole("button", { name: "Add student", exact: true }), "Add student (dialog)");
await untilText(page, "This may already be on your roster");
await tap(add.getByRole("button", { name: "Add anyway", exact: true }), "Add anyway");
await untilText(page, ["press Set active", "Adding…"]);
await pollUntil(async () => /press Set active/.test(await add.innerText().catch(() => "")), 15000);
check("re-adding an inactive child with no birthday is refused, and says to press Set active",
  /Maya Tan with no date of birth is already registered.*is inactive.*press Set active/.test(await add.innerText().catch(() => "")));
check("…and no second record was made", named("Maya Tan") === "1", named("Maya Tan"));
await page.screenshot({ path: shot("ai-readd-refused.png"), fullPage: true });

await page.goto(`${ADMIN}/students`);
await tap(page.getByRole("button", { name: "Inactive", exact: true }), "Inactive filter");
await (await rowIn(page.locator("table"), "Maya Tan")).getByRole("button", { name: /^Actions$/ }).click();
await page.getByRole("dialog").getByRole("button", { name: "Account", exact: true }).click();
await tap(page.getByRole("button", { name: "Set active", exact: true }), "Set active");
await untilText(page, "Maya Tan set active");
body = await page.innerText("body");
check("Set active confirms by name and says they are in no class yet", /Maya Tan set active, in no class yet\./.test(body));
check("that child alone is active again",
  sql("SELECT string_agg(full_name || ':' || is_active, ',' ORDER BY full_name) FROM students WHERE id IN ('5d000000-0000-0000-7000-000000000001','5d000000-0000-0000-7000-000000000002')") === "Ethan Tan:false,Maya Tan:true");
await tap(page.getByRole("button", { name: "Active", exact: true }), "Active filter");
check("…and is back in the Active list", await rowIn(page.locator("table"), "Maya Tan").then(() => true, () => false));
await page.screenshot({ path: shot("ai-set-active.png"), fullPage: true });

await browser.close();
const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
