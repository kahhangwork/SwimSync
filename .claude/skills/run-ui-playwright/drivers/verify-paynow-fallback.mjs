// clock: pinnable
import { execSync } from "node:child_process";
import path from "node:path";
import { launch, loginExpo, tap, EXPO, untilText, settles, visibleText, parentLoaded, sheetText } from "./lib.mjs";

let pass = 0, fail = 0;
const check = (ok, label, detail = "") => {
  if (ok) { pass++; console.log("  PASS", label); }
  else { fail++; console.log("  FAIL", label, detail ? `\n        ${detail}` : ""); }
};

const TENANT = "70000000-0000-0000-0000-000000000001";

function sql(statement) {
  return execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -tA -c ${JSON.stringify(
      statement
    )}`,
    { encoding: "utf8" }
  ).trim();
}

function setPayNow({ uen = null, mobile = null }) {
  const lit = (v) => (v === null ? "NULL" : `'${v}'`);
  sql(
    `UPDATE tenants SET paynow_uen = ${lit(uen)}, paynow_mobile = ${lit(mobile)} WHERE id = '${TENANT}'`
  );
}

const SCHOOL = sql(`SELECT display_name FROM tenants WHERE id = '${TENANT}'`);
const reference = sql(
  `SELECT reference_number FROM parent_packages WHERE id = 'ef000000-0000-0000-0000-0000000000f1'`
);

const { browser, page } = await launch({ headless: true });

async function freshLogin(email) {
  await page.goto(`${EXPO}/login`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => window.localStorage.clear());
  await loginExpo(page, email);
}

async function openPackagePayNow() {
  await page.goto(`${EXPO}/billing`, { waitUntil: "domcontentloaded" });
  await parentLoaded(page);
  await tap(page.getByRole("button", { name: "Pay", exact: true }), "Pay");
  return sheetText(page, /has not set up PayNow here yet|^PayNow ID$|The amount and reference are already filled in/);
}

async function dynamicQrCount() {
  return page.evaluate(
    () =>
      Array.from(document.querySelectorAll("img")).filter((i) =>
        (i.getAttribute("src") ?? "").startsWith("data:image")
      ).length
  );
}

try {
  check(/^PKG-\d{4}-\d{4,}$/.test(reference),
    `the fixture package carries a minted reference (${reference})`);

  await freshLogin("parent-pnfb@swimsync.test");

  console.log("\n[case A] no PayNow ID");
  setPayNow({});
  let text = await openPackagePayNow();
  check(/S\$180\.00/.test(text), "the screen asks for the package price (4 × $45)");
  check(/has not set up PayNow here yet/.test(text),
    "the empty state says so and names the fix",
    text.slice(0, 500));
  check(!/Contact your coach directly/.test(text),
    "…and the old dead-end copy is gone");
  check(!/\nPayNow ID\n/.test(text),
    "no payable ID is offered when the business has none");
  check((await dynamicQrCount()) === 0, "no QR is rendered");

  console.log("\n[case B] a PayNow mobile that can't make a QR (9 digits, which the database now refuses)");
  setPayNow({ mobile: "91234567" });
  let changed = 0;
  const isPay = (u) => u.pathname === "/rest/v1/parent_packages" && /paynow_mobile/.test(u.search);
  const giveNineDigits = async (route) => {
    const bill = await (await route.fetch()).json();
    bill.tenants.paynow_mobile = "912345678";
    changed++;
    return route.fulfill({ json: bill });
  };
  await page.route(isPay, giveNineDigits);
  text = await openPackagePayNow();
  await page.unroute(isPay, giveNineDigits);
  check(changed === 1, "PRECONDITION: the parent was given the 9-digit number", String(changed));
  check((await dynamicQrCount()) === 0,
    "no QR is built — lib/paynow refuses a 9-digit mobile rather than encoding it");
  check(/\nPayNow ID\n/.test(text),
    "…and the screen offers the PayNow ID instead of a grey placeholder",
    text.slice(0, 500));
  check(/912345678/.test(text), "the ID itself is shown, to be retyped into a bank app");
  check(/\nAmount\nS\$180\.00\n/.test(text), "the amount is on its own line of the payment details, not only in the title",
    text.match(/\nAmount\n[^\n]*/)?.[0]);
  check(text.includes(reference), `the reference is shown (${reference})`);
  check(!/has not set up PayNow/.test(text),
    "…and it is NOT reported as unconfigured — it is configured, just unencodable");

  console.log("\n[case C] valid 8-digit PayNow mobile");
  setPayNow({ mobile: "91234567" });
  text = await openPackagePayNow();
  check((await dynamicQrCount()) >= 1,
    "a PACKAGE now gets a dynamic QR — it used to return early and never build one");
  check(/The amount and reference are already filled in/.test(text),
    "…and the copy says so");
  check(text.includes(reference), `the reference renders beside it (${reference})`);

  console.log("\n[coach] the popup says whether a number is set and where to add one, and takes no picture");
  async function openCoachPayNow(row) {
    await page.goto(`${EXPO}/settings`, { waitUntil: "domcontentloaded" });
    await untilText(page, row, { visible: true });
    const behind = await visibleText(page);
    await tap(page.getByText("PayNow", { exact: true }), "PayNow row");
    return { behind, popup: await sheetText(page, /PayNow QR Code/) };
  }
  setPayNow({ mobile: "91234567" });
  await freshLogin("coach@swimsync.test");
  await page.waitForTimeout(2500);
  const { behind: me, popup: withNumber } = await openCoachPayNow("Your PayNow ID is set");
  check(/Your PayNow ID is set\./.test(withNumber), "with a number, the popup says it is set", withNumber.slice(0, 600));
  check(!/upload|fallback|replace/i.test(withNumber), "…and offers no picture upload", withNumber.slice(0, 600));
  setPayNow({});
  const { popup: without } = await openCoachPayNow("No PayNow ID set yet");
  check(/admin panel \(Settings → Invoices and PayNow\)/.test(without) && !/upload|fallback|replace/i.test(without),
    "with none, it names the admin page that adds one, and still offers no upload", without.slice(0, 600));

  check(/Admin panel/.test(me),
    "a coach who is also the tenant admin gets the admin-panel link");

  console.log("\n[coach] a PLAIN coach must not see the link at all");
  await freshLogin("coach-pnfb@swimsync.test");
  await page.waitForTimeout(2500);
  await tap(page.getByText("Me", { exact: true }), "Me tab");
  await settles(page, () => location.pathname.includes("/settings"));
  await untilText(page, "Change password", { visible: true });
  await untilText(page, SCHOOL, { visible: true });
  text = await visibleText(page);
  check(!/Admin panel/i.test(text) && /Sign out/.test(text),
    "ABSENT, not disabled — a disabled link still leaks that the panel exists (§7.91)",
    text.slice(0, 600));
  check(!/PayNow|Your school/.test(text),
    "…and no PayNow part either: only coaches who also run the school see it");
} finally {
  setPayNow({});
  execSync(
    `docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -q < ${path.join(
      import.meta.dirname,
      "fixtures-paynow-fallback-teardown.sql"
    )}`,
    { stdio: "inherit" }
  );
  await browser.close();
}

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail === 0 ? 0 : 1);
